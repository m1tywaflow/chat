"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { openConversation } from "@/lib/mergeConversations";
import type { MessageSearchResult, MessageSearchSource } from "@/lib/firestore/globalMessageSearch";
import type { GalleryMessageJump } from "./useGalleryMessageJump";

type Request = Pick<MessageSearchResult, "source" | "messageId"> & {
  finish: (found: boolean) => void;
};

const useJumpRequest = create<{ request: Request | null }>(() => ({ request: null }));

export function openSearchMessage(result: MessageSearchResult, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  useJumpRequest.getState().request?.finish(false);
  openConversation(result.source.type, result.source.id);

  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => finish(false), 90_000);
    const abort = () => finish(false);
    function finish(found: boolean) {
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      if (useJumpRequest.getState().request === request) useJumpRequest.setState({ request: null });
      resolve(found);
    }
    const request = {
      source: result.source,
      messageId: result.messageId,
      finish,
    };
    signal.addEventListener("abort", abort, { once: true });
    useJumpRequest.setState({ request });
  });
}

export function useSearchMessageJump(
  type: MessageSearchSource["type"],
  conversationId: string | null,
  ready: boolean,
  jump: GalleryMessageJump,
) {
  const request = useJumpRequest((state) => state.request);

  useEffect(() => {
    if (!request || !ready || request.source.type !== type || request.source.id !== conversationId) return;
    const controller = new AbortController();
    void jump(request.messageId, controller.signal).then(
      (found) => { if (!controller.signal.aborted) request.finish(found); },
      () => { if (!controller.signal.aborted) request.finish(false); },
    );
    return () => controller.abort();
  }, [request, type, conversationId, ready, jump]);
}
