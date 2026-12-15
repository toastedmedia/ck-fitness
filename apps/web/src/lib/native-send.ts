import "server-only";
import { pushPlatformOf } from "@ck/core";
import { apnsConfigured, sendApns } from "@/lib/apns";
import { fcmConfigured, sendFcm } from "@/lib/fcm";

/** True when at least one phone service (Apple or Google) can send. */
export function nativeConfigured(): boolean {
  return apnsConfigured() || fcmConfigured();
}

/**
 * Sends to phones of either kind: Apple tokens go through APNs, Android tokens through Firebase.
 * Returns the tokens that are gone for good, and how many were accepted. Never throws.
 */
export async function sendNative(
  tokens: string[],
  n: { title: string; body?: string; link?: string },
): Promise<{ dead: string[]; sent: number; ios: number; android: number }> {
  const ios = tokens.filter((t) => pushPlatformOf(t) === "ios");
  const android = tokens.filter((t) => pushPlatformOf(t) === "android");
  const [a, g] = await Promise.all([
    ios.length ? sendApns(ios, n) : { dead: [], sent: 0 },
    android.length ? sendFcm(android, n) : { dead: [], sent: 0 },
  ]);
  return {
    dead: [...a.dead, ...g.dead],
    sent: a.sent + g.sent,
    ios: a.sent,
    android: g.sent,
  };
}
