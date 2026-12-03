"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * The small "Ask Coach" bar that floats above the tab bar on every signed-in page.
 * It passes the page she is on, so "this exercise" means the lesson she was looking at.
 */
export function AskCoachBar({ locked }: { locked: boolean }) {
  const path = usePathname();
  if (path.startsWith("/coach")) return null;
  // The Trainings page already has the member-access bar for free accounts.
  if (locked && path === "/programs") return null;
  const href = `/coach${path && path !== "/home" ? `?from=${encodeURIComponent(path)}` : ""}`;
  return (
    <Link
      href={href}
      aria-label="Ask Coach, your AI coach"
      className="ask-coach-bar fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-brand py-1.5 pl-2 pr-4 text-sm font-semibold text-on-brand shadow-[0_8px_24px_rgba(20,21,46,0.28)] md:bottom-6 md:left-auto md:right-6 md:translate-x-0"
    >
      <span
        aria-hidden="true"
        className="flex size-7 items-center justify-center rounded-full bg-accent text-on-accent"
      >
        <svg viewBox="0 0 24 24" className="size-4 fill-current">
          <path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9L12 2.5zm6.5 11l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z" />
        </svg>
      </span>
      Ask Coach
      {locked ? (
        <svg
          viewBox="0 0 24 24"
          className="size-3.5 fill-none stroke-current opacity-70"
          strokeWidth={2}
          aria-hidden="true"
        >
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
      ) : null}
    </Link>
  );
}
