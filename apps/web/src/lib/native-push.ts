"use client";
import { openWhenLoaded } from "./open-when-loaded";

/**
 * Native push inside the iPhone app (1.0.1 and later, which include the Capacitor push plugin).
 * The 1.0 app and every browser report "unavailable" here, so this is safe to ship to the website
 * before the new app build is live.
 *
 * IMPORTANT: a Capacitor plugin is a Proxy that answers every property, including "then". Never return
 * it from an async function or await it directly: the promise would treat it as a thenable and wait
 * forever (that froze 1.0.1 (11) with no permission popup). It only ever travels inside `{ push }`.
 */

export type NativePushState = "web" | "old-app" | "prompt" | "on" | "blocked";

type Plugin = (typeof import("@capacitor/push-notifications"))["PushNotifications"];
type Loaded = { push: Plugin };

let loading: Promise<Loaded | null> | null = null;
let listening = false;

function inApp(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("CKFitnessApp");
}

function load(): Promise<Loaded | null> {
  if (!loading)
    loading = (async (): Promise<Loaded | null> => {
      if (!inApp()) return null;
      const { Capacitor } = await import("@capacitor/core");
      if (
        !Capacitor.isNativePlatform() ||
        !Capacitor.isPluginAvailable("PushNotifications")
      )
        return null;
      const mod = await import("@capacitor/push-notifications");
      return { push: mod.PushNotifications };
    })().catch(() => null);
  return loading;
}

/** Where this device stands: a browser, the old 1.0 app, or the new app's permission state. */
export async function nativePushState(): Promise<NativePushState> {
  if (!inApp()) return "web";
  const loaded = await load();
  if (!loaded) return "old-app";
  const { receive } = await loaded.push.checkPermissions();
  return receive === "granted" ? "on" : receive === "denied" ? "blocked" : "prompt";
}

async function listen(loaded: Loaded) {
  if (listening) return;
  listening = true;
  const p = loaded.push;
  await p.addListener("registration", ({ value }) => {
    void fetch("/api/push/native", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: value }),
    }).catch(() => undefined);
  });
  await p.addListener("registrationError", (e) =>
    console.error("push registration", e.error),
  );
  // Tapping a notification opens the page it is about (only our own pages). When the tap started the
  // app from closed, wait for the first page to finish loading (see open-when-loaded.ts).
  await p.addListener("pushNotificationActionPerformed", ({ notification }) => {
    const link = (notification.data as { link?: unknown } | undefined)?.link;
    if (typeof link === "string" && link.startsWith("/") && !link.startsWith("//"))
      openWhenLoaded(link);
  });
}

/**
 * Listens for taps, refreshes the phone's token when notifications are allowed, and (when `ask` is
 * true) shows Apple's one-time "Allow notifications?" question. Returns the new state.
 */
export async function setUpNativePush(ask: boolean): Promise<NativePushState> {
  const loaded = await load();
  if (!loaded) return inApp() ? "old-app" : "web";
  await listen(loaded);
  const p = loaded.push;
  let { receive } = await p.checkPermissions();
  if (receive !== "granted" && receive !== "denied" && ask)
    receive = (await p.requestPermissions()).receive;
  if (receive === "granted") {
    await p.register();
    return "on";
  }
  return receive === "denied" ? "blocked" : "prompt";
}

let settle: () => void = () => undefined;
const settled = new Promise<void>((r) => (settle = r));

/** Resolves once this visit's notifications question is answered (or was never needed). */
export function pushSettled(): Promise<void> {
  return settled;
}

/** Called by NativePush when its first setup finishes, whatever the answer. */
export function markPushSettled(): void {
  settle();
}
