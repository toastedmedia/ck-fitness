import "server-only";
import { pushConfigured, sendWebPush, type Db } from "@/lib/push";
import { apnsConfigured } from "@/lib/apns";
import { fcmConfigured } from "@/lib/fcm";
import { nativeConfigured, sendNative } from "@/lib/native-send";
import { audienceMatches, resolveMembership, type AudienceKey } from "@ck/core";

export interface BroadcastResult {
  /** People who got it in their in-app notification list. */
  inApp: number;
  /** Phones (iPhone and Android) it was accepted for. */
  phones: number;
  /** Browsers (website on the Home Screen, desktop) it went to. */
  browsers: number;
}

export type PushMessage = { title: string; body?: string; link?: string };

/** How many people a push can reach right now. */
export async function pushReach(db: Db) {
  const [{ data: tokens }, { data: subs }, { data: prefs }] = await Promise.all([
    db.from("native_push_tokens").select("user_id"),
    db.from("push_subscriptions").select("user_id"),
    db.from("notification_preferences").select("user_id").eq("push", true),
  ]);
  const on = new Set(((prefs ?? []) as { user_id: string }[]).map((p) => p.user_id));
  const phoneUsers = new Set(
    ((tokens ?? []) as { user_id: string }[])
      .map((t) => t.user_id)
      .filter((u) => on.has(u)),
  );
  const browserUsers = new Set(
    ((subs ?? []) as { user_id: string }[])
      .map((t) => t.user_id)
      .filter((u) => on.has(u)),
  );
  return {
    phonePeople: phoneUsers.size,
    phones: (tokens ?? []).length,
    browserPeople: browserUsers.size,
    pushOn: on.size,
    apns: apnsConfigured(),
    fcm: fcmConfigured(),
    web: pushConfigured(),
  };
}

/**
 * Sends one message to many members: a note in each person's in-app notification list, and a push
 * to every iPhone (and browser) of those who have Push on. Apple's connection is reused for all
 * phones, so hundreds go out in a few seconds. Never throws for a single bad device.
 */
export async function broadcastPush(
  db: Db,
  userIds: string[],
  n: PushMessage,
  opts: { kind?: string; inApp?: boolean } = {},
): Promise<BroadcastResult> {
  const ids = [...new Set(userIds)];
  const result: BroadcastResult = { inApp: 0, phones: 0, browsers: 0 };
  if (!ids.length) return result;
  if (opts.inApp !== false) {
    const key = `announcement:${Date.now()}`;
    for (let i = 0; i < ids.length; i += 500) {
      const { error } = await db.from("notifications").insert(
        ids.slice(i, i + 500).map((user_id) => ({
          user_id,
          kind: opts.kind ?? "announcement",
          title: n.title,
          body: n.body ?? "",
          link: n.link ?? null,
          dedupe_key: key,
        })),
      );
      if (!error) result.inApp += Math.min(500, ids.length - i);
      else console.error("broadcast in-app failed", error.message);
    }
  }
  // Only people who have Push on (the app turns it on when she allows notifications).
  const on: string[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await db
      .from("notification_preferences")
      .select("user_id")
      .eq("push", true)
      .in("user_id", ids.slice(i, i + 500));
    on.push(...((data ?? []) as { user_id: string }[]).map((r) => r.user_id));
  }
  if (!on.length) return result;
  if (nativeConfigured()) {
    const tokens: string[] = [];
    for (let i = 0; i < on.length; i += 500) {
      const { data } = await db
        .from("native_push_tokens")
        .select("token")
        .in("user_id", on.slice(i, i + 500));
      tokens.push(...((data ?? []) as { token: string }[]).map((r) => r.token));
    }
    for (let i = 0; i < tokens.length; i += 500) {
      const { dead, sent } = await sendNative(tokens.slice(i, i + 500), n);
      result.phones += sent;
      if (dead.length) await db.from("native_push_tokens").delete().in("token", dead);
    }
  }
  if (pushConfigured()) {
    const { data: subs } = await db
      .from("push_subscriptions")
      .select("user_id")
      .in("user_id", on.slice(0, 2000));
    const withSubs = [
      ...new Set(((subs ?? []) as { user_id: string }[]).map((s) => s.user_id)),
    ];
    for (const u of withSubs) result.browsers += await sendWebPush(db, u, n);
  }
  return result;
}

/** Who a push goes to: people who finished setup, by plan, optional tag, optional app-only. */
export async function pushTargets(
  db: Db,
  o: { audience: AudienceKey; tagId?: string | null; appOnly?: boolean },
): Promise<string[]> {
  const { audience } = o;
  const tagId = o.tagId ?? "";
  const appOnly = Boolean(o.appOnly);
  const [{ data: profiles }, { data: memberships }, { data: tagged }, { data: tokens }] =
    await Promise.all([
      db.from("profiles").select("user_id").eq("onboarding_complete", true),
      db
        .from("memberships")
        .select("user_id,entitlement,status,period_end,cancel_at_period_end"),
      tagId
        ? db.from("member_tag_map").select("user_id").eq("tag_id", tagId)
        : Promise.resolve({ data: null }),
      appOnly
        ? db.from("native_push_tokens").select("user_id")
        : Promise.resolve({ data: null }),
    ]);
  const ent = new Map(
    (
      (memberships ?? []) as {
        user_id: string;
        entitlement: string;
        status: string;
        period_end: string | null;
        cancel_at_period_end: boolean;
      }[]
    ).map((m) => [m.user_id, resolveMembership(m).entitlement]),
  );
  const inTag = tagged
    ? new Set((tagged as { user_id: string }[]).map((r) => r.user_id))
    : null;
  const withApp = tokens
    ? new Set((tokens as { user_id: string }[]).map((r) => r.user_id))
    : null;
  const targets = ((profiles ?? []) as { user_id: string }[])
    .map((p) => p.user_id)
    .filter((id) => audienceMatches(audience, ent.get(id) ?? "free"))
    .filter((id) => !inTag || inTag.has(id))
    .filter((id) => !withApp || withApp.has(id));
  return targets;
}
