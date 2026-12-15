/**
 * Native Android push (Firebase Cloud Messaging). Pure rules only: the server code that talks to
 * Google lives in apps/web/src/lib/fcm.ts. Apple's counterpart is apns.ts.
 */
import { safePushLink } from "./apns";

/** An FCM registration token is about 160 characters of letters, digits, "_", "-" and one ":". */
export function isFcmToken(token: unknown): token is string {
  return (
    typeof token === "string" &&
    token.length >= 100 &&
    token.length <= 200 &&
    /^[A-Za-z0-9_:-]+$/.test(token)
  );
}

/** Android tokens are mixed case and contain ":"; Apple's are lowercase hex. Tells them apart. */
export function pushPlatformOf(token: string): "ios" | "android" {
  return /^[0-9a-f]{64,200}$/i.test(token) ? "ios" : "android";
}

/** The JSON body for one message in FCM's v1 API. `link` is read by the app when the member taps. */
export function fcmMessage(
  token: string,
  n: { title: string; body?: string; link?: string },
) {
  return {
    message: {
      token,
      notification: { title: n.title.slice(0, 120), body: (n.body ?? "").slice(0, 400) },
      data: { link: safePushLink(n.link) },
      android: { priority: "HIGH", notification: { sound: "default" } },
    },
  };
}

/** True when Google says the token will never work again, so the server forgets it. */
export function isDeadFcmToken(status: number, errorStatus?: string): boolean {
  if (status === 404) return true;
  return (
    status === 400 &&
    (errorStatus === "INVALID_ARGUMENT" || errorStatus === "UNREGISTERED")
  );
}
