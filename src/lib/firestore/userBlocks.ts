import { doc, deleteDoc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

function blockDoc(uid: string, peer: string) {
  return doc(db, "users", uid, "blockedUsers", peer);
}

export function subscribeToUserBlock(uid: string, peer: string, onChange: (blocked: boolean) => void, onError: () => void) {
  return onSnapshot(blockDoc(uid, peer), { includeMetadataChanges: true }, (snapshot) => {
    if (!snapshot.metadata.hasPendingWrites) onChange(snapshot.exists());
  }, onError);
}

export function setUserBlock(uid: string, peer: string, blocked: boolean) {
  const ref = blockDoc(uid, peer);
  return blocked ? setDoc(ref, { blockedAt: serverTimestamp() }) : deleteDoc(ref);
}
