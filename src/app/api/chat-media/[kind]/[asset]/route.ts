import type { NextRequest } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { MEDIA_ACTIVE_COOKIE, readChatMediaReference } from "@/lib/chatMediaReference";
import {
  canAccessMedia, MEDIA_COOKIE, MEDIA_GRANTS, mediaUser, noMediaCache, signedMediaSource, type MediaGrant,
} from "@/lib/chatMediaServer";

export const runtime = "nodejs";

async function deliver(request: NextRequest) {
  const ref = readChatMediaReference(request.nextUrl.pathname);
  if (!ref) return new Response(null, { status: 404, headers: noMediaCache });
  const [active, token] = (request.cookies.get(MEDIA_COOKIE)?.value ?? "").split(":");
  const user = active && request.cookies.get(MEDIA_ACTIVE_COOKIE)?.value === active
    ? await mediaUser(token)
    : null;
  const doc = await adminDb.collection(MEDIA_GRANTS).doc(ref.id).get();
  const grant = doc.data() as MediaGrant | undefined;
  if (!grant || grant.kind !== ref.kind || grant.format !== ref.format ||
      !(await canAccessMedia(user?.uid, grant.audience))) {
    return new Response(null, { status: user ? 404 : 401, headers: noMediaCache });
  }

  const range = request.headers.get("Range");
  const upstream = await fetch(signedMediaSource(grant, ref.format), {
    method: request.method,
    redirect: "error", cache: "no-store",
    headers: range ? { Range: range } : undefined,
    signal: request.signal,
  });
  if (!upstream.ok && upstream.status !== 416) {
    await upstream.body?.cancel();
    return new Response(null, { status: 404, headers: noMediaCache });
  }
  const type = upstream.headers.get("Content-Type") ?? "";
  if (upstream.ok && !/^(?:image\/(?!svg)|video\/|audio\/)/i.test(type)) {
    await upstream.body?.cancel();
    return new Response(null, { status: 415, headers: noMediaCache });
  }
  const headers = new Headers(noMediaCache);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  for (const name of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export const GET = deliver;
export const HEAD = deliver;
