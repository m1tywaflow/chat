"use client";

import { useEffect } from "react";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

export function usePresence(uid: string | null) {
  useEffect(() => {
    if (!uid) return;

    const userRef = doc(db, "users", uid);

    function setPresence(online: boolean) {
      if (auth.currentUser?.uid !== uid) return;
      void setDoc(
        userRef,
        { online, lastSeen: serverTimestamp() },
        { merge: true }
      ).catch((error: unknown) => {
        if (auth.currentUser?.uid === uid) console.warn("Presence update failed:", error);
      });
    }

    setPresence(true);

    const heartbeat = setInterval(() => {
      if (document.visibilityState === "visible") setPresence(true);
    }, 60_000);

    function handleVisibilityChange() {
      setPresence(document.visibilityState === "visible");
    }

    function handleBeforeUnload() {
      setPresence(false);
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      setPresence(false);
    };
  }, [uid]);
}
