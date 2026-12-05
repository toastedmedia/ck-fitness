import type { Metadata } from "next";
import Link from "next/link";
import {
  ABtn,
  Flash,
  H1,
  Panel,
  Status,
  Table,
  Tile,
  aInput,
  td,
} from "@/components/admin/ui";
import { COACH_TOPICS, dashRange } from "@ck/core";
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
            className={`shrink-0 border-b-2 px-4 py-2.5 text-sm font-semibold ${tab === t.key ? "border-accent text-brand" : "border-transparent text-muted hover:text-brand"}`}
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
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile value={q24.count ?? 0} label="Questions, last 24 h" />
            <Tile value={q7.count ?? 0} label="Questions, last 7 days" />
            <Tile value={people} label="Members who asked (30 days)" />
            <Tile
              value={up + down ? `${Math.round((up / (up + down)) * 100)}%` : "–"}
              label={`Helpful (${up} up, ${down} down)`}
            />
          </div>

          {ops ? (
            <Panel title="Who can use it">
              <form action={saveCoachSettings} className="flex flex-col gap-3">
                <fieldset className="flex flex-col gap-2">
                  <legend className={lab}>Ask Coach is live for</legend>
                  {(
                    [
                      [
                        "staff",
                        "Staff only (testing)",
                        "Owners, admins and coaches, on the website and in the iPhone app. Members see nothing.",
                      ],
                      [
                        "selected",
                        "Staff and the people listed below",
                        "Only the members whose emails you add, whatever their plan. Everyone else sees nothing.",
                      ],
                      [
                        "members",
                        "Every CK Member (live)",
                        'All members with CK Membership, plus the people listed below. Free accounts see the bar with a lock and an "Ask about member access" button.',
                      ],
                    ] as const
                  ).map(([value, title, help]) => (
                    <label
                      key={value}
                      className={`flex items-start gap-2 rounded-xl border-2 p-3 text-sm ${settings.audience === value ? "border-brand" : "border-line"}`}
                    >
                      <input
                        type="radio"
                        name="audience"
                        value={value}
                        defaultChecked={settings.audience === value}
                        className="mt-1"
                      />
                      <span>
                        <b>{title}</b>
                        {settings.audience === value ? (
                          <Status tone={value === "members" ? "ok" : "warn"}>Now</Status>
                        ) : null}
                        <span className="block text-xs text-muted">{help}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <label className={lab}>
                  Members who may use it before it is live for everyone (one email per
                  line)
                  <textarea
                    name="testers"
                    rows={4}
                    defaultValue={settings.testers.join("\n")}
                    placeholder="name@example.com"
                    className={`${aInput} mt-1 py-2`}
                  />
                </label>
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
                <p className="text-xs text-muted">
                  Model {coachModel()} at {coachEffort()} effort. Cost in the last 30
                  days: about US$
                  {cost.toFixed(2)} (from the Claude API credits).
                </p>
                <div>
                  <ABtn variant="primary">Save</ABtn>
                </div>
              </form>
            </Panel>
          ) : null}
        </>
      ) : null}

      {tab === "learning" ? (
        <>
          <Panel title="What Coach has learned (waiting for you)" className="scroll-mt-4">
            <div id="learn" />
            <p className="mb-3 text-xs text-muted">
              Every Monday Coach reviews the past week&apos;s chats, especially answers
              members marked not helpful, and suggests coaching notes, content ideas and
              patterns. Nothing changes for members until you approve a note. You can edit
              it before approving.
            </p>
            {ops ? (
              <form action={runLearning} className="mb-3">
                <ABtn>Review the last 14 days now</ABtn>
              </form>
            ) : null}
            {(suggestions.data ?? []).length ? (
              <ul className="flex flex-col gap-3">
                {(
                  (suggestions.data ?? []) as {
                    id: string;
                    kind: string;
                    title: string;
                    body: string;
                    reason: string;
                  }[]
                ).map((s) => (
                  <li key={s.id} className="rounded-xl border border-line p-3">
                    <form action={decideSuggestion} className="flex flex-col gap-2">
                      <input type="hidden" name="id" value={s.id} />
                      <Status
                        tone={
                          s.kind === "knowledge"
                            ? "ok"
                            : s.kind === "content_idea"
                              ? "warn"
                              : "mute"
                        }
                      >
                        {s.kind === "knowledge"
                          ? "Coaching note"
                          : s.kind === "content_idea"
                            ? "Content idea"
                            : "Insight"}
                      </Status>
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
                          <b className="text-sm">{s.title}</b>
                          <p className="text-sm">{s.body}</p>
                        </>
                      )}
                      <p className="text-xs text-muted">Why: {s.reason}</p>
                      <div className="flex gap-2">
                        <ABtn variant="primary" name="decision" value="approve">
                          {s.kind === "knowledge" ? "Approve and teach Coach" : "Got it"}
                        </ABtn>
                        <ABtn name="decision" value="dismiss">
                          Dismiss
                        </ABtn>
                      </div>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Nothing waiting.</p>
            )}
          </Panel>

          <Panel title="Coaching notes (what Coach always follows)">
            <div id="notes" />
            <p className="mb-3 text-xs text-muted">
              Teach Coach CK&apos;s way: studio hours and location, how to book, what to
              say about membership, how Chanveer wants postpartum clients to start,
              favourite swaps, anything members ask often. Coach also knows every training
              and lesson automatically.
            </p>
            <form
              action={saveCoachNote}
              className="mb-4 flex flex-col gap-2 rounded-xl border border-line p-3"
            >
              <b className="text-sm text-brand">Add a note</b>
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
                rows={4}
                placeholder="What Coach should know or do"
                className={`${aInput} py-2`}
              />
              <div>
                <ABtn variant="primary">Add note</ABtn>
              </div>
            </form>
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
              <details key={n.id} className="border-b border-line py-2">
                <summary className="cursor-pointer text-sm">
                  <b>{n.title}</b>{" "}
                  <span className="text-xs text-muted">{n.category}</span>{" "}
                  {!n.active ? <Status tone="mute">Off</Status> : null}
                  {n.source === "suggestion" ? <Status tone="ok">Learned</Status> : null}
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
                  <label className="flex items-center gap-2 text-sm">
                    <select
                      name="active"
                      defaultValue={n.active ? "on" : "off"}
                      className={`${aInput} max-w-40`}
                    >
                      <option value="on">On</option>
                      <option value="off">Off</option>
                    </select>
                  </label>
                  <div className="flex gap-2">
                    <ABtn variant="primary">Save</ABtn>
                  </div>
                </form>
                <form action={deleteCoachNote} className="mt-2">
                  <input type="hidden" name="id" value={n.id} />
                  <ABtn>Delete</ABtn>
                </form>
              </details>
            ))}
          </Panel>
        </>
      ) : null}

      {tab === "chats" ? (
        <>
          <Panel title="Answers marked not helpful">
            {bad.length ? (
              <Table head={["When", "Answer", "Her note", ""]}>
                {bad.map((b) => (
                  <tr key={b.id}>
                    <td className={td}>{vanTime.format(new Date(b.feedback_at))}</td>
                    <td className={`${td} max-w-md text-xs`}>
                      {b.content.slice(0, 240)}
                      {b.content.length > 240 ? "…" : ""}
                    </td>
                    <td className={`${td} text-xs`}>{b.feedback_note ?? ""}</td>
                    <td className={td}>
                      <Link
                        href={`/admin/coach/${b.conversation_id}`}
                        className="font-bold text-brand underline"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p className="text-sm text-muted">None yet.</p>
            )}
          </Panel>

          <Panel title="Recent chats">
            {convoList.length ? (
              <Table head={["Member", "Chat", "Last message"]}>
                {convoList.map((c) => (
                  <tr key={c.id}>
                    <td className={td}>
                      <Link
                        href={`/admin/users/${c.user_id}`}
                        className="text-brand underline"
                      >
                        {nameOf.get(c.user_id) ?? "Member"}
                      </Link>
                    </td>
                    <td className={td}>
                      <Link
                        href={`/admin/coach/${c.id}`}
                        className="font-bold text-brand underline"
                      >
                        {c.title}
                      </Link>
                    </td>
                    <td className={td}>{vanTime.format(new Date(c.updated_at))}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p className="text-sm text-muted">No chats yet.</p>
            )}
          </Panel>
        </>
      ) : null}
    </>
  );
}
