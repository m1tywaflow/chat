"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Search } from "lucide-react";
import { CUSTOM_EMOJIS } from "@/lib/customEmoji";
import { STARTER_STICKERS } from "@/lib/stickers";

const TEXT_EMOJIS = (
    "😀 😁 😂 🤣 😊 😉 😍 🥰 😘 😎 🤔 🤨 😐 🙄 😏 😴 😢 😭 😡 🤯 🥳 🤗 😅 🙃 " +
    "👍 👎 👏 🙏 💪 🤝 👀 🔥 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ✨ 🎉 💯 ☕ 🍕 🎮 🚀"
).split(" ");

const tabClass = "flex-1 rounded-lg px-2 py-1 text-xs text-zinc-400 hover:text-white aria-pressed:bg-[#7c5cff]/20 aria-pressed:text-white";
const CloudStickerPacks = dynamic(() => import("./CloudStickerPacks"));

export default function EmojiPanel({
    onPick,
    onSticker,
}: {
    onPick: (token: string) => void;
    onSticker: (token: string) => void;
}) {
    const [showStickers, setShowStickers] = useState(false);
    const [communityOpen, setCommunityOpen] = useState(false);

    const picker = (
        <div
            className="reaction-picker chat-scroll absolute z-50 bottom-full mb-3 left-0 p-3 w-[248px] max-h-[320px] overflow-y-auto rounded-2xl bg-[#12111f] border border-white/[0.08] shadow-xl shadow-black/50"
            onClick={(e) => e.stopPropagation()}
        >
            <div className="mb-3 flex gap-1">
                <button type="button" aria-pressed={!showStickers} onClick={() => setShowStickers(false)} className={tabClass}>
                    Emoji
                </button>
                <button type="button" aria-pressed={showStickers} onClick={() => setShowStickers(true)} className={tabClass}>
                    Stickers
                </button>
            </div>
            {showStickers ? (
                <>
                    <div className="mb-2 flex items-center justify-between gap-1">
                        <span className="pl-1 text-xs font-medium text-zinc-400">Starter</span>
                        <button
                            type="button"
                            aria-label="Find community packs"
                            aria-haspopup="dialog"
                            title="Find community packs"
                            onClick={() => setCommunityOpen(true)}
                            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-[#a893ff] hover:bg-[#7c5cff]/20 hover:text-white"
                        >
                            <Search size={16} aria-hidden="true" />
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
                                <Image src={url} alt="" width={64} height={64} unoptimized />
                            </button>
                        ))}
                    </div>
                </>
            ) : (
                <>
                    <div className="grid grid-cols-6 gap-1 mb-2">
                        {TEXT_EMOJIS.map((em) => (
                            <button
                                type="button"
                                key={em}
                                onClick={() => onPick(em)}
                                className="reaction-emoji-btn w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/[0.08] cursor-pointer text-lg leading-none"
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
    );

    return (
        <>
            {picker}
            {communityOpen && (
                <CloudStickerPacks
                    onClose={() => setCommunityOpen(false)}
                    onSticker={(token) => {
                        setCommunityOpen(false);
                        onSticker(token);
                    }}
                />
            )}
        </>
    );
}
