"use client";
import { useEffect, useMemo, useState } from "react";
import {
  CRM_STAGES,
  DEFAULT_DAILY_PLAN,
  automationDays,
  parseDailyPlan,
  renderCampaign,
} from "@ck/core";
import { BlockEditor } from "@/components/admin/BlockEditor";
import { aInput } from "@/components/admin/ui";
import {
  previewCampaignAudience,
  resendConfirmationsToUnconfirmed,
  saveEmailTemplate,
} from "@/app/admin/actions";

export interface CampaignValues {
  name: string;
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  cta_label: string;
  cta_url: string;
  plan: string;
  tag: string;
  /** "news" = members with "New trainings and content" on; "offers" = Offers and news opt-ins. */
  consent: string;
  /** "any" | "has" | "lacks" */
  trainingMode: string;
  training: string;
  /** App members: "" = anyone, "done" = finished setup, "not_done" = signed up, setup not finished. */
  setup?: string;
  /** "members" (app accounts) or "leads" (Admin -> Leads contacts). */
  kind?: string;
  leadTags?: string[];
  leadExclude?: string[];
  leadStages?: string[];
  /** Leads: "" = everyone, "no" = not joined the app yet, "yes" = joined. */
  leadJoined?: string;
  /** Leads: the follow-up automation ("" = none). */
  followUp?: string;
  /** Leads follow-up: the earlier email and its results group (e.g. "not_opened"). */
  fromCampaign?: string;
  fromFilter?: string;
  fromLabel?: string;
  /** Leads: emails per day ("30, 100"); "" = all at once. */
  dailyPlan?: string;
}

export interface TemplateChoice {
  id: string;
  label: string;
  note: string;
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  cta_label: string;
  cta_url: string;
  image_path?: string | null;
  image_url?: string | null;
}

export interface AutomationChoice {
  id: string;
  name: string;
  active: boolean;
  steps: { delay_days?: number; subject?: string }[];
}

const STEPS = ["Who gets it", "Design the email", "Subject", "Review and send"];

const Field = ({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) => (
  <label className="block text-xs font-bold text-brand">
    {label}
    {hint ? <span className="block font-normal text-muted">{hint}</span> : null}
    <div className="mt-1 font-normal">{children}</div>
  </label>
);

const card = "rounded-[14px] border border-[#e3e5ee] bg-white p-5 ";

/** Small picture of a template: the real email, shrunk. */
export function Thumb({ html }: { html: string }) {
  return (
    <div className="relative h-44 overflow-hidden rounded-t-2xl bg-[#f6f7fb]">
      <iframe
        title="Template preview"
        srcDoc={html}
        sandbox=""
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-[880px] w-[600px] origin-top-left scale-[0.42] border-0 bg-white"
      />
    </div>
  );
}

/**
 * Create or edit a campaign in four steps: who gets it, the email (templates + block editor with a
 * live preview), the subject, then review and send (now, at a set time, or a few each day) with a
 * timeline of everything that will happen to one person.
 */
export function CampaignForm({
  action,
  initial,
  tags,
  trainings = [],
  imageUrl,
  siteUrl,
  mailingAddress = "",
  automations = [],
  templates = [],
  startStep = 1,
  scheduledFor = "",
  canTest = false,
}: {
  action: (formData: FormData) => void | Promise<void>;
  initial: CampaignValues;
  tags: { id: string; name: string }[];
  trainings?: { id: string; title: string; slug: string }[];
  imageUrl: string | null;
  siteUrl: string;
  automations?: AutomationChoice[];
  templates?: TemplateChoice[];
  /** Shown in the footer of the preview (Admin -> Settings). */
  mailingAddress?: string;
  startStep?: number;
  /** "YYYY-MM-DDTHH:mm" in Vancouver time when already scheduled. */
  scheduledFor?: string;
  /** True for a saved draft (a test can be sent). */
  canTest?: boolean;
}) {
  const [v, setV] = useState<CampaignValues>(initial);
  const [step, setStep] = useState(Math.min(4, Math.max(1, startStep)));
  const [picking, setPicking] = useState(!initial.body.trim());
  const [templateImage, setTemplateImage] = useState<{
    path: string;
    url: string;
  } | null>(null);
  const [mode, setMode] = useState<"now" | "later" | "slow">(
    scheduledFor
      ? "later"
      : initial.kind === "leads" && initial.dailyPlan
        ? "slow"
        : "now",
  );
  const [when, setWhen] = useState(scheduledFor);
  const [sure, setSure] = useState(false);
  const [device, setDevice] = useState<"computer" | "phone">("computer");
  const [problem, setProblem] = useState("");
  const [tplName, setTplName] = useState("");
  const [tplSaved, setTplSaved] = useState("");
  const pages: [string, string][] = [
    ["", "Choose where the button goes"],
    ["/home", "Home"],
    ["/signup", "Sign up for the app"],
    ["/programs", "All trainings"],
    ["/accountability", "My week (accountability)"],
    ["/accountability/checkin", "Weekly check-in"],
    ["/accountability/diet", "Meal plan"],
    ["/progress", "Progress"],
    ["https://chardikalafitness.com/consult", "Book a free consultation"],
  ];
  const known = (url: string) =>
    pages.some(([u]) => u === url) ||
    trainings.some((t) => `/programs/${t.slug}` === url);
  const [custom, setCustom] = useState(
    () => Boolean(initial.cta_url) && !known(initial.cta_url),
  );
  const [pic, setPic] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const set = (k: keyof CampaignValues) => (e: { target: { value: string } }) =>
    setV((p) => ({ ...p, [k]: e.target.value }));

  const [reach, setReach] = useState<{
    total: number;
    people: { name: string; email: string }[];
    unconfirmed?: number;
  } | null>(null);
  const [resend, setResend] = useState<{ busy: boolean; note: string }>({
    busy: false,
    note: "",
  });
  const audienceForm = () => {
    const fd = new FormData();
    fd.set("audience_plan", v.plan);
    fd.set("audience_tag", v.tag);
    fd.set("audience_consent", v.consent);
    fd.set("audience_training_mode", v.trainingMode);
    fd.set("audience_training", v.training);
    fd.set("audience_setup", v.setup ?? "");
    return fd;
  };
  const [counting, setCounting] = useState(false);
  useEffect(() => {
    const fd = new FormData();
    fd.set("audience_plan", v.plan);
    fd.set("audience_tag", v.tag);
    fd.set("audience_consent", v.consent);
    fd.set("audience_training_mode", v.trainingMode);
    fd.set("audience_training", v.training);
    fd.set("audience_setup", v.setup ?? "");
    fd.set("audience_kind", v.kind ?? "members");
    for (const t of v.leadTags ?? []) fd.append("audience_lead_tag", t);
    for (const t of v.leadExclude ?? []) fd.append("audience_lead_exclude", t);
    for (const t of v.leadStages ?? []) fd.append("audience_lead_stage", t);
    fd.set("audience_lead_joined", v.leadJoined ?? "");
    if (v.fromCampaign) {
      fd.set("audience_from_campaign", v.fromCampaign);
      fd.set("audience_from_filter", v.fromFilter ?? "all");
    }
    let live = true;
    setCounting(true);
    const t = setTimeout(() => {
      previewCampaignAudience(fd)
        .then((r) => live && setReach(r))
        .catch(() => live && setReach(null))
        .finally(() => live && setCounting(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [
    v.plan,
    v.tag,
    v.consent,
    v.trainingMode,
    v.training,
    v.setup,
    v.kind,
    v.leadTags,
    v.leadExclude,
    v.leadStages,
    v.leadJoined,
    v.fromCampaign,
    v.fromFilter,
  ]);

  const leads = v.kind === "leads";
  const toggle = (k: "leadTags" | "leadExclude" | "leadStages", id: string) =>
    setV((p) => {
      const cur = p[k] ?? [];
      return {
        ...p,
        [k]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
      };
    });
  const chip = (on: boolean) =>
    `inline-flex min-h-9 cursor-pointer items-center rounded-full px-3 text-xs font-bold ${on ? "bg-brand text-on-brand shadow-sm" : "bg-white text-brand ring-1 ring-[#dfe3ec]"}`;
  const reason =
    v.kind === "leads"
      ? "You are getting this because you contacted or trained with Chardikala Fitness & Performance."
      : v.consent !== "offers"
        ? "You are getting this because you get news about trainings and the app."
        : undefined;
  const preview = renderCampaign(
    {
      subject: v.subject,
      preheader: v.preheader,
      heading: v.heading,
      body: v.body,
      imageUrl: pic ?? templateImage?.url ?? imageUrl,
      ctaLabel: v.cta_label,
      ctaUrl: v.cta_url,
    },
    { name: "Priya" },
    { siteUrl, unsubscribeUrl: `${siteUrl}/unsubscribe-sample`, mailingAddress, reason },
  );
  const thumbs = useMemo(
    () =>
      templates.map(
        (t) =>
          renderCampaign(
            {
              subject: t.subject,
              preheader: t.preheader,
              heading: t.heading,
              body: t.body,
              imageUrl: t.image_url ?? null,
              ctaLabel: t.cta_label,
              ctaUrl: t.cta_url,
            },
            { name: "Priya" },
            { siteUrl, mailingAddress },
          ).html,
      ),
    [templates, siteUrl, mailingAddress],
  );
  const applyTemplate = (t: TemplateChoice | null) => {
    if (t) {
      setCustom(Boolean(t.cta_url) && !known(t.cta_url));
      setTemplateImage(
        t.image_path && t.image_url ? { path: t.image_path, url: t.image_url } : null,
      );
      setV((o) => ({
        ...o,
        name: o.name || t.label,
        subject: t.subject,
        preheader: t.preheader,
        heading: t.heading,
        body: t.body,
        cta_label: t.cta_label,
        cta_url: t.cta_url,
      }));
    } else setV((o) => ({ ...o, body: o.body || " " }));
    setPicking(false);
  };

  const plan = parseDailyPlan(v.dailyPlan || DEFAULT_DAILY_PLAN) ?? [30, 100];
  const follow = automations.find((a) => a.id === v.followUp);
  const days = follow ? automationDays(follow.steps) : [];
  const count = reach?.total ?? 0;
  const whenLabel = when
    ? new Date(`${when}:00`).toLocaleString("en-CA", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  const check = (e: React.FormEvent<HTMLFormElement>) => {
    const then = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    let msg = "";
    let go = 0;
    if (!v.body.trim()) {
      msg = "Write the message first.";
      go = 2;
    } else if (!v.subject.trim()) {
      msg = "Add a subject line.";
      go = 3;
    } else if (then === "schedule" && !when) {
      msg = "Pick the day and time.";
      go = 4;
    } else if (then === "send" && !sure) {
      msg = "Tick the box to confirm you want to send it.";
      go = 4;
    }
    if (msg) {
      e.preventDefault();
      setProblem(msg);
      setStep(go);
    } else setProblem("");
  };

  const firstDay =
    mode === "later"
      ? whenLabel || "Pick a time"
      : mode === "slow"
        ? `Day 1–${Math.max(1, Math.ceil(count / Math.max(1, plan[plan.length - 1] ?? 1)) + 1)}`
        : "Now";
  const timeline = [
    {
      when: firstDay,
      color: "#141B36",
      title: `This email: “${v.subject || "your subject"}”`,
      note:
        mode === "slow"
          ? "She is in one of the daily groups"
          : `Goes to all ${count.toLocaleString("en-CA")} people`,
    },
    ...(follow
      ? follow.steps.map((s, i) => ({
          when: `Day ${days[i]}`,
          color: "#C79A3B",
          title: s.subject || `Email ${i + 1}`,
          note: `Waits ${s.delay_days ?? 0} day${(s.delay_days ?? 0) === 1 ? "" : "s"} after the one before`,
        }))
      : []),
    {
      when: "",
      color: "#2F8A4E",
      title: follow ? "Stops" : "That's it",
      note: follow
        ? "When she joins the app or reaches the automation's stop stage"
        : "No more emails from this campaign",
    },
  ];

  return (
    <form action={action} onSubmit={check} className="grid gap-4">
      <ol className="flex flex-wrap gap-2" aria-label="Steps">
        {STEPS.map((s, i) => {
          const n = i + 1;
          const on = step === n;
          const done = step > n;
          return (
            <li key={s} className="min-w-36 flex-1">
              <button
                type="button"
                onClick={() => setStep(n)}
                aria-current={on ? "step" : undefined}
                className={`flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-sm font-bold ${on ? "bg-brand text-on-brand" : done ? "bg-success-soft text-success" : "bg-page text-muted"}`}
              >
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-full text-xs ${on ? "bg-accent text-on-accent" : done ? "bg-success text-white" : "bg-white"}`}
                >
                  {done ? "✓" : n}
                </span>
                {s}
              </button>
            </li>
          );
        })}
      </ol>
      {problem ? (
        <p
          role="alert"
          className="rounded-xl border-l-4 border-danger bg-[#fbeceb] p-3 text-sm font-semibold text-danger"
        >
          {problem}
        </p>
      ) : null}

      {/* ---------------------------------------------------------------- 1 who */}
      <div hidden={step !== 1} className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <section className={card}>
          <h2 className="font-display text-lg text-brand">Who should get this email?</h2>
          <p className="mb-4 text-sm text-muted">
            Pick a group, then narrow it down. The count updates as you go.
          </p>
          <input type="hidden" name="audience_kind" value={v.kind ?? "members"} />
          {v.fromCampaign ? (
            <>
              <input type="hidden" name="audience_from_campaign" value={v.fromCampaign} />
              <input
                type="hidden"
                name="audience_from_filter"
                value={v.fromFilter ?? "all"}
              />
              <p className="mb-3 rounded-xl bg-success-soft p-3 text-sm font-semibold text-success">
                Follow-up: only people from &quot;{v.fromLabel ?? "the earlier email"}
                &quot;.
              </p>
            </>
          ) : null}
          <div
            className="grid gap-3 sm:grid-cols-2"
            role="radiogroup"
            aria-label="Send to"
          >
            {[
              [
                "leads",
                "Leads",
                "People in Leads: the Go High Level import, website bookings and app sign-ups",
              ],
              ["members", "App members", "People with an account in the app"],
            ].map(([k, label, note]) => {
              const on = (v.kind ?? "members") === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setV((p) => ({ ...p, kind: k }))}
                  className={`rounded-2xl border p-4 text-left ${on ? "border-brand ring-2 ring-brand" : "border-[#e6e9f0]"}`}
                >
                  <b className="block text-brand">{label}</b>
                  <span className="text-xs text-muted">{note}</span>
                </button>
              );
            })}
          </div>
          {leads ? (
            <div className="mt-5 grid gap-4">
              <div>
                <p className="text-xs font-bold text-brand">
                  Only leads with any of these tags{" "}
                  <span className="font-normal text-muted">(none = every lead)</span>
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <label key={t.id} className={chip((v.leadTags ?? []).includes(t.id))}>
                      <input
                        type="checkbox"
                        name="audience_lead_tag"
                        value={t.id}
                        checked={(v.leadTags ?? []).includes(t.id)}
                        onChange={() => toggle("leadTags", t.id)}
                        className="sr-only"
                      />
                      {t.name}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-bold text-brand">Leave out anyone tagged</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <label
                      key={t.id}
                      className={chip((v.leadExclude ?? []).includes(t.id))}
                    >
                      <input
                        type="checkbox"
                        name="audience_lead_exclude"
                        value={t.id}
                        checked={(v.leadExclude ?? []).includes(t.id)}
                        onChange={() => toggle("leadExclude", t.id)}
                        className="sr-only"
                      />
                      {t.name}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-bold text-brand">
                  Only these stages{" "}
                  <span className="font-normal text-muted">(none = every stage)</span>
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {CRM_STAGES.map((st) => (
                    <label
                      key={st.key}
                      className={chip((v.leadStages ?? []).includes(st.key))}
                    >
                      <input
                        type="checkbox"
                        name="audience_lead_stage"
                        value={st.key}
                        checked={(v.leadStages ?? []).includes(st.key)}
                        onChange={() => toggle("leadStages", st.key)}
                        className="sr-only"
                      />
                      {st.label}
                    </label>
                  ))}
                </div>
              </div>
              <Field label="Have they joined the app?">
                <select
                  name="audience_lead_joined"
                  value={v.leadJoined ?? ""}
                  onChange={set("leadJoined")}
                  className={aInput}
                >
                  <option value="">Everyone</option>
                  <option value="no">Only those who have NOT joined</option>
                  <option value="yes">Only those who have joined</option>
                </select>
              </Field>
            </div>
          ) : (
            <div className="mt-5 grid gap-4">
              <Field label="Have they finished setting up their account?">
                <select
                  name="audience_setup"
                  value={v.setup ?? ""}
                  onChange={set("setup")}
                  className={aInput}
                >
                  <option value="">Anyone (no setup filter)</option>
                  <option value="not_done">
                    Signed up but did NOT finish setup (the questions)
                  </option>
                  <option value="done">Finished setup</option>
                </select>
              </Field>
              {v.setup === "not_done" ? (
                <p className="rounded-xl bg-[#fff7ec] p-3 text-xs leading-relaxed text-[#7a4a12]">
                  Tip: point the button to <b>/onboarding</b> so they land straight on the
                  questions. Anyone who finishes setup before their email goes out is
                  skipped automatically. New sign-ups also get up to 3 automatic setup
                  reminders in their first 2 weeks (Automations → Built-in app emails).
                </p>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Plan">
                  <select
                    name="audience_plan"
                    value={v.plan}
                    onChange={set("plan")}
                    className={aInput}
                  >
                    <option value="all">Everyone</option>
                    <option value="free">Free members only</option>
                    <option value="member">CK Members only</option>
                  </select>
                </Field>
                <Field label="Tag">
                  <select
                    name="audience_tag"
                    value={v.tag}
                    onChange={set("tag")}
                    className={aInput}
                  >
                    <option value="">Any tag</option>
                    {tags.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Training">
                  <select
                    name="audience_training_mode"
                    value={v.trainingMode}
                    onChange={set("trainingMode")}
                    className={aInput}
                  >
                    <option value="any">Any (no training filter)</option>
                    <option value="has">Has access to…</option>
                    <option value="lacks">Does NOT have access to…</option>
                  </select>
                </Field>
                <Field label="Which training">
                  <select
                    name="audience_training"
                    value={v.training}
                    onChange={set("training")}
                    disabled={v.trainingMode === "any"}
                    className={aInput}
                  >
                    <option value="">Choose a training</option>
                    {trainings.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <fieldset className="grid gap-2 text-sm">
                <legend className="mb-1 text-xs font-bold text-brand">
                  What kind of email is it?
                </legend>
                {[
                  [
                    "news",
                    "Training and app news",
                    'members who keep "New trainings and content" on (most members)',
                  ],
                  [
                    "offers",
                    "Offers and promotions",
                    'only members who turned on "Offers and news"',
                  ],
                ].map(([k, label, note]) => (
                  <label key={k} className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="audience_consent"
                      value={k}
                      checked={
                        k === "offers" ? v.consent === "offers" : v.consent !== "offers"
                      }
                      onChange={set("consent")}
                      className="mt-1 size-4 accent-brand"
                    />
                    <span>
                      <b>{label}</b> <span className="text-xs text-muted">{note}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            </div>
          )}
        </section>
        <aside className="grid content-start gap-4">
          <div className="rounded-2xl bg-brand p-5 text-white">
            <p className="text-xs text-white/70">This email goes to</p>
            <p className="font-display text-5xl leading-none tabular-nums">
              {!leads && v.trainingMode !== "any" && !v.training
                ? "–"
                : counting && !reach
                  ? "…"
                  : count.toLocaleString("en-CA")}
            </p>
            <p className="text-xs text-white/70">
              {count === 1 ? "person" : "people"}
              {counting ? " (updating…)" : ""}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-white/80">
              {leads
                ? "Only leads we may email: they agreed, or are recent clients or enquiries, and have not unsubscribed."
                : "Only people who signed up themselves and kept Email on. Imported members are never emailed."}
            </p>
          </div>
          {!leads && v.setup === "not_done" && reach?.unconfirmed ? (
            <section className={card}>
              <h3 className="text-sm font-bold text-brand">
                {reach.unconfirmed.toLocaleString("en-CA")} more never confirmed their
                email
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                They signed up but never tapped the link in the confirmation email, so
                they cannot sign in and are not in the count above. Send them the
                confirmation email again; once they confirm, the link takes them straight
                to the setup questions.
              </p>
              <button
                type="button"
                disabled={resend.busy}
                onClick={() => {
                  setResend({ busy: true, note: "" });
                  resendConfirmationsToUnconfirmed(audienceForm())
                    .then((r) =>
                      setResend({
                        busy: false,
                        note: `Confirmation email sent to ${r.sent}${r.failed ? `, ${r.failed} could not be sent (email service limit; try again in an hour)` : ""}${r.waiting ? `. ${r.waiting} already got one in the last 24 hours` : ""}${r.left ? `. ${r.left} still to go: press again` : ""}. This is not a campaign: it is listed under Campaigns → Confirmation emails resent. To email the people above, carry on with the steps.`,
                      }),
                    )
                    .catch(() =>
                      setResend({
                        busy: false,
                        note: "That did not go through. Try again.",
                      }),
                    );
                }}
                className="mt-3 inline-flex min-h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {resend.busy ? "Sending…" : "Resend the confirmation email (up to 40)"}
              </button>
              {resend.note ? (
                <p className="mt-2 text-xs text-brand" role="status">
                  {resend.note}
                </p>
              ) : null}
            </section>
          ) : null}
          {reach?.people.length ? (
            <section className={card}>
              <h3 className="text-sm font-bold text-brand">Who it goes to</h3>
              <ul className="mt-2 max-h-72 overflow-y-auto text-sm">
                {reach.people.map((p) => (
                  <li
                    key={p.email + p.name}
                    className="border-b border-[#eef0f5] py-1.5 last:border-0"
                  >
                    <b className="block">{p.name}</b>
                    <span className="text-xs text-muted">{p.email}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>

      {/* -------------------------------------------------------------- 2 design */}
      <div hidden={step !== 2}>
        {picking ? (
          <section className={card}>
            <h2 className="font-display text-lg text-brand">Start from a template</h2>
            <p className="mb-4 text-sm text-muted">
              Pick one and change anything after. Your logo, colours and footer are in
              every template.
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => applyTemplate(null)}
                className="grid min-h-60 place-items-center rounded-2xl border-2 border-dashed border-[#dfe3ec] p-4 text-center text-sm font-bold text-brand hover:border-accent"
              >
                <span>
                  <span className="block text-3xl">+</span>Start from blank
                </span>
              </button>
              {templates.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => applyTemplate(t)}
                  className="overflow-hidden rounded-2xl text-left ring-1 ring-[#e6e9f0] hover:ring-accent"
                >
                  <Thumb html={thumbs[i]} />
                  <span className="block p-3">
                    <b className="block text-sm text-brand">{t.label}</b>
                    <span className="text-xs text-muted">{t.note}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className={`${card} grid content-start gap-4`}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg text-brand">The email</h2>
                <button
                  type="button"
                  onClick={() => setPicking(true)}
                  className="ml-auto text-xs font-bold text-brand underline"
                >
                  Change template
                </button>
              </div>
              <Field label="Big heading">
                <input
                  name="heading"
                  maxLength={150}
                  value={v.heading}
                  onChange={set("heading")}
                  className={aInput}
                />
              </Field>
              <div>
                <p className="mb-1.5 text-xs font-bold text-brand">Message</p>
                <BlockEditor
                  value={v.body}
                  onChange={(body) => setV((p) => ({ ...p, body }))}
                />
              </div>
              <Field
                label="Picture or GIF (optional)"
                hint="JPG, PNG, WebP or GIF up to 2 MB. It shows after your first two paragraphs."
              >
                <input
                  type="file"
                  name="image"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    const tooBig = Boolean(f && f.size > 2_097_152);
                    if (tooBig) e.target.value = "";
                    setBig(tooBig);
                    setPic(null);
                    if (f && !tooBig) {
                      const reader = new FileReader();
                      reader.onload = () => setPic(String(reader.result));
                      reader.readAsDataURL(f);
                    }
                  }}
                  className="text-sm"
                />
                {big ? (
                  <span className="mt-1 block text-xs text-danger" role="alert">
                    That file is over 2 MB. Choose a smaller one.
                  </span>
                ) : null}
                {imageUrl || templateImage ? (
                  <label className="mt-1 flex items-center gap-2 text-xs">
                    <input type="checkbox" name="remove_image" /> Remove the picture
                  </label>
                ) : null}
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Button text">
                  <input
                    name="cta_label"
                    maxLength={40}
                    value={v.cta_label}
                    onChange={set("cta_label")}
                    className={aInput}
                  />
                </Field>
                <Field label="Button goes to">
                  <input type="hidden" name="cta_url" value={v.cta_url} />
                  <select
                    aria-label="Button goes to"
                    value={custom ? "custom" : v.cta_url}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustom(val === "custom");
                      setV((p) => ({ ...p, cta_url: val === "custom" ? "" : val }));
                    }}
                    className={aInput}
                  >
                    {pages.map(([url, label]) => (
                      <option key={url} value={url}>
                        {label}
                      </option>
                    ))}
                    {trainings.length ? (
                      <optgroup label="A training">
                        {trainings.map((t) => (
                          <option key={t.id} value={`/programs/${t.slug}`}>
                            {t.title}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    <option value="custom">Another link (type it)</option>
                  </select>
                  {custom ? (
                    <input
                      aria-label="Link"
                      maxLength={500}
                      value={v.cta_url}
                      onChange={set("cta_url")}
                      placeholder="https://… or /page"
                      className={`${aInput} mt-2`}
                    />
                  ) : null}
                </Field>
              </div>
              <details className="rounded-xl bg-page p-3">
                <summary className="cursor-pointer text-xs font-bold text-brand">
                  Save this design as a template
                </summary>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    aria-label="Template name"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="Template name"
                    className={`${aInput} flex-1`}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await saveEmailTemplate({
                        name: tplName || v.name || v.subject || "My template",
                        subject: v.subject,
                        preheader: v.preheader,
                        heading: v.heading,
                        body: v.body,
                        cta_label: v.cta_label,
                        cta_url: v.cta_url,
                        image_path: templateImage?.path ?? null,
                      }).catch(() => false);
                      setTplSaved(
                        ok
                          ? "Saved. It is in Templates now."
                          : "Could not save the template.",
                      );
                    }}
                    className="min-h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-on-brand"
                  >
                    Save template
                  </button>
                </div>
                {tplSaved ? (
                  <p className="mt-1 text-xs text-muted" role="status">
                    {tplSaved}
                  </p>
                ) : null}
              </details>
            </section>
            <section className="lg:sticky lg:top-4 lg:self-start">
              <div className="mb-2 flex items-center gap-2">
                <span className="text-xs font-bold text-brand">Live preview</span>
                <span className="ml-auto inline-flex rounded-full bg-page p-1">
                  {(["computer", "phone"] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDevice(d)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${device === d ? "bg-accent text-on-accent" : "text-muted"}`}
                    >
                      {d === "computer" ? "Computer" : "Phone"}
                    </button>
                  ))}
                </span>
              </div>
              <div className="flex justify-center rounded-2xl bg-page p-3">
                <iframe
                  title="Email preview"
                  srcDoc={preview.html}
                  sandbox=""
                  className={`h-[680px] rounded-xl border border-line bg-white transition-all ${device === "phone" ? "w-[360px] max-w-full" : "w-full"}`}
                />
              </div>
            </section>
          </div>
        )}
        {picking ? (
          <>
            <input type="hidden" name="heading" value={v.heading} />
            <input type="hidden" name="cta_label" value={v.cta_label} />
            <input type="hidden" name="cta_url" value={v.cta_url} />
          </>
        ) : null}
        {templateImage ? (
          <input type="hidden" name="template_image_path" value={templateImage.path} />
        ) : null}
        <input type="hidden" name="body" value={v.body} />
      </div>

      {/* ------------------------------------------------------------- 3 subject */}
      <div hidden={step !== 3} className="grid gap-4 lg:grid-cols-2">
        <section className={`${card} grid content-start gap-4`}>
          <h2 className="font-display text-lg text-brand">Subject and name</h2>
          <Field
            label="Subject line"
            hint="Short and personal works best. {{name}} becomes their first name."
          >
            <input
              name="subject"
              maxLength={150}
              value={v.subject}
              onChange={set("subject")}
              className={aInput}
            />
          </Field>
          <Field
            label="Preview text"
            hint="The grey line after the subject in the inbox."
          >
            <input
              name="preheader"
              maxLength={150}
              value={v.preheader}
              onChange={set("preheader")}
              className={aInput}
            />
          </Field>
          <Field label="Campaign name (only you see this)">
            <input
              name="name"
              maxLength={80}
              value={v.name}
              onChange={set("name")}
              className={aInput}
            />
          </Field>
          <p className="text-xs text-muted">
            It comes from Chardikala Fitness, and replies go to your support inbox.
          </p>
          {canTest ? (
            <button
              type="submit"
              name="then"
              value="test"
              className="justify-self-start rounded-xl border border-[#dfe3ec] bg-white px-4 py-2.5 text-sm font-bold text-brand shadow-sm"
            >
              Save and send a test to me
            </button>
          ) : (
            <p className="text-xs text-muted">
              Save the draft once to send yourself a test.
            </p>
          )}
        </section>
        <section className={card}>
          <h3 className="text-sm font-bold text-brand">How it looks in the inbox</h3>
          <div className="mt-3 overflow-hidden rounded-xl border border-[#e6e9f0]">
            {[
              [
                "Chardikala Fitness",
                v.subject || "Your subject line",
                v.preheader || "Your preview text",
                true,
              ],
              [
                "Amazon.ca",
                "Your order has shipped",
                "Track your package and see when it arrives.",
                false,
              ],
              [
                "Instagram",
                "New login to your account",
                "We noticed a new login from Chrome.",
                false,
              ],
            ].map(([from, subj, pre, me]) => (
              <div
                key={String(from)}
                className={`border-b border-[#eef0f5] px-4 py-3 last:border-0 ${me ? "bg-[#fffbf1]" : ""}`}
              >
                <div className="flex justify-between text-sm">
                  <b>{from}</b>
                  <span className="text-xs text-muted">9:02 AM</span>
                </div>
                <div className={`text-sm ${me ? "font-extrabold" : ""}`}>
                  {String(subj).replace(/\{\{name\}\}/g, "Priya")}
                </div>
                <div className="truncate text-xs text-muted">{pre}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* -------------------------------------------------------------- 4 review */}
      <div hidden={step !== 4} className="grid gap-4 lg:grid-cols-2">
        <div className="grid content-start gap-4">
          <section className={card}>
            <h2 className="font-display text-lg text-brand">When should it go out?</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {(
                [
                  ["now", "Send now", "Everyone gets it in the next few minutes"],
                  ["later", "Schedule", "Pick a day and time (Vancouver time)"],
                  ...(leads
                    ? [
                        [
                          "slow",
                          "A few each day",
                          "Builds trust with inboxes for big lists",
                        ],
                      ]
                    : []),
                ] as [typeof mode, string, string][]
              ).map(([k, label, note]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMode(k)}
                  className={`rounded-2xl border p-3 text-left ${mode === k ? "border-brand ring-2 ring-brand" : "border-[#e6e9f0]"}`}
                >
                  <b className="block text-sm text-brand">{label}</b>
                  <span className="text-xs text-muted">{note}</span>
                </button>
              ))}
            </div>
            {mode === "later" ? (
              <div className="mt-3">
                <Field label="Day and time">
                  <input
                    type="datetime-local"
                    name="scheduled_local"
                    value={when}
                    onChange={(e) => setWhen(e.target.value)}
                    className={aInput}
                  />
                </Field>
              </div>
            ) : null}
            {mode === "slow" && leads ? (
              <div className="mt-3">
                <Field
                  label="How many each day"
                  hint="Between 9 AM and 7 PM. The last number repeats until everyone has it."
                >
                  <input
                    value={v.dailyPlan ?? ""}
                    onChange={set("dailyPlan")}
                    placeholder={DEFAULT_DAILY_PLAN}
                    className={aInput}
                  />
                </Field>
                <div className="mt-3 flex h-24 items-end gap-1.5" aria-hidden="true">
                  {plan.slice(0, 8).map((n, i) => (
                    <div key={i} className="flex flex-1 flex-col items-center gap-1">
                      <span className="text-[10px] tabular-nums text-muted">{n}</span>
                      <span
                        className="block w-full rounded-t-md bg-[#2E7FC0]"
                        style={{ height: `${(n / Math.max(...plan)) * 56}px` }}
                      />
                      <span className="text-[10px] text-muted">Day {i + 1}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            <input
              type="hidden"
              name="daily_plan"
              value={leads && mode === "slow" ? v.dailyPlan || DEFAULT_DAILY_PLAN : ""}
            />
          </section>
          {leads ? (
            <section className={card}>
              <h2 className="font-display text-lg text-brand">After this email</h2>
              <p className="mb-3 text-sm text-muted">
                Each person who gets it can start an automation that keeps emailing them
                on set days.
              </p>
              <select
                name="follow_up"
                value={v.followUp ?? ""}
                onChange={set("followUp")}
                className={aInput}
                aria-label="Automation after this email"
              >
                <option value="">Nothing, just this one email</option>
                {automations.map((a) => (
                  <option key={a.id} value={a.id}>
                    Start “{a.name}” ({a.steps.length} more emails)
                    {a.active ? "" : " (switched off)"}
                  </option>
                ))}
              </select>
              {follow && !follow.active ? (
                <p className="mt-2 text-xs font-semibold text-[#8a6a1f]">
                  This automation is switched off. Switch it on in Automations, or nobody
                  gets the next emails.
                </p>
              ) : null}
            </section>
          ) : null}
        </div>
        <section className={card}>
          <h2 className="font-display text-lg text-brand">What will happen</h2>
          <p className="mb-4 text-sm text-muted">
            For one person, if nothing stops it along the way:
          </p>
          <ol>
            {timeline.map((r, i) => (
              <li key={i} className="grid grid-cols-[84px_24px_1fr] gap-2">
                <span className="pt-2.5 text-right text-xs font-bold text-muted">
                  {r.when}
                </span>
                <span className="flex flex-col items-center">
                  <span
                    className="mt-3 size-3.5 shrink-0 rounded-full"
                    style={{
                      background: r.color,
                      boxShadow: `0 0 0 3px #fff, 0 0 0 5px ${r.color}`,
                    }}
                  />
                  {i < timeline.length - 1 ? (
                    <span className="mt-1 w-0.5 flex-1 bg-[#e1e5ee]" />
                  ) : null}
                </span>
                <span className="mb-2 rounded-xl bg-page px-3 py-2">
                  <b className="block text-sm">{r.title}</b>
                  <span className="text-xs text-muted">{r.note}</span>
                </span>
              </li>
            ))}
          </ol>
          {mode !== "later" ? (
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={sure}
                onChange={(e) => setSure(e.target.checked)}
                className="mt-0.5 size-4 accent-brand"
              />
              <span>
                Yes, send it to <b>{count.toLocaleString("en-CA")}</b>{" "}
                {count === 1 ? "person" : "people"}
                {mode === "slow" ? ", a few each day" : " now"}.
              </span>
            </label>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {mode === "later" ? (
              <button
                type="submit"
                name="then"
                value="schedule"
                className="min-h-11 rounded-[10px] bg-brand px-5 text-sm font-semibold text-on-brand"
              >
                Schedule it
              </button>
            ) : (
              <button
                type="submit"
                name="then"
                value="send"
                className="min-h-11 rounded-[10px] bg-brand px-5 text-sm font-semibold text-on-brand"
              >
                {mode === "slow" ? "Start sending" : "Send now"}
              </button>
            )}
          </div>
          <input type="hidden" name="confirm" value={sure ? "yes" : ""} />
        </section>
      </div>

      <input type="hidden" name="step" value={step} />
      <div className="admin-save sticky bottom-[60px] z-10 flex flex-wrap items-center gap-2 border-t border-[#e3e5ee] bg-white/95 py-3 pr-16 md:bottom-0 md:pr-40 backdrop-blur">
        {step > 1 ? (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            className="min-h-10 rounded-[10px] border border-[#c9ccda] bg-white px-4 text-sm font-semibold text-brand"
          >
            ← Back
          </button>
        ) : null}
        <button
          type="submit"
          name="then"
          value="draft"
          className="min-h-10 rounded-[10px] border border-[#c9ccda] bg-white px-4 text-sm font-semibold text-brand"
        >
          Save draft
        </button>
        {step < 4 ? (
          <button
            type="button"
            onClick={() => {
              if (step === 2 && picking) applyTemplate(null);
              setStep(step + 1);
              window.scrollTo({ top: 0 });
            }}
            className="ml-auto min-h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-on-brand"
          >
            Next: {STEPS[step]} →
          </button>
        ) : null}
      </div>
    </form>
  );
}
