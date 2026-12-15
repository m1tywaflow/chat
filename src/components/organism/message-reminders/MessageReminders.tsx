"use client";

import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from "react";
import { Bell, X } from "lucide-react";
import { openConversation } from "@/lib/mergeConversations";
import type { GalleryMessageJump } from "@/hooks/useGalleryMessageJump";

type ConversationType = "chat" | "group" | "channel";
type Target = { type: ConversationType; conversationId: string; messageId: string };
type Reminder = Target & { dueAt: number };
type ReminderContext = {
  chooseTime: (target: Target) => void;
  opening: Reminder | null;
  finishOpening: (reminder: Reminder, found: boolean) => void;
};

const Context = createContext<ReminderContext | null>(null);
const MAX_TIMEOUT = 2_147_483_647;

function targetKey(target: Target) {
  return JSON.stringify([target.type, target.conversationId, target.messageId]);
}

function readReminders(prefix: string): Reminder[] {
  const reminders: Reminder[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    try {
      const item = JSON.parse(localStorage.getItem(key) ?? "null") as Reminder | null;
      if (item && ["chat", "group", "channel"].includes(item.type) &&
          typeof item.conversationId === "string" && typeof item.messageId === "string" &&
          Number.isFinite(item.dueAt) && key === prefix + targetKey(item)) {
        reminders.push(item);
      }
    } catch {
      continue;
    }
  }
  return reminders.sort((a, b) => a.dueAt - b.dueAt);
}

export function MessageReminders({ uid, children }: { uid: string; children: ReactNode }) {
  const prefix = `nexo:message-reminder:${uid}:`;
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [now, setNow] = useState(0);
  const [target, setTarget] = useState<Target | null>(null);
  const [opening, setOpening] = useState<Reminder | null>(null);
  const [status, setStatus] = useState("");
  const refresh = useCallback(() => {
    try {
      setReminders(readReminders(prefix));
    } catch {
      setReminders([]);
    }
    setNow(Date.now());
  }, [prefix]);

  useEffect(() => {
    const sync = window.setTimeout(refresh, 0);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith(prefix)) refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(sync);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [prefix, refresh]);

  const next = reminders.find((reminder) => reminder.dueAt > now);
  const due = reminders.find((reminder) => reminder.dueAt <= now);
  const dueKey = due ? targetKey(due) : null;
  useEffect(() => {
    if (!next) return;
    const timer = window.setTimeout(refresh, Math.min(MAX_TIMEOUT, Math.max(0, next.dueAt - Date.now())));
    return () => window.clearTimeout(timer);
  }, [next, refresh]);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), 6000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const remove = useCallback((item: Reminder) => {
    try {
      const key = prefix + targetKey(item);
      const current = JSON.parse(localStorage.getItem(key) ?? "null") as Reminder | null;
      if (current?.dueAt === item.dueAt) localStorage.removeItem(key);
      refresh();
      return true;
    } catch {
      setStatus("Couldn't remove the reminder. Try again.");
      return false;
    }
  }, [prefix, refresh]);

  const finishOpening = useCallback((item: Reminder, found: boolean) => {
    setOpening((current) => current === item ? null : current);
    if (found) remove(item);
    else setStatus("Couldn't find that message. It may have been deleted or is unavailable.");
  }, [remove]);

  useEffect(() => {
    if (!opening) return;
    const timeout = window.setTimeout(() => finishOpening(opening, false), 30_000);
    return () => window.clearTimeout(timeout);
  }, [opening, finishOpening]);

  const selected = target && reminders.find((item) => targetKey(item) === targetKey(target));

  function schedule(item: Target, dueAt: number) {
    if (!Number.isFinite(dueAt) || dueAt <= Date.now()) return "Choose a time in the future.";
    try {
      localStorage.setItem(prefix + targetKey(item), JSON.stringify({ ...item, dueAt }));
      setStatus(`Reminder set for ${new Date(dueAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.`);
      setTarget(null);
      refresh();
      return "";
    } catch {
      return "Couldn't save the reminder on this device. Try again.";
    }
  }

  return (
    <Context.Provider value={{ chooseTime: setTarget, opening, finishOpening }}>
      {children}
      <div aria-live="polite" className="sr-only">
        {dueKey && <p key={dueKey}>A message reminder is ready.</p>}
      </div>
      <div className="fixed bottom-4 right-4 z-[1050] grid w-[min(22rem,calc(100%-2rem))] gap-2 text-white">
        {status && (
          <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#151223] px-4 py-3 text-sm shadow-lg">
            <p role="status" className="flex-1">{status}</p>
            <button type="button" onClick={() => setStatus("")} aria-label="Close notice"><X size={16} /></button>
          </div>
        )}
        {due && (
          <div role="group" aria-label="Message reminder" className="flex items-center gap-3 rounded-xl border border-violet-400/30 bg-[#151223] px-4 py-3 text-sm shadow-lg">
            <Bell size={18} aria-hidden="true" className="shrink-0 text-violet-300" />
            <button
              type="button"
              disabled={!!opening}
              className="flex-1 text-left"
              onClick={() => {
                setStatus("");
                setOpening(due);
                openConversation(due.type, due.conversationId);
              }}
            >
              <span className="block font-semibold">Message reminder</span>
              <span className="text-violet-300">{opening ? "Opening…" : "Go to message"}</span>
            </button>
            <button type="button" disabled={!!opening} onClick={() => remove(due)} aria-label="Dismiss reminder"><X size={16} /></button>
          </div>
        )}
      </div>
      {target && (
        <ReminderDialog
          onClose={() => setTarget(null)}
          onSchedule={(dueAt) => schedule(target, dueAt)}
          onRemove={selected ? () => {
            if (remove(selected)) {
              setTarget(null);
              setStatus("Reminder removed.");
            }
          } : undefined}
        />
      )}
    </Context.Provider>
  );
}

function ReminderDialog({ onClose, onSchedule, onRemove }: {
  onClose: () => void;
  onSchedule: (dueAt: number) => string;
  onRemove?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [custom, setCustom] = useState(false);
  const [time, setTime] = useState("");
  const [error, setError] = useState("");
  const option = "w-full rounded-lg border border-white/10 px-3 py-2 text-left hover:bg-white/10";
  useEffect(() => { dialog.current?.showModal(); }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="message-reminder-title"
      className="m-auto w-[min(23rem,calc(100%-2rem))] rounded-2xl border border-white/10 bg-[#151223] p-5 text-white backdrop:bg-black/60"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="message-reminder-title" className="text-lg font-semibold">Remind me</h2>
        <button type="button" onClick={onClose} aria-label="Close reminder options"><X size={18} /></button>
      </div>
      <p className="mb-3 text-sm text-zinc-400">Nexo shows reminders on this device while your chats are open.</p>
      <div className="grid gap-2 text-sm">
        <button type="button" className={option} onClick={() => setError(onSchedule(Date.now() + 3_600_000))}>In one hour</button>
        <button type="button" className={option} onClick={() => {
          const date = new Date();
          date.setDate(date.getDate() + 1);
          date.setHours(9, 0, 0, 0);
          setError(onSchedule(date.getTime()));
        }}>Tomorrow <span className="text-zinc-400">· 9:00 AM</span></button>
        <button type="button" className={option} aria-expanded={custom} onClick={() => { setCustom(!custom); setError(""); }}>Custom time</button>
        {custom && (
          <form className="grid gap-2" onSubmit={(event) => {
            event.preventDefault();
            setError(onSchedule(new Date(time).getTime()));
          }}>
            <label htmlFor="message-reminder-time">Date and time</label>
            <input id="message-reminder-time" type="datetime-local" value={time} onChange={(event) => setTime(event.target.value)} required className="rounded-lg border border-white/15 bg-white/5 px-2 py-2 [color-scheme:dark]" />
            <button type="submit" className="rounded-lg bg-violet-700 px-3 py-2 font-semibold hover:bg-violet-600">Set reminder</button>
          </form>
        )}
        {onRemove && <button type="button" className={option} onClick={onRemove}>Remove reminder</button>}
        {error && <p role="alert" className="text-red-300">{error}</p>}
      </div>
    </dialog>
  );
}

export function useReminderMenu(type: ConversationType, conversationId: string | null) {
  const chooseTime = useContext(Context)?.chooseTime;
  return chooseTime && conversationId
    ? (messageId: string) => chooseTime({ type, conversationId, messageId })
    : undefined;
}

export function useReminderJump(type: ConversationType, conversationId: string | null, ready: boolean, jump: GalleryMessageJump) {
  const { opening, finishOpening } = useContext(Context) ?? {};
  useEffect(() => {
    if (!opening || !finishOpening || !ready || opening.type !== type || opening.conversationId !== conversationId) return;
    const controller = new AbortController();
    void jump(opening.messageId, controller.signal).then(
      (found) => { if (!controller.signal.aborted) finishOpening(opening, found); },
      () => { if (!controller.signal.aborted) finishOpening(opening, false); },
    );
    return () => controller.abort();
  }, [opening, finishOpening, type, conversationId, ready, jump]);
}
