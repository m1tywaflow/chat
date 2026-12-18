import init, { MessageIndex } from "./search_index.js";

let loading;
self.onmessage = async ({ data }) => {
  try {
    const index = await (loading ??= init().then(() => new MessageIndex()));
    switch (data.kind) {
      case "update":
        index.update(data.scope, JSON.stringify(data.rows));
        break;
      case "retain":
        index.retain(JSON.stringify(data.scopes));
        break;
      case "remove":
        index.remove(data.scope);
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
