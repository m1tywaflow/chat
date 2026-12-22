import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { initSync, MessageIndex } from "../public/wasm/chat-search/search_index.js";
import { getSearchableMessageFields, normalizeMessageQuery } from "../src/lib/messageSearchText.ts";

initSync({ module: readFileSync(new URL("../public/wasm/chat-search/search_index_bg.wasm", import.meta.url)) });

function update(index, scope, ...rows) {
  index.update(scope, JSON.stringify(rows.map((row) => ({
    id: row.id,
    timestamp: row.timestamp ?? null,
    fields: getSearchableMessageFields(row).map((text) => ({ text, folded: text.toLowerCase() })),
  }))));
}

function search(index, scopes, term, limit = 60) {
  return JSON.parse(index.search(JSON.stringify(scopes), normalizeMessageQuery(term), limit));
}

test("the local index finds Unicode phrases and ranks matches within requested conversations", () => {
  const index = new MessageIndex();
  try {
    update(index, "chat:one", { id: "shared", timestamp: 20, text: "Привет ::sticker::\nмир!" });
    update(index, "group:one", { id: "shared", timestamp: 30, poll: { question: "привет мир?" } });
    update(index, "channel:one", { id: "shared", timestamp: 40, text: "Привет мир" });
    const scopes = ["chat:one", "group:one"];
    assert.deepEqual(search(index, scopes, "ПРИВЕТ МИР").map((hit) => hit.scope), ["group:one", "chat:one"]);
    assert.deepEqual(search(index, scopes, "ивет", 1).map((hit) => hit.text), ["привет мир?"]);
    assert.deepEqual(search(index, scopes, "sticker"), []);
  } finally {
    index.free();
  }
});

test("edits replace indexed text and removed conversations stop returning results", () => {
  const index = new MessageIndex();
  try {
    update(index, "chat:one", { id: "a", text: "original" }, { id: "b", text: "deleted" });
    update(index, "chat:one", { id: "a", text: "changed" }, { id: "b", deleted: true });
    update(index, "group:one", { id: "a", text: "changed" });
    const scopes = ["chat:one", "group:one"];
    assert.deepEqual(search(index, scopes, "original"), []);
    assert.deepEqual(search(index, scopes, "deleted"), []);
    index.retain(JSON.stringify(["chat:one"]));
    assert.deepEqual(search(index, scopes, "changed").map((hit) => hit.scope), ["chat:one"]);
    index.remove("chat:one");
    assert.deepEqual(search(index, scopes, "changed"), []);
  } finally {
    index.free();
  }
});

test("disk hits require verification until replaced by a live message", () => {
  const index = new MessageIndex();
  try {
    const stored = { id: "shared", timestamp: 20, fields: [{ text: "Old text", folded: "old text" }] };
    index.restore(JSON.stringify([
      { ...stored, scope: "chat:one" },
      { ...stored, scope: "group:one" },
    ]));
    assert.deepEqual(search(index, ["chat:one"], "old").map(({ scope, restored }) => [scope, restored]), [
      ["chat:one", true],
    ]);

    update(index, "chat:one", { id: "shared", text: "New text" });
    update(index, "group:one", { id: "shared", deleted: true });
    assert.deepEqual(search(index, ["chat:one", "group:one"], "old"), []);
    assert.deepEqual(search(index, ["chat:one"], "new").map(({ restored }) => restored), [false]);
  } finally {
    index.free();
  }
});
