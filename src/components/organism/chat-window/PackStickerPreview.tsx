"use client";

import Image from "next/image";
import { Sticker } from "lucide-react";
import StickerVideo from "@/components/atoms/StickerVideo";
import { getPackStickerPreview, type StickerPack } from "@/lib/stickerPacks";

export default function PackStickerPreview({ pack, index }: { pack: StickerPack; index: number }) {
    const preview = getPackStickerPreview(pack, index);
    if (!preview) return <Sticker size={22} opacity={0.55} aria-hidden="true" />;
    const className = "h-full min-h-0 w-full min-w-0 object-contain";
    const { format, src } = preview;
    return format === "webm" ? (
        <StickerVideo src={src} className={className} />
    ) : (
        <Image src={src} alt="" width={100} height={100} unoptimized className={className} />
    );
}
