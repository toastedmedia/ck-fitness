import "server-only";
import {
  dayKey,
  noteCheck,
  noteError,
  readSiteChecks,
  readSiteHealth,
  renderCampaign,
  type SiteCheck,
} from "@ck/core";
import { sendRaw } from "@/lib/email/send";
import { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
const TZ = "America/Vancouver";
export const ERRORS_KEY = "site_errors";
export const CHECKS_KEY = "site_checks";
const APP_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com"
).replace(/\/$/, "");

async function get(db: Db, key: string): Promise<unknown> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  return (data as { value: unknown } | null)?.value ?? null;
}
async function put(db: Db, key: string, value: unknown) {
  await db.from("app_settings").upsert({ key, value }, { onConflict: "key" });
}

/** Owners and admins with an email address (kept here so this file stays small). */
async function recipients(db: Db) {
  const { data: roles } = await db
    .from("staff_roles")
    .select("user_id")
    .eq("active", true)
    .in("role", ["owner", "admin"]);
  const ids = [
    ...new Set(((roles ?? []) as { user_id: string }[]).map((r) => r.user_id)),
  ];
  if (!ids.length) return [];
  const { data } = await db
    .from("profiles")
    .select("email,first_name")
    .in("user_id", ids);
  return ((data ?? []) as { email: string | null; first_name: string | null }[]).filter(
    (p): p is { email: string; first_name: string | null } => Boolean(p.email),
  );
}

async function tellOwners(
  db: Db,
  subject: string,
  heading: string,
  body: string,
  key: string,
) {
  for (const r of await recipients(db)) {
    const mail = renderCampaign(
      {
        subject,
        preheader: "From the CK Fitness site check.",
        heading,
        body,
        imageUrl: null,
        ctaLabel: "Open Site health",
        ctaUrl: "/admin/health",
      },
      { name: r.first_name ?? "" },
      {
        siteUrl: APP_URL,
        reason: "You get this because you are an owner or admin of CK Fitness.",
      },
    );
    await sendRaw({ to: r.email, ...mail, idempotencyKey: `${key}-${r.email}` });
  }
}

/**
 * A page or API on the live site failed (from instrumentation's onRequestError). Kept in Admin ->
 * Settings -> Site health; owners and admins get an email for a new kind of fault (at most one per
 * fault every 6 hours, 8 a day). Never throws.
 */
export async function recordServerError(e: {
  message: string;
  path: string;
  method?: string;
}): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const db = createAdminSupabase();
    const now = new Date();
    const r = noteError(
      readSiteHealth(await get(db, ERRORS_KEY)),
      e,
      now,
      dayKey(now, TZ),
    );
    await put(db, ERRORS_KEY, r.state);
    if (r.email)
      await tellOwners(
        db,
        `CK site problem: ${r.error.path}`,
        "Something broke on the site",
        [
          "A page on the live site failed for someone just now. The person saw an error screen.",
          "## What happened",
          `- Page: ${r.error.path}${e.method ? ` (${e.method})` : ""}`,
          `- Error: ${r.error.message}`,
          `- Seen ${r.error.count} ${r.error.count === 1 ? "time" : "times"} so far`,
          "Forward this email to your developer if it keeps happening. You will not get another email about this same problem for 6 hours.",
        ].join("\n\n"),
        `site-error-${r.error.sig.slice(0, 60)}-${now.toISOString().slice(0, 13)}`,
      );
  } catch (err) {
    console.error("site health", (err as Error).message);
  }
}

/** The automatic check after an update (from GitHub). Emails owners when it fails or is fixed. */
export async function recordSiteCheck(c: SiteCheck): Promise<void> {
  const db = createAdminSupabase();
  const r = noteCheck(readSiteChecks(await get(db, CHECKS_KEY)), c);
  await put(db, CHECKS_KEY, r.list);
  if (r.email === "failed")
    await tellOwners(
      db,
      "CK site check failed after an update",
      "The automatic check failed",
      [
        "After the latest update, the automatic test that opens the live site (as a visitor, a member and an admin) found a problem.",
        `- ${c.summary || "See the report for details."}`,
        c.url ? `- Full report: ${c.url}` : "",
        "Forward this email to your developer. The site is probably still working for most people; this is an early warning.",
      ]
        .filter(Boolean)
        .join("\n\n"),
      `site-check-${c.sha}-${c.at}`,
    );
  else if (r.email === "fixed")
    await tellOwners(
      db,
      "CK site check passes again",
      "All good again",
      "The automatic check of the live site passes again after the latest update. Nothing to do.",
      `site-check-${c.sha}-${c.at}`,
    );
}

export async function loadSiteHealth(db: Db) {
  const [errors, checks] = await Promise.all([get(db, ERRORS_KEY), get(db, CHECKS_KEY)]);
  return { errors: readSiteHealth(errors).errors, checks: readSiteChecks(checks) };
}

export async function clearSiteErrors(db: Db) {
  const s = readSiteHealth(await get(db, ERRORS_KEY));
  await put(db, ERRORS_KEY, { ...s, errors: [], emailed: {} });
}
