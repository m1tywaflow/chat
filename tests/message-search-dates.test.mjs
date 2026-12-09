import assert from "node:assert/strict";
import test from "node:test";
import { getSearchDateBounds, getMessageTime } from "../src/lib/messageSearchDates.ts";

test("the end date includes the whole local calendar day across a clock change", () => {
  const { from, toExclusive, invalid } = getSearchDateBounds({
    from: "2026-03-29",
    to: "2026-03-29",
  });
  assert.equal(invalid, false);
  assert.equal(from, new Date(2026, 2, 29).getTime());
  assert.equal(toExclusive, new Date(2026, 2, 30).getTime());
  assert.ok(new Date(2026, 2, 29, 23, 59, 59, 999).getTime() < toExclusive);
});

test("open-ended ranges are supported and reversed dates are invalid", () => {
  assert.deepEqual(getSearchDateBounds({ from: "", to: "" }), {
    from: null, toExclusive: null, invalid: false,
  });
  assert.equal(getSearchDateBounds({ from: "", to: "2026-10-25" }).from, null);
  assert.equal(getSearchDateBounds({ from: "2026-10-25", to: "" }).toExclusive, null);
  assert.equal(getSearchDateBounds({ from: "2026-10-26", to: "2026-10-25" }).invalid, true);
});

test("date filters reject incomplete dates and days that do not exist", () => {
  for (const from of ["2026-1-09", "2026-02-29", "2026-13-01", "2026-01"]) {
    assert.equal(getSearchDateBounds({ from, to: "" }).invalid, true);
  }
  assert.equal(getSearchDateBounds({ from: "2028-02-29", to: "" }).invalid, false);
});

test("message dates support Firestore timestamps and older serialized values", () => {
  const date = new Date("2026-10-25T18:00:00Z");
  assert.equal(getMessageTime(date), date.getTime());
  assert.equal(getMessageTime({ toMillis: () => date.getTime() }), date.getTime());
  assert.equal(getMessageTime({ seconds: date.getTime() / 1000 }), date.getTime());
  assert.equal(getMessageTime(date.toISOString()), date.getTime());
  assert.equal(getMessageTime(null), null);
});
