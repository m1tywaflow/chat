const STICKER_TOKEN = /::[\w-]+::/g;

export function normalizeMessageQuery(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

export function matchMessageText(data: {
  deleted?: unknown;
  text?: unknown;
  poll?: { question?: unknown } | null;
}, term: string) {
  if (data.deleted || !term) return null;
  for (const value of [data.poll?.question, data.text]) {
    if (typeof value !== "string") continue;
    const text = value.normalize("NFKC").replace(STICKER_TOKEN, " ").replace(/\s+/g, " ").trim();
    const match = text.toLowerCase().indexOf(term);
    if (match < 0) continue;
    const start = Math.max(0, match - 45);
    const end = match + term.length + 110;
    return (start ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
  }
  return null;
}
