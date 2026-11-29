/**
 * Native iPhone push (Apple Push Notification service). Pure rules only: the server code that talks
 * to Apple lives in apps/web/src/lib/apns.ts.
 */

/** An APNs device token is 64 hex characters today; Apple says it may grow, so allow up to 200. */
export function isApnsToken(token: unknown): token is string {
  return typeof token === "string" && /^[0-9a-f]{64,200}$/i.test(token);
}

/** Only links inside our own app may be opened from a notification. */
export function safePushLink(link: string | undefined | null): string {
  if (!link || !link.startsWith("/") || link.startsWith("//")) return "/notifications";
  return link.slice(0, 500);
}

/** The JSON Apple delivers to the phone. `link` is read by the app when the member taps it. */
export function apnsPayload(n: { title: string; body?: string; link?: string }) {
  return {
    aps: {
      alert: { title: n.title.slice(0, 120), body: (n.body ?? "").slice(0, 400) },
      sound: "default",
    },
    link: safePushLink(n.link),
  };
}

/**
 * True when Apple says the token will never work again (app deleted, notifications switched off for
 * good, or a token from the other environment), so the server forgets it.
 */
export function isDeadApnsToken(status: number, reason?: string): boolean {
  if (status === 410) return true;
  return (
    status === 400 && (reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic")
  );
}
