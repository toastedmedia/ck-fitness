import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DEFAULT_DAILY_PLAN, parseDailyPlan, renderCampaign, stageLabel } from "@ck/core";
import { CampaignResults } from "@/components/admin/CampaignResults";
import { ABtn, aInput, Flash, H1, Panel } from "@/components/admin/ui";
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
        .select("name,active")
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
  return (
    <>
      <Link
        href="/admin/emails/campaigns"
        className="text-sm font-bold text-brand underline"
      >
        ← Campaigns
      </Link>
      <H1 sub={`Subject: ${c.subject}`}>{c.name}</H1>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.unscheduled ? (
        <Flash>Taken off the schedule. It is a draft again.</Flash>
      ) : null}
      {scheduledFor ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#f6eedc] p-4 text-sm text-[#6f5712]">
          <b>
            {sp.scheduled ? "Scheduled. " : ""}It goes out{" "}
            {new Date(scheduledFor).toLocaleString("en-CA", {
              timeZone: "America/Vancouver",
              weekday: "long",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}{" "}
            (Vancouver time).
          </b>
          <form action={unscheduleCampaign.bind(null, id)} className="ml-auto">
            <ABtn>Take off the schedule</ABtn>
          </form>
        </div>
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
      <Panel title="Status">
        <p className="text-sm">
          <b className="capitalize text-brand">{c.status}</b>
          {draft ? (
            <>
              {" "}
              · about <b>{estimate}</b> {unit}
              {estimate === 1 ? "" : "s"} would receive it
            </>
          ) : (
            <>
              {" "}
              · {c.sent} sent, {c.failed} failed, {c.total} planned
            </>
          )}
        </p>
        <p className="mt-1 text-sm">
          Who gets it: <b>{who}</b>.
        </p>
        {leads ? (
          <p className="mt-1 text-sm">
            Speed:{" "}
            <b>
              {plan
                ? `${plan.join(", ")} a day (the last number repeats), 9 am to 7 pm Vancouver time`
                : "all at once"}
            </b>
            .{allowance !== null ? ` Room to send right now: ${allowance}.` : ""}
          </p>
        ) : null}
        {followUp ? (
          <p className="mt-1 text-sm">
            Then follow-up emails: <b>{followUp.name}</b>
            {followUp.active ? (
              "."
            ) : (
              <span className="text-danger">
                {" "}
                is switched OFF. Switch it on before sending, or no follow-ups start.
              </span>
            )}
          </p>
        ) : null}
        {sending && c.paused_at ? (
          <p className="mt-2 rounded-xl border-2 border-danger p-3 text-sm" role="status">
            {c.paused_reason ?? "Paused."}
          </p>
        ) : null}
        {sending && waitingNote ? (
          <p className="mt-2 text-xs text-muted">
            Last try was held back and will be tried again: {waitingNote}
          </p>
        ) : null}
        {leads && sending ? (
          <form
            action={setDailyPlan.bind(null, id)}
            className="mt-3 flex flex-wrap items-end gap-2"
          >
            <label className="flex flex-col gap-1 text-xs font-bold text-brand">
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
        {reach?.people.length ? (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs font-bold text-brand underline">
              See who ({reach.total})
            </summary>
            <ul className="mt-2 max-h-56 overflow-y-auto text-xs">
              {reach.people.map((p) => (
                <li key={p.email + p.name} className="py-0.5">
                  {p.name} <span className="text-muted">{p.email}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {draft ? (
            <>
              <Link
                href={`/admin/emails/${id}/edit?step=4`}
                className="inline-flex min-h-10 items-center rounded-xl bg-brand px-4 text-xs font-bold text-on-brand"
              >
                Continue: review and send
              </Link>
              <Link
                href={`/admin/emails/${id}/edit?step=2`}
                className="inline-flex min-h-10 items-center rounded-button border border-[#dfe3ec] px-4 text-xs font-bold text-brand"
              >
                Edit the email
              </Link>
              <form action={sendCampaignTest.bind(null, id)}>
                <ABtn>Send a test to me</ABtn>
              </form>
            </>
          ) : null}
          {leads && sending ? (
            <form action={(c.paused_at ? resumeCampaign : pauseCampaign).bind(null, id)}>
              <ABtn variant={c.paused_at ? "primary" : undefined}>
                {c.paused_at ? "Resume" : "Pause"}
              </ABtn>
            </form>
          ) : null}
          {sending ? (
            <form action={cancelCampaign.bind(null, id)}>
              <ABtn variant="danger">Stop sending</ABtn>
            </form>
          ) : null}
          <form action={duplicateCampaign.bind(null, id)}>
            <ABtn>Duplicate</ABtn>
          </form>
          {draft || c.status === "cancelled" ? (
            <form action={deleteCampaign.bind(null, id)}>
              <ABtn variant="danger">Delete</ABtn>
            </form>
          ) : null}
        </div>
        {draft && sp.confirm ? (
          <form
            action={launchCampaign.bind(null, id)}
            className="mt-3 rounded-xl border-2 border-danger p-3"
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
      </Panel>
      {leads && !address ? (
        <Flash bad>
          Add the studio mailing address in Admin → Settings: marketing emails in Canada
          need it.
        </Flash>
      ) : null}
      {results ? (
        <CampaignResults
          campaignId={id}
          rows={results}
          show={sp.show}
          deliveryKnown={Boolean(process.env.RESEND_WEBHOOK_SECRET)}
        />
      ) : null}
      <Panel title="Preview">
        <p className="text-xs text-muted">
          Subject: <b className="text-brand">{e.subject}</b>
        </p>
        <iframe
          title="Email preview"
          srcDoc={e.html}
          sandbox=""
          className="mt-2 h-[560px] w-full rounded-xl border border-line bg-white"
        />
      </Panel>
    </>
  );
}
