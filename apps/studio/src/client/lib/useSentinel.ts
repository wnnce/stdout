import { useEffect, useRef } from "react";

/**
 * Infinite scrolling: calls `onVisible` whenever the returned element comes near the viewport,
 * while `enabled`. Pages also render a "加载更多" button, for browsers without the observer.
 */
export function useSentinel(onVisible: () => void, enabled: boolean) {
  const sentinel = useRef<HTMLDivElement>(null);
  const latest = useRef(onVisible);
  latest.current = onVisible;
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
