import type { Metadata } from "next";
import { HELP_TOPICS } from "@ck/core";
import { HelpCenter } from "@/components/help/HelpCenter";
import { coachGate } from "@/lib/coach/access";

export const metadata: Metadata = { title: "Help" };

/**
 * Short how-to videos, kept in the public Supabase bucket "help-videos" (uploaded in the Supabase
 * dashboard; source to rebuild them in marketing/help-videos/). Topics without one show steps only.
 */
const VIDEO_BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/help-videos`;
const HELP_VIDEOS: Record<string, string> = {
  "my-plan": `${VIDEO_BASE}/my-plan.mp4`,
  bmi: `${VIDEO_BASE}/bmi.mp4`,
  "missed-workout": `${VIDEO_BASE}/missed-workout.mp4`,
  "ask-coach": `${VIDEO_BASE}/ask-coach.mp4`,
};

export default async function HelpPage() {
  const { access } = await coachGate();
  return (
    <>
      <h1 className="sr-only">Help</h1>
      <HelpCenter topics={HELP_TOPICS} videos={HELP_VIDEOS} coach={access === "open"} />
    </>
  );
}
