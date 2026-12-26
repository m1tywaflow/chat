"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { collection, doc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { preloadChatPhoto, prepareChatPhoto } from "@/lib/prepareChatPhoto";
import {
  subscribeToChannelDoc,
  subscribeToChannelPost,
  subscribeToPostComments,
  createComment,
  deleteComment,
  toggleCommentReaction,
  checkIsSubscribed,
  getUsersByIds,
} from "@/lib/firestore/channels";
import { Channel, ChannelPost, ChannelComment } from "@/types/channel";
import { useChannelStore } from "@/store/channel-store";
import {
  ArrowLeft,
  Send,
  Trash2,
  Lock,
  CornerUpLeft,
  X,
  SmilePlus,
  Paperclip,
  Smile,
  ShieldCheck,
  Megaphone,
} from "lucide-react";
import { isCustomEmojiUrl } from "@/lib/customEmoji";
import EmojiPanel from "../chat-window/EmojiPanel";
import { isStickerOnlyText, RichText } from "./ChannelShared";
import ProfileModal from "../profile-modal/ProfileModal";

const QUICK_REACTIONS = ["👍", "❤️", "🔥", "😂", "😮", "😢", "🙏", "🎉"];

function formatTime(ts: any): string {
  if (!ts) return "";
  const date = ts.toDate ? ts.toDate() : new Date(ts);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

async function uploadCommentImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", "jhravxtb");
  formData.append("folder", "channel_comments");
  const res = await fetch(
    "https://api.cloudinary.com/v1_1/dgylh67ms/image/upload",
    { method: "POST", body: formData }
  );
  if (!res.ok) throw new Error("Upload failed");
  const data = await res.json();
  return data.secure_url;
}

function ImageLightbox({ url, onClose }: { url: string; onClose: () => void }) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/90 backdrop-blur-sm"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute top-5 right-5 w-10 h-10 flex items-center justify-center rounded-full bg-white/[0.08] text-white hover:bg-white/[0.15] transition-colors cursor-pointer"
      >
        <X size={20} />
      </button>
      <img
        src={url}
        alt="full"
        className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg select-none"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}

export default function PostCommentsView({
  channelId,
  postId,
  myUid,
}: {
  channelId: string;
  postId: string;
  myUid: string;
}) {
  const closePostComments = useChannelStore((s) => s.closePostComments);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [post, setPost] = useState<ChannelPost | null>(null);
  const [comments, setComments] = useState<ChannelComment[]>([]);
  const [profiles, setProfiles] = useState<
    Record<string, { username: string; avatarUrl: string | null }>
  >({});
  const [isSub, setIsSub] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deletingComment, setDeletingComment] = useState(false);
  const [commentDeleteFailed, setCommentDeleteFailed] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{
    commentId: string;
    authorUsername: string;
    text: string;
  } | null>(null);
  const [openReactionPickerId, setOpenReactionPickerId] = useState<
    string | null
  >(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [emojiPanelOpen, setEmojiPanelOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [profileUid, setProfileUid] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const commentRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastCaretPos = useRef(0);
  const nearBottomRef = useRef(true);
  const followCommentsRef = useRef(false);
  const pendingCommentId = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const draftRevision = useRef(0);

  const isOwner = channel?.ownerId === myUid;
  const isAdmin = !!channel && (channel as any).admins?.includes?.(myUid);
  const canModerate = isOwner || isAdmin;

  useEffect(() => {
    const unsub = subscribeToChannelDoc(channelId, setChannel);
    return () => unsub();
  }, [channelId]);

  useEffect(() => {
    const unsub = subscribeToChannelPost(channelId, postId, setPost);
    return () => unsub();
  }, [channelId, postId]);

  useEffect(() => {
    let previousLastId: string | undefined;
    let firstSnapshot = true;
    const unsub = subscribeToPostComments(channelId, postId, (c) => {
      const lastId = c.at(-1)?.id;
      const ownComment = pendingCommentId.current;
      if (ownComment && c.some((comment) => comment.id === ownComment)) {
        followCommentsRef.current = true;
        pendingCommentId.current = null;
      } else if (firstSnapshot || (lastId && lastId !== previousLastId && nearBottomRef.current)) {
        followCommentsRef.current = true;
      }
      firstSnapshot = false;
      previousLastId = lastId;
      setComments(c);
    });
    return () => unsub();
  }, [channelId, postId]);

  useLayoutEffect(() => {
    const root = scrollRef.current;
    if (!root || !followCommentsRef.current) return;
    root.scrollTop = root.scrollHeight;
    nearBottomRef.current = true;
    followCommentsRef.current = false;
  }, [comments, channel, post]);

  useEffect(() => {
    let active = true;
    checkIsSubscribed(channelId, myUid).then((subscribed) => {
      if (active) setIsSub(subscribed);
    }).catch((error) => console.error("Couldn’t load channel subscription:", error));
    return () => { active = false; };
  }, [channelId, myUid]);

  const authorKey = useMemo(
    () => JSON.stringify([...new Set(comments.map((comment) => comment.authorId))].sort()),
    [comments]
  );

  useEffect(() => {
    const authorIds = JSON.parse(authorKey) as string[];
    if (!authorIds.length) return;
    let active = true;
    void getUsersByIds(authorIds).then((map) => {
      if (active) setProfiles(map);
    });
    return () => { active = false; };
  }, [authorKey]);

  useEffect(() => {
    if (imagePreview) return () => URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  useEffect(() => {
    if (!openReactionPickerId) return;
    const handler = () => setOpenReactionPickerId(null);
    window.addEventListener("click", handler);
    return () => window.removeEventListener("click", handler);
  }, [openReactionPickerId]);

  const closeEmojiPanel = useCallback(() => setEmojiPanelOpen(false), []);

  function attachPhoto(file: File) {
    preloadChatPhoto(file);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    attachPhoto(file);
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          attachPhoto(file);
        }
        break;
      }
    }
  }

  function buildReplyPayload() {
    if (!replyingTo) return null;
    return {
      commentId: replyingTo.commentId,
      authorId:
        comments.find((c) => c.id === replyingTo.commentId)?.authorId || "",
      authorUsername: replyingTo.authorUsername,
      text: replyingTo.text,
    };
  }

  async function handleSend(stickerToken?: string) {
    if (!stickerToken && !text.trim() && !imageFile) return;
    if (sendingRef.current) return;
    sendingRef.current = true;
    const reply = replyingTo;
    const revision = draftRevision.current;
    const sentFile = stickerToken ? null : imageFile;
    const sentPreview = imagePreview;
    const commentId = doc(collection(db, "channels", channelId, "posts", postId, "comments")).id;
    setSending(true);
    try {
      let imageUrl: string | null = null;
      if (sentFile) {
        const attachment = await prepareChatPhoto(sentFile);
        if (auth.currentUser?.uid !== myUid) throw new Error("Account changed during upload");
        imageUrl = await uploadCommentImage(attachment);
      }

      pendingCommentId.current = commentId;
      await createComment(
        channelId,
        postId,
        myUid,
        stickerToken ?? text.trim(),
        buildReplyPayload(),
        imageUrl,
        commentId
      );
      setReplyingTo((current) => current === reply ? null : current);
      if (stickerToken) {
        closeEmojiPanel();
        return;
      }
      if (draftRevision.current === revision) {
        setText("");
        lastCaretPos.current = 0;
      }
      if (sentFile) {
        setImageFile((current) => current === sentFile ? null : current);
        setImagePreview((current) => current === sentPreview ? null : current);
      }
      inputRef.current?.focus({ preventScroll: true });
    } catch (err) {
      if (pendingCommentId.current === commentId) pendingCommentId.current = null;
      console.error("Comment failed:", err);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  function handleTyping(e: React.ChangeEvent<HTMLInputElement>) {
    draftRevision.current++;
    setText(e.target.value);
    lastCaretPos.current = e.target.selectionStart ?? e.target.value.length;
  }

  function trackCaret(e: React.SyntheticEvent<HTMLInputElement>) {
    lastCaretPos.current =
      e.currentTarget.selectionStart ?? e.currentTarget.value.length;
  }

  function insertEmoji(token: string) {
    const pos = lastCaretPos.current ?? text.length;
    const newText = text.slice(0, pos) + token + text.slice(pos);
    const newPos = pos + token.length;
    draftRevision.current++;
    setText(newText);
    lastCaretPos.current = newPos;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(newPos, newPos);
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.repeat) {
      e.preventDefault();
      void handleSend();
    }
    if (e.key === "Escape" && replyingTo) setReplyingTo(null);
  }

  async function confirmDelete() {
    if (!deleteConfirmId || deletingComment) return;
    setDeletingComment(true);
    setCommentDeleteFailed(false);
    try {
      await deleteComment(channelId, postId, deleteConfirmId);
      setDeleteConfirmId(null);
    } catch (error) {
      console.error("Comment delete failed:", error);
      setCommentDeleteFailed(true);
    } finally {
      setDeletingComment(false);
    }
  }

  function startReply(c: ChannelComment) {
    setReplyingTo({
      commentId: c.id,
      authorUsername: profiles[c.authorId]?.username || "...",
      text: c.text || (c.imageUrl ? "📷 Photo" : ""),
    });
    inputRef.current?.focus();
  }

  function scrollToComment(commentId: string) {
    const el = commentRefs.current[commentId];
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("comment-flash");
    setTimeout(() => el.classList.remove("comment-flash"), 900);
  }

  async function handleReact(commentId: string, token: string) {
    setOpenReactionPickerId(null);
    try {
      await toggleCommentReaction(channelId, postId, commentId, token, myUid);
    } catch (err) {
      console.error("Reaction failed:", err);
    }
  }

  if (!channel || !post) return null;

  const postImageW = (post as any).imageWidth as number | undefined;
  const postImageH = (post as any).imageHeight as number | undefined;
  const postIsSticker =
    !post.text && post.imageUrl && isCustomEmojiUrl(post.imageUrl);
  const postIsTextSticker = !post.imageUrl && isStickerOnlyText(post.text || "");

  return (
    <div
      className="flex flex-col w-full h-full"
      style={{ background: "var(--color-chat-bg)", color: "var(--color-text)" }}
    >
      <style>{`
        .chat-scroll::-webkit-scrollbar { width: 4px; }
        .chat-scroll::-webkit-scrollbar-track { background: transparent; }
        .chat-scroll::-webkit-scrollbar-thumb { background: rgba(167,139,250,0.25); border-radius: 999px; }
        .chat-scroll::-webkit-scrollbar-thumb:hover { background: rgba(167,139,250,0.5); }
        .comment-flash > .comment-bubble { animation: commentFlash 0.9s ease; }
        @keyframes commentFlash {
          0% { background-color: rgba(167,139,250,0.28); }
          100% { background-color: var(--color-msg-bg); }
        }
      `}</style>

      {/* header */}
      <div className="flex-none flex items-center gap-3 h-14 px-4 border-b border-white/[0.06] bg-[#0d0b17]/90">
        <button
          onClick={closePostComments}
          className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-white truncate">
            Comments
          </div>
          <div className="text-[11px] text-zinc-500 truncate">
            {comments.length} comment{comments.length === 1 ? "" : "s"} ·{" "}
            {channel.name}
          </div>
        </div>
      </div>

      {/* scroll area: post + comments */}
      <div
        ref={scrollRef}
        onScroll={(event) => {
          const root = event.currentTarget;
          nearBottomRef.current = root.scrollHeight - root.scrollTop - root.clientHeight < 120;
        }}
        className="chat-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 py-4"
      >
        {/* the post itself */}
        {postIsSticker || postIsTextSticker ? (
          <div className="mb-3 flex flex-col items-start gap-1">
            <div className="text-[13px] font-semibold text-[#a893ff] px-1 flex items-center gap-1.5">
              {channel.name}
              <Megaphone size={11} />
            </div>
            {postIsSticker ? (
              <img
                src={post.imageUrl!}
                alt="sticker"
                className="w-32 h-32 object-contain"
              />
            ) : (
              <RichText text={post.text} variant="large" />
            )}
          </div>
        ) : (
          <div
            className="w-full max-w-[380px] rounded-2xl border border-white/[0.08] overflow-hidden shadow-sm shadow-black/20 mb-3"
            style={{ background: "var(--color-msg-bg)" }}
          >
            <div className="px-3.5 pt-2.5 pb-1.5 flex items-center gap-1.5 text-[13.5px] font-semibold text-[#a893ff]">
              <span className="truncate">{channel.name}</span>
              <Megaphone size={11} className="shrink-0" />
            </div>

            {post.imageUrl && (
              <div
                className="relative w-full max-h-[300px] overflow-hidden bg-white/[0.03]"
                style={{
                  aspectRatio:
                    postImageW && postImageH && postImageW > 0 && postImageH > 0
                      ? `${postImageW} / ${postImageH}`
                      : "4 / 3",
                }}
              >
                <img
                  src={post.imageUrl}
                  alt="post"
                  onClick={() => setLightboxUrl(post.imageUrl!)}
                  className="absolute inset-0 w-full h-full object-cover cursor-zoom-in"
                />
              </div>
            )}

            <div className="px-3.5 pt-2.5 pb-2">
              {post.text && (
                <div className="text-[14px] leading-[1.45] whitespace-pre-wrap break-words">
                  <RichText text={post.text} />
                </div>
              )}
              <div className="flex justify-end mt-1.5 text-[11px] text-zinc-500 tabular-nums">
                {(post as any).edited && <span className="mr-1">edited</span>}
                {formatTime(post.createdAt)}
              </div>
            </div>
          </div>
        )}

        {/* divider */}
        <div className="flex justify-center my-4">
          <span className="px-3.5 py-1 rounded-full text-[11px] font-semibold tracking-wide text-[#b9a8ff] bg-[#12111f]/80 border border-[#7c5cff]/20">
            {comments.length > 0
              ? `${comments.length} comment${comments.length === 1 ? "" : "s"}`
              : "No comments yet"}
          </span>
        </div>

        {/* comments */}
        <div className="space-y-2.5">
          {comments.map((c) => {
            const profile = profiles[c.authorId];
            const canDelete = canModerate || c.authorId === myUid;
            const authorIsStaff =
              c.authorId === channel.ownerId ||
              (channel as any).admins?.includes?.(c.authorId);
            const reactionEntries = Object.entries(c.reactions || {}).filter(
              ([, uids]) => uids && uids.length > 0
            );
            const isSticker =
              !c.text && c.imageUrl && isCustomEmojiUrl(c.imageUrl);
            const isStickerOnly = isStickerOnlyText(c.text);
            const bare = isSticker || isStickerOnly;

            return (
              <div
                key={c.id}
                ref={(el) => {
                  commentRefs.current[c.id] = el;
                }}
                className="relative group flex items-end gap-2"
              >
                <button
                  type="button"
                  onClick={() => setProfileUid(c.authorId)}
                  aria-label={`Open ${profile?.username || "user"} profile`}
                  className="shrink-0 w-8 h-8 rounded-full bg-[#A78BFA]/15 flex items-center justify-center overflow-hidden text-[#A78BFA] text-xs font-semibold cursor-pointer hover:ring-2 hover:ring-[#A78BFA]/40 transition"
                >
                  {profile?.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={profile.username}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (profile?.username || "?").charAt(0).toUpperCase()
                  )}
                </button>

                <div className="min-w-0 max-w-[85%] flex flex-col items-start">
                  <div
                    className={
                      bare
                        ? "comment-bubble"
                        : "comment-bubble rounded-2xl rounded-bl-md border border-white/[0.08] px-3 pt-1.5 pb-1.5 transition-colors"
                    }
                    style={bare ? undefined : { background: "var(--color-msg-bg)" }}
                  >
                    {!bare && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setProfileUid(c.authorId)}
                          className="text-[13px] font-semibold text-[#A78BFA] hover:underline cursor-pointer"
                        >
                          {profile?.username || "..."}
                        </button>
                        {authorIsStaff && (
                          <span
                            title={
                              c.authorId === channel.ownerId ? "Owner" : "Admin"
                            }
                            className="inline-flex shrink-0"
                          >
                            <ShieldCheck
                              size={12}
                              className="text-[#A78BFA]/70"
                            />
                          </span>
                        )}
                      </div>
                    )}

                    {c.replyTo && (
                      <button
                        onClick={() => scrollToComment(c.replyTo!.commentId)}
                        className="flex items-start mt-1 mb-1 pl-2 border-l-2 border-[#A78BFA]/50 text-left cursor-pointer max-w-full"
                      >
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-medium text-[#A78BFA]/90 truncate">
                            {c.replyTo.authorUsername}
                          </div>
                          <div className="text-[12px] text-zinc-400 truncate">
                            {isStickerOnlyText(c.replyTo.text) ? "Sticker" : c.replyTo.text}
                          </div>
                        </div>
                      </button>
                    )}

                    {isSticker ? (
                      <img
                        src={c.imageUrl!}
                        alt="sticker"
                        className="w-28 h-28 object-contain"
                      />
                    ) : (
                      <>
                        {c.imageUrl && (
                          <img
                            src={c.imageUrl}
                            alt="comment attachment"
                            onClick={() => setLightboxUrl(c.imageUrl!)}
                            className="block max-w-[240px] max-h-[240px] rounded-xl object-cover mt-1 mb-1 cursor-zoom-in"
                          />
                        )}
                        {c.text && (
                          <div className="text-[14px] text-zinc-100 leading-[1.45] whitespace-pre-wrap break-words mt-0.5">
                            <RichText
                              text={c.text}
                              variant={isStickerOnly ? "large" : "inline"}
                            />
                          </div>
                        )}
                      </>
                    )}

                    <div className="flex justify-end text-[10.5px] text-zinc-500 mt-0.5 tabular-nums">
                      {formatTime(c.createdAt)}
                    </div>
                  </div>

                  {reactionEntries.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {reactionEntries.map(([token, uids]) => {
                        const mine = uids.includes(myUid);
                        return (
                          <button
                            key={token}
                            onClick={() => handleReact(c.id, token)}
                            className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] border transition-colors cursor-pointer ${mine
                              ? "bg-[#A78BFA]/15 border-[#A78BFA]/40 text-[#A78BFA]"
                              : "bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:border-white/20"
                              }`}
                          >
                            <span className="leading-none">{token}</span>
                            <span>{uids.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* hover actions */}
                <div className={`flex items-center gap-1 shrink-0 mb-1 relative ${bare && canDelete ? "" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"}`}>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenReactionPickerId((id) =>
                        id === c.id ? null : c.id
                      );
                    }}
                    className="text-zinc-600 hover:text-[#A78BFA] cursor-pointer p-1"
                    title="React"
                  >
                    <SmilePlus size={15} />
                  </button>
                  <button
                    onClick={() => startReply(c)}
                    className="text-zinc-600 hover:text-white cursor-pointer p-1"
                    title="Reply"
                  >
                    <CornerUpLeft size={15} />
                  </button>
                  {canDelete && (
                    <button
                      onClick={() => {
                        setCommentDeleteFailed(false);
                        setDeleteConfirmId(c.id);
                      }}
                      className="text-zinc-600 hover:text-red-400 cursor-pointer p-1"
                      title={
                        c.authorId === myUid
                          ? "Delete"
                          : "Delete (moderator action)"
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  )}

                  {openReactionPickerId === c.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 bottom-8 z-30 flex flex-wrap gap-1 p-2 rounded-2xl border border-white/[0.08] bg-[#141220] shadow-xl shadow-black/50 w-[180px]"
                    >
                      {QUICK_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          onClick={() => handleReact(c.id, emoji)}
                          className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/[0.08] transition-colors cursor-pointer text-[19px]"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

      </div>

      {/* composer */}
      {isSub ? (
        <div className="flex-none border-t border-white/[0.06] bg-[#0d0b14] light:border-slate-200 light:bg-[var(--color-bg)] px-3 py-3">
          {replyingTo && (
            <div className="flex items-center gap-2 mb-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.06] light:bg-[var(--composer-field-bg)] light:border-violet-200">
              <CornerUpLeft size={13} className="text-[#A78BFA] light:text-violet-700 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-[#A78BFA] light:text-violet-700 truncate">
                  {replyingTo.authorUsername}
                </div>
                <div className="text-[12px] text-zinc-500 truncate">
                  {isStickerOnlyText(replyingTo.text) ? "Sticker" : replyingTo.text}
                </div>
              </div>
              <button
                onClick={() => setReplyingTo(null)}
                className="shrink-0 text-zinc-500 hover:text-white light:hover:text-violet-700 cursor-pointer p-1"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {imagePreview && (
            <div className="mb-2 relative inline-block">
              <img
                src={imagePreview}
                alt="preview"
                className="h-20 rounded-xl object-cover border border-white/[0.08]"
              />
              <button
                onClick={() => {
                  setImageFile(null);
                  setImagePreview(null);
                }}
                className="absolute -top-2 -right-2 w-5 h-5 flex items-center justify-center rounded-full bg-[#0d0b14] border border-white/[0.12] text-zinc-500 hover:text-white transition-colors cursor-pointer light:bg-white light:border-violet-200 light:hover:text-violet-700"
              >
                <X size={11} />
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />

            <div className="flex-1 h-[46px] flex items-center gap-2 px-3 rounded-full bg-white/[0.05] border border-white/[0.08] focus-within:border-[#A78BFA]/30 light:bg-[var(--composer-field-bg)] light:border-violet-200 light:focus-within:border-violet-400 transition-all">
              <button
                onClick={() => fileRef.current?.click()}
                title="Attach photo"
                className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg text-zinc-500 hover:text-[#A78BFA] light:hover:text-violet-700 hover:bg-[#A78BFA]/10 transition-all cursor-pointer"
              >
                <Paperclip size={16} />
              </button>

              <input
                ref={inputRef}
                value={text}
                onChange={handleTyping}
                onKeyDown={handleKeyDown}
                onKeyUp={trackCaret}
                onClick={trackCaret}
                onSelect={trackCaret}
                onPaste={handlePaste}
                placeholder={
                  replyingTo
                    ? `Reply to ${replyingTo.authorUsername}…`
                    : "Write a comment…"
                }
                className="flex-1 min-w-0 bg-transparent outline-none text-sm text-[color:var(--composer-text)] placeholder:text-[color:var(--composer-placeholder)]"
              />

              <div className="relative shrink-0">
                <button
                  onClick={() => setEmojiPanelOpen((v) => !v)}
                  title="Emoji & stickers"
                  aria-label="Emoji and stickers"
                  aria-expanded={emojiPanelOpen}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-500 hover:text-[#A78BFA] light:hover:text-violet-700 hover:bg-[#A78BFA]/10 transition-all cursor-pointer"
                >
                  <Smile size={16} />
                </button>
                {emojiPanelOpen && (
                  <EmojiPanel
                    onPick={insertEmoji}
                    onSticker={(token) => void handleSend(token)}
                    onClose={closeEmojiPanel}
                  />
                )}
              </div>
            </div>

            <button
              onClick={() => void handleSend()}
              disabled={(!text.trim() && !imageFile) || sending}
              className="shrink-0 w-10 h-10 flex items-center justify-center rounded-2xl transition-all disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer"
              style={{
                background: "linear-gradient(135deg, #A78BFA, #7c3aed)",
              }}
            >
              {sending ? (
                <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                <Send size={14} className="text-white" />
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-none border-t border-white/[0.06] bg-[#0d0b14] light:border-slate-200 light:bg-[var(--color-bg)] px-4 py-3.5 flex items-center gap-2 text-zinc-500 text-[12px]">
          <Lock size={13} />
          Subscribe to the channel to leave comments.
        </div>
      )}

      {deleteConfirmId && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => { if (!deletingComment) setDeleteConfirmId(null); }}
        >
          <div
            className="w-80 rounded-2xl bg-gray-900 border border-white/10 shadow-2xl shadow-black/60 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 pt-6 pb-4">
              <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center mb-4">
                <Trash2 size={18} className="text-red-400" />
              </div>
              <h3 className="text-[15px] font-semibold text-white mb-1">
                Delete comment?
              </h3>
              <p className="text-[13px] text-zinc-400 leading-relaxed">
                {comments.find((c) => c.id === deleteConfirmId)?.authorId !==
                  myUid
                  ? "You're deleting this as a moderator. This action cannot be undone."
                  : "This action cannot be undone. The comment will be permanently deleted."}
              </p>
              {commentDeleteFailed && (
                <p role="alert" className="mt-2 text-sm text-red-400">
                  Could not delete the comment. Try again.
                </p>
              )}
            </div>
            <div className="flex border-t border-white/[0.06]">
              <button
                disabled={deletingComment}
                onClick={() => setDeleteConfirmId(null)}
                className="flex-1 py-3.5 text-sm text-zinc-400 hover:text-white hover:bg-white/[0.04] transition-colors font-medium border-r border-white/[0.06] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deletingComment}
                className="flex-1 py-3.5 text-sm text-red-400 hover:text-red-300 hover:bg-red-500/[0.08] transition-colors font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {lightboxUrl && (
        <ImageLightbox url={lightboxUrl} onClose={() => setLightboxUrl(null)} />
      )}

      {profileUid && (
        <ProfileModal userId={profileUid} onClose={() => setProfileUid(null)} />
      )}
    </div>
  );
}
