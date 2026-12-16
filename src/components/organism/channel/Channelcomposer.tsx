"use client";

import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { createPortal } from "react-dom";
import { CalendarClock, ImageIcon, Paperclip, Send, Smile, X } from "lucide-react";
import { saveDraft, deleteDraft } from "@/lib/firestore/drafts";
import { useChatStore } from "@/store/chat-store";
import EmojiPanel from "../chat-window/EmojiPanel";
import ScheduledPostsDialog from "./ScheduledPostsDialog";

const MAX_HEIGHT = 160;
const LOCAL_DEBOUNCE_MS = 250;
const REMOTE_DEBOUNCE_MS = 1200;

function isMediaFile(file: File) {
    return file.type.startsWith("image/") || file.type.startsWith("video/");
}

export default function ChannelComposer({
    channelId,
    myUid,
    onPost,
    uploadScheduledAttachment,
}: {
    channelId: string;
    myUid: string;
    onPost: (text: string, file: File | null) => Promise<void>;
    uploadScheduledAttachment: (file: File) => Promise<{ url: string; width: number; height: number }>;
}) {
    const [text, setText] = useState(
        () => useChatStore.getState().drafts[channelId] ?? ""
    );
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [focused, setFocused] = useState(false);
    const [emojiOpen, setEmojiOpen] = useState(false);
    const [dropHost, setDropHost] = useState<HTMLElement | null>(null);
    const [dragging, setDragging] = useState(false);
    const [scheduledOpen, setScheduledOpen] = useState(false);

    const rootRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLTextAreaElement | null>(null);
    const fileRef = useRef<HTMLInputElement | null>(null);
    const caretRef = useRef(0);
    const previewUrlRef = useRef<string | null>(null);
    const busyRef = useRef(false);
    const textRef = useRef(text);
    const lastSyncedRef = useRef<string | null>(text);
    const localTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const remoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const isVideoFile = !!file && file.type.startsWith("video/");

    const commitLocal = useCallback(() => {
        useChatStore.getState().setDraft(channelId, textRef.current);
    }, [channelId]);

    const commitRemote = useCallback(() => {
        const value = textRef.current.trim() ? textRef.current : "";
        if (value === lastSyncedRef.current) return;
        lastSyncedRef.current = value;
        const task = value
            ? saveDraft(myUid, channelId, value)
            : deleteDraft(myUid, channelId);
        task.catch(() => {
            lastSyncedRef.current = null;
        });
    }, [channelId, myUid]);

    const clearDraftTimers = useCallback(() => {
        if (localTimer.current) clearTimeout(localTimer.current);
        if (remoteTimer.current) clearTimeout(remoteTimer.current);
        localTimer.current = null;
        remoteTimer.current = null;
    }, []);

    const scheduleDraft = useCallback(() => {
        clearDraftTimers();
        localTimer.current = setTimeout(commitLocal, LOCAL_DEBOUNCE_MS);
        remoteTimer.current = setTimeout(commitRemote, REMOTE_DEBOUNCE_MS);
    }, [clearDraftTimers, commitLocal, commitRemote]);

    const flushDraft = useCallback(() => {
        clearDraftTimers();
        commitLocal();
        commitRemote();
    }, [clearDraftTimers, commitLocal, commitRemote]);

    const discardDraft = useCallback(() => {
        clearDraftTimers();
        textRef.current = "";
        useChatStore.getState().clearDraft(channelId);
        commitRemote();
    }, [channelId, clearDraftTimers, commitRemote]);

    const updateText = useCallback(
        (value: string) => {
            textRef.current = value;
            setText(value);
            scheduleDraft();
        },
        [scheduleDraft]
    );

    useEffect(() => {
        const onVisibility = () => {
            if (document.visibilityState === "hidden") flushDraft();
        };
        const onPageHide = () => flushDraft();
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("pagehide", onPageHide);
        return () => {
            document.removeEventListener("visibilitychange", onVisibility);
            window.removeEventListener("pagehide", onPageHide);
            flushDraft();
        };
    }, [flushDraft]);

    const setFileForPreview = useCallback((f: File) => {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const url = URL.createObjectURL(f);
        previewUrlRef.current = url;
        setFile(f);
        setPreview(url);
    }, []);

    const clearFile = useCallback(() => {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
        setFile(null);
        setPreview(null);
    }, []);

    useEffect(() => {
        return () => {
            if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        };
    }, []);

    useLayoutEffect(() => {
        setDropHost(rootRef.current?.parentElement ?? null);
    }, []);

    useEffect(() => {
        if (!dropHost) return;
        let depth = 0;

        const hasFiles = (e: DragEvent) =>
            Array.from(e.dataTransfer?.types ?? []).includes("Files");

        const onEnter = (e: DragEvent) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            depth += 1;
            setDragging(true);
        };
        const onOver = (e: DragEvent) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
        };
        const onLeave = (e: DragEvent) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            depth = Math.max(0, depth - 1);
            if (depth === 0) setDragging(false);
        };
        const onDrop = (e: DragEvent) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            depth = 0;
            setDragging(false);
            const dropped = e.dataTransfer?.files?.[0];
            if (dropped && isMediaFile(dropped)) setFileForPreview(dropped);
        };

        dropHost.addEventListener("dragenter", onEnter);
        dropHost.addEventListener("dragover", onOver);
        dropHost.addEventListener("dragleave", onLeave);
        dropHost.addEventListener("drop", onDrop);
        return () => {
            dropHost.removeEventListener("dragenter", onEnter);
            dropHost.removeEventListener("dragover", onOver);
            dropHost.removeEventListener("dragleave", onLeave);
            dropHost.removeEventListener("drop", onDrop);
            setDragging(false);
        };
    }, [dropHost, setFileForPreview]);

    useLayoutEffect(() => {
        const el = inputRef.current;
        if (!el || !textRef.current) return;
        const end = textRef.current.length;
        el.setSelectionRange(end, end);
        caretRef.current = end;
    }, []);

    useLayoutEffect(() => {
        const el = inputRef.current;
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
    }, [text]);

    const closeEmojiPanel = useCallback(() => setEmojiOpen(false), []);

    const canSend = (text.trim().length > 0 || !!file) && !busy;

    async function submit(stickerToken?: string) {
        if (busyRef.current || (!stickerToken && !canSend)) return;
        const submitted = stickerToken ?? textRef.current.trim();
        const sentPreview = previewUrlRef.current;
        busyRef.current = true;
        setBusy(true);
        try {
            await onPost(submitted, stickerToken ? null : file);
            if (stickerToken) {
                closeEmojiPanel();
                return;
            }
            if (textRef.current.trim() === submitted) {
                setText("");
                caretRef.current = 0;
                discardDraft();
            }
            if (sentPreview && sentPreview === previewUrlRef.current) clearFile();
        } catch {
        } finally {
            busyRef.current = false;
            setBusy(false);
        }
    }

    function trackCaret(e: React.SyntheticEvent<HTMLTextAreaElement>) {
        caretRef.current =
            e.currentTarget.selectionStart ?? e.currentTarget.value.length;
    }

    function insertEmoji(token: string) {
        const current = textRef.current;
        const pos = Math.min(caretRef.current, current.length);
        updateText(current.slice(0, pos) + token + current.slice(pos));
        const newPos = pos + token.length;
        caretRef.current = newPos;
        requestAnimationFrame(() => {
            inputRef.current?.focus();
            inputRef.current?.setSelectionRange(newPos, newPos);
        });
    }

    function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of Array.from(items)) {
            if (item.type.startsWith("image/") || item.type.startsWith("video/")) {
                const f = item.getAsFile();
                if (f) {
                    e.preventDefault();
                    setFileForPreview(f);
                }
                break;
            }
        }
    }

    return (
        <div
            ref={rootRef}
            className="relative z-10 flex-none border-t border-white/[0.06] bg-[#0d0b17]/95"
        >
            {dropHost &&
                dragging &&
                createPortal(
                    <div className="absolute inset-2 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#7c5cff] bg-[#0d0b17]/85 pointer-events-none">
                        <div className="flex flex-col items-center gap-2 text-[#a893ff]">
                            <ImageIcon size={32} />
                            <span className="text-sm font-semibold">
                                Drop image or video to send
                            </span>
                        </div>
                    </div>,
                    dropHost
                )}

            {preview && (
                <div className="mx-3 mt-3 relative inline-block">
                    {isVideoFile ? (
                        <video
                            src={preview}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-24 rounded-2xl object-cover border border-white/[0.08] bg-black"
                        />
                    ) : (
                        <img
                            src={preview}
                            alt="preview"
                            className="h-24 rounded-2xl object-cover border border-white/[0.08]"
                        />
                    )}
                    <button
                        onClick={clearFile}
                        aria-label="Remove attachment"
                        className="absolute -top-2 -right-2 w-5 h-5 flex items-center justify-center rounded-full bg-[#0F1620] border border-white/[0.12] text-zinc-500 hover:text-white transition-colors"
                    >
                        <X size={11} />
                    </button>
                </div>
            )}

            <div className="px-4 py-3 flex items-end gap-3">
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) setFileForPreview(f);
                    }}
                />

                <div className="flex-1 relative isolate rounded-[27px]">
                    <div
                        className="composer-tint absolute inset-0 z-0 rounded-[27px] pointer-events-none"
                        style={{
                            background: "rgba(18,17,31,0.72)",
                            border: focused
                                ? "1px solid rgba(124,92,255,0.45)"
                                : "1px solid rgba(124,92,255,0.16)",
                            boxShadow: focused
                                ? "inset 0 0 24px rgba(124,92,255,0.10)"
                                : "inset 0 0 20px rgba(124,92,255,0.03)",
                        }}
                    />

                    <div className="relative z-10 flex items-end gap-3 px-4 py-[13px]">
                        <button
                            onClick={() => fileRef.current?.click()}
                            title="Attach photo or video"
                            aria-label="Attach photo or video"
                            className="shrink-0 w-7 h-7 flex items-center justify-center rounded-xl text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-all hover:scale-105 active:scale-95"
                        >
                            <Paperclip size={18} />
                        </button>

                        <textarea
                            ref={inputRef}
                            rows={1}
                            value={text}
                            onChange={(e) => {
                                updateText(e.target.value);
                                caretRef.current =
                                    e.target.selectionStart ?? e.target.value.length;
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    submit();
                                }
                            }}
                            onKeyUp={trackCaret}
                            onClick={trackCaret}
                            onPaste={handlePaste}
                            onFocus={() => setFocused(true)}
                            onBlur={() => setFocused(false)}
                            placeholder="Write a post…"
                            aria-label="Write a post"
                            className="chat-scroll flex-1 min-w-0 resize-none bg-transparent outline-none text-[15px] leading-7 text-white placeholder:text-zinc-600"
                            style={{ caretColor: "#7c5cff", maxHeight: MAX_HEIGHT }}
                        />

                        <div className="relative shrink-0">
                            <button
                                onClick={() => setEmojiOpen((v) => !v)}
                                title="Emoji & stickers"
                                aria-expanded={emojiOpen}
                                aria-label="Emoji and stickers"
                                className="w-7 h-7 flex items-center justify-center rounded-xl text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-all hover:scale-105 active:scale-95"
                            >
                                <Smile size={18} />
                            </button>

                            {emojiOpen && (
                                <EmojiPanel
                                    onPick={insertEmoji}
                                    onSticker={(token) => void submit(token)}
                                    onClose={closeEmojiPanel}
                                />
                            )}
                        </div>
                    </div>
                </div>

                <button
                    type="button"
                    aria-label="Scheduled posts"
                    title="Scheduled posts"
                    disabled={busy}
                    onClick={() => setScheduledOpen(true)}
                    className="mb-[6px] flex h-[42px] w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-zinc-400 hover:bg-[#7c5cff]/10 hover:text-[#a893ff] disabled:opacity-40"
                >
                    <CalendarClock size={19} />
                </button>
                <button
                    onClick={() => void submit()}
                    disabled={!canSend}
                    aria-label="Publish post"
                    className="shrink-0 w-[42px] h-[42px] mb-[6px] flex items-center justify-center rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b3df0] shadow-[0_0_35px_rgba(124,92,255,.45)] transition-all hover:scale-105 active:scale-95 disabled:opacity-20 disabled:cursor-not-allowed"
                >
                    {busy ? (
                        <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    ) : (
                        <Send
                            size={19}
                            className="text-white"
                            style={{ transform: "translateX(-1px)" }}
                        />
                    )}
                </button>
                {scheduledOpen && (
                    <ScheduledPostsDialog
                        channelId={channelId}
                        draft={{ text, file }}
                        upload={uploadScheduledAttachment}
                        onClose={() => setScheduledOpen(false)}
                        onDraftScheduled={() => {
                            setText("");
                            caretRef.current = 0;
                            discardDraft();
                            clearFile();
                        }}
                    />
                )}
            </div>
        </div>
    );
}
