import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { buildChannelPost, computePostPreview, type ChannelPostMedia } from "@/lib/channelPostContent";

type PostInput = {
  text: string;
  imageUrl: string | null;
  media: ChannelPostMedia | null;
  publishAt: number;
};
type QueuedPost = Omit<PostInput, "publishAt"> & {
  channelId: string;
  authorId: string;
  publishAt: Timestamp;
  revision: number;
};

const queue = () => adminDb.collection("scheduledChannelPosts");
const channel = (id: string) => adminDb.collection("channels").doc(id);
export const isDocumentId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export class ScheduledPostError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

export function parseScheduledPost(value: unknown): PostInput {
  if (typeof value !== "object" || !value) throw new ScheduledPostError("Invalid post.");
  const { text, imageUrl, media, publishAt } = value as Record<string, unknown>;
  if (typeof text !== "string" || text.length > 16_000 || (!text.trim() && !imageUrl)) {
    throw new ScheduledPostError("Enter text or add an attachment.");
  }
  if (typeof publishAt !== "number" || !Number.isSafeInteger(publishAt) || publishAt <= Date.now() ||
      publishAt > Date.now() + 366 * 24 * 60 * 60_000) {
    throw new ScheduledPostError("Choose a future date within the next year.");
  }
  if (imageUrl !== null && (typeof imageUrl !== "string" || imageUrl.length > 4096 ||
      !URL.canParse(imageUrl) || new URL(imageUrl).protocol !== "https:")) {
    throw new ScheduledPostError("Invalid attachment URL.");
  }
  const size = media as Partial<ChannelPostMedia> | null;
  const validSize = (dimension: unknown): dimension is number =>
    typeof dimension === "number" && Number.isFinite(dimension) && dimension > 0;
  return {
    text: text.trim(), imageUrl, publishAt,
    media: imageUrl && validSize(size?.width) && validSize(size?.height) ? { width: size.width, height: size.height } : null,
  };
}

export async function listScheduledPosts(channelId: string, uid: string) {
  if ((await channel(channelId).get()).get("ownerId") !== uid) throw new ScheduledPostError("Only the channel owner can manage scheduled posts.", 403);
  const snapshot = await queue().where("channelId", "==", channelId).get();
  return snapshot.docs.flatMap((doc) => {
    const post = doc.data() as QueuedPost;
    return post.authorId === uid ? [{ ...post, id: doc.id, publishAt: post.publishAt.toMillis() }] : [];
  }).sort((a, b) => a.publishAt - b.publishAt || a.id.localeCompare(b.id));
}

export async function changeScheduledPost(
  channelId: string,
  id: string,
  uid: string,
  action: "create" | "edit" | "cancel",
  input: PostInput | null,
  revision?: number,
) {
  const channelRef = channel(channelId);
  const scheduledRef = queue().doc(id);
  await adminDb.runTransaction(async (transaction) => {
    const [owner, snapshot] = await transaction.getAll(channelRef, scheduledRef);
    if (owner.get("ownerId") !== uid) throw new ScheduledPostError("Only the channel owner can manage scheduled posts.", 403);
    const current = snapshot.data() as QueuedPost | undefined;
    if (current && (current.channelId !== channelId || current.authorId !== uid)) {
      throw new ScheduledPostError("Scheduled post not found.", 404);
    }

    if (action === "create") {
      if (current) return;
      if ((await transaction.get(channelRef.collection("posts").doc(id))).exists) return;
    } else {
      if (!current) throw new ScheduledPostError("This post was already published or cancelled.", 404);
      if (current.revision !== revision || current.publishAt.toMillis() <= Date.now()) {
        throw new ScheduledPostError("The scheduled post changed or reached its publication time. Refresh the list.", 409);
      }
    }

    if (action === "cancel") {
      transaction.delete(scheduledRef);
      return;
    }
    if (!input || input.publishAt <= Date.now()) throw new ScheduledPostError("Choose a future publication time.");
    transaction.set(scheduledRef, {
      ...input, channelId, authorId: uid,
      publishAt: Timestamp.fromMillis(input.publishAt),
      revision: current ? current.revision + 1 : 1,
    } satisfies QueuedPost);
  });
}

export async function publishDueScheduledPosts() {
  const now = Timestamp.now();
  const due = await queue().where("publishAt", "<=", now).orderBy("publishAt").limit(15).get();
  let published = 0;
  let failed = 0;
  for (const item of due.docs) {
    try {
      const didPublish = await adminDb.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(item.ref);
        const entry = snapshot.data() as QueuedPost | undefined;
        if (!entry || entry.publishAt.toMillis() > now.toMillis()) return false;
        const channelRef = channel(entry.channelId);
        const owner = await transaction.get(channelRef);
        if (owner.get("ownerId") !== entry.authorId) {
          transaction.delete(item.ref);
          return false;
        }
        const subscribers = await transaction.get(channelRef.collection("subscribers"));
        const postRef = channelRef.collection("posts").doc(item.id);
        const createdAt = FieldValue.serverTimestamp();
        const patch: Record<string, FieldValue | string> = {
          lastPostAt: createdAt, lastPostId: postRef.id,
          lastPostPreview: computePostPreview(entry.text, entry.imageUrl),
        };
        for (const subscriber of subscribers.docs) {
          if (subscriber.id !== entry.authorId) patch[`unreadCounts.${subscriber.id}`] = FieldValue.increment(1);
        }
        transaction.create(postRef, buildChannelPost(entry.authorId, entry.text, entry.imageUrl, entry.media, createdAt));
        transaction.update(channelRef, patch);
        transaction.delete(item.ref);
        return true;
      });
      if (didPublish) published += 1;
    } catch (error) {
      failed += 1;
      console.error("Could not publish scheduled post:", item.id, error);
    }
  }
  return { published, failed };
}
