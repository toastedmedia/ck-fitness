"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { syncHealth } from "@/lib/native-health";

/**
 * In the iPhone app (1.0.2+), when Apple Health is connected on this phone: quietly brings steps and
 * weight up to date when a signed-in page opens (at most every 10 minutes). Does nothing elsewhere.
 */
export function HealthSync() {
  const router = useRouter();
  useEffect(() => {
    void syncHealth()
      .then((r) => {
        if (r && (r.stepsUpdated || r.weightAdded)) router.refresh();
      })
      .catch(() => undefined);
  }, [router]);
  return null;
}
