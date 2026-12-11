import { auth } from "@/lib/firebase";
import { preloadImage } from "@/lib/imagePreload";
import { STARTER_STICKERS } from "@/lib/stickers";
import { getFirstStickerPreviewImages, type StickerPack } from "@/lib/stickerPacks";

export type StickerCatalog = { packs: StickerPack[]; saved: StickerPack[]; next: string | null };

let savedRequest: {
    uid: string;
    expires: number;
    packs: Promise<StickerPack[]>;
    resolved?: StickerPack[];
} | undefined;

export function getCachedSavedStickerPacks() {
    const uid = auth.currentUser?.uid;
    return savedRequest && savedRequest.uid === uid ? savedRequest.resolved : undefined;
}

export function invalidateSavedStickerPacks() {
    savedRequest = undefined;
}

export function loadSavedStickerPacks() {
    const uid = auth.currentUser?.uid;
    if (!uid) return Promise.reject(new Error("Sign in to use sticker packs."));
    if (savedRequest?.uid === uid && Date.now() < savedRequest.expires) return savedRequest.packs;

    const resolved = getCachedSavedStickerPacks();
    const packs = stickerPackRequest<StickerCatalog>("?scope=saved").then(({ saved }) => {
        if (savedRequest?.packs === packs) savedRequest.resolved = saved;
        return saved;
    });
    savedRequest = { uid, packs, expires: Date.now() + 60_000, resolved };
    void packs.catch(() => {
        if (savedRequest?.packs === packs) savedRequest.expires = 0;
    });
    return packs;
}

export async function preloadStickerPreviews() {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    for (const { url } of STARTER_STICKERS) preloadImage(url);

    const packs = await loadSavedStickerPacks();
    if (auth.currentUser?.uid !== uid) return;
    for (const src of getFirstStickerPreviewImages(packs)) preloadImage(src);
}

export async function stickerPackRequest<T>(query = "", options?: RequestInit): Promise<T> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Sign in to use sticker packs.");
    const headers = new Headers(options?.headers);
    headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(`/api/sticker-packs${query}`, { ...options, headers, cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load sticker packs.");
    return data;
}
