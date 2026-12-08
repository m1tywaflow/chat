"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, RefObject } from "react";
import SmoothImage from "@/components/UI/SmoothImage";
import { getMentionQuery, insertMention, type MentionQuery } from "@/lib/mentions";
import { normalizeUsername } from "@/lib/profile-links";

export type MentionCandidate = {
  id: string;
  username: string;
  avatar?: string | null;
};

type MentionTarget = {
  text: string;
  range: MentionQuery;
  activeIndex: number;
  dismissed?: boolean;
};

export function useMentionPicker({
  inputRef,
  text,
  enabled,
  candidates,
  loading = false,
  onInsert,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  text: string;
  enabled: boolean;
  candidates: MentionCandidate[];
  loading?: boolean;
  onInsert: (text: string, caret: number) => void;
}) {
  const [target, setTarget] = useState<MentionTarget | null>(null);
  const listId = useId();
  const range = enabled && target?.text === text && !target.dismissed ? target.range : null;
  const sortedCandidates = useMemo(
    () => candidates
      .filter((user) => normalizeUsername(user.username))
      .sort((a, b) => a.username.localeCompare(b.username)),
    [candidates]
  );
  const options = range
    ? sortedCandidates.filter((user) => user.username.toLowerCase().startsWith(range.query))
    : [];
  const open = !!range && (loading || options.length > 0);
  const activeIndex = Math.min(target?.activeIndex ?? 0, options.length - 1);
  const activeOptionId = activeIndex < 0 ? undefined : `${listId}-${activeIndex}`;

  function trackSelection(input: HTMLTextAreaElement) {
    const value = input.value;
    const next = getMentionQuery(value, input.selectionStart, input.selectionEnd);
    setTarget((previous) => {
      if (!next) return null;
      if (previous?.text === value && previous.range.start === next.start
        && previous.range.end === next.end && previous.range.query === next.query) {
        return previous;
      }
      return { text: value, range: next, activeIndex: 0 };
    });
  }

  function selectCandidate(candidate: MentionCandidate) {
    const input = inputRef.current;
    if (!input || input.value !== text || !range) return;
    const inserted = insertMention(text, range, candidate.username);
    const next = getMentionQuery(inserted.text, inserted.caret, inserted.caret);
    setTarget(next ? { text: inserted.text, range: next, activeIndex: 0, dismissed: true } : null);
    onInsert(inserted.text, inserted.caret);
    requestAnimationFrame(() => {
      if (inputRef.current !== input || input.value !== inserted.text) return;
      input.focus();
      input.setSelectionRange(inserted.caret, inserted.caret);
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open || event.nativeEvent.isComposing) return false;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setTarget((previous) => previous && { ...previous, dismissed: true });
      return true;
    }

    if (options.length && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setTarget((previous) => previous && {
        ...previous,
        activeIndex: (activeIndex + step + options.length) % options.length,
      });
      return true;
    }

    const selected = options[activeIndex];
    if (selected && !event.shiftKey && (event.key === "Enter" || event.key === "Tab")) {
      event.preventDefault();
      selectCandidate(selected);
      return true;
    }
    return false;
  }

  return {
    trackSelection,
    handleKeyDown,
    inputProps: {
      "aria-autocomplete": "list" as const,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open ? activeOptionId : undefined,
    },
    menuProps: open ? { listId, options, activeIndex, loading, onSelect: selectCandidate } : null,
  };
}

export function MentionPicker({
  listId,
  options,
  activeIndex,
  loading,
  onSelect,
}: {
  listId: string;
  options: MentionCandidate[];
  activeIndex: number;
  loading: boolean;
  onSelect: (candidate: MentionCandidate) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const option = list?.children[activeIndex] as HTMLElement | undefined;
    if (!list || !option) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [activeIndex, options]);

  return (
    <div className="absolute inset-x-0 bottom-full z-30 mb-2 max-w-[360px] rounded-2xl border border-violet-500/25 bg-[var(--color-sidebar-bg)] p-1.5 text-[var(--color-text)] shadow-xl">
      {loading && !options.length && (
        <p role="status" className="px-3 py-2 text-sm opacity-70">Loading members…</p>
      )}
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Mention a user"
        aria-busy={loading || undefined}
        className="chat-scroll relative max-h-[min(14rem,50vh)] overflow-y-auto overscroll-contain"
      >
        {options.map((user, index) => (
          <div
            key={user.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === activeIndex}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(user)}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-violet-500/10 aria-selected:bg-violet-500/20"
          >
            {user.avatar ? (
              <SmoothImage src={user.avatar} width={28} height={28} alt="" className="rounded-full" />
            ) : (
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-violet-500/20 text-xs font-semibold">
                {user.username[0].toUpperCase()}
              </span>
            )}
            <span className="truncate text-sm font-medium">@{user.username}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
