// URLs and sticker tokens take priority over an @ inside them.
export const MESSAGE_TOKEN_RE =
  /(::[\w-]+::|(?:https?:\/\/|www\.)[^\s<>"]+|(?<![\p{L}\p{M}\p{N}_@])@[a-z0-9_]{3,20}(?![\p{L}\p{M}\p{N}_@]))/giu;

export function matchMentions(text: string): RegExpMatchArray[] {
  if (!text.includes("@")) return [];
  return Array.from(text.matchAll(MESSAGE_TOKEN_RE)).filter(([token]) =>
    token.startsWith("@")
  );
}

export function extractMentionUsernames(text: string): string[] {
  return Array.from(new Set(matchMentions(text).map(([token]) => token.slice(1).toLowerCase())));
}

const MENTION_QUERY_RE = /(?<![\p{L}\p{M}\p{N}_@])@([a-z0-9_]{0,20})$/iu;
const URL_PREFIX_RE = /(?:https?:\/\/|www\.)[^\s<>"]*$/iu;
const USERNAME_SUFFIX_RE = /^[a-z0-9_]*/i;
const WORD_CHARACTER_RE = /^[\p{L}\p{M}\p{N}_@]/u;

export type MentionQuery = { start: number; end: number; query: string };

export function getMentionQuery(
  text: string,
  selectionStart: number,
  selectionEnd: number
): MentionQuery | null {
  if (selectionStart !== selectionEnd) return null;

  const before = text.slice(0, selectionStart);
  const match = MENTION_QUERY_RE.exec(before);
  if (!match || URL_PREFIX_RE.test(before)) return null;

  const after = text.slice(selectionStart);
  const suffixLength = USERNAME_SUFFIX_RE.exec(after)?.[0].length ?? 0;
  if (match[1].length + suffixLength > 20 || WORD_CHARACTER_RE.test(after.slice(suffixLength))) {
    return null;
  }

  return { start: match.index, end: selectionStart + suffixLength, query: match[1].toLowerCase() };
}

export function insertMention(
  text: string,
  range: Pick<MentionQuery, "start" | "end">,
  username: string
) {
  const after = text.slice(range.end);
  const mention = `@${username}${after ? "" : " "}`;
  return {
    text: text.slice(0, range.start) + mention + after,
    caret: range.start + mention.length + (after.startsWith(" ") ? 1 : 0),
  };
}
