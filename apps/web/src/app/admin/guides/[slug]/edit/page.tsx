import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Back, Flash, H1 } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { loadGuides } from "@/lib/knowledge";
import { GuideForm } from "../../GuideForm";

export const metadata: Metadata = { title: "Edit a guide" };

export default async function EditGuidePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ error?: string; from?: string }>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { db } = await requireStaff(OPS);
  const guide = (await loadGuides()).find((g) => g.slug === slug);
  if (!guide) notFound();
  const from = /^[0-9a-f-]{36}$/i.test(sp.from ?? "") ? sp.from! : undefined;
  const { data } = from
    ? await db.from("assistant_feedback").select("note").eq("id", from).maybeSingle()
    : { data: null };
  const asked = (data as { note: string } | null)?.note;
  return (
    <>
      <Back href={`/admin/guides/${slug}`}>{guide.title}</Back>
      <H1 how={false} sub="Your version replaces the one that came with Admin.">
        Edit the guide
      </H1>
      {sp.error ? (
        <Flash bad>
          {sp.error === "missing"
            ? "A guide needs a title and at least one step."
            : "That did not save. Please try again."}
        </Flash>
      ) : null}
      {asked ? (
        <p className="rounded-[10px] bg-[#f7f0dc] px-4 py-3 text-[15px]">
          <b>Change asked for:</b> {asked}
        </p>
      ) : null}
      <GuideForm guide={guide} from={from} saved={guide.edited} />
    </>
  );
}
