"use client";

import { useEffect } from "react";
import { auth } from "@/lib/firebase";
import { markConversationReadThrough } from "@/lib/firestore/conversationUnread";
import { getMessageTime } from "@/lib/messageSearchDates";
import type { UnreadConversation } from "@/lib/conversationUnread";
import { useChatStore } from "@/store/chat-store";
import { useChannelStore } from "@/store/channel-store";
import { useGroupStore } from "@/store/group-store";
import { useWindowVisibilityStore } from "@/store/window-visibility-store";

export function canMarkConversationRead(kind: UnreadConversation, id: string, uid: string) {
  if (auth.currentUser?.uid !== uid || !useWindowVisibilityStore.getState().isVisible ||
      document.hidden || !document.hasFocus()) return false;

  const { activeGroupId } = useGroupStore.getState();
  if (activeGroupId) return kind === "group" && activeGroupId === id;
  const { activeChannelId, activeCommentsPostId } = useChannelStore.getState();
  if (activeChannelId) return kind === "channel" && activeChannelId === id && !activeCommentsPostId;
  return kind === "chat" && useChatStore.getState().activeChatId === id;
}

export function useConversationUnread(
  kind: UnreadConversation,
  id: string | null,
  uid: string | null,
  isVisible: boolean,
  latestLoaded: { id: string; createdAt?: unknown } | null | undefined,
  unreadCount: number,
  mentionCount = 0,
) {
  const newestLoadedId = latestLoaded?.id;
  const through = getMessageTime(latestLoaded?.createdAt);
  useEffect(() => {
    if (!id || !uid || !isVisible || !newestLoadedId || through === null ||
        (unreadCount <= 0 && mentionCount <= 0)) return;
    let active = true;
    let pending = false;
    const isCurrent = () => active && canMarkConversationRead(kind, id, uid);

    const syncUnread = async () => {
      if (pending || !isCurrent()) return;
      pending = true;
      try {
        await markConversationReadThrough(kind, id, uid, newestLoadedId, through, isCurrent);
      } catch (error) {
        if (isCurrent()) console.warn("Couldn’t update unread messages:", error);
      } finally {
        pending = false;
      }
    };

    void syncUnread();
    window.addEventListener("online", syncUnread);
    return () => {
      active = false;
      window.removeEventListener("online", syncUnread);
    };
  }, [kind, id, uid, isVisible, newestLoadedId, through, unreadCount, mentionCount]);
}
