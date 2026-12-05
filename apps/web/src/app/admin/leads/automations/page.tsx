import { redirect } from "next/navigation";

/** Follow-up series moved to Admin -> Emails. */
export default function Moved() {
  redirect("/admin/emails/series");
}
