import type { Metadata } from "next";
import Link from "next/link";
import { ABtn, Flash, H1, Panel, Status, aInput, tabCls } from "@/components/admin/ui";
import { LineIcon, STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { COACH_TOPICS, dashRange, topicInfo } from "@ck/core";
import { OPS, requireStaff } from "@/lib/admin";
import { QFILTERS, Questions } from "./Questions";
import { loadCoachSettings } from "@/lib/coach/access";
import { coachConfigured, coachEffort, coachModel } from "@/lib/coach/agent";
import {
  decideSuggestion,
  deleteCoachNote,
  runLearning,
  saveCoachNote,
  saveCoachSettings,
} from "./actions";

export const metadata: Metadata = { title: "Ask Coach" };
export const maxDuration = 300;

const lab = "text-xs font-bold text-brand";
const PALETTE = ["#5B4BD6", "#2E7FC0", "#D9578A", "#2F8A4E", "#C79A3B", "#D9772A"];
/** The same colour every time for the same word (note topics, member avatars). */
const colorOf = (s: string) => {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("") || "?";
const ICON = {
  thumbUp:
    "M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2 3l-1 3h6a2 2 0 012 2.3l-1.2 6A2 2 0 0116.8 20H7",
  thumbDown:
    "M7 13V4H4v9zM7 13l4 7c1.5 0 2.5-1 2-3l-1-3h6a2 2 0 002-2.3l-1.2-6A2 2 0 0016.8 4H7",
  book: "M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5M8 7h7",
  spark:
    "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18",
  shield: "M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z",
  chat: "M4 5h16v11H8l-4 4z",
};
const vanTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Vancouver",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default async function AdminCoachPage({
  searchParams,
}: {
  searchParams: Promise<{
    saved?: string;
    error?: string;
    n?: string;
    rev?: string;
    why?: string;
    tab?: string;
    topic?: string;
    r?: string;
    f?: string;
    note?: string;
    cat?: string;
    left?: string;
  }>;
}) {
  const sp = await searchParams;
  const { supabase, roles, db } = await requireStaff(["owner", "admin", "coach"]);
  const TABS = [
    { key: "questions", label: "Questions" },
    { key: "learning", label: "Coach learning" },
    { key: "chats", label: "Chats" },
    { key: "settings", label: "Settings" },
  ];
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : "questions";
  const topic = COACH_TOPICS.some((t) => t.key === sp.topic) ? sp.topic! : null;
  const qFilter = QFILTERS.some((f) => f.key === sp.f) ? sp.f! : "all";
  const ops = roles.some((r) => OPS.includes(r));
  const settings = await loadCoachSettings(supabase);
  const day = new Date(Date.now() - 86400_000).toISOString();
  const week = new Date(Date.now() - 7 * 86400_000).toISOString();
  const month = new Date(Date.now() - 30 * 86400_000).toISOString();

  const [q24, q7, monthRows, notes, suggestions, unhelpful, convos] = await Promise.all([
    db
      .from("coach_messages")
      .select("id", { count: "exact", head: true })
      .eq("role", "user")
      .gte("created_at", day),
    db
      .from("coach_messages")
      .select("id", { count: "exact", head: true })
      .eq("role", "user")
      .gte("created_at", week),
    db
      .from("coach_messages")
      .select("user_id,role,feedback,cost_usd")
      .gte("created_at", month)
      .limit(20000),
    db
      .from("coach_knowledge")
      .select("id,title,body,category,active,source,updated_at")
      .order("category")
      .order("title"),
    db
      .from("coach_suggestions")
      .select("id,kind,title,body,reason,created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(30),
    db
      .from("coach_messages")
      .select("id,conversation_id,content,feedback_note,feedback_at")
      .eq("feedback", -1)
      .order("feedback_at", { ascending: false })
      .limit(15),
    db
      .from("coach_conversations")
      .select("id,user_id,title,updated_at")
      .order("updated_at", { ascending: false })
      .limit(25),
  ]);
  const rows = (monthRows.data ?? []) as {
    user_id: string;
    role: string;
    feedback: number | null;
    cost_usd: number | null;
  }[];
  const people = new Set(rows.filter((r) => r.role === "user").map((r) => r.user_id))
    .size;
  const up = rows.filter((r) => r.feedback === 1).length;
  const down = rows.filter((r) => r.feedback === -1).length;
  const cost = rows.reduce((a, r) => a + Number(r.cost_usd ?? 0), 0);
  const missing = notes.error != null;

  const convoList = (convos.data ?? []) as {
    id: string;
    user_id: string;
    title: string;
    updated_at: string;
  }[];
  const ids = [...new Set(convoList.map((c) => c.user_id))];
  const { data: names } = ids.length
    ? await db.from("profiles").select("user_id,first_name,last_name").in("user_id", ids)
    : { data: [] };
  const nameOf = new Map(
    (
      (names ?? []) as {
        user_id: string;
        first_name: string | null;
        last_name: string | null;
      }[]
    ).map((n) => [
      n.user_id,
      [n.first_name, n.last_name].filter(Boolean).join(" ") || "Member",
    ]),
  );

  // The topic of each recent chat (from the member's latest question in it).
  const { data: topicRows } =
    tab === "chats" && convoList.length
      ? await db
          .from("coach_messages")
          .select("conversation_id,topic,created_at")
          .in(
            "conversation_id",
            convoList.map((c) => c.id),
          )
          .eq("role", "user")
          .order("created_at", { ascending: false })
          .limit(500)
      : { data: [] };
  const topicOf = new Map<string, string | null>();
  for (const t of (topicRows ?? []) as {
    conversation_id: string;
    topic: string | null;
  }[])
    if (!topicOf.has(t.conversation_id)) topicOf.set(t.conversation_id, t.topic);

  // The question that led to each unhelpful answer.
  const bad = (unhelpful.data ?? []) as {
    id: string;
    conversation_id: string;
    content: string;
    feedback_note: string | null;
    feedback_at: string;
  }[];

  return (
    <>
      <H1
        right={
          <Link href="/home?coach=1" className="text-sm font-bold text-brand underline">
            Try Ask Coach
          </Link>
        }
      >
        Ask Coach
      </H1>
      {!coachConfigured() ? (
        <Flash bad>The Claude API key is not set. Add ANTHROPIC_API_KEY in Vercel.</Flash>
      ) : null}
      {missing ? (
        <Flash bad>The Ask Coach database change (SQL 0044) is not applied yet.</Flash>
      ) : null}
      {sp.saved === "sorted" ? (
        <Flash>
          Sorted {sp.n} question{sp.n === "1" ? "" : "s"}.
          {Number(sp.left) > 0
            ? ` ${sp.left} still to sort: press the button again.`
            : ""}
        </Flash>
      ) : sp.saved === "learned" ? (
        <Flash>
          Reviewed {sp.r} chats and added {sp.n} suggestions below.
        </Flash>
      ) : sp.saved ? (
        <Flash>Saved.</Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>
          That did not work{sp.why ? `: ${sp.why}` : ""}. Please try again.
        </Flash>
      ) : null}

      <nav
        aria-label="Ask Coach sections"
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "questions" ? "/admin/coach" : `/admin/coach?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={tabCls(tab === t.key)}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "questions" ? (
        <Questions db={db} range={dashRange(sp.r)} topic={topic} filter={qFilter} />
      ) : null}

      {tab === "settings" ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              icon={ICON.chat}
              color="#5B4BD6"
              label="Questions, last 24 h"
              value={q24.count ?? 0}
            />
            <StatCard
              icon={STAT_ICONS.clock}
              color="#2E7FC0"
              label="Questions, last 7 days"
              value={q7.count ?? 0}
            />
            <StatCard
              icon={STAT_ICONS.users}
              color="#D9578A"
              label="Members who asked"
              value={people}
              note={<span className="text-muted">last 30 days</span>}
            />
            <StatCard
              icon={ICON.thumbUp}
              color="#2F8A4E"
              label="Helpful"
              value={up + down ? `${Math.round((up / (up + down)) * 100)}%` : "–"}
              note={
                <span className="text-muted">
                  {up} up, {down} down
                </span>
              }
            />
          </div>

          {ops ? (
            <form action={saveCoachSettings} className="grid gap-4">
              <Panel title="Who can use it">
                <fieldset>
                  <legend className="mb-3 text-sm text-muted">
                    Ask Coach is live for:
                  </legend>
                  <div className="grid gap-3 md:grid-cols-3">
                    {(
                      [
                        [
                          "staff",
                          "Staff only (testing)",
                          "Owners, admins and coaches, on the website and in the iPhone app. Members see nothing.",
                          "#C79A3B",
                          ICON.shield,
                        ],
                        [
                          "selected",
                          "Staff and the people listed below",
                          "Only the members whose emails you add, whatever their plan. Everyone else sees nothing.",
                          "#2E7FC0",
                          STAT_ICONS.user,
                        ],
                        [
                          "members",
                          "Every CK Member (live)",
                          'All members with CK Membership, plus the people listed below. Free accounts see the bar with a lock and an "Ask about member access" button.',
                          "#2F8A4E",
                          STAT_ICONS.users,
                        ],
                      ] as const
                    ).map(([value, title, help, color, icon]) => (
                      <label
                        key={value}
                        className="relative flex cursor-pointer flex-col gap-2 rounded-2xl bg-white p-4 ring-1 ring-[#dfe3ec] has-[:checked]:ring-2 has-[:checked]:ring-brand"
                      >
                        <span className="flex items-center gap-3">
                          <span
                            className="grid size-10 shrink-0 place-items-center rounded-xl text-white"
                            style={{ background: color }}
                            aria-hidden="true"
                          >
                            <LineIcon d={icon} />
                          </span>
                          <input
                            type="radio"
                            name="audience"
                            value={value}
                            defaultChecked={settings.audience === value}
                            className="ml-auto size-4 accent-[#141B36]"
                          />
                        </span>
                        <b className="text-sm text-brand">{title}</b>
                        {settings.audience === value ? (
                          <span>
                            <Status tone={value === "members" ? "ok" : "warn"}>
                              Now
                            </Status>
                          </span>
                        ) : null}
                        <span className="text-xs text-muted">{help}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </Panel>
              <div className="grid gap-4 lg:grid-cols-3">
                <Panel title="Early testers" className="lg:col-span-2">
                  <label className={lab}>
                    Members who may use it before it is live for everyone (one email per
                    line)
                    <textarea
                      name="testers"
                      rows={5}
                      defaultValue={settings.testers.join("\n")}
                      placeholder="name@example.com"
                      className={`${aInput} mt-1 py-2`}
                    />
                  </label>
                  <p className="mt-2 text-xs text-muted">
                    {settings.testers.length} on the list now.
                  </p>
                </Panel>
                <Panel title="Limits and cost">
                  <label className={lab}>
                    Questions per member per 24 hours
                    <input
                      name="dailyLimit"
                      type="number"
                      min={1}
                      max={200}
                      defaultValue={settings.dailyLimit}
                      className={`${aInput} mt-1 max-w-32`}
                    />
                  </label>
                  <dl className="mt-3 grid gap-2">
                    {[
                      ["Model", `${coachModel()} (${coachEffort()} effort)`],
                      ["Cost, last 30 days", `about US$${cost.toFixed(2)}`],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-[#f7f8fb] px-3 py-2">
                        <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">
                          {k}
                        </dt>
                        <dd className="text-sm font-semibold text-brand">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-2 text-xs text-muted">
                    Paid from the Claude API credits.
                  </p>
                </Panel>
              </div>
              <div>
                <ABtn variant="primary">Save</ABtn>
              </div>
            </form>
          ) : (
            <Panel title="Who can use it">
              <p className="text-sm">
                Live for:{" "}
                <b className="text-brand">
                  {settings.audience === "members"
                    ? "Every CK Member"
                    : settings.audience === "selected"
                      ? "Staff and the people listed"
                      : "Staff only"}
                </b>
                . Owners and admins change this.
              </p>
            </Panel>
          )}
        </>
      ) : null}

      {tab === "learning" ? (
        <>
          <Panel className="scroll-mt-4">
            <div id="learn" />
            <div className="flex flex-wrap items-start gap-4">
              <span
                className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#5B4BD6] text-white"
                aria-hidden="true"
              >
                <LineIcon d={ICON.spark} className="size-6" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-base text-brand">
                  What Coach has learned (waiting for you)
                </h2>
                <p className="text-xs text-muted">
                  Every Monday Coach reviews the past week&apos;s chats, especially
                  answers members marked not helpful, and suggests coaching notes, content
                  ideas and patterns. Nothing changes for members until you approve a
                  note. You can edit it before approving.
                </p>
              </div>
              <span className="rounded-full bg-[#efedfb] px-3 py-1 text-xs font-bold text-[#5B4BD6]">
                {(suggestions.data ?? []).length} waiting
              </span>
              {ops ? (
                <form action={runLearning}>
                  <ABtn>Review the last 14 days now</ABtn>
                </form>
              ) : null}
            </div>
          </Panel>
          {(suggestions.data ?? []).length ? (
            <ul className="grid gap-3 md:grid-cols-2">
              {(
                (suggestions.data ?? []) as {
                  id: string;
                  kind: string;
                  title: string;
                  body: string;
                  reason: string;
                }[]
              ).map((s) => {
                const kind =
                  s.kind === "knowledge"
                    ? { label: "Coaching note", color: "#2F8A4E" }
                    : s.kind === "content_idea"
                      ? { label: "Content idea", color: "#C79A3B" }
                      : { label: "Insight", color: "#2E7FC0" };
                return (
                  <li
                    key={s.id}
                    className="rounded-2xl bg-white p-4 shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5]"
                    style={{ borderTop: `4px solid ${kind.color}` }}
                  >
                    <form action={decideSuggestion} className="flex flex-col gap-2">
                      <input type="hidden" name="id" value={s.id} />
                      <span
                        className="self-start rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
                        style={{ background: kind.color }}
                      >
                        {kind.label}
                      </span>
                      {s.kind === "knowledge" ? (
                        <>
                          <input
                            name="title"
                            defaultValue={s.title}
                            className={aInput}
                            aria-label="Note title"
                          />
                          <textarea
                            name="body"
                            defaultValue={s.body}
                            rows={4}
                            className={`${aInput} py-2`}
                            aria-label="Note text"
                          />
                        </>
                      ) : (
                        <>
                          <b className="text-sm text-brand">{s.title}</b>
                          <p className="text-sm">{s.body}</p>
                        </>
                      )}
                      <p className="rounded-xl bg-[#f7f8fb] px-3 py-2 text-xs text-muted">
                        <b className="text-brand">Why:</b> {s.reason}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <ABtn variant="primary" name="decision" value="approve">
                          {s.kind === "knowledge" ? "Approve and teach Coach" : "Got it"}
                        </ABtn>
                        <ABtn name="decision" value="dismiss">
                          Dismiss
                        </ABtn>
                      </div>
                    </form>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-2xl bg-white p-4 text-sm text-muted ring-1 ring-[#eef0f5]">
              Nothing waiting.
            </p>
          )}

          <div id="notes" />
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Add a coaching note" className="self-start">
              <p className="mb-3 text-xs text-muted">
                Teach Coach CK&apos;s way: studio hours and location, how to book, what to
                say about membership, how Chanveer wants postpartum clients to start,
                favourite swaps, anything members ask often. Coach also knows every
                training and lesson automatically.
              </p>
              <form action={saveCoachNote} className="flex flex-col gap-2">
                <input
                  name="title"
                  required
                  maxLength={120}
                  defaultValue={sp.note ?? ""}
                  placeholder="Title, e.g. Studio address and hours"
                  className={aInput}
                />
                <input
                  name="category"
                  maxLength={40}
                  defaultValue={sp.cat ?? ""}
                  placeholder="Topic, e.g. studio, nutrition, postpartum"
                  className={aInput}
                />
                <textarea
                  name="body"
                  required
                  maxLength={4000}
                  rows={5}
                  placeholder="What Coach should know or do"
                  className={`${aInput} py-2`}
                />
                <div>
                  <ABtn variant="primary">Add note</ABtn>
                </div>
              </form>
            </Panel>
            <section className="lg:col-span-2">
              <h2 className="mb-3 flex items-center gap-2 font-display text-base text-brand">
                <LineIcon d={ICON.book} className="size-5" /> Coaching notes (what Coach
                always follows)
                <span className="rounded-full bg-page px-2 py-0.5 text-xs font-bold text-muted">
                  {(notes.data ?? []).length}
                </span>
              </h2>
              {(notes.data ?? []).length ? (
                <ul className="grid gap-3 md:grid-cols-2">
                  {(
                    (notes.data ?? []) as {
                      id: string;
                      title: string;
                      body: string;
                      category: string;
                      active: boolean;
                      source: string;
                    }[]
                  ).map((n) => (
                    <li
                      key={n.id}
                      className={`rounded-2xl bg-white p-4 shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5] ${n.active ? "" : "opacity-70"}`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
                          style={{ background: colorOf(n.category || "general") }}
                        >
                          {n.category || "general"}
                        </span>
                        {!n.active ? <Status tone="mute">Off</Status> : null}
                        {n.source === "suggestion" ? (
                          <Status tone="ok">Learned</Status>
                        ) : null}
                      </div>
                      <b className="mt-2 block text-sm text-brand">{n.title}</b>
                      <p className="mt-1 line-clamp-3 text-xs text-muted">{n.body}</p>
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs font-bold text-brand underline">
                          Edit
                        </summary>
                        <form action={saveCoachNote} className="mt-2 flex flex-col gap-2">
                          <input type="hidden" name="id" value={n.id} />
                          <input
                            name="title"
                            defaultValue={n.title}
                            maxLength={120}
                            className={aInput}
                            aria-label="Title"
                          />
                          <input
                            name="category"
                            defaultValue={n.category}
                            maxLength={40}
                            className={aInput}
                            aria-label="Topic"
                          />
                          <textarea
                            name="body"
                            defaultValue={n.body}
                            rows={5}
                            maxLength={4000}
                            className={`${aInput} py-2`}
                            aria-label="Note"
                          />
                          <select
                            name="active"
                            defaultValue={n.active ? "on" : "off"}
                            className={`${aInput} max-w-40`}
                            aria-label="On or off"
                          >
                            <option value="on">On</option>
                            <option value="off">Off</option>
                          </select>
                          <div className="flex gap-2">
                            <ABtn variant="primary">Save</ABtn>
                          </div>
                        </form>
                        <form action={deleteCoachNote} className="mt-2">
                          <input type="hidden" name="id" value={n.id} />
                          <ABtn variant="danger">Delete</ABtn>
                        </form>
                      </details>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-2xl bg-white p-4 text-sm text-muted ring-1 ring-[#eef0f5]">
                  No notes yet. Add the first one on the left.
                </p>
              )}
            </section>
          </div>
        </>
      ) : null}

      {tab === "chats" ? (
        <div className="grid gap-4 lg:grid-cols-5">
          <Panel title="Recent chats" className="lg:col-span-3">
            {convoList.length ? (
              <ul className="grid gap-2">
                {convoList.map((c) => {
                  const name = nameOf.get(c.user_id) ?? "Member";
                  const tp = topicOf.get(c.id);
                  const info = tp ? topicInfo(tp) : null;
                  return (
                    <li
                      key={c.id}
                      className="flex items-center gap-3 rounded-xl bg-[#f7f8fb] px-3 py-2.5"
                    >
                      <span
                        className="grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold text-white"
                        style={{ background: colorOf(c.user_id) }}
                        aria-hidden="true"
                      >
                        {initials(name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <Link
                          href={`/admin/coach/${c.id}`}
                          className="block truncate font-bold text-brand hover:underline"
                        >
                          {c.title}
                        </Link>
                        <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                          <Link
                            href={`/admin/users/${c.user_id}`}
                            className="text-brand underline"
                          >
                            {name}
                          </Link>
                          {info ? (
                            <span className="inline-flex items-center gap-1 font-bold">
                              <span
                                className="size-2 rounded-full"
                                style={{ background: info.color }}
                                aria-hidden="true"
                              />
                              {info.label}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs text-muted">
                        {vanTime.format(new Date(c.updated_at))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">No chats yet.</p>
            )}
          </Panel>

          <Panel title="Answers marked not helpful" className="self-start lg:col-span-2">
            {bad.length ? (
              <ul className="grid gap-2">
                {bad.map((b) => (
                  <li key={b.id} className="rounded-xl bg-[#fdf0f4] p-3">
                    <span className="flex items-center gap-2 text-xs text-muted">
                      <span
                        className="grid size-7 place-items-center rounded-lg bg-[#D9578A] text-white"
                        aria-hidden="true"
                      >
                        <LineIcon d={ICON.thumbDown} className="size-4" />
                      </span>
                      {vanTime.format(new Date(b.feedback_at))}
                      <Link
                        href={`/admin/coach/${b.conversation_id}`}
                        className="ml-auto font-bold text-brand underline"
                      >
                        Open
                      </Link>
                    </span>
                    <p className="mt-2 line-clamp-4 text-xs">
                      {b.content.slice(0, 240)}
                      {b.content.length > 240 ? "…" : ""}
                    </p>
                    {b.feedback_note ? (
                      <p className="mt-2 rounded-lg bg-white px-2 py-1.5 text-xs italic text-brand">
                        “{b.feedback_note}”
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">None yet.</p>
            )}
          </Panel>
        </div>
      ) : null}
    </>
  );
}
