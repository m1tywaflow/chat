import assert from "node:assert/strict";
import test from "node:test";
import { matchMessageText, normalizeMessageQuery } from "../src/lib/messageSearchText.ts";

test("global search matches a phrase across casing, line breaks and sticker tokens", () => {
  const term = normalizeMessageQuery("  ПРИВЕТ    МИР ");
  assert.equal(matchMessageText({ text: "Привет\n::sticker-id:: Мир!" }, term), "Привет Мир!");
  assert.equal(matchMessageText({ text: "::sticker-id::" }, "sticker-id"), null);
});

test("deleted rows are excluded and poll questions can match", () => {
  const term = normalizeMessageQuery("coffee");
  assert.equal(matchMessageText({ deleted: true, text: "coffee" }, term), null);
  assert.equal(matchMessageText({ poll: { question: "Coffee or tea?" } }, term), "Coffee or tea?");
});

test("a match deep in a long message stays visible in the excerpt", () => {
  const text = `${"Before ".repeat(100)}unique phrase ${"after ".repeat(100)}`;
  const excerpt = matchMessageText({ text }, "unique phrase");
  assert.ok(excerpt.includes("unique phrase"));
  assert.ok(excerpt.startsWith("…") && excerpt.endsWith("…"));
  assert.ok(excerpt.length < 190);
});
