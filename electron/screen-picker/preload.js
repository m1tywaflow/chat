// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron runs the preload as CommonJS.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("screenPicker", {
  onItems(callback) {
    ipcRenderer.once("screen-picker-items", (_event, data) => callback(data));
  },
  choose(choice) {
    ipcRenderer.send("screen-picker-choice", choice);
  },
});
