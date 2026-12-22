"use client";
import { useEffect } from "react";
import { appLinkPath } from "@ck/core";
import { openWhenLoaded } from "@/lib/open-when-loaded";

/**
 * Inside the iPhone app: when the phone opens the app from a link (an email button, a confirmation link,
 * a text message), show that page. iOS hands the link to Capacitor's App plugin as "appUrlOpen"; the
 * plugin keeps it until a page listens, so a cold start still lands on the right page.
 * A full page load (not client routing) so server routes such as /auth/confirm run and sign her in.
 *
 * Browsers and older app builds without the plugin do nothing here.
 * IMPORTANT (see native-push.ts): a Capacitor plugin is a Proxy that answers "then"; never return it
 * from an async function or await it directly.
 */
type Listener = { remove: () => Promise<void> };
type AppPlugin = {
  addListener: (
    event: "appUrlOpen",
    fn: (data: { url?: string }) => void,
  ) => Promise<Listener>;
};

export function AppLinks() {
  useEffect(() => {
    if (!navigator.userAgent.includes("CKFitnessApp")) return;
    let handle: Listener | null = null;
    let stopped = false;
    void (async () => {
      const { Capacitor, registerPlugin } = await import("@capacitor/core");
      if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("App")) return;
      const plugin = registerPlugin<AppPlugin>("App");
      const h = await plugin.addListener("appUrlOpen", ({ url }) => {
        const path = appLinkPath(url);
        // After the first page finishes loading (a cold start would otherwise show the offline screen).
        if (path) openWhenLoaded(path);
      });
      if (stopped) void h.remove();
      else handle = h;
    })().catch(() => undefined);
    return () => {
      stopped = true;
      if (handle) void handle.remove();
    };
  }, []);
  return null;
}
