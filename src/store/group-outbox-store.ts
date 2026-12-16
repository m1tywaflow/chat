import { create } from "zustand";
import { auth } from "@/lib/firebase";
import { sendGroupMessage } from "@/lib/firestore/groups";

type ReplyPreview = { id: string; text?: string; senderId?: string; imageUrl?: string };
type UploadedAttachment = { url: string; width?: number; height?: number };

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

type GroupOutbox = {
  messages: GroupOutboxMessage[];
  send: (message: GroupOutboxMessage, members: string[]) => Promise<void>;
  retry: (id: string, members: string[]) => Promise<void>;
  confirm: (groupId: string, ids: ReadonlySet<string>) => void;
  keepForUser: (uid: string | null) => void;
};

function revokePreview(message: GroupOutboxMessage) {
  if (message.imageUrl?.startsWith("blob:")) URL.revokeObjectURL(message.imageUrl);
}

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

export const useGroupOutbox = create<GroupOutbox>((set, get) => {
  function removeMatches(matches: (message: GroupOutboxMessage) => boolean) {
    set((state) => {
      const remaining = state.messages.filter((message) => {
        if (!matches(message)) return true;
        revokePreview(message);
        return false;
      });
      return remaining.length === state.messages.length ? state : { messages: remaining };
    });
  }

  function update(id: string, patch: Partial<Pick<GroupOutboxMessage, "sendFailed" | "upload">>) {
    set((state) => {
      if (!state.messages.some((message) => message.id === id)) return state;
      return { messages: state.messages.map((message) => message.id === id ? { ...message, ...patch } : message) };
    });
  }

  async function deliver(message: GroupOutboxMessage, members: string[]) {
    try {
      let upload = message.upload;
      if (message.file && !upload) {
        upload = await uploadAttachment(message.file);
        update(message.id, { upload });
      }
      if (auth.currentUser?.uid !== message.senderId) return;
      await sendGroupMessage(
        message.groupId, message.senderId, message.senderName, message.text, members,
        undefined, message.replyTo, upload?.url,
        upload?.width ?? message.imageWidth, upload?.height ?? message.imageHeight, message.id,
      );
      removeMatches((entry) => entry.id === message.id);
    } catch (error) {
      console.error("Group send failed:", error);
      update(message.id, { sendFailed: true });
    }
  }

  return {
    messages: [],
    async send(message, members) {
      if (auth.currentUser?.uid !== message.senderId) {
        revokePreview(message);
        return;
      }
      set((state) => ({ messages: [...state.messages, message] }));
      await deliver(message, members);
    },
    async retry(id, members) {
      const message = get().messages.find((entry) => entry.id === id);
      if (!message?.sendFailed || auth.currentUser?.uid !== message.senderId) return;
      update(id, { sendFailed: false });
      await deliver(message, members);
    },
    confirm: (groupId, ids) => removeMatches((message) => message.groupId === groupId && ids.has(message.id)),
    keepForUser: (uid) => removeMatches((message) => message.senderId !== uid),
  };
});
