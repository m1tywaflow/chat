import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import {
  createContentReport, isReportId, isReportModerator, listContentReports, readReportInput, resolveContentReport,
} from "@/lib/contentReportsServer";

export const runtime = "nodejs";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function getUid(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return null;
  return adminAuth.verifyIdToken(token, true).then(({ uid }) => uid, () => null);
}

export async function POST(request: Request) {
  const uid = await getUid(request);
  if (!uid) return reply({}, 401);
  const input = readReportInput(await request.json().catch(() => null));
  if (!input) return reply({}, 400);
  try {
    const result = await createContentReport(adminDb, uid, input.target, input.reason);
    if (result === "unavailable") return reply({}, 404);
    if (result === "limited") return reply({}, 429);
    return reply({ sent: true });
  } catch {
    return reply({}, 503);
  }
}

export async function GET(request: Request) {
  const uid = await getUid(request);
  if (!uid) return reply({}, 401);
  if (!isReportModerator(uid)) return reply({}, 403);
  const { searchParams } = new URL(request.url);
  if (searchParams.get("access") === "1") return reply({ allowed: true });
  const cursor = searchParams.get("cursor");
  if (cursor !== null && !isReportId(cursor)) return reply({}, 400);
  try {
    const items = await listContentReports(adminDb, cursor);
    return items ? reply(items) : reply({}, 404);
  } catch {
    return reply({}, 503);
  }
}

export async function PATCH(request: Request) {
  const uid = await getUid(request);
  if (!uid) return reply({}, 401);
  if (!isReportModerator(uid)) return reply({}, 403);
  const input = await request.json().catch(() => null);
  if (!isReportId(input?.id) || (input.action !== "hide" && input.action !== "dismiss")) return reply({}, 400);
  try {
    const outcome = await resolveContentReport(adminDb, uid, input.id, input.action);
    return outcome ? reply({ outcome }) : reply({}, 404);
  } catch {
    return reply({}, 503);
  }
}
