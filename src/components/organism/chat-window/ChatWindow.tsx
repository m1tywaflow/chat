// "use client";

// import {
//   useCallback,
//   useEffect,
//   useLayoutEffect,
//   useMemo,
//   useRef,
//   useState,
// } from "react";
// import dynamic from "next/dynamic";
// import { createPortal } from "react-dom";
// import { formatLastSeen, isOnline } from "@/lib/formatLastSeen";
// import { useChatStore } from "@/store/chat-store";
// import {
//   subscribeToMessages,
//   loadOlderMessages,
//   sendMessage,
//   sendVoiceMessage,
//   markMessageRead,
//   toggleReaction,
//   editMessage,
//   deleteMessage,
//   deleteMessages,
//   addPinnedMessage,
//   removePinnedMessage,
//   readPins,
//   forwardMessageToChat,
//   type PinnedItem,
// } from "@/lib/firestore/chats";
// import { forwardMessageToChannel } from "@/lib/firestore/channels";
// import { forwardMessageToGroup } from "@/lib/firestore/groups";
// import { CUSTOM_EMOJIS } from "@/lib/customEmoji";
// import { auth, db } from "@/lib/firebase";
// import { onAuthStateChanged } from "firebase/auth";
// import { onSnapshot, doc, updateDoc, getDoc } from "firebase/firestore";
// import {
//   X,
//   CornerUpLeft,
//   MoreVertical,
//   Trash2,
//   ImageIcon,
//   ImagePlus,
//   ImageOff,
//   Download,
//   Pencil,
//   Pin,
//   PinOff,
//   Copy,
//   ChevronDown,
//   Forward,
//   Phone,
//   Video,
//   Bookmark,
//   Search,
//   CheckSquare,
// } from "lucide-react";
// import { GIFTS, RARITY_COLORS } from "@/lib/gifts";
// import { useWindowVisibilityStore } from "@/store/window-visibility-store";
// import { createCall, fetchLiveKitToken } from "@/lib/calls";
// import { useCallStore } from "@/store/call-store";
// import { disintegrate } from "@/lib/disintegrate";
// import { getSavedChatId, SAVED_CHAT_TITLE } from "@/lib/savedChat";
// import { useMessageSearch } from "@/hooks/useMessageSearch";
// import { usePinnedBanner } from "@/hooks/usePinnedBanner";
// import { useMessageSelection } from "@/hooks/useMessageSelection";
// import { useUser } from "@/hooks/useUser";
// import PinnedBanner from "@/components/molecules/pinned-banner/PinnedBanner";
// import SelectionBar from "@/components/molecules/selection-picker/SelectionBar";

// import { SelectableRow, SelectableCallRow } from "./SelectableRow";
// import Composer, { ComposerHandle, SendPayload } from "./Composer";
// import GroupSearchBar from "../group/GroupSearchBar";
// import GroupWallpaper, {
//   getCachedWallpaper,
//   cacheWallpaper,
// } from "../group/GroupWallpaper";
// import {
//   ConfirmDialog,
//   dayKey,
//   formatDayLabel,
//   isVideo,
//   toDate,
//   uploadToCloudinary,
// } from "./chat-shared";
// import "./chat-window.css";

// const ProfileModal = dynamic(() => import("../profile-modal/ProfileModal"));
// const MediaGallery = dynamic(() => import("../media-gallery/MediaGallery"));
// const ForwardPicker = dynamic(
//   () => import("@/components/molecules/forward-picker/ForwardPicker")
// );

// const NEAR_BOTTOM_THRESHOLD = 120;
// const GROUP_GAP_MS = 5 * 60 * 1000;
// const PRIORITY_TAIL = 8;
// const MENU_MARGIN = 8;
// const MAX_ANIMATED_DELETES = 4;
// const SCROLL_KEYS = [
//   "ArrowUp",
//   "ArrowDown",
//   "PageUp",
//   "PageDown",
//   "Home",
//   "End",
//   " ",
// ];

// interface MsgMenuState {
//   id: string;
//   x: number;
//   y: number;
//   isMine: boolean;
// }

// interface MenuPos {
//   left: number;
//   top: number;
// }

// interface PendingMessageMatch {
//   senderId?: string;
//   text?: string;
//   imageUrl?: string | null;
// }

// type Row =
//   | { type: "date"; key: string; label: string }
//   | {
//     type: "msg";
//     m: any;
//     isFirstInGroup: boolean;
//     isLastInGroup: boolean;
//     priority: boolean;
//   };

// function sameList(a: string[], b: string[]) {
//   return a.length === b.length && a.every((v, i) => v === b[i]);
// }

// function samePins(a: PinnedItem[], b: PinnedItem[]) {
//   return (
//     a.length === b.length &&
//     a.every((p, i) => p.id === b[i].id && p.text === b[i].text)
//   );
// }

// function clamp(value: number, min: number, max: number) {
//   return Math.max(min, Math.min(value, max));
// }

// function isTypingTarget(target: EventTarget | null) {
//   const el = target as HTMLElement | null;
//   if (!el) return false;
//   const tag = el.tagName;
//   return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
// }

// function buildPinText(m: any): string {
//   if (m.text) return m.text;
//   if (m.voiceUrl) return "🎤 Voice message";
//   if (m.imageUrl) {
//     const sticker = CUSTOM_EMOJIS.find((e) => e.url === m.imageUrl);
//     if (sticker) return `::${sticker.id}::`;
//   }
//   return "📷 Photo";
// }

// function matchesPendingMessage(
//   pending: PendingMessageMatch,
//   message: PendingMessageMatch
// ) {
//   if (
//     pending.senderId !== message.senderId ||
//     (pending.text || "") !== (message.text || "")
//   ) {
//     return false;
//   }
//   return typeof pending.imageUrl === "string" && pending.imageUrl.startsWith("blob:")
//     ? Boolean(message.imageUrl)
//     : (pending.imageUrl || null) === (message.imageUrl || null);
// }

// export default function ChatWindow() {
//   const chatId = useChatStore((s) => s.activeChatId);
//   const markOpened = useChatStore((s) => s.markOpened);
//   const setActiveCall = useCallStore((s) => s.setActiveCall);
//   const setLivekitToken = useCallStore((s) => s.setLivekitToken);
//   const setCallStoreMyUid = useCallStore((s) => s.setMyUid);
//   const isWindowVisible = useWindowVisibilityStore((s) => s.isVisible);

//   const [messages, setMessages] = useState<any[]>([]);
//   const [pendingMessages, setPendingMessages] = useState<any[]>([]);
//   const [myUid, setMyUid] = useState<string | null>(null);
//   const [typingUsers, setTypingUsers] = useState<string[]>([]);
//   const [replyMessage, setReplyMessage] = useState<any | null>(null);
//   const [menuOpen, setMenuOpen] = useState(false);
//   const [profileOpen, setProfileOpen] = useState(false);
//   const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
//   const [pickerOpenId, setPickerOpenId] = useState<string | null>(null);
//   const [pickerExpanded, setPickerExpanded] = useState(false);
//   const [editingId, setEditingId] = useState<string | null>(null);
//   const [msgMenu, setMsgMenu] = useState<MsgMenuState | null>(null);
//   const [menuPos, setMenuPos] = useState<MenuPos | null>(null);
//   const [pinnedMessages, setPinnedMessages] = useState<PinnedItem[]>([]);
//   const [galleryOpen, setGalleryOpen] = useState(false);
//   const [copiedId, setCopiedId] = useState<string | null>(null);
//   const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
//   const [deleteChatConfirm, setDeleteChatConfirm] = useState(false);
//   const [bulkDeleteIds, setBulkDeleteIds] = useState<string[] | null>(null);
//   const [wallpaper, setWallpaper] = useState<any>(null);
//   const [firstUnreadId, setFirstUnreadId] = useState<string | null>(null);
//   const [showScrollButton, setShowScrollButton] = useState(false);
//   const [isDraggingFile, setIsDraggingFile] = useState(false);
//   const [forwardData, setForwardData] = useState<any | null>(null);
//   const [hasMoreMessages, setHasMoreMessages] = useState(false);
//   const [isLoadingOlder, setIsLoadingOlder] = useState(false);
//   const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());

//   const { store, selectionMode } = useMessageSelection();

//   const otherUid = useMemo(() => {
//     if (!chatId || !myUid || chatId === getSavedChatId(myUid)) return null;
//     const [uid1, uid2] = chatId.split("_");
//     return uid1 === myUid ? uid2 : uid1;
//   }, [chatId, myUid]);

//   const otherUser = useUser(otherUid);
//   const myProfile = useUser(myUid);

//   const menuRef = useRef<HTMLDivElement | null>(null);
//   const msgMenuRef = useRef<HTMLDivElement | null>(null);
//   const chatScrollRef = useRef<HTMLDivElement | null>(null);
//   const topSentinelRef = useRef<HTMLDivElement | null>(null);
//   const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
//   const composerRef = useRef<ComposerHandle | null>(null);

//   const messagesRef = useRef<any[]>([]);
//   const isNearBottom = useRef(true);
//   const unreadComputedForChat = useRef<string | null>(null);
//   const activeChatIdRef = useRef<string | null>(chatId);
//   const confirmedMessageIdsRef = useRef<Set<string>>(new Set());
//   const scrollIntentRef = useRef<"initial" | "follow" | "force" | null>(null);
//   const dragCounter = useRef(0);
//   const isLoadingOlderRef = useRef(false);
//   const olderMessageIdsRef = useRef<Set<string>>(new Set());
//   const readReceiptIdsRef = useRef<Set<string>>(new Set());
//   const preserveScrollRef = useRef<{ height: number; top: number } | null>(null);
//   const visibleRef = useRef(isWindowVisible);
//   const unreadRef = useRef(0);
//   const callBusyRef = useRef(false);
//   const scrollLockedRef = useRef(false);
//   const loadOlderRef = useRef<() => Promise<void>>(async () => { });

//   const scrollLocked = Boolean(msgMenu) || Boolean(pickerOpenId);
//   const isSaved = !!chatId && !!myUid && chatId === getSavedChatId(myUid);

//   useLayoutEffect(() => {
//     activeChatIdRef.current = chatId;
//   }, [chatId]);

//   useLayoutEffect(() => {
//     visibleRef.current = isWindowVisible;
//   }, [isWindowVisible]);

//   useLayoutEffect(() => {
//     messagesRef.current = messages;
//   }, [messages]);

//   useLayoutEffect(() => {
//     scrollLockedRef.current = scrollLocked;
//   }, [scrollLocked]);

//   useEffect(() => {
//     return onAuthStateChanged(auth, (u) => setMyUid(u?.uid || null));
//   }, []);

//   useLayoutEffect(() => {
//     setPendingMessages((previous) => {
//       previous.forEach((message) => {
//         if (
//           typeof message.imageUrl === "string" &&
//           message.imageUrl.startsWith("blob:")
//         ) {
//           URL.revokeObjectURL(message.imageUrl);
//         }
//       });
//       return [];
//     });
//     setMessages([]);
//     setProfileOpen(false);
//     setFirstUnreadId(null);
//     setShowScrollButton(false);
//     setTypingUsers([]);
//     setReplyMessage(null);
//     setEditingId(null);
//     setPickerOpenId(null);
//     setMsgMenu(null);
//     setPinnedMessages([]);
//     setFreshIds(new Set());
//     setBulkDeleteIds(null);
//     store.clear();
//     setWallpaper(chatId ? getCachedWallpaper(chatId) : null);
//     unreadComputedForChat.current = null;
//     isNearBottom.current = true;
//     confirmedMessageIdsRef.current = new Set();
//     scrollIntentRef.current = null;
//     setHasMoreMessages(false);
//     setIsLoadingOlder(false);
//     isLoadingOlderRef.current = false;
//     olderMessageIdsRef.current = new Set();
//     readReceiptIdsRef.current = new Set();
//     preserveScrollRef.current = null;
//     unreadRef.current = 0;
//   }, [chatId, store]);

//   useEffect(() => {
//     if (!chatId || !myUid) return;
//     const unsub = subscribeToMessages(chatId, (msgs, hasMore) => {
//       if (activeChatIdRef.current !== chatId) return;
//       setHasMoreMessages(hasMore);

//       const isFirstLoadForThisChat = unreadComputedForChat.current !== chatId;
//       const prevIds = confirmedMessageIdsRef.current;
//       const nextIds = new Set<string>(msgs.map((m) => m.id));
//       const hasNewConfirmedMessage = [...nextIds].some((id) => !prevIds.has(id));
//       confirmedMessageIdsRef.current = nextIds;

//       if (isFirstLoadForThisChat) {
//         scrollIntentRef.current = "initial";
//       } else {
//         if (hasNewConfirmedMessage && isNearBottom.current) {
//           scrollIntentRef.current = "follow";
//         }
//         const added = msgs
//           .filter((m) => !prevIds.has(m.id) && m.senderId !== myUid)
//           .map((m) => m.id);
//         if (added.length) {
//           setFreshIds((prev) => new Set([...prev, ...added]));
//         }
//       }

//       if (isFirstLoadForThisChat) {
//         unreadComputedForChat.current = chatId;
//         const firstUnread = msgs.find(
//           (m) => m.senderId !== myUid && !(m.readBy || []).includes(myUid)
//         );
//         setFirstUnreadId(firstUnread ? firstUnread.id : null);
//       }

//       setMessages((previous) => [
//         ...previous.filter(
//           (message) =>
//             olderMessageIdsRef.current.has(message.id) && !nextIds.has(message.id)
//         ),
//         ...msgs,
//       ]);

//       setPendingMessages((previous) => {
//         if (!previous.length) return previous;
//         const consumed = new Set<number>();
//         const next = previous.filter((pending) => {
//           const isBlob =
//             typeof pending.imageUrl === "string" &&
//             pending.imageUrl.startsWith("blob:");
//           const matchIndex = msgs.findIndex(
//             (message, index) =>
//               !consumed.has(index) &&
//               matchesPendingMessage(pending, message)
//           );
//           if (matchIndex === -1) return true;
//           consumed.add(matchIndex);
//           if (isBlob) URL.revokeObjectURL(pending.imageUrl);
//           return false;
//         });
//         return next.length === previous.length ? previous : next;
//       });
//     }, undefined, (error) => {
//       if (activeChatIdRef.current === chatId) console.error("Message listener failed:", error);
//     });
//     return () => unsub();
//   }, [chatId, myUid]);

//   useEffect(() => {
//     if (!chatId || !myUid || !isWindowVisible) return;
//     const ids = messages
//       .filter(
//         (m) =>
//           m.senderId !== myUid &&
//           !(m.readBy || []).includes(myUid) &&
//           !readReceiptIdsRef.current.has(m.id)
//       )
//       .map((m) => m.id);
//     ids.forEach((id) => {
//       readReceiptIdsRef.current.add(id);
//       markMessageRead(chatId, id, myUid).catch(() => {
//         readReceiptIdsRef.current.delete(id);
//       });
//     });
//   }, [messages, chatId, myUid, isWindowVisible]);

//   useEffect(() => {
//     if (!chatId || !myUid) return;
//     const unsub = onSnapshot(doc(db, "chats", chatId), (snap) => {
//       if (activeChatIdRef.current !== chatId) return;
//       const data = snap.data();

//       const typingList = data?.typing
//         ? Object.entries(data.typing)
//           .filter(([uid, val]) => val && uid !== myUid)
//           .map(([uid]) => uid)
//         : [];
//       setTypingUsers((prev) => (sameList(prev, typingList) ? prev : typingList));

//       const pins = readPins(data);
//       setPinnedMessages((prev) => (samePins(prev, pins) ? prev : pins));

//       const wp = data?.wallpaper || null;
//       cacheWallpaper(chatId, wp);
//       setWallpaper((prev: any) =>
//         (prev?.url ?? null) === (wp?.url ?? null) ? prev : wp
//       );

//       const unread = data?.unreadCount?.[myUid] || 0;
//       unreadRef.current = unread;
//       if (unread > 0 && visibleRef.current) {
//         unreadRef.current = 0;
//         updateDoc(doc(db, "chats", chatId), {
//           [`unreadCount.${myUid}`]: 0,
//         }).catch(() => { });
//       }
//     });
//     return () => unsub();
//   }, [chatId, myUid]);

//   useEffect(() => {
//     if (!isWindowVisible || !chatId || !myUid || unreadRef.current <= 0) return;
//     unreadRef.current = 0;
//     updateDoc(doc(db, "chats", chatId), { [`unreadCount.${myUid}`]: 0 }).catch(
//       () => { }
//     );
//   }, [isWindowVisible, chatId, myUid]);

//   useEffect(() => {
//     if (!chatId || !myUid) return;
//     markOpened(chatId);
//     updateDoc(doc(db, "chats", chatId), { [`unreadCount.${myUid}`]: 0 }).catch(
//       () => { }
//     );
//   }, [chatId, myUid, markOpened]);

//   useEffect(() => {
//     if (typeof window.electronAPI?.onWindowVisibilityChange === "function") {
//       window.electronAPI.onWindowVisibilityChange((visible: boolean) => {
//         useWindowVisibilityStore.getState().setVisible(visible);
//       });
//     }
//   }, []);

//   function handleScroll() {
//     const el = chatScrollRef.current;
//     if (!el) return;
//     const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
//     const nearBottom = distanceFromBottom < NEAR_BOTTOM_THRESHOLD;
//     isNearBottom.current = nearBottom;
//     setShowScrollButton((prev) => (prev === !nearBottom ? prev : !nearBottom));
//   }

//   const loadOlder = useCallback(async () => {
//     if (!chatId) return;
//     if (isLoadingOlderRef.current || !hasMoreMessages) return;
//     const oldest = messages[0];
//     if (!oldest) return;

//     isLoadingOlderRef.current = true;
//     setIsLoadingOlder(true);

//     const el = chatScrollRef.current;
//     preserveScrollRef.current = el
//       ? { height: el.scrollHeight, top: el.scrollTop }
//       : null;

//     try {
//       const { messages: older, hasMore } = await loadOlderMessages(chatId, oldest);
//       if (activeChatIdRef.current !== chatId) return;
//       setHasMoreMessages(hasMore);
//       if (older.length) {
//         setMessages((prev) => {
//           const existingIds = new Set(prev.map((m) => m.id));
//           const deduped = older.filter((m) => !existingIds.has(m.id));
//           deduped.forEach((message) => olderMessageIdsRef.current.add(message.id));
//           return [...deduped, ...prev];
//         });
//       } else {
//         preserveScrollRef.current = null;
//       }
//     } finally {
//       if (activeChatIdRef.current === chatId) {
//         isLoadingOlderRef.current = false;
//         setIsLoadingOlder(false);
//       }
//     }
//   }, [chatId, hasMoreMessages, messages]);

//   useLayoutEffect(() => {
//     loadOlderRef.current = loadOlder;
//   });

//   useEffect(() => {
//     const root = chatScrollRef.current;
//     const target = topSentinelRef.current;
//     if (!root || !target || !hasMoreMessages) return;
//     const io = new IntersectionObserver(
//       ([entry]) => {
//         if (entry.isIntersecting && !scrollLockedRef.current) loadOlderRef.current();
//       },
//       { root, rootMargin: "200px 0px 0px 0px" }
//     );
//     io.observe(target);
//     return () => io.disconnect();
//   }, [chatId, hasMoreMessages, messages.length]);

//   useLayoutEffect(() => {
//     const el = chatScrollRef.current;
//     const preserved = preserveScrollRef.current;
//     if (!el || !preserved) return;
//     el.scrollTop = el.scrollHeight - preserved.height + preserved.top;
//     preserveScrollRef.current = null;
//   }, [messages]);

//   const scrollToBottom = useCallback((smooth = false) => {
//     if (scrollLockedRef.current) return;
//     const el = chatScrollRef.current;
//     if (!el) return;
//     if (smooth) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
//     else el.scrollTop = el.scrollHeight;
//   }, []);

//   const handleMediaLoad = useCallback(() => {
//     if (isNearBottom.current) scrollToBottom();
//   }, [scrollToBottom]);

//   useLayoutEffect(() => {
//     if (!chatId) return;
//     const intent = scrollIntentRef.current;
//     if (!intent) return;
//     if (scrollLockedRef.current && intent !== "initial") {
//       scrollIntentRef.current = null;
//       return;
//     }
//     if (intent === "initial" || intent === "force" || isNearBottom.current) {
//       scrollToBottom();
//       isNearBottom.current = true;
//       setShowScrollButton(false);
//     }
//     scrollIntentRef.current = null;
//   }, [chatId, messages, pendingMessages, scrollToBottom]);

//   useEffect(() => {
//     document.body.style.overflow = profileOpen || lightboxUrl ? "hidden" : "";
//     return () => {
//       document.body.style.overflow = "";
//     };
//   }, [profileOpen, lightboxUrl]);

//   useEffect(() => {
//     if (!lightboxUrl) return;
//     const handleKey = (e: KeyboardEvent) => {
//       if (e.key === "Escape") setLightboxUrl(null);
//     };
//     window.addEventListener("keydown", handleKey);
//     return () => window.removeEventListener("keydown", handleKey);
//   }, [lightboxUrl]);

//   useEffect(() => {
//     if (!pickerOpenId && !msgMenu) return;
//     const handleClick = () => {
//       setPickerOpenId(null);
//       setPickerExpanded(false);
//       setMsgMenu(null);
//     };
//     window.addEventListener("click", handleClick);
//     return () => window.removeEventListener("click", handleClick);
//   }, [pickerOpenId, msgMenu]);

//   useEffect(() => {
//     if (!pickerOpenId) return;
//     const handleKey = (e: KeyboardEvent) => {
//       if (e.key === "Escape") {
//         setPickerOpenId(null);
//         setPickerExpanded(false);
//       }
//     };
//     window.addEventListener("keydown", handleKey);
//     return () => window.removeEventListener("keydown", handleKey);
//   }, [pickerOpenId]);

//   useEffect(() => {
//     if (!msgMenu) return;
//     const close = () => setMsgMenu(null);
//     const handleKey = (e: KeyboardEvent) => {
//       if (e.key === "Escape") setMsgMenu(null);
//     };
//     window.addEventListener("resize", close);
//     window.addEventListener("keydown", handleKey);
//     return () => {
//       window.removeEventListener("resize", close);
//       window.removeEventListener("keydown", handleKey);
//     };
//   }, [msgMenu]);

//   useEffect(() => {
//     const el = chatScrollRef.current;
//     if (!scrollLocked || !el) return;

//     const lockedTop = el.scrollTop;

//     const isAllowed = (target: EventTarget | null) => {
//       const node = target as HTMLElement | null;
//       if (!node || !(node instanceof Node)) return true;
//       if (!el.contains(node)) return true;
//       return Boolean(node.closest?.("[data-allow-scroll]"));
//     };

//     const blockScroll = (e: Event) => {
//       if (isAllowed(e.target)) return;
//       e.preventDefault();
//     };
//     const blockKeys = (e: KeyboardEvent) => {
//       if (isTypingTarget(e.target)) return;
//       if (SCROLL_KEYS.includes(e.key)) e.preventDefault();
//     };
//     const blockScrollbar = (e: MouseEvent) => {
//       const rect = el.getBoundingClientRect();
//       if (e.clientX > rect.left + el.clientWidth) e.preventDefault();
//     };
//     const restore = () => {
//       if (el.scrollTop !== lockedTop) el.scrollTop = lockedTop;
//     };

//     window.addEventListener("wheel", blockScroll, { passive: false, capture: true });
//     window.addEventListener("touchmove", blockScroll, { passive: false, capture: true });
//     el.addEventListener("mousedown", blockScrollbar, true);
//     el.addEventListener("scroll", restore);
//     window.addEventListener("keydown", blockKeys, true);
//     return () => {
//       window.removeEventListener("wheel", blockScroll, true);
//       window.removeEventListener("touchmove", blockScroll, true);
//       el.removeEventListener("mousedown", blockScrollbar, true);
//       el.removeEventListener("scroll", restore);
//       window.removeEventListener("keydown", blockKeys, true);
//     };
//   }, [scrollLocked]);

//   useLayoutEffect(() => {
//     if (!msgMenu) {
//       setMenuPos(null);
//       return;
//     }
//     const el = msgMenuRef.current;
//     if (!el) return;
//     const { width, height } = el.getBoundingClientRect();
//     const vw = window.innerWidth;
//     const vh = window.innerHeight;

//     let left = msgMenu.x;
//     if (left + width > vw - MENU_MARGIN) left = msgMenu.x - width;
//     left = clamp(left, MENU_MARGIN, Math.max(MENU_MARGIN, vw - width - MENU_MARGIN));

//     let top = msgMenu.y;
//     if (top + height > vh - MENU_MARGIN) top = msgMenu.y - height;
//     top = clamp(top, MENU_MARGIN, Math.max(MENU_MARGIN, vh - height - MENU_MARGIN));

//     setMenuPos((prev) =>
//       prev && prev.left === left && prev.top === top ? prev : { left, top }
//     );
//   }, [msgMenu, copiedId, pinnedMessages]);

//   useEffect(() => {
//     if (!menuOpen) return;
//     const handleClick = (e: MouseEvent) => {
//       if (menuRef.current && !menuRef.current.contains(e.target as Node))
//         setMenuOpen(false);
//     };
//     window.addEventListener("click", handleClick);
//     return () => window.removeEventListener("click", handleClick);
//   }, [menuOpen]);

//   function handleDragEnter(e: React.DragEvent) {
//     e.preventDefault();
//     if (e.dataTransfer.types.includes("Files")) {
//       dragCounter.current++;
//       setIsDraggingFile(true);
//     }
//   }
//   function handleDragLeave(e: React.DragEvent) {
//     e.preventDefault();
//     dragCounter.current = Math.max(0, dragCounter.current - 1);
//     if (dragCounter.current === 0) setIsDraggingFile(false);
//   }
//   function handleDragOver(e: React.DragEvent) {
//     e.preventDefault();
//   }
//   function handleDrop(e: React.DragEvent) {
//     e.preventDefault();
//     dragCounter.current = 0;
//     setIsDraggingFile(false);
//     const file = e.dataTransfer.files?.[0];
//     if (file && (file.type.startsWith("image/") || file.type.startsWith("video/"))) {
//       composerRef.current?.attachFile(file);
//     }
//   }

//   const handleSend = useCallback(async ({ text, file, previewUrl, isVideo: wasVideo }: SendPayload) => {
//     if (!chatId || !myUid) return;
//     const currentReply = replyMessage;

//     const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
//     const optimisticMsg = {
//       id: tempId,
//       senderId: myUid,
//       text,
//       imageUrl: previewUrl || undefined,
//       isLocalVideo: wasVideo,
//       replyTo: currentReply
//         ? {
//           id: currentReply.id,
//           text: currentReply.text,
//           imageUrl: currentReply.imageUrl,
//         }
//         : null,
//       createdAt: new Date(),
//       readBy: [],
//       reactions: {},
//       pending: true,
//     };

//     setPendingMessages((prev) => [...prev, optimisticMsg]);
//     setReplyMessage(null);
//     isNearBottom.current = true;
//     scrollIntentRef.current = "force";

//     try {
//       let upload: Awaited<ReturnType<typeof uploadToCloudinary>> | undefined;
//       if (file) upload = await uploadToCloudinary(file);
//       await sendMessage(
//         chatId,
//         myUid,
//         text,
//         currentReply,
//         upload?.url,
//         upload?.width,
//         upload?.height
//       );
//     } catch (err) {
//       console.error("Send failed:", err);
//       if (activeChatIdRef.current === chatId) {
//         setPendingMessages((prev) => prev.filter((p) => p.id !== tempId));
//       }
//       if (previewUrl?.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
//       if (text && activeChatIdRef.current === chatId) composerRef.current?.restoreText(text);
//     }
//   }, [chatId, myUid, replyMessage]);

//   const handleVoiceSend = useCallback(async (r: {
//     audioUrl: string;
//     duration: number;
//     waveform: number[];
//   }) => {
//     if (!chatId || !myUid) return;
//     const currentReply = replyMessage;
//     setReplyMessage(null);
//     isNearBottom.current = true;
//     scrollIntentRef.current = "force";
//     try {
//       await sendVoiceMessage(
//         chatId,
//         myUid,
//         currentReply,
//         r.audioUrl,
//         r.duration,
//         r.waveform
//       );
//     } catch (err) {
//       console.error("Voice send failed:", err);
//     }
//   }, [chatId, myUid, replyMessage]);

//   const handleReply = useCallback((m: any) => {
//     setReplyMessage(m);
//     composerRef.current?.focus();
//   }, []);

//   const handleReact = useCallback(
//     async (messageId: string, token: string) => {
//       if (!chatId || !myUid) return;
//       setPickerOpenId(null);
//       setPickerExpanded(false);

//       const target = messagesRef.current.find((m) => m.id === messageId);
//       if (!target) return;

//       const previous: Record<string, string[]> = target.reactions || {};
//       const hadThis = (previous[token] ?? []).includes(myUid);

//       const next: Record<string, string[]> = {};
//       for (const [key, uids] of Object.entries(previous)) {
//         next[key] = uids.filter((uid) => uid !== myUid);
//       }
//       if (!hadThis) next[token] = [...(next[token] ?? []), myUid];

//       const applyLocal = (reactions: Record<string, string[]>) => {
//         const list = messagesRef.current.map((m) =>
//           m.id === messageId ? { ...m, reactions } : m
//         );
//         messagesRef.current = list;
//         setMessages(list);
//       };

//       applyLocal(next);

//       try {
//         await toggleReaction(chatId, messageId, token, myUid, previous);
//       } catch (err) {
//         console.error("Reaction failed:", err);
//         applyLocal(previous);
//       }
//     },
//     [chatId, myUid]
//   );

//   const openPicker = useCallback((e: React.MouseEvent, msgId: string) => {
//     e.stopPropagation();
//     setPickerOpenId((prev) => (prev === msgId ? null : msgId));
//     setPickerExpanded(false);
//     setMsgMenu(null);
//   }, []);

//   const expandPicker = useCallback(() => setPickerExpanded(true), []);

//   const openMsgMenu = useCallback(
//     (e: React.MouseEvent, msgId: string, isMine: boolean) => {
//       e.preventDefault();
//       e.stopPropagation();
//       setMenuPos(null);
//       setMsgMenu({ id: msgId, x: e.clientX, y: e.clientY, isMine });
//       setPickerOpenId(null);
//       setPickerExpanded(false);
//     },
//     []
//   );

//   const scrollToMessage = useCallback((id: string) => {
//     const el = document.getElementById(`msg-${id}`);
//     if (!el) return;
//     el.scrollIntoView({ behavior: "smooth", block: "center" });
//     el.classList.remove("highlight-flash");
//     void el.offsetWidth;
//     el.classList.add("highlight-flash");
//     setTimeout(() => el.classList.remove("highlight-flash"), 1500);
//   }, []);

//   const openLightbox = useCallback((url: string) => setLightboxUrl(url), []);
//   const cancelEdit = useCallback(() => setEditingId(null), []);
//   const cancelReply = useCallback(() => setReplyMessage(null), []);

//   const submitEdit = useCallback(
//     async (id: string, newText: string) => {
//       if (!chatId) return;
//       try {
//         await editMessage(chatId, id, newText);
//         setEditingId(null);
//       } catch (err) {
//         console.error("Edit failed:", err);
//       }
//     },
//     [chatId]
//   );

//   function startEdit(m: any) {
//     setEditingId(m.id);
//     setMsgMenu(null);
//   }

//   function handleDelete(msgId: string) {
//     setMsgMenu(null);
//     setDeleteConfirmId(msgId);
//   }

//   async function confirmDelete() {
//     if (!chatId || !deleteConfirmId) return;
//     const id = deleteConfirmId;
//     setDeleteConfirmId(null);
//     const el = document.querySelector<HTMLElement>(`[data-msg-anim="${id}"]`);
//     try {
//       if (el) await disintegrate(el);
//       await deleteMessage(chatId, id);
//     } catch (err) {
//       console.error("Delete failed:", err);
//       if (el) el.style.visibility = "";
//     }
//   }

//   async function confirmDeleteChat() {
//     if (!chatId || !myUid || isSaved) return;
//     try {
//       await updateDoc(doc(db, "chats", chatId), { [`deleted.${myUid}`]: true });
//       useChatStore.getState().setActiveChat(null);
//     } catch (err) {
//       console.error("Delete chat failed:", err);
//     }
//     setDeleteChatConfirm(false);
//   }

//   async function handlePin(m: any) {
//     if (!chatId) return;
//     setMsgMenu(null);
//     const isAlreadyPinned = pinnedMessages.some((p) => p.id === m.id);
//     try {
//       if (isAlreadyPinned) {
//         await removePinnedMessage(chatId, m.id);
//       } else {
//         await addPinnedMessage(chatId, m.id, buildPinText(m));
//       }
//     } catch (err) {
//       console.error("Pin failed:", err);
//     }
//   }

//   async function handleUnpin(messageId: string) {
//     if (!chatId) return;
//     try {
//       await removePinnedMessage(chatId, messageId);
//     } catch (err) {
//       console.error("Unpin failed:", err);
//     }
//   }

//   async function handleCopy(m: any) {
//     if (!m.text) return;
//     try {
//       await navigator.clipboard.writeText(m.text);
//     } catch (err) {
//       console.error("Copy failed:", err);
//       return;
//     }
//     setCopiedId(m.id);
//     setMsgMenu(null);
//     setTimeout(() => setCopiedId(null), 1800);
//   }

//   function resolveForwardSenderName(m: any): string {
//     if (!m) return "user";
//     if (m.senderId === myUid) return "You";
//     return otherUser?.username || "user";
//   }

//   function buildForwardPayload(source: any) {
//     return {
//       text: source.text,
//       imageUrl: source.imageUrl,
//       imageWidth: source.imageWidth ?? null,
//       imageHeight: source.imageHeight ?? null,
//       voiceUrl: source.voiceUrl,
//       duration: source.duration,
//       waveform: source.waveform,
//       senderId: source.senderId,
//       senderName: resolveForwardSenderName(source),
//       chatId: chatId!,
//       messageId: source.id,
//       forwardedFrom: source.forwardedFrom || null,
//     };
//   }

//   async function handleSaveToSaved(m: any) {
//     if (!myUid) return;
//     setMsgMenu(null);
//     try {
//       await forwardMessageToChat(
//         getSavedChatId(myUid),
//         myUid,
//         buildForwardPayload(m)
//       );
//     } catch (err) {
//       console.error("Save to saved messages failed:", err);
//     }
//   }

//   async function handleWallpaperChange(e: React.ChangeEvent<HTMLInputElement>) {
//     const file = e.target.files?.[0];
//     e.target.value = "";
//     if (!file || !chatId) return;
//     try {
//       const { url } = await uploadToCloudinary(file, "chat_wallpapers");
//       await updateDoc(doc(db, "chats", chatId), {
//         wallpaper: { url, type: "image" },
//       });
//     } catch (err) {
//       console.error("Wallpaper change failed:", err);
//     }
//   }

//   async function removeWallpaper() {
//     if (!chatId) return;
//     setMenuOpen(false);
//     try {
//       await updateDoc(doc(db, "chats", chatId), { wallpaper: null });
//     } catch (err) {
//       console.error("Wallpaper remove failed:", err);
//     }
//   }

//   async function handleStartCall(type: "audio" | "video") {
//     if (isSaved) return;
//     if (!myUid || !chatId || !otherUser?.id || callBusyRef.current) return;
//     callBusyRef.current = true;
//     try {
//       let myName = myProfile?.username || "User";
//       let myAvatar: string | null = myProfile?.avatar ?? null;
//       if (!myProfile) {
//         try {
//           const mySnap = await getDoc(doc(db, "users", myUid));
//           if (mySnap.exists()) {
//             const data = mySnap.data();
//             myName = data?.username || myName;
//             myAvatar = data?.avatar ?? null;
//           }
//         } catch (err) {
//           console.error("Failed to load own profile for call:", err);
//         }
//       }

//       const { callId, roomName } = await createCall({
//         callerId: myUid,
//         callerName: myName,
//         callerAvatar: myAvatar,
//         calleeId: otherUser.id,
//         calleeName: otherUser.username ?? "User",
//         calleeAvatar: otherUser.avatar ?? null,
//         chatId,
//         type,
//       });

//       const token = await fetchLiveKitToken(callId, roomName, myName);

//       setLivekitToken(token);
//       setCallStoreMyUid(myUid);
//       setActiveCall({
//         id: callId,
//         roomName,
//         type,
//         status: "ringing",
//         callerId: myUid,
//         callerName: myName,
//         callerAvatar: myAvatar,
//         calleeId: otherUser.id,
//         calleeName: otherUser.username ?? "User",
//         calleeAvatar: otherUser.avatar ?? null,
//         chatId,
//       } as any);
//     } catch (err) {
//       console.error("Start call failed:", err);
//     } finally {
//       callBusyRef.current = false;
//     }
//   }

//   const rows = useMemo<Row[]>(() => {
//     const consumed = new Set<number>();
//     const visiblePending = pendingMessages.filter((p) => {
//       const idx = messages.findIndex(
//         (m, i) =>
//           !consumed.has(i) &&
//           matchesPendingMessage(p, m)
//       );
//       if (idx === -1) return true;
//       consumed.add(idx);
//       return false;
//     });
//     const all = [...messages, ...visiblePending].filter((m) => !m.deleted);

//     const joins = (a: any, b: any) => {
//       if (!a || !b) return false;
//       if (a.type === "call" || b.type === "call") return false;
//       if (a.senderId !== b.senderId || b.id === firstUnreadId) return false;
//       const da = toDate(a.createdAt);
//       const db_ = toDate(b.createdAt);
//       return (
//         dayKey(da) === dayKey(db_) &&
//         Math.abs(db_.getTime() - da.getTime()) < GROUP_GAP_MS
//       );
//     };

//     const out: Row[] = [];
//     let prevDay = "";
//     all.forEach((m, i) => {
//       const d = toDate(m.createdAt);
//       const dk = dayKey(d);
//       if (dk !== prevDay) {
//         out.push({ type: "date", key: `date-${dk}`, label: formatDayLabel(d) });
//         prevDay = dk;
//       }
//       out.push({
//         type: "msg",
//         m,
//         isFirstInGroup: !joins(all[i - 1], m),
//         isLastInGroup: !joins(m, all[i + 1]),
//         priority: i >= all.length - PRIORITY_TAIL,
//       });
//     });
//     return out;
//   }, [messages, pendingMessages, firstUnreadId]);

//   const pinnedIds = useMemo(
//     () => new Set(pinnedMessages.map((p) => p.id)),
//     [pinnedMessages]
//   );

//   const selectableIds = useMemo(
//     () =>
//       rows.flatMap((row) =>
//         row.type === "msg" &&
//           row.m.senderId === myUid &&
//           !row.m.pending &&
//           row.m.type !== "call"
//           ? [row.m.id as string]
//           : []
//       ),
//     [rows, myUid]
//   );

//   useEffect(() => {
//     if (store.size() === 0) return;
//     store.retain(new Set(selectableIds));
//   }, [store, selectableIds]);

//   function openBulkDelete() {
//     const ids = selectableIds.filter((id) => store.has(id));
//     if (ids.length) setBulkDeleteIds(ids);
//   }

//   async function confirmBulkDelete() {
//     const ids = bulkDeleteIds;
//     setBulkDeleteIds(null);
//     if (!chatId || !ids || !ids.length) return;
//     store.clear();

//     const rootRect = chatScrollRef.current?.getBoundingClientRect();
//     let animatedCount = 0;
//     const items = ids.map((id) => {
//       const el = document.querySelector<HTMLElement>(`[data-msg-anim="${id}"]`);
//       let animate = false;
//       if (el && rootRect && animatedCount < MAX_ANIMATED_DELETES) {
//         const rect = el.getBoundingClientRect();
//         if (rect.bottom > rootRect.top && rect.top < rootRect.bottom) {
//           animate = true;
//           animatedCount++;
//         }
//       }
//       if (el && !animate) el.style.visibility = "hidden";
//       return { id, el, animate };
//     });

//     const animatedItems = items.filter((item) => item.animate);
//     if (animatedItems.length) {
//       await Promise.all(
//         animatedItems.map(async (item) => {
//           try {
//             await disintegrate(item.el as HTMLElement);
//           } catch {
//             if (item.el) item.el.style.visibility = "";
//           }
//         })
//       );
//     }

//     try {
//       await deleteMessages(chatId, ids);
//     } catch (err) {
//       console.error("Bulk delete failed:", err);
//       items.forEach((item) => {
//         if (item.el) item.el.style.visibility = "";
//       });
//     }
//   }

//   const pinBanner = usePinnedBanner(pinnedMessages, scrollToMessage, chatId);

//   const {
//     searchOpen,
//     searchQuery,
//     setSearchQuery,
//     openSearch,
//     closeSearch,
//     matchCount,
//     activeIndex,
//     searching,
//     goOlder,
//     goNewer,
//   } = useMessageSearch({
//     messages,
//     hasMore: hasMoreMessages,
//     isLoadingOlderRef,
//     loadOlderRef,
//     scrollToMessage,
//     idPrefix: "msg-",
//     resetKey: chatId,
//     enabled: !!chatId,
//     renderToken: rows,
//   });

//   useEffect(() => {
//     if (searchOpen) setMenuOpen(false);
//   }, [searchOpen]);

//   function handleOpenSearch() {
//     setMenuOpen(false);
//     openSearch();
//   }

//   const currentMsgMenu = msgMenu
//     ? messages.find((m) => m.id === msgMenu.id)
//     : null;
//   const isCurrentMenuPinned = currentMsgMenu
//     ? pinnedIds.has(currentMsgMenu.id)
//     : false;

//   if (!chatId) {
//     return (
//       <div
//         className="relative flex w-full h-full items-center justify-center overflow-hidden"
//         style={{ background: "var(--color-chat-bg)", color: "var(--color-text)" }}
//       >
//         <div className="pointer-events-none absolute inset-0 overflow-hidden">
//           <div className="absolute -top-32 -left-20 w-[420px] h-[420px] rounded-full bg-[#5b3df0]/10 blur-[120px]" />
//           <div className="absolute -bottom-40 -right-16 w-[380px] h-[380px] rounded-full bg-[#2b1f78]/12 blur-[120px]" />
//         </div>
//         <span className="relative z-10 text-sm font-bold text-zinc-500">
//           Select a conversation in the Nexo
//         </span>
//       </div>
//     );
//   }

//   const showSavedHint =
//     isSaved && rows.length === 0 && unreadComputedForChat.current === chatId;

//   return (
//     <>
//       {msgMenu &&
//         currentMsgMenu &&
//         typeof document !== "undefined" &&
//         createPortal(
//           <div
//             ref={msgMenuRef}
//             className="msg-ctx-menu fixed z-[1000] min-w-[168px] rounded-2xl bg-[#0d0b17]/95 border border-white/[0.08] shadow-2xl shadow-black/60 overflow-hidden"
//             style={{
//               left: menuPos?.left ?? msgMenu.x,
//               top: menuPos?.top ?? msgMenu.y,
//               visibility: menuPos ? "visible" : "hidden",
//             }}
//             onClick={(e) => e.stopPropagation()}
//             onContextMenu={(e) => e.preventDefault()}
//           >
//             {msgMenu.isMine && currentMsgMenu.text && !currentMsgMenu.imageUrl && (
//               <button
//                 className="ctx-item text-zinc-300"
//                 onClick={() => startEdit(currentMsgMenu)}
//               >
//                 <Pencil size={14} className="text-zinc-500" />
//                 Edit message
//               </button>
//             )}
//             <button
//               className="ctx-item text-zinc-300"
//               onClick={() => {
//                 handleReply(currentMsgMenu);
//                 setMsgMenu(null);
//               }}
//             >
//               <CornerUpLeft size={14} className="text-zinc-500" />
//               Reply
//             </button>
//             {currentMsgMenu.text && (
//               <button
//                 className="ctx-item text-zinc-300"
//                 onClick={() => handleCopy(currentMsgMenu)}
//               >
//                 <Copy size={14} className="text-zinc-500" />
//                 {copiedId === currentMsgMenu.id ? "Copied!" : "Copy text"}
//               </button>
//             )}
//             <button
//               className="ctx-item text-zinc-300"
//               onClick={() => handlePin(currentMsgMenu)}
//             >
//               {isCurrentMenuPinned ? (
//                 <PinOff size={14} className="text-zinc-500" />
//               ) : (
//                 <Pin size={14} className="text-zinc-500" />
//               )}
//               {isCurrentMenuPinned ? "Unpin" : "Pin message"}
//             </button>
//             <button
//               className="ctx-item text-zinc-300"
//               onClick={() => {
//                 setForwardData(currentMsgMenu);
//                 setMsgMenu(null);
//               }}
//             >
//               <Forward size={14} className="text-zinc-500" />
//               Forward
//             </button>
//             {!isSaved && (
//               <button
//                 className="ctx-item text-zinc-300"
//                 onClick={() => handleSaveToSaved(currentMsgMenu)}
//               >
//                 <Bookmark size={14} className="text-zinc-500" />
//                 Save to {SAVED_CHAT_TITLE}
//               </button>
//             )}
//             {msgMenu.isMine && !currentMsgMenu.pending && (
//               <button
//                 className="ctx-item text-zinc-300"
//                 onClick={() => {
//                   store.start(currentMsgMenu.id);
//                   setMsgMenu(null);
//                 }}
//               >
//                 <CheckSquare size={14} className="text-zinc-500" />
//                 Select
//               </button>
//             )}
//             {msgMenu.isMine && (
//               <>
//                 <div className="ctx-divider" />
//                 <button
//                   className="ctx-item text-red-400"
//                   onClick={() => handleDelete(currentMsgMenu.id)}
//                 >
//                   <Trash2 size={14} className="text-red-400/60" />
//                   Delete
//                 </button>
//               </>
//             )}
//           </div>,
//           document.body
//         )}

//       {lightboxUrl && (
//         <div
//           className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90"
//           onClick={() => setLightboxUrl(null)}
//         >
//           <div className="absolute top-4 right-4 flex items-center gap-2">
//             <a
//               href={lightboxUrl}
//               download
//               target="_blank"
//               rel="noreferrer"
//               aria-label="Download"
//               onClick={(e) => e.stopPropagation()}
//               className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
//             >
//               <Download size={16} />
//             </a>
//             <button
//               onClick={() => setLightboxUrl(null)}
//               aria-label="Close"
//               className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
//             >
//               <X size={16} />
//             </button>
//           </div>
//           {isVideo(lightboxUrl) ? (
//             <video
//               src={lightboxUrl}
//               controls
//               autoPlay
//               className="lightbox-img max-w-[90vw] max-h-[90vh] rounded-xl shadow-2xl"
//               onClick={(e) => e.stopPropagation()}
//             />
//           ) : (
//             <img
//               src={lightboxUrl}
//               alt="photo"
//               className="lightbox-img max-w-[90vw] max-h-[90vh] object-contain rounded-xl shadow-2xl"
//               onClick={(e) => e.stopPropagation()}
//             />
//           )}
//         </div>
//       )}

//       {profileOpen && !isSaved && otherUser?.id && (
//         <ProfileModal userId={otherUser.id} onClose={() => setProfileOpen(false)} />
//       )}

//       {deleteConfirmId && (
//         <ConfirmDialog
//           icon={<Trash2 size={18} className="text-red-400" />}
//           title="Delete message?"
//           description="This action cannot be undone. The message will be permanently removed for everyone."
//           onCancel={() => setDeleteConfirmId(null)}
//           onConfirm={confirmDelete}
//         />
//       )}

//       {bulkDeleteIds && (
//         <ConfirmDialog
//           icon={<Trash2 size={18} className="text-red-400" />}
//           title={`Delete ${bulkDeleteIds.length} ${bulkDeleteIds.length === 1 ? "message" : "messages"}?`}
//           description="This action cannot be undone. The selected messages will be permanently removed for everyone."
//           onCancel={() => setBulkDeleteIds(null)}
//           onConfirm={confirmBulkDelete}
//         />
//       )}

//       {deleteChatConfirm && !isSaved && (
//         <ConfirmDialog
//           icon={<Trash2 size={18} className="text-red-400" />}
//           title="Delete chat?"
//           description="This will permanently delete the entire conversation. This action cannot be undone."
//           onCancel={() => setDeleteChatConfirm(false)}
//           onConfirm={confirmDeleteChat}
//         />
//       )}

//       {forwardData && myUid && (
//         <ForwardPicker
//           myUid={myUid}
//           onClose={() => setForwardData(null)}
//           onSelectChat={async (targetChatId) => {
//             await forwardMessageToChat(
//               targetChatId,
//               myUid,
//               buildForwardPayload(forwardData)
//             );
//             setForwardData(null);
//           }}
//           onSelectChannel={async (channelId) => {
//             await forwardMessageToChannel(
//               channelId,
//               myUid,
//               buildForwardPayload(forwardData)
//             );
//             setForwardData(null);
//           }}
//           onSelectGroup={async (groupId) => {
//             await forwardMessageToGroup(
//               groupId,
//               myUid,
//               buildForwardPayload(forwardData)
//             );
//             setForwardData(null);
//           }}
//         />
//       )}

//       <div
//         className="relative flex flex-col w-full h-full overflow-hidden"
//         style={{
//           background: "var(--color-chat-bg)",
//           color: "var(--color-text)",
//         }}
//         onDragEnter={handleDragEnter}
//         onDragLeave={handleDragLeave}
//         onDragOver={handleDragOver}
//         onDrop={handleDrop}
//       >
//         {wallpaper?.url ? (
//           <GroupWallpaper url={wallpaper.url} />
//         ) : (
//           <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
//             <div className="absolute -top-32 -left-20 w-[420px] h-[420px] rounded-full bg-[#5b3df0]/10 blur-[120px]" />
//             <div className="absolute -bottom-40 -right-16 w-[380px] h-[380px] rounded-full bg-[#2b1f78]/12 blur-[120px]" />
//           </div>
//         )}

//         {isDraggingFile && (
//           <div className="absolute inset-2 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#7c5cff] bg-[#0d0b17]/85 pointer-events-none">
//             <div className="flex flex-col items-center gap-2 text-[#a893ff]">
//               <ImageIcon size={32} />
//               <span className="text-sm font-semibold">
//                 Drop image or video to send
//               </span>
//             </div>
//           </div>
//         )}

//         <div className="flex-none flex flex-col border-b border-white/[0.06] bg-[#0d0b17]/90 relative z-20">
//           {selectionMode ? (
//             <SelectionBar
//               store={store}
//               total={selectableIds.length}
//               onCancel={store.clear}
//               onSelectAll={() => store.selectMany(selectableIds)}
//               onDelete={openBulkDelete}
//             />
//           ) : searchOpen ? (
//             <GroupSearchBar
//               query={searchQuery}
//               onQueryChange={setSearchQuery}
//               total={matchCount}
//               activeIndex={activeIndex}
//               hasMore={hasMoreMessages}
//               loading={searching}
//               onPrev={goOlder}
//               onNext={goNewer}
//               onClose={closeSearch}
//             />
//           ) : (
//             <div className="h-14 flex items-center justify-between px-5">
//               {isSaved ? (
//                 <div className="flex items-center gap-3">
//                   <div
//                     className="w-9 h-9 rounded-full flex items-center justify-center text-white ring-1 ring-white/[0.08] shrink-0"
//                     style={{
//                       background:
//                         "linear-gradient(135deg, #7c5cff 0%, #5b3df0 100%)",
//                     }}
//                   >
//                     <Bookmark size={17} strokeWidth={2.2} />
//                   </div>
//                   <div className="flex flex-col items-start min-w-0">
//                     <span className="text-sm font-semibold text-white/80 leading-tight">
//                       {SAVED_CHAT_TITLE}
//                     </span>
//                     <span className="text-[11px] leading-tight text-zinc-500">
//                       Only you can see this chat
//                     </span>
//                   </div>
//                 </div>
//               ) : (
//                 <button
//                   onClick={() => setProfileOpen(true)}
//                   className="flex items-center gap-3 cursor-pointer group"
//                 >
//                   <div className="relative shrink-0">
//                     {otherUser?.avatar ? (
//                       <img
//                         src={otherUser.avatar}
//                         alt={otherUser.username ?? "User"}
//                         width={36}
//                         height={36}
//                         decoding="async"
//                         className="w-9 h-9 rounded-full object-cover ring-1 ring-white/[0.08]"
//                       />
//                     ) : (
//                       <div className="w-9 h-9 rounded-full bg-[#522fb7]/30 flex items-center justify-center text-sm font-semibold text-white/80 ring-1 ring-white/[0.08]">
//                         {(otherUser?.username?.[0] ?? "?").toUpperCase()}
//                       </div>
//                     )}
//                     {otherUser && isOnline(otherUser) && (
//                       <span className="absolute right-0 bottom-0 w-2.5 h-2.5 rounded-full bg-[#34D399] border-2 border-[#0d0b17]" />
//                     )}
//                   </div>

//                   <div className="flex flex-col items-start min-w-0">
//                     <span className="flex items-center gap-1.5 text-sm font-semibold text-white/80 group-hover:text-white transition-colors leading-tight">
//                       {otherUser?.username ?? "..."}
//                       {otherUser?.featuredGift && GIFTS[otherUser.featuredGift] && (
//                         <img
//                           src={GIFTS[otherUser.featuredGift].imageUrl}
//                           alt={GIFTS[otherUser.featuredGift].name}
//                           title={GIFTS[otherUser.featuredGift].name}
//                           width={16}
//                           height={16}
//                           decoding="async"
//                           className="shrink-0 w-4 h-4 object-contain"
//                           style={{
//                             filter: `drop-shadow(0 0 3px ${RARITY_COLORS[GIFTS[otherUser.featuredGift].rarity]
//                               }90)`,
//                           }}
//                         />
//                       )}
//                     </span>

//                     {otherUser && (
//                       <span className="text-[11px] leading-tight">
//                         {typingUsers.length > 0 ? (
//                           <span className="flex items-center gap-1 text-[#a893ff]">
//                             typing
//                             <span className="typing-dots">
//                               <span className="typing-dot" />
//                               <span className="typing-dot" />
//                               <span className="typing-dot" />
//                             </span>
//                           </span>
//                         ) : isOnline(otherUser) ? (
//                           <span className="text-[#34D399]">Online</span>
//                         ) : (
//                           <span className="text-zinc-500">
//                             {formatLastSeen(otherUser.lastSeen)}
//                           </span>
//                         )}
//                       </span>
//                     )}
//                   </div>
//                 </button>
//               )}

//               <div className="flex items-center gap-1">
//                 <button
//                   onClick={handleOpenSearch}
//                   title="Search messages"
//                   aria-label="Search messages"
//                   className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
//                 >
//                   <Search size={16} />
//                 </button>
//                 {!isSaved && (
//                   <>
//                     <button
//                       onClick={() => handleStartCall("audio")}
//                       title="Voice call"
//                       aria-label="Voice call"
//                       className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-colors cursor-pointer"
//                     >
//                       <Phone size={16} />
//                     </button>
//                     <button
//                       onClick={() => handleStartCall("video")}
//                       title="Video call"
//                       aria-label="Video call"
//                       className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-colors cursor-pointer"
//                     >
//                       <Video size={16} />
//                     </button>
//                   </>
//                 )}

//                 <div className="relative" ref={menuRef}>
//                   <button
//                     onClick={() => setMenuOpen((v) => !v)}
//                     aria-label="Chat menu"
//                     className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
//                   >
//                     <MoreVertical size={16} />
//                   </button>
//                   {galleryOpen && (
//                     <MediaGallery chatId={chatId} onClose={() => setGalleryOpen(false)} />
//                   )}
//                   {menuOpen && (
//                     <div className="msg-ctx-menu absolute right-0 top-10 w-48 rounded-xl bg-[#0d0b17] border border-white/[0.08] shadow-xl shadow-black/40 overflow-hidden z-50">
//                       <button
//                         className="ctx-item text-zinc-300"
//                         onClick={handleOpenSearch}
//                       >
//                         <Search size={14} className="text-zinc-500" />
//                         Search messages
//                       </button>
//                       <button
//                         className="ctx-item text-zinc-300"
//                         onClick={() => {
//                           setGalleryOpen(true);
//                           setMenuOpen(false);
//                         }}
//                       >
//                         <ImageIcon size={14} className="text-zinc-500" />
//                         Media gallery
//                       </button>
//                       <button
//                         className="ctx-item text-zinc-300"
//                         onClick={() => {
//                           wallpaperInputRef.current?.click();
//                           setMenuOpen(false);
//                         }}
//                       >
//                         <ImagePlus size={14} className="text-zinc-500" />
//                         Change wallpaper
//                       </button>
//                       {wallpaper?.url && (
//                         <button className="ctx-item text-zinc-300" onClick={removeWallpaper}>
//                           <ImageOff size={14} className="text-zinc-500" />
//                           Remove wallpaper
//                         </button>
//                       )}
//                       {!isSaved && (
//                         <>
//                           <div className="ctx-divider" />
//                           <button
//                             className="ctx-item text-red-400"
//                             onClick={() => {
//                               setDeleteChatConfirm(true);
//                               setMenuOpen(false);
//                             }}
//                           >
//                             <Trash2 size={14} className="text-red-400/60" />
//                             Delete chat
//                           </button>
//                         </>
//                       )}
//                     </div>
//                   )}
//                 </div>
//               </div>
//             </div>
//           )}

//           <PinnedBanner
//             banner={pinBanner}
//             noun="message"
//             placement="overlay"
//             onUnpin={handleUnpin}
//           />
//         </div>

//         <div
//           ref={chatScrollRef}
//           onScroll={handleScroll}
//           className="chat-scroll relative z-10 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 min-h-0"
//         >
//           <div ref={topSentinelRef} className="h-px" aria-hidden />
//           {isLoadingOlder && (
//             <div className="flex justify-center py-2 text-xs text-zinc-500">
//               Loading earlier messages…
//             </div>
//           )}

//           {showSavedHint && (
//             <div className="flex flex-col items-center justify-center gap-3 text-center px-8 py-24">
//               <div
//                 className="w-12 h-12 rounded-full flex items-center justify-center text-white"
//                 style={{
//                   background:
//                     "linear-gradient(135deg, #7c5cff 0%, #5b3df0 100%)",
//                 }}
//               >
//                 <Bookmark size={20} strokeWidth={2.2} />
//               </div>
//               <div className="flex flex-col gap-1">
//                 <p className="text-sm font-semibold text-white/80">
//                   Nothing saved yet
//                 </p>
//                 <p className="text-[12.5px] leading-relaxed text-zinc-500">
//                   Forward messages here or write a note to yourself.
//                 </p>
//               </div>
//             </div>
//           )}

//           {rows.map((row) => {
//             if (row.type === "date") {
//               return (
//                 <div key={row.key} className="flex justify-center pt-3 pb-1">
//                   <span className="px-3.5 py-1 rounded-full text-[11px] font-semibold tracking-wide text-[#b9a8ff] bg-[#12111f]/80 border border-[#7c5cff]/20 shadow-sm shadow-black/30">
//                     {row.label}
//                   </span>
//                 </div>
//               );
//             }
//             const { m } = row;
//             const isMine = m.senderId === myUid;

//             if (m.type === "call") {
//               return (
//                 <SelectableCallRow
//                   key={m.id}
//                   store={store}
//                   m={m}
//                   isMine={isMine}
//                   isFirstInGroup={row.isFirstInGroup}
//                   onCallBack={handleStartCall}
//                 />
//               );
//             }

//             const isPickerOpen = pickerOpenId === m.id;
//             return (
//               <SelectableRow
//                 key={m.id}
//                 store={store}
//                 selectable={isMine && !m.pending}
//                 m={m}
//                 myUid={myUid}
//                 isMine={isMine}
//                 isRead={isMine && (m.readBy || []).includes(otherUser?.id)}
//                 isFirstInGroup={row.isFirstInGroup}
//                 isLastInGroup={row.isLastInGroup}
//                 isUnreadStart={firstUnreadId === m.id}
//                 isPickerOpen={isPickerOpen}
//                 pickerExpanded={isPickerOpen && pickerExpanded}
//                 isPinned={pinnedIds.has(m.id)}
//                 isEditing={editingId === m.id}
//                 animate={!!m.pending || freshIds.has(m.id)}
//                 priority={row.priority}
//                 onReply={handleReply}
//                 onOpenPicker={openPicker}
//                 onExpandPicker={expandPicker}
//                 onOpenMenu={openMsgMenu}
//                 onReact={handleReact}
//                 onScrollToMessage={scrollToMessage}
//                 onOpenLightbox={openLightbox}
//                 onMediaLoad={handleMediaLoad}
//                 onSubmitEdit={submitEdit}
//                 onCancelEdit={cancelEdit}
//               />
//             );
//           })}

//           {showScrollButton && (
//             <button
//               onClick={() => {
//                 scrollToBottom(true);
//                 isNearBottom.current = true;
//                 setShowScrollButton(false);
//               }}
//               title="Scroll to bottom"
//               aria-label="Scroll to bottom"
//               className="sticky float-right z-20 bottom-2 w-10 h-10 flex items-center justify-center rounded-full bg-[#12111f] border border-white/[0.10] shadow-lg shadow-black/40 text-[#a893ff] hover:bg-[#1b1633] hover:scale-105 active:scale-95 transition-all cursor-pointer"
//             >
//               <ChevronDown size={18} />
//             </button>
//           )}
//         </div>

//         <Composer
//           key={chatId}
//           ref={composerRef}
//           chatId={chatId}
//           myUid={myUid}
//           replyMessage={replyMessage}
//           onCancelReply={cancelReply}
//           onSend={handleSend}
//           onSendVoice={handleVoiceSend}
//         />

//         <input
//           type="file"
//           accept="image/*"
//           className="hidden"
//           ref={wallpaperInputRef}
//           onChange={handleWallpaperChange}
//         />
//       </div>
//     </>
//   );
// }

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
import { createPortal } from "react-dom";
import { usePresenceStatus } from "@/hooks/usePresenceStatus";
import {
  captureTimelineAnchor, mergeLiveTimeline, prependTimelinePage,
  restoreTimelineAnchor, type TimelineAnchor,
} from "@/lib/conversationTimeline";
import { useChatStore } from "@/store/chat-store";
import {
  subscribeToMessages,
  loadOlderMessages,
  sendMessage,
  createOrGetChat,
  sendVoiceMessage,
  markMessageRead,
  toggleReaction,
  editMessage,
  deleteMessage,
  deleteMessages,
  addPinnedMessage,
  removePinnedMessage,
  readPins,
  forwardMessageToChat,
  type PinnedItem,
} from "@/lib/firestore/chats";
import { forwardMessageToChannel } from "@/lib/firestore/channels";
import { forwardMessageToGroup } from "@/lib/firestore/groups";
import { setUserBlock, subscribeToUserBlock } from "@/lib/firestore/userBlocks";
import { ContactRateLimitError } from "@/lib/firestore/contactLimits";
import { CUSTOM_EMOJIS } from "@/lib/customEmoji";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot, doc, updateDoc, getDoc } from "firebase/firestore";
import {
  X,
  CornerUpLeft,
  MoreVertical,
  Trash2,
  ImageIcon,
  ImagePlus,
  ImageOff,
  Download,
  Pencil,
  Pin,
  PinOff,
  Copy,
  ChevronDown,
  Forward,
  Phone,
  Video,
  Bookmark,
  Search,
  CheckSquare,
  Ban,
} from "lucide-react";
import { GIFTS, RARITY_COLORS } from "@/lib/gifts";
import { useWindowVisibilityStore } from "@/store/window-visibility-store";
import { canMarkConversationRead, useConversationUnread } from "@/hooks/useConversationUnread";
import { useThemeStore } from "@/store/theme-store";
import { createCall, endCall, fetchLiveKitToken } from "@/lib/calls";
import { useCallStore } from "@/store/call-store";
import { disintegrate } from "@/lib/disintegrate";
import { getSavedChatId, SAVED_CHAT_TITLE } from "@/lib/savedChat";
import { useMessageSearch } from "@/hooks/useMessageSearch";
import { useGalleryMessageJump, type GalleryMessageJump } from "@/hooks/useGalleryMessageJump";
import { useSearchMessageJump } from "@/hooks/useSearchMessageJump";
import { usePinnedBanner } from "@/hooks/usePinnedBanner";
import { useMessageSelection } from "@/hooks/useMessageSelection";
import { useUser } from "@/hooks/useUser";
import type { User } from "@/types/user";
import PinnedBanner from "@/components/molecules/pinned-banner/PinnedBanner";
import SelectionBar from "@/components/molecules/selection-picker/SelectionBar";

import { SelectableRow, SelectableCallRow } from "./SelectableRow";
import { getTimelineRow, TimelineRowViewport, useTimelineRowViewport } from "../TimelineRowViewport";
import { chatPreview } from "@/lib/conversationPreview";
import CopyMessageLink from "@/components/atoms/CopyMessageLink";
import ReportDialog, { ReportButton } from "@/components/organism/reports/ReportDialog";
import type { ReportTarget } from "@/lib/contentReports";
import type { MessageTarget } from "@/lib/message-links";
import Composer, { ComposerHandle, SendPayload } from "./Composer";
import { usePersonalOutbox } from "@/store/personal-outbox-store";
import { prepareChatAttachment } from "@/lib/prepareChatAttachment";
import { uploadPrivateChatMedia } from "@/lib/chatMediaClient";
import { readChatMediaReference } from "@/lib/chatMediaReference";
import ChatStickerLayout from "./ChatStickerLayout";
import GroupSearchBar from "../group/GroupSearchBar";
import GroupWallpaper, {
  getCachedWallpaper,
  cacheWallpaper,
} from "../group/GroupWallpaper";
import {
  ConfirmDialog,
  dayKey,
  formatDayLabel,
  isVideo,
  toDate,
  uploadToCloudinary,
} from "./chat-shared";
import "./chat-window.css";

const ProfileModal = dynamic(() => import("../profile-modal/ProfileModal"));
const UserProfileModal = dynamic(() => import("../profile-modal/UserProfileModal"));
const MediaGallery = dynamic(() => import("../media-gallery/MediaGallery"));
const ForwardPicker = dynamic(
  () => import("@/components/molecules/forward-picker/ForwardPicker")
);

const NEAR_BOTTOM_THRESHOLD = 120;
const GROUP_GAP_MS = 5 * 60 * 1000;
const PRIORITY_TAIL = 8;
const MENU_MARGIN = 8;
const MAX_ANIMATED_DELETES = 4;
const MAX_FRESH_IDS = 100;
const SCROLL_KEYS = [
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
];
const EMPTY_PINS: PinnedItem[] = [];

interface MsgMenuState {
  id: string;
  x: number;
  y: number;
  isMine: boolean;
}

interface MenuPos {
  left: number;
  top: number;
}

type ConfirmState =
  | { kind: "message"; id: string }
  | { kind: "bulk"; ids: string[] }
  | { kind: "chat" }
  | { kind: "block"; peerId: string }
  | null;

type Row =
  | { type: "date"; key: string; label: string }
  | {
    type: "msg";
    m: any;
    isFirstInGroup: boolean;
    isLastInGroup: boolean;
    priority: boolean;
  };

type UserData = ReturnType<typeof useUser>;

function samePins(a: PinnedItem[], b: PinnedItem[]) {
  return (
    a.length === b.length &&
    a.every((p, i) => p.id === b[i].id && p.text === b[i].text)
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
}

function isBlobUrl(url: unknown): url is string {
  return typeof url === "string" && url.startsWith("blob:");
}

function buildPinText(m: any): string {
  if (m.text) return m.text;
  if (m.voiceUrl) return "🎤 Voice message";
  if (m.imageUrl) {
    const sticker = CUSTOM_EMOJIS.find((e) => e.url === m.imageUrl);
    if (sticker) return `::${sticker.id}::`;
  }
  return "📷 Photo";
}

function getConfirmCopy(confirm: NonNullable<ConfirmState>) {
  switch (confirm.kind) {
    case "message":
      return {
        title: "Delete message?",
        description:
          "This action cannot be undone. The message will be permanently removed for everyone.",
      };
    case "bulk":
      return {
        title: `Delete ${confirm.ids.length} ${confirm.ids.length === 1 ? "message" : "messages"}?`,
        description:
          "This action cannot be undone. The selected messages will be permanently removed for everyone.",
      };
    case "chat":
      return {
        title: "Delete chat?",
        description:
          "This will permanently delete the entire conversation. This action cannot be undone.",
      };
    case "block":
      return {
        title: "Block this user?",
        description: "You won’t be able to send messages or call each other while the block is active. Your chat history stays available.",
      };
  }
}

function useScrollLock(
  ref: React.RefObject<HTMLDivElement | null>,
  locked: boolean
) {
  useEffect(() => {
    const el = ref.current;
    if (!locked || !el) return;

    const lockedTop = el.scrollTop;

    const isAllowed = (target: EventTarget | null) => {
      const node = target as HTMLElement | null;
      if (!node || !(node instanceof Node)) return true;
      if (!el.contains(node)) return true;
      return Boolean(node.closest?.("[data-allow-scroll]"));
    };

    const blockScroll = (e: Event) => {
      if (isAllowed(e.target)) return;
      e.preventDefault();
    };
    const blockKeys = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (SCROLL_KEYS.includes(e.key)) e.preventDefault();
    };
    const blockScrollbar = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      if (e.clientX > rect.left + el.clientWidth) e.preventDefault();
    };
    const restore = () => {
      if (el.scrollTop !== lockedTop) el.scrollTop = lockedTop;
    };

    window.addEventListener("wheel", blockScroll, { passive: false, capture: true });
    window.addEventListener("touchmove", blockScroll, { passive: false, capture: true });
    el.addEventListener("mousedown", blockScrollbar, true);
    el.addEventListener("scroll", restore);
    window.addEventListener("keydown", blockKeys, true);
    return () => {
      window.removeEventListener("wheel", blockScroll, true);
      window.removeEventListener("touchmove", blockScroll, true);
      el.removeEventListener("mousedown", blockScrollbar, true);
      el.removeEventListener("scroll", restore);
      window.removeEventListener("keydown", blockKeys, true);
    };
  }, [ref, locked]);
}

function useFileDrop(onFile: (file: File) => void) {
  const [isDragging, setIsDragging] = useState(false);
  const counter = useRef(0);
  const onFileRef = useRef(onFile);

  useLayoutEffect(() => {
    onFileRef.current = onFile;
  });

  const onDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes("Files")) {
      counter.current++;
      setIsDragging(true);
    }
  }, []);

  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    counter.current = Math.max(0, counter.current - 1);
    if (counter.current === 0) setIsDragging(false);
  }, []);

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    counter.current = 0;
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith("image/") || file.type.startsWith("video/"))) {
      onFileRef.current(file);
    }
  }, []);

  return {
    isDragging,
    handlers: { onDragEnter, onDragLeave, onDragOver, onDrop },
  };
}

const Lightbox = memo(function Lightbox({
  url,
  onClose,
}: {
  url: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90"
      onClick={onClose}
    >
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <a
          href={url}
          download
          target={readChatMediaReference(url) ? undefined : "_blank"}
          rel="noreferrer"
          aria-label="Download"
          onClick={(e) => e.stopPropagation()}
          className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
        >
          <Download size={16} />
        </a>
        <button
          onClick={onClose}
          aria-label="Close"
          className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
        >
          <X size={16} />
        </button>
      </div>
      {isVideo(url) ? (
        <video
          src={url}
          controls
          autoPlay
          className="lightbox-img max-w-[90vw] max-h-[90vh] rounded-xl shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <img
          src={url}
          alt="photo"
          className="lightbox-img max-w-[90vw] max-h-[90vh] object-contain rounded-xl shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        />
      )}
    </div>
  );
});

interface MessageContextMenuProps {
  anchor: MsgMenuState;
  message: any;
  isSaved: boolean;
  isPinned: boolean;
  copied: boolean;
  linkTarget?: MessageTarget;
  onEdit: (m: any) => void;
  onReply: (m: any) => void;
  onCopy: (m: any) => void;
  onPin: (m: any) => void;
  onForward: (m: any) => void;
  onSave: (m: any) => void;
  onSelect: (m: any) => void;
  onDelete: (m: any) => void;
  onRemind?: () => void;
  onReport?: () => void;
}

function MessageContextMenu({
  anchor,
  message,
  isSaved,
  isPinned,
  copied,
  linkTarget,
  onEdit,
  onReply,
  onCopy,
  onPin,
  onForward,
  onSave,
  onSelect,
  onDelete,
  onRemind,
  onReport,
}: MessageContextMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<MenuPos | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = anchor.x;
    if (left + width > vw - MENU_MARGIN) left = anchor.x - width;
    left = clamp(left, MENU_MARGIN, Math.max(MENU_MARGIN, vw - width - MENU_MARGIN));

    let top = anchor.y;
    if (top + height > vh - MENU_MARGIN) top = anchor.y - height;
    top = clamp(top, MENU_MARGIN, Math.max(MENU_MARGIN, vh - height - MENU_MARGIN));

    setPos((prev) =>
      prev && prev.left === left && prev.top === top ? prev : { left, top }
    );
  }, [anchor, copied, isPinned]);

  return createPortal(
    <div
      ref={ref}
      className="msg-ctx-menu fixed z-[1000] min-w-[168px] rounded-2xl bg-[#0d0b17]/95 border border-white/[0.08] shadow-2xl shadow-black/60 overflow-hidden"
      style={{
        left: pos?.left ?? anchor.x,
        top: pos?.top ?? anchor.y,
        visibility: pos ? "visible" : "hidden",
      }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {anchor.isMine && message.text && !message.imageUrl && (
        <button className="ctx-item text-zinc-300" onClick={() => onEdit(message)}>
          <Pencil size={14} className="text-zinc-500" />
          Edit message
        </button>
      )}
      <button className="ctx-item text-zinc-300" onClick={() => onReply(message)}>
        <CornerUpLeft size={14} className="text-zinc-500" />
        Reply
      </button>
      {message.text && (
        <button className="ctx-item text-zinc-300" onClick={() => onCopy(message)}>
          <Copy size={14} className="text-zinc-500" />
          {copied ? "Copied!" : "Copy text"}
        </button>
      )}
      {linkTarget && <CopyMessageLink target={linkTarget} className="ctx-item text-zinc-300" />}
      <button className="ctx-item text-zinc-300" onClick={() => onPin(message)}>
        {isPinned ? (
          <PinOff size={14} className="text-zinc-500" />
        ) : (
          <Pin size={14} className="text-zinc-500" />
        )}
        {isPinned ? "Unpin" : "Pin message"}
      </button>
      <button className="ctx-item text-zinc-300" onClick={() => onForward(message)}>
        <Forward size={14} className="text-zinc-500" />
        Forward
      </button>
      {onRemind && (
        <button type="button" className="ctx-item text-zinc-300" onClick={onRemind}>
          <ReminderBell size={14} className="text-zinc-500" />
          Remind me
        </button>
      )}
      {onReport && <ReportButton onClick={onReport} className="ctx-item text-zinc-300" />}
      {!isSaved && (
        <button className="ctx-item text-zinc-300" onClick={() => onSave(message)}>
          <Bookmark size={14} className="text-zinc-500" />
          Save to {SAVED_CHAT_TITLE}
        </button>
      )}
      {anchor.isMine && !message.pending && (
        <button className="ctx-item text-zinc-300" onClick={() => onSelect(message)}>
          <CheckSquare size={14} className="text-zinc-500" />
          Select
        </button>
      )}
      {anchor.isMine && (
        <>
          <div className="ctx-divider" />
          <button className="ctx-item text-red-400" onClick={() => onDelete(message)}>
            <Trash2 size={14} className="text-red-400/60" />
            Delete
          </button>
        </>
      )}
    </div>,
    document.body
  );
}

interface ChatHeaderProps {
  chatId: string;
  isSaved: boolean;
  otherUser: UserData;
  isTyping: boolean;
  hasWallpaper: boolean;
  onOpenProfile: () => void;
  onSearch: () => void;
  onGoToMessage: GalleryMessageJump;
  onCall: (type: "audio" | "video") => void;
  onPickWallpaper: () => void;
  onRemoveWallpaper: () => void;
  onDeleteChat: () => void;
  contactBlocked: boolean;
  onToggleBlock?: () => void;
}

const ChatHeader = memo(function ChatHeader({
  chatId,
  isSaved,
  otherUser,
  isTyping,
  hasWallpaper,
  onOpenProfile,
  onSearch,
  onGoToMessage,
  onCall,
  onPickWallpaper,
  onRemoveWallpaper,
  onDeleteChat,
  contactBlocked,
  onToggleBlock,
}: ChatHeaderProps) {
  const isLightTheme = useThemeStore((state) => state.mode === "light");
  const [menuOpen, setMenuOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("click", handleClick);
    return () => window.removeEventListener("click", handleClick);
  }, [menuOpen]);

  const closeAnd = (fn: () => void) => () => {
    setMenuOpen(false);
    fn();
  };

  const presenceStatus = usePresenceStatus(isSaved ? null : otherUser);
  const online = presenceStatus === "Online";
  const gift = otherUser?.featuredGift ? GIFTS[otherUser.featuredGift] : undefined;

  return (
    <div className="h-14 flex items-center justify-between px-5">
      {isSaved ? (
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center text-white ring-1 ring-white/[0.08] shrink-0"
            style={{ background: "linear-gradient(135deg, #7c5cff 0%, #5b3df0 100%)" }}
          >
            <Bookmark size={17} strokeWidth={2.2} />
          </div>
          <div className="flex flex-col items-start min-w-0">
            <span
              className="text-sm font-semibold text-white/80 leading-tight"
              style={{ color: isLightTheme ? "#1f2937" : undefined }}
            >
              {SAVED_CHAT_TITLE}
            </span>
            <span
              className="text-[11px] leading-tight text-zinc-500"
              style={{ color: isLightTheme ? "#64748b" : undefined }}
            >
              Only you can see this chat
            </span>
          </div>
        </div>
      ) : (
        <button
          onClick={onOpenProfile}
          className="flex items-center gap-3 cursor-pointer group"
        >
          <div className="relative shrink-0">
            {otherUser?.avatar ? (
              <img
                src={otherUser.avatar}
                alt={otherUser.username ?? "User"}
                width={36}
                height={36}
                decoding="async"
                className="w-9 h-9 rounded-full object-cover ring-1 ring-white/[0.08]"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#522fb7]/30 flex items-center justify-center text-sm font-semibold text-white/80 ring-1 ring-white/[0.08]">
                {(otherUser?.username?.[0] ?? "?").toUpperCase()}
              </div>
            )}
            {online && (
              <span className="absolute right-0 bottom-0 w-2.5 h-2.5 rounded-full bg-[#34D399] border-2 border-[#0d0b17]" />
            )}
          </div>

          <div className="flex flex-col items-start min-w-0">
            <span
              className="flex items-center gap-1.5 text-sm font-semibold text-white/80 group-hover:text-white transition-colors leading-tight"
              style={{ color: isLightTheme ? "#1f2937" : undefined }}
            >
              {otherUser?.username ?? "..."}
              {gift && otherUser?.featuredGift && (
                <img
                  src={gift.imageUrl}
                  alt={gift.name}
                  title={gift.name}
                  width={16}
                  height={16}
                  decoding="async"
                  className="shrink-0 w-4 h-4 object-contain"
                  style={{
                    filter: `drop-shadow(0 0 3px ${RARITY_COLORS[gift.rarity]}90)`,
                  }}
                />
              )}
            </span>

            {otherUser && (
              <span className="text-[11px] leading-tight">
                {isTyping && !contactBlocked ? (
                  <span className="flex items-center gap-1 text-[#a893ff]">
                    typing
                    <span className="typing-dots">
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </span>
                  </span>
                ) : online ? (
                  <span className="text-[#34D399]">Online</span>
                ) : (
                  <span
                    className="text-zinc-500"
                    style={{ color: isLightTheme ? "#64748b" : undefined }}
                  >
                    {presenceStatus}
                  </span>
                )}
              </span>
            )}
          </div>
        </button>
      )}

      <div className="flex items-center gap-1">
        <button
          onClick={onSearch}
          title="Search messages"
          aria-label="Search messages"
          className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
        >
          <Search size={16} />
        </button>
        {!isSaved && !contactBlocked && (
          <>
            <button
              onClick={() => onCall("audio")}
              title="Voice call"
              aria-label="Voice call"
              className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-colors cursor-pointer"
            >
              <Phone size={16} />
            </button>
            <button
              onClick={() => onCall("video")}
              title="Video call"
              aria-label="Video call"
              className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-[#a893ff] hover:bg-[#7c5cff]/10 transition-colors cursor-pointer"
            >
              <Video size={16} />
            </button>
          </>
        )}

        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Chat menu"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <MoreVertical size={16} />
          </button>
          {galleryOpen && (
            <MediaGallery chatId={chatId} onGoToMessage={onGoToMessage} onClose={() => setGalleryOpen(false)} />
          )}
          {menuOpen && (
            <div className="msg-ctx-menu absolute right-0 top-10 w-48 rounded-xl bg-[#0d0b17] border border-white/[0.08] shadow-xl shadow-black/40 overflow-hidden z-50">
              <button className="ctx-item text-zinc-300" onClick={closeAnd(onSearch)}>
                <Search size={14} className="text-zinc-500" />
                Search messages
              </button>
              <button
                className="ctx-item text-zinc-300"
                onClick={closeAnd(() => setGalleryOpen(true))}
              >
                <ImageIcon size={14} className="text-zinc-500" />
                Media gallery
              </button>
              <button
                className="ctx-item text-zinc-300"
                onClick={closeAnd(onPickWallpaper)}
              >
                <ImagePlus size={14} className="text-zinc-500" />
                Change wallpaper
              </button>
              {hasWallpaper && (
                <button
                  className="ctx-item text-zinc-300"
                  onClick={closeAnd(onRemoveWallpaper)}
                >
                  <ImageOff size={14} className="text-zinc-500" />
                  Remove wallpaper
                </button>
              )}
              {!isSaved && (
                <>
                  <div className="ctx-divider" />
                  {onToggleBlock && (
                    <button type="button" className="ctx-item text-zinc-300" onClick={closeAnd(onToggleBlock)}>
                      <Ban size={14} className="text-zinc-500" aria-hidden="true" />
                      {contactBlocked ? "Unblock user" : "Block user"}
                    </button>
                  )}
                  <button
                    className="ctx-item text-red-400"
                    onClick={closeAnd(onDeleteChat)}
                  >
                    <Trash2 size={14} className="text-red-400/60" />
                    Delete chat
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export default function ChatWindow() {
  const chatId = useChatStore((s) => s.activeChatId);
  const chatSummary = useChatStore((s) => chatId ? s.chats.find((chat) => chat.id === chatId) : undefined);
  const isLightTheme = useThemeStore((state) => state.mode === "light");
  const markOpened = useChatStore((s) => s.markOpened);
  const isWindowVisible = useWindowVisibilityStore((s) => s.isVisible);

  const [messages, setMessages] = useState<any[]>([]);
  const [messageScope, setMessageScope] = useState<string | null>(null);
  const [myUid, setMyUid] = useState<string | null>(null);
  const outbox = usePersonalOutbox((state) => state.messages);
  const pendingMessages = useMemo(() => outbox.filter(
    (message) => message.chatId === chatId && message.senderId === myUid
  ), [outbox, chatId, myUid]);
  const [isTyping, setIsTyping] = useState(false);
  const [replyMessage, setReplyMessage] = useState<any | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [sharedProfile, setSharedProfile] = useState<User | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [pickerOpenId, setPickerOpenId] = useState<string | null>(null);
  const [pickerExpanded, setPickerExpanded] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [msgMenu, setMsgMenu] = useState<MsgMenuState | null>(null);
  const [pinnedMessages, setPinnedMessages] = useState<PinnedItem[]>(EMPTY_PINS);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [wallpaper, setWallpaper] = useState<any>(null);
  const [firstUnreadId, setFirstUnreadId] = useState<string | null>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [forwardData, setForwardData] = useState<any | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [loadedChatId, setLoadedChatId] = useState<string | null>(null);
  const isInitialLoadComplete = !!chatId && loadedChatId === chatId;

  const { store, selectionMode } = useMessageSelection();

  const otherUid = useMemo(() => {
    if (!chatId || !myUid || chatId === getSavedChatId(myUid)) return null;
    const [uid1, uid2] = chatId.split("_");
    return uid1 === myUid ? uid2 : uid1;
  }, [chatId, myUid]);

  const blockScope = myUid && otherUid ? `${myUid}/${otherUid}` : null;
  const [blockStatus, setBlockStatus] = useState<{ scope: string; blocked: boolean } | null>(null);
  const pendingBlockScopes = useRef(new Set<string>());
  const [blockPending, setBlockPending] = useState<string | null>(null);
  const [contactError, setContactError] = useState<{ chatId: string; message: string } | null>(null);
  const blockKnown = blockScope !== null && blockStatus?.scope === blockScope;
  const contactBlocked = blockKnown && blockStatus.blocked;

  useEffect(() => {
    if (!myUid || !otherUid || !blockScope) return;
    return subscribeToUserBlock(myUid, otherUid,
      (blocked) => {
        if (!pendingBlockScopes.current.has(blockScope)) setBlockStatus({ scope: blockScope, blocked });
      },
      () => setBlockStatus((current) => current?.scope === blockScope ? null : current),
    );
  }, [myUid, otherUid, blockScope]);

  const changeBlock = useCallback(async (peer: string, blocked: boolean) => {
    if (!myUid || peer !== otherUid || !blockScope || !chatId ||
        auth.currentUser?.uid !== myUid || pendingBlockScopes.current.has(blockScope)) return;
    pendingBlockScopes.current.add(blockScope);
    setBlockPending(blockScope);
    setContactError(null);
    try {
      await setUserBlock(myUid, peer, blocked);
      setBlockStatus((current) => current?.scope === blockScope ? { scope: blockScope, blocked } : current);
    } catch {
      setContactError({ chatId, message: "Couldn’t update the block. Try again." });
    } finally {
      pendingBlockScopes.current.delete(blockScope);
      setBlockPending((current) => current === blockScope ? null : current);
    }
  }, [myUid, otherUid, blockScope, chatId]);

  function toggleBlock() {
    if (!otherUid || !blockKnown || blockPending === blockScope) return;
    if (contactBlocked) void changeBlock(otherUid, false);
    else setConfirm({ kind: "block", peerId: otherUid });
  }

  const otherUser = useUser(otherUid);
  const mentionUsername = otherUser?.username;
  const mentionAvatar = otherUser?.avatar;
  const mentionCandidates = useMemo(() => (
    otherUid && typeof mentionUsername === "string"
      ? [{ id: otherUid, username: mentionUsername, avatar: mentionAvatar }]
      : []
  ), [otherUid, mentionUsername, mentionAvatar]);
  const myProfile = useUser(myUid);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const observeTimelineRow = useTimelineRowViewport(chatScrollRef);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<ComposerHandle | null>(null);

  const messagesRef = useRef<any[]>([]);
  const isNearBottom = useRef(true);
  const unreadComputedForChat = useRef<string | null>(null);
  const activeChatIdRef = useRef<string | null>(chatId);
  const confirmedMessageIdsRef = useRef<Set<string>>(new Set());
  const scrollIntentRef = useRef<"initial" | "follow" | "force" | null>(null);
  const olderRequestRef = useRef<symbol | null>(null);
  const reachedStartRef = useRef(false);
  const readReceiptIdsRef = useRef<Set<string>>(new Set());
  const preserveScrollRef = useRef<TimelineAnchor | null>(null);
  const callBusyRef = useRef(false);
  const scrollLockedRef = useRef(false);
  const loadOlderRef = useRef<() => Promise<void>>(async () => { });
  const copiedIdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollLocked = Boolean(msgMenu) || Boolean(pickerOpenId);
  const isSaved = !!chatId && !!myUid && chatId === getSavedChatId(myUid);

  const callCtxRef = useRef({ isSaved, myUid, chatId, otherUser, myProfile, contactBlocked });

  useLayoutEffect(() => {
    activeChatIdRef.current = chatId;
  }, [chatId]);

  useLayoutEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useLayoutEffect(() => {
    scrollLockedRef.current = scrollLocked;
  }, [scrollLocked]);

  useLayoutEffect(() => {
    callCtxRef.current = { isSaved, myUid, chatId, otherUser, myProfile, contactBlocked };
  });

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => setMyUid(u?.uid || null));
  }, []);

  useEffect(() => {
    return () => {
      if (copiedIdTimeoutRef.current) clearTimeout(copiedIdTimeoutRef.current);
      if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    const preview = chatPreview.get(myUid, chatId);
    setMessages(preview ?? []);
    setMessageScope(preview ? `${chatId}:${myUid}` : null);
    setProfileOpen(false);
    setProfileUserId(null);
    setSharedProfile(null);
    setFirstUnreadId(null);
    setShowScrollButton(false);
    setIsTyping(false);
    setReplyMessage(null);
    setEditingId(null);
    setPickerOpenId(null);
    setMsgMenu(null);
    setReportTarget(null);
    setConfirm(null);
    setPinnedMessages(EMPTY_PINS);
    setFreshIds(new Set());
    store.clear();
    setWallpaper(chatId ? getCachedWallpaper(chatId) : null);
    unreadComputedForChat.current = null;
    isNearBottom.current = true;
    confirmedMessageIdsRef.current = new Set();
    scrollIntentRef.current = preview?.length ? "initial" : null;
    setHasMoreMessages(false);
    setIsLoadingOlder(false);
    setLoadedChatId(null);
    olderRequestRef.current = null;
    reachedStartRef.current = false;
    readReceiptIdsRef.current = new Set();
    preserveScrollRef.current = null;
  }, [chatId, myUid, store]);

  useEffect(() => {
    if (!chatId || !myUid) return;
    const unsub = subscribeToMessages(
      chatId,
      (msgs, hasMore, hasPendingWrites) => {
        if (activeChatIdRef.current !== chatId || auth.currentUser?.uid !== myUid) return;
        setHasMoreMessages(hasMore && !reachedStartRef.current);

        const isFirstLoadForThisChat = unreadComputedForChat.current !== chatId;
        const prevIds = confirmedMessageIdsRef.current;
        const nextIds = new Set<string>();
        const added: string[] = [];
        let hasNewConfirmedMessage = false;
        for (const m of msgs) {
          nextIds.add(m.id);
          if (!prevIds.has(m.id)) {
            hasNewConfirmedMessage = true;
            if (m.senderId !== myUid) added.push(m.id);
          }
        }
        confirmedMessageIdsRef.current = nextIds;

        if (isFirstLoadForThisChat) {
          scrollIntentRef.current = isNearBottom.current ? "initial" : null;
          unreadComputedForChat.current = chatId;
          setLoadedChatId(chatId);
          const firstUnread = msgs.find(
            (m) => m.senderId !== myUid && !(m.readBy || []).includes(myUid)
          );
          setFirstUnreadId(firstUnread ? firstUnread.id : null);
        } else {
          if (hasNewConfirmedMessage && isNearBottom.current) {
            scrollIntentRef.current = "follow";
          }
          if (added.length) {
            setFreshIds((prev) => {
              const next = new Set(prev);
              added.forEach((id) => next.add(id));
              if (next.size > MAX_FRESH_IDS) {
                for (const id of next) {
                  if (next.size <= MAX_FRESH_IDS) break;
                  next.delete(id);
                }
              }
              return next;
            });
          }
        }

        if (!hasPendingWrites) chatPreview.remember(myUid, chatId, msgs);
        setMessages((previous) => isFirstLoadForThisChat ? msgs : mergeLiveTimeline(previous, msgs, prevIds, hasMore));
        setMessageScope(`${chatId}:${myUid}`);

      },
      undefined,
      (error) => {
        if (activeChatIdRef.current === chatId && auth.currentUser?.uid === myUid) {
          if ("code" in error && error.code === "permission-denied") {
            chatPreview.remember(myUid, chatId, []);
            setMessages([]);
            setMessageScope(null);
            setLoadedChatId(null);
            setHasMoreMessages(false);
          }
          console.error("Message listener failed:", error);
        }
      }
    );
    return () => unsub();
  }, [chatId, myUid]);

  const isMessageScopeCurrent = messageScope !== null && messageScope === `${chatId}:${myUid}`;
  const messagesAreCurrent = isMessageScopeCurrent && isInitialLoadComplete;

  useEffect(() => {
    if (!messagesAreCurrent || !pendingMessages.length) return;
    const confirmedIds = new Set(messages.map((message) => message.id));
    usePersonalOutbox.getState().confirm((message) =>
      message.chatId === chatId && message.senderId === myUid && confirmedIds.has(message.id));
  }, [chatId, messages, messagesAreCurrent, myUid, pendingMessages]);

  useConversationUnread(
    "chat", chatId, myUid, isWindowVisible,
    messagesAreCurrent ? messages.at(-1) : null,
    chatSummary?.unreadCount ?? 0, chatSummary?.unreadMentionCount ?? 0,
  );

  useEffect(() => {
    if (!chatId || !myUid || !isWindowVisible || !messagesAreCurrent ||
        !canMarkConversationRead("chat", chatId, myUid)) return;
    const receipts = readReceiptIdsRef.current;
    for (const m of messages) {
      if (
        m.senderId === myUid ||
        receipts.has(m.id) ||
        (m.readBy || []).includes(myUid)
      ) {
        continue;
      }
      const id = m.id as string;
      receipts.add(id);
      markMessageRead(chatId, id, myUid).catch((error) => {
        receipts.delete(id);
        if (canMarkConversationRead("chat", chatId, myUid)) console.warn("Couldn’t mark message as read:", error);
      });
    }
  }, [messages, chatId, myUid, isWindowVisible, messagesAreCurrent]);

  useEffect(() => {
    if (!chatId || !myUid) return;
    const unsub = onSnapshot(doc(db, "chats", chatId), (snap) => {
      if (activeChatIdRef.current !== chatId) return;
      const data = snap.data();

      const typing = data?.typing
        ? Object.entries(data.typing).some(([uid, val]) => val && uid !== myUid)
        : false;
      setIsTyping((prev) => (prev === typing ? prev : typing));

      const pins = readPins(data);
      setPinnedMessages((prev) => (samePins(prev, pins) ? prev : pins));

      const wp = data?.wallpaper || null;
      cacheWallpaper(chatId, wp);
      setWallpaper((prev: any) =>
        (prev?.url ?? null) === (wp?.url ?? null) ? prev : wp
      );
    });
    return () => unsub();
  }, [chatId, myUid]);

  useEffect(() => {
    if (!chatId || !myUid) return;
    markOpened(chatId);
  }, [chatId, myUid, markOpened]);

  const handleScroll = useCallback(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < NEAR_BOTTOM_THRESHOLD;
    if (isNearBottom.current === nearBottom) return;
    isNearBottom.current = nearBottom;
    setShowScrollButton(!nearBottom);
  }, []);

  const loadOlder = useCallback(async () => {
    if (!chatId) return;
    if (olderRequestRef.current || !hasMoreMessages) return;
    const oldest = messagesRef.current[0];
    if (!oldest) return;

    const request = Symbol();
    olderRequestRef.current = request;
    setIsLoadingOlder(true);

    try {
      const { messages: older, hasMore } = await loadOlderMessages(chatId, oldest);
      if (olderRequestRef.current !== request || activeChatIdRef.current !== chatId) return;
      if (!hasMore) reachedStartRef.current = true;
      setHasMoreMessages(hasMore);
      if (older.length) {
        const anchorMessage = messagesRef.current.find((message) => !message.deleted);
        preserveScrollRef.current = captureTimelineAnchor(
          chatScrollRef.current,
          anchorMessage ? getTimelineRow(document.getElementById(`msg-${anchorMessage.id}`)) : null
        );
        setMessages((previous) => prependTimelinePage(previous, older));
      }
    } catch (err) {
      console.error("Load older failed:", err);
    } finally {
      if (olderRequestRef.current === request) {
        olderRequestRef.current = null;
        setIsLoadingOlder(false);
      }
    }
  }, [chatId, hasMoreMessages]);

  useLayoutEffect(() => {
    loadOlderRef.current = loadOlder;
  }, [loadOlder]);

  useEffect(() => {
    const root = chatScrollRef.current;
    const target = topSentinelRef.current;
    if (!root || !target || !hasMoreMessages) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !scrollLockedRef.current) loadOlderRef.current();
      },
      { root, rootMargin: "200px 0px 0px 0px" }
    );
    io.observe(target);
    return () => io.disconnect();
  }, [chatId, hasMoreMessages, messages.length, scrollLocked]);

  useLayoutEffect(() => {
    restoreTimelineAnchor(chatScrollRef.current, preserveScrollRef.current);
    preserveScrollRef.current = null;
  }, [messages, isLoadingOlder]);

  const scrollToBottom = useCallback((smooth = false) => {
    if (scrollLockedRef.current) return;
    const el = chatScrollRef.current;
    if (!el) return;
    if (smooth) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    else el.scrollTop = el.scrollHeight;
  }, []);

  const handleMediaLoad = useCallback(() => {
    if (isNearBottom.current) scrollToBottom();
  }, [scrollToBottom]);

  useLayoutEffect(() => {
    if (!chatId || !isMessageScopeCurrent) return;
    const intent = scrollIntentRef.current;
    if (!intent) return;
    if (scrollLockedRef.current && intent !== "initial") {
      scrollIntentRef.current = null;
      return;
    }
    if (intent === "initial" || intent === "force" || isNearBottom.current) {
      scrollToBottom();
      isNearBottom.current = true;
      setShowScrollButton(false);
    }
    scrollIntentRef.current = null;
  }, [chatId, isMessageScopeCurrent, messages, pendingMessages, scrollToBottom]);

  useEffect(() => {
    document.body.style.overflow = profileOpen || lightboxUrl ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [profileOpen, lightboxUrl]);

  useEffect(() => {
    if (!pickerOpenId && !msgMenu) return;
    const closePopups = () => {
      setPickerOpenId(null);
      setPickerExpanded(false);
      setMsgMenu(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopups();
    };
    window.addEventListener("click", closePopups);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("resize", closePopups);
    window.addEventListener("scroll", closePopups, true);
    return () => {
      window.removeEventListener("click", closePopups);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", closePopups);
      window.removeEventListener("scroll", closePopups, true);
    };
  }, [pickerOpenId, msgMenu]);

  useScrollLock(chatScrollRef, scrollLocked);

  const closeLightbox = useCallback(() => setLightboxUrl(null), []);
  const openLightbox = useCallback((url: string) => setLightboxUrl(url), []);
  const cancelEdit = useCallback(() => setEditingId(null), []);
  const cancelReply = useCallback(() => setReplyMessage(null), []);
  const expandPicker = useCallback(() => setPickerExpanded(true), []);
  const closeProfile = useCallback(() => {
    setProfileOpen(false);
    setProfileUserId(null);
  }, []);
  const openProfile = useCallback((userId?: string) => {
    const targetUserId = userId ?? otherUser?.id;
    if (typeof targetUserId !== "string" || !targetUserId) return;
    setProfileUserId(targetUserId);
    setProfileOpen(true);
  }, [otherUser?.id]);

  const closeSharedProfile = useCallback(() => setSharedProfile(null), []);
  const startChatWithUser = useCallback(async (userId: string) => {
    if (!myUid || userId === myUid) {
      closeSharedProfile();
      return;
    }
    try {
      const nextChatId = await createOrGetChat(myUid, userId);
      useChatStore.getState().setActiveChat(nextChatId);
      setSharedProfile((current) => current?.id === userId ? null : current);
    } catch (error) {
      console.error("Open shared profile chat failed:", error);
    }
  }, [myUid, closeSharedProfile]);

  const handleDropFile = useCallback((file: File) => {
    composerRef.current?.attachFile(file);
  }, []);

  const { isDragging: isDraggingFile, handlers: dropHandlers } =
    useFileDrop(handleDropFile);

  const sendPending = useCallback(async (id: string, retry: boolean) => {
    const outbox = usePersonalOutbox.getState();
    const message = outbox.messages.find((entry) => entry.id === id);
    if (!message || auth.currentUser?.uid !== message.senderId || message.sendFailed !== retry) return;
    if (retry) outbox.setFailed(message, false);

    try {
      let upload = message.upload;
      if (message.file && !readChatMediaReference(upload?.url)) {
        const attachment = await prepareChatAttachment(message.file);
        if (auth.currentUser?.uid !== message.senderId) return;
        upload = await uploadPrivateChatMedia(attachment, message.chatId, attachment.type.startsWith("video/") ? "video" : "image");
        if (!upload.url) throw new Error("Missing attachment URL");
        await outbox.saveUpload(message, upload);
      }
      if (auth.currentUser?.uid !== message.senderId) return;
      await sendMessage(
        message.chatId,
        message.senderId,
        message.text,
        message.replyTo,
        upload?.url,
        upload?.width,
        upload?.height,
        message.id,
      );
      await outbox.remove(message);
      setContactError((current) => current?.chatId === message.chatId ? null : current);
    } catch (error) {
      if (error instanceof ContactRateLimitError) setContactError({ chatId: message.chatId, message: error.message });
      else console.error("Send failed:", error);
      outbox.setFailed(message, true);
    }
  }, []);

  const handleRetry = useCallback((id: string) => {
    if (!contactBlocked) void sendPending(id, true);
  }, [contactBlocked, sendPending]);

  const handleSend = useCallback(({ text, file, previewUrl, isVideo }: SendPayload) => {
    if (contactBlocked || !chatId || !myUid || auth.currentUser?.uid !== myUid) {
      if (isBlobUrl(previewUrl)) URL.revokeObjectURL(previewUrl);
      return;
    }
    const id = doc(collection(db, "chats", chatId, "messages")).id;
    const saved = usePersonalOutbox.getState().add({
      id,
      chatId,
      senderId: myUid,
      text,
      file,
      imageUrl: previewUrl ?? (file ? URL.createObjectURL(file) : undefined),
      isLocalVideo: isVideo,
      replyTo: replyMessage ? {
        id: replyMessage.id,
        text: replyMessage.text,
        imageUrl: replyMessage.imageUrl,
        senderId: replyMessage.senderId,
      } : null,
      createdAt: new Date(),
      pending: true,
      sendFailed: false,
    });
    setReplyMessage(null);
    isNearBottom.current = true;
    scrollIntentRef.current = "force";
    void saved.then(() => sendPending(id, false));
  }, [chatId, contactBlocked, myUid, replyMessage, sendPending]);

  const handleVoiceSend = useCallback(
    async (r: { audioUrl: string; duration: number; waveform: number[]; chatId?: string }) => {
      if (contactBlocked || !chatId || !myUid || r.chatId !== chatId || auth.currentUser?.uid !== myUid) return;
      const currentReply = replyMessage;
      setReplyMessage(null);
      isNearBottom.current = true;
      scrollIntentRef.current = "force";
      try {
        await sendVoiceMessage(
          chatId,
          myUid,
          currentReply,
          r.audioUrl,
          r.duration,
          r.waveform
        );
      } catch (err) {
        if (err instanceof ContactRateLimitError) setContactError({ chatId, message: err.message });
        else console.error("Voice send failed:", err);
      }
    },
    [chatId, contactBlocked, myUid, replyMessage]
  );

  const handleReply = useCallback((m: any) => {
    setReplyMessage(m);
    composerRef.current?.focus();
  }, []);

  const handleReact = useCallback(
    async (messageId: string, token: string) => {
      if (!chatId || !myUid) return;
      setPickerOpenId(null);
      setPickerExpanded(false);

      const target = messagesRef.current.find((m) => m.id === messageId);
      if (!target) return;

      const previous: Record<string, string[]> = target.reactions || {};
      const hadThis = (previous[token] ?? []).includes(myUid);

      const next: Record<string, string[]> = {};
      for (const [key, uids] of Object.entries(previous)) {
        next[key] = uids.filter((uid) => uid !== myUid);
      }
      if (!hadThis) next[token] = [...(next[token] ?? []), myUid];

      const applyLocal = (reactions: Record<string, string[]>) => {
        const list = messagesRef.current.map((m) =>
          m.id === messageId ? { ...m, reactions } : m
        );
        messagesRef.current = list;
        setMessages(list);
      };

      applyLocal(next);

      try {
        await toggleReaction(chatId, messageId, token, myUid, previous);
      } catch (err) {
        console.error("Reaction failed:", err);
        applyLocal(previous);
      }
    },
    [chatId, myUid]
  );

  const openPicker = useCallback((e: React.MouseEvent, msgId: string) => {
    e.stopPropagation();
    setPickerOpenId((prev) => (prev === msgId ? null : msgId));
    setPickerExpanded(false);
    setMsgMenu(null);
  }, []);

  const openMsgMenu = useCallback(
    (e: React.MouseEvent, msgId: string, isMine: boolean) => {
      e.preventDefault();
      e.stopPropagation();
      setMsgMenu({ id: msgId, x: e.clientX, y: e.clientY, isMine });
      setPickerOpenId(null);
      setPickerExpanded(false);
    },
    []
  );

  const scrollToMessage = useCallback((id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    const target = el.getClientRects().length ? el : getTimelineRow(el);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("highlight-flash");
    void el.offsetWidth;
    el.classList.add("highlight-flash");
    if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    highlightTimeoutRef.current = setTimeout(() => {
      el.classList.remove("highlight-flash");
      highlightTimeoutRef.current = null;
    }, 1500);
  }, []);

  const goToGalleryMessage = useGalleryMessageJump({
    scope: chatId,
    idPrefix: "msg-",
    rootRef: chatScrollRef,
    timelineRef: messagesRef,
    loadingRef: olderRequestRef,
    loadOlderRef,
    reveal: scrollToMessage,
  });
  const remind = useReminderMenu("chat", chatId);
  useReminderJump("chat", chatId, isInitialLoadComplete, goToGalleryMessage);
  useSearchMessageJump("chat", chatId, isInitialLoadComplete, goToGalleryMessage);

  const submitEdit = useCallback(
    async (id: string, newText: string) => {
      if (!chatId) return;
      try {
        await editMessage(chatId, id, newText);
        setEditingId(null);
      } catch (err) {
        console.error("Edit failed:", err);
      }
    },
    [chatId]
  );

  const startEdit = useCallback((m: any) => {
    setEditingId(m.id);
    setMsgMenu(null);
  }, []);

  const menuReply = useCallback(
    (m: any) => {
      handleReply(m);
      setMsgMenu(null);
    },
    [handleReply]
  );

  const requestDelete = useCallback((m: any) => {
    setMsgMenu(null);
    setConfirm({ kind: "message", id: m.id });
  }, []);

  const startSelect = useCallback(
    (m: any) => {
      store.start(m.id);
      setMsgMenu(null);
    },
    [store]
  );

  const startForward = useCallback((m: any) => {
    setForwardData(m);
    setMsgMenu(null);
  }, []);

  const handlePin = useCallback(
    async (m: any) => {
      if (!chatId) return;
      setMsgMenu(null);
      const isAlreadyPinned = pinnedMessages.some((p) => p.id === m.id);
      try {
        if (isAlreadyPinned) {
          await removePinnedMessage(chatId, m.id);
        } else {
          await addPinnedMessage(chatId, m.id, buildPinText(m));
        }
      } catch (err) {
        console.error("Pin failed:", err);
      }
    },
    [chatId, pinnedMessages]
  );

  const handleUnpin = useCallback(
    async (messageId: string) => {
      if (!chatId) return;
      try {
        await removePinnedMessage(chatId, messageId);
      } catch (err) {
        console.error("Unpin failed:", err);
      }
    },
    [chatId]
  );

  const handleCopy = useCallback(async (m: any) => {
    if (!m.text) return;
    try {
      await navigator.clipboard.writeText(m.text);
    } catch (err) {
      console.error("Copy failed:", err);
      return;
    }
    setCopiedId(m.id);
    setMsgMenu(null);
    if (copiedIdTimeoutRef.current) clearTimeout(copiedIdTimeoutRef.current);
    copiedIdTimeoutRef.current = setTimeout(() => {
      setCopiedId(null);
      copiedIdTimeoutRef.current = null;
    }, 1800);
  }, []);

  const otherUsername = otherUser?.username;

  const buildForwardPayload = useCallback(
    (source: any) => ({
      text: source.text,
      imageUrl: source.imageUrl,
      imageWidth: source.imageWidth ?? null,
      imageHeight: source.imageHeight ?? null,
      voiceUrl: source.voiceUrl,
      duration: source.duration,
      waveform: source.waveform,
      senderId: source.senderId,
      senderName:
        source.senderId === myUid ? "You" : otherUsername || "user",
      chatId: chatId!,
      messageId: source.id,
      forwardedFrom: source.forwardedFrom || null,
    }),
    [chatId, myUid, otherUsername]
  );

  const handleSaveToSaved = useCallback(
    async (m: any) => {
      if (!myUid) return;
      setMsgMenu(null);
      try {
        await forwardMessageToChat(
          getSavedChatId(myUid),
          myUid,
          buildForwardPayload(m)
        );
      } catch (err) {
        console.error("Save to saved messages failed:", err);
      }
    },
    [myUid, buildForwardPayload]
  );

  const forwardWith = useCallback(
    async (send: (payload: ReturnType<typeof buildForwardPayload>) => Promise<unknown>) => {
      if (!forwardData) return;
      try {
        await send(buildForwardPayload(forwardData));
        setForwardData(null);
      } catch (err) {
        console.error("Forward failed:", err);
      }
    },
    [forwardData, buildForwardPayload]
  );

  const handleWallpaperChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file || !chatId) return;
      try {
        const { url } = await uploadToCloudinary(file, "chat_wallpapers");
        await updateDoc(doc(db, "chats", chatId), {
          wallpaper: { url, type: "image" },
        });
      } catch (err) {
        console.error("Wallpaper change failed:", err);
      }
    },
    [chatId]
  );

  const pickWallpaper = useCallback(() => {
    wallpaperInputRef.current?.click();
  }, []);

  const removeWallpaper = useCallback(async () => {
    if (!chatId) return;
    try {
      await updateDoc(doc(db, "chats", chatId), { wallpaper: null });
    } catch (err) {
      console.error("Wallpaper remove failed:", err);
    }
  }, [chatId]);

  const requestDeleteChat = useCallback(() => setConfirm({ kind: "chat" }), []);

  const handleStartCall = useCallback(
    async (type: "audio" | "video") => {
      const { isSaved, myUid, chatId, otherUser, myProfile, contactBlocked } = callCtxRef.current;
      if (isSaved || contactBlocked) return;
      if (!myUid || !chatId || !otherUser?.id || callBusyRef.current || useCallStore.getState().activeCall) return;
      callBusyRef.current = true;
      setContactError(null);
      let pendingCallId: string | undefined;
      try {
        let myName = myProfile?.username || "User";
        let myAvatar: string | null = myProfile?.avatar ?? null;
        if (!myProfile) {
          try {
            const mySnap = await getDoc(doc(db, "users", myUid));
            if (mySnap.exists()) {
              const data = mySnap.data();
              myName = data?.username || myName;
              myAvatar = data?.avatar ?? null;
            }
          } catch (err) {
            console.error("Failed to load own profile for call:", err);
          }
        }

        const call = await createCall({
          callerId: myUid,
          callerName: myName,
          callerAvatar: myAvatar,
          calleeId: otherUser.id,
          calleeName: otherUser.username ?? "User",
          calleeAvatar: otherUser.avatar ?? null,
          chatId,
          type,
        });

        pendingCallId = call.id;
        const token = await fetchLiveKitToken(call.id, call.roomName, myName);
        if (useCallStore.getState().activeCall) return;
        useCallStore.setState({ activeCall: call, livekitToken: token, myUid });
        pendingCallId = undefined;
      } catch (err) {
        if (err instanceof ContactRateLimitError) setContactError({ chatId, message: err.message });
        else {
          console.error("Start call failed:", err);
          setContactError({ chatId, message: "Couldn’t start a call in this chat." });
        }
      } finally {
        if (pendingCallId) void endCall(pendingCallId).catch((err) => console.error("End unstarted call failed:", err));
        callBusyRef.current = false;
      }
    },
    []
  );

  const rows = useMemo<Row[]>(() => {
    const displayed = isMessageScopeCurrent ? messages : [];
    const confirmedIds = new Set(displayed.map((message) => message.id));
    const merged = [...displayed, ...pendingMessages.filter((message) => !confirmedIds.has(message.id))];
    const all = merged.filter((m) => !m.deleted);
    const count = all.length;

    const dates = all.map((m) => toDate(m.createdAt));
    const keys = dates.map((d) => dayKey(d));
    const joined: boolean[] = new Array(Math.max(0, count - 1));
    for (let i = 0; i < count - 1; i++) {
      const a = all[i];
      const b = all[i + 1];
      joined[i] =
        a.type !== "call" &&
        b.type !== "call" &&
        a.senderId === b.senderId &&
        b.id !== firstUnreadId &&
        keys[i] === keys[i + 1] &&
        Math.abs(dates[i + 1].getTime() - dates[i].getTime()) < GROUP_GAP_MS;
    }

    const out: Row[] = [];
    let prevDay = "";
    for (let i = 0; i < count; i++) {
      if (keys[i] !== prevDay) {
        out.push({
          type: "date",
          key: `date-${keys[i]}`,
          label: formatDayLabel(dates[i]),
        });
        prevDay = keys[i];
      }
      out.push({
        type: "msg",
        m: all[i],
        isFirstInGroup: i === 0 || !joined[i - 1],
        isLastInGroup: i === count - 1 || !joined[i],
        priority: i >= count - PRIORITY_TAIL,
      });
    }
    return out;
  }, [isMessageScopeCurrent, messages, pendingMessages, firstUnreadId]);

  const pinnedIds = useMemo(
    () => new Set(pinnedMessages.map((p) => p.id)),
    [pinnedMessages]
  );

  const selectableIds = useMemo(
    () =>
      rows.flatMap((row) =>
        row.type === "msg" &&
          row.m.senderId === myUid &&
          !row.m.pending &&
          row.m.type !== "call"
          ? [row.m.id as string]
          : []
      ),
    [rows, myUid]
  );

  useEffect(() => {
    if (store.size() === 0) return;
    store.retain(new Set(selectableIds));
  }, [store, selectableIds]);

  const openBulkDelete = useCallback(() => {
    const ids = selectableIds.filter((id) => store.has(id));
    if (ids.length) setConfirm({ kind: "bulk", ids });
  }, [selectableIds, store]);

  const runDeleteMessage = async (id: string) => {
    if (!chatId) return;
    const el = document.querySelector<HTMLElement>(`[data-msg-anim="${id}"]`);
    try {
      if (el?.getClientRects().length) await disintegrate(el);
      await deleteMessage(chatId, id);
      if (activeChatIdRef.current === chatId) {
        setMessages((previous) => previous.filter((message) => message.id !== id));
      }
    } catch (err) {
      console.error("Delete failed:", err);
      if (el) el.style.visibility = "";
    }
  };

  const runBulkDelete = async (ids: string[]) => {
    if (!chatId || !ids.length) return;
    store.clear();

    const rootRect = chatScrollRef.current?.getBoundingClientRect();
    let animatedCount = 0;
    const items = ids.map((id) => {
      const el = document.querySelector<HTMLElement>(`[data-msg-anim="${id}"]`);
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
      await deleteMessages(chatId, ids);
      if (activeChatIdRef.current === chatId) {
        const deletedIds = new Set(ids);
        setMessages((previous) => previous.filter((message) => !deletedIds.has(message.id)));
      }
    } catch (err) {
      console.error("Bulk delete failed:", err);
      items.forEach((item) => {
        if (item.el) item.el.style.visibility = "";
      });
    }
  };

  const runDeleteChat = async () => {
    if (!chatId || !myUid || isSaved) return;
    try {
      await updateDoc(doc(db, "chats", chatId), { [`deleted.${myUid}`]: true });
      useChatStore.getState().setActiveChat(null);
    } catch (err) {
      console.error("Delete chat failed:", err);
    }
  };

  const handleConfirm = async () => {
    const current = confirm;
    setConfirm(null);
    if (!current) return;
    if (current.kind === "message") await runDeleteMessage(current.id);
    else if (current.kind === "bulk") await runBulkDelete(current.ids);
    else if (current.kind === "block") await changeBlock(current.peerId, true);
    else await runDeleteChat();
  };

  const pinBanner = usePinnedBanner(pinnedMessages, scrollToMessage, chatId);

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
    messages,
    hasMore: hasMoreMessages,
    isLoadingOlderRef: olderRequestRef,
    loadOlderRef,
    scrollToMessage,
    idPrefix: "msg-",
    resetKey: chatId,
    enabled: !!chatId,
    renderToken: rows,
  });

  const currentMsgMenu = useMemo(
    () => (msgMenu ? messages.find((m) => m.id === msgMenu.id) : undefined),
    [msgMenu, messages]
  );

  if (!chatId) {
    return (
      <div
        className="relative flex w-full h-full items-center justify-center overflow-hidden"
        style={{ background: "var(--color-chat-bg)", color: "var(--color-text)" }}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 -left-20 w-[420px] h-[420px] rounded-full bg-[#5b3df0]/10 blur-[120px]" />
          <div className="absolute -bottom-40 -right-16 w-[380px] h-[380px] rounded-full bg-[#2b1f78]/12 blur-[120px]" />
        </div>
        <span className="relative z-10 text-sm font-bold text-zinc-500">
          Select a conversation in the Nexo
        </span>
      </div>
    );
  }

  const showSavedHint =
    isSaved && rows.length === 0 && isInitialLoadComplete;

  const confirmCopy =
    confirm && !(confirm.kind === "chat" && isSaved)
      ? getConfirmCopy(confirm)
      : null;

  return (
    <>
      {msgMenu && currentMsgMenu && (
        <MessageContextMenu
          key={`${msgMenu.id}:${msgMenu.x}:${msgMenu.y}`}
          anchor={msgMenu}
          message={currentMsgMenu}
          isSaved={isSaved}
          isPinned={pinnedIds.has(currentMsgMenu.id)}
          copied={copiedId === currentMsgMenu.id}
          linkTarget={!currentMsgMenu.pending && !currentMsgMenu.deleted
            ? { source: { type: "chat", id: chatId }, messageId: currentMsgMenu.id }
            : undefined}
          onEdit={startEdit}
          onReply={menuReply}
          onCopy={handleCopy}
          onPin={handlePin}
          onForward={startForward}
          onSave={handleSaveToSaved}
          onSelect={startSelect}
          onDelete={requestDelete}
          onReport={!isSaved && !msgMenu.isMine && !currentMsgMenu.pending &&
            !currentMsgMenu.deleted && currentMsgMenu.type !== "call" ? () => {
              setReportTarget({ kind: "chat", conversationId: chatId, contentId: currentMsgMenu.id });
              setMsgMenu(null);
            } : undefined}
          onRemind={remind && !currentMsgMenu.pending && !currentMsgMenu.deleted ? () => {
            remind(currentMsgMenu.id);
            setMsgMenu(null);
          } : undefined}
        />
      )}

      {reportTarget?.conversationId === chatId && (
        <ReportDialog
          target={reportTarget}
          onClose={() => setReportTarget(null)}
          onBlockUser={otherUid && blockKnown && !contactBlocked && blockPending !== blockScope ? () => {
            setReportTarget(null);
            setConfirm({ kind: "block", peerId: otherUid });
          } : undefined}
        />
      )}
      {lightboxUrl && <Lightbox url={lightboxUrl} onClose={closeLightbox} />}

      {profileOpen && profileUserId && (
        <ProfileModal userId={profileUserId} onClose={closeProfile} />
      )}

      {sharedProfile && (
        <UserProfileModal
          user={sharedProfile}
          onClose={closeSharedProfile}
          onWrite={() => startChatWithUser(sharedProfile.id)}
        />
      )}

      {confirmCopy && (
        <ConfirmDialog
          icon={confirm?.kind === "block" ? <Ban size={18} className="text-red-400" /> : <Trash2 size={18} className="text-red-400" />}
          title={confirmCopy.title}
          description={confirmCopy.description}
          onCancel={() => setConfirm(null)}
          onConfirm={handleConfirm}
          confirmLabel={confirm?.kind === "block" ? "Block" : "Delete"}
        />
      )}

      {forwardData && myUid && (
        <ForwardPicker
          myUid={myUid}
          onClose={() => setForwardData(null)}
          onSelectChat={(targetChatId) =>
            forwardWith((payload) =>
              forwardMessageToChat(targetChatId, myUid, payload)
            )
          }
          onSelectChannel={(channelId) =>
            forwardWith((payload) =>
              forwardMessageToChannel(channelId, myUid, payload)
            )
          }
          onSelectGroup={(groupId) =>
            forwardWith((payload) =>
              forwardMessageToGroup(groupId, myUid, payload)
            )
          }
        />
      )}

      <ChatStickerLayout>
      <div
        className="relative flex flex-col w-full h-full overflow-hidden"
        style={{
          background: "var(--color-chat-bg)",
          color: "var(--color-text)",
        }}
        {...dropHandlers}
      >
        {wallpaper?.url ? (
          <GroupWallpaper url={wallpaper.url} />
        ) : (
          <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
            <div className="absolute -top-32 -left-20 w-[420px] h-[420px] rounded-full bg-[#5b3df0]/10 blur-[120px]" />
            <div className="absolute -bottom-40 -right-16 w-[380px] h-[380px] rounded-full bg-[#2b1f78]/12 blur-[120px]" />
          </div>
        )}

        {isDraggingFile && (
          <div className="absolute inset-2 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#7c5cff] bg-[#0d0b17]/85 pointer-events-none">
            <div className="flex flex-col items-center gap-2 text-[#a893ff]">
              <ImageIcon size={32} />
              <span className="text-sm font-semibold">
                Drop image or video to send
              </span>
            </div>
          </div>
        )}

        <div
          className="flex-none flex flex-col border-b relative z-20"
          style={{
            background: isLightTheme
              ? "rgba(255, 255, 255, 0.92)"
              : "rgba(13, 11, 23, 0.90)",
            borderColor: isLightTheme
              ? "rgba(15, 23, 42, 0.10)"
              : "rgba(255, 255, 255, 0.06)",
          }}
        >
          {selectionMode ? (
            <SelectionBar
              store={store}
              total={selectableIds.length}
              onCancel={store.clear}
              onSelectAll={() => store.selectMany(selectableIds)}
              onDelete={openBulkDelete}
            />
          ) : searchOpen ? (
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
          ) : (
            <ChatHeader
              key={chatId}
              chatId={chatId}
              isSaved={isSaved}
              otherUser={otherUser}
              isTyping={isTyping}
              hasWallpaper={Boolean(wallpaper?.url)}
              onOpenProfile={() => openProfile()}
              onSearch={openSearch}
              onGoToMessage={goToGalleryMessage}
              onCall={handleStartCall}
              onPickWallpaper={pickWallpaper}
              onRemoveWallpaper={removeWallpaper}
              onDeleteChat={requestDeleteChat}
              contactBlocked={contactBlocked}
              onToggleBlock={blockKnown && blockPending !== blockScope ? toggleBlock : undefined}
            />
          )}

          <PinnedBanner
            banner={pinBanner}
            noun="message"
            placement="overlay"
            onUnpin={handleUnpin}
          />
        </div>

        <div
          ref={chatScrollRef}
          onScroll={handleScroll}
          className="chat-scroll relative z-10 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 min-h-0"
        >
          <div ref={topSentinelRef} className="h-px" aria-hidden />
          {isLoadingOlder && (
            <div className="flex justify-center py-2 text-xs text-zinc-500">
              Loading earlier messages…
            </div>
          )}

          {showSavedHint && (
            <div className="flex flex-col items-center justify-center gap-3 text-center px-8 py-24">
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center text-white"
                style={{
                  background: "linear-gradient(135deg, #7c5cff 0%, #5b3df0 100%)",
                }}
              >
                <Bookmark size={20} strokeWidth={2.2} />
              </div>
              <div className="flex flex-col gap-1">
                <p className="text-sm font-semibold text-white/80">
                  Nothing saved yet
                </p>
                <p className="text-[12.5px] leading-relaxed text-zinc-500">
                  Forward messages here or write a note to yourself.
                </p>
              </div>
            </div>
          )}

          {rows.map((row) => {
            if (row.type === "date") {
              return (
                <div key={row.key} className="flex justify-center pt-3 pb-1">
                  <span className="px-3.5 py-1 rounded-full text-[11px] font-semibold tracking-wide text-[#b9a8ff] bg-[#12111f]/80 border border-[#7c5cff]/20 shadow-sm shadow-black/30">
                    {row.label}
                  </span>
                </div>
              );
            }
            const { m } = row;
            const isMine = m.senderId === myUid;
            const isPickerOpen = pickerOpenId === m.id;
            return (
              <TimelineRowViewport
                key={`${chatId}/${m.id}`}
                observe={observeTimelineRow}
                keepRendered={editingId === m.id || isPickerOpen}
              >
                {m.type === "call" ? (
                  <SelectableCallRow
                    store={store}
                    m={m}
                    isMine={isMine}
                    isFirstInGroup={row.isFirstInGroup}
                    onCallBack={handleStartCall}
                  />
                ) : (
                  <SelectableRow
                    store={store}
                    selectable={isMine && !m.pending}
                    m={m}
                    myUid={myUid}
                    isMine={isMine}
                    isRead={isMine && (m.readBy || []).includes(otherUser?.id)}
                    isFirstInGroup={row.isFirstInGroup}
                    isLastInGroup={row.isLastInGroup}
                    isUnreadStart={firstUnreadId === m.id}
                    isPickerOpen={isPickerOpen}
                    pickerExpanded={isPickerOpen && pickerExpanded}
                    isPinned={pinnedIds.has(m.id)}
                    isEditing={editingId === m.id}
                    animate={!!m.pending || freshIds.has(m.id)}
                    priority={row.priority}
                    onReply={handleReply}
                    onRetry={handleRetry}
                    onOpenPicker={openPicker}
                    onExpandPicker={expandPicker}
                    onOpenMenu={openMsgMenu}
                    onReact={handleReact}
                    onScrollToMessage={scrollToMessage}
                    onOpenLightbox={openLightbox}
                    onOpenSharedProfile={setSharedProfile}
                    onStartChat={startChatWithUser}
                    onMediaLoad={handleMediaLoad}
                    onSubmitEdit={submitEdit}
                    onCancelEdit={cancelEdit}
                  />
                )}
              </TimelineRowViewport>
            );
          })}

          {showScrollButton && (
            <button
              onClick={() => {
                scrollToBottom(true);
                isNearBottom.current = true;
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

        {contactError?.chatId === chatId && (
          <p role="alert" className="shrink-0 px-4 py-2 text-sm text-rose-300">{contactError.message}</p>
        )}
        {contactBlocked ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-3 text-sm text-zinc-300">
            <p>You blocked this user. Messages and calls are paused.</p>
            <button type="button" disabled={blockPending === blockScope} onClick={toggleBlock} className="rounded-lg px-3 py-1.5 font-medium text-violet-300 hover:bg-white/10 disabled:opacity-50">
              Unblock
            </button>
          </div>
        ) : <Composer
          key={chatId}
          ref={composerRef}
          chatId={chatId}
          myUid={myUid}
          mentionCandidates={mentionCandidates}
          replyMessage={replyMessage}
          onCancelReply={cancelReply}
          onSend={handleSend}
          onSendVoice={handleVoiceSend}
        />}

        <input
          type="file"
          accept="image/*"
          className="hidden"
          ref={wallpaperInputRef}
          onChange={handleWallpaperChange}
        />
      </div>
      </ChatStickerLayout>
    </>
  );
}
