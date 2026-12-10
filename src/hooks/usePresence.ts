"use client";

import { useEffect } from "react";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

const HEARTBEAT_INTERVAL_MS = 60_000;

export function usePresence(uid: string | null) {
  useEffect(() => {
    if (!uid) return;

    const userRef = doc(db, "users", uid);

    let disposed = false;
    let pending = false;
    const canRenew = () =>
      !disposed &&
      auth.currentUser?.uid === uid &&
      document.visibilityState === "visible" &&
      navigator.onLine;

    async function renewPresence() {
      if (pending || !canRenew()) return;
      pending = true;
      try {
        // Transactions fail offline. A queued write could report a stale session
        // as active with a new server timestamp after the connection returns.
        await runTransaction(db, async (transaction) => {
          if (!canRenew()) return;
          const user = await transaction.get(userRef);
          if (user.exists() && canRenew()) {
            transaction.update(userRef, { online: true, lastSeen: serverTimestamp() });
          }
        });
      } catch (error) {
        if (canRenew()) console.warn("Presence update failed:", error);
      } finally {
        pending = false;
      }
    }

    // Let the last heartbeat expire when this session leaves. Another tab or
    // device may still be renewing the same user's status.
    void renewPresence();
    const heartbeat = setInterval(renewPresence, HEARTBEAT_INTERVAL_MS);
    document.addEventListener("visibilitychange", renewPresence);
    window.addEventListener("online", renewPresence);
    window.addEventListener("pageshow", renewPresence);

    return () => {
      disposed = true;
      clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", renewPresence);
      window.removeEventListener("online", renewPresence);
      window.removeEventListener("pageshow", renewPresence);
    };
  }, [uid]);
}
