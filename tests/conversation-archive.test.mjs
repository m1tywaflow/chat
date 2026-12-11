import assert from "node:assert/strict";
import test from "node:test";
import { conversationKey, mergePinOrder, partitionConversations } from "../src/lib/conversationArchive.ts";

const chat = { type: "chat", id: "shared", data: { unreadCount: 2 } };
const group = { type: "group", id: "shared", data: { unreadCounts: { me: 3, peer: 5 } } };
const channel = { type: "channel", id: "shared", data: { unreadCounts: { me: 4, peer: 6 } } };
const items = [chat, group, channel];

test("reordering pins in either folder preserves the other folder's positions", () => {
  const ids = ["inbox1", "archive1", "inbox2", "archive2"];
  const reordered = mergePinOrder(ids, ["archive2", "archive1"]);
  assert.deepEqual(reordered, ["inbox1", "archive2", "inbox2", "archive1"]);
  assert.deepEqual(mergePinOrder(reordered, ["inbox2", "inbox1"]),
    ["inbox2", "archive2", "inbox1", "archive1"]);
});

test("archiving one kind never hides another with the same id", () => {
  for (const item of items) {
    const keys = new Set([conversationKey(item)]);
    const { inbox, archived } = partitionConversations(items, keys);
    assert.deepEqual(inbox, items.filter((other) => other !== item));
    assert.deepEqual(archived, [item]);
    keys.delete(conversationKey(item));
    assert.deepEqual(partitionConversations(items, keys).inbox, items);
  }
});

test("new messages and reads update archived rows without moving them into the inbox", () => {
  const keys = new Set(items.map(conversationKey));
  assert.deepEqual(partitionConversations(items, keys), { inbox: [], archived: items });
  const updated = [{ ...chat, data: { unreadCount: 3 } }, group, channel];
  assert.deepEqual(partitionConversations(updated, keys).archived, updated);
  const read = [{ ...chat, data: { unreadCount: 0 } }, group, channel];
  assert.deepEqual(partitionConversations(read, keys).archived, read);
});

test("saved messages stay in the regular list even if a stale archive key exists", () => {
  const saved = { type: "chat", id: "saved", data: { isSaved: true } };
  const keys = new Set(["chat:saved", "group:shared"]);
  assert.deepEqual(partitionConversations([chat, group, saved], keys), {
    inbox: [chat, saved], archived: [group],
  });
});

test("deleted chats and unavailable memberships cannot create an archive row", () => {
  const deleted = { type: "chat", id: "deleted", data: { deleted: true } };
  const keys = new Set(["chat:deleted", "channel:gone", "group:left"]);
  assert.deepEqual(partitionConversations([deleted, chat], keys), {
    inbox: [chat], archived: [],
  });
});
