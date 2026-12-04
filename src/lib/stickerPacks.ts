export const MAX_STICKERS_PER_PACK = 120;
export const MAX_STICKER_BYTES = 1024 * 1024;
export const PACK_ID_PATTERN = /^[a-f0-9]{32}$/;
const CLOUD_STICKER_PATTERN = /^pack-([a-f0-9]{32})-(0|[1-9]\d{0,2})-(webp|webm|gif)$/;

export type StickerFormat = "webp" | "webm" | "gif";

export type StickerPack = {
    id: string;
    name: string;
    cloudName?: string;
    formats: StickerFormat[];
};

export function cloudSticker(id: string) {
    const match = CLOUD_STICKER_PATTERN.exec(id);
    if (!match) return null;
    const [, packId, index, format] = match;
    const position = Number(index);
    if (position >= MAX_STICKERS_PER_PACK) return null;
    return {
        packId,
        position,
        format: format as StickerFormat,
        url: `/api/sticker-packs/media/${id}`,
        label: `Sticker ${position + 1}`,
    };
}
