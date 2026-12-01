import "server-only";
import { parseScanLimit, scanAllowance, scansLeft, type ScanAllowance } from "@ck/core";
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

export { scansLeft };
