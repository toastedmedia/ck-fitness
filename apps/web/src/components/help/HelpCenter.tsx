"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { searchHelp, type HelpTopic } from "@ck/core";
import { openCoach } from "@/components/coach/AskCoachBar";

/** Searchable how-to topics: steps, a short video when there is one, and a link to the right page. */
export function HelpCenter({
  topics,
  videos,
  coach,
}: {
  topics: HelpTopic[];
  /** slug -> video file under /help-videos/ */
  videos: Record<string, string>;
  coach: boolean;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const fromHash = () => {
      const slug = window.location.hash.slice(1);
      if (slug && topics.some((t) => t.slug === slug)) {
        setOpen(slug);
        setTimeout(
          () => document.getElementById(slug)?.scrollIntoView({ block: "start" }),
          50,
        );
      }
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [topics]);
  const shown = searchHelp(q, topics);
  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-card bg-brand p-4 text-white">
        <p className="text-lg font-semibold">How can we help?</p>
        <p className="text-[12.5px] opacity-85">Short steps for everything in the app.</p>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search, for example: change my days"
          aria-label="Search help"
          className="mt-3 min-h-11 w-full rounded-full bg-white px-4 text-base text-ink"
        />
      </section>
      {shown.length === 0 ? (
        <p className="rounded-card bg-surface p-4 text-sm text-muted">
          Nothing found. Try other words{coach ? ", ask Coach," : ""} or{" "}
          <Link href="/accountability/help" className="font-bold text-brand underline">
            message the team
          </Link>
          .
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {shown.map((t) => {
          const isOpen = open === t.slug || (q.length > 1 && shown.length <= 2);
          return (
            <li
              key={t.slug}
              id={t.slug}
              className="scroll-mt-20 rounded-card border border-line bg-surface"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : t.slug)}
                className="flex w-full items-center gap-3 p-4 text-left"
              >
                <span className="min-w-0 flex-1">
                  <b className="block text-[14.5px] text-brand">
                    {t.title}
                    {videos[t.slug] ? (
                      <span className="ml-2 text-[11px] font-normal text-muted">
                        ▶ video
                      </span>
                    ) : null}
                  </b>
                  <span className="text-[12px] text-muted">{t.summary}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`text-muted transition-transform ${isOpen ? "rotate-90" : ""}`}
                >
                  ›
                </span>
              </button>
              {isOpen ? (
                <div className="flex flex-col gap-3 px-4 pb-4">
                  {videos[t.slug] ? (
                    <video
                      src={`/help-videos/${videos[t.slug]}`}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full rounded-2xl bg-black"
                    />
                  ) : null}
                  <ol className="flex flex-col gap-2">
                    {t.steps.map((s, i) => (
                      <li key={s} className="flex gap-2.5 text-[13.5px] leading-snug">
                        <span
                          aria-hidden="true"
                          className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[11px] font-bold text-white"
                        >
                          {i + 1}
                        </span>
                        {s}
                      </li>
                    ))}
                  </ol>
                  {t.tips?.length ? (
                    <ul className="flex flex-col gap-1 rounded-2xl bg-page p-3 text-[12px] text-muted">
                      {t.tips.map((tip) => (
                        <li key={tip}>💡 {tip}</li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {t.href ? (
                      <Link
                        href={t.href}
                        className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-xs font-bold text-white"
                      >
                        {t.hrefLabel ?? "Go there"}
                      </Link>
                    ) : null}
                    {coach ? (
                      <button
                        type="button"
                        onClick={() =>
                          openCoach(`I need help with: ${t.title.toLowerCase()}.`)
                        }
                        className="inline-flex min-h-10 items-center rounded-full border-2 border-line px-4 text-xs font-bold text-brand"
                      >
                        Ask Coach
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <Link
        href="/accountability/help"
        className="flex items-center gap-3 rounded-card border border-line bg-surface p-4"
      >
        <span
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-full bg-page text-lg"
        >
          💬
        </span>
        <span className="min-w-0 flex-1 text-[13px]">
          <b className="block text-brand">Still stuck?</b>
          <span className="text-muted">
            Message the CK team; a real person replies in the app.
          </span>
        </span>
        <span aria-hidden="true" className="text-muted">
          ›
        </span>
      </Link>
    </div>
  );
}
