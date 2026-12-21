import { prepareChatPhoto } from "./prepareChatPhoto";

const preparedVideos = new WeakMap<File, { file?: File }>();

export function preloadChatVideo(file: File) {
  const prepare = window.electronAPI?.prepareChatVideo;
  if (!prepare || file.size < 8 * 1024 * 1024 || preparedVideos.has(file)) return;

  const entry: { file?: File } = {};
  preparedVideos.set(file, entry);
  void prepare(file, "compress").then(result => {
    if (result?.type !== "video/mp4" || result.data.byteLength === 0 || result.data.byteLength >= file.size) return;
    const name = `${file.name.replace(/\.[^.]+$/, "") || "video"}.mp4`;
    entry.file = new File([result.data], name, { type: result.type, lastModified: file.lastModified });
  }).catch(() => {});
}

export async function prepareChatAttachment(file: File): Promise<File> {
  if (!file.type.startsWith("video/")) return prepareChatPhoto(file);
  // Large videos start preparing when attached. Sending uses whichever file is ready.
  return preparedVideos.get(file)?.file ?? file;
}
