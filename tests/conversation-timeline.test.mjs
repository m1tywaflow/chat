import assert from "node:assert/strict";
import test from "node:test";
import { Timestamp } from "firebase/firestore";
import { mergeLiveTimeline, prependTimelinePage, captureTimelineAnchor, restoreTimelineAnchor, reconcilePendingMessages } from "../src/lib/conversationTimeline.ts";

const row = (id, nanos) => ({ id, createdAt: new Timestamp(10, nanos) });

test("a full live window keeps displaced rows, including equal timestamps", () => {
  const first = row("A", 10);
  const boundary = row("B", 10);
  const last = row("C", 11);
  const previous = [first, boundary];
  assert.deepEqual(mergeLiveTimeline(previous, [boundary, last], new Set(["A", "B"]), true), [first, boundary, last]);
});

test("older pages stay loaded, deleted live rows disappear, and unchanged snapshots reuse the array", () => {
  const previous = [row("A", 10), row("B", 11), row("C", 12)];
  const liveIds = new Set(["B", "C"]);
  assert.equal(mergeLiveTimeline(previous, previous.slice(1), liveIds, true), previous);
  assert.deepEqual(mergeLiveTimeline(previous, [previous[2]], liveIds, false), [previous[0], previous[2]]);
  assert.equal(prependTimelinePage(previous, [previous[0]]), previous);
  const older = row("Earlier", 0);
  assert.deepEqual(prependTimelinePage(previous, [older, previous[0]]), [older, ...previous]);
});

test("prepending preserves the rendered anchor without counting changes below it", () => {
  let top = -500;
  const item = { getBoundingClientRect: () => ({ top }) };
  const scroller = { contains: () => true, getBoundingClientRect: () => ({ top: 100 }), scrollTop: 900 };
  const anchor = captureTimelineAnchor(scroller, item);
  restoreTimelineAnchor(scroller, anchor);
  assert.equal(scroller.scrollTop, 900);
  top += 360;
  restoreTimelineAnchor(scroller, anchor);
  assert.equal(scroller.scrollTop, 1260);
  scroller.contains = () => false;
  restoreTimelineAnchor(scroller, anchor);
  assert.equal(scroller.scrollTop, 1260);
});

test("a confirmation removes only the optimistic message with its Firestore ID", () => {
  const older = { id: "older", text: "same" };
  const first = { id: "first", text: "same" };
  const second = { id: "second", text: "same" };
  const pending = [first, second];
  assert.equal(reconcilePendingMessages(pending, new Set([older.id])).rest, pending);
  assert.deepEqual(reconcilePendingMessages(pending, new Set([second.id])), {
    matched: [second],
    rest: [first],
  });
});
