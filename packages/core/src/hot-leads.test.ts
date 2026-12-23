import { describe, expect, it } from "vitest";
import {
  asksAboutPrice,
  rankHotLeads,
  type HotCandidate,
  type HotSignal,
} from "./hot-leads";

const now = new Date("2026-10-20T16:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const person = (
  key: string,
  signals: HotSignal[],
  more: Partial<HotCandidate> = {},
): HotCandidate => ({
  key,
  name: key,
  first: key,
  phone: "+16045550100",
  email: null,
  contactId: null,
  userId: null,
  signals,
  lastContact: null,
  ...more,
});
const keys = (p: HotCandidate[], limit = 5, today?: Set<string>) =>
  rankHotLeads(p, now, limit, today).map((x) => x.key);

describe("rankHotLeads", () => {
  it("puts checkout first, then a question, then training twice", () => {
    expect(
      keys([
        person("trained", [{ kind: "trained", at: ago(1), days: 2 }]),
        person("checkout", [{ kind: "checkout", at: ago(1) }]),
        person("asked", [{ kind: "asked", at: ago(1) }]),
      ]),
    ).toEqual(["checkout", "asked", "trained"]);
  });
  it("adds up different signals but counts the same one once", () => {
    const [a] = rankHotLeads(
      [
        person("a", [
          { kind: "asked", at: ago(1) },
          { kind: "asked", at: ago(1) },
          { kind: "trained", at: ago(1), days: 3 },
        ]),
      ],
      now,
      5,
    );
    expect(a.score).toBe(80);
    expect(a.reasons).toHaveLength(2);
  });
  it("leaves out weak and old signals, and people we cannot reach", () => {
    expect(
      keys([
        person("one workout", [{ kind: "trained", at: ago(1), days: 1 }]),
        person("old", [{ kind: "checkout", at: ago(20) }]),
        person("no way to reach", [{ kind: "checkout", at: ago(1) }], { phone: null }),
      ]),
    ).toEqual([]);
  });
  it("rests someone reached this week, unless they come back hot", () => {
    const at = (d: number, reached = true) => ({ lastContact: { at: ago(d), reached } });
    expect(
      keys([
        person("rests", [{ kind: "checkout", at: ago(4) }], at(3)),
        person("back", [{ kind: "checkout", at: ago(1) }], at(3)),
        person("no answer", [{ kind: "asked", at: ago(4) }], at(1, false)),
        person("long ago", [{ kind: "trained", at: ago(1), days: 2 }], at(9)),
      ]),
    ).toEqual(["back", "no answer", "long ago"]);
  });
  it("skips people already contacted today and keeps to the limit", () => {
    const many = ["a", "b", "c", "d"].map((k) =>
      person(k, [{ kind: "asked", at: ago(1) }]),
    );
    expect(keys(many, 2, new Set(["a"]))).toEqual(["b", "c"]);
    expect(keys(many, 0)).toEqual([]);
  });
  it("the first message never mentions what we saw", () => {
    const [a] = rankHotLeads(
      [person("Simran", [{ kind: "checkout", at: ago(1) }])],
      now,
      5,
    );
    expect(a.opener).toContain("Hi Simran");
    expect(a.opener).not.toMatch(/checkout|opened|saw|noticed/i);
  });
});

describe("asksAboutPrice", () => {
  it("finds price questions, not everyday words", () => {
    for (const t of [
      "How much is it?",
      "What's the price",
      "membership details please",
      "kinne da hai, monthly?",
    ])
      expect(asksAboutPrice(t), t).toBe(true);
    for (const t of ["My video is not playing", "I joined yesterday", null])
      expect(asksAboutPrice(t), String(t)).toBe(false);
  });
});
