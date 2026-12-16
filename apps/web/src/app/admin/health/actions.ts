"use server";

import { redirect } from "next/navigation";
import { OPS, audit, requireStaff } from "@/lib/admin";
import { clearSiteErrors } from "@/lib/site-health";

export async function clearErrors(): Promise<void> {
  const { db, supabase, user } = await requireStaff(OPS);
  await clearSiteErrors(db);
  await audit(supabase, user.id, "site_health.clear", "errors");
  redirect("/admin/health?cleared=1");
}
