import { MILESTONE_COPY, type MilestoneType } from "@ck/core";

const ICONS: Record<MilestoneType, string> = {
  first_workout: "🌱",
  three_workouts: "💪",
  seven_day_streak: "🔥",
  first_completed_week: "🏆",
  first_program_module: "⭐",
};

/** Every milestone as a badge: earned ones in colour, the rest waiting with what earns them. */
export function MilestoneBadges({ earned }: { earned: MilestoneType[] }) {
  const all = Object.keys(MILESTONE_COPY) as MilestoneType[];
  const count = all.filter((m) => earned.includes(m)).length;
  return (
    <section
      aria-label="Milestones"
      className="rounded-card border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
          Milestones
        </p>
        <span className="text-[11.5px] font-bold text-brand">
          {count} of {all.length}
        </span>
      </div>
      <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {all.map((m) => {
          const got = earned.includes(m);
          return (
            <li
              key={m}
              className={`flex flex-col items-center gap-1 rounded-2xl p-2 text-center ${got ? "bg-[#fbf3dc] ring-2 ring-[#e3b341]" : "bg-page opacity-55"}`}
            >
              <span aria-hidden="true" className={`text-2xl ${got ? "" : "grayscale"}`}>
                {ICONS[m]}
              </span>
              <b className="text-[10.5px] leading-tight text-brand">
                {MILESTONE_COPY[m].title}
              </b>
              <span className="sr-only">{got ? "Earned" : "Not earned yet"}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
