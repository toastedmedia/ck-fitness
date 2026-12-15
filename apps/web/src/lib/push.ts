import "server-only";
import webpush from "web-push";
import { nativeConfigured, sendNative as sendToPhones } from "@/lib/native-send";
import { createAdminSupabase } from "@/lib/supabase/admin";

/** httpOnly cookie on the phone holding its Apple push token, so sign-out can forget it. */
export const PUSH_COOKIE = "ck_push_token";

/** Push is optional: with no keys set the app simply skips it. */
export function pushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
    process.env.VAPID_PRIVATE_KEY &&
    process.env.VAPID_SUBJECT,
  );
}

/**
 * Sends a notification to every device the member has switched on (browsers and the iPhone app),
 * if her Push preference is on.
 * Never throws: a failed push must not break the action that caused it. Dead devices are removed.
 */
export async function sendPush(
  userId: string,
  n: { title: string; body?: string; link?: string },
) {
  const web = pushConfigured();
  const native = nativeConfigured();
  if (!web && !native) return;
  try {
    const db = createAdminSupabase();
    const { data: prefs } = await db
      .from("notification_preferences")
      .select("push")
      .eq("user_id", userId)
      .maybeSingle();
    if (!prefs?.push) return;
    await Promise.all([
      web ? sendWebPush(db, userId, n) : null,
      native ? sendNative(db, userId, n) : null,
    ]);
  } catch (e) {
    console.error("sendPush failed", (e as Error).message);
  }
}

export type Db = ReturnType<typeof createAdminSupabase>;

/** Phone apps: Apple push (iPhone, 1.0.1 and later) or Firebase push (Android) to every phone she is signed in on. */
async function sendNative(
  db: Db,
  userId: string,
  n: { title: string; body?: string; link?: string },
) {
  const { data: rows } = await db
    .from("native_push_tokens")
    .select("token")
    .eq("user_id", userId);
  if (!rows?.length) return;
  const { dead } = await sendToPhones(
    rows.map((r) => r.token as string),
    n,
  );
  if (dead.length) await db.from("native_push_tokens").delete().in("token", dead);
}

/** Browser push (website added to the Home Screen, desktop browsers). */
export async function sendWebPush(
  db: Db,
  userId: string,
  n: { title: string; body?: string; link?: string },
) {
  const { data: subs } = await db
    .from("push_subscriptions")
    .select("id,endpoint,p256dh,auth")
    .eq("user_id", userId);
  if (!subs?.length) return 0;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT as string,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY as string,
    process.env.VAPID_PRIVATE_KEY as string,
  );
  const payload = JSON.stringify({
    title: n.title,
    body: n.body ?? "",
    link: n.link ?? "/notifications",
  });
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: 86_400 },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410)
          await db.from("push_subscriptions").delete().eq("id", s.id);
        else console.error("push failed", code ?? (e as Error).message);
      }
    }),
  );
  return sent;
}
