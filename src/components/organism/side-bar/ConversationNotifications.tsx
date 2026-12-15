"use client";

import { useEffect, useEffectEvent, useState } from "react";
import {
  collection, doc, getDoc, limitToLast, onSnapshot, orderBy, query,
  startAfter, type CollectionReference, type QueryDocumentSnapshot,
} from "firebase/firestore";
import { Bell, X } from "lucide-react";
import { auth, db } from "@/lib/firebase";
import { extractMentionUsernames } from "@/lib/mentions";
import { openConversation } from "@/lib/mergeConversations";
import { canMarkConversationRead } from "@/hooks/useConversationUnread";
import { useChannelStore } from "@/store/channel-store";
import { useWindowVisibilityStore } from "@/store/window-visibility-store";
import type { Group } from "@/types/group";
import type { Channel } from "@/types/channel";

import type { NotificationKind, NotificationMode } from "./useNotificationModes";

type WatchedKind = Exclude<NotificationKind, "chat">;
type Destination = { kind: NotificationKind; id: string; postId?: string };
type Incoming = { authorId: string; text?: string; mentionedMemberIds?: string[]; replyToUid?: string; postId?: string; preview?: string };
type Alert = Destination & { title: string; body: string; avatar?: string };

function subscribeToNewDocuments(
  ref: CollectionReference,
  deliver: (document: QueryDocumentSnapshot) => void,
) {
  let stopIncoming: (() => void) | undefined;
  const ordered = query(ref, orderBy("createdAt", "asc"));
  const warn = (error: unknown) => console.warn("Notification listener failed:", error);

  // Start after the newest server document so opening Nexo doesn't alert for existing history.
  const stopInitial = onSnapshot(query(ordered, limitToLast(1)), { includeMetadataChanges: true }, (initial) => {
    if (initial.metadata.fromCache) return;
    stopInitial();
    const latest = initial.docs[0];
    const incoming = latest ? query(ordered, startAfter(latest)) : ordered;
    let firstServerSnapshot = true;
    stopIncoming = onSnapshot(incoming, { includeMetadataChanges: true }, (snapshot) => {
      if (snapshot.metadata.fromCache) return;
      const added = firstServerSnapshot
        ? snapshot.docs
        : snapshot.docChanges().filter((change) => change.type === "added").map((change) => change.doc);
      firstServerSnapshot = false;
      for (const item of added) deliver(item);
    }, warn);
  }, warn);

  return () => {
    stopInitial();
    stopIncoming?.();
  };
}

function openDestination({ kind, id, postId }: Destination) {
  openConversation(kind, id);
  if (kind === "channel" && postId) useChannelStore.getState().openPostComments(postId);
}

const DESTINATION_PREFIX = "nexo-notification:";

function encodeDestination({ kind, id, postId = "" }: Destination) {
  if (kind === "chat") return id;
  return DESTINATION_PREFIX + [kind, id, postId].map(encodeURIComponent).join(":");
}

export function openNotificationDestination(chatId: string) {
  if (!chatId.startsWith(DESTINATION_PREFIX)) {
    openConversation("chat", chatId);
    return;
  }
  try {
    const [kind, id, postId] = chatId.slice(DESTINATION_PREFIX.length).split(":").map(decodeURIComponent);
    if ((kind === "group" || kind === "channel") && id) openDestination({ kind, id, postId });
  } catch {
    // An invalid destination is ignored.
  }
}

function ConversationListener({ kind, item, mode, uid, username, onAlert }: {
  kind: WatchedKind; item: Group | Channel; mode: NotificationMode; uid: string; username: string; onAlert: (alert: Alert) => void;
}) {
  const { id } = item;
  const enabled = mode !== "muted";
  const deliver = useEffectEvent((message: Incoming) => {
    if (auth.currentUser?.uid !== uid || mode === "muted" || message.authorId === uid) return;
    if (mode === "mentions" && message.replyToUid !== uid && !message.mentionedMemberIds?.includes(uid) &&
        !extractMentionUsernames(message.text ?? "").includes(username.toLowerCase())) return;
    if (message.postId) {
      const channel = useChannelStore.getState();
      if (channel.activeChannelId === id && channel.activeCommentsPostId === message.postId &&
          useWindowVisibilityStore.getState().isVisible && !document.hidden && document.hasFocus()) return;
    } else if (canMarkConversationRead(kind, id, uid)) return;
    onAlert({
      kind, id, postId: message.postId,
      title: item.name, avatar: item.avatarUrl ?? undefined,
      body: message.text?.trim().slice(0, 180) || message.preview || "New activity",
    });
  });

  useEffect(() => {
    if (!enabled) return;
    if (kind === "group") {
      return subscribeToNewDocuments(collection(db, "groups", id, "messages"), (snap) => {
        const data = snap.data();
        deliver({
          authorId: data.senderId, text: data.text, mentionedMemberIds: data.mentionedMemberIds,
          replyToUid: data.replyTo?.senderId, preview: data.imageUrl ? "Photo" : data.voiceUrl ? "Voice message" : data.poll?.question,
        });
      });
    }
    let active = true;
    const ref = doc(db, "channels", id);
    const stopPosts = subscribeToNewDocuments(collection(ref, "posts"), (snap) => {
      const data = snap.data();
      deliver({ authorId: data.authorId, text: data.text, preview: data.imageUrl ? "Photo" : data.poll?.question || "New post" });
    });
    const stopComments = subscribeToNewDocuments(collection(ref, "commentActivity"), (snap) => {
      const activity = snap.data();
      if (activity.authorId === uid || typeof activity.postId !== "string") return;
      const postRef = doc(ref, "posts", activity.postId);
      void Promise.all([getDoc(postRef), getDoc(doc(postRef, "comments", snap.id))]).then(([post, comment]) => {
        if (!active || !post.exists() || !comment.exists()) return;
        const data = comment.data();
        deliver({
          authorId: data.authorId, text: data.text, postId: post.id,
          replyToUid: data.replyTo?.authorId ?? post.data().authorId,
          preview: data.imageUrl ? "Photo comment" : "New comment",
        });
      }).catch((error) => { if (active) console.warn("Couldn't load channel comment notification:", error); });
    });
    return () => { active = false; stopPosts(); stopComments(); };
  }, [enabled, kind, id, uid]);

  return null;
}

export function useConversationAlerts(uid: string | undefined) {
  const [current, setCurrent] = useState<{ uid: string; alert: Alert } | null>(null);
  const alert = current?.uid === uid ? current?.alert : undefined;
  useEffect(() => {
    if (!alert) return;
    const timeout = window.setTimeout(() => setCurrent(null), 6500);
    return () => window.clearTimeout(timeout);
  }, [alert]);

  function show(next: Alert) {
    if (!uid || auth.currentUser?.uid !== uid) return;
    if (window.electronAPI) {
      window.electronAPI.notifyNewMessage({
        title: next.title, body: next.body, chatId: encodeDestination(next), avatar: next.avatar,
      });
    } else {
      setCurrent({ uid, alert: next });
    }
  }

  return { alert, show, dismiss: () => setCurrent(null) };
}

export function ConversationNotifications({ uid, username, groups, channels, getMode, onAlert }: {
  uid: string; username: string; groups: Group[]; channels: Channel[];
  getMode: (kind: NotificationKind, id: string) => NotificationMode; onAlert: (alert: Alert) => void;
}) {
  return (
    <>
      {groups.map((item) => <ConversationListener key={`group:${item.id}`} kind="group" item={item} mode={getMode("group", item.id)} uid={uid} username={username} onAlert={onAlert} />)}
      {channels.map((item) => <ConversationListener key={`channel:${item.id}`} kind="channel" item={item} mode={getMode("channel", item.id)} uid={uid} username={username} onAlert={onAlert} />)}
    </>
  );
}

export function ConversationNotificationBanner({ alert, onDismiss }: {
  alert: Alert;
  onDismiss: () => void;
}) {
  return (
    <div role="group" aria-label="Conversation notification" className="fixed bottom-4 right-4 z-[1050] flex w-[min(22rem,calc(100%-2rem))] items-start gap-3 rounded-xl border border-white/10 bg-[#151223] px-4 py-3 text-white shadow-xl">
      <Bell size={17} aria-hidden="true" className="mt-1 shrink-0 text-violet-300" />
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { openDestination(alert); onDismiss(); }}>
        <span className="block truncate text-sm font-semibold">{alert.title}</span>
        <span className="block truncate text-sm text-zinc-300">{alert.body}</span>
      </button>
      <button type="button" aria-label="Dismiss notification" onClick={onDismiss}><X size={16} /></button>
    </div>
  );
}
