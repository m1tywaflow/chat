import { v2 as cloudinary } from "cloudinary";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { isContactBlocked } from "@/lib/userBlocksServer";
import type { ChatMediaKind, MediaAudience } from "./chatMediaReference";

export const MEDIA_COOKIE = "nexo_media_session";
export const MEDIA_GRANTS = "chatMediaGrants";
export const noMediaCache = { "Cache-Control": "private, no-store" };

export type MediaGrant = {
  kind: ChatMediaKind;
  publicId: string;
  audience: MediaAudience;
  uploader: string;
  format?: string;
};

export async function mediaUser(token: string | undefined) {
  if (!token) return null;
  return adminAuth.verifyIdToken(token).then((user) => user, () => null);
}

export function readMediaAudience(input: unknown): MediaAudience | null {
  if (!input || typeof input !== "object" || !("kind" in input) || !("id" in input)) return null;
  const { kind, id } = input;
  if ((kind !== "chat" && kind !== "group" && kind !== "channel") ||
      typeof id !== "string" || !/^[\w-]{1,200}$/.test(id)) return null;
  return { kind, id };
}

export async function canAccessMedia(uid: string | undefined, target: MediaAudience, write = false) {
  if (!uid && (target.kind !== "channel" || write)) return false;
  const snap = await adminDb.collection(`${target.kind}s`).doc(target.id).get();
  const data = snap.data();
  // The Saved messages entry can exist in the UI before its first Firestore write.
  if (!data) return Boolean(write && uid && target.kind === "chat" && target.id === `${uid}_${uid}`);
  if (target.kind === "channel") return !write || data.ownerId === uid;
  if (target.kind === "group") return !data.deleting && Array.isArray(data.members) && data.members.includes(uid);
  const participants: string[] | undefined = data.participantIds;
  if (!uid || !Array.isArray(participants) || !participants.includes(uid)) return false;
  const peer = participants.find((id) => id !== uid);
  return !write || !peer || !(await isContactBlocked(uid, peer));
}

export function mediaCloud() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || "dgylh67ms";
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!apiKey || !apiSecret) throw new Error("Missing Cloudinary media credentials");
  return { cloudName, apiKey, apiSecret };
}

export function resourceFor(kind: ChatMediaKind) {
  return kind === "image" ? "image" : "video";
}

export function signedMediaSource(grant: MediaGrant, format: string) {
  const { cloudName, apiSecret } = mediaCloud();
  return cloudinary.url(grant.publicId, {
    cloud_name: cloudName,
    api_secret: apiSecret,
    resource_type: resourceFor(grant.kind),
    type: "authenticated",
    secure: true,
    sign_url: true,
    format,
  });
}

export { cloudinary };
