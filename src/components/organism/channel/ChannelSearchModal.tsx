"use client";

import { useState, useEffect } from "react";
import { X, Search, Check, Radio } from "lucide-react";
import Image from "next/image";
import type { Channel } from "@/types/channel";
import {
  getPopularChannels,
  searchChannels,
  subscribeToChannel,
  unsubscribeFromChannel,
} from "@/lib/firestore/channels";

type ChannelResults = { channels: Channel[]; failed: boolean };

export default function ChannelSearchModal({
  uid,
  myChannelIds,
  onClose,
  onOpenChannel,
}: {
  uid: string;
  myChannelIds: Set<string>;
  onClose: () => void;
  onOpenChannel: (channelId: string) => void;
}) {
  const [term, setTerm] = useState("");
  const [popular, setPopular] = useState<ChannelResults | null>(null);
  const [search, setSearch] = useState<(ChannelResults & { query: string }) | null>(null);
  const [subscribed, setSubscribed] = useState<Set<string>>(myChannelIds);
  const [pendingSubscriptions, setPendingSubscriptions] = useState<Set<string>>(
    () => new Set()
  );
  const query = term.trim();
  const discover = query === "";
  const result = discover ? popular : search?.query === query ? search : null;
  const loading = result === null;

  useEffect(() => {
    let cancelled = false;
    getPopularChannels()
      .then((channels) => {
        if (!cancelled) setPopular({ channels, failed: false });
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Popular channels failed:", error);
        setPopular({ channels: [], failed: true });
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      try {
        const channels = await searchChannels(query);
        if (!cancelled) setSearch({ query, channels, failed: false });
      } catch (error) {
        if (cancelled) return;
        console.error("Channel search failed:", error);
        setSearch({ query, channels: [], failed: true });
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query]);

  async function toggleSub(channelId: string, ownerId: string) {
    if (ownerId === uid || pendingSubscriptions.has(channelId)) return;
    const wasSubscribed = subscribed.has(channelId);
    setPendingSubscriptions((prev) => new Set(prev).add(channelId));
    setSubscribed((prev) => {
      const next = new Set(prev);
      if (wasSubscribed) next.delete(channelId);
      else next.add(channelId);
      return next;
    });
    try {
      if (wasSubscribed) await unsubscribeFromChannel(channelId, uid);
      else await subscribeToChannel(channelId, uid);
    } catch (error) {
      console.error("Channel subscription failed:", error);
      setSubscribed((prev) => {
        const next = new Set(prev);
        if (wasSubscribed) next.add(channelId);
        else next.delete(channelId);
        return next;
      });
    } finally {
      setPendingSubscriptions((prev) => {
        const next = new Set(prev);
        next.delete(channelId);
        return next;
      });
    }
  }

  function handleOpen(channelId: string) {
    onOpenChannel(channelId);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-3 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Find a channel"
        className="relative w-full max-w-[400px] h-[560px] max-h-full flex flex-col rounded-md bg-[#0a0913]/95 border border-white/[0.07] shadow-[0_24px_80px_-12px_rgba(0,0,0,0.8)] overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-2 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute -top-24 -left-16 w-64 h-64 rounded-full bg-[#7c5cff]/20 blur-[80px] animate-pulse" />
        <div className="pointer-events-none absolute -bottom-24 -right-16 w-64 h-64 rounded-full bg-[#4f46e5]/15 blur-[80px]" />

        <div className="relative flex items-center justify-between px-6 pt-6 pb-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-sm bg-[#7c5cff]/15 border border-[#7c5cff]/20 flex items-center justify-center text-[#a78bfa]">
              <Radio size={15} />
            </div>
            <h3 className="text-[16px] font-semibold text-white tracking-tight">
              Find a channel
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close channel search"
            className="w-8 h-8 flex items-center justify-center rounded-sm text-zinc-500 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="relative px-6 pb-4 shrink-0">
          <div className="group relative">
            <Search
              size={15}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-600 group-focus-within:text-[#a78bfa] transition-colors"
            />
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              aria-label="Search by channel name"
              placeholder="Search by channel name"
              autoFocus
              className="w-full h-11 pl-11 pr-4 rounded-sm bg-white/[0.04] border border-white/[0.08] text-[13.5px] text-white placeholder:text-zinc-600 outline-none focus:bg-white/[0.06] focus:border-[#7c5cff]/40 focus:shadow-[0_0_0_4px_rgba(124,92,255,0.08)] transition-all"
            />
          </div>
        </div>

        <div className="relative flex-1 min-h-0 overflow-y-auto px-3 pb-3">
          {discover && (
            <h4 className="px-3 py-1.5 text-xs font-medium text-zinc-400">Popular channels</h4>
          )}
          {loading && (
            <div className="space-y-1.5 px-2 py-1" role="status" aria-label={discover ? "Loading popular channels" : "Searching channels"}>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-sm animate-pulse"
                >
                  <div className="shrink-0 w-10 h-10 rounded-full bg-white/[0.06]" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-2/5 rounded-sm bg-white/[0.06]" />
                    <div className="h-2.5 w-1/4 rounded-sm bg-white/[0.04]" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {result && result.channels.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-2.5 min-h-32 px-4 text-center" role="status">
              <div className="w-11 h-11 rounded-sm bg-white/[0.04] border border-white/[0.06] flex items-center justify-center text-zinc-600">
                <Search size={16} />
              </div>
              <div className="text-[13px] text-zinc-500">
                {result.failed
                  ? discover ? "Couldn’t load popular channels" : "Couldn’t search channels"
                  : discover ? "No popular channels yet" : `No channels match “${query}”`}
              </div>
            </div>
          )}

          {result?.channels.map((ch) => {
            const isSub = subscribed.has(ch.id);
            const isOwner = ch.ownerId === uid;
            const isPending = pendingSubscriptions.has(ch.id);
            return (
              <div
                key={ch.id}
                className="group flex items-center gap-2 rounded-sm pr-3 hover:bg-white/[0.04] transition-colors"
              >
                <button type="button" onClick={() => handleOpen(ch.id)} className="flex flex-1 min-w-0 items-center gap-3 rounded-sm pl-3 py-2.5 text-left cursor-pointer focus-visible:outline focus-visible:outline-[#a78bfa]">
                  <div className="relative shrink-0 w-10 h-10 rounded-full overflow-hidden">
                    <div className="absolute inset-0 rounded-full ring-1 ring-white/[0.06] group-hover:ring-[#7c5cff]/40 transition-all" />
                    {ch.avatarUrl ? (
                      <Image
                        src={ch.avatarUrl}
                        alt=""
                        width={40}
                        height={40}
                        unoptimized
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#7c5cff]/25 to-[#4f46e5]/15 flex items-center justify-center text-[#c4b5fd] text-sm font-semibold">
                        {ch.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13.5px] font-medium text-white truncate">
                      {ch.name}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {ch.subscriberCount} {ch.subscriberCount === 1 ? "subscriber" : "subscribers"}
                    </div>
                  </div>
                </button>
                {isOwner ? (
                  <span className="shrink-0 px-3 py-1.5 rounded-sm text-[11.5px] font-medium bg-white/[0.04] text-zinc-500 border border-white/[0.07]">
                    Your channel
                  </span>
                ) : (
                  <button
                    onClick={() => toggleSub(ch.id, ch.ownerId)}
                    className={`shrink-0 px-3 py-1.5 rounded-sm text-[11.5px] font-medium transition-all cursor-pointer ${
                      isSub
                        ? "bg-[#34D399]/10 text-[#34D399] border border-[#34D399]/20 hover:bg-[#34D399]/[0.15]"
                        : "bg-[#7c5cff]/15 text-[#a78bfa] border border-[#7c5cff]/25 hover:bg-[#7c5cff]/25"
                    }`}
                    disabled={isPending}
                  >
                    {isPending ? "Updating…" : isSub ? (
                      <span className="flex items-center gap-1">
                        <Check size={11} />
                        Subscribed
                      </span>
                    ) : (
                      "Subscribe"
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
