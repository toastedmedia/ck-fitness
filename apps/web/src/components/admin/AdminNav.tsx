"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { AdminSearch } from "./AdminSearch";

type Item = { href: string; label: string };
type Place = { key: string; label: string; items: Item[] };

/** One line icon per place (24 x 24, strokes). */
const ICONS: Record<string, string> = {
  today: "M4 13h6V4H4zM14 20h6V11h-6zM14 4h6v4h-6zM4 20h6v-4H4z",
  people:
    "M9 4a3 3 0 100 6 3 3 0 000-6zM3 20c.5-3.5 3-5 6-5s5.5 1.5 6 5M17 6a2.4 2.4 0 110 4.8M16 14.2c2.6 0 4.5 1.3 5 4.3",
  coach: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5",
  content: "M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5",
  messages: "M3 6h18v12H3zM3 7l9 7 9-7",
  money: "M3 7h18v10H3zM3 11h18M7 15h3",
  settings:
    "M12 9a3 3 0 100 6 3 3 0 000-6zM19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
};

const isOn = (path: string, href: string) =>
  href === "/admin"
    ? path === "/admin"
    : path === href || path.startsWith(`${href}/`) || path.startsWith(`${href}?`);

function Icon({ k }: { k: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-[18px] shrink-0 fill-none stroke-current"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[k] ?? "M12 6v12M6 12h12"} />
    </svg>
  );
}

export function AdminNav({ places }: { places: Place[] }) {
  const path = usePathname();
  const [search, setSearch] = useState(false);
  const active =
    places.find((p) => p.items.some((i) => isOn(path, i.href)))?.key ?? "today";
  const current = places.find((p) => p.key === active);
  const all = places.flatMap((p) => p.items.map((i) => ({ ...i, place: p.label })));
  return (
    <>
      <nav
        aria-label="Admin"
        className="sticky top-0 z-20 bg-brand md:fixed md:inset-y-0 md:left-0 md:w-64 md:overflow-y-auto"
      >
        <div className="flex items-center gap-2 overflow-x-auto p-2 md:flex-col md:items-stretch md:gap-1 md:overflow-visible md:p-4">
          <p className="hidden items-center gap-2.5 px-2 pb-3 pt-1 md:flex">
            <span className="grid size-9 place-items-center rounded-xl bg-white font-display text-sm text-brand">
              CK
            </span>
            <span className="font-display text-lg leading-tight text-on-brand">
              Chardikala
              <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-accent">
                Admin
              </span>
            </span>
          </p>
          <button
            type="button"
            onClick={() => setSearch(true)}
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-white/10 px-3 text-left text-sm text-[#c9cbe0] hover:bg-white/15 md:mb-3"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-4 fill-none stroke-current"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <span className="hidden md:inline">Search anything</span>
            <kbd className="ml-auto hidden rounded-md bg-white/10 px-1.5 text-[11px] md:inline">
              ⌘K
            </kbd>
            <span className="sr-only md:hidden">Search</span>
          </button>
          {places.map((p) => {
            const on = p.key === active;
            return (
              <div key={p.key} className="contents md:block">
                <Link
                  href={p.items[0].href}
                  aria-current={on ? "page" : undefined}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-sm font-semibold md:flex ${on ? "bg-accent text-on-accent" : "text-[#c9cbe0] hover:bg-white/10 hover:text-on-brand"}`}
                >
                  <Icon k={p.key} />
                  {p.label}
                </Link>
                {on && p.items.length > 1 ? (
                  <div className="ml-[38px] mt-1 mb-2 hidden flex-col gap-0.5 md:flex">
                    {p.items.map((i) => (
                      <Link
                        key={i.href}
                        href={i.href}
                        aria-current={isOn(path, i.href) ? "page" : undefined}
                        className={`rounded-lg px-2.5 py-1.5 text-[13px] ${isOn(path, i.href) ? "bg-white/10 font-semibold text-on-brand" : "text-[#c9cbe0] hover:text-on-brand"}`}
                      >
                        {i.label}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
          <Link
            href="/home"
            className="ml-auto inline-flex min-h-10 shrink-0 items-center px-3 text-sm text-[#c9cbe0] hover:text-on-brand md:ml-0 md:mt-6 md:border-t md:border-white/15 md:pt-3"
          >
            Back to app
          </Link>
        </div>
        {current && current.items.length > 1 ? (
          <div className="flex gap-1 overflow-x-auto border-t border-white/10 px-2 py-1.5 md:hidden">
            {current.items.map((i) => (
              <Link
                key={i.href}
                href={i.href}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${isOn(path, i.href) ? "bg-white text-brand" : "text-[#c9cbe0]"}`}
              >
                {i.label}
              </Link>
            ))}
          </div>
        ) : null}
      </nav>
      <AdminSearch open={search} onOpen={setSearch} pages={all} />
    </>
  );
}
