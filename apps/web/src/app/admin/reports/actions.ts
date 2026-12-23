"use server";

import { redirect } from "next/navigation";
import {
  cleanEmail,
  cleanReport,
  dayKey,
  isReportDay,
  personName,
  readReportReminder,
} from "@ck/core";
import { OPS, audit, requireStaff } from "@/lib/admin";
import { loadReminder, saveReminder, saveReport } from "@/lib/daily-report";

const BACK = "/admin/reports";

export async function saveDailyReport(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(["owner", "admin", "coach"]);
  const day = formData.get("day");
  if (!isReportDay(day, dayKey(new Date()))) redirect(`${BACK}?error=day`);
  const { data: me } = await db
    .from("profiles")
    .select("first_name,last_name,email")
    .eq("user_id", user.id)
    .maybeSingle();
  const p = me as { first_name: string; last_name: string; email: string } | null;
  const report = cleanReport(day, {
    ...Object.fromEntries(formData),
    by: (p && personName(p)) || p?.email || "",
    at: new Date().toISOString(),
  });
  try {
    await saveReport(db, report);
  } catch (e) {
    console.error("daily report", (e as Error).message);
    redirect(`${BACK}?day=${day}&error=save`);
  }
  const { contacted, consults, sales, sessions } = report;
  await audit(supabase, user.id, "daily_report.save", day, {
    contacted,
    consults,
    sales,
    sessions,
  });
  redirect(`${BACK}?day=${day}&saved=report`);
}

export async function saveReportReminder(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const to = cleanEmail(String(formData.get("to") ?? ""));
  if (!to) redirect(`${BACK}?error=email#reminder`);
  const before = await loadReminder(db);
  const after = readReportReminder({
    ...before,
    on: formData.get("on") === "on",
    hour: Number(formData.get("hour")),
    to,
  });
  await saveReminder(db, after);
  await audit(supabase, user.id, "daily_report.reminder", "daily_report", {
    before,
    after,
  });
  redirect(`${BACK}?saved=reminder#reminder`);
}
