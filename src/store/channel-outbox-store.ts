import { collection, doc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { createChannelPost } from "@/lib/firestore/channels";
import { prepareChatAttachment } from "@/lib/prepareChatAttachment";
import { createOutboxStore } from "./create-outbox-store";
import { deleteOutboxMessage, readOutboxUpload, type PersistableOutboxMessage, type UploadedAttachment } from "./outbox-storage";

export type ChannelOutboxPost = PersistableOutboxMessage & {
  channelId: string;
  text: string;
  published?: true;
};

const CLOUDINARY_CLOUD = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? "dgylh67ms";
const CLOUDINARY_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET ?? "jhravxtb";

export const useChannelOutbox = createOutboxStore<ChannelOutboxPost>("channel");
let observedFeed: { channelId: string; senderId: string } | undefined;

export function observeChannelOutboxFeed(channelId: string, senderId: string) {
  const feed = { channelId, senderId };
  observedFeed = feed;
  return () => {
    if (observedFeed !== feed) return;
    observedFeed = undefined;
    useChannelOutbox.getState().confirm((post) =>
      post.channelId === channelId && post.senderId === senderId && post.published === true);
  };
}

async function uploadAttachment(file: File): Promise<UploadedAttachment> {
  const isVideo = file.type.startsWith("video/");
  const form = new FormData();
  form.append("file", file);
  form.append("upload_preset", CLOUDINARY_PRESET);
  form.append("folder", isVideo ? "channel_videos" : "channel_posts");
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/${isVideo ? "video" : "image"}/upload`,
    { method: "POST", body: form }
  );
  if (!response.ok) throw new Error("Post attachment upload failed");
  const data = await response.json();
  if (typeof data.secure_url !== "string" || !data.secure_url) throw new Error("Missing attachment URL");

  return {
    url: data.secure_url,
    width: Number.isFinite(data.width) && data.width > 0 ? data.width : undefined,
    height: Number.isFinite(data.height) && data.height > 0 ? data.height : undefined,
  };
}

async function publish(post: ChannelOutboxPost) {
  const outbox = useChannelOutbox.getState();
  try {
    if (auth.currentUser?.uid !== post.senderId) return;
    let upload = post.upload;
    if (post.file && !upload) {
      if (post.sendFailed) {
        // A different tab may have persisted the successful upload since this tab loaded.
        upload = await readOutboxUpload("channel", post).catch(() => undefined);
      }
      if (!upload) {
        const attachment = await prepareChatAttachment(post.file);
        if (auth.currentUser?.uid !== post.senderId) return;
        upload = await uploadAttachment(attachment);
        await outbox.saveUpload(post, upload);
      }
    }

    if (auth.currentUser?.uid !== post.senderId) return;
    await createChannelPost(post.channelId, post.senderId, post.text, post.id, upload);
  } catch (error) {
    console.error("Channel publication failed:", error);
    outbox.setFailed(post, true);
    return;
  }

  if (observedFeed?.channelId !== post.channelId || observedFeed.senderId !== post.senderId) {
    await outbox.remove(post);
    return;
  }

  // Keep the preview in an open feed until its snapshot arrives or the author leaves.
  useChannelOutbox.setState(({ messages }) => ({
    messages: messages.map((entry) => entry.id === post.id && entry.senderId === post.senderId
      ? { ...entry, published: true }
      : entry),
  }));
  await deleteOutboxMessage("channel", post).catch((error: unknown) => {
    console.error("Could not clear the published post from the local outbox:", error);
  });
}

export async function enqueueChannelPost(channelId: string, senderId: string, text: string, file: File | null) {
  if (auth.currentUser?.uid !== senderId) throw new Error("Account changed before publication");
  const post: ChannelOutboxPost = {
    id: doc(collection(db, "channels", channelId, "posts")).id,
    channelId,
    senderId,
    text,
    file,
    imageUrl: file ? URL.createObjectURL(file) : undefined,
    createdAt: new Date(),
    sendFailed: false,
  };
  await useChannelOutbox.getState().add(post);
  void publish(post);
}

export function retryChannelPost(id: string) {
  const outbox = useChannelOutbox.getState();
  const post = outbox.messages.find((entry) => entry.id === id);
  if (!post?.sendFailed || auth.currentUser?.uid !== post.senderId) return;
  outbox.setFailed(post, false);
  void publish(post);
}
