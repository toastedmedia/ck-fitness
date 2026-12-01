import "server-only";
import {
  localToUtc,
  parseScanLimit,
  scanAllowance,
  scansLeft,
  type ScanAllowance,
} from "@ck/core";
import type { AppContext } from "@/lib/app";

type Db = AppContext["supabase"];

/**
 * How many AI scans a member may run per day: the standard limit (Admin -> Settings), or her own
 * allowance (Admin -> member -> Nutrition). Reads with her own session; the database lets her read only her own row.
 * Falls back to the standard limit if the allowance table does not exist yet.
 */
export async function allowanceFor(db: Db, userId: string): Promise<ScanAllowance> {
  const [{ data: setting }, { data: own }] = await Promise.all([
    db
      .from("app_settings")
      .select("value")
      .eq("key", "nutrition_daily_scans")
      .maybeSingle(),
    db
      .from("nutrition_scan_limits")
      .select("daily_limit")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  return scanAllowance(
    parseScanLimit(setting?.value),
    own ? { daily_limit: own.daily_limit as number | null } : null,
  );
}

/** AI scans already used since the start of her day. */
export async function scansUsedSince(
  db: Db,
  userId: string,
  sinceIso: string,
): Promise<number> {
  const { count } = await db
    .from("meal_scans")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", sinceIso);
  return count ?? 0;
}

/** AI scans left today (null = unlimited), for showing a count and deciding whether "Log meal" opens the camera. */
export async function scansLeftToday(
  db: Db,
  userId: string,
  tz: string,
  today: string,
): Promise<{ left: number | null; limit: number }> {
  const allowance = await allowanceFor(db, userId);
  const used = await scansUsedSince(
    db,
    userId,
    (localToUtc(today, "00:00", tz) ?? new Date(Date.now() - 86_400_000)).toISOString(),
  );
  return { left: scansLeft(allowance, used), limit: allowance.limit };
}

export { scansLeft };
