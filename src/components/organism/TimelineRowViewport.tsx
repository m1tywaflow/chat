import { useCallback, useEffect, useRef, type ReactNode, type RefObject } from "react";

type Observe = (element: HTMLDivElement) => () => void;

export function useTimelineRowViewport(rootRef: RefObject<HTMLDivElement | null>): Observe {
  const observed = useRef(new Set<Element>());
  const observer = useRef<IntersectionObserver | null>(null);

  return useCallback((element) => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return () => {};
    observer.current ??= new IntersectionObserver((entries) => {
      if (!root.clientHeight) return;
      for (const { target, isIntersecting, boundingClientRect } of entries) {
        if (!(target instanceof HTMLElement) || !observed.current.has(target)) continue;
        if (isIntersecting) target.removeAttribute("data-timeline-offscreen");
        else if (boundingClientRect.height > 0) {
          target.style.setProperty("--timeline-row-height", `${boundingClientRect.height}px`);
          target.setAttribute("data-timeline-offscreen", "");
        }
      }
    }, { root, rootMargin: "1800px 0px" });
    const current = observer.current;
    const registered = observed.current;
    registered.add(element);
    current.observe(element);
    return () => {
      current.unobserve(element);
      registered.delete(element);
      if (!registered.size) {
        current.disconnect();
        observer.current = null;
      }
    };
  }, [rootRef]);
}

export function getTimelineRow(element: HTMLElement | null) {
  return element?.closest<HTMLElement>("[data-timeline-row]") ?? element;
}

export function TimelineRowViewport({ id, observe, keepRendered, children }: {
  id?: string;
  observe: Observe;
  keepRendered: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (element) return observe(element);
  }, [observe]);

  return (
    <div
      id={id}
      ref={ref}
      data-timeline-row
      data-timeline-active={keepRendered ? "" : undefined}
      className="flow-root"
    >
      {children}
    </div>
  );
}
