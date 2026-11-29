import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import {
  cleanHealthSteps,
  cleanHealthWeight,
  healthSyncStart,
  stepUpdates,
} from "@ck/core";
import { getContext } from "@/lib/app";
import { isSameOrigin } from "@/lib/same-origin";

export const dynamic = "force-dynamic";

/**
 * Apple Health sync from the iPhone app (1.0.2+). Saves with the member's own session, so database rules
 * decide as for steps and weigh-ins she types. Steps are only ever raised (never lowered); a Health weight
 * is added only for a day that has no weigh-in yet.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const { supabase, user, today } = await getContext();
  const body = (await request.json().catch(() => ({}))) as {
    days?: unknown;
    weight?: unknown;
  };

  const days = cleanHealthSteps(body.days, today);
  const { data: rows } = await supabase
    .from("habit_logs")
    .select("id,log_date,value")
    .eq("user_id", user.id)
    .eq("habit_type", "steps")
    .gte("log_date", healthSyncStart(today));
  const existing: Record<string, number> = {};
  const ids: Record<string, string> = {};
  for (const r of rows ?? []) {
    existing[r.log_date as string] = Number(r.value);
    ids[r.log_date as string] = r.id as string;
  }
  const updates = stepUpdates(existing, days);
  let stepsUpdated = 0;
  for (const d of updates) {
    const { error } = ids[d.date]
      ? await supabase.from("habit_logs").update({ value: d.steps }).eq("id", ids[d.date])
      : await supabase.from("habit_logs").insert({
          user_id: user.id,
          log_date: d.date,
          habit_type: "steps",
          value: d.steps,
        });
    if (!error) stepsUpdated++;
  }

  let weightAdded = false;
  const weight = cleanHealthWeight(body.weight, today);
  if (weight) {
    const { data: has } = await supabase
      .from("weigh_ins")
      .select("id")
      .eq("user_id", user.id)
      .eq("log_date", weight.date)
      .maybeSingle();
    if (!has) {
      const { error } = await supabase
        .from("weigh_ins")
        .insert({ user_id: user.id, log_date: weight.date, weight_kg: weight.kg });
      weightAdded = !error;
    }
  }

  if (stepsUpdated || weightAdded) revalidatePath("/", "layout");
  const todayDay = updates.find((d) => d.date === today);
  return NextResponse.json({
    stepsUpdated,
    todaySteps: todayDay ? todayDay.steps : (existing[today] ?? null),
    weightAdded,
  });
}
