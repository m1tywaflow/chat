import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { cloudName, hasStickerUploadCredentials, uploadSticker } from "@/lib/stickerCloudinary";
import {
    MAX_STICKERS_PER_PACK, MAX_STICKER_BYTES, PACK_ID_PATTERN,
    type StickerFormat, type StickerPack,
} from "@/lib/stickerPacks";

const packs = adminDb.collection("stickerPacks");
const libraries = adminDb.collection("stickerLibraries");
const PAGE_SIZE = 20;
const MAX_OWNED_PACKS = 20;
const MAX_SAVED_PACKS = 100;

function failure(error: string, status = 400) {
    return Response.json({ error }, { status });
}

async function authenticatedUser(request: Request) {
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return null;
    return adminAuth.verifyIdToken(token).then(({ uid }) => uid, () => null);
}

function packIdFrom(value: unknown) {
    return typeof value === "string" && PACK_ID_PATTERN.test(value) ? value : null;
}

function stickerFormat(bytes: Buffer): StickerFormat | null {
    if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
    if (/^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6))) return "gif";
    if (bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) &&
        bytes.subarray(0, 4096).includes(Buffer.from("webm"))) return "webm";
    return null;
}

export async function GET(request: Request) {
    const uid = await authenticatedUser(request);
    if (!uid) return failure("Sign in to browse sticker packs.", 401);
    try {
        const search = new URL(request.url).searchParams;
        const after = packIdFrom(search.get("after"));
        let query = packs.where("published", "==", true).orderBy("__name__");
        if (after) query = query.startAfter(after);

        const [catalog, library] = await Promise.all([
            search.get("scope") === "saved" ? null : query.limit(PAGE_SIZE + 1).get(),
            libraries.doc(uid).get(),
        ]);
        const savedIds: string[] = library.get("savedIds") ?? [];
        const saved = savedIds.length ? await adminDb.getAll(...savedIds.map((id) => packs.doc(id))) : [];
        return Response.json({
            packs: (catalog?.docs ?? []).slice(0, PAGE_SIZE).map((doc): StickerPack => ({
                id: doc.id, name: doc.get("name"), formats: doc.get("formats"), cloudName,
            })),
            saved: saved.filter((doc) => doc.get("published") === true).map((doc): StickerPack => ({
                id: doc.id, name: doc.get("name"), formats: doc.get("formats"), cloudName,
            })),
            next: catalog && catalog.size > PAGE_SIZE ? catalog.docs[PAGE_SIZE - 1].id : null,
        });
    } catch (error) {
        console.error("Sticker catalog:", error);
        return failure("Could not load sticker packs.", 500);
    }
}

export async function POST(request: Request) {
    const uid = await authenticatedUser(request);
    if (!uid) return failure("Sign in to manage sticker packs.", 401);
    try {
        const url = new URL(request.url);
        const action = url.searchParams.get("action");
        const id = packIdFrom(url.searchParams.get("id"));
        if (!id) return failure("Invalid pack ID.");
        const pack = packs.doc(id);
        const library = libraries.doc(uid);

        if (action === "create") {
            if (!hasStickerUploadCredentials()) return failure("Sticker uploads are not configured yet.", 503);
            const body = await request.json().catch(() => null);
            const name = typeof body?.name === "string" ? body.name.trim() : "";
            const count = body?.count;
            if (!name || name.length > 50 || !Number.isInteger(count) || count < 1 || count > MAX_STICKERS_PER_PACK) {
                return failure("Enter a name and choose between 1 and 120 stickers.");
            }
            const status = await adminDb.runTransaction(async (tx) => {
                const [existing, userLibrary] = await tx.getAll(pack, library);
                if (existing.exists) {
                    return existing.get("ownerId") === uid && existing.get("name") === name &&
                        existing.get("count") === count ? 200 : 409;
                }
                const ownedCount = userLibrary.get("ownedCount") ?? 0;
                if (ownedCount >= MAX_OWNED_PACKS) return 429;
                tx.create(pack, { name, count, ownerId: uid, published: false });
                tx.set(library, { ownedCount: ownedCount + 1 }, { merge: true });
                return 200;
            });
            return status === 200 ? Response.json({ id }) : failure("Could not create another pack.", status);
        }

        if (action === "save" || action === "remove") {
            const status = await adminDb.runTransaction(async (tx) => {
                const [entry, userLibrary] = await tx.getAll(pack, library);
                const ids: string[] = userLibrary.get("savedIds") ?? [];
                if (action === "remove") {
                    tx.set(library, { savedIds: ids.filter((saved) => saved !== id) }, { merge: true });
                    return 200;
                }
                if (entry.get("published") !== true) return 404;
                if (ids.includes(id)) return 200;
                if (ids.length >= MAX_SAVED_PACKS) return 409;
                tx.set(library, { savedIds: [...ids, id] }, { merge: true });
                return 200;
            });
            return status === 200 ? Response.json({ id }) : failure("Could not add that pack.", status);
        }

        if (action !== "upload" && action !== "publish") return failure("Unknown action.");
        const entry = await pack.get();
        if (entry.get("ownerId") !== uid) return failure("Pack not found.", 404);
        if (entry.get("published") === true) {
            return Response.json({ id, name: entry.get("name"), cloudName, formats: entry.get("formats") });
        }
        const count: number = entry.get("count");

        if (action === "upload") {
            const index = url.searchParams.get("index") ?? "";
            if (!/^(0|[1-9]\d{0,2})$/.test(index) || Number(index) >= count) return failure("Invalid sticker position.");
            const asset = pack.collection("assets").doc(index);
            if ((await asset.get()).exists) return Response.json({ id });
            const length = Number(request.headers.get("content-length"));
            if (length > MAX_STICKER_BYTES) return failure("Each sticker must be at most 1 MB.", 413);
            const reader = request.body?.getReader();
            if (!reader) return failure("Choose a sticker.");
            const chunks: Uint8Array[] = [];
            let size = 0;
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                size += value.byteLength;
                if (size > MAX_STICKER_BYTES) {
                    await reader.cancel();
                    return failure("Each sticker must be at most 1 MB.", 413);
                }
                chunks.push(value);
            }
            const bytes = Buffer.concat(chunks);
            const format = stickerFormat(bytes);
            if (!format) return failure("Choose a WebP, WebM or GIF file.");
            const deliveryUrl = await uploadSticker(bytes, format, id, index);
            await adminDb.runTransaction(async (tx) => {
                if (!(await tx.get(asset)).exists) tx.create(asset, { format, url: deliveryUrl });
            });
            return Response.json({ id });
        }

        const assets = await pack.collection("assets").get();
        const byIndex = new Map(assets.docs.map((asset) => [asset.id, asset.get("format")]));
        const formats = Array.from({ length: count }, (_, index) => byIndex.get(String(index)));
        if (formats.some((format) => format !== "webp" && format !== "webm" && format !== "gif")) {
            return failure("Upload every sticker before publishing.", 409);
        }
        await adminDb.runTransaction(async (tx) => {
            const [current, userLibrary] = await tx.getAll(pack, library);
            if (current.get("published") === true) return;
            tx.update(pack, { formats, published: true, publishedAt: FieldValue.serverTimestamp() });
            const ids: string[] = userLibrary.get("savedIds") ?? [];
            if (ids.length < MAX_SAVED_PACKS) {
                tx.set(library, { savedIds: [...ids, id] }, { merge: true });
            }
        });
        return Response.json({ id, name: entry.get("name"), cloudName, formats });
    } catch (error) {
        console.error("Sticker pack update:", error);
        return failure("Sticker storage is unavailable. Try again later.", 500);
    }
}
