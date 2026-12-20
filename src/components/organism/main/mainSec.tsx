// "use client";

// import Header from "../header/header";
// import SideBar from "../side-bar/SideBar";
// import ChatWindow from "../chat-window/ChatWindow";
// import ChannelWindow from "../channel/ChannelWindow";
// import GroupWindow from "../group/groupWindow";
// import PostCommentsView from "../channel/PostCommentsView";
// import { useChannelStore } from "@/store/channel-store";
// import { useGroupStore } from "@/store/group-store";
// import { useCallStore } from "@/store/call-store";
// import { useCurrentUser } from "@/hooks/useCurrentUser";
// import { useCallListener } from "@/hooks/useCallListener";
// import IncomingCallModal from "../calls/IncomingCallModal";
// import CallWindow from "../calls/CallWindow";

// export default function MainSection() {
//   const activeChannelId = useChannelStore((s) => s.activeChannelId);
//   const activeCommentsPostId = useChannelStore((s) => s.activeCommentsPostId);
//   const activeGroupId = useGroupStore((s) => s.activeGroupId);
//   const { firebaseUser } = useCurrentUser();
//   const activeCallId = useCallStore((s) => s.activeCall?.id);

//   useCallListener(firebaseUser?.uid);

//   return (
//     <section className="w-full mx-auto h-screen flex flex-col">
//       <Header />

//       <div className="flex flex-1 h-screen overflow-hidden min-w-0">
//         <SideBar />
//         {activeGroupId && firebaseUser ? (
//           <div className="flex-1 min-w-0 overflow-hidden">
//             <GroupWindow />
//           </div>
//         ) : activeChannelId && firebaseUser ? (
//           activeCommentsPostId ? (
//             <div className="flex-1 min-w-0 overflow-hidden">
//               <PostCommentsView
//                 channelId={activeChannelId}
//                 postId={activeCommentsPostId}
//                 myUid={firebaseUser.uid}
//               />
//             </div>
//           ) : (
//             <div className="flex-1 min-w-0 overflow-hidden">
//               <ChannelWindow
//                 channelId={activeChannelId}
//                 myUid={firebaseUser.uid}
//               />
//             </div>
//           )
//         ) : (
//           <div className="flex-1 min-w-0 overflow-hidden">
//             <ChatWindow />
//           </div>
//         )}
//       </div>

//       <IncomingCallModal />
//       <CallWindow key={activeCallId} />
//     </section>
//   );
// }

"use client";

import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useRef } from "react";
import Header from "../header/header";
import SideBar from "../side-bar/SideBar";
import ChatWindow from "../chat-window/ChatWindow";
import ChannelWindow from "../channel/ChannelWindow";
import GroupWindow from "../group/groupWindow";
import PostCommentsView from "../channel/PostCommentsView";
import ChatStickerLayout from "../chat-window/ChatStickerLayout";
import { useChannelStore } from "@/store/channel-store";
import { useChatStore } from "@/store/chat-store";
import { useGroupStore } from "@/store/group-store";
import { useWindowVisibilityStore } from "@/store/window-visibility-store";
import { useCallStore } from "@/store/call-store";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useCallListener } from "@/hooks/useCallListener";
import { useResizableSidebar } from "@/hooks/useResizableSidebar";
import { openConversation } from "@/lib/mergeConversations";
import { preloadStickerPreviews } from "@/lib/stickerPackClient";
import IncomingCallModal from "../calls/IncomingCallModal";

const CallWindow = dynamic(() => import("../calls/CallWindow"), { ssr: false });

export default function MainSection() {
  const activeChatId = useChatStore((s) => s.activeChatId);
  const activeChannelId = useChannelStore((s) => s.activeChannelId);
  const activeCommentsPostId = useChannelStore((s) => s.activeCommentsPostId);
  const activeGroupId = useGroupStore((s) => s.activeGroupId);
  const { firebaseUser } = useCurrentUser();
  const uid = firebaseUser?.uid;
  const activeCallId = useCallStore((s) => s.activeCall?.id);
  const hasActiveConversation = Boolean(activeChatId || activeGroupId || activeChannelId || activeCommentsPostId);
  const goingBack = useRef(false);

  useCallListener(firebaseUser?.uid);

  const { width: sidebarWidth, isDragging, onHandleMouseDown } = useResizableSidebar();

  useEffect(() => {
    if (!uid) return;
    const warm = () => { void preloadStickerPreviews().catch(() => {}); };
    if (typeof window.requestIdleCallback === "function") {
      const request = window.requestIdleCallback(warm, { timeout: 800 });
      return () => window.cancelIdleCallback(request);
    }
    const timer = window.setTimeout(warm, 150);
    return () => window.clearTimeout(timer);
  }, [uid]);

  useLayoutEffect(() => {
    let electronVisible = true;
    const syncVisibility = () => {
      useWindowVisibilityStore.getState().setVisible(electronVisible && !document.hidden && document.hasFocus());
    };
    const unsubscribe = window.electronAPI?.onWindowVisibilityChange?.((visible) => {
      electronVisible = visible;
      syncVisibility();
    });
    document.addEventListener("visibilitychange", syncVisibility);
    window.addEventListener("focus", syncVisibility);
    window.addEventListener("blur", syncVisibility);
    syncVisibility();
    return () => {
      unsubscribe?.();
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("focus", syncVisibility);
      window.removeEventListener("blur", syncVisibility);
    };
  }, []);

  useLayoutEffect(() => {
    function handleHistoryChange(event: PopStateEvent) {
      goingBack.current = false;
      if (hasActiveConversation && !event.state?.nexoConversationOpen) {
        openConversation(null, null);
      }
    }

    window.addEventListener("popstate", handleHistoryChange);
    // Keep a single Back step to the overview, even when switching between conversations.
    if (hasActiveConversation && !window.history.state?.nexoConversationOpen) {
      window.history.pushState({ ...window.history.state, nexoConversationOpen: true }, "");
    }
    return () => window.removeEventListener("popstate", handleHistoryChange);
  }, [hasActiveConversation]);

  function goBackToConversations() {
    if (goingBack.current) return;
    if (!window.history.state?.nexoConversationOpen) {
      openConversation(null, null);
      return;
    }
    goingBack.current = true;
    window.history.back();
  }

  return (
    <section className="w-full mx-auto h-screen flex flex-col">
      <Header onBackToConversations={hasActiveConversation ? goBackToConversations : undefined} />

      <div className="flex flex-1 h-screen overflow-hidden min-w-0">
        <div
          style={{ width: sidebarWidth }}
          className={`relative flex-none h-full overflow-hidden ${isDragging ? "" : "transition-[width] duration-100"
            }`}
        >
          <SideBar />

          <div
            onMouseDown={onHandleMouseDown}
            className={`absolute top-0 right-0 h-full w-1 cursor-col-resize z-20 ${isDragging ? "bg-[#7c5cff]/60" : "bg-transparent hover:bg-[#7c5cff]/30"
              } transition-colors`}
          >
            {/* хитбокс шире полоски, чтобы легче было поймать курсором */}
            <div className="absolute top-0 -right-1.5 w-4 h-full" />
          </div>
        </div>

        {activeGroupId && firebaseUser ? (
          <div className="flex-1 min-w-0 overflow-hidden">
            <GroupWindow />
          </div>
        ) : activeChannelId && firebaseUser ? (
          <div className="relative flex-1 min-w-0 overflow-hidden">
            <div className={activeCommentsPostId ? "h-full invisible" : "h-full"} inert={!!activeCommentsPostId}>
              <ChatStickerLayout>
                <ChannelWindow
                  key={`${firebaseUser.uid}/${activeChannelId}`}
                  channelId={activeChannelId}
                  myUid={firebaseUser.uid}
                  isFeedVisible={!activeCommentsPostId}
                />
              </ChatStickerLayout>
            </div>
            {activeCommentsPostId && (
              <div className="absolute inset-0">
                <ChatStickerLayout>
                  <PostCommentsView
                    key={`${activeChannelId}:${activeCommentsPostId}`}
                    channelId={activeChannelId}
                    postId={activeCommentsPostId}
                    myUid={firebaseUser.uid}
                  />
                </ChatStickerLayout>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 min-w-0 overflow-hidden">
            <ChatWindow />
          </div>
        )}
      </div>

      <IncomingCallModal />
      {activeCallId && <CallWindow />}
    </section>
  );
}
