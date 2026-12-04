"use client";

import Image from "next/image";
import { Sticker } from "lucide-react";
import StickerVideo from "@/components/atoms/StickerVideo";
import { cloudSticker, type StickerPack } from "@/lib/stickerPacks";

export default function PackStickerPreview({ pack, index }: { pack: StickerPack; index: number }) {
    const format = pack.formats[index];
    const sticker = cloudSticker(`pack-${pack.id}-${index}-${format}`);
    if (!sticker) return <Sticker size={22} opacity={0.55} aria-hidden="true" />;
    const className = "h-full min-h-0 w-full min-w-0 object-contain";
    const resource = format === "webm" ? "video" : "image";
    const src = pack.cloudName
        ? `https://res.cloudinary.com/${encodeURIComponent(pack.cloudName)}/${resource}/upload/sticker-packs/${pack.id}/${index}.${format}`
        : sticker.url;
    return format === "webm" ? (
        <StickerVideo src={src} className={className} />
    ) : (
        <Image src={src} alt="" width={100} height={100} unoptimized className={className} />
    );
}
