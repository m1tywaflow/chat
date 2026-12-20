import { getDocsFromCache, type Query, type QuerySnapshot } from "firebase/firestore";

export async function readCachedTimeline<T extends { id: string }>(query: Query): Promise<T[]> {
  const snapshot = await getDocsFromCache(query);
  return snapshot.docs.filter((item) => !item.metadata.hasPendingWrites)
    .map((item) => ({ ...item.data(), id: item.id }) as T)
    .reverse();
}

export function createTimelineSnapshotReader<T extends { id: string }>() {
  const rows = new Map<string, T>();

  return (snapshot: QuerySnapshot): T[] => {
    for (const change of snapshot.docChanges()) {
      const { doc } = change;
      if (change.type === "removed") {
        rows.delete(doc.id);
      } else {
        rows.set(doc.id, { ...doc.data(), id: doc.id } as T);
      }
    }

    return snapshot.docs.map((doc) => rows.get(doc.id)!);
  };
}
