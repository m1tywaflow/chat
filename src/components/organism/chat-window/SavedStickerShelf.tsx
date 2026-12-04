"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { stickerPackRequest, type StickerCatalog } from "@/lib/stickerPackClient";
import type { StickerPack } from "@/lib/stickerPacks";
import PackStickerPreview from "./PackStickerPreview";

const PAGE_SIZE = 12;

export default function SavedStickerShelf({ refresh, onSticker }: {
    refresh: number;
    onSticker: (token: string) => void;
}) {
    const [packs, setPacks] = useState<StickerPack[]>([]);
    const [selection, setSelection] = useState({ id: "", page: 0 });

    useEffect(() => {
        const controller = new AbortController();
        stickerPackRequest<StickerCatalog>("?scope=saved", { signal: controller.signal }).then(({ saved }) => {
            if (!controller.signal.aborted) setPacks(saved);
        }, () => {});
        return () => controller.abort();
    }, [refresh]);

    const pack = packs.find(({ id }) => id === selection.id) ?? packs[0];
    if (!pack) return null;
    const pageCount = Math.ceil(pack.formats.length / PAGE_SIZE);
    const page = pack.id === selection.id ? selection.page : 0;
    const first = page * PAGE_SIZE;
    const pagingButton = "grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-[#7c5cff]/15 disabled:cursor-default disabled:opacity-30";

    return (
        <section className="mt-4 border-t border-current/10 pt-3" aria-label="My sticker packs">
            <label className="flex items-center justify-between gap-2 text-xs">
                <span className="shrink-0 opacity-65">My packs</span>
                <select
                    value={pack.id}
                    onChange={(event) => setSelection({ id: event.target.value, page: 0 })}
                    className="w-full min-w-0 cursor-pointer rounded-lg border border-current/10 bg-[var(--color-sidebar-bg,#0d0b17)] px-2 py-1.5"
                >
                    {packs.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
            </label>
            <div className="mt-2 grid grid-cols-3 gap-1">
                {pack.formats.slice(first, first + PAGE_SIZE).map((format, offset) => {
                    const index = first + offset;
                    const id = `pack-${pack.id}-${index}-${format}`;
                    return (
                        <button key={id} type="button" aria-label={`Send ${pack.name} sticker ${index + 1}`}
                            onClick={() => onSticker(`::${id}::`)}
                            className="grid aspect-square min-w-0 cursor-pointer grid-rows-[minmax(0,1fr)] place-items-center rounded-xl p-1.5 hover:bg-[#7c5cff]/15">
                            <PackStickerPreview pack={pack} index={index} />
                        </button>
                    );
                })}
            </div>
            {pageCount > 1 && <div className="mt-1 flex items-center justify-center gap-2 text-xs">
                <button type="button" className={pagingButton} aria-label="Previous sticker page" disabled={page === 0}
                    onClick={() => setSelection({ id: pack.id, page: page - 1 })}><ChevronLeft size={17} /></button>
                <span aria-live="polite">{page + 1} / {pageCount}</span>
                <button type="button" className={pagingButton} aria-label="Next sticker page" disabled={page >= pageCount - 1}
                    onClick={() => setSelection({ id: pack.id, page: page + 1 })}><ChevronRight size={17} /></button>
            </div>}
        </section>
    );
}
