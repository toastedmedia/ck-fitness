import type { Metadata } from "next";
import { dayKey, readFollowups } from "@ck/core";
import { ABtn, Flash, H1, Panel, Tile, aInput } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { autoDraftOn, loadInbox, loadStyle } from "@/lib/assistant/inbox";
import { waitingCount } from "@/lib/assistant/learning";
import { loadNotes } from "@/lib/assistant/notes";
import { listScheduledPushes, readSummary } from "@/lib/assistant/scheduled";
import { loadAssistantSettings, ownersAndAdmins } from "@/lib/assistant/settings";
import {
  addAssistantNote,
  forgetStyle,
  removeAssistantNote,
  saveAssistantAlerts,
  saveAssistantDrafting,
  saveAssistantSummary,
} from "./actions";
import { AssistantTabs } from "./Tabs";

export const metadata: Metadata = { title: "Assistant settings" };

const lab = "text-xs font-bold text-brand";
const hint = "mb-3 text-xs text-muted";
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) =>
  `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`;
const SAVED: Record<string, string> = {
  alerts: "Alert settings saved.",
  drafting: "Ready-made replies and follow-ups saved.",
  summary: "Morning summary and Monday plan saved.",
  note: "Notes updated.",
  style: "Learned edits updated.",
};

function HourSelect({ name, value }: { name: string; value: number }) {
  return (
    <select name={name} defaultValue={value} className={aInput}>
      {HOURS.map((h) => (
        <option key={h} value={h}>
          {hourLabel(h)}
        </option>
      ))}
    </select>
  );
}

export default async function AssistantSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const [s, people, auto, summary, notes, style, inbox, pushes, follow, waiting] =
    await Promise.all([
      loadAssistantSettings(db),
      ownersAndAdmins(db),
      autoDraftOn(db),
      readSummary(db),
      loadNotes(db),
      loadStyle(db),
      loadInbox(db),
      listScheduledPushes(db),
      db
        .from("app_settings")
        .select("value")
        .eq("key", "assistant_followups")
        .maybeSingle(),
      waitingCount(db),
    ]);
  const today = dayKey(new Date(), "America/Vancouver");
  const followToday = readFollowups(
    (follow.data as { value: unknown } | null)?.value,
    today,
  ).count;
  const ready = inbox.filter((i) => i.state === "pending").length;
  const everyone = s.alert_to.length === 0;

  return (
    <>
      <H1 sub="How it drafts, alerts and remembers. Owners and admins can have it look people up and prepare messages; the rest of the team can ask it how things work.">
        Assistant
      </H1>
      <AssistantTabs on="settings" waiting={waiting} />
      {sp.saved && SAVED[sp.saved] ? <Flash>{SAVED[sp.saved]}</Flash> : null}
      {sp.error === "note" ? <Flash bad>Type the note first.</Flash> : null}
      {sp.error === "notes_full" ? (
        <Flash bad>40 notes is the most it keeps. Remove one first.</Flash>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile value={ready} label="Replies waiting in Ready for you" />
        <Tile
          value={`${followToday} / ${s.followups_per_day}`}
          label="Follow-ups drafted today"
        />
        <Tile value={notes.length} label="Notes it remembers" />
        <Tile value={pushes.length} label="Pushes scheduled" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Alerts on your phone">
          <p className={hint}>
            When a reply or follow-up is ready, these people get a notification (bell and
            push). Members never get these.
          </p>
          <form action={saveAssistantAlerts} className="grid gap-4">
            <fieldset className="grid gap-1">
              <legend className={lab}>How</legend>
              {(
                [
                  ["each", "One alert for each reply"],
                  ["combined", 'One combined alert each time ("3 replies are ready")'],
                  ["off", "No alerts (I will open the Assistant myself)"],
                ] as const
              ).map(([v, l]) => (
                <label key={v} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="alerts"
                    value={v}
                    defaultChecked={s.alerts === v}
                  />
                  {l}
                </label>
              ))}
            </fieldset>
            <fieldset className="grid gap-1">
              <legend className={lab}>Who</legend>
              <p className="text-xs text-muted">
                Tick nobody for every owner and admin. Someone who stops being an owner or
                admin stops getting them.
              </p>
              {people.map((p) => (
                <label key={p.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="alert_to"
                    value={p.id}
                    defaultChecked={!everyone && s.alert_to.includes(p.id)}
                  />
                  {p.name}
                  {p.email ? <span className="text-xs text-muted">{p.email}</span> : null}
                </label>
              ))}
              <p className="text-xs text-muted">
                Now: {everyone ? "every owner and admin" : `${s.alert_to.length} chosen`}.
              </p>
            </fieldset>
            <div className="grid gap-1">
              <span className={lab}>Quiet hours (Vancouver time)</span>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                From <HourSelect name="quiet_start" value={s.quiet_start} /> to{" "}
                <HourSelect name="quiet_end" value={s.quiet_end} />
              </div>
              <p className="text-xs text-muted">
                No alerts in these hours; what came in arrives as one alert after. Same
                time twice = no quiet hours.
              </p>
            </div>
            <div>
              <ABtn variant="primary">Save alerts</ABtn>
            </div>
          </form>
        </Panel>

        <Panel title="Ready-made replies and follow-ups">
          <p className={hint}>
            Replies to new enquiries and help requests are drafted within about 5 minutes.
            Follow-ups are drafted from 10 AM. Nothing is sent until someone taps Send.
          </p>
          <form action={saveAssistantDrafting} className="grid gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="auto" defaultChecked={auto} /> Draft replies
              and follow-ups on its own
            </label>
            <fieldset className="grid gap-1 pl-6">
              <legend className={lab}>Follow-ups to draft</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="followup_consult"
                  defaultChecked={s.followup_consult}
                />
                Thank-you after a consultation marked Done
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="followup_lead"
                  defaultChecked={s.followup_lead}
                />
                One nudge to leads at Contacted who went quiet (3 to 21 days)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="followup_quiet"
                  defaultChecked={s.followup_quiet}
                />
                Coach check-in to members who have not trained for 7+ days
              </label>
            </fieldset>
            <label className="grid max-w-56 gap-1">
              <span className={lab}>Most follow-ups a day</span>
              <input
                type="number"
                name="followups_per_day"
                min={0}
                max={20}
                defaultValue={s.followups_per_day}
                className={aInput}
              />
            </label>
            <div>
              <ABtn variant="primary">Save</ABtn>
            </div>
          </form>
        </Panel>

        <Panel title="Morning summary and Monday plan">
          <p className={hint}>
            Sign-ups, enquiries, help requests, today&apos;s consultations, failed
            payments, quiet members and what is scheduled, emailed to every owner and
            admin once a day.
          </p>
          <form action={saveAssistantSummary} className="grid gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="on" defaultChecked={summary.on} /> Send the
              morning summary
            </label>
            <label className="flex flex-wrap items-center gap-2 text-sm">
              At about <HourSelect name="hour" value={summary.hour} /> Vancouver time
            </label>
            <p className="mt-2 text-sm font-bold text-brand">The Monday plan</p>
            <p className="-mt-2 text-xs text-muted">
              Every Monday: last week in numbers and up to 7 things to do this week (leads
              to follow up, enquiries to answer, quiet members, consultations). Emailed to
              owners and admins, with a phone alert; tap an item in the Assistant and it
              prepares it.
            </p>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="weekly_plan" defaultChecked={s.weekly_plan} />{" "}
              Make the Monday plan
            </label>
            <label className="flex flex-wrap items-center gap-2 text-sm">
              On Mondays at about <HourSelect name="weekly_hour" value={s.weekly_hour} />{" "}
              Vancouver time
            </label>
            <div>
              <ABtn variant="primary">Save</ABtn>
            </div>
          </form>
        </Panel>

        <Panel title="What it remembers" className="lg:row-span-2">
          <div id="notes" />
          <p className={hint}>
            Business facts used in every chat and every draft (holiday hours, start dates,
            things never to say). You can also tell it in the chat: &quot;remember
            ...&quot;.
          </p>
          {notes.length ? (
            <ul className="mb-3 grid gap-2">
              {notes.map((n) => (
                <li
                  key={n.id}
                  className="flex items-start justify-between gap-3 rounded-xl bg-[#f7f8fb] p-3 text-sm"
                >
                  <span>
                    {n.text}
                    <span className="block text-xs text-muted">{n.at.slice(0, 10)}</span>
                  </span>
                  <form action={removeAssistantNote.bind(null, n.id)}>
                    <ABtn>Remove</ABtn>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-3 text-sm text-muted">No notes yet.</p>
          )}
          <form action={addAssistantNote} className="flex flex-wrap gap-2">
            <input
              name="text"
              maxLength={500}
              placeholder="e.g. The studio is closed Dec 25 to Jan 1"
              className={`${aInput} min-w-0 flex-1`}
              aria-label="New note"
            />
            <ABtn variant="primary">Add note</ABtn>
          </form>

          <div id="style" className="mt-6 border-t border-[#eef0f5] pt-4">
            <h3 className="font-display text-sm text-brand">Learned from your edits</h3>
            <p className={hint}>
              When you change a draft before sending, it keeps the before and after (the
              last 8) and writes later drafts the same way. Remove any that taught the
              wrong thing.
            </p>
            {style.length ? (
              <>
                <ul className="grid gap-2">
                  {style.map((e, i) => (
                    <li
                      key={`${e.at}-${i}`}
                      className="rounded-xl bg-[#f7f8fb] p-3 text-sm"
                    >
                      <details>
                        <summary className="cursor-pointer font-semibold text-brand">
                          {e.at.slice(0, 10)} · {e.kind}: {e.after.slice(0, 70)}
                          {e.after.length > 70 ? "..." : ""}
                        </summary>
                        <p className="mt-2 text-xs font-bold text-muted">Its draft</p>
                        <p className="whitespace-pre-wrap">{e.before}</p>
                        <p className="mt-2 text-xs font-bold text-muted">What you sent</p>
                        <p className="whitespace-pre-wrap">{e.after}</p>
                      </details>
                      <form action={forgetStyle.bind(null, i)} className="mt-2">
                        <ABtn>Forget this one</ABtn>
                      </form>
                    </li>
                  ))}
                </ul>
                <form action={forgetStyle.bind(null, -1)} className="mt-3">
                  <ABtn variant="danger">Forget all learned edits</ABtn>
                </form>
              </>
            ) : (
              <p className="text-sm text-muted">Nothing yet.</p>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}
