import { create } from "zustand";

type ReplyPreview = {
  id: string;
  text?: string;
  senderId?: string;
  imageUrl?: string;
};

type UploadedAttachment = { url: string; width?: number; height?: number };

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

type PersonalOutbox = {
  messages: PersonalOutboxMessage[];
  add: (message: PersonalOutboxMessage) => void;
  update: (id: string, patch: Partial<Pick<PersonalOutboxMessage, "sendFailed" | "upload">>) => void;
  remove: (id: string) => void;
  keepForUser: (uid: string | null) => void;
};

function revokePreview(message: PersonalOutboxMessage) {
  if (message.imageUrl?.startsWith("blob:")) URL.revokeObjectURL(message.imageUrl);
}

export const usePersonalOutbox = create<PersonalOutbox>((set) => ({
  messages: [],
  add: (message) => set(({ messages }) => ({ messages: [...messages, message] })),
  update: (id, patch) => set((state) => {
    if (!state.messages.some((message) => message.id === id)) return state;
    return { messages: state.messages.map((message) => message.id === id ? { ...message, ...patch } : message) };
  }),
  remove: (id) => set((state) => {
    const message = state.messages.find((entry) => entry.id === id);
    if (!message) return state;
    revokePreview(message);
    return { messages: state.messages.filter((entry) => entry.id !== id) };
  }),
  keepForUser: (uid) => set((state) => {
    const messages = state.messages.filter((message) => {
      if (message.senderId === uid) return true;
      revokePreview(message);
      return false;
    });
    return messages.length === state.messages.length ? state : { messages };
  }),
}));
