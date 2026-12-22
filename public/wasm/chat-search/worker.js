import init, { MessageIndex } from "./search_index.js";
import { openSearchCache, readSearchCache, removeSearchRows, saveSearchRows } from "./cache.js";

let loading;

self.onmessage = async ({ data }) => {
  try {
    if (data.kind === "init" && !loading) {
      loading = Promise.all([init(), openSearchCache(data.cacheName)]).then(async ([, db]) => {
        const index = new MessageIndex();
        if (db) {
          try {
            index.restore(JSON.stringify(await readSearchCache(db)));
          } catch {
            // An unreadable cache does not disable in-memory search.
          }
        }
        return { index, db };
      });
    }
    if (!loading) return;
    const { index, db } = await loading;
    switch (data.kind) {
      case "update":
        index.update(data.scope, JSON.stringify(data.rows));
        if (db) saveSearchRows(db, data.scope, data.rows);
        break;
      case "retain":
        index.retain(JSON.stringify(data.scopes));
        break;
      case "remove":
        index.remove(data.scope);
        if (db) removeSearchRows(db, data.scope);
        break;
      case "search":
        self.postMessage({
          id: data.id,
          hits: JSON.parse(index.search(JSON.stringify(data.scopes), data.term, 60)),
        });
        break;
    }
  } catch {
    if (data.kind === "search") self.postMessage({ id: data.id, hits: [] });
  }
};
