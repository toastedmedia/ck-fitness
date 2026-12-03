import { notFound } from "next/navigation";
import { buildWeek, type ActionStatus } from "@ck/core";
import { PillNav } from "@/components/app/PillNav";
import { AskCoachBar } from "@/components/coach/AskCoachBar";
import { BmiCard } from "@/components/progress/BmiCard";
import { CommitmentEditor } from "@/components/week/CommitmentEditor";
import { MilestoneBadges } from "@/components/week/Milestones";
import { WeekStrip } from "@/components/week/WeekStrip";

export const dynamic = "force-dynamic";

/**
 * Development-only screens with sample data, used to film the how-to videos
 * (marketing/help-videos/capture.mjs). 404 in production.
 */
export default async function DevHow({
  searchParams,
}: {
  searchParams: Promise<{ screen?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && !process.env.CK_DEV_PREVIEW) notFound();
  const { screen = "plan" } = await searchParams;
  const today = "2026-12-02";
  const actions: { id: string; scheduled_for: string; status: ActionStatus }[] = [
    { id: "a", scheduled_for: "2026-11-30", status: "completed" },
    { id: "b", scheduled_for: "2026-12-01", status: "planned" },
    { id: "c", scheduled_for: "2026-12-02", status: "planned" },
    { id: "d", scheduled_for: "2026-12-04", status: "planned" },
  ];
  const week = buildWeek("2026-11-30", today, actions);
  const title =
    screen === "plan" || screen === "missed"
      ? "My Week"
      : screen === "bmi"
        ? "Progress"
        : "";
  return (
    <div data-design="v2" className="min-h-dvh bg-page pb-40">
      <PillNav />
      <main className="mx-auto flex max-w-xl flex-col gap-3 px-4 pt-6">
        {screen === "coach" ? (
          <div className="flex items-center justify-between pb-1">
            <div>
              <p className="text-[12px] text-muted">Wednesday, December 2</p>
              <p className="font-display text-2xl text-brand">Good morning, Simran</p>
            </div>
            <span className="grid size-11 place-items-center rounded-full bg-brand text-white">
              S
            </span>
          </div>
        ) : (
          <p className="font-display pb-1 text-2xl text-brand">{title}</p>
        )}
        {screen === "plan" ? (
          <>
            <WeekStrip
              week={week}
              completed={1}
              target={3}
              consistency={33}
              streak={4}
              todayHref="#"
              showLink={false}
            />
            <CommitmentEditor days={[0, 2, 4]} target={3} time="07:00" />
          </>
        ) : null}
        {screen === "missed" ? (
          <>
            <WeekStrip
              week={week}
              completed={1}
              target={3}
              consistency={33}
              streak={4}
              todayHref="#"
              showLink={false}
            />
            <section
              id="missed"
              className="rounded-card border border-[#ecdca4] bg-[#fbf5e1] p-4"
            >
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
                One missed day does not end the week
              </p>
              <p className="mt-1 text-sm font-bold text-brand">
                Tue slipped by. Want to move it?
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="min-h-11 rounded-button bg-brand px-4 text-xs font-bold text-white">
                  Reschedule
                </button>
                <button className="min-h-11 rounded-button border-2 border-line px-4 text-xs font-bold text-brand">
                  Rest
                </button>
                <button className="min-h-11 rounded-button border-2 border-line px-4 text-xs font-bold text-brand">
                  Skip
                </button>
              </div>
            </section>
            <MilestoneBadges earned={["first_workout", "three_workouts"]} />
          </>
        ) : null}
        {screen === "bmi" ? (
          <BmiCard
            weightKg={74}
            heightCm={160}
            units="metric"
            compact
            coach
            firstName="Simran"
          />
        ) : null}
        {screen === "coach" ? (
          <>
            <WeekStrip
              week={week}
              completed={1}
              target={3}
              consistency={33}
              streak={4}
              todayHref="#"
            />
            <BmiCard
              weightKg={74}
              heightCm={160}
              units="metric"
              compact
              firstName="Simran"
            />
            <AskCoachBar locked={false} />
          </>
        ) : null}
      </main>
    </div>
  );
}
