import { getDocFromServer, Timestamp, type DocumentReference } from "firebase/firestore";

export async function describeContactFailure(error: unknown, limit: DocumentReference, field: string, seconds: number, message: string) {
  if (!(error instanceof Error) || !("code" in error) || error.code !== "permission-denied") return error;
  const snapshot = await getDocFromServer(limit).catch(() => null);
  const last = snapshot?.get(field);
  if (!(last instanceof Timestamp)) return error;
  const age = Date.now() - last.toMillis();
  return age >= 0 && age < seconds * 1000 ? new ContactRateLimitError(message) : error;
}

export class ContactRateLimitError extends Error {}
