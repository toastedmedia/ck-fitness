import type { Metadata } from "next";
import { LeadDetail, type LeadDetailFlags } from "../LeadDetail";

export const metadata: Metadata = { title: "Contact" };

/** Full page for one lead (links from emails, the calendar and other admin pages). */
export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<LeadDetailFlags>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  return <LeadDetail id={id} base={`/admin/leads/${id}`} close="/admin/leads" sp={sp} />;
}
