/**
 * Rules for the Admin assistant (owners and admins type what they want; it prepares pushes and
 * emails that only go out after a tap). Pure, so they can be tested.
 */

/**
 * A push or in-app message must never sell (Apple 3.1.1: the iPhone app shows no prices, buying
 * or membership offers). Returns a plain-English reason when the text looks like selling.
 */
export function pushSalesProblem(text: string): string | null {
  const t = ` ${text.toLowerCase()} `;
  const rules: [RegExp, string][] = [
    [/[$€£₹]\s?\d|\d\s?(cad|usd|dollars?)\b/, "a price"],
    [/\b(price|pricing|priced)\b/, "a price"],
    [/\b(buy|purchase|checkout|check out now|pay|paying|payment)\b/, "buying"],
    [/\b(subscribe|subscription|upgrade)\b/, "upgrading or subscribing"],
    [/\b(discount|coupon|promo code|sale|% off|percent off|free trial)\b/, "a discount"],
    [
      /\b(join|enrol|enroll|sign up for|get)\b[^.!?]{0,40}\bmembership\b/,
      "joining membership",
    ],
    [/\bmembership\b[^.!?]{0,40}\b(offer|deal|perks?|bonus)\b/, "a membership offer"],
  ];
  for (const [re, what] of rules)
    if (re.test(t))
      return `It mentions ${what}. Pushes reach the iPhone app, where Apple does not allow selling. Send this as an email instead.`;
  return null;
}

export type PushAudience = "all" | "free" | "member" | "premium";

/** A push the assistant prepared; signed so the browser cannot change it before the tap. */
export interface PushProposal {
  kind: "push";
  title: string;
  body: string;
  link: string | null;
  audience: PushAudience;
  tag_id: string | null;
  app_only: boolean;
  /** When set, the tap schedules it for this time instead of sending now (ISO). */
  at?: string | null;
  /** Who asked for it (the signed-in owner/admin). */
  actor: string;
  /** Expires (ms since 1970). */
  exp: number;
}

const clip = (v: unknown, n: number) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

/** Cleans what the model asked for. Returns the reason when it cannot be sent as written. */
export function cleanPush(input: {
  title?: unknown;
  body?: unknown;
  link?: unknown;
  audience?: unknown;
  tag_id?: unknown;
  app_only?: unknown;
}):
  | { ok: true; push: Omit<PushProposal, "actor" | "exp" | "kind"> }
  | { ok: false; why: string } {
  const title = clip(input.title, 100);
  const body = clip(input.body, 400);
  if (!title) return { ok: false, why: "A push needs a title." };
  const link = clip(input.link, 200) || null;
  if (
    link &&
    (!link.startsWith("/") ||
      link.startsWith("//") ||
      /^\/(admin|api|membership|dev)(\/|\?|$)/.test(link))
  )
    return {
      ok: false,
      why: "The link must be a page inside the app, such as /programs or /home.",
    };
  const sales = pushSalesProblem(`${title} ${body}`);
  if (sales) return { ok: false, why: sales };
  const audience = (["all", "free", "member", "premium"] as const).includes(
    input.audience as PushAudience,
  )
    ? (input.audience as PushAudience)
    : "all";
  const tag = clip(input.tag_id, 40);
  return {
    ok: true,
    push: {
      title,
      body,
      link,
      audience,
      tag_id: /^[0-9a-f-]{36}$/i.test(tag) ? tag : null,
      app_only: input.app_only === true,
    },
  };
}

/** Plain English for who a push goes to. */
export function pushAudienceText(
  p: { audience: PushAudience; app_only: boolean },
  tag?: string | null,
): string {
  const who =
    p.audience === "free"
      ? "free members"
      : p.audience === "member"
        ? "CK Members"
        : p.audience === "premium"
          ? "premium (coaching) members"
          : "everyone who finished setup";
  return `${who}${tag ? ` tagged "${tag}"` : ""}${p.app_only ? ", only people with the iPhone app" : ""}`;
}

/** How long the owner has to tap Send on a prepared push. */
export const PROPOSAL_TTL_MS = 60 * 60_000;

/** The chat history the browser keeps and sends back (last turns only, trimmed). */
export function cleanAssistantHistory(
  raw: unknown,
  max = 12,
): { role: "user" | "assistant"; content: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of raw.slice(-max)) {
    const role = (m as { role?: unknown })?.role;
    const content = clip((m as { content?: unknown })?.content, 4000);
    if ((role === "user" || role === "assistant") && content) out.push({ role, content });
  }
  // The model needs the history to start with the owner's own message.
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

// ---------------------------------------------------------------- Stage 2: changes by command

/** Most people one change can touch (larger lists belong in Admin's bulk tools). */
export const CHANGE_LIMIT = 100;

/** A change the assistant prepared. Nothing happens until the owner taps Apply. */
export type ChangeAction =
  | { type: "member_tag_add" | "member_tag_remove"; tag: string; user_ids: string[] }
  | { type: "lead_tag_add" | "lead_tag_remove"; tag: string; contact_ids: string[] }
  | { type: "lead_stage"; stage: string; contact_ids: string[]; note: string | null }
  | { type: "give_training"; program_id: string; user_ids: string[] }
  | { type: "lead_note"; contact_id: string; text: string }
  | { type: "lead_follow_up"; contact_id: string; title: string; due: string }
  | { type: "cancel_scheduled_push"; id: string }
  | { type: "cancel_scheduled_email"; id: string }
  | { type: "daily_summary"; on: boolean }
  | {
      type: "support_reply";
      request_ids: string[];
      reply: string;
      status: "open" | "in_progress" | "resolved";
    }
  | { type: "member_message"; user_ids: string[]; text: string }
  | {
      type: "email_person";
      to: "member" | "lead";
      id: string;
      subject: string;
      body: string;
    }
  | { type: "note_add"; text: string }
  | { type: "note_remove"; id: string }
  | { type: "auto_drafts"; on: boolean };

export interface ChangeProposal {
  kind: "change";
  action: ChangeAction;
  /** Plain English shown on the card and kept in the audit log. */
  summary: string;
  actor: string;
  exp: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ids = (v: unknown): string[] =>
  Array.isArray(v)
    ? [...new Set(v.map((x) => String(x)).filter((x) => UUID.test(x)))]
    : [];

/** Checks what the model asked to change. Returns the reason when it cannot be done as written. */
export function cleanChange(
  input: Record<string, unknown>,
  stages: readonly string[],
): { ok: true; action: ChangeAction } | { ok: false; why: string } {
  const type = String(input.type ?? "");
  const many = (list: string[], what: string) =>
    !list.length
      ? `Give at least one ${what} id (find them with find_people).`
      : list.length > CHANGE_LIMIT
        ? `At most ${CHANGE_LIMIT} people per change. Use Admin's bulk tools for bigger lists.`
        : null;
  switch (type) {
    case "member_tag_add":
    case "member_tag_remove":
    case "lead_tag_add":
    case "lead_tag_remove": {
      const tag = clip(input.tag, 40);
      if (!tag) return { ok: false, why: "Which tag? Give its name." };
      const lead = type.startsWith("lead");
      const list = ids(lead ? input.contact_ids : input.user_ids);
      const bad = many(list, lead ? "lead (contact)" : "member (user)");
      if (bad) return { ok: false, why: bad };
      return lead
        ? { ok: true, action: { type, tag, contact_ids: list } as ChangeAction }
        : { ok: true, action: { type, tag, user_ids: list } as ChangeAction };
    }
    case "lead_stage": {
      const stage = String(input.stage ?? "");
      if (!stages.includes(stage))
        return { ok: false, why: `Stage must be one of: ${stages.join(", ")}.` };
      const list = ids(input.contact_ids);
      const bad = many(list, "lead (contact)");
      if (bad) return { ok: false, why: bad };
      return {
        ok: true,
        action: { type, stage, contact_ids: list, note: clip(input.note, 300) || null },
      };
    }
    case "give_training": {
      const program_id = String(input.program_id ?? "");
      if (!UUID.test(program_id))
        return { ok: false, why: "Which training? Give its id (list_options)." };
      const list = ids(input.user_ids);
      const bad = many(list, "member (user)");
      if (bad) return { ok: false, why: bad };
      return { ok: true, action: { type, program_id, user_ids: list } };
    }
    case "lead_note": {
      const contact_id = String(input.contact_id ?? "");
      const text = String(input.text ?? "")
        .trim()
        .slice(0, 2000);
      if (!UUID.test(contact_id) || !text)
        return { ok: false, why: "A note needs the lead's contact id and the words." };
      return { ok: true, action: { type, contact_id, text } };
    }
    case "lead_follow_up": {
      const contact_id = String(input.contact_id ?? "");
      const title = clip(input.title, 200);
      const due = String(input.due ?? "");
      if (!UUID.test(contact_id) || !title || !/^\d{4}-\d{2}-\d{2}$/.test(due))
        return {
          ok: false,
          why: "A follow-up needs the lead's contact id, what to do and a due day (YYYY-MM-DD).",
        };
      return { ok: true, action: { type, contact_id, title, due } };
    }
    case "cancel_scheduled_push":
    case "cancel_scheduled_email": {
      const id = clip(input.id, 40);
      if (!id) return { ok: false, why: "Which one? Give its id (list_scheduled)." };
      return { ok: true, action: { type, id } };
    }
    case "daily_summary":
    case "auto_drafts":
      return { ok: true, action: { type, on: input.on !== false } };
    case "support_reply": {
      const list = ids(input.request_ids).slice(0, 50);
      const reply = String(input.reply ?? "")
        .trim()
        .slice(0, 2000);
      const status = (["open", "in_progress", "resolved"] as const).includes(
        input.status as "open",
      )
        ? (input.status as "open" | "in_progress" | "resolved")
        : "resolved";
      if (!list.length) return { ok: false, why: "Which help request? Give its id." };
      if (!reply) return { ok: false, why: "Write the reply." };
      return { ok: true, action: { type, request_ids: list, reply, status } };
    }
    case "member_message": {
      const list = ids(input.user_ids);
      const bad = many(list, "member (user)");
      if (bad) return { ok: false, why: bad };
      const text = String(input.text ?? "")
        .trim()
        .slice(0, 500);
      if (!text) return { ok: false, why: "Write the message." };
      // It reaches the member's phone as a push, so the Apple rule applies.
      const sales = pushSalesProblem(text);
      if (sales) return { ok: false, why: sales };
      return { ok: true, action: { type, user_ids: list, text } };
    }
    case "email_person": {
      const to = input.to === "lead" ? "lead" : input.to === "member" ? "member" : null;
      const id = String(input.id ?? "");
      const subject = clip(input.subject, 150);
      const body = String(input.body ?? "")
        .trim()
        .slice(0, 4000);
      if (!to || !UUID.test(id))
        return {
          ok: false,
          why: "Say who: to 'member' with a user id, or 'lead' with a contact id.",
        };
      if (!subject || !body)
        return { ok: false, why: "An email needs a subject and words." };
      return { ok: true, action: { type, to, id, subject, body } };
    }
    case "note_add": {
      const text = clip(input.text, NOTE_MAX);
      if (!text) return { ok: false, why: "What should I remember?" };
      return { ok: true, action: { type, text } };
    }
    case "note_remove": {
      const id = clip(input.id, 20);
      if (!id) return { ok: false, why: "Which note? Give its id (list_notes)." };
      return { ok: true, action: { type, id } };
    }
  }
  return { ok: false, why: `Unknown change "${type}".` };
}

// ---------------------------------------------------------------- Stage 2: scheduling

/**
 * "2026-12-20T09:00" (Vancouver time, as the owner typed it) to an instant. Must be at least
 * 5 minutes ahead and at most 60 days ahead. `toInstant` is the time-zone conversion (zonedTime).
 */
export function parseSendAt(
  local: unknown,
  toInstant: (day: string, time: string) => Date,
  now = new Date(),
): { ok: true; at: Date } | { ok: false; why: string } {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})$/.exec(String(local ?? "").trim());
  if (!m)
    return { ok: false, why: "Give the time as YYYY-MM-DDTHH:MM (Vancouver time)." };
  const at = toInstant(m[1], `${m[2]}:${m[3]}`);
  if (Number.isNaN(at.getTime())) return { ok: false, why: "That time does not exist." };
  if (at.getTime() < now.getTime() + 5 * 60_000)
    return { ok: false, why: "That time has passed (or is less than 5 minutes away)." };
  if (at.getTime() > now.getTime() + 60 * 86_400_000)
    return { ok: false, why: "Schedule at most 60 days ahead." };
  return { ok: true, at };
}

/** A push waiting for its time (kept in app_settings "scheduled_pushes"). */
export interface ScheduledPush {
  id: string;
  at: string;
  title: string;
  body: string;
  link: string | null;
  audience: PushAudience;
  tag_id: string | null;
  app_only: boolean;
  actor: string;
  created_at: string;
}

/** Splits the waiting pushes into the ones due now and the rest (soonest first). */
export function duePushes(
  list: unknown,
  now = new Date(),
): { due: ScheduledPush[]; rest: ScheduledPush[] } {
  const all = (Array.isArray(list) ? (list as ScheduledPush[]) : [])
    .filter((p) => p && typeof p.id === "string" && typeof p.at === "string")
    .sort((a, b) => a.at.localeCompare(b.at));
  const t = now.getTime();
  return {
    due: all.filter((p) => new Date(p.at).getTime() <= t),
    rest: all.filter((p) => new Date(p.at).getTime() > t),
  };
}

// ---------------------------------------------------------------- Stage 2: daily summary

export interface DailySummarySetting {
  on: boolean;
  /** Vancouver hour it goes out (0-23). */
  hour: number;
  /** Vancouver day it last went out (YYYY-MM-DD). */
  last_sent: string | null;
}

export function readSummarySetting(v: unknown): DailySummarySetting {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const hour = Number(o.hour);
  return {
    on: o.on !== false,
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 7,
    last_sent: typeof o.last_sent === "string" ? o.last_sent : null,
  };
}

/** Due once a day, at or after the chosen Vancouver hour (`today`/`hourNow` are Vancouver time). */
export function summaryDue(
  s: DailySummarySetting,
  today: string,
  hourNow: number,
): boolean {
  return s.on && hourNow >= s.hour && s.last_sent !== today;
}

export interface SummaryFacts {
  day: string;
  signups: number;
  finishedSetup: number;
  notFinished: number;
  leads: { name: string; source: string }[];
  help: number;
  consults: string[];
  membersStarted: number;
  pastDue: number;
  atRisk: number;
  unhelpful: number;
  bounced: number;
  scheduled: string[];
  /** Names on today's "contact these people" list, hottest first. */
  hot?: string[];
}

/** The morning email's paragraphs, in the campaign body format (blank line = paragraph, "- " = list). */
export function summaryBody(f: SummaryFacts): string {
  const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  const out: string[] = [
    "Good morning {{name}}. Here is the last 24 hours at CK Fitness.",
  ];
  out.push(
    "## New people",
    [
      `- ${n(f.signups, "new app sign-up", "new app sign-ups")} (${f.finishedSetup} finished setup, ${f.notFinished} not yet)`,
      `- ${n(f.leads.length, "new lead or enquiry", "new leads and enquiries")}`,
      ...f.leads.slice(0, 8).map((l) => `- ${l.name} (${l.source})`),
      `- ${n(f.membersStarted, "new CK Member", "new CK Members")}`,
    ].join("\n"),
  );
  if (f.hot?.length)
    out.push(
      "## Contact these people today",
      f.hot.map((x) => `- ${x}`).join("\n"),
      "Why each one is on the list, and a first message, are at the top of Admin, Today.",
    );
  const todo: string[] = [];
  if (f.help) todo.push(`- ${n(f.help, "help request is", "help requests are")} waiting`);
  if (f.consults.length)
    todo.push(
      `- ${n(f.consults.length, "consultation", "consultations")} today: ${f.consults.join(", ")}`,
    );
  if (f.pastDue) todo.push(`- ${n(f.pastDue, "payment has", "payments have")} failed`);
  if (f.atRisk)
    todo.push(`- ${n(f.atRisk, "member has", "members have")} gone quiet (call list)`);
  if (f.unhelpful)
    todo.push(
      `- ${n(f.unhelpful, "Ask Coach answer was", "Ask Coach answers were")} marked unhelpful this week`,
    );
  if (f.bounced)
    todo.push(`- ${n(f.bounced, "email bounced", "emails bounced")} this week`);
  out.push(
    "## Needs you",
    todo.length ? todo.join("\n") : "Nothing urgent. Enjoy your day.",
  );
  if (f.scheduled.length)
    out.push(
      "## Going out soon",
      f.scheduled
        .slice(0, 6)
        .map((s) => `- ${s}`)
        .join("\n"),
    );
  out.push("Open the Admin and ask the Assistant if you want anything done.");
  return out.join("\n\n");
}

// ---------------------------------------------------------------- Stage 3: what the assistant remembers

/** A business fact the owners told the assistant to keep in mind (app_settings "assistant_notes"). */
export interface AssistantNote {
  id: string;
  text: string;
  by: string;
  at: string;
}
export const NOTE_MAX = 500;
export const NOTES_LIMIT = 40;

export function readNotes(v: unknown): AssistantNote[] {
  return (Array.isArray(v) ? v : [])
    .filter(
      (n): n is AssistantNote =>
        Boolean(n) && typeof n.id === "string" && typeof n.text === "string",
    )
    .slice(0, NOTES_LIMIT);
}

/** The notes as a block for the assistant's instructions. */
export function notesBlock(notes: AssistantNote[]): string {
  if (!notes.length) return "OWNER NOTES: none yet.";
  return [
    "OWNER NOTES (facts the owners asked you to remember; they win over the guide when they disagree):",
    ...notes.map((n) => `- [${n.id}] ${n.at.slice(0, 10)}: ${n.text}`),
  ].join("\n");
}

/** What changed since the owner last opened the assistant (for the little briefing). */
export function briefingLine(c: {
  signups: number;
  leads: number;
  help: number;
  bookings: number;
}): string | null {
  const bits: string[] = [];
  const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  if (c.leads) bits.push(n(c.leads, "new enquiry", "new enquiries"));
  if (c.signups) bits.push(n(c.signups, "new sign-up", "new sign-ups"));
  if (c.help) bits.push(n(c.help, "help request", "help requests"));
  if (c.bookings)
    bits.push(n(c.bookings, "new consultation booked", "new consultations booked"));
  return bits.length ? bits.join(", ") : null;
}

// ---------------------------------------------------------------- Stage 4: replies drafted before you ask

/**
 * A reply the assistant wrote on its own when something arrived (a new enquiry or a help request),
 * waiting in "Ready for you" for an owner to send, change or dismiss. Kept server-side in
 * app_settings "assistant_inbox", so the browser only ever sends the item's id and any edits.
 */
export interface InboxItem {
  id: string;
  /** What it is about: a new enquiry, a help request, or a follow-up the assistant noticed. */
  source: "lead" | "help" | "followup" | "consult" | "quiet";
  /** The lead's contact id, or the first help request id. */
  ref: string;
  /** "New enquiry: Ravi K (website)". */
  title: string;
  /** What they wrote or want (short). */
  context: string;
  /** How the reply goes out. */
  channel: "email" | "whatsapp" | "app" | "coach";
  /** For email: who it goes to. */
  to?: "member" | "lead";
  /** The member/lead id the action needs (email or app reply). */
  target: string;
  /** Help requests: every id of that member's same request. */
  request_ids?: string[];
  /** WhatsApp: the number in +1... form. */
  phone?: string;
  subject?: string;
  body: string;
  state: "pending" | "sent" | "dismissed";
  created_at: string;
  done_at?: string;
}

export const INBOX_LIMIT = 60;

export function readInbox(v: unknown): InboxItem[] {
  return (Array.isArray(v) ? v : []).filter(
    (i): i is InboxItem =>
      Boolean(i) &&
      typeof i.id === "string" &&
      typeof i.ref === "string" &&
      typeof i.body === "string" &&
      ["pending", "sent", "dismissed"].includes(i.state),
  );
}

/** Keeps every pending item for 14 days, finished ones for 3, and at most INBOX_LIMIT (newest). */
export function pruneInbox(list: InboxItem[], now = new Date()): InboxItem[] {
  const t = now.getTime();
  return list
    .filter((i) => {
      const age = t - new Date(i.done_at ?? i.created_at).getTime();
      return i.state === "pending" ? age < 14 * 86_400_000 : age < 3 * 86_400_000;
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, INBOX_LIMIT);
}

/**
 * A lead gets a drafted reply only when it is a real new enquiry: from the website, a booking page
 * or a form (not an app sign-up, not added by staff or imported), and still at "New lead".
 */
export function leadNeedsDraft(l: {
  source: string;
  stage: string;
  created_by: string | null;
  external_id: string | null;
  email: string | null;
  phone: string | null;
}): boolean {
  return (
    l.source !== "app" &&
    l.stage === "new" &&
    !l.created_by &&
    !l.external_id &&
    Boolean(l.email || l.phone)
  );
}

/** wa.me link that opens WhatsApp with the message typed in (null without a usable number). */
export function whatsappLink(
  phone: string | null | undefined,
  text: string,
): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  const n = digits.length === 10 ? `1${digits}` : digits;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

// ---------------------------------------------------------------- Stage 5: follow-ups and learning

/** Follow-up drafts per Vancouver day, and who was already followed up (key -> day). */
export interface FollowupState {
  day: string;
  count: number;
  handled: Record<string, string>;
}
export const FOLLOWUP_HOUR = 10;
export const FOLLOWUPS_PER_DAY = 6;

export function readFollowups(v: unknown, today: string): FollowupState {
  const o = (v && typeof v === "object" ? v : {}) as Partial<FollowupState>;
  const handled: Record<string, string> = {};
  const cutoff = Date.parse(`${today}T00:00:00Z`) - 90 * 86_400_000;
  for (const [k, d] of Object.entries(o.handled ?? {}))
    if (typeof d === "string" && Date.parse(`${d}T00:00:00Z`) >= cutoff) handled[k] = d;
  return {
    day: today,
    count: o.day === today && typeof o.count === "number" ? o.count : 0,
    handled,
  };
}

/** Follow-ups are drafted from 10 AM Vancouver, up to the daily cap. */
export function followupsDue(
  s: FollowupState,
  hourNow: number,
  cap: number = FOLLOWUPS_PER_DAY,
): boolean {
  return hourNow >= FOLLOWUP_HOUR && s.count < cap;
}

/** Was this person followed up within the last `days` days? */
export function recentlyHandled(
  s: FollowupState,
  key: string,
  today: string,
  days: number,
) {
  const d = s.handled[key];
  return (
    Boolean(d) &&
    Date.parse(`${today}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`) < days * 86_400_000
  );
}

/**
 * A lead we answered (Contacted) who has gone quiet for 3 to 21 days gets one gentle follow-up.
 */
export function leadNeedsFollowUp(
  l: {
    stage: string;
    last_activity_at: string;
    email: string | null;
    phone: string | null;
  },
  now = new Date(),
): boolean {
  const quiet = now.getTime() - new Date(l.last_activity_at).getTime();
  return (
    l.stage === "contacted" &&
    quiet >= 3 * 86_400_000 &&
    quiet <= 21 * 86_400_000 &&
    Boolean(l.email || l.phone)
  );
}

/** How the owners changed a draft before sending it: the assistant copies their style. */
export interface StyleExample {
  kind: string;
  before: string;
  after: string;
  at: string;
}
export const STYLE_LIMIT = 8;

/** Adds an edit to the examples, newest first, when the change is more than a typo. */
export function addStyleExample(list: unknown, ex: StyleExample): StyleExample[] {
  const old = (Array.isArray(list) ? list : []).filter(
    (e): e is StyleExample =>
      Boolean(e) && typeof e.before === "string" && typeof e.after === "string",
  );
  const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
  const a = norm(ex.before);
  const b = norm(ex.after);
  if (!b || a === b || Math.abs(a.length - b.length) + diffWords(a, b) < 4)
    return old.slice(0, STYLE_LIMIT);
  return [
    { ...ex, before: ex.before.slice(0, 1200), after: ex.after.slice(0, 1200) },
    ...old,
  ].slice(0, STYLE_LIMIT);
}

function diffWords(a: string, b: string): number {
  const A = new Set(a.split(" "));
  const B = new Set(b.split(" "));
  let n = 0;
  for (const w of B) if (!A.has(w)) n++;
  for (const w of A) if (!B.has(w)) n++;
  return n;
}

export function styleBlock(list: StyleExample[]): string {
  if (!list.length) return "";
  return [
    "HOW THE OWNERS EDIT YOUR DRAFTS (newest first). Copy their wording, length and tone:",
    ...list.map(
      (e, i) =>
        `Example ${i + 1} (${e.kind})\nYour draft:\n${e.before}\nWhat they sent:\n${e.after}`,
    ),
  ].join("\n\n");
}

// ---------------------------------------------------------------- Stage 6: the owners' controls

/** Admin -> Settings -> Assistant (app_settings "assistant_settings"). */
export interface AssistantSettings {
  /** Phone alerts when a reply or follow-up is ready: one each, one combined, or none. */
  alerts: "each" | "combined" | "off";
  /** Who gets them (user ids). Empty = every owner and admin. */
  alert_to: string[];
  /** No alerts from quiet_start to quiet_end (Vancouver hours); they come as one in the morning. */
  quiet_start: number;
  quiet_end: number;
  followup_consult: boolean;
  followup_lead: boolean;
  followup_quiet: boolean;
  followups_per_day: number;
  /** The Monday plan: on/off and the Vancouver hour it is made (Mondays only). */
  weekly_plan: boolean;
  weekly_hour: number;
}

export const ASSISTANT_DEFAULTS: AssistantSettings = {
  alerts: "each",
  alert_to: [],
  quiet_start: 21,
  quiet_end: 8,
  followup_consult: true,
  followup_lead: true,
  followup_quiet: true,
  followups_per_day: FOLLOWUPS_PER_DAY,
  weekly_plan: true,
  weekly_hour: 8,
};

const hourOr = (v: unknown, d: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : d;
};

export function readAssistantSettings(v: unknown): AssistantSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = ASSISTANT_DEFAULTS;
  const per = Number(o.followups_per_day);
  return {
    alerts: (["each", "combined", "off"] as const).includes(o.alerts as "each")
      ? (o.alerts as AssistantSettings["alerts"])
      : d.alerts,
    alert_to: Array.isArray(o.alert_to)
      ? [...new Set(o.alert_to.map(String).filter((x) => UUID.test(x)))].slice(0, 20)
      : [],
    quiet_start: hourOr(o.quiet_start, d.quiet_start),
    quiet_end: hourOr(o.quiet_end, d.quiet_end),
    followup_consult: o.followup_consult !== false,
    followup_lead: o.followup_lead !== false,
    followup_quiet: o.followup_quiet !== false,
    followups_per_day:
      Number.isInteger(per) && per >= 0 && per <= 20 ? per : d.followups_per_day,
    weekly_plan: o.weekly_plan !== false,
    weekly_hour: hourOr(o.weekly_hour, d.weekly_hour),
  };
}

/** Quiet from `start` up to (not including) `end`; works across midnight. Same hours = never quiet. */
export function inQuietHours(hour: number, start: number, end: number): boolean {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/**
 * Which alerts to send now. During quiet hours nothing is sent and the count is kept; the first
 * run after quiet hours sends one combined alert for everything that waited.
 */
export function planAlerts(
  s: AssistantSettings,
  titles: string[],
  hour: number,
  backlog: number,
): { notices: { title: string; body: string }[]; backlog: number } {
  if (s.alerts === "off") return { notices: [], backlog: 0 };
  if (inQuietHours(hour, s.quiet_start, s.quiet_end))
    return { notices: [], backlog: backlog + titles.length };
  const total = titles.length + backlog;
  if (!total) return { notices: [], backlog: 0 };
  if (s.alerts === "each" && backlog === 0)
    return {
      notices: titles.map((t) => ({
        title: t,
        body: "Open the Assistant to send, change or dismiss it.",
      })),
      backlog: 0,
    };
  return {
    notices: [
      {
        title: `${total} ${total === 1 ? "reply is" : "replies are"} ready in the Assistant`,
        body: titles.length
          ? `${titles.slice(0, 3).join("; ")}${total > Math.min(3, titles.length) ? " and more" : ""}.`
          : "Waiting since last night. Open the Assistant to send, change or dismiss them.",
      },
    ],
    backlog: 0,
  };
}

// ---------------------------------------------------------------- The Monday plan

export interface PlanItem {
  title: string;
  why: string;
  /** What tapping the item asks the assistant (so it prepares the cards). */
  ask: string;
}

export interface WeeklyPlan {
  /** Monday of the week (YYYY-MM-DD, Vancouver). */
  week: string;
  created_at: string;
  intro: string;
  items: PlanItem[];
}

export const PLAN_ITEMS_MAX = 7;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 0 = Monday ... 6 = Sunday, for a YYYY-MM-DD day. */
export function weekdayOf(day: string): number {
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** The Monday of the week a YYYY-MM-DD day is in. */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - weekdayOf(day));
  return d.toISOString().slice(0, 10);
}

function cleanItem(v: unknown): PlanItem | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const t = (x: unknown, max: number) =>
    typeof x === "string" ? x.trim().slice(0, max) : "";
  const item = { title: t(o.title, 90), why: t(o.why, 300), ask: t(o.ask, 400) };
  return item.title && item.ask ? item : null;
}

export function cleanPlanItems(v: unknown): PlanItem[] {
  return (Array.isArray(v) ? v : [])
    .map(cleanItem)
    .filter((x): x is PlanItem => Boolean(x))
    .slice(0, PLAN_ITEMS_MAX);
}

export function readWeeklyPlan(v: unknown): WeeklyPlan | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (typeof o.week !== "string" || !DAY_RE.test(o.week)) return null;
  const items = cleanPlanItems(o.items);
  return {
    week: o.week,
    created_at: typeof o.created_at === "string" ? o.created_at : "",
    intro: typeof o.intro === "string" ? o.intro.slice(0, 1200) : "",
    items,
  };
}

/** Make this week's plan now? Mondays from the chosen hour, once per week. */
export function weeklyPlanDue(
  s: Pick<AssistantSettings, "weekly_plan" | "weekly_hour">,
  lastWeek: string | null,
  today: string,
  hour: number,
): boolean {
  return (
    s.weekly_plan &&
    weekdayOf(today) === 0 &&
    hour >= s.weekly_hour &&
    lastWeek !== mondayOf(today)
  );
}

export interface WeeklyFacts {
  week: string;
  last: {
    signups: number;
    finishedSetup: number;
    enquiries: number;
    consultsDone: number;
    noShows: number;
    newClients: number;
    workouts: number;
    trained: string;
  };
  consultDone: { name: string; days: number }[];
  newLeads: string[];
  tasksDue: { name: string; title: string }[];
  consultsThisWeek: { when: string; name: string; goal: string }[];
  quiet: number;
  notFinished: number;
  help: number;
  ready: number;
  pastDue: number;
  scheduled: string[];
}

const names = (list: string[], max = 4) =>
  list.length > max
    ? `${list.slice(0, max).join(", ")} and ${list.length - max} more`
    : list.join(", ");

/** The plan's items, most useful first, worked out from the numbers alone (the AI may reword them). */
export function planCandidates(f: WeeklyFacts): PlanItem[] {
  const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  const out: PlanItem[] = [];
  if (f.consultDone.length)
    out.push({
      title: `Follow up ${n(f.consultDone.length, "consultation", "consultations")}`,
      why: `${names(f.consultDone.map((c) => c.name))} had a consultation but are not clients yet.`,
      ask: "Write a warm follow-up for each lead whose consultation is done but who is not a client yet, and show them to me as ready replies.",
    });
  if (f.newLeads.length)
    out.push({
      title: `Reply to ${n(f.newLeads.length, "new enquiry", "new enquiries")}`,
      why: `${names(f.newLeads)} have not been contacted yet.`,
      ask: "Write a first reply for each new lead who has not been contacted yet.",
    });
  if (f.help)
    out.push({
      title: `Answer ${n(f.help, "help request", "help requests")}`,
      why: "Members are waiting for a reply in the app.",
      ask: "Show me the open help requests and prepare a reply for each.",
    });
  if (f.ready)
    out.push({
      title: `Send ${n(f.ready, "ready reply", "ready replies")}`,
      why: "Already written and waiting for your tap.",
      ask: "Show me the ready replies that are waiting.",
    });
  if (f.tasksDue.length)
    out.push({
      title: `Do ${n(f.tasksDue.length, "follow-up", "follow-ups")} due this week`,
      why: f.tasksDue
        .slice(0, 3)
        .map((t) => `${t.name}: ${t.title}`)
        .join("; "),
      ask: "List my lead follow-ups due this week and suggest what to say to each.",
    });
  if (f.consultsThisWeek.length)
    out.push({
      title: `Prepare for ${n(f.consultsThisWeek.length, "consultation", "consultations")}`,
      why: f.consultsThisWeek
        .slice(0, 3)
        .map((c) => `${c.when} ${c.name}`)
        .join(", "),
      ask: "Tell me about each consultation booked this week: who, when, and their goal, with one tip for each call.",
    });
  if (f.quiet)
    out.push({
      title: `Check in with ${n(f.quiet, "quiet member", "quiet members")}`,
      why: "They have not trained for 7 days or more.",
      ask: "Prepare a short, kind check-in message for the members who have not trained for 7 days or more.",
    });
  if (f.notFinished)
    out.push({
      title: `Help ${n(f.notFinished, "person", "people")} finish setup`,
      why: "Signed up in the last 30 days but never finished setting up.",
      ask: "Draft a 'Finish your setup' email to the people who signed up but did not finish setting up.",
    });
  if (f.pastDue)
    out.push({
      title: `Sort ${n(f.pastDue, "payment problem", "payment problems")}`,
      why: "A card was declined.",
      ask: "Who has a payment problem right now?",
    });
  out.push({
    title: "One message to members this week",
    why: "Keep members training with a short push or email.",
    ask: "Suggest one push and one email for members this week, based on what is coming up, and prepare the push.",
  });
  return out.slice(0, PLAN_ITEMS_MAX);
}

/** A plain intro when the AI is not available. */
export function planIntro(f: WeeklyFacts): string {
  const l = f.last;
  return `Last week: ${l.signups} new sign-ups (${l.finishedSetup} finished setup), ${l.enquiries} enquiries, ${l.consultsDone} consultations done, ${l.newClients} new clients and ${l.workouts} workouts done (${l.trained} of members trained).`;
}

/** The Monday email body (campaign layout syntax). */
export function weeklyPlanBody(plan: WeeklyPlan, f: WeeklyFacts): string {
  const out = [
    "Good morning {{name}}. Here is your plan for this week at CK Fitness.",
    plan.intro,
  ];
  out.push(
    "## This week",
    plan.items.map((i, k) => `- ${k + 1}. ${i.title}: ${i.why}`).join("\n"),
  );
  if (f.scheduled.length)
    out.push(
      "## Already going out",
      f.scheduled
        .slice(0, 6)
        .map((s) => `- ${s}`)
        .join("\n"),
    );
  out.push(
    "Open the Admin assistant and tap an item: it prepares the messages for you, and nothing goes out until you tap Send.",
  );
  return out.filter(Boolean).join("\n\n");
}
