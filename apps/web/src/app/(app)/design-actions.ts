"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DESIGN_COOKIE } from "@ck/core";
import { getDesign } from "@/lib/design";

/** Profile switch for owners and admins: try the new design, or go back to the current one. */
export async function setDesign(formData: FormData) {
  const { canSwitch } = await getDesign();
  if (!canSwitch) redirect("/profile");
  const choice = formData.get("design") === "classic" ? "classic" : "new";
  (await cookies()).set(DESIGN_COOKIE, choice, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  redirect("/profile?design=saved");
}
