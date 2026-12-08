import assert from "node:assert/strict";
import test from "node:test";
import {
  extractMentionUsernames,
  getMentionQuery,
  insertMention,
  matchMentions,
} from "../src/lib/mentions.ts";

test("mentions preserve display casing and deduplicate recipients", () => {
  const text = "Привет, @Alice_1! @alice_1 и (@bob).";
  assert.deepEqual(Array.from(matchMentions(text), (match) => match[0]), [
    "@Alice_1", "@alice_1", "@bob",
  ]);
  assert.deepEqual(extractMentionUsernames(text), ["alice_1", "bob"]);
});

test("email, URL, invalid usernames and sticker tokens do not ping anyone", () => {
  const text = "me@alice.test https://example.com/@alice www.example.com/@bob ::sticker:: @@alice @ab @abcdefghijklmnopqrstu @aliceя";
  assert.deepEqual(extractMentionUsernames(text), []);
});

test("mention detection preserves punctuation around ordinary mentions", () => {
  assert.deepEqual(extractMentionUsernames("«@alice» — @BOB, ::one::@charlie"), [
    "alice", "bob", "charlie",
  ]);
});

test("typing a bare @ opens a query and moving inside a name replaces the whole token", () => {
  assert.deepEqual(getMentionQuery("Привет, @", 9, 9), { start: 8, end: 9, query: "" });
  assert.deepEqual(getMentionQuery("Hi @OLD, friend", 6, 6), { start: 3, end: 7, query: "ol" });
  assert.deepEqual(insertMention("Hi @OLD, friend", { start: 3, end: 7 }, "Alice"), {
    text: "Hi @Alice, friend", caret: 9,
  });
  assert.deepEqual(insertMention("@al", { start: 0, end: 3 }, "Alice"), {
    text: "@Alice ", caret: 7,
  });
});

test("autocomplete ignores email addresses, URLs, other scripts and text selections", () => {
  for (const text of ["me@al", "https://example.com/@al", "www.example.com/@al", "x@@", "@aliceя", "@\n"]) {
    assert.equal(getMentionQuery(text, text.length, text.length), null);
  }
  assert.equal(getMentionQuery("@alice", 3, 5), null);
});
