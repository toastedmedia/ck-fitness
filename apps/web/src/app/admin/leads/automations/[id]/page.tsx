import { redirect } from "next/navigation";

/** Follow-up series moved to Admin -> Emails. */
export default async function Moved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/admin/emails/series/${encodeURIComponent(id)}`);
}
