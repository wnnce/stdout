import { useEffect, useRef } from "react";

/**
 * Paging as the reader scrolls: `load` runs once on mount, then whenever the returned sentinel
 * element comes near the viewport. `load` must ignore calls while a request is in flight (see
 * `usePager`). The caller also renders a "加载更多" button as a fallback.
 */
export function useInfinite(load: () => void, enabled: boolean) {
  const sentinel = useRef<HTMLDivElement>(null);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    latest.current();
  }, []);
  useEffect(() => {
    const element = sentinel.current;
    if (!enabled || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) latest.current();
      },
      { rootMargin: "400px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);
  return sentinel;
}

/** Guards an async loader so overlapping calls (scroll, button, mount) run it once at a time. */
export function useSingleFlight() {
  const busy = useRef(false);
  return async (fn: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await fn();
    } finally {
      busy.current = false;
    }
  };
}
