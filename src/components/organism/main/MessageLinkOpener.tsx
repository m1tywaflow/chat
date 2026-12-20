"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { searchResultStillAvailable } from "@/lib/firestore/globalMessageSearch";
import { isMessageLinkHash, parseMessageLinkHash } from "@/lib/message-links";
import { openSearchMessage } from "@/hooks/useSearchMessageJump";

export default function MessageLinkOpener({ uid }: { uid: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active: AbortController | null = null;
    async function open() {
      active?.abort();
      const { hash, pathname, search } = window.location;
      if (!isMessageLinkHash(hash)) return;
      const controller = new AbortController();
      active = controller;
      const isCurrent = () => !controller.signal.aborted && auth.currentUser?.uid === uid;
      const target = parseMessageLinkHash(hash);

      let available = false;
      try {
        available = target ? await searchResultStillAvailable(target) : await Promise.resolve(false);
      } catch {
        // Missing and inaccessible messages use the same feedback.
      }
      if (!isCurrent() || window.location.hash !== hash) return;
      setFailed(false);
      window.history.replaceState(window.history.state, "", pathname + search);

      try {
        if (target && available && await openSearchMessage(target, controller.signal)) return;
      } catch {
        // Treat a failed timeline jump like an unavailable message.
      }
      if (isCurrent()) setFailed(true);
    }
    const onHashChange = () => void open();
    window.addEventListener("hashchange", onHashChange);
    onHashChange();
    return () => {
      active?.abort();
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [uid]);

  if (!failed) return null;
  return (
    <div role="alert" className="fixed top-16 left-1/2 z-[1100] flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-4 rounded-xl border border-white/10 bg-[#181529] px-4 py-3 text-sm text-white shadow-xl">
      This message is unavailable.
      <button type="button" className="cursor-pointer text-violet-300" onClick={() => setFailed(false)}>
        Dismiss
      </button>
    </div>
  );
}
