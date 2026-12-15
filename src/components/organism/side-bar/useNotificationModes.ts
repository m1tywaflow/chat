"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

const notificationModes = [
  { value: "all", label: "All" },
  { value: "mentions", label: "Mentions and replies" },
  { value: "muted", label: "Muted" },
] as const;

export type NotificationMode = typeof notificationModes[number]["value"];
export type NotificationKind = "chat" | "group" | "channel";
type Modes = Partial<Record<NotificationKind, Record<string, NotificationMode>>>;
type Choice = {
  kind: NotificationKind;
  id: string;
  mode: NotificationMode;
  revision: string;
};

const EMPTY_CHOICES = new Map<string, Choice>();
const kinds: NotificationKind[] = ["chat", "group", "channel"];

export function getNotificationOptions(kind: NotificationKind) {
  return kind === "chat" ? [notificationModes[0], notificationModes[2]] : notificationModes;
}

function isMode(kind: NotificationKind, value: string): value is NotificationMode {
  return getNotificationOptions(kind).some((option) => option.value === value);
}

function settingsRef(uid: string) {
  return doc(db, "users", uid, "settings", "notifications");
}

function devicePrefix(uid: string) {
  return `nexo:notification-mode:${uid}:`;
}

function deviceKey(uid: string, kind: NotificationKind, id: string) {
  return devicePrefix(uid) + kind + ":" + id;
}

function readChoices(uid: string) {
  const choices = new Map<string, Choice>();
  const prefix = devicePrefix(uid);
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      try {
        const choice = JSON.parse(localStorage.getItem(key) ?? "null") as Choice | null;
        if (choice && kinds.includes(choice.kind) && typeof choice.id === "string" &&
            typeof choice.revision === "string" && isMode(choice.kind, choice.mode) &&
            key === deviceKey(uid, choice.kind, choice.id)) choices.set(key, choice);
      } catch {
        // Ignore an invalid entry without dropping the other settings.
      }
    }
  } catch {
    // Saving directly to the account is still possible when local storage is blocked.
  }
  return choices;
}

export function useNotificationModes(uid?: string) {
  const [cloud, setCloud] = useState<{ uid: string; modes: Modes; available: boolean } | null>(null);
  const [device, setDevice] = useState<{ uid: string; choices: Map<string, Choice> } | null>(null);
  const [saveError, setSaveError] = useState("");
  const account = cloud?.uid === uid ? cloud : null;
  const choices = device?.uid === uid ? device?.choices ?? EMPTY_CHOICES : EMPTY_CHOICES;
  const canSync = account?.available === true;

  useEffect(() => {
    if (!uid) return;
    const refresh = () => setDevice({ uid, choices: readChoices(uid) });
    const initial = window.setTimeout(refresh, 0);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith(devicePrefix(uid))) refresh();
    };
    window.addEventListener("storage", onStorage);
    const unsubscribe = onSnapshot(settingsRef(uid), { includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.fromCache) return;
      setCloud({ uid, modes: snap.data() ?? {}, available: true });
    }, () => setCloud({ uid, modes: {}, available: false }));
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("storage", onStorage);
      unsubscribe();
    };
  }, [uid]);

  useEffect(() => {
    if (!uid || !canSync || !choices.size) return;
    let active = true;
    const modes: Modes = {};
    for (const { kind, id, mode } of choices.values()) {
      modes[kind] = { ...modes[kind], [id]: mode };
    }
    void setDoc(settingsRef(uid), modes, { merge: true }).then(() => {
      if (!active) return;
      for (const [key, choice] of choices) {
        const saved = JSON.stringify(choice);
        if (localStorage.getItem(key) === saved) localStorage.removeItem(key);
      }
      setDevice({ uid, choices: readChoices(uid) });
    }).catch(() => {
      // Keep the choices on this device if the account write fails.
    });
    return () => { active = false; };
  }, [uid, canSync, choices]);

  function getMode(kind: NotificationKind, id: string): NotificationMode {
    const pending = uid && choices.get(deviceKey(uid, kind, id));
    if (pending) return pending.mode;
    const stored = account?.modes[kind]?.[id];
    return stored && isMode(kind, stored) ? stored : "all";
  }

  async function save(kind: NotificationKind, id: string, mode: string) {
    if (!uid || !isMode(kind, mode)) return false;
    setSaveError("");
    try {
      const choice: Choice = { kind, id, mode, revision: crypto.randomUUID() };
      localStorage.setItem(deviceKey(uid, kind, id), JSON.stringify(choice));
      setDevice({ uid, choices: readChoices(uid) });
      return true;
    } catch {
      try {
        if (canSync) {
          await setDoc(settingsRef(uid), { [kind]: { [id]: mode } }, { merge: true });
          return true;
        }
      } catch {
        // Report failure when neither storage location could save the setting.
      }
      setSaveError("Couldn't save notification settings. Try again.");
      return false;
    }
  }

  return { getMode, save, saveError, loaded: device?.uid === uid && !!account, deviceOnly: !canSync };
}
