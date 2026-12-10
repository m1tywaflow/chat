export type UnreadConversation = "chat" | "group" | "channel";

type UnreadData = {
  unreadCount?: Record<string, number>;
  unreadCounts?: Record<string, number>;
  unreadMentionCounts?: Record<string, number>;
};

export function getUnreadResetPatch(
  kind: UnreadConversation,
  data: UnreadData,
  uid: string,
  readThrough: number,
  newest: number | null,
): Record<string, number> | null {
  if (newest !== null && newest > readThrough) return null;

  const field = kind === "chat" ? "unreadCount" : "unreadCounts";
  const unread = data[field]?.[uid] ?? 0;
  const mentions = kind === "channel" ? 0 : data.unreadMentionCounts?.[uid] ?? 0;
  if (unread <= 0 && mentions <= 0) return null;

  return {
    [`${field}.${uid}`]: 0,
    ...(mentions > 0 ? { [`unreadMentionCounts.${uid}`]: 0 } : {}),
  };
}
