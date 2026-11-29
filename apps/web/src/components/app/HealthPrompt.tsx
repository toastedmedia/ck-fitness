"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  connectHealth,
  healthAsked,
  healthState,
  markHealthAsked,
} from "@/lib/native-health";
import { pushSettled } from "@/lib/native-push";

/**
 * In the iPhone app 1.0.2+, once per phone: "Connect Apple Health?" after the member has answered
 * Apple's notifications question (never on top of it). Connect opens Apple's own Allow screen; Not now
 * closes it for good (Profile -> Apple Health has the Connect button any time).
 */
export function HealthPrompt() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const connectRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const state = await healthState().catch(() => "web" as const);
      if (state !== "off" || healthAsked()) return;
      await pushSettled();
      await new Promise((r) => setTimeout(r, 700));
      if (!cancelled && !healthAsked()) setOpen(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (open) connectRef.current?.focus();
  }, [open]);

  if (!open) return null;

  async function connect() {
    markHealthAsked();
    setOpen(false);
    const r = await connectHealth().catch(() => null);
    if (r) router.refresh();
  }

  function notNow() {
    markHealthAsked();
    setOpen(false);
  }

  return (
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
          Fill in your daily steps and weigh-ins automatically from your iPhone and Apple
          Watch. We only read steps and weight, and never use them for ads. You choose on
          the next screen, and you can change it any time in Profile.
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
  );
}
