"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarClock, Paperclip, X } from "lucide-react";
import { auth } from "@/lib/firebase";
import type { ChannelPostMedia } from "@/lib/channelPostContent";

type Post = {
  id: string;
  text: string;
  imageUrl: string | null;
  media: ChannelPostMedia | null;
  publishAt: number;
  revision: number;
};
type Editor = {
  id: string;
  revision?: number;
  text: string;
  time: string;
  file: File | null;
  imageUrl: string | null;
  media: ChannelPostMedia | null;
  fromComposer: boolean;
};
type Props = {
  channelId: string;
  draft: { text: string; file: File | null };
  onClose: () => void;
  onDraftScheduled: () => void;
  upload: (file: File) => Promise<{ url: string; width: number; height: number }>;
};

const fieldClass = "w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white";
const buttonClass = "rounded-lg border border-white/10 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-50";

function localInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

async function request(channelId: string, method: string, editor?: Pick<Editor, "id" | "revision">, body?: unknown, signal?: AbortSignal) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Sign in to manage scheduled posts.");
  const params = new URLSearchParams({ channelId });
  if (editor) params.set("id", editor.id);
  if (editor?.revision) params.set("revision", String(editor.revision));
  const result = await fetch(`/api/channels/scheduled-posts?${params}`, {
    method, signal,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (result.status === 204) return null;
  const payload = await result.json().catch(() => null);
  if (!result.ok || !payload) throw new Error(payload?.error || "Could not load scheduled posts. Try again.");
  return payload as { posts: Post[]; enabled: boolean };
}

export default function ScheduledPostsDialog({ channelId, draft, onClose, onDraftScheduled, upload }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    dialog.current?.showModal();
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void request(channelId, "GET", undefined, undefined, controller.signal).then((result) => {
      if (!controller.signal.aborted && result) {
        setPosts(result.posts);
        setEnabled(result.enabled);
      }
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [channelId, refresh]);

  function start(post?: Post) {
    setError("");
    setNotice("");
    setCancelId(null);
    setEditor(post ? {
      ...post, time: localInput(new Date(post.publishAt)), file: null, fromComposer: false,
    } : {
      id: crypto.randomUUID(), text: draft.text, file: draft.file,
      time: localInput(new Date(Date.now() + 60 * 60_000)),
      imageUrl: null, media: null, fromComposer: true,
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const publishAt = new Date(editor.time).getTime();
    if (!Number.isFinite(publishAt) || publishAt <= Date.now()) {
      setError("Choose a future publication time.");
      return;
    }
    if (!editor.text.trim() && !editor.file && !editor.imageUrl) {
      setError("Enter text or add an attachment.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let { imageUrl, media } = editor;
      if (editor.file) {
        const uploaded = await upload(editor.file);
        imageUrl = uploaded.url;
        media = { width: uploaded.width, height: uploaded.height };
        setEditor({ ...editor, file: null, imageUrl, media });
      }
      await request(channelId, editor.revision ? "PATCH" : "POST", editor, { text: editor.text, imageUrl, media, publishAt });
      if (editor.fromComposer) onDraftScheduled();
      setEditor(null);
      setNotice(editor.revision ? "Scheduled post updated." : "Post scheduled.");
      setRefresh((value) => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the scheduled post.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel(post: Post) {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await request(channelId, "DELETE", post);
      setPosts((current) => current?.filter((item) => item.id !== post.id) ?? []);
      setCancelId(null);
      setNotice("Scheduled post cancelled.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not cancel the scheduled post.");
      setRefresh((value) => value + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="scheduled-posts-title"
      className="m-auto max-h-[85dvh] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-white/10 bg-[#151223] p-5 text-white backdrop:bg-black/60"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    >
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 id="scheduled-posts-title" className="flex items-center gap-2 text-lg font-semibold">
          <CalendarClock size={19} className="text-violet-300" />
          {editor ? editor.revision ? "Edit scheduled post" : "Schedule post" : "Scheduled posts"}
        </h2>
        <button type="button" disabled={busy} onClick={onClose} aria-label="Close scheduled posts"><X size={20} /></button>
      </header>
      {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="mb-3 text-sm text-violet-200">{notice}</p>}
      {editor ? (
        <form className="grid gap-3" onSubmit={(event) => void save(event)}>
          <label className="grid gap-1 text-sm">
            Post text
            <textarea className={fieldClass} value={editor.text} rows={4} maxLength={16_000} disabled={busy}
              onChange={(event) => setEditor({ ...editor, text: event.target.value })} />
          </label>
          <label className="grid gap-1 text-sm">
            Publish at
            <input type="datetime-local" value={editor.time} required disabled={busy}
              className={fieldClass + " [color-scheme:dark]"}
              onChange={(event) => setEditor({ ...editor, time: event.target.value })} />
          </label>
          <p className="text-xs text-zinc-400">Time zone: {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className={buttonClass + " inline-flex cursor-pointer items-center gap-2 focus-within:ring-2 focus-within:ring-violet-400"}>
              <Paperclip size={14} /> {editor.file || editor.imageUrl ? "Replace attachment" : "Add attachment"}
              <input type="file" accept="image/*,video/*" className="sr-only" disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) setEditor({ ...editor, file });
                }} />
            </label>
            {(editor.file || editor.imageUrl) && <>
              <span className="max-w-40 truncate text-zinc-400">{editor.file?.name ?? "Media attached"}</span>
              <button type="button" disabled={busy} className={buttonClass}
                onClick={() => setEditor({ ...editor, file: null, imageUrl: null, media: null })}>Remove attachment</button>
            </>}
          </div>
          <footer className="flex justify-end gap-2">
            <button type="button" disabled={busy} className={buttonClass} onClick={() => { setEditor(null); setError(""); }}>Back</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium hover:bg-violet-600 disabled:opacity-50">
              {busy ? "Saving…" : editor.revision ? "Save changes" : "Schedule"}
            </button>
          </footer>
        </form>
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!enabled || busy} className={buttonClass} onClick={() => start()}>Schedule post</button>
            <button type="button" disabled={busy} className={buttonClass}
              onClick={() => { setError(""); setRefresh((value) => value + 1); }}>Refresh</button>
          </div>
          {posts === null && !error && <p className="text-sm text-zinc-400">Loading scheduled posts…</p>}
          {posts !== null && !enabled && <p className="text-sm text-zinc-400">Scheduled publishing is unavailable.</p>}
          {posts?.length === 0 && <p className="text-sm text-zinc-400">No scheduled posts.</p>}
          {posts?.map((post) => {
            const due = post.publishAt <= now;
            return (
              <article key={post.id} className="rounded-xl border border-white/10 p-3">
                <time dateTime={new Date(post.publishAt).toISOString()} className="text-xs text-violet-300">
                  {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(post.publishAt)}
                </time>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm">{post.text || "Media attachment"}</p>
                {post.imageUrl && post.text && <p className="mt-1 text-xs text-zinc-400">Media attached</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className={buttonClass} disabled={busy || due} onClick={() => start(post)}>Edit</button>
                  {cancelId === post.id ? (
                    <>
                      <button type="button" className={buttonClass + " text-red-300"} disabled={busy || due}
                        onClick={() => void cancel(post)}>Confirm cancellation</button>
                      <button type="button" className={buttonClass} disabled={busy} onClick={() => setCancelId(null)}>Keep post</button>
                    </>
                  ) : <button type="button" className={buttonClass} disabled={busy || due}
                    onClick={() => setCancelId(post.id)}>Cancel post</button>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </dialog>
  );
}
