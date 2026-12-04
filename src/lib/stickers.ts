export const STARTER_STICKERS = [
    { id: "starter-hello", label: "Hello", url: "/stickers/starter/hello.webp" },
    { id: "starter-love", label: "Love", url: "/stickers/starter/love.webp" },
    { id: "starter-wow", label: "Wow", url: "/stickers/starter/wow.webp" },
] as const;

export function isRemovedMellSticker(id: string) {
    return /^mell-(?:[0-9]|[1-9][0-9]|1[01][0-9])$/.test(id);
}
