import {
  collection, documentId, getDocs, limit, orderBy, query, startAfter,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isCustomEmojiUrl } from "@/lib/customEmoji";
import { splitLinks } from "@/lib/links";
import { readChatMediaReference } from "@/lib/chatMediaReference";

export type GallerySource = "chats" | "groups" | "channels";
export type GalleryTab = "Photos" | "Videos" | "Links";
export type GalleryItem = { messageId: string; url: string; kind: GalleryTab };

const PAGE_SIZE = 50;

function isVideo(url: string) {
  return /\.(mp4|webm|mov|avi|mkv)(\?|$)/i.test(url) || url.includes("/video/upload/") ||
    readChatMediaReference(url)?.kind === "video";
}

function isHttpUrl(value: unknown): value is string {
  return typeof value === "string" && (/^https?:\/\//i.test(value) || Boolean(readChatMediaReference(value)));
}

export async function loadGalleryPage(
  source: GallerySource,
  id: string,
  cursor: QueryDocumentSnapshot | null,
) {
  const messages = collection(db, source, id, source === "channels" ? "posts" : "messages");
  const snapshot = await getDocs(query(
    messages,
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(PAGE_SIZE + 1),
  ));
  const docs = snapshot.docs.slice(0, PAGE_SIZE);
  const items: GalleryItem[] = [];

  for (const doc of docs) {
    const data = doc.data();
    if (data.deleted || doc.metadata.hasPendingWrites) continue;
    const text = typeof data.text === "string" ? data.text : "";
    const url = data.imageUrl;
    if (isHttpUrl(url) && !(!text.trim() && isCustomEmojiUrl(url))) {
      items.push({ messageId: doc.id, url, kind: isVideo(url) ? "Videos" : "Photos" });
    }

    const links = new Set(splitLinks(text).flatMap(({ type, value }) =>
      type === "link" ? [value] : []
    ));
    for (const link of links) items.push({ messageId: doc.id, url: link, kind: "Links" });
  }
  return {
    items,
    cursor: docs.at(-1) ?? cursor,
    hasMore: snapshot.size > PAGE_SIZE,
  };
}
