import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { H1, Panel, Status } from "@/components/admin/ui";
import { CoachText } from "@/components/coach/CoachText";
import { audit, requireStaff } from "@/lib/admin";

export const metadata: Metadata = { title: "Ask Coach chat" };

export default async function AdminCoachChat({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, user, db } = await requireStaff(["owner", "admin", "coach"]);
  const { data: convo } = await db
    .from("coach_conversations")
    .select("id,user_id,title,created_at")
    .eq("id", id)
    .maybeSingle();
  if (!convo) notFound();
  const [{ data: msgs }, { data: p }, { data: mems }] = await Promise.all([
    db
      .from("coach_messages")
      .select("id,role,content,feedback,feedback_note,tools,cost_usd,created_at")
      .eq("conversation_id", id)
      .order("created_at"),
    db
      .from("profiles")
      .select("first_name,last_name")
      .eq("user_id", convo.user_id)
      .maybeSingle(),
    db
      .from("coach_memories")
      .select("fact")
      .eq("user_id", convo.user_id)
      .order("created_at"),
  ]);
  await audit(supabase, user.id, "coach.chat_view", id, { member: convo.user_id });
  const name = [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "Member";
  return (
    <>
      <H1
        right={
          <Link href="/admin/coach" className="text-sm font-bold text-brand underline">
            All chats
          </Link>
        }
      >
        {convo.title}
      </H1>
      <p className="text-sm">
        <Link
          href={`/admin/users/${convo.user_id}`}
          className="font-bold text-brand underline"
        >
          {name}
        </Link>
      </p>
      <Panel title="What Coach remembers about her">
        {(mems ?? []).length ? (
          <ul className="list-disc pl-5 text-sm">
            {((mems ?? []) as { fact: string }[]).map((m, i) => (
              <li key={i}>{m.fact}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Nothing yet.</p>
        )}
      </Panel>
      <div className="flex flex-col gap-3">
        {(
          (msgs ?? []) as {
            id: string;
            role: string;
            content: string;
            feedback: number | null;
            feedback_note: string | null;
            tools: string[];
            cost_usd: number | null;
          }[]
        ).map((m) =>
          m.role === "user" ? (
            <div
              key={m.id}
              className="ml-12 self-end rounded-2xl bg-brand px-4 py-2 text-sm text-on-brand"
            >
              {m.content}
            </div>
          ) : (
            <div
              key={m.id}
              className="mr-12 rounded-2xl border border-line bg-surface px-4 py-3"
            >
              <CoachText text={m.content} />
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                {m.feedback === 1 ? <Status tone="ok">Helpful</Status> : null}
                {m.feedback === -1 ? (
                  <Status tone="bad">
                    Not helpful{m.feedback_note ? `: ${m.feedback_note}` : ""}
                  </Status>
                ) : null}
                {m.tools?.length ? (
                  <span>Used: {[...new Set(m.tools)].join(", ")}</span>
                ) : null}
                {m.cost_usd != null ? (
                  <span>US${Number(m.cost_usd).toFixed(4)}</span>
                ) : null}
              </div>
            </div>
          ),
        )}
      </div>
    </>
  );
}
