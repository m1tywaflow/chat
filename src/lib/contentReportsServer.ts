import { createHash } from "node:crypto";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { reportReasons, type ReportAction, type ReportOutcome, type ReportReason, type ReportTarget } from "./contentReports";
import { hideReportedContent } from "./moderationContentServer";

const reports = "contentReports";
const dailyReportLimit = 15;
const pageSize = 25;

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,200}$/.test(value);
}

function readReportTarget(input: unknown): ReportTarget | null {
  if (!input || typeof input !== "object") return null;
  const { kind, conversationId, contentId } = input as Record<string, unknown>;
  if ((kind !== "chat" && kind !== "group" && kind !== "channel") ||
      !isId(conversationId) || !isId(contentId)) return null;
  return { kind, conversationId, contentId };
}

export function readReportInput(input: unknown): { target: ReportTarget; reason: ReportReason } | null {
  const target = readReportTarget(input);
  if (!target) return null;
  const reason = (input as Record<string, unknown>).reason;
  if (typeof reason !== "string" || !Object.hasOwn(reportReasons, reason)) return null;
  return { target, reason: reason as ReportReason };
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
    const { target, reason, excerpt, imageOrVideo, voice, createdAt, reviewed, outcome } = doc.data();
    return { id: doc.id, target, reason, excerpt, imageOrVideo, voice, createdAt: createdAt.toDate().toISOString(), reviewed, outcome: outcome ?? null };
  });
  return { items, cursor: snapshot.size > pageSize ? items[pageSize - 1].id : null };
}

export async function resolveContentReport(db: Firestore, uid: string, id: string, action: ReportAction) {
  const report = db.collection(reports).doc(id);
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(report);
    const data = snapshot.data();
    if (!data) return null;
    if (data.outcome) return data.outcome as ReportOutcome;
    const target = readReportTarget(data.target);
    const outcome: ReportOutcome = action === "dismiss" ? "dismissed" :
      target ? await hideReportedContent(db, tx, target, { authorId: data.authorId, createdAt: snapshot.createTime }) : "unavailable";
    tx.update(report, { reviewed: true, outcome, reviewedBy: uid, reviewedAt: Timestamp.now() });
    return outcome;
  });
}
