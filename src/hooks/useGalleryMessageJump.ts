import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";

export type GalleryMessageJump = (id: string, signal: AbortSignal) => Promise<boolean>;

type Options = {
  scope: string | null;
  idPrefix: string;
  rootRef: RefObject<HTMLElement | null>;
  timelineRef: RefObject<readonly { id: string }[]>;
  loadingRef: RefObject<unknown>;
  loadOlderRef: RefObject<() => Promise<void>>;
  reveal: (id: string) => void | Promise<void>;
};

function nextPaint() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

export function useGalleryMessageJump({
  scope, idPrefix, rootRef, timelineRef, loadingRef, loadOlderRef, reveal,
}: Options): GalleryMessageJump {
  const activeScope = useRef<string | null>(null);
  useLayoutEffect(() => {
    activeScope.current = scope;
    return () => { activeScope.current = null; };
  }, [scope]);

  return useCallback(async (id, signal) => {
    const root = rootRef.current;
    if (!scope || !root) return false;
    const isCurrent = () => !signal.aborted && activeScope.current === scope && rootRef.current === root;
    const isRendered = () => root.contains(document.getElementById(idPrefix + id));
    while (isCurrent()) {
      if (isRendered()) {
        await reveal(id);
        return isCurrent();
      }
      if (timelineRef.current.some((message) => message.id === id)) return false;

      const deadline = Date.now() + 15_000;
      while (isCurrent() && loadingRef.current && Date.now() < deadline) {
        await nextPaint();
      }
      if (!isCurrent() || loadingRef.current) return false;
      if (isRendered()) continue;

      const oldest = timelineRef.current[0]?.id;
      if (!oldest) return false;
      await loadOlderRef.current();
      await nextPaint();
      if (timelineRef.current[0]?.id === oldest && !isRendered()) return false;
    }
    return false;
  }, [scope, idPrefix, rootRef, timelineRef, loadingRef, loadOlderRef, reveal]);
}
