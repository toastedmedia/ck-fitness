"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { syncHealth } from "@/lib/native-health";

/**
 * In the iPhone app (1.0.2+), when Apple Health is connected on this phone: quietly brings steps and
 * weight up to date when a signed-in page opens or the app comes back to the screen (at most every
 * 10 minutes). Does nothing elsewhere.
 */
export function HealthSync() {
  const router = useRouter();
  useEffect(() => {
    const run = () =>
      void syncHealth()
        .then((r) => {
          if (r && (r.stepsUpdated || r.weightAdded)) router.refresh();
        })
        .catch(() => undefined);
    run();
    // Also when the app comes back to the screen (iOS does not let a web page run in the background).
    const onShow = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [router]);
  return null;
}
