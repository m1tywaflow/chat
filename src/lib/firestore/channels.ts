import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  orderBy,
  startAt,
  endAt,
  limit,
  startAfter,
  documentId,
  onSnapshot,
  serverTimestamp,
  runTransaction,
  increment,
  arrayUnion,
  arrayRemove,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import {
  collection as liteCollection,
  getDocs as getLiteDocs,
  getFirestore as getLiteFirestore,
} from "firebase/firestore/lite";
import { FirebaseError } from "firebase/app";
import { auth, db } from "@/lib/firebase";
import type { ForwardableContent } from "@/types/forward";
import { buildForwardedFrom } from "@/lib/forwarding";
import { createTimelineSnapshotReader, readCachedTimeline } from "./timelineSnapshot";
import { indexLoadedTimeline, subscribeToSearchableTimeline } from "./localSearchTimeline";
import {
  Channel,
  ChannelPost,
  ChannelSubscriber,
  ChannelComment,
  ChannelCommentReplyTo,
  ChannelPinnedItem,
} from "@/types/channel";

export type UserBrief = { username: string; avatarUrl: string | null };

const USER_CACHE_TTL_MS = 5 * 60 * 1000;
const DELETE_BATCH_SIZE = 450;
// Large channels use a plain map update to stay within Firestore's limit of
// 500 field transforms per document, including the last-post timestamp.
const COMPACT_UNREAD_THRESHOLD = 100;

const userCache = new Map<string, { value: UserBrief | null; at: number }>();
const userInflight = new Map<string, Promise<UserBrief | null>>();

function computePostPreview(text?: string | null, imageUrl?: string | null) {
  if (text && text.trim()) return text.slice(0, 80);
  if (imageUrl) return "📷 Photo";
  return "";
}

function buildReactionPatch(
  reactions: Record<string, string[]>,
  token: string,
  uid: string
): Record<string, any> {
  const has = (reactions[token] ?? []).includes(uid);
  const patch: Record<string, any> = {
    [`reactions.${token}`]: has ? arrayRemove(uid) : arrayUnion(uid),
  };

  if (!has) {
    for (const [otherToken, uids] of Object.entries(reactions)) {
      if (otherToken !== token && Array.isArray(uids) && uids.includes(uid)) {
        patch[`reactions.${otherToken}`] = arrayRemove(uid);
      }
    }
  }

  return patch;
}

export function readChannelPins(data: any): ChannelPinnedItem[] {
  if (Array.isArray(data?.pins)) {
    return data.pins
      .filter((p: any) => p && typeof p.id === "string" && p.id)
      .map((p: any) => ({
        id: p.id as string,
        text: typeof p.text === "string" ? p.text : "",
      }));
  }
  if (typeof data?.pinnedPostId === "string" && data.pinnedPostId) {
    return [{ id: data.pinnedPostId, text: "" }];
  }
  return [];
}

function buildChannelPinPatch(next: ChannelPinnedItem[]) {
  return {
    pins: next,
    pinnedPostId: next.length ? next[next.length - 1].id : null,
  };
}

export async function createChannel(
  ownerId: string,
  ownerUsername: string,
  name: string,
  description: string,
  avatarUrl: string | null
) {
  const channelRef = doc(collection(db, "channels"));
  await setDoc(channelRef, {
    name,
    nameLower: name.toLowerCase(),
    description,
    avatarUrl,
    ownerId,
    ownerUsername,
    subscriberCount: 1,
    createdAt: serverTimestamp(),
    lastPostAt: serverTimestamp(),
    lastPostId: null,
    lastPostPreview: "",
  });
  await setDoc(doc(db, "channels", channelRef.id, "subscribers", ownerId), {
    uid: ownerId,
    subscribedAt: serverTimestamp(),
  });
  return channelRef.id;
}

export async function getChannel(channelId: string): Promise<Channel | null> {
  const snap = await getDoc(doc(db, "channels", channelId));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as Channel) : null;
}

export function subscribeToChannelDoc(
  channelId: string,
  callback: (channel: Channel | null) => void
) {
  return onSnapshot(doc(db, "channels", channelId), (snap) => {
    callback(
      snap.exists() ? ({ id: snap.id, ...snap.data() } as Channel) : null
    );
  });
}

export async function searchChannels(term: string): Promise<Channel[]> {
  const lower = term.trim().toLowerCase();
  if (!lower) return [];
  const q = query(
    collection(db, "channels"),
    orderBy("nameLower"),
    startAt(lower),
    endAt(lower + "\uf8ff"),
    limit(20)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Channel[];
}

export async function getPopularChannels(): Promise<Channel[]> {
  const snap = await getDocs(query(
    collection(db, "channels"),
    orderBy("subscriberCount", "desc"),
    limit(10)
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Channel[];
}

export async function checkIsSubscribed(channelId: string, uid: string) {
  const snap = await getDoc(doc(db, "channels", channelId, "subscribers", uid));
  return snap.exists();
}

export async function subscribeToChannel(channelId: string, uid: string) {
  const subRef = doc(db, "channels", channelId, "subscribers", uid);
  const channelRef = doc(db, "channels", channelId);
  await runTransaction(db, async (tx) => {
    const subSnap = await tx.get(subRef);
    if (subSnap.exists()) return;
    tx.set(subRef, { uid, subscribedAt: serverTimestamp() });
    tx.update(channelRef, { subscriberCount: increment(1) });
  });
}

async function removeSubscriberTx(
  channelId: string,
  uid: string,
  ownerError: string
) {
  const subRef = doc(db, "channels", channelId, "subscribers", uid);
  const channelRef = doc(db, "channels", channelId);
  await runTransaction(db, async (tx) => {
    const channelSnap = await tx.get(channelRef);
    const subSnap = await tx.get(subRef);
    if (channelSnap.exists() && channelSnap.data().ownerId === uid) {
      throw new Error(ownerError);
    }
    if (!subSnap.exists()) return;
    tx.delete(subRef);
    tx.update(channelRef, { subscriberCount: increment(-1) });
  });
}

export async function unsubscribeFromChannel(channelId: string, uid: string) {
  await removeSubscriberTx(
    channelId,
    uid,
    "Owner cannot unsubscribe from own channel"
  );
}

export async function removeSubscriber(channelId: string, uid: string) {
  await removeSubscriberTx(channelId, uid, "Cannot remove the channel owner");
}

export async function getChannelSubscribers(
  channelId: string
): Promise<ChannelSubscriber[]> {
  const subsSnap = await getDocs(
    query(
      collection(db, "channels", channelId, "subscribers"),
      orderBy("subscribedAt", "desc")
    )
  );
  const uids = subsSnap.docs.map((d) => d.id);
  if (uids.length === 0) return [];

  const usersMap = await getUsersByIds(uids);

  return subsSnap.docs.map((d) => {
    const data = d.data();
    const user = usersMap[d.id];
    return {
      uid: d.id,
      subscribedAt: data.subscribedAt,
      username: user?.username || "Unknown",
      avatarUrl: user?.avatarUrl || null,
    };
  });
}

export async function getChannelByOwner(uid: string): Promise<Channel | null> {
  const q = query(
    collection(db, "channels"),
    where("ownerId", "==", uid),
    limit(1)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() } as Channel;
}

export function subscribeToMyChannels(
  uid: string,
  callback: (channels: Channel[]) => void,
  onInitialLoad?: () => void
) {
  const subsQuery = query(
    collectionGroup(db, "subscribers"),
    where("uid", "==", uid)
  );
  const channelUnsubs = new Map<string, () => void>();
  const channelsMap = new Map<string, Channel>();
  let initialLoadComplete = false;
  let receivedInitialList = false;
  let awaitingInitialChannels = new Set<string>();
  const completeInitialLoad = () => {
    if (initialLoadComplete || awaitingInitialChannels.size > 0) return;
    initialLoadComplete = true;
    onInitialLoad?.();
  };
  const emit = () => callback(Array.from(channelsMap.values()));

  const unsubList = onSnapshot(subsQuery, (snap) => {
    const currentIds = new Set(snap.docs.map((d) => d.ref.parent.parent!.id));
    if (!receivedInitialList) {
      receivedInitialList = true;
      awaitingInitialChannels = new Set(currentIds);
    }
    for (const [id, unsub] of channelUnsubs) {
      if (!currentIds.has(id)) {
        unsub();
        channelUnsubs.delete(id);
        channelsMap.delete(id);
      }
    }
    currentIds.forEach((id) => {
      if (channelUnsubs.has(id)) return;
      const unsub = onSnapshot(doc(db, "channels", id), (chSnap) => {
        if (chSnap.exists()) {
          channelsMap.set(id, { id: chSnap.id, ...chSnap.data() } as Channel);
        } else {
          channelsMap.delete(id);
        }
        emit();
        awaitingInitialChannels.delete(id);
        completeInitialLoad();
      });
      channelUnsubs.set(id, unsub);
    });
    emit();
    completeInitialLoad();
  });

  return () => {
    unsubList();
    channelUnsubs.forEach((unsub) => unsub());
  };
}

const CHANNEL_POSTS_PAGE_SIZE = 50;

function recentChannelPostsQuery(channelId: string, pageSize: number) {
  return query(
    collection(db, "channels", channelId, "posts"),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    limit(pageSize)
  );
}

export function readCachedChannelPosts(channelId: string, pageSize: number) {
  return readCachedTimeline<ChannelPost>(recentChannelPostsQuery(channelId, pageSize));
}

export function subscribeToChannelPosts(
  channelId: string,
  callback: (posts: ChannelPost[], hasMore: boolean, hasPendingWrites: boolean) => void,
  onError?: (error: Error) => void
) {
  const q = recentChannelPostsQuery(channelId, CHANNEL_POSTS_PAGE_SIZE);
  const readSnapshot = createTimelineSnapshotReader<ChannelPost>();
  return subscribeToSearchableTimeline(q, `channel:${channelId}`, CHANNEL_POSTS_PAGE_SIZE, (snap) => {
    callback(readSnapshot(snap), snap.size === CHANNEL_POSTS_PAGE_SIZE, snap.metadata.hasPendingWrites);
  }, onError);
}

export async function loadOlderChannelPosts(
  channelId: string,
  beforePost: Pick<ChannelPost, "id" | "createdAt">
): Promise<{ posts: ChannelPost[]; hasMore: boolean }> {
  const q = query(
    collection(db, "channels", channelId, "posts"),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    startAfter(beforePost.createdAt, beforePost.id),
    limit(CHANNEL_POSTS_PAGE_SIZE)
  );
  const uid = auth.currentUser?.uid;
  const snap = await getDocs(q);
  indexLoadedTimeline(uid, `channel:${channelId}`, snap);
  return {
    posts: snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as ChannelPost)
      .reverse(),
    hasMore: snap.docs.length === CHANNEL_POSTS_PAGE_SIZE,
  };
}

export function subscribeToChannelPost(
  channelId: string,
  postId: string,
  callback: (post: ChannelPost | null) => void
) {
  return onSnapshot(doc(db, "channels", channelId, "posts", postId), (snap) => {
    callback(
      snap.exists() ? ({ id: snap.id, ...snap.data() } as ChannelPost) : null
    );
  });
}

async function bumpUnreadForSubscribers(
  channelId: string,
  authorId: string,
  channelUpdate: Record<string, any>
) {
  const subsSnap = await getDocs(
    collection(db, "channels", channelId, "subscribers")
  );
  subsSnap.docs.forEach((d) => {
    if (d.id === authorId) return;
    channelUpdate[`unreadCounts.${d.id}`] = increment(1);
  });
}

export async function createChannelPost(
  channelId: string,
  authorId: string,
  text: string,
  postId: string,
  media?: { url: string; width?: number; height?: number }
) {
  const channelRef = doc(db, "channels", channelId);
  const postRef = doc(channelRef, "posts", postId);
  const assertAuthor = () => {
    if (auth.currentUser?.uid !== authorId) throw new Error("Account changed during publication");
  };
  assertAuthor();

  // This one-shot server read does not need to populate the timeline's IndexedDB cache.
  const subscribers = getLiteDocs(
    liteCollection(getLiteFirestore(db.app), "channels", channelId, "subscribers")
  );
  const publication = runTransaction(db, async (transaction) => {
    assertAuthor();
    const [existing, membership] = await Promise.all([transaction.get(postRef), subscribers]);
    assertAuthor();
    if (existing.exists()) return;

    const channelUpdate: DocumentData = {
      lastPostAt: serverTimestamp(),
      lastPostId: postId,
      lastPostPreview: computePostPreview(text, media?.url),
    };
    if (membership.size >= COMPACT_UNREAD_THRESHOLD) {
      // Re-read on transaction retry so concurrent posts and read resets stay serialized.
      const channel = await transaction.get(channelRef);
      assertAuthor();
      const counts = new Map<string, number>(Object.entries(channel.data()?.unreadCounts ?? {}));
      for (const { id } of membership.docs) {
        if (id === authorId) continue;
        const previous = counts.get(id);
        counts.set(id, typeof previous === "number" ? previous + 1 : 1);
      }
      channelUpdate.unreadCounts = Object.fromEntries(counts);
    } else {
      for (const { id } of membership.docs) {
        if (id !== authorId) channelUpdate[`unreadCounts.${id}`] = increment(1);
      }
    }

    transaction.set(postRef, {
      authorId,
      text,
      imageUrl: media?.url ?? null,
      ...(media?.width ? { imageWidth: media.width } : {}),
      ...(media?.height ? { imageHeight: media.height } : {}),
      createdAt: serverTimestamp(),
      reactions: {},
      commentCount: 0,
      views: 0,
    });
    transaction.update(channelRef, channelUpdate);
  });
  await Promise.all([subscribers, publication]);
}

export async function markChannelAsRead(channelId: string, uid: string) {
  await updateDoc(doc(db, "channels", channelId), {
    [`unreadCounts.${uid}`]: 0,
  });
}

export async function togglePostReaction(
  channelId: string,
  postId: string,
  token: string,
  uid: string,
  knownReactions?: Record<string, string[]>
) {
  const postRef = doc(db, "channels", channelId, "posts", postId);
  let reactions = knownReactions;
  if (!reactions) {
    const snap = await getDoc(postRef);
    if (!snap.exists()) return;
    reactions = (snap.data().reactions || {}) as Record<string, string[]>;
  }
  await updateDoc(postRef, buildReactionPatch(reactions, token, uid));
}

export async function toggleCommentReaction(
  channelId: string,
  postId: string,
  commentId: string,
  token: string,
  uid: string
) {
  const commentRef = doc(
    db,
    "channels",
    channelId,
    "posts",
    postId,
    "comments",
    commentId
  );
  const snap = await getDoc(commentRef);
  if (!snap.exists()) return;
  const reactions = (snap.data().reactions || {}) as Record<string, string[]>;
  await updateDoc(commentRef, buildReactionPatch(reactions, token, uid));
}

export async function markPostViewed(
  channelId: string,
  postId: string,
  uid: string
) {
  const viewerRef = doc(
    db,
    "channels",
    channelId,
    "posts",
    postId,
    "viewers",
    uid
  );
  const postRef = doc(db, "channels", channelId, "posts", postId);
  await runTransaction(db, async (tx) => {
    const viewerSnap = await tx.get(viewerRef);
    if (viewerSnap.exists()) return;
    tx.set(viewerRef, { uid, viewedAt: serverTimestamp() });
    tx.update(postRef, { views: increment(1) });
  });
}

export async function deleteChannelPosts(channelId: string, postIds: string[]) {
  const ids = [...new Set(postIds)];
  if (!channelId || ids.length === 0) return;

  const idSet = new Set(ids);
  const channelRef = doc(db, "channels", channelId);

  const [channelSnap, recentSnap] = await Promise.all([
    getDoc(channelRef),
    getDocs(
      query(
        collection(db, "channels", channelId, "posts"),
        orderBy("createdAt", "desc"),
        limit(ids.length + 1)
      )
    ),
  ]);

  const channelPatch: Record<string, any> = {};

  if (channelSnap.exists()) {
    const data = channelSnap.data();

    const currentPins = readChannelPins(data);
    const nextPins = currentPins.filter((p) => !idSet.has(p.id));
    if (nextPins.length !== currentPins.length) {
      Object.assign(channelPatch, buildChannelPinPatch(nextPins));
    }

    const lastAffected = !data.lastPostId || idSet.has(data.lastPostId);
    if (lastAffected) {
      const latest = recentSnap.docs.find((d) => !idSet.has(d.id));
      if (!latest) {
        channelPatch.lastPostId = null;
        channelPatch.lastPostPreview = "";
      } else {
        const latestData = latest.data() as ChannelPost;
        channelPatch.lastPostId = latest.id;
        channelPatch.lastPostAt = latestData.createdAt ?? serverTimestamp();
        channelPatch.lastPostPreview = computePostPreview(
          latestData.text,
          latestData.imageUrl
        );
      }
    }
  }

  const hasChannelPatch = Object.keys(channelPatch).length > 0;

  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += DELETE_BATCH_SIZE) {
    chunks.push(ids.slice(i, i + DELETE_BATCH_SIZE));
  }

  await Promise.all(
    chunks.map((chunk, index) => {
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.delete(doc(db, "channels", channelId, "posts", id));
      });
      if (hasChannelPatch && index === chunks.length - 1) {
        batch.update(channelRef, channelPatch);
      }
      return batch.commit();
    })
  );
}

export async function deleteChannelPost(channelId: string, postId: string) {
  await deleteChannelPosts(channelId, [postId]);
}

export async function deleteChannel(channelId: string) {
  if (!channelId) return;

  const channelRef = doc(db, "channels", channelId);
  const [postsSnap, subscribersSnap, activityRefs] = await Promise.all([
    getDocs(collection(channelRef, "posts")),
    getDocs(collection(channelRef, "subscribers")),
    getDocs(collection(channelRef, "commentActivity")).then((snap) => snap.docs.map((item) => item.ref)).catch((error) => {
      if (error instanceof FirebaseError && error.code === "permission-denied") return [];
      throw error;
    }),
  ]);
  const refs = [...subscribersSnap.docs.map((snap) => snap.ref), ...activityRefs];

  for (const postSnap of postsSnap.docs) {
    const [commentsSnap, viewersSnap] = await Promise.all([
      getDocs(collection(postSnap.ref, "comments")),
      getDocs(collection(postSnap.ref, "viewers")),
    ]);
    refs.push(
      ...commentsSnap.docs.map((snap) => snap.ref),
      ...viewersSnap.docs.map((snap) => snap.ref),
      postSnap.ref
    );
  }
  refs.push(channelRef);

  for (let index = 0; index < refs.length; index += DELETE_BATCH_SIZE) {
    const batch = writeBatch(db);
    refs.slice(index, index + DELETE_BATCH_SIZE).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

export function subscribeToPostComments(
  channelId: string,
  postId: string,
  callback: (comments: ChannelComment[]) => void
) {
  const q = query(
    collection(db, "channels", channelId, "posts", postId, "comments"),
    orderBy("createdAt", "asc")
  );
  const readSnapshot = createTimelineSnapshotReader<ChannelComment>();
  return onSnapshot(q, (snap) => {
    callback(readSnapshot(snap));
  });
}

export async function createComment(
  channelId: string,
  postId: string,
  authorId: string,
  text: string,
  replyTo: ChannelCommentReplyTo | null = null,
  imageUrl: string | null = null,
  commentId?: string
) {
  const comments = collection(db, "channels", channelId, "posts", postId, "comments");
  const commentRef = commentId ? doc(comments, commentId) : doc(comments);
  const postRef = doc(db, "channels", channelId, "posts", postId);
  const activityRef = doc(db, "channels", channelId, "commentActivity", commentRef.id);
  const comment = {
    authorId,
    text,
    imageUrl: imageUrl || null,
    createdAt: serverTimestamp(),
    replyTo: replyTo || null,
    reactions: {},
  };

  function commit(includeActivity: boolean) {
    const batch = writeBatch(db);
    batch.set(commentRef, comment);
    batch.update(postRef, { commentCount: increment(1) });
    if (includeActivity) batch.set(activityRef, { postId, authorId, createdAt: serverTimestamp() });
    return batch.commit();
  }

  try {
    await commit(true);
  } catch (error) {
    if (!(error instanceof FirebaseError) || error.code !== "permission-denied") throw error;
    // Continue accepting comments if the app reaches a backend with the previous rules.
    await commit(false);
  }
}

export async function deleteComment(
  channelId: string,
  postId: string,
  commentId: string
) {
  const commentRef = doc(
    db,
    "channels",
    channelId,
    "posts",
    postId,
    "comments",
    commentId
  );
  const postRef = doc(db, "channels", channelId, "posts", postId);
  const activityRef = doc(db, "channels", channelId, "commentActivity", commentId);
  let activityExists = false;
  try {
    activityExists = (await getDoc(activityRef)).exists();
  } catch (error) {
    if (!(error instanceof FirebaseError) || error.code !== "permission-denied") throw error;
  }
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(commentRef);
    if (!snap.exists()) return;
    tx.delete(commentRef);
    if (activityExists) tx.delete(activityRef);
    tx.update(postRef, { commentCount: increment(-1) });
  });
}

function fetchUserBrief(uid: string): Promise<UserBrief | null> {
  const cached = userCache.get(uid);
  if (cached && Date.now() - cached.at < USER_CACHE_TTL_MS) {
    return Promise.resolve(cached.value);
  }
  const pending = userInflight.get(uid);
  if (pending) return pending;

  const request = getDoc(doc(db, "users", uid))
    .then((snap) => {
      const data = snap.exists() ? snap.data() : null;
      const value: UserBrief | null = data
        ? {
            username: data.username || "Unknown",
            avatarUrl: data.avatar || null,
          }
        : null;
      userCache.set(uid, { value, at: Date.now() });
      return value;
    })
    .catch(() => null)
    .finally(() => {
      userInflight.delete(uid);
    });

  userInflight.set(uid, request);
  return request;
}

export function getCachedUsers(uids: string[]): Record<string, UserBrief> {
  const out: Record<string, UserBrief> = {};
  const now = Date.now();
  for (const uid of uids) {
    const cached = userCache.get(uid);
    if (cached && cached.value && now - cached.at < USER_CACHE_TTL_MS) {
      out[uid] = cached.value;
    }
  }
  return out;
}

export async function getUsersByIds(
  uids: string[]
): Promise<Record<string, UserBrief>> {
  const uniqueIds = Array.from(new Set(uids));
  const results = await Promise.all(uniqueIds.map(fetchUserBrief));
  const map: Record<string, UserBrief> = {};
  uniqueIds.forEach((uid, i) => {
    const value = results[i];
    if (value) map[uid] = value;
  });
  return map;
}

export async function updateChannelPostText(
  channelId: string,
  postId: string,
  newText: string
) {
  const postRef = doc(db, "channels", channelId, "posts", postId);
  const channelRef = doc(db, "channels", channelId);

  const [postSnap, channelSnap] = await Promise.all([
    getDoc(postRef),
    getDoc(channelRef),
  ]);
  const imageUrl = postSnap.exists() ? postSnap.data().imageUrl : null;

  const batch = writeBatch(db);
  batch.update(postRef, { text: newText, edited: true });

  if (channelSnap.exists()) {
    const channelData = channelSnap.data();
    const update: Record<string, any> = {};

    if (channelData.lastPostId === postId) {
      update.lastPostPreview = computePostPreview(newText, imageUrl);
    }

    const pins = readChannelPins(channelData);
    if (pins.some((p) => p.id === postId)) {
      const preview = newText.trim() ? newText : imageUrl ? "📷 Photo" : "";
      update.pins = pins.map((p) =>
        p.id === postId ? { id: p.id, text: preview } : p
      );
    }

    if (Object.keys(update).length) batch.update(channelRef, update);
  }

  await batch.commit();
}

export async function addPinnedPost(
  channelId: string,
  postId: string,
  text: string
) {
  const ref = doc(db, "channels", channelId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = readChannelPins(snap.data());
    if (current.some((p) => p.id === postId)) return;
    tx.update(ref, buildChannelPinPatch([...current, { id: postId, text }]));
  });
}

export async function removePinnedPost(channelId: string, postId: string) {
  const ref = doc(db, "channels", channelId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const current = readChannelPins(snap.data());
    const next = current.filter((p) => p.id !== postId);
    if (next.length === current.length) return;
    tx.update(ref, buildChannelPinPatch(next));
  });
}

export async function pinChannelPost(channelId: string, postId: string) {
  await addPinnedPost(channelId, postId, "");
}

export async function unpinChannelPost(channelId: string) {
  await updateDoc(doc(db, "channels", channelId), buildChannelPinPatch([]));
}

export async function togglePinChannel(
  uid: string,
  channelId: string,
  pinned: boolean
) {
  await updateDoc(doc(db, "users", uid), {
    [`pinnedChannels.${channelId}`]: pinned,
  });
}

export async function forwardMessageToChannel(
  channelId: string,
  myUid: string,
  original: ForwardableContent
) {
  const postRef = doc(collection(db, "channels", channelId, "posts"));
  const channelRef = doc(db, "channels", channelId);

  const channelUpdate: Record<string, any> = {
    lastPostAt: serverTimestamp(),
    lastPostId: postRef.id,
    lastPostPreview: computePostPreview(original.text, original.imageUrl),
  };
  await bumpUnreadForSubscribers(channelId, myUid, channelUpdate);

  const batch = writeBatch(db);
  batch.set(postRef, {
    authorId: myUid,
    text: original.text || "",
    imageUrl: original.imageUrl || null,
    voiceUrl: original.voiceUrl || null,
    duration: original.duration ?? null,
    waveform: original.waveform ?? null,
    createdAt: serverTimestamp(),
    reactions: {},
    commentCount: 0,
    views: 0,
    forwardedFrom: buildForwardedFrom(original),
  });
  batch.update(channelRef, channelUpdate);
  await batch.commit();
}

export async function updateChannelInfo(
  channelId: string,
  data: { name?: string; description?: string; avatarUrl?: string }
): Promise<void> {
  const payload: Record<string, any> = {};

  if (data.name !== undefined) {
    const trimmed = data.name.trim();
    payload.name = trimmed;
    payload.nameLower = trimmed.toLowerCase();
  }

  if (data.description !== undefined) {
    payload.description = data.description.trim();
  }

  if (data.avatarUrl !== undefined) payload.avatarUrl = data.avatarUrl;

  if (Object.keys(payload).length === 0) return;
  await updateDoc(doc(db, "channels", channelId), payload);
}
