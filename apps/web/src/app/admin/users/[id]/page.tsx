/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  resolveMembership,
  STAFF_ROLES,
  displayLength,
  displayWeight,
  type Units,
} from "@ck/core";
import { StatCard, LineIcon } from "@/components/admin/StatCard";
import { Ring, TrendChart } from "@/components/admin/TrendChart";
import {
  ABtn,
  Flash,
  Panel,
  Status,
  Table,
  aInput,
  td,
  tabBar,
  tabCls,
} from "@/components/admin/ui";
import { audit, SUPPORT, requireStaff } from "@/lib/admin";
import { listInvoices } from "@/lib/stripe";
import { NutritionTab } from "./nutrition";
import { MemberHero, MemberOverview } from "./overview";
import {
  ActivityTab,
  Bar,
  C,
  CardHead,
  GiveAccess,
  ICON,
  MemberTags,
  ProgramsTab,
  ScaledLine,
  shortDay,
} from "./sections";
import {
  addClientNote,
  deleteClientNote,
  setMembership,
  setStaffRole,
  updateClientContact,
  resendConfirmation,
  updateQuestionnaire,
} from "../../actions";

export const metadata: Metadata = { title: "Client" };

const TABS = [
  ["overview", "Overview"],
  ["questionnaire", "Questionnaire"],
  ["checkins", "Check-ins"],
  ["progress", "Progress"],
  ["programs", "Trainings"],
  ["activity", "Activity"],
  ["photos", "Photos"],
  ["nutrition", "Nutrition"],
  ["notes", "Notes"],
] as const;
const SENSITIVE = new Set([
  "questionnaire",
  "checkins",
  "progress",
  "photos",
  "nutrition",
  "activity",
]);
const label = (v: unknown) =>
  v == null || v === "" ? "-" : String(v).replace(/_/g, " ");
const lab = "text-xs font-bold text-brand";

export default async function AdminClient({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    sent?: string;
    tab?: string;
    kind?: string;
    saved?: string;
    error?: string;
    edit?: string;
    meal?: string;
  }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([t]) => t === sp.tab) ? sp.tab! : "overview";
  const { supabase, db, roles, user: me } = await requireStaff(SUPPORT);
  const { data: p } = await db
    .from("profiles")
    .select("*")
    .eq("user_id", id)
    .maybeSingle();
  if (!p) notFound();

  const referredCount = p.referral_code
    ? ((
        await db
          .from("profiles")
          .select("*", { count: "exact", head: true })
          .eq("referred_by", id)
      ).count ?? 0)
    : 0;
  let referrer = "";
  if (p.referred_by) {
    const { data: r } = await db
      .from("profiles")
      .select("first_name,last_name,email")
      .eq("user_id", p.referred_by)
      .maybeSingle();
    referrer = r
      ? [r.first_name, r.last_name].filter(Boolean).join(" ") || (r.email ?? "")
      : "";
  }

  const canSeeRecords = roles.some(
    (r) => r === "owner" || r === "admin" || r === "coach",
  );
  // Owner decision: owners, admins and coaches see everything a member enters. No member opt-out.
  const shared = true;
  const photosShared = true;
  const units = (p.units === "imperial" ? "imperial" : "metric") as Units;
  const open = SENSITIVE.has(tab) && canSeeRecords && shared;
  if (open) await audit(supabase, me.id, "client_record.view", id, { tab });

  const isOps = roles.includes("owner") || roles.includes("admin");
  const isOwner = roles.includes("owner");
  const err: Record<string, string> = {
    stripe: "This member pays through Stripe. Manage it in Stripe.",
    role: "Only an owner can change staff roles.",
    notshared: "This member has not shared their records with the coach.",
    answers: "Choose an answer for each question.",
    confirm:
      "Could not send a confirmation email (already confirmed, or the email service refused).",
    lastowner: "There must always be at least one owner.",
    email: "That email could not be changed.",
    name: "Please enter a first and last name.",
    phone: "Enter a valid phone number, or leave it blank.",
  };

  const head = (
    <>
      <Link
        href="/admin/users"
        className="inline-flex min-h-9 items-center gap-1 text-sm font-bold text-brand underline"
      >
        <span aria-hidden="true">&larr;</span> All members
      </Link>
      <MemberHero db={db} id={id} p={p} />
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.sent ? (
        <Flash>Message sent. The member sees it in their notifications.</Flash>
      ) : null}
      {sp.error ? <Flash bad>{err[sp.error] ?? "Something went wrong."}</Flash> : null}
      <nav aria-label="Client sections" className={tabBar}>
        {TABS.map(([t, l]) => (
          <Link
            key={t}
            href={`/admin/users/${id}?tab=${t}`}
            aria-current={tab === t ? "page" : undefined}
            className={tabCls(tab === t)}
          >
            {l}
          </Link>
        ))}
      </nav>
    </>
  );

  /* ----------------------------------------------------- programs and activity */
  const ctx = { supabase, db, roles, user: me };
  if (tab === "programs") {
    if (shared && canSeeRecords)
      await audit(supabase, me.id, "client_record.view", id, { tab });
    return (
      <>
        {head}
        <ProgramsTab
          ctx={ctx}
          id={id}
          shared={shared && canSeeRecords}
          firstName={p.first_name ?? "This member"}
          canGive={roles.includes("owner") || roles.includes("admin")}
          giveAccess={
            roles.includes("owner") || roles.includes("admin") ? (
              <GiveAccess userId={id} db={db} firstName={p.first_name ?? "this member"} />
            ) : null
          }
        />
      </>
    );
  }
  if (tab === "activity" && open) {
    return (
      <>
        {head}
        <ActivityTab
          ctx={ctx}
          id={id}
          units={units}
          photosShared={photosShared}
          kind={sp.kind ?? "all"}
        />
      </>
    );
  }

  if (tab === "nutrition" && open) {
    return (
      <>
        {head}
        <NutritionTab
          supabase={supabase}
          me={me}
          id={id}
          tz={p.timezone ?? "America/Vancouver"}
          firstName={p.first_name ?? "This member"}
          mealId={sp.meal}
          canSetAllowance={isOps}
        />
      </>
    );
  }

  /* ------------------------------------------------------------ locked */
  if (SENSITIVE.has(tab) && !open) {
    return (
      <>
        {head}
        <Panel>
          <p className="text-sm">
            {!canSeeRecords
              ? "Your role cannot view client records. Coaches, admins and owners can."
              : `${p.first_name} has not shared her records with her coach, so they are hidden. She can turn sharing on in Profile → Sharing with your coach.`}
          </p>
          <p className="mt-2 text-xs text-muted">
            Contact details, plan and support messages are still available under Overview.
          </p>
        </Panel>
      </>
    );
  }

  /* --------------------------------------------------------- overview */
  if (tab === "overview") {
    const { data: authUser } = await db.auth.admin.getUserById(id);
    const confirmedAt = authUser?.user
      ? (authUser.user.email_confirmed_at ?? null)
      : undefined;
    const [{ data: m }, { data: staff }, { data: plan }] = await Promise.all([
      db.from("memberships").select("*").eq("user_id", id).maybeSingle(),
      db.from("staff_roles").select("role").eq("user_id", id).eq("active", true),
      db
        .from("accountability_plans")
        .select("weekly_target_workouts,preferred_days")
        .eq("user_id", id)
        .maybeSingle(),
    ]);
    const res = resolveMembership(m);
    const theirRoles = ((staff ?? []) as { role: string }[]).map((r) => r.role);
    const invoices =
      isOps && m?.provider_customer_id
        ? await listInvoices({ customerId: m.provider_customer_id, limit: 6 })
        : null;
    if (canSeeRecords) await audit(supabase, me.id, "client_record.view", id, { tab });
    return (
      <>
        {head}
        {confirmedAt === null ? (
          <Panel title="Email not confirmed">
            <p className="text-sm">
              This person signed up but never confirmed their email, so they cannot log in
              yet.
            </p>
            <form action={resendConfirmation.bind(null, id)} className="mt-2">
              <ABtn variant="primary">Resend confirmation email</ABtn>
            </form>
          </Panel>
        ) : null}
        <MemberOverview
          db={db}
          id={id}
          units={units}
          canSeeRecords={canSeeRecords}
          canMessage={canSeeRecords}
        />
        <h2 className="mt-4 font-display text-xl text-brand">Account</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Contact details">
            {isOps ? (
              <form
                action={updateClientContact.bind(null, id)}
                className="grid gap-3 sm:grid-cols-2"
              >
                <label className={lab}>
                  First name
                  <input
                    name="first_name"
                    defaultValue={p.first_name ?? ""}
                    required
                    className={aInput}
                  />
                </label>
                <label className={lab}>
                  Last name
                  <input
                    name="last_name"
                    defaultValue={p.last_name ?? ""}
                    required
                    className={aInput}
                  />
                </label>
                <label className={lab}>
                  Email
                  <input
                    name="email"
                    type="email"
                    defaultValue={p.email ?? ""}
                    required
                    className={aInput}
                  />
                </label>
                <label className={lab}>
                  Phone
                  <input
                    name="phone"
                    type="tel"
                    defaultValue={p.phone ?? ""}
                    className={aInput}
                  />
                </label>
                <div className="sm:col-span-2 flex items-center gap-3">
                  <ABtn variant="primary">Save contact details</ABtn>
                  <span className="text-xs text-muted">
                    Every change is recorded in the audit log.
                  </span>
                </div>
              </form>
            ) : (
              <dl className="grid gap-2 text-sm md:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">Email</dt>
                  <dd>{p.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Phone</dt>
                  <dd>{p.phone ?? "-"}</dd>
                </div>
              </dl>
            )}
          </Panel>
          <div className="grid content-start gap-4">
            <MemberTags userId={id} db={db} canEdit={isOps} />
            <Panel title="Account facts">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">Weekly target</dt>
                  <dd>{plan?.weekly_target_workouts ?? "-"} workouts</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Terms accepted</dt>
                  <dd>
                    {p.terms_accepted_at
                      ? `${new Date(p.terms_accepted_at).toLocaleDateString("en-CA", { timeZone: "America/Vancouver" })} (${p.terms_version ?? "?"})`
                      : "Not recorded"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Referrals</dt>
                  <dd>
                    {p.referral_code
                      ? `${referredCount} ${referredCount === 1 ? "friend" : "friends"} joined with their link`
                      : "-"}
                    {referrer ? `. Joined through ${referrer}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Who can see their records</dt>
                  <dd>Owners, admins and coaches (every view is logged)</dd>
                </div>
              </dl>
            </Panel>
          </div>
        </div>
        <Panel title="Membership and billing">
          <p className="text-sm">
            Plan:{" "}
            <Status
              tone={
                res.state === "active" ? "ok" : res.state === "grace" ? "warn" : "mute"
              }
            >
              {res.state === "none"
                ? "Free"
                : `${res.entitlement === "ck_premium" ? "Premium" : "Member"} (${res.state})`}
            </Status>
            {m ? ` · via ${m.provider}` : ""}
            {res.endsAt
              ? ` · until ${new Date(res.endsAt).toLocaleDateString("en-CA", { timeZone: "America/Vancouver" })}`
              : ""}
            {res.cancelling ? " · cancelling" : ""}
          </p>
          {m?.provider_customer_id ? (
            <p className="mt-1 text-sm">
              <a
                className="font-bold text-brand underline"
                href={`https://dashboard.stripe.com/customers/${m.provider_customer_id}`}
                target="_blank"
                rel="noreferrer"
              >
                Open in Stripe
              </a>
            </p>
          ) : null}
          {invoices && invoices.length ? (
            <div className="mt-3">
              <Table head={["Invoice", "Date", "Amount", "Status", ""]}>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td className={td}>{i.number ?? i.id.slice(-8)}</td>
                    <td className={td}>
                      {new Date(i.created).toLocaleDateString("en-CA", {
                        timeZone: "America/Vancouver",
                      })}
                    </td>
                    <td className={td}>
                      ${i.amount.toFixed(2)} {i.currency}
                    </td>
                    <td className={td}>
                      <Status
                        tone={
                          i.status === "paid"
                            ? "ok"
                            : i.status === "open"
                              ? "warn"
                              : "mute"
                        }
                      >
                        {i.status}
                      </Status>
                    </td>
                    <td className={td}>
                      {i.hostedUrl ? (
                        <a
                          className="font-bold text-brand underline"
                          href={i.hostedUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </Table>
            </div>
          ) : null}
          {isOps ? (
            <form
              action={setMembership.bind(null, id)}
              className="mt-3 flex flex-wrap items-end gap-2"
            >
              <label className={lab}>
                Assign manually (coaching clients)
                <select
                  name="entitlement"
                  defaultValue={m?.provider === "manual" ? m.entitlement : "none"}
                  className={aInput}
                >
                  <option value="none">No manual access</option>
                  <option value="ck_member">Member</option>
                  <option value="ck_premium">Premium (coaching)</option>
                </select>
              </label>
              <label className={lab}>
                Type
                <select
                  name="kind"
                  defaultValue={
                    (m as { manual_kind?: string | null } | null)?.manual_kind === "paid"
                      ? "paid"
                      : "complimentary"
                  }
                  className={aInput}
                >
                  <option value="complimentary">
                    Complimentary (studio client or gift): $0
                  </option>
                  <option value="paid">Paid member (cash or e-transfer)</option>
                </select>
              </label>
              <label className={lab}>
                If paid: $ a month, before GST
                <input
                  name="monthly"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={
                    (m as { manual_monthly?: number | null } | null)?.manual_monthly ?? 49
                  }
                  className={aInput}
                />
              </label>
              <ABtn variant="primary">Apply</ABtn>
            </form>
          ) : null}
        </Panel>
        {isOwner ? (
          <Panel title="Staff roles (owners only)">
            <div className="flex flex-wrap gap-2">
              {STAFF_ROLES.map((r) => {
                const has = theirRoles.includes(r);
                return (
                  <form key={r} action={setStaffRole.bind(null, id, r, !has)}>
                    <ABtn variant={has ? "primary" : "ghost"}>
                      {has ? `Remove ${r}` : `Make ${r}`}
                    </ABtn>
                  </form>
                );
              })}
            </div>
          </Panel>
        ) : null}
      </>
    );
  }

  /* ------------------------------------------------------- questionnaire */
  if (tab === "questionnaire") {
    const { data: o } = await supabase
      .from("onboarding_profiles")
      .select("*")
      .eq("user_id", id)
      .maybeSingle();
    const flags = (o?.safety_flags ?? {}) as {
      limitations?: string;
      pregnancy_context?: string;
    };
    const age = p.birth_date
      ? Math.floor((Date.now() - new Date(p.birth_date).getTime()) / 31_557_600_000)
      : null;
    const groups: {
      title: string;
      icon: string;
      color: string;
      rows: [string, unknown][];
    }[] = [
      {
        title: "About her",
        icon: ICON.user,
        color: C.violet,
        rows: [
          ["Age", age],
          ["Gender", p.gender_preference],
          [
            "Height",
            o?.height_cm
              ? `${displayLength(Number(o.height_cm), units)} ${units === "imperial" ? "in" : "cm"}`
              : null,
          ],
          [
            "Starting weight",
            o?.starting_weight_kg
              ? `${displayWeight(Number(o.starting_weight_kg), units)} ${units === "imperial" ? "lb" : "kg"}`
              : null,
          ],
        ],
      },
      {
        title: "Goals",
        icon: ICON.target,
        color: C.gold,
        rows: [
          ["Main goal", o?.primary_goal],
          ["Other goals", ((o?.secondary_goals ?? []) as string[]).join(", ")],
          ["Level", o?.level],
          ["Why she is starting", o?.starting_reason],
        ],
      },
      {
        title: "Training and schedule",
        icon: ICON.calendar,
        color: C.green,
        rows: [
          ["Trains", o?.training_location],
          ["Equipment", ((o?.equipment ?? []) as string[]).join(", ")],
          [
            "Training days",
            ((o?.preferred_days ?? []) as number[])
              .map((d) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d])
              .join(", "),
          ],
          ["Reminder time", o?.reminder_time?.slice(0, 5)],
          [
            "Weekly commitment",
            o?.weekly_commitment ? `${o.weekly_commitment} workouts` : null,
          ],
          ["Schedule constraints", o?.schedule_constraints],
        ],
      },
      {
        title: "Food and lifestyle",
        icon: ICON.leaf,
        color: C.orange,
        rows: [
          ["Food preference", o?.nutrition_preference],
          ["Usual day", o?.activity_range],
          ["Sleep", o?.sleep_range],
        ],
      },
    ];
    const pregnant = flags.pregnancy_context === "yes";
    const limits = (flags.limitations ?? "").trim();
    const editLink = `/admin/users/${id}?tab=questionnaire&edit=1`;
    const ghostLink =
      "inline-flex min-h-10 items-center rounded-xl border border-[#dfe3ec] bg-white px-4 text-xs font-bold text-brand shadow-sm hover:border-brand/40";
    return (
      <>
        {head}
        {!o ? (
          <Panel>
            <p className="text-sm text-muted">
              {p.first_name ?? "This member"} has not answered the questionnaire yet.
            </p>
          </Panel>
        ) : null}
        <Panel>
          <CardHead
            icon={ICON.shield}
            color={C.pink}
            title="Health and safety"
            sub="Check this before giving advice or changing her plan"
            right={
              o && !sp.edit ? (
                <Link href={editLink} className={ghostLink}>
                  Edit answers
                </Link>
              ) : null
            }
          />
          <dl className="grid gap-2 sm:grid-cols-3">
            <div
              className={`rounded-xl p-3 ${limits ? "bg-[#fbeceb] ring-1 ring-[#f1c7c1]" : "bg-[#f7f8fb]"}`}
            >
              <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Injuries or limitations
              </dt>
              <dd
                className={`mt-1 text-sm font-semibold ${limits ? "text-danger" : "text-brand"}`}
              >
                {limits || "None mentioned"}
              </dd>
            </div>
            <div
              className={`rounded-xl p-3 ${pregnant ? "bg-[#fbeceb] ring-1 ring-[#f1c7c1]" : "bg-[#f7f8fb]"}`}
            >
              <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Pregnant or postpartum
              </dt>
              <dd
                className={`mt-1 text-sm font-semibold capitalize-first ${pregnant ? "text-danger" : "text-brand"}`}
              >
                {label(flags.pregnancy_context)}
              </dd>
            </div>
            <div className="rounded-xl bg-[#f7f8fb] p-3">
              <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Safety acknowledgement
              </dt>
              <dd className="mt-1 text-sm font-semibold text-brand">
                {o?.health_ack_at ? (
                  <Status tone="ok">
                    Agreed{" "}
                    {new Date(o.health_ack_at).toLocaleDateString("en-CA", {
                      timeZone: "America/Vancouver",
                    })}
                  </Status>
                ) : (
                  <Status tone="warn">Not recorded</Status>
                )}
              </dd>
            </div>
          </dl>
        </Panel>
        {sp.edit && o ? (
          <Panel>
            <CardHead
              icon={ICON.note}
              color={C.blue}
              title="Edit answers"
              sub="Food, pregnancy and limitations"
            />
            <form
              action={updateQuestionnaire.bind(null, id)}
              className="grid gap-3 md:grid-cols-2"
            >
              <label className="text-xs font-bold text-brand">
                Food preference
                <select
                  name="nutrition"
                  defaultValue={o.nutrition_preference ?? "vegetarian"}
                  className={`${aInput} mt-1 font-normal`}
                >
                  <option value="vegetarian">Vegetarian</option>
                  <option value="non_vegetarian">Non-vegetarian</option>
                  <option value="other">Something else</option>
                </select>
              </label>
              <label className="text-xs font-bold text-brand">
                Pregnant or postpartum
                <select
                  name="pregnancy"
                  defaultValue={flags.pregnancy_context ?? "no"}
                  className={`${aInput} mt-1 font-normal`}
                >
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </label>
              <label className="text-xs font-bold text-brand md:col-span-2">
                Injuries or limitations
                <textarea
                  name="limitations"
                  rows={3}
                  maxLength={500}
                  defaultValue={flags.limitations ?? ""}
                  className={`${aInput} mt-1 py-2 font-normal`}
                />
              </label>
              <p className="rounded-xl bg-[#f7f8fb] p-3 text-xs text-muted md:col-span-2">
                Use this when the member tells you their situation has changed. The change
                (before and after) is recorded, and the member&apos;s meal plan and safety
                guidance follow the new answers.
              </p>
              <div className="flex gap-2 md:col-span-2">
                <ABtn variant="primary">Save answers</ABtn>
                <Link href={`/admin/users/${id}?tab=questionnaire`} className={ghostLink}>
                  Cancel
                </Link>
              </div>
            </form>
          </Panel>
        ) : null}
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <Panel key={g.title}>
              <CardHead icon={g.icon} color={g.color} title={g.title} />
              <dl className="grid gap-2 sm:grid-cols-2">
                {g.rows.map(([k, v]) => (
                  <div
                    key={k}
                    className={`rounded-xl bg-[#f7f8fb] px-3 py-2 ${String(v ?? "").length > 40 ? "sm:col-span-2" : ""}`}
                  >
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      {k}
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-brand capitalize-first">
                      {label(v)}
                    </dd>
                  </div>
                ))}
              </dl>
            </Panel>
          ))}
        </div>
        <p className="text-xs text-muted">
          Shared by the member. Your access to this page was recorded in the audit log.
        </p>
      </>
    );
  }

  /* ------------------------------------------------------------ check-ins */
  if (tab === "checkins") {
    const [{ data: daily }, { data: weekly }] = await Promise.all([
      supabase
        .from("daily_checkins")
        .select("check_date,energy,soreness,sleep,mood,optional_note")
        .eq("user_id", id)
        .order("check_date", { ascending: false })
        .limit(30),
      supabase
        .from("weekly_checkins")
        .select(
          "week_start,planned_workouts,completed_workouts,energy,sleep,soreness,confidence,obstacle,note",
        )
        .eq("user_id", id)
        .order("week_start", { ascending: false })
        .limit(10),
    ]);
    const days = (daily ?? []) as {
      check_date: string;
      energy: string;
      soreness: string;
      sleep: string;
      mood: string;
      optional_note: string | null;
    }[];
    const weeks = (weekly ?? []) as {
      week_start: string;
      planned_workouts: number | null;
      completed_workouts: number | null;
      energy: number | null;
      sleep: number | null;
      soreness: number | null;
      confidence: number | null;
      obstacle: string | null;
      note: string | null;
    }[];
    const avg = (k: "energy" | "sleep" | "confidence") => {
      const v = weeks.map((w) => w[k]).filter((x): x is number => x != null);
      return v.length
        ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10
        : null;
    };
    const tone = (v: string) => (["low", "poor", "high"].includes(v) ? "warn" : "mute");
    const chrono = [...weeks].reverse();
    const doneW = weeks.reduce((n, w) => n + (w.completed_workouts ?? 0), 0);
    const planW = weeks.reduce((n, w) => n + (w.planned_workouts ?? 0), 0);
    return (
      <>
        {head}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            icon={ICON.check}
            color={C.blue}
            label="Weekly check-ins"
            value={weeks.length}
            note={
              <span className="text-muted">
                {planW ? `${doneW} of ${planW} workouts done` : "latest 10 weeks"}
              </span>
            }
          />
          <StatCard
            icon={ICON.bolt}
            color={C.gold}
            label="Average energy"
            value={avg("energy") == null ? "-" : `${avg("energy")}/5`}
            note={<span className="text-muted">from weekly check-ins</span>}
          />
          <StatCard
            icon={ICON.moon}
            color={C.violet}
            label="Average sleep"
            value={avg("sleep") == null ? "-" : `${avg("sleep")}/5`}
            note={<span className="text-muted">from weekly check-ins</span>}
          />
          <StatCard
            icon={ICON.heart}
            color={C.pink}
            label="Daily check-ins"
            value={days.length}
            note={
              <span className="text-muted">
                confidence {avg("confidence") == null ? "-" : `${avg("confidence")}/5`}
              </span>
            }
          />
        </div>
        {chrono.length > 1 ? (
          <Panel>
            <CardHead
              icon={ICON.bolt}
              color={C.blue}
              title="How her weeks felt"
              sub="Scores out of 5 from each weekly check-in. Tap a name to hide or show it."
            />
            <TrendChart
              labels={chrono.map((w) => shortDay(w.week_start))}
              unit="week"
              initial={["energy", "sleep", "confidence"]}
              series={[
                {
                  key: "energy",
                  label: "Energy",
                  color: C.gold,
                  values: chrono.map((w) => w.energy ?? 0),
                },
                {
                  key: "sleep",
                  label: "Sleep",
                  color: C.violet,
                  values: chrono.map((w) => w.sleep ?? 0),
                },
                {
                  key: "confidence",
                  label: "Confidence",
                  color: C.pink,
                  values: chrono.map((w) => w.confidence ?? 0),
                },
                {
                  key: "soreness",
                  label: "Soreness",
                  color: C.orange,
                  values: chrono.map((w) => w.soreness ?? 0),
                },
                {
                  key: "workouts",
                  label: "Workouts done",
                  color: C.green,
                  values: chrono.map((w) => w.completed_workouts ?? 0),
                },
              ]}
            />
          </Panel>
        ) : null}
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel>
            <CardHead icon={ICON.calendar} color={C.blue} title="Weekly check-ins" />
            {weeks.length ? (
              <ul className="grid gap-2">
                {weeks.map((w) => {
                  const pct = w.planned_workouts
                    ? Math.round(((w.completed_workouts ?? 0) / w.planned_workouts) * 100)
                    : 0;
                  return (
                    <li key={w.week_start} className="rounded-xl bg-[#f7f8fb] p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="text-sm text-brand">
                          Week of {shortDay(w.week_start)}
                        </b>
                        <span className="ml-auto text-xs font-semibold tabular-nums text-brand">
                          {w.completed_workouts ?? 0} of {w.planned_workouts ?? 0}{" "}
                          workouts
                        </span>
                      </div>
                      <div className="mt-2">
                        <Bar pct={pct} color={pct >= 100 ? C.green : C.blue} />
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
                        {(
                          [
                            ["Energy", w.energy, C.gold],
                            ["Sleep", w.sleep, C.violet],
                            ["Soreness", w.soreness, C.orange],
                            ["Confidence", w.confidence, C.pink],
                          ] as const
                        ).map(([l, v, c]) => (
                          <span
                            key={l}
                            className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-brand ring-1 ring-[#eef0f5]"
                          >
                            <span
                              className="size-2 rounded-full"
                              style={{ background: c }}
                              aria-hidden="true"
                            />
                            {l} {v ?? "-"}/5
                          </span>
                        ))}
                      </div>
                      {w.obstacle ? (
                        <p className="mt-2 text-xs">
                          <span className="font-bold text-[#D9772A]">
                            Got in the way:{" "}
                          </span>
                          {label(w.obstacle)}
                        </p>
                      ) : null}
                      {w.note ? (
                        <p className="mt-1 text-sm italic text-brand">“{w.note}”</p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">No weekly check-ins yet.</p>
            )}
          </Panel>
          <Panel>
            <CardHead
              icon={ICON.heart}
              color={C.pink}
              title="Daily check-ins"
              sub="Last 30"
            />
            {days.length ? (
              <ul className="grid gap-2">
                {days.map((d) => (
                  <li key={d.check_date} className="rounded-xl bg-[#f7f8fb] px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <b className="mr-1 w-16 shrink-0 text-sm text-brand">
                        {shortDay(d.check_date)}
                      </b>
                      {(
                        [
                          ["Energy", d.energy],
                          ["Soreness", d.soreness],
                          ["Sleep", d.sleep],
                          ["Mood", d.mood],
                        ] as const
                      ).map(([l, v]) => (
                        <Status key={l} tone={tone(v) as "warn" | "mute"}>
                          {l}: {v}
                        </Status>
                      ))}
                    </div>
                    {d.optional_note ? (
                      <p className="mt-1 text-sm italic text-brand">
                        “{d.optional_note}”
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No daily check-ins yet.</p>
            )}
          </Panel>
        </div>
      </>
    );
  }

  /* ------------------------------------------------------------- progress */
  if (tab === "progress") {
    const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
    const [{ data: w }, { data: m }, { data: habits }, { data: acts }] =
      await Promise.all([
        supabase
          .from("weigh_ins")
          .select("log_date,weight_kg")
          .eq("user_id", id)
          .order("log_date")
          .limit(90),
        supabase
          .from("body_measurements")
          .select("*")
          .eq("user_id", id)
          .order("log_date", { ascending: false })
          .limit(24),
        supabase
          .from("habit_logs")
          .select("log_date,habit_type,value")
          .eq("user_id", id)
          .gte("log_date", since),
        supabase
          .from("scheduled_actions")
          .select("status")
          .eq("user_id", id)
          .eq("action_type", "workout")
          .gte("scheduled_for", since),
      ]);
    const weights = (w ?? []) as { log_date: string; weight_kg: number }[];
    const byDay = new Map<string, { water: number; steps: number }>();
    for (const h of (habits ?? []) as {
      log_date: string;
      habit_type: string;
      value: number;
    }[]) {
      const d = byDay.get(h.log_date) ?? { water: 0, steps: 0 };
      if (h.habit_type === "water_ml") d.water += Number(h.value);
      else d.steps = Number(h.value);
      byDay.set(h.log_date, d);
    }
    const planned = ((acts ?? []) as { status: string }[]).filter(
      (a) => a.status === "planned" || a.status === "completed",
    );
    const done = planned.filter((a) => a.status === "completed").length;
    const unit = units === "imperial" ? "lb" : "kg";
    const len = units === "imperial" ? "in" : "cm";
    const wv = (kg: number) => displayWeight(Number(kg), units);
    const firstW = weights[0];
    const lastW = weights[weights.length - 1];
    const change =
      firstW && lastW
        ? Math.round((wv(lastW.weight_kg) - wv(firstW.weight_kg)) * 10) / 10
        : 0;
    const meas = (m ?? []) as Record<string, string | number | null>[];
    const measChrono = [...meas].reverse();
    const PARTS = [
      ["waist_cm", "Waist", C.violet],
      ["hips_cm", "Hips", C.pink],
      ["bust_cm", "Bust", C.blue],
      ["thigh_cm", "Thigh", C.orange],
      ["arm_cm", "Arm", C.green],
    ] as const;
    const partChange = PARTS.map(([k, l, c]) => {
      const vals = measChrono.filter((r) => r[k] != null).map((r) => Number(r[k]));
      return {
        k,
        l,
        c,
        first: vals.length ? displayLength(vals[0], units) : null,
        last: vals.length ? displayLength(vals[vals.length - 1], units) : null,
      };
    });
    const changedParts = partChange.filter(
      (x) => x.first != null && x.last != null && x.first !== x.last,
    ).length;
    const days14 = [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    const maxWater = Math.max(1, ...days14.map(([, v]) => v.water));
    const maxSteps = Math.max(1, ...days14.map(([, v]) => v.steps));
    const workoutPct = planned.length ? Math.round((done / planned.length) * 100) : 0;
    return (
      <>
        {head}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            icon={ICON.scale}
            color={C.gold}
            label="Starting weight"
            value={
              firstW ? (
                <>
                  {wv(firstW.weight_kg)}{" "}
                  <span className="text-base text-muted">{unit}</span>
                </>
              ) : (
                "-"
              )
            }
            note={
              <span className="text-muted">
                {firstW ? shortDay(firstW.log_date) : "No weigh-ins yet"}
              </span>
            }
          />
          <StatCard
            icon={ICON.scale}
            color={C.violet}
            label="Weight now"
            value={
              lastW ? (
                <>
                  {wv(lastW.weight_kg)}{" "}
                  <span className="text-base text-muted">{unit}</span>
                </>
              ) : (
                "-"
              )
            }
            note={
              <span className="text-muted">
                {lastW
                  ? `${shortDay(lastW.log_date)} · ${weights.length} weigh-ins`
                  : "No weigh-ins yet"}
              </span>
            }
          />
          <StatCard
            icon={ICON.target}
            color={C.green}
            label="Change"
            value={
              weights.length > 1 ? (
                <>
                  {change > 0 ? "+" : ""}
                  {change} <span className="text-base text-muted">{unit}</span>
                </>
              ) : (
                "-"
              )
            }
            note={
              weights.length > 1 ? (
                <span
                  className={
                    change < 0
                      ? "text-success"
                      : change > 0
                        ? "text-[#D9772A]"
                        : "text-muted"
                  }
                >
                  since the first weigh-in
                </span>
              ) : (
                <span className="text-muted">Needs two weigh-ins</span>
              )
            }
          />
          <StatCard
            icon={ICON.ruler}
            color={C.pink}
            label="Measurements changed"
            value={
              <>
                {changedParts}
                <span className="text-base text-muted"> of 5</span>
              </>
            }
            note={
              <span className="text-muted">
                {meas.length ? `${meas.length} times measured` : "No measurements yet"}
              </span>
            }
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel className="lg:col-span-2">
            <CardHead
              icon={ICON.scale}
              color={C.gold}
              title="Weight"
              sub="Scaled to her own range so small changes show. Hover a point for the date."
            />
            {weights.length ? (
              <ScaledLine
                values={weights.slice(-30).map((x) => wv(x.weight_kg))}
                labels={weights.slice(-30).map((x) => shortDay(x.log_date))}
                color={C.gold}
                unit={unit}
              />
            ) : (
              <p className="text-sm text-muted">No weigh-ins yet.</p>
            )}
          </Panel>
          <Panel>
            <CardHead
              icon={ICON.dumbbell}
              color={C.green}
              title="Last 14 days"
              sub="Planned workouts done"
            />
            <div className="flex items-center gap-4">
              <Ring value={workoutPct} color={C.green} size={84} />
              <p className="text-sm">
                <b className="font-display text-2xl text-brand">
                  {done} of {planned.length}
                </b>
                <span className="block text-xs text-muted">workouts completed</span>
              </p>
            </div>
            {days14.length ? (
              <ul className="mt-4 grid gap-1.5">
                {days14.map(([d, v]) => (
                  <li
                    key={d}
                    className="grid grid-cols-[3.5rem_1fr_1fr] items-center gap-2 text-[11px]"
                  >
                    <span className="font-bold text-brand">{shortDay(d)}</span>
                    <span title={`${v.water} mL water`}>
                      <Bar pct={(v.water / maxWater) * 100} color={C.blue} />
                      <span className="text-muted">{v.water} mL</span>
                    </span>
                    <span title={`${v.steps} steps`}>
                      <Bar pct={(v.steps / maxSteps) * 100} color={C.orange} />
                      <span className="text-muted">
                        {v.steps ? v.steps.toLocaleString("en-CA") : "-"} steps
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-muted">No water or steps logged.</p>
            )}
          </Panel>
        </div>
        <Panel>
          <CardHead
            icon={ICON.ruler}
            color={C.pink}
            title="Measurements"
            sub={`In ${len}. Tap a name to show or hide it.`}
          />
          {meas.length ? (
            <>
              <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {partChange.map((x) => {
                  const d =
                    x.first != null && x.last != null
                      ? Math.round((x.last - x.first) * 10) / 10
                      : null;
                  return (
                    <div key={x.k} className="rounded-xl bg-[#f7f8fb] px-3 py-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                        <span
                          className="size-2 rounded-full"
                          style={{ background: x.c }}
                          aria-hidden="true"
                        />
                        {x.l}
                      </span>
                      <b className="font-display text-lg text-brand">
                        {x.last ?? "-"} <span className="text-xs text-muted">{len}</span>
                      </b>
                      <span
                        className={`block text-[11px] font-semibold ${d == null || d === 0 ? "text-muted" : d < 0 ? "text-success" : "text-[#D9772A]"}`}
                      >
                        {d == null
                          ? "-"
                          : d === 0
                            ? "No change"
                            : `${d > 0 ? "+" : ""}${d} since first`}
                      </span>
                    </div>
                  );
                })}
              </div>
              {measChrono.length > 1 ? (
                <TrendChart
                  labels={measChrono.map((r) => shortDay(String(r.log_date)))}
                  unit="measurement"
                  initial={["waist_cm", "hips_cm"]}
                  series={PARTS.map(([k, l, c]) => ({
                    key: k,
                    label: l,
                    color: c,
                    values: measChrono.map((r) =>
                      r[k] != null ? displayLength(Number(r[k]), units) : 0,
                    ),
                  }))}
                />
              ) : null}
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-bold text-brand">
                  Every measurement
                </summary>
                <div className="mt-2">
                  <Table
                    head={[
                      "Date",
                      `Waist (${len})`,
                      `Hips (${len})`,
                      `Bust (${len})`,
                      `Thigh (${len})`,
                      `Arm (${len})`,
                    ]}
                  >
                    {meas.map((r) => (
                      <tr key={String(r.log_date)}>
                        <td className={td}>{String(r.log_date)}</td>
                        {PARTS.map(([k]) => (
                          <td key={k} className={td}>
                            {r[k] != null ? displayLength(Number(r[k]), units) : "-"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </Table>
                </div>
              </details>
            </>
          ) : (
            <p className="text-sm text-muted">No measurements yet.</p>
          )}
        </Panel>
      </>
    );
  }

  /* --------------------------------------------------------------- photos */
  if (tab === "photos") {
    if (!photosShared) {
      return (
        <>
          {head}
          <Panel>
            <p className="text-sm">
              {p.first_name} has shared her records but has <b>not</b> chosen to share
              progress photos, so they are hidden.
            </p>
          </Panel>
        </>
      );
    }
    const { data: photos } = await supabase
      .from("progress_photos")
      .select("id,pose,week_start,storage_path")
      .eq("user_id", id)
      .order("week_start", { ascending: false })
      .limit(48);
    const list = (photos ?? []) as {
      id: string;
      pose: string;
      week_start: string;
      storage_path: string;
    }[];
    const { data: signed } = list.length
      ? await supabase.storage.from("progress-photos").createSignedUrls(
          list.map((x) => x.storage_path),
          120,
        )
      : { data: [] };
    const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
    const weeks = [...new Set(list.map((x) => x.week_start))];
    const POSES = ["front", "side", "back", "arms_raised"];
    const firstFront = [...list].reverse().find((x) => x.pose === "front");
    const lastFront = list.find((x) => x.pose === "front");
    const photo = (
      ph: (typeof list)[number] | undefined,
      pose: string,
      wk: string,
      tag?: string,
    ) =>
      ph ? (
        <figure key={pose + (tag ?? "")} className="relative">
          <img
            src={url.get(ph.storage_path) ?? undefined}
            alt={`${pose} photo, week of ${wk}`}
            className="aspect-[3/4] w-full rounded-xl object-cover"
          />
          <figcaption className="absolute bottom-2 left-2 rounded-full bg-brand/85 px-2.5 py-0.5 text-[11px] font-bold capitalize text-white">
            {tag ? `${tag} · ` : ""}
            {label(pose)}
          </figcaption>
        </figure>
      ) : (
        <div
          key={pose}
          className="grid aspect-[3/4] place-items-center rounded-xl border-2 border-dashed border-[#e6e9f0] bg-[#f7f8fb] text-center text-xs text-muted"
        >
          <span>
            <LineIcon d={ICON.camera} className="mx-auto mb-1 size-5" />
            <span className="capitalize">{label(pose)}</span>
            <br />
            not taken
          </span>
        </div>
      );
    return (
      <>
        {head}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            icon={ICON.camera}
            color={C.violet}
            label="Photos"
            value={list.length}
            note={<span className="text-muted">latest 48 shown</span>}
          />
          <StatCard
            icon={ICON.calendar}
            color={C.blue}
            label="Weeks with photos"
            value={weeks.length}
            note={<span className="text-muted">four poses a week</span>}
          />
          <StatCard
            icon={ICON.clock}
            color={C.gold}
            label="First week"
            value={weeks.length ? shortDay(weeks[weeks.length - 1]) : "-"}
          />
          <StatCard
            icon={ICON.check}
            color={C.green}
            label="Latest week"
            value={weeks.length ? shortDay(weeks[0]) : "-"}
          />
        </div>
        {weeks.length === 0 ? (
          <Panel>
            <p className="text-sm text-muted">No photos uploaded yet.</p>
          </Panel>
        ) : (
          <>
            {firstFront && lastFront && firstFront.id !== lastFront.id ? (
              <Panel>
                <CardHead
                  icon={ICON.camera}
                  color={C.pink}
                  title="First and latest, front"
                  sub={`${shortDay(firstFront.week_start)} and ${shortDay(lastFront.week_start)}`}
                />
                <div className="grid max-w-md grid-cols-2 gap-3">
                  {photo(firstFront, "front", firstFront.week_start, "First")}
                  {photo(lastFront, "front", lastFront.week_start, "Latest")}
                </div>
              </Panel>
            ) : null}
            <Panel>
              <CardHead icon={ICON.calendar} color={C.blue} title="Every week" />
              <div className="grid gap-5">
                {weeks.map((wk) => (
                  <section key={wk}>
                    <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
                      Week of {shortDay(wk)}
                      <span className="h-px flex-1 bg-[#eef0f5]" aria-hidden="true" />
                      <span className="normal-case tracking-normal">
                        {list.filter((x) => x.week_start === wk).length} of 4
                      </span>
                    </h3>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      {POSES.map((pose) =>
                        photo(
                          list.find((x) => x.week_start === wk && x.pose === pose),
                          pose,
                          wk,
                        ),
                      )}
                    </div>
                  </section>
                ))}
              </div>
            </Panel>
          </>
        )}
      </>
    );
  }

  /* ---------------------------------------------------------------- notes */
  const { data: notes } = await supabase
    .from("client_notes")
    .select("id,author_id,body,created_at")
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .limit(50);
  const list = (notes ?? []) as {
    id: string;
    author_id: string | null;
    body: string;
    created_at: string;
  }[];
  const { data: authors } = list.length
    ? await db
        .from("profiles")
        .select("user_id,first_name,last_name")
        .in("user_id", [
          ...new Set(list.map((n) => n.author_id).filter(Boolean)),
        ] as string[])
    : { data: [] };
  const who = new Map(
    ((authors ?? []) as { user_id: string; first_name: string; last_name: string }[]).map(
      (a) => [a.user_id, `${a.first_name} ${a.last_name}`],
    ),
  );
  return (
    <>
      {head}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:sticky lg:top-4 lg:self-start">
          <CardHead
            icon={ICON.note}
            color={C.gold}
            title="Add a private note"
            sub="Staff only. The member never sees notes."
          />
          <form action={addClientNote.bind(null, id)} className="flex flex-col gap-2">
            <textarea
              name="body"
              rows={5}
              maxLength={2000}
              required
              placeholder="For example: prefers morning sessions, knee needs low-impact alternatives"
              className={`${aInput} py-2`}
            />
            <ABtn variant="primary" className="self-start">
              Add note
            </ABtn>
          </form>
        </Panel>
        <Panel className="lg:col-span-2">
          <CardHead
            icon={ICON.users}
            color={C.blue}
            title="Notes"
            sub={`${list.length} ${list.length === 1 ? "note" : "notes"}, newest first`}
          />
          {list.length ? (
            <ul className="grid gap-2">
              {list.map((n, i) => {
                const name = (n.author_id && who.get(n.author_id)) || "Staff";
                return (
                  <li key={n.id} className="flex gap-3 rounded-xl bg-[#f7f8fb] p-3">
                    <span
                      className="grid size-9 shrink-0 place-items-center rounded-full font-display text-sm text-white"
                      style={{
                        background: [C.violet, C.blue, C.pink, C.green, C.orange][i % 5],
                      }}
                      aria-hidden="true"
                    >
                      {name.charAt(0)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        <b className="text-brand">{name}</b>
                        <span className="text-muted">
                          {new Date(n.created_at).toLocaleString("en-CA", {
                            timeZone: "America/Vancouver",
                          })}
                        </span>
                        {n.author_id === me.id || roles.includes("owner") ? (
                          <form
                            action={deleteClientNote.bind(null, id, n.id)}
                            className="ml-auto"
                          >
                            <button className="font-bold text-danger underline">
                              Delete
                            </button>
                          </form>
                        ) : null}
                      </div>
                      <p className="mt-1 whitespace-pre-line text-sm">{n.body}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">No notes yet.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
