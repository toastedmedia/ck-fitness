import type { Metadata } from "next";
import Link from "next/link";
import { PUSH_RULE_INFO, PUSH_RULE_KEYS } from "@ck/core";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { ABtn, Flash, H1, Panel, Status, Table, aInput, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { loadAllAppStatus } from "@/lib/app-status";
import { loadPushSettings } from "@/lib/push-settings";
import { savePushAutomations, testPushAutomation } from "../actions";

export const metadata: Metadata = { title: "Automatic pushes" };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hourLabel = (h: number) =>
  `${h === 0 ? 12 : h > 12 ? h - 12 : h}:00 ${h < 12 ? "a.m." : "p.m."}`;

/**
 * Admin -> Messages -> Automatic pushes: the reminders the app sends on its own (each member's own
 * time zone), their wording and timing, and how often members are asked again to turn on
 * notifications and connect Apple Health.
 */
export default async function PushAutomations({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; test?: string; phones?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const settings = await loadPushSettings();
  const status = await loadAllAppStatus();
  const count = (f: (r: (typeof status)[number]) => boolean) => status.filter(f).length;
  const blocked = status.filter((r) => r.push_state === "blocked");
  const { data: names } = blocked.length
    ? await db
        .from("profiles")
        .select("user_id,first_name,last_name,phone")
        .in(
          "user_id",
          blocked.slice(0, 100).map((b) => b.user_id),
        )
    : { data: [] };

  const onCount = PUSH_RULE_KEYS.filter((k) => settings.rules[k].on).length;
  const pct = (n: number) =>
    status.length ? `${Math.round((n / status.length) * 100)}% of app members` : "–";
  const pushOn = count((r) => r.push_state === "on");
  const healthOn = count((r) => r.health_state === "on");

  return (
    <>
      <H1
        sub="Reminders the app sends on its own at each member's local time, and how often it asks her again to turn on notifications and Apple Health."
        right={
          <Link
            href="/admin/notifications"
            className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] bg-white px-4 text-sm font-semibold text-brand hover:border-brand/40"
          >
            Send one push now
          </Link>
        }
      >
        Automatic pushes
      </H1>
      {sp.saved ? <Flash>Saved. Changes apply from the next hourly run.</Flash> : null}
      {sp.test ? (
        <Flash bad={sp.phones === "0"}>
          {sp.phones === "0"
            ? "Preview not delivered: your account has no phone with notifications on. Sign in to the iPhone app with this account and allow notifications, then try again."
            : "Preview sent to your phone only."}
        </Flash>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          icon={STAT_ICONS.users}
          color="#141B36"
          label="Members seen in the app"
          value={status.length}
          note={<span className="text-muted">reported by the iPhone app</span>}
        />
        <StatCard
          icon={STAT_ICONS.bolt}
          color="#2F8A4E"
          label="Notifications on"
          value={pushOn}
          note={<span className="text-muted">{pct(pushOn)}</span>}
        />
        <StatCard
          icon={STAT_ICONS.stop}
          color="#D9578A"
          label="Notifications blocked"
          value={blocked.length}
          note={<span className="text-muted">asked again every few days</span>}
        />
        <StatCard
          icon={STAT_ICONS.user}
          color="#2E7FC0"
          label="Apple Health connected"
          value={healthOn}
          note={<span className="text-muted">{pct(healthOn)}</span>}
        />
        <StatCard
          icon={STAT_ICONS.clock}
          color="#C79A3B"
          label="Automatic pushes on"
          value={`${onCount} of ${PUSH_RULE_KEYS.length}`}
          note={
            <span className="text-muted">at most {settings.maxPerDay} a day each</span>
          }
        />
      </div>
      <p className="rounded-xl bg-page p-3 text-xs text-muted">
        Each reminder goes to her phone (if she allowed notifications) and into her
        notification list in the app. Members can switch groups off in Profile →
        Notifications.
      </p>

      {blocked.length ? (
        <Panel title="Members with notifications blocked">
          <details>
            <summary className="cursor-pointer text-sm font-bold text-brand">
              Show the {blocked.length} member{blocked.length === 1 ? "" : "s"}: a quick
              call or WhatsApp helps
            </summary>
            <Table head={["Name", "Phone", "Asked"]}>
              {(
                (names ?? []) as {
                  user_id: string;
                  first_name: string | null;
                  last_name: string | null;
                  phone: string | null;
                }[]
              ).map((n) => (
                <tr key={n.user_id}>
                  <td className={td}>
                    <Link href={`/admin/users/${n.user_id}`} className="underline">
                      {[n.first_name, n.last_name].filter(Boolean).join(" ") || "Member"}
                    </Link>
                  </td>
                  <td className={td}>{n.phone ?? "-"}</td>
                  <td className={td}>
                    {blocked.find((b) => b.user_id === n.user_id)?.push_asks ?? 0} times
                  </td>
                </tr>
              ))}
            </Table>
          </details>
        </Panel>
      ) : null}

      <form action={savePushAutomations} className="flex flex-col gap-4">
        <Panel title="Asking members to turn things on">
          <p className="mb-3 text-sm text-muted">
            Apple shows its own &quot;Allow notifications?&quot; only once. After
            &quot;Don&apos;t Allow&quot;, the app shows our own friendly popup that opens
            Settings. The same popup asks to connect Apple Health (app 1.0.2 and later).
            Never both in one visit, always with &quot;Not now&quot;.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-bold text-brand">
              Ask again every (days)
              <input
                name="reaskDays"
                type="number"
                min={1}
                max={30}
                defaultValue={settings.reaskDays}
                className={aInput}
              />
            </label>
            <label className="text-xs font-bold text-brand">
              Stop after (popups, 0 = never stop)
              <input
                name="reaskMax"
                type="number"
                min={0}
                max={100}
                defaultValue={settings.reaskMax}
                className={aInput}
              />
            </label>
            <label className="text-xs font-bold text-brand">
              Most automatic pushes per member per day
              <input
                name="maxPerDay"
                type="number"
                min={1}
                max={10}
                defaultValue={settings.maxPerDay}
                className={aInput}
              />
            </label>
          </div>
        </Panel>

        <Panel title="The automatic pushes">
          <p className="mb-3 text-xs text-muted">
            You can use <code>{"{{first_name}}"}</code> in any text. The morning push can
            also use <code>{"{{training}}"}</code> and <code>{"{{next_lesson}}"}</code>{" "}
            (her current training and next lesson), and its link{" "}
            <code>{"{{next_link}}"}</code> opens that lesson. Keep titles short: about 40
            characters show on the lock screen.
          </p>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {PUSH_RULE_KEYS.map((key) => {
              const r = settings.rules[key];
              const info = PUSH_RULE_INFO[key];
              return (
                <fieldset
                  key={key}
                  className={`rounded-2xl p-4 ring-1 ${r.on ? "bg-white ring-[#dfe3ec]" : "bg-page ring-[#eef0f5]"}`}
                >
                  <legend className="sr-only">{info.label}</legend>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base text-brand">{info.label}</h3>
                    <Status tone={r.on ? "ok" : "mute"}>{r.on ? "On" : "Off"}</Status>
                  </div>
                  <label className="mt-2 inline-flex items-center gap-2 rounded-full bg-page px-3 py-1.5 text-sm font-semibold">
                    <input
                      type="checkbox"
                      name={`${key}.on`}
                      defaultChecked={r.on}
                      className="size-4 accent-brand"
                    />
                    Send this push
                  </label>
                  <p className="mt-1 text-xs text-muted">
                    {info.when}. {info.skip}
                    {info.pref !== "always"
                      ? ` Members can switch it off in Profile → ${info.pref}.`
                      : ""}
                  </p>
                  {info.fixedTime ? (
                    <input type="hidden" name={`${key}.hour`} value={r.hour} />
                  ) : (
                    <div className="mt-2 flex flex-wrap items-end gap-3">
                      <label className="text-xs font-bold text-brand">
                        Time (her local time)
                        <select
                          name={`${key}.hour`}
                          defaultValue={r.hour}
                          className={`${aInput} !w-36`}
                        >
                          {Array.from({ length: 24 }, (_, h) => (
                            <option key={h} value={h}>
                              {hourLabel(h)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <fieldset className="flex flex-wrap gap-2 text-xs">
                        <legend className="mb-1 font-bold text-brand">Days</legend>
                        {DAYS.map((d, i) => (
                          <label key={d} className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              name={`${key}.days`}
                              value={i}
                              defaultChecked={r.days.includes(i)}
                              className="size-4 accent-brand"
                            />
                            {d}
                          </label>
                        ))}
                      </fieldset>
                    </div>
                  )}
                  {info.fixedTime
                    ? r.days.map((d) => (
                        <input key={d} type="hidden" name={`${key}.days`} value={d} />
                      ))
                    : null}
                  <div className="mt-2 grid gap-2">
                    <label className="text-xs font-bold text-brand">
                      Title
                      <input
                        name={`${key}.title`}
                        defaultValue={r.title}
                        maxLength={80}
                        className={aInput}
                      />
                    </label>
                    <label className="text-xs font-bold text-brand">
                      Message
                      <textarea
                        name={`${key}.body`}
                        defaultValue={r.body}
                        maxLength={240}
                        rows={2}
                        className={`${aInput} py-2`}
                      />
                    </label>
                    {r.bodyNoTraining !== undefined ? (
                      <label className="text-xs font-bold text-brand">
                        Message when she has not started a training yet
                        <textarea
                          name={`${key}.bodyNoTraining`}
                          defaultValue={r.bodyNoTraining}
                          maxLength={240}
                          rows={2}
                          className={`${aInput} py-2`}
                        />
                      </label>
                    ) : null}
                    <details>
                      <summary className="cursor-pointer text-xs font-bold text-muted">
                        Page it opens: {r.link || "notifications list"}
                      </summary>
                      <label className="mt-2 block text-xs font-bold text-brand">
                        Opens this page (starts with /)
                        <input
                          name={`${key}.link`}
                          defaultValue={r.link}
                          maxLength={200}
                          className={aInput}
                        />
                      </label>
                    </details>
                  </div>
                  <div className="mt-2">
                    <ABtn formAction={testPushAutomation.bind(null, key)}>
                      Send the saved version to my phone
                    </ABtn>
                  </div>
                </fieldset>
              );
            })}
          </div>
        </Panel>
        <div className="admin-save sticky bottom-[72px] z-10 flex flex-wrap items-center gap-3 rounded-[14px] border border-[#e3e5ee] bg-white/95 p-3 pr-20 md:bottom-3 md:pr-44 backdrop-blur">
          <ABtn variant="primary">Save automatic pushes</ABtn>
          <span className="text-xs text-muted">
            Saves every card on this page. Changes apply from the next hourly run.
          </span>
        </div>
      </form>
    </>
  );
}
