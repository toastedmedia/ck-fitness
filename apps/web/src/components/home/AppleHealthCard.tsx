"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Pill } from "@/components/app/ui";
import {
  connectHealth,
  disconnectHealth,
  healthAsked,
  healthState,
  markHealthAsked,
  syncHealth,
  type HealthState,
} from "@/lib/native-health";

/**
 * Apple Health on Home.
 * - placement "top": the iPhone app 1.0.2+ only. Connect / Update now card at the top of Home, plus a
 *   one-time "Connect Apple Health?" popup on this phone (Connect opens Apple's own Allow screen).
 * - placement "bottom": the website and older app versions only, the quiet "Coming soon" card (so the
 *   screens Apple reviewed for 1.0/1.0.1 are unchanged).
 */
export function AppleHealthCard({
  preview,
  placement,
}: {
  preview: boolean;
  placement: "top" | "bottom";
}) {
  const router = useRouter();
  const [state, setState] = useState<HealthState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState(false);
  const connectRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    void healthState()
      .catch(() => "web" as const)
      .then((s) => {
        setState(s);
        // Once per phone, a moment after Home opens (after Apple's notifications question).
        if (placement === "top" && s === "off" && !healthAsked()) {
          window.setTimeout(() => setAsk(true), 1200);
        }
      });
  }, [placement]);

  useEffect(() => {
    if (ask) connectRef.current?.focus();
  }, [ask]);

  if (state === null) return null;

  const native = state === "off" || state === "on";
  if (placement === "bottom") {
    if (native || !preview) return null;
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
  if (!native) return null;

  async function connect() {
    markHealthAsked();
    setAsk(false);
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

  function notNow() {
    markHealthAsked();
    setAsk(false);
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
    <>
      {ask ? (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="health-ask-title"
          aria-describedby="health-ask-text"
        >
          <div className="w-full max-w-sm rounded-card bg-surface p-5 shadow-xl">
            <h2 id="health-ask-title" className="text-lg font-bold text-brand">
              Connect Apple Health?
            </h2>
            <p id="health-ask-text" className="mt-2 text-sm text-muted">
              Fill in your daily steps and weigh-ins automatically from your iPhone and
              Apple Watch. We only read steps and weight, and never use them for ads. You
              choose on the next screen.
            </p>
            <div className="mt-4 grid gap-2">
              <button
                ref={connectRef}
                type="button"
                onClick={connect}
                className="min-h-12 rounded-button bg-brand px-4 text-sm font-bold text-white"
              >
                Connect Apple Health
              </button>
              <button
                type="button"
                onClick={notNow}
                className="min-h-12 rounded-button border-2 border-line px-4 text-sm font-bold text-brand"
              >
                Not now
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="rounded-card border-2 border-line bg-surface px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <b className="block text-xs text-brand">Apple Health</b>
            <p className="text-[11px] text-muted">
              {state === "on"
                ? "Connected. Steps and weight update whenever you open the app."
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
    </>
  );
}
