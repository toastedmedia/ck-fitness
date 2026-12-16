import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ACTIVITY_KINDS,
  BOOKING_TZ,
  CRM_SOURCES,
  CRM_STAGES,
  addDays,
  dayKey,
  leadEmailable,
  sourceLabel,
  timeLabel,
  zonedTime,
} from "@ck/core";
import { ABtn, Flash, Status, aInput } from "@/components/admin/ui";
import { LineIcon } from "@/components/admin/StatCard";
import { AutoSubmitSelect } from "@/components/admin/AutoSubmit";
import { BookPanel, type BookDay } from "@/components/admin/BookPanel";
import { requireStaff } from "@/lib/admin";
import { freeSlots, whenText } from "@/lib/bookings";
import { CRM_ROLES, contactName, type ContactRow } from "@/lib/leads";
import {
  addActivity,
  addContactTag,
  becomeClient,
  addTask,
  changeStage,
  deleteActivity,
  deleteContact,
  removeContactTag,
  setEmailPermission,
  stopAutomationRun,
  toggleTask,
  updateContact,
} from "./actions";

const TZ = BOOKING_TZ;
const stamp = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: TZ,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
  });
const KIND_LABEL: Record<string, string> = {
  ...Object.fromEntries(ACTIVITY_KINDS.map((k) => [k.key, k.label])),
  stage: "Stage",
  booking: "Booking",
  edit: "Edited",
  sent: "Email sent",
};
const digits = (p: string | null) => (p ?? "").replace(/\D/g, "");
const BOOK_DAYS = 28;

/** Dot colour of each kind of activity on the timeline. */
const KIND_COLOR: Record<string, string> = {
  note: "#8a90a6",
  call: "#2F8A4E",
  whatsapp: "#25A35A",
  email: "#2E7FC0",
  meeting: "#5B4BD6",
  stage: "#C79A3B",
  booking: "#D9578A",
  edit: "#8a90a6",
  sent: "#2E7FC0",
};
const TAG_COLORS = ["#5B4BD6", "#2E7FC0", "#D9578A", "#2F8A4E", "#C79A3B", "#D9772A"];
const tagColor = (s: string) => {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLORS[h % TAG_COLORS.length];
};
const ICON = {
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  note: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
  check: "M4 12.5l5 5L20 6.5",
  tag: "M3 12V4h8l10 10-8 8zM7.5 7.5h.01",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  user: "M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-4 4-6 8-6s7 2 8 6",
  phone:
    "M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z",
  chat: "M4 5h16v11H8l-4 4z",
};
/** A white card with a coloured icon beside its title (design C). */
function Card({
  title,
  icon,
  color,
  right,
  id,
  className = "",
  children,
}: {
  title: string;
  icon: string;
  color: string;
  right?: React.ReactNode;
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className={`rounded-2xl bg-white p-5 shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5] ${className}`}
    >
      <header className="mb-3 flex items-center gap-3">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-xl text-white"
          style={{ background: color }}
          aria-hidden="true"
        >
          <LineIcon d={icon} className="size-[18px]" />
        </span>
        <h2 className="min-w-0 flex-1 font-display text-base text-brand">{title}</h2>
        {right}
      </header>
      {children}
    </section>
  );
}

export interface LeadDetailFlags {
  saved?: string;
  error?: string;
  booked?: string;
  book_error?: string;
  client?: string;
}

/**
 * One lead: everything about them and every action, used by the popup on the Leads board and by the
 * full page /admin/leads/[id]. `base` is where every form returns (so the popup stays open); `close` is
 * the board address without this lead.
 */
export async function LeadDetail({
  id,
  base,
  close,
  sp,
  inModal = false,
}: {
  id: string;
  base: string;
  close: string;
  sp: LeadDetailFlags;
  inModal?: boolean;
}) {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { db, roles } = await requireStaff([...CRM_ROLES]);
  const canConvert = roles.some((r) => r === "owner" || r === "admin");
  const { data } = await db.from("crm_contacts").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const c = data as ContactRow;
  const now = new Date();
  const [acts, tasks, books, myTags, allTags, runs, slots, cal, progs] =
    await Promise.all([
      db
        .from("crm_activities")
        .select("id, kind, body, created_at, created_by")
        .eq("contact_id", id)
        .order("created_at", { ascending: false })
        .limit(200),
      db
        .from("crm_tasks")
        .select("*")
        .eq("contact_id", id)
        .order("done_at", { nullsFirst: true })
        .order("due_at"),
      db
        .from("bookings")
        .select("*")
        .eq("contact_id", id)
        .order("starts_at", { ascending: false }),
      db.from("crm_contact_tags").select("tag_id").eq("contact_id", id),
      db.from("member_tags").select("id, name").order("name"),
      db
        .from("crm_automation_runs")
        .select(
          "automation_id, step, status, stop_reason, next_at, crm_automations(name)",
        )
        .eq("contact_id", id),
      freeSlots(db, now),
      db
        .from("bookings")
        .select("starts_at, first_name, last_name, contact_id")
        .eq("status", "booked")
        .gte("starts_at", new Date(now.getTime() - 3600000).toISOString())
        .lte(
          "starts_at",
          new Date(now.getTime() + (BOOK_DAYS + 1) * 86400000).toISOString(),
        )
        .order("starts_at"),
      db.from("programs").select("id, title").eq("published", true).order("title"),
    ]);
  const programList = (progs.data ?? []) as { id: string; title: string }[];
  const tagList = (allTags.data ?? []) as { id: string; name: string }[];
  const mine = new Set(
    ((myTags.data ?? []) as { tag_id: string }[]).map((t) => t.tag_id),
  );
  const staffIds = [
    ...new Set(
      ((acts.data ?? []) as { created_by: string | null }[])
        .map((a) => a.created_by)
        .filter(Boolean),
    ),
  ] as string[];
  const { data: staffNames } = staffIds.length
    ? await db.from("profiles").select("user_id, first_name").in("user_id", staffIds)
    : { data: [] };
  const who = new Map(
    ((staffNames ?? []) as { user_id: string; first_name: string | null }[]).map((p) => [
      p.user_id,
      p.first_name ?? "Team",
    ]),
  );
  const name = contactName(c);
  const field = `${aInput} mt-1 font-normal`;
  const keep = <input type="hidden" name="back" value={base} />;

  // The booking calendar: every day for 4 weeks with free times, what is already booked and blocked time.
  const today = dayKey(now, TZ);
  const freeByDay = new Map(slots.days.map((d) => [d.day, d.slots]));
  const calRows = (cal.data ?? []) as {
    starts_at: string;
    first_name: string;
    last_name: string;
    contact_id: string | null;
  }[];
  const blocks = [...slots.blocks, ...slots.outside] as {
    starts_at: string;
    ends_at: string;
    reason?: string;
  }[];
  const days: BookDay[] = Array.from({ length: BOOK_DAYS }, (_, i) => {
    const day = addDays(today, i);
    const dayStart = zonedTime(day, "00:00", TZ).getTime();
    const dayEnd = zonedTime(addDays(day, 1), "00:00", TZ).getTime();
    return {
      day,
      free: (freeByDay.get(day) ?? []).map((s) => ({
        time: hhmm(s.start),
        label: timeLabel(s.start, TZ),
      })),
      booked: calRows
        .filter((b) => dayKey(new Date(b.starts_at), TZ) === day)
        .map((b) => ({
          label: timeLabel(b.starts_at, TZ),
          name:
            b.contact_id === id
              ? `${[b.first_name, b.last_name].filter(Boolean).join(" ")} (this lead)`
              : [b.first_name, b.last_name].filter(Boolean).join(" ") || "Booked",
        })),
      blocked: blocks
        .filter(
          (b) =>
            new Date(b.starts_at).getTime() < dayEnd &&
            new Date(b.ends_at).getTime() > dayStart,
        )
        .map((b) => ({
          label: `${timeLabel(b.starts_at, TZ)} to ${timeLabel(b.ends_at, TZ)}`,
          reason: b.reason || "Busy",
        })),
    };
  });
  const upcomingMine = ((books.data ?? []) as { starts_at: string; status: string }[])
    .filter((b) => b.status === "booked" && new Date(b.starts_at) > now)
    .map((b) => whenText(b.starts_at));

  type Run = {
    automation_id: string;
    step: number;
    status: string;
    stop_reason: string | null;
    next_at: string | null;
    crm_automations: { name: string } | null;
  };
  const runList = (runs.data ?? []) as unknown as Run[];
  const actList = (acts.data ?? []) as {
    id: string;
    kind: string;
    body: string;
    created_at: string;
    created_by: string | null;
  }[];
  const taskList = (tasks.data ?? []) as {
    id: string;
    title: string;
    due_at: string | null;
    done_at: string | null;
  }[];
  const bookList = (books.data ?? []) as {
    id: string;
    starts_at: string;
    status: string;
    goal: string;
  }[];
  const openTasks = taskList.filter((t) => !t.done_at);
  const overdue = openTasks.filter(
    (t) => t.due_at && new Date(t.due_at).getTime() < now.getTime(),
  ).length;
  const canEmail = Boolean(c.email) && leadEmailable(c);
  const stageInfo = CRM_STAGES.find((s) => s.key === c.stage);
  const lastTouch = actList[0]?.created_at ?? null;

  return (
    <>
      {inModal ? null : (
        <Link href="/admin/leads" className="text-sm font-bold text-brand underline">
          ← All leads
        </Link>
      )}
      <section className="overflow-hidden rounded-2xl bg-brand text-white shadow-[0_8px_30px_rgba(20,27,54,0.18)]">
        <div className="flex flex-wrap items-center gap-4 p-5">
          <div
            className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent font-display text-xl text-on-accent"
            aria-hidden="true"
          >
            {name
              .split(/\s+/)
              .map((w) => w.charAt(0))
              .join("")
              .slice(0, 2)
              .toUpperCase() || "?"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/60">
              Lead
            </p>
            <h1 id="lead-title" className="font-display text-[26px] leading-tight">
              {name}
            </h1>
            <p className="mt-0.5 text-sm text-white/75">
              {sourceLabel(c.source)} · added {stamp(c.created_at)}
              {Object.keys(c.utm ?? {}).length
                ? ` · ${Object.entries(c.utm)
                    .filter(([k]) => k.startsWith("utm_"))
                    .map(([, v]) => v)
                    .join(" / ")}`
                : ""}
              {c.email_consent_at ? " · said yes to emails" : ""}
            </p>
            <p className="truncate text-sm text-white/75">
              {[c.email, c.phone].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <ol
          className="grid grid-cols-3 gap-px bg-white/10 sm:grid-cols-6"
          aria-label="Stage"
        >
          {CRM_STAGES.map((st, i) => {
            const at = CRM_STAGES.findIndex((x) => x.key === c.stage);
            const on = st.key === c.stage;
            const past = c.stage !== "lost" && st.key !== "lost" && i < at;
            return (
              <li
                key={st.key}
                aria-current={on ? "step" : undefined}
                className={`px-3 py-2.5 text-center text-[11px] font-bold ${on ? "bg-accent text-on-accent" : past ? "bg-white/15 text-white" : "bg-brand text-white/50"}`}
              >
                {past ? "✓ " : ""}
                {st.label}
              </li>
            );
          })}
        </ol>
      </section>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.booked ? <Flash>Consultation booked.</Flash> : null}
      {sp.client ? (
        <Flash>
          {sp.client === "new"
            ? "Done: she is a client now. Her app account was created; everything is in the timeline below."
            : "Done: she is a client now, linked to her app account. Everything is in the timeline below."}
        </Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>
          {sp.error === "email"
            ? "That email address does not look right."
            : sp.error === "duplicate"
              ? "Another contact already has this email."
              : sp.error === "confirm"
                ? "Type DELETE in capitals to delete."
                : sp.error === "client_email"
                  ? "Add her email address first: the app account needs one."
                  : sp.error === "client"
                    ? "Could not create the account or give access. Nothing was moved to Client. Try again."
                    : "Could not save. Try again."}
        </Flash>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {c.phone ? (
          <>
            <a
              href={`tel:${c.phone}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-on-brand shadow-sm"
            >
              <LineIcon d={ICON.phone} className="size-4" /> Call {c.phone}
            </a>
            <a
              href={`https://wa.me/${digits(c.phone)}?text=${encodeURIComponent(`Hi ${c.first_name || "there"}, this is Chanveer from Chardikala Fitness.`)}`}
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#dfe3ec] bg-white px-4 text-sm font-bold text-brand shadow-sm"
            >
              <LineIcon d={ICON.chat} className="size-4 text-[#25A35A]" /> WhatsApp
            </a>
          </>
        ) : null}
        {c.email ? (
          <a
            href={`mailto:${c.email}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#dfe3ec] bg-white px-4 text-sm font-bold text-brand shadow-sm"
          >
            <LineIcon d={ICON.mail} className="size-4 text-[#2E7FC0]" /> Email
          </a>
        ) : null}
        <a
          href="#book-consult"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-bold text-on-accent shadow-sm hover:brightness-105"
        >
          <LineIcon d={ICON.calendar} className="size-4" /> Book a consult
        </a>
        {c.user_id ? (
          <Link
            href={`/admin/users/${c.user_id}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#dfe3ec] bg-white px-4 text-sm font-bold text-brand shadow-sm"
          >
            <LineIcon d={ICON.user} className="size-4 text-[#5B4BD6]" /> App account →
          </Link>
        ) : null}
      </div>

      {canConvert && c.stage !== "client" ? (
        <details
          id="became-client"
          className="group rounded-2xl bg-white shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-2 ring-[#2F8A4E]/40"
          open={c.stage === "consult_done" || undefined}
        >
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 p-4">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#2F8A4E] text-white"
              aria-hidden="true"
            >
              <LineIcon d={ICON.user} className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-base text-brand">
                Became a client
              </span>
              <span className="block text-xs text-muted">
                One tap: app account, CK Membership, a training, consultation done, stage
                Client.
              </span>
            </span>
            <span className="text-sm font-bold text-[#2F8A4E] group-open:hidden">
              Open
            </span>
          </summary>
          <form action={becomeClient.bind(null, id)} className="grid gap-4 px-4 pb-4">
            {keep}
            {c.user_id ? (
              <p className="rounded-xl bg-[#f0f8f2] p-3 text-sm text-brand">
                She already has an app account; it will be used.
              </p>
            ) : c.email ? (
              <p className="rounded-xl bg-[#f0f8f2] p-3 text-sm text-brand">
                An app account will be made for <b>{c.email}</b> (or linked, if she
                already signed up with it).
              </p>
            ) : (
              <label className="text-sm font-bold text-brand">
                Her email address (needed for the app account)
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="off"
                  className={field}
                />
              </label>
            )}
            {!c.user_id && (!c.first_name || !c.last_name) ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-bold text-brand">
                  First name
                  <input
                    name="first_name"
                    defaultValue={c.first_name}
                    className={field}
                  />
                </label>
                <label className="text-sm font-bold text-brand">
                  Last name
                  <input name="last_name" defaultValue={c.last_name} className={field} />
                </label>
              </div>
            ) : null}
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-bold text-brand">CK Membership</legend>
              {[
                {
                  v: "complimentary",
                  t: "Complimentary (studio client, $0)",
                  d: "All member trainings, for as long as she trains with us.",
                },
                {
                  v: "paid",
                  t: "Paid in cash or e-transfer",
                  d: "Counted as paying, with the monthly amount below.",
                },
                {
                  v: "none",
                  t: "No membership",
                  d: "Free app only (plus the training below, if you choose one).",
                },
              ].map((o, i) => (
                <label
                  key={o.v}
                  className="flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ring-[#dfe3ec] has-[:checked]:bg-[#f0f8f2] has-[:checked]:ring-[#2F8A4E]"
                >
                  <input
                    type="radio"
                    name="membership"
                    value={o.v}
                    defaultChecked={i === 0}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-sm font-bold text-brand">{o.t}</span>
                    <span className="block text-xs text-muted">{o.d}</span>
                  </span>
                </label>
              ))}
              <label className="text-sm font-bold text-brand">
                Monthly amount before GST (only for paid in cash or e-transfer)
                <input
                  name="monthly"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  defaultValue="49"
                  className={`${field} max-w-40`}
                />
              </label>
            </fieldset>
            <label className="text-sm font-bold text-brand">
              Put a training under her trainings (optional)
              <select name="program_id" defaultValue="" className={field}>
                <option value="">No, she will choose</option>
                {programList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-bold text-brand">
              Note for the timeline (optional)
              <input
                name="note"
                maxLength={2000}
                placeholder="For example: trains Tuesdays and Thursdays"
                className={field}
              />
            </label>
            <label className="flex items-start gap-2 text-sm text-brand">
              <input type="checkbox" name="notify" defaultChecked className="mt-1" />
              <span>
                Email her now: a set-password link for a new account, or the membership
                welcome if she already has one.
              </span>
            </label>
            <div>
              <button
                type="submit"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#2F8A4E] px-5 text-sm font-bold text-white shadow-sm hover:brightness-110"
              >
                Make her a client
              </button>
            </div>
          </form>
        </details>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: "Last contact",
            value: lastTouch ? stamp(lastTouch) : "Never",
            color: "#2F8A4E",
            icon: ICON.note,
          },
          {
            label: "Follow-ups open",
            value: overdue
              ? `${openTasks.length} (${overdue} late)`
              : String(openTasks.length),
            color: overdue ? "#D9578A" : "#C79A3B",
            icon: ICON.check,
          },
          {
            label: "Consultations",
            value: upcomingMine.length
              ? `${bookList.length} · next ${upcomingMine[upcomingMine.length - 1]}`
              : String(bookList.length),
            color: "#5B4BD6",
            icon: ICON.calendar,
          },
          {
            label: "Marketing emails",
            value: !c.email
              ? "No email"
              : canEmail
                ? "Allowed"
                : c.unsubscribed_at
                  ? "Unsubscribed"
                  : "No permission",
            color: canEmail ? "#2E7FC0" : "#8a90a6",
            icon: ICON.mail,
          },
        ].map((s) => (
          <div
            key={s.label}
            className="flex min-w-0 items-center gap-3 rounded-2xl bg-white p-3 shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5]"
          >
            <span
              className="grid size-9 shrink-0 place-items-center rounded-xl text-white"
              style={{ background: s.color }}
              aria-hidden="true"
            >
              <LineIcon d={s.icon} className="size-[18px]" />
            </span>
            <span className="min-w-0">
              <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">
                {s.label}
              </dt>
              <dd className="truncate text-sm font-bold text-brand">{s.value}</dd>
            </span>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-4 [&>*]:min-w-0">
          <Card
            title="Stage"
            icon={ICON.flag}
            color="#C79A3B"
            right={
              stageInfo ? (
                <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-on-accent">
                  {stageInfo.label}
                </span>
              ) : null
            }
          >
            <form action={changeStage.bind(null, id)} className="flex flex-wrap gap-2">
              {keep}
              <label className="sr-only" htmlFor="stage">
                Stage
              </label>
              <AutoSubmitSelect
                id="stage"
                name="stage"
                defaultValue={c.stage}
                className={`${aInput} max-w-xs`}
              >
                {CRM_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </AutoSubmitSelect>
              <noscript>
                <ABtn>Save</ABtn>
              </noscript>
            </form>
            <p className="mt-2 text-xs text-muted">Changes save as soon as you pick.</p>
          </Card>

          <Card title="Notes and activity" icon={ICON.note} color="#2F8A4E">
            <form
              action={addActivity.bind(null, id)}
              className="grid gap-2 rounded-xl bg-[#f7f8fb] p-3"
            >
              {keep}
              <div
                className="flex flex-wrap gap-1.5"
                role="radiogroup"
                aria-label="What happened"
              >
                {ACTIVITY_KINDS.map((k, i) => (
                  <label
                    key={k.key}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-brand ring-1 ring-[#dfe3ec] has-[:checked]:bg-brand has-[:checked]:text-on-brand has-[:checked]:ring-brand"
                  >
                    <input
                      type="radio"
                      name="kind"
                      value={k.key}
                      defaultChecked={i === 0}
                      className="sr-only"
                    />
                    <span
                      className="size-2 rounded-full"
                      style={{ background: KIND_COLOR[k.key] ?? "#8a90a6" }}
                      aria-hidden="true"
                    />
                    {k.label}
                  </label>
                ))}
              </div>
              <label className="sr-only" htmlFor="body">
                Note
              </label>
              <textarea
                id="body"
                name="body"
                rows={3}
                required
                maxLength={4000}
                placeholder="What was said, what's next…"
                className={`${aInput} py-2`}
              />
              <div>
                <ABtn variant="primary">Save note</ABtn>
              </div>
            </form>
            <ol className="mt-4 grid max-h-96 overflow-y-auto pr-1">
              {actList.map((a, i) => (
                <li key={a.id} className="relative flex gap-3 pb-4 last:pb-0">
                  {i < actList.length - 1 ? (
                    <span
                      className="absolute top-4 bottom-0 left-[5px] w-0.5 bg-[#eef0f5]"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span
                    className="relative mt-1 size-3 shrink-0 rounded-full ring-2 ring-white"
                    style={{ background: KIND_COLOR[a.kind] ?? "#8a90a6" }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                      <b className="text-brand">{KIND_LABEL[a.kind] ?? a.kind}</b>
                      <span>{stamp(a.created_at)}</span>
                      {a.created_by ? (
                        <span>· {who.get(a.created_by) ?? "Team"}</span>
                      ) : null}
                      {["note", "call", "whatsapp", "email", "meeting"].includes(
                        a.kind,
                      ) ? (
                        <form
                          action={deleteActivity.bind(null, id, a.id)}
                          className="ml-auto"
                        >
                          {keep}
                          <button className="text-[11px] text-muted underline hover:text-danger">
                            Delete
                          </button>
                        </form>
                      ) : null}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words">{a.body}</p>
                  </div>
                </li>
              ))}
              {!actList.length ? (
                <li className="text-xs text-muted">Nothing yet.</li>
              ) : null}
            </ol>
          </Card>

          <Card
            title="Follow-ups"
            icon={ICON.check}
            color={overdue ? "#D9578A" : "#C79A3B"}
            right={
              openTasks.length ? (
                <span className="rounded-full bg-page px-2 py-0.5 text-xs font-bold text-muted">
                  {openTasks.length} open
                </span>
              ) : null
            }
          >
            <ul className="grid gap-1.5">
              {taskList.map((t) => {
                const late =
                  !t.done_at && t.due_at && new Date(t.due_at).getTime() < Date.now();
                return (
                  <li
                    key={t.id}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2 ${late ? "bg-[#fdf0f4]" : "bg-[#f7f8fb]"}`}
                  >
                    <form action={toggleTask.bind(null, id, t.id, !t.done_at)}>
                      {keep}
                      <button
                        aria-label={
                          t.done_at
                            ? `Mark "${t.title}" not done`
                            : `Mark "${t.title}" done`
                        }
                        className={`grid h-7 w-7 place-items-center rounded-lg border-2 text-sm font-bold ${t.done_at ? "border-success bg-success text-white" : "border-[#cfd4e0] bg-white"}`}
                      >
                        {t.done_at ? "✓" : ""}
                      </button>
                    </form>
                    <span
                      className={`min-w-0 flex-1 text-sm ${t.done_at ? "text-muted line-through" : "font-semibold text-brand"}`}
                    >
                      {t.title}
                    </span>
                    {t.due_at ? (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${late ? "bg-[#D9578A] text-white" : "bg-white text-muted ring-1 ring-[#e6e9f0]"}`}
                      >
                        {late ? "Late · " : ""}
                        {new Date(t.due_at).toLocaleDateString("en-CA", {
                          timeZone: TZ,
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    ) : null}
                  </li>
                );
              })}
              {!taskList.length ? (
                <li className="text-xs text-muted">Nothing to follow up.</li>
              ) : null}
            </ul>
            <form
              action={addTask.bind(null, id)}
              className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]"
            >
              {keep}
              <label className="sr-only" htmlFor="task">
                Follow-up
              </label>
              <input
                id="task"
                name="title"
                required
                maxLength={200}
                placeholder="e.g. Send the challenge link"
                className={aInput}
              />
              <label className="sr-only" htmlFor="due">
                Due
              </label>
              <input id="due" name="due" type="date" className={aInput} />
              <ABtn variant="primary">Add</ABtn>
            </form>
          </Card>

          <Card title="Tags" icon={ICON.tag} color="#5B4BD6">
            <div className="flex flex-wrap gap-1.5">
              {tagList
                .filter((t) => mine.has(t.id))
                .map((t) => (
                  <form key={t.id} action={removeContactTag.bind(null, id, t.id)}>
                    {keep}
                    <button
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-white shadow-sm hover:brightness-110"
                      style={{ background: tagColor(t.name) }}
                      aria-label={`Remove tag ${t.name}`}
                    >
                      {t.name} <span aria-hidden="true">×</span>
                    </button>
                  </form>
                ))}
              {!mine.size ? (
                <span className="text-xs text-muted">No tags yet.</span>
              ) : null}
            </div>
            <form action={addContactTag.bind(null, id)} className="mt-3 flex gap-2">
              {keep}
              <label className="sr-only" htmlFor="tag">
                Add a tag
              </label>
              <input
                id="tag"
                name="tag"
                list="tag-options"
                maxLength={30}
                required
                placeholder="Pick a tag or type a new one"
                className={aInput}
              />
              <datalist id="tag-options">
                {tagList
                  .filter((t) => !mine.has(t.id))
                  .map((t) => (
                    <option key={t.id} value={t.name} />
                  ))}
              </datalist>
              <ABtn variant="primary">Add</ABtn>
            </form>
            <p className="mt-1 text-xs text-muted">
              Same tags as Admin → Users, so a tag means the same thing everywhere.
            </p>
          </Card>
        </div>

        <div className="grid min-w-0 content-start gap-4 [&>*]:min-w-0">
          <Card
            title="Book a consultation"
            icon={ICON.calendar}
            color="#D9578A"
            className="scroll-mt-4"
          >
            <div id="book-consult" className="scroll-mt-4" />
            {sp.book_error ? (
              <Flash bad>
                {sp.book_error === "email"
                  ? "Add their email first (Details below), or type it here."
                  : sp.book_error === "taken"
                    ? "That time was just taken. Pick another one."
                    : sp.book_error === "time"
                      ? "Pick a day and a time."
                      : "Could not book. Try again."}
              </Flash>
            ) : null}
            {upcomingMine.length ? (
              <p className="mb-2 rounded-xl bg-success-soft px-3 py-2 text-sm">
                <Status tone="ok">Booked</Status> {upcomingMine.join(" · ")}
              </p>
            ) : null}
            <BookPanel
              contactId={id}
              back={base}
              firstName={c.first_name || name}
              needEmail={!c.email}
              defaultGoal={c.goal ?? ""}
              days={days}
            />
            <Link
              href="/admin/calendar"
              className="mt-3 inline-block text-xs font-bold text-brand underline"
            >
              Open the full calendar
            </Link>
          </Card>

          <Card title="Consultations" icon={ICON.calendar} color="#5B4BD6">
            <ul className="grid gap-2">
              {bookList.map((b) => {
                const d = new Date(b.starts_at);
                return (
                  <li
                    key={b.id}
                    className="flex items-center gap-3 rounded-xl bg-[#f7f8fb] px-3 py-2"
                  >
                    <span className="grid w-12 shrink-0 place-items-center rounded-lg bg-white py-1 text-center ring-1 ring-[#e6e9f0]">
                      <span className="text-[10px] font-bold uppercase text-[#D9578A]">
                        {d.toLocaleDateString("en-CA", { timeZone: TZ, month: "short" })}
                      </span>
                      <span className="font-display text-lg leading-none text-brand">
                        {d.toLocaleDateString("en-CA", { timeZone: TZ, day: "numeric" })}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1 text-sm">
                      <b className="block text-brand">{whenText(b.starts_at)}</b>
                      {b.goal ? (
                        <span className="block truncate text-xs text-muted">
                          Goal: {b.goal}
                        </span>
                      ) : null}
                    </span>
                    <Status
                      tone={
                        b.status === "booked" || b.status === "completed"
                          ? "ok"
                          : b.status === "no_show"
                            ? "bad"
                            : "mute"
                      }
                    >
                      {{
                        booked: "Booked",
                        completed: "Done",
                        no_show: "No-show",
                        cancelled: "Cancelled",
                      }[b.status] ?? b.status}
                    </Status>
                  </li>
                );
              })}
              {!bookList.length ? (
                <li className="text-xs text-muted">No consultations yet.</li>
              ) : null}
            </ul>
          </Card>

          <Card title="Email" icon={ICON.mail} color="#2E7FC0">
            <div className="rounded-xl bg-[#f7f8fb] px-3 py-2.5 text-sm">
              {!c.email ? (
                "No email address."
              ) : leadEmailable(c) ? (
                <>
                  <Status tone="ok">Can get marketing emails</Status>{" "}
                  <span className="text-xs text-muted">
                    {c.email_consent_at
                      ? `Agreed ${stamp(c.email_consent_at)}`
                      : `Implied permission until ${stamp(c.implied_consent_until!)}`}
                    {c.consent_note ? ` · ${c.consent_note}` : ""}
                  </span>
                </>
              ) : c.unsubscribed_at ? (
                <>
                  <Status tone="bad">Unsubscribed</Status>{" "}
                  <span className="text-xs text-muted">{stamp(c.unsubscribed_at)}</span>
                </>
              ) : (
                <>
                  <Status tone="warn">No permission yet</Status>{" "}
                  <span className="text-xs text-muted">
                    Campaigns and automations skip them.
                  </span>
                </>
              )}
            </div>
            {c.email ? (
              <form
                action={setEmailPermission.bind(null, id)}
                className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]"
              >
                {keep}
                <label className="sr-only" htmlFor="permission">
                  Email permission
                </label>
                <select
                  id="permission"
                  name="permission"
                  className={aInput}
                  defaultValue="express"
                >
                  <option value="express">They agreed to get our emails</option>
                  <option value="enquiry">
                    They asked about our services (6 months)
                  </option>
                  <option value="customer">They are a client (2 years)</option>
                  <option value="unsubscribe">
                    Stop all marketing emails (unsubscribe)
                  </option>
                </select>
                <ABtn>Save</ABtn>
                <label className="sr-only" htmlFor="pnote">
                  How (optional)
                </label>
                <input
                  id="pnote"
                  name="note"
                  maxLength={200}
                  placeholder="How (optional): e.g. said yes on WhatsApp 3 Dec"
                  className={`${aInput} sm:col-span-2`}
                />
              </form>
            ) : null}
            {runList.length ? (
              <>
                <h3 className="mt-4 text-xs font-bold uppercase tracking-wider text-muted">
                  Automatic emails
                </h3>
                <ul className="mt-2 grid gap-1.5 text-sm">
                  {runList.map((r) => (
                    <li
                      key={r.automation_id}
                      className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f7f8fb] px-3 py-2"
                    >
                      <span
                        className={`size-2.5 shrink-0 rounded-full ${r.status === "active" ? "bg-[#2F8A4E]" : r.status === "done" ? "bg-[#2E7FC0]" : "bg-[#8a90a6]"}`}
                        aria-hidden="true"
                      />
                      <b className="text-brand">
                        {r.crm_automations?.name ?? "Automation"}
                      </b>
                      <span className="text-xs text-muted">
                        {r.status === "active"
                          ? `next email ${r.next_at ? stamp(r.next_at) : "soon"}`
                          : r.status === "done"
                            ? "finished"
                            : `stopped${r.stop_reason ? `: ${r.stop_reason}` : ""}`}
                      </span>
                      {r.status === "active" ? (
                        <form
                          action={stopAutomationRun.bind(null, id, r.automation_id)}
                          className="ml-auto"
                        >
                          {keep}
                          <button className="text-xs font-bold text-danger underline">
                            Stop
                          </button>
                        </form>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </Card>

          <Card title="Details" icon={ICON.user} color="#141B36">
            <form
              action={updateContact.bind(null, id)}
              className="grid gap-3 sm:grid-cols-2"
            >
              {keep}
              <label className="text-xs font-bold text-brand">
                First name
                <input
                  name="first_name"
                  defaultValue={c.first_name}
                  maxLength={80}
                  className={field}
                />
              </label>
              <label className="text-xs font-bold text-brand">
                Last name
                <input
                  name="last_name"
                  defaultValue={c.last_name}
                  maxLength={80}
                  className={field}
                />
              </label>
              <label className="text-xs font-bold text-brand">
                Phone
                <input
                  name="phone"
                  type="tel"
                  defaultValue={c.phone ?? ""}
                  maxLength={40}
                  className={field}
                />
              </label>
              <label className="text-xs font-bold text-brand">
                Email
                <input
                  name="email"
                  type="email"
                  defaultValue={c.email ?? ""}
                  maxLength={200}
                  className={field}
                />
              </label>
              <label className="text-xs font-bold text-brand">
                Source
                <select name="source" defaultValue={c.source} className={field}>
                  {CRM_SOURCES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-brand sm:col-span-2">
                Goal
                <textarea
                  name="goal"
                  defaultValue={c.goal ?? ""}
                  rows={2}
                  maxLength={1000}
                  className={`${field} py-2`}
                />
              </label>
              <div>
                <ABtn variant="primary">Save details</ABtn>
              </div>
            </form>
          </Card>

          <details className="rounded-2xl bg-white p-4 ring-1 ring-[#f3c9c4]">
            <summary className="cursor-pointer text-sm font-bold text-danger">
              Delete this contact
            </summary>
            <form
              action={deleteContact.bind(null, id)}
              className="mt-3 flex flex-wrap gap-2"
            >
              {keep}
              <input type="hidden" name="close" value={close} />
              <label className="sr-only" htmlFor="confirm">
                Type DELETE
              </label>
              <input
                id="confirm"
                name="confirm"
                placeholder="Type DELETE"
                className={`${aInput} max-w-[12rem]`}
              />
              <ABtn variant="danger">Delete for good</ABtn>
            </form>
            <p className="mt-2 text-xs text-muted">
              Removes the contact, notes and follow-ups. Bookings stay in the calendar.
              Their app account is not touched.
            </p>
          </details>
        </div>
      </div>
    </>
  );
}
