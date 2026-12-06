"use client";

import { memo, useEffect, useState } from "react";
import { ChevronRight, MessageCircle } from "lucide-react";
import { findUserByUsername } from "@/lib/firestore/users";
import type { User } from "@/types/user";

interface Props {
  username: string;
  isMine: boolean;
  myUid: string | null;
  onOpenProfile: (user: User) => void;
  onStartChat: (userId: string) => void;
  onLayout?: () => void;
}

const profileCache = new Map<string, User | null>();
const profileRequests = new Map<string, Promise<User | null>>();

function loadProfile(username: string): Promise<User | null> {
  const cached = profileCache.get(username);
  if (cached !== undefined) return Promise.resolve(cached);

  let request = profileRequests.get(username);
  if (!request) {
    request = findUserByUsername(username)
      .catch(() => null)
      .then((result) => {
        profileCache.set(username, result);
        return result;
      })
      .finally(() => profileRequests.delete(username));
    profileRequests.set(username, request);
  }
  return request;
}

const ProfileShareCard = memo(function ProfileShareCard({
  username,
  isMine,
  myUid,
  onOpenProfile,
  onStartChat,
  onLayout,
}: Props) {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadProfile(username).then((result) => {
      if (!cancelled) setUser(result);
    });
    return () => {
      cancelled = true;
    };
  }, [username]);

  useEffect(() => {
    if (user) onLayout?.();
  }, [user, onLayout]);

  if (!user) return null;

  const isOwnProfile = user.id === myUid;
  const surface = isMine
    ? "border-white/15 bg-black/20"
    : "border-[#7c5cff]/20 bg-[#7c5cff]/[0.07]";

  return (
    <div className={`mt-2 w-[288px] max-w-full overflow-hidden rounded-xl border ${surface}`}>
      <button
        type="button"
        onClick={() => onOpenProfile(user)}
        className="group/profile flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-current/[0.05] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current"
      >
        {user.avatar ? (
          <img
            src={user.avatar}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-10 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#7c5cff]/20 text-sm font-semibold">
            {user.username[0]?.toUpperCase()}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-5">@{user.username}</span>
          {user.bio && (
            <span className="mt-0.5 block truncate text-xs leading-4 opacity-75">{user.bio}</span>
          )}
        </span>
        <ChevronRight
          size={16}
          aria-hidden="true"
          className="shrink-0 opacity-60 transition-transform group-hover/profile:translate-x-0.5"
        />
      </button>
      {!isOwnProfile && myUid && (
        <button
          type="button"
          onClick={() => onStartChat(user.id)}
          className="flex w-full items-center justify-center gap-1.5 border-t border-current/10 px-3 py-2 text-xs font-medium transition-colors hover:bg-current/[0.05] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current"
        >
          <MessageCircle size={14} aria-hidden="true" />
          Chat
        </button>
      )}
    </div>
  );
});

export default ProfileShareCard;
