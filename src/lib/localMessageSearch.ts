import { conversationKey } from "@/lib/conversationArchive";
import { auth } from "@/lib/firebase";
import { getMessageTime } from "@/lib/messageSearchDates";
import { getSearchableMessageFields, matchMessageText } from "@/lib/messageSearchText";
import {
  readSearchMessageFromServer,
  type MessageSearchResult,
  type MessageSearchSource,
} from "@/lib/firestore/globalMessageSearch";

type SearchRow = Parameters<typeof getSearchableMessageFields>[0] & {
  id: string;
  createdAt?: unknown;
};
type Hit = { scope: string; id: string; timestamp: number | null; text: string; restored: boolean };
type WorkerSession = { worker: Worker; pending: Map<number, (hits: Hit[]) => void> };

let activeUser: string | null = null;
let allowedScopes: Set<string> | null = null;
let session: WorkerSession | null = null;
let failed = false;
let nextId = 0;

export function supportsLocalMessageSearch() {
  return typeof window !== "undefined" && Boolean(window.electronAPI) &&
    /Windows/i.test(navigator.userAgent) && typeof Worker !== "undefined" &&
    typeof WebAssembly !== "undefined";
}

function closeSession() {
  session?.worker.terminate();
  for (const resolve of session?.pending.values() ?? []) resolve([]);
  session = null;
}

function cacheName(uid: string) {
  return `chatik-message-search:${uid}`;
}

export function setLocalSearchUser(uid: string | null) {
  if (uid === activeUser) return;
  const previous = activeUser;
  closeSession();
  activeUser = uid;
  allowedScopes = null;
  failed = false;
  if (supportsLocalMessageSearch()) {
    if (previous && typeof indexedDB !== "undefined") {
      try {
        indexedDB.deleteDatabase(cacheName(previous));
      } catch {
        // A disabled cache must not interfere with authentication.
      }
    }
    if (uid) getSession();
  }
}

function getSession() {
  if (!activeUser || failed || !supportsLocalMessageSearch()) return null;
  if (session) return session;
  try {
    const worker = new Worker("/wasm/chat-search/worker.js", { type: "module" });
    const pending = new Map<number, (hits: Hit[]) => void>();
    worker.onmessage = ({ data }: MessageEvent<{ id: number; hits: Hit[] }>) => {
      pending.get(data.id)?.(data.hits);
    };
    worker.onerror = () => {
      if (session?.worker !== worker) return;
      closeSession();
      failed = true;
    };
    worker.postMessage({ kind: "init", cacheName: cacheName(activeUser) });
    return (session = { worker, pending });
  } catch {
    failed = true;
    return null;
  }
}

export function setLocalSearchSources(uid: string, scopes: string[]) {
  if (uid !== activeUser || !supportsLocalMessageSearch()) return;
  if (allowedScopes?.size === scopes.length && scopes.every((scope) => allowedScopes?.has(scope))) return;
  allowedScopes = new Set(scopes);
  session?.worker.postMessage({ kind: "retain", scopes });
}

export function indexLocalMessages(uid: string | undefined, scope: string, rows: SearchRow[]) {
  if (!uid || uid !== activeUser || !rows.length || (allowedScopes && !allowedScopes.has(scope))) return;
  const current = getSession();
  if (!current) return;
  current.worker.postMessage({
    kind: "update",
    scope,
    rows: rows.map((row) => {
      const time = getMessageTime(row.createdAt);
      return {
        id: row.id,
        timestamp: time === null ? null : Math.trunc(time),
        fields: getSearchableMessageFields(row).map((text) => ({ text, folded: text.toLowerCase() })),
      };
    }),
  });
}

export function removeLocalSearchScope(uid: string | undefined, scope: string) {
  if (uid && uid === activeUser) session?.worker.postMessage({ kind: "remove", scope });
}

async function validateRestoredHit(uid: string, hit: Hit, source: MessageSearchSource, term: string, signal: AbortSignal) {
  try {
    const snapshot = await readSearchMessageFromServer({ source, messageId: hit.id });
    if (signal.aborted || uid !== activeUser || uid !== auth.currentUser?.uid || snapshot.metadata.hasPendingWrites) return null;
    const row = snapshot.data();
    if (!row || row.deleted) {
      indexLocalMessages(uid, hit.scope, [{ id: hit.id, deleted: true }]);
      return null;
    }
    const excerpt = matchMessageText(row, term);
    if (!excerpt) indexLocalMessages(uid, hit.scope, [{ ...row, id: hit.id }]);
    return excerpt ? { source, messageId: hit.id, excerpt, timestamp: getMessageTime(row.createdAt) } : null;
  } catch {
    // Keep unverified disk results out of the UI if access or the server is unavailable.
    return null;
  }
}

export async function searchLocalMessages(
  uid: string,
  sources: MessageSearchSource[],
  term: string,
  signal: AbortSignal,
  onResults: (results: MessageSearchResult[]) => void,
) {
  const current = session;
  if (uid !== activeUser || uid !== auth.currentUser?.uid || !current || signal.aborted || !sources.length) return;
  const { pending, worker } = current;
  const sourceByKey = new Map(sources.map((source) => [conversationKey(source), source]));
  const hits = await new Promise<Hit[]>((resolve) => {
    const id = ++nextId;
    function finish(found: Hit[]) {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      pending.delete(id);
      resolve(found);
    }
    const cancel = () => finish([]);
    const timer = window.setTimeout(cancel, 1200);
    signal.addEventListener("abort", cancel, { once: true });
    pending.set(id, finish);
    worker.postMessage({ kind: "search", id, scopes: [...sourceByKey.keys()], term });
  });
  if (signal.aborted || uid !== activeUser || uid !== auth.currentUser?.uid) return;
  const currentHits: MessageSearchResult[] = [];
  const restoredHits: Promise<MessageSearchResult | null>[] = [];
  for (const hit of hits) {
    const source = sourceByKey.get(hit.scope);
    if (!source || (allowedScopes && !allowedScopes.has(hit.scope))) continue;
    if (hit.restored) {
      // The cloud search covers additional pages and matches beyond this first batch.
      if (restoredHits.length < 6) restoredHits.push(validateRestoredHit(uid, hit, source, term, signal));
      continue;
    }
    const excerpt = matchMessageText({ text: hit.text }, term);
    if (excerpt) currentHits.push({ source, messageId: hit.id, excerpt, timestamp: hit.timestamp });
  }
  onResults(currentHits);
  if (restoredHits.length) {
    const verified = (await Promise.all(restoredHits)).filter((hit) => hit !== null);
    if (!signal.aborted && uid === activeUser && uid === auth.currentUser?.uid) {
      onResults([...currentHits, ...verified.filter((hit) => !allowedScopes || allowedScopes.has(conversationKey(hit.source)))]);
    }
  }
}
