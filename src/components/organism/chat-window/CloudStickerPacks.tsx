"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ChevronLeft, ChevronRight, Plus, Search, Sticker, Upload, X } from "lucide-react";
import { auth } from "@/lib/firebase";
import { MAX_STICKERS_PER_PACK, MAX_STICKER_BYTES, cloudSticker, type StickerPack } from "@/lib/stickerPacks";
import StickerVideo from "@/components/atoms/StickerVideo";

type Catalog = { packs: StickerPack[]; saved: StickerPack[]; next: string | null };
type PendingUpload = { id: string; name: string; files: File[] };
const PAGE_SIZE = 12;
const iconButton = "grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl opacity-75 transition hover:bg-current/5 hover:opacity-100 disabled:cursor-default disabled:opacity-30";
const secondaryButton = "cursor-pointer rounded-xl border border-current/10 px-3 py-2 text-sm font-medium hover:bg-current/5 disabled:cursor-default disabled:opacity-40";
const primaryButton = "cursor-pointer rounded-xl bg-[#6849ea] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#795bff] disabled:cursor-default disabled:opacity-40";

function PackPreview({ pack, index }: { pack: StickerPack; index: number }) {
    const format = pack.formats[index];
    const sticker = cloudSticker(`pack-${pack.id}-${index}-${format}`);
    if (!sticker) return <Sticker size={22} opacity={0.55} aria-hidden="true" />;
    return format === "webm" ? (
        <StickerVideo src={sticker.url} className="h-full min-h-0 w-full min-w-0 object-contain" />
    ) : (
        <Image src={sticker.url} alt="" width={100} height={100} unoptimized className="h-full min-h-0 w-full min-w-0 object-contain" />
    );
}

async function request<T>(query = "", options?: RequestInit): Promise<T> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Sign in to use sticker packs.");
    const response = await fetch(`/api/sticker-packs${query}`, {
        ...options,
        headers: { ...options?.headers, Authorization: `Bearer ${token}` },
        cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load sticker packs.");
    return data;
}

function update<T = { id: string }>(action: string, id: string, options?: RequestInit, extra = "") {
    return request<T>(`?action=${action}&id=${id}${extra}`, { ...options, method: "POST" });
}

export default function CloudStickerPacks({ onClose, onSticker }: {
    onClose: () => void;
    onSticker: (token: string) => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const [catalog, setCatalog] = useState<Catalog | null>(null);
    const [selected, setSelected] = useState<StickerPack | null>(null);
    const [page, setPage] = useState(0);
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState(0);
    const [error, setError] = useState("");
    const [draft, setDraft] = useState<PendingUpload | null>(null);
    const [search, setSearch] = useState("");
    const [onlySaved, setOnlySaved] = useState(false);
    const needle = search.trim().toLocaleLowerCase();
    const cursor = catalog?.next;

    useEffect(() => {
        const element = dialog.current;
        if (!element) return;
        element.showModal();
        return () => element.close();
    }, []);

    useEffect(() => {
        dialog.current?.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    }, [creating, selected]);

    useEffect(() => {
        const controller = new AbortController();
        request<Catalog>("", { signal: controller.signal }).then(setCatalog, (reason: Error) => {
            if (!controller.signal.aborted) setError(reason.message);
        });
        return () => controller.abort();
    }, []);

    useEffect(() => {
        if (!needle || onlySaved || !cursor || error || busy || selected || creating) return;
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            request<Catalog>(`?after=${cursor}`, { signal: controller.signal }).then((next) => {
                if (controller.signal.aborted) return;
                setCatalog((current) => current?.next === cursor
                    ? { ...current, next: next.next, packs: [...current.packs, ...next.packs] }
                    : current);
            }, (reason: Error) => {
                if (!controller.signal.aborted) setError(reason.message);
            });
        }, 200);
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [needle, onlySaved, cursor, error, busy, selected, creating]);

    async function run(task: () => Promise<void>) {
        setBusy(true);
        setError("");
        try {
            await task();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Something went wrong.");
        } finally {
            setBusy(false);
        }
    }

    function openPack(pack: StickerPack) {
        setSelected(pack);
        setPage(0);
    }

    async function publish() {
        if (!files.length || files.length > MAX_STICKERS_PER_PACK ||
            files.some((file) => file.size > MAX_STICKER_BYTES || !/\.(webp|webm|gif)$/i.test(file.name))) {
            setError("Choose up to 120 WebP, WebM or GIF files, each at most 1 MB.");
            return;
        }

        if (!name.trim()) {
            setError("Enter a pack name.");
            return;
        }
        const upload = draft ?? {
            id: crypto.randomUUID().replaceAll("-", ""), name: name.trim(), files,
        };
        setDraft(upload);
        await run(async () => {
            await update("create", upload.id, {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: upload.name, count: upload.files.length }),
            });
            for (let index = progress; index < upload.files.length; index++) {
                await update("upload", upload.id, { body: upload.files[index] }, `&index=${index}`);
                setProgress(index + 1);
            }
            const published = await update<StickerPack>("publish", upload.id);
            const refreshed = await request<Catalog>();
            setCatalog(refreshed);
            setDraft(null);
            setCreating(false);
            setName("");
            setFiles([]);
            setProgress(0);
            openPack(published);
        });
    }

    const saved = catalog?.saved.some((pack) => pack.id === selected?.id);
    const pages = selected ? Math.ceil(selected.formats.length / PAGE_SIZE) : 0;
    const visiblePacks = (onlySaved ? catalog?.saved : catalog?.packs)?.filter(
        (pack) => pack.name.toLocaleLowerCase().includes(needle),
    );
    const searching = Boolean(needle && cursor && !onlySaved && !error);
    const inputClass = "h-11 w-full rounded-xl border border-current/10 bg-current/[0.03] px-3 text-sm outline-none placeholder:opacity-55 focus:border-[#8f74ff]";

    function back() {
        setDraft(null);
        setCreating(false);
        setSelected(null);
        setName("");
        setFiles([]);
        setProgress(0);
        setError("");
    }

    return (
        <dialog
            ref={dialog}
            aria-labelledby={titleId}
            onCancel={(event) => {
                event.preventDefault();
                if (!busy) onClose();
            }}
            onKeyDown={(event) => {
                if (event.key === "Escape") event.stopPropagation();
            }}
            onClick={(event) => {
                event.stopPropagation();
                if (event.target === event.currentTarget && !busy) onClose();
            }}
            className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[620px] overflow-hidden rounded-[24px] border border-current/10 bg-[var(--color-sidebar-bg,#0d0b17)] p-0 text-[var(--color-text,#fff)] shadow-2xl shadow-black/50 backdrop:bg-black/65 backdrop:backdrop-blur-sm"
        >
            <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
                <header className="flex min-h-16 shrink-0 items-center gap-3 border-b border-current/10 px-4 sm:px-6">
                    {selected || creating ? (
                        <button className={iconButton} type="button" disabled={busy} onClick={back} aria-label="Back to packs"
                            data-initial-focus={selected ? "" : undefined}>
                            <ArrowLeft size={19} aria-hidden="true" />
                        </button>
                    ) : (
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#7c5cff]/20 text-[#8f74ff]">
                            <Sticker size={19} aria-hidden="true" />
                        </span>
                    )}
                    <h2 id={titleId} className="min-w-0 flex-1 truncate text-base font-semibold">
                        {creating ? "Create sticker pack" : selected ? selected.name : "Community packs"}
                    </h2>
                    <button className={iconButton} type="button" disabled={busy} onClick={onClose} aria-label="Close sticker packs">
                        <X size={20} aria-hidden="true" />
                    </button>
                </header>

                {!selected && !creating && (
                    <div className="shrink-0 space-y-3 px-4 pt-4 sm:px-6">
                        <div className="flex gap-2">
                            <div className="relative min-w-0 flex-1">
                                <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 opacity-50" />
                                <input
                                    type="search"
                                    aria-label="Search sticker packs"
                                    placeholder="Search sticker packs"
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    className={`${inputClass} pl-9`}
                                    data-initial-focus
                                />
                            </div>
                            <button type="button" className={`${primaryButton} flex h-11 shrink-0 items-center gap-1.5 px-3`}
                                onClick={() => { setError(""); setCreating(true); }} aria-label="Create sticker pack">
                                <Plus size={19} aria-hidden="true" />
                                <span className="hidden sm:inline">Create pack</span>
                            </button>
                        </div>
                        <div role="group" aria-label="Sticker pack collection" className="inline-flex gap-1 rounded-xl bg-current/[0.04] p-1">
                            {["Discover", "My packs"].map((label, index) => (
                                <button key={label} type="button" aria-pressed={onlySaved === Boolean(index)}
                                    onClick={() => setOnlySaved(Boolean(index))}
                                    className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium opacity-65 hover:opacity-100 aria-pressed:bg-[#7c5cff]/20 aria-pressed:opacity-100">
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="chat-scroll min-h-0 overflow-y-auto overscroll-contain px-4 pb-5 pt-4 sm:px-6">
                    {error && <p role="alert" className="mb-3 rounded-xl bg-red-500/10 p-3 text-sm">{error}</p>}
                    {creating ? (
                        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void publish(); }}>
                            <label className="block space-y-2 text-sm font-medium">
                                <span>Pack name</span>
                                <input required maxLength={50} value={name} disabled={busy || !!draft} placeholder="Name your pack" data-initial-focus
                                    onChange={(event) => setName(event.target.value)} className={inputClass} />
                            </label>
                            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-current/20 p-5 text-center text-sm hover:bg-current/5 focus-within:ring-2 focus-within:ring-[#8f74ff]">
                                <Upload size={19} className="text-[#8f74ff]" aria-hidden="true" />
                                <span>{files.length ? `${files.length} ${files.length === 1 ? "file" : "files"} selected` : "Choose sticker files"}</span>
                                <span className="text-xs opacity-60">WebP, WebM or GIF · Up to 1 MB per file</span>
                                <input type="file" accept=".webp,.webm,.gif" multiple disabled={busy || !!draft}
                                    onChange={(event) => setFiles(Array.from(event.target.files ?? []))} className="sr-only" />
                            </label>
                            {busy && <p role="status" className="text-xs opacity-75">{progress} / {files.length} uploaded</p>}
                            <div className="flex justify-end gap-2">
                                <button className={secondaryButton} type="button" disabled={busy} onClick={back}>Cancel</button>
                                <button className={primaryButton} type="submit" disabled={busy || !files.length}>
                                    {draft && error ? "Retry upload" : "Publish pack"}
                                </button>
                            </div>
                        </form>
                    ) : selected ? (
                        <>
                            <div className="mb-4 flex items-center justify-between gap-2">
                                <span className="text-sm opacity-65">{selected.formats.length} stickers</span>
                                <button className={saved ? secondaryButton : primaryButton} type="button" disabled={busy}
                                    onClick={() => void run(async () => {
                                        await update(saved ? "remove" : "save", selected.id);
                                        setCatalog((current) => current && ({
                                            ...current,
                                            saved: saved ? current.saved.filter((pack) => pack.id !== selected.id) : [...current.saved, selected],
                                        }));
                                    })}>{saved ? "Remove from my packs" : "Add to my packs"}</button>
                            </div>
                            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                                {selected.formats.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((format, offset) => {
                                    const index = page * PAGE_SIZE + offset;
                                    const id = `pack-${selected.id}-${index}-${format}`;
                                    return (
                                        <button key={id} type="button" aria-label={`Send sticker ${index + 1}`}
                                            onClick={() => onSticker(`::${id}::`)}
                                            className="grid aspect-square min-w-0 cursor-pointer place-items-center rounded-xl bg-current/[0.035] p-2 hover:bg-[#7c5cff]/15">
                                            <PackPreview pack={selected} index={index} />
                                        </button>
                                    );
                                })}
                            </div>
                            {pages > 1 && <div className="mt-4 flex items-center justify-center gap-3 text-xs">
                                <button className={iconButton} type="button" aria-label="Previous sticker page" disabled={page === 0} onClick={() => setPage(page - 1)}>
                                    <ChevronLeft size={18} aria-hidden="true" />
                                </button>
                                <span aria-live="polite">{page + 1} / {pages}</span>
                                <button className={iconButton} type="button" aria-label="Next sticker page" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>
                                    <ChevronRight size={18} aria-hidden="true" />
                                </button>
                            </div>}
                        </>
                    ) : (
                        <>
                            {visiblePacks && visiblePacks.length > 0 && (
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                    {visiblePacks.map((pack) => (
                                        <button key={pack.id} type="button" onClick={() => openPack(pack)}
                                            className="min-w-0 cursor-pointer rounded-2xl border border-current/10 bg-current/[0.025] p-2.5 text-left transition hover:border-[#8f74ff]/50 hover:bg-[#7c5cff]/10">
                                            <span className="mx-auto mb-2 grid h-[76px] w-full grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden rounded-xl bg-[#7c5cff]/10 p-2.5">
                                                <PackPreview pack={pack} index={0} />
                                            </span>
                                            <span className="block truncate text-sm font-semibold">{pack.name}</span>
                                            <span className="mt-0.5 block text-xs opacity-60">{pack.formats.length} stickers</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                            {(!catalog && !error || searching) && <p role="status" className="py-5 text-center text-sm opacity-65">
                                {searching ? "Searching packs…" : "Loading packs…"}
                            </p>}
                            {catalog && !visiblePacks?.length && !searching && <p className="py-8 text-center text-sm opacity-65">
                                {needle ? "No packs match your search." : onlySaved ? "You haven’t added any packs yet." : "No public packs yet."}
                            </p>}
                            {!onlySaved && !searching && cursor && <button className={`${secondaryButton} mx-auto mt-4 block`} type="button" disabled={busy} onClick={() => void run(async () => {
                                const next = await request<Catalog>(`?after=${cursor}`);
                                setCatalog((current) => current?.next === cursor
                                    ? { ...current, next: next.next, packs: [...current.packs, ...next.packs] }
                                    : current);
                            })}>More packs</button>}
                        </>
                    )}
                </div>
            </div>
        </dialog>
    );
}
