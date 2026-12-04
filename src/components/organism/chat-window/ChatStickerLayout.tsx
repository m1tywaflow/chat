"use client";

import { createContext, useState, type ReactNode } from "react";

export const StickerPanelHost = createContext<HTMLDivElement | null>(null);

export default function ChatStickerLayout({ children }: { children: ReactNode }) {
    const [host, setHost] = useState<HTMLDivElement | null>(null);

    return (
        <StickerPanelHost.Provider value={host}>
            <div className="@container/sticker-layout relative flex h-full w-full min-w-0">
                <div className="min-w-0 flex-1">{children}</div>
                <div
                    ref={setHost}
                    className="absolute inset-x-3 bottom-[72px] z-40 ml-auto max-w-[360px] empty:hidden @[760px]/sticker-layout:static @[760px]/sticker-layout:ml-0 @[760px]/sticker-layout:w-[292px] @[760px]/sticker-layout:shrink-0"
                />
            </div>
        </StickerPanelHost.Provider>
    );
}
