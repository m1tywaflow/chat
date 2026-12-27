import { getDocFromServer, type DocumentReference } from "firebase/firestore";

export async function describeContactFailure(error: unknown, limit: DocumentReference, message: string) {
  if (!(error instanceof Error) || !("code" in error) || error.code !== "permission-denied") return error;
  const snapshot = await getDocFromServer(limit).catch(() => null);
  return snapshot?.exists() ? new ContactRateLimitError(message) : error;
}

export class ContactRateLimitError extends Error {}
