"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, CircleAlert, LoaderCircle, Plus, RadioTower, Search, X } from "lucide-react";
import Image from "next/image";
import type { Channel } from "@/types/channel";
import {
  getPopularChannels,
  searchChannels,
  subscribeToChannel,
  unsubscribeFromChannel,
} from "@/lib/firestore/channels";
import styles from "./ChannelSearchModal.module.css";

type ChannelResults = { channels: Channel[]; failed: boolean };

export default function ChannelSearchModal({
  uid,
  myChannelIds,
  isLight,
  onClose,
  onOpenChannel,
}: {
  uid: string;
  myChannelIds: Set<string>;
  isLight: boolean;
  onClose: () => void;
  onOpenChannel: (channelId: string) => void;
}) {
  const titleId = useId();
  const resultsId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [popular, setPopular] = useState<ChannelResults | null>(null);
  const [search, setSearch] = useState<(ChannelResults & { query: string }) | null>(null);
  const [subscriptionOverrides, setSubscriptionOverrides] = useState(
    () => new Map<string, boolean>()
  );
  const [pendingSubscriptions, setPendingSubscriptions] = useState<Set<string>>(
    () => new Set()
  );
  const query = term.trim();
  const discover = query === "";
  const result = discover ? popular : search?.query === query ? search : null;
  const loading = result === null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    searchRef.current?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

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
    const previousOverride = subscriptionOverrides.get(channelId);
    const wasSubscribed = previousOverride ?? myChannelIds.has(channelId);
    setPendingSubscriptions((prev) => new Set(prev).add(channelId));
    setSubscriptionOverrides((prev) => new Map(prev).set(channelId, !wasSubscribed));
    try {
      if (wasSubscribed) await unsubscribeFromChannel(channelId, uid);
      else await subscribeToChannel(channelId, uid);
    } catch (error) {
      console.error("Channel subscription failed:", error);
      setSubscriptionOverrides((prev) => {
        const next = new Map(prev);
        if (previousOverride !== undefined) next.set(channelId, previousOverride);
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
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      data-theme={isLight ? "light" : "dark"}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.panel}>
        <header className={styles.header}>
          <span className={styles.icon}><RadioTower size={24} strokeWidth={1.7} aria-hidden /></span>
          <h2 id={titleId}>Find a channel</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close channel search"
            className={styles.close}
          >
            <X size={20} aria-hidden />
          </button>
        </header>

        <div className={styles.search}>
          <Search size={19} aria-hidden />
          <input
            ref={searchRef}
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            aria-label="Search by channel name"
            placeholder="Search by channel name"
            autoComplete="off"
          />
          {term && (
            <button type="button" className={styles.clear} aria-label="Clear search" onClick={() => {
              setTerm("");
              searchRef.current?.focus();
            }}>
              <X size={16} aria-hidden />
            </button>
          )}
        </div>

        <h3 id={resultsId} className={styles.resultsHeading}>{discover ? "Popular channels" : "Search results"}</h3>

        <section key={query} className={styles.results} aria-labelledby={resultsId}>
          {loading && (
            <div role="status" aria-label={discover ? "Loading popular channels" : "Searching channels"}>
              {[0, 1, 2].map((index) => (
                <div key={index} className={styles.skeleton} aria-hidden>
                  <span />
                  <span />
                  <span />
                </div>
              ))}
            </div>
          )}

          {result && result.channels.length === 0 && (
            <div className={styles.empty} role="status">
              <span>{result.failed ? <CircleAlert size={20} aria-hidden /> : <Search size={20} aria-hidden />}</span>
              <p>{result.failed
                ? discover ? "Couldn’t load popular channels" : "Couldn’t search channels"
                : discover ? "No popular channels yet" : `No channels match “${query}”`}</p>
            </div>
          )}

          {!!result?.channels.length && <ul className={styles.list}>{result.channels.map((channel) => {
            const isSub = subscriptionOverrides.get(channel.id) ?? myChannelIds.has(channel.id);
            const isOwner = channel.ownerId === uid;
            const isPending = pendingSubscriptions.has(channel.id);
            return (
              <li key={channel.id} className={styles.row}>
                <button type="button" onClick={() => handleOpen(channel.id)} className={styles.channel} title={channel.name}>
                  <span className={styles.avatar} aria-hidden>
                    {channel.avatarUrl ? (
                      <Image
                        src={channel.avatarUrl}
                        alt=""
                        width={42}
                        height={42}
                        unoptimized
                      />
                    ) : Array.from(channel.name.trim())[0]?.toLocaleUpperCase()}
                  </span>
                  <span className={styles.channelText}>
                    <span className={styles.channelName}>{channel.name}</span>
                    <span className={styles.subscriberCount}>
                      {channel.subscriberCount} {channel.subscriberCount === 1 ? "subscriber" : "subscribers"}
                    </span>
                  </span>
                </button>
                {isOwner ? (
                  <span className={styles.action} data-state="owner">Your channel</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void toggleSub(channel.id, channel.ownerId)}
                    className={styles.action}
                    data-state={isSub ? "subscribed" : "subscribe"}
                    aria-label={isSub ? `Unsubscribe from ${channel.name}` : `Subscribe to ${channel.name}`}
                    aria-busy={isPending}
                    disabled={isPending}
                  >
                    {isPending ? <LoaderCircle size={15} className={styles.spinner} aria-hidden />
                      : isSub ? <Check size={15} aria-hidden /> : <Plus size={15} aria-hidden />}
                    {isSub ? "Subscribed" : "Subscribe"}
                  </button>
                )}
              </li>
            );
          })}</ul>}
        </section>
      </div>
    </dialog>
  );
}
