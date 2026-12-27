import { createHash } from "node:crypto";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { reportReasons, type ReportReason, type ReportTarget } from "./contentReports";

const reports = "contentReports";
const dailyReportLimit = 15;
const pageSize = 25;

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,200}$/.test(value);
}

export function readReportInput(input: unknown): { target: ReportTarget; reason: ReportReason } | null {
  if (!input || typeof input !== "object") return null;
  const { kind, conversationId, contentId, reason } = input as Record<string, unknown>;
  if ((kind !== "chat" && kind !== "group" && kind !== "channel") ||
      !isId(conversationId) || !isId(contentId) ||
      typeof reason !== "string" || !Object.hasOwn(reportReasons, reason)) return null;
  return { target: { kind, conversationId, contentId }, reason: reason as ReportReason };
}

export function isReportModerator(uid: string, configured = process.env.NEXO_MODERATOR_UIDS ?? "") {
  return configured.split(",").some((id) => id.trim() === uid);
}

export async function createContentReport(db: Firestore, uid: string, target: ReportTarget, reason: ReportReason) {
  const { kind, conversationId, contentId } = target;
  const id = createHash("sha256").update(JSON.stringify([uid, kind, conversationId, contentId])).digest("hex");
  const report = db.collection(reports).doc(id);
  const counter = db.collection("contentReportLimits").doc(uid);
  const conversation = db.collection(`${kind}s`).doc(conversationId);
  const source = conversation.collection(kind === "channel" ? "posts" : "messages").doc(contentId);
  const now = Timestamp.now();
  const day = now.toDate().toISOString().slice(0, 10);

  return db.runTransaction(async (tx) => {
    if ((await tx.get(report)).exists) return "sent";
    const parent = (await tx.get(conversation)).data();
    if (!parent || parent.deleting ||
        (kind === "chat" && (!Array.isArray(parent.participantIds) || !parent.participantIds.includes(uid))) ||
        (kind === "group" && (!Array.isArray(parent.members) || !parent.members.includes(uid)))) return "unavailable";
    const item = (await tx.get(source)).data();
    const authorId = kind === "channel" ? item?.authorId : item?.senderId;
    if (!item || item.deleted || item.type === "call" || typeof authorId !== "string" || authorId === uid) {
      return "unavailable";
    }

    const usage = (await tx.get(counter)).data();
    const used = usage?.day === day ? Number(usage.count) || 0 : 0;
    if (used >= dailyReportLimit) return "limited";
    const description = item.type === "poll" ? item.poll?.question ?? item.text : item.text;

    tx.create(report, {
      target,
      reason,
      authorId,
      reporterId: uid,
      excerpt: typeof description === "string" ? description.slice(0, 800) : "",
      imageOrVideo: typeof item.imageUrl === "string" && Boolean(item.imageUrl),
      voice: typeof item.voiceUrl === "string" && Boolean(item.voiceUrl),
      createdAt: now,
      reviewed: false,
    });
    tx.set(counter, { day, count: used + 1 });
    return "sent";
  });
}

export function isReportId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export async function listContentReports(db: Firestore, cursor: string | null) {
  const collection = db.collection(reports);
  let query = collection.orderBy("createdAt", "desc").limit(pageSize + 1);
  if (cursor) {
    const anchor = await collection.doc(cursor).get();
    if (!anchor.exists) return null;
    query = query.startAfter(anchor);
  }
  const snapshot = await query.get();
  const items = snapshot.docs.slice(0, pageSize).map((doc) => {
    const { target, reason, excerpt, imageOrVideo, voice, createdAt, reviewed } = doc.data();
    return { id: doc.id, target, reason, excerpt, imageOrVideo, voice, createdAt: createdAt.toDate().toISOString(), reviewed };
  });
  return { items, cursor: snapshot.size > pageSize ? items[pageSize - 1].id : null };
}

export async function reviewContentReport(db: Firestore, uid: string, id: string) {
  const report = db.collection(reports).doc(id);
  return db.runTransaction(async (tx) => {
    const data = (await tx.get(report)).data();
    if (!data) return false;
    if (!data.reviewed) tx.update(report, { reviewed: true, reviewedBy: uid, reviewedAt: Timestamp.now() });
    return true;
  });
}
