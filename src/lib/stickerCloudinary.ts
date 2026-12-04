import { createHash } from "node:crypto";
import type { StickerFormat } from "./stickerPacks";

export const cloudName = process.env.CLOUDINARY_CLOUD_NAME || "dgylh67ms";

export function hasStickerUploadCredentials() {
    return Boolean(process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}

export function isStickerDeliveryUrl(url: unknown, packId: string, index: string, format: StickerFormat): url is string {
    if (typeof url !== "string") return false;
    try {
        const parsed = new URL(url);
        const resource = format === "webm" ? "video" : "image";
        const prefix = `/${cloudName}/${resource}/upload/`;
        const path = parsed.pathname.slice(prefix.length).replace(/^v\d+\//, "");
        return parsed.origin === "https://res.cloudinary.com" &&
            parsed.pathname.startsWith(prefix) && path === `sticker-packs/${packId}/${index}.${format}`;
    } catch {
        return false;
    }
}

export async function uploadSticker(bytes: Buffer, format: StickerFormat, packId: string, index: string) {
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    if (!apiKey || !secret) throw new Error("Missing Cloudinary sticker upload credentials.");

    const resource = format === "webm" ? "video" : "image";
    const publicId = `sticker-packs/${packId}/${index}`;
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHash("sha256")
        .update(`overwrite=false&public_id=${publicId}&timestamp=${timestamp}${secret}`)
        .digest("hex");
    const data = new FormData();
    data.set("file", new Blob([new Uint8Array(bytes)], { type: `${resource}/${format}` }), `sticker.${format}`);
    data.set("api_key", apiKey);
    data.set("overwrite", "false");
    data.set("public_id", publicId);
    data.set("timestamp", timestamp);
    data.set("signature", signature);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resource}/upload`, {
        method: "POST",
        body: data,
        signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`Cloudinary sticker upload returned HTTP ${response.status}.`);
    const uploaded = await response.json();
    if (!isStickerDeliveryUrl(uploaded.secure_url, packId, index, format)) {
        throw new Error("Cloudinary returned an unexpected sticker delivery URL.");
    }
    return uploaded.secure_url;
}
