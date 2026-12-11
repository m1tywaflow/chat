"use client";

import { useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Image from "next/image";
import { ArrowUpRight, Compass, Smile, Sticker, X } from "lucide-react";
import { CUSTOM_EMOJIS } from "@/lib/customEmoji";
import { STARTER_STICKERS } from "@/lib/stickers";
import SavedStickerShelf from "./SavedStickerShelf";
import { invalidateSavedStickerPacks, preloadStickerPreviews } from "@/lib/stickerPackClient";
import "./EmojiPanel.css";
import { StickerPanelHost } from "./ChatStickerLayout";

const emojiGroups = [
    { name: "Faces", emoji: "😀 😁 😂 🤣 😊 😉 😍 🥰 😘 😎 🤔 🤨 😐 🙄 😏 😴 😢 😭 😡 🤯 🥳 🤗 😅 🙃" },
    { name: "Gestures & hearts", emoji: "👍 👎 👏 🙏 💪 🤝 👀 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔" },
    { name: "Activities & objects", emoji: "🔥 ✨ 🎉 💯 ☕ 🍕 🎮 🚀" },
].map(({ name, emoji }) => ({ name, emoji: emoji.split(" ") }));

const tabClass = "flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-sm font-semibold text-current/65 hover:text-current aria-pressed:bg-[var(--color-sidebar-bg)] aria-pressed:text-current aria-pressed:shadow-sm";
const sectionTitle = "mb-2 text-xs font-semibold tracking-wide text-current/65";
const CloudStickerPacks = dynamic(() => import("./CloudStickerPacks"));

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

    useEffect(() => {
        void preloadStickerPreviews().catch(() => {});
    }, []);

    if (!host) return null;

    return createPortal(
        <aside
            aria-label="Emoji and stickers panel"
            className="expression-picker flex max-h-[min(52dvh,420px)] min-h-0 flex-col overflow-hidden rounded-2xl border border-current/10 bg-[var(--color-sidebar-bg,#0d0b17)] text-[var(--color-text,#fff)] shadow-xl shadow-black/35 @[760px]/sticker-layout:h-full @[760px]/sticker-layout:max-h-none @[760px]/sticker-layout:rounded-none @[760px]/sticker-layout:border-y-0 @[760px]/sticker-layout:border-r-0 @[760px]/sticker-layout:shadow-none"
            onClick={(e) => e.stopPropagation()}
        >
            <div className="flex shrink-0 items-center gap-2 border-b border-current/10 bg-linear-to-br from-violet-500/10 to-transparent p-3">
                <div role="group" aria-label="Panel view" className="flex min-w-0 flex-1 gap-1 rounded-2xl bg-current/[0.065] p-1">
                    <button type="button" aria-pressed={!showStickers} onClick={() => setShowStickers(false)} className={tabClass}>
                        <Smile size={17} aria-hidden="true" /> Emoji
                    </button>
                    <button type="button" aria-pressed={showStickers} onClick={() => setShowStickers(true)} className={tabClass}>
                        <Sticker size={17} aria-hidden="true" /> Stickers
                    </button>
                </div>
                <button type="button" onClick={onClose} aria-label="Close emoji and stickers panel"
                    className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-current/60 hover:bg-current/10 hover:text-current">
                    <X size={17} aria-hidden="true" />
                </button>
            </div>
            <div key={showStickers ? "stickers" : "emoji"} className="chat-scroll min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4">
                {showStickers ? (
                    <>
                        <section aria-label="Starter stickers">
                            <h3 className={sectionTitle}>Starter pack</h3>
                            <div className="grid grid-cols-3 gap-2">
                                {STARTER_STICKERS.map(({ id, label, url }) => (
                                    <button key={id} type="button" onClick={() => onSticker(`::${id}::`)}
                                        aria-label={`Send sticker: ${label}`} title={label} className="picker-sticker">
                                        <Image src={url} alt="" width={80} height={80} unoptimized className="size-full object-contain" />
                                    </button>
                                ))}
                            </div>
                        </section>
                        <SavedStickerShelf onSticker={onSticker} refresh={collectionRevision} />
                    </>
                ) : (
                    <>
                        {emojiGroups.map(({ name, emoji }) => (
                            <section key={name} aria-label={name}>
                                <h3 className={sectionTitle}>{name}</h3>
                                <div className="grid grid-cols-[repeat(auto-fit,minmax(36px,1fr))] gap-0.5">
                                    {emoji.map((em) => (
                                        <button key={em} type="button" onClick={() => onPick(em)} className="picker-emoji">{em}</button>
                                    ))}
                                </div>
                            </section>
                        ))}
                        <section aria-label="Custom emoji">
                            <h3 className={sectionTitle}>Custom emoji</h3>
                            <div className="grid grid-cols-[repeat(auto-fill,minmax(42px,1fr))] gap-1">
                                {CUSTOM_EMOJIS.map(({ id, url }) => (
                                    <button key={id} type="button" onClick={() => onPick(`::${id}::`)} title={id} className="picker-emoji">
                                        <Image src={url} alt={id} width={32} height={32} unoptimized className="size-8 object-contain" />
                                    </button>
                                ))}
                            </div>
                        </section>
                    </>
                )}
            </div>
            {showStickers && (
                <div className="shrink-0 border-t border-current/10 p-3">
                    <button type="button" aria-haspopup="dialog" onClick={() => setCommunityOpen(true)}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl bg-violet-500/10 px-3 py-2.5 text-sm font-semibold hover:bg-violet-500/20">
                        <Compass size={18} aria-hidden="true" /> Explore sticker packs
                        <ArrowUpRight size={16} aria-hidden="true" className="ml-auto opacity-60" />
                    </button>
                </div>
            )}
            {communityOpen && (
                <CloudStickerPacks
                    onClose={() => setCommunityOpen(false)}
                    onCollectionChange={() => {
                        invalidateSavedStickerPacks();
                        setCollectionRevision((revision) => revision + 1);
                    }}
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
