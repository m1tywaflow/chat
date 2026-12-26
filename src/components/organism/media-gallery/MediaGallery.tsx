"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Download, Film, Image as ImageIcon, Link2, X } from "lucide-react";
import { decoSrc, videoPoster } from "@/lib/cdn";
import { readChatMediaReference } from "@/lib/chatMediaReference";
import {
  loadGalleryPage, type GalleryItem, type GallerySource, type GalleryTab,
} from "@/lib/firestore/mediaGallery";
import type { GalleryMessageJump } from "@/hooks/useGalleryMessageJump";

type Props = {
  onClose: () => void;
  onGoToMessage: GalleryMessageJump;
} & (
  | { chatId: string; groupId?: never; channelId?: never }
  | { groupId: string; chatId?: never; channelId?: never }
  | { channelId: string; chatId?: never; groupId?: never }
);

const TABS = [
  { label: "Photos", Icon: ImageIcon },
  { label: "Videos", Icon: Film },
  { label: "Links", Icon: Link2 },
] as const;
const GLASS_PANEL =
  "border border-violet-300/15 bg-[#151124]/95 shadow-[0_10px_40px_rgba(8,4,24,0.65)] backdrop-blur-xl";
const ICON_BUTTON =
  "flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-violet-400";
const GO_BUTTON =
  "flex min-h-9 w-full items-center justify-center gap-1 rounded-b-xl px-2 py-1 text-[11px] font-medium text-violet-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-violet-400 disabled:opacity-50";

export default function MediaGallery({ chatId, groupId, channelId, ...props }: Props) {
  const source = groupId ? "groups" : channelId ? "channels" : "chats";
  const id = groupId ?? channelId ?? chatId;
  if (!id) return null;
  return <Gallery key={`${source}:${id}`} source={source} id={id} {...props} />;
}

function Gallery({ source, id, onClose, onGoToMessage }: {
  source: GallerySource;
  id: string;
  onClose: () => void;
  onGoToMessage: GalleryMessageJump;
}) {
  const baseId = useId();
  const [tab, setTab] = useState<GalleryTab>("Photos");
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [jumpError, setJumpError] = useState(false);
  const [jumping, setJumping] = useState(false);
  const [lightbox, setLightbox] = useState<GalleryItem | null>(null);
  const cursor = useRef<Awaited<ReturnType<typeof loadGalleryPage>>["cursor"]>(null);
  const request = useRef<symbol | null>(null);
  const jumpRequest = useRef<AbortController | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const tabButtons = useRef(new Map<GalleryTab, HTMLButtonElement>());
  const modalRef = useRef<HTMLDivElement>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const activeTab = TABS.findIndex(({ label }) => label === tab);
  const visible = items.filter((item) => item.kind === tab);

  const loadPage = useCallback(async () => {
    if (request.current) return;
    const token = Symbol();
    request.current = token;
    try {
      const result = await loadGalleryPage(source, id, cursor.current);
      if (request.current !== token) return;
      cursor.current = result.cursor;
      setItems((previous) => [...previous, ...result.items]);
      setHasMore(result.hasMore);
      setLoadError(false);
    } catch (error) {
      if (request.current !== token) return;
      console.error("Could not load gallery history:", error);
      setLoadError(true);
    } finally {
      if (request.current === token) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [source, id]);

  useEffect(() => {
    void loadPage();
    return () => {
      request.current = null;
      jumpRequest.current?.abort();
      jumpRequest.current = null;
    };
  }, [loadPage]);

  useEffect(() => {
    const previous = document.activeElement;
    modalRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    const previous = document.activeElement;
    lightboxRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [lightbox]);

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        if (lightbox) setLightbox(null);
        else onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const modal = lightbox ? lightboxRef.current : modalRef.current;
      const focusable = modal?.querySelectorAll<HTMLElement>(
        'button:not([disabled]):not([tabindex="-1"]), a[href], video[controls]'
      );
      if (!modal || !focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (active === modal || !modal.contains(active) || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [lightbox, onClose]);

  function chooseTab(next: GalleryTab) {
    setTab(next);
    viewport.current?.scrollTo({ top: 0 });
    setJumpError(false);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const index = event.key === "Home" ? 0
      : event.key === "End" ? TABS.length - 1
      : direction ? (activeTab + direction + TABS.length) % TABS.length : null;
    if (index === null) return;
    event.preventDefault();
    const next = TABS[index].label;
    chooseTab(next);
    tabButtons.current.get(next)?.focus();
  }

  async function goToMessage(messageId: string) {
    if (jumpRequest.current) return;
    const controller = new AbortController();
    jumpRequest.current = controller;
    setJumpError(false);
    setJumping(true);
    try {
      const found = await onGoToMessage(messageId, controller.signal);
      if (controller.signal.aborted) return;
      if (found) onClose();
      else setJumpError(true);
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error("Could not open gallery message:", error);
        setJumpError(true);
      }
    } finally {
      if (jumpRequest.current === controller) {
        jumpRequest.current = null;
        setJumping(false);
      }
    }
  }

  function loadMore() {
    setLoading(true);
    setLoadError(false);
    void loadPage();
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] grid place-items-center bg-black/55 px-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${baseId}-heading`}
        tabIndex={-1}
        className={`relative flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl outline-none ${GLASS_PANEL}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 id={`${baseId}-heading`} className="flex items-center gap-2 text-sm font-semibold text-white">
            <ImageIcon size={16} className="text-violet-300" />
            Media gallery
          </h2>
          <button type="button" onClick={onClose} aria-label="Close media gallery" className={ICON_BUTTON}>
            <X size={16} />
          </button>
        </div>
        <div role="tablist" aria-label="Media type" className="grid grid-cols-3 gap-1 border-b border-white/10 px-3 py-2">
          {TABS.map(({ label, Icon }, index) => (
            <button
              key={label}
              ref={(node) => {
                if (node) tabButtons.current.set(label, node);
                else tabButtons.current.delete(label);
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${index}`}
              aria-selected={tab === label}
              aria-controls={`${baseId}-panel`}
              tabIndex={tab === label ? 0 : -1}
              onClick={() => chooseTab(label)}
              onKeyDown={onTabKeyDown}
              className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium focus-visible:outline-2 focus-visible:outline-violet-400 ${tab === label ? "bg-violet-400/20 text-violet-100" : "text-zinc-300 hover:bg-white/5"}`}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>

        <div
          ref={viewport}
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab}`}
          className="min-h-24 overflow-y-auto p-3 scrollbar-purple"
        >
          {!visible.length && !loading && !loadError && (
            <p className="px-3 py-8 text-center text-sm text-zinc-400">
              {hasMore ? `No ${tab.toLowerCase()} in this part of the history.` : `No ${tab.toLowerCase()} yet.`}
            </p>
          )}
          {visible.length > 0 && (
            <ul className={tab === "Links" ? "space-y-2" : "grid grid-cols-2 gap-2 sm:grid-cols-3"}>
              {visible.map((item) => (
                <li key={JSON.stringify([item.messageId, item.url])} className="min-w-0 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
                  {item.kind === "Links" ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-w-0 items-center gap-2 px-3 py-3 text-xs text-zinc-100 hover:text-violet-200"
                    >
                      <Link2 size={15} className="shrink-0 text-violet-300" />
                      <span className="min-w-0 truncate" title={item.url}>{item.url}</span>
                      <ArrowUpRight size={14} className="ml-auto shrink-0" />
                    </a>
                  ) : <MediaPreview item={item} onOpen={() => setLightbox(item)} />}
                  <button type="button" disabled={jumping} className={GO_BUTTON} onClick={() => void goToMessage(item.messageId)}>
                    Go to message
                  </button>
                </li>
              ))}
            </ul>
          )}
          {loading && <p role="status" className="py-4 text-center text-sm text-zinc-300">Loading…</p>}
          {loadError && <p role="alert" className="py-3 text-center text-xs text-red-300">Could not load media.</p>}
          {!loading && (hasMore || loadError) && (
            <div className="mt-3 flex justify-center">
              <button type="button" className="rounded-lg border border-violet-300/20 px-4 py-2 text-xs text-violet-100 hover:bg-violet-300/10" onClick={loadMore}>
                {loadError ? "Retry" : "Load more"}
              </button>
            </div>
          )}
        </div>
        {(jumping || jumpError) && (
          <p role={jumpError ? "alert" : "status"} className="border-t border-white/10 px-3 py-2 text-center text-xs text-zinc-200">
            {jumpError ? "Could not open this message. Try again." : "Finding message…"}
          </p>
        )}
      </div>

      {lightbox && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.kind === "Videos" ? "Video preview" : "Photo preview"}
          tabIndex={-1}
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/85 outline-none backdrop-blur-md"
          onClick={(event) => { event.stopPropagation(); setLightbox(null); }}
        >
          <div className="absolute right-4 top-4 flex gap-2">
            <a href={lightbox.url} download target={readChatMediaReference(lightbox.url) ? undefined : "_blank"} rel="noopener noreferrer" aria-label="Download media" className={ICON_BUTTON} onClick={(event) => event.stopPropagation()}>
              <Download size={16} />
            </a>
            <button type="button" aria-label="Close preview" className={ICON_BUTTON} onClick={() => setLightbox(null)}>
              <X size={16} />
            </button>
          </div>
          {lightbox.kind === "Videos" ? (
            <video src={lightbox.url} controls playsInline className="max-h-[85dvh] max-w-[90vw] rounded-xl" onClick={(event) => event.stopPropagation()} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- Full-size gallery image from the existing CDN.
            <img src={lightbox.url} alt="Full-size attachment" className="max-h-[85dvh] max-w-[90vw] rounded-xl object-contain" onClick={(event) => event.stopPropagation()} />
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}

function MediaPreview({ item, onOpen }: { item: GalleryItem; onOpen: () => void }) {
  const video = item.kind === "Videos";
  const preview = video ? videoPoster(item.url, 300) : decoSrc(item.url, 300);
  return (
    <button
      type="button"
      aria-label={video ? "Open video" : "Open photo"}
      className="relative grid aspect-square w-full place-items-center overflow-hidden bg-white/[0.04] text-violet-300 focus-visible:outline-2 focus-visible:outline-violet-400"
      onClick={onOpen}
    >
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- Preview already resized by the existing CDN.
        <img src={preview} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
      )}
      {video && <Film size={24} className="relative rounded bg-black/60 p-1 text-white" />}
    </button>
  );
}
