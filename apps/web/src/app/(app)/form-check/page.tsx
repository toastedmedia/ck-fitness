import type { Metadata } from "next";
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
            your own account ({a.user.email}). After that, only this account can open it:
            no member, coach or other owner, and not the App Review account.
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
    db
      .from("lessons")
      .select("id,title,program_sections(title,programs(title))")
      .not("video_key", "is", null)
      .ilike("title", "%squat%")
      .limit(60),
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
        <Cap>Private test · only you can see this</Cap>
        <h1 className="mt-1 text-xl font-bold text-brand">Move like Chanveer</h1>
        <p className="mt-1 text-sm text-muted">
          Film a few squats from the side. Your phone finds 33 points on your body,
          measures each rep and compares it with Coach Chanveer&apos;s own squats from the
          lesson video. The video stays on your phone; only the numbers are sent for the
          written report.
        </p>
      </div>
      <FormCheck
        reference={refs.squat ?? null}
        lessons={list}
        firstName={a.profile?.first_name ?? ""}
      />
    </div>
  );
}
