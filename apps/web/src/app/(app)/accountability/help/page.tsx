import type { Metadata } from "next";
import Link from "next/link";
import { supportCounts, supportStatusLabel, WHATSAPP } from "@ck/core";
import { Card, Pill } from "@/components/app/ui";
import { HelpRequestForm } from "@/components/help/HelpRequestForm";
import { getContext } from "@/lib/app";

export const metadata: Metadata = { title: "Talk to a real person" };

const TOPIC_LABEL: Record<string, string> = {
  help: "General help",
  coaching: "Coaching with CK",
  billing: "Membership",
  other: "Something else",
};

const TABS = [
  ["all", "All"],
  ["open", "Received"],
  ["in_progress", "In progress"],
  ["resolved", "Solved"],
] as const;

type Row = {
  id: string;
  category: string;
  message: string;
  status: string;
  staff_reply: string | null;
  created_at: string;
};

export default async function HelpPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string; program?: string; ask?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, user } = await getContext();
  const askMember = sp.ask === "member";
  const { data } = await supabase
    .from("support_requests")
    .select("id,category,message,status,staff_reply,created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const all = (data ?? []) as Row[];
  const counts = supportCounts(all);
  const tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as string) : "all";
  const shown = tab === "all" ? all : all.filter((r) => r.status === tab);
  const defaultCategory = askMember
    ? "billing"
    : TOPIC_LABEL[sp.topic ?? ""]
      ? (sp.topic as string)
      : "help";

  return (
    <>
      <h1 className="sr-only">Talk to a real person</h1>
      <p className="text-sm text-muted">
        Tell us what you need and someone from CK will get back to you.
      </p>
      <a
        href={WHATSAPP.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center justify-center rounded-button border-2 border-line px-4 text-sm font-bold text-brand"
      >
        WhatsApp us ({WHATSAPP.display})
      </a>
      <Card>
        <HelpRequestForm
          defaultCategory={defaultCategory}
          defaultMessage={
            askMember ? "Hi, I would like to know more about member access." : ""
          }
          program={sp.program ?? ""}
        />
      </Card>
      <Card>
        <h2 className="text-base font-bold text-brand">Your requests</h2>
        {all.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            Nothing yet. When you send a request it shows up here, and you can follow it
            from Received to Solved.
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              {counts.open} received · {counts.in_progress} in progress ·{" "}
              {counts.resolved} solved
            </p>
            <nav aria-label="Filter your requests" className="mt-3 flex flex-wrap gap-2">
              {TABS.map(([k, l]) => (
                <Link
                  key={k}
                  href={
                    k === "all" ? "/accountability/help" : `/accountability/help?tab=${k}`
                  }
                  aria-current={tab === k ? "page" : undefined}
                  className={`inline-flex min-h-9 items-center rounded-full px-3 text-xs font-bold ${tab === k ? "bg-brand text-on-brand" : "bg-page text-brand"}`}
                >
                  {l}
                </Link>
              ))}
            </nav>
            {shown.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Nothing in this list.</p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-line">
                {shown.map((m) => (
                  <li key={m.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-muted">
                        {TOPIC_LABEL[m.category] ?? "Help"} ·{" "}
                        {new Date(m.created_at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                      <Pill
                        tone={
                          m.status === "resolved"
                            ? "success"
                            : m.status === "in_progress"
                              ? "navy"
                              : "gold"
                        }
                      >
                        {supportStatusLabel(m.status)}
                      </Pill>
                    </div>
                    <p className="mt-1 font-semibold">{m.message.slice(0, 160)}</p>
                    {m.staff_reply ? (
                      <p className="mt-2 rounded-2xl bg-page p-3">
                        <span className="font-bold">CK replied:</span> {m.staff_reply}
                      </p>
                    ) : m.status === "resolved" ? null : (
                      <p className="mt-1 text-xs text-muted">
                        {m.status === "in_progress"
                          ? "Someone from CK is working on this."
                          : "We have it. A reply will show here."}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>
      <Link
        href="/profile"
        className="text-center text-sm font-bold text-brand underline underline-offset-4"
      >
        Back to profile
      </Link>
    </>
  );
}
