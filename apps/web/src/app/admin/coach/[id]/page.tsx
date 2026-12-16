import { HowButton } from "@/components/admin/Guides";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel, Status, Back } from "@/components/admin/ui";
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
  const list = (msgs ?? []) as {
    id: string;
    role: string;
    content: string;
    feedback: number | null;
    feedback_note: string | null;
    tools: string[];
    cost_usd: number | null;
    created_at: string;
  }[];
  const memories = (mems ?? []) as { fact: string }[];
  const asked = list.filter((m) => m.role === "user").length;
  const helpful = list.filter((m) => m.feedback === 1).length;
  const unhelpful = list.filter((m) => m.feedback === -1).length;
  const cost = list.reduce((a, m) => a + Number(m.cost_usd ?? 0), 0);
  const TZ = "America/Vancouver";
  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-CA", {
      timeZone: TZ,
      hour: "numeric",
      minute: "2-digit",
    });
  const dateOf = (iso: string) =>
    new Date(iso).toLocaleDateString("en-CA", {
      timeZone: TZ,
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  const init = (
    (p?.first_name ?? "?").charAt(0) + (p?.last_name ?? "").charAt(0)
  ).toUpperCase();
  const days = list.map((m) => dateOf(m.created_at));
  return (
    <>
      <Back href="/admin/coach?tab=chats">All chats</Back>
      <section className="overflow-hidden rounded-[14px] border border-[#e3e5ee] bg-white">
        <div className="flex flex-wrap items-center gap-4 p-5 sm:p-6">
          <span
            className="grid size-14 shrink-0 place-items-center rounded-full bg-accent font-display text-xl text-on-accent"
            aria-hidden="true"
          >
            {init}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[26px] leading-tight text-brand md:text-[30px]">
              {convo.title}
            </h1>
            <p className="mt-1 text-sm text-muted">
              with{" "}
              <Link
                href={`/admin/users/${convo.user_id}`}
                className="font-semibold text-brand underline"
              >
                {name}
              </Link>{" "}
              · started {dateOf(convo.created_at)}
            </p>
          </div>
          <Link
            href={`/admin/users/${convo.user_id}`}
            className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] bg-white px-4 text-sm font-semibold text-brand hover:bg-[#f5f6fa]"
          >
            Open the profile
          </Link>
          <HowButton />
        </div>
        <dl className="grid grid-cols-2 gap-4 border-t border-[#e3e5ee] px-5 py-4 sm:grid-cols-4 sm:px-6">
          {[
            ["Questions", String(asked)],
            ["Helpful", String(helpful)],
            ["Not helpful", String(unhelpful)],
            ["Cost", `US$${cost.toFixed(3)}`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[13px] font-semibold text-muted">{k}</dt>
              <dd className="text-[15px] font-semibold text-brand">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="The chat" className="lg:col-span-2">
          {list.length ? (
            <div className="flex flex-col gap-3 rounded-xl bg-[#f7f8fb] p-3 sm:p-4">
              {list.map((m, i) => {
                const sep =
                  i === 0 || days[i] !== days[i - 1] ? (
                    <p className="my-1 text-center text-[13px] font-semibold text-muted">
                      {days[i]}
                    </p>
                  ) : null;
                return m.role === "user" ? (
                  <div key={m.id} className="flex flex-col">
                    {sep}
                    <div className="ml-10 flex items-end justify-end gap-2 sm:ml-16">
                      <div className="rounded-2xl rounded-br-md bg-brand px-4 py-2 text-sm text-on-brand shadow-sm">
                        {m.content}
                        <span className="mt-1 block text-right text-[10px] text-white/60">
                          {time(m.created_at)}
                        </span>
                      </div>
                      <span
                        className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-bold text-on-accent"
                        aria-hidden="true"
                      >
                        {init}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="flex flex-col">
                    {sep}
                    <div className="mr-10 flex items-end gap-2 sm:mr-16">
                      <span
                        className="grid size-8 shrink-0 place-items-center rounded-full bg-[#5B4BD6] text-[11px] font-bold text-white"
                        aria-hidden="true"
                      >
                        CK
                      </span>
                      <div
                        className={`min-w-0 rounded-2xl rounded-bl-md bg-white px-4 py-3 shadow-sm ring-1 ${m.feedback === -1 ? "ring-[#D9578A]" : "ring-[#eef0f5]"}`}
                      >
                        <CoachText text={m.content} />
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                          <span>{time(m.created_at)}</span>
                          {m.feedback === 1 ? <Status tone="ok">Helpful</Status> : null}
                          {m.feedback === -1 ? (
                            <Status tone="bad">
                              Not helpful
                              {m.feedback_note ? `: ${m.feedback_note}` : ""}
                            </Status>
                          ) : null}
                          {m.tools?.length ? (
                            <span className="rounded-full bg-[#efedfb] px-2 py-0.5 font-semibold text-[#5B4BD6]">
                              Used: {[...new Set(m.tools)].join(", ")}
                            </span>
                          ) : null}
                          {m.cost_usd != null ? (
                            <span>US${Number(m.cost_usd).toFixed(4)}</span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted">No messages in this chat.</p>
          )}
        </Panel>
        <Panel title="What Coach remembers about her" className="self-start">
          {memories.length ? (
            <ul className="grid gap-2">
              {memories.map((m, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 rounded-xl bg-[#f7f8fb] px-3 py-2 text-sm"
                >
                  <span
                    className="mt-1.5 size-2 shrink-0 rounded-full bg-[#C79A3B]"
                    aria-hidden="true"
                  />
                  {m.fact}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing yet.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
