import { createHash } from "node:crypto";
import type { DocumentData, Firestore, Transaction } from "firebase-admin/firestore";
import type { ReportTarget } from "./contentReports";

type ReportedSource = {
  authorId?: unknown;
  createdAt?: FirebaseFirestore.Timestamp;
};

function withoutPin(kind: ReportTarget["kind"], parent: DocumentData, contentId: string): DocumentData {
  const channel = kind === "channel";
  const field = channel ? "pins" : "pinnedMessages";
  const lastField = channel ? "pinnedPostId" : "pinnedMessage";
  const lastId = channel ? parent[lastField] : parent[lastField]?.id;
  const pins: Array<{ id: string; text?: string }> = Array.isArray(parent[field])
    ? parent[field]
    : lastId ? [{ id: lastId, text: parent.pinnedMessage?.text ?? "" }] : [];
  const next = pins.filter((pin) => pin && pin.id !== contentId);
  if (next.length === pins.length && lastId !== contentId) return {};
  const last = next.at(-1);
  return { [field]: next, [lastField]: channel ? last?.id ?? null : last ?? null };
}

function preview(item: DocumentData | undefined) {
  if (!item) return "";
  if (item.type === "poll") return `📊 ${item.poll?.question ?? item.text ?? ""}`;
  if (item.type === "call" && item.callStatus && item.senderId) {
    return `__call__|${item.callStatus}|${item.callType === "video" ? "video" : "audio"}|${item.senderId}`;
  }
  if (typeof item.text === "string" && item.text) return item.text;
  if (item.voiceUrl) return "Voice message";
  return item.imageUrl ? "📷 Photo" : "";
}

// Keep the source out of all normal reads while keeping one server-only copy.
export async function hideReportedContent(
  db: Firestore,
  tx: Transaction,
  target: ReportTarget,
  report: ReportedSource,
) {
  const { kind, conversationId, contentId } = target;
  const conversation = db.collection(`${kind}s`).doc(conversationId);
  const items = conversation.collection(kind === "channel" ? "posts" : "messages");
  const source = items.doc(contentId);
  const key = createHash("sha256").update(JSON.stringify([kind, conversationId, contentId])).digest("hex");
  const archive = kind === "channel"
    ? conversation.collection("moderatedPosts").doc(contentId)
    : db.collection("moderationHiddenContent").doc(key);
  const [parentSnap, sourceSnap, archiveSnap] = await tx.getAll(conversation, source, archive);
  const parent = parentSnap.data();
  const item = sourceSnap.data();
  if (archiveSnap.exists) return !item || item.moderated ? "hidden" : "unavailable";
  const author = kind === "channel" ? item?.authorId : item?.senderId;
  if (!parent || !item || item.deleted || !item.createdAt || author !== report.authorId) return "unavailable";
  // Both timestamps come from Firestore. Content fields and application clocks can differ.
  if (sourceSnap.createTime && report.createdAt && sourceSnap.createTime.toMillis() > report.createdAt.toMillis()) {
    return "unavailable";
  }

  const patch = withoutPin(kind, parent, contentId);
  const recent = await tx.get(items.orderBy("createdAt", "desc").limit(20));
  const latest = recent.docs.find((doc) => !doc.get("deleted"));
  const currentId = kind === "channel" ? parent.lastPostId : kind === "group" ? parent.lastMessage?.messageId : null;
  if (currentId === contentId || (!currentId && latest?.id === contentId)) {
    const previous = recent.docs.find((doc) => doc.id !== contentId && !doc.get("deleted"));
    const data = previous?.data();
    const text = preview(data);
    if (kind === "channel") {
      patch.lastPostId = previous?.id ?? null;
      patch.lastPostPreview = text.slice(0, 80);
      if (data) patch.lastPostAt = data.createdAt;
    } else if (kind === "group") {
      patch.lastMessage = data && previous ? {
        messageId: previous.id, text, imageUrl: data.imageUrl ?? null, voiceUrl: data.voiceUrl ?? null,
        type: data.voiceUrl ? "voice" : data.imageUrl ? "image" : data.type === "poll" ? "poll" : "text",
        senderId: data.senderId, senderName: data.senderName ?? "", createdAt: data.createdAt,
      } : null;
    } else {
      patch.lastMessage = text;
      if (data) patch.lastMessageTime = data.createdAt;
    }
  }

  tx.create(archive, item);
  if (kind === "channel") tx.delete(source);
  else tx.set(source, { senderId: author, createdAt: item.createdAt, deleted: true, moderated: true });
  if (Object.keys(patch).length) tx.update(conversation, patch);
  return "hidden";
}
