import type { QuerySnapshot } from "firebase/firestore";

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
