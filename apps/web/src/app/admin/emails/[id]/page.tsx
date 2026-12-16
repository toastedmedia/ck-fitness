import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  automationDays,
  DEFAULT_DAILY_PLAN,
  parseDailyPlan,
  renderCampaign,
  resultTotals,
  stageLabel,
  type AutomationStep,
} from "@ck/core";
import { CampaignResults } from "@/components/admin/CampaignResults";
import { EmailHeader } from "@/components/admin/EmailTabs";
import { LineIcon, STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { ABtn, aInput, Flash, Panel } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import {
  allowanceNow,
  audiencePeople,
  usesNewsConsent,
  imageUrlOf,
  siteBase,
  toCampaign,
  type CampaignRow,
} from "@/lib/email/campaign";
import { mailingAddress } from "@/lib/email/mailing";
import { campaignResults } from "@/lib/email/results";
import { emailConfigured } from "@/lib/email/send";
import {
  cancelCampaign,
  deleteCampaign,
  duplicateCampaign,
  launchCampaign,
  pauseCampaign,
  resumeCampaign,
  sendCampaignTest,
  setDailyPlan,
  unscheduleCampaign,
} from "../../actions";

export const metadata: Metadata = { title: "Email" };

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    saved?: string;
    test?: string;
    started?: string;
    error?: string;
    confirm?: string;
    show?: string;
    scheduled?: string;
    unscheduled?: string;
  }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, db } = await requireStaff(OPS);
  const { data } = await supabase
    .from("email_campaigns")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const c = data as CampaignRow;
  const site = siteBase();
  const address = await mailingAddress(db);
  const e = renderCampaign(
    { ...toCampaign(c), imageUrl: imageUrlOf(c.image_path) },
    { name: "Priya" },
    {
      siteUrl: site,
      mailingAddress: address,
      unsubscribeUrl: `${site}/unsubscribe-sample`,
      reason: usesNewsConsent(c.audience ?? {})
        ? "You are getting this because you get news about trainings and the app."
        : undefined,
    },
  );
  const reach = c.status === "draft" ? await audiencePeople(db, c.audience ?? {}) : null;
  const estimate = reach?.total ?? null;
  // Plain-English summary of who gets it.
  const a = c.audience ?? {};
  const trainingId = a.has_training ?? a.lacks_training ?? a.training;
  const { data: tp } = trainingId
    ? await db.from("programs").select("title").eq("id", trainingId).maybeSingle()
    : { data: null };
  const { data: tg } = a.tag_id
    ? await db.from("member_tags").select("name").eq("id", a.tag_id).maybeSingle()
    : { data: null };
  const leadTagIds = [...(a.lead_tags ?? []), ...(a.lead_exclude ?? [])];
  const { data: ltg } = leadTagIds.length
    ? await db.from("member_tags").select("id,name").in("id", leadTagIds)
    : { data: [] };
  const tagNames = (ids: string[] = []) =>
    ids
      .map(
        (i) =>
          ((ltg ?? []) as { id: string; name: string }[]).find((t) => t.id === i)?.name,
      )
      .filter(Boolean)
      .join(", ");
  const who =
    a.kind === "leads"
      ? [
          "Leads",
          a.lead_tags?.length ? `tagged ${tagNames(a.lead_tags)}` : "(all)",
          a.lead_stages?.length ? `in ${a.lead_stages.map(stageLabel).join(", ")}` : "",
          a.lead_exclude?.length ? `except ${tagNames(a.lead_exclude)}` : "",
          a.lead_joined === "no" ? "who have NOT joined the app" : "",
          a.lead_joined === "yes" ? "who have joined the app" : "",
          "(only those we may email)",
        ]
          .filter(Boolean)
          .join(" ")
      : [
          a.plan === "free"
            ? "Free members"
            : a.plan === "member"
              ? "CK Members"
              : "Everyone",
          a.setup === "not_done"
            ? "who signed up (email confirmed) but did NOT finish setup"
            : "",
          a.setup === "done" ? "who finished setup" : "",
          a.has_training ? `who have ${tp?.title ?? "the training"}` : "",
          a.lacks_training ? `who do NOT have ${tp?.title ?? "the training"}` : "",
          a.given_only ? `given ${tp?.title ?? "the training"}` : "",
          tg?.name ? `tagged ${tg.name}` : "",
          usesNewsConsent(a)
            ? '(with "New trainings and content" on)'
            : "(who turned on Offers and news)",
        ]
          .filter(Boolean)
          .join(" ");
  const leads = a.kind === "leads";
  const { data: followUp } = a.follow_up
    ? await db
        .from("crm_automations")
        .select("name,active,steps")
        .eq("id", a.follow_up)
        .maybeSingle()
    : { data: null };
  const unit = leads ? "lead" : "member";
  const draft = c.status === "draft";
  const sending = c.status === "sending";
  const plan = parseDailyPlan(a.daily_plan);
  const results = leads && !draft ? await campaignResults(db, id) : null;
  const allowance = leads && sending && !c.paused_at ? await allowanceNow(db, c) : null;
  const waitingNote = results?.find((r) => r.status === "pending" && r.note)?.note;
  const scheduledFor = draft
    ? ((c as CampaignRow & { scheduled_for?: string | null }).scheduled_for ?? null)
    : null;

  // The state in one word, with its colour.
  const state = scheduledFor
    ? { label: "Scheduled", color: "#C79A3B" }
    : draft
      ? { label: "Draft", color: "#8a90a6" }
      : sending && c.paused_at
        ? { label: "Paused", color: "#D9772A" }
        : sending
          ? { label: "Sending", color: "#2E7FC0" }
          : c.status === "sent"
            ? { label: "Sent", color: "#2F8A4E" }
            : { label: "Stopped", color: "#D9578A" };
  const planned = draft ? (estimate ?? 0) : c.total;
  const pctSent = c.total ? Math.min(100, Math.round((c.sent / c.total) * 100)) : 0;
  const left = Math.max(0, c.total - c.sent - c.failed);
  const t = results ? resultTotals(results) : null;
  const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "");
  const steps = ((followUp?.steps ?? []) as AutomationStep[]).filter(Boolean);
  const stepDays = automationDays(steps);
  const vanDate = (iso: string) =>
    new Date(iso).toLocaleString("en-CA", {
      timeZone: "America/Vancouver",
      weekday: "long",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  const heroBtn =
    "inline-flex min-h-10 items-center rounded-xl bg-white/12 px-4 text-xs font-bold text-white ring-1 ring-white/20 hover:bg-white/20";

  return (
    <>
      <EmailHeader on="campaigns" />
      <Link
        href="/admin/emails/campaigns"
        className="text-sm font-bold text-brand underline"
      >
        ← Campaigns
      </Link>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.unscheduled ? (
        <Flash>Taken off the schedule. It is a draft again.</Flash>
      ) : null}
      {sp.test ? (
        <Flash>Test sent to {sp.test}. Check your inbox (and spam).</Flash>
      ) : null}
      {sp.started ? (
        <Flash>
          Sending is on for {sp.started} {sp.started === "1" ? "person" : "people"}.{" "}
          {plan
            ? "It goes out day by day, between 9 am and 7 pm Vancouver time."
            : "Big lists finish in the background within a few minutes."}
        </Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>
          {sp.error === "send"
            ? "Email sending is not connected (RESEND_API_KEY) or the test failed."
            : "Something went wrong. Try again."}
        </Flash>
      ) : null}
      {!emailConfigured() ? (
        <Flash bad>RESEND_API_KEY is not set in Vercel yet.</Flash>
      ) : null}

      {/* Status hero */}
      <section className="overflow-hidden rounded-2xl bg-brand text-white shadow-[0_8px_30px_rgba(20,27,54,0.18)]">
        <div className="flex flex-wrap items-start gap-5 p-5 sm:p-6">
          <span
            className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent"
            aria-hidden="true"
          >
            <LineIcon d={STAT_ICONS.send} className="size-7" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/60">
              Campaign
            </p>
            <h2 className="font-display text-[26px] leading-tight">{c.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-white/75">
              <span
                className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white"
                style={{ background: state.color }}
              >
                {state.label}
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold">
                {leads ? "To leads" : "To app members"}
              </span>
              <span className="min-w-0 truncate">Subject: {c.subject}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {draft ? (
              <>
                <Link
                  href={`/admin/emails/${id}/edit?step=4`}
                  className="inline-flex min-h-10 items-center rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:brightness-105"
                >
                  Continue: review and send
                </Link>
                <Link href={`/admin/emails/${id}/edit?step=2`} className={heroBtn}>
                  Edit the email
                </Link>
                <form action={sendCampaignTest.bind(null, id)}>
                  <button className={heroBtn}>Send a test to me</button>
                </form>
              </>
            ) : null}
            {leads && sending ? (
              <form
                action={(c.paused_at ? resumeCampaign : pauseCampaign).bind(null, id)}
              >
                <button
                  className={
                    c.paused_at
                      ? "inline-flex min-h-10 items-center rounded-xl bg-accent px-4 text-xs font-bold text-on-accent"
                      : heroBtn
                  }
                >
                  {c.paused_at ? "Resume" : "Pause"}
                </button>
              </form>
            ) : null}
            {sending ? (
              <form action={cancelCampaign.bind(null, id)}>
                <button className="inline-flex min-h-10 items-center rounded-xl bg-[#D9578A] px-4 text-xs font-bold text-white">
                  Stop sending
                </button>
              </form>
            ) : null}
            <form action={duplicateCampaign.bind(null, id)}>
              <button className={heroBtn}>Duplicate</button>
            </form>
            {draft || c.status === "cancelled" ? (
              <form action={deleteCampaign.bind(null, id)}>
                <button className="inline-flex min-h-10 items-center rounded-xl bg-white/12 px-4 text-xs font-bold text-[#ffb3c8] ring-1 ring-[#ffb3c8]/50 hover:bg-white/20">
                  Delete
                </button>
              </form>
            ) : null}
          </div>
        </div>
        <div className="border-t border-white/10 bg-white/5 px-5 py-4 sm:px-6">
          {draft ? (
            <p className="text-sm">
              {scheduledFor ? (
                <>
                  <b>
                    {sp.scheduled ? "Scheduled. " : ""}It goes out {vanDate(scheduledFor)}
                  </b>{" "}
                  (Vancouver time) to about <b>{estimate}</b> {unit}
                  {estimate === 1 ? "" : "s"}.
                </>
              ) : (
                <>
                  Not sent yet. About <b>{estimate}</b> {unit}
                  {estimate === 1 ? "" : "s"} would receive it.
                </>
              )}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span>
                  <b className="font-display text-xl">{c.sent}</b> of {c.total} sent
                  {c.failed ? ` · ${c.failed} failed` : ""}
                </span>
                <span className="text-white/70">{pctSent}%</span>
              </div>
              <div
                className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/15"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pctSent}
                aria-label="Sent so far"
              >
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${pctSent}%` }}
                />
              </div>
            </>
          )}
          {scheduledFor ? (
            <form action={unscheduleCampaign.bind(null, id)} className="mt-3">
              <button className={heroBtn}>Take off the schedule</button>
            </form>
          ) : null}
        </div>
      </section>

      {draft && sp.confirm ? (
        <form
          action={launchCampaign.bind(null, id)}
          className="rounded-2xl border-2 border-danger bg-white p-4 shadow-sm"
        >
          <p className="text-sm">
            This will email about <b>{estimate}</b> {unit}
            {estimate === 1 ? "" : "s"}
            {plan ? `, ${plan[0]} on the first day,` : ""} and sent emails cannot be
            undone. Have you sent yourself a test?
          </p>
          <div className="mt-2 flex gap-2">
            <ABtn variant="primary">Yes, send now</ABtn>
            <Link
              href={`/admin/emails/${id}`}
              className="inline-flex min-h-10 items-center rounded-button border border-[#dfe3ec] px-4 text-xs font-bold text-brand"
            >
              Cancel
            </Link>
          </div>
        </form>
      ) : null}
      {sending && c.paused_at ? (
        <p
          className="rounded-xl border-l-4 border-[#D9772A] bg-[#fdf1e6] p-3 text-sm font-semibold text-[#8a4a12]"
          role="status"
        >
          {c.paused_reason ?? "Paused."}
        </p>
      ) : null}
      {leads && !address ? (
        <Flash bad>
          Add the studio mailing address in Admin → Settings: marketing emails in Canada
          need it.
        </Flash>
      ) : null}

      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {draft ? (
          <>
            <StatCard
              icon={STAT_ICONS.users}
              color="#5B4BD6"
              label="Would receive"
              value={estimate ?? 0}
              note={<span className="text-muted">{unit}s right now</span>}
            />
            <StatCard
              icon={STAT_ICONS.bolt}
              color="#2E7FC0"
              label="Speed"
              value={plan ? plan[0] : "All"}
              note={
                <span className="text-muted">
                  {plan ? "on the first day" : "at once"}
                </span>
              }
            />
            <StatCard
              icon={STAT_ICONS.mail}
              color="#D9578A"
              label="Follow-up emails"
              value={steps.length}
              note={
                <span className="text-muted">
                  {followUp ? followUp.name : "None chosen"}
                </span>
              }
            />
            <StatCard
              icon={STAT_ICONS.clock}
              color="#C79A3B"
              label="Goes out"
              value={scheduledFor ? "Set" : "-"}
              note={
                <span className="text-muted">
                  {scheduledFor ? vanDate(scheduledFor) : "When you press send"}
                </span>
              }
            />
          </>
        ) : (
          <>
            <StatCard
              icon={STAT_ICONS.send}
              color="#2E7FC0"
              label="Sent"
              value={c.sent}
              note={<span className="text-muted">of {planned} planned</span>}
            />
            {t ? (
              <>
                <StatCard
                  icon={STAT_ICONS.open}
                  color="#5B4BD6"
                  label="Opened (rough)"
                  value={t.opened}
                  note={<span className="text-muted">{pct(t.opened, t.sent)}</span>}
                />
                <StatCard
                  icon={STAT_ICONS.click}
                  color="#D9578A"
                  label="Clicked"
                  value={t.clicked}
                  note={<span className="text-muted">{pct(t.clicked, t.sent)}</span>}
                />
                <StatCard
                  icon={STAT_ICONS.user}
                  color="#2F8A4E"
                  label="Joined the app"
                  value={t.joined}
                  note={<span className="text-muted">{pct(t.joined, t.sent)}</span>}
                />
              </>
            ) : (
              <>
                <StatCard
                  icon={STAT_ICONS.clock}
                  color="#C79A3B"
                  label="Still to send"
                  value={left}
                  note={<span className="text-muted">{sending ? "queued" : "none"}</span>}
                />
                <StatCard
                  icon={STAT_ICONS.stop}
                  color="#D9578A"
                  label="Failed"
                  value={c.failed}
                  note={<span className="text-muted">{pct(c.failed, c.total)}</span>}
                />
                <StatCard
                  icon={STAT_ICONS.users}
                  color="#5B4BD6"
                  label="Planned"
                  value={c.total}
                  note={<span className="text-muted">{unit}s</span>}
                />
              </>
            )}
          </>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="grid content-start gap-4 lg:col-span-2">
          <Panel title="Who gets it">
            <div className="flex items-start gap-3 rounded-xl bg-[#f7f8fb] p-3">
              <span
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#5B4BD6] text-white"
                aria-hidden="true"
              >
                <LineIcon d={STAT_ICONS.users} />
              </span>
              <p className="text-sm font-semibold text-brand">{who}.</p>
            </div>
            {reach?.people.length ? (
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-bold text-brand underline">
                  See who ({reach.total})
                </summary>
                <ul className="mt-2 grid max-h-56 gap-1 overflow-y-auto text-xs">
                  {reach.people.map((p) => (
                    <li
                      key={p.email + p.name}
                      className="flex items-center gap-2 rounded-lg bg-[#f7f8fb] px-2 py-1.5"
                    >
                      <span
                        className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[10px] font-bold text-white"
                        aria-hidden="true"
                      >
                        {(p.name || p.email || "?").charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0 truncate">
                        <b className="text-brand">{p.name}</b>{" "}
                        <span className="text-muted">{p.email}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </Panel>

          {leads ? (
            <Panel title="Speed">
              <p className="text-sm">
                {plan ? (
                  <>
                    <b className="text-brand">{plan.join(", ")}</b> a day (the last number
                    repeats), 9 am to 7 pm Vancouver time.
                  </>
                ) : (
                  <b className="text-brand">All at once.</b>
                )}
              </p>
              {plan ? (
                <div className="mt-3 flex items-end gap-1.5" aria-hidden="true">
                  {plan.slice(0, 10).map((n, i) => (
                    <span key={i} className="flex flex-1 flex-col items-center gap-1">
                      <span
                        className="w-full rounded-t-md bg-[#2E7FC0]"
                        style={{
                          height: `${Math.max(6, Math.round((n / Math.max(...plan)) * 56))}px`,
                        }}
                      />
                      <span className="text-[10px] text-muted">D{i + 1}</span>
                    </span>
                  ))}
                </div>
              ) : null}
              {allowance !== null ? (
                <p className="mt-2 text-xs text-muted">
                  Room to send right now: <b className="text-brand">{allowance}</b>
                </p>
              ) : null}
              {sending && waitingNote ? (
                <p className="mt-2 text-xs text-muted">
                  Last try was held back and will be tried again: {waitingNote}
                </p>
              ) : null}
              {sending ? (
                <form
                  action={setDailyPlan.bind(null, id)}
                  className="mt-3 flex flex-wrap items-end gap-2"
                >
                  <label className="flex flex-1 flex-col gap-1 text-xs font-bold text-brand">
                    Emails per day (blank = all at once)
                    <input
                      name="daily_plan"
                      defaultValue={plan?.join(", ") ?? ""}
                      placeholder={DEFAULT_DAILY_PLAN}
                      className={aInput}
                    />
                  </label>
                  <ABtn>Save speed</ABtn>
                </form>
              ) : null}
            </Panel>
          ) : null}

          <Panel title="What happens next">
            {followUp ? (
              <>
                <p className="text-sm">
                  Everyone who gets this email starts the follow-up emails{" "}
                  <b className="text-brand">{followUp.name}</b>.
                </p>
                {!followUp.active ? (
                  <p className="mt-2 rounded-xl border-l-4 border-danger bg-[#fbeceb] p-2 text-xs font-semibold text-danger">
                    It is switched OFF. Switch it on before sending, or no follow-ups
                    start.
                  </p>
                ) : null}
                {steps.length ? (
                  <ol className="mt-3 grid gap-0">
                    <li className="flex items-start gap-3 pb-3">
                      <span className="mt-1 size-2.5 shrink-0 rounded-full bg-[#2E7FC0]" />
                      <span className="text-sm">
                        <b className="text-brand">Day 0</b> · this email
                      </span>
                    </li>
                    {steps.map((s, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-3 border-t border-[#eef0f5] py-2.5"
                      >
                        <span className="mt-1 size-2.5 shrink-0 rounded-full bg-[#D9578A]" />
                        <span className="min-w-0 text-sm">
                          <b className="text-brand">Day {stepDays[i]}</b> ·{" "}
                          {s.subject || "(no subject)"}
                          {s.skip_if ? (
                            <span className="ml-1 text-xs text-muted">
                              (skipped if {s.skip_if === "joined" ? "joined" : "a member"}
                              )
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : null}
                <Link
                  href={`/admin/emails/series/${a.follow_up}`}
                  className="mt-2 inline-block text-sm font-bold text-brand underline"
                >
                  Open the follow-up emails
                </Link>
              </>
            ) : (
              <p className="text-sm text-muted">
                Nothing else. No follow-up emails start after this one.
              </p>
            )}
          </Panel>
        </div>

        <Panel title="Preview" className="lg:col-span-3">
          <div className="rounded-xl bg-[#f7f8fb] px-3 py-2 text-xs text-muted">
            Subject: <b className="text-brand">{e.subject}</b>
          </div>
          <iframe
            title="Email preview"
            srcDoc={e.html}
            sandbox=""
            className="mt-2 h-[560px] w-full rounded-xl border border-line bg-white lg:h-[680px]"
          />
        </Panel>
      </div>

      {results ? (
        <CampaignResults
          campaignId={id}
          rows={results}
          show={sp.show}
          deliveryKnown={Boolean(process.env.RESEND_WEBHOOK_SECRET)}
        />
      ) : null}
    </>
  );
}
