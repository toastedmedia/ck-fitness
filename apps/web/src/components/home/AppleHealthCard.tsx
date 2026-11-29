"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Pill } from "@/components/app/ui";
import {
  connectHealth,
  disconnectHealth,
  healthState,
  syncHealth,
  type HealthState,
} from "@/lib/native-health";

/**
 * Apple Health on Home. Website and app versions without the Health bridge keep the quiet "Coming soon"
 * card (so the screen Apple reviewed for 1.0/1.0.1 is unchanged); the 1.0.2+ app offers Connect.
 */
export function AppleHealthCard({ preview }: { preview: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<HealthState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    void healthState()
      .catch(() => "web" as const)
      .then(setState);
  }, []);

  if (state === null) return null;

  if (state === "web" || state === "old-app") {
    if (!preview) return null;
    return (
      <div className="flex items-center gap-3 rounded-card border-2 border-dashed border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <b className="block text-xs text-brand">Apple Health</b>
          <p className="text-[11px] text-muted">
            Automatic steps &amp; activity tracking
          </p>
        </div>
        <Pill tone="navy">Coming soon</Pill>
      </div>
    );
  }

  async function connect() {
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
    <div className="rounded-card border-2 border-line bg-surface px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <b className="block text-xs text-brand">Apple Health</b>
          <p className="text-[11px] text-muted">
            {state === "on"
              ? "Connected. Steps and weight update when you open the app."
              : "Fill in your steps and weight automatically from your iPhone and Apple Watch."}
          </p>
        </div>
        {state === "on" ? (
          <button
            type="button"
            disabled={busy}
            onClick={syncNow}
            className="min-h-11 shrink-0 rounded-button border-2 border-line px-3 text-xs font-bold text-brand disabled:opacity-60"
          >
            {busy ? "Updating..." : "Update now"}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={connect}
            className="min-h-11 shrink-0 rounded-button bg-brand px-3 text-xs font-bold text-white disabled:opacity-60"
          >
            {busy ? "Connecting..." : "Connect"}
          </button>
        )}
      </div>
      {note ? (
        <p className="mt-2 text-[11px] text-muted" aria-live="polite">
          {note}
        </p>
      ) : null}
      {state === "on" ? (
        <p className="mt-2 text-[11px] text-muted">
          Steps staying at 0? Allow Chardikala in the Health app: tap your picture, then
          Apps, then Chardikala, and turn on Steps and Weight.{" "}
          <button
            type="button"
            onClick={() => {
              disconnectHealth();
              setState("off");
              setNote("Apple Health is no longer updating on this phone.");
            }}
            className="underline"
          >
            Stop updating
          </button>
        </p>
      ) : null}
    </div>
  );
}
