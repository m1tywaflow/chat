const MAX_READY_IMAGES = 48;
const MAX_RETAINED_PIXELS = 512 * 512;
const pendingImages = new Map<string, HTMLImageElement>();
const readyImages = new Map<string, HTMLImageElement>();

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
        if (image.naturalWidth * image.naturalHeight > MAX_RETAINED_PIXELS) return;
        readyImages.set(src, image);
        if (readyImages.size > MAX_READY_IMAGES) {
            const oldest = readyImages.keys().next().value;
            if (oldest !== undefined) readyImages.delete(oldest);
        }
    }, () => {
        pendingImages.delete(src);
    });
}
