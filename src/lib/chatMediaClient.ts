import type { User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import {
  MEDIA_ACTIVE_COOKIE, MEDIA_COOKIE_PATH, readChatMediaReference,
  type ChatMediaKind, type MediaAudience,
} from "./chatMediaReference";

const endpoint = MEDIA_COOKIE_PATH;
let sessionSync: Promise<void> = Promise.resolve();
let mediaUid: string | undefined;

export async function syncChatMediaSession(user: User | null) {
  const uid = user?.uid;
  const clearActive = () => {
    document.cookie = `${MEDIA_ACTIVE_COOKIE}=; Path=${endpoint}; Max-Age=0; SameSite=Strict`;
  };
  if (!uid || mediaUid !== uid) clearActive();
  mediaUid = uid;
  const task = sessionSync.catch(() => {}).then(async () => {
    if (auth.currentUser?.uid !== uid) return;
    if (!user) {
      clearActive();
      await fetch(endpoint, { method: "DELETE", signal: AbortSignal.timeout(5000) });
      return;
    }
    const token = await user.getIdToken();
    if (auth.currentUser?.uid !== user.uid) return;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "session" }),
      signal: AbortSignal.timeout(5000),
    });
    if (auth.currentUser?.uid !== uid) clearActive();
    if (!response.ok) throw new Error("Couldn’t initialize private attachments");
  });
  sessionSync = task;
  await task;
}

async function requestMedia(body: unknown) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to send private attachments");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) throw new Error("Account changed during attachment preparation");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Private attachment request failed");
  return response.json();
}

export async function uploadPrivateChatMedia(file: Blob, chatId: string, kind: ChatMediaKind) {
  const upload = await requestMedia({ action: "upload", kind, audience: { kind: "chat", id: chatId } });
  const form = new FormData();
  form.append("file", file);
  for (const [key, value] of Object.entries(upload.fields)) form.append(key, String(value));
  const response = await fetch(upload.endpoint, { method: "POST", body: form });
  if (!response.ok) throw new Error("Private attachment upload failed");
  const receipt = await response.json();
  if (receipt.status !== "pending" || receipt.secure_url || receipt.url) {
    throw new Error("Cloudinary returned an unexpected private attachment");
  }
  const audience = { kind: "chat", id: chatId };
  for (const delay of [400, 800, 1600, 3200, 6400, 10000]) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    const saved = await requestMedia({ action: "finish", id: upload.id, audience });
    if (saved.pending) continue;
    if (!readChatMediaReference(saved.url)) throw new Error("Private attachment is unavailable");
    return {
      url: saved.url as string,
      width: typeof saved.width === "number" ? saved.width : undefined,
      height: typeof saved.height === "number" ? saved.height : undefined,
      duration: typeof saved.duration === "number" ? saved.duration : 0,
    };
  }
  throw new Error("Timed out preparing private attachment");
}

export async function forwardChatMedia<T extends { imageUrl?: string | null; voiceUrl?: string | null }>(
  original: T,
  audience: MediaAudience,
): Promise<T> {
  const share = async (url: string | null | undefined) => {
    if (!readChatMediaReference(url)) return url;
    const result = await requestMedia({ action: "share", url, audience });
    if (!readChatMediaReference(result.url)) throw new Error("Missing shared attachment");
    return result.url as string;
  };
  if (!readChatMediaReference(original.imageUrl) && !readChatMediaReference(original.voiceUrl)) return original;
  const [imageUrl, voiceUrl] = await Promise.all([share(original.imageUrl), share(original.voiceUrl)]);
  return { ...original, imageUrl, voiceUrl };
}
