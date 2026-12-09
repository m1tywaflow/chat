// eslint-disable-next-line @typescript-eslint/no-require-imports -- Loaded by the CommonJS Electron main process.
const path = require("node:path");

const WIDTH = 336;
const HEIGHT = 82;
const GAP = 8;
const MARGIN = 8;
const LIFETIME = 6000;
const MAX_VISIBLE = 3;
const DISPLAY_EVENTS = ["display-added", "display-removed", "display-metrics-changed"];

function createDesktopNotifications({ BrowserWindow, ipcMain, screen, getDisplay, onOpen }) {
  const toasts = [];
  let displayId;

  function displayForStack() {
    const display = screen.getAllDisplays().find(({ id }) => id === displayId) ?? getDisplay();
    displayId = display.id;
    return display;
  }

  function reposition() {
    if (!toasts.length) {
      displayId = undefined;
      return;
    }

    const { workArea } = displayForStack();
    const maxVisible = Math.max(1, Math.min(MAX_VISIBLE,
      Math.floor((workArea.height - 2 * MARGIN + GAP) / (HEIGHT + GAP))));
    while (toasts.length > maxVisible) remove(toasts[0]);

    const x = Math.max(workArea.x, workArea.x + workArea.width - WIDTH - MARGIN);
    const bottom = workArea.y + workArea.height - MARGIN;
    toasts.forEach(({ window }, index) => {
      const y = bottom - HEIGHT - (toasts.length - index - 1) * (HEIGHT + GAP);
      window.setPosition(x, Math.max(workArea.y, y));
    });
  }

  function remove(toast) {
    const index = toasts.indexOf(toast);
    if (index < 0) return;
    toasts.splice(index, 1);
    clearTimeout(toast.timer);
    if (!toast.window.isDestroyed()) toast.window.destroy();
  }

  function dismiss(toast) {
    remove(toast);
    reposition();
  }

  function restartTimer(toast) {
    clearTimeout(toast.timer);
    if (!toast.hovered) toast.timer = setTimeout(() => dismiss(toast), LIFETIME);
  }

  function displayToast(toast) {
    if (!toast.ready || toast.window.isDestroyed()) return;
    toast.window.webContents.send("desktop-toast:render", toast.data);
    if (!toast.window.isVisible()) toast.window.showInactive();
    restartTimer(toast);
  }

  function show(data) {
    const index = toasts.findIndex((toast) => toast.data.chatId === data.chatId);
    if (index >= 0) {
      const [toast] = toasts.splice(index, 1);
      toast.data = data;
      toasts.push(toast);
      reposition();
      displayToast(toast);
      return;
    }

    if (toasts.length === MAX_VISIBLE) remove(toasts[0]);
    const window = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      hasShadow: false,
      focusable: false,
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const toast = { window, data, ready: false, hovered: false, timer: null };
    toasts.push(toast);
    reposition();
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.on("closed", () => {
      if (toasts.includes(toast)) dismiss(toast);
    });
    window.loadFile(path.join(__dirname, "index.html"))
      .then(() => {
        if (window.isDestroyed()) return;
        toast.ready = true;
        displayToast(toast);
      })
      .catch((error) => {
        if (window.isDestroyed()) return;
        console.error("[desktop notification] Failed to load", error);
        dismiss(toast);
      });
  }

  function onAction(event, action) {
    const toast = toasts.find(({ window }) => window.webContents === event.sender);
    if (!toast?.ready) return;

    if (action === "enter" || action === "leave") {
      toast.hovered = action === "enter";
      restartTimer(toast);
    } else if (action === "dismiss" || action === "open") {
      dismiss(toast);
      if (action === "open") onOpen(toast.data.chatId);
    }
  }

  ipcMain.on("desktop-toast:action", onAction);
  for (const event of DISPLAY_EVENTS) screen.on(event, reposition);

  return {
    show,
    dispose() {
      ipcMain.removeListener("desktop-toast:action", onAction);
      for (const event of DISPLAY_EVENTS) screen.removeListener(event, reposition);
      for (const toast of [...toasts]) remove(toast);
      displayId = undefined;
    },
  };
}

module.exports = { createDesktopNotifications };
