const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  notifyNewMessage(data) {
    ipcRenderer.send("new-message", data);
  },

  onNotification(callback) {
    ipcRenderer.on("show-notification", (_, data) => {
      callback(data);
    });
  },

  resetUnread() {
    ipcRenderer.send("reset-unread");
  },

  onOpenChat(callback) {
    const listener = (_, chatId) => callback(chatId);
    ipcRenderer.on("open-chat", listener);
    return () => ipcRenderer.removeListener("open-chat", listener);
  },

  openChatFromNotification(chatId) {
    ipcRenderer.send("open-chat-request", chatId);
  },

  notifyToastCountChanged(count) {
    ipcRenderer.send("toast-count-changed", count);
  },

  onWindowVisibilityChange(callback) {
    const listener = (_, visible) => {
      callback(visible);
    };
    ipcRenderer.on("window-visibility-changed", listener);

    return () => {
      ipcRenderer.removeListener("window-visibility-changed", listener);
    };
  },

  minimizeWindow() {
    ipcRenderer.send("window-minimize");
  },

  maximizeWindow() {
    ipcRenderer.send("window-maximize");
  },

  closeWindow() {
    ipcRenderer.send("window-close");
  },

  async isWindowMaximized() {
    return ipcRenderer.invoke("window-is-maximized");
  },

  onWindowMaximizedChange(callback) {
    const listener = (_, maximized) => callback(maximized);
    ipcRenderer.on("window-maximized-change", listener);

    return () => {
      ipcRenderer.removeListener("window-maximized-change", listener);
    };
  },
});
