import {
  collection,
  doc,
  setDoc,
  query,
  where,
  onSnapshot,
  orderBy,
  documentId,
  getDocs,
  updateDoc,
  serverTimestamp,
  increment,
  arrayUnion,
  arrayRemove,
  getDoc,
  getDocFromServer,
  limit,
  startAfter,
  runTransaction,
  writeBatch,
  FieldPath,
  deleteField,
} from "firebase/firestore";

import { auth, db } from "@/lib/firebase";
import type { ForwardableContent } from "@/types/forward";
import { buildForwardedFrom } from "@/lib/forwarding";
import { forwardChatMedia } from "@/lib/chatMediaClient";
import { callPreviewText, encodeCallPreview } from "@/lib/firestore/callLog";
import { getCustomEmoji } from "@/lib/customEmoji";
import { extractMentionUsernames } from "@/lib/mentions";
import { getUserById } from "@/lib/firestore/users";
import { createTimelineSnapshotReader, readCachedTimeline } from "./timelineSnapshot";
import { indexLoadedTimeline, subscribeToSearchableTimeline } from "./localSearchTimeline";
import {
  ensureSavedChat,
  getSavedChatId,
  getSavedParticipant,
} from "@/lib/savedChat";
import {
  releaseUser,
  retainUser,
  useUserCacheStore,
} from "@/store/user-cache-store";

export { searchUsers } from "@/lib/firestore/users";

export interface PinnedItem {
  id: string;
  text: string;
}

export function readPins(data: any): PinnedItem[] {
  if (Array.isArray(data?.pinnedMessages)) {
    return data.pinnedMessages
      .filter((p: any) => p && p.id)
      .map((p: any) => ({ id: p.id, text: p.text || "" }));
  }
  if (data?.pinnedMessage?.id) {
    return [{ id: data.pinnedMessage.id, text: data.pinnedMessage.text || "" }];
  }
  return [];
}

function buildPinPatch(next: PinnedItem[]) {
  return {
    pinnedMessages: next,
    pinnedMessage: next.length ? next[next.length - 1] : null,
  };
}

export function getChatId(uid1: string, uid2: string) {
  return [uid1, uid2].sort().join("_");
}
export async function setTyping(
  chatId: string,
  uid: string,
  isTyping: boolean
) {
  if (chatId === getSavedChatId(uid)) return;

  const ref = doc(db, "chats", chatId);

  await updateDoc(ref, {
    [`typing.${uid}`]: isTyping,
  });
}
export async function createOrGetChat(myUid: string, otherUid: string) {
  if (myUid === otherUid) {
    await ensureSavedChat(myUid);
    return getSavedChatId(myUid);
  }

  const chatId = [myUid, otherUid].sort().join("_");
  const chatRef = doc(db, "chats", chatId);

  try {
    if ((await getDocFromServer(chatRef)).exists()) return chatId;
  } catch (error) {
    // Rules also deny reading a chat that has not been created yet.
    if (!(error instanceof Error) || !("code" in error) || error.code !== "permission-denied") throw error;
  }

  await setDoc(
    chatRef,
    {
      id: chatId,
      participantIds: [myUid, otherUid],
      lastMessage: "",
      lastMessageTime: serverTimestamp(),
      updatedAt: serverTimestamp(),
      typing: {},
    },
    { merge: true }
  );

  return chatId;
}

export async function sendMessage(
  chatId: string,
  myUid: string,
  text: string,
  replyTo?: any,
  imageUrl?: string,
  imageWidth?: number | null,
  imageHeight?: number | null,
  messageId?: string
) {
  if (!chatId || !myUid || (!text.trim() && !imageUrl)) return;

  const [uid1, uid2] = chatId.split("_");
  const otherUid = uid1 === myUid ? uid2 : uid1;

  const isSaved = chatId === getSavedChatId(myUid);
  if (isSaved) await ensureSavedChat(myUid);

  const usernames = isSaved ? [] : extractMentionUsernames(text);
  const recipient = otherUid && usernames.length ? await getUserById(otherUid) : null;
  const mentionsRecipient = usernames.includes(recipient?.username?.toLowerCase() ?? "");
  const chatRef = doc(db, "chats", chatId);
  const messages = collection(chatRef, "messages");
  const docRef = messageId ? doc(messages, messageId) : doc(messages);
  const messageData = {
    senderId: myUid,
    text: text.trim(),
    imageUrl: imageUrl || null,
    ...(imageUrl && imageWidth && imageHeight
      ? { imageWidth, imageHeight }
      : {}),
    createdAt: serverTimestamp(),
    replyTo: replyTo
      ? {
          id: replyTo.id,
          text: replyTo.text ?? "",
          senderId: replyTo.senderId ?? null,
          imageUrl: replyTo.imageUrl || null,
        }
      : null,
  };

  const chatUpdate: Record<string, any> = {
    lastMessage: imageUrl && !text.trim() ? "📷 Photo" : text.trim(),
    lastMessageTime: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (!isSaved && otherUid && otherUid !== myUid) {
    chatUpdate[`unreadCount.${otherUid}`] = increment(1);
    if (mentionsRecipient) {
      chatUpdate[`unreadMentionCounts.${otherUid}`] = increment(1);
    }
  }

  if (messageId) {
    await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(docRef);
      if (existing.exists()) {
        if (existing.data().senderId !== myUid) throw new Error("Message ID is already in use");
        return;
      }
      transaction.set(docRef, messageData);
      transaction.update(chatRef, chatUpdate);
    });
  } else {
    const batch = writeBatch(db);
    batch.set(docRef, messageData);
    batch.update(chatRef, chatUpdate);
    await batch.commit();
  }

  return docRef.id;
}

export async function markChatAsRead(chatId: string, uid: string, hasUnreadMentions: boolean) {
  await updateDoc(doc(db, "chats", chatId), {
    [`unreadCount.${uid}`]: 0,
    ...(hasUnreadMentions ? { [`unreadMentionCounts.${uid}`]: 0 } : {}),
  });
}
const MESSAGES_PAGE_SIZE = 50;

function recentChatMessagesQuery(chatId: string, pageSize: number) {
  return query(
    collection(db, "chats", chatId, "messages"),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    limit(pageSize)
  );
}

export function readCachedChatMessages(chatId: string, pageSize: number) {
  return readCachedTimeline(recentChatMessagesQuery(chatId, pageSize));
}

export function subscribeToMessages(
  chatId: string,
  cb: (m: any[], hasMore: boolean, hasPendingWrites: boolean) => void,
  pageSize: number = MESSAGES_PAGE_SIZE,
  onError?: (error: Error) => void
) {
  if (!chatId) return () => {};

  const q = recentChatMessagesQuery(chatId, pageSize);

  const readSnapshot = createTimelineSnapshotReader<{ id: string }>();
  return subscribeToSearchableTimeline(
    q, `chat:${chatId}`, pageSize,
    (snap) => {
      cb(readSnapshot(snap).reverse(), snap.size === pageSize, snap.metadata.hasPendingWrites);
    },
    (error) => onError?.(error)
  );
}
export async function loadOlderMessages(
  chatId: string,
  beforeMessage: { id: string; createdAt: any },
  pageSize: number = MESSAGES_PAGE_SIZE
): Promise<{ messages: any[]; hasMore: boolean }> {
  if (!chatId || !beforeMessage) return { messages: [], hasMore: false };

  const q = query(
    collection(db, "chats", chatId, "messages"),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    startAfter(beforeMessage.createdAt, beforeMessage.id),
    limit(pageSize)
  );

  const uid = auth.currentUser?.uid;
  const snap = await getDocs(q);
  indexLoadedTimeline(uid, `chat:${chatId}`, snap);
  const docs = [...snap.docs].reverse();
  return {
    messages: docs.map((d) => ({ id: d.id, ...d.data() })),
    hasMore: snap.docs.length === pageSize,
  };
}

const FIRST_EMIT_TIMEOUT_MS = 1500;
const USER_UPDATE_DELAY_MS = 40;

function sameTime(a: any, b: any) {
  if (a === b) return true;
  if (!a || !b) return false;
  if (typeof a.isEqual === "function") return a.isEqual(b);
  return false;
}

function activeFlags(raw: any): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (raw && typeof raw === "object") {
    for (const [uid, value] of Object.entries(raw)) {
      if (value) out[uid] = true;
    }
  }
  return out;
}

function sameFlags(a: Record<string, boolean>, b: Record<string, boolean>) {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((k) => b[k] === true)
  );
}

function sameChatRow(a: any, b: any) {
  return (
    a.id === b.id &&
    a.isSaved === b.isSaved &&
    a.participant === b.participant &&
    a.lastMessage === b.lastMessage &&
    a.unreadCount === b.unreadCount &&
    a.unreadMentionCount === b.unreadMentionCount &&
    a.deleted === b.deleted &&
    sameTime(a.lastMessageTime, b.lastMessageTime) &&
    sameFlags(a.typing, b.typing)
  );
}

export type IncomingPersonalMessage = {
  chatId: string;
  senderName: string;
  senderAvatar?: string;
  text: string;
};

export function subscribeToUserChats(
  myUid: string,
  cb: (c: any[]) => void,
  onNewMessage?: (payload: IncomingPersonalMessage) => void
) {
  if (!myUid) return () => {};

  const savedChatId = getSavedChatId(myUid);
  const savedParticipant = getSavedParticipant(myUid);

  const q = query(
    collection(db, "chats"),
    where("participantIds", "array-contains", myUid),
    orderBy("updatedAt", "desc")
  );

  const retained = new Set<string>();
  const fallbacks = new Map<string, any>();
  const prevUnread = new Map<string, number>();
  const lastKnownTime = new Map<string, any>();
  let lastRows = new Map<string, any>();
  let lastList: any[] | null = null;
  let chatCache: any[] = [];
  let isFirstSnapshot = true;
  let waitingForUsers = true;
  let disposed = false;
  let firstEmitTimer: ReturnType<typeof setTimeout> | null = null;
  let updateTimer: ReturnType<typeof setTimeout> | null = null;

  function readUser(uid: string) {
    return useUserCacheStore.getState().entries[uid];
  }

  function fallbackFor(uid: string) {
    let fallback = fallbacks.get(uid);
    if (!fallback) {
      fallback = {
        id: uid,
        username: "Unknown user",
        avatar: "",
        online: false,
      };
      fallbacks.set(uid, fallback);
    }
    return fallback;
  }

  function emit() {
    if (disposed) return;
    const entries = useUserCacheStore.getState().entries;

    if (waitingForUsers) {
      const pending = chatCache.some(
        (c) => c._otherUid && entries[c._otherUid] === undefined
      );
      if (pending) return;
      waitingForUsers = false;
      if (firstEmitTimer) {
        clearTimeout(firstEmitTimer);
        firstEmitTimer = null;
      }
    }

    const nextRows = new Map<string, any>();
    const rows = chatCache.map((raw) => {
      const participant = raw.isSaved
        ? savedParticipant
        : entries[raw._otherUid] ?? fallbackFor(raw._otherUid);
      const candidate = { ...raw, participant };
      const previous = lastRows.get(raw.id);
      const row =
        previous && sameChatRow(previous, candidate) ? previous : candidate;
      nextRows.set(raw.id, row);
      return row;
    });
    lastRows = nextRows;

    const list = rows.filter((c) => !c.deleted);
    const previousList = lastList;
    if (
      previousList &&
      list.length === previousList.length &&
      list.every((c, i) => c === previousList[i])
    ) {
      return;
    }
    lastList = list;
    cb(list);
  }

  function scheduleEmit() {
    if (updateTimer || disposed) return;
    updateTimer = setTimeout(() => {
      updateTimer = null;
      emit();
    }, USER_UPDATE_DELAY_MS);
  }

  function syncRetained() {
    const needed = new Set<string>();
    chatCache.forEach((c) => {
      if (c._otherUid) needed.add(c._otherUid);
    });
    needed.forEach((uid) => {
      if (!retained.has(uid)) {
        retained.add(uid);
        retainUser(uid);
      }
    });
    [...retained].forEach((uid) => {
      if (!needed.has(uid)) {
        retained.delete(uid);
        releaseUser(uid);
      }
    });
  }

  const unsubStore = useUserCacheStore.subscribe((state, previous) => {
    if (state.entries === previous.entries) return;
    for (const uid of retained) {
      if (state.entries[uid] !== previous.entries[uid]) {
        scheduleEmit();
        return;
      }
    }
  });

  const chatUnsub = onSnapshot(q, (snap) => {
    chatCache = snap.docs.map((d) => {
      const chat = d.data() as any;
      const chatId = chat.id || d.id;
      const isSaved = d.id === savedChatId;
      const otherUid = isSaved
        ? ""
        : chat?.participantIds?.find((id: string) => id !== myUid) || "";

      const unreadCount = isSaved ? 0 : chat.unreadCount?.[myUid] || 0;

      if (
        !isFirstSnapshot &&
        !isSaved &&
        onNewMessage &&
        !chat.deleted?.[myUid]
      ) {
        const prev = prevUnread.get(chatId) ?? 0;
        if (unreadCount > prev) {
          const participant = readUser(otherUid);
          onNewMessage({
            chatId,
            senderName: participant?.username || "New message",
            senderAvatar: participant?.avatar,
            text: callPreviewText(chat.lastMessage, myUid),
          });
        }
      }
      prevUnread.set(chatId, unreadCount);

      if (chat.lastMessageTime) {
        lastKnownTime.set(d.id, chat.lastMessageTime);
      }

      return {
        id: chatId,
        _otherUid: otherUid,
        isSaved,
        lastMessage: chat.lastMessage || "",
        lastMessageTime:
          chat.lastMessageTime || lastKnownTime.get(d.id) || null,
        unreadCount,
        unreadMentionCount: isSaved ? 0 : chat.unreadMentionCounts?.[myUid] || 0,
        typing: isSaved ? {} : activeFlags(chat.typing),
        deleted: isSaved ? false : chat.deleted?.[myUid] || false,
      };
    });

    syncRetained();

    if (waitingForUsers && !firstEmitTimer) {
      firstEmitTimer = setTimeout(() => {
        firstEmitTimer = null;
        waitingForUsers = false;
        emit();
      }, FIRST_EMIT_TIMEOUT_MS);
    }

    isFirstSnapshot = false;
    emit();
  });

  return () => {
    disposed = true;
    chatUnsub();
    unsubStore();
    if (firstEmitTimer) clearTimeout(firstEmitTimer);
    if (updateTimer) clearTimeout(updateTimer);
    retained.forEach((uid) => releaseUser(uid));
    retained.clear();
  };
}
export async function markMessageRead(
  chatId: string,
  messageId: string,
  uid: string
) {
  const ref = doc(db, "chats", chatId, "messages", messageId);
  try {
    await updateDoc(ref, { readBy: arrayUnion(uid) });
  } catch (err: any) {
    if (err?.code !== "not-found") throw err;
  }
}
export async function toggleReaction(
  chatId: string,
  messageId: string,
  emoji: string,
  uid: string,
  currentReactions?: Record<string, string[]>
): Promise<void> {
  const msgRef = doc(db, "chats", chatId, "messages", messageId);

  let reactions = currentReactions;
  if (reactions === undefined) {
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return;
    reactions = (snap.data()?.reactions ?? {}) as Record<string, string[]>;
  }

  const reacted = (reactions[emoji] ?? []).includes(uid);

  const args: unknown[] = [];
  args.push(
    new FieldPath("reactions", emoji),
    reacted ? arrayRemove(uid) : arrayUnion(uid)
  );

  if (!reacted) {
    for (const [token, uids] of Object.entries(reactions)) {
      if (token !== emoji && uids.includes(uid)) {
        args.push(new FieldPath("reactions", token), arrayRemove(uid));
      }
    }
  }

  await updateDoc(msgRef, ...(args as [FieldPath, unknown, ...unknown[]]));

  if (!reacted) {
    try {
      await updateDoc(doc(db, "chats", chatId), {
        lastMessage: getCustomEmoji(emoji)
          ? "Reacted to a message"
          : `${emoji} Reacted to a message`,
        lastMessageTime: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn("Reaction preview update failed:", err);
    }
  }
}

export async function editMessage(
  chatId: string,
  messageId: string,
  newText: string
) {
  await updateDoc(doc(db, "chats", chatId, "messages", messageId), {
    text: newText,
    edited: true,
  });
}

const DELETED_MESSAGE_PATCH = {
  deleted: true,
  text: "",
  imageUrl: null,
  voiceUrl: deleteField(),
};

const DELETE_BATCH_SIZE = 450;

function buildLastMessageText(last: any): string {
  if (!last) return "";
  if (last.type === "call" && last.callStatus && last.senderId) {
    return encodeCallPreview({
      status: last.callStatus,
      callType: last.callType === "video" ? "video" : "audio",
      senderId: last.senderId,
    });
  }
  if (last.voiceUrl) return "Voice message";
  if (last.imageUrl && !last.text) return "Photo";
  return last.text || "";
}

export async function deleteMessage(chatId: string, messageId: string) {
  await updateDoc(
    doc(db, "chats", chatId, "messages", messageId),
    DELETED_MESSAGE_PATCH
  );

  try {
    await removePinnedMessage(chatId, messageId);
  } catch (err) {
    console.warn("Unpin on delete failed:", err);
  }

  const snap = await getDocs(
    query(
      collection(db, "chats", chatId, "messages"),
      orderBy("createdAt", "desc"),
      limit(20)
    )
  );
  const last = snap.docs.map((d) => d.data()).find((m) => !m.deleted);

  await updateDoc(doc(db, "chats", chatId), {
    lastMessage: buildLastMessageText(last),
    ...(last?.createdAt ? { lastMessageTime: last.createdAt } : {}),
  });
}

export async function deleteMessages(chatId: string, messageIds: string[]) {
  const ids = [...new Set(messageIds)];
  if (!chatId || ids.length === 0) return;
  if (ids.length === 1) {
    await deleteMessage(chatId, ids[0]);
    return;
  }

  const idSet = new Set(ids);
  const chatRef = doc(db, "chats", chatId);

  const [chatSnap, recentSnap] = await Promise.all([
    getDoc(chatRef),
    getDocs(
      query(
        collection(db, "chats", chatId, "messages"),
        orderBy("createdAt", "desc"),
        limit(ids.length + 20)
      )
    ),
  ]);

  const currentPins = readPins(chatSnap.data());
  const nextPins = currentPins.filter((p) => !idSet.has(p.id));
  const pinsChanged = nextPins.length !== currentPins.length;

  const last = recentSnap.docs
    .filter((d) => !idSet.has(d.id))
    .map((d) => d.data())
    .find((m) => !m.deleted);

  const chatPatch: Record<string, any> = {
    lastMessage: buildLastMessageText(last),
    ...(last?.createdAt ? { lastMessageTime: last.createdAt } : {}),
    ...(pinsChanged ? buildPinPatch(nextPins) : {}),
  };

  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += DELETE_BATCH_SIZE) {
    chunks.push(ids.slice(i, i + DELETE_BATCH_SIZE));
  }

  await Promise.all(
    chunks.map((chunk, index) => {
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.update(
          doc(db, "chats", chatId, "messages", id),
          DELETED_MESSAGE_PATCH
        );
      });
      if (index === chunks.length - 1) batch.update(chatRef, chatPatch);
      return batch.commit();
    })
  );
}

export async function addPinnedMessage(
  chatId: string,
  messageId: string,
  text: string
) {
  const ref = doc(db, "chats", chatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = readPins(snap.data());
    if (current.some((p) => p.id === messageId)) return;
    tx.update(ref, buildPinPatch([...current, { id: messageId, text }]));
  });
}

export async function removePinnedMessage(chatId: string, messageId: string) {
  const ref = doc(db, "chats", chatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = readPins(snap.data());
    const next = current.filter((p) => p.id !== messageId);
    if (next.length === current.length) return;
    tx.update(ref, buildPinPatch(next));
  });
}

export async function pinMessage(
  chatId: string,
  messageId: string | null,
  messageText: string | null
) {
  if (messageId) {
    await addPinnedMessage(chatId, messageId, messageText || "");
    return;
  }
  await updateDoc(doc(db, "chats", chatId), buildPinPatch([]));
}

export async function forwardMessageToChat(
  targetChatId: string,
  myUid: string,
  original: ForwardableContent
) {
  const [uid1, uid2] = targetChatId.split("_");
  const otherUid = uid1 === myUid ? uid2 : uid1;

  const isSaved = targetChatId === getSavedChatId(myUid);
  if (isSaved) await ensureSavedChat(myUid);
  original = await forwardChatMedia(original, { kind: "chat", id: targetChatId });

  const chatRef = doc(db, "chats", targetChatId);
  const messageRef = doc(collection(chatRef, "messages"));
  const batch = writeBatch(db);
  batch.set(messageRef, {
    senderId: myUid,
    text: original.text || "",
    imageUrl: original.imageUrl || null,
    ...(original.imageUrl && original.imageWidth && original.imageHeight
      ? { imageWidth: original.imageWidth, imageHeight: original.imageHeight }
      : {}),
    voiceUrl: original.voiceUrl || null,
    duration: original.duration ?? null,
    waveform: original.waveform ?? null,
    createdAt: serverTimestamp(),
    replyTo: null,
    forwardedFrom: buildForwardedFrom(original),
  });

  const chatUpdate: Record<string, any> = {
    lastMessage:
      original.imageUrl && !original.text
        ? "📷 Photo"
        : original.voiceUrl && !original.text
        ? "Voice message"
        : original.text || "",
    lastMessageTime: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (!isSaved && otherUid && otherUid !== myUid) {
    chatUpdate[`unreadCount.${otherUid}`] = increment(1);
  }

  batch.update(chatRef, chatUpdate);
  await batch.commit();
}

export async function sendVoiceMessage(
  chatId: string,
  senderId: string,
  replyTo: any | null,
  voiceUrl: string,
  duration: number,
  waveform: number[]
) {
  const isSaved = chatId === getSavedChatId(senderId);
  if (isSaved) await ensureSavedChat(senderId);
  const [uid1, uid2] = chatId.split("_");
  const otherUid = uid1 === senderId ? uid2 : uid1;

  const chatRef = doc(db, "chats", chatId);
  const messageRef = doc(collection(chatRef, "messages"));
  const batch = writeBatch(db);
  batch.set(messageRef, {
    senderId,
    text: "",
    voiceUrl,
    duration,
    waveform,
    replyTo: replyTo
      ? {
          id: replyTo.id,
          text: replyTo.text ?? "",
          senderId: replyTo.senderId ?? null,
          imageUrl: replyTo.imageUrl || null,
        }
      : null,
    createdAt: serverTimestamp(),
    readBy: [],
    reactions: {},
  });

  batch.update(chatRef, {
    lastMessage: "Voice message",
    lastMessageTime: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...(!isSaved && otherUid && otherUid !== senderId ? { [`unreadCount.${otherUid}`]: increment(1) } : {}),
  });
  await batch.commit();
}
