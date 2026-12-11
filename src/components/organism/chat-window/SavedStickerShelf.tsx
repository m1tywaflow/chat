"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { getCachedSavedStickerPacks, loadSavedStickerPacks } from "@/lib/stickerPackClient";
import { STICKER_PREVIEW_PAGE_SIZE as PAGE_SIZE, type StickerPack } from "@/lib/stickerPacks";
import PackStickerPreview from "./PackStickerPreview";

export default function SavedStickerShelf({ refresh, onSticker }: {
    refresh: number;
    onSticker: (token: string) => void;
}) {
    const [packs, setPacks] = useState<StickerPack[]>(() => getCachedSavedStickerPacks() ?? []);
    const [selection, setSelection] = useState({ id: "", page: 0 });

    useEffect(() => {
        let active = true;
        loadSavedStickerPacks().then((saved) => {
            if (active) setPacks(saved);
        }, () => {});
        return () => { active = false; };
    }, [refresh]);

    const pack = packs.find(({ id }) => id === selection.id) ?? packs[0];
    if (!pack) return null;
    const pageCount = Math.ceil(pack.formats.length / PAGE_SIZE);
    const page = pack.id === selection.id ? selection.page : 0;
    const first = page * PAGE_SIZE;
    const pagingButton = "grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-[#7c5cff]/15 disabled:cursor-default disabled:opacity-30";

    return (
        <section className="border-t border-current/10 pt-4" aria-label="My sticker packs">
            <label className="relative block">
                <span className="mb-2 block text-xs font-semibold tracking-wide text-current/65">My packs</span>
                <select
                    value={pack.id}
                    onChange={(event) => setSelection({ id: event.target.value, page: 0 })}
                    className="w-full min-w-0 cursor-pointer appearance-none rounded-xl border border-current/10 bg-[var(--color-sidebar-bg)] py-2 pl-3 pr-9 text-sm font-medium"
                >
                    {packs.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
                <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute bottom-2.5 right-3 opacity-60" />
            </label>
            <div className="mt-3 grid grid-cols-3 gap-2">
                {pack.formats.slice(first, first + PAGE_SIZE).map((format, offset) => {
                    const index = first + offset;
                    const id = `pack-${pack.id}-${index}-${format}`;
                    return (
                        <button key={id} type="button" aria-label={`Send ${pack.name} sticker ${index + 1}`}
                            onClick={() => onSticker(`::${id}::`)}
                            className="picker-sticker">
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
