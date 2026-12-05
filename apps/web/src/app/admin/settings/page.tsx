import type { Metadata } from "next";
import {
  SCAN_LIMIT_MAX,
  SCAN_LIMIT_PER_DAY,
  mergeGoals,
  parseScanLimit,
  parseTesters,
} from "@ck/core";
import { ABtn, Flash, H1, Panel, aInput } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { flags } from "@/lib/flags";
import { saveSettings } from "../actions";

export const metadata: Metadata = { title: "Settings" };

const lab = "text-xs font-bold text-brand";

export default async function AdminSettings({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await requireStaff(OPS);
  const { data } = await supabase.from("app_settings").select("key,value");
  const s = new Map(
    ((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]),
  );
  const g = mergeGoals(s.get("daily_goals"));
  const text = (k: string, d = "") => String(s.get(k) ?? d);
  return (
    <>
      <H1 sub="App-wide settings. Changes apply straight away.">Settings</H1>
      {sp.saved ? <Flash>Saved. Changes apply straight away.</Flash> : null}
      {sp.error ? <Flash bad>That did not save. Please try again.</Flash> : null}
      <form action={saveSettings} className="flex flex-col gap-4">
        <Panel title="Referral reward">
          <label className={lab}>
            Message shown on the Home screen (the reward you offer for inviting a friend)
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
        <Panel title="Membership and support">
          <div className="grid gap-3 md:grid-cols-2">
            <label className={lab}>
              Price shown in the app
              <input
                name="price"
                defaultValue={text(
                  "membership_price_display",
                  "$31.49 CAD / month (includes GST)",
                )}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Monthly price before GST, as a number (for revenue estimates)
              <input
                name="price_amount"
                type="number"
                step="0.01"
                defaultValue={text("membership_price_amount", "29.99")}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Support email
              <input
                name="support_email"
                defaultValue={text("support_email")}
                className={aInput}
              />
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
          <p className="mt-2 text-xs text-muted">
            The price shown here is display text. The amount actually charged is set in
            Stripe.
          </p>
        </Panel>
        <Panel title="Daily goals and Today's CK Score">
          <div className="grid gap-3 md:grid-cols-4">
            <label className={lab}>
              Water target (mL)
              <input
                name="water"
                type="number"
                defaultValue={g.waterTargetMl}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Step goal
              <input
                name="steps"
                type="number"
                defaultValue={g.stepGoal}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Weigh-in every (days)
              <input
                name="weigh_every"
                type="number"
                defaultValue={g.weighInEveryDays}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Remind from day
              <input
                name="weigh_from"
                type="number"
                defaultValue={g.weighInRemindFromDay}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Workout weight
              <input
                name="w_workout"
                type="number"
                defaultValue={g.weights.workout}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Water weight
              <input
                name="w_water"
                type="number"
                defaultValue={g.weights.water}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Steps weight
              <input
                name="w_steps"
                type="number"
                defaultValue={g.weights.steps}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Check-in weight
              <input
                name="w_checkin"
                type="number"
                defaultValue={g.weights.checkin}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Weigh-in weight
              <input
                name="w_weigh"
                type="number"
                defaultValue={g.weights.weigh}
                className={aInput}
              />
            </label>
          </div>
        </Panel>
        <Panel title="Calorie tracker: AI scans per day">
          <label className={lab}>
            Photo or description estimates each member may run per day
            <input
              name="nutrition_daily_scans"
              inputMode="numeric"
              defaultValue={parseScanLimit(s.get("nutrition_daily_scans"))}
              className={`${aInput} w-32`}
            />
          </label>
          <p className="mt-2 text-xs text-muted">
            A whole number from 1 to {SCAN_LIMIT_MAX} (standard {SCAN_LIMIT_PER_DAY}).
            Re-estimates and nutrition-label photos count too; typing a meal in by hand
            never does. To give one member more (or unlimited), open Users, the member,
            Nutrition, AI scans per day. Each scan uses API credits.
          </p>
        </Panel>
        <Panel title="Nutrition testers">
          <label className={lab}>
            Emails that can use Nutrition before it is switched on for everyone (one per
            line). Leave empty to keep it hidden from all members.
            <textarea
              name="nutrition_testers"
              rows={4}
              defaultValue={parseTesters(s.get("nutrition_testers")).join("\n")}
              className={`${aInput} mt-1 py-2 font-normal`}
            />
          </label>
        </Panel>
        <ABtn variant="primary" className="self-start">
          Save settings
        </ABtn>
      </form>
      <Panel title="Feature flags (set in code, off until their phase ships)">
        <ul className="text-sm">
          {Object.entries(flags).map(([k, v]) => (
            <li key={k} className="py-1">
              <code>{k}</code>: {v ? "on" : "off"}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
