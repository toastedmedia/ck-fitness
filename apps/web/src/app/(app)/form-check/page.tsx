import type { Metadata } from "next";
import { FORM_EXERCISES } from "@ck/core";
import { Button, Card, Cap } from "@/components/app/ui";
import { FormCheck } from "@/components/form-check/FormCheck";
import { formCheckGate, loadReferences } from "@/lib/form-check";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { claimAction } from "./actions";

export const metadata: Metadata = { title: "Form check (private test)" };
export const dynamic = "force-dynamic";

export default async function FormCheckPage() {
  const a = await formCheckGate();
  if (!a.allowed)
    return (
      <div className="mx-auto max-w-xl space-y-4 p-4">
        <Card>
          <Cap>Private prototype</Cap>
          <h1 className="mt-1 text-lg font-bold text-brand">
            Form check: Move like Chanveer
          </h1>
          <p className="mt-2 text-sm text-muted">
            This test is not switched on for anyone yet. Tap below to make it private to
            your own account ({a.user.email}). You can add your team or other people later
            in Admin, under Settings. Members and the App Review account never see it.
          </p>
          <form action={claimAction} className="mt-4">
            <Button type="submit">Make it mine</Button>
          </form>
        </Card>
      </div>
    );

  const db = createAdminSupabase();
  const [refs, { data: lessons }] = await Promise.all([
    loadReferences(),
    // Only an owner can change Chanveer's reference, so only she needs the lessons.
    !a.owner
      ? { data: [] }
      : db
          .from("lessons")
          .select("id,title,program_sections(title,programs(title))")
          .not("video_key", "is", null)
          .or(
            Object.values(FORM_EXERCISES)
              .flatMap((e) => e.lesson)
              .map((w) => `title.ilike.%${w}%`)
              .join(","),
          )
          .limit(200),
  ]);
  const list = (
    (lessons ?? []) as unknown as {
      id: string;
      title: string;
      program_sections: { title: string; programs: { title: string } | null } | null;
    }[]
  ).map((l) => ({
    id: l.id,
    title: `${l.program_sections?.programs?.title ?? "Training"} · ${l.title}`,
  }));

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 pb-28">
      <div>
        <Cap>Private test · members cannot see this</Cap>
        <h1 className="mt-1 text-xl font-bold text-brand">Move like Chanveer</h1>
        <p className="mt-1 text-sm text-muted">
          Film a few reps from the side and see how close you are to Coach Chanveer. The
          video stays on your phone; only the numbers are sent for the written report.
        </p>
      </div>
      <FormCheck
        references={refs}
        lessons={list}
        owner={a.owner}
        firstName={a.profile?.first_name ?? ""}
      />
    </div>
  );
}
