/* eslint-disable @next/next/no-img-element */
import {
  MEAL_LABELS,
  addDays,
  approxKcal,
  dayKey,
  dayProgress,
  grams,
  groupByDay,
  localTime,
  type MealType,
} from "@ck/core";
import { ABtn, Panel, Status, aInput } from "@/components/admin/ui";
import { StatCard } from "@/components/admin/StatCard";
import { Ring } from "@/components/admin/TrendChart";
import { Bar, C, CardHead, ICON, shortDay } from "./sections";
import { audit } from "@/lib/admin";
import { QuickMessage } from "@/components/admin/QuickMessage";
import { adjustNutritionTarget, setScanAllowance } from "../../actions";
import {
  SCAN_LIMIT_PER_DAY,
  SCAN_SAFETY_CEILING,
  localToUtc,
  parseScanLimit,
  scanAllowance,
} from "@ck/core";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";

/**
 * Nutrition for the coach. Everything is read with the staff member's OWN session, so the database
 * rules (coach sharing + nutrition sharing, per meal) decide what appears; nothing is read with
 * elevated rights. Every meal opened is recorded in the audit log.
 */
export async function NutritionTab({
  supabase,
  me,
  id,
  tz,
  firstName,
  mealId,
  canSetAllowance = false,
}: {
  supabase: SupabaseClient;
  me: { id: string };
  id: string;
  tz: string;
  firstName: string;
  mealId?: string;
  /** Owners and admins only: AI scans cost API credits. */
  canSetAllowance?: boolean;
}) {
  const { data: np } = await supabase
    .from("nutrition_profiles")
    .select("daily_calorie_target,daily_protein_target,target_source,goal_type")
    .eq("user_id", id)
    .maybeSingle();
  if (!np)
    return (
      <>
        <Panel>
          <CardHead icon={ICON.leaf} color={C.orange} title="Nutrition" />
          <p className="text-sm">
            Nothing to show. {firstName} has not set up Nutrition yet, or has switched off
            sharing nutrition logs with the coach.
          </p>
        </Panel>
        {canSetAllowance ? <ScanAllowancePanel id={id} tz={tz} /> : null}
      </>
    );
  const today = dayKey(new Date(), tz);
  const since = addDays(today, -6);
  const { data: meals } = await supabase
    .from("meal_logs")
    .select(
      "id,meal_date,eaten_at,meal_type,description,ai_estimated,final_calories,final_protein_g,final_carbs_g,final_fat_g",
    )
    .eq("user_id", id)
    .gte("meal_date", since)
    .order("eaten_at", { ascending: false });
  const rows = (meals ?? []).map((m) => ({
    ...m,
    calories: m.final_calories as number,
    protein: Number(m.final_protein_g),
    carbs: Number(m.final_carbs_g),
    fat: Number(m.final_fat_g),
  }));
  const target = { calories: np.daily_calorie_target, protein: np.daily_protein_target };
  const todayProgress = dayProgress(
    target,
    rows.filter((r) => r.meal_date === today),
  );
  const days = groupByDay(rows);
  const avg = days.length
    ? Math.round(days.reduce((n, d) => n + d.totals.calories, 0) / days.length)
    : null;
  const proteinDays = days.filter((d) => d.totals.protein >= target.protein).length;

  let detail: React.ReactNode = null;
  if (mealId) {
    const { data: meal } = await supabase
      .from("meal_logs")
      .select("*")
      .eq("id", mealId)
      .eq("user_id", id)
      .maybeSingle();
    if (meal) {
      await audit(supabase, me.id, "nutrition.meal_view", id, { meal: mealId });
      const [{ data: items }, signed] = await Promise.all([
        supabase
          .from("meal_items")
          .select("*")
          .eq("meal_log_id", mealId)
          .order("sort_order"),
        meal.photo_path
          ? supabase.storage.from("meal-photos").createSignedUrl(meal.photo_path, 120)
          : Promise.resolve({ data: null }),
      ]);
      detail = (
        <Panel>
          <CardHead
            icon={ICON.leaf}
            color={MEAL_COLOR[meal.meal_type as string] ?? C.orange}
            title={`Meal: ${MEAL_LABELS[meal.meal_type as MealType]}`}
            sub={`${meal.meal_date} ${localTime(meal.eaten_at, tz)}`}
            right={
              <Link
                href={`/admin/users/${id}?tab=nutrition`}
                className="text-xs font-bold text-brand underline"
              >
                Close
              </Link>
            }
          />
          {signed.data?.signedUrl ? (
            <img
              src={signed.data.signedUrl}
              alt="Meal photo"
              className="mb-3 max-h-72 rounded-xl object-cover"
            />
          ) : null}
          <p className="text-sm">
            Confirmed by the member:{" "}
            <b>
              {meal.ai_estimated
                ? approxKcal(meal.final_calories)
                : `${meal.final_calories} kcal`}
            </b>
            , protein {grams(Number(meal.final_protein_g))}, carbs{" "}
            {grams(Number(meal.final_carbs_g))}, fat {grams(Number(meal.final_fat_g))}
          </p>
          {meal.ai_estimated && meal.estimated_calories !== null ? (
            <p className="text-xs text-muted">
              AI estimate was ~{meal.estimated_calories} kcal ({meal.ai_model ?? "AI"}).
            </p>
          ) : null}
          {meal.description ? (
            <p className="mt-1 text-sm">Note: {meal.description}</p>
          ) : null}
          <div className="mt-3 rounded-xl border border-[#eef0f5] p-3">
            <p className="text-xs font-bold text-brand">Reply about this meal</p>
            <QuickMessage userId={id} back="client" />
          </div>
          <ul className="mt-3 grid gap-2 text-sm">
            {(items ?? []).map((i) => (
              <li key={i.id} className="rounded-xl bg-[#f7f8fb] px-3 py-2">
                <b>{i.name}</b>
                {i.serving_description ? ` · ${i.serving_description}` : ""}
                {i.grams ? ` · ${Number(i.grams)} g` : ""}
                <span className="block text-xs text-muted">
                  {i.final_calories} kcal · P {Number(i.final_protein_g)}g · C{" "}
                  {Number(i.final_carbs_g)}g · F {Number(i.final_fat_g)}g
                  {i.ai_calories !== null && i.ai_calories !== i.final_calories
                    ? ` (AI said ${i.ai_calories} kcal)`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      );
    }
  }

  const week = Array.from({ length: 7 }, (_, n) => addDays(today, n - 6));
  const perDay = new Map(days.map((d) => [d.date, d.totals]));
  const maxKcal = Math.max(target.calories, ...days.map((d) => d.totals.calories), 1);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={ICON.flame}
          color={C.orange}
          label="Calories today"
          value={`~${todayProgress.consumed.calories}`}
          note={
            <span className="text-muted">of {np.daily_calorie_target} kcal target</span>
          }
        />
        <StatCard
          icon={ICON.dumbbell}
          color={C.violet}
          label="Protein today"
          value={grams(todayProgress.consumed.protein)}
          note={
            <span className={todayProgress.proteinMet ? "text-success" : "text-muted"}>
              of {np.daily_protein_target}g target
            </span>
          }
        />
        <StatCard
          icon={ICON.calendar}
          color={C.blue}
          label="7-day average"
          value={avg === null ? "-" : `~${avg}`}
          note={
            <span className="text-muted">
              kcal a day · {days.length} of 7 days tracked
            </span>
          }
        />
        <StatCard
          icon={ICON.target}
          color={C.green}
          label="Protein target days"
          value={
            <>
              {proteinDays}
              <span className="text-base text-muted"> of 7</span>
            </>
          }
          note={<span className="text-muted">{rows.length} meals in 7 days</span>}
        />
      </div>
      {detail}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <CardHead
            icon={ICON.target}
            color={C.green}
            title="Today against her targets"
            sub={`${todayProgress.remainingCalories} kcal and ${grams(todayProgress.remainingProtein)} protein left`}
          />
          <div className="grid grid-cols-2 gap-4">
            {[
              {
                l: "Calories",
                v: todayProgress.caloriesPct,
                c: todayProgress.overCalories ? C.orange : C.gold,
                n: `${todayProgress.consumed.calories} of ${np.daily_calorie_target}`,
              },
              {
                l: "Protein",
                v: todayProgress.proteinPct,
                c: C.violet,
                n: `${grams(todayProgress.consumed.protein)} of ${np.daily_protein_target}g`,
              },
            ].map((r) => (
              <div key={r.l} className="flex flex-col items-center text-center">
                <Ring value={r.v} color={r.c} size={80} />
                <span className="mt-1 text-xs font-bold text-brand">{r.l}</span>
                <span className="text-[11px] text-muted">{r.n}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel className="lg:col-span-2">
          <CardHead
            icon={ICON.calendar}
            color={C.blue}
            title="Last 7 days"
            sub="Calories per day against her target (gold line). A tick means the protein target was met."
          />
          <ul className="grid gap-2">
            {week.map((d) => {
              const t = perDay.get(d);
              return (
                <li
                  key={d}
                  className="grid grid-cols-[3.5rem_1fr_6.5rem] items-center gap-3 text-xs"
                >
                  <span className="font-bold text-brand">{shortDay(d)}</span>
                  <span className="relative">
                    <Bar
                      pct={t ? (t.calories / maxKcal) * 100 : 0}
                      color={t && t.calories > target.calories ? C.orange : C.blue}
                    />
                    <span
                      className="absolute -top-1 h-4 w-0.5 rounded bg-[#C79A3B]"
                      style={{ left: `${(target.calories / maxKcal) * 100}%` }}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="text-right tabular-nums text-muted">
                    {t ? (
                      <>
                        {t.calories} kcal{" "}
                        <span
                          className={
                            t.protein >= target.protein ? "font-bold text-success" : ""
                          }
                        >
                          {t.protein >= target.protein ? "✓" : `${grams(t.protein)}`}
                        </span>
                      </>
                    ) : (
                      "Not logged"
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
      <Panel>
        <CardHead
          icon={ICON.leaf}
          color={C.orange}
          title="Latest meals"
          sub="Last 7 days. Open a meal to see the photo, every food and the AI estimate."
        />
        {rows.length === 0 ? (
          <p className="text-sm text-muted">No meals logged in the last 7 days.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {rows.slice(0, 12).map((m) => (
              <li key={m.id}>
                <Link
                  href={`/admin/users/${id}?tab=nutrition&meal=${m.id}`}
                  className={`block h-full rounded-xl bg-[#f7f8fb] p-3 hover:bg-page ${mealId === m.id ? "ring-2 ring-accent" : ""}`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="size-2.5 rounded-full"
                      style={{
                        background: MEAL_COLOR[m.meal_type as string] ?? C.orange,
                      }}
                      aria-hidden="true"
                    />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      {MEAL_LABELS[m.meal_type as MealType]}
                    </span>
                    <span className="ml-auto text-[11px] text-muted">
                      {shortDay(m.meal_date)} {localTime(m.eaten_at, tz)}
                    </span>
                  </span>
                  <span className="mt-1 line-clamp-2 block text-sm font-semibold text-brand">
                    {m.description || "Meal"}
                  </span>
                  <span className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
                    <span className="rounded-full bg-white px-2 py-0.5 text-brand ring-1 ring-[#eef0f5]">
                      {m.final_calories} kcal
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-brand ring-1 ring-[#eef0f5]">
                      P {grams(m.protein)}
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-muted ring-1 ring-[#eef0f5]">
                      C {grams(m.carbs)} · F {grams(m.fat)}
                    </span>
                    {m.ai_estimated ? <Status tone="mute">AI estimate</Status> : null}
                  </span>
                  <span className="mt-2 block text-xs font-bold text-brand underline">
                    Open
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <CardHead
            icon={ICON.target}
            color={C.gold}
            title="Adjust targets"
            sub={`Set by ${np.target_source === "coach" ? "a coach" : np.target_source === "estimated" ? "the app estimate" : "the member"}`}
          />
          <form
            action={adjustNutritionTarget.bind(null, id)}
            className="flex flex-wrap items-end gap-2"
          >
            <label className="text-xs font-bold text-brand">
              Calories
              <input
                name="calories"
                defaultValue={np.daily_calorie_target}
                inputMode="numeric"
                className={`${aInput} mt-1 w-32 font-normal`}
              />
            </label>
            <label className="text-xs font-bold text-brand">
              Protein (g)
              <input
                name="protein"
                defaultValue={np.daily_protein_target}
                inputMode="numeric"
                className={`${aInput} mt-1 w-32 font-normal`}
              />
            </label>
            <ABtn variant="primary">Save target</ABtn>
          </form>
          <p className="mt-2 text-xs text-muted">
            The member is told when a coach changes it. Keep changes conservative.
          </p>
        </Panel>
        {canSetAllowance ? <ScanAllowancePanel id={id} tz={tz} /> : null}
      </div>
    </>
  );
}

const MEAL_COLOR: Record<string, string> = {
  breakfast: C.gold,
  lunch: C.green,
  dinner: C.violet,
  snack: C.pink,
};

/** Owners/admins set how many AI scans this member may run per day (for example an add-on with a bigger or unlimited allowance). */
async function ScanAllowancePanel({ id, tz }: { id: string; tz: string }) {
  const db = createAdminSupabase();
  const dayStart = (
    localToUtc(dayKey(new Date(), tz), "00:00", tz) ?? new Date(Date.now() - 86_400_000)
  ).toISOString();
  const [{ data: setting }, { data: own }, { count }] = await Promise.all([
    db
      .from("app_settings")
      .select("value")
      .eq("key", "nutrition_daily_scans")
      .maybeSingle(),
    db
      .from("nutrition_scan_limits")
      .select("daily_limit,note")
      .eq("user_id", id)
      .maybeSingle(),
    db
      .from("meal_scans")
      .select("*", { count: "exact", head: true })
      .eq("user_id", id)
      .gte("created_at", dayStart),
  ]);
  const standard = parseScanLimit(setting?.value);
  const a = scanAllowance(
    standard,
    own ? { daily_limit: own.daily_limit as number | null } : null,
  );
  const mode = !a.custom ? "standard" : a.unlimited ? "unlimited" : "custom";
  return (
    <Panel>
      <CardHead
        icon={ICON.camera}
        color={C.violet}
        title="AI scans per day"
        sub="Owners and admins only"
      />
      <p className="rounded-xl bg-[#f7f8fb] p-3 text-sm">
        Used today: <b>{count ?? 0}</b> of{" "}
        <b>{a.unlimited ? `unlimited (stops at ${SCAN_SAFETY_CEILING})` : a.limit}</b>
        {a.custom ? " (this member's own allowance)" : ` (standard, ${standard})`}.
      </p>
      <form
        action={setScanAllowance.bind(null, id)}
        className="mt-2 flex flex-wrap items-end gap-2"
      >
        <label className="text-xs font-bold text-brand">
          Allowance
          <select name="mode" defaultValue={mode} className={`${aInput} mt-1 w-44`}>
            <option value="standard">Standard ({standard || SCAN_LIMIT_PER_DAY})</option>
            <option value="custom">A number I choose</option>
            <option value="unlimited">Unlimited</option>
          </select>
        </label>
        <label className="text-xs font-bold text-brand">
          Number per day
          <input
            name="limit"
            inputMode="numeric"
            defaultValue={a.custom && !a.unlimited ? a.limit : ""}
            className={`${aInput} mt-1 w-28 font-normal`}
          />
        </label>
        <label className="min-w-48 flex-1 text-xs font-bold text-brand">
          Note (optional, staff only)
          <input
            name="note"
            maxLength={200}
            defaultValue={own?.note ?? ""}
            placeholder="Add-on, paid 2026-12-05"
            className={`${aInput} mt-1 font-normal`}
          />
        </label>
        <ABtn variant="primary">Save</ABtn>
      </form>
      <p className="mt-2 text-xs text-muted">
        Each scan uses API credits. Changes apply on the member&apos;s next scan.
      </p>
    </Panel>
  );
}
