import type { Metadata } from "next";
import {
  FORM_CHECK_SETTING,
  MEMBERSHIP_OFFER,
  MEMBERSHIP_PRICE_LINE,
  SCAN_LIMIT_MAX,
  SCAN_LIMIT_PER_DAY,
  SCAN_SAFETY_CEILING,
  mergeGoals,
  money,
  parseFormCheckSettings,
  parseScanLimit,
  parseTesters,
  personName,
} from "@ck/core";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { PriceText } from "@/components/ui/PriceText";
import { ABtn, Flash, H1, Panel, Status, aInput } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { SWITCHES, getSwitches } from "@/lib/switches";
import {
  addScanAllowances,
  removeScanAllowance,
  saveFormCheckAccess,
  saveSettings,
  saveSwitches,
} from "../actions";

export const metadata: Metadata = { title: "Settings" };

const lab = "text-xs font-bold text-brand";
const hint = "mb-3 text-xs text-muted";
const more = "cursor-pointer text-xs font-bold text-muted";

export default async function AdminSettings({
  searchParams,
}: {
  searchParams: Promise<{
    saved?: string;
    error?: string;
    switched?: string;
    form_check?: string;
    scans_added?: string;
    scans_missing?: string;
    scans_removed?: string;
    scan_error?: string;
  }>;
}) {
  const sp = await searchParams;
  const { supabase, db } = await requireStaff(OPS);
  type Person = {
    user_id: string;
    email: string | null;
    first_name: string | null;
    last_name: string | null;
  };
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const [extraRes, peopleRes] = await Promise.all([
    db
      .from("nutrition_scan_limits")
      .select("user_id,daily_limit,note,updated_at")
      .order("updated_at", { ascending: false }),
    db
      .from("profiles")
      .select("user_id,email,first_name,last_name")
      .not("email", "is", null)
      .order("first_name")
      .limit(5000),
  ]);
  const extras = (extraRes.data ?? []) as {
    user_id: string;
    daily_limit: number | null;
    note: string | null;
    updated_at: string;
  }[];
  const people = (peopleRes.data ?? []) as Person[];
  const personOf = new Map(people.map((x) => [x.user_id, x]));
  const nameOf = (x: Person | undefined) =>
    personName(x) || x?.email || "Unknown account";
  const extraIds = new Set(extras.map((r) => r.user_id));
  const usedRes = extras.length
    ? await db
        .from("meal_scans")
        .select("user_id")
        .in("user_id", [...extraIds])
        .gte("created_at", since)
    : { data: [] };
  const used = new Map<string, number>();
  for (const r of (usedRes.data ?? []) as { user_id: string }[])
    used.set(r.user_id, (used.get(r.user_id) ?? 0) + 1);
  const { data } = await supabase.from("app_settings").select("key,value");
  const s = new Map(
    ((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]),
  );
  const g = mergeGoals(s.get("daily_goals"));
  const text = (k: string, d = "") => String(s.get(k) ?? d);
  const testers = parseTesters(s.get("nutrition_testers"));
  const scanLimit = parseScanLimit(s.get("nutrition_daily_scans"));
  const formCheck = parseFormCheckSettings(s.get(FORM_CHECK_SETTING));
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
      {sp.form_check ? (
        <Flash>Form check access saved. It applies on the next page load.</Flash>
      ) : null}
      {sp.error ? <Flash bad>That did not save. Please try again.</Flash> : null}
      {sp.scans_added ? (
        <Flash>
          Extra AI scans saved for {sp.scans_added}{" "}
          {sp.scans_added === "1" ? "account" : "accounts"}.
          {sp.scans_missing
            ? ` No account found for: ${sp.scans_missing.split(",").join(", ")}.`
            : ""}
        </Flash>
      ) : null}
      {sp.scans_removed ? <Flash>Back on the standard daily limit.</Flash> : null}
      {sp.scan_error ? (
        <Flash bad>
          {sp.scan_error === "email"
            ? "Add at least one valid email address."
            : sp.scan_error === "limit"
              ? `Choose Unlimited or a number from 1 to ${SCAN_SAFETY_CEILING}.`
              : "That did not save. Please try again."}
        </Flash>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          icon={STAT_ICONS.bolt}
          color="#C79A3B"
          label="Membership price"
          value={
            <PriceText>{`${money(MEMBERSHIP_OFFER.introMonthly)} then ${money(MEMBERSHIP_OFFER.monthly)}`}</PriceText>
          }
          note={
            <span className="text-muted">
              <PriceText>{`${money(MEMBERSHIP_OFFER.joiningFee)} joining, ${MEMBERSHIP_OFFER.introMonths} months at ${money(MEMBERSHIP_OFFER.introMonthly)}, + GST`}</PriceText>
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.mail}
          color={support ? "#2F8A4E" : "#D9772A"}
          label="Support email"
          value={support ? "Set" : "Missing"}
          note={
            <span className={support ? "inline-block text-muted" : "text-danger"}>
              {support || "Add one below"}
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
                Price: <PriceText>{`${MEMBERSHIP_PRICE_LINE}.`}</PriceText> It is set in
                Stripe and in the code (one payment link for everyone). The iPhone app
                never shows a price.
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
                className={`${aInput} !w-32`}
              />
            </label>
            <p className="mt-2 text-xs text-muted">
              A whole number from 1 to {SCAN_LIMIT_MAX} (standard {SCAN_LIMIT_PER_DAY}).
              Re-estimates and nutrition-label photos count too; typing a meal in by hand
              never does. To give specific accounts more (or unlimited), use Extra AI
              scans below. Each scan uses API credits.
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
        <div className="admin-save sticky bottom-[72px] z-10 flex flex-wrap items-center gap-3 rounded-[14px] border border-[#e3e5ee] bg-white/95 p-3 pr-20 md:bottom-3 md:pr-44 backdrop-blur">
          <ABtn variant="primary">Save settings</ABtn>
          <span className="text-xs text-muted">Saves all four boxes above.</span>
        </div>
      </form>

      <div id="extra-scans">
        <Panel title="Extra AI scans (specific accounts)">
          <p className={hint}>
            Everyone else gets {scanLimit} AI scans a day. Accounts listed here get their
            own allowance: Unlimited, or a number a day. It applies straight away.
            Unlimited still stops at {SCAN_SAFETY_CEILING} a day as a safety net against
            mistakes or misuse.
          </p>
          {extras.length ? (
            <div className="mb-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-1 pr-3 font-bold">Account</th>
                    <th className="py-1 pr-3 font-bold">Allowance</th>
                    <th className="py-1 pr-3 font-bold">Scans, last 24 h</th>
                    <th className="py-1 pr-3 font-bold">Note</th>
                    <th className="py-1" />
                  </tr>
                </thead>
                <tbody>
                  {extras.map((r) => {
                    const p = personOf.get(r.user_id);
                    return (
                      <tr key={r.user_id} className="border-t border-[#eef0f5]">
                        <td className="py-2 pr-3">
                          <a
                            href={`/admin/users/${r.user_id}?tab=nutrition`}
                            className="font-bold text-brand underline-offset-2 hover:underline"
                          >
                            {nameOf(p)}
                          </a>
                          {p?.email ? (
                            <span className="block text-xs text-muted">{p.email}</span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3">
                          {r.daily_limit == null ? (
                            <Status tone="ok">Unlimited</Status>
                          ) : (
                            <b>{r.daily_limit} a day</b>
                          )}
                        </td>
                        <td className="py-2 pr-3">{used.get(r.user_id) ?? 0}</td>
                        <td className="py-2 pr-3 text-xs text-muted">{r.note ?? ""}</td>
                        <td className="py-2 text-right">
                          <form action={removeScanAllowance.bind(null, r.user_id)}>
                            <ABtn>Remove</ABtn>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mb-4 text-sm font-bold">No accounts added yet.</p>
          )}
          <form action={addScanAllowances} className="grid gap-3">
            <label className={lab}>
              Pick someone who signed up (type a name or email)
              <input
                name="pick"
                list="ck-scan-people"
                autoComplete="off"
                className={aInput}
                placeholder="Start typing a name or email"
              />
              <datalist id="ck-scan-people">
                {people
                  .filter((x) => !extraIds.has(x.user_id))
                  .map((x) => (
                    <option key={x.user_id} value={x.email ?? ""}>
                      {nameOf(x)}
                    </option>
                  ))}
              </datalist>
            </label>
            <label className={lab}>
              Or paste email addresses (one per line, or separated by commas)
              <textarea
                name="emails"
                rows={3}
                className={`${aInput} mt-1 py-2 font-normal`}
              />
            </label>
            <div className="flex flex-wrap items-end gap-3">
              <label className={lab}>
                Allowance
                <select
                  name="mode"
                  defaultValue="unlimited"
                  className={`${aInput} !w-44`}
                >
                  <option value="unlimited">Unlimited</option>
                  <option value="custom">A number a day</option>
                </select>
              </label>
              <label className={lab}>
                Number a day (only for A number a day)
                <input
                  name="limit"
                  inputMode="numeric"
                  placeholder="for example 20"
                  className={`${aInput} !w-32`}
                />
              </label>
              <label className={`${lab} min-w-48 flex-1`}>
                Note (optional, staff only)
                <input
                  name="note"
                  maxLength={200}
                  placeholder="for example studio client, add-on"
                  className={aInput}
                />
              </label>
            </div>
            <div>
              <ABtn variant="primary">Add extra scans</ABtn>
            </div>
          </form>
        </Panel>
      </div>

      <div id="form-check">
        <Panel title="Form check: Move like Chanveer (private test)">
          <p className={hint}>
            Who can film a set and see how close they are to Chanveer. They get a Form
            check card on Home. Members cannot see it yet.
          </p>
          <form action={saveFormCheckAccess} className="grid gap-2">
            {(
              [
                ["listed", "Only the people listed below", "By email, any account."],
                [
                  "staff",
                  "The whole team, and the people listed",
                  "Every owner, admin and coach login.",
                ],
              ] as const
            ).map(([value, label, help]) => (
              <label
                key={value}
                className="flex cursor-pointer items-start gap-3 rounded-xl bg-page px-3 py-3"
              >
                <input
                  type="radio"
                  name="audience"
                  value={value}
                  defaultChecked={formCheck.audience === value}
                  className="mt-0.5 size-5 accent-[#2F8A4E]"
                />
                <span className="grid gap-0.5">
                  <span className="text-sm font-bold text-brand">{label}</span>
                  <span className="text-xs text-muted">{help}</span>
                </span>
              </label>
            ))}
            <label className={lab}>
              People who can try it (one email per line)
              <textarea
                name="testers"
                rows={4}
                defaultValue={formCheck.testers.join("\n")}
                className={`${aInput} mt-1 py-2 font-normal`}
              />
            </label>
            <div>
              <ABtn variant="primary">Save form check access</ABtn>
            </div>
          </form>
        </Panel>
      </div>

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
