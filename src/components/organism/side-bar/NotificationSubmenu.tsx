"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, BellOff, Check, ChevronRight } from "lucide-react";
import { getNotificationOptions, type NotificationKind, type NotificationMode } from "./useNotificationModes";

export default function NotificationSubmenu({
  kind, mode, colors, onSelect, error, deviceOnly,
}: {
  kind: NotificationKind;
  mode: NotificationMode;
  colors: { background: string; border: string; text: string; secondary: string; accent: string };
  onSelect: (mode: NotificationMode) => Promise<boolean>;
  error: string;
  deviceOnly: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef(false);
  const options = getNotificationOptions(kind);

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const parent = trigger.current.closest("[data-conversation-menu]")?.getBoundingClientRect() ?? anchor;
    const menu = panel.current;
    const margin = 8;
    const width = menu.offsetWidth;
    const fitsRight = parent.right + width <= window.innerWidth - margin;
    const preferredLeft = fitsRight ? parent.right - 1 : parent.left - width + 1;
    menu.style.left = `${Math.max(margin, Math.min(preferredLeft, window.innerWidth - width - margin))}px`;
    menu.style.top = `${Math.max(margin, Math.min(anchor.top - 4, window.innerHeight - menu.offsetHeight - margin))}px`;
    if (focusOnOpen.current) {
      focusOnOpen.current = false;
      menu.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    }
  }, [open, error, deviceOnly]);

  function focusSelection() {
    if (open) panel.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    else {
      focusOnOpen.current = true;
      setOpen(true);
    }
  }

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label="Notifications"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onPointerEnter={(event) => { if (event.pointerType === "mouse") setOpen(true); }}
        onClick={focusSelection}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight" || event.key === "ArrowDown") {
            event.preventDefault();
            focusSelection();
          } else if (open && event.key === "Escape") {
            event.stopPropagation();
            close();
          }
        }}
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-violet-500/10 focus-visible:outline focus-visible:outline-violet-400"
        style={{ color: colors.text }}
      >
        {mode === "muted" ? <BellOff size={15} style={{ color: colors.accent }} /> : <Bell size={15} style={{ color: colors.secondary }} />}
        <span className="flex-1">Notifications</span>
        <span className="text-[11px]" style={{ color: colors.secondary }}>
          {options.find((option) => option.value === mode)?.label}
        </span>
        <ChevronRight size={14} style={{ color: colors.secondary }} />
      </button>
      {open && createPortal(
        <div
          ref={panel}
          id={id}
          role="menu"
          aria-label="Notification mode"
          className="fixed z-[1001] w-[min(13rem,calc(100vw-16px))] max-h-[calc(100dvh-16px)] overflow-y-auto rounded-xl border p-1 shadow-xl"
          style={{ background: colors.background, borderColor: colors.border, color: colors.text }}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (event.key === "Escape" || event.key === "ArrowLeft") {
              event.preventDefault();
              event.stopPropagation();
              close();
              return;
            }
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
            const current = buttons.findIndex((button) => button === document.activeElement);
            const direction = event.key === "ArrowUp" ? -1 : 1;
            buttons[(current + direction + buttons.length) % buttons.length]?.focus();
          }}
        >
          {options.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={mode === value}
              onClick={() => { void onSelect(value).then((saved) => { if (saved) close(); }); }}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-violet-500/10 focus-visible:outline focus-visible:outline-violet-400"
            >
              {label}
              {mode === value && <Check size={15} aria-hidden="true" style={{ color: colors.accent }} />}
            </button>
          ))}
          {(deviceOnly || error) && (
            <p className="px-2.5 pb-1.5 pt-1 text-[11px]" style={{ color: colors.secondary }} role={error ? "alert" : undefined}>
              {error || "Settings saved on this device"}
            </p>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
