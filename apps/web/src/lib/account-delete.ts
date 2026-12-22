import "server-only";
import { stripeClient } from "@/lib/stripe";
import { createAdminSupabase } from "@/lib/supabase/admin";

export type DeleteResult = "ok" | "billing" | "error";

/**
 * Permanently deletes one account: cancels a Stripe subscription first (never deletes while billing
 * might continue), removes the member's files (photos are not removed by the database cascade),
 * then the account itself; every related row goes with it by database cascade.
 * Used by Profile -> Delete my account and by Admin -> Users -> Delete accounts.
 */
export async function deleteAccount(userId: string): Promise<DeleteResult> {
  const admin = createAdminSupabase();
  const { data: m } = await admin
    .from("memberships")
    .select("provider,provider_subscription_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (m?.provider === "stripe" && m.provider_subscription_id) {
    try {
      const stripe = stripeClient();
      // A subscription that already ended cannot be cancelled again (Stripe refuses), and nothing
      // more will be charged, so the account can go.
      const sub = await stripe.subscriptions
        .retrieve(m.provider_subscription_id)
        .catch((e: { code?: string }) => {
          if (e?.code === "resource_missing") return null;
          throw e;
        });
      if (sub && !["canceled", "incomplete_expired"].includes(sub.status))
        await stripe.subscriptions.cancel(sub.id);
    } catch (e) {
      console.error("could not cancel subscription before deletion", e);
      return "billing";
    }
  }
  const { data: photos } = await admin
    .from("progress_photos")
    .select("storage_path")
    .eq("user_id", userId);
  const photoPaths = ((photos ?? []) as { storage_path: string }[]).map(
    (p) => p.storage_path,
  );
  if (photoPaths.length) await admin.storage.from("progress-photos").remove(photoPaths);
  for (const bucket of ["community-media", "meal-photos"]) {
    const { data: files } = await admin.storage
      .from(bucket)
      .list(userId, { limit: 1000 });
    if (files?.length)
      await admin.storage.from(bucket).remove(files.map((f) => `${userId}/${f.name}`));
  }
  const { error } = await admin.auth.admin.deleteUser(userId);
  return error ? "error" : "ok";
}
