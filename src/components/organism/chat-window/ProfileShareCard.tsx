"use client";

import { memo, useEffect, useState } from "react";
import { MessageCircle, UserRound } from "lucide-react";
import { findUserByUsername } from "@/lib/firestore/users";
import type { User } from "@/types/user";

interface Props {
  username: string;
  isMine: boolean;
  myUid: string | null;
  onOpenProfile: (userId: string) => void;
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
  const surface = isMine ? "bg-white/[0.14]" : "bg-[#7c5cff]/[0.10]";
  const accent = isMine ? "text-white/80" : "text-[#b9a8ff]";

  return (
    <div className={`mt-2 overflow-hidden rounded-xl border border-white/[0.12] ${surface}`}>
      <button
        type="button"
        onClick={() => onOpenProfile(user.id)}
        className="flex w-full items-center gap-3 p-3 text-left hover:bg-white/[0.06] transition-colors"
      >
        {user.avatar ? (
          <img
            src={user.avatar}
            alt={user.username}
            loading="lazy"
            decoding="async"
            className="h-11 w-11 rounded-full object-cover ring-1 ring-white/15"
          />
        ) : (
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#7c5cff]/35 font-semibold text-white ring-1 ring-white/15">
            {user.username[0]?.toUpperCase()}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{user.username}</span>
          <span className={`block truncate text-[11px] ${accent}`}>@{user.username}</span>
          {user.bio && <span className="mt-0.5 block truncate text-[11px] opacity-70">{user.bio}</span>}
        </span>
        <UserRound size={17} className="shrink-0 opacity-60" />
      </button>
      {!isOwnProfile && myUid && (
        <button
          type="button"
          onClick={() => onStartChat(user.id)}
          className="flex w-full items-center justify-center gap-2 border-t border-white/[0.10] py-2 text-[12px] font-medium text-[#c2b5ff] hover:bg-white/[0.06] transition-colors"
        >
          <MessageCircle size={14} />
          Chat
        </button>
      )}
    </div>
  );
});

export default ProfileShareCard;
