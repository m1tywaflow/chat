import assert from "node:assert/strict";
import test from "node:test";
import { getUnreadResetPatch } from "../src/lib/conversationUnread.ts";

test("a read reset cannot clear newer messages delivered after leaving a chat", () => {
  const data = { unreadCount: { recipient: 2, other: 1 }, unreadMentionCounts: { recipient: 1 } };
  assert.equal(getUnreadResetPatch("chat", data, "recipient", 100, 101), null);
});

test("opening a conversation can clear the user's own counts through the loaded message", () => {
  const data = { unreadCounts: { recipient: 2, other: 1 }, unreadMentionCounts: { recipient: 1, other: 1 } };
  assert.deepEqual(getUnreadResetPatch("group", data, "recipient", 100, 100), {
    "unreadCounts.recipient": 0,
    "unreadMentionCounts.recipient": 0,
  });
  assert.equal(getUnreadResetPatch("group", data, "recipient", 99, 100), null);
  assert.equal(getUnreadResetPatch("group", data, "missing", 100, 100), null);
});

test("a cleared badge needs no second write and older documents can still be marked read", () => {
  assert.equal(getUnreadResetPatch("channel", { unreadCounts: { recipient: 0 } }, "recipient", 100, 100), null);
  assert.deepEqual(getUnreadResetPatch("chat", { unreadCount: { recipient: 1 } }, "recipient", 100, null), {
    "unreadCount.recipient": 0,
  });
});
