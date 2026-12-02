"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { reaskDue } from "@ck/core";
import { connectHealth, healthState } from "@/lib/native-health";
import { nativePushState, pushSettled, setUpNativePush } from "@/lib/native-push";

type Kind = "push" | "health";

export interface NudgeProps {
  reaskDays: number;
  reaskMax: number;
  /** What the server last heard from this member's phone (null before database change 0043). */
  status: {
    push_state: string | null;
    health_state: string | null;
    push_asks: number;
    push_asked_at: string | null;
    health_asks: number;
    health_asked_at: string | null;
  } | null;
}

/** The phone's own copy of the schedule, used when the server has none yet. */
function local(kind: Kind, value?: { at: number; count: number }) {
  const key = `ck-ask-${kind}`;
  try {
    if (value) window.localStorage.setItem(key, JSON.stringify(value));
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as { at: number; count: number }) : null;
  } catch {
    return null;
  }
}

function report(body: Record<string, string>) {
  void fetch("/api/app-status", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => undefined);
}

/** Opens this app's page in the iPhone Settings app (Notifications switch is there). */
function openSettings() {
  window.location.href = "app-settings:";
}

/**
 * In the iPhone app: until notifications are on and Apple Health is connected, a friendly popup
 * every few days (Admin -> Messages -> Automatic pushes sets how often and how many times).
 * Apple only shows its own "Allow notifications?" once, so after "Don't Allow" this popup explains
 * the benefit and opens Settings. Never both popups in one visit; always a "Not now".
 */
export function AppNudges({ reaskDays, reaskMax, status }: NudgeProps) {
  const router = useRouter();
  const [open, setOpen] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const mainRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Wait for Apple's own notifications question (first visit) to be answered.
      await pushSettled();
      const [push, health] = await Promise.all([
        nativePushState().catch(() => "web" as const),
        healthState().catch(() => "web" as const),
      ]);
      if (push === "web") return; // website: nothing to ask
      // Keep the backend up to date (Admin sees who has notifications and Health on).
      const changed: Record<string, string> = {};
      if (push !== status?.push_state) changed.push = push;
      if (health !== "web" && health !== status?.health_state) changed.health = health;
      if (Object.keys(changed).length) report(changed);

      const now = Date.now();
      const due = (kind: Kind) => {
        const at = status?.[`${kind}_asked_at`];
        const server = status
          ? { at: at ? Date.parse(at) : 0, count: status[`${kind}_asks`] }
          : null;
        const s = server ?? local(kind);
        return reaskDue(s?.at || null, s?.count ?? 0, now, { reaskDays, reaskMax });
      };
      let show: Kind | null = null;
      if (push === "blocked" && due("push")) show = "push";
      else if (health === "off" && due("health")) show = "health";
      if (!show) return;
      await new Promise((r) => setTimeout(r, 900));
      if (cancelled) return;
      const prev = local(show);
      local(show, { at: now, count: (prev?.count ?? 0) + 1 });
      report({ asked: show });
      setOpen(show);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (open) mainRef.current?.focus();
  }, [open]);

  if (!open) return null;

  async function main() {
    if (open === "push") {
      // If iOS still allows asking (rare), ask; otherwise open Settings.
      const s = await setUpNativePush(true).catch(() => "blocked" as const);
      if (s === "on") report({ push: "on" });
      else openSettings();
      setOpen(null);
      return;
    }
    setBusy(true);
    const r = await connectHealth().catch(() => null);
    setBusy(false);
    setOpen(null);
    report({ health: "on" });
    if (r) router.refresh();
  }

  const push = open === "push";
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nudge-title"
      aria-describedby="nudge-text"
    >
      <div className="w-full max-w-sm rounded-card bg-surface p-5 shadow-xl">
        <h2 id="nudge-title" className="text-lg font-bold text-brand">
          {push ? "Turn on notifications?" : "Connect Apple Health?"}
        </h2>
        <div id="nudge-text" className="mt-2 text-sm text-muted">
          {push ? (
            <>
              <p>
                Your coach uses notifications for your workout reminders, check-ins, new
                trainings and messages. Without them you will miss these.
              </p>
              <p className="mt-2">
                Tap <b>Open Settings</b>, then <b>Notifications</b> and switch on{" "}
                <b>Allow Notifications</b>.
              </p>
            </>
          ) : (
            <p>
              Fill in your daily steps and weigh-ins automatically from your iPhone and
              Apple Watch. We only read steps and weight, and never use them for ads. If
              nothing changes after you tap Connect, open the Health app, tap your
              picture, then Apps, Chardikala, and switch on Steps and Weight.
            </p>
          )}
        </div>
        <div className="mt-4 grid gap-2">
          <button
            ref={mainRef}
            type="button"
            disabled={busy}
            onClick={main}
            className="min-h-12 rounded-button bg-brand px-4 text-sm font-bold text-white disabled:opacity-60"
          >
            {push ? "Open Settings" : busy ? "Connecting..." : "Connect Apple Health"}
          </button>
          <button
            type="button"
            onClick={() => setOpen(null)}
            className="min-h-12 rounded-button border-2 border-line px-4 text-sm font-bold text-brand"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
