import { prepareChatPhoto } from "./prepareChatPhoto";

const MIN_VIDEO_BYTES = 8 * 1024 * 1024;
const MAX_BROWSER_VIDEO_BYTES = 128 * 1024 * 1024;
const BROWSER_VIDEO_TIMEOUT_MS = 15_000;

type VideoPreparation = { file?: File; users: number; cancel?: () => void };
const preparedVideos = new WeakMap<File, VideoPreparation>();
let cancelBrowserJob: (() => void) | undefined;

function preparedMp4(file: File, data: BlobPart) {
  const name = `${file.name.replace(/\.[^.]+$/, "") || "video"}.mp4`;
  return new File([data], name, { type: "video/mp4", lastModified: file.lastModified });
}

function preloadNativeVideo(file: File) {
  const prepare = window.electronAPI?.prepareChatVideo;
  if (!prepare || preparedVideos.has(file)) return;

  const entry: VideoPreparation = { users: 0 };
  preparedVideos.set(file, entry);
  void prepare(file, "compress").then(result => {
    if (result?.type !== "video/mp4" || result.data.byteLength === 0 || result.data.byteLength >= file.size) return;
    entry.file = preparedMp4(file, result.data);
  }).catch(() => {});
}

function startBrowserVideo(file: File) {
  let worker: Worker;
  try {
    worker = new Worker(new URL("./browserVideo.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return;
  }

  cancelBrowserJob?.();
  const entry: VideoPreparation = { users: 0 };
  preparedVideos.set(file, entry);

  function finish(buffer?: ArrayBuffer | null) {
    if (!entry.cancel) return;
    entry.cancel = undefined;
    clearTimeout(timeout);
    if (cancelBrowserJob === cancel) cancelBrowserJob = undefined;
    worker.terminate();
    if (buffer?.byteLength && buffer.byteLength < file.size) entry.file = preparedMp4(file, buffer);
  }

  function cancel() {
    finish();
    preparedVideos.delete(file);
  }

  entry.cancel = cancel;
  cancelBrowserJob = cancel;
  const timeout = setTimeout(finish, BROWSER_VIDEO_TIMEOUT_MS);
  worker.onmessage = ({ data }: MessageEvent<ArrayBuffer | null>) => finish(data);
  worker.onerror = () => finish();
  worker.onmessageerror = () => finish();
  try {
    worker.postMessage(file);
  } catch {
    finish();
  }
  return entry;
}

export function preloadChatVideo(file: File) {
  if (file.size < MIN_VIDEO_BYTES) return;
  if (window.electronAPI) {
    preloadNativeVideo(file);
    return;
  }
  if (!window.isSecureContext || typeof Worker === "undefined" || typeof VideoEncoder === "undefined" ||
      typeof VideoDecoder === "undefined" || typeof OffscreenCanvas === "undefined" ||
      file.size > MAX_BROWSER_VIDEO_BYTES || (file.type !== "video/mp4" && !/\.mp4$/i.test(file.name))) return;

  const entry = preparedVideos.get(file) ?? startBrowserVideo(file);
  if (!entry) return;

  entry.users++;
  return () => {
    entry.users--;
    // Effects can reacquire the same file immediately during development or a preview remount.
    queueMicrotask(() => { if (!entry.users) entry.cancel?.(); });
  };
}

export async function prepareChatAttachment(file: File): Promise<File> {
  if (!file.type.startsWith("video/")) return prepareChatPhoto(file);
  const entry = preparedVideos.get(file);
  // An unfinished browser encode must not compete with upload or delay sending.
  entry?.cancel?.();
  return entry?.file ?? file;
}
