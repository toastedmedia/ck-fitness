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
