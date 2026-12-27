"use client";

import { Bell as ReminderBell } from "lucide-react";
import { useReminderJump, useReminderMenu } from "../message-reminders/MessageReminders";

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import { Channel, ChannelPost, ChannelPinnedItem } from "@/types/channel";
import {
  subscribeToChannelDoc,
  subscribeToChannelPosts,
  loadOlderChannelPosts,
  togglePostReaction,
  checkIsSubscribed,
  subscribeToChannel,
  unsubscribeFromChannel,
  deleteChannel,
  deleteChannelPost,
  deleteChannelPosts,
  updateChannelPostText,
  addPinnedPost,
  removePinnedPost,
  markPostViewed,
  forwardMessageToChannel,
} from "@/lib/firestore/channels";
import { createChannelPoll } from "@/lib/firestore/channelPolls";
import { forwardMessageToChat } from "@/lib/firestore/chats";
import { forwardMessageToGroup } from "@/lib/firestore/groups";
import {
  Megaphone,
  MoreVertical,
  Trash2,
  Pin,
  PinOff,
  Pencil,
  Forward,
  ListChecks,
  ChevronDown,
  Search,
  CheckSquare,
} from "lucide-react";
import { useChannelStore } from "@/store/channel-store";
import { useThemeStore } from "@/store/theme-store";
import { useWindowVisibilityStore } from "@/store/window-visibility-store";
import { useConversationUnread } from "@/hooks/useConversationUnread";
import { isCustomEmojiUrl, CUSTOM_EMOJIS } from "@/lib/customEmoji";
import { votePoll } from "@/lib/polls";
import { disintegrate } from "@/lib/disintegrate";
import { preloadImage } from "@/lib/imagePreload";
import { useMessageSearch } from "@/hooks/useMessageSearch";
import { useGalleryMessageJump } from "@/hooks/useGalleryMessageJump";
import { useSearchMessageJump } from "@/hooks/useSearchMessageJump";
import { usePinnedBanner } from "@/hooks/usePinnedBanner";
import { useMessageSelection } from "@/hooks/useMessageSelection";
import { doc } from "firebase/firestore";
import {
  captureTimelineAnchor, mergeLiveTimeline, prependTimelinePage,
  restoreTimelineAnchor, type TimelineAnchor,
} from "@/lib/conversationTimeline";
import { auth, db } from "@/lib/firebase";
import { channelPreview, getChannelPreviewSummary, rememberChannelPreviewSummary } from "@/lib/conversationPreview";
import CopyMessageLink from "@/components/atoms/CopyMessageLink";
import ReportDialog, { ReportButton } from "@/components/organism/reports/ReportDialog";
import type { ReportTarget } from "@/lib/contentReports";
import { enqueueChannelPost, observeChannelOutboxFeed, useChannelOutbox } from "@/store/channel-outbox-store";
import PinnedBanner from "@/components/molecules/pinned-banner/PinnedBanner";
import SelectionBar from "@/components/molecules/selection-picker/SelectionBar";
import ChannelPostCard from "./Channelpostcard";
import PendingChannelPost from "./PendingChannelPost";
import { TimelineRowViewport, useTimelineRowViewport } from "../TimelineRowViewport";
import ChannelComposer from "./Channelcomposer";
import GroupSearchBar from "../group/GroupSearchBar";
import SelectableShell from "../group/SelectableShell";
import PollCard from "../polls/PollCard";
import {
  ConfirmDialog,
  ImageLightbox,
  dayKey,
  formatDayLabel,
  toDate,
} from "./ChannelShared";
import "./ChannelWindow.css";

const ChannelInfoModal = dynamic(() => import("./ChannelInfoModal"));
const ForwardPicker = dynamic(
  () => import("@/components/molecules/forward-picker/ForwardPicker")
);
const CreatePollModal = dynamic(() => import("../polls/CreatePollModal"));

const NEAR_BOTTOM_THRESHOLD = 150;
const VIEW_DWELL_MS = 1000;
const MENU_MARGIN = 8;
const MAX_ANIMATED_DELETES = 4;
const PRIORITY_TAIL = 8;
const MAX_FRESH_IDS = 100;
const EMPTY_POSTS: ChannelPost[] = [];
const EMPTY_PINS: ChannelPinnedItem[] = [];
const EMPTY_VOTES: NonNullable<ChannelPost["pollVotes"]> = {};
const MENU_ITEM_CLASS =
  "w-full flex cursor-pointer items-center gap-2.5 px-3.5 py-2 text-[13px] text-zinc-200 hover:bg-white/[0.06] transition-colors";

type Row =
  | { type: "date"; key: string; label: string }
  | { type: "post"; post: ChannelPost; priority: boolean };

type SelectionStore = ReturnType<typeof useMessageSelection>["store"];

interface MenuPos {
  left: number;
  top: number;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function buildPinPreview(post: ChannelPost): string {
  if (post.type === "poll" && post.poll) return `📊 ${post.poll.question}`;
  if (post.text) return post.text;
  if (post.imageUrl) {
    const sticker = CUSTOM_EMOJIS.find((e) => e.url === post.imageUrl);
    if (sticker) return `::${sticker.id}::`;
  }
  return "📷 Photo";
}

interface PollPostRowProps {
  post: ChannelPost;
  myUid: string;
  channelId: string;
  onObserve: (el: HTMLElement | null, postId: string) => void;
  onContextMenu: (e: React.MouseEvent, postId: string) => void;
}

const PollPostRow = memo(function PollPostRow({
  post,
  myUid,
  channelId,
  onObserve,
  onContextMenu,
}: PollPostRowProps) {
  const postId = post.id;
  const poll = post.poll;
  const votes = post.pollVotes ?? EMPTY_VOTES;

  const setRef = useCallback(
    (el: HTMLDivElement | null) => onObserve(el, postId),
    [onObserve, postId]
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => onContextMenu(e, postId),
    [onContextMenu, postId]
  );

  const handleVote = useCallback(
    (optionId: Parameters<typeof votePoll>[2]) => {
      if (!poll) return;
      return votePoll(
        doc(db, "channels", channelId, "posts", postId),
        myUid,
        optionId,
        poll,
        votes
      );
    },
    [channelId, postId, myUid, poll, votes]
  );

  if (!poll) return null;

  return (
    <div
      data-channel-post-card
      ref={setRef}
      onContextMenu={handleContextMenu}
      className="flex justify-start"
    >
      <PollCard
        poll={poll}
        votes={votes}
        myUid={myUid}
        onVote={handleVote}
      />
    </div>
  );
});

interface PostContextMenuProps {
  channelId: string;
  post: ChannelPost;
  x: number;
  y: number;
  isOwner: boolean;
  isPinned: boolean;
  onClose: () => void;
  onEdit: (postId: string) => void;
  onTogglePin: (post: ChannelPost) => void;
  onForward: (post: ChannelPost) => void;
  onSelect: (postId: string) => void;
  onDelete: (postId: string) => void;
  onRemind?: () => void;
  onReport?: () => void;
}

const PostContextMenu = memo(function PostContextMenu({
  channelId,
  post,
  x,
  y,
  isOwner,
  isPinned,
  onClose,
  onEdit,
  onTogglePin,
  onForward,
  onSelect,
  onDelete,
  onRemind,
  onReport,
}: PostContextMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<MenuPos | null>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const handleDismiss = () => onClose();
    window.addEventListener("click", handleClick);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleDismiss);
    window.addEventListener("scroll", handleDismiss, {
      capture: true,
      passive: true,
    });
    return () => {
      window.removeEventListener("click", handleClick);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleDismiss);
      window.removeEventListener("scroll", handleDismiss, true);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = x;
    if (left + width > vw - MENU_MARGIN) left = x - width;
    left = clamp(
      left,
      MENU_MARGIN,
      Math.max(MENU_MARGIN, vw - width - MENU_MARGIN)
    );

    let top = y;
    if (top + height > vh - MENU_MARGIN) top = y - height;
    top = clamp(
      top,
      MENU_MARGIN,
      Math.max(MENU_MARGIN, vh - height - MENU_MARGIN)
    );

    setPos({ left, top });
  }, [x, y]);

  const canEdit =
    isOwner &&
    post.type !== "poll" &&
    !(!post.text && post.imageUrl && isCustomEmojiUrl(post.imageUrl));

  return (
    <div
      ref={ref}
      style={{
        position: "fixed",
        top: pos?.top ?? y,
        left: pos?.left ?? x,
        visibility: pos ? "visible" : "hidden",
        zIndex: 250,
      }}
      className="w-44 rounded-xl bg-[#12111f] border border-white/[0.10] shadow-xl shadow-black/50 overflow-hidden py-1"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {onRemind && (
        <button type="button" onClick={onRemind} className={MENU_ITEM_CLASS}>
          <ReminderBell size={14} className="text-zinc-400" />
          Remind me
        </button>
      )}
      {canEdit && (
        <button onClick={() => onEdit(post.id)} className={MENU_ITEM_CLASS}>
          <Pencil size={14} className="text-zinc-400" />
          Edit
        </button>
      )}

      {isOwner && (
        <button onClick={() => onTogglePin(post)} className={MENU_ITEM_CLASS}>
          {isPinned ? (
            <PinOff size={14} className="text-zinc-400" />
          ) : (
            <Pin size={14} className="text-zinc-400" />
          )}
          {isPinned ? "Unpin" : "Pin"}
        </button>
      )}

      <button onClick={() => onForward(post)} className={MENU_ITEM_CLASS}>
        <Forward size={14} className="text-zinc-400" />
        Forward
      </button>
      <CopyMessageLink
        target={{ source: { type: "channel", id: channelId }, messageId: post.id }}
        className={MENU_ITEM_CLASS}
      />
      {onReport && <ReportButton onClick={onReport} className={MENU_ITEM_CLASS} />}

      {isOwner && (
        <button onClick={() => onSelect(post.id)} className={MENU_ITEM_CLASS}>
          <CheckSquare size={14} className="text-zinc-400" />
          Select
        </button>
      )}

      {isOwner && (
        <>
          <div className="h-px bg-white/[0.06] my-1" />
          <button
            onClick={() => onDelete(post.id)}
            className="w-full flex cursor-pointer items-center gap-2.5 px-3.5 py-2 text-[13px] text-red-400 hover:bg-red-500/[0.08] transition-colors"
          >
            <Trash2 size={14} />
            Delete
          </button>
        </>
      )}
    </div>
  );
});

interface PostRowsProps {
  scrollRoot: React.RefObject<HTMLDivElement | null>;
  rows: Row[];
  store: SelectionStore;
  isOwner: boolean;
  myUid: string;
  channelId: string;
  channelName: string;
  pinnedIds: Set<string>;
  editingPostId: string | null;
  pickerOpenId: string | null;
  reactionPickerOpenId: string | null;
  freshIds: Set<string>;
  onObserve: (el: HTMLElement | null, postId: string) => void;
  onContextMenu: (e: React.MouseEvent, postId: string) => void;
  onStartEdit: (postId: string) => void;
  onSaveEdit: (postId: string, text: string) => Promise<void>;
  onCancelEdit: () => void;
  onDelete: (postId: string) => void;
  onOpenLightbox: (url: string) => void;
  onReact: (postId: string, token: string) => void;
  onOpenComments: (postId: string) => void;
  onTogglePicker: (postId: string) => void;
  onToggleCustomPicker: (postId: string) => void;
  onMediaLoad: () => void;
}

const PostRows = memo(function PostRows({
  scrollRoot,
  rows,
  store,
  isOwner,
  myUid,
  channelId,
  channelName,
  pinnedIds,
  editingPostId,
  pickerOpenId,
  reactionPickerOpenId,
  freshIds,
  onObserve,
  onContextMenu,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onOpenLightbox,
  onReact,
  onOpenComments,
  onTogglePicker,
  onToggleCustomPicker,
  onMediaLoad,
}: PostRowsProps) {
  const observeViewport = useTimelineRowViewport(scrollRoot);
  return (
    <>
      {rows.map((row) => {
        if (row.type === "date") {
          return (
            <div key={row.key} className="self-center pt-1">
              <span className="px-3.5 py-1 rounded-full text-[11px] font-semibold tracking-wide text-[#b9a8ff] bg-[#12111f]/80 border border-[#7c5cff]/20 shadow-sm shadow-black/30">
                {row.label}
              </span>
            </div>
          );
        }
        const p = row.post;

        return (
          <TimelineRowViewport
            key={p.id}
            id={`channel-post-${p.id}`}
            observe={observeViewport}
            keepRendered={editingPostId === p.id || pickerOpenId === p.id || reactionPickerOpenId === p.id}
          >
            <SelectableShell store={store} id={p.id} selectable={isOwner} inset>
              {p.type === "poll" && p.poll ? (
                <PollPostRow
                  post={p}
                  myUid={myUid}
                  channelId={channelId}
                  onObserve={onObserve}
                  onContextMenu={onContextMenu}
                />
              ) : (
                <ChannelPostCard
                  post={p}
                  channelName={channelName}
                  myUid={myUid}
                  isOwner={isOwner}
                  isPinned={pinnedIds.has(p.id)}
                  isEditing={editingPostId === p.id}
                  isPickerOpen={pickerOpenId === p.id}
                  isCustomPickerOpen={reactionPickerOpenId === p.id}
                  priority={row.priority}
                  animate={freshIds.has(p.id)}
                  onObserve={onObserve}
                  onContextMenu={onContextMenu}
                  onStartEdit={onStartEdit}
                  onSaveEdit={onSaveEdit}
                  onCancelEdit={onCancelEdit}
                  onDelete={onDelete}
                  onOpenLightbox={onOpenLightbox}
                  onReact={onReact}
                  onOpenComments={onOpenComments}
                  onTogglePicker={onTogglePicker}
                  onToggleCustomPicker={onToggleCustomPicker}
                  onMediaLoad={onMediaLoad}
                />
              )}
            </SelectableShell>
          </TimelineRowViewport>
        );
      })}
    </>
  );
});

export default function ChannelWindow({
  channelId,
  myUid,
  isFeedVisible = true,
}: {
  channelId: string;
  myUid: string;
  isFeedVisible?: boolean;
}) {
  const openPostComments = useChannelStore((s) => s.openPostComments);
  const isWindowVisible = useWindowVisibilityStore((s) => s.isVisible) && isFeedVisible;
  const isLightTheme = useThemeStore((s) => s.mode === "light");
  const channelHeaderStyle = {
    background: isLightTheme
      ? "rgba(255, 255, 255, 0.92)"
      : "rgba(13, 11, 23, 0.90)",
    borderColor: isLightTheme
      ? "rgba(15, 23, 42, 0.10)"
      : "rgba(255, 255, 255, 0.06)",
  };

  const [channel, setChannel] = useState<Channel | null>(() => getChannelPreviewSummary(myUid, channelId) ?? null);
  const [posts, setPosts] = useState<ChannelPost[]>(() => channel ? channelPreview.get(myUid, channelId) ?? EMPTY_POSTS : EMPTY_POSTS);
  const [postsChannelId, setPostsChannelId] = useState<string | null>(null);
  const isLiveFeedVisible = isWindowVisible && postsChannelId === channelId;
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [isLoadingOlderPosts, setIsLoadingOlderPosts] = useState(false);
  const [isSub, setIsSub] = useState(false);
  const [subscriptionChannelId, setSubscriptionChannelId] = useState<
    string | null
  >(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [pickerOpenId, setPickerOpenId] = useState<string | null>(null);
  const [reactionPickerOpenId, setReactionPickerOpenId] = useState<
    string | null
  >(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [postDeleteFailed, setPostDeleteFailed] = useState(false);
  const [bulkDeleteIds, setBulkDeleteIds] = useState<string[] | null>(null);
  const [deleteChannelConfirm, setDeleteChannelConfirm] = useState(false);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [postMenu, setPostMenu] = useState<{
    postId: string;
    x: number;
    y: number;
  } | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [forwardData, setForwardData] = useState<ChannelPost | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [showScrollButton, setShowScrollButton] = useState(false);

  const { store, selectionMode } = useMessageSelection();

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const knownPostIdsRef = useRef<Set<string>>(new Set());
  const hasReceivedPostsSnapshotRef = useRef(false);
  const scrollIntentRef = useRef<"initial" | "follow" | "force" | null>(posts.length ? "initial" : null);
  const viewObserverRef = useRef<IntersectionObserver | null>(null);
  const postElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const viewTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const viewedIdsRef = useRef<Set<string>>(new Set());
  const channelIdRef = useRef(channelId);
  const myUidRef = useRef(myUid);
  const visibleRef = useRef(isLiveFeedVisible);
  const olderRequestRef = useRef<symbol | null>(null);
  const loadOlderRef = useRef<() => Promise<void>>(async () => { });
  const postsRef = useRef<ChannelPost[]>(EMPTY_POSTS);
  const reachedStartRef = useRef(false);
  const preserveScrollRef = useRef<TimelineAnchor | null>(null);

  useLayoutEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  useLayoutEffect(() => {
    channelIdRef.current = channelId;
    myUidRef.current = myUid;
  }, [channelId, myUid]);

  useLayoutEffect(() => {
    visibleRef.current = isLiveFeedVisible;
  }, [isLiveFeedVisible]);

  const isOwner = channel?.ownerId === myUid;
  const channelOutbox = useChannelOutbox((state) => state.messages);
  const queuedPosts = useMemo(() => isOwner
    ? channelOutbox.filter((post) => post.channelId === channelId && post.senderId === myUid)
    : [], [channelId, channelOutbox, isOwner, myUid]);
  const publishedIds = useMemo(() => new Set(queuedPosts.length ? posts.map((post) => post.id) : []), [posts, queuedPosts.length]);
  const pendingPosts = useMemo(() => queuedPosts.filter((post) => !publishedIds.has(post.id)), [publishedIds, queuedPosts]);
  const previousPendingCount = useRef(0);

  useEffect(() => observeChannelOutboxFeed(channelId, myUid), [channelId, myUid]);

  useEffect(() => {
    if (postsChannelId !== channelId || !publishedIds.size) return;
    useChannelOutbox.getState().confirm((post) =>
      post.channelId === channelId && post.senderId === myUid && publishedIds.has(post.id));
  }, [channelId, myUid, postsChannelId, publishedIds]);

  useLayoutEffect(() => {
    isNearBottomRef.current = true;
    knownPostIdsRef.current = new Set();
    hasReceivedPostsSnapshotRef.current = false;
    setFreshIds(new Set());
    setEditingPostId(null);
    setPickerOpenId(null);
    setReactionPickerOpenId(null);
    setPostMenu(null);
    setReportTarget(null);
    setPollModalOpen(false);
    setShowScrollButton(false);
    setBulkDeleteIds(null);
    setHasMorePosts(false);
    setIsLoadingOlderPosts(false);
    olderRequestRef.current = null;
    reachedStartRef.current = false;
    preserveScrollRef.current = null;
    store.clear();
  }, [channelId, store]);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < NEAR_BOTTOM_THRESHOLD;
    if (isNearBottomRef.current === nearBottom) return;
    isNearBottomRef.current = nearBottom;
    setShowScrollButton(!nearBottom);
  }, []);

  useLayoutEffect(() => {
    const intent = scrollIntentRef.current;
    const el = scrollContainerRef.current;
    const addedPendingPost = pendingPosts.length > previousPendingCount.current;
    previousPendingCount.current = pendingPosts.length;
    if ((!intent && !addedPendingPost) || !el || !isFeedVisible) return;
    if (intent === "initial" || intent === "force" || isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      isNearBottomRef.current = true;
      setShowScrollButton(false);
    }
    scrollIntentRef.current = null;
  }, [channelId, channel?.id, posts, pendingPosts.length, isFeedVisible]);

  useEffect(() => {
    viewedIdsRef.current = new Set();
    viewTimersRef.current.forEach(clearTimeout);
    viewTimersRef.current.clear();

    const observedChannelId = channelId;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const postId = entry.target.getAttribute("data-post-id");
          if (!postId) continue;

          if (entry.isIntersecting) {
            if (viewedIdsRef.current.has(postId)) continue;
            if (viewTimersRef.current.has(postId)) continue;

            const timer = setTimeout(() => {
              viewTimersRef.current.delete(postId);
              if (viewedIdsRef.current.has(postId)) return;
              if (!visibleRef.current) return;
              viewedIdsRef.current.add(postId);

              const uid = myUidRef.current;
              if (!uid || channelIdRef.current !== observedChannelId) return;
              markPostViewed(observedChannelId, postId, uid).catch((err) =>
                console.error("View tracking failed:", err)
              );
            }, VIEW_DWELL_MS);
            viewTimersRef.current.set(postId, timer);
          } else {
            const timer = viewTimersRef.current.get(postId);
            if (timer) {
              clearTimeout(timer);
              viewTimersRef.current.delete(postId);
            }
          }
        }
      },
      { threshold: 0.6 }
    );

    viewObserverRef.current = observer;
    postElsRef.current.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
      viewTimersRef.current.forEach(clearTimeout);
      viewTimersRef.current.clear();
    };
  }, [channelId]);

  useEffect(() => {
    if (!isLiveFeedVisible) return;
    const observer = viewObserverRef.current;
    if (!observer) return;
    postElsRef.current.forEach((el) => {
      observer.unobserve(el);
      observer.observe(el);
    });
  }, [isLiveFeedVisible]);

  const observePost = useCallback((el: HTMLElement | null, postId: string) => {
    const prev = postElsRef.current.get(postId);
    if (!el) {
      if (prev) {
        viewObserverRef.current?.unobserve(prev);
        postElsRef.current.delete(postId);
      }
      return;
    }
    el.setAttribute("data-post-id", postId);
    postElsRef.current.set(postId, el);
    viewObserverRef.current?.observe(el);
  }, []);

  useEffect(() => {
    const unsub = subscribeToChannelDoc(channelId, (nextChannel) => {
      if (channelIdRef.current !== channelId || auth.currentUser?.uid !== myUid) return;
      rememberChannelPreviewSummary(myUid, channelId, nextChannel);
      setChannel(nextChannel);
    });
    return () => unsub();
  }, [channelId, myUid]);

  useEffect(() => {
    const unsub = subscribeToChannelPosts(channelId, (p, hasMore, hasPendingWrites) => {
      if (channelIdRef.current !== channelId || auth.currentUser?.uid !== myUid) return;
      setHasMorePosts(hasMore && !reachedStartRef.current);

      const prevIds = knownPostIdsRef.current;
      const nextIds = new Set(p.map((post) => post.id));
      const added = [...nextIds].filter((id) => !prevIds.has(id));
      const isInitialSnapshot = !hasReceivedPostsSnapshotRef.current;
      knownPostIdsRef.current = nextIds;
      hasReceivedPostsSnapshotRef.current = true;

      if (isInitialSnapshot) {
        scrollIntentRef.current = isNearBottomRef.current ? "initial" : null;
      } else {
        if (added.length && isNearBottomRef.current) {
          scrollIntentRef.current = "follow";
        }
        if (added.length) {
          setFreshIds((prev) => {
            const next = new Set([...prev, ...added]);
            while (next.size > MAX_FRESH_IDS) next.delete(next.values().next().value!);
            return next;
          });
        }
      }

      const latestPosts = p.slice().reverse();
      if (!hasPendingWrites) channelPreview.remember(myUid, channelId, latestPosts);
      setPosts((previous) => mergeLiveTimeline(
        isInitialSnapshot ? EMPTY_POSTS : previous, latestPosts, prevIds, hasMore
      ));
      setPostsChannelId(channelId);
    }, (error) => {
      if (channelIdRef.current !== channelId || auth.currentUser?.uid !== myUid ||
        !("code" in error) || error.code !== "permission-denied") return;
      channelPreview.remember(myUid, channelId, []);
      setPosts(EMPTY_POSTS);
      setPostsChannelId(null);
      setHasMorePosts(false);
    });
    return () => unsub();
  }, [channelId, myUid]);

  const loadOlderPosts = useCallback(async () => {
    if (!channelId || olderRequestRef.current || !hasMorePosts || !isFeedVisible) return;
    const oldestPost = postsRef.current[0];
    if (!oldestPost) return;

    const request = Symbol();
    olderRequestRef.current = request;
    setIsLoadingOlderPosts(true);

    try {
      const { posts: older, hasMore } = await loadOlderChannelPosts(channelId, oldestPost);
      if (olderRequestRef.current !== request || channelIdRef.current !== channelId) return;
      if (!hasMore) reachedStartRef.current = true;
      setHasMorePosts(hasMore);
      if (older.length) {
        const anchorPost = postsRef.current[0];
        preserveScrollRef.current = captureTimelineAnchor(
          scrollContainerRef.current,
          anchorPost ? document.getElementById(`channel-post-${anchorPost.id}`) : null
        );
        setPosts((previous) => prependTimelinePage(previous, older));
      }
    } catch (error) {
      console.error("Load older channel posts failed:", error);
    } finally {
      if (olderRequestRef.current === request) {
        olderRequestRef.current = null;
        setIsLoadingOlderPosts(false);
      }
    }
  }, [channelId, hasMorePosts, isFeedVisible]);

  useLayoutEffect(() => {
    loadOlderRef.current = loadOlderPosts;
  }, [loadOlderPosts]);

  useEffect(() => {
    const root = scrollContainerRef.current;
    const target = topSentinelRef.current;
    if (!root || !target || !hasMorePosts || !isFeedVisible) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void loadOlderRef.current();
      },
      { root, rootMargin: "200px 0px 0px 0px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [channelId, hasMorePosts, posts.length, isFeedVisible]);

  useLayoutEffect(() => {
    restoreTimelineAnchor(scrollContainerRef.current, preserveScrollRef.current);
    preserveScrollRef.current = null;
  }, [posts, isLoadingOlderPosts]);

  useEffect(() => {
    let cancelled = false;
    checkIsSubscribed(channelId, myUid)
      .then((subscribed) => {
        if (!cancelled && channelIdRef.current === channelId) {
          setIsSub(subscribed);
          setSubscriptionChannelId(channelId);
        }
      })
      .catch(() => {
        if (!cancelled && channelIdRef.current === channelId) {
          setIsSub(false);
          setSubscriptionChannelId(channelId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [channelId, myUid]);

  useConversationUnread(
    "channel", channelId, myUid, isWindowVisible,
    postsChannelId === channelId ? posts.at(-1) : null,
    channel?.id === channelId ? channel.unreadCounts?.[myUid] ?? 0 : 0,
  );

  useEffect(() => {
    if (!pickerOpenId && !reactionPickerOpenId) return;
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(".reaction-picker-wrapper")) {
        setPickerOpenId(null);
        setReactionPickerOpenId(null);
      }
    };
    window.addEventListener("click", handleClick);
    return () => window.removeEventListener("click", handleClick);
  }, [pickerOpenId, reactionPickerOpenId]);

  const rawPins = useMemo<ChannelPinnedItem[]>(() => {
    if (!channel || channel.id !== channelId) return EMPTY_PINS;
    if (channel.pins && channel.pins.length) return channel.pins;
    if (channel.pinnedPostId) return [{ id: channel.pinnedPostId, text: "" }];
    return EMPTY_PINS;
  }, [channel, channelId]);

  const displayPosts = posts;
  const isChannelReady = channel?.id === channelId;

  useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root || !isWindowVisible || !isChannelReady || !displayPosts.length) return;

    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        preloadImage(target.getAttribute("src"));
        observer.unobserve(target);
      }
    }, { root, rootMargin: "1600px 0px" });

    root.querySelectorAll("img[data-channel-photo-preview]").forEach((image) => {
      observer.observe(image);
    });
    return () => observer.disconnect();
  }, [displayPosts, isChannelReady, isWindowVisible]);

  const selectableIds = useMemo(
    () => (isOwner ? displayPosts.map((p) => p.id) : []),
    [isOwner, displayPosts]
  );

  useEffect(() => {
    if (store.size() === 0) return;
    store.retain(new Set(selectableIds));
  }, [store, selectableIds]);

  const pinnedMessages = useMemo<ChannelPinnedItem[]>(() => {
    if (!rawPins.length) return EMPTY_PINS;
    const byId = new Map(displayPosts.map((p) => [p.id, p]));
    return rawPins.map((p) => {
      if (p.text) return p;
      const post = byId.get(p.id);
      return { id: p.id, text: post ? buildPinPreview(post) : "📷 Photo" };
    });
  }, [rawPins, displayPosts]);

  const pinnedIds = useMemo(
    () => new Set(rawPins.map((p) => p.id)),
    [rawPins]
  );

  const handleReact = useCallback(
    (postId: string, token: string) => {
      setPickerOpenId(null);
      setReactionPickerOpenId(null);
      const known = postsRef.current.find((p) => p.id === postId)?.reactions;
      Promise.resolve(
        togglePostReaction(channelId, postId, token, myUid, known)
      ).catch((err) => console.error("Reaction failed:", err));
    },
    [channelId, myUid]
  );

  const togglePicker = useCallback((postId: string) => {
    setPickerOpenId((prev) => (prev === postId ? null : postId));
    setReactionPickerOpenId(null);
  }, []);

  const toggleCustomPicker = useCallback((postId: string) => {
    setReactionPickerOpenId((prev) => (prev === postId ? null : postId));
  }, []);

  const openPostMenu = useCallback((e: React.MouseEvent, postId: string) => {
    e.preventDefault();
    setPostMenu({ postId, x: e.clientX, y: e.clientY });
  }, []);

  const closePostMenu = useCallback(() => setPostMenu(null), []);

  const startEdit = useCallback((postId: string) => {
    setEditingPostId(postId);
    setPostMenu(null);
  }, []);

  const cancelEdit = useCallback(() => setEditingPostId(null), []);

  const saveEdit = useCallback(
    async (postId: string, text: string) => {
      try {
        await updateChannelPostText(channelId, postId, text);
      } catch (err) {
        console.error("Edit failed:", err);
      } finally {
        setEditingPostId(null);
      }
    },
    [channelId]
  );

  const requestDelete = useCallback(
    (postId: string) => setDeleteConfirmId(postId),
    []
  );
  const openLightbox = useCallback((url: string) => setLightboxUrl(url), []);
  const openComments = useCallback(
    (postId: string) => openPostComments(postId),
    [openPostComments]
  );

  const handleMediaLoad = useCallback(() => {
    const el = scrollContainerRef.current;
    if (isFeedVisible && el && isNearBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [isFeedVisible]);

  const handlePost = useCallback(
    async (text: string, file: File | null) => {
      scrollIntentRef.current = "force";
      try {
        await enqueueChannelPost(channelId, myUid, text, file);
      } catch (err) {
        console.error("Post failed:", err);
        scrollIntentRef.current = null;
        throw err;
      }
    },
    [channelId, myUid]
  );

  const handleCreatePoll = useCallback(
    async (
      question: string,
      options: string[],
      multiple: boolean,
      correctIndex: number | null = null
    ) => {
      try {
        scrollIntentRef.current = "force";
        await createChannelPoll(
          channelId,
          myUid,
          question,
          options,
          multiple,
          correctIndex
        );
      } catch (err) {
        console.error("Poll failed:", err);
        scrollIntentRef.current = null;
        throw err;
      }
    },
    [channelId, myUid]
  );

  async function toggleSub() {
    const wasSub = subscriptionChannelId === channelId && isSub;
    setIsSub(!wasSub);
    setSubscriptionChannelId(channelId);
    try {
      if (wasSub) await unsubscribeFromChannel(channelId, myUid);
      else await subscribeToChannel(channelId, myUid);
    } catch (err) {
      console.error("Subscription change failed:", err);
      setIsSub(wasSub);
    }
  }

  const togglePin = useCallback(
    async (post: ChannelPost) => {
      setPostMenu(null);
      try {
        if (pinnedIds.has(post.id)) {
          await removePinnedPost(channelId, post.id);
        } else {
          await addPinnedPost(channelId, post.id, buildPinPreview(post));
        }
      } catch (err) {
        console.error("Pin failed:", err);
      }
    },
    [channelId, pinnedIds]
  );

  const handleUnpin = useCallback(
    async (postId: string) => {
      try {
        await removePinnedPost(channelId, postId);
      } catch (err) {
        console.error("Unpin failed:", err);
      }
    },
    [channelId]
  );

  const menuForward = useCallback((post: ChannelPost) => {
    setForwardData(post);
    setPostMenu(null);
  }, []);

  const menuSelect = useCallback(
    (postId: string) => {
      store.start(postId);
      setPostMenu(null);
    },
    [store]
  );

  const menuDelete = useCallback((postId: string) => {
    setDeleteConfirmId(postId);
    setPostMenu(null);
  }, []);

  async function confirmDelete() {
    if (!channelId || !deleteConfirmId) return;
    const id = deleteConfirmId;
    setDeleteConfirmId(null);
    setPostDeleteFailed(false);
    const el = postElsRef.current.get(id);
    try {
      if (el?.getClientRects().length) {
        await disintegrate(el).catch((err) => console.error("Delete animation failed:", err));
      }
      await deleteChannelPost(channelId, id);
      if (channelIdRef.current === channelId) {
        setPosts((previous) => previous.filter((post) => post.id !== id));
      }
    } catch (err) {
      console.error("Delete failed:", err);
      if (el) el.style.visibility = "";
      setPostDeleteFailed(true);
    }
  }

  function openBulkDelete() {
    const ids = selectableIds.filter((id) => store.has(id));
    if (ids.length) setBulkDeleteIds(ids);
  }

  async function confirmBulkDelete() {
    const ids = bulkDeleteIds;
    setBulkDeleteIds(null);
    if (!channelId || !ids || !ids.length) return;
    store.clear();

    const rootRect = scrollContainerRef.current?.getBoundingClientRect();
    let animatedCount = 0;
    const items = ids.map((id) => {
      const el = postElsRef.current.get(id);
      let animate = false;
      if (el && rootRect && animatedCount < MAX_ANIMATED_DELETES) {
        const rect = el.getBoundingClientRect();
        if (rect.bottom > rootRect.top && rect.top < rootRect.bottom) {
          animate = true;
          animatedCount++;
        }
      }
      if (el && !animate) el.style.visibility = "hidden";
      return { id, el, animate };
    });

    const animatedItems = items.filter((item) => item.animate);
    if (animatedItems.length) {
      await Promise.all(
        animatedItems.map(async (item) => {
          try {
            await disintegrate(item.el as HTMLElement);
          } catch {
            if (item.el) item.el.style.visibility = "";
          }
        })
      );
    }

    try {
      await deleteChannelPosts(channelId, ids);
      if (channelIdRef.current === channelId) {
        const deletedIds = new Set(ids);
        setPosts((previous) => previous.filter((post) => !deletedIds.has(post.id)));
      }
    } catch (err) {
      console.error("Bulk delete failed:", err);
      items.forEach((item) => {
        if (item.el) item.el.style.visibility = "";
      });
    }
  }

  async function confirmDeleteChannel() {
    if (!channelId) return;
    try {
      await deleteChannel(channelId);
      useChannelStore.getState().setActiveChannel(null);
    } catch (err) {
      console.error("Delete channel failed:", err);
    }
    setDeleteChannelConfirm(false);
  }

  const scrollToPost = useCallback((postId: string) => {
    const el = document.getElementById(`channel-post-${postId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("channel-post-highlight");
    void el.offsetWidth;
    el.classList.add("channel-post-highlight");
    setTimeout(() => el.classList.remove("channel-post-highlight"), 1500);
  }, []);

  const goToGalleryMessage = useGalleryMessageJump({
    scope: channelId,
    idPrefix: "channel-post-",
    rootRef: scrollContainerRef,
    timelineRef: postsRef,
    loadingRef: olderRequestRef,
    loadOlderRef,
    reveal: scrollToPost,
  });
  const remind = useReminderMenu("channel", channelId);
  useReminderJump("channel", channelId, !!channel && isFeedVisible && postsChannelId === channelId, goToGalleryMessage);
  useSearchMessageJump("channel", channelId, !!channel && isFeedVisible && postsChannelId === channelId, goToGalleryMessage);

  function buildForwardPayload(post: ChannelPost) {
    return {
      text: post.text || "",
      imageUrl: post.imageUrl,
      senderId: post.authorId,
      senderName: channel?.ownerUsername || "Channel author",
      channelId,
      sourceName: channel?.name || "Channel",
      postId: post.id,
      forwardedFrom: post.forwardedFrom || null,
    };
  }

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const priorityFrom = displayPosts.length - PRIORITY_TAIL;
    let prevDay = "";
    displayPosts.forEach((p, i) => {
      const d = toDate(p.createdAt);
      const dk = dayKey(d);
      if (dk !== prevDay) {
        out.push({ type: "date", key: `date-${dk}`, label: formatDayLabel(d) });
        prevDay = dk;
      }
      out.push({ type: "post", post: p, priority: i >= priorityFrom });
    });
    return out;
  }, [displayPosts]);

  const searchablePosts = useMemo(
    () =>
      displayPosts.map((p) =>
        p.type === "poll" && p.poll ? { ...p, text: p.poll.question } : p
      ),
    [displayPosts]
  );

  const pinBanner = usePinnedBanner(pinnedMessages, scrollToPost, channelId);

  const {
    searchOpen,
    searchQuery,
    setSearchQuery,
    openSearch,
    closeSearch,
    matchCount,
    activeIndex,
    searching,
    goOlder,
    goNewer,
    historySearch,
  } = useMessageSearch({
    messages: searchablePosts,
    hasMore: hasMorePosts,
    isLoadingOlderRef: olderRequestRef,
    loadOlderRef,
    scrollToMessage: scrollToPost,
    idPrefix: "channel-post-",
    resetKey: channelId,
    enabled: !!channelId,
    renderToken: rows,
  });

  useEffect(() => {
    if (searchOpen) setMenuOpen(false);
  }, [searchOpen]);

  function handleOpenSearch() {
    setMenuOpen(false);
    openSearch();
  }

  if (!channel || channel.id !== channelId) {
    return (
      <div
        className="relative flex flex-col w-full h-full overflow-hidden"
        style={{ background: "var(--color-chat-bg)" }}
      >
        <div
          className="flex-none flex items-center gap-3 h-14 px-5 border-b"
          style={channelHeaderStyle}
        >
          <div className="w-9 h-9 rounded-full bg-white/[0.06] animate-pulse" />
          <div className="flex flex-col gap-1.5">
            <div className="h-3 w-28 rounded bg-white/[0.06] animate-pulse" />
            <div className="h-2.5 w-16 rounded bg-white/[0.04] animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  const menuPost = postMenu
    ? displayPosts.find((p) => p.id === postMenu.postId)
    : undefined;
  const subscriptionKnown = subscriptionChannelId === channelId;
  const isSubscribed = subscriptionKnown && isSub;

  return (
    <div
      className="relative flex flex-col w-full h-full overflow-hidden"
      style={{ background: "var(--color-chat-bg)", color: "var(--color-text)" }}
    >
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute -top-32 -left-20 w-[420px] h-[420px] rounded-full bg-[#5b3df0]/10 blur-[120px]" />
        <div className="absolute -bottom-40 -right-16 w-[380px] h-[380px] rounded-full bg-[#2b1f78]/12 blur-[120px]" />
      </div>

      {selectionMode ? (
        <div
          className="relative z-30 flex-none flex flex-col border-b"
          style={channelHeaderStyle}
        >
          <SelectionBar
            store={store}
            total={selectableIds.length}
            onCancel={store.clear}
            onSelectAll={() => store.selectMany(selectableIds)}
            onDelete={openBulkDelete}
          />
        </div>
      ) : searchOpen ? (
        <div
          className="relative z-30 flex-none flex flex-col border-b"
          style={channelHeaderStyle}
        >
          <GroupSearchBar
            query={searchQuery}
            onQueryChange={setSearchQuery}
            total={matchCount}
            activeIndex={activeIndex}
            historySearch={historySearch}
            isLight={isLightTheme}
            loading={searching}
            onPrev={goOlder}
            onNext={goNewer}
            onClose={closeSearch}
          />
        </div>
      ) : (
        <div
          className="relative z-30 flex-none flex items-center justify-between h-14 px-5 border-b"
          style={channelHeaderStyle}
        >
          <div
            onClick={() => setInfoModalOpen(true)}
            className="flex items-center gap-3 min-w-0 cursor-pointer rounded-lg -mx-2 px-2 py-1 hover:bg-white/[0.04] transition-colors"
          >
            <div className="shrink-0 w-9 h-9 rounded-full overflow-hidden flex items-center justify-center text-sm font-semibold text-white bg-gradient-to-br from-[#7c5cff] to-[#4028b0]">
              {channel.avatarUrl ? (
                <img
                  src={channel.avatarUrl}
                  alt={channel.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                channel.name.charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <div
                className="flex items-center gap-1.5 text-sm font-semibold truncate"
                style={{ color: isLightTheme ? "#0f172a" : "#ffffff" }}
              >
                {channel.name}
                <Megaphone size={12} className="text-[#a893ff] shrink-0" />
              </div>
              <div
                className="text-[11px]"
                style={{ color: isLightTheme ? "#64748b" : undefined }}
              >
                {channel.subscriberCount} subscribers
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isOwner && subscriptionKnown && (
              <button
                onClick={toggleSub}
                className={`px-3.5 py-1.5 rounded-lg text-[12px] font-medium transition-colors cursor-pointer ${isSubscribed
                    ? "bg-white/[0.05] text-zinc-400 border border-white/[0.08] hover:border-red-400/30 hover:text-red-400"
                    : "bg-[#7c5cff]/15 text-[#a893ff] border border-[#7c5cff]/30 hover:bg-[#7c5cff]/25"
                  }`}
              >
                {isSubscribed ? "Unsubscribe" : "Subscribe"}
              </button>
            )}

            <button
              onClick={handleOpenSearch}
              title="Search posts"
              aria-label="Search posts"
              className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:bg-white/[0.06] transition-colors cursor-pointer"
              style={{ color: isLightTheme ? "#64748b" : undefined }}
            >
              <Search size={16} />
            </button>

            {isOwner && (
              <div className="relative">
                <button
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="Channel menu"
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:bg-white/[0.06] transition-colors cursor-pointer"
                  style={{ color: isLightTheme ? "#64748b" : undefined }}
                >
                  <MoreVertical size={16} />
                </button>
                {menuOpen && (
                  <div className="absolute right-0 top-10 w-44 rounded-xl bg-[#0d0b17] border border-white/[0.08] shadow-xl shadow-black/40 overflow-hidden z-50">
                    <button
                      onClick={handleOpenSearch}
                      className="w-full flex cursor-pointer items-center gap-2.5 px-4 py-2.5 text-sm text-zinc-200 hover:bg-white/[0.05] transition-colors"
                    >
                      <Search size={14} className="text-zinc-400" />
                      Search posts
                    </button>
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        setPollModalOpen(true);
                      }}
                      className="w-full flex cursor-pointer items-center gap-2.5 px-4 py-2.5 text-sm text-zinc-200 hover:bg-white/[0.05] transition-colors"
                    >
                      <ListChecks size={14} className="text-zinc-400" />
                      Create poll
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <PinnedBanner
        banner={pinBanner}
        noun="post"
        placement="inline"
        canUnpin={isOwner}
        onUnpin={handleUnpin}
      />

      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="chat-scroll relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 py-4"
      >
          <div ref={topSentinelRef} className="h-px" aria-hidden />
          {isLoadingOlderPosts && (
            <div className="py-2 text-center text-xs text-zinc-500">
              Loading earlier posts…
            </div>
          )}
        <div className="flex flex-col gap-3">
          <PostRows
            key={channelId}
            scrollRoot={scrollContainerRef}
            rows={rows}
            store={store}
            isOwner={isOwner}
            myUid={myUid}
            channelId={channelId}
            channelName={channel.name}
            pinnedIds={pinnedIds}
            editingPostId={editingPostId}
            pickerOpenId={pickerOpenId}
            reactionPickerOpenId={reactionPickerOpenId}
            freshIds={freshIds}
            onObserve={observePost}
            onContextMenu={openPostMenu}
            onStartEdit={startEdit}
            onSaveEdit={saveEdit}
            onCancelEdit={cancelEdit}
            onDelete={requestDelete}
            onOpenLightbox={openLightbox}
            onReact={handleReact}
            onOpenComments={openComments}
            onTogglePicker={togglePicker}
            onToggleCustomPicker={toggleCustomPicker}
            onMediaLoad={handleMediaLoad}
          />

          {pendingPosts.map((post) => <PendingChannelPost key={post.id} post={post} channelName={channel.name} />)}

          {displayPosts.length === 0 && pendingPosts.length === 0 && (
            <div className="text-center text-zinc-600 text-sm py-10">
              No posts yet
            </div>
          )}
        </div>

        {showScrollButton && (
          <button
            onClick={() => {
              const el = scrollContainerRef.current;
              if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
              isNearBottomRef.current = true;
              setShowScrollButton(false);
            }}
            title="Scroll to bottom"
            aria-label="Scroll to bottom"
            className="sticky float-right z-20 bottom-2 w-10 h-10 flex items-center justify-center rounded-full bg-[#12111f] border border-white/[0.10] shadow-lg shadow-black/40 text-[#a893ff] hover:bg-[#1b1633] hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronDown size={18} />
          </button>
        )}
      </div>

      {reportTarget?.conversationId === channelId && (
        <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} />
      )}
      {postMenu && menuPost && (
        <PostContextMenu
          key={`${postMenu.postId}:${postMenu.x}:${postMenu.y}`}
          channelId={channelId}
          post={menuPost}
          x={postMenu.x}
          y={postMenu.y}
          isOwner={isOwner}
          isPinned={pinnedIds.has(menuPost.id)}
          onClose={closePostMenu}
          onEdit={startEdit}
          onTogglePin={togglePin}
          onForward={menuForward}
          onSelect={menuSelect}
          onDelete={menuDelete}
          onReport={menuPost.authorId !== myUid ? () => {
            setReportTarget({ kind: "channel", conversationId: channelId, contentId: menuPost.id });
            closePostMenu();
          } : undefined}
          onRemind={remind ? () => {
            remind(menuPost.id);
            closePostMenu();
          } : undefined}
        />
      )}

      {isOwner && (
        <ChannelComposer
          key={channelId}
          channelId={channelId}
          myUid={myUid}
          onPost={handlePost}
        />
      )}

      {isOwner && (
        <CreatePollModal
          open={pollModalOpen}
          onClose={() => setPollModalOpen(false)}
          onCreate={handleCreatePoll}
        />
      )}

      {infoModalOpen && (
        <ChannelInfoModal
          channel={channel}
          isOwner={isOwner}
          isSub={isSubscribed}
          onClose={() => setInfoModalOpen(false)}
          onGoToMessage={goToGalleryMessage}
          onToggleSub={() => {
            toggleSub();
            setInfoModalOpen(false);
          }}
          onRequestDelete={() => {
            setInfoModalOpen(false);
            setDeleteChannelConfirm(true);
          }}
        />
      )}

      {lightboxUrl && (
        <ImageLightbox url={lightboxUrl} onClose={() => setLightboxUrl(null)} />
      )}

      {postDeleteFailed && (
        <p role="alert" className="relative z-10 px-4 py-2 text-sm text-red-400">
          Could not delete the post. Try again.
        </p>
      )}

      {deleteConfirmId && (
        <ConfirmDialog
          icon={<Trash2 size={18} className="text-red-400" />}
          title="Delete post?"
          description="This action cannot be undone. The post will be permanently removed for everyone."
          onCancel={() => setDeleteConfirmId(null)}
          onConfirm={confirmDelete}
        />
      )}

      {bulkDeleteIds && (
        <ConfirmDialog
          icon={<Trash2 size={18} className="text-red-400" />}
          title={`Delete ${bulkDeleteIds.length} ${bulkDeleteIds.length === 1 ? "post" : "posts"}?`}
          description="This action cannot be undone. The selected posts will be permanently removed for everyone."
          onCancel={() => setBulkDeleteIds(null)}
          onConfirm={confirmBulkDelete}
        />
      )}

      {deleteChannelConfirm && (
        <ConfirmDialog
          icon={<Trash2 size={18} className="text-red-400" />}
          title="Delete channel?"
          description="This will permanently delete the channel and all its posts. This action cannot be undone."
          onCancel={() => setDeleteChannelConfirm(false)}
          onConfirm={confirmDeleteChannel}
        />
      )}

      {forwardData && (
        <ForwardPicker
          myUid={myUid}
          onClose={() => setForwardData(null)}
          onSelectChat={async (targetChatId) => {
            await forwardMessageToChat(
              targetChatId,
              myUid,
              buildForwardPayload(forwardData)
            );
            setForwardData(null);
          }}
          onSelectGroup={async (targetGroupId) => {
            await forwardMessageToGroup(
              targetGroupId,
              myUid,
              buildForwardPayload(forwardData)
            );
            setForwardData(null);
          }}
          onSelectChannel={async (targetChannelId) => {
            await forwardMessageToChannel(
              targetChannelId,
              myUid,
              buildForwardPayload(forwardData)
            );
            setForwardData(null);
          }}
        />
      )}
    </div>
  );
}
