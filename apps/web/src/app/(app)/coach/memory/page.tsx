import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/components/app/ui";
import { coachGate } from "@/lib/coach/access";
import { forgetMemory } from "../actions";

export const metadata: Metadata = { title: "What Coach remembers" };

export default async function CoachMemoryPage() {
  const { access, supabase, user } = await coachGate();
  if (access !== "open") notFound();
  const { data } = await supabase
    .from("coach_memories")
    .select("id,fact")
    .eq("user_id", user.id)
    .order("created_at");
  const facts = (data ?? []) as { id: string; fact: string }[];
  return (
    <>
      <h1 className="sr-only">What Coach remembers</h1>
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
