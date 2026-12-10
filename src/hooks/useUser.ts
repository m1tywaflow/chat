import { useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  CachedUser,
  releaseUser,
  retainUser,
  useUserCacheStore,
} from "@/store/user-cache-store";

export function useUser(uid: string | null | undefined): CachedUser | null {
  useEffect(() => {
    if (!uid) return;
    retainUser(uid);
    return () => releaseUser(uid);
  }, [uid]);

  return useUserCacheStore((s) => (uid ? s.entries[uid] ?? null : null));
}

export function useUsers(uids: readonly string[]) {
  useEffect(() => {
    uids.forEach(retainUser);
    return () => uids.forEach(releaseUser);
  }, [uids]);

  return useUserCacheStore(useShallow((state) => uids.map((uid) => state.entries[uid])));
}
