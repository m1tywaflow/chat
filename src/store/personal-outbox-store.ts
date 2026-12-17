import { createOutboxStore } from "./create-outbox-store";
import type { UploadedAttachment } from "./outbox-storage";

type ReplyPreview = {
  id: string;
  text?: string;
  senderId?: string;
  imageUrl?: string;
};

export type PersonalOutboxMessage = {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  file: File | null;
  imageUrl?: string;
  upload?: UploadedAttachment;
  isLocalVideo: boolean;
  replyTo: ReplyPreview | null;
  createdAt: Date;
  pending: true;
  sendFailed: boolean;
};

export const usePersonalOutbox = createOutboxStore<PersonalOutboxMessage>("personal");
