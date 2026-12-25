import { deleteField, doc, runTransaction, setDoc, type Firestore } from "firebase/firestore";

export const pinFields = {
  chat: "pinnedChats",
  channel: "pinnedChannels",
  group: "pinnedGroups",
} as const;

const publicFields = [...Object.values(pinFields), "order"] as const;

export type ConversationPins = Partial<{
  pinnedChats: Record<string, boolean>;
  pinnedChannels: Record<string, boolean>;
  pinnedGroups: Record<string, boolean>;
  order: Record<string, number>;
}>;

export function conversationPinsRef(db: Firestore, uid: string) {
  return doc(db, "users", uid, "settings", "pins");
}

export function readLegacyConversationPins(profile: Record<string, unknown> | undefined) {
  if (!profile || !publicFields.some((field) => Object.hasOwn(profile, field))) return null;
  return Object.fromEntries(publicFields
    .filter((field) => Object.hasOwn(profile, field))
    .map((field) => [field, profile[field]])) as ConversationPins;
}

export function mergeConversationPins(legacy: ConversationPins, pins: ConversationPins | undefined): ConversationPins {
  return {
    pinnedChats: { ...legacy.pinnedChats, ...pins?.pinnedChats },
    pinnedChannels: { ...legacy.pinnedChannels, ...pins?.pinnedChannels },
    pinnedGroups: { ...legacy.pinnedGroups, ...pins?.pinnedGroups },
    order: { ...legacy.order, ...pins?.order },
  };
}

export async function migrateConversationPins(db: Firestore, uid: string, patch?: ConversationPins) {
  const profileRef = doc(db, "users", uid);
  const pinsRef = conversationPinsRef(db, uid);
  await runTransaction(db, async (transaction) => {
    const [profile, pins] = await Promise.all([
      transaction.get(profileRef),
      transaction.get(pinsRef),
    ]);
    const legacy = readLegacyConversationPins(profile.data());
    if (legacy) {
      transaction.set(pinsRef, mergeConversationPins(legacy, pins.data()), { merge: true });
      transaction.update(profileRef, Object.fromEntries(publicFields
        .filter((field) => Object.hasOwn(legacy, field))
        .map((field) => [field, deleteField()])));
    }
    if (patch) transaction.set(pinsRef, patch, { merge: true });
  });
}

export function saveConversationPins(db: Firestore, uid: string, patch: ConversationPins, hasLegacy: boolean) {
  if (hasLegacy) return migrateConversationPins(db, uid, patch);
  return setDoc(conversationPinsRef(db, uid), patch, { merge: true });
}
