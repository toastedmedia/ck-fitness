import { describe, expect, it } from "vitest";
import { clientMembership, clientSummary, consultToComplete } from "./client";

describe("became a client", () => {
  it("reads the membership choice", () => {
    expect(clientMembership("complimentary", "")).toEqual({
      kind: "complimentary",
      monthly: null,
    });
    expect(clientMembership("whatever", "")).toEqual({
      kind: "complimentary",
      monthly: null,
    });
    expect(clientMembership("none", "49")).toEqual({ kind: "none", monthly: null });
    expect(clientMembership("paid", "39.999")).toEqual({ kind: "paid", monthly: 40 });
    expect(clientMembership("paid", "abc")).toEqual({ kind: "paid", monthly: 49 });
    expect(clientMembership("paid", "")).toEqual({ kind: "paid", monthly: 49 });
    expect(clientMembership("paid", "-5")).toEqual({ kind: "paid", monthly: 49 });
  });

  it("picks the latest open consultation up to today", () => {
    const end = new Date("2026-12-16T08:00:00Z");
    const list = [
      { id: "a", status: "booked", starts_at: "2026-12-10T02:00:00Z" },
      { id: "b", status: "booked", starts_at: "2026-12-15T02:00:00Z" },
      { id: "c", status: "booked", starts_at: "2026-12-20T02:00:00Z" },
      { id: "d", status: "cancelled", starts_at: "2026-12-15T05:00:00Z" },
    ];
    expect(consultToComplete(list, end)?.id).toBe("b");
    expect(consultToComplete([list[2]!], end)).toBeNull();
  });

  it("writes one plain line", () => {
    expect(
      clientSummary({
        created: true,
        membership: { kind: "paid", monthly: 49 },
        membershipSkipped: false,
        training: "Start Here",
        consult: true,
        emailed: "set_password",
      }),
    ).toBe(
      "Became a client: app account created, CK Membership given (cash or e-transfer, $49 a month), Start Here added to their trainings, consultation marked done, set-password email sent.",
    );
  });
});
