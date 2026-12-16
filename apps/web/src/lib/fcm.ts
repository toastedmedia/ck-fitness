import "server-only";
import { createSign } from "node:crypto";
import { fcmMessage, isDeadFcmToken } from "@ck/core";

/**
 * Native Android push through Google (Firebase Cloud Messaging, HTTP v1). Optional: with no key set
 * the app simply skips it. Env: FCM_SERVICE_ACCOUNT, the whole JSON key file of a Firebase service
 * account (project_id, client_email, private_key). Apple's counterpart is lib/apns.ts.
 */
type Account = { project_id: string; client_email: string; private_key: string };

function account(): Account | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const a = JSON.parse(raw) as Partial<Account>;
    if (!a.project_id || !a.client_email || !a.private_key) return null;
    return {
      project_id: a.project_id,
      client_email: a.client_email,
      private_key: a.private_key.replace(/\\n/g, "\n"),
    };
  } catch {
    return null;
  }
}

export function fcmConfigured(): boolean {
  return account() !== null;
}

const b64url = (b: Buffer | string) =>
  Buffer.from(b)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

/** The signed request Google exchanges for a short-lived access token (RS256 JWT). */
export function fcmAssertion(a: Account, nowSec: number): string {
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: a.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const sig = createSign("RSA-SHA256").update(`${head}.${claims}`).sign(a.private_key);
  return `${head}.${claims}.${b64url(sig)}`;
}

let cached: { token: string; until: number } | null = null;
async function accessToken(a: Account): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.until > now + 60) return cached.token;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: fcmAssertion(a, now),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    console.error("fcm token", res.status);
    return null;
  }
  const j = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!j.access_token) return null;
  cached = { token: j.access_token, until: now + (j.expires_in ?? 3000) };
  return j.access_token;
}

/**
 * Sends one notification to each Android token. Returns the tokens Google says are gone for good so
 * the caller can forget them. Never throws.
 */
export async function sendFcm(
  tokens: string[],
  n: { title: string; body?: string; link?: string },
): Promise<{ dead: string[]; sent: number }> {
  const dead: string[] = [];
  let sent = 0;
  const a = account();
  if (!a || tokens.length === 0) return { dead, sent };
  try {
    const at = await accessToken(a);
    if (!at) return { dead, sent };
    const url = `https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`;
    await Promise.all(
      tokens.map(async (token) => {
        try {
          const res = await fetch(url, {
            method: "POST",
            headers: {
              authorization: `Bearer ${at}`,
              "content-type": "application/json",
            },
            body: JSON.stringify(fcmMessage(token, n)),
            signal: AbortSignal.timeout(10_000),
          });
          if (res.ok) {
            sent++;
            return;
          }
          let status: string | undefined;
          try {
            status = ((await res.json()) as { error?: { status?: string } }).error
              ?.status;
          } catch {
            /* no body */
          }
          if (isDeadFcmToken(res.status, status)) dead.push(token);
          else console.error("fcm failed", res.status, status);
        } catch (e) {
          console.error("fcm request", (e as Error).message);
        }
      }),
    );
  } catch (e) {
    console.error("sendFcm failed", (e as Error).message);
  }
  return { dead, sent };
}
