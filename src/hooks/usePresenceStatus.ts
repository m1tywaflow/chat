"use client";

import { useSyncExternalStore } from "react";
import { formatLastSeen, isOnline, type Presence } from "@/lib/formatLastSeen";

const REFRESH_INTERVAL_MS = 5_000;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let presenceTime = Date.now();

function refresh() {
  presenceTime = Date.now();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (timer === undefined) {
    presenceTime = Date.now();
    timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refresh);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = undefined;
      document.removeEventListener("visibilitychange", refresh);
    }
  };
}

export function useOnlineStatus(user: Presence | null | undefined) {
  return useSyncExternalStore(subscribe, () => isOnline(user), () => false);
}

export function usePresenceStatus(user: Presence | null | undefined) {
  return useSyncExternalStore(subscribe, () => {
    const now = Date.now();
    return isOnline(user, now) ? "Online" : formatLastSeen(user?.lastSeen, now);
  }, () => "Offline");
}

export function usePresenceTime() {
  return useSyncExternalStore(
    subscribe,
    () => presenceTime,
    () => 0
  );
}
