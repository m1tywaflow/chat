const USERNAME_RE = /^[a-z0-9_]{3,20}$/i;
const PROFILE_PATH_RE = /^\/u\/([^/?#]+)\/?$/i;

export function normalizeUsername(value: string): string | null {
  const username = value.trim().replace(/^@/, "").toLowerCase();
  return USERNAME_RE.test(username) ? username : null;
}

export function createProfileLink(username: string): string | null {
  const normalized = normalizeUsername(username);
  if (!normalized || typeof window === "undefined") return null;
  return `${window.location.origin}/u/${encodeURIComponent(normalized)}`;
}

export function getUsernameFromProfileLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const match = url.pathname.match(PROFILE_PATH_RE);
    return match ? normalizeUsername(decodeURIComponent(match[1])) : null;
  } catch {
    return null;
  }
}
