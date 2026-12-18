"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Bookmark, Megaphone, MessageCircle, UserRound, Users } from "lucide-react";
import { conversationKey } from "@/lib/conversationArchive";
import {
  createGlobalMessageSearch, searchResultStillAvailable, type MessageSearchResult, type MessageSearchSource,
} from "@/lib/firestore/globalMessageSearch";
import { normalizeMessageQuery } from "@/lib/messageSearchText";
import { indexLocalMessages, searchLocalMessages } from "@/lib/localMessageSearch";
import { openSearchMessage } from "@/hooks/useSearchMessageJump";
import { searchChannels } from "@/lib/firestore/channels";
import { findUserByUsername, searchUsers } from "@/lib/firestore/users";
import { getSidebarSearchIntent, type SidebarSearchTab } from "@/lib/sidebarSearch";
import type { User } from "@/types/user";
import SmoothImage from "@/components/UI/SmoothImage";
import { avatarThumb } from "@/lib/avatarThumb";

const DISPLAY_PAGE = 30;
const ICONS = { chat: MessageCircle, group: Users, channel: Megaphone };
const KIND_LABELS = { chat: "Chat", group: "Group", channel: "Channel" };
const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });

export type SidebarSearchConversation = MessageSearchSource & {
  avatar?: string | null;
  contact?: User;
  saved?: boolean;
};

type SearchSession = {
  searchOlder: ReturnType<typeof createGlobalMessageSearch>;
  controller: AbortController;
};

function resultKey(result: MessageSearchResult) {
  return `${conversationKey(result.source)}/${result.messageId}`;
}

function SearchRow({ title, avatar, kind, description, meta, disabled, onClick }: {
  title: string;
  avatar?: string | null;
  kind: keyof typeof ICONS | "saved" | "person";
  description?: React.ReactNode;
  meta?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const Icon = kind === "person" ? UserRound : kind === "saved" ? Bookmark : ICONS[kind];
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className="sb-action flex min-h-13 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left disabled:cursor-default">
      {avatar ? (
        <SmoothImage src={avatarThumb(avatar, 72)} alt="" width={36} height={36}
          className="size-9 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-violet-500/15 text-[var(--sb-search-accent)]">
          <Icon size={16} aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-1.5">
          <span className="truncate text-[13px] font-semibold">{title}</span>
          {meta && <span className="shrink-0 text-[10px] text-[var(--sb-search-secondary)]">{meta}</span>}
        </span>
        {description && <span className="mt-0.5 block truncate text-[12px] text-[var(--sb-search-secondary)]">{description}</span>}
      </span>
    </button>
  );
}

function SearchSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-[var(--sb-border)] px-2 pb-1.5 last:border-0">
      <h2 className="px-2 pt-3 pb-1 text-[11px] font-semibold text-[var(--sb-search-secondary)]">{title}</h2>
      {children}
    </section>
  );
}

function highlightExcerpt(text: string, term: string) {
  const index = term ? text.toLowerCase().indexOf(term) : -1;
  if (index < 0) return text;
  const end = index + term.length;
  return <>{text.slice(0, index)}<mark className="bg-transparent font-semibold text-[var(--sb-search-accent)]">{text.slice(index, end)}</mark>{text.slice(end)}</>;
}

export default function SidebarSearchResults({ sources, ready, query, tab, uid, onOpenConversation, onOpenPerson, onOpenedMessage }: {
  sources: SidebarSearchConversation[];
  ready: boolean;
  query: string;
  tab: SidebarSearchTab;
  uid: string;
  onOpenConversation: (type: MessageSearchSource["type"], id: string) => void;
  onOpenPerson: (user: User) => void;
  onOpenedMessage: () => void;
}) {
  const sessionRef = useRef<SearchSession | null>(null);
  const jumpRef = useRef<AbortController | null>(null);
  const [results, setResults] = useState<MessageSearchResult[]>([]);
  const [localResults, setLocalResults] = useState<MessageSearchResult[]>([]);
  const [shown, setShown] = useState(DISPLAY_PAGE);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [incomplete, setIncomplete] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState("");
  const [people, setPeople] = useState<User[] | null>(null);
  const [channels, setChannels] = useState<SidebarSearchConversation[] | null>(null);
  const [directoryFailed, setDirectoryFailed] = useState(false);
  const intent = getSidebarSearchIntent(tab, query);
  const term = normalizeMessageQuery(intent.messages);

  useEffect(() => () => {
    sessionRef.current?.controller.abort();
    jumpRef.current?.abort();
  }, []);

  const sourceByKey = new Map(sources.map((source) => [conversationKey(source), source]));
  const combined = new Map([...localResults, ...results].map((result) => [resultKey(result), result]));
  const visible = [...combined.values()]
    .filter((result) => sourceByKey.has(conversationKey(result.source)))
    .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));

  useEffect(() => {
    if (!intent.people && !intent.channels) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        if (intent.people) {
          const user = intent.profile ? await findUserByUsername(intent.profile) : null;
          const users = intent.profile ? (user ? [user] : []) : await searchUsers(intent.people);
          if (active) setPeople(users.filter((candidate) => candidate.id !== uid));
        } else {
          const found = await searchChannels(intent.channels);
          if (active) setChannels(found.map((channel) => ({
            type: "channel", id: channel.id, title: channel.name, avatar: channel.avatarUrl,
          })));
        }
      } catch {
        if (active) setDirectoryFailed(true);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [intent.people, intent.profile, intent.channels, uid]);

  async function loadResults(session: SearchSession) {
    const { controller, searchOlder } = session;
    setSearching(true);
    try {
      const page = await searchOlder(controller.signal);
      if (controller.signal.aborted) return;
      setResults((previous) => [...previous, ...page.results]);
      setHasMore(page.hasMore);
      setIncomplete(page.incomplete);
      setSearched(true);
    } catch {
      if (!controller.signal.aborted) setOpenError("Search couldn’t finish. Try again.");
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  }

  const startSearch = useEffectEvent((controller: AbortController, text: string) => {
    const eligible = sources.filter((source) => tab === "channels" ? source.type === "channel" : source.type !== "channel");
    void searchLocalMessages(uid, eligible, text, controller.signal).then((found) => {
      if (!controller.signal.aborted) setLocalResults(found);
    }).catch(() => {});
    return window.setTimeout(() => {
      const session = { searchOlder: createGlobalMessageSearch(eligible, text), controller };
      sessionRef.current = session;
      void loadResults(session);
    }, 420);
  });

  useEffect(() => {
    if (!term || !ready) return;
    const controller = new AbortController();
    const timer = startSearch(controller, term);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [ready, term]);

  async function open(result: MessageSearchResult) {
    if (jumpRef.current) return;
    const controller = new AbortController();
    jumpRef.current = controller;
    setOpening(true);
    setOpenError("");
    try {
      const exists = await searchResultStillAvailable(result);
      if (controller.signal.aborted) return;
      if (exists && await openSearchMessage(result, controller.signal)) {
        onOpenedMessage();
        return;
      }
      if (!controller.signal.aborted) {
        if (!exists) {
          const keep = (entry: MessageSearchResult) => resultKey(entry) !== resultKey(result);
          setResults((current) => current.filter(keep));
          setLocalResults((current) => current.filter(keep));
          indexLocalMessages(uid, conversationKey(result.source), [{ id: result.messageId, deleted: true }]);
        }
        setOpenError("This message couldn’t be opened. It may have been deleted or is unavailable.");
      }
    } catch {
      if (!controller.signal.aborted) setOpenError("This message couldn’t be opened. Try again.");
    } finally {
      if (!controller.signal.aborted) {
        jumpRef.current = null;
        setOpening(false);
      }
    }
  }

  const titleTerm = normalizeMessageQuery(query).replace(/^@/, "");
  const local = sources.filter((source) => {
    if (tab === "channels" ? source.type !== "channel" :
      tab === "people" ? source.type !== "chat" || source.saved : source.type === "channel") return false;
    return !query || (titleTerm !== "" && !intent.profile && normalizeMessageQuery(source.title).includes(titleTerm));
  });
  const localKeys = new Set(local.map(conversationKey));
  const contactIds = new Set(local.map((source) => source.contact?.id));
  const matchedPeople = tab === "people" && !query
    ? local.flatMap((source) => source.contact ? [source.contact] : []).slice(0, 6)
    : people?.filter((person) => tab === "people" || !contactIds.has(person.id)) ?? [];
  const conversations = tab === "people" ? []
    : [...local, ...(channels ?? []).filter((channel) => !localKeys.has(conversationKey(channel)))];
  const pendingDirectory = !directoryFailed && Boolean(
    (intent.people && people === null) || (intent.channels && channels === null),
  );
  const pendingMessages = Boolean(term && (!searched || searching) && !openError);

  function renderConversation(source: SidebarSearchConversation) {
    return <SearchRow key={conversationKey(source)} title={source.title} avatar={source.avatar}
      kind={source.saved ? "saved" : source.type}
      description={source.type === "group" ? KIND_LABELS.group : undefined}
      disabled={opening} onClick={() => onOpenConversation(source.type, source.id)} />;
  }

  return (
    <div className="sb-fade pb-2">
      {conversations.length > 0 && (
        <SearchSection title={tab === "channels" ? (query ? "Channels" : "Your channels") :
          query ? "Conversations" : "Recent conversations"}>
          {(query ? conversations : conversations.slice(0, 6)).map(renderConversation)}
        </SearchSection>
      )}
      {matchedPeople.length > 0 && (
        <SearchSection title={query ? "People" : "Recent contacts"}>
          {matchedPeople.map((person) => <SearchRow key={person.id} title={`@${person.username}`} avatar={person.avatar}
            kind="person" disabled={opening}
            onClick={() => onOpenPerson(person)} />)}
        </SearchSection>
      )}
      {visible.length > 0 && (
        <SearchSection title={tab === "channels" ? "Posts" : "Messages"}>
          {visible.slice(0, shown).map((result) => {
            const source = sourceByKey.get(conversationKey(result.source));
            if (!source) return null;
            return <SearchRow key={resultKey(result)} title={source.title} avatar={source.avatar}
              kind={source.saved ? "saved" : source.type}
              meta={result.timestamp === null ? undefined : dateFormat.format(result.timestamp)}
              description={highlightExcerpt(result.excerpt, term)} disabled={opening}
              onClick={() => void open(result)} />;
          })}
        </SearchSection>
      )}
      {(opening || pendingDirectory || pendingMessages || (!query && !conversations.length && !matchedPeople.length) ||
        (query && !conversations.length && !matchedPeople.length && !visible.length)) && (
        <p role="status" className="px-4 py-3 text-xs text-[var(--sb-search-secondary)]">
          {opening ? "Opening message…" : pendingDirectory || pendingMessages ? "Searching…" :
            !query ? (tab === "people" ? "Search by username." : tab === "channels" ? "Search by channel name." : "Search your conversations.") :
            hasMore ? "No matches in the history searched so far." : "No results found."}
        </p>
      )}
      {(directoryFailed || incomplete || openError) && (
        <p role="alert" className="px-4 py-2 text-xs text-[var(--sb-search-secondary)]">
          {openError || "Some results couldn’t be loaded."}
        </p>
      )}
      {visible.length > shown ? (
        <button type="button" disabled={opening} onClick={() => setShown((value) => value + DISPLAY_PAGE)}
          className="sb-action mx-2 mt-1 cursor-pointer rounded-lg px-3 py-2 text-xs font-medium text-[var(--sb-search-accent)]">Show more matches</button>
      ) : hasMore && (
        <button type="button" disabled={searching || opening}
          onClick={() => {
            const session = sessionRef.current;
            if (session) void loadResults(session);
          }}
          className="sb-action mx-2 mt-1 cursor-pointer rounded-lg px-3 py-2 text-xs font-medium text-[var(--sb-search-accent)] disabled:opacity-50">
          {incomplete ? "Continue search and retry" : "Search older messages"}
        </button>
      )}
    </div>
  );
}
