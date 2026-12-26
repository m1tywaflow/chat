export type ChatMediaKind = "image" | "video" | "voice";
export type MediaAudience = { kind: "chat" | "group" | "channel"; id: string };
export const MEDIA_COOKIE_PATH = "/api/chat-media";
export const MEDIA_ACTIVE_COOKIE = "nexo_media_active";

const reference = /^\/api\/chat-media\/(image|video|voice)\/([a-f0-9-]{36})\.([a-z0-9]{2,8})$/;

export function readChatMediaReference(url: unknown) {
  const match = typeof url === "string" ? reference.exec(url) : null;
  return match ? { kind: match[1] as ChatMediaKind, id: match[2], format: match[3] } : null;
}

export function chatMediaUrl(kind: ChatMediaKind, id: string, format: string) {
  return `/api/chat-media/${kind}/${id}.${format}`;
}
