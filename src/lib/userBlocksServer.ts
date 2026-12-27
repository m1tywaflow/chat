import { adminDb } from "@/lib/firebaseAdmin";

export async function isContactBlocked(first: string, second: string) {
  if (first === second) return false;
  const [outgoing, incoming] = await adminDb.getAll(
    adminDb.collection("users").doc(first).collection("blockedUsers").doc(second),
    adminDb.collection("users").doc(second).collection("blockedUsers").doc(first),
  );
  return outgoing.exists || incoming.exists;
}
