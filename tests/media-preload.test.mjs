import assert from "node:assert/strict";
import test from "node:test";
import { isImagePreloaded, preloadImage } from "../src/lib/imagePreload.ts";
import { getPackStickerPreview, getFirstStickerPreviewImages } from "../src/lib/stickerPacks.ts";

test("warming shares in-flight requests and marks only decoded images ready", async (t) => {
    const images = [];
    const previousImage = globalThis.Image;
    globalThis.Image = class {
        constructor() {
            this.naturalWidth = this.naturalHeight = 88;
            images.push(this);
        }
        decode() {
            return new Promise((resolve, reject) => {
                this.resolve = resolve;
                this.reject = reject;
            });
        }
    };
    t.after(() => { globalThis.Image = previousImage; });

    preloadImage("/warm-image.webp");
    preloadImage("/warm-image.webp", "auto");
    assert.equal(images.length, 1);
    assert.equal(images[0].src, "/warm-image.webp");
    assert.equal(images[0].fetchPriority, "auto");
    assert.equal(isImagePreloaded("/warm-image.webp"), false);
    images[0].resolve();
    await Promise.resolve();
    assert.equal(isImagePreloaded("/warm-image.webp"), true);
    preloadImage("/warm-image.webp");
    assert.equal(images.length, 1);

    preloadImage("/retry.webp");
    images[1].reject(new Error("broken"));
    await Promise.resolve();
    assert.equal(isImagePreloaded("/retry.webp"), false);
    preloadImage("/retry.webp");
    assert.equal(images.length, 3);
    images[2].resolve();
    await Promise.resolve();
});

test("only WebP previews on the first saved-pack page are warmed using the rendered URL", () => {
    const pack = {
        id: "0123456789abcdef0123456789abcdef",
        cloudName: "demo",
        formats: ["webm", "gif", ...Array(11).fill("webp")],
    };
    const urls = getFirstStickerPreviewImages([pack]);
    assert.equal(urls.length, 10);
    assert.equal(urls[0], getPackStickerPreview(pack, 2).src);
    assert.match(urls[0], /res\.cloudinary\.com\/demo\/image\/upload/);
    assert.equal(urls.includes(getPackStickerPreview(pack, 12).src), false);
    assert.match(getFirstStickerPreviewImages([{ ...pack, cloudName: undefined }])[0], /^\/api\/sticker-packs\/media\//);
    assert.deepEqual(getFirstStickerPreviewImages([]), []);
});
