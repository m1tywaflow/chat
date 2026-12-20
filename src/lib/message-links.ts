export type MessageTarget = {
  source: { type: "chat" | "group" | "channel"; id: string };
  messageId: string;
};

const PREFIX = "#message/";

function isDocumentId(value: string) {
  return value !== "" && value !== "." && value !== ".." && !value.includes("/");
}

export function isMessageLinkHash(value: string) {
  return value.startsWith(PREFIX);
}

export function getMessageLinkHash({ source, messageId }: MessageTarget) {
  return `${PREFIX}${source.type}/${encodeURIComponent(source.id)}/${encodeURIComponent(messageId)}`;
}

export function parseMessageLinkHash(hash: string): MessageTarget | null {
  if (!isMessageLinkHash(hash)) return null;
  const [type, conversation, message, extra] = hash.slice(PREFIX.length).split("/");
  if (type !== "chat" && type !== "group" && type !== "channel") return null;
  if (!conversation || !message || extra !== undefined) return null;
  try {
    const id = decodeURIComponent(conversation);
    const messageId = decodeURIComponent(message);
    return isDocumentId(id) && isDocumentId(messageId) ? { source: { type, id }, messageId } : null;
  } catch {
    return null;
  }
}
