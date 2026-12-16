import { timingSafeEqual } from "node:crypto";
import { publishDueScheduledPosts } from "@/lib/server/scheduledChannelPosts";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.SCHEDULED_POSTS_SECRET;
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await publishDueScheduledPosts();
  return Response.json(result, { status: result.failed ? 503 : 200 });
}
