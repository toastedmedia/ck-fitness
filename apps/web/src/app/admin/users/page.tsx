import type { Metadata } from "next";
import Link from "next/link";
import { addDays, dayKey, memberKind, resolveMembership } from "@ck/core";
import { AutoSubmitSelect } from "@/components/admin/AutoSubmit";
import { MemberImport } from "@/components/admin/MemberImport";
import { SidePanel } from "@/components/admin/SidePanel";
import { UsersBulk } from "@/components/admin/UsersBulk";
import {
  ABtn,
  Flash,
  Panel,
  Status,
  Table,
  aInput,
  td,
  chipCls,
} from "@/components/admin/ui";
import { SUPPORT, requireStaff } from "@/lib/admin";
import { readAll } from "@/lib/leads";
import { addMember, bulkDeleteAccounts, bulkGiveAccess, bulkTag } from "../actions";
import { MemberPanel } from "./panel";

export const metadata: Metadata = { title: "Members" };

const FILTERS = [
  ["all", "Everyone", "#141B36"],
  ["members", "CK Members", "#C79A3B"],
  ["paying", "Paying", "#2F8A4E"],
  ["comp", "Complimentary", "#5B4BD6"],
  ["free", "Free", "#2E7FC0"],
  ["new", "New this week", "#2F8A4E"],
  ["quiet", "Quiet 7+ days", "#D9578A"],
  ["incomplete", "Setup not finished", "#D9772A"],
] as const;

const SORTS = [
  ["newest", "Newest sign-ups"],
  ["oldest", "Oldest sign-ups"],
  ["active", "Recently active"],
  ["inactive", "Least active"],
  ["name", "Name A-Z"],
] as const;

/** Everyone in one list: contact details, plan and activity. Health records are opened per client, with consent. */
export default async function AdminUsers({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    f?: string;
    view?: string;
    error?: string;
    tag?: string;
    bulk?: string;
    n?: string;
    skipped?: string;
    failed?: string;
    s?: string;
    p?: string;
    sent?: string;
  }>;
}) {
  const {
    q = "",
    f = "all",
    view,
    error,
    tag,
    bulk,
    n,
    skipped,
    failed,
    s: sortParam,
    p: panelId,
    sent,
  } = await searchParams;
  const filter = FILTERS.some(([k]) => k === f) ? f : "all";
  const sort = SORTS.some(([k]) => k === sortParam) ? sortParam! : "newest";
  const ctx = await requireStaff(SUPPORT);
  const { db, roles } = ctx;
  const isOps = roles.includes("owner") || roles.includes("admin");
  const term = q.trim().replace(/[%,()]/g, "");
  const { data: progList } =
    isOps && (view === "add" || view === "import")
      ? await db.from("programs").select("id,title").order("sort_order")
      : { data: [] };
  const programs = (progList ?? []) as { id: string; title: string }[];

  const errors: Record<string, string> = {
    name: "Please enter a first and last name.",
    email: "Please enter a valid email address.",
    phone: "Please enter a valid phone number.",
    save: "We could not create that account. Please try again.",
  };

  // Tags are optional: if the tags database change is not applied yet, the page just hides them.
  const tagRows = isOps
    ? await db.from("member_tags").select("id,name").order("name")
    : { data: null, error: { message: "n/a" } };
  const tagsOk = !tagRows.error;
  const allTags = (tagsOk ? (tagRows.data ?? []) : []) as { id: string; name: string }[];
  const bulkPrograms =
    isOps && tagsOk
      ? (((await db.from("programs").select("id,title").order("sort_order")).data ??
          []) as {
          id: string;
          title: string;
        }[])
      : [];
  let tagged: Set<string> | null = null;
  if (tag && tagsOk) {
    const { data: tm } = await db
      .from("member_tag_map")
      .select("user_id")
      .eq("tag_id", tag)
      .limit(5000);
    tagged = new Set(((tm ?? []) as { user_id: string }[]).map((x) => x.user_id));
  }

  // Everyone is loaded once (a few thousand rows at most), so the group counts, search and sorting agree.
  type P = {
    user_id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    phone: string | null;
    onboarding_complete: boolean;
    last_active_at: string | null;
    created_at: string;
  };
  const [everyone, memRows, riskRows, staffRows] = await Promise.all([
    readAll<P>((a, b) =>
      db
        .from("profiles")
        .select(
          "user_id,first_name,last_name,email,phone,onboarding_complete,last_active_at,created_at",
        )
        .range(a, b),
    ),
    readAll<{
      user_id: string;
      provider: string;
      manual_kind?: string | null;
      entitlement: string;
      status: string;
      period_end: string | null;
      cancel_at_period_end: boolean;
    }>((a, b) =>
      db
        .from("memberships")
        // "*" so it still works if manual_kind (SQL 0052) is missing.
        .select("*")
        .range(a, b),
    ),
    readAll<{ user_id: string; state: string }>((a, b) =>
      db.from("risk_states").select("user_id,state").range(a, b),
    ),
    db.from("staff_roles").select("user_id").eq("active", true),
  ]);
  const mem = new Map(memRows.rows.map((m) => [m.user_id, resolveMembership(m)]));
  // Paying (Stripe), complimentary (given by staff, $0) or a test account.
  const kinds = new Map(memRows.rows.map((m) => [m.user_id, memberKind(m)]));
  const risk = new Map(riskRows.rows.map((r) => [r.user_id, r.state]));
  const staff = new Set(
    ((staffRows.data ?? []) as { user_id: string }[]).map((s) => s.user_id),
  );
  const paid = (id: string) => ["active", "grace"].includes(mem.get(id)?.state ?? "none");
  const quiet = (id: string) =>
    ["at_risk_7d", "at_risk_14d"].includes(risk.get(id) ?? "");
  const weekAgoIso = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const isNew = (p: P) => p.created_at >= weekAgoIso;
  const inGroup = (p: P, g: string) =>
    g === "members"
      ? paid(p.user_id)
      : g === "paying"
        ? paid(p.user_id) && kinds.get(p.user_id) === "paying"
        : g === "comp"
          ? paid(p.user_id) && kinds.get(p.user_id) === "complimentary"
          : g === "free"
            ? !paid(p.user_id)
            : g === "quiet"
              ? quiet(p.user_id)
              : g === "new"
                ? isNew(p)
                : g === "incomplete"
                  ? !p.onboarding_complete
                  : true;
  const lc = term.toLowerCase();
  const base = everyone.rows.filter(
    (p) =>
      (!tagged || tagged.has(p.user_id)) &&
      (!lc ||
        [p.email, p.first_name, p.last_name, p.phone, `${p.first_name} ${p.last_name}`]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(lc))),
  );
  const counts = Object.fromEntries(
    FILTERS.map(([k]) => [k, base.filter((p) => inGroup(p, k)).length]),
  ) as Record<string, number>;
  const cmp = (a: string | null, b: string | null, nullsFirst: boolean) =>
    a === b
      ? 0
      : a == null
        ? nullsFirst
          ? -1
          : 1
        : b == null
          ? nullsFirst
            ? 1
            : -1
          : a < b
            ? -1
            : 1;
  const matched = base
    .filter((p) => inGroup(p, filter))
    .sort((a, b) =>
      sort === "name"
        ? `${a.first_name ?? ""} ${a.last_name ?? ""}`.localeCompare(
            `${b.first_name ?? ""} ${b.last_name ?? ""}`,
          )
        : sort === "active"
          ? -cmp(a.last_active_at, b.last_active_at, true)
          : sort === "inactive"
            ? cmp(a.last_active_at, b.last_active_at, true)
            : sort === "oldest"
              ? cmp(a.created_at, b.created_at, false)
              : -cmp(a.created_at, b.created_at, false),
    );
  const rows = matched.slice(0, 100);
  const ids = rows.map((r) => r.user_id);

  const tagOf = new Map<string, string[]>();
  if (tagsOk && ids.length) {
    const { data: tm } = await db
      .from("member_tag_map")
      .select("user_id,tag_id")
      .in("user_id", ids);
    const nameById = new Map(allTags.map((t) => [t.id, t.name]));
    for (const row of (tm ?? []) as { user_id: string; tag_id: string }[])
      tagOf.set(row.user_id, [
        ...(tagOf.get(row.user_id) ?? []),
        nameById.get(row.tag_id) ?? "",
      ]);
  }

  // Current training, its progress, and lessons finished on each of the last 7 days.
  const [enrolRows, doneRows, lessonRows] = ids.length
    ? await Promise.all([
        readAll<{
          user_id: string;
          program_id: string;
          started_at: string | null;
          programs: { title: string } | null;
        }>((a, b) =>
          db
            .from("program_enrollments")
            .select("user_id,program_id,started_at,programs(title)")
            .in("user_id", ids)
            .range(a, b),
        ),
        readAll<{ user_id: string; lesson_id: string; completed_at: string }>((a, b) =>
          db
            .from("lesson_progress")
            .select("user_id,lesson_id,completed_at")
            .in("user_id", ids)
            .not("completed_at", "is", null)
            .range(a, b),
        ),
        readAll<{ id: string; program_sections: { program_id: string } | null }>((a, b) =>
          db
            .from("lessons")
            .select("id,program_sections(program_id)")
            .eq("published", true)
            .range(a, b),
        ),
      ])
    : [{ rows: [] }, { rows: [] }, { rows: [] }];
  const programOfLesson = new Map(
    lessonRows.rows.map((l) => [l.id, l.program_sections?.program_id ?? ""]),
  );
  const lessonsIn = new Map<string, number>();
  for (const pid of programOfLesson.values())
    lessonsIn.set(pid, (lessonsIn.get(pid) ?? 0) + 1);
  const currentOf = new Map<string, { id: string; title: string; at: string }>();
  for (const e of enrolRows.rows) {
    const prev = currentOf.get(e.user_id);
    const at = e.started_at ?? "";
    if (!prev || at > prev.at)
      currentOf.set(e.user_id, { id: e.program_id, title: e.programs?.title ?? "", at });
  }
  const todayKey = dayKey(new Date());
  const days = Array.from({ length: 7 }, (_, i) => addDays(todayKey, i - 6));
  const doneIn = new Map<string, Set<string>>();
  const perDay = new Map<string, number[]>();
  for (const d of doneRows.rows) {
    const pid = programOfLesson.get(d.lesson_id) ?? "";
    const key = `${d.user_id}|${pid}`;
    if (!doneIn.has(key)) doneIn.set(key, new Set());
    doneIn.get(key)!.add(d.lesson_id);
    const i = days.indexOf(dayKey(new Date(d.completed_at)));
    if (i >= 0) {
      const arr = perDay.get(d.user_id) ?? [0, 0, 0, 0, 0, 0, 0];
      arr[i] += 1;
      perDay.set(d.user_id, arr);
    }
  }
  const training = (id: string) => {
    const c = currentOf.get(id);
    if (!c) return null;
    const total = lessonsIn.get(c.id) ?? 0;
    const doneN = doneIn.get(`${id}|${c.id}`)?.size ?? 0;
    return {
      title: c.title,
      pct: total ? Math.min(100, Math.round((doneN / total) * 100)) : 0,
    };
  };

  const ago = (iso: string | null) => {
    if (!iso) return "Never";
    const d = Math.max(
      0,
      Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000),
    );
    return d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`;
  };
  const href = (extra: Record<string, string>) =>
    `/admin/users?${new URLSearchParams({ ...(term ? { q: term } : {}), ...(filter !== "all" ? { f: filter } : {}), ...(tag ? { tag } : {}), ...(sort !== "newest" ? { s: sort } : {}), ...extra })}`;
  const joined = (iso: string) =>
    new Date(iso).toLocaleDateString("en-CA", {
      timeZone: "America/Vancouver",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const AV = ["#5B4BD6", "#D9578A", "#2F8A4E", "#2E7FC0", "#C79A3B", "#D9772A"];
  const avColor = (id: string) =>
    AV[[...id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AV.length];

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
            People
          </p>
          <h1 className="font-display text-[26px] leading-tight text-brand">Members</h1>
          <p className="text-sm text-muted">
            Everyone with an app account. Pick a group, then tap a person for the full
            picture.
          </p>
        </div>
        {isOps ? (
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/admin/users/export"
              download
              className="inline-flex min-h-10 items-center px-2 text-sm font-bold text-brand underline"
            >
              Download CSV
            </a>
            <Link
              href="/admin/users?view=import"
              className="inline-flex min-h-10 items-center rounded-button border border-[#dfe3ec] bg-white px-4 text-sm font-bold text-brand"
            >
              Import
            </Link>
            <Link
              href="/admin/users?view=add"
              className="inline-flex min-h-10 items-center rounded-button bg-brand px-4 text-sm font-bold text-on-brand"
            >
              + Add member
            </Link>
          </div>
        ) : null}
      </div>
      {isOps && view === "add" ? (
        <Panel title="Add a member">
          {error ? <Flash bad>{errors[error] ?? "Something went wrong."}</Flash> : null}
          <form action={addMember} className="grid gap-3 md:grid-cols-2">
            <label className="text-xs font-bold text-brand">
              First name
              <input name="first_name" required className={aInput} autoComplete="off" />
            </label>
            <label className="text-xs font-bold text-brand">
              Last name
              <input name="last_name" required className={aInput} autoComplete="off" />
            </label>
            <label className="text-xs font-bold text-brand">
              Email
              <input
                name="email"
                type="email"
                required
                className={aInput}
                autoComplete="off"
              />
            </label>
            <label className="text-xs font-bold text-brand">
              Phone number
              <input
                name="phone"
                type="tel"
                required
                className={aInput}
                autoComplete="off"
              />
            </label>
            <label className="text-xs font-bold text-brand md:col-span-2">
              Give access to a training (optional)
              <select name="program_id" className={aInput}>
                <option value="">No training, just create the account</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-brand md:col-span-2">
              What to give with it
              <select name="scope" className={aInput} defaultValue="training">
                <option value="training">
                  This training only (for example a one-off purchase)
                </option>
                <option value="membership">
                  CK Membership: all member trainings (studio clients)
                </option>
              </select>
            </label>
            <label className="flex items-start gap-3 text-sm md:col-span-2">
              <input
                name="notify"
                type="checkbox"
                className="mt-0.5 size-5 accent-brand"
              />
              <span>
                <b className="block text-brand">
                  Email a link so they can set a password
                </b>
                <span className="text-xs text-muted">
                  Needs email sending (Resend) connected. Otherwise they sign in with
                  Forgot password.
                </span>
              </span>
            </label>
            <div className="flex gap-2 md:col-span-2">
              <ABtn variant="primary">Add member</ABtn>
              <Link
                href="/admin/users"
                className="inline-flex min-h-10 items-center px-3 text-sm font-bold text-brand underline"
              >
                Cancel
              </Link>
            </div>
          </form>
        </Panel>
      ) : null}
      {isOps && view === "import" ? (
        <Panel title="Import members from a CSV">
          <MemberImport programs={programs} />
        </Panel>
      ) : null}
      <nav
        aria-label="Groups"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8"
      >
        {FILTERS.map(([k, l, color]) => {
          const on = filter === k;
          return (
            <Link
              key={k}
              href={href({ f: k })}
              aria-current={on ? "page" : undefined}
              className={`rounded-2xl p-3 ring-1 transition ${on ? "text-white shadow-[0_6px_18px_rgba(20,27,54,0.18)] ring-transparent" : "bg-white ring-[#eef0f5] hover:ring-line"}`}
              style={on ? { background: color } : undefined}
            >
              <span
                className="block font-display text-2xl leading-none"
                style={on ? undefined : { color }}
              >
                {counts[k] ?? 0}
              </span>
              <span className={`mt-1 block text-xs font-bold ${on ? "" : "text-muted"}`}>
                {l}
              </span>
            </Link>
          );
        })}
      </nav>
      {filter === "incomplete" && (counts.incomplete ?? 0) > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#fff7ec] p-4 text-sm text-[#7a4a12]">
          <span>
            Remind them to finish: a ready-made &ldquo;Finish your setup&rdquo; email,
            sent only to the ones who confirmed their email (you can resend the
            confirmation to the rest from the same page).
          </span>
          <Link
            href="/admin/emails/new?setup=not_done"
            className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-xs font-bold text-white"
          >
            Email these people
          </Link>
        </div>
      ) : null}
      <form className="flex flex-wrap items-center gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search by name, email or phone"
          aria-label="Search members"
          className={`${aInput} min-w-56 flex-1`}
        />
        {filter !== "all" ? <input type="hidden" name="f" value={filter} /> : null}
        {tag ? <input type="hidden" name="tag" value={tag} /> : null}
        <label className="flex items-center gap-2 text-xs font-bold text-muted">
          Sort
          <AutoSubmitSelect
            name="s"
            defaultValue={sort}
            className={`${aInput} !mt-0 w-auto`}
          >
            {SORTS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <ABtn variant="primary">Search</ABtn>
        {term || tag ? (
          <Link href="/admin/users" className="text-sm font-bold text-brand underline">
            Clear
          </Link>
        ) : null}
      </form>
      {bulk ? (
        <Flash
          bad={["none", "notag", "toomany", "confirm", "toomany_delete"].includes(bulk)}
        >
          {bulk === "none"
            ? "Tick at least one member first."
            : bulk === "confirm"
              ? "Nothing was deleted. Type DELETE (in capitals) in the box to confirm."
              : bulk === "toomany_delete"
                ? "Delete works on up to 100 accounts at a time. Untick some and try again."
                : bulk === "deleted"
                  ? `Deleted ${n} account${n === "1" ? "" : "s"}.${skipped && skipped !== "0" ? ` Skipped ${skipped} (staff, your own or the App Review login).` : ""}${failed && failed !== "0" ? ` ${failed} could not be deleted (for example an active Stripe subscription that would not cancel); try them one by one.` : ""}`
                  : bulk === "notag"
                    ? "Choose a tag or type a new one."
                    : bulk === "toomany"
                      ? "Give access works on up to 100 people at a time. Untick some, or use Import CSV with a training for bigger groups."
                      : bulk === "access"
                        ? `Access given to ${n} members.`
                        : bulk === "remove"
                          ? `Tag removed from ${n} members.`
                          : `Tag added to ${n} members.`}
        </Flash>
      ) : null}
      {tagsOk && allTags.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-muted">Tags:</span>
          {allTags.map((t) => (
            <Link
              key={t.id}
              href={
                tag === t.id ? href({}).replace(/&?tag=[^&]*/, "") : href({ tag: t.id })
              }
              aria-current={tag === t.id ? "page" : undefined}
              className={chipCls(tag === t.id)}
            >
              {t.name}
            </Link>
          ))}
        </div>
      ) : null}
      {(() => {
        const bulkOn = isOps && tagsOk;
        const table = (
          <Panel>
            <Table
              head={[
                ...(bulkOn
                  ? [
                      <input
                        key="all"
                        type="checkbox"
                        data-select-all
                        aria-label="Select all members on this page"
                        className="size-4 accent-brand"
                      />,
                    ]
                  : []),
                "Person",
                "Plan",
                "Training",
                "Last 7 days",
                "Last active",
                "Joined",
              ]}
            >
              {rows.map((r) => {
                const m = mem.get(r.user_id);
                const st = risk.get(r.user_id) ?? "active";
                const tr = training(r.user_id);
                const week = perDay.get(r.user_id) ?? [0, 0, 0, 0, 0, 0, 0];
                const max = Math.max(1, ...week);
                const name = `${r.first_name ?? "(no name)"} ${r.last_name ?? ""}`.trim();
                const open = panelId === r.user_id;
                return (
                  <tr key={r.user_id} className={open ? "bg-page" : "hover:bg-[#f7f8fb]"}>
                    {bulkOn ? (
                      <td className={td}>
                        <input
                          type="checkbox"
                          name="ids"
                          value={r.user_id}
                          aria-label={`Select ${name}`}
                          className="size-4 accent-brand"
                        />
                      </td>
                    ) : null}
                    <td className={td}>
                      <Link
                        href={href({ p: r.user_id })}
                        scroll={false}
                        className="flex items-center gap-3"
                      >
                        <span
                          className="grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold text-white"
                          style={{ background: avColor(r.user_id) }}
                          aria-hidden="true"
                        >
                          {(
                            (r.first_name ?? "?").charAt(0) +
                            (r.last_name ?? "").charAt(0)
                          ).toUpperCase()}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-bold text-brand">{name}</span>
                          <span className="block max-w-56 truncate text-xs text-muted">
                            {r.email}
                          </span>
                          {(tagOf.get(r.user_id) ?? []).length ? (
                            <span className="mt-1 flex flex-wrap gap-1">
                              {(tagOf.get(r.user_id) ?? []).map((t) => (
                                <span
                                  key={t}
                                  className="rounded-full bg-page px-2 py-0.5 text-[10px] font-bold text-brand"
                                >
                                  {t}
                                </span>
                              ))}
                            </span>
                          ) : null}
                        </span>
                      </Link>
                    </td>
                    <td className={td}>
                      <div className="flex flex-col items-start gap-1">
                        {staff.has(r.user_id) ? (
                          <Status tone="mute">Staff</Status>
                        ) : m && m.state === "active" ? (
                          <Status tone="ok">
                            {m.entitlement === "ck_premium" ? "Premium" : "Member"}
                            {kinds.get(r.user_id) === "paying"
                              ? " · Paying"
                              : kinds.get(r.user_id) === "complimentary"
                                ? " · Complimentary"
                                : " · Test"}
                          </Status>
                        ) : m && m.state === "grace" ? (
                          <Status tone="warn">Billing problem</Status>
                        ) : (
                          <Status tone="mute">Free</Status>
                        )}
                        {!r.onboarding_complete ? (
                          <span className="text-[11px] font-bold text-[#D9772A]">
                            Setup not finished
                          </span>
                        ) : st !== "active" ? (
                          <span
                            className={`text-[11px] font-bold ${st === "at_risk_14d" ? "text-[#B3261E]" : "text-[#D9578A]"}`}
                          >
                            {st.replace("at_risk_", "Quiet ")}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className={td}>
                      {tr ? (
                        <div className="min-w-40">
                          <span className="block max-w-56 truncate text-sm">
                            {tr.title}
                          </span>
                          <span className="mt-1 flex items-center gap-2">
                            <span className="h-2 w-24 overflow-hidden rounded-full bg-[#eceef4]">
                              <span
                                className="block h-full rounded-full bg-accent"
                                style={{ width: `${tr.pct}%` }}
                              />
                            </span>
                            <span className="text-xs text-muted">{tr.pct}%</span>
                          </span>
                        </div>
                      ) : (
                        <span className="text-sm text-muted">Not started</span>
                      )}
                    </td>
                    <td className={td}>
                      <span
                        className="flex h-7 items-end gap-[3px]"
                        role="img"
                        aria-label={`${week.reduce((x, y) => x + y, 0)} lessons finished in the last 7 days`}
                      >
                        {week.map((v, i) => (
                          <span
                            key={i}
                            className="w-2 rounded-sm"
                            style={{
                              height: v ? `${30 + (v / max) * 70}%` : "3px",
                              background: v ? "#2F8A4E" : "#e3e6ee",
                            }}
                          />
                        ))}
                      </span>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>{ago(r.last_active_at)}</td>
                    <td className={`${td} whitespace-nowrap text-muted`}>
                      {joined(r.created_at)}
                    </td>
                  </tr>
                );
              })}
            </Table>
            {rows.length === 0 ? (
              <p className="py-3 text-sm text-muted">No one matches.</p>
            ) : null}
            {matched.length > 100 ? (
              <p className="pt-2 text-xs text-muted">
                Showing 100 of {matched.length} (
                {SORTS.find(([k]) => k === sort)?.[1].toLowerCase()}). Use search, a group
                or a tag to narrow the list.
              </p>
            ) : null}
          </Panel>
        );
        return bulkOn ? (
          <UsersBulk
            back={href({})}
            tags={allTags}
            programs={bulkPrograms}
            tagAction={bulkTag}
            accessAction={bulkGiveAccess}
            deleteAction={bulkDeleteAccounts}
          >
            {table}
          </UsersBulk>
        ) : (
          table
        );
      })()}
      <p className="text-xs text-muted">
        Tap a person for a quick view. Opening someone&apos;s records is logged.
      </p>
      {panelId ? (
        <SidePanel closeHref={href({})}>
          {sent ? <Flash>Message sent. They see it in their notifications.</Flash> : null}
          <MemberPanel ctx={ctx} id={panelId} />
        </SidePanel>
      ) : null}
    </>
  );
}
