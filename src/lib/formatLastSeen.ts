const ONLINE_TIMEOUT_MS = 120_000;
const CLOCK_SKEW_MS = 30_000;

export type Presence = { online?: unknown; lastSeen?: unknown };

function getLastSeenAge(lastSeen: unknown, now: number): number | null {
  let time: number;
  if (lastSeen instanceof Date) {
    time = lastSeen.getTime();
  } else if (typeof lastSeen === "number") {
    time = lastSeen;
  } else if (typeof lastSeen === "string") {
    time = Date.parse(lastSeen);
  } else if (lastSeen && typeof lastSeen === "object" &&
    "toMillis" in lastSeen && typeof lastSeen.toMillis === "function") {
    time = lastSeen.toMillis();
  } else {
    return null;
  }

  const age = now - time;
  return Number.isFinite(age) && time > 0 && age >= -CLOCK_SKEW_MS
    ? Math.max(0, age)
    : null;
}

export function formatLastSeen(lastSeen: unknown, now = Date.now()): string {
  const age = getLastSeenAge(lastSeen, now);
  if (age === null) return "Offline";
  const diff = Math.floor(age / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `last seen ${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `last seen ${Math.floor(diff / 3600)}h ago`;
  return `last seen ${Math.floor(diff / 86400)}d ago`;
}

export function isOnline(user: Presence | null | undefined, now = Date.now()): boolean {
  if (user?.online !== true) return false;
  const age = getLastSeenAge(user.lastSeen, now);
  return age !== null && age < ONLINE_TIMEOUT_MS;
}
