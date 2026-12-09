"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronUp, Loader2, Search, X } from "lucide-react";
import type { HistorySearchControls } from "@/hooks/useMessageSearch";
import { getSearchDateBounds } from "@/lib/messageSearchDates";

interface GroupSearchBarProps {
    query: string;
    onQueryChange: (value: string) => void;
    total: number;
    activeIndex: number;
    historySearch: HistorySearchControls;
    isLight: boolean;
    loading: boolean;
    onPrev: () => void;
    onNext: () => void;
    onClose: () => void;
}

const HIGHLIGHT_CSS = `
::highlight(search-match) {
  background-color: rgba(255, 214, 10, 0.35);
}
::highlight(search-current) {
  background-color: #ffd60a;
  color: #07060d;
}
`;

export default function GroupSearchBar({
    query,
    onQueryChange,
    total,
    activeIndex,
    historySearch,
    isLight,
    loading,
    onPrev,
    onNext,
    onClose,
}: GroupSearchBarProps) {
    const inputRef = useRef<HTMLInputElement | null>(null);
    const filterId = useId();
    const [showDates, setShowDates] = useState(false);
    const { dates, setDates, canSearchFurther, searchFurther, error } = historySearch;
    const [dateDraft, setDateDraft] = useState(dates);
    const [dateError, setDateError] = useState(false);
    const datesActive = Boolean(dates.from || dates.to);
    const textColor = isLight ? "text-zinc-900 placeholder:text-zinc-500" : "text-white placeholder:text-zinc-500";
    const field = isLight ? "border-black/10 bg-black/[0.03]" : "border-white/10 bg-white/[0.05]";
    const iconButton = "flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-current/10 disabled:opacity-30 disabled:hover:bg-transparent";

    useEffect(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
    }, []);

    const hasQuery = query.trim().length > 0 || datesActive;

    let status = "";
    if (hasQuery) {
        if (total > 0) {
            status = `${activeIndex + 1} of ${total}${canSearchFurther ? "+" : ""}`;
        } else if (loading) {
            status = "Searching…";
        } else {
            status = canSearchFurther ? "No results yet" : "No results";
        }
    }

    const prevDisabled =
        loading || !hasQuery || (activeIndex >= total - 1 && !canSearchFurther);
    const nextDisabled = !hasQuery || total === 0 || activeIndex <= 0;

    return (
        <div
            className={isLight ? "text-zinc-600" : "text-zinc-300"}
            onKeyDown={(event) => {
                if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    onClose();
                }
            }}
        >
            <style>{HIGHLIGHT_CSS}</style>
            <div className="flex h-14 items-center gap-1 px-2 sm:gap-2 sm:px-4">
                <div className={`flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border px-2 focus-within:border-[#8d79bf] sm:px-3 ${field}`}>
                    <Search size={14} className="shrink-0 text-zinc-500" />
                    <input
                        ref={inputRef}
                        value={query}
                        onChange={(e) => onQueryChange(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                if (e.shiftKey) {
                                    if (!nextDisabled) onNext();
                                } else if (!prevDisabled) {
                                    onPrev();
                                }
                            }
                        }}
                        placeholder="Search messages"
                        aria-label="Search messages"
                        className={`min-w-0 flex-1 bg-transparent text-sm outline-none ${textColor}`}
                    />
                    {loading && total > 0 && (
                        <Loader2 size={14} className="shrink-0 animate-spin text-[#a893ff]" />
                    )}
                    {status && (
                        <span role="status" className="max-w-[45%] shrink-0 truncate text-[11px] font-medium tabular-nums">
                            {status}
                        </span>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => setShowDates((visible) => !visible)}
                    aria-label="Filter by date"
                    aria-expanded={showDates}
                    aria-controls={showDates ? filterId : undefined}
                    title="Filter by date"
                    className={`${iconButton} ${showDates || datesActive ? "bg-[#8d79bf]/20" : ""}`}
                >
                    <CalendarDays size={16} aria-hidden="true" />
                </button>
                <button
                    type="button"
                    onClick={onPrev}
                    disabled={prevDisabled}
                    aria-label="Previous match"
                    title="Older match"
                    className={iconButton}
                >
                    <ChevronUp size={16} />
                </button>
                <button
                    type="button"
                    onClick={onNext}
                    disabled={nextDisabled}
                    aria-label="Next match"
                    title="Newer match"
                    className={iconButton}
                >
                    <ChevronDown size={16} />
                </button>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close search"
                    title="Close search"
                    className={iconButton}
                >
                    <X size={16} />
                </button>
            </div>

            {showDates && (
                <form
                    id={filterId}
                    className="grid grid-cols-2 items-end gap-2 px-2 pb-2 sm:flex sm:flex-wrap sm:px-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        const nextDates = { from: dateDraft.from.trim(), to: dateDraft.to.trim() };
                        const { invalid } = getSearchDateBounds(nextDates);
                        setDateError(invalid);
                        if (!invalid) {
                            setDateDraft(nextDates);
                            setDates(nextDates);
                        }
                    }}
                >
                    {(["from", "to"] as const).map((key) => (
                        <label key={key} className="grid min-w-0 gap-1 text-xs">
                            {key === "from" ? "From date" : "To date"}
                            <input
                                type="text"
                                placeholder="YYYY-MM-DD"
                                maxLength={10}
                                spellCheck={false}
                                autoComplete="off"
                                value={dateDraft[key]}
                                aria-invalid={dateError}
                                onChange={(event) => {
                                    setDateDraft({ ...dateDraft, [key]: event.target.value });
                                    setDateError(false);
                                }}
                                className={`h-8 min-w-0 w-full rounded-md border px-2 text-sm sm:w-37 ${field} ${textColor}`}
                            />
                        </label>
                    ))}
                    <div className="col-span-2 flex gap-2">
                        <button type="submit" className={`h-8 rounded-md border px-2 text-xs font-medium hover:bg-current/10 ${field}`}>
                            Apply dates
                        </button>
                        {(datesActive || dateDraft.from || dateDraft.to) && (
                            <button
                                type="button"
                                className="h-8 rounded-md px-2 text-xs hover:bg-current/10"
                                onClick={() => {
                                    setDateDraft({ from: "", to: "" });
                                    setDateError(false);
                                    setDates({ from: "", to: "" });
                                }}
                            >
                                Clear dates
                            </button>
                        )}
                    </div>
                    {dateError && (
                        <span role="alert" className={`col-span-2 basis-full text-xs ${isLight ? "text-red-700" : "text-red-300"}`}>
                            Enter valid dates as YYYY-MM-DD. From date must be on or before To date.
                        </span>
                    )}
                </form>
            )}

            {(canSearchFurther || error) && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 sm:px-4">
                    {error && (
                        <span role="alert" className={`text-xs ${isLight ? "text-red-700" : "text-red-300"}`}>
                            {error}
                        </span>
                    )}
                    {canSearchFurther && (
                        <button
                            type="button"
                            onClick={searchFurther}
                            disabled={loading}
                            className={`ml-auto rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-current/10 disabled:opacity-50 ${field}`}
                        >
                            {loading ? "Searching older messages…" : "Search further"}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
