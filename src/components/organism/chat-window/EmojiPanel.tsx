"use client";

import { useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Search, X } from "lucide-react";
import { CUSTOM_EMOJIS } from "@/lib/customEmoji";
import { STARTER_STICKERS } from "@/lib/stickers";
import { StickerPanelHost } from "./ChatStickerLayout";

const TEXT_EMOJIS = (
    "😀 😁 😂 🤣 😊 😉 😍 🥰 😘 😎 🤔 🤨 😐 🙄 😏 😴 😢 😭 😡 🤯 🥳 🤗 😅 🙃 " +
    "👍 👎 👏 🙏 💪 🤝 👀 🔥 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ✨ 🎉 💯 ☕ 🍕 🎮 🚀"
).split(" ");

const tabClass = "flex-1 cursor-pointer rounded-xl px-2 py-2 text-sm font-medium opacity-70 hover:opacity-100 aria-pressed:bg-[#7c5cff]/20 aria-pressed:opacity-100";
const CloudStickerPacks = dynamic(() => import("./CloudStickerPacks"));
const SavedStickerShelf = dynamic(() => import("./SavedStickerShelf"));

export default function EmojiPanel({
    onPick,
    onSticker,
    onClose,
}: {
    onPick: (token: string) => void;
    onSticker: (token: string) => void;
    onClose: () => void;
}) {
    const host = useContext(StickerPanelHost);
    const [showStickers, setShowStickers] = useState(false);
    const [communityOpen, setCommunityOpen] = useState(false);
    const [collectionRevision, setCollectionRevision] = useState(0);

    useEffect(() => {
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handleEscape);
        return () => window.removeEventListener("keydown", handleEscape);
    }, [onClose]);

    if (!host) return null;

    return createPortal(
        <aside
            aria-label="Emoji and stickers panel"
            className="flex max-h-[min(48dvh,360px)] min-h-0 flex-col overflow-hidden rounded-2xl border border-current/10 bg-[var(--color-sidebar-bg,#0d0b17)] text-[var(--color-text,#fff)] shadow-xl shadow-black/35 @[760px]/sticker-layout:h-full @[760px]/sticker-layout:max-h-none @[760px]/sticker-layout:rounded-none @[760px]/sticker-layout:border-y-0 @[760px]/sticker-layout:border-r-0 @[760px]/sticker-layout:shadow-none"
            onClick={(e) => e.stopPropagation()}
        >
            <div className="flex shrink-0 items-center gap-1 border-b border-current/10 p-2.5">
                <button type="button" aria-pressed={!showStickers} onClick={() => setShowStickers(false)} className={tabClass}>
                    Emoji
                </button>
                <button type="button" aria-pressed={showStickers} onClick={() => setShowStickers(true)} className={tabClass}>
                    Stickers
                </button>
                <button type="button" onClick={onClose} aria-label="Close emoji and stickers panel"
                    className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl opacity-65 hover:bg-[#7c5cff]/15 hover:opacity-100">
                    <X size={17} aria-hidden="true" />
                </button>
            </div>
            <div className="chat-scroll min-h-0 overflow-y-auto overscroll-contain p-3">
            {showStickers ? (
                <>
                    <div className="mb-2 flex items-center justify-between gap-1">
                        <span className="pl-1 text-xs font-medium opacity-65">Starter</span>
                        <button
                            type="button"
                            aria-label="Find community packs"
                            aria-haspopup="dialog"
                            title="Find community packs"
                            onClick={() => setCommunityOpen(true)}
                            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs text-[#8f74ff] hover:bg-[#7c5cff]/20"
                        >
                            <Search size={16} aria-hidden="true" />
                            Community
                        </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                        {STARTER_STICKERS.map(({ id, label, url }) => (
                            <button
                                key={id}
                                type="button"
                                onClick={() => onSticker(`::${id}::`)}
                                aria-label={`Send sticker: ${label}`}
                                className="aspect-square cursor-pointer rounded-xl p-1 hover:bg-white/[0.08]"
                            >
                                <Image src={url} alt="" width={80} height={80} unoptimized className="h-full w-full object-contain" />
                            </button>
                        ))}
                    </div>
                    <SavedStickerShelf onSticker={onSticker} refresh={collectionRevision} />
                </>
            ) : (
                <>
                    <div className="grid grid-cols-6 gap-1 mb-2">
                        {TEXT_EMOJIS.map((em) => (
                            <button
                                type="button"
                                key={em}
                                onClick={() => onPick(em)}
                                    className="grid h-9 w-full cursor-pointer place-items-center rounded-lg text-[22px] leading-none hover:bg-[#7c5cff]/15"
                            >
                                {em}
                            </button>
                        ))}
                    </div>
                    <div className="h-px bg-white/[0.06] mb-2" />
                    <div className="grid grid-cols-4 gap-2">
                        {CUSTOM_EMOJIS.map((e) => (
                            <button
                                type="button"
                                key={e.id}
                                onClick={() => onPick(`::${e.id}::`)}
                                className="reaction-emoji-btn w-12 h-12 flex items-center justify-center rounded-xl hover:bg-white/[0.08] cursor-pointer transition hover:scale-110"
                            >
                                <Image
                                    src={e.url}
                                    alt={e.id}
                                    width={36}
                                    height={36}
                                    unoptimized
                                    className="w-9 h-9 object-contain"
                                />
                            </button>
                        ))}
                    </div>
                </>
            )}
            </div>
            {communityOpen && (
                <CloudStickerPacks
                    onClose={() => setCommunityOpen(false)}
                    onCollectionChange={() => setCollectionRevision((revision) => revision + 1)}
                    onSticker={(token) => {
                        setCommunityOpen(false);
                        onSticker(token);
                    }}
                />
            )}
        </aside>,
        host,
    );
}
