"use client";

import { memo, useMemo } from "react";
import type { CSSProperties } from "react";
import { Chat } from "@/types/chat";
import { useChatStore } from "@/store/chat-store";
import { formatTime } from "@/lib/format-time";
import { useOnlineStatus } from "@/hooks/usePresenceStatus";
import { ArrowDownLeft, ArrowUpRight, Bookmark, Pin } from "lucide-react";
import {
  useThemeStore,
  DEFAULT_DARK,
  DEFAULT_LIGHT,
} from "@/store/theme-store";
import { GIFTS, RARITY_COLORS } from "@/lib/gifts";
import { openConversation } from "@/lib/mergeConversations";
import { chatPreview } from "@/lib/conversationPreview";
import { getCustomEmoji } from "@/lib/customEmoji";
import SmoothImage from "@/components/UI/SmoothImage";
import { avatarThumb } from "@/lib/avatarThumb";
import { auth } from "@/lib/firebase";
import TypingLabel from "@/components/atoms/TypingLabel";
import UnreadMentionBadge from "@/components/atoms/UnreadMentionBadge";
import { getCallTitle, parseCallPreview } from "@/lib/firestore/callLog";
import { ensureSavedChat } from "@/lib/savedChat";

interface Props {
  chat: Chat;
  pinned?: boolean;
}

const ACTIVE_BAR = "#a996ff";

const SAVED_AVATAR_BG = "linear-gradient(135deg, #7c5cff 0%, #5b3df0 100%)";

const DRAFT_COLOR = "#f87171";
const DRAFT_COLOR_ACTIVE = "#fca5a5";
const DRAFT_PREVIEW_LIMIT = 200;

const STICKER_TOKEN_SPLIT_RE = /(::[\w-]+::)/g;
const STICKER_TOKEN_MATCH_RE = /^::([\w-]+)::$/;
const STICKER_TOKEN_ONLY_RE = /^(?:\s*::[\w-]+::\s*)+$/;
const STICKER_TOKEN_FIND_RE = /::([\w-]+)::/;

function isStickerOnlyText(text: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  return trimmed.length > 0 && STICKER_TOKEN_ONLY_RE.test(trimmed);
}

function LastMessagePreview({
  text,
  myUid,
  plain,
}: {
  text?: string;
  myUid?: string;
  plain?: boolean;
}) {
  if (!text) return <>No messages yet</>;

  const call = plain ? null : parseCallPreview(text);
  if (call) {
    const isMine = call.senderId === myUid;
    const Arrow = isMine ? ArrowUpRight : ArrowDownLeft;
    const failed = call.status !== "completed";
    return (
      <span className="inline-flex items-center gap-1 align-middle">
        <Arrow
          size={13}
          strokeWidth={2.5}
          className="shrink-0"
          style={failed ? { color: "#f87171" } : undefined}
        />
        <span>{getCallTitle(call.status, call.callType, isMine)}</span>
      </span>
    );
  }

  if (isStickerOnlyText(text)) {
    const firstToken = text.match(STICKER_TOKEN_FIND_RE);
    const custom = firstToken ? getCustomEmoji(firstToken[1]) : null;
    return (
      <span className="inline-flex items-center gap-1 align-middle">
        {custom && (
          <img
            src={custom.url}
            alt={custom.id}
            loading="lazy"
            decoding="async"
            className="w-4 h-4 object-contain shrink-0"
          />
        )}
        <span>Sticker</span>
      </span>
    );
  }

  const parts = text.split(STICKER_TOKEN_SPLIT_RE);
  return (
    <>
      {parts.map((part, i) => {
        const match = part.match(STICKER_TOKEN_MATCH_RE);
        if (match) {
          const custom = getCustomEmoji(match[1]);
          if (custom) {
            return (
              <img
                key={i}
                src={custom.url}
                alt={custom.id}
                loading="lazy"
                decoding="async"
                className="inline-block w-4 h-4 object-contain align-text-bottom mx-0.5"
              />
            );
          }
        }
        return part ? <span key={i}>{part}</span> : null;
      })}
    </>
  );
}

function ChatItem({ chat, pinned }: Props) {
  const isActive = useChatStore((s) => s.activeChatId === chat.id);
  const draftRaw = useChatStore((s) => s.drafts[chat.id]);
  const mode = useThemeStore((s) => s.mode);
  const sideBarBg = useThemeStore((s) =>
    s.mode === "dark"
      ? DEFAULT_DARK.sideBarBg
      : s.mode === "light"
        ? DEFAULT_LIGHT.sideBarBg
        : s.customTheme.sideBarBg
  );

  const isSaved = !!chat.isSaved;
  const online = useOnlineStatus(isSaved ? null : chat.participant);
  const myUid = auth.currentUser?.uid;
  const typingMap = (chat as any).typing as Record<string, boolean> | undefined;

  const typing = useMemo(
    () =>
      !isSaved &&
      Object.entries(typingMap ?? {}).some(([uid, v]) => v && uid !== myUid),
    [typingMap, myUid, isSaved]
  );

  const draftText = useMemo(
    () =>
      draftRaw
        ? draftRaw.replace(/\s+/g, " ").trim().slice(0, DRAFT_PREVIEW_LIMIT)
        : "",
    [draftRaw]
  );
  const showDraft = !typing && draftText.length > 0;

  const gift =
    !isSaved && chat.participant.featuredGift
      ? GIFTS[chat.participant.featuredGift]
      : null;

  const isLight = mode === "light";
  const darkActive = isActive && !isLight;
  const accent = isLight ? "#6d28d9" : "#A78BFA";
  const hoverBg = isLight ? "#efeafd" : "rgba(255,255,255,0.04)";

  const nameColor = isLight ? "#1f2937" : "#F3F1FA";
  const lastMsgColor = isLight ? "#475569" : darkActive ? "#D7D1EF" : "#8B85A0";
  const timeColor = isLight ? "#475569" : darkActive ? "#D7D1EF" : "#7C7690";
  const pinColor = darkActive ? "#ffffff" : accent;
  const draftColor = isLight ? "#b91c1c" : darkActive ? DRAFT_COLOR_ACTIVE : DRAFT_COLOR;

  const avatarFallbackBg = isLight ? "#ddd6fe" : darkActive ? "rgba(255,255,255,0.18)" : "#1e2a3a";
  const avatarFallbackColor = darkActive ? "#ffffff" : accent;
  const dotBorderColor = isActive
    ? (isLight ? "var(--conversation-selected-bg)" : "#0a0b16")
    : sideBarBg;

  const rowStyle = {
    "--row-bg": isActive ? "var(--conversation-selected-bg)" : "transparent",
    "--row-hover-bg": isActive ? "var(--conversation-selected-hover-bg)" : hoverBg,
    width: "calc(100% - 9px)",
  } as CSSProperties;

  async function handleOpen() {
    if (isSaved && myUid) {
      try {
        await ensureSavedChat(myUid);
      } catch (err) {
        console.error("Saved chat init failed:", err);
      }
    }
    openConversation("chat", chat.id);
  }

  function warmHistory() {
    if (myUid && !isSaved && !isActive) void chatPreview.warm(myUid, chat.id);
  }

  return (
    <button
      type="button"
      aria-current={isActive ? "true" : undefined}
      onClick={handleOpen}
      onPointerEnter={warmHistory}
      onFocus={warmHistory}
      className="w-full h-[64px] flex-none flex items-center gap-3 px-3 py-2 mx-2 my-[1px] transition-colors duration-150 cursor-pointer overflow-hidden relative group [background:var(--row-bg)] hover:[background:var(--row-hover-bg)]"
      style={rowStyle}
    >
      {isActive && (
        <span
          className="absolute left-0 top-0 h-full w-[2px]"
          style={{ background: isLight ? accent : ACTIVE_BAR }}
        />
      )}

      <div className="shrink-0 relative w-11 h-11">
        {isSaved ? (
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center text-white"
            style={{
              background: darkActive ? "rgba(255,255,255,0.18)" : SAVED_AVATAR_BG,
            }}
          >
            <Bookmark size={20} strokeWidth={2.2} />
          </div>
        ) : chat.participant?.avatar ? (
          <SmoothImage
            src={avatarThumb(chat.participant.avatar, 88)}
            alt={chat.participant?.username || "avatar"}
            width={44}
            height={44}
            className="w-11 h-11 rounded-full object-cover"
          />
        ) : (
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-semibold transition-all"
            style={{
              background: avatarFallbackBg,
              color: avatarFallbackColor,
            }}
          >
            {chat.participant.username?.[0]?.toUpperCase()}
          </div>
        )}
        {!isSaved && (
          <span
            className="absolute bottom-0 right-0 w-[10px] h-[10px] rounded-full border-[2px] transition-colors"
            style={{
              background: online
                ? "#34D399"
                : mode === "light"
                  ? "#d1d5db"
                  : "#3f3f46",
              borderColor: dotBorderColor,
            }}
          />
        )}
      </div>

      <div className="flex-1 min-w-0 text-left">
        <div className="flex items-center justify-between gap-2 mb-[3px]">
          <div className="flex items-center gap-1.5 min-w-0">
            {pinned && (
              <Pin size={9} className="shrink-0" style={{ color: pinColor }} />
            )}

            <h3
              className="text-[14.5px] font-semibold truncate leading-none"
              style={{ color: nameColor }}
            >
              {chat.participant.username}
            </h3>
            {gift && (
              <img
                src={gift.imageUrl}
                alt={gift.name}
                title={gift.name}
                loading="lazy"
                decoding="async"
                className="shrink-0 w-4 h-4 object-contain"
                style={{
                  filter: darkActive
                    ? "drop-shadow(0 0 3px rgba(255,255,255,0.6))"
                    : `drop-shadow(0 0 3px ${RARITY_COLORS[gift.rarity]}90)`,
                }}
              />
            )}
          </div>
          <span
            className="text-[11px] shrink-0 tabular-nums"
            style={{ color: timeColor }}
          >
            {isSaved && !chat.lastMessage
              ? ""
              : formatTime(chat.lastMessageTime)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p
            className="text-[13px] font-bold truncate leading-tight"
            style={{ color: lastMsgColor }}
          >
            {typing ? (
              <TypingLabel text="typing" color={darkActive ? "#ffffff" : accent} />
            ) : showDraft ? (
              <>
                <span className="mr-1" style={{ color: draftColor }}>
                  Draft:
                </span>
                <LastMessagePreview text={draftText} myUid={myUid} plain />
              </>
            ) : isSaved && !chat.lastMessage ? (
              <>Forward messages here</>
            ) : (
              <LastMessagePreview text={chat.lastMessage} myUid={myUid} />
            )}
          </p>
          {!isSaved && <UnreadMentionBadge count={chat.unreadMentionCount} />}
          {!isSaved && !!chat.unreadCount && (
            <span
              aria-label={`${chat.unreadCount} unread`}
              className="shrink-0 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full text-[10px] font-bold text-white"
              style={{
                background: darkActive ? "rgba(255,255,255,0.25)" : "#7c3aed",
              }}
            >
              {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

export default memo(ChatItem);
