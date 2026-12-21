import { auth } from "@/lib/firebase";
import { sendGroupMessage } from "@/lib/firestore/groups";
import { prepareChatAttachment } from "@/lib/prepareChatAttachment";
import { createOutboxStore, revokeOutboxPreview } from "./create-outbox-store";
import type { UploadedAttachment } from "./outbox-storage";

type ReplyPreview = { id: string; text?: string; senderId?: string; imageUrl?: string };

export type GroupOutboxMessage = {
  id: string;
  groupId: string;
  senderId: string;
  senderName: string;
  text: string;
  file: File | null;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  isLocalVideo: boolean;
  replyTo: ReplyPreview | null;
  createdAt: Date;
  readBy: string[];
  reactions: Record<string, string[]>;
  pending: true;
  sendFailed: boolean;
  upload?: UploadedAttachment;
};

async function uploadAttachment(file: File): Promise<UploadedAttachment> {
  const isVideo = file.type.startsWith("video/");
  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", "jhravxtb");
  formData.append("folder", isVideo ? "group_videos" : "group_images");
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/dgylh67ms/${isVideo ? "video" : "image"}/upload`,
    { method: "POST", body: formData },
  );
  if (!response.ok) throw new Error("Upload failed");
  const data = await response.json();
  if (typeof data.secure_url !== "string" || !data.secure_url) throw new Error("Missing attachment URL");
  return {
    url: data.secure_url,
    width: !isVideo && typeof data.width === "number" ? data.width : undefined,
    height: !isVideo && typeof data.height === "number" ? data.height : undefined,
  };
}

export const useGroupOutbox = createOutboxStore<GroupOutboxMessage>("group");

async function deliver(message: GroupOutboxMessage, members: string[]) {
  const outbox = useGroupOutbox.getState();
  try {
    if (auth.currentUser?.uid !== message.senderId) return;
    let upload = message.upload;
    if (message.file && !upload) {
      const attachment = await prepareChatAttachment(message.file);
      if (auth.currentUser?.uid !== message.senderId) return;
      upload = await uploadAttachment(attachment);
      await outbox.saveUpload(message, upload);
    }
    if (auth.currentUser?.uid !== message.senderId) return;
    await sendGroupMessage(
      message.groupId, message.senderId, message.senderName, message.text, members,
      undefined, message.replyTo, upload?.url,
      upload?.width ?? message.imageWidth, upload?.height ?? message.imageHeight, message.id,
    );
    await outbox.remove(message);
  } catch (error) {
    console.error("Group send failed:", error);
    outbox.setFailed(message, true);
  }
}

export async function sendGroupOutboxMessage(message: GroupOutboxMessage, members: string[]) {
  if (auth.currentUser?.uid !== message.senderId) {
    revokeOutboxPreview(message);
    return;
  }
  await useGroupOutbox.getState().add(message);
  await deliver(message, members);
}

export async function retryGroupOutboxMessage(id: string, members: string[]) {
  const outbox = useGroupOutbox.getState();
  const message = outbox.messages.find((entry) => entry.id === id);
  if (!message?.sendFailed || auth.currentUser?.uid !== message.senderId) return;
  outbox.setFailed(message, false);
  await deliver(message, members);
}
