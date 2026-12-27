import {
  collection,
  doc,
  updateDoc,
  onSnapshot,
  query,
  runTransaction,
  where,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { describeContactFailure } from "@/lib/firestore/contactLimits";

export type CallType = "audio" | "video";
export type CallStatus =
  | "ringing"
  | "accepted"
  | "declined"
  | "ended"
  | "missed";

export interface CallDoc {
  id: string;
  callerId: string;
  callerName: string;
  callerAvatar?: string | null;
  calleeId: string;
  calleeName: string;
  calleeAvatar?: string | null;
  chatId: string;
  roomName: string;
  type: CallType;
  status: CallStatus;
  createdAt: Timestamp | ReturnType<typeof serverTimestamp>;
  updatedAt: Timestamp | ReturnType<typeof serverTimestamp>;
}

export async function createCall(params: {
  callerId: string;
  callerName: string;
  callerAvatar?: string | null;
  calleeId: string;
  calleeName: string;
  calleeAvatar?: string | null;
  chatId: string;
  type: CallType;
}): Promise<CallDoc> {
  const callId = doc(collection(db, "calls")).id;
  const roomName = `call_${params.chatId}_${Date.now()}`;

  const call: CallDoc = {
    id: callId,
    callerId: params.callerId,
    callerName: params.callerName,
    callerAvatar: params.callerAvatar ?? null,
    calleeId: params.calleeId,
    calleeName: params.calleeName,
    calleeAvatar: params.calleeAvatar ?? null,
    chatId: params.chatId,
    roomName,
    type: params.type,
    status: "ringing",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const limit = doc(db, "users", params.callerId, "callLimits", params.calleeId);
  const batch = writeBatch(db);
  batch.set(doc(db, "calls", callId), call);
  batch.set(limit, { callId, startedAt: serverTimestamp() });
  try {
    await batch.commit();
  } catch (error) {
    throw await describeContactFailure(error, limit, "Couldn’t start a call. If you just called this person, wait 30 seconds and try again.");
  }
  return call;
}

async function respondToCall(callId: string, status: "accepted" | "declined") {
  const ref = doc(db, "calls", callId);
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.status !== "ringing") return false;
    transaction.update(ref, { status, updatedAt: serverTimestamp() });
    return true;
  });
}

export function acceptCall(callId: string) {
  return respondToCall(callId, "accepted");
}

export function declineCall(callId: string) {
  return respondToCall(callId, "declined");
}

export async function endCall(callId: string) {
  await updateDoc(doc(db, "calls", callId), {
    status: "ended",
    updatedAt: serverTimestamp(),
  });
}

export function subscribeToIncomingCalls(
  userId: string,
  callback: (call: CallDoc | null) => void
) {
  const q = query(
    collection(db, "calls"),
    where("calleeId", "==", userId),
    where("status", "==", "ringing")
  );

  return onSnapshot(q, (snapshot) => {
    if (snapshot.empty) {
      callback(null);
      return;
    }
    const docSnap = snapshot.docs[0];
    callback(docSnap.data() as CallDoc);
  });
}

export function subscribeToCall(
  callId: string,
  callback: (call: CallDoc | null) => void
) {
  return onSnapshot(doc(db, "calls", callId), (docSnap) => {
    if (!docSnap.exists()) {
      callback(null);
      return;
    }
    callback(docSnap.data() as CallDoc);
  });
}


export async function fetchLiveKitToken(
  callId: string,
  roomName: string,
  userName: string
): Promise<string> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error("Not authenticated");

  const res = await fetch("/api/livekit/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ callId, roomName, userName }),
  });

  if (!res.ok) throw new Error("Failed to fetch LiveKit token");
  const data = await res.json();
  return data.token;
}
