"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Flag } from "lucide-react";
import { reportReasons, type ReportReason, type ReportTarget } from "@/lib/contentReports";
import { requestContentReports } from "@/lib/contentReportsClient";

export function ReportButton({ className, onClick }: { className: string; onClick: () => void }) {
  return (
    <button type="button" className={className} onClick={onClick}>
      <Flag size={14} className="text-zinc-400" aria-hidden="true" />
      Report
    </button>
  );
}

export default function ReportDialog({ target, onClose, onBlockUser }: {
  target: ReportTarget;
  onClose: () => void;
  onBlockUser?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const description = useId();
  const [reason, setReason] = useState<ReportReason | "">("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason || status !== "idle") return;
    setStatus("sending");
    setError("");
    try {
      const response = await requestContentReports({
        method: "POST",
        body: JSON.stringify({ ...target, reason }),
      });
      if (response.ok) {
        setStatus("sent");
        return;
      }
      setError(response.status === 404 ? "This content is no longer available to report." :
        response.status === 429 ? "You’ve reached today’s report limit." :
        response.status === 401 ? "Sign in again to send a report." : "Couldn’t send the report. Try again.");
    } catch {
      setError("Couldn’t send the report. Try again.");
    }
    setStatus("idle");
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      aria-describedby={description}
      onCancel={(event) => {
        event.preventDefault();
        if (status !== "sending") onClose();
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl border border-white/10 bg-[#15111f] p-5 text-zinc-100 shadow-xl backdrop:bg-black/65"
    >
      <h2 id={heading} className="text-lg font-semibold">Report {target.kind === "channel" ? "post" : "message"}</h2>
      {status === "sent" ? (
        <div className="mt-3 space-y-4">
          <p id={description} role="status" className="text-sm text-zinc-300">Report sent for moderator review.</p>
          <div className="flex flex-wrap justify-end gap-2">
            {target.kind === "chat" && onBlockUser && (
              <button type="button" onClick={onBlockUser} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-white/5">
                Block user
              </button>
            )}
            <button type="button" onClick={onClose} className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium hover:bg-violet-600">Done</button>
          </div>
        </div>
      ) : (
        <form onSubmit={send} className="mt-3 space-y-4">
          <p id={description} className="text-sm leading-6 text-zinc-300">Only moderators can see the report and a short excerpt of the reported content.</p>
          <fieldset disabled={status === "sending"} className="space-y-1">
            <legend className="mb-1 text-sm font-medium">Reason</legend>
            {(Object.keys(reportReasons) as ReportReason[]).map((id) => (
              <label key={id} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-white/5">
                <input type="radio" name="reason" value={id} checked={reason === id} onChange={() => setReason(id)} className="accent-violet-400" />
                {reportReasons[id]}
              </label>
            ))}
          </fieldset>
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={status === "sending"} className="rounded-lg px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-50">Cancel</button>
            <button type="submit" disabled={!reason || status === "sending"} className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium hover:bg-violet-600 disabled:opacity-50">
              {status === "sending" ? "Sending…" : "Send report"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
