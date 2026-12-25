const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  ipcMain,
  screen,
  session,
  desktopCapturer,
  shell,
} = require("electron");
const path = require("path");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron's main entry point is CommonJS.
const { createDesktopNotifications } = require("./notifications/main");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron's main entry point is CommonJS.
const { createDiagnostics } = require("./diagnostics");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron's main entry point is CommonJS.
const { registerChatVideo } = require("./chat-video");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- The package carries the diagnostic build flag.
const { nexoDiagnostics } = require("../package.json");

app.disableHardwareAcceleration();

let mainWindow;
let tray;
let desktopNotifications;
let pickerWindow = null;
let diagnostics;

let unreadCount = 0;

const isDev = !app.isPackaged;

const APP_URL = isDev
  ? "http://localhost:3000"
  : "https://chat-vert-nu-34.vercel.app/";
const APP_ORIGIN = new URL(APP_URL).origin;

registerChatVideo({ app, ipcMain, getWindow: () => mainWindow, appUrl: APP_URL });

const APP_ICON = path.join(
  __dirname,
  process.platform === "win32" ? "icons/icon.ico" : "icons/32x32.png"
);
const TRAY_ICON = path.join(__dirname, "icons/tray.png");
const TRAY_ICON_UNREAD = path.join(__dirname, "icons/tray-unread.png");

const ALLOWED_PERMISSIONS = new Set([
  "media",
  "display-capture",
  "fullscreen",
  "clipboard-sanitized-write",
]);

function isAppUrl(url) {
  const parsed = URL.parse(url);
  return parsed?.origin === APP_ORIGIN && !parsed.username && !parsed.password &&
    (parsed.protocol === "https:" || parsed.protocol === "http:");
}

function isAppContents(contents) {
  return Boolean(mainWindow && !mainWindow.isDestroyed() &&
    contents === mainWindow.webContents && isAppUrl(contents.getURL()));
}

function isAppFrame(frame) {
  return Boolean(frame && mainWindow && !mainWindow.isDestroyed() &&
    frame === mainWindow.webContents.mainFrame && isAppUrl(frame.url));
}

function isAppMessage(event) {
  return isAppContents(event.sender) && isAppFrame(event.senderFrame);
}

function loadTrayIcon(iconPath, fallbackPath) {
  const icon = nativeImage.createFromPath(iconPath);
  return icon.isEmpty() ? nativeImage.createFromPath(fallbackPath) : icon;
}

function updateTrayIcon() {
  if (!tray) return;

  const icon = loadTrayIcon(unreadCount > 0 ? TRAY_ICON_UNREAD : TRAY_ICON, APP_ICON);
  if (!icon.isEmpty()) tray.setImage(icon);
  tray.setToolTip(unreadCount > 0 ? `Chat • ${unreadCount} unread` : "Chat");
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: "#0d0b14",
    icon: APP_ICON,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
    frame: false,
    autoHideMenuBar: true,
  });
  const contents = mainWindow.webContents;
  const guardNavigation = (event) => {
    if (event.isMainFrame && !isAppUrl(event.url)) event.preventDefault();
  };
  contents.on("will-frame-navigate", guardNavigation);
  contents.on("will-redirect", guardNavigation);
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    const link = URL.parse(url);
    if (isAppContents(contents) && link &&
        (link.protocol === "https:" || link.protocol === "http:") &&
        !link.username && !link.password) {
      void shell.openExternal(link.href).catch(() => console.warn("[navigation] Could not open link"));
    }
    return { action: "deny" };
  });
  diagnostics?.watch(mainWindow.webContents);
  mainWindow.on("maximize", () => {
    mainWindow.webContents.send("window-maximized-change", true);
  });

  mainWindow.on("unmaximize", () => {
    mainWindow.webContents.send("window-maximized-change", false);
  });

  mainWindow.on("app-command", (event, command) => {
    if (command !== "browser-backward") return;
    const history = mainWindow.webContents.navigationHistory;
    if (history.canGoBack()) {
      event.preventDefault();
      history.goBack();
    }
  });

  mainWindow.loadURL(APP_URL).catch((err) => {
    console.error("[loadURL] failed to start load:", err);
  });

  mainWindow.webContents.on(
    "did-fail-load",
    (_e, errorCode, errorDescription, validatedURL) => {
      console.error(
        "[did-fail-load]",
        errorCode,
        errorDescription,
        validatedURL
      );
    }
  );

  mainWindow.webContents.on("render-process-gone", (_e, details) => {
    console.error("[render-process-gone]", details);
  });

  mainWindow.webContents.on("unresponsive", () => {
    console.error("[renderer] became unresponsive");
  });

  function broadcastVisibility() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.webContents || mainWindow.webContents.isDestroyed()) return;
    const visible = mainWindow.isVisible() && mainWindow.isFocused();
    mainWindow.webContents.send("window-visibility-changed", visible);
  }

  mainWindow.on("show", broadcastVisibility);
  mainWindow.on("hide", broadcastVisibility);
  mainWindow.on("focus", broadcastVisibility);
  mainWindow.on("blur", broadcastVisibility);
  mainWindow.webContents.once("did-finish-load", broadcastVisibility);

  mainWindow.on("close", (e) => {
    if (!app.isQuiting && tray && !tray.isDestroyed()) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    if (!app.isQuiting && (!tray || tray.isDestroyed())) app.quit();
  });

  mainWindow.on("focus", () => {
    unreadCount = 0;
    updateTrayIcon();
    mainWindow.flashFrame(false);
  });
}

ipcMain.on("window-minimize", (event) => {
  if (isAppMessage(event)) {
    mainWindow.minimize();
  }
});

ipcMain.on("window-maximize", (event) => {
  if (!isAppMessage(event)) return;

  mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
});

ipcMain.on("window-close", (event) => {
  if (isAppMessage(event)) {
    mainWindow.close();
  }
});

ipcMain.handle("window-is-maximized", (event) => {
  return isAppMessage(event) && mainWindow.isMaximized();
});

function pickDisplaySource(sources, canShareAudio) {
  return new Promise((resolve) => {
    if (pickerWindow && !pickerWindow.isDestroyed()) {
      pickerWindow.close();
    }

    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      ipcMain.removeListener("screen-picker-choice", onChoice);
      if (pickerWindow === win) pickerWindow = null;
      if (!win.isDestroyed()) win.close();
      resolve(result);
    };

    const onChoice = (event, payload) => {
      if (win.isDestroyed() || event.sender !== win.webContents ||
          event.senderFrame !== win.webContents.mainFrame) return;
      const source = sources.find((item) => item.id === payload?.id);
      finish(source ? { source, audio: canShareAudio && payload.audio === true } : null);
    };

    const items = sources.map((s) => ({
      id: s.id,
      name: s.name,
      thumb: s.thumbnail.isEmpty()
        ? ""
        : "data:image/jpeg;base64," + s.thumbnail.toJPEG(70).toString("base64"),
      icon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : null,
    }));

    const win = new BrowserWindow({
      width: 720,
      height: 520,
      parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
      modal: Boolean(mainWindow && !mainWindow.isDestroyed()),
      show: false,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      backgroundColor: "#0d0b17",
      webPreferences: {
        preload: path.join(__dirname, "screen-picker/preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    pickerWindow = win;
    ipcMain.on("screen-picker-choice", onChoice);
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event) => event.preventDefault());
    win.webContents.on("will-redirect", (event) => event.preventDefault());

    win.webContents.once("did-finish-load", () => {
      if (win.isDestroyed()) return;
      win.webContents.send("screen-picker-items", {
        items,
        canShareAudio,
      });
    });

    win.once("ready-to-show", () => {
      if (!win.isDestroyed()) win.show();
    });

    win.on("closed", () => finish(null));

    win
      .loadFile(path.join(__dirname, "screen-picker/index.html"))
      .catch((err) => {
        console.error("[picker loadURL] failed:", err);
        finish(null);
      });
  });
}

function setupSession() {
  const ses = session.defaultSession;

  ses.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(ALLOWED_PERMISSIONS.has(permission) && isAppContents(contents) &&
      details.isMainFrame && isAppUrl(details.requestingUrl));
  });

  ses.setPermissionCheckHandler((contents, permission, origin, details) =>
    ALLOWED_PERMISSIONS.has(permission) && isAppContents(contents) &&
    details.isMainFrame && isAppUrl(origin)
  );

  ses.setDisplayMediaRequestHandler(async (request, callback) => {
    if (!request.userGesture || !request.videoRequested ||
        !isAppUrl(request.securityOrigin) || !isAppFrame(request.frame)) {
      callback({});
      return;
    }
    const requestingUrl = request.frame.url;
    try {
      const sources = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: { width: 320, height: 180 },
        fetchWindowIcons: true,
      });

      const available = sources.filter((s) => s.name);
      if (!available.length) {
        callback({});
        return;
      }

      const canShareAudio = process.platform === "win32" && request.audioRequested;
      const choice = await pickDisplaySource(available, canShareAudio);
      if (!choice || !isAppFrame(request.frame) || request.frame.url !== requestingUrl) {
        callback({});
        return;
      }

      if (choice.audio) {
        callback({ video: choice.source, audio: "loopback" });
      } else {
        callback({ video: choice.source });
      }
    } catch (err) {
      console.error("[display-media] failed:", err);
      callback({});
    }
  });
}

function createTray() {
  const icon = loadTrayIcon(TRAY_ICON, APP_ICON);
  if (icon.isEmpty()) {
    console.error("[tray] No usable icon");
    return;
  }
  try {
    tray = new Tray(icon);
  } catch (error) {
    console.error("[tray] Failed to create tray:", error);
    return;
  }
  tray.setToolTip("Chat");

  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "Open",
        click() {
          mainWindow.show();
          mainWindow.focus();
        },
      },
      ...(diagnostics ? [{
        label: "Save diagnostic report",
        async click() {
          await diagnostics.sample(mainWindow?.webContents);
          shell.showItemInFolder(diagnostics.logPath);
        },
      }] : []),
      { type: "separator" },
      {
        label: "Quit",
        click() {
          app.isQuiting = true;
          app.quit();
        },
      },
    ])
  );

  tray.on("click", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
      mainWindow.focus();
    } else if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

ipcMain.on("new-message", (event, data) => {
  if (!isAppMessage(event)) return;
  if (typeof data?.chatId !== "string" || !data.chatId) return;

  unreadCount++;
  updateTrayIcon();

  desktopNotifications?.show({
    chatId: data.chatId,
    title: typeof data.title === "string" ? data.title : "",
    body: typeof data.body === "string" ? data.body : "",
    avatar: typeof data.avatar === "string" ? data.avatar : "",
  });
});

ipcMain.on("reset-unread", (event) => {
  if (!isAppMessage(event)) return;
  unreadCount = 0;
  updateTrayIcon();

  if (mainWindow) {
    mainWindow.flashFrame(false);
  }
});

function openChatFromNotification(chatId) {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send("open-chat", chatId);
}

if (nexoDiagnostics === true) {
  const directory = path.join(app.getPath("appData"), "chatik-diagnostics");
  diagnostics = createDiagnostics(app, directory);
  app.setPath("userData", directory);
  app.setPath("sessionData", directory);
}

app.whenReady().then(() => {
  setupSession();
  createWindow();
  createTray();
  desktopNotifications = createDesktopNotifications({
    BrowserWindow,
    ipcMain,
    screen,
    getDisplay: () => {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
        return screen.getDisplayMatching(mainWindow.getBounds());
      }
      return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    },
    onOpen: openChatFromNotification,
  });
});

app.on("before-quit", () => {
  app.isQuiting = true;
  desktopNotifications?.dispose();
});
