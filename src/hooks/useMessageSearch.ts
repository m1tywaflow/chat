"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { getMessageTime, getSearchDateBounds, type MessageSearchDates } from "@/lib/messageSearchDates";

const MAX_SEARCH_PAGES = 20;
const MAX_LOAD_WAIT_FRAMES = 300;
const EMPTY_IDS: string[] = [];
const TOKEN_STRIP_RE = /::[\w-]+::/g;

function nextPaint() {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
}

function searchableText(m: SearchableMessage): string {
  if (m.poll?.question) return String(m.poll.question).toLowerCase();
  if (typeof m.text !== "string" || !m.text) return "";
  return m.text.replace(TOKEN_STRIP_RE, " ").toLowerCase();
}

function clearSearchHighlights() {
  if (typeof CSS === "undefined") return;
  const registry = CSS.highlights;
  if (!registry) return;
  registry.delete("search-match");
  registry.delete("search-current");
}

function applySearchHighlights(
  ids: string[],
  query: string,
  activeId: string | null,
  idPrefix: string
) {
  if (typeof CSS === "undefined") return;
  const registry = CSS.highlights;
  const HighlightCtor = window.Highlight;
  if (!registry || !HighlightCtor) return;

  const all = new HighlightCtor();
  const current = new HighlightCtor();

  for (const id of ids) {
    const el = document.getElementById(`${idPrefix}${id}`);
    if (!el) continue;
    const scope = el.querySelector(".whitespace-pre-wrap") ?? el;
    const target = id === activeId ? current : all;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const parent = node.parentElement;
      const value = node.nodeValue;
      const skip =
        !value ||
        (parent &&
          typeof parent.className === "string" &&
          parent.className.includes("text-[10px]"));
      if (!skip && value) {
        const lower = value.toLowerCase();
        let from = 0;
        let at = lower.indexOf(query, from);
        while (at !== -1) {
          const range = new Range();
          if (at + query.length > value.length) break;
          range.setStart(node, at);
          range.setEnd(node, at + query.length);
          target.add(range);
          from = at + query.length;
          at = lower.indexOf(query, from);
        }
      }
      node = walker.nextNode();
    }
  }

  registry.set("search-match", all);
  registry.set("search-current", current);
}

type SearchableMessage = {
  id: string;
  text?: unknown;
  poll?: { question?: unknown } | null;
  deleted?: boolean;
  createdAt?: unknown;
};

const EMPTY_DATES: MessageSearchDates = { from: "", to: "" };

function emptySearch(key: string | null, open = false) {
  return { key, open, query: "", dates: EMPTY_DATES };
}

interface UseMessageSearchOptions {
  messages: readonly SearchableMessage[];
  hasMore: boolean;
  isLoadingOlderRef: RefObject<boolean | symbol | null>;
  loadOlderRef: RefObject<() => Promise<void>>;
  scrollToMessage: (id: string) => void;
  idPrefix: string;
  resetKey: string | null;
  enabled?: boolean;
  renderToken?: unknown;
}

export interface HistorySearchControls {
  dates: MessageSearchDates;
  setDates: (dates: MessageSearchDates) => void;
  canSearchFurther: boolean;
  searchFurther: () => void;
  error: string | null;
}

export function useMessageSearch({
  messages,
  hasMore,
  isLoadingOlderRef,
  loadOlderRef,
  scrollToMessage,
  idPrefix,
  resetKey,
  enabled = true,
  renderToken,
}: UseMessageSearchOptions) {
  const [storedSearch, setSearch] = useState(() => emptySearch(resetKey));
  const [selection, setSelection] = useState<{ key: string; id: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  if (storedSearch.key !== resetKey) setSearch(emptySearch(resetKey));
  const search = storedSearch.key === resetKey ? storedSearch : emptySearch(resetKey);
  const searchOpen = enabled && search.open;
  const searchQuery = search.query;
  const dates = search.dates;
  const normalizedInput = searchQuery.trim().toLowerCase();
  const normalizedQuery = useDeferredValue(normalizedInput);
  const { from, toExclusive, invalid } = useMemo(() => getSearchDateBounds(dates), [dates]);
  const hasDates = from !== null || toExclusive !== null;
  const criteriaKey = searchOpen && !invalid && normalizedInput === normalizedQuery &&
    (normalizedQuery || hasDates)
    ? JSON.stringify([resetKey, normalizedQuery, dates.from, dates.to])
    : null;

  const oldest = messages[0];
  const oldestTime = from === null ? null : getMessageTime(oldest?.createdAt);
  const canSearchFurther = Boolean(criteriaKey && hasMore && oldest &&
    (from === null || oldestTime === null || oldestTime >= from));

  const matchIds = useMemo(() => {
    if (!criteriaKey) return EMPTY_IDS;
    const matches: string[] = [];
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if (message.deleted) continue;
      if (hasDates) {
        const time = getMessageTime(message.createdAt);
        if (time === null || (from !== null && time < from) ||
          (toExclusive !== null && time >= toExclusive)) continue;
      }
      if (!normalizedQuery || searchableText(message).includes(normalizedQuery)) matches.push(message.id);
    }
    return matches;
  }, [criteriaKey, messages, hasDates, from, toExclusive, normalizedQuery]);

  const selectedIndex = selection && selection.key === criteriaKey ? matchIds.indexOf(selection.id) : -1;
  const activeIndex = matchIds.length ? Math.max(selectedIndex, 0) : -1;
  const activeMatchId = matchIds[activeIndex] ?? null;

  const latest = useRef({
    key: criteriaKey,
    oldestId: oldest?.id,
    matchIds,
    canSearchFurther,
  });
  const scrollRef = useRef(scrollToMessage);
  const searchingRef = useRef(false);
  const autoSearchedRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    latest.current = { key: criteriaKey, oldestId: oldest?.id, matchIds, canSearchFurther };
    scrollRef.current = scrollToMessage;
    return () => { latest.current.key = null; };
  }, [criteriaKey, oldest?.id, matchIds, canSearchFurther, scrollToMessage]);

  const deepen = useCallback(async () => {
    const start = latest.current;
    const key = start.key;
    if (searchingRef.current || !key || !start.canSearchFurther) return;
    searchingRef.current = true;
    setSearching(true);
    setErrorKey(null);

    const previousLastMatch = start.matchIds.at(-1);
    try {
      for (let i = 0; i < MAX_SEARCH_PAGES && latest.current.canSearchFurther; i++) {
        let waited = 0;
        while (latest.current.key === key && isLoadingOlderRef.current && waited < MAX_LOAD_WAIT_FRAMES) {
          await nextPaint();
          waited++;
        }
        if (latest.current.key !== key || !latest.current.canSearchFurther) break;
        if (isLoadingOlderRef.current) {
          setErrorKey(key);
          break;
        }

        const beforePage = latest.current.oldestId;
        await loadOlderRef.current();
        await nextPaint();

        const result = latest.current;
        if (result.key !== key) break;
        const previousIndex = previousLastMatch ? result.matchIds.indexOf(previousLastMatch) : -1;
        const nextMatch = !previousLastMatch || previousIndex >= 0
          ? result.matchIds[previousIndex + 1]
          : result.matchIds.find((id) => !start.matchIds.includes(id));
        if (nextMatch) {
          setSelection({ key, id: nextMatch });
          break;
        }
        if (result.canSearchFurther && result.oldestId === beforePage) {
          setErrorKey(key);
          break;
        }
      }
    } catch {
      if (latest.current.key === key) setErrorKey(key);
    } finally {
      searchingRef.current = false;
      setSearching(false);
    }
  }, [isLoadingOlderRef, loadOlderRef]);

  const openSearch = useCallback(() => {
    setSearch((current) => current.key === resetKey ? { ...current, open: true } : emptySearch(resetKey, true));
  }, [resetKey]);

  const closeSearch = useCallback(() => {
    setSearch(emptySearch(resetKey));
    setSelection(null);
  }, [resetKey]);

  useEffect(() => {
    if (!enabled) return;
    const handleKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [enabled, openSearch]);

  useEffect(() => {
    if (activeMatchId) scrollRef.current(activeMatchId);
  }, [activeMatchId, criteriaKey]);

  useEffect(() => {
    if (!criteriaKey) {
      autoSearchedRef.current = null;
      return;
    }
    if (!canSearchFurther || matchIds.length > 0 || searching || autoSearchedRef.current === criteriaKey) return;
    autoSearchedRef.current = criteriaKey;
    // Keep the search state updates outside the effect's synchronous render phase.
    void Promise.resolve().then(() => {
      if (latest.current.key === criteriaKey) return deepen();
    });
  }, [criteriaKey, canSearchFurther, matchIds.length, searching, deepen]);

  useEffect(() => {
    if (!normalizedQuery || matchIds.length === 0) {
      clearSearchHighlights();
      return;
    }
    applySearchHighlights(matchIds, normalizedQuery, activeMatchId, idPrefix);
    return clearSearchHighlights;
  }, [normalizedQuery, matchIds, activeMatchId, idPrefix, renderToken]);

  function goOlder() {
    if (criteriaKey && activeIndex + 1 < matchIds.length) {
      setSelection({ key: criteriaKey, id: matchIds[activeIndex + 1] });
    } else if (canSearchFurther) {
      void deepen();
    }
  }

  function goNewer() {
    if (criteriaKey && activeIndex > 0) {
      setSelection({ key: criteriaKey, id: matchIds[activeIndex - 1] });
    }
  }

  const historySearch: HistorySearchControls = {
    dates,
    setDates: (value) => {
      setSelection(null);
      setSearch({ ...search, dates: value });
    },
    canSearchFurther,
    searchFurther: deepen,
    error: criteriaKey && criteriaKey === errorKey ? "Couldn’t load older messages. Try again." : null,
  };

  return {
    searchOpen,
    searchQuery,
    setSearchQuery: (query: string) => {
      setSelection(null);
      setSearch({ ...search, query });
    },
    openSearch,
    closeSearch,
    matchCount: matchIds.length,
    activeIndex,
    searching,
    goOlder,
    goNewer,
    historySearch,
  };
}
