import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AUTOMATION_TRIGGERS,
  CRM_SOURCES,
  CRM_STAGES,
  automationDays,
  renderCampaign,
  stageLabel,
  type AutomationStep,
} from "@ck/core";
import { StepPicture } from "@/components/admin/StepPicture";
import { BodyField } from "@/components/admin/BodyField";
import { EmailHeader } from "@/components/admin/EmailTabs";
import { LineIcon, STAT_ICONS } from "@/components/admin/StatCard";
import { ABtn, Flash, Panel, Status, aInput } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin";
import { LEAD_EMAIL_REASON, type AutomationRow } from "@/lib/automations";
import { imageUrlOf, siteBase } from "@/lib/email/campaign";
import { mailingAddress } from "@/lib/email/mailing";
import { CRM_ROLES } from "@/lib/leads";
import { deleteAutomation, enrollExisting, saveAutomation, testStep } from "../actions";

export const metadata: Metadata = { title: "Automation" };

const ERR: Record<string, string> = {
  trigger: "Choose when it starts.",
  tag: "Choose the tag.",
  stage: "Choose the stage.",
  steps: "Add at least one email with a subject and a message.",
  save: "Could not save. Try again.",
  inactive: "Switch the automation on and save first.",
  test: "The test email could not be sent.",
};

export default async function AutomationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    saved?: string;
    error?: string;
    enrolled?: string;
    test?: string;
  }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { db } = await requireStaff([...CRM_ROLES]);
  let a: AutomationRow | null = null;
  if (id !== "new") {
    if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
    const { data } = await db
      .from("crm_automations")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (!data) notFound();
    a = data as AutomationRow;
  }
  const { data: tags } = await db.from("member_tags").select("id,name").order("name");
  const steps: Partial<AutomationStep>[] = [...(a?.steps ?? [])];
  while (steps.length < Math.max(5, (a?.steps?.length ?? 0) + 1) && steps.length < 10)
    steps.push({ delay_days: steps.length ? 3 : 0 });
  const site = siteBase();
  const address = await mailingAddress(db);
  const previewOf = (s: Partial<AutomationStep>) =>
    renderCampaign(
      {
        subject: s.subject ?? "",
        preheader: "",
        heading: s.heading || s.subject || "",
        body: s.body ?? "",
        imageUrl: imageUrlOf(s.image_path ?? null),
        ctaLabel: s.cta_label ?? "",
        ctaUrl: s.cta_url ?? "",
      },
      { name: "Priya" },
      {
        siteUrl: site,
        mailingAddress: address,
        unsubscribeUrl: `${site}/unsubscribe-sample`,
        reason: LEAD_EMAIL_REASON,
      },
    ).html;
  const field = `${aInput} mt-1 font-normal`;
  const t = a?.trigger_type ?? "tag_added";
  const saved = (a?.steps ?? []).filter((x) => x.subject);
  const days = automationDays(saved);
  const { data: runRows } = a
    ? await db
        .from("crm_automation_runs")
        .select("step,status")
        .eq("automation_id", a.id)
        .limit(50000)
    : { data: [] };
  const runs = (runRows ?? []) as { step: number; status: string }[];
  const waiting = (i: number) =>
    runs.filter((r) => r.status === "active" && r.step === i).length;
  const tagName = ((tags ?? []) as { id: string; name: string }[]).find(
    (x) => x.id === a?.trigger_value,
  )?.name;
  const startsWhen = !a
    ? "Choose below"
    : a.trigger_type === "tag_added"
      ? `The tag “${tagName ?? "?"}” is added`
      : a.trigger_type === "stage"
        ? `They move to ${stageLabel(a.trigger_value)}`
        : a.trigger_type === "new_lead"
          ? `A new lead arrives${a.trigger_value ? ` from ${CRM_SOURCES.find((x) => x.key === a.trigger_value)?.label ?? a.trigger_value}` : ""}`
          : (AUTOMATION_TRIGGERS.find((x) => x.key === a.trigger_type)?.label ??
            a.trigger_type);
  const COLORS = [
    "#5B4BD6",
    "#2E7FC0",
    "#D9578A",
    "#2F8A4E",
    "#D9772A",
    "#C79A3B",
    "#141B36",
  ];
  return (
    <>
      <EmailHeader on="automations" />
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/admin/emails/series"
          className="text-sm font-bold text-brand underline"
        >
          ← All automations
        </Link>
        <h2 className="font-display text-2xl text-brand">
          {a ? a.name : "New automation"}
        </h2>
        {a ? (
          <Status tone={a.active ? "ok" : "mute"}>{a.active ? "On" : "Off"}</Status>
        ) : null}
      </div>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.enrolled ? (
        <Flash>
          {sp.enrolled} people already matching were added. Their emails go out within 15
          minutes.
        </Flash>
      ) : null}
      {sp.test ? <Flash>Test sent to {sp.test}.</Flash> : null}
      {sp.error ? <Flash bad>{ERR[sp.error] ?? "Something went wrong."}</Flash> : null}

      <div className="grid items-start gap-4 lg:grid-cols-[360px_1fr]">
        <section
          aria-label="How it runs"
          className="rounded-2xl bg-page p-4 lg:sticky lg:top-4"
        >
          <h3 className="mb-3 text-sm font-bold text-brand">How it runs</h3>
          <ol className="flex flex-col items-stretch">
            <li className="flex items-center gap-3 rounded-2xl bg-brand p-3 text-white">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-on-accent">
                <LineIcon d={STAT_ICONS.bolt} />
              </span>
              <span>
                <b className="block text-sm">Starts</b>
                <span className="text-xs text-white/75">{startsWhen}</span>
              </span>
            </li>
            {saved.map((x, i) => (
              <li key={i} className="flex flex-col items-center">
                <span className="h-4 w-0.5 bg-[#d7dbe5]" />
                <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-[#e2c98e] bg-[#f6eedc] px-3 py-1 text-xs font-bold text-[#7a5c17]">
                  <LineIcon d={STAT_ICONS.clock} className="size-3.5" />
                  {x.delay_days
                    ? `Wait ${x.delay_days} day${x.delay_days === 1 ? "" : "s"}`
                    : "Straight away"}
                </span>
                <span className="h-4 w-0.5 bg-[#d7dbe5]" />
                <a
                  href={`#email-${i}`}
                  className="flex w-full items-center gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-[#e6e9f0] hover:ring-accent"
                >
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-xl text-white"
                    style={{ background: COLORS[i % COLORS.length] }}
                  >
                    <LineIcon d={STAT_ICONS.mail} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block text-sm text-brand">
                      Day {days[i]} · Email {i + 1}
                    </b>
                    <span className="block truncate text-xs text-muted">{x.subject}</span>
                    {x.skip_if ? (
                      <span className="mt-0.5 inline-block rounded-full bg-[#f6eedc] px-2 text-[10px] font-bold text-[#8a6a1f]">
                        Skipped if{" "}
                        {x.skip_if === "joined"
                          ? "they joined the app"
                          : "they are a CK Member"}
                      </span>
                    ) : null}
                  </span>
                  {a ? (
                    <span className="shrink-0 text-right text-[11px] text-muted">
                      <b className="block text-sm text-brand">{waiting(i)}</b>waiting
                    </span>
                  ) : null}
                </a>
              </li>
            ))}
            <li className="flex flex-col items-center">
              <span className="h-4 w-0.5 bg-[#d7dbe5]" />
              <a
                href={`#email-${saved.length}`}
                className="grid size-8 place-items-center rounded-full border border-dashed border-[#b8bfcf] bg-white text-lg text-muted"
                aria-label="Add an email"
              >
                +
              </a>
              <span className="h-4 w-0.5 bg-[#d7dbe5]" />
              <span className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-[#cfd5e1] bg-white p-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#2F8A4E] text-white">
                  <LineIcon d={STAT_ICONS.stop} />
                </span>
                <span>
                  <b className="block text-sm text-brand">Ends</b>
                  <span className="text-xs text-muted">
                    After the last email, or when they reach{" "}
                    {(a?.stop_stages ?? ["client", "lost"]).map(stageLabel).join(" or ")}
                  </span>
                </span>
              </span>
            </li>
          </ol>
          <p className="mt-3 text-center text-xs text-muted">
            {saved.length} emails over {days[days.length - 1] ?? 0} days. Tap an email to
            edit it.
          </p>
        </section>
        <form action={saveAutomation.bind(null, id)} className="grid gap-4">
          <Panel title="When it starts">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-brand sm:col-span-2">
                Name (only you see it)
                <input
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={a?.name ?? ""}
                  placeholder="Winter Challenge follow-up"
                  className={field}
                />
              </label>
              <label className="text-xs font-bold text-brand">
                Start when
                <select name="trigger_type" defaultValue={t} className={field}>
                  {AUTOMATION_TRIGGERS.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-brand">
                Which tag (for &quot;A tag is added&quot;)
                <select
                  name="trigger_tag"
                  defaultValue={t === "tag_added" ? a?.trigger_value : ""}
                  className={field}
                >
                  <option value="">Choose a tag</option>
                  {((tags ?? []) as { id: string; name: string }[]).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-brand">
                Which stage (for &quot;Moves to a stage&quot;)
                <select
                  name="trigger_stage"
                  defaultValue={t === "stage" ? a?.trigger_value : ""}
                  className={field}
                >
                  <option value="">Choose a stage</option>
                  {CRM_STAGES.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-brand">
                Which source (for &quot;A new lead arrives&quot;)
                <select
                  name="trigger_source"
                  defaultValue={t === "new_lead" ? a?.trigger_value : ""}
                  className={field}
                >
                  <option value="">Any source</option>
                  {CRM_SOURCES.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <fieldset className="mt-3">
              <legend className="text-xs font-bold text-brand">
                Stop the emails when they reach
              </legend>
              <div className="mt-1 flex flex-wrap gap-3 text-sm">
                {CRM_STAGES.map((x) => (
                  <label key={x.key} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      name="stop_stage"
                      value={x.key}
                      defaultChecked={(a?.stop_stages ?? ["client", "lost"]).includes(
                        x.key,
                      )}
                      className="size-4 accent-brand"
                    />
                    {x.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="mt-3 flex items-center gap-2 text-sm font-bold text-brand">
              <input
                type="checkbox"
                name="active"
                defaultChecked={a?.active ?? false}
                className="size-5 accent-brand"
              />
              On (send emails)
            </label>
          </Panel>

          {steps.map((s, i) => (
            <div key={i} id={`email-${i}`} className="scroll-mt-4">
              <Panel
                title={`Email ${i + 1}${s.subject ? ` · day ${automationDays(steps.slice(0, i + 1))[i]}` : " (leave the subject empty to skip it)"}`}
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold text-brand">
                    {i === 0
                      ? "Days after they start (0 = straight away)"
                      : "Days after the previous email"}
                    <input
                      type="number"
                      name={`s${i}_delay`}
                      min={0}
                      max={365}
                      defaultValue={s.delay_days ?? 0}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-bold text-brand">
                    Subject
                    <input
                      name={`s${i}_subject`}
                      maxLength={150}
                      defaultValue={s.subject ?? ""}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-bold text-brand sm:col-span-2">
                    Who gets this email
                    <select
                      name={`s${i}_skip`}
                      defaultValue={s.skip_if ?? ""}
                      className={field}
                    >
                      <option value="">Everyone in the series</option>
                      <option value="joined">Only if they have NOT joined the app</option>
                      <option value="member">Only if they are NOT a CK member</option>
                    </select>
                  </label>
                  <label className="text-xs font-bold text-brand sm:col-span-2">
                    Heading (optional, big text at the top)
                    <input
                      name={`s${i}_heading`}
                      maxLength={150}
                      defaultValue={s.heading ?? ""}
                      className={field}
                    />
                  </label>
                  <p className="-mb-2 text-xs font-bold text-brand sm:col-span-2">
                    Message ({"{{name}}"} = their first name)
                  </p>
                  <div className="sm:col-span-2">
                    <BodyField name={`s${i}_body`} defaultValue={s.body ?? ""} />
                  </div>
                  <StepPicture
                    name={`s${i}_image`}
                    path={s.image_path ?? ""}
                    url={imageUrlOf(s.image_path ?? null)}
                  />
                  <label className="text-xs font-bold text-brand">
                    Button text (optional)
                    <input
                      name={`s${i}_cta_label`}
                      maxLength={40}
                      defaultValue={s.cta_label ?? ""}
                      placeholder="Book a free consultation"
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-bold text-brand">
                    Button link (https://…)
                    <input
                      name={`s${i}_cta_url`}
                      maxLength={500}
                      defaultValue={s.cta_url ?? ""}
                      placeholder="https://chardikalafitness.com/consult"
                      className={field}
                    />
                  </label>
                </div>
                {s.subject && s.body ? (
                  <details className="mt-3">
                    <summary className="min-h-10 cursor-pointer text-xs font-bold text-brand underline">
                      Preview this email (as last saved)
                    </summary>
                    <iframe
                      title={`Preview of email ${i + 1}`}
                      srcDoc={previewOf(s)}
                      sandbox=""
                      loading="lazy"
                      className="mt-2 h-[600px] w-full rounded-xl border border-line bg-white"
                    />
                  </details>
                ) : null}
              </Panel>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <ABtn variant="primary">Save automation</ABtn>
          </div>
        </form>
      </div>

      {a ? (
        <Panel title="More">
          <div className="flex flex-wrap gap-2">
            {(a.steps ?? []).map((s, i) => (
              <form key={i} action={testStep.bind(null, a.id, i)}>
                <ABtn>Send email {i + 1} to me</ABtn>
              </form>
            ))}
            {a.trigger_type === "tag_added" || a.trigger_type === "stage" ? (
              <form action={enrollExisting.bind(null, a.id)}>
                <ABtn>Also start it for people who already match</ABtn>
              </form>
            ) : null}
            <form action={deleteAutomation.bind(null, a.id)}>
              <ABtn variant="danger">Delete</ABtn>
            </form>
          </div>
          <p className="mt-2 text-xs text-muted">
            Normally it only starts for people who get the tag or stage from now on. The
            middle button adds everyone who already has it (only those we may email will
            get anything).
          </p>
        </Panel>
      ) : null}
    </>
  );
}
