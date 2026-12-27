"use client";

import { useEffect, useState } from "react";
import { useUser } from "@/hooks/useUser";
import { auth } from "@/lib/firebase";
import { setUserBlock, subscribeToBlockedUsers } from "@/lib/firestore/userBlocks";

const buttonClass = "min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-violet-300 hover:bg-[#2b2041] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a996ff] disabled:opacity-50";

export default function BlockedUsers({ uid }: { uid: string }) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => subscribeToBlockedUsers(uid, setIds, () => setLoadError(true)), [uid, attempt]);

  function retry() {
    setLoadError(false);
    setIds(null);
    setAttempt((value) => value + 1);
  }

  async function unblock(peer: string) {
    if (pendingId !== null || auth.currentUser?.uid !== uid) return;
    setPendingId(peer);
    setFeedback(null);
    try {
      await setUserBlock(uid, peer, false);
      setFeedback({ text: "User unblocked.", error: false });
    } catch {
      setFeedback({ text: "Couldn't unblock this user. Try again.", error: true });
    } finally {
      setPendingId(null);
    }
  }

  if (loadError) return (
    <div className="flex flex-wrap items-center gap-x-3">
      <p role="alert" className="text-sm text-rose-300">Couldn’t load blocked users.</p>
      <button type="button" className={buttonClass} onClick={retry}>Try again</button>
    </div>
  );
  if (ids === null) return <p role="status" className="text-sm text-white/60">Loading blocked users…</p>;

  // Keep the row visible until Firestore confirms the local removal.
  const visibleIds = pendingId && !ids.includes(pendingId) ? [...ids, pendingId] : ids;

  return (
    <>
      {visibleIds.length === 0 ? (
        <p className="text-sm text-white/60">You haven’t blocked anyone.</p>
      ) : (
        <ul className="divide-y divide-white/[0.08] rounded-xl border border-white/[0.08] bg-[#171224]">
          {visibleIds.map((peer) => (
            <BlockedUserRow key={peer} peer={peer} pending={pendingId === peer} busy={pendingId !== null} onUnblock={unblock} />
          ))}
        </ul>
      )}
      {feedback && (
        <p role={feedback.error ? "alert" : "status"} className={`mt-2 text-sm ${feedback.error ? "text-rose-300" : "text-white/70"}`}>
          {feedback.text}
        </p>
      )}
    </>
  );
}

function BlockedUserRow({ peer, pending, busy, onUnblock }: {
  peer: string;
  pending: boolean;
  busy: boolean;
  onUnblock: (peer: string) => void;
}) {
  const user = useUser(peer);
  const username = typeof user?.username === "string" && user.username ? `@${user.username}` : "";

  return (
    <li className="flex items-center justify-between gap-2 px-3 py-1.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{username || "Unknown user"}</p>
        {!username && <p className="break-all text-xs text-white/55">{peer}</p>}
      </div>
      <button
        type="button"
        className={buttonClass}
        aria-label={`Unblock ${username || peer}`}
        disabled={busy}
        onClick={() => onUnblock(peer)}
      >
        {pending ? "Unblocking…" : "Unblock"}
      </button>
    </li>
  );
}
