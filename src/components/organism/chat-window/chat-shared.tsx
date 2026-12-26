"use client";

import { memo, useEffect } from "react";
import { Check, CheckCheck, Clock } from "lucide-react";
import { getCustomEmoji } from "@/lib/customEmoji";
import { isRemovedMellSticker } from "@/lib/stickers";
import { cloudSticker } from "@/lib/stickerPacks";
import { MESSAGE_TOKEN_RE } from "@/lib/mentions";
import Image from "next/image";
import StickerVideo from "@/components/atoms/StickerVideo";

const STICKER_TOKEN_MATCH_RE = /^::([\w-]+)::$/;
const STICKER_TOKEN_ONLY_RE = /^(?:\s*::[\w-]+::\s*)+$/;
const URL_PART_RE = /^https?:\/\//i;
const URL_TAIL_RE = /^(.*?)([.,!?;:)\]}'"]*)$/;

export function isStickerOnlyText(text: string): boolean {
    if (!text) return false;
    const trimmed = text.trim();
    return trimmed.length > 0 && STICKER_TOKEN_ONLY_RE.test(trimmed);
}

export function isVideo(url: string) {
    return (
        /\.(mp4|webm|mov|avi|mkv)(\?|$)/i.test(url) ||
        url.includes("/video/upload/") ||
        url.startsWith("/api/chat-media/video/")
    );
}

export async function uploadToCloudinary(
    file: File,
    folder?: string
): Promise<{ url: string; width?: number; height?: number }> {
    const isVid = file.type.startsWith("video/");
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", "jhravxtb");
    formData.append("folder", folder ?? (isVid ? "chat_videos" : "chat_images"));
    const res = await fetch(
        `https://api.cloudinary.com/v1_1/dgylh67ms/${isVid ? "video" : "image"}/upload`,
        { method: "POST", body: formData }
    );
    if (!res.ok) throw new Error("Upload failed");
    const data = await res.json();
    return {
        url: data.secure_url,
        ...(typeof data.width === "number" ? { width: data.width } : {}),
        ...(typeof data.height === "number" ? { height: data.height } : {}),
    };
}

export function optimizeImage(url: string, width = 520): string {
    if (!url.includes("res.cloudinary.com") || !url.includes("/image/upload/"))
        return url;
    if (/\/upload\/[a-z]+_/.test(url)) return url;
    return url.replace("/upload/", `/upload/f_auto,q_auto,w_${width},c_limit/`);
}

export function toDate(ts: any): Date {
    if (!ts) return new Date();
    return typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
}

export function formatTime(ts: any): string {
    if (!ts) return "";
    return toDate(ts).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
    });
}

export function dayKey(d: Date): string {
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function formatDayLabel(d: Date): string {
    const now = new Date();
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);
    const key = dayKey(d);
    if (key === dayKey(now)) return "Today";
    if (key === dayKey(yesterday)) return "Yesterday";
    return d.toLocaleDateString("en-US", {
        day: "numeric",
        month: "long",
        ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
    });
}

export const ReactionGlyph = memo(function ReactionGlyph({
    token,
    size = 24,
}: {
    token: string;
    size?: number;
}) {
    const custom = getCustomEmoji(token);
    if (custom) {
        return (
            <img
                src={custom.url}
                alt={custom.id}
                style={{ width: size, height: size, objectFit: "contain" }}
                className="inline-block align-middle"
            />
        );
    }
    return (
        <span style={{ fontSize: size }} className="leading-none">
            {token}
        </span>
    );
});

export const RichText = memo(function RichText({
    text,
    variant = "inline",
}: {
    text: string;
    variant?: "inline" | "large";
}) {
    const parts = text.split(MESSAGE_TOKEN_RE);
    return (
        <>
            {parts.map((part, i) => {
                if (i % 2 === 1 && part.startsWith("@")) {
                    return (
                        <span key={i} className="rounded bg-violet-500/25 px-0.5 font-semibold">
                            {part}
                        </span>
                    );
                }
                const match = part.match(STICKER_TOKEN_MATCH_RE);
                if (match) {
                    if (isRemovedMellSticker(match[1])) {
                        return <span key={i} className="text-sm opacity-65">Sticker unavailable</span>;
                    }
                    const cloud = cloudSticker(match[1]);
                    if (cloud && cloud.format !== "webm") {
                        const size = variant === "large" ? 144 : 24;
                        return <Image key={i} src={cloud.url} alt={cloud.label} width={size} height={size}
                            className={variant === "large" ? "inline-block size-36 max-w-full object-contain" : "inline-block h-6 w-6 object-contain align-text-bottom"} unoptimized />;
                    }
                    if (cloud) {
                        return (
                            <StickerVideo
                                key={i}
                                src={cloud.url}
                                label={cloud.label}
                                className={variant === "large"
                                    ? "inline-block size-36 max-w-full object-contain"
                                    : "inline-block align-text-bottom w-6 h-6 object-contain mx-0.5"}
                            />
                        );
                    }
                    const custom = getCustomEmoji(match[1]);
                    if (custom) {
                        return variant === "large" ? (
                            <img
                                key={i}
                                src={custom.url}
                                alt={custom.id}
                                loading="lazy"
                                decoding="async"
                                className="inline-block size-36 max-w-full object-contain"
                            />
                        ) : (
                            <img
                                key={i}
                                src={custom.url}
                                alt={custom.id}
                                className="inline-block align-text-bottom w-6 h-6 object-contain mx-0.5"
                            />
                        );
                    }
                }
                if (variant === "inline" && URL_PART_RE.test(part)) {
                    const tailMatch = part.match(URL_TAIL_RE);
                    const href = tailMatch ? tailMatch[1] : part;
                    const tail = tailMatch ? tailMatch[2] : "";
                    return (
                        <span key={i}>
                            <a
                                href={href}
                                target="_blank"
                                rel="noreferrer noopener"
                                onClick={(e) => e.stopPropagation()}
                                className="underline underline-offset-2 decoration-white/40 hover:decoration-white break-all"
                            >
                                {href}
                            </a>
                            {tail}
                        </span>
                    );
                }
                if (variant === "large" && !part.trim()) return null;
                return part ? <span key={i}>{part}</span> : null;
            })}
        </>
    );
});

function StatusTick({
    pending,
    isRead,
    size = 14,
}: {
    pending?: boolean;
    isRead: boolean;
    size?: number;
}) {
    if (pending)
        return (
            <Clock size={size - 2} className="opacity-70 shrink-0" strokeWidth={2.25} />
        );
    return isRead ? (
        <CheckCheck size={size} className="shrink-0" strokeWidth={2.25} />
    ) : (
        <Check size={size} className="shrink-0" strokeWidth={2.25} />
    );
}

export function MessageMeta({
    time,
    pending,
    failed,
    isMine,
    isRead,
    variant = "inline",
}: {
    time: string;
    pending?: boolean;
    failed?: boolean;
    isMine: boolean;
    isRead: boolean;
    variant?: "inline" | "pill";
}) {
    if (failed) return null;

    const content = (
        <span
            className={`inline-flex items-center gap-1 leading-none tabular-nums select-none whitespace-nowrap text-[11px] ${variant === "pill" ? "text-white/90" : ""
                } ${variant === "inline" && isMine ? "text-white/65" : ""}`}
            style={
                variant === "inline" && !isMine
                    ? { color: "var(--color-text)", opacity: 0.55 }
                    : undefined
            }
        >
            <span>{pending ? "" : time}</span>
            {isMine && (
                <span
                    className={
                        variant === "pill"
                            ? "text-white/90"
                            : isRead
                                ? "text-[#d7c3ff]"
                                : "text-white/60"
                    }
                >
                    <StatusTick pending={pending} isRead={isRead} />
                </span>
            )}
        </span>
    );

    if (variant === "pill") {
        return (
            <span className="inline-flex items-center rounded-full bg-black/55 px-1.5 py-[3px]">
                {content}
            </span>
        );
    }
    return content;
}

export function ConfirmDialog({
    icon,
    title,
    description,
    onCancel,
    onConfirm,
    confirmLabel = "Delete",
}: {
    icon: React.ReactNode;
    title: string;
    description: string;
    onCancel: () => void;
    onConfirm: () => void;
    confirmLabel?: string;
}) {
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === "Escape") onCancel();
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [onCancel]);

    return (
        <div
            className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60"
            onClick={onCancel}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className="confirm-dialog w-80 rounded-2xl bg-[#0d0b17] border border-white/[0.08] shadow-2xl shadow-black/60 overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-6 pt-6 pb-4">
                    <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center mb-4">
                        {icon}
                    </div>
                    <h3 className="text-[15px] font-semibold text-white mb-1">{title}</h3>
                    <p className="text-[13px] text-zinc-400 leading-relaxed">
                        {description}
                    </p>
                </div>
                <div className="flex border-t border-white/[0.06]">
                    <button
                        onClick={onCancel}
                        className="flex-1 py-3.5 text-sm text-zinc-400 hover:text-white hover:bg-white/[0.04] transition-colors font-medium border-r border-white/[0.06] cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={onConfirm}
                        className="flex-1 py-3.5 text-sm text-red-400 hover:text-red-300 hover:bg-red-500/[0.08] transition-colors font-semibold cursor-pointer"
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}
