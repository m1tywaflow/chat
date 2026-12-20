import assert from "node:assert/strict";
import test from "node:test";
import { getMessageLinkHash, parseMessageLinkHash } from "../src/lib/message-links.ts";

test("message links round-trip all conversation types and encode document IDs", () => {
  for (const type of ["chat", "group", "channel"]) {
    const target = { source: { type, id: "conv_#1" }, messageId: "запись?25" };
    const hash = getMessageLinkHash(target);
    assert.ok(hash.startsWith(`#message/${type}/conv_%231/`));
    assert.deepEqual(parseMessageLinkHash(hash), target);
  }
});

test("message links reject malformed routes and path separators", () => {
  for (const hash of [
    "#settings",
    "#message/direct/chat/id",
    "#message/group//id",
    "#message/group/chat/id/extra",
    "#message/channel/a%2Fb/id",
    "#message/chat/chat/%2e%2e",
    "#message/chat/chat/%e0",
  ]) {
    assert.equal(parseMessageLinkHash(hash), null, hash);
  }
});
