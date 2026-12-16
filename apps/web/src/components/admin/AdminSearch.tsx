"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { searchGuides } from "@ck/core";
import { useGuides } from "./Guides";

type Page = { href: string; label: string; place: string };
type Hit = { kind: string; label: string; sub: string; href: string };

/** ⌘K search: admin pages, members, leads, trainings and guides in one box. */
export function AdminSearch({
  open,
  onOpen,
  pages,
}: {
  open: boolean;
  onOpen: (v: boolean) => void;
  pages: Page[];
}) {
  const router = useRouter();
  const { guides } = useGuides();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpen(true);
      }
      if (e.key === "Escape") onOpen(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onOpen]);

  useEffect(() => {
    if (open) {
      setQ("");
      setHits([]);
      setSel(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/admin/search?q=${encodeURIComponent(q.trim())}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : { hits: [] }))
        .then((d: { hits: Hit[] }) => setHits(d.hits ?? []))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    const p = pages
      .filter((x) => !s || `${x.label} ${x.place}`.toLowerCase().includes(s))
      .slice(0, s ? 6 : 12)
      .map((x) => ({ kind: x.place, label: x.label, sub: "", href: x.href }));
    const g = searchGuides(q, guides)
      .slice(0, 4)
      .map((x) => ({
        kind: "Guide",
        label: x.title,
        sub: "",
        href: `/admin/guides/${x.slug}`,
      }));
    return [...hits, ...p, ...g];
  }, [q, hits, pages, guides]);

  if (!open) return null;
  const go = (href: string) => {
    onOpen(false);
    router.push(href);
  };
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-start justify-center bg-[#080c19]/45 px-4 pt-[12vh]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-label="Search"
        className="w-[min(560px,92vw)] overflow-hidden rounded-[14px] bg-white shadow-2xl"
      >
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((v) => Math.min(v + 1, results.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((v) => Math.max(v - 1, 0));
            }
            if (e.key === "Enter" && results[sel]) go(results[sel].href);
          }}
          placeholder="A person, a page or a how-to"
          aria-label="Search"
          className="w-full border-b border-line px-5 py-4 text-base outline-none"
        />
        <ul className="max-h-[50vh] overflow-auto p-2">
          {results.length === 0 ? (
            <li className="px-3 py-3 text-sm text-muted">
              Nothing found. Ask the Assistant, it may know.
            </li>
          ) : (
            results.map((r, i) => (
              <li key={`${r.href}-${i}`}>
                <button
                  type="button"
                  onMouseEnter={() => setSel(i)}
                  onClick={() => go(r.href)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${i === sel ? "bg-page" : ""}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-brand">
                      {r.label}
                    </span>
                    {r.sub ? (
                      <span className="block truncate text-xs text-muted">{r.sub}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-[11px] font-semibold text-muted">
                    {r.kind}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
