import type { Metadata } from "next";
import Link from "next/link";
import {
  REPORT_NUMBERS,
  REPORT_TEXTS,
  REPORT_TEXT_MAX,
  addDays,
  dayKey,
  dayLabel,
  isReportDay,
  reportTotals,
  timeLabel,
} from "@ck/core";
import { StatCard, Trend } from "@/components/admin/StatCard";
import { SubmitBtn } from "@/components/admin/SubmitBtn";
import {
  Flash,
  H1,
  Panel,
  aInput,
  btnCls,
  chipCls,
  tabBar,
  tabCls,
} from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { loadReminder, loadReports, loggedThatDay } from "@/lib/daily-report";
import { saveDailyReport, saveReportReminder } from "./actions";

export const metadata: Metadata = { title: "Daily report" };

const RANGES = [
  { days: 7, label: "Week" },
  { days: 14, label: "2 weeks" },
  { days: 30, label: "Month" },
];
const ERRORS: Record<string, string> = {
  day: "That day cannot be filled in. Pick today or a day in the last two months.",
  save: "The report was not saved. Please press Save again.",
  email: "Type a full email address for the reminder.",
};
const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** "Mon 21" */
const shortDay = (day: string) => `${dayLabel(day).slice(0, 3)} ${Number(day.slice(8))}`;

type Search = {
  day?: string;
  view?: string;
  r?: string;
  saved?: string;
  error?: string;
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const sp = await searchParams;
  const { db, roles } = await requireStaff(["owner", "admin", "coach"]);
  const today = dayKey(new Date());
  const review = sp.view === "review";
  return (
    <>
      <H1 sub="Two minutes at the end of the day: what was done, how much of it, and what needs attention.">
        Daily report
      </H1>
      {sp.saved === "report" ? <Flash>Report saved. Thank you.</Flash> : null}
      {sp.saved === "reminder" ? <Flash>Reminder saved.</Flash> : null}
      {sp.error && ERRORS[sp.error] ? <Flash bad>{ERRORS[sp.error]}</Flash> : null}
      <nav aria-label="Daily report" className={tabBar}>
        <Link
          href="/admin/reports"
          aria-current={review ? undefined : "page"}
          className={tabCls(!review)}
        >
          Fill in a day
        </Link>
        <Link
          href="/admin/reports?view=review"
          aria-current={review ? "page" : undefined}
          className={tabCls(review)}
        >
          Look back
        </Link>
      </nav>
      {review ? (
        <Review db={db} today={today} r={sp.r} />
      ) : (
        <Fill
          db={db}
          today={today}
          day={isReportDay(sp.day, today) ? sp.day : today}
          ops={roles.some((r) => OPS.includes(r))}
        />
      )}
    </>
  );
}

type Db = Awaited<ReturnType<typeof requireStaff>>["db"];

async function Fill({
  db,
  today,
  day,
  ops,
}: {
  db: Db;
  today: string;
  day: string;
  ops: boolean;
}) {
  const [week, logged, reminder] = await Promise.all([
    loadReports(db, addDays(day < addDays(today, -6) ? day : today, -6), today),
    loggedThatDay(db, day),
    ops ? loadReminder(db) : null,
  ]);
  const report = week.find((r) => r.day === day);
  const filled = new Set(week.map((r) => r.day));
  const start = { ...logged, sales: undefined, sessions: undefined };
  return (
    <>
      <nav aria-label="Day" className="flex flex-wrap gap-2">
        {Array.from({ length: 7 }, (_, i) => addDays(today, -i)).map((d) => (
          <Link
            key={d}
            href={`/admin/reports?day=${d}`}
            aria-current={d === day ? "page" : undefined}
            className={chipCls(d === day)}
          >
            {d === today ? "Today" : d === addDays(today, -1) ? "Yesterday" : shortDay(d)}
            {filled.has(d) ? " ✓" : ""}
            {filled.has(d) ? <span className="sr-only">(filled in)</span> : null}
          </Link>
        ))}
      </nav>
      <Panel title={dayLabel(day)} hot={!report}>
        {report ? (
          <p className="-mt-2 mb-3 text-sm text-muted">
            Saved{report.by ? ` by ${report.by}` : ""}
            {report.at ? ` at ${timeLabel(report.at)}` : ""}. Change anything and save
            again.
          </p>
        ) : logged.contacted || logged.consults ? (
          <p className="-mt-2 mb-3 text-sm text-muted">
            The first two numbers come from what was logged in Admin. Correct them if
            needed.
          </p>
        ) : null}
        <form key={day} action={saveDailyReport} className="grid gap-4">
          <input type="hidden" name="day" value={day} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {REPORT_NUMBERS.map((n) => (
              <label
                key={n.key}
                className="grid content-start gap-1 text-sm font-semibold text-brand"
              >
                {n.label}
                <input
                  name={n.key}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={999}
                  placeholder="0"
                  defaultValue={(report ?? start)[n.key] || (report ? 0 : "")}
                  className={aInput}
                />
                <span className="text-[13px] font-medium text-muted">{n.hint}</span>
              </label>
            ))}
          </div>
          {REPORT_TEXTS.map((t) => (
            <label key={t.key} className="grid gap-1 text-sm font-semibold text-brand">
              {t.label}
              <textarea
                name={t.key}
                rows={3}
                maxLength={REPORT_TEXT_MAX}
                placeholder={t.hint}
                defaultValue={report?.[t.key]}
                className={`${aInput} py-2`}
              />
            </label>
          ))}
          <div>
            <SubmitBtn variant="primary" busy="Saving...">
              Save report
            </SubmitBtn>
          </div>
        </form>
      </Panel>
      {reminder ? (
        <div id="reminder">
          <Panel title="Reminder email">
            <form action={saveReportReminder} className="flex flex-wrap items-end gap-3">
              <label className="grid min-w-[240px] flex-1 gap-1 text-sm font-semibold text-brand">
                Goes to
                <input
                  name="to"
                  type="email"
                  required
                  defaultValue={reminder.to}
                  className={aInput}
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-brand">
                Every day at
                <select name="hour" defaultValue={reminder.hour} className={aInput}>
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {hourName(h)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-h-10 items-center gap-2 text-sm font-semibold text-brand">
                <input
                  type="checkbox"
                  name="on"
                  defaultChecked={reminder.on}
                  className="size-5 accent-brand"
                />
                On
              </label>
              <SubmitBtn busy="Saving...">Save reminder</SubmitBtn>
            </form>
            <p className="mt-2 text-sm text-muted">
              Vancouver time. No email goes out on a day that is already filled in.
            </p>
          </Panel>
        </div>
      ) : null}
    </>
  );
}

async function Review({ db, today, r }: { db: Db; today: string; r?: string }) {
  const days = RANGES.find((x) => String(x.days) === r)?.days ?? 7;
  const all = await loadReports(db, addDays(today, 1 - days * 2), today);
  const now = reportTotals(all, today, days);
  const before = reportTotals(all, addDays(today, -days), days);
  const needs = now.list.filter((x) => x.needs);
  return (
    <>
      <nav aria-label="Period" className="flex flex-wrap gap-2">
        {RANGES.map((x) => (
          <Link
            key={x.days}
            href={`/admin/reports?view=review&r=${x.days}`}
            aria-current={x.days === days ? "page" : undefined}
            className={chipCls(x.days === days)}
          >
            {x.label}
          </Link>
        ))}
      </nav>
      <p className="text-[15px] text-muted">
        {dayLabel(now.from)} to {dayLabel(now.to)}: {now.filled} of {days} days filled in.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {REPORT_NUMBERS.map((n) => (
          <StatCard
            key={n.key}
            label={n.label}
            value={now[n.key]}
            note={
              <Trend
                diff={before.filled ? now[n.key] - before[n.key] : null}
                vs={`the ${days} days before`}
              />
            }
          />
        ))}
      </div>
      {needs.length ? (
        <Panel title="What needed attention" hot>
          <ul className="grid gap-3">
            {needs.map((x) => (
              <li key={x.day}>
                <b className="text-sm text-brand">{dayLabel(x.day)}</b>
                <p className="whitespace-pre-line [overflow-wrap:anywhere]">{x.needs}</p>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {now.list.length ? (
        now.list.map((x) => (
          <Panel
            key={x.day}
            title={dayLabel(x.day)}
            right={
              <Link href={`/admin/reports?day=${x.day}`} className={btnCls("ghost")}>
                Open
              </Link>
            }
          >
            <p className="text-sm font-semibold text-brand">
              {REPORT_NUMBERS.map((n) => `${n.label}: ${x[n.key]}`).join(" · ")}
            </p>
            {REPORT_TEXTS.filter((t) => x[t.key]).map((t) => (
              <div key={t.key} className="mt-3">
                <h3 className="text-sm font-semibold text-muted">{t.label}</h3>
                <p className="whitespace-pre-line [overflow-wrap:anywhere]">{x[t.key]}</p>
              </div>
            ))}
          </Panel>
        ))
      ) : (
        <Panel>No reports in these days yet.</Panel>
      )}
    </>
  );
}
