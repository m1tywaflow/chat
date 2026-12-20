import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  serverTimestamp,
  query,
  where,
  orderBy,
  documentId,
  onSnapshot,
  arrayUnion,
  arrayRemove,
  getDocs,
  increment,
  limit,
  startAfter,
  runTransaction,
  writeBatch,
  deleteField,
  type DocumentData,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import type { Group, GroupMessage } from "@/types/group";
import type { ForwardableContent } from "@/types/forward";
import { buildForwardedFrom } from "@/lib/forwarding";
import { extractMentionUsernames } from "@/lib/mentions";
import { createTimelineSnapshotReader, readCachedTimeline } from "./timelineSnapshot";
import { indexLoadedTimeline, subscribeToSearchableTimeline } from "./localSearchTimeline";

const groupsCol = collection(db, "groups");

export interface PinnedItem {
  id: string;
  text: string;
}

type ReplyRef = {
  id: string;
  text?: string | null;
  senderId?: string | null;
  imageUrl?: string | null;
};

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

function imageSizeFields(
  imageUrl: string | null | undefined,
  width: number | null | undefined,
  height: number | null | undefined
): { imageWidth?: number; imageHeight?: number } {
  return imageUrl && width && height
    ? { imageWidth: width, imageHeight: height }
    : {};
}

function normalizeReply(replyTo: ReplyRef | null | undefined) {
  return replyTo
    ? {
        id: replyTo.id,
        text: replyTo.text ?? "",
        senderId: replyTo.senderId ?? null,
        imageUrl: replyTo.imageUrl || null,
      }
    : null;
}

function assertActiveMember(members: string[] | undefined, uid: string) {
  if (!Array.isArray(members) || !members.includes(uid)) {
    throw new Error("Sender is not an active group member");
  }
}

export async function createGroup(
  ownerId: string,
  ownerName: string,
  name: string,
  memberIds: string[],
  avatarUrl?: string | null
): Promise<string> {
  const members = Array.from(new Set([ownerId, ...memberIds]));

  const docRef = await addDoc(groupsCol, {
    name,
    avatarUrl: avatarUrl ?? null,
    ownerId,
    ownerName,
    admins: [ownerId],
    members,
    memberCount: members.length,
    createdAt: serverTimestamp(),
    unreadCounts: {},
  });

  return docRef.id;
}

export async function addMembersToGroup(
  groupId: string,
  newMemberIds: string[]
): Promise<void> {
  const groupRef = doc(db, "groups", groupId);
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(groupRef);
    if (!snap.exists()) return;

    const current = snap.data() as Group;
    const merged = Array.from(new Set([...current.members, ...newMemberIds]));

    transaction.update(groupRef, {
      members: merged,
      memberCount: merged.length,
    });
  });
}

export function subscribeToUserGroups(
  uid: string,
  callback: (groups: Group[]) => void
): () => void {
  const q = query(groupsCol, where("members", "array-contains", uid));

  return onSnapshot(q, (snap) => {
    const groups = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Group));
    callback(groups);
  });
}

const GROUP_MESSAGES_PAGE_SIZE = 50;

function recentGroupMessagesQuery(groupId: string, pageSize: number) {
  return query(
    collection(db, "groups", groupId, "messages"),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    limit(pageSize)
  );
}

export function readCachedGroupMessages(groupId: string, pageSize: number) {
  return readCachedTimeline<GroupMessage>(recentGroupMessagesQuery(groupId, pageSize));
}

export function subscribeToGroupMessages(
  groupId: string,
  callback: (messages: GroupMessage[], hasMore: boolean, hasPendingWrites: boolean) => void,
  pageSize: number = GROUP_MESSAGES_PAGE_SIZE,
  onError?: (error: Error) => void
): () => void {
  const q = recentGroupMessagesQuery(groupId, pageSize);

  const readSnapshot = createTimelineSnapshotReader<GroupMessage>();
  return subscribeToSearchableTimeline(
    q, `group:${groupId}`, pageSize,
    (snap) => {
      callback(readSnapshot(snap).reverse(), snap.size === pageSize, snap.metadata.hasPendingWrites);
    },
    (error) => onError?.(error)
  );
}

export async function loadOlderGroupMessages(
  groupId: string,
  beforeMessage: Pick<GroupMessage, "id" | "createdAt">,
  pageSize: number = GROUP_MESSAGES_PAGE_SIZE
): Promise<{ messages: GroupMessage[]; hasMore: boolean }> {
  if (!groupId || !beforeMessage?.createdAt) {
    return { messages: [], hasMore: false };
  }

  const q = query(
    collection(db, "groups", groupId, "messages"),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    startAfter(beforeMessage.createdAt, beforeMessage.id),
    limit(pageSize)
  );
  const uid = auth.currentUser?.uid;
  const snap = await getDocs(q);
  indexLoadedTimeline(uid, `group:${groupId}`, snap);
  return {
    messages: [...snap.docs]
      .reverse()
      .map((d) => ({ id: d.id, ...d.data() } as GroupMessage)),
    hasMore: snap.docs.length === pageSize,
  };
}

function buildUnreadIncrement(
  members: string[],
  senderId: string
): Record<string, any> {
  const update: Record<string, any> = {};
  members
    .filter((uid) => uid !== senderId)
    .forEach((uid) => {
      update[`unreadCounts.${uid}`] = increment(1);
    });
  return update;
}

async function findMentionedUserIds(text: string, senderId: string): Promise<Set<string>> {
  const usernames = extractMentionUsernames(text);
  const queries = [];
  for (let i = 0; i < usernames.length; i += 30) {
    const names = usernames.slice(i, i + 30);
    for (const field of ["usernameLower", "username"]) {
      queries.push(getDocs(query(collection(db, "users"), where(field, "in", names))));
    }
  }

  const matches = new Set<string>();
  const wanted = new Set(usernames);
  for (const snap of await Promise.all(queries)) {
    for (const user of snap.docs) {
      const username = user.data().username;
      if (user.id !== senderId && typeof username === "string" && wanted.has(username.toLowerCase())) {
        matches.add(user.id);
      }
    }
  }
  return matches;
}

function buildStaleUnreadCleanup(
  unreadCounts: Record<string, number> | undefined,
  members: string[]
): Record<string, ReturnType<typeof deleteField>> {
  const update: Record<string, ReturnType<typeof deleteField>> = {};
  const memberIds = new Set(members);

  Object.keys(unreadCounts ?? {}).forEach((uid) => {
    if (!memberIds.has(uid)) {
      update[`unreadCounts.${uid}`] = deleteField();
    }
  });

  return update;
}

export async function setGroupTyping(
  groupId: string,
  uid: string,
  isTyping: boolean
) {
  const ref = doc(db, "groups", groupId);

  await updateDoc(ref, {
    [`typing.${uid}`]: isTyping,
  });
}

export async function sendGroupMessage(
  groupId: string,
  senderId: string,
  senderName: string,
  text: string,
  members: string[],
  senderAvatarUrl?: string,
  replyTo?: ReplyRef | null,
  imageUrl?: string,
  imageWidth?: number,
  imageHeight?: number,
  messageId?: string
): Promise<string> {
  assertActiveMember(members, senderId);

  const groupRef = doc(db, "groups", groupId);
  const messages = collection(groupRef, "messages");
  const msgRef = messageId ? doc(messages, messageId) : doc(messages);
  const mentionedIds = await findMentionedUserIds(text, senderId);

  function writeMessage(
    writer: {
      set(ref: typeof msgRef, data: DocumentData): void;
      update(ref: typeof groupRef, data: DocumentData): void;
    },
    activeMembers: string[]
  ) {
    const mentionedMemberIds = activeMembers.filter((uid) => mentionedIds.has(uid));
    const mentionIncrements = Object.fromEntries(
      mentionedMemberIds.map((uid) => [`unreadMentionCounts.${uid}`, increment(1)])
    );

    writer.set(msgRef, {
      text,
      imageUrl: imageUrl ?? null,
      ...imageSizeFields(imageUrl, imageWidth, imageHeight),
      senderId,
      senderName,
      senderAvatarUrl: senderAvatarUrl ?? null,
      replyTo: normalizeReply(replyTo),
      createdAt: serverTimestamp(),
      readBy: [senderId],
      reactions: {},
      ...(mentionedMemberIds.length ? { mentionedMemberIds } : {}),
    });

    writer.update(groupRef, {
      lastMessage: {
        messageId: msgRef.id,
        text,
        imageUrl: imageUrl ?? null,
        type: imageUrl ? "image" : "text",
        senderId,
        senderName,
        createdAt: serverTimestamp(),
      },
      ...buildUnreadIncrement(activeMembers, senderId),
      ...mentionIncrements,
    });
  }

  if (messageId || mentionedIds.size) {
    await runTransaction(db, async (transaction) => {
      if (messageId) {
        const existing = await transaction.get(msgRef);
        if (existing.exists()) {
          if (existing.data().senderId !== senderId) throw new Error("Message ID is already in use");
          return;
        }
      }
      const snap = await transaction.get(groupRef);
      const group = snap.data() as (Group & { deleting?: boolean }) | undefined;
      if (!group || group.deleting) throw new Error("Group is no longer active");
      assertActiveMember(group.members, senderId);
      writeMessage(transaction, group.members);
    });
  } else {
    const batch = writeBatch(db);
    writeMessage(batch, members);
    await batch.commit();
  }

  return msgRef.id;
}

export async function sendGroupVoiceMessage(
  groupId: string,
  senderId: string,
  senderName: string,
  replyTo: ReplyRef | null,
  audioUrl: string,
  duration: number,
  waveform: number[],
  members: string[]
): Promise<void> {
  assertActiveMember(members, senderId);

  const groupRef = doc(db, "groups", groupId);
  const msgRef = doc(collection(db, "groups", groupId, "messages"));
  const batch = writeBatch(db);

  batch.set(msgRef, {
    senderId,
    senderName,
    text: "",
    voiceUrl: audioUrl,
    duration,
    waveform,
    replyTo: normalizeReply(replyTo),
    createdAt: serverTimestamp(),
    readBy: [senderId],
    reactions: {},
  });

  batch.update(groupRef, {
    lastMessage: {
      messageId: msgRef.id,
      text: "",
      voiceUrl: audioUrl,
      type: "voice",
      senderId,
      senderName,
      createdAt: serverTimestamp(),
    },
    ...buildUnreadIncrement(members, senderId),
  });

  await batch.commit();
}

export async function forwardMessageToGroup(
  groupId: string,
  myUid: string,
  original: ForwardableContent
): Promise<void> {
  const groupRef = doc(db, "groups", groupId);
  const msgRef = doc(collection(db, "groups", groupId, "messages"));

  await runTransaction(db, async (transaction) => {
    const groupSnap = await transaction.get(groupRef);
    if (!groupSnap.exists()) throw new Error("Group not found");

    const group = groupSnap.data() as Group & { deleting?: boolean };
    if (group.deleting || !group.members.includes(myUid)) {
      throw new Error("Sender is not an active group member");
    }

    const isVoice = !!original.voiceUrl;
    transaction.set(msgRef, {
      senderId: myUid,
      senderName: original.senderName || "Unknown",
      text: original.text || "",
      imageUrl: original.imageUrl || null,
      ...imageSizeFields(
        original.imageUrl,
        original.imageWidth,
        original.imageHeight
      ),
      voiceUrl: original.voiceUrl || null,
      duration: original.duration ?? null,
      waveform: original.waveform ?? null,
      replyTo: null,
      createdAt: serverTimestamp(),
      readBy: [myUid],
      reactions: {},
      forwardedFrom: buildForwardedFrom(original),
    });

    transaction.update(groupRef, {
      lastMessage: {
        messageId: msgRef.id,
        text: original.text || "",
        imageUrl: original.imageUrl || null,
        voiceUrl: original.voiceUrl || null,
        type: isVoice ? "voice" : original.imageUrl ? "image" : "text",
        senderId: myUid,
        senderName: original.senderName || "Unknown",
        createdAt: serverTimestamp(),
      },
      ...buildStaleUnreadCleanup(group.unreadCounts, group.members),
      ...buildUnreadIncrement(group.members, myUid),
    });
  });
}

export async function markGroupAsRead(
  groupId: string,
  uid: string,
  hasUnreadMentions = false
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), {
    [`unreadCounts.${uid}`]: 0,
    ...(hasUnreadMentions ? { [`unreadMentionCounts.${uid}`]: 0 } : {}),
  });
}

export async function markGroupMessageRead(
  groupId: string,
  messageId: string,
  uid: string
): Promise<void> {
  const msgRef = doc(db, "groups", groupId, "messages", messageId);
  await updateDoc(msgRef, {
    readBy: arrayUnion(uid),
    lastReadBy: uid,
  });
}

const READ_BATCH_SIZE = 450;

export async function markGroupMessagesRead(
  groupId: string,
  messageIds: string[],
  uid: string
): Promise<void> {
  const ids = [...new Set(messageIds)];
  if (!groupId || ids.length === 0) return;
  if (ids.length === 1) {
    await markGroupMessageRead(groupId, ids[0], uid);
    return;
  }

  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += READ_BATCH_SIZE) {
    chunks.push(ids.slice(i, i + READ_BATCH_SIZE));
  }

  await Promise.all(
    chunks.map((chunk) => {
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.update(doc(db, "groups", groupId, "messages", id), {
          readBy: arrayUnion(uid),
          lastReadBy: uid,
        });
      });
      return batch.commit();
    })
  );
}

export async function editGroupMessage(
  groupId: string,
  messageId: string,
  text: string
): Promise<void> {
  const msgRef = doc(db, "groups", groupId, "messages", messageId);
  await updateDoc(msgRef, { text, edited: true });
}

const DELETED_GROUP_MESSAGE_PATCH = {
  deleted: true,
  text: "",
  imageUrl: null,
  voiceUrl: deleteField(),
};

const DELETE_BATCH_SIZE = 450;

function buildGroupLastMessage(id: string, m: any) {
  return {
    messageId: id,
    text: m.text ?? "",
    imageUrl: m.imageUrl ?? null,
    voiceUrl: m.voiceUrl ?? null,
    type: m.voiceUrl ? "voice" : m.imageUrl ? "image" : "text",
    senderId: m.senderId,
    senderName: m.senderName,
    createdAt: m.createdAt,
  };
}

export async function deleteGroupMessage(
  groupId: string,
  messageId: string
): Promise<void> {
  const groupRef = doc(db, "groups", groupId);
  const msgRef = doc(db, "groups", groupId, "messages", messageId);

  await updateDoc(msgRef, DELETED_GROUP_MESSAGE_PATCH);

  try {
    await removeGroupPinnedMessage(groupId, messageId);
  } catch (err) {
    console.warn("Unpin on delete failed:", err);
  }

  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) return;
  const current = (groupSnap.data() as any).lastMessage;
  if (current?.messageId && current.messageId !== messageId) return;

  const snap = await getDocs(
    query(
      collection(db, "groups", groupId, "messages"),
      orderBy("createdAt", "desc"),
      limit(20)
    )
  );
  const lastDoc = snap.docs.find((d) => !d.data().deleted);

  if (!lastDoc) {
    await updateDoc(groupRef, { lastMessage: null });
    return;
  }

  await updateDoc(groupRef, {
    lastMessage: buildGroupLastMessage(lastDoc.id, lastDoc.data()),
  });
}

export async function deleteGroupMessages(
  groupId: string,
  messageIds: string[]
): Promise<void> {
  const ids = [...new Set(messageIds)];
  if (!groupId || ids.length === 0) return;
  if (ids.length === 1) {
    await deleteGroupMessage(groupId, ids[0]);
    return;
  }

  const idSet = new Set(ids);
  const groupRef = doc(db, "groups", groupId);

  const [groupSnap, recentSnap] = await Promise.all([
    getDoc(groupRef),
    getDocs(
      query(
        collection(db, "groups", groupId, "messages"),
        orderBy("createdAt", "desc"),
        limit(ids.length + 20)
      )
    ),
  ]);

  const groupPatch: Record<string, any> = {};

  if (groupSnap.exists()) {
    const data = groupSnap.data() as any;

    const currentPins = readPins(data);
    const nextPins = currentPins.filter((p) => !idSet.has(p.id));
    if (nextPins.length !== currentPins.length) {
      Object.assign(groupPatch, buildPinPatch(nextPins));
    }

    const currentLast = data.lastMessage;
    const lastAffected =
      !currentLast?.messageId || idSet.has(currentLast.messageId);
    if (lastAffected) {
      const lastDoc = recentSnap.docs.find(
        (d) => !idSet.has(d.id) && !d.data().deleted
      );
      groupPatch.lastMessage = lastDoc
        ? buildGroupLastMessage(lastDoc.id, lastDoc.data())
        : null;
    }
  }

  const hasGroupPatch = Object.keys(groupPatch).length > 0;

  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += DELETE_BATCH_SIZE) {
    chunks.push(ids.slice(i, i + DELETE_BATCH_SIZE));
  }

  await Promise.all(
    chunks.map((chunk, index) => {
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.update(
          doc(db, "groups", groupId, "messages", id),
          DELETED_GROUP_MESSAGE_PATCH
        );
      });
      if (hasGroupPatch && index === chunks.length - 1) {
        batch.update(groupRef, groupPatch);
      }
      return batch.commit();
    })
  );
}

export async function toggleGroupReaction(
  groupId: string,
  messageId: string,
  token: string,
  uid: string
): Promise<void> {
  const msgRef = doc(db, "groups", groupId, "messages", messageId);
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(msgRef);
    if (!snap.exists()) return;

    const data = snap.data() as GroupMessage;
    const reactions = (data.reactions ?? {}) as Record<string, string[]>;
    const hasReacted = (reactions[token] ?? []).includes(uid);

    const patch: Record<string, any> = {
      [`reactions.${token}`]: hasReacted ? arrayRemove(uid) : arrayUnion(uid),
      reactionChange: { token, uid, added: !hasReacted },
    };

    if (!hasReacted) {
      for (const [otherToken, uids] of Object.entries(reactions)) {
        if (otherToken !== token && Array.isArray(uids) && uids.includes(uid)) {
          patch[`reactions.${otherToken}`] = arrayRemove(uid);
        }
      }
    }

    transaction.update(msgRef, patch);
  });
}

export async function addGroupPinnedMessage(
  groupId: string,
  messageId: string,
  text: string
): Promise<void> {
  const ref = doc(db, "groups", groupId);
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return;
    const current = readPins(snap.data());
    if (current.some((p) => p.id === messageId)) return;
    transaction.update(
      ref,
      buildPinPatch([...current, { id: messageId, text }])
    );
  });
}

export async function removeGroupPinnedMessage(
  groupId: string,
  messageId: string
): Promise<void> {
  const ref = doc(db, "groups", groupId);
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return;
    const current = readPins(snap.data());
    const next = current.filter((p) => p.id !== messageId);
    if (next.length === current.length) return;
    transaction.update(ref, buildPinPatch(next));
  });
}

export async function pinGroupMessage(
  groupId: string,
  messageId: string | null,
  text: string | null
): Promise<void> {
  if (messageId) {
    await addGroupPinnedMessage(groupId, messageId, text || "");
    return;
  }
  await updateDoc(doc(db, "groups", groupId), buildPinPatch([]));
}

export async function togglePinGroup(
  uid: string,
  groupId: string,
  pinned: boolean
): Promise<void> {
  await updateDoc(doc(db, "users", uid), {
    [`pinnedGroups.${groupId}`]: pinned,
  });
}

export async function leaveGroup(
  groupId: string,
  uid: string,
  newOwnerId?: string | null
): Promise<void> {
  const groupRef = doc(db, "groups", groupId);
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(groupRef);
    if (!snap.exists()) return;

    const data = snap.data() as Group;
    if (!data.members.includes(uid)) return;

    const isOwner = data.ownerId === uid;

    if (
      isOwner &&
      (!newOwnerId || newOwnerId === uid || !data.members.includes(newOwnerId))
    ) {
      throw new Error(
        "The group owner must transfer ownership or delete the group"
      );
    }

    let ownerUpdate: Record<string, any> = {};
    let admins = data.admins.filter((adminId) => adminId !== uid);

    if (isOwner && newOwnerId) {
      const newOwnerSnap = await transaction.get(doc(db, "users", newOwnerId));
      ownerUpdate = {
        ownerId: newOwnerId,
        ownerName: newOwnerSnap.data()?.username ?? "Unknown",
      };
      if (!admins.includes(newOwnerId)) admins = [...admins, newOwnerId];
    }

    const members = data.members.filter((memberId) => memberId !== uid);
    transaction.update(groupRef, {
      members,
      admins,
      memberCount: members.length,
      [`unreadCounts.${uid}`]: deleteField(),
      ...(data.unreadMentionCounts?.[uid] !== undefined
        ? { [`unreadMentionCounts.${uid}`]: deleteField() }
        : {}),
      memberChange: { memberId: uid, action: "remove" },
      ...ownerUpdate,
    });
  });
}

export interface GroupMediaItem {
  id: string;
  url: string;
  type: "image" | "video";
}

export async function getGroupRecentMedia(
  groupId: string,
  count = 5
): Promise<GroupMediaItem[]> {
  const snap = await getDocs(
    query(
      collection(db, "groups", groupId, "messages"),
      orderBy("createdAt", "desc"),
      limit(60)
    )
  );

  const items: GroupMediaItem[] = [];
  for (const d of snap.docs) {
    const m = d.data();
    if (!m.deleted && m.imageUrl) {
      items.push({ id: d.id, url: m.imageUrl, type: "image" });
      if (items.length >= count) break;
    }
  }
  return items;
}

export async function deleteGroup(groupId: string): Promise<void> {
  const groupRef = doc(db, "groups", groupId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(groupRef);
    if (!snap.exists()) return;
    transaction.update(groupRef, { deleting: true });
  });

  try {
    const messagesRef = collection(db, "groups", groupId, "messages");
    while (true) {
      const snap = await getDocs(query(messagesRef, limit(20)));
      if (snap.empty) break;

      const batch = writeBatch(db);
      snap.docs.forEach((message) => batch.delete(message.ref));
      await batch.commit();
    }

    await deleteDoc(groupRef);
  } catch (error) {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(groupRef);
      if (snap.exists()) transaction.update(groupRef, { deleting: false });
    });
    throw error;
  }
}

export async function getUserProfiles(
  uids: string[]
): Promise<Record<string, any>> {
  const unique = Array.from(new Set(uids));
  const results = await Promise.all(
    unique.map(async (uid) => {
      const snap = await getDoc(doc(db, "users", uid));
      return [
        uid,
        snap.exists()
          ? { id: uid, ...snap.data() }
          : { id: uid, username: "Unknown" },
      ] as const;
    })
  );
  return Object.fromEntries(results);
}

export async function setGroupAdmin(
  groupId: string,
  uid: string,
  isAdmin: boolean
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), {
    admins: isAdmin ? arrayUnion(uid) : arrayRemove(uid),
  });
}
export async function updateGroupInfo(
  groupId: string,
  data: { name?: string; avatarUrl?: string }
): Promise<void> {
  const payload: Record<string, any> = {};
  if (data.name !== undefined) payload.name = data.name.trim();
  if (data.avatarUrl !== undefined) payload.avatarUrl = data.avatarUrl;

  if (Object.keys(payload).length === 0) return;

  await updateDoc(doc(db, "groups", groupId), payload);
}

export const kickMember = leaveGroup;

export async function searchUsersByUsername(
  term: string,
  excludeUids: string[]
): Promise<any[]> {
  const trimmed = term.trim();
  if (!trimmed) return [];
  const usersCol = collection(db, "users");
  const q = query(
    usersCol,
    orderBy("username"),
    where("username", ">=", trimmed),
    where("username", "<=", trimmed + "\uf8ff")
  );

  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((u: any) => !excludeUids.includes(u.id));
}
