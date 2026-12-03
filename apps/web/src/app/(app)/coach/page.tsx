import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { questionsLeft, starterQuestions } from "@ck/core";
import { memberAccessHref } from "@/components/app/MemberAccessBar";
import { Button, Card } from "@/components/app/ui";
import { CoachChat, type ChatMessage } from "@/components/coach/CoachChat";
import { coachGate } from "@/lib/coach/access";
import { isInternalPath } from "@/lib/same-origin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { agreeToCoach } from "./actions";

export const metadata: Metadata = { title: "Ask Coach" };
export const dynamic = "force-dynamic";

export default async function CoachPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; from?: string }>;
}) {
  const sp = await searchParams;
  const gate = await coachGate();
  if (gate.access === "hidden") notFound();
  if (gate.access === "locked")
    return (
      <>
        <h1 className="sr-only">Ask Coach</h1>
        <Card className="bg-brand text-on-brand">
          <p className="font-display text-2xl">Ask Coach</p>
          <p className="mt-2 text-sm opacity-90">
            Your own AI coach that knows every CK training and your progress, and answers
            questions about workouts, food, BMI and women&apos;s health any time.
          </p>
          <p className="mt-3 text-sm font-semibold">
            Ask Coach is part of CK Membership.
          </p>
          <Link
            href={memberAccessHref()}
            className="mt-4 inline-flex min-h-11 items-center rounded-button bg-accent px-4 text-xs font-bold text-on-accent"
          >
            Ask about member access
          </Link>
        </Card>
      </>
    );

  const db = createAdminSupabase();
  const uid = gate.user.id;
  const { data: consent } = await db
    .from("coach_consents")
    .select("agreed_at")
    .eq("user_id", uid)
    .maybeSingle();
  if (!consent)
    return (
      <>
        <h1 className="sr-only">Ask Coach</h1>
        <Card>
          <p className="font-display text-2xl text-brand">Meet your CK Coach</p>
          <p className="mt-2 text-sm">
            Ask Coach is an AI coach trained on every CK training and guided by the CK
            coaches. It uses your sign-up answers and progress to give answers that fit
            you.
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            <li>
              Your questions and the profile and progress details needed to answer them
              are sent securely to a third-party AI service to write the answer. They are
              not used to train its models.
            </li>
            <li>
              Your CK coaches can read your chats, to help you and to improve Coach.
            </li>
            <li>
              Coach gives general coaching information, not medical advice. For pain,
              pregnancy or a health condition, check with your doctor.
            </li>
            <li>You can delete your chats and what Coach remembers at any time.</li>
          </ul>
          <form action={agreeToCoach} className="mt-4">
            <Button type="submit">Continue</Button>
          </form>
          <p className="mt-2 text-xs text-muted">
            More in our{" "}
            <Link href="/privacy" className="underline">
              Privacy Policy
            </Link>
            .
          </p>
        </Card>
      </>
    );

  let conversationId: string | null = null;
  let messages: ChatMessage[] = [];
  if (sp.c) {
    const { data: convo } = await db
      .from("coach_conversations")
      .select("id")
      .eq("id", sp.c)
      .eq("user_id", uid)
      .maybeSingle();
    if (convo) {
      conversationId = convo.id as string;
      const { data } = await db
        .from("coach_messages")
        .select("id,role,content,feedback")
        .eq("conversation_id", conversationId)
        .order("created_at");
      messages = (data ?? []) as ChatMessage[];
    }
  }

  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [{ count }, { data: ob }, { count: enrolled }] = await Promise.all([
    db
      .from("coach_messages")
      .select("id", { count: "exact", head: true })
      .eq("user_id", uid)
      .eq("role", "user")
      .gte("created_at", since),
    db
      .from("onboarding_profiles")
      .select("primary_goal,training_location,safety_flags")
      .eq("user_id", uid)
      .maybeSingle(),
    db
      .from("program_enrollments")
      .select("program_id", { count: "exact", head: true })
      .eq("user_id", uid),
  ]);
  const flags = (ob?.safety_flags ?? {}) as Record<string, unknown>;
  const staff = gate.viewer.staffRoles.length > 0;

  return (
    <>
      <h1 className="sr-only">Ask Coach</h1>
      <CoachChat
        firstName={gate.profile?.first_name || "there"}
        initialConversationId={conversationId}
        initialMessages={messages}
        starters={starterQuestions({
          goal: ob?.primary_goal as string | null,
          location: ob?.training_location as string | null,
          pregnancy: flags.pregnancy_context as string | null,
          hasTraining: (enrolled ?? 0) > 0,
        })}
        left={staff ? null : questionsLeft(count ?? 0, gate.settings.dailyLimit)}
        page={sp.from && isInternalPath(sp.from) ? sp.from.slice(0, 200) : null}
      />
    </>
  );
}
