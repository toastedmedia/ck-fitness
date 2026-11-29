"use client";

/**
 * Native push inside the iPhone app (1.0.1 and later, which include the Capacitor push plugin).
 * The 1.0 app and every browser report "unavailable" here, so this is safe to ship to the website
 * before the new app build is live.
 */

export type NativePushState = "web" | "old-app" | "prompt" | "on" | "blocked";

type Plugin = (typeof import("@capacitor/push-notifications"))["PushNotifications"];

let plugin: Promise<Plugin | null> | null = null;
let listening = false;

function inApp(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("CKFitnessApp");
}

async function load(): Promise<Plugin | null> {
  if (!plugin)
    plugin = (async () => {
      if (!inApp()) return null;
      const { Capacitor } = await import("@capacitor/core");
      if (
        !Capacitor.isNativePlatform() ||
        !Capacitor.isPluginAvailable("PushNotifications")
      )
        return null;
      return (await import("@capacitor/push-notifications")).PushNotifications;
    })().catch(() => null);
  return plugin;
}

/** Where this device stands: a browser, the old 1.0 app, or the new app's permission state. */
export async function nativePushState(): Promise<NativePushState> {
  if (!inApp()) return "web";
  const p = await load();
  if (!p) return "old-app";
  const { receive } = await p.checkPermissions();
  return receive === "granted" ? "on" : receive === "denied" ? "blocked" : "prompt";
}

async function listen(p: Plugin) {
  if (listening) return;
  listening = true;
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
  // Tapping a notification opens the page it is about (only our own pages).
  await p.addListener("pushNotificationActionPerformed", ({ notification }) => {
    const link = (notification.data as { link?: unknown } | undefined)?.link;
    if (typeof link === "string" && link.startsWith("/") && !link.startsWith("//"))
      window.location.assign(link);
  });
}

/**
 * Listens for taps, refreshes the phone's token when notifications are allowed, and (when `ask` is
 * true) shows Apple's one-time "Allow notifications?" question. Returns the new state.
 */
export async function setUpNativePush(ask: boolean): Promise<NativePushState> {
  const p = await load();
  if (!p) return inApp() ? "old-app" : "web";
  await listen(p);
  let { receive } = await p.checkPermissions();
  if (receive !== "granted" && receive !== "denied" && ask)
    receive = (await p.requestPermissions()).receive;
  if (receive === "granted") {
    await p.register();
    return "on";
  }
  return receive === "denied" ? "blocked" : "prompt";
}
