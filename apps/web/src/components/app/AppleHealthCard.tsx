"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Cap, Card } from "@/components/app/ui";
import {
  connectHealth,
  disconnectHealth,
  healthState,
  markHealthAsked,
  syncHealth,
  type HealthState,
} from "@/lib/native-health";

/**
 * Profile -> Apple Health, in the iPhone app 1.0.2+ only (nothing shows on the website or in older
 * app versions). Connect, Update now, or Stop updating on this phone.
 */
export function AppleHealthCard() {
  const router = useRouter();
  const [state, setState] = useState<HealthState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    void healthState()
      .catch(() => "web" as const)
      .then(setState);
  }, []);

  if (state !== "off" && state !== "on") return null;

  async function connect() {
    markHealthAsked();
    setBusy(true);
    setNote("");
    try {
      const r = await connectHealth();
      setState("on");
      setNote(
        r?.todaySteps
          ? `Connected. Today: ${r.todaySteps.toLocaleString()} steps.`
          : "Connected. Your steps will fill in as Apple Health counts them.",
      );
      router.refresh();
    } catch {
      setNote("We could not connect Apple Health. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function syncNow() {
    setBusy(true);
    setNote("");
    const r = await syncHealth(true).catch(() => null);
    setBusy(false);
    if (!r) return setNote("We could not update from Apple Health. Please try again.");
    setNote(
      r.todaySteps
        ? `Updated. Today: ${r.todaySteps.toLocaleString()} steps.`
        : "Updated. No steps for today in Apple Health yet.",
    );
    router.refresh();
  }

  return (
    <Card>
      <Cap>Apple Health</Cap>
      <p className="text-sm text-muted">
        {state === "on"
          ? "Connected. Your steps and weight update whenever you open the app."
          : "Fill in your steps and weight automatically from your iPhone and Apple Watch. We only read steps and weight, and never use them for ads."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {state === "on" ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={syncNow}
              className="min-h-11 rounded-button border-2 border-line px-4 text-xs font-bold text-brand disabled:opacity-60"
            >
              {busy ? "Updating..." : "Update now"}
            </button>
            <button
              type="button"
              onClick={() => {
                disconnectHealth();
                setState("off");
                setNote("Apple Health is no longer updating on this phone.");
              }}
              className="text-xs font-bold text-muted underline"
            >
              Stop updating
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={connect}
            className="min-h-11 rounded-button bg-brand px-4 text-xs font-bold text-white disabled:opacity-60"
          >
            {busy ? "Connecting..." : "Connect Apple Health"}
          </button>
        )}
      </div>
      {note ? (
        <p className="mt-2 text-xs text-muted" aria-live="polite">
          {note}
        </p>
      ) : null}
      {state === "on" ? (
        <p className="mt-2 text-xs text-muted">
          Steps staying at 0? In the Health app, tap your picture, then Apps, then
          Chardikala, and turn on Steps and Weight.
        </p>
      ) : null}
    </Card>
  );
}
