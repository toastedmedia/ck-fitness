"use client";

/**
 * Apple Health inside the iPhone app (1.0.2 and later, which include the CKHealth native bridge in
 * packages/capacitor-ck-health). Browsers and older app versions report "web" / "old-app", so this is
 * safe on the live website before the new app build is out.
 *
 * Like native-push.ts, the Capacitor plugin is a Proxy that answers every property (including "then"),
 * so it only ever travels inside `{ health }` and is never returned from an async function or awaited.
 */

export type HealthState = "web" | "old-app" | "off" | "on";

export interface HealthSyncResult {
  stepsUpdated: number;
  todaySteps: number | null;
  weightAdded: boolean;
}

interface HealthPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  requestAuthorization(): Promise<{ completed: boolean }>;
  dailySteps(options: {
    days: number;
  }): Promise<{ days: { date: string; steps: number }[] }>;
  latestWeight(): Promise<{ kg?: number; date?: string }>;
}
type Loaded = { health: HealthPlugin };

const CONNECTED = "ck-health-connected";
const LAST_SYNC = "ck-health-last-sync";
const ASKED = "ck-health-asked";
const MIN_GAP_MS = 10 * 60_000;

let loading: Promise<Loaded | null> | null = null;

function inApp(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("CKFitnessApp");
}

function store(key: string, value?: string | null): string | null {
  try {
    if (value === undefined) return window.localStorage.getItem(key);
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* private mode or blocked storage: Health simply asks again next time */
  }
  return null;
}

function load(): Promise<Loaded | null> {
  if (!loading)
    loading = (async (): Promise<Loaded | null> => {
      if (!inApp()) return null;
      const { Capacitor, registerPlugin } = await import("@capacitor/core");
      if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("CKHealth"))
        return null;
      const health = registerPlugin<HealthPlugin>("CKHealth");
      const { available } = await health.isAvailable();
      return available ? { health } : null;
    })().catch(() => null);
  return loading;
}

/** Where this device stands: a browser, an app without Health, or connected / not connected. */
export async function healthState(): Promise<HealthState> {
  if (!inApp()) return "web";
  const loaded = await load();
  if (!loaded) return "old-app";
  return store(CONNECTED) ? "on" : "off";
}

/**
 * Reads the last 7 days of steps and the latest weight and sends them to the server, which only ever
 * raises step totals and adds a weigh-in for a day that has none. At most every 10 minutes unless forced.
 */
export async function syncHealth(force = false): Promise<HealthSyncResult | null> {
  const loaded = await load();
  if (!loaded || !store(CONNECTED)) return null;
  const last = Number(store(LAST_SYNC) ?? 0);
  if (!force && Date.now() - last < MIN_GAP_MS) return null;
  const [steps, weight] = await Promise.all([
    loaded.health.dailySteps({ days: 7 }).catch(() => ({ days: [] })),
    loaded.health.latestWeight().catch(() => ({})),
  ]);
  const res = await fetch("/api/health/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ days: steps.days, weight }),
  }).catch(() => null);
  if (!res?.ok) return null;
  store(LAST_SYNC, String(Date.now()));
  return (await res.json()) as HealthSyncResult;
}

/** Shows Apple's Health permission sheet (once; iOS remembers), then syncs right away. */
export async function connectHealth(): Promise<HealthSyncResult | null> {
  const loaded = await load();
  if (!loaded) return null;
  await loaded.health.requestAuthorization();
  store(CONNECTED, "1");
  return syncHealth(true);
}

/** Stops syncing on this phone (members can also remove access in the Health app). */
export function disconnectHealth(): void {
  store(CONNECTED, null);
  store(LAST_SYNC, null);
}

/** True once this phone has seen the "Connect Apple Health?" popup (shown once, like Apple's own prompts). */
export function healthAsked(): boolean {
  return Boolean(store(ASKED));
}

export function markHealthAsked(): void {
  store(ASKED, "1");
}
