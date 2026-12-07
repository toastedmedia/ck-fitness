"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { swipeTarget } from "@ck/core";
import { navItems } from "./Nav";

/** Things a swipe must not hijack: fields, sliders, videos, open sheets and sideways-scrolling rows. */
function startsInside(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body) {
    if (el.matches("input, textarea, select, video, [role='dialog'], [data-no-swipe]"))
      return true;
    const style = getComputedStyle(el);
    if (
      (style.overflowX === "auto" || style.overflowX === "scroll") &&
      el.scrollWidth > el.clientWidth
    )
      return true;
    el = el.parentElement;
  }
  return false;
}

/**
 * New design, inside the iPhone app: swipe left/right between tabs, swipe right to go back one level.
 * Only in the app (the website keeps the browser's own back swipe).
 */
export function SwipeNav({ community = false }: { community?: boolean }) {
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (!document.documentElement.hasAttribute("data-native")) return;
    const tabs = navItems(community).map((i) => i.href);
    let start: { x: number; y: number; t: number } | null = null;
    const onStart = (e: TouchEvent) => {
      start =
        e.touches.length === 1 && !startsInside(e.target)
          ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() }
          : null;
    };
    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const to = swipeTarget({
        path,
        dx: t.clientX - start.x,
        dy: t.clientY - start.y,
        ms: Date.now() - start.t,
        tabs,
      });
      start = null;
      if (to) router.push(to);
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchend", onEnd);
    };
  }, [path, router, community]);
  return null;
}
