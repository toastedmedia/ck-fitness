import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/components/app/ui";
import { coachGate } from "@/lib/coach/access";
import { forgetMemory, stopCheckIn } from "../actions";

export const metadata: Metadata = { title: "What Coach remembers" };

export default async function CoachMemoryPage() {
  const { access, supabase, user, tz } = await coachGate();
  if (access !== "open") notFound();
  const { data } = await supabase
    .from("coach_memories")
    .select("id,fact")
    .eq("user_id", user.id)
    .order("created_at");
  const facts = (data ?? []) as { id: string; fact: string }[];
  const { data: ci } = await supabase
    .from("coach_checkins")
    .select("id,channel,local_time,repeat,weekday,next_at,message")
    .eq("user_id", user.id)
    .eq("active", true)
    .order("created_at");
  const checkins = (ci ?? []) as {
    id: string;
    channel: string;
    local_time: string;
    repeat: string;
    weekday: number | null;
    next_at: string | null;
    message: string;
  }[];
  const DAYS = [
    "Mondays",
    "Tuesdays",
    "Wednesdays",
    "Thursdays",
    "Fridays",
    "Saturdays",
    "Sundays",
  ];
  const when = (c: (typeof checkins)[number]) =>
    c.repeat === "daily"
      ? `Every day at ${c.local_time}`
      : c.repeat === "weekdays"
        ? `Weekdays at ${c.local_time}`
        : c.repeat === "weekly"
          ? `${DAYS[c.weekday ?? 0]} at ${c.local_time}`
          : c.next_at
            ? new Intl.DateTimeFormat("en-CA", {
                timeZone: tz,
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              }).format(new Date(c.next_at))
            : "Once";
  return (
    <>
      <h1 className="sr-only">What Coach remembers</h1>
      <Card>
        <p className="text-sm font-semibold text-brand">Check-ins Coach sends you</p>
        {checkins.length ? (
          <ul className="mt-2 flex flex-col gap-2">
            {checkins.map((c) => (
              <li key={c.id} className="flex items-start gap-3 border-t border-line pt-2">
                <div className="min-w-0 flex-1 text-sm">
                  <b className="block">
                    {when(c)} ·{" "}
                    {c.channel === "both"
                      ? "notification and email"
                      : c.channel === "push"
                        ? "notification"
                        : "email"}
                  </b>
                  <span className="text-muted">{c.message}</span>
                </div>
                <form action={stopCheckIn}>
                  <input type="hidden" name="id" value={c.id} />
                  <button
                    type="submit"
                    className="min-h-9 rounded-xl border-2 border-line px-3 text-xs font-bold text-danger"
                  >
                    Stop
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">
            None yet. Ask Coach to check in with you, for example &quot;email me at 8 am
            on my training days&quot;.
          </p>
        )}
      </Card>
      <Card>
        <p className="text-sm">
          Coach saves things you tell it that help it coach you (an injury, foods you
          like, your schedule). It also knows your sign-up answers and progress. Delete
          anything you don&apos;t want it to remember.
        </p>
      </Card>
      {facts.length ? (
        <>
          <ul className="flex flex-col gap-2">
            {facts.map((f) => (
              <li key={f.id}>
                <Card className="flex items-center gap-3">
                  <p className="min-w-0 flex-1 text-sm">{f.fact}</p>
                  <form action={forgetMemory}>
                    <input type="hidden" name="id" value={f.id} />
                    <button
                      type="submit"
                      className="min-h-9 rounded-xl border-2 border-line px-3 text-xs font-bold text-danger"
                      aria-label={`Forget: ${f.fact}`}
                    >
                      Forget
                    </button>
                  </form>
                </Card>
              </li>
            ))}
          </ul>
          <form action={forgetMemory}>
            <input type="hidden" name="id" value="all" />
            <button type="submit" className="text-xs font-bold text-danger underline">
              Forget everything
            </button>
          </form>
        </>
      ) : (
        <Card>
          <p className="text-sm text-muted">Nothing saved yet.</p>
        </Card>
      )}
    </>
  );
}
