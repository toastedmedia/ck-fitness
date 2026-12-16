import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PushProposal } from "@ck/core";

/**
 * A push the assistant prepared travels to the browser and back as a signed token, so what is sent
 * after the tap is exactly what was shown, for the person who asked, within the hour.
 */
const secret = () => process.env.CRON_SECRET ?? "";

export function signProposal(p: PushProposal): string {
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  const mac = createHmac("sha256", secret())
    .update(`assistant:${body}`)
    .digest("base64url");
  return `${body}.${mac}`;
}

export function verifyProposal(token: string, actor: string): PushProposal | null {
  if (!secret() || typeof token !== "string") return null;
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const body = token.slice(0, i);
  const want = createHmac("sha256", secret())
    .update(`assistant:${body}`)
    .digest("base64url");
  const a = Buffer.from(token.slice(i + 1));
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as PushProposal;
    if (p.kind !== "push" || p.actor !== actor || p.exp < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}
