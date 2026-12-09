export type MessageSearchDates = { from: string; to: string };

function localDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  // Date can normalize an impossible day to a date in the following month.
  return date.getDate() === Number(value.slice(-2)) ? date : null;
}

export function getSearchDateBounds({ from, to }: MessageSearchDates) {
  const start = localDate(from);
  const end = localDate(to);
  const invalid = Boolean(
    (from && !start) ||
    (to && !end) ||
    (start && end && start > end)
  );
  // Advance by a local calendar day, which can differ from 24 hours.
  if (end) end.setDate(end.getDate() + 1);
  return {
    from: start?.getTime() ?? null,
    toExclusive: end?.getTime() ?? null,
    invalid,
  };
}

export function getMessageTime(value: unknown): number | null {
  if (value == null) return null;
  let time: number;
  if (value instanceof Date) {
    time = value.getTime();
  } else if (typeof value === "number") {
    time = value;
  } else if (typeof value === "string") {
    time = Date.parse(value);
  } else if (typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function") {
    time = value.toMillis();
  } else if (typeof value === "object" && "seconds" in value && typeof value.seconds === "number") {
    time = value.seconds * 1000;
  } else {
    return null;
  }
  return Number.isFinite(time) ? time : null;
}
