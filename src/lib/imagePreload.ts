const MAX_READY_IMAGES = 48;
const MAX_IMAGE_PIXELS = 2 * 1024 * 1024;
const MAX_READY_PIXELS = MAX_READY_IMAGES * 512 * 512;
const pendingImages = new Map<string, HTMLImageElement>();
const readyImages = new Map<string, { image: HTMLImageElement; pixels: number }>();
let readyPixels = 0;

export function isImagePreloaded(src: string) {
    return readyImages.has(src);
}

export function preloadImage(src: string | null | undefined, priority: "low" | "auto" = "low") {
    if (!src || typeof Image === "undefined" || readyImages.has(src)) return;
    const pending = pendingImages.get(src);
    if (pending) {
        if (priority === "auto") pending.fetchPriority = "auto";
        return;
    }

    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = priority;
    pendingImages.set(src, image);
    image.src = src;
    void image.decode().then(() => {
        pendingImages.delete(src);
        const pixels = image.naturalWidth * image.naturalHeight;
        if (pixels <= 0 || pixels > MAX_IMAGE_PIXELS) return;
        readyImages.set(src, { image, pixels });
        readyPixels += pixels;
        while (readyImages.size > MAX_READY_IMAGES || readyPixels > MAX_READY_PIXELS) {
            const oldest = readyImages.entries().next().value;
            if (!oldest) break;
            const [url, entry] = oldest;
            readyPixels -= entry.pixels;
            readyImages.delete(url);
        }
    }, () => {
        pendingImages.delete(src);
    });
}
