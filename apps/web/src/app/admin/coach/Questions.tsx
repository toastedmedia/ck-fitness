import Link from "next/link";
import {
  COACH_TOPICS,
  DASH_RANGES,
  dashWindow,
  groupThemes,
  topicInfo,
  type DashRange,
} from "@ck/core";
import { Panel, cardCls } from "@/components/admin/ui";
import { readAll } from "@/lib/leads";
import type { createAdminSupabase } from "@/lib/supabase/admin";
import { sortOlderQuestions } from "./actions";

type Db = ReturnType<typeof createAdminSupabase>;
type Q = {
  id: string;
  conversation_id: string;
  user_id: string;
  content: string;
  created_at: string;
  topic: string | null;
  theme: string | null;
  safety: boolean | null;
  unsure: boolean | null;
};
export const QFILTERS = [
  { key: "all", label: "All questions" },
  { key: "bad", label: "Marked unhelpful" },
  { key: "unsure", label: "Coach wasn't sure" },
  { key: "safety", label: "Safety" },
] as const;

const when = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Vancouver",
  month: "short",
  day: "numeric",
});

/** Ask Coach -> Questions: what members ask, sorted into topics and grouped by theme. */
export async function Questions({
  db,
  range,
  topic,
  filter,
}: {
  db: Db;
  range: DashRange;
  topic: string | null;
  filter: string;
}) {
  const w = dashWindow(range, new Date(), "America/Vancouver");
  const from = w.start.toISOString();
  const [qs, answers, unsorted] = await Promise.all([
    readAll<Q>((a, b) =>
      db
        .from("coach_messages")
        .select("id,conversation_id,user_id,content,created_at,topic,theme,safety,unsure")
        .eq("role", "user")
        .gte("created_at", from)
        .order("created_at", { ascending: false })
        .range(a, b),
    ),
    readAll<{ conversation_id: string; created_at: string; feedback: number | null }>(
      (a, b) =>
        db
          .from("coach_messages")
          .select("conversation_id,created_at,feedback")
          .eq("role", "assistant")
          .gte("created_at", from)
          .range(a, b),
    ),
    db
      .from("coach_messages")
      .select("*", { count: "exact", head: true })
      .eq("role", "user")
      .is("sorted_at", null),
  ]);
  if (qs.error)
    return (
      <Panel title="Questions">
        <p className="text-sm text-muted">
          The topics database change (SQL 0050) is not applied yet.
        </p>
      </Panel>
    );

  // Each question takes the feedback of the first answer that followed it.
  const byConvo = new Map<string, { created_at: string; feedback: number | null }[]>();
  for (const a of answers.rows) {
    const l = byConvo.get(a.conversation_id) ?? [];
    l.push(a);
    byConvo.set(a.conversation_id, l);
  }
  for (const l of byConvo.values())
    l.sort((x, y) => x.created_at.localeCompare(y.created_at));
  const rows = qs.rows.map((q) => ({
    ...q,
    feedback:
      byConvo.get(q.conversation_id)?.find((a) => a.created_at > q.created_at)
        ?.feedback ?? null,
  }));

  const total = rows.length;
  const people = new Set(rows.map((r) => r.user_id)).size;
  const counts = COACH_TOPICS.map((t) => ({
    ...t,
    n: rows.filter((r) => r.topic === t.key).length,
  })).filter((t) => t.n);
  const sortedTotal = counts.reduce((a, t) => a + t.n, 0);
  const bad = rows.filter((r) => r.feedback === -1).length;
  const rated = rows.filter((r) => r.feedback != null).length;
  const helpful = rated ? Math.round(((rated - bad) / rated) * 100) : null;

  const inTopic = rows.filter((r) => !topic || r.topic === topic);
  const shown = inTopic.filter((r) =>
    filter === "bad"
      ? r.feedback === -1
      : filter === "unsure"
        ? r.unsure
        : filter === "safety"
          ? r.safety
          : true,
  );
  const groups = groupThemes(shown);
  const examples = new Map<string, Q[]>();
  for (const r of shown) {
    const k = (r.theme ?? "").trim().toLowerCase();
    if (!k) continue;
    const l = examples.get(k) ?? [];
    if (l.length < 3) l.push(r);
    examples.set(k, l);
  }
  const unthemed = shown.filter((r) => !r.theme).slice(0, 15);
  const qs2 = (o: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const all = { r: range, topic, f: filter, ...o };
    for (const [k, v] of Object.entries(all))
      if (v && !(k === "f" && v === "all") && !(k === "r" && v === "7d")) p.set(k, v);
    const s = p.toString();
    return `/admin/coach${s ? `?${s}` : ""}`;
  };

  // Donut, drawn on the server.
  const r0 = 70,
    c = 2 * Math.PI * r0;
  let off = 0;
  const sel = counts.find((t) => t.key === topic);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted">
          Every question is sorted into a topic, and the same question in different words
          is counted together.
        </p>
        <nav aria-label="Time range" className="ml-auto flex rounded-full bg-page p-1">
          {DASH_RANGES.map((x) => (
            <Link
              key={x.key}
              href={qs2({ r: x.key })}
              aria-current={x.key === range ? "page" : undefined}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${x.key === range ? "bg-brand text-on-brand" : "text-muted hover:text-brand"}`}
            >
              {x.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={`p-4 ${cardCls}`}>
          <span className="block text-sm font-semibold text-brand">Questions asked</span>
          <b className="mt-1 block text-[28px] font-bold leading-tight tabular-nums text-brand">
            {total}
          </b>
          <span className="block text-[13px] text-muted first-letter:uppercase">
            by {people} member{people === 1 ? "" : "s"}
          </span>
        </div>
        <div className={`p-4 ${cardCls}`}>
          <span className="block text-sm font-semibold text-brand">Marked helpful</span>
          <b className="mt-1 block text-[28px] font-bold leading-tight tabular-nums text-brand">
            {helpful == null ? "–" : `${helpful}%`}
          </b>
          <span className="block text-[13px] text-muted first-letter:uppercase">
            of {rated} answer{rated === 1 ? "" : "s"} that got a thumb
          </span>
        </div>
        <Link href={qs2({ f: "unsure" })} className={`p-4 ${cardCls}`}>
          <span className="block text-sm font-semibold text-brand">
            Coach wasn&apos;t sure
          </span>
          <b className="mt-1 block text-[28px] font-bold leading-tight tabular-nums text-brand">
            {rows.filter((r) => r.unsure).length}
          </b>
          <span className="block text-[13px] text-muted first-letter:uppercase">
            add a coaching note to fix
          </span>
        </Link>
        <Link href={qs2({ f: "safety" })} className={`p-4 ${cardCls}`}>
          <span className="block text-sm font-semibold text-brand">Safety questions</span>
          <b className="mt-1 block text-[28px] font-bold leading-tight tabular-nums text-brand">
            {rows.filter((r) => r.safety).length}
          </b>
          <span className="block text-[13px] text-muted first-letter:uppercase">
            pain, pregnancy, medical
          </span>
        </Link>
      </div>

      <Panel title="Topics">
        {counts.length === 0 ? (
          <p className="text-sm text-muted">No sorted questions in this time yet.</p>
        ) : (
          <div className="grid items-center gap-5 md:grid-cols-[200px_1fr]">
            <svg
              viewBox="0 0 200 200"
              width="200"
              height="200"
              role="img"
              aria-label="Questions by topic"
              className="mx-auto"
            >
              {counts.map((t) => {
                const len = (c * t.n) / sortedTotal;
                const el = (
                  <circle
                    key={t.key}
                    cx="100"
                    cy="100"
                    r={r0}
                    fill="none"
                    stroke={t.color}
                    strokeWidth={topic === t.key ? 30 : 24}
                    strokeDasharray={`${Math.max(len - 2, 0.5).toFixed(1)} ${c.toFixed(1)}`}
                    strokeDashoffset={(-off).toFixed(1)}
                    transform="rotate(-90 100 100)"
                    opacity={topic && topic !== t.key ? 0.3 : 1}
                  />
                );
                off += len;
                return el;
              })}
              <text
                x="100"
                y="98"
                textAnchor="middle"
                fontSize="30"
                fontWeight="700"
                fill="#1b1b36"
              >
                {sel ? sel.n : sortedTotal}
              </text>
              <text x="100" y="120" textAnchor="middle" fontSize="11.5" fill="#5b6075">
                {sel ? sel.label : "questions"}
              </text>
            </svg>
            <div className="grid gap-1 sm:grid-cols-2">
              {counts.map((t) => (
                <Link
                  key={t.key}
                  href={qs2({ topic: topic === t.key ? null : t.key })}
                  aria-current={topic === t.key ? "true" : undefined}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-page ${topic === t.key ? "ring-2 ring-brand" : ""}`}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: t.color }}
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">{t.label}</span>
                  <b className="tabular-nums">{t.n}</b>
                  <span className="w-9 text-right text-xs tabular-nums text-muted">
                    {Math.round((t.n / sortedTotal) * 100)}%
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
        {(unsorted.count ?? 0) > 0 ? (
          <form
            action={sortOlderQuestions}
            className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted"
          >
            {unsorted.count} older question{unsorted.count === 1 ? " has" : "s have"} no
            topic yet.
            <button className="rounded-full bg-brand px-3 py-1.5 font-bold text-white">
              Sort them now
            </button>
          </form>
        ) : null}
      </Panel>

      <Panel>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="font-display text-base text-brand">
            {topic ? topicInfo(topic).label : "All topics"}
          </h2>
          {topic ? (
            <Link
              href={qs2({ topic: null })}
              className="rounded-full bg-page px-3 py-1 text-xs font-semibold text-brand"
            >
              Clear topic ✕
            </Link>
          ) : null}
        </div>
        <nav
          className="mb-2 flex gap-1 overflow-x-auto border-b border-line"
          aria-label="Filter questions"
        >
          {QFILTERS.map((f) => {
            const n =
              f.key === "all"
                ? inTopic.length
                : f.key === "bad"
                  ? inTopic.filter((r) => r.feedback === -1).length
                  : f.key === "unsure"
                    ? inTopic.filter((r) => r.unsure).length
                    : inTopic.filter((r) => r.safety).length;
            return (
              <Link
                key={f.key}
                href={qs2({ f: f.key })}
                className={`shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${filter === f.key ? "border-brand text-brand" : "border-transparent text-muted"}`}
              >
                {f.label} <span className="tabular-nums opacity-70">({n})</span>
              </Link>
            );
          })}
        </nav>
        {groups.length === 0 && unthemed.length === 0 ? (
          <p className="py-4 text-sm text-muted">No questions here for this time.</p>
        ) : null}
        <ul className="flex flex-col">
          {groups.map((g) => {
            const info = topicInfo(g.topic);
            const ex = examples.get(g.theme.toLowerCase()) ?? [];
            return (
              <li key={g.theme} className="border-t border-line py-3 first:border-t-0">
                <details>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="min-w-0 flex-1 font-semibold text-brand">
                      {g.theme}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-0.5 text-[11px] font-semibold">
                      <span
                        className="size-2 rounded-full"
                        style={{ background: info.color }}
                      />
                      {info.label}
                    </span>
                    {g.unhelpful ? (
                      <span className="rounded-full bg-[#f9dbe6] px-2.5 py-0.5 text-[11px] font-bold text-[#9a2e5a]">
                        {g.unhelpful} unhelpful
                      </span>
                    ) : null}
                    {g.unsure ? (
                      <span className="rounded-full bg-[#f5e6a6] px-2.5 py-0.5 text-[11px] font-bold text-[#7a5d06]">
                        Coach unsure
                      </span>
                    ) : null}
                    {g.safety ? (
                      <span className="rounded-full bg-[#f8dcc5] px-2.5 py-0.5 text-[11px] font-bold text-[#9a4a12]">
                        Safety
                      </span>
                    ) : null}
                    <span className="text-xs tabular-nums text-muted">
                      Asked {g.asked}× by {g.people} · latest{" "}
                      {when.format(new Date(g.latest))}
                    </span>
                  </summary>
                  <ul className="mt-2 flex flex-col gap-1.5 pl-1">
                    {ex.map((q) => (
                      <li key={q.id} className="flex items-start gap-2 text-sm">
                        <span className="min-w-0 flex-1 text-muted">
                          “{q.content.slice(0, 220)}
                          {q.content.length > 220 ? "…" : ""}”
                        </span>
                        <Link
                          href={`/admin/coach/${q.conversation_id}`}
                          className="shrink-0 text-xs font-bold text-brand underline"
                        >
                          Read chat
                        </Link>
                      </li>
                    ))}
                    <li>
                      <Link
                        href={`/admin/coach?tab=learning&note=${encodeURIComponent(g.theme)}&cat=${g.topic}#notes`}
                        className="mt-1 inline-block rounded-full bg-brand px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Teach Coach the answer
                      </Link>
                    </li>
                  </ul>
                </details>
              </li>
            );
          })}
          {unthemed.map((q) => (
            <li
              key={q.id}
              className="flex items-start gap-2 border-t border-line py-3 text-sm"
            >
              <span className="min-w-0 flex-1">“{q.content.slice(0, 200)}”</span>
              <span className="shrink-0 text-xs text-muted">Not sorted yet</span>
              <Link
                href={`/admin/coach/${q.conversation_id}`}
                className="shrink-0 text-xs font-bold text-brand underline"
              >
                Read chat
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
