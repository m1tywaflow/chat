// eslint-disable-next-line @typescript-eslint/no-require-imports -- Sandboxed Electron preload uses CommonJS.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopToast", {
  onRender(callback) {
    ipcRenderer.on("desktop-toast:render", (_event, data) => callback(data));
  },
  act(action) {
    ipcRenderer.send("desktop-toast:action", action);
  },
});
