import type { Metadata } from "next";
import {
  MEMBERSHIP_OFFER,
  MEMBERSHIP_PRICE_LINE,
  SCAN_LIMIT_MAX,
  SCAN_LIMIT_PER_DAY,
  mergeGoals,
  parseScanLimit,
  parseTesters,
} from "@ck/core";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { ABtn, Flash, H1, Panel, Status, aInput } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { SWITCHES, getSwitches } from "@/lib/switches";
import { saveSettings, saveSwitches } from "../actions";

export const metadata: Metadata = { title: "Settings" };

const lab = "text-xs font-bold text-brand";
const hint = "mb-3 text-xs text-muted";
const more = "cursor-pointer text-xs font-bold text-muted";

export default async function AdminSettings({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; switched?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await requireStaff(OPS);
  const { data } = await supabase.from("app_settings").select("key,value");
  const s = new Map(
    ((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]),
  );
  const g = mergeGoals(s.get("daily_goals"));
  const text = (k: string, d = "") => String(s.get(k) ?? d);
  const testers = parseTesters(s.get("nutrition_testers"));
  const scanLimit = parseScanLimit(s.get("nutrition_daily_scans"));
  const support = text("support_email");
  const sw = await getSwitches();
  const num = (name: string, label: string, v: number) => (
    <label className={lab}>
      {label}
      <input name={name} type="number" defaultValue={v} className={aInput} />
    </label>
  );
  return (
    <>
      <H1 sub="App-wide settings: price text, support details, daily goals and the calorie tracker. Changes apply straight away.">
        Settings
      </H1>
      {sp.saved ? <Flash>Saved. Changes apply straight away.</Flash> : null}
      {sp.switched ? (
        <Flash>
          Feature switches saved. Members see the change on their next page load.
        </Flash>
      ) : null}
      {sp.error ? <Flash bad>That did not save. Please try again.</Flash> : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          icon={STAT_ICONS.bolt}
          color="#C79A3B"
          label="Membership price"
          value={`$${MEMBERSHIP_OFFER.introMonthly} then $${MEMBERSHIP_OFFER.monthly}`}
          note={
            <span className="text-muted">
              {`$${MEMBERSHIP_OFFER.joiningFee} joining, ${MEMBERSHIP_OFFER.introMonths} months at $${MEMBERSHIP_OFFER.introMonthly}, + GST`}
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.mail}
          color={support ? "#2F8A4E" : "#D9772A"}
          label="Support email"
          value={support ? "Set" : "Missing"}
          note={
            <span className={support ? "text-muted" : "text-danger"}>
              {support || "add one below"}
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.inbox}
          color="#2E7FC0"
          label="Daily goals"
          value={`${(g.waterTargetMl / 1000).toLocaleString("en-CA")} L`}
          note={
            <span className="text-muted">
              water, {g.stepGoal.toLocaleString("en-CA")} steps
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.click}
          color="#5B4BD6"
          label="AI scans per day"
          value={scanLimit}
          note={
            <span className="text-muted">per member (standard {SCAN_LIMIT_PER_DAY})</span>
          }
        />
        <StatCard
          icon={STAT_ICONS.users}
          color="#D9578A"
          label="Nutrition testers"
          value={testers.length}
          note={<span className="text-muted">see Nutrition before launch</span>}
        />
      </div>

      <form action={saveSettings} className="flex flex-col gap-4">
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel title="Membership and support">
            <p className={hint}>
              How members reach you, and the membership price for reference.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <p className="text-xs text-muted sm:col-span-2">
                Price: {MEMBERSHIP_PRICE_LINE}. It is set in Stripe and in the code (one
                payment link for everyone). The iPhone app never shows a price.
              </p>
              <label className={lab}>
                Support email
                <input name="support_email" defaultValue={support} className={aInput} />
              </label>
              <label className={lab}>
                Studio mailing address (shown at the bottom of marketing emails)
                <input
                  name="mailing_address"
                  maxLength={200}
                  defaultValue={text("mailing_address")}
                  placeholder="Unit, street, Surrey, BC, postal code"
                  className={aInput}
                />
              </label>
            </div>
            <details className="mt-3">
              <summary className={more}>Privacy Policy and Terms links</summary>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <label className={lab}>
                  Privacy Policy link
                  <input
                    name="privacy_url"
                    defaultValue={text("privacy_url", "/privacy")}
                    className={aInput}
                  />
                </label>
                <label className={lab}>
                  Terms link
                  <input
                    name="terms_url"
                    defaultValue={text("terms_url", "/terms")}
                    className={aInput}
                  />
                </label>
              </div>
            </details>
          </Panel>

          <Panel title="Daily goals and Today's CK Score">
            <p className={hint}>
              The targets every member sees on Home. The score weights decide how much
              each habit counts towards Today&apos;s CK Score.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {num("water", "Water target (mL)", g.waterTargetMl)}
              {num("steps", "Step goal", g.stepGoal)}
              {num("weigh_every", "Weigh-in every (days)", g.weighInEveryDays)}
              {num("weigh_from", "Remind from day", g.weighInRemindFromDay)}
            </div>
            <details className="mt-3">
              <summary className={more}>
                Score weights (workout {g.weights.workout}, water {g.weights.water}, steps{" "}
                {g.weights.steps}, check-in {g.weights.checkin}, weigh-in{" "}
                {g.weights.weigh})
              </summary>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {num("w_workout", "Workout weight", g.weights.workout)}
                {num("w_water", "Water weight", g.weights.water)}
                {num("w_steps", "Steps weight", g.weights.steps)}
                {num("w_checkin", "Check-in weight", g.weights.checkin)}
                {num("w_weigh", "Weigh-in weight", g.weights.weigh)}
              </div>
            </details>
          </Panel>

          <Panel title="Calorie tracker">
            <p className={hint}>
              How many AI estimates each member may run per day, and who can try Nutrition
              before it is switched on for everyone.
            </p>
            <label className={lab}>
              Photo or description estimates each member may run per day
              <input
                name="nutrition_daily_scans"
                inputMode="numeric"
                defaultValue={scanLimit}
                className={`${aInput} w-32`}
              />
            </label>
            <p className="mt-2 text-xs text-muted">
              A whole number from 1 to {SCAN_LIMIT_MAX} (standard {SCAN_LIMIT_PER_DAY}).
              Re-estimates and nutrition-label photos count too; typing a meal in by hand
              never does. To give one member more (or unlimited), open Users, the member,
              Nutrition, AI scans per day. Each scan uses API credits.
            </p>
            <label className={`${lab} mt-3 block`}>
              Nutrition testers: emails that can use Nutrition before it is switched on
              for everyone (one per line). Leave empty to keep it hidden from all members.
              <textarea
                name="nutrition_testers"
                rows={4}
                defaultValue={testers.join("\n")}
                className={`${aInput} mt-1 py-2 font-normal`}
              />
            </label>
          </Panel>

          <Panel title="Referral reward">
            <p className={hint}>
              The line members see on Home when they invite a friend.
            </p>
            <label className={lab}>
              Message shown on the Home screen (the reward you offer for inviting a
              friend)
              <input
                name="referral_reward"
                defaultValue={text("referral_reward")}
                maxLength={160}
                className={aInput}
                placeholder="Invite a friend. When they join, you both get a free week of coaching."
              />
            </label>
            <p className="mt-2 text-xs text-muted">
              Leave it blank to show a simple invite message with no reward. CK gives
              rewards by hand: open Users to see who a member has referred. The reward
              message is not shown inside the iPhone and Android apps.
            </p>
          </Panel>
        </div>
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl bg-white/95 p-3 shadow-[0_2px_14px_rgba(20,27,54,0.12)] ring-1 ring-[#eef0f5] backdrop-blur">
          <ABtn variant="primary">Save settings</ABtn>
          <span className="text-xs text-muted">Saves all four boxes above.</span>
        </div>
      </form>

      <Panel title="Feature switches">
        <p className={hint}>
          Turn a feature on or off for members. It changes on the website and in the
          iPhone app at the next page load, with no app update. Every change is kept in
          the audit log.
        </p>
        <form action={saveSwitches} className="grid gap-2">
          {SWITCHES.map((w) => (
            <label
              key={w.key}
              className="flex cursor-pointer items-start gap-3 rounded-xl bg-page px-3 py-3"
            >
              <input
                type="checkbox"
                name={w.key}
                defaultChecked={sw[w.key]}
                className="mt-0.5 size-5 accent-[#2F8A4E]"
              />
              <span className="grid gap-0.5">
                <span className="flex items-center gap-2 text-sm font-bold text-brand">
                  {w.label}
                  <Status tone={sw[w.key] ? "ok" : "mute"}>
                    {sw[w.key] ? "On" : "Off"}
                  </Status>
                </span>
                <span className="text-xs text-muted">{w.help}</span>
              </span>
            </label>
          ))}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <ABtn variant="primary">Save switches</ABtn>
            <span className="text-xs text-muted">
              Fixed in code on purpose: self-serve membership checkout (off, Apple rules)
              and progress photos (on).
            </span>
          </div>
        </form>
      </Panel>
    </>
  );
}
