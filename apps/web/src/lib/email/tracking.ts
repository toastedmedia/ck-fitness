import { createHmac, timingSafeEqual } from "node:crypto";
import { offerOfLink, promoOf } from "@ck/core";

/** Signed links for counting clicks and opens, and checking Resend's delivery messages. */
const secret = () => process.env.CRON_SECRET ?? "";
const UUID = /^[0-9a-f-]{36}$/;

const mac = (text: string) =>
  createHmac("sha256", secret()).update(text).digest("base64url").slice(0, 32);

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function clickUrl(base: string, campaign: string, contact: string, url: string) {
  const q = new URLSearchParams({
    c: campaign,
    p: contact,
    u: url,
    s: mac(`click:${campaign}:${contact}:${url}`),
  });
  return `${base}/api/email/click?${q}`;
}

export function openUrl(base: string, campaign: string, contact: string) {
  const q = new URLSearchParams({
    c: campaign,
    p: contact,
    s: mac(`open:${campaign}:${contact}`),
  });
  return `${base}/api/email/open?${q}`;
}

/** The ids (and destination) only when the signature is ours: never an open redirect. */
export function verifyClick(q: URLSearchParams) {
  const [c, p, u, s] = ["c", "p", "u", "s"].map((k) => q.get(k) ?? "");
  if (!secret() || !UUID.test(c!) || !UUID.test(p!) || !/^https:\/\//i.test(u!))
    return null;
  return same(s!, mac(`click:${c}:${p}:${u}`))
    ? { campaign: c!, contact: p!, url: u! }
    : null;
}

export function verifyOpen(q: URLSearchParams) {
  const [c, p, s] = ["c", "p", "s"].map((k) => q.get(k) ?? "");
  if (!secret() || !UUID.test(c!) || !UUID.test(p!)) return null;
  return same(s!, mac(`open:${c}:${p}`)) ? { campaign: c!, contact: p! } : null;
}

/**
 * One of our Stripe payment links in an email becomes our own join address for that person, so we
 * know who opened checkout. Any other address (and any without a signing secret) stays as it is.
 */
export function personalJoinLink(
  base: string,
  url: string,
  who: { kind: "lead" | "member"; id: string },
): string {
  const offer = offerOfLink(url);
  if (!offer || !secret()) return url;
  const q = new URLSearchParams({
    o: offer,
    k: who.kind,
    p: who.id,
    s: mac(`join:${who.kind}:${who.id}`),
  });
  const promo = promoOf(new URL(url.trim()).searchParams.get("prefilled_promo_code"));
  if (promo) q.set("code", promo);
  return `${base}/membership/join?${q}`;
}

/** Who a join link was sent to, only when the signature is ours. */
export function verifyJoin(q: URLSearchParams) {
  const [k, p, s] = ["k", "p", "s"].map((x) => q.get(x) ?? "");
  if (!secret() || (k !== "lead" && k !== "member") || !UUID.test(p!)) return null;
  return same(s!, mac(`join:${k}:${p}`))
    ? { kind: k as "lead" | "member", id: p! }
    : null;
}

/** Resend signs its webhooks the Svix way: HMAC of "id.timestamp.body" with the whsec_ key. */
export function verifyResendWebhook(
  signingSecret: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  body: string,
  nowSec: number,
): boolean {
  const { id, timestamp, signature } = headers;
  if (!signingSecret || !id || !timestamp || !signature) return false;
  if (Math.abs(nowSec - Number(timestamp)) > 300) return false;
  const key = Buffer.from(signingSecret.replace(/^whsec_/, ""), "base64");
  const want = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  return signature.split(" ").some((part) => same(part.split(",")[1] ?? "", want));
}
