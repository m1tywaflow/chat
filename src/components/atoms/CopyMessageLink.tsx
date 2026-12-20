"use client";

import { useState } from "react";
import { Link2 } from "lucide-react";
import { getMessageLinkHash, type MessageTarget } from "@/lib/message-links";

export default function CopyMessageLink({ target, className }: {
  target: MessageTarget;
  className: string;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/${getMessageLinkHash(target)}`);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button type="button" className={className} onClick={() => void copy()}>
      <Link2 size={14} className="text-zinc-500" aria-hidden="true" />
      {status === "copied" ? "Link copied!" : status === "failed" ? "Copy failed. Retry" : "Copy message link"}
    </button>
  );
}
