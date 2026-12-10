import assert from "node:assert/strict";
import test from "node:test";
import { Timestamp } from "firebase/firestore";
import { formatLastSeen, isOnline } from "../src/lib/formatLastSeen.ts";

const now = Date.parse("2026-12-11T12:00:00Z");

test("online expires exactly two minutes after the last confirmed heartbeat", () => {
  const user = { online: true, lastSeen: Timestamp.fromMillis(now) };
  assert.equal(isOnline(user, now + 119_999), true);
  assert.equal(isOnline(user, now + 120_000), false);
  assert.equal(isOnline({ ...user, online: false }, now + 1), false);
  assert.equal(isOnline({ ...user, online: "false" }, now + 1), false);
});

test("last seen uses the same clock for supported legacy and Firestore values", () => {
  assert.equal(formatLastSeen(Timestamp.fromMillis(now), now + 59_999), "just now");
  assert.equal(formatLastSeen(new Date(now), now + 60_000), "last seen 1m ago");
  assert.equal(formatLastSeen(now, now + 3_600_000), "last seen 1h ago");
  assert.equal(formatLastSeen(new Date(now).toISOString(), now + 86_400_000), "last seen 1d ago");
});

test("missing, invalid and implausibly future timestamps don't produce a status", () => {
  for (const lastSeen of [undefined, null, false, "invalid", {}, new Date(NaN), now + 86_400_000]) {
    assert.equal(isOnline({ online: true, lastSeen }, now), false);
    assert.equal(formatLastSeen(lastSeen, now), "Offline");
  }
  assert.equal(isOnline({ online: true, lastSeen: now + 1_000 }, now), true);
});
