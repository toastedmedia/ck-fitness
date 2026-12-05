import type { Metadata } from "next";
import { AccuracyLab } from "@/components/admin/AccuracyLab";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { Flash, H1, Panel } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { aiConfigured, aiEffort, aiModel } from "@/lib/nutrition-ai";

export const metadata: Metadata = { title: "Calorie test" };
// Both models answer within one request.
export const maxDuration = 120;

/** Compare Claude Opus and Sonnet on real meals before members use the calorie tracker. */
export default async function NutritionLabPage() {
  const { db } = await requireStaff(OPS);
  const since = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const [month, week] = await Promise.all([
    db
      .from("meal_scans")
      .select("*", { count: "exact", head: true })
      .gte("created_at", since(30)),
    db
      .from("meal_scans")
      .select("*", { count: "exact", head: true })
      .gte("created_at", since(7)),
  ]);
  const ready = aiConfigured();
  return (
    <>
      <H1 sub="Compare the AI calorie estimates with weighed meals before members get it.">
        Calorie test
      </H1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          icon={STAT_ICONS.bolt}
          color={ready ? "#2F8A4E" : "#D9772A"}
          label="Claude API key"
          value={ready ? "Connected" : "Missing"}
          note={
            <span className={ready ? "text-muted" : "text-danger"}>
              {ready ? "estimates can run" : "add it in Vercel"}
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.user}
          color="#5B4BD6"
          label="Members get"
          value={<span className="text-xl">{aiModel()}</span>}
          note={<span className="text-muted">at {aiEffort()} effort</span>}
        />
        <StatCard
          icon={STAT_ICONS.click}
          color="#2E7FC0"
          label="AI scans, last 7 days"
          value={week.count ?? 0}
          note={<span className="text-muted">all members and staff</span>}
        />
        <StatCard
          icon={STAT_ICONS.clock}
          color="#C79A3B"
          label="AI scans, last 30 days"
          value={month.count ?? 0}
          note={<span className="text-muted">each one uses API credits</span>}
        />
      </div>
      {ready ? null : (
        <Flash bad>
          The Claude API key is not set yet. Add ANTHROPIC_API_KEY in Vercel and redeploy.
        </Flash>
      )}
      <Panel title="How to test">
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>
            Weigh each food before you photograph the plate, and work out the real
            calories and macros from the package labels or a food database.
          </li>
          <li>
            Add the photos below and type the real numbers. The models never see them.
          </li>
          <li>
            Use the note only for what a member would really type. Leave it empty to test
            the photo alone.
          </li>
          <li>Press Run test. Aim for 20 meals or more before deciding.</li>
        </ol>
        <p className="mt-2 text-xs text-muted">
          Members currently get {aiModel()} at {aiEffort()} effort. Every run uses API
          credits. Photos are not saved.
        </p>
      </Panel>
      <AccuracyLab defaultEffort={aiEffort()} />
    </>
  );
}
