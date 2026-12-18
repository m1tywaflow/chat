import { conversationKey } from "@/lib/conversationArchive";
import { getMessageTime } from "@/lib/messageSearchDates";
import { getSearchableMessageFields, matchMessageText } from "@/lib/messageSearchText";
import type { MessageSearchResult, MessageSearchSource } from "@/lib/firestore/globalMessageSearch";

type SearchRow = Parameters<typeof getSearchableMessageFields>[0] & {
  id: string;
  createdAt?: unknown;
};
type Hit = { scope: string; id: string; timestamp: number | null; text: string };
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

export function setLocalSearchUser(uid: string | null) {
  if (uid === activeUser) return;
  closeSession();
  activeUser = uid;
  allowedScopes = null;
  failed = false;
}

function getSession() {
  if (failed || !supportsLocalMessageSearch()) return null;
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

export async function searchLocalMessages(
  uid: string,
  sources: MessageSearchSource[],
  term: string,
  signal: AbortSignal,
): Promise<MessageSearchResult[]> {
  const current = session;
  if (uid !== activeUser || !current || signal.aborted || !sources.length) return [];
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
  if (signal.aborted || uid !== activeUser) return [];
  return hits.flatMap((hit) => {
    const source = sourceByKey.get(hit.scope);
    const excerpt = matchMessageText({ text: hit.text }, term);
    return source && excerpt ? [{ source, messageId: hit.id, excerpt, timestamp: hit.timestamp }] : [];
  });
}
