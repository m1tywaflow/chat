const STICKER_TOKEN = /::[\w-]+::/g;

export function normalizeMessageQuery(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

type SearchableMessage = {
  deleted?: unknown;
  text?: unknown;
  poll?: { question?: unknown } | null;
};

export function getSearchableMessageFields(data: SearchableMessage) {
  if (data.deleted) return [];
  return [data.poll?.question, data.text].flatMap((value) => {
    if (typeof value !== "string") return [];
    const text = value.normalize("NFKC").replace(STICKER_TOKEN, " ").replace(/\s+/g, " ").trim();
    return text ? [text] : [];
  });
}

export function matchMessageText(data: SearchableMessage, term: string) {
  if (!term) return null;
  for (const text of getSearchableMessageFields(data)) {
    const match = text.toLowerCase().indexOf(term);
    if (match < 0) continue;
    const start = Math.max(0, match - 45);
    const end = match + term.length + 110;
    return (start ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
  }
  return null;
}
