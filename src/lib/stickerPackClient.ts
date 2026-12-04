import { auth } from "@/lib/firebase";
import type { StickerPack } from "@/lib/stickerPacks";

export type StickerCatalog = { packs: StickerPack[]; saved: StickerPack[]; next: string | null };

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
