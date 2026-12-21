// export {};
// declare global {
//   interface Window {
//     electronAPI?: {
//       notifyNewMessage: (payload: {
//         title: string;
//         body: string;
//         chatId: string;
//       }) => void;
//       resetUnread: () => void;
//       onOpenChat: (callback: (chatId: string) => void) => void;
//       onNotification: (
//         callback: (data: {
//           title?: string;
//           body?: string;
//           chatId?: string;
//           avatar?: string;
//         }) => void
//       ) => void;
//       openChatFromNotification: (chatId: string) => void;
//       notifyToastCountChanged: (count: number) => void;
//       onWindowVisibilityChange: (callback: (visible: boolean) => void) => void;
//     };
//   }
// }

export {};

declare global {
  interface Window {
    electronAPI?: {
      prepareChatVideo?: (
        file: File,
        mode: "compress" | "poster",
      ) => Promise<{ data: Uint8Array<ArrayBuffer>; type: string } | null>;

      notifyNewMessage: (payload: {
        title: string;
        body: string;
        chatId: string;
        avatar?: string;
      }) => void;

      resetUnread: () => void;

      onOpenChat: (callback: (chatId: string) => void) => () => void;

      onNotification: (
        callback: (data: {
          title?: string;
          body?: string;
          chatId?: string;
          avatar?: string;
        }) => void
      ) => void;

      openChatFromNotification: (chatId: string) => void;

      notifyToastCountChanged: (count: number) => void;

      onWindowVisibilityChange: (
        callback: (visible: boolean) => void
      ) => () => void;

      // Window controls
      minimizeWindow: () => void;
      maximizeWindow: () => void;
      closeWindow: () => void;
      isWindowMaximized: () => Promise<boolean>;
      onWindowMaximizedChange: (
        callback: (maximized: boolean) => void
      ) => () => void;
    };
  }
}
