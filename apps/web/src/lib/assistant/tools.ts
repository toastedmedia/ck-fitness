import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import * as z from "zod/v4";
import {
  CRM_STAGES,
  DEFAULT_DAILY_PLAN,
  parseDailyPlan,
  PROPOSAL_TTL_MS,
  cleanChange,
  cleanPush,
  parseSendAt,
  zonedTime,
  pushAudienceText,
  resolveMembership,
  stageLabel,
} from "@ck/core";
import { loadAttention, loadDashboard } from "@/lib/dashboard";
import {
  audiencePeople,
  isLeadAudience,
  unconfirmedSignups,
  usesNewsConsent,
  type Audience,
} from "@/lib/email/campaign";
import { campaignList, campaignState, leadSends, perCampaign } from "@/lib/email/stats";
import { pushTargets } from "@/lib/push-broadcast";
import type { createAdminSupabase } from "@/lib/supabase/admin";
import { describeChange } from "./changes";
import { loadNotes } from "./notes";
import { saveQuestion } from "./learning";
import { currentWeeklyPlan, weeklyFacts } from "./weekly";
import { signProposal } from "./proposal";
import { readSummary, scheduledOverview, summaryFacts, whenText } from "./scheduled";

type Db = ReturnType<typeof createAdminSupabase>;

export interface AssistantContext {
  db: Db;
  /** The owner/admin using the assistant. */
  actor: string;
}

/** A card the chat shows under the answer: a push waiting for Send, or an email draft. */
export type AssistantCard =
  | {
      kind: "push";
      token: string;
      title: string;
      body: string;
      link: string | null;
      who: string;
      count: number;
      /** Scheduled: the tap plans it for this time instead of sending now. */
      when?: string;
    }
  | {
      kind: "change";
      token: string;
      summary: string;
      count: number;
    }
  | {
      kind: "email";
      id: string;
      name: string;
      subject: string;
      who: string;
      count: number;
      unconfirmed?: number;
      /** The time the owner asked for (ISO) and the same in words. */
      at?: string;
      when?: string;
    };

export const TOOL_STATUS: Record<string, string> = {
  get_numbers: "Reading the numbers",
  whats_new: "Checking what's new",
  find_people: "Searching members and leads",
  get_person: "Opening their record",
  list_options: "Reading tags, trainings and stages",
  email_report: "Reading email results",
  count_audience: "Counting who it reaches",
  draft_email: "Writing the email draft",
  prepare_push: "Preparing the push",
  prepare_change: "Preparing the change",
  list_scheduled: "Reading what is scheduled",
  daily_summary: "Reading the last 24 hours",
  weekly_plan: "Looking at this week's plan",
  list_notes: "Reading my notes",
  save_question: "Adding it to the questions list",
};

const audienceSchema = z.object({
  kind: z.enum(["members", "leads"]),
  plan: z.enum(["all", "free", "member"]).optional(),
  consent: z.enum(["news", "offers"]).optional(),
  tag_id: z.string().max(40).optional(),
  has_training: z.string().max(40).optional(),
  lacks_training: z.string().max(40).optional(),
  setup: z.enum(["done", "not_done"]).optional(),
  lead_tags: z.array(z.string().max(40)).max(20).optional(),
  lead_exclude: z.array(z.string().max(40)).max(20).optional(),
  lead_stages: z.array(z.string().max(40)).max(10).optional(),
  lead_joined: z.enum(["yes", "no"]).optional(),
  follow_up: z.string().max(40).optional(),
});

const schemas = {
  get_numbers: z.object({ range: z.enum(["today", "7d", "30d", "q"]).optional() }),
  whats_new: z.object({
    days: z.number().int().min(1).max(60).optional(),
    hours: z.number().int().min(1).max(1440).optional(),
  }),
  find_people: z.object({ query: z.string().min(1).max(120) }),
  get_person: z.object({
    user_id: z.string().max(40).optional(),
    contact_id: z.string().max(40).optional(),
  }),
  list_options: z.object({}),
  email_report: z.object({}),
  count_audience: z.object({ audience: audienceSchema }),
  draft_email: z.object({
    name: z.string().max(80),
    subject: z.string().min(1).max(150),
    preheader: z.string().max(150).optional(),
    heading: z.string().max(150).optional(),
    body: z.string().min(1).max(6000),
    cta_label: z.string().max(40).optional(),
    cta_url: z.string().max(500).optional(),
    audience: audienceSchema,
    send_at: z.string().max(20).optional(),
  }),
  prepare_change: z.object({
    type: z.string().max(40),
    tag: z.string().max(60).optional(),
    user_ids: z.array(z.string().max(40)).max(200).optional(),
    contact_ids: z.array(z.string().max(40)).max(200).optional(),
    stage: z.string().max(40).optional(),
    note: z.string().max(300).optional(),
    program_id: z.string().max(40).optional(),
    contact_id: z.string().max(40).optional(),
    text: z.string().max(2000).optional(),
    title: z.string().max(200).optional(),
    due: z.string().max(20).optional(),
    id: z.string().max(40).optional(),
    on: z.boolean().optional(),
    request_ids: z.array(z.string().max(40)).max(50).optional(),
    reply: z.string().max(2000).optional(),
    status: z.enum(["open", "in_progress", "resolved"]).optional(),
    to: z.enum(["member", "lead"]).optional(),
    subject: z.string().max(150).optional(),
    body: z.string().max(4000).optional(),
  }),
  list_notes: z.object({}),
  save_question: z.object({ question: z.string().min(3).max(400) }),
  list_scheduled: z.object({}),
  daily_summary: z.object({}),
  weekly_plan: z.object({}),
  prepare_push: z.object({
    title: z.string().min(1).max(100),
    body: z.string().max(400).optional(),
    link: z.string().max(200).optional(),
    audience: z.enum(["all", "free", "member", "premium"]).optional(),
    tag_id: z.string().max(40).optional(),
    app_only: z.boolean().optional(),
    send_at: z.string().max(20).optional(),
  }),
};

const SEND_AT_JSON = {
  type: "string",
  description:
    "Optional. Schedule instead of sending on tap: Vancouver local time 'YYYY-MM-DDTHH:MM' (at least 5 minutes ahead, at most 60 days). Work it out from today's date and time given above.",
} as const;
type ToolName = keyof typeof schemas;

const AUDIENCE_JSON = {
  type: "object",
  description:
    "Who gets the email. kind 'members' = app accounts; kind 'leads' = contacts in Admin -> Leads.",
  properties: {
    kind: { type: "string", enum: ["members", "leads"] },
    plan: {
      type: "string",
      enum: ["all", "free", "member"],
      description: "Members only: everyone, free accounts, or CK Members.",
    },
    consent: {
      type: "string",
      enum: ["news", "offers"],
      description:
        "Members only. 'news' = people who keep 'New trainings and content' on (most members): for news, trainings, app tips, reminders. 'offers' = only people who turned on 'Offers and news': REQUIRED for anything that sells (membership, prices, discounts, perks).",
    },
    tag_id: { type: "string", description: "Members only: a member tag id." },
    has_training: {
      type: "string",
      description: "Members only: training id they CAN open.",
    },
    lacks_training: {
      type: "string",
      description: "Members only: training id they can NOT open.",
    },
    setup: {
      type: "string",
      enum: ["done", "not_done"],
      description:
        "Members only: finished the sign-up questions, or signed up (email confirmed) but did not finish.",
    },
    lead_tags: {
      type: "array",
      items: { type: "string" },
      description: "Leads: has ANY of these tag ids.",
    },
    lead_exclude: {
      type: "array",
      items: { type: "string" },
      description: "Leads: leave out these tag ids.",
    },
    lead_stages: {
      type: "array",
      items: { type: "string", enum: CRM_STAGES.map((s) => s.key) },
    },
    lead_joined: {
      type: "string",
      enum: ["yes", "no"],
      description: "Leads: has / has not made an app account.",
    },
    follow_up: {
      type: "string",
      description: "Leads: automation id each person starts when the email reaches them.",
    },
  },
  required: ["kind"],
} as const;

export const ASSISTANT_TOOLS: Anthropic.Tool[] = [
  {
    name: "get_numbers",
    description:
      "The admin Today numbers for a period: new sign-ups, workouts, Ask Coach questions, emails opened (with change vs the period before), member health rings, the lead-to-member funnel, plus what needs attention now (help requests, members at risk, unhelpful Coach answers, today's consultations, failed payments, bounced emails).",
    input_schema: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["today", "7d", "30d", "q"],
          description: "q = quarter. Default 7d.",
        },
      },
    },
  },
  {
    name: "whats_new",
    description:
      "Recent arrivals: new app sign-ups (and whether they finished setup), new leads and enquiries with their source, help requests waiting, upcoming consultations, new paying members. Use for 'any new enquiries?', 'who signed up this week?', 'what's happening?'.",
    input_schema: {
      type: "object",
      properties: {
        days: { type: "integer", description: "Look back this many days (default 7)." },
        hours: {
          type: "integer",
          description:
            "Or look back this many hours (wins over days), e.g. since the owner last looked.",
        },
      },
    },
  },
  {
    name: "find_people",
    description:
      "Search app members and leads by name, email or phone. Returns ids, plan, setup state, last active, lead stage and source.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
  {
    name: "get_person",
    description:
      "One member (user_id) or lead (contact_id): contact details, plan and membership, setup, tags, trainings given, last activity, workouts in 30 days, open help requests, lead stage, notes and upcoming bookings.",
    input_schema: {
      type: "object",
      properties: { user_id: { type: "string" }, contact_id: { type: "string" } },
    },
  },
  {
    name: "list_options",
    description:
      "Ids and names you need to build an audience: member/lead tags, trainings (with level and whether published), lead stages, and email automations.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "email_report",
    description:
      "The last 12 email campaigns: state (draft, scheduled, sending, sent, paused), how many it went to, and for lead emails the delivered/opened/clicked/bounced counts.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "count_audience",
    description:
      "How many people an email audience reaches right now (after consent rules), with up to 10 names. Use it before drafting to check the numbers make sense.",
    input_schema: {
      type: "object",
      properties: { audience: AUDIENCE_JSON },
      required: ["audience"],
    },
  },
  {
    name: "draft_email",
    description:
      "Saves an email campaign as a DRAFT in Admin -> Email (nothing is sent). The owner then sees a card with Send now / Open the draft. Body format: blank line = new paragraph; '- ' lines = a ticked list; '## Title' = a section title; a section starting with '::offer' = highlighted box (lines: label, big words, small line, 'code: X'); '::cards' = up to 3 cards, one 'Title | text' per line. {{name}} = first name. Button link: an app path like /programs, /home, /onboarding, /accountability/checkin, or for leads /signup?email={{email}} or https://chardikalafitness.com/consult.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Internal name of the campaign." },
        subject: { type: "string" },
        preheader: {
          type: "string",
          description: "Short line shown after the subject in the inbox.",
        },
        heading: { type: "string", description: "Big heading at the top of the email." },
        body: { type: "string" },
        cta_label: { type: "string", description: "Button text." },
        cta_url: { type: "string" },
        audience: AUDIENCE_JSON,
        send_at: SEND_AT_JSON,
      },
      required: ["name", "subject", "body", "audience"],
    },
  },
  {
    name: "prepare_push",
    description:
      "Prepares a push notification (phones + in-app bell). NOTHING is sent: the owner gets a card with the exact text, who and how many, and a Send button. Refused if the wording sells (prices, membership offers, discounts, buying) because pushes reach the iPhone app: use an email for those.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Up to 100 characters." },
        body: { type: "string", description: "Up to 400 characters." },
        link: {
          type: "string",
          description: "App page it opens, e.g. /programs or /programs/<slug>.",
        },
        audience: {
          type: "string",
          enum: ["all", "free", "member", "premium"],
          description: "all = everyone who finished setup; member = CK Members.",
        },
        tag_id: { type: "string", description: "Only members with this tag." },
        app_only: {
          type: "boolean",
          description: "Only people with the iPhone/Android app.",
        },
        send_at: SEND_AT_JSON,
      },
      required: ["title"],
    },
  },
  {
    name: "prepare_change",
    description:
      "Prepares a change in the admin. NOTHING changes until the owner taps Apply on the card. Types: member_tag_add / member_tag_remove (tag = tag NAME, new names are created; user_ids), lead_tag_add / lead_tag_remove (tag NAME; contact_ids; adding a tag starts matching lead automations), lead_stage (stage key; contact_ids; optional note), give_training (program_id; user_ids; opens THIS training only, never CK Membership), lead_note (contact_id; text), lead_follow_up (contact_id; title; due YYYY-MM-DD), cancel_scheduled_push / cancel_scheduled_email (id from list_scheduled), daily_summary (on true/false: the morning email to owners and admins), support_reply (request_ids of ONE member's help request(s) from whats_new/get_person; reply; status open/in_progress/resolved, default resolved), member_message (user_ids; text up to 500 characters; arrives as 'A message from your CK coach' in the bell and as a push, so no selling), email_person (to 'member' + user id or 'lead' + contact id in id; subject; body in the email body format: a one-to-one email such as a reply to an enquiry, sent at once after Apply; never for promotions to people who did not ask), note_add (text: a business fact to remember), note_remove (id from list_notes), auto_drafts (on true/false: ready-made replies to new enquiries and help requests). At most 100 people per change. Find ids with find_people, whats_new or list_options first; never guess ids.",
    input_schema: {
      type: "object",
      properties: {
        type: {
          type: "string",
          enum: [
            "member_tag_add",
            "member_tag_remove",
            "lead_tag_add",
            "lead_tag_remove",
            "lead_stage",
            "give_training",
            "lead_note",
            "lead_follow_up",
            "cancel_scheduled_push",
            "cancel_scheduled_email",
            "daily_summary",
            "support_reply",
            "member_message",
            "email_person",
            "note_add",
            "note_remove",
            "auto_drafts",
          ],
        },
        request_ids: { type: "array", items: { type: "string" } },
        reply: { type: "string" },
        status: { type: "string", enum: ["open", "in_progress", "resolved"] },
        to: { type: "string", enum: ["member", "lead"] },
        subject: { type: "string" },
        body: { type: "string" },
        tag: { type: "string" },
        user_ids: { type: "array", items: { type: "string" } },
        contact_ids: { type: "array", items: { type: "string" } },
        stage: { type: "string", enum: CRM_STAGES.map((s) => s.key) },
        note: { type: "string" },
        program_id: { type: "string" },
        contact_id: { type: "string" },
        text: { type: "string" },
        title: { type: "string" },
        due: { type: "string", description: "YYYY-MM-DD" },
        id: { type: "string" },
        on: { type: "boolean" },
      },
      required: ["type"],
    },
  },
  {
    name: "list_notes",
    description:
      "The business notes the owners asked you to remember, with their ids (to remove one with prepare_change note_remove). They are also already in your instructions.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "save_question",
    description:
      "Adds a how-to question you could NOT answer to the owners' list, so they can write the answer once and you know it from then on. Use it only when neither the staff guides, the documents nor your other tools answer. Write the question short and general: no names, phone numbers, emails or health details.",
    input_schema: {
      type: "object",
      properties: { question: { type: "string" } },
      required: ["question"],
    },
  },
  {
    name: "list_scheduled",
    description:
      "Emails and pushes waiting for their scheduled time (with ids to cancel them), and whether the morning summary email is on.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "daily_summary",
    description:
      "The last 24 hours in one go: sign-ups (finished setup or not), new enquiries, new members, help requests waiting, today's consultations, failed payments, quiet members, unhelpful Coach answers, bounced emails, and what is scheduled. The same facts the morning summary email uses. Use for 'summary', 'catch me up', 'what did I miss'.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "weekly_plan",
    description:
      "This week's Monday plan (made every Monday morning, or from the panel): last week in numbers and up to 7 things to do this week, plus the facts behind it (consultations done but not clients, uncontacted leads, follow-ups due, consultations this week, quiet members, people who did not finish setup). Use for 'what should we do this week', 'the plan', 'priorities'.",
    input_schema: { type: "object", properties: {} },
  },
];

/** What coaches, support and content staff get: how-to answers only, so just the questions list. */
export const STAFF_TOOLS = ASSISTANT_TOOLS.filter((t) => t.name === "save_question");

const toVancouver = (day: string, time: string) =>
  zonedTime(day, time, "America/Vancouver");

const ago = (iso: string | null) => {
  if (!iso) return "never";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
const vanDate = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: "America/Vancouver",
    dateStyle: "medium",
    timeStyle: "short",
  });
const nameOf = (p: {
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
}) => [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || "(no name)";
const uuid = (s: string | undefined) => (s && /^[0-9a-f-]{36}$/i.test(s) ? s : null);

/** Plans by user id (free unless a live membership says otherwise). */
async function plans(db: Db, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const { data } = await db
    .from("memberships")
    .select("user_id,entitlement,status,period_end,cancel_at_period_end")
    .in("user_id", ids.slice(0, 500));
  for (const m of (data ?? []) as {
    user_id: string;
    entitlement: string;
    status: string;
    period_end: string | null;
    cancel_at_period_end: boolean;
  }[])
    out.set(m.user_id, resolveMembership(m).entitlement);
  return out;
}

function cleanAudience(a: z.infer<typeof audienceSchema>): Audience {
  if (a.kind === "leads")
    return {
      kind: "leads",
      lead_tags: (a.lead_tags ?? []).filter((x) => uuid(x)),
      lead_exclude: (a.lead_exclude ?? []).filter((x) => uuid(x)),
      lead_stages: a.lead_stages ?? [],
      ...(a.lead_joined ? { lead_joined: a.lead_joined } : {}),
      ...(uuid(a.follow_up) ? { follow_up: a.follow_up } : {}),
      // Same gentle start as the campaign builder: a few each day, so the inbox reputation holds.
      daily_plan: parseDailyPlan(DEFAULT_DAILY_PLAN) ?? [30, 100, 150, 200, 250, 300],
    };
  return {
    plan: a.plan ?? "all",
    consent: a.consent ?? "news",
    ...(uuid(a.tag_id) ? { tag_id: a.tag_id } : {}),
    ...(uuid(a.has_training) ? { has_training: a.has_training } : {}),
    ...(uuid(a.lacks_training) ? { lacks_training: a.lacks_training } : {}),
    ...(a.setup ? { setup: a.setup } : {}),
  };
}

function audienceText(a: Audience): string {
  if (isLeadAudience(a)) {
    const bits = ["leads we may email"];
    if (a.lead_tags?.length) bits.push(`with chosen tags`);
    if (a.lead_stages?.length)
      bits.push(`at ${a.lead_stages.map(stageLabel).join(", ")}`);
    if (a.lead_joined === "no") bits.push("who have not joined the app");
    if (a.lead_joined === "yes") bits.push("who joined the app");
    return bits.join(" ");
  }
  const plan =
    a.plan === "free"
      ? "free members"
      : a.plan === "member"
        ? "CK Members"
        : "app members";
  const setup =
    a.setup === "not_done"
      ? " who signed up but did not finish setup"
      : a.setup === "done"
        ? " who finished setup"
        : "";
  const consent = usesNewsConsent(a)
    ? " (with 'New trainings and content' on)"
    : " (only those who turned on 'Offers and news')";
  return `${plan}${setup}${a.tag_id ? ", with the chosen tag" : ""}${a.has_training ? ", who have the chosen training" : ""}${a.lacks_training ? ", who do not have the chosen training" : ""}${consent}`;
}

const json = (o: unknown) => JSON.stringify(o, null, 1);

export async function runAssistantTool(
  name: string,
  raw: unknown,
  ctx: AssistantContext,
): Promise<{ text: string; isError?: boolean; card?: AssistantCard }> {
  const schema = schemas[name as ToolName];
  if (!schema) return { text: `Unknown tool ${name}.`, isError: true };
  const parsed = schema.safeParse(raw ?? {});
  if (!parsed.success)
    return { text: `Invalid input: ${parsed.error.message}`, isError: true };
  const input = parsed.data as Record<string, unknown>;
  const { db } = ctx;
  try {
    switch (name as ToolName) {
      case "save_question": {
        await saveQuestion(db, ctx.actor, String(input.question));
        return {
          text: "Saved for the owners (Settings, Assistant, Learning). Say that you do not know yet and that you have added it to their list.",
        };
      }
      case "get_numbers": {
        const range = (input.range as "today" | "7d" | "30d" | "q") ?? "7d";
        const [d, att] = await Promise.all([loadDashboard(db, range), loadAttention(db)]);
        return {
          text: json({
            range,
            members_who_finished_setup: d.memberCount,
            metrics: d.metrics.map((m) => ({
              label: m.label,
              total: m.total,
              change_vs_before: m.change,
            })),
            health: d.rings.map((r) => `${r.label}: ${r.value}% (${r.detail})`),
            funnel: d.funnel,
            needs_attention: {
              help_requests_open: att.help,
              members_at_risk: att.risk,
              unhelpful_coach_answers_7d: att.unhelpful,
              consultations_today: att.bookings.map(
                (b) => `${vanDate(b.starts_at)} ${b.first_name} ${b.last_name}`,
              ),
              failed_payments: att.pastDue,
              bounced_emails_7d: att.bounced,
            },
          }),
        };
      }

      case "whats_new": {
        const hours = input.hours as number | undefined;
        const days = (input.days as number) ?? 7;
        const since = new Date(
          Date.now() - (hours ? hours * 3_600_000 : days * 86_400_000),
        ).toISOString();
        const [
          { data: staff },
          { data: signups },
          { data: leads },
          { data: help },
          { data: books },
        ] = await Promise.all([
          db.from("staff_roles").select("user_id").eq("active", true),
          db
            .from("profiles")
            .select("user_id,first_name,last_name,email,onboarding_complete,created_at")
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .limit(60),
          db
            .from("crm_contacts")
            .select("id,first_name,last_name,email,phone,source,stage,created_at,goal")
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .limit(60),
          db
            .from("support_requests")
            .select("id,category,message,created_at,user_id,status")
            .in("status", ["open", "in_progress"])
            .order("created_at", { ascending: false })
            .limit(20),
          db
            .from("bookings")
            .select("starts_at,first_name,last_name,status")
            .eq("status", "booked")
            .gte("starts_at", new Date().toISOString())
            .order("starts_at")
            .limit(10),
        ]);
        const staffIds = new Set(
          ((staff ?? []) as { user_id: string }[]).map((s) => s.user_id),
        );
        const people = (
          (signups ?? []) as {
            user_id: string;
            first_name: string | null;
            last_name: string | null;
            email: string | null;
            onboarding_complete: boolean;
            created_at: string;
          }[]
        ).filter((p) => !staffIds.has(p.user_id));
        const helpRows = (help ?? []) as {
          id: string;
          user_id: string;
          category: string;
          message: string;
          created_at: string;
          status: string;
        }[];
        const { data: hp } = helpRows.length
          ? await db
              .from("profiles")
              .select("user_id,first_name,last_name,email")
              .in(
                "user_id",
                helpRows.map((h) => h.user_id),
              )
          : { data: [] };
        const helpNames = new Map(
          (
            (hp ?? []) as {
              user_id: string;
              first_name: string | null;
              last_name: string | null;
              email: string | null;
            }[]
          ).map((p) => [p.user_id, nameOf(p)]),
        );
        const { data: starts } = await db
          .from("memberships")
          .select("user_id,status,entitlement,started_at")
          .gte("started_at", since)
          .in("status", ["active", "trialing"])
          .limit(50);
        return {
          text: json({
            ...(hours ? { hours } : { days }),
            new_app_signups: people.length,
            finished_setup: people.filter((p) => p.onboarding_complete).length,
            signups: people.slice(0, 30).map((p) => ({
              user_id: p.user_id,
              name: nameOf(p),
              email: p.email,
              setup: p.onboarding_complete ? "finished" : "not finished",
              joined: vanDate(p.created_at),
            })),
            new_leads: (
              (leads ?? []) as {
                id: string;
                first_name: string;
                last_name: string;
                email: string | null;
                phone: string | null;
                source: string;
                stage: string;
                goal: string | null;
                created_at: string;
              }[]
            ).map((l) => ({
              contact_id: l.id,
              name: nameOf(l),
              email: l.email,
              phone: l.phone,
              source: l.source,
              stage: stageLabel(l.stage),
              goal: l.goal,
              arrived: vanDate(l.created_at),
            })),
            help_requests_waiting: helpRows.map((h) => ({
              request_id: h.id,
              user_id: h.user_id,
              member: helpNames.get(h.user_id) ?? "(unknown)",
              topic: h.category,
              message: h.message.slice(0, 200),
              status: h.status,
              sent: vanDate(h.created_at),
            })),
            upcoming_consultations: (
              (books ?? []) as {
                starts_at: string;
                first_name: string;
                last_name: string;
              }[]
            ).map((b) => `${vanDate(b.starts_at)} ${b.first_name} ${b.last_name}`),
            memberships_started: (starts ?? []).filter(
              (s) => !staffIds.has((s as { user_id: string }).user_id),
            ).length,
          }),
        };
      }

      case "find_people": {
        const q = String(input.query)
          .replace(/[%,()]/g, " ")
          .trim();
        const like = `%${q}%`;
        const parts = q.split(/\s+/);
        const [{ data: members }, { data: leads }] = await Promise.all([
          db
            .from("profiles")
            .select(
              "user_id,first_name,last_name,email,phone,onboarding_complete,last_active_at,created_at",
            )
            .or(
              parts.length > 1
                ? `and(first_name.ilike.%${parts[0]}%,last_name.ilike.%${parts[parts.length - 1]}%),email.ilike.${like}`
                : `first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`,
            )
            .limit(10),
          db
            .from("crm_contacts")
            .select("id,first_name,last_name,email,phone,stage,source,created_at,user_id")
            .or(
              parts.length > 1
                ? `and(first_name.ilike.%${parts[0]}%,last_name.ilike.%${parts[parts.length - 1]}%),email.ilike.${like}`
                : `first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`,
            )
            .limit(10),
        ]);
        const ms = (members ?? []) as {
          user_id: string;
          first_name: string | null;
          last_name: string | null;
          email: string | null;
          phone: string | null;
          onboarding_complete: boolean;
          last_active_at: string | null;
          created_at: string;
        }[];
        const plan = await plans(
          db,
          ms.map((m) => m.user_id),
        );
        return {
          text: json({
            members: ms.map((m) => ({
              user_id: m.user_id,
              name: nameOf(m),
              email: m.email,
              phone: m.phone,
              plan: plan.get(m.user_id) ?? "free",
              setup: m.onboarding_complete ? "finished" : "not finished",
              last_active: ago(m.last_active_at),
              joined: vanDate(m.created_at),
              link: `/admin/users/${m.user_id}`,
            })),
            leads: (
              (leads ?? []) as {
                id: string;
                first_name: string;
                last_name: string;
                email: string | null;
                phone: string | null;
                stage: string;
                source: string;
                created_at: string;
                user_id: string | null;
              }[]
            ).map((l) => ({
              contact_id: l.id,
              name: nameOf(l),
              email: l.email,
              phone: l.phone,
              stage: stageLabel(l.stage),
              source: l.source,
              has_app_account: Boolean(l.user_id),
              arrived: vanDate(l.created_at),
              link: `/admin/leads?lead=${l.id}`,
            })),
          }),
        };
      }

      case "get_person": {
        const uid = uuid(input.user_id as string | undefined);
        const cid = uuid(input.contact_id as string | undefined);
        if (!uid && !cid)
          return { text: "Give a user_id or a contact_id.", isError: true };
        if (uid) {
          const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
          const [
            { data: p },
            plan,
            { data: tags },
            { data: grants },
            { data: done },
            { data: help },
          ] = await Promise.all([
            db
              .from("profiles")
              .select(
                "first_name,last_name,email,phone,onboarding_complete,last_active_at,created_at",
              )
              .eq("user_id", uid)
              .maybeSingle(),
            plans(db, [uid]),
            db.from("member_tag_map").select("member_tags(name)").eq("user_id", uid),
            db.from("program_grants").select("programs(title)").eq("user_id", uid),
            db
              .from("scheduled_actions")
              .select("status")
              .eq("user_id", uid)
              .gte("scheduled_for", since),
            db
              .from("support_requests")
              .select("id,category,message,status,created_at,staff_reply")
              .eq("user_id", uid)
              .order("created_at", { ascending: false })
              .limit(5),
          ]);
          if (!p) return { text: "No member with that id." };
          const rows = (done ?? []) as { status: string }[];
          return {
            text: json({
              name: nameOf(p),
              email: p.email,
              phone: p.phone,
              plan: plan.get(uid) ?? "free",
              setup: p.onboarding_complete ? "finished" : "not finished",
              joined: vanDate(p.created_at),
              last_active: ago(p.last_active_at),
              tags: (
                (tags ?? []) as unknown as { member_tags: { name: string } | null }[]
              )
                .map((t) => t.member_tags?.name)
                .filter(Boolean),
              trainings_given: (
                (grants ?? []) as unknown as { programs: { title: string } | null }[]
              )
                .map((g) => g.programs?.title)
                .filter(Boolean),
              workouts_30_days: {
                planned: rows.length,
                done: rows.filter((r) => r.status === "completed").length,
              },
              help_requests: help ?? [],
              link: `/admin/users/${uid}`,
            }),
          };
        }
        const [{ data: c }, { data: notes }, { data: books }, { data: tags }] =
          await Promise.all([
            db.from("crm_contacts").select("*").eq("id", cid!).maybeSingle(),
            db
              .from("crm_activities")
              .select("kind,body,created_at")
              .eq("contact_id", cid!)
              .order("created_at", { ascending: false })
              .limit(8),
            db
              .from("bookings")
              .select("starts_at,status")
              .eq("contact_id", cid!)
              .order("starts_at", { ascending: false })
              .limit(5),
            db
              .from("crm_contact_tags")
              .select("member_tags(name)")
              .eq("contact_id", cid!),
          ]);
        if (!c) return { text: "No lead with that id." };
        const l = c as Record<string, unknown>;
        return {
          text: json({
            name: nameOf(l as { first_name: string; last_name: string; email: string }),
            email: l.email,
            phone: l.phone,
            stage: stageLabel(String(l.stage)),
            source: l.source,
            goal: l.goal ?? null,
            arrived: vanDate(String(l.created_at)),
            has_app_account: Boolean(l.user_id),
            unsubscribed: Boolean(l.unsubscribed_at),
            tags: ((tags ?? []) as unknown as { member_tags: { name: string } | null }[])
              .map((t) => t.member_tags?.name)
              .filter(Boolean),
            recent_notes: (
              (notes ?? []) as { kind: string; body: string; created_at: string }[]
            ).map(
              (n) =>
                `${vanDate(n.created_at)} ${n.kind}: ${String(n.body ?? "").slice(0, 200)}`,
            ),
            bookings: ((books ?? []) as { starts_at: string; status: string }[]).map(
              (b) => `${vanDate(b.starts_at)} (${b.status})`,
            ),
            link: `/admin/leads?lead=${cid}`,
          }),
        };
      }

      case "list_options": {
        const [{ data: tags }, { data: trainings }, { data: autos }] = await Promise.all([
          db.from("member_tags").select("id,name").order("name"),
          db
            .from("programs")
            .select("id,title,slug,access_level,published,members_included")
            .order("sort_order"),
          db.from("crm_automations").select("id,name,active").order("name"),
        ]);
        return {
          text: json({
            tags,
            trainings,
            lead_stages: CRM_STAGES.map((s) => ({ key: s.key, label: s.label })),
            automations: autos,
          }),
        };
      }

      case "email_report": {
        const [list, sends] = await Promise.all([campaignList(db), leadSends(db)]);
        const per = perCampaign(sends);
        return {
          text: json(
            list.slice(0, 12).map((c) => ({
              id: c.id,
              name: c.name,
              subject: c.subject,
              state: campaignState(c).label,
              to: c.audience?.kind === "leads" ? "leads" : "app members",
              total: c.total,
              sent: c.sent,
              failed: c.failed,
              created: vanDate(c.created_at),
              ...(per.get(c.id) ? { tracking: per.get(c.id) } : {}),
              link: `/admin/emails/${c.id}`,
            })),
          ),
        };
      }

      case "count_audience": {
        const a = cleanAudience(input.audience as z.infer<typeof audienceSchema>);
        const r = await audiencePeople(db, a);
        const extra =
          a.setup === "not_done" ? (await unconfirmedSignups(db, a)).length : undefined;
        return {
          text: json({
            reaches: r.total,
            who: audienceText(a),
            sample: r.people.slice(0, 10),
            ...(extra !== undefined
              ? {
                  never_confirmed_email: extra,
                  note: "People who never confirmed their email cannot sign in and are not emailed by campaigns; Admin -> Create campaign has a button to resend their confirmation email.",
                }
              : {}),
          }),
        };
      }

      case "draft_email": {
        const a = cleanAudience(input.audience as z.infer<typeof audienceSchema>);
        let at: Date | null = null;
        if (input.send_at) {
          const t = parseSendAt(input.send_at, toVancouver);
          if (!t.ok) return { text: t.why, isError: true };
          at = t.at;
        }
        const cta = String(input.cta_url ?? "").trim();
        if (
          cta &&
          !cta.startsWith("/") &&
          !/^https:\/\/(app\.)?chardikalafitness\.com(\/|$)/.test(cta)
        )
          return {
            text: "The button link must be an app page (starting with /) or a chardikalafitness.com page.",
            isError: true,
          };
        const { data, error } = await db
          .from("email_campaigns")
          .insert({
            name: String(input.name || input.subject).slice(0, 80),
            subject: String(input.subject),
            preheader: String(input.preheader ?? ""),
            heading: String(input.heading ?? ""),
            body: String(input.body),
            cta_label: String(input.cta_label ?? ""),
            cta_url: cta,
            audience: a,
            created_by: ctx.actor,
          })
          .select("id")
          .single();
        if (error || !data)
          return { text: `Could not save the draft: ${error?.message}`, isError: true };
        const id = (data as { id: string }).id;
        await db.from("admin_audit_log").insert({
          actor_id: ctx.actor,
          action: "assistant.email_draft",
          target: id,
          details: { subject: input.subject },
        });
        const r = await audiencePeople(db, a);
        const unconfirmed =
          a.setup === "not_done" ? (await unconfirmedSignups(db, a)).length : undefined;
        const who = audienceText(a);
        return {
          text: json({
            saved_draft: id,
            reaches_now: r.total,
            who,
            link: `/admin/emails/${id}/edit`,
            ...(at ? { planned_for: whenText(at.toISOString()) } : {}),
            note: at
              ? "Nothing is scheduled yet: the owner's card has 'Schedule for' (and Send now). The time is only set after the tap."
              : "Nothing is sent. The owner sees a card with Send now and Open the draft.",
          }),
          card: {
            kind: "email",
            id,
            name: String(input.name || input.subject),
            subject: String(input.subject),
            who,
            count: r.total,
            ...(unconfirmed !== undefined ? { unconfirmed } : {}),
            ...(at ? { at: at.toISOString(), when: whenText(at.toISOString()) } : {}),
          },
        };
      }

      case "prepare_push": {
        const c = cleanPush(input);
        if (!c.ok) return { text: c.why, isError: true };
        let at: string | null = null;
        if (input.send_at) {
          const t = parseSendAt(input.send_at, toVancouver);
          if (!t.ok) return { text: t.why, isError: true };
          at = t.at.toISOString();
        }
        const targets = await pushTargets(db, {
          audience: c.push.audience,
          tagId: c.push.tag_id,
          appOnly: c.push.app_only,
        });
        let tagName: string | null = null;
        if (c.push.tag_id) {
          const { data: t } = await db
            .from("member_tags")
            .select("name")
            .eq("id", c.push.tag_id)
            .maybeSingle();
          tagName = (t as { name: string } | null)?.name ?? null;
        }
        const who = pushAudienceText(c.push, tagName);
        const token = signProposal({
          kind: "push",
          ...c.push,
          at,
          actor: ctx.actor,
          exp: Date.now() + PROPOSAL_TTL_MS,
        });
        return {
          text: json({
            prepared: true,
            reaches: targets.length,
            who,
            ...(at ? { planned_for: whenText(at) } : {}),
            note: at
              ? "Nothing is scheduled yet. The owner sees a card with the exact text and a Schedule button (valid for 1 hour)."
              : "Nothing is sent yet. The owner sees a card with the exact text and a Send button (valid for 1 hour).",
          }),
          card: {
            kind: "push",
            token,
            title: c.push.title,
            body: c.push.body,
            link: c.push.link,
            who,
            count: targets.length,
            ...(at ? { when: whenText(at) } : {}),
          },
        };
      }

      case "prepare_change": {
        const c = cleanChange(
          input,
          CRM_STAGES.map((s) => s.key),
        );
        if (!c.ok) return { text: c.why, isError: true };
        const d = await describeChange(db, c.action);
        if (!d.ok) return { text: d.why, isError: true };
        const token = signProposal({
          kind: "change",
          action: c.action,
          summary: d.summary,
          actor: ctx.actor,
          exp: Date.now() + PROPOSAL_TTL_MS,
        });
        return {
          text: json({
            prepared: d.summary,
            people: d.count,
            note: "Nothing has changed yet. The owner sees a card with Apply (valid for 1 hour).",
          }),
          card: { kind: "change", token, summary: d.summary, count: d.count },
        };
      }

      case "list_scheduled": {
        const [o, s] = await Promise.all([scheduledOverview(db), readSummary(db)]);
        return {
          text: json({
            ...o,
            morning_summary: s.on ? `on, about ${s.hour}:00 Vancouver time` : "off",
          }),
        };
      }

      case "daily_summary":
        return { text: json(await summaryFacts(db)) };

      case "list_notes":
        return { text: json(await loadNotes(db)) };

      case "weekly_plan":
        return {
          text: json({
            plan: await currentWeeklyPlan(db),
            facts: await weeklyFacts(db),
          }),
        };
    }
  } catch (e) {
    console.error("assistant tool", name, (e as Error).message);
    return { text: `That did not work: ${(e as Error).message}`, isError: true };
  }
  return { text: "Unknown tool.", isError: true };
}
