import { auth } from "@/lib/firebase";
import { readCachedChatMessages } from "@/lib/firestore/chats";

type PreviewMessage = Awaited<ReturnType<typeof readCachedChatMessages>>[number] & {
  deleted?: unknown;
};

const PREVIEW_SIZE = 16;
const MAX_CHATS = 12;
const previews = new Map<string, PreviewMessage[]>();
const warming = new Set<string>();
let owner: string | null = null;
let session = 0;

export function setChatPreviewUser(uid: string | null) {
  if (owner === uid) return;
  owner = uid;
  session++;
  previews.clear();
  warming.clear();
}

function isCurrentUser(uid: string | null) {
  return Boolean(uid && uid === owner && uid === auth.currentUser?.uid);
}

export function getChatPreview(uid: string | null, chatId: string | null) {
  return chatId && isCurrentUser(uid) ? previews.get(chatId) : undefined;
}

export function discardChatPreview(uid: string, chatId: string) {
  rememberChatPreview(uid, chatId, []);
}

export function rememberChatPreview(uid: string, chatId: string, messages: readonly PreviewMessage[]) {
  if (!isCurrentUser(uid)) return;
  previews.delete(chatId);
  previews.set(chatId, messages.filter((message) => !message.deleted).slice(-PREVIEW_SIZE));
  if (previews.size > MAX_CHATS) {
    const oldest = previews.keys().next().value;
    if (oldest !== undefined) previews.delete(oldest);
  }
}

export async function warmChatPreview(uid: string, chatId: string) {
  if (!isCurrentUser(uid) || previews.has(chatId) || warming.has(chatId)) return;
  const startedIn = session;
  warming.add(chatId);
  try {
    const rows = await readCachedChatMessages(chatId, PREVIEW_SIZE);
    if (startedIn === session && !previews.has(chatId) && rows.length) {
      rememberChatPreview(uid, chatId, rows);
    }
  } catch {
    // The local Firestore cache can be empty or unavailable.
  } finally {
    if (startedIn === session) warming.delete(chatId);
  }
}
