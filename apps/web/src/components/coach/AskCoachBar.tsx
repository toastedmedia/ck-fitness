"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CoachSheet } from "./CoachSheet";

/** Open the Ask Coach window from anywhere, optionally sending a question straight away. */
export const openCoach = (ask?: string) =>
  window.dispatchEvent(new CustomEvent("ck:open-coach", { detail: { ask } }));

/**
 * The small "Ask Coach" bar that floats above the tab bar on every signed-in page. Tapping it opens
 * the chat window over the page; the page she is on goes with her question, so "this exercise"
 * means the lesson she was looking at. A link with ?coach=1 opens it too.
 */
export function AskCoachBar({ locked }: { locked: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [autoAsk, setAutoAsk] = useState<string | null>(null);
  const close = useCallback(() => {
    setOpen(false);
    setAutoAsk(null);
  }, []);
  const asked = useCallback(() => setAutoAsk(null), []);

  useEffect(() => {
    const show = (e: Event) => {
      const ask = (e as CustomEvent<{ ask?: string }>).detail?.ask;
      setAutoAsk(ask ? ask.slice(0, 500) : null);
      setOpen(true);
    };
    window.addEventListener("ck:open-coach", show);
    return () => window.removeEventListener("ck:open-coach", show);
  }, []);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("coach") === "1") {
      setOpen(true);
      q.delete("coach");
      const rest = q.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${rest ? `?${rest}` : ""}`,
      );
    }
  }, [path]);

  // The Trainings page already has the member-access bar for free accounts.
  const hideBar =
    open ||
    path.startsWith("/coach") ||
    path === "/form-check" ||
    (locked && path === "/programs");
  return (
    <>
      {hideBar ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Ask Coach, your AI coach"
          aria-haspopup="dialog"
          className="ask-coach-bar fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-brand py-1.5 pl-2 pr-4 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(20,21,46,0.28)] md:bottom-6 md:left-auto md:right-6 md:translate-x-0"
        >
          <span
            aria-hidden="true"
            className="flex size-7 items-center justify-center rounded-full bg-white text-brand"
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
        </button>
      )}
      <CoachSheet
        open={open}
        page={path}
        onClose={close}
        autoAsk={autoAsk}
        onAutoAsked={asked}
      />
    </>
  );
}
