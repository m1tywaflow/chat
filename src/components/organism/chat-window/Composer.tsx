// "use client";

// import {
//     forwardRef,
//     memo,
//     useCallback,
//     useEffect,
//     useImperativeHandle,
//     useLayoutEffect,
//     useRef,
//     useState,
// } from "react";
// import { Send, Paperclip, Smile, X } from "lucide-react";
// import { setTyping } from "@/lib/firestore/chats";
// import { saveDraft, deleteDraft } from "@/lib/firestore/drafts";
// import { useChatStore } from "@/store/chat-store";
// import { CUSTOM_EMOJIS } from "@/lib/customEmoji";
// import VoiceRecordButton from "@/components/atoms/recordButton";
// import { getReplyPreview, ReplyIcon, useReplyAuthor } from "./reply-preview";

// const TEXT_EMOJIS = (
//     "😀 😁 😂 🤣 😊 😉 😍 🥰 😘 😎 🤔 🤨 😐 🙄 😏 😴 😢 😭 😡 🤯 🥳 🤗 😅 🙃 " +
//     "👍 👎 👏 🙏 💪 🤝 👀 🔥 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ✨ 🎉 💯 ☕ 🍕 🎮 🚀"
// ).split(" ");

// export interface ComposerHandle {
//     attachFile: (file: File) => void;
//     focus: () => void;
//     restoreText: (text: string) => void;
// }

// export interface SendPayload {
//     text: string;
//     file: File | null;
//     previewUrl: string | null;
//     isVideo: boolean;
// }

// interface Props {
//     chatId: string;
//     myUid: string | null;
//     replyMessage: any | null;
//     onCancelReply: () => void;
//     onSend: (payload: SendPayload) => void;
//     onSendVoice: (r: {
//         audioUrl: string;
//         duration: number;
//         waveform: number[];
//     }) => void;
// }

// const MAX_HEIGHT = 140;
// const LOCAL_DEBOUNCE_MS = 250;
// const REMOTE_DEBOUNCE_MS = 1200;

// function ReplyBar({
//     message,
//     myUid,
//     onCancel,
// }: {
//     message: any;
//     myUid: string | null;
//     onCancel: () => void;
// }) {
//     const [shown, setShown] = useState(false);

//     useEffect(() => {
//         const id = requestAnimationFrame(() => setShown(true));
//         return () => cancelAnimationFrame(id);
//     }, []);

//     const preview = getReplyPreview(message);
//     const author = useReplyAuthor(message.senderId, myUid);
//     const isMine = !!myUid && message.senderId === myUid;
//     const title = isMine
//         ? "Replying to yourself"
//         : author
//             ? `Replying to ${author}`
//             : "Replying";

//     return (
//         <div
//             className={`mx-4 mt-3 flex items-center gap-3 pl-3 pr-2 py-2 rounded-2xl border transition-all duration-200 ease-out ${shown ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1"
//                 }`}
//             style={{
//                 background: "rgba(18,17,31,0.72)",
//                 borderColor: "rgba(124,92,255,0.16)",
//             }}
//         >
//             <span className="shrink-0 self-stretch w-[3px] rounded-full bg-gradient-to-b from-[#a996ff] to-[#5b3df0]" />

//             {preview.thumbUrl && (
//                 <img
//                     src={preview.thumbUrl}
//                     alt=""
//                     className="shrink-0 w-10 h-10 rounded-lg object-cover"
//                 />
//             )}

//             <div className="flex-1 min-w-0">
//                 <div className="text-[12px] font-semibold leading-tight text-[#a996ff] mb-0.5 truncate">
//                     {title}
//                 </div>
//                 <div className="flex items-center gap-1.5 text-[13px] leading-tight text-zinc-400">
//                     <ReplyIcon icon={preview.icon} />
//                     <span className="truncate">{preview.label}</span>
//                 </div>
//             </div>

//             <button
//                 onClick={onCancel}
//                 aria-label="Cancel reply"
//                 className="shrink-0 w-7 h-7 flex items-center justify-center rounded-full text-zinc-500 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
//             >
//                 <X size={14} />
//             </button>
//         </div>
//     );
// }

// const Composer = memo(forwardRef<ComposerHandle, Props>(function Composer(
//     { chatId, myUid, replyMessage, onCancelReply, onSend, onSendVoice },
//     ref
// ) {
//     const [text, setText] = useState(
//         () => useChatStore.getState().drafts[chatId] ?? ""
//     );
//     const [file, setFile] = useState<File | null>(null);
//     const [preview, setPreview] = useState<string | null>(null);
//     const [isFileVideo, setIsFileVideo] = useState(false);
//     const [focused, setFocused] = useState(false);
//     const [emojiOpen, setEmojiOpen] = useState(false);

//     const inputRef = useRef<HTMLTextAreaElement | null>(null);
//     const fileInputRef = useRef<HTMLInputElement | null>(null);
//     const emojiPanelRef = useRef<HTMLDivElement | null>(null);
//     const caretRef = useRef(0);
//     const previewUrlRef = useRef<string | null>(null);
//     const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
//     const isTypingRef = useRef(false);
//     const textRef = useRef(text);
//     const lastSyncedRef = useRef<string | null>(text);
//     const localTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
//     const remoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

//     const stopTyping = useCallback(() => {
//         if (typingTimeout.current) clearTimeout(typingTimeout.current);
//         typingTimeout.current = null;
//         if (isTypingRef.current && myUid) {
//             isTypingRef.current = false;
//             setTyping(chatId, myUid, false).catch(() => { });
//         }
//     }, [chatId, myUid]);

//     const notifyTyping = useCallback(() => {
//         if (!myUid) return;
//         if (!isTypingRef.current) {
//             isTypingRef.current = true;
//             setTyping(chatId, myUid, true).catch(() => { });
//         }
//         if (typingTimeout.current) clearTimeout(typingTimeout.current);
//         typingTimeout.current = setTimeout(stopTyping, 1500);
//     }, [chatId, myUid, stopTyping]);

//     const commitLocal = useCallback(() => {
//         useChatStore.getState().setDraft(chatId, textRef.current);
//     }, [chatId]);

//     const commitRemote = useCallback(() => {
//         if (!myUid) return;
//         const value = textRef.current.trim() ? textRef.current : "";
//         if (value === lastSyncedRef.current) return;
//         lastSyncedRef.current = value;
//         const task = value
//             ? saveDraft(myUid, chatId, value)
//             : deleteDraft(myUid, chatId);
//         task.catch(() => {
//             lastSyncedRef.current = null;
//         });
//     }, [chatId, myUid]);

//     const clearDraftTimers = useCallback(() => {
//         if (localTimer.current) clearTimeout(localTimer.current);
//         if (remoteTimer.current) clearTimeout(remoteTimer.current);
//         localTimer.current = null;
//         remoteTimer.current = null;
//     }, []);

//     const scheduleDraft = useCallback(() => {
//         clearDraftTimers();
//         localTimer.current = setTimeout(commitLocal, LOCAL_DEBOUNCE_MS);
//         remoteTimer.current = setTimeout(commitRemote, REMOTE_DEBOUNCE_MS);
//     }, [clearDraftTimers, commitLocal, commitRemote]);

//     const flushDraft = useCallback(() => {
//         clearDraftTimers();
//         commitLocal();
//         commitRemote();
//     }, [clearDraftTimers, commitLocal, commitRemote]);

//     const discardDraft = useCallback(() => {
//         clearDraftTimers();
//         textRef.current = "";
//         useChatStore.getState().clearDraft(chatId);
//         commitRemote();
//     }, [chatId, clearDraftTimers, commitRemote]);

//     const updateText = useCallback(
//         (value: string) => {
//             textRef.current = value;
//             setText(value);
//             scheduleDraft();
//         },
//         [scheduleDraft]
//     );

//     useEffect(() => {
//         const onVisibility = () => {
//             if (document.visibilityState === "hidden") flushDraft();
//         };
//         const onPageHide = () => flushDraft();
//         document.addEventListener("visibilitychange", onVisibility);
//         window.addEventListener("pagehide", onPageHide);
//         return () => {
//             document.removeEventListener("visibilitychange", onVisibility);
//             window.removeEventListener("pagehide", onPageHide);
//             flushDraft();
//         };
//     }, [flushDraft]);

//     useEffect(() => {
//         return () => {
//             stopTyping();
//             if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
//         };
//     }, [stopTyping]);

//     const setFileForPreview = useCallback((f: File) => {
//         if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
//         const url = URL.createObjectURL(f);
//         previewUrlRef.current = url;
//         setIsFileVideo(f.type.startsWith("video/"));
//         setFile(f);
//         setPreview(url);
//     }, []);

//     const clearFile = useCallback(() => {
//         if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
//         previewUrlRef.current = null;
//         setFile(null);
//         setPreview(null);
//         setIsFileVideo(false);
//     }, []);

//     useImperativeHandle(
//         ref,
//         () => ({
//             attachFile: setFileForPreview,
//             focus: () => inputRef.current?.focus(),
//             restoreText: (t) => {
//                 if (textRef.current) return;
//                 updateText(t);
//             },
//         }),
//         [setFileForPreview, updateText]
//     );

//     useLayoutEffect(() => {
//         const el = inputRef.current;
//         if (!el || !textRef.current) return;
//         const end = textRef.current.length;
//         el.setSelectionRange(end, end);
//         caretRef.current = end;
//     }, []);

//     useLayoutEffect(() => {
//         const el = inputRef.current;
//         if (!el) return;
//         el.style.height = "auto";
//         el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
//     }, [text]);

//     useEffect(() => {
//         if (!emojiOpen) return;
//         const handleClick = (e: MouseEvent) => {
//             if (
//                 emojiPanelRef.current &&
//                 !emojiPanelRef.current.contains(e.target as Node)
//             )
//                 setEmojiOpen(false);
//         };
//         window.addEventListener("click", handleClick);
//         return () => window.removeEventListener("click", handleClick);
//     }, [emojiOpen]);

//     function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
//         const v = e.target.value;
//         updateText(v);
//         caretRef.current = e.target.selectionStart ?? v.length;
//         if (v.trim()) notifyTyping();
//         else stopTyping();
//     }

//     function trackCaret(e: React.SyntheticEvent<HTMLTextAreaElement>) {
//         caretRef.current =
//             e.currentTarget.selectionStart ?? e.currentTarget.value.length;
//     }

//     function insertEmoji(token: string) {
//         const current = textRef.current;
//         const pos = Math.min(caretRef.current, current.length);
//         updateText(current.slice(0, pos) + token + current.slice(pos));
//         const newPos = pos + token.length;
//         caretRef.current = newPos;
//         requestAnimationFrame(() => {
//             inputRef.current?.focus();
//             inputRef.current?.setSelectionRange(newPos, newPos);
//         });
//     }

//     function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
//         const f = e.target.files?.[0];
//         e.target.value = "";
//         if (f) setFileForPreview(f);
//     }

//     function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
//         const items = e.clipboardData?.items;
//         if (!items) return;
//         for (const item of Array.from(items)) {
//             if (item.type.startsWith("image/")) {
//                 const f = item.getAsFile();
//                 if (f) {
//                     e.preventDefault();
//                     setFileForPreview(f);
//                 }
//                 break;
//             }
//         }
//     }

//     const canSend = text.trim().length > 0 || !!file;

//     function submit() {
//         if (!canSend) return;
//         onSend({
//             text: text.trim(),
//             file,
//             previewUrl: preview,
//             isVideo: isFileVideo,
//         });
//         previewUrlRef.current = null;
//         setFile(null);
//         setPreview(null);
//         setIsFileVideo(false);
//         setText("");
//         caretRef.current = 0;
//         discardDraft();
//         stopTyping();
//     }

//     function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
//         if (e.key === "Escape" && replyMessage) {
//             onCancelReply();
//             return;
//         }
//         if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
//             e.preventDefault();
//             submit();
//         }
//     }

//     return (
//         <div className="relative z-10 flex-none">
//             {replyMessage && (
//                 <ReplyBar
//                     key={replyMessage.id}
//                     message={replyMessage}
//                     myUid={myUid}
//                     onCancel={onCancelReply}
//                 />
//             )}

//             {preview && (
//                 <div className="mx-3 mt-3 relative inline-block">
//                     {isFileVideo ? (
//                         <video
//                             src={preview}
//                             className="h-24 rounded-2xl border border-white/[0.08] bg-black"
//                             muted
//                         />
//                     ) : (
//                         <img
//                             src={preview}
//                             alt="preview"
//                             className="h-24 rounded-2xl object-cover border border-white/[0.08]"
//                         />
//                     )}
//                     <button
//                         onClick={clearFile}
//                         aria-label="Remove attachment"
//                         className="absolute -top-2 -right-2 w-5 h-5 flex items-center justify-center rounded-full bg-[#0F1620] border border-white/[0.12] text-zinc-500 hover:text-white transition-colors"
//                     >
//                         <X size={11} />
//                     </button>
//                 </div>
//             )}

//             <div className="px-4 py-3 flex items-end gap-3">
//                 <input
//                     ref={fileInputRef}
//                     type="file"
//                     accept="image/*,video/*"
//                     className="hidden"
//                     onChange={handleFileChange}
//                 />

//                 <div className="flex-1 relative isolate rounded-[27px]">
//                     <div
//                         className="composer-tint absolute inset-0 z-0 rounded-[27px] pointer-events-none"
//                         style={{
//                             background: "rgba(18,17,31,0.72)",
//                             border: focused
//                                 ? "1px solid rgba(124,92,255,0.45)"
//                                 : "1px solid rgba(124,92,255,0.16)",
//                             boxShadow: focused
//                                 ? "inset 0 0 24px rgba(124,92,255,0.10)"
//                                 : "inset 0 0 20px rgba(124,92,255,0.03)",
//                         }}
//                     />

//                     <div className="relative z-10 flex items-end gap-3 px-4 py-[13px]">
//                         <button
//                             onClick={() => fileInputRef.current?.click()}
//                             title="Attach file"
//                             aria-label="Attach file"
//                             className="shrink-0 w-7 h-7 flex items-center justify-center rounded-xl text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-all hover:scale-105 active:scale-95"
//                         >
//                             <Paperclip size={18} />
//                         </button>

//                         <div className="relative shrink-0" ref={emojiPanelRef}>
//                             <button
//                                 onClick={() => setEmojiOpen((v) => !v)}
//                                 title="Emoji & stickers"
//                                 aria-label="Emoji and stickers"
//                                 className="w-7 h-7 flex items-center justify-center rounded-xl text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-all hover:scale-105 active:scale-95"
//                             >
//                                 <Smile size={18} />
//                             </button>
//                             {emojiOpen && (
//                                 <div
//                                     className="reaction-picker chat-scroll absolute z-50 bottom-full mb-3 left-0 p-3 w-[248px] max-h-[320px] overflow-y-auto rounded-2xl bg-[#12111f] border border-white/[0.08] shadow-xl shadow-black/50"
//                                     onClick={(e) => e.stopPropagation()}
//                                 >
//                                     <div className="grid grid-cols-6 gap-1 mb-2">
//                                         {TEXT_EMOJIS.map((em) => (
//                                             <button
//                                                 key={em}
//                                                 onClick={() => insertEmoji(em)}
//                                                 className="reaction-emoji-btn w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/[0.08] cursor-pointer text-lg leading-none"
//                                             >
//                                                 {em}
//                                             </button>
//                                         ))}
//                                     </div>
//                                     <div className="h-px bg-white/[0.06] mb-2" />
//                                     <div className="grid grid-cols-4 gap-2">
//                                         {CUSTOM_EMOJIS.map((e) => (
//                                             <button
//                                                 key={e.id}
//                                                 onClick={() => insertEmoji(`::${e.id}::`)}
//                                                 className="reaction-emoji-btn w-12 h-12 flex items-center justify-center rounded-xl hover:bg-white/[0.08] cursor-pointer transition hover:scale-110"
//                                             >
//                                                 <img
//                                                     src={e.url}
//                                                     alt={e.id}
//                                                     className="w-9 h-9 object-contain"
//                                                 />
//                                             </button>
//                                         ))}
//                                     </div>
//                                 </div>
//                             )}
//                         </div>

//                         <textarea
//                             ref={inputRef}
//                             rows={1}
//                             value={text}
//                             onChange={handleChange}
//                             onKeyDown={handleKeyDown}
//                             onKeyUp={trackCaret}
//                             onClick={trackCaret}
//                             onPaste={handlePaste}
//                             onFocus={() => setFocused(true)}
//                             onBlur={() => setFocused(false)}
//                             placeholder="Message…"
//                             aria-label="Message"
//                             className="chat-scroll flex-1 min-w-0 resize-none bg-transparent outline-none text-[15px] leading-7 text-white placeholder:text-zinc-600"
//                             style={{ caretColor: "#7c5cff", maxHeight: MAX_HEIGHT }}
//                         />
//                     </div>
//                 </div>

//                 {canSend ? (
//                     <button
//                         onClick={submit}
//                         aria-label="Send message"
//                         className="shrink-0 w-[42px] h-[42px] mb-[6px] flex items-center justify-center rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b3df0] shadow-[0_0_35px_rgba(124,92,255,.45)] transition-all hover:scale-105 active:scale-95"
//                     >
//                         <Send
//                             size={19}
//                             className="text-white"
//                             style={{ transform: "translateX(-1px)" }}
//                         />
//                     </button>
//                 ) : (
//                     <div className="shrink-0 mb-[6px]">
//                         <VoiceRecordButton onSend={onSendVoice} />
//                     </div>
//                 )}
//             </div>
//         </div>
//     );
// }));

// export default Composer;

"use client";

import {
    forwardRef,
    memo,
    useCallback,
    useEffect,
    useImperativeHandle,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { Send, Paperclip, Smile, X } from "lucide-react";
import { setTyping } from "@/lib/firestore/chats";
import { saveDraft, deleteDraft } from "@/lib/firestore/drafts";
import { useChatStore } from "@/store/chat-store";
import { CUSTOM_EMOJIS } from "@/lib/customEmoji";
import VoiceRecordButton from "@/components/atoms/recordButton";
import { getReplyPreview, ReplyIcon, useReplyAuthor } from "./reply-preview";

const TEXT_EMOJIS = (
    "😀 😁 😂 🤣 😊 😉 😍 🥰 😘 😎 🤔 🤨 😐 🙄 😏 😴 😢 😭 😡 🤯 🥳 🤗 😅 🙃 " +
    "👍 👎 👏 🙏 💪 🤝 👀 🔥 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ✨ 🎉 💯 ☕ 🍕 🎮 🚀"
).split(" ");

export interface ComposerHandle {
    attachFile: (file: File) => void;
    focus: () => void;
    restoreText: (text: string) => void;
}

export interface SendPayload {
    text: string;
    file: File | null;
    previewUrl: string | null;
    isVideo: boolean;
}

interface Props {
    chatId: string;
    myUid: string | null;
    replyMessage: any | null;
    onCancelReply: () => void;
    onSend: (payload: SendPayload) => void;
    onSendVoice: (r: {
        audioUrl: string;
        duration: number;
        waveform: number[];
    }) => void;
}

const MAX_HEIGHT = 140;
const LOCAL_DEBOUNCE_MS = 250;
const REMOTE_DEBOUNCE_MS = 1200;
const TYPING_IDLE_MS = 1500;

const REPLY_BAR_STYLE = {
    background: "rgba(18,17,31,0.72)",
    borderColor: "rgba(124,92,255,0.16)",
} as const;

const TINT_IDLE_STYLE = {
    background: "rgba(18,17,31,0.72)",
    border: "1px solid rgba(124,92,255,0.16)",
    boxShadow: "inset 0 0 20px rgba(124,92,255,0.03)",
} as const;

const TINT_FOCUSED_STYLE = {
    background: "rgba(18,17,31,0.72)",
    border: "1px solid rgba(124,92,255,0.45)",
    boxShadow: "inset 0 0 24px rgba(124,92,255,0.10)",
} as const;

const TEXTAREA_STYLE = { caretColor: "#7c5cff", maxHeight: MAX_HEIGHT } as const;
const SEND_ICON_STYLE = { transform: "translateX(-1px)" } as const;

const ReplyBar = memo(function ReplyBar({
    message,
    myUid,
    onCancel,
}: {
    message: any;
    myUid: string | null;
    onCancel: () => void;
}) {
    const [shown, setShown] = useState(false);

    useEffect(() => {
        const id = requestAnimationFrame(() => setShown(true));
        return () => cancelAnimationFrame(id);
    }, []);

    const preview = getReplyPreview(message);
    const author = useReplyAuthor(message.senderId, myUid);
    const isMine = !!myUid && message.senderId === myUid;
    const title = isMine
        ? "Replying to yourself"
        : author
            ? `Replying to ${author}`
            : "Replying";

    return (
        <div
            className={`mx-4 mt-3 flex items-center gap-3 pl-3 pr-2 py-2 rounded-2xl border transition-all duration-200 ease-out ${shown ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1"
                }`}
            style={REPLY_BAR_STYLE}
        >
            <span className="shrink-0 self-stretch w-[3px] rounded-full bg-gradient-to-b from-[#a996ff] to-[#5b3df0]" />

            {preview.thumbUrl && (
                <img
                    src={preview.thumbUrl}
                    alt=""
                    className="shrink-0 w-10 h-10 rounded-lg object-cover"
                />
            )}

            <div className="flex-1 min-w-0">
                <div className="text-[12px] font-semibold leading-tight text-[#a996ff] mb-0.5 truncate">
                    {title}
                </div>
                <div className="flex items-center gap-1.5 text-[13px] leading-tight text-zinc-400">
                    <ReplyIcon icon={preview.icon} />
                    <span className="truncate">{preview.label}</span>
                </div>
            </div>

            <button
                type="button"
                onClick={onCancel}
                aria-label="Cancel reply"
                className="shrink-0 w-7 h-7 flex items-center justify-center rounded-full text-zinc-500 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
                <X size={14} />
            </button>
        </div>
    );
});

const EmojiPanel = memo(function EmojiPanel({
    onPick,
}: {
    onPick: (token: string) => void;
}) {
    return (
        <div
            className="reaction-picker chat-scroll absolute z-50 bottom-full mb-3 left-0 p-3 w-[248px] max-h-[320px] overflow-y-auto rounded-2xl bg-[#12111f] border border-white/[0.08] shadow-xl shadow-black/50"
            onClick={(e) => e.stopPropagation()}
        >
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
                        <img
                            src={e.url}
                            alt={e.id}
                            loading="lazy"
                            decoding="async"
                            className="w-9 h-9 object-contain"
                        />
                    </button>
                ))}
            </div>
        </div>
    );
});

const Composer = memo(forwardRef<ComposerHandle, Props>(function Composer(
    { chatId, myUid, replyMessage, onCancelReply, onSend, onSendVoice },
    ref
) {
    const [text, setText] = useState(
        () => useChatStore.getState().drafts[chatId] ?? ""
    );
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [isFileVideo, setIsFileVideo] = useState(false);
    const [focused, setFocused] = useState(false);
    const [emojiOpen, setEmojiOpen] = useState(false);

    const inputRef = useRef<HTMLTextAreaElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const emojiPanelRef = useRef<HTMLDivElement | null>(null);
    const caretRef = useRef(0);
    const previewUrlRef = useRef<string | null>(null);
    const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isTypingRef = useRef(false);
    const textRef = useRef(text);
    const lastSyncedRef = useRef<string | null>(text);
    const localTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const remoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const stopTyping = useCallback(() => {
        if (typingTimeout.current) clearTimeout(typingTimeout.current);
        typingTimeout.current = null;
        if (isTypingRef.current && myUid) {
            isTypingRef.current = false;
            setTyping(chatId, myUid, false).catch(() => { });
        }
    }, [chatId, myUid]);

    const notifyTyping = useCallback(() => {
        if (!myUid) return;
        if (!isTypingRef.current) {
            isTypingRef.current = true;
            setTyping(chatId, myUid, true).catch(() => { });
        }
        if (typingTimeout.current) clearTimeout(typingTimeout.current);
        typingTimeout.current = setTimeout(stopTyping, TYPING_IDLE_MS);
    }, [chatId, myUid, stopTyping]);

    const commitLocal = useCallback(() => {
        useChatStore.getState().setDraft(chatId, textRef.current);
    }, [chatId]);

    const commitRemote = useCallback(() => {
        if (!myUid) return;
        const value = textRef.current.trim() ? textRef.current : "";
        if (value === lastSyncedRef.current) return;
        lastSyncedRef.current = value;
        const task = value
            ? saveDraft(myUid, chatId, value)
            : deleteDraft(myUid, chatId);
        task.catch(() => {
            lastSyncedRef.current = null;
        });
    }, [chatId, myUid]);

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
        useChatStore.getState().clearDraft(chatId);
        commitRemote();
    }, [chatId, clearDraftTimers, commitRemote]);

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

    useEffect(() => stopTyping, [stopTyping]);

    useEffect(() => {
        return () => {
            if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        };
    }, []);

    const setFileForPreview = useCallback((f: File) => {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const url = URL.createObjectURL(f);
        previewUrlRef.current = url;
        setIsFileVideo(f.type.startsWith("video/"));
        setFile(f);
        setPreview(url);
    }, []);

    const clearFile = useCallback(() => {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
        setFile(null);
        setPreview(null);
        setIsFileVideo(false);
    }, []);

    useImperativeHandle(
        ref,
        () => ({
            attachFile: setFileForPreview,
            focus: () => inputRef.current?.focus(),
            restoreText: (t) => {
                if (textRef.current) return;
                updateText(t);
            },
        }),
        [setFileForPreview, updateText]
    );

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

    useEffect(() => {
        if (!emojiOpen) return;
        const handleClick = (e: MouseEvent) => {
            if (
                emojiPanelRef.current &&
                !emojiPanelRef.current.contains(e.target as Node)
            ) {
                setEmojiOpen(false);
            }
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setEmojiOpen(false);
        };
        window.addEventListener("click", handleClick);
        window.addEventListener("keydown", handleKey);
        return () => {
            window.removeEventListener("click", handleClick);
            window.removeEventListener("keydown", handleKey);
        };
    }, [emojiOpen]);

    const handleChange = useCallback(
        (e: React.ChangeEvent<HTMLTextAreaElement>) => {
            const v = e.target.value;
            updateText(v);
            caretRef.current = e.target.selectionStart ?? v.length;
            if (v.trim()) notifyTyping();
            else stopTyping();
        },
        [updateText, notifyTyping, stopTyping]
    );

    const trackCaret = useCallback((e: React.SyntheticEvent<HTMLTextAreaElement>) => {
        caretRef.current =
            e.currentTarget.selectionStart ?? e.currentTarget.value.length;
    }, []);

    const insertEmoji = useCallback(
        (token: string) => {
            const current = textRef.current;
            const pos = Math.min(caretRef.current, current.length);
            updateText(current.slice(0, pos) + token + current.slice(pos));
            const newPos = pos + token.length;
            caretRef.current = newPos;
            requestAnimationFrame(() => {
                inputRef.current?.focus();
                inputRef.current?.setSelectionRange(newPos, newPos);
            });
        },
        [updateText]
    );

    const handleFileChange = useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) setFileForPreview(f);
        },
        [setFileForPreview]
    );

    const handlePaste = useCallback(
        (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            for (const item of Array.from(items)) {
                if (item.type.startsWith("image/")) {
                    const f = item.getAsFile();
                    if (f) {
                        e.preventDefault();
                        setFileForPreview(f);
                    }
                    break;
                }
            }
        },
        [setFileForPreview]
    );

    const canSend = text.trim().length > 0 || !!file;

    function submit() {
        const value = textRef.current.trim();
        if (!value && !file) return;
        onSend({
            text: value,
            file,
            previewUrl: preview,
            isVideo: isFileVideo,
        });
        previewUrlRef.current = null;
        setFile(null);
        setPreview(null);
        setIsFileVideo(false);
        setText("");
        caretRef.current = 0;
        discardDraft();
        stopTyping();
    }

    function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        if (e.key === "Escape") {
            if (emojiOpen) {
                setEmojiOpen(false);
                return;
            }
            if (replyMessage) {
                onCancelReply();
                return;
            }
        }
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
        }
    }

    return (
        <div className="relative z-10 flex-none">
            {replyMessage && (
                <ReplyBar
                    key={replyMessage.id}
                    message={replyMessage}
                    myUid={myUid}
                    onCancel={onCancelReply}
                />
            )}

            {preview && (
                <div className="mx-3 mt-3 relative inline-block">
                    {isFileVideo ? (
                        <video
                            src={preview}
                            className="h-24 rounded-2xl border border-white/[0.08] bg-black"
                            muted
                        />
                    ) : (
                        <img
                            src={preview}
                            alt="preview"
                            className="h-24 rounded-2xl object-cover border border-white/[0.08]"
                        />
                    )}
                    <button
                        type="button"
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
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={handleFileChange}
                />

                <div className="flex-1 relative isolate rounded-[27px]">
                    <div
                        className="composer-tint absolute inset-0 z-0 rounded-[27px] pointer-events-none"
                        style={focused ? TINT_FOCUSED_STYLE : TINT_IDLE_STYLE}
                    />

                    <div className="relative z-10 flex items-end gap-3 px-4 py-[13px]">
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            title="Attach file"
                            aria-label="Attach file"
                            className="shrink-0 w-7 h-7 flex items-center justify-center rounded-xl text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-all hover:scale-105 active:scale-95"
                        >
                            <Paperclip size={18} />
                        </button>

                        <div className="relative shrink-0" ref={emojiPanelRef}>
                            <button
                                type="button"
                                onClick={() => setEmojiOpen((v) => !v)}
                                title="Emoji & stickers"
                                aria-label="Emoji and stickers"
                                aria-expanded={emojiOpen}
                                className="w-7 h-7 flex items-center justify-center rounded-xl text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-all hover:scale-105 active:scale-95"
                            >
                                <Smile size={18} />
                            </button>
                            {emojiOpen && <EmojiPanel onPick={insertEmoji} />}
                        </div>

                        <textarea
                            ref={inputRef}
                            rows={1}
                            value={text}
                            onChange={handleChange}
                            onKeyDown={handleKeyDown}
                            onSelect={trackCaret}
                            onPaste={handlePaste}
                            onFocus={() => setFocused(true)}
                            onBlur={() => setFocused(false)}
                            placeholder="Message…"
                            aria-label="Message"
                            className="chat-scroll flex-1 min-w-0 resize-none bg-transparent outline-none text-[15px] leading-7 text-white placeholder:text-zinc-600"
                            style={TEXTAREA_STYLE}
                        />
                    </div>
                </div>

                {canSend ? (
                    <button
                        type="button"
                        onClick={submit}
                        aria-label="Send message"
                        className="shrink-0 w-[42px] h-[42px] mb-[6px] flex items-center justify-center rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b3df0] shadow-[0_0_35px_rgba(124,92,255,.45)] transition-all hover:scale-105 active:scale-95"
                    >
                        <Send size={19} className="text-white" style={SEND_ICON_STYLE} />
                    </button>
                ) : (
                    <div className="shrink-0 mb-[6px]">
                        <VoiceRecordButton onSend={onSendVoice} />
                    </div>
                )}
            </div>
        </div>
    );
}));

export default Composer;