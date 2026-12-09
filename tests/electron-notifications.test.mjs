import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { createDesktopNotifications } from "../electron/notifications/main.js";

function fixture() {
  const windows = [];
  const opened = [];
  const area = { x: -1280, y: 120, width: 1280, height: 860 };
  const display = { id: 2, workArea: area };
  const ipcMain = new EventEmitter();
  const screen = Object.assign(new EventEmitter(), { getAllDisplays: () => [display] });

  class BrowserWindow extends EventEmitter {
    constructor({ width, height }) {
      super();
      this.bounds = { x: 0, y: 0, width, height };
      this.visible = false;
      this.destroyed = false;
      this.webContents = {
        setWindowOpenHandler() {},
        on() {},
        send: (event, data) => { if (event === "desktop-toast:render") this.data = data; },
      };
      this.loaded = new Promise((resolve) => { this.finishLoading = resolve; });
      windows.push(this);
    }

    loadFile() { return this.loaded; }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    setPosition(x, y) { Object.assign(this.bounds, { x, y }); }
    showInactive() { this.visible = true; }
    destroy() {
      this.destroyed = true;
      this.visible = false;
      this.emit("closed");
    }
  }

  const notifications = createDesktopNotifications({
    BrowserWindow, ipcMain, screen, getDisplay: () => display, onOpen: (id) => opened.push(id),
  });
  const show = (chatId, body = chatId) => notifications.show({ chatId, title: "Alice", body });
  const send = (window, action) => ipcMain.emit("desktop-toast:action", { sender: window.webContents }, action);
  return { notifications, windows, opened, display, screen, ipcMain, show, send };
}

test("notification windows wait for their renderer and stack from the work area's bottom-right", async (t) => {
  const { notifications, windows, display, screen, show } = fixture();
  t.after(() => notifications.dispose());
  show("first");
  show("second");
  assert.equal(windows[0].visible, false);
  windows.forEach((window) => window.finishLoading());
  await Promise.resolve();
  const [first, second] = windows;
  assert.equal(first.visible, true);
  assert.equal(second.visible, true);
  assert.equal(second.bounds.x + second.bounds.width, -8);
  assert.equal(second.bounds.y + second.bounds.height, 972);
  assert.equal(second.bounds.y - first.bounds.y - first.bounds.height, 8);
  display.workArea.height -= 40;
  screen.emit("display-metrics-changed");
  assert.equal(second.bounds.y + second.bounds.height, 932);
});

test("the newest message updates its chat, and close or open only removes the matching card", async (t) => {
  const { notifications, windows, opened, ipcMain, show, send } = fixture();
  t.after(() => notifications.dispose());
  show("first");
  show("second");
  windows.forEach((window) => window.finishLoading());
  await Promise.resolve();
  show("first", "Latest message");
  assert.equal(windows.length, 2);
  assert.equal(windows[0].data.body, "Latest message");
  assert.ok(windows[0].bounds.y > windows[1].bounds.y);
  ipcMain.emit("desktop-toast:action", { sender: {} }, "open");
  assert.deepEqual(opened, []);
  send(windows[1], "dismiss");
  assert.equal(windows[0].visible, true);
  send(windows[0], "open");
  assert.deepEqual(opened, ["first"]);
  assert.ok(windows.every((window) => window.destroyed));
});

test("only three recent chats are shown and a late page load cannot resurrect an evicted toast", async (t) => {
  const { notifications, windows, show } = fixture();
  t.after(() => notifications.dispose());
  ["one", "two", "three", "four"].forEach((chat) => show(chat));
  assert.equal(windows[0].destroyed, true);
  windows.forEach((window) => window.finishLoading());
  await Promise.resolve();
  assert.deepEqual(windows.filter((window) => window.visible).map((window) => window.data.chatId), ["two", "three", "four"]);
});

test("refreshing one chat renews its timer while hovering pauses only that card", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { notifications, windows, show, send } = fixture();
  t.after(() => notifications.dispose());
  show("first");
  show("second");
  windows.forEach((window) => window.finishLoading());
  await Promise.resolve();
  t.mock.timers.tick(5000);
  show("first", "Latest");
  t.mock.timers.tick(1000);
  assert.equal(windows[1].destroyed, true);
  assert.equal(windows[0].visible, true);
  send(windows[0], "enter");
  t.mock.timers.tick(10000);
  assert.equal(windows[0].visible, true);
  send(windows[0], "leave");
  t.mock.timers.tick(6000);
  assert.equal(windows[0].destroyed, true);
});
