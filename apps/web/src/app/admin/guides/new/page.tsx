import type { Metadata } from "next";
import { Back, Flash, H1 } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { GuideForm } from "../GuideForm";

export const metadata: Metadata = { title: "Write a guide" };

export default async function NewGuidePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; from?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const from = /^[0-9a-f-]{36}$/i.test(sp.from ?? "") ? sp.from! : undefined;
  const { data } = from
    ? await db
        .from("assistant_feedback")
        .select("question,suggestion")
        .eq("id", from)
        .maybeSingle()
    : { data: null };
  const row = data as {
    question: string;
    suggestion: { title: string; steps: string[] } | null;
  } | null;
  return (
    <>
      <Back href="/admin/guides">Knowledge base</Back>
      <H1
        sub={
          row
            ? `Answers the question: "${row.question}"`
            : "One guide, one job. Five short steps or fewer is best. Leave out member names and details."
        }
      >
        Write a guide
      </H1>
      {sp.error === "missing" ? (
        <Flash bad>A guide needs a title and at least one step.</Flash>
      ) : sp.error ? (
        <Flash bad>That did not save. Please try again.</Flash>
      ) : null}
      <GuideForm
        from={from}
        guide={{
          title: row?.suggestion?.title ?? row?.question ?? "",
          steps: row?.suggestion?.steps ?? [],
        }}
      />
    </>
  );
}
