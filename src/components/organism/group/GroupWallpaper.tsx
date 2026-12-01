"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { decoSrc } from "@/lib/cdn";

const loadedFull = new Set<string>();
const loadingFull = new Map<string, Promise<boolean>>();
const MAX_CACHED_WALLPAPERS = 24;

function markWallpaperLoaded(src: string) {
    loadedFull.add(src);
    if (loadedFull.size <= MAX_CACHED_WALLPAPERS) return;
    const oldest = loadedFull.values().next().value;
    if (oldest) loadedFull.delete(oldest);
}

function loadFullWallpaper(src: string): Promise<boolean> {
    if (loadedFull.has(src)) return Promise.resolve(true);

    const existing = loadingFull.get(src);
    if (existing) return existing;

    const request = new Promise<boolean>((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.src = src;
        img.decode().then(
            () => {
                markWallpaperLoaded(src);
                resolve(true);
            },
            () => resolve(false)
        );
    }).finally(() => {
        loadingFull.delete(src);
    });

    loadingFull.set(src, request);
    return request;
}

function pickWidth() {
    if (typeof window === "undefined") return 1600;
    const px = window.innerWidth * Math.min(window.devicePixelRatio || 1, 1.5);
    return Math.min(1920, Math.max(800, Math.round(px / 100) * 100));
}

function tinySrc(url: string) {
    if (!url.includes("/upload/")) return url;
    return url.replace("/upload/", "/upload/f_auto,q_30,w_32,e_blur:400/");
}

export function preloadWallpaper(url?: string | null) {
    if (!url || typeof window === "undefined") return;
    const full = decoSrc(url, pickWidth());
    void loadFullWallpaper(full);
}
export function getCachedWallpaper(groupId: string) {
    try {
        const url = localStorage.getItem(`gwp:${groupId}`);
        return url ? { url, type: "image" } : null;
    } catch {
        return null;
    }
}

export function cacheWallpaper(groupId: string, wp: { url?: string } | null) {
    try {
        if (wp?.url) localStorage.setItem(`gwp:${groupId}`, wp.url);
        else localStorage.removeItem(`gwp:${groupId}`);
    } catch { }
}

function GroupWallpaper({ url }: { url: string }) {
    const full = useMemo(() => decoSrc(url, pickWidth()), [url]);
    const small = useMemo(() => tinySrc(url), [url]);
    const [ready, setReady] = useState(() => loadedFull.has(full));

    useEffect(() => {
        if (loadedFull.has(full)) return;
        let cancelled = false;
        loadFullWallpaper(full).then((loaded) => {
                if (cancelled) return;
                setReady(loaded);
            });
        return () => {
            cancelled = true;
        };
    }, [full]);

    return (
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#0d0b17]">
            <div
                className="absolute inset-0 scale-110 bg-cover bg-center"
                style={{ backgroundImage: `url(${small})` }}
            />
            <div
                className={`absolute inset-0 bg-cover bg-center ${ready ? "opacity-100 transition-opacity duration-300" : "opacity-0"
                    }`}
                style={{ backgroundImage: `url(${full})` }}
            />
            <div className="absolute inset-0 bg-black/40" />
        </div>
    );
}

export default memo(GroupWallpaper);
