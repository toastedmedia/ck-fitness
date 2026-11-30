import "server-only";
import { createHash } from "node:crypto";
import { isTemporarySendError } from "@ck/core";

export interface Outgoing {
  id: string;
  msg: Record<string, unknown>;
}
export interface Delivery {
  /** Accepted by the email service: id -> its message id. */
  sent: Map<string, string | null>;
  /** Refused for good (for example a broken address): id -> why. */
  rejected: Map<string, string>;
  /** Set when the rest should wait and be tried again later (limit reached, outage). */
  retry: string | null;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post(path: string, body: unknown, key: string) {
  try {
    const res = await fetch(`https://api.resend.com/${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "content-type": "application/json",
        // The same request sent twice (two runs at once, a lost reply) goes out only once.
        "idempotency-key": key,
      },
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true as const, json: (await res.json()) as unknown };
    return {
      ok: false as const,
      temporary: isTemporarySendError(res.status),
      error: `Resend ${res.status}: ${(await res.text()).slice(0, 150)}`,
    };
  } catch (e) {
    return {
      ok: false as const,
      temporary: true,
      error: (e as Error).message.slice(0, 150),
    };
  }
}

/** Sends up to 100 emails. If one bad message spoils the batch, they are sent one at a time. */
export async function deliver(scope: string, messages: Outgoing[]): Promise<Delivery> {
  const out: Delivery = { sent: new Map(), rejected: new Map(), retry: null };
  if (!messages.length) return out;
  const hash = createHash("sha256")
    .update(messages.map((m) => m.id).join(","))
    .digest("hex")
    .slice(0, 32);
  const batch = await post(
    "emails/batch",
    messages.map((m) => m.msg),
    `${scope}/${hash}`,
  );
  if (batch.ok) {
    const ids = (batch.json as { data?: { id?: string }[] }).data ?? [];
    messages.forEach((m, i) => out.sent.set(m.id, ids[i]?.id ?? null));
    return out;
  }
  if (batch.temporary) {
    out.retry = batch.error;
    return out;
  }
  for (const m of messages) {
    await pause(600);
    const one = await post("emails", m.msg, `${scope}/${m.id}`);
    if (one.ok) out.sent.set(m.id, (one.json as { id?: string }).id ?? null);
    else if (one.temporary) {
      out.retry = one.error;
      break;
    } else out.rejected.set(m.id, one.error);
  }
  return out;
}
