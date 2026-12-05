import type { Metadata } from "next";
import { AccuracyLab } from "@/components/admin/AccuracyLab";
import { Flash, H1, Panel } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { aiConfigured, aiEffort, aiModel } from "@/lib/nutrition-ai";

export const metadata: Metadata = { title: "Calorie test" };
// Both models answer within one request.
export const maxDuration = 120;

/** Compare Claude Opus and Sonnet on real meals before members use the calorie tracker. */
export default async function NutritionLabPage() {
  await requireStaff(OPS);
  return (
    <>
      <H1 sub="Compare the AI calorie estimates with weighed meals before members get it.">
        Calorie test
      </H1>
      {aiConfigured() ? null : (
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
