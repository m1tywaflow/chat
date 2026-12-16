"use client";

import { useEffect, useState } from "react";
import { arrayRemove, arrayUnion, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

const EMPTY_KEYS: ReadonlySet<string> = new Set();

interface ArchiveSnapshot {
  uid: string;
  keys: ReadonlySet<string>;
  mode: "cloud" | "device" | "unavailable";
}

function archiveRef(uid: string) {
  // User profiles are public. Keep conversation IDs in a private document.
  return doc(db, "users", uid, "settings", "archive");
}

function deviceKey(uid: string) {
  return `nexo-archive:${uid}`;
}

function readDeviceKeys(uid: string) {
  try {
    const keys: unknown = JSON.parse(localStorage.getItem(deviceKey(uid)) ?? "[]");
    if (Array.isArray(keys)) return new Set<string>(keys.filter((key) => typeof key === "string"));
  } catch {
    // Cloud storage still works if browser storage is disabled.
  }
  return new Set<string>();
}

async function importDeviceKeys(uid: string, keys: Set<string>) {
  await setDoc(archiveRef(uid), { keys: arrayUnion(...keys) }, { merge: true });
  const remaining = [...readDeviceKeys(uid)].filter((key) => !keys.has(key));
  if (remaining.length) localStorage.setItem(deviceKey(uid), JSON.stringify(remaining));
  else localStorage.removeItem(deviceKey(uid));
}

export function useConversationArchive(uid: string | undefined) {
  const [snapshot, setSnapshot] = useState<ArchiveSnapshot | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const current = snapshot?.uid === uid ? snapshot : null;

  useEffect(() => {
    if (!uid) return;
    const showDeviceArchive = () => setSnapshot({ uid, keys: readDeviceKeys(uid), mode: "device" });
    const syncDeviceArchive = (event: StorageEvent) => {
      if (event.key === deviceKey(uid)) showDeviceArchive();
    };
    let pendingImport = readDeviceKeys(uid).size > 0;
    const unsubscribe = onSnapshot(
      archiveRef(uid),
      { includeMetadataChanges: pendingImport },
      (snap) => {
        if (pendingImport && snap.metadata.fromCache) {
          showDeviceArchive();
          return;
        }
        const values = snap.data()?.keys;
        const keys = new Set<string>(Array.isArray(values) ? values : []);
        // Only a server response confirms that the new private rules are available.
        if (pendingImport) {
          pendingImport = false;
          const local = readDeviceKeys(uid);
          if (local.size) {
            for (const key of local) keys.add(key);
            void importDeviceKeys(uid, local).catch(() => setFailedFor(uid));
          }
        }
        setSnapshot({ uid, keys, mode: "cloud" });
      },
      (error) => {
        if (error.code === "permission-denied") {
          showDeviceArchive();
          window.addEventListener("storage", syncDeviceArchive);
          return;
        }
        console.warn("Archive subscription failed:", error);
        setSnapshot({ uid, keys: EMPTY_KEYS, mode: "unavailable" });
      }
    );
    return () => {
      unsubscribe();
      window.removeEventListener("storage", syncDeviceArchive);
    };
  }, [uid]);

  async function setArchived(key: string, archived: boolean) {
    if (!uid || !current || current.mode === "unavailable") return false;
    setFailedFor(null);
    try {
      if (current.mode === "device") {
        const keys = readDeviceKeys(uid);
        if (archived) keys.add(key);
        else keys.delete(key);
        localStorage.setItem(deviceKey(uid), JSON.stringify([...keys]));
        setSnapshot({ uid, keys, mode: "device" });
        return true;
      }
      await setDoc(
        archiveRef(uid),
        { keys: archived ? arrayUnion(key) : arrayRemove(key) },
        { merge: true }
      );
      return true;
    } catch (error) {
      console.warn("Archive update failed:", error);
      setFailedFor(uid);
      return false;
    }
  }

  return {
    keys: current?.keys ?? EMPTY_KEYS,
    loaded: !!current,
    unavailable: current?.mode === "unavailable",
    deviceOnly: current?.mode === "device",
    saveFailed: failedFor === uid,
    dismissError: () => setFailedFor(null),
    setArchived,
  };
}
