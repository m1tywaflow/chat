import init, { compress_photo } from "./photo_codec.js";

globalThis.onmessage = async ({ data: file }) => {
  try {
    const [bytes] = await Promise.all([file.arrayBuffer(), init()]);
    const jpeg = compress_photo(new Uint8Array(bytes));
    if (jpeg) {
      globalThis.postMessage(jpeg.buffer, [jpeg.buffer]);
      return;
    }
  } catch {
    // The sender can still upload the original attachment.
  }
  globalThis.postMessage(null);
};
