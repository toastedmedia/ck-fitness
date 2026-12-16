/**
 * "Became a client": what one tap on a lead does. Pure rules, tested; the server applies them.
 */

export type ClientMembership = "complimentary" | "paid" | "none";

export interface ClientMembershipRow {
  kind: ClientMembership;
  /** Monthly amount before GST for a cash or e-transfer client, else null. */
  monthly: number | null;
}

/** Reads the form's membership choice. A paid client without a sensible amount defaults to $49. */
export function clientMembership(kind: string, monthly: unknown): ClientMembershipRow {
  if (kind === "none") return { kind: "none", monthly: null };
  if (kind !== "paid") return { kind: "complimentary", monthly: null };
  const raw =
    typeof monthly === "string" && monthly.trim() === "" ? NaN : Number(monthly);
  return {
    kind: "paid",
    monthly:
      Number.isFinite(raw) && raw >= 0 && raw < 10000 ? Math.round(raw * 100) / 100 : 49,
  };
}

export interface ClientBooking {
  id: string;
  status: string;
  starts_at: string;
}

/**
 * The consultation to mark as done: the most recent one still "booked" that started before the end
 * of today (a client can be signed up straight after the call). Null when there is none.
 */
export function consultToComplete(
  bookings: ClientBooking[],
  endOfToday: Date,
): ClientBooking | null {
  const open = bookings
    .filter(
      (b) =>
        b.status === "booked" && new Date(b.starts_at).getTime() <= endOfToday.getTime(),
    )
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  return open[0] ?? null;
}

/** One line for the lead's timeline that says what was done. */
export function clientSummary(o: {
  created: boolean;
  membership: ClientMembershipRow;
  membershipSkipped: boolean;
  training: string | null;
  consult: boolean;
  emailed: "set_password" | "welcome" | null;
}): string {
  const parts = [o.created ? "app account created" : "linked to their app account"];
  if (o.membershipSkipped)
    parts.push("already pays through Stripe, membership left as is");
  else if (o.membership.kind === "complimentary")
    parts.push("CK Membership given (complimentary)");
  else if (o.membership.kind === "paid")
    parts.push(
      `CK Membership given (cash or e-transfer, $${o.membership.monthly} a month)`,
    );
  if (o.training) parts.push(`${o.training} added to their trainings`);
  if (o.consult) parts.push("consultation marked done");
  if (o.emailed === "set_password") parts.push("set-password email sent");
  if (o.emailed === "welcome") parts.push("welcome email sent");
  return `Became a client: ${parts.join(", ")}.`;
}
