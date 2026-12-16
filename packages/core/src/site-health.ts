/**
 * Site health: server errors seen on the live site and the automatic checks after each update.
 * Pure rules (tested); the app stores the state in app_settings and emails owners and admins.
 */

export interface SiteError {
  sig: string;
  message: string;
  path: string;
  first_at: string;
  last_at: string;
  count: number;
}

export interface SiteHealth {
  errors: SiteError[];
  /** When each error signature was last emailed (ISO). */
  emailed: Record<string, string>;
  /** Emails sent today (Vancouver day), to cap the noise. */
  email_day: string;
  email_count: number;
}

export interface SiteCheck {
  at: string;
  ok: boolean;
  /** Short commit id of the update that was checked. */
  sha: string;
  summary: string;
  url: string;
}

export const ERRORS_KEEP = 50;
export const ERROR_EMAIL_GAP_MS = 6 * 3_600_000;
export const ERROR_EMAILS_PER_DAY = 8;
export const CHECKS_KEEP = 20;

/** Error text with personal details and ids taken out, short enough for a list and an email. */
export function cleanErrorText(message: string): string {
  return message
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/\+?\d[\d\s().-]{8,}\d/g, "[number]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** The page address without its query and with ids replaced, so the same fault groups together. */
export function cleanErrorPath(path: string): string {
  return (path.split("?")[0] ?? "/")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id")
    .replace(/\/\d+(?=\/|$)/g, "/:n")
    .slice(0, 200);
}

/** One key per kind of fault (the same message on the same page). */
export function errorSignature(message: string, path: string): string {
  const m = cleanErrorText(message).replace(/\d+/g, "#").slice(0, 120);
  return `${cleanErrorPath(path)} ${m}`;
}

export function readSiteHealth(v: unknown): SiteHealth {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const errors = (Array.isArray(o.errors) ? o.errors : [])
    .filter(
      (e): e is SiteError =>
        Boolean(e) &&
        typeof (e as SiteError).sig === "string" &&
        typeof (e as SiteError).last_at === "string",
    )
    .slice(0, ERRORS_KEEP);
  const emailed =
    o.emailed && typeof o.emailed === "object"
      ? Object.fromEntries(
          Object.entries(o.emailed as Record<string, unknown>).filter(
            ([, t]) => typeof t === "string",
          ) as [string, string][],
        )
      : {};
  return {
    errors,
    emailed,
    email_day: typeof o.email_day === "string" ? o.email_day : "",
    email_count: Number.isInteger(o.email_count) ? (o.email_count as number) : 0,
  };
}

/**
 * Adds one error. Returns the new state and whether to email the owners now: a new kind of fault,
 * or one not emailed for 6 hours, at most 8 emails a day.
 */
export function noteError(
  s: SiteHealth,
  e: { message: string; path: string },
  now: Date,
  today: string,
): { state: SiteHealth; email: boolean; error: SiteError } {
  const sig = errorSignature(e.message, e.path);
  const at = now.toISOString();
  const found = s.errors.find((x) => x.sig === sig);
  const error: SiteError = found
    ? { ...found, last_at: at, count: found.count + 1 }
    : {
        sig,
        message: cleanErrorText(e.message) || "Unknown error",
        path: cleanErrorPath(e.path),
        first_at: at,
        last_at: at,
        count: 1,
      };
  const errors = [error, ...s.errors.filter((x) => x.sig !== sig)].slice(0, ERRORS_KEEP);
  const count = s.email_day === today ? s.email_count : 0;
  const last = s.emailed[sig];
  const email =
    count < ERROR_EMAILS_PER_DAY &&
    (!last || now.getTime() - new Date(last).getTime() >= ERROR_EMAIL_GAP_MS);
  const keep = new Set(errors.map((x) => x.sig));
  const emailed = Object.fromEntries(
    Object.entries(s.emailed).filter(([k]) => keep.has(k)),
  );
  if (email) emailed[sig] = at;
  return {
    state: {
      errors,
      emailed,
      email_day: today,
      email_count: count + (email ? 1 : 0),
    },
    email,
    error,
  };
}

export function readSiteChecks(v: unknown): SiteCheck[] {
  return (Array.isArray(v) ? v : [])
    .filter(
      (c): c is SiteCheck =>
        Boolean(c) &&
        typeof (c as SiteCheck).at === "string" &&
        typeof (c as SiteCheck).ok === "boolean",
    )
    .slice(0, CHECKS_KEEP);
}

/** Keeps the newest checks first. Email only when a check fails, or when the site is fixed again. */
export function noteCheck(
  list: SiteCheck[],
  c: SiteCheck,
): { list: SiteCheck[]; email: "failed" | "fixed" | null } {
  const before = list[0];
  const email = !c.ok ? "failed" : before && !before.ok ? "fixed" : null;
  return { list: [c, ...list].slice(0, CHECKS_KEEP), email };
}
