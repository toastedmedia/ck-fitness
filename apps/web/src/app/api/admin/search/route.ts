import { personName } from "@ck/core";
import { NextResponse } from "next/server";
import { ALL_STAFF, requireStaff } from "@/lib/admin";

export const dynamic = "force-dynamic";

type Hit = { kind: string; label: string; sub: string; href: string };

/** Staff search box (⌘K): members, leads and trainings by name or email. */
export async function GET(req: Request) {
  const { db, roles } = await requireStaff(ALL_STAFF);
  const raw = new URL(req.url).searchParams.get("q") ?? "";
  // Keep only characters that are safe inside a PostgREST "or" filter.
  const term = raw
    .replace(/[^\p{L}\p{N}@.+\- ]/gu, "")
    .trim()
    .slice(0, 60);
  if (term.length < 2) return NextResponse.json({ hits: [] });
  const like = `%${term}%`;
  const people = roles.some((r) => ["owner", "admin", "coach", "support"].includes(r));
  const leads = roles.some((r) => ["owner", "admin", "coach"].includes(r));
  const [m, l, t] = await Promise.all([
    people
      ? db
          .from("profiles")
          .select("user_id,first_name,last_name,email")
          .or(
            `email.ilike.${like},first_name.ilike.${like},last_name.ilike.${like},phone.ilike.${like}`,
          )
          .limit(6)
      : Promise.resolve({ data: [] }),
    leads
      ? db
          .from("crm_contacts")
          .select("id,first_name,last_name,email,stage,user_id")
          .is("user_id", null)
          .or(
            `email.ilike.${like},first_name.ilike.${like},last_name.ilike.${like},phone.ilike.${like}`,
          )
          .limit(6)
      : Promise.resolve({ data: [] }),
    db.from("programs").select("id,title").ilike("title", like).limit(5),
  ]);
  const name = (a?: string | null, b?: string | null) =>
    personName({ first_name: a, last_name: b }) || "No name";
  const hits: Hit[] = [
    ...(
      (m.data ?? []) as {
        user_id: string;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
      }[]
    ).map((p) => ({
      kind: "Member",
      label: name(p.first_name, p.last_name),
      sub: p.email ?? "",
      href: `/admin/users/${p.user_id}`,
    })),
    ...(
      (l.data ?? []) as {
        id: string;
        first_name: string;
        last_name: string;
        email: string | null;
        stage: string;
      }[]
    ).map((c) => ({
      kind: "Lead",
      label: name(c.first_name, c.last_name),
      sub: c.email ?? "",
      href: `/admin/leads?lead=${c.id}`,
    })),
    ...((t.data ?? []) as { id: string; title: string }[]).map((p) => ({
      kind: "Training",
      label: p.title,
      sub: "",
      href: `/admin/programs/${p.id}`,
    })),
  ];
  return NextResponse.json({ hits });
}
