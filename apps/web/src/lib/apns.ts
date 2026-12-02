import "server-only";
import http2 from "node:http2";
import { createPrivateKey, sign } from "node:crypto";
import { apnsPayload, isDeadApnsToken } from "@ck/core";

/**
 * Native iPhone push through Apple (APNs) with a token key (.p8). Optional: with no key set the app
 * simply skips it. Env: APNS_KEY (the .p8 file's text), APNS_KEY_ID, and optionally APNS_TEAM_ID,
 * APNS_BUNDLE_ID and APNS_ENV ("sandbox" only for Xcode debug builds; TestFlight and the App Store
 * use production).
 */
export function apnsConfigured(): boolean {
  return Boolean(process.env.APNS_KEY && process.env.APNS_KEY_ID);
}

const teamId = () => process.env.APNS_TEAM_ID || "AXHBG6UX98";
const bundleId = () => process.env.APNS_BUNDLE_ID || "com.chardikalafitness.app";
const host = () =>
  process.env.APNS_ENV === "sandbox"
    ? "https://api.sandbox.push.apple.com"
    : "https://api.push.apple.com";

const b64url = (b: Buffer | string) =>
  Buffer.from(b)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

/** Vercel may store the key's line breaks as "\n"; put real ones back. */
export function pemFromEnv(raw: string): string {
  return raw.replace(/\\n/g, "\n").trim();
}

/** Apple's signed provider token (ES256 JWT). Apple wants it refreshed between 20 and 60 minutes. */
export function apnsJwt(
  key: string,
  keyId: string,
  team: string,
  nowSec: number,
): string {
  const head = b64url(JSON.stringify({ alg: "ES256", kid: keyId }));
  const claims = b64url(JSON.stringify({ iss: team, iat: nowSec }));
  const sig = sign("sha256", Buffer.from(`${head}.${claims}`), {
    key: createPrivateKey(pemFromEnv(key)),
    dsaEncoding: "ieee-p1363",
  });
  return `${head}.${claims}.${b64url(sig)}`;
}

let cached: { jwt: string; at: number } | null = null;
function providerToken(): string {
  const now = Math.floor(Date.now() / 1000);
  if (!cached || now - cached.at > 40 * 60) {
    cached = {
      jwt: apnsJwt(
        process.env.APNS_KEY as string,
        process.env.APNS_KEY_ID as string,
        teamId(),
        now,
      ),
      at: now,
    };
  }
  return cached.jwt;
}

/**
 * Sends one notification to each token. Returns the tokens Apple says are gone for good so the
 * caller can forget them. Never throws.
 */
export async function sendApns(
  tokens: string[],
  n: { title: string; body?: string; link?: string },
): Promise<{ dead: string[]; sent: number }> {
  const dead: string[] = [];
  let sent = 0;
  if (!apnsConfigured() || tokens.length === 0) return { dead, sent };
  let session: http2.ClientHttp2Session | null = null;
  try {
    const auth = `bearer ${providerToken()}`;
    const body = JSON.stringify(apnsPayload(n));
    session = http2.connect(host());
    session.on("error", (e) => console.error("apns session", e.message));
    await Promise.all(
      tokens.map(
        (token) =>
          new Promise<void>((resolve) => {
            const req = session!.request({
              ":method": "POST",
              ":path": `/3/device/${token}`,
              authorization: auth,
              "apns-topic": bundleId(),
              "apns-push-type": "alert",
              "apns-priority": "10",
              "apns-expiration": String(Math.floor(Date.now() / 1000) + 86_400),
              "content-type": "application/json",
            });
            let status = 0;
            let text = "";
            const timer = setTimeout(() => {
              req.close();
              resolve();
            }, 10_000);
            req.on("response", (h) => (status = Number(h[":status"] ?? 0)));
            req.setEncoding("utf8");
            req.on("data", (c: string) => (text += c));
            req.on("end", () => {
              clearTimeout(timer);
              if (status === 200) sent++;
              else {
                let reason: string | undefined;
                try {
                  reason = (JSON.parse(text) as { reason?: string }).reason;
                } catch {
                  /* no body */
                }
                if (isDeadApnsToken(status, reason)) dead.push(token);
                else console.error("apns failed", status, reason);
              }
              resolve();
            });
            req.on("error", (e) => {
              clearTimeout(timer);
              console.error("apns request", e.message);
              resolve();
            });
            req.end(body);
          }),
      ),
    );
  } catch (e) {
    console.error("sendApns failed", (e as Error).message);
  } finally {
    session?.close();
  }
  return { dead, sent };
}
