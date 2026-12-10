type TimelineRow = { id: string; createdAt?: unknown };

function timestampParts(value: unknown): readonly [number, number] | null {
  if (value && typeof value === "object" && "seconds" in value && "nanoseconds" in value &&
      typeof value.seconds === "number" && typeof value.nanoseconds === "number") {
    return [value.seconds, value.nanoseconds];
  }
  const millis = value instanceof Date ? value.getTime()
    : typeof value === "number" ? value
    : typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(millis)) return null;
  const seconds = Math.floor(millis / 1000);
  return [seconds, (millis - seconds * 1000) * 1_000_000];
}

export function mergeLiveTimeline<T extends TimelineRow>(
  previous: T[],
  live: T[],
  previousLiveIds: ReadonlySet<string>,
  isFull: boolean
): T[] {
  const liveIds = new Set(live.map((row) => row.id));
  const firstLiveRow = live[0];
  const boundary = isFull ? timestampParts(firstLiveRow?.createdAt) : null;
  const history = previous.filter((row) => {
    if (liveIds.has(row.id)) return false;
    if (!previousLiveIds.has(row.id)) return true;
    if (!boundary) return false;
    const time = timestampParts(row.createdAt);
    if (!time) return false;
    // Match the query's ascending order by timestamp and document ID.
    const order = time[0] - boundary[0] || time[1] - boundary[1];
    return order < 0 || (order === 0 && row.id < firstLiveRow.id);
  });
  const merged = history.length ? [...history, ...live] : live;
  return merged.length === previous.length && merged.every((row, i) => row === previous[i])
    ? previous
    : merged;
}

export function prependTimelinePage<T extends TimelineRow>(previous: T[], older: T[]): T[] {
  const ids = new Set(previous.map((row) => row.id));
  const unique = older.filter((row) => !ids.has(row.id));
  return unique.length ? [...unique, ...previous] : previous;
}

export function reconcilePendingMessages<T extends { id: string }>(
  pending: T[],
  liveIds: ReadonlySet<string>
) {
  const matched = pending.filter((message) => liveIds.has(message.id));
  const rest = matched.length ? pending.filter((message) => !liveIds.has(message.id)) : pending;
  return { matched, rest };
}

export type TimelineAnchor = { row: HTMLElement; top: number };

export function captureTimelineAnchor(
  root: HTMLElement | null,
  row: HTMLElement | null
): TimelineAnchor | null {
  if (!root || !row || !root.contains(row)) return null;
  return { row, top: row.getBoundingClientRect().top - root.getBoundingClientRect().top };
}

export function restoreTimelineAnchor(root: HTMLElement | null, anchor: TimelineAnchor | null) {
  if (!root || !anchor || !root.contains(anchor.row)) return;
  const top = anchor.row.getBoundingClientRect().top - root.getBoundingClientRect().top;
  root.scrollTop += top - anchor.top;
}
