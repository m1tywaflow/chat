import { adminAuth } from "@/lib/firebaseAdmin";
import {
  ScheduledPostError, changeScheduledPost, isDocumentId,
  listScheduledPosts, parseScheduledPost,
} from "@/lib/server/scheduledChannelPosts";

export const runtime = "nodejs";

async function handle(request: Request, action: "list" | "create" | "edit" | "cancel") {
  try {
    const authorization = request.headers.get("authorization");
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
    const identity = token ? await adminAuth.verifyIdToken(token).catch(() => null) : null;
    if (!identity) throw new ScheduledPostError("Sign in to manage scheduled posts.", 401);
    const { searchParams } = new URL(request.url);
    const channelId = searchParams.get("channelId");
    if (!isDocumentId(channelId)) throw new ScheduledPostError("Invalid channel.");
    if (action === "list") {
      return Response.json({
        posts: await listScheduledPosts(channelId, identity.uid),
        enabled: Boolean(process.env.SCHEDULED_POSTS_SECRET),
      }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (action === "create" && !process.env.SCHEDULED_POSTS_SECRET) {
      throw new ScheduledPostError("Scheduled publishing is unavailable.", 503);
    }
    const postId = searchParams.get("id");
    if (!isDocumentId(postId)) throw new ScheduledPostError("Invalid scheduled post.");
    const revision = Number(searchParams.get("revision"));
    if (action !== "create" && (!Number.isSafeInteger(revision) || revision < 1)) {
      throw new ScheduledPostError("Refresh the scheduled posts list.");
    }
    const input = action === "cancel" ? null : parseScheduledPost(await request.json().catch(() => null));
    await changeScheduledPost(channelId, postId, identity.uid, action, input, revision);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof ScheduledPostError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Scheduled posts request failed:", error);
    return Response.json({ error: "Could not update scheduled posts. Try again." }, { status: 500 });
  }
}

export const GET = (request: Request) => handle(request, "list");
export const POST = (request: Request) => handle(request, "create");
export const PATCH = (request: Request) => handle(request, "edit");
export const DELETE = (request: Request) => handle(request, "cancel");
