import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../electron/main.js", import.meta.url), "utf8");
const origin = "https://chat-vert-nu-34.vercel.app";

function harness() {
  const windows = [];
  const openedLinks = [];
  const ipc = new EventEmitter();
  ipc.handle = () => {};
  const session = {
    setPermissionRequestHandler(handler) { this.request = handler; },
    setPermissionCheckHandler(handler) { this.check = handler; },
    setDisplayMediaRequestHandler(handler) { this.capture = handler; },
  };
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.webContents = new EventEmitter();
      this.webContents.mainFrame = { url: "" };
      this.webContents.getURL = () => this.webContents.mainFrame.url;
      this.webContents.setWindowOpenHandler = (handler) => { this.open = handler; };
      this.webContents.send = () => {};
      windows.push(this);
    }
    isDestroyed() { return Boolean(this.destroyed); }
    async loadURL(url) { this.webContents.mainFrame.url = url; }
    async loadFile(file) { this.file = file; }
    minimize() { this.minimized = true; }
    close() {
      this.destroyed = true;
      this.emit("closed");
    }
  }
  const screenSource = { id: "screen:qa", name: "QA screen", thumbnail: { isEmpty: () => true } };
  const app = new EventEmitter();
  Object.assign(app, {
    isPackaged: true,
    disableHardwareAcceleration() {},
    whenReady: () => ({ then: (callback) => callback() }),
  });
  const modules = {
    "electron": {
      app, BrowserWindow, ipcMain: ipc, session: { defaultSession: session },
      nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
      desktopCapturer: { getSources: async () => [screenSource] },
      shell: { openExternal: async (url) => { openedLinks.push(url); } },
    },
    path,
    "./notifications/main": { createDesktopNotifications: () => ({}) },
    "./diagnostics": {},
    "./chat-video": { registerChatVideo() {} },
    "../package.json": {},
  };
  vm.runInNewContext(source, {
    require: (name) => modules[name],
    __dirname: "electron",
    console: { error() {}, warn() {} },
    URL,
    process: { platform: "win32" },
  });
  return { windows, openedLinks, ipc, session, screenSource, main: windows[0] };
}

test("the app window isolates the renderer, confines navigation and sends web links to the browser", () => {
  const { main, openedLinks } = harness();
  const preferences = main.options.webPreferences;
  assert.equal(preferences.sandbox, true);
  assert.equal(preferences.contextIsolation, true);
  assert.equal(preferences.nodeIntegration, false);

  function blocked(event, url) {
    let cancelled = false;
    main.webContents.emit(event, { url, isMainFrame: true, preventDefault: () => { cancelled = true; } });
    return cancelled;
  }
  assert.equal(blocked("will-frame-navigate", origin + "/settings"), false);
  assert.equal(blocked("will-frame-navigate", "https://example.test/"), true);
  assert.equal(blocked("will-redirect", "https://example.test/"), true);
  for (const url of ["https://example.test/", "file:///example", "custom:example", "https://user@example.test/"]) {
    assert.equal(main.open({ url }).action, "deny");
  }
  assert.deepEqual(openedLinks, ["https://example.test/"]);
});

test("native window actions and media permission are restricted to the trusted main frame", () => {
  const { main, ipc, session } = harness();
  const originDetails = { isMainFrame: true, requestingUrl: origin + "/" };
  let allowed;
  session.request(main.webContents, "media", (value) => { allowed = value; }, originDetails);
  assert.equal(allowed, true);
  assert.equal(session.check(main.webContents, "media", origin, originDetails), true);
  assert.equal(session.check(main.webContents, "media", origin, { isMainFrame: false }), false);
  assert.equal(session.check(main.webContents, "media", "https://example.test", originDetails), false);
  assert.equal(session.check({}, "media", origin, originDetails), false);
  assert.equal(session.check(main.webContents, "geolocation", origin, originDetails), false);
  ipc.emit("window-minimize", { sender: main.webContents, senderFrame: { url: origin } });
  assert.equal(main.minimized, undefined);
  ipc.emit("window-minimize", { sender: main.webContents, senderFrame: main.webContents.mainFrame });
  assert.equal(main.minimized, true);
});

test("screen capture requires a gesture and an isolated picker choice from its main frame", async () => {
  const { main, windows, session, ipc, screenSource } = harness();
  const trusted = { frame: main.webContents.mainFrame, securityOrigin: origin, videoRequested: true, audioRequested: true };
  const denied = await new Promise((resolve) => session.capture({ ...trusted, userGesture: false }, resolve));
  assert.equal(denied.video, undefined);
  assert.equal(windows.length, 1);
  const captured = new Promise((resolve) => session.capture({ ...trusted, userGesture: true }, resolve));
  await new Promise((resolve) => setImmediate(resolve));
  const picker = windows[1];
  assert.ok(picker.file.endsWith(path.join("screen-picker", "index.html")));
  assert.equal(picker.options.webPreferences.sandbox, true);
  assert.equal(picker.options.webPreferences.contextIsolation, true);
  assert.equal(picker.options.webPreferences.nodeIntegration, false);
  ipc.emit("screen-picker-choice", { sender: main.webContents, senderFrame: main.webContents.mainFrame }, { id: screenSource.id });
  assert.equal(picker.isDestroyed(), false);
  ipc.emit("screen-picker-choice", { sender: picker.webContents, senderFrame: picker.webContents.mainFrame }, { id: screenSource.id, audio: true });
  const choice = await captured;
  assert.equal(choice.video, screenSource);
  assert.equal(choice.audio, "loopback");
  assert.equal(picker.isDestroyed(), true);
});
