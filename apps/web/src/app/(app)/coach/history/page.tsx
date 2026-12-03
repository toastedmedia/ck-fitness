import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/app/ui";
import { coachGate } from "@/lib/coach/access";
import { deleteChat } from "../actions";

export const metadata: Metadata = { title: "Your chats" };

export default async function CoachHistoryPage() {
  const { access, supabase, user, tz } = await coachGate();
  if (access !== "open") notFound();
  const { data } = await supabase
    .from("coach_conversations")
    .select("id,title,updated_at")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  const chats = (data ?? []) as { id: string; title: string; updated_at: string }[];
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    month: "short",
    day: "numeric",
  });
  return (
    <>
      <h1 className="sr-only">Your chats</h1>
      <Link
        href="/home?coach=1"
        className="inline-flex min-h-11 items-center justify-center rounded-button bg-brand px-4 text-xs font-bold text-on-brand"
      >
        New chat
      </Link>
      {chats.length ? (
        <ul className="flex flex-col gap-2">
          {chats.map((c) => (
            <li key={c.id}>
              <Card className="flex items-center gap-3">
                <Link href="/home?coach=1" className="min-w-0 flex-1">
                  <b className="block truncate text-sm text-brand">{c.title}</b>
                  <span className="text-xs text-muted">
                    {fmt.format(new Date(c.updated_at))}
                  </span>
                </Link>
                <form action={deleteChat}>
                  <input type="hidden" name="id" value={c.id} />
                  <button
                    type="submit"
                    className="min-h-9 rounded-xl border-2 border-line px-3 text-xs font-bold text-danger"
                    aria-label={`Delete chat: ${c.title}`}
                  >
                    Delete
                  </button>
                </form>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <p className="text-sm">No chats yet. Ask Coach your first question.</p>
        </Card>
      )}
    </>
  );
}
