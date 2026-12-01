import type { StaffRole } from "./access";

/** Cookie an owner or admin sets in Profile to switch the new design off (or back on) for herself. */
export const DESIGN_COOKIE = "ck_design";

/** Staff who see the new design first, before it is switched on for everyone. */
const PREVIEW_ROLES: readonly StaffRole[] = ["owner", "admin"];

/**
 * Which design a signed-in person sees (Dec 2026 redesign: navy and white, Cal Sans, thumbnails).
 * - Switched on for everyone: everyone, except someone who chose "classic" on purpose.
 * - Otherwise: only owners and admins, unless they switched it off. Members never see it early,
 *   so the App Review account and real clients keep the design Apple approved.
 */
export function showNewDesign(input: {
  everyone: boolean;
  roles: readonly string[];
  cookie: string | undefined;
}): boolean {
  if (input.cookie === "classic") return false;
  if (input.everyone) return true;
  return input.roles.some((r) => (PREVIEW_ROLES as readonly string[]).includes(r));
}

/** Whether the person may use the Profile switch at all (only the preview group, while it is a preview). */
export function canSwitchDesign(input: {
  everyone: boolean;
  roles: readonly string[];
}): boolean {
  return (
    input.everyone ||
    input.roles.some((r) => (PREVIEW_ROLES as readonly string[]).includes(r))
  );
}
