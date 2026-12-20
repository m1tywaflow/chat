import { auth } from "@/lib/firebase";
import { readCachedChatMessages } from "@/lib/firestore/chats";
import { readCachedGroupMessages } from "@/lib/firestore/groups";
import { readCachedChannelPosts } from "@/lib/firestore/channels";
import type { Channel } from "@/types/channel";

const PREVIEW_SIZE = 16;
const MAX_CONVERSATIONS = 12;

let owner: string | null = null;
let session = 0;
let channelSummaries: readonly Channel[] = [];
const openedChannels = new Map<string, Channel>();

function isCurrentUser(uid: string | null) {
  return Boolean(uid && uid === owner && uid === auth.currentUser?.uid);
}

function createConversationPreview<T extends { id: string; deleted?: unknown }>(
  readCached: (id: string, pageSize: number) => Promise<T[]>,
) {
  const previews = new Map<string, T[]>();
  const warming = new Set<string>();

  function get(uid: string | null, id: string | null) {
    return id && isCurrentUser(uid) ? previews.get(id) : undefined;
  }

  function remember(uid: string, id: string, messages: readonly T[]) {
    if (!isCurrentUser(uid)) return;
    previews.delete(id);
    previews.set(id, messages.filter((message) => !message.deleted).slice(-PREVIEW_SIZE));
    if (previews.size > MAX_CONVERSATIONS) {
      const oldest = previews.keys().next().value;
      if (oldest !== undefined) previews.delete(oldest);
    }
  }

  async function warm(uid: string, id: string) {
    if (!isCurrentUser(uid) || previews.has(id) || warming.has(id)) return;
    const startedIn = session;
    warming.add(id);
    try {
      const rows = await readCached(id, PREVIEW_SIZE);
      if (startedIn === session && !previews.has(id) && rows.length) remember(uid, id, rows);
    } catch {
      // The local Firestore cache can be empty or unavailable.
    } finally {
      if (startedIn === session) warming.delete(id);
    }
  }

  function clear() {
    previews.clear();
    warming.clear();
  }

  return { get, remember, warm, clear };
}

export const chatPreview = createConversationPreview(readCachedChatMessages);
export const groupPreview = createConversationPreview(readCachedGroupMessages);
export const channelPreview = createConversationPreview(readCachedChannelPosts);

export function setConversationPreviewUser(uid: string | null) {
  if (owner === uid) return;
  owner = uid;
  session++;
  chatPreview.clear();
  groupPreview.clear();
  channelPreview.clear();
  channelSummaries = [];
  openedChannels.clear();
}

export function setChannelPreviewSummaries(uid: string, channels: readonly Channel[]) {
  if (isCurrentUser(uid)) channelSummaries = channels;
}

export function getChannelPreviewSummary(uid: string, id: string) {
  if (!isCurrentUser(uid)) return undefined;
  return channelSummaries.find((channel) => channel.id === id) ?? openedChannels.get(id);
}

export function rememberChannelPreviewSummary(uid: string, id: string, channel: Channel | null) {
  if (!isCurrentUser(uid)) return;
  openedChannels.delete(id);
  if (!channel) {
    channelPreview.remember(uid, id, []);
    return;
  }
  openedChannels.set(id, channel);
  if (openedChannels.size > MAX_CONVERSATIONS) {
    const oldest = openedChannels.keys().next().value;
    if (oldest !== undefined) openedChannels.delete(oldest);
  }
}
