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
    return format === "webm" ? (
        <StickerVideo src={sticker.url} className={className} />
    ) : (
        <Image src={sticker.url} alt="" width={100} height={100} unoptimized className={className} />
    );
}
