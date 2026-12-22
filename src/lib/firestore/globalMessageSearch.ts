import {
  collection, doc, documentId, getDocFromServer, getDocsFromServer, limit, orderBy, query, startAfter,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getMessageTime } from "@/lib/messageSearchDates";
import { matchMessageText } from "@/lib/messageSearchText";
import type { MessageTarget } from "@/lib/message-links";
import type { ConversationItem } from "@/lib/mergeConversations";

export type MessageSearchSource = { type: ConversationItem["type"]; id: string; title: string };
export type MessageSearchResult = {
  source: MessageSearchSource;
  messageId: string;
  excerpt: string;
  timestamp: number | null;
};

type Cursor = { source: MessageSearchSource; after?: QueryDocumentSnapshot };
const PAGE_SIZE = 50;
const CONCURRENCY = 6;

function messageCollection({ type, id }: MessageTarget["source"]) {
  const [parent, child] = type === "channel" ? ["channels", "posts"]
    : type === "group" ? ["groups", "messages"] : ["chats", "messages"];
  return collection(db, parent, id, child);
}

async function searchPage({ source, after }: Cursor, term: string) {
  const snapshot = await getDocsFromServer(query(
    messageCollection(source),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    ...(after ? [startAfter(after)] : []),
    limit(PAGE_SIZE),
  ));
  const results: MessageSearchResult[] = [];
  for (const item of snapshot.docs) {
    if (item.metadata.hasPendingWrites) continue;
    const data = item.data();
    const excerpt = matchMessageText(data, term);
    if (excerpt) results.push({ source, messageId: item.id, excerpt, timestamp: getMessageTime(data.createdAt) });
  }
  const tail = snapshot.docs.at(-1);
  return { results, next: tail && snapshot.size === PAGE_SIZE ? { source, after: tail } : null };
}

function permissionDenied(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "permission-denied";
}

export function createGlobalMessageSearch(sources: MessageSearchSource[], term: string) {
  let pending: Cursor[] = sources.map((source) => ({ source }));

  return async function searchOlder(signal: AbortSignal) {
    const results: MessageSearchResult[] = [];
    const retry: Cursor[] = [];
    // Cover one page in every remaining conversation. For small inboxes, look further
    // within the same request if that first pass has no matches.
    const firstPass = pending.length;
    const budget = Math.max(firstPass, 12);
    for (let scanned = 0; pending.length && scanned < budget;) {
      signal.throwIfAborted();
      const batch = pending.slice(0, Math.min(CONCURRENCY, budget - scanned));
      const pages = await Promise.allSettled(batch.map((cursor) => searchPage(cursor, term)));
      signal.throwIfAborted();
      pending = pending.slice(batch.length);
      scanned += batch.length;
      pages.forEach((page, index) => {
        if (page.status === "fulfilled") {
          results.push(...page.value.results);
          if (page.value.next) pending.push(page.value.next);
        } else if (!permissionDenied(page.reason)) {
          retry.push(batch[index]);
        }
      });
      if (scanned >= firstPass && results.length) break;
    }

    pending.push(...retry);
    return { results, hasMore: pending.length > 0, incomplete: retry.length > 0 };
  };
}

export async function searchResultStillAvailable({ source, messageId }: MessageTarget) {
  const snapshot = await readSearchMessageFromServer({ source, messageId });
  return snapshot.exists() && !snapshot.data().deleted;
}

export function readSearchMessageFromServer({ source, messageId }: MessageTarget) {
  return getDocFromServer(doc(messageCollection(source), messageId));
}
