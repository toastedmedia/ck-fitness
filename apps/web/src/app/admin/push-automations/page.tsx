import type { Metadata } from "next";
import Link from "next/link";
import { PUSH_RULE_INFO, PUSH_RULE_KEYS } from "@ck/core";
import { ABtn, Flash, H1, Panel, Table, Tile, aInput, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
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
  const { data: statusRows, error: statusError } = await db
    .from("member_app_status")
    .select("user_id,push_state,health_state,push_asks,updated_at");
  const status = (statusRows ?? []) as {
    user_id: string;
    push_state: string | null;
    health_state: string | null;
    push_asks: number;
    updated_at: string;
  }[];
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

  return (
    <>
      <H1>Automatic pushes</H1>
      <p className="text-sm text-muted">
        Reminders the app sends on its own, at each member&apos;s own local time. Each one
        goes to her phone (if she allowed notifications) and into her notification list in
        the app. Members can switch groups off in Profile → Notifications. Want to send
        one push to everyone right now? Use{" "}
        <Link href="/admin/notifications" className="font-bold text-brand underline">
          Push notifications
        </Link>
        .
      </p>
      {sp.saved ? <Flash>Saved. Changes apply from the next hourly run.</Flash> : null}
      {sp.test ? (
        <Flash bad={sp.phones === "0"}>
          {sp.phones === "0"
            ? "Preview not delivered: your account has no phone with notifications on. Sign in to the iPhone app with this account and allow notifications, then try again."
            : "Preview sent to your phone only."}
        </Flash>
      ) : null}

      <Panel title="Who has turned things on (reported by the iPhone app)">
        {statusError ? (
          <p className="text-sm text-muted">
            Waiting for database update 0043 (paste{" "}
            <code>supabase/migrations/20261202000043_app_status.sql</code> in the Supabase
            SQL Editor). Until then the popups still work; this summary stays empty.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile
                value={status.length}
                label="Members seen in the app since this started"
              />
              <Tile
                value={count((r) => r.push_state === "on")}
                label="Notifications on"
              />
              <Tile
                value={blocked.length}
                label="Notifications blocked (asked again every few days)"
              />
              <Tile
                value={count((r) => r.health_state === "on")}
                label="Apple Health connected"
              />
            </div>
            {blocked.length ? (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-bold text-brand">
                  Members with notifications blocked ({blocked.length}): a quick call or
                  WhatsApp helps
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
                          {[n.first_name, n.last_name].filter(Boolean).join(" ") ||
                            "Member"}
                        </Link>
                      </td>
                      <td className={td}>{n.phone ?? "-"}</td>
                      <td className={td}>
                        {blocked.find((b) => b.user_id === n.user_id)?.push_asks ?? 0}{" "}
                        times
                      </td>
                    </tr>
                  ))}
                </Table>
              </details>
            ) : null}
          </>
        )}
      </Panel>

      <form action={savePushAutomations} className="flex flex-col gap-4">
        <Panel title="Asking members to turn things on">
          <p className="mb-3 text-sm text-muted">
            Apple shows its own &quot;Allow notifications?&quot; only once. After
            &quot;Don&apos;t Allow&quot;, the app shows our own friendly popup that opens
            Settings. The same popup asks to connect Apple Health (app 1.0.2 and later).
            Never both in one visit, always with &quot;Not now&quot;.
          </p>
          <div className="grid max-w-xl gap-3 sm:grid-cols-3">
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
          <div className="flex flex-col gap-4">
            {PUSH_RULE_KEYS.map((key) => {
              const r = settings.rules[key];
              const info = PUSH_RULE_INFO[key];
              return (
                <fieldset key={key} className="rounded-card border border-line p-4">
                  <legend className="px-1 text-sm font-bold text-brand">
                    {info.label}
                  </legend>
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      name={`${key}.on`}
                      defaultChecked={r.on}
                      className="size-4 accent-brand"
                    />
                    On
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
                          className={`${aInput} w-36`}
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
                    <label className="text-xs font-bold text-brand">
                      Opens this page (starts with /)
                      <input
                        name={`${key}.link`}
                        defaultValue={r.link}
                        maxLength={200}
                        className={aInput}
                      />
                    </label>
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
        <div>
          <ABtn variant="primary">Save automatic pushes</ABtn>
        </div>
      </form>
    </>
  );
}
