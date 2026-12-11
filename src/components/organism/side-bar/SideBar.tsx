"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { useChatStore } from "@/store/chat-store";
import { useChannelStore } from "@/store/channel-store";
import { useGroupStore } from "@/store/group-store";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  subscribeToUserChats,
  createOrGetChat,
  togglePinChat,
  markChatAsRead,
} from "@/lib/firestore/chats";
import { findUserByUsername, searchUsers, ensureUsernameLower } from "@/lib/firestore/users";
import { getUsernameFromProfileLink } from "@/lib/profile-links";
import {
  subscribeToMyChannels,
  togglePinChannel,
  unsubscribeFromChannel,
  deleteChannel,
} from "@/lib/firestore/channels";
import {
  togglePinGroup,
  leaveGroup,
  deleteGroup,
} from "@/lib/firestore/groups";
import { setConversationOrder } from "@/lib/firestore/order";
import {
  buildConversationItems,
  sortConversationItems,
  sortByRecency,
  ConversationItem,
} from "@/lib/mergeConversations";
import { ensureSavedChat, getSavedChatId, getSavedParticipant } from "@/lib/savedChat";
import { Chat } from "@/types/chat";
import { Channel } from "@/types/channel";
import { Group } from "@/types/group";
import ChatItem from "./ChatItem";
import ChannelItem from "../channel/ChannelItem";
import GroupItem from "../group/groupItem";
import CreateChannelModal from "../channel/CreateChannelModal";
import ChannelSearchModal from "../channel/ChannelSearchModal";
import ProfileModal from "../profile-modal/ProfileModal";
import CreateGroupModal from "../group/createGroupModal";
import UserProfileModal from "../profile-modal/UserProfileModal";
import {
  Settings,
  Search,
  UserCircle,
  Pin,
  Trash2,
  CheckCheck,
  Megaphone,
  Plus,
  LogOut,
  Users,
  MessagesSquare,
  X,
} from "lucide-react";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { doc, getDoc, onSnapshot, updateDoc } from "firebase/firestore";
import {
  useThemeStore,
  DEFAULT_DARK,
  DEFAULT_LIGHT,
} from "@/store/theme-store";
import { canMarkConversationRead } from "@/hooks/useConversationUnread";
import { openConversation } from "@/lib/mergeConversations";
import SmoothImage from "@/components/UI/SmoothImage";
import { avatarThumb } from "@/lib/avatarThumb";
import { preloadImage } from "@/lib/imagePreload";
import SidebarSkeleton from "./SidebarSkeleton";

interface CtxMenu {
  type: "chat" | "channel" | "group";
  id: string;
  x: number;
  y: number;
  pinned: boolean;
  isOwner?: boolean;
}

interface DeleteConfirm {
  type: "chat" | "channel" | "group";
  id: string;
  isOwner?: boolean;
}

const AVATARS_TO_PRELOAD = 12;

function conversationAvatar(item: ConversationItem): string | null | undefined {
  return item.type === "chat" ? item.data.participant?.avatar : item.data.avatarUrl;
}

export default function SideBar() {
  const chats = useChatStore((s) => s.chats);
  const setChats = useChatStore((s) => s.setChats);
  const activeChannelId = useChannelStore((s) => s.activeChannelId);
  const setActiveChannel = useChannelStore((s) => s.setActiveChannel);
  const activeGroupId = useGroupStore((s) => s.activeGroupId);
  const setActiveGroup = useGroupStore((s) => s.setActiveGroup);
  const groups = useGroupStore((s) => s.groups);
  const groupsLoaded = useGroupStore((s) => s.groupsLoaded);
  const initGroups = useGroupStore((s) => s.initGroups);
  const disposeGroups = useGroupStore((s) => s.disposeGroups);
  const { firebaseUser } = useCurrentUser();
  const { mode, customTheme } = useThemeStore();

  const theme =
    mode === "dark"
      ? DEFAULT_DARK
      : mode === "light"
        ? DEFAULT_LIGHT
        : customTheme;

  const [query, setQuery] = useState("");
  const [searchVersion, setSearchVersion] = useState(0);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [pinnedChats, setPinnedChats] = useState<Record<string, boolean>>({});
  const [pinnedChannels, setPinnedChannels] = useState<Record<string, boolean>>(
    {}
  );
  const [pinnedGroups, setPinnedGroups] = useState<Record<string, boolean>>({});
  const [order, setOrder] = useState<Record<string, number>>({});
  const [myUsername, setMyUsername] = useState("");
  const [ctxMenu, setCtxMenu] = useState<CtxMenu | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirm | null>(
    null
  );
  const [myChannels, setMyChannels] = useState<Channel[]>([]);
  const [chatsLoadedFor, setChatsLoadedFor] = useState<string | null>(null);
  const [channelsLoadedFor, setChannelsLoadedFor] = useState<string | null>(
    null
  );
  const [userDocLoadedFor, setUserDocLoadedFor] = useState<string | null>(null);
  const [channelMenuOpen, setChannelMenuOpen] = useState(false);
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [searchChannelOpen, setSearchChannelOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const [profileUser, setProfileUser] = useState<any | null>(null);

  const ctxRef = useRef<HTMLDivElement | null>(null);
  const channelMenuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const isSearchComposingRef = useRef(false);

  useEffect(() => {
    if (!firebaseUser) return;
    ensureSavedChat(firebaseUser.uid).catch((err) => {
      console.error("Saved chat init failed:", err);
    });
  }, [firebaseUser]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeToUserChats(
      firebaseUser.uid,
      (nextChats) => {
        setChats(nextChats);
        setChatsLoadedFor(firebaseUser.uid);
      },
      (payload) => {
        if (canMarkConversationRead("chat", payload.chatId, firebaseUser.uid)) {
          return;
        }

        window.electronAPI?.notifyNewMessage({
          title: payload.senderName,
          body: payload.text,
          chatId: payload.chatId,
          avatar: payload.senderAvatar,
        });
      }
    );
    return unsub;
  }, [firebaseUser, setChats]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeToMyChannels(
      firebaseUser.uid,
      setMyChannels,
      () => setChannelsLoadedFor(firebaseUser.uid)
    );
    return unsub;
  }, [firebaseUser]);

  useEffect(() => {
    if (!firebaseUser) return;
    initGroups(firebaseUser.uid);
    return () => disposeGroups();
  }, [firebaseUser, initGroups, disposeGroups]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = onSnapshot(doc(db, "users", firebaseUser.uid), (snap) => {
      const data = snap.data();
      setPinnedChats(data?.pinnedChats || {});
      setPinnedChannels(data?.pinnedChannels || {});
      setPinnedGroups(data?.pinnedGroups || {});
      setOrder(data?.order || {});
      setMyUsername(data?.username || "");
      setUserDocLoadedFor(firebaseUser.uid);
      ensureUsernameLower(
        firebaseUser.uid,
        data?.username,
        data?.usernameLower
      ).catch((err) => {
        console.error("usernameLower sync failed:", err);
      });
    });
    return () => unsub();
  }, [firebaseUser]);

  useEffect(() => {
    if (isSearchComposingRef.current) return;
    if (!query.trim()) {
      setUsers([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const timeout = setTimeout(async () => {
      setLoading(true);
      try {
        const sharedUsername = getUsernameFromProfileLink(query);
        const sharedUser = sharedUsername
          ? await findUserByUsername(sharedUsername)
          : null;
        const res = sharedUser ? [sharedUser] : await searchUsers(query.trim());
        if (!cancelled) {
          setUsers(res.filter((u) => u.id !== firebaseUser?.uid));
        }
      } catch (err) {
        console.error("User search failed:", err);
        if (!cancelled) setUsers([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query, firebaseUser, searchVersion]);

  useEffect(() => {
    if (!ctxMenu) return;
    function handleClick() {
      setCtxMenu(null);
    }
    window.addEventListener("click", handleClick);
    return () => window.removeEventListener("click", handleClick);
  }, [ctxMenu]);

  useEffect(() => {
    if (!deleteConfirm) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDeleteConfirm(null);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [deleteConfirm]);

  useEffect(() => {
    if (!channelMenuOpen) return;
    function handleClick(e: MouseEvent) {
      if (
        channelMenuRef.current &&
        !channelMenuRef.current.contains(e.target as Node)
      )
        setChannelMenuOpen(false);
    }
    window.addEventListener("click", handleClick);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setChannelMenuOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("click", handleClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [channelMenuOpen]);

  useEffect(() => {
    return window.electronAPI?.onOpenChat((chatId) => {
      openConversation("chat", chatId);
    });
  }, []);

  async function openChat(otherUid: string) {
    if (!firebaseUser) return;
    const chatId = await createOrGetChat(firebaseUser.uid, otherUid);
    openConversation("chat", chatId);
    setQuery("");
    setUsers([]);
    setProfileUser(null);
  }

  async function openUserProfile(u: any) {
    setProfileUser(u);
    try {
      const snap = await getDoc(doc(db, "users", u.id));
      if (snap.exists()) setProfileUser({ id: u.id, ...snap.data() });
    } catch {
      return;
    }
  }

  function handleCtxMenu(
    e: React.MouseEvent,
    type: "chat" | "channel" | "group",
    id: string,
    pinned: boolean,
    isOwner?: boolean
  ) {
    e.preventDefault();
    setCtxMenu({ type, id, x: e.clientX, y: e.clientY, pinned, isOwner });
  }

  async function handlePin() {
    if (!ctxMenu || !firebaseUser) return;
    if (ctxMenu.type === "chat") {
      await togglePinChat(firebaseUser.uid, ctxMenu.id, !ctxMenu.pinned);
    } else if (ctxMenu.type === "channel") {
      await togglePinChannel(firebaseUser.uid, ctxMenu.id, !ctxMenu.pinned);
    } else {
      await togglePinGroup(firebaseUser.uid, ctxMenu.id, !ctxMenu.pinned);
    }
    setCtxMenu(null);
  }

  async function handleMarkRead(chatId: string) {
    if (!firebaseUser) return;
    const chat = chats.find((item) => item.id === chatId);
    await markChatAsRead(chatId, firebaseUser.uid, (chat?.unreadMentionCount ?? 0) > 0);
    setCtxMenu(null);
  }

  async function confirmDelete() {
    if (!deleteConfirm || !firebaseUser) return;

    if (deleteConfirm.type === "chat") {
      await updateDoc(doc(db, "chats", deleteConfirm.id), {
        [`deleted.${firebaseUser.uid}`]: true,
      });
      useChatStore.getState().setActiveChat(null);
    } else if (deleteConfirm.type === "channel") {
      if (deleteConfirm.isOwner) {
        await deleteChannel(deleteConfirm.id);
      } else {
        await unsubscribeFromChannel(deleteConfirm.id, firebaseUser.uid);
      }
      if (activeChannelId === deleteConfirm.id) setActiveChannel(null);
    } else {
      if (deleteConfirm.isOwner) {
        await deleteGroup(deleteConfirm.id);
      } else {
        await leaveGroup(deleteConfirm.id, firebaseUser.uid);
      }
      if (activeGroupId === deleteConfirm.id) setActiveGroup(null);
    }

    setDeleteConfirm(null);
  }

  async function handleDrop(bucketIds: string[]) {
    if (
      !draggedId ||
      !dragOverId ||
      !firebaseUser ||
      draggedId === dragOverId
    ) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const ids = [...bucketIds];
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(dragOverId);
    setDraggedId(null);
    setDragOverId(null);
    if (from === -1 || to === -1) return;
    ids.splice(from, 1);
    ids.splice(to, 0, draggedId);
    await setConversationOrder(firebaseUser.uid, ids);
  }

  const { pinnedList, mergedList } = useMemo(() => {
    const visibleChats = chats.filter((chat) => !chat.deleted && !chat.isSaved);
    const allItems = buildConversationItems(visibleChats, myChannels, groups);
    const isPinned = (item: ConversationItem) =>
      item.type === "chat"
        ? pinnedChats[item.id]
        : item.type === "channel"
          ? pinnedChannels[item.id]
          : pinnedGroups[item.id];

    return {
      pinnedList: sortConversationItems(allItems.filter(isPinned), order),
      mergedList: sortByRecency(allItems.filter((item) => !isPinned(item))),
    };
  }, [
    chats,
    groups,
    myChannels,
    order,
    pinnedChannels,
    pinnedChats,
    pinnedGroups,
  ]);

  const savedChat = useMemo<Chat | null>(() => {
    if (!firebaseUser) return null;
    const found = chats.find((chat) => chat.isSaved);
    if (found) return found;
    return {
      id: getSavedChatId(firebaseUser.uid),
      participant: getSavedParticipant(
        firebaseUser.uid
      ) as unknown as Chat["participant"],
      lastMessage: "",
      lastMessageTime: "",
      unreadCount: 0,
      isSaved: true,
    };
  }, [chats, firebaseUser]);

  const chatsLoaded = chatsLoadedFor === firebaseUser?.uid;
  const channelsLoaded = channelsLoadedFor === firebaseUser?.uid;
  const userDocLoaded = userDocLoadedFor === firebaseUser?.uid;
  const ready = chatsLoaded && channelsLoaded && groupsLoaded && userDocLoaded;

  useEffect(() => {
    if (!firebaseUser || query.trim()) return;
    const pinned = pinnedList.slice(0, AVATARS_TO_PRELOAD);
    const recent = mergedList.slice(0, AVATARS_TO_PRELOAD - pinned.length);
    for (const item of [...pinned, ...recent]) {
      if (item.type === "chat" && !chatsLoaded) continue;
      if (item.type === "channel" && !channelsLoaded) continue;
      if (item.type === "group" && !groupsLoaded) continue;
      const avatar = conversationAvatar(item);
      if (avatar) preloadImage(avatarThumb(avatar, 88));
    }
  }, [firebaseUser, query, pinnedList, mergedList, chatsLoaded, channelsLoaded, groupsLoaded]);

  const isLight = mode === "light";
  const accent = "#6d4ce8";
  const accentSoft = "#9b84ff";
  const border = isLight ? "#e5e7eb" : "rgba(255,255,255,0.06)";
  const hoverBg = isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)";
  const subText = isLight ? "#6b7280" : "#9a96ad";
  const mutedText = isLight ? "#9ca3af" : "#6f6a85";
  const menuText = isLight ? "#1f2937" : "#e4e1ef";
  const menuDivider = isLight ? "#eceef2" : "rgba(255,255,255,0.07)";
  const fieldBg = isLight ? "#f1f2f6" : "rgba(255,255,255,0.05)";
  const fieldFocusBg = isLight ? "#ffffff" : "rgba(255,255,255,0.08)";
  const popBg = isLight ? "#ffffff" : "#15131d";
  const popBorder = isLight ? "#e5e7eb" : "rgba(255,255,255,0.09)";
  const popShadow = isLight
    ? "0 10px 28px rgba(20,15,50,0.12)"
    : "0 10px 28px rgba(0,0,0,0.42)";
  const chipBg = isLight ? "rgba(82,47,183,0.1)" : "rgba(139,108,255,0.14)";
  const newBtnBg = channelMenuOpen
    ? isLight
      ? "rgba(109,76,232,0.10)"
      : "rgba(155,132,255,0.14)"
    : fieldBg;
  const newBtnBorder = channelMenuOpen
    ? "rgba(155,132,255,0.45)"
    : isLight
      ? "#d9dce3"
      : "rgba(255,255,255,0.07)";

  function renderItem(
    item: ConversationItem,
    pinned: boolean,
    bucket: ConversationItem[]
  ) {
    const isChannelOwner =
      item.type === "channel" &&
      (item.data as Channel).ownerId === firebaseUser?.uid;

    const isGroupOwner =
      item.type === "group" &&
      (item.data as Group).ownerId === firebaseUser?.uid;

    return (
      <div
        key={item.id}
        onPointerEnter={() => preloadImage(conversationAvatar(item), "auto")}
        onFocus={() => preloadImage(conversationAvatar(item), "auto")}
        draggable={pinned}
        onDragStart={() => pinned && setDraggedId(item.id)}
        onDragOver={(e) => {
          if (!pinned) return;
          e.preventDefault();
          if (dragOverId !== item.id) setDragOverId(item.id);
        }}
        onDrop={() => pinned && handleDrop(bucket.map((i) => i.id))}
        onDragEnd={() => {
          setDraggedId(null);
          setDragOverId(null);
        }}
        onContextMenu={(e) =>
          item.type === "chat"
            ? handleCtxMenu(e, "chat", item.id, pinned)
            : item.type === "channel"
              ? handleCtxMenu(e, "channel", item.id, pinned, isChannelOwner)
              : handleCtxMenu(e, "group", item.id, pinned, isGroupOwner)
        }
        className="relative transition-opacity duration-150"
        style={{
          opacity: draggedId === item.id ? 0.4 : 1,
          boxShadow:
            dragOverId === item.id && draggedId !== item.id
              ? `inset 0 2px 0 0 ${accentSoft}`
              : undefined,
        }}
      >
        {item.type === "chat" ? (
          <ChatItem chat={item.data} pinned={pinned} />
        ) : item.type === "channel" ? (
          <ChannelItem channel={item.data as Channel} pinned={pinned} />
        ) : (
          <GroupItem group={item.data as Group} pinned={pinned} />
        )}
      </div>
    );
  }

  const newMenuItems = [
    {
      key: "channel",
      icon: <Megaphone size={15} />,
      title: "New channel",
      accented: true,
      onClick: () => setCreateChannelOpen(true),
    },
    {
      key: "group",
      icon: <Users size={15} />,
      title: "New group",
      accented: true,
      onClick: () => setCreateGroupOpen(true),
    },
    {
      key: "find",
      icon: <Search size={15} />,
      title: "Find a channel",
      accented: false,
      onClick: () => setSearchChannelOpen(true),
    },
  ];

  const sectionHeaderClass =
    "sticky top-0 z-10 flex items-center justify-between px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.12em]";

  return (
    <>
      <style>{`
        .sidebar-scroll { scrollbar-width: thin; scrollbar-color: rgba(167,139,250,0.34) transparent; }
        .sidebar-scroll::-webkit-scrollbar { width: 4px; }
        .sidebar-scroll::-webkit-scrollbar-track { background: transparent; }
        .sidebar-scroll::-webkit-scrollbar-thumb { background: rgba(167,139,250,0.2); border-radius: 999px; }
        .sidebar-scroll::-webkit-scrollbar-thumb:hover { background: rgba(167,139,250,0.45); }
        .sb-field {
          background: var(--sb-field-bg);
          box-shadow: inset 0 0 0 1px transparent;
          transition: background 0.18s ease, box-shadow 0.18s ease;
        }
        .sb-field:hover { box-shadow: inset 0 0 0 1px var(--sb-border); }
        .sb-field:focus-within {
          background: var(--sb-field-focus);
          box-shadow: inset 0 0 0 1.5px var(--sb-accent-soft);
        }
        .sb-field input::placeholder { color: var(--sb-muted); }
        .sb-new-btn { border: 1px solid; transition: background 0.18s ease, border-color 0.18s ease, transform 0.12s ease; }
        .sb-new-btn:hover { border-color: rgba(155,132,255,0.48) !important; }
        .sb-new-btn:focus-visible, .sb-action:focus-visible, .sb-icon-button:focus-visible { outline: 2px solid var(--sb-accent-soft); outline-offset: 2px; }
        .sb-new-btn:active { transform: scale(0.985); }
        .sb-pop { animation: sbPop 0.13s ease-out; transform-origin: top left; }
        .sb-fade { animation: sbFade 0.15s ease; }
        .sb-press { transition: background 0.15s ease, transform 0.12s ease; }
        .sb-press:active { transform: scale(0.975); }
        .sb-action, .sb-icon-button { transition: background 0.15s ease, color 0.15s ease, transform 0.12s ease; }
        .sb-action:hover, .sb-icon-button:hover { background: var(--sb-hover); }
        .sb-action:active, .sb-icon-button:active { transform: scale(0.97); }
        @keyframes sbPop {
          from { opacity: 0; transform: scale(0.95) translateY(-3px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes sbFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .sb-pop, .sb-fade { animation: none; }
          .sb-field, .sb-new-btn, .sb-action, .sb-icon-button, .sb-press { transition: none; }
        }
      `}</style>

      <section
        className="sidebar-entrance w-full h-full flex flex-col overflow-x-hidden border-r transition-colors duration-200 relative"
        style={
          {
            background: theme.sideBarBg,
            borderColor: border,
            color: theme.text,
            "--sb-field-bg": fieldBg,
            "--sb-field-focus": fieldFocusBg,
            "--sb-border": border,
            "--sb-accent-soft": accentSoft,
            "--sb-muted": mutedText,
            "--sb-hover": hoverBg,
          } as React.CSSProperties
        }
      >
        <div className="px-3 pt-3 pb-2">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <div className="sb-field relative flex items-center w-full h-10 rounded-xl">
              <Search
                size={15}
                className="absolute left-3 pointer-events-none"
                style={{ color: mutedText }}
              />

              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onCompositionStart={() => {
                  isSearchComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  isSearchComposingRef.current = false;
                  setSearchVersion((version) => version + 1);
                }}
                placeholder="Search users or paste a profile link..."
                aria-label="Search users"
                className="w-full h-full pl-9 pr-9 rounded-xl outline-none bg-transparent text-[13px]"
                style={{ color: theme.text }}
              />

              {query ? (
                <button
                  onClick={() => {
                    isSearchComposingRef.current = false;
                    setQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="sb-icon-button absolute right-2 flex h-6 w-6 items-center justify-center rounded-md cursor-pointer"
                  style={{ color: subText }}
                >
                  <X size={13} />
                </button>
              ) : (
                <div
                  className="absolute right-3 pointer-events-none flex items-center justify-center"
                  style={{ color: mutedText }}
                >
                  <UserCircle size={16} strokeWidth={1.7} />
                </div>
              )}
              </div>
            </div>

            <div className="relative shrink-0" ref={channelMenuRef}>
              <button
                onClick={() => setChannelMenuOpen((value) => !value)}
                aria-label="Create or find a conversation"
                aria-controls="sidebar-create-actions"
                aria-expanded={channelMenuOpen}
                title="New conversation"
                className="sb-new-btn flex h-10 w-10 items-center justify-center rounded-xl cursor-pointer"
                style={{
                  background: newBtnBg,
                  borderColor: newBtnBorder,
                  color: accentSoft,
                }}
              >
                <Plus size={17} />
              </button>

              {channelMenuOpen && (
                <div
                  id="sidebar-create-actions"
                  role="group"
                  aria-label="Create or find a conversation"
                  className="sb-pop absolute right-0 top-12 w-52 rounded-xl border overflow-hidden z-50 p-1"
                  style={{
                    background: popBg,
                    borderColor: popBorder,
                    boxShadow: popShadow,
                  }}
                >
                  {newMenuItems.map((entry, index) => (
                    <div key={entry.key}>
                      {index === newMenuItems.length - 1 && (
                        <div className="my-1 h-px" style={{ background: menuDivider }} />
                      )}
                      <button
                        onClick={() => {
                          entry.onClick();
                          setChannelMenuOpen(false);
                        }}
                        className="sb-action w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left cursor-pointer"
                        style={{ color: menuText }}
                      >
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
                          style={{
                            background: entry.accented ? chipBg : fieldBg,
                            color: entry.accented ? accentSoft : mutedText,
                          }}
                        >
                          {entry.icon}
                        </span>
                        <span className="text-[12.5px] font-medium truncate">
                          {entry.title}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {query && (
          <div className="sb-fade border-y" style={{ borderColor: border }}>
            {loading && (
              <p className="text-xs px-4 py-3" style={{ color: subText }}>
                Searching...
              </p>
            )}
            {!loading &&
              users.map((u, index) => (
                <button
                  key={u.id}
                  onClick={() => openUserProfile(u)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 transition-colors text-left cursor-pointer"
                  style={{
                    color: theme.text,
                    borderTop:
                      index === 0 ? "none" : `1px solid ${menuDivider}`,
                  }}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.background = hoverBg)
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.background = "transparent")
                  }
                >
                  {u.avatar ? (
                    <SmoothImage
                      src={avatarThumb(u.avatar, 72)}
                      alt={u.username}
                      width={36}
                      height={36}
                      className="w-9 h-9 rounded-full object-cover"
                    />
                  ) : (
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center text-white font-semibold"
                      style={{ background: accent }}
                    >
                      {u.username?.[0]?.toUpperCase()}
                    </div>
                  )}
                  <span className="text-[13.5px] font-medium truncate">
                    {u.username}
                  </span>
                </button>
              ))}
            {!loading && users.length === 0 && (
              <p className="text-xs px-4 py-3" style={{ color: subText }}>
                No users found
              </p>
            )}
          </div>
        )}

        <div className="sidebar-scroll flex-1 overflow-y-auto">
          {!ready ? (
            <SidebarSkeleton />
          ) : (
            <div className="pb-2">
              {savedChat && (
                <div
                  key={savedChat.id}
                  onContextMenu={(e) => e.preventDefault()}
                  className="relative"
                >
                  <ChatItem chat={savedChat} />
                </div>
              )}

              {pinnedList.length === 0 && mergedList.length === 0 ? (
                <div className="sb-fade flex flex-col items-center justify-center gap-3 text-center px-8 py-14">
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center"
                    style={{ background: chipBg }}
                  >
                    <MessagesSquare size={20} style={{ color: accentSoft }} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <p
                      className="text-[14px] font-semibold"
                      style={{ color: theme.text }}
                    >
                      No chats yet
                    </p>
                    <p
                      className="text-[12.5px] leading-relaxed"
                      style={{ color: subText }}
                    >
                      Search users above to start a conversation.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div
                    className="mx-4 my-1 h-px"
                    style={{ background: menuDivider }}
                  />

                  {pinnedList.length > 0 && (
                    <div
                      className={sectionHeaderClass}
                      style={{ color: mutedText, background: theme.sideBarBg }}
                    >
                      <span className="flex items-center gap-1.5">
                        <Pin size={10} />
                        Pinned
                      </span>
                      <span>{pinnedList.length}</span>
                    </div>
                  )}
                  {pinnedList.map((item) => renderItem(item, true, pinnedList))}

                  {pinnedList.length > 0 && mergedList.length > 0 && (
                    <div
                      className={sectionHeaderClass}
                      style={{ color: mutedText, background: theme.sideBarBg }}
                    >
                      <span>All chats</span>
                      <span>{mergedList.length}</span>
                    </div>
                  )}
                  {mergedList.map((item) =>
                    renderItem(item, false, mergedList)
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div
          className="flex items-center gap-1 px-3 py-2 border-t"
          style={{ borderColor: border }}
        >
          <button
            onClick={() => setShowProfile(true)}
            className="sb-action flex h-9 flex-1 min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left"
            style={{ color: theme.text }}
          >
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
              style={{ background: chipBg }}
            >
              <UserCircle size={16} style={{ color: accentSoft }} />
            </span>
            <span className="text-[13.5px] font-medium truncate">
              Your profile
            </span>
          </button>

          <Link
            href="/settings"
            className="sb-icon-button flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
            style={{ color: subText }}
            aria-label="Settings"
          >
            <Settings size={18} />
          </Link>
        </div>
      </section>

      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}

      {createChannelOpen && firebaseUser && (
        <CreateChannelModal
          key={firebaseUser.uid}
          uid={firebaseUser.uid}
          username={myUsername}
          isLight={isLight}
          onClose={() => setCreateChannelOpen(false)}
          onCreated={(channelId) => setActiveChannel(channelId)}
        />
      )}

      {createGroupOpen && firebaseUser && (
        <CreateGroupModal
          key={firebaseUser.uid}
          uid={firebaseUser.uid}
          username={myUsername}
          isLight={isLight}
          contacts={chats
            .filter((c) => !c.isSaved)
            .map((c) => ({
              uid: c.participant.id,
              username: c.participant.username,
              avatarUrl: c.participant.avatar,
            }))}
          onClose={() => setCreateGroupOpen(false)}
          onCreated={setActiveGroup}
        />
      )}

      {searchChannelOpen && firebaseUser && (
        <ChannelSearchModal
          uid={firebaseUser.uid}
          myChannelIds={new Set(myChannels.map((c) => c.id))}
          isLight={isLight}
          onClose={() => setSearchChannelOpen(false)}
          onOpenChannel={(channelId) => {
            setActiveChannel(channelId);
            setSearchChannelOpen(false);
          }}
        />
      )}

      {profileUser && (
        <UserProfileModal
          user={profileUser}
          onClose={() => setProfileUser(null)}
          onWrite={() => openChat(profileUser.id)}
        />
      )}

      {ctxMenu && (
        <div
          ref={ctxRef}
          style={{
            position: "fixed",
            top: ctxMenu.y,
            left: ctxMenu.x,
            zIndex: 999,
            background: popBg,
            borderColor: popBorder,
            boxShadow: popShadow,
            transformOrigin: "top left",
          }}
          className="sb-pop min-w-[180px] rounded-xl border p-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={handlePin}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer"
            style={{ color: menuText }}
            onMouseEnter={(e) => (e.currentTarget.style.background = hoverBg)}
            onMouseLeave={(e) =>
              (e.currentTarget.style.background = "transparent")
            }
          >
            <Pin
              size={14}
              style={{ color: ctxMenu.pinned ? accentSoft : subText }}
            />
            {ctxMenu.pinned
              ? ctxMenu.type === "chat"
                ? "Unpin chat"
                : ctxMenu.type === "channel"
                  ? "Unpin channel"
                  : "Unpin group"
              : ctxMenu.type === "chat"
                ? "Pin chat"
                : ctxMenu.type === "channel"
                  ? "Pin channel"
                  : "Pin group"}
          </button>

          {ctxMenu.type === "chat" && (
            <button
              onClick={() => handleMarkRead(ctxMenu.id)}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer"
              style={{ color: menuText }}
              onMouseEnter={(e) => (e.currentTarget.style.background = hoverBg)}
              onMouseLeave={(e) =>
                (e.currentTarget.style.background = "transparent")
              }
            >
              <CheckCheck size={14} style={{ color: subText }} />
              Mark as read
            </button>
          )}

          <div
            className="my-1 mx-1"
            style={{ height: 1, background: menuDivider }}
          />

          <button
            onClick={() => {
              setDeleteConfirm({
                type: ctxMenu.type,
                id: ctxMenu.id,
                isOwner: ctxMenu.isOwner,
              });
              setCtxMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer text-red-400"
            onMouseEnter={(e) =>
              (e.currentTarget.style.background = "rgba(239,68,68,0.1)")
            }
            onMouseLeave={(e) =>
              (e.currentTarget.style.background = "transparent")
            }
          >
            {ctxMenu.type === "chat" ? (
              <>
                <Trash2 size={14} />
                Delete chat
              </>
            ) : ctxMenu.type === "channel" ? (
              ctxMenu.isOwner ? (
                <>
                  <Trash2 size={14} />
                  Delete channel
                </>
              ) : (
                <>
                  <LogOut size={14} />
                  Leave channel
                </>
              )
            ) : ctxMenu.isOwner ? (
              <>
                <Trash2 size={14} />
                Delete group
              </>
            ) : (
              <>
                <LogOut size={14} />
                Leave group
              </>
            )}
          </button>
        </div>
      )}

      {deleteConfirm && (
        <div
          className="sb-fade fixed inset-0 z-[200] flex items-center justify-center bg-black/55 backdrop-blur-[3px]"
          onClick={() => setDeleteConfirm(null)}
        >
          <div
            className="sb-pop w-[320px] rounded-2xl border p-5 text-center"
            style={{
              background: popBg,
              borderColor: popBorder,
              boxShadow: popShadow,
              transformOrigin: "center",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="mx-auto mb-3.5 w-11 h-11 rounded-full flex items-center justify-center"
              style={{ background: "rgba(239,68,68,0.12)" }}
            >
              {(deleteConfirm.type === "channel" ||
                deleteConfirm.type === "group") &&
                !deleteConfirm.isOwner ? (
                <LogOut size={18} className="text-red-400" />
              ) : (
                <Trash2 size={18} className="text-red-400" />
              )}
            </div>

            <h3
              className="text-[16px] font-semibold mb-1.5"
              style={{ color: isLight ? "#111827" : "#ffffff" }}
            >
              {deleteConfirm.type === "chat"
                ? "Delete chat?"
                : deleteConfirm.type === "channel"
                  ? deleteConfirm.isOwner
                    ? "Delete channel?"
                    : "Leave channel?"
                  : deleteConfirm.isOwner
                    ? "Delete group?"
                    : "Leave group?"}
            </h3>

            <p
              className="text-[13px] leading-relaxed mb-5"
              style={{ color: subText }}
            >
              {deleteConfirm.type === "chat"
                ? "This will permanently delete the entire conversation. This action cannot be undone."
                : deleteConfirm.type === "channel"
                  ? deleteConfirm.isOwner
                    ? "This will permanently delete the channel for all subscribers. This action cannot be undone."
                    : "You will stop receiving posts from this channel. You can subscribe again anytime."
                  : deleteConfirm.isOwner
                    ? "This will permanently delete the group for all members. This action cannot be undone."
                    : "You will stop receiving messages from this group. You'll need a new invite to rejoin."}
            </p>

            <div className="flex flex-col gap-2">
              <button
                onClick={confirmDelete}
                className="sb-press w-full h-10 rounded-xl text-sm font-semibold text-white cursor-pointer hover:brightness-110"
                style={{ background: "#ef4444" }}
              >
                {(deleteConfirm.type === "channel" ||
                  deleteConfirm.type === "group") &&
                  !deleteConfirm.isOwner
                  ? "Leave"
                  : "Delete"}
              </button>
              <button
                onClick={() => setDeleteConfirm(null)}
                className="sb-press w-full h-10 rounded-xl text-sm font-medium cursor-pointer"
                style={{ color: menuText, background: fieldBg }}
                onMouseEnter={(e) =>
                  (e.currentTarget.style.background = hoverBg)
                }
                onMouseLeave={(e) =>
                  (e.currentTarget.style.background = fieldBg)
                }
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
