import { describe, expect, it } from "vitest";
import {
  ERROR_EMAILS_PER_DAY,
  cleanErrorPath,
  cleanErrorText,
  errorSignature,
  noteCheck,
  noteError,
  readSiteHealth,
} from "./site-health";

describe("site health", () => {
  it("takes personal details and ids out", () => {
    expect(cleanErrorText("No user jas@example.com phone +1 604 555 1234")).toBe(
      "No user [email] phone [number]",
    );
    expect(
      cleanErrorPath("/admin/users/0c5b1d6e-1111-4222-8333-444455556666?tab=x"),
    ).toBe("/admin/users/:id");
    expect(errorSignature("Timeout after 3000ms", "/a/12")).toBe(
      errorSignature("Timeout after 5000ms", "/a/99"),
    );
  });

  it("emails a new fault once, then waits 6 hours", () => {
    const t0 = new Date("2026-12-16T18:00:00Z");
    let s = readSiteHealth(null);
    const a = noteError(s, { message: "boom", path: "/home" }, t0, "2026-12-16");
    expect(a.email).toBe(true);
    s = a.state;
    const b = noteError(
      s,
      { message: "boom", path: "/home" },
      new Date(t0.getTime() + 60_000),
      "2026-12-16",
    );
    expect(b.email).toBe(false);
    expect(b.state.errors[0]!.count).toBe(2);
    const c = noteError(
      b.state,
      { message: "boom", path: "/home" },
      new Date(t0.getTime() + 7 * 3_600_000),
      "2026-12-17",
    );
    expect(c.email).toBe(true);
    expect(c.state.email_count).toBe(1);
  });

  it("stops at the daily cap", () => {
    let s = readSiteHealth(null);
    const now = new Date("2026-12-16T18:00:00Z");
    let sent = 0;
    for (let i = 0; i < ERROR_EMAILS_PER_DAY + 3; i++) {
      const r = noteError(
        s,
        { message: `fault ${"x".repeat(i)}`, path: "/p" },
        now,
        "2026-12-16",
      );
      s = r.state;
      if (r.email) sent++;
    }
    expect(sent).toBe(ERROR_EMAILS_PER_DAY);
  });

  it("emails when a check fails and when it is fixed", () => {
    const ok = { at: "t", ok: true, sha: "a", summary: "", url: "" };
    const bad = { ...ok, ok: false };
    expect(noteCheck([], ok).email).toBeNull();
    expect(noteCheck([ok], bad).email).toBe("failed");
    expect(noteCheck([bad], ok).email).toBe("fixed");
    expect(noteCheck([ok], ok).email).toBeNull();
  });
});
