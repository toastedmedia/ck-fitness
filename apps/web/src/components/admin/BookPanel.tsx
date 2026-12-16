"use client";
import { useMemo, useState } from "react";
import { dayLabel } from "@ck/core";
import { staffBook } from "@/app/admin/calendar/actions";
import { aInput } from "@/components/admin/ui";

export interface BookDay {
  day: string;
  free: { time: string; label: string }[];
  booked: { label: string; name: string }[];
  blocked: { label: string; reason: string }[];
}

const short = (day: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(`${day}T12:00:00Z`));

const t12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/**
 * Book a consultation for one lead without leaving the lead: pick a day (4 weeks shown, with free times,
 * what is already booked and blocked time), tap a free time or type any time, confirm.
 */
export function BookPanel({
  contactId,
  back,
  firstName,
  needEmail,
  defaultGoal,
  days,
}: {
  contactId: string;
  back: string;
  firstName: string;
  needEmail: boolean;
  defaultGoal: string;
  days: BookDay[];
}) {
  const firstFree = days.find((d) => d.free.length)?.day ?? days[0]?.day ?? "";
  const [day, setDay] = useState(firstFree);
  const [time, setTime] = useState("");
  const [custom, setCustom] = useState(false);
  const sel = useMemo(() => days.find((d) => d.day === day), [days, day]);
  const input = aInput;

  return (
    <form action={staffBook} className="grid min-w-0 gap-3 [&>*]:min-w-0">
      <input type="hidden" name="contact_id" value={contactId} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="day" value={day} />
      {custom ? null : <input type="hidden" name="time" value={time} />}

      <div>
        <p className="mb-1.5 text-xs font-bold text-brand">Day</p>
        <div
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
          role="listbox"
          aria-label="Choose a day"
        >
          {days.map((d) => (
            <button
              key={d.day}
              type="button"
              role="option"
              aria-selected={d.day === day}
              onClick={() => {
                setDay(d.day);
                setTime("");
              }}
              className={`min-w-[4.75rem] shrink-0 rounded-xl border-2 px-2 py-1.5 text-left text-xs ${d.day === day ? "border-brand bg-brand text-on-brand" : "border-line bg-surface text-brand"}`}
            >
              <b className="block">{short(d.day)}</b>
              <span className={d.day === day ? "opacity-90" : "text-muted"}>
                {d.free.length ? `${d.free.length} free` : "No hours"}
                {d.booked.length ? ` · ${d.booked.length} booked` : ""}
              </span>
            </button>
          ))}
        </div>
      </div>

      {sel ? (
        <div className="grid gap-2 rounded-xl border border-[#dfe3ec] p-3">
          <p className="text-sm font-bold text-brand">{dayLabel(sel.day)}</p>
          {sel.booked.length || sel.blocked.length ? (
            <ul className="grid gap-1 text-xs">
              {sel.booked.map((b, i) => (
                <li key={`b${i}`} className="flex gap-2">
                  <span className="w-16 shrink-0 font-bold text-brand">{b.label}</span>
                  <span className="text-muted">Booked: {b.name}</span>
                </li>
              ))}
              {sel.blocked.map((b, i) => (
                <li key={`k${i}`} className="flex gap-2">
                  <span className="shrink-0 font-bold text-danger">{b.label}</span>
                  <span className="text-muted">{b.reason}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">Nothing booked yet this day.</p>
          )}
          {sel.free.length ? (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Free times">
              {sel.free.map((f) => (
                <button
                  key={f.time}
                  type="button"
                  aria-pressed={!custom && time === f.time}
                  onClick={() => {
                    setCustom(false);
                    setTime(f.time);
                  }}
                  className={`min-h-10 rounded-[10px] border-2 px-3 text-sm font-semibold ${!custom && time === f.time ? "border-brand bg-brand text-on-brand" : "border-line text-brand"}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted">
              No open consultation hours this day. Use &quot;Another time&quot; to book
              anyway.
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setCustom((v) => !v);
              setTime("");
            }}
            className="justify-self-start text-xs font-bold text-brand underline"
          >
            {custom ? "Pick from the free times" : "Another time"}
          </button>
          {custom ? (
            <label className="text-xs font-bold text-brand">
              Time (Pacific)
              <input
                type="time"
                name="time"
                required
                step={300}
                className={`${input} mt-1 max-w-[10rem]`}
              />
            </label>
          ) : null}
        </div>
      ) : null}

      {needEmail ? (
        <label className="text-xs font-bold text-brand">
          Their email (needed for the booking)
          <input
            type="email"
            name="email"
            required
            maxLength={200}
            className={`${input} mt-1`}
          />
        </label>
      ) : null}
      <label className="text-xs font-bold text-brand">
        Goal (optional)
        <input
          name="goal"
          defaultValue={defaultGoal}
          maxLength={1000}
          className={`${input} mt-1`}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="email_her"
          defaultChecked
          className="size-5 accent-brand"
        />
        Email {firstName} the confirmation and reminders
      </label>
      <button
        disabled={!custom && !time}
        className="min-h-11 rounded-[10px] bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
      >
        {custom
          ? `Book ${short(day)}`
          : time
            ? `Book ${short(day)} at ${t12(time)}`
            : "Pick a time to book"}
      </button>
    </form>
  );
}
