import { NextResponse, type NextRequest } from "next/server";
import { questionsLeft, starterQuestions } from "@ck/core";
import { coachGate } from "@/lib/coach/access";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Everything the Ask Coach window needs when it opens: access, notice, first questions, past chats. */
export async function GET(request: NextRequest) {
  const gate = await coachGate();
  const firstName = gate.profile?.first_name || "there";
  if (gate.access !== "open")
    return NextResponse.json({ access: gate.access, firstName });
  const db = createAdminSupabase();
  const uid = gate.user.id;
  const c = request.nextUrl.searchParams.get("c");
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [consent, used, ob, enrolled, chats, convo] = await Promise.all([
    db.from("coach_consents").select("agreed_at").eq("user_id", uid).maybeSingle(),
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
    db
      .from("coach_conversations")
      .select("id,title,updated_at")
      .eq("user_id", uid)
      .order("updated_at", { ascending: false })
      .limit(30),
    c
      ? db
          .from("coach_conversations")
          .select("id")
          .eq("id", c)
          .eq("user_id", uid)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  let messages: unknown[] = [];
  if (convo.data) {
    const { data } = await db
      .from("coach_messages")
      .select("id,role,content,feedback")
      .eq("conversation_id", c!)
      .order("created_at");
    messages = data ?? [];
  }
  const flags = (ob.data?.safety_flags ?? {}) as Record<string, unknown>;
  const staff = gate.viewer.staffRoles.length > 0;
  return NextResponse.json({
    access: "open",
    firstName,
    consent: Boolean(consent.data),
    left: staff ? null : questionsLeft(used.count ?? 0, gate.settings.dailyLimit),
    starters: starterQuestions({
      goal: ob.data?.primary_goal as string | null,
      location: ob.data?.training_location as string | null,
      pregnancy: flags.pregnancy_context as string | null,
      hasTraining: (enrolled.count ?? 0) > 0,
    }),
    chats: chats.data ?? [],
    conversationId: convo.data ? c : null,
    messages,
  });
}
