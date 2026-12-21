/* eslint-disable @typescript-eslint/no-require-imports -- Loaded by Electron's CommonJS main process. */
const { execFile } = require("node:child_process");
const { mkdtemp, readFile, realpath, rm, stat } = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");

const execute = promisify(execFile);
const MIN_VIDEO_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 256 * 1024 * 1024;
const MAX_COMPRESSED_BYTES = 40 * 1024 * 1024;
const localVideo = /^[a-z]:[\\/][^:\0]+\.(?:mp4|mov|m4v|webm|mkv|avi|wmv)$/i;

function registerChatVideo({ app, ipcMain, getWindow, appUrl }) {
  if (process.platform !== "win32") return;
  const origin = new URL(appUrl).origin;
  const active = new Set();
  const pending = new Map();
  const helper = app.isPackaged
    ? path.join(process.resourcesPath, "chat-video.exe")
    : path.join(__dirname, "../build/chat-video/release/chat-video.exe");

  ipcMain.handle("chat-video:prepare", async (event, mode, input, expectedSize) => {
    const contents = getWindow()?.webContents;
    const frame = event.senderFrame;
    if (!contents || !frame || event.sender !== contents || frame !== contents.mainFrame ||
        URL.parse(frame.url)?.origin !== origin) return null;

    const poster = mode === "poster";
    if ((!poster && mode !== "compress") ||
        typeof input !== "string" || !localVideo.test(input) ||
        !Number.isSafeInteger(expectedSize) || expectedSize <= 0 ||
        expectedSize > MAX_VIDEO_BYTES || (!poster && expectedSize < MIN_VIDEO_BYTES)) return null;

    if (active.has(mode)) {
      return new Promise(resolve => {
        pending.get(mode)?.resolve(null);
        pending.set(mode, { resolve, run: () => prepare(mode, input, expectedSize) });
      });
    }
    return prepare(mode, input, expectedSize);
  });

  async function prepare(mode, input, expectedSize) {
    active.add(mode);
    const poster = mode === "poster";
    let temp;
    try {
      input = await realpath(input);
      if (!localVideo.test(input)) return null;
      const source = await stat(input);
      if (!source.isFile() || source.size !== expectedSize) return null;

      temp = await mkdtemp(path.join(app.getPath("temp"), "chatik-video-"));
      const output = path.join(temp, poster ? "poster" : "video.mp4");
      await execute(helper, [mode, input, output], {
        timeout: poster ? 4_000 : 18_000,
        windowsHide: true,
      });

      const { size } = await stat(output);
      if (!size || size > (poster ? 1024 * 1024 : Math.min(MAX_COMPRESSED_BYTES, expectedSize * 0.9))) {
        return null;
      }
      const updated = await stat(input);
      if (updated.mtimeMs !== source.mtimeMs || updated.size !== source.size) return null;

      const data = await readFile(output);
      if (!poster) return { data, type: "video/mp4" };
      if (data[0] === 0xff && data[1] === 0xd8) return { data, type: "image/jpeg" };
      if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
        return { data, type: "image/png" };
      }
      return null;
    } catch {
      // Missing helpers, unsupported codecs, and timeouts use the regular web path.
      return null;
    } finally {
      if (temp) await rm(temp, { recursive: true, force: true, maxRetries: 2 }).catch(() => {});
      active.delete(mode);
      // Keep at most one waiting request per mode. A newly selected file replaces it.
      const next = pending.get(mode);
      if (next) {
        pending.delete(mode);
        next.resolve(next.run());
      }
    }
  }
}

module.exports = { registerChatVideo };
