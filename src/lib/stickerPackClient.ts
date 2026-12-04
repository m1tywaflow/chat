import { auth } from "@/lib/firebase";
import type { StickerPack } from "@/lib/stickerPacks";

export type StickerCatalog = { packs: StickerPack[]; saved: StickerPack[]; next: string | null };

let savedRequest: { uid: string; expires: number; packs: Promise<StickerPack[]> } | undefined;

export function invalidateSavedStickerPacks() {
    savedRequest = undefined;
}

export function loadSavedStickerPacks() {
    const uid = auth.currentUser?.uid;
    if (!uid) return Promise.reject(new Error("Sign in to use sticker packs."));
    if (savedRequest?.uid === uid && Date.now() < savedRequest.expires) return savedRequest.packs;

    const packs = stickerPackRequest<StickerCatalog>("?scope=saved").then(({ saved }) => saved);
    savedRequest = { uid, packs, expires: Date.now() + 60_000 };
    void packs.catch(() => {
        if (savedRequest?.packs === packs) invalidateSavedStickerPacks();
    });
    return packs;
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
