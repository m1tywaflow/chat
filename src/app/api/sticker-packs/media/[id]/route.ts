import { adminDb } from "@/lib/firebaseAdmin";
import { cloudSticker } from "@/lib/stickerPacks";
import { isStickerDeliveryUrl } from "@/lib/stickerCloudinary";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    const sticker = cloudSticker((await params).id);
    if (!sticker) return new Response(null, { status: 404 });
    try {
        const ref = adminDb.collection("stickerPacks").doc(sticker.packId);
        const index = String(sticker.position);
        const [pack, asset] = await Promise.all([ref.get(), ref.collection("assets").doc(index).get()]);
        if (pack.get("published") !== true || pack.get("formats")?.[sticker.position] !== sticker.format) {
            return new Response(null, { status: 404 });
        }
        const url = asset.get("url");
        if (!isStickerDeliveryUrl(url, sticker.packId, index, sticker.format)) {
            return new Response(null, { status: 404 });
        }
        return new Response(null, {
            status: 307,
            headers: { Location: url, "Cache-Control": "public, max-age=86400" },
        });
    } catch (error) {
        console.error("Sticker media:", error);
        return new Response(null, { status: 503 });
    }
}
