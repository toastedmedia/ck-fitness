import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { ChangeProposal, PushProposal } from "@ck/core";

/**
 * A push or change the assistant prepared travels to the browser and back as a signed token, so
 * what happens after the tap is exactly what was shown, for the person who asked, within the hour.
 */
const secret = () => process.env.CRON_SECRET ?? "";
type Proposal = PushProposal | ChangeProposal;

export function signProposal(p: Proposal): string {
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  const mac = createHmac("sha256", secret())
    .update(`assistant:${body}`)
    .digest("base64url");
  return `${body}.${mac}`;
}

function verify(token: string, actor: string): Proposal | null {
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
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as Proposal;
    if (p.actor !== actor || p.exp < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

export function verifyProposal(token: string, actor: string): PushProposal | null {
  const p = verify(token, actor);
  return p?.kind === "push" ? p : null;
}

export function verifyChange(token: string, actor: string): ChangeProposal | null {
  const p = verify(token, actor);
  return p?.kind === "change" ? p : null;
}
