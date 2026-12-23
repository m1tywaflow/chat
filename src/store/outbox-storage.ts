export type OutboxKind = "personal" | "group" | "channel";
type MessageKey = { senderId: string; id: string };
export type UploadedAttachment = { url: string; width?: number; height?: number };

export type PersistableOutboxMessage = MessageKey & {
  file: File | null;
  imageUrl?: string;
  replyTo?: { imageUrl?: string } | null;
  createdAt: Date;
  sendFailed: boolean;
  upload?: UploadedAttachment;
};

const STORE = "messages";
const OWNER_INDEX = "owner";
let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("nexo-outbox", 1);
    request.onupgradeneeded = () => {
      request.result
        .createObjectStore(STORE, { keyPath: ["kind", "senderId", "id"] })
        .createIndex(OWNER_INDEX, ["kind", "senderId"]);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      function close() {
        db.close();
        database = undefined;
      }
      db.onversionchange = close;
      db.onclose = close;
      resolve(db);
    };
  }).catch((error: unknown) => {
    database = undefined;
    throw error;
  });
  return database;
}

async function transact<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = run(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

export function writeOutboxMessage(kind: OutboxKind, message: PersistableOutboxMessage) {
  const { imageUrl, replyTo } = message;
  return transact("readwrite", (store) => store.put({
    ...message,
    kind,
    imageUrl: imageUrl?.startsWith("blob:") ? undefined : imageUrl,
    replyTo: replyTo?.imageUrl?.startsWith("blob:") ? { ...replyTo, imageUrl: undefined } : replyTo,
  }));
}

export async function readOutboxMessages<T extends PersistableOutboxMessage>(kind: OutboxKind, uid: string): Promise<T[]> {
  const records = await transact("readonly", (store) => store.index(OWNER_INDEX).getAll(IDBKeyRange.only([kind, uid])));
  return (records as T[]).map((record) => ({
    ...record,
    imageUrl: record.file ? URL.createObjectURL(record.file) : record.imageUrl,
    sendFailed: true,
  })).sort((first, second) => first.createdAt.getTime() - second.createdAt.getTime());
}

export function writeOutboxUpload(kind: OutboxKind, message: MessageKey, upload: UploadedAttachment) {
  return transact("readwrite", (store) => {
    const request = store.get([kind, message.senderId, message.id]);
    request.onsuccess = () => {
      // Another tab can confirm and remove this message while an upload is in progress.
      if (request.result) store.put({ ...request.result, upload });
    };
    return request;
  });
}

export async function readOutboxUpload(kind: OutboxKind, { senderId, id }: MessageKey): Promise<UploadedAttachment | undefined> {
  const record = await transact("readonly", (store) => store.get([kind, senderId, id]));
  return record?.upload;
}

export function deleteOutboxMessage(kind: OutboxKind, { senderId, id }: MessageKey) {
  return transact("readwrite", (store) => store.delete([kind, senderId, id]));
}
