import { collection, doc, documentId, getDocsFromServer, limit, orderBy, query, runTransaction } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getUnreadResetPatch, type UnreadConversation } from "@/lib/conversationUnread";
import { getMessageTime } from "@/lib/messageSearchDates";

export async function markConversationReadThrough(
  kind: UnreadConversation,
  id: string,
  uid: string,
  newestLoadedId: string,
  readThrough: number,
  isCurrent: () => boolean,
) {
  const reference = doc(db, `${kind}s`, id);
  await runTransaction(db, async (transaction) => {
    if (!isCurrent()) return;
    const snapshot = await transaction.get(reference);
    if (!isCurrent() || !snapshot.exists()) return;

    const data = snapshot.data();
    const newest = kind === "chat" ? data.lastMessageTime
      : kind === "group" ? data.lastMessage?.createdAt
      : data.lastPostAt;
    const newestTime = getMessageTime(newest);
    let cutoff = readThrough;
    if (kind === "chat" && newestTime !== null && newestTime > cutoff) {
      // Older chat summaries can be newer than their messages, for example after a reaction.
      // Confirm the latest message itself before clearing that summary.
      const latest = await getDocsFromServer(query(
        collection(reference, "messages"),
        orderBy("createdAt", "desc"),
        orderBy(documentId(), "desc"),
        limit(1),
      ));
      if (!isCurrent() || latest.docs[0]?.id !== newestLoadedId) return;
      cutoff = newestTime;
    }

    const patch = getUnreadResetPatch(kind, data, uid, cutoff, newestTime);
    if (patch) transaction.update(reference, patch);
  });
}
