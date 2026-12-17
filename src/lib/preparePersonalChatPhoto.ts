const MIN_BYTES = 512 * 1024;
const MAX_BYTES = 16 * 1024 * 1024;
const COMPRESSION_TIMEOUT_MS = 15_000;

let lastCompression = Promise.resolve();

function compressInWorker(file: File) {
  return new Promise<ArrayBuffer | null>((resolve) => {
    const worker = new Worker("/wasm/chat-photo/worker.js", { type: "module" });
    const timeout = setTimeout(() => finish(null), COMPRESSION_TIMEOUT_MS);

    function finish(output: ArrayBuffer | null) {
      clearTimeout(timeout);
      worker.terminate();
      resolve(output);
    }

    worker.onmessage = ({ data }: MessageEvent<unknown>) => {
      finish(data instanceof ArrayBuffer ? data : null);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish(null);
    };
    worker.onmessageerror = () => finish(null);

    try {
      worker.postMessage(file);
    } catch {
      finish(null);
    }
  });
}

export function preparePersonalChatPhoto(file: File): Promise<File> {
  if ((file.type !== "image/jpeg" && file.type !== "image/png") ||
    file.size < MIN_BYTES || file.size > MAX_BYTES ||
    typeof Worker === "undefined" || typeof WebAssembly === "undefined") {
    return Promise.resolve(file);
  }

  // Keep large image decodes from competing for memory if several sends overlap.
  const result = lastCompression.then(async () => {
    try {
      const jpeg = await compressInWorker(file);
      if (jpeg && jpeg.byteLength > 0 && jpeg.byteLength < file.size) {
        const name = /\.jpe?g$/i.test(file.name)
          ? file.name
          : `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`;
        return new File([jpeg], name, { type: "image/jpeg", lastModified: file.lastModified });
      }
    } catch {
      // Unsupported or unavailable Wasm should never prevent a message from sending.
    }
    return file;
  });
  lastCompression = result.then(() => {});
  return result;
}
