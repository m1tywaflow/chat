import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { chatMediaUrl, MEDIA_ACTIVE_COOKIE, MEDIA_COOKIE_PATH, readChatMediaReference } from "@/lib/chatMediaReference";
import {
  canAccessMedia, cloudinary, MEDIA_COOKIE, MEDIA_GRANTS, mediaCloud, mediaUser,
  noMediaCache, readMediaAudience, resourceFor, type MediaGrant,
} from "@/lib/chatMediaServer";

export const runtime = "nodejs";

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: noMediaCache });
}

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  const user = await mediaUser(token);
  if (!token || !user) return reply({}, 401);
  const data = await request.json().catch(() => null);
  if (data?.action === "session") {
    const response = reply({});
    const active = randomUUID();
    const options = {
      secure: process.env.NODE_ENV === "production", sameSite: "strict" as const,
      path: MEDIA_COOKIE_PATH, expires: new Date(user.exp * 1000),
    };
    response.cookies.set(MEDIA_COOKIE, `${active}:${token}`, { ...options, httpOnly: true });
    response.cookies.set(MEDIA_ACTIVE_COOKIE, active, options);
    return response;
  }

  const audience = readMediaAudience(data?.audience);
  if (!audience || !(await canAccessMedia(user.uid, audience, true))) return reply({}, 403);
  const grants = adminDb.collection(MEDIA_GRANTS);

  if (data?.action === "finish") {
    if (typeof data.id !== "string" || !/^[a-f0-9-]{36}$/.test(data.id)) return reply({}, 400);
    const ref = grants.doc(data.id);
    const grant = (await ref.get()).data() as MediaGrant | undefined;
    if (!grant || grant.uploader !== user.uid || audience.id !== grant.audience.id ||
        audience.kind !== grant.audience.kind) return reply({}, 404);
    const { cloudName, apiKey, apiSecret } = mediaCloud();
    const saved = await cloudinary.api.resource(grant.publicId, {
      cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret,
      resource_type: resourceFor(grant.kind), type: "authenticated",
    }).catch((error: { http_code?: number; error?: { http_code?: number } }) => {
      if ((error.http_code ?? error.error?.http_code) === 404) return null;
      throw error;
    });
    if (!saved) return reply({ pending: true }, 202);
    const url = chatMediaUrl(grant.kind, ref.id, saved.format);
    if (saved.type !== "authenticated" || saved.public_id !== grant.publicId ||
        !readChatMediaReference(url)) return reply({}, 502);
    await ref.update({ format: saved.format });
    return reply({ url, width: saved.width, height: saved.height, duration: saved.duration });
  }

  if (data?.action === "share") {
    const source = readChatMediaReference(data.url);
    if (!source) return reply({}, 400);
    const snap = await grants.doc(source.id).get();
    const grant = snap.data() as MediaGrant | undefined;
    if (!grant || grant.kind !== source.kind || grant.format !== source.format ||
        !(await canAccessMedia(user.uid, grant.audience))) return reply({}, 403);
    if (grant.audience.kind === audience.kind && grant.audience.id === audience.id) return reply({ url: data.url });
    const shared = grants.doc(randomUUID());
    await shared.create({ ...grant, audience });
    return reply({ url: chatMediaUrl(grant.kind, shared.id, source.format) });
  }

  const kind: unknown = data?.kind;
  if (data?.action !== "upload" || audience.kind !== "chat" ||
      (kind !== "image" && kind !== "video" && kind !== "voice")) return reply({}, 400);
  const id = randomUUID();
  const { cloudName, apiKey, apiSecret } = mediaCloud();
  const grant: MediaGrant = { kind, publicId: `private-chat-media/${id}`, audience, uploader: user.uid };
  const params = {
    allowed_formats: kind === "image" ? "jpg,jpeg,png,gif,webp,avif,heic" :
      kind === "voice" ? "webm,ogg,mp4,m4a" : "mp4,webm,mov,m4v,mkv,avi,wmv",
    async: "true",
    overwrite: "false",
    public_id: grant.publicId,
    timestamp: String(Math.floor(Date.now() / 1000)),
    type: "authenticated",
  };
  const signature = cloudinary.utils.api_sign_request(params, apiSecret);
  await grants.doc(id).create(grant);
  return reply({
    id,
    endpoint: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceFor(grant.kind)}/upload`,
    fields: { ...params, api_key: apiKey, signature },
  });
}

export async function DELETE() {
  const response = reply({});
  const options = {
    secure: process.env.NODE_ENV === "production", sameSite: "strict" as const,
    path: MEDIA_COOKIE_PATH, maxAge: 0,
  };
  response.cookies.set(MEDIA_COOKIE, "", { ...options, httpOnly: true });
  response.cookies.set(MEDIA_ACTIVE_COOKIE, "", options);
  return response;
}
