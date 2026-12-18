import { onSnapshot, type Query, type QueryDocumentSnapshot, type QuerySnapshot } from "firebase/firestore";
import { mergeLiveTimeline } from "@/lib/conversationTimeline";
import { auth } from "@/lib/firebase";
import { indexLocalMessages, removeLocalSearchScope, supportsLocalMessageSearch } from "@/lib/localMessageSearch";

function indexDocuments(uid: string, scope: string, docs: readonly QueryDocumentSnapshot[], removed: string[] = []) {
  if (uid !== auth.currentUser?.uid) return;
  const rows = docs.filter((doc) => !doc.metadata.hasPendingWrites)
    .map((doc) => ({ ...doc.data(), id: doc.id }));
  indexLocalMessages(uid, scope, [...rows, ...removed.map((id) => ({ id, deleted: true }))]);
}

export function indexLoadedTimeline(uid: string | undefined, scope: string, snapshot: QuerySnapshot) {
  if (uid && !snapshot.metadata.fromCache && supportsLocalMessageSearch()) {
    indexDocuments(uid, scope, snapshot.docs);
  }
}

export function subscribeToSearchableTimeline(
  query: Query,
  scope: string,
  pageSize: number,
  onRows: (snapshot: QuerySnapshot) => void,
  onError?: (error: Error) => void,
) {
  const uid = auth.currentUser?.uid;
  if (!uid || !supportsLocalMessageSearch()) return onSnapshot(query, onRows, (error) => onError?.(error));
  let emitted = false;
  let reindex = true;
  let confirmed: { id: string; createdAt: unknown }[] | null = null;
  return onSnapshot(query, { includeMetadataChanges: true }, (snapshot) => {
    if (!snapshot.metadata.fromCache) {
      let removed: string[] = [];
      if (!snapshot.metadata.hasPendingWrites) {
        const live = snapshot.docs.map((doc) => ({ id: doc.id, createdAt: doc.get("createdAt") as unknown })).reverse();
        if (confirmed) {
          // A full live page can evict older rows that are still searchable.
          const previousIds = new Set(confirmed.map(({ id }) => id));
          const retained = new Set(mergeLiveTimeline(confirmed, live, previousIds, live.length === pageSize)
            .map(({ id }) => id));
          removed = confirmed.filter(({ id }) => !retained.has(id)).map(({ id }) => id);
        }
        const liveIds = new Set(live.map(({ id }) => id));
        const dirty = reindex ? snapshot.docs : snapshot.docChanges({ includeMetadataChanges: true })
          .map(({ doc }) => doc).filter(({ id }) => liveIds.has(id));
        indexDocuments(uid, scope, dirty, removed);
        confirmed = live;
        reindex = false;
      } else {
        reindex = true;
      }
    } else {
      // Reconcile all current rows again when the server confirms the timeline.
      reindex = true;
    }
    if (!emitted || snapshot.docChanges().length) {
      emitted = true;
      onRows(snapshot);
    }
  }, (error) => {
    if (error.code === "permission-denied") removeLocalSearchScope(uid, scope);
    onError?.(error);
  });
}
