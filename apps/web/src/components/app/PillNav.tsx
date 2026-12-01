"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SHOWN } from "./Nav";

/**
 * New design (phones): a dark pill that floats above the page. The open tab shows its name on a
 * white pill; the others are icons with a hidden label for screen readers. It slides away inside a
 * lesson so the video and coaching points get the whole screen (the header keeps a Back link).
 */
export function PillNav() {
  const path = usePathname();
  const inLesson = /^\/programs\/[^/]+\/[^/]+$/.test(path);
  return (
    <nav
      aria-label="Main"
      className={`pill-nav fixed inset-x-4 bottom-[calc(14px+env(safe-area-inset-bottom))] z-40 flex justify-between rounded-full bg-brand p-1.5 text-[#9a9cc0] shadow-[0_8px_24px_rgba(20,21,46,0.22)] transition-transform duration-300 md:hidden ${inLesson ? "translate-y-[140%]" : ""}`}
      aria-hidden={inLesson ? true : undefined}
    >
      {SHOWN.map((item) => {
        const on = path === item.href || path.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            tabIndex={inLesson ? -1 : undefined}
            aria-current={on ? "page" : undefined}
            aria-label={item.label}
            className={`flex min-h-12 items-center justify-center gap-1.5 rounded-full px-4 transition-colors duration-300 ${
              on ? "bg-white text-brand" : "text-[#9a9cc0]"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5 fill-none stroke-current"
              strokeWidth={on ? 2.1 : 1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={item.icon} />
            </svg>
            {on ? <span className="text-[13px] font-medium">{item.label}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
