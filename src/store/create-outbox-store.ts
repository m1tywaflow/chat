import { create } from "zustand";
import {
  deleteOutboxMessage,
  readOutboxMessages,
  writeOutboxMessage,
  writeOutboxUpload,
  type OutboxKind,
  type PersistableOutboxMessage,
  type UploadedAttachment,
} from "./outbox-storage";

type Outbox<T> = {
  messages: T[];
  add: (message: T) => Promise<void>;
  setFailed: (message: T, failed: boolean) => void;
  saveUpload: (message: T, upload: UploadedAttachment) => Promise<void>;
  remove: (message: T) => Promise<void>;
  confirm: (matches: (message: T) => boolean) => void;
  keepForUser: (uid: string | null) => Promise<void>;
};

export function revokeOutboxPreview(message: PersistableOutboxMessage) {
  if (message.imageUrl?.startsWith("blob:")) URL.revokeObjectURL(message.imageUrl);
}

function reportStorageError(error: unknown) {
  console.error("Could not access the local message outbox:", error);
}

export function createOutboxStore<T extends PersistableOutboxMessage>(kind: OutboxKind) {
  return create<Outbox<T>>((set, get) => {
    let activeUid: string | null = null;
    let accountRevision = 0;

    function update(message: T, patch: Partial<Pick<PersistableOutboxMessage, "sendFailed" | "upload">>) {
      set((state) => {
        if (activeUid !== message.senderId || !state.messages.some((entry) => entry.id === message.id)) return state;
        return { messages: state.messages.map((entry) => entry.id === message.id ? { ...entry, ...patch } : entry) };
      });
    }

    return {
      messages: [],
      async add(message) {
        set(({ messages }) => ({ messages: [...messages, message] }));
        await writeOutboxMessage(kind, message).catch(reportStorageError);
      },
      setFailed: (message, sendFailed) => update(message, { sendFailed }),
      async saveUpload(message, upload) {
        update(message, { upload });
        await writeOutboxUpload(kind, message, upload).catch(reportStorageError);
      },
      async remove(message) {
        set((state) => {
          const current = state.messages.find((entry) => entry.senderId === message.senderId && entry.id === message.id);
          if (!current) return state;
          revokeOutboxPreview(current);
          return { messages: state.messages.filter((entry) => entry !== current) };
        });
        await deleteOutboxMessage(kind, message).catch(reportStorageError);
      },
      confirm(matches) {
        const { messages, remove } = get();
        for (const message of messages) {
          if (matches(message)) void remove(message);
        }
      },
      async keepForUser(uid) {
        if (activeUid === uid) return;
        activeUid = uid;
        const revision = ++accountRevision;
        set((state) => {
          const messages = state.messages.filter((message) => {
            if (message.senderId === uid) return true;
            revokeOutboxPreview(message);
            return false;
          });
          return { messages };
        });
        if (!uid) return;

        try {
          const restored = await readOutboxMessages<T>(kind, uid);
          if (revision !== accountRevision) {
            restored.forEach(revokeOutboxPreview);
            return;
          }
          set((state) => {
            const existing = new Set(state.messages.map((message) => message.id));
            const missing = restored.filter((message) => {
              if (!existing.has(message.id)) return true;
              revokeOutboxPreview(message);
              return false;
            });
            return missing.length ? { messages: [...missing, ...state.messages] } : state;
          });
        } catch (error) {
          reportStorageError(error);
        }
      },
    };
  });
}
