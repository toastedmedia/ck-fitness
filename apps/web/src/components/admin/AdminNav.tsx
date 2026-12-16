"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AdminSearch } from "./AdminSearch";

type Item = { href: string; label: string; n?: number };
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
  settings: "M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4",
  guides:
    "M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.3a2.6 2.6 0 115 .8c-.3 1.6-2.5 1.8-2.5 3.6M12 17h.01",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4",
  more: "M4 7h16M4 12h16M4 17h16",
  back: "M15 5l-7 7 7 7",
};

const isOn = (path: string, href: string) =>
  href === "/admin"
    ? path === "/admin"
    : path === href || path.startsWith(`${href}/`) || path.startsWith(`${href}?`);

function Icon({ k, className = "size-[18px]" }: { k: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0 fill-none stroke-current`}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[k] ?? "M12 6v12M6 12h12"} />
    </svg>
  );
}

/** How many things are waiting on that page. */
function Count({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-[#b83f6f] px-1.5 text-[11px] font-bold tabular-nums text-white">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> waiting</span>
    </span>
  );
}

const total = (p: Place) => p.items.reduce((s, i) => s + (i.n ?? 0), 0);

/** The menu: seven places on the left, the pages of the open one under it, the knowledge base at the foot.
 *  On a phone the same places sit in a bar at the bottom. */
export function AdminNav({ places }: { places: Place[] }) {
  const path = usePathname();
  const [search, setSearch] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path]);
  useEffect(() => {
    if (!more) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMore(false);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [more]);
  // On a phone the page row scrolls sideways: bring the open page into view.
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const r = row.current;
    const on = r?.querySelector<HTMLElement>('[aria-current="page"]');
    if (r && on) r.scrollLeft = on.offsetLeft - (r.clientWidth - on.offsetWidth) / 2;
  }, [path]);
  const guides = isOn(path, "/admin/guides");
  const active = guides
    ? ""
    : (places.find((p) => p.items.some((i) => isOn(path, i.href)))?.key ?? "today");
  const current = places.find((p) => p.key === active);
  // The longest address that fits is the open page (/admin/assistant/learning, not /admin/assistant).
  const openItem = places
    .flatMap((p) => p.items)
    .filter((i) => isOn(path, i.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const all = places.flatMap((p) => p.items.map((i) => ({ ...i, place: p.label })));
  const order = ["today", "people", "content", "messages", "coach", "money", "settings"];
  const bar = order
    .map((k) => places.find((p) => p.key === k))
    .filter((p): p is Place => Boolean(p))
    .slice(0, 4);
  const inBar = bar.some((p) => p.key === active);

  return (
    <>
      <nav
        aria-label="Admin"
        className="hidden bg-brand md:fixed md:inset-y-0 md:left-0 md:z-20 md:flex md:w-[250px] md:flex-col md:overflow-y-auto md:px-3.5 md:pb-3 md:pt-5"
      >
        <p className="flex items-center gap-2.5 px-2 pb-4">
          <span className="grid size-8 place-items-center rounded-lg bg-accent font-display text-xs text-on-accent">
            CK
          </span>
          <span className="font-display text-lg text-on-brand">Chardikala</span>
        </p>
        <button
          type="button"
          onClick={() => setSearch(true)}
          className="mb-3 flex min-h-11 items-center gap-2.5 rounded-[10px] bg-white/10 px-3 text-left text-[15px] text-[#d5d7e8] hover:bg-white/15"
        >
          <Icon k="search" />
          Search
          <kbd className="ml-auto font-sans text-xs text-[#a9acc9]">⌘K</kbd>
        </button>
        <div className="grid gap-0.5">
          {places.map((p) => {
            const on = p.key === active;
            return (
              <div key={p.key}>
                <Link
                  href={p.items[0].href}
                  aria-current={on ? "page" : undefined}
                  className={`flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] font-semibold ${on ? "bg-accent text-on-accent" : "text-[#d5d7e8] hover:bg-white/10 hover:text-on-brand"}`}
                >
                  <Icon k={p.key} />
                  {p.label}
                  {on ? null : <Count n={total(p)} />}
                </Link>
                {on && p.items.length > 1 ? (
                  <div className="mb-2 ml-[30px] mt-1 grid border-l border-white/20">
                    {p.items.map((i) => (
                      <Link
                        key={i.href}
                        href={i.href}
                        aria-current={openItem === i.href ? "page" : undefined}
                        className={`flex min-h-9 items-center gap-2 rounded-r-lg px-3 text-sm ${openItem === i.href ? "bg-white/10 font-bold text-on-brand" : "font-medium text-[#d5d7e8] hover:text-on-brand"}`}
                      >
                        {i.label}
                        <Count n={i.n} />
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="mt-auto grid gap-0.5 border-t border-white/15 pt-2">
          <Link
            href="/admin/guides"
            aria-current={guides ? "page" : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] font-semibold ${guides ? "bg-accent text-on-accent" : "text-[#d5d7e8] hover:bg-white/10 hover:text-on-brand"}`}
          >
            <Icon k="guides" /> Knowledge base
          </Link>
          <Link
            href="/home"
            className="flex min-h-10 items-center gap-3 rounded-[10px] px-3 text-sm text-[#b4b7d0] hover:text-on-brand"
          >
            <Icon k="back" /> Back to the app
          </Link>
        </div>
      </nav>

      {/* Phone: the pages of the open place at the top, the places at the bottom. */}
      {current && current.items.length > 1 ? (
        <nav
          ref={row}
          aria-label={`${current.label} pages`}
          className="sticky top-0 z-20 flex gap-1.5 overflow-x-auto border-b border-[#e3e5ee] bg-white px-4 py-2 md:hidden"
        >
          {current.items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              aria-current={openItem === i.href ? "page" : undefined}
              className={`inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-semibold ${openItem === i.href ? "bg-brand text-on-brand" : "bg-[#f5f6fa] text-brand"}`}
            >
              {i.label}
              <Count n={i.n} />
            </Link>
          ))}
        </nav>
      ) : null}
      <nav
        aria-label="Admin places"
        className="admin-bar fixed inset-x-0 bottom-0 z-40 grid grid-flow-col auto-cols-fr border-t border-[#e3e5ee] bg-white md:hidden"
      >
        {bar.map((p) => (
          <Link
            key={p.key}
            href={p.items[0].href}
            aria-current={p.key === active ? "page" : undefined}
            className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-xs font-semibold ${p.key === active ? "text-brand" : "text-muted"}`}
          >
            <span
              className={`grid h-7 w-12 place-items-center rounded-full ${p.key === active ? "bg-accent" : ""}`}
            >
              <Icon k={p.key} className="size-5" />
            </span>
            {p.label}
            {total(p) ? (
              <i
                aria-hidden="true"
                className="absolute right-[calc(50%-18px)] top-2 size-2.5 rounded-full bg-[#b83f6f] ring-2 ring-white"
              />
            ) : null}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setMore(true)}
          aria-expanded={more}
          className={`flex min-h-[60px] flex-col items-center justify-center gap-1 text-xs font-semibold ${inBar ? "text-muted" : "text-brand"}`}
        >
          <span
            className={`grid h-7 w-12 place-items-center rounded-full ${inBar ? "" : "bg-accent"}`}
          >
            <Icon k="more" className="size-5" />
          </span>
          More
        </button>
      </nav>
      {more ? (
        <div
          className="fixed inset-0 z-[45] flex items-end bg-[#15172e]/50 md:hidden"
          onClick={(e) => e.target === e.currentTarget && setMore(false)}
        >
          <div
            role="dialog"
            aria-label="More"
            className="admin-sheet max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-4"
          >
            <button
              type="button"
              onClick={() => {
                setMore(false);
                setSearch(true);
              }}
              className="flex min-h-12 w-full items-center gap-3 rounded-[10px] bg-[#f5f6fa] px-4 text-left text-base font-semibold text-brand"
            >
              <Icon k="search" /> Search
            </button>
            <Link
              href="/admin/guides"
              className="mt-2 flex min-h-12 items-center gap-3 rounded-[10px] bg-[#f7f0dc] px-4 text-base font-semibold text-[#6a4f08]"
            >
              <Icon k="guides" /> Knowledge base
            </Link>
            {places
              .filter((p) => !bar.includes(p))
              .map((p) => (
                <div key={p.key} className="mt-4">
                  <p className="flex items-center gap-2 px-1 text-sm font-bold text-brand">
                    <Icon k={p.key} /> {p.label}
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {p.items.map((i) => (
                      <Link
                        key={i.href}
                        href={i.href}
                        className="flex min-h-11 items-center gap-2 rounded-[10px] border border-[#e3e5ee] px-3 text-sm font-semibold text-brand"
                      >
                        {i.label}
                        <Count n={i.n} />
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            <div className="mt-4 flex justify-between border-t border-[#e3e5ee] pt-2">
              <Link
                href="/home"
                className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-muted"
              >
                Back to the app
              </Link>
              <button
                type="button"
                onClick={() => setMore(false)}
                className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-brand"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <AdminSearch open={search} onOpen={setSearch} pages={all} />
    </>
  );
}
