"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { requestContentReports } from "@/lib/contentReportsClient";
import { reportReasons, type ReportAction, type ReportOutcome, type ReportRow } from "@/lib/contentReports";

const outcomeLabels: Record<ReportOutcome, string> = {
  hidden: "Content hidden",
  dismissed: "Report dismissed",
  unavailable: "Content no longer available",
};

export default function ModerationPage() {
  const [uid, setUid] = useState<string | null | undefined>();
  useEffect(() => onAuthStateChanged(auth, (user) => setUid(user?.uid ?? null)), []);

  return (
    <main className="min-h-dvh bg-[#09080f] text-white">
      <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8">
        <Link href="/settings" className="text-sm text-violet-300 hover:underline">Back to settings</Link>
        <h1 className="mt-5 text-3xl font-semibold">Content reports</h1>
        {uid === undefined && <p role="status" className="mt-5 text-sm text-zinc-300">Checking access…</p>}
        {uid === null && <p className="mt-5 text-sm text-zinc-300">Sign in to continue.</p>}
        {uid && <ReportQueue key={uid} />}
      </div>
    </main>
  );
}

function ReportQueue() {
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [confirmHide, setConfirmHide] = useState<string | null>(null);
  const lifetime = useRef<AbortController | null>(null);

  function load(after: string | null, signal: AbortSignal) {
    void requestContentReports({ signal }, after ? `?cursor=${encodeURIComponent(after)}` : "")
      .then(async (response) => {
        if (signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          setRows([]);
          setDenied(true);
          return;
        }
        if (!response.ok) throw new Error();
        const data: { items: ReportRow[]; cursor: string | null } = await response.json();
        if (signal.aborted) return;
        setRows((current) => after ? [...current, ...data.items] : data.items);
        setCursor(data.cursor);
        setLoaded(true);
      })
      .catch(() => {
        if (!signal.aborted) setError("Couldn’t load the reports. Try again.");
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
  }

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    load(null, controller.signal);
    return () => controller.abort();
  }, []);

  function loadMore() {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted) return;
    setLoading(true);
    setError("");
    load(cursor, signal);
  }

  async function resolve(id: string, action: ReportAction) {
    setReviewing(id);
    setError("");
    const signal = lifetime.current?.signal;
    try {
      const response = await requestContentReports({ method: "PATCH", body: JSON.stringify({ id, action }), signal });
      if (response.status === 401 || response.status === 403) {
        setRows([]);
        setDenied(true);
        return;
      }
      if (!response.ok) throw new Error();
      const { outcome }: { outcome: ReportOutcome } = await response.json();
      if (signal?.aborted) return;
      setRows((current) => current.map((row) => row.id === id ? { ...row, reviewed: true, outcome } : row));
      setConfirmHide(null);
    } catch {
      if (!signal?.aborted) setError("Couldn’t save the moderation decision. Try again.");
    } finally {
      if (!signal?.aborted) setReviewing(null);
    }
  }

  if (denied) return <p className="mt-5 text-sm text-zinc-300">Only moderators can view reports.</p>;

  return (
    <div className="mt-6 space-y-4">
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      {loaded && rows.length === 0 && <p className="text-sm text-zinc-300">No reports yet.</p>}
      {rows.map(({ id, target, reason, excerpt, imageOrVideo, voice, createdAt, reviewed, outcome }) => (
        <article key={id} className="space-y-3 rounded-xl border border-white/10 bg-white/[0.035] p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-medium">{reportReasons[reason]}</h2>
            <time dateTime={createdAt} className="text-xs text-zinc-400">{new Date(createdAt).toLocaleString()}</time>
          </div>
          <p className="break-all text-xs text-zinc-400">
            {target.kind === "channel" ? "Channel post" : target.kind === "group" ? "Group message" : "Direct message"} · {target.conversationId} / {target.contentId}
          </p>
          {excerpt && <blockquote className="whitespace-pre-wrap break-words border-l-2 border-violet-500/60 pl-3 text-sm text-zinc-200">{excerpt}</blockquote>}
          {(imageOrVideo || voice) && (
            <p className="text-sm text-zinc-300">{imageOrVideo ? "Includes an image or video." : ""}{voice ? " Includes a voice message." : ""}</p>
          )}
          {outcome ? <p role="status" className="text-sm text-zinc-300">{outcomeLabels[outcome]}</p> : (
            <div className="space-y-2">
              {reviewed && <p className="text-sm text-zinc-400">Previously marked reviewed</p>}
              {confirmHide === id && <p className="text-sm text-zinc-300">Hide this {target.kind === "channel" ? "post from the channel" : "message from the conversation"}?</p>}
              <div className="flex flex-wrap gap-2">
                {confirmHide === id ? (
                  <>
                    <button type="button" disabled={reviewing !== null} onClick={() => setConfirmHide(null)} className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15 disabled:opacity-50">Cancel</button>
                    <button type="button" disabled={reviewing !== null} onClick={() => void resolve(id, "hide")} className="rounded-lg bg-rose-900 px-3 py-2 text-sm hover:bg-rose-800 disabled:opacity-50">
                      {reviewing === id ? "Saving…" : "Confirm hide"}
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={reviewing !== null} onClick={() => setConfirmHide(id)} className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15 disabled:opacity-50">
                      {target.kind === "channel" ? "Hide post" : "Hide message"}
                    </button>
                    <button type="button" disabled={reviewing !== null} onClick={() => void resolve(id, "dismiss")} className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15 disabled:opacity-50">
                      {reviewing === id ? "Saving…" : "Dismiss report"}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </article>
      ))}
      {loading && <p role="status" className="text-sm text-zinc-300">Loading reports…</p>}
      {!loading && (cursor || !loaded) && (
        <button type="button" onClick={loadMore} className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15">
          {loaded ? "Load more" : "Retry"}
        </button>
      )}
    </div>
  );
}
