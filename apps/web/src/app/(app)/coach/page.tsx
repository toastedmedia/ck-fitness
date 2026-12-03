import { redirect } from "next/navigation";

/** Ask Coach opens as a window over the page; old links to /coach open it on Home. */
export default function CoachPage() {
  redirect("/home?coach=1");
}
