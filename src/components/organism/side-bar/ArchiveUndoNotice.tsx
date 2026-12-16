"use client";

import { Undo2 } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

const DISPLAY_SECONDS = 5;
const SECOND_MS = 1000;

export default function ArchiveUndoNotice({
  onUndo,
  onExpire,
}: {
  onUndo: () => void;
  onExpire: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [seconds, setSeconds] = useState(DISPLAY_SECONDS);
  const remainingMs = useRef(DISPLAY_SECONDS * SECOND_MS);
  const expire = useEffectEvent(onExpire);
  const paused = hovered || focused;

  useEffect(() => {
    if (paused) return;

    const deadline = performance.now() + remainingMs.current;
    let timer: number;

    function tick() {
      const remaining = Math.max(0, deadline - performance.now());
      if (remaining === 0) {
        expire();
        return;
      }

      const nextSeconds = Math.ceil(remaining / SECOND_MS);
      setSeconds(nextSeconds);
      timer = window.setTimeout(tick, remaining - (nextSeconds - 1) * SECOND_MS);
    }

    timer = window.setTimeout(tick, remainingMs.current % SECOND_MS || SECOND_MS);
    return () => {
      window.clearTimeout(timer);
      remainingMs.current = Math.max(0, deadline - performance.now());
    };
  }, [paused]);

  return (
    <div
      className="sb-fade absolute inset-x-3 bottom-[60px] z-10 flex min-h-14 items-center gap-2.5 rounded-2xl border p-2.5 shadow-lg"
      style={{ background: "var(--sb-notice-bg)", borderColor: "var(--sb-border)" }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-full"
        style={{
          background: `conic-gradient(var(--sb-accent-soft) ${(seconds / DISPLAY_SECONDS) * 100}%, var(--sb-border) 0)`,
        }}
      >
        <span
          className="grid size-7 place-items-center rounded-full text-xs font-semibold tabular-nums"
          style={{ background: "var(--sb-notice-bg)" }}
        >
          {seconds}
        </span>
      </span>
      <span role="status" className="min-w-0 flex-1 text-[13px] leading-tight font-medium">
        Moved to archive
      </span>
      <button
        type="button"
        className="sb-action inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold"
        style={{
          backgroundColor: "color-mix(in srgb, var(--sb-accent-soft) 12%, transparent)",
          color: "var(--sb-accent-soft)",
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={onUndo}
      >
        <Undo2 aria-hidden="true" size={15} />
        Undo
      </button>
    </div>
  );
}
