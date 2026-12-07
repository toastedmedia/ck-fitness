"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navItems } from "./Nav";

/**
 * New design (phones): a dark pill that floats above the page, on every screen including lessons.
 * The open tab shows its name on a white pill; the others are icons with a label for screen readers.
 */
export function PillNav({ community = false }: { community?: boolean }) {
  const path = usePathname();
  const SHOWN = navItems(community);
  return (
    <nav
      aria-label="Main"
      className="pill-nav fixed inset-x-4 bottom-[calc(14px+env(safe-area-inset-bottom))] z-40 flex justify-between rounded-full bg-brand p-1.5 text-[#9a9cc0] shadow-[0_8px_24px_rgba(20,21,46,0.22)] md:hidden"
    >
      {SHOWN.map((item) => {
        const on = path === item.href || path.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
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
