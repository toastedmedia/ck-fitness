import type { Metadata } from "next";
import { HELP_TOPICS } from "@ck/core";
import { HelpCenter } from "@/components/help/HelpCenter";
import { coachGate } from "@/lib/coach/access";

export const metadata: Metadata = { title: "Help" };

/**
 * Short how-to videos (files in public/help-videos/). Add a topic here only when its file is
 * committed; topics without a video show steps only.
 */
const HELP_VIDEOS: Record<string, string> = {};

export default async function HelpPage() {
  const { access } = await coachGate();
  return (
    <>
      <h1 className="sr-only">Help</h1>
      <HelpCenter topics={HELP_TOPICS} videos={HELP_VIDEOS} coach={access === "open"} />
    </>
  );
}
