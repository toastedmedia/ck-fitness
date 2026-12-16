import { describe, expect, it } from "vitest";
import {
  findRepeat,
  groupSupport,
  normalizeSupportMessage,
  recentSupportCount,
  supportCounts,
  supportStatusLabel,
} from "./support";

const now = new Date("2026-12-14T20:00:00Z");
const row = (over: Partial<Parameters<typeof findRepeat>[0][number]> = {}) => ({
  id: "1",
  category: "help",
  message: "I need help with strength training",
  status: "open",
  created_at: "2026-12-14T19:00:00Z",
  ...over,
});

describe("support requests", () => {
  it("names the statuses in plain words", () => {
    expect(supportStatusLabel("open")).toBe("Received");
    expect(supportStatusLabel("in_progress")).toBe("In progress");
    expect(supportStatusLabel("resolved")).toBe("Solved");
    expect(supportStatusLabel("anything")).toBe("Received");
  });

  it("ignores case, spacing and end punctuation", () => {
    expect(normalizeSupportMessage("  Hi,  I need   help! ")).toBe("hi, i need help");
  });

  it("finds a repeat of an open request", () => {
    expect(
      findRepeat([row()], "help", "i need help with  strength training.", now)?.id,
    ).toBe("1");
  });

  it("does not count other topics, solved or old requests as repeats", () => {
    const msg = "I need help with strength training";
    expect(findRepeat([row()], "billing", msg, now)).toBeNull();
    expect(findRepeat([row({ status: "resolved" })], "help", msg, now)).toBeNull();
    expect(
      findRepeat([row({ created_at: "2026-12-12T19:00:00Z" })], "help", msg, now),
    ).toBeNull();
    expect(findRepeat([row()], "help", "something else", now)).toBeNull();
  });

  it("counts requests in the last 24 hours and per status", () => {
    const rows = [
      row(),
      row({ created_at: "2026-12-10T00:00:00Z", status: "resolved" }),
      row({ status: "in_progress" }),
    ];
    expect(recentSupportCount(rows, now)).toBe(2);
    expect(supportCounts(rows)).toEqual({ open: 1, in_progress: 1, resolved: 1 });
  });

  it("groups the same member's repeated request into one card", () => {
    const base = { user_id: "u1", category: "help", status: "open" };
    const rows = [
      { ...base, id: "a", message: "I need help.", created_at: "2026-12-14T21:59:10Z" },
      { ...base, id: "b", message: "i need help", created_at: "2026-12-14T21:59:30Z" },
      { ...base, id: "c", message: "I need help", created_at: "2026-12-14T21:59:50Z" },
      { ...base, id: "d", message: "Something else", created_at: "2026-12-14T21:00:00Z" },
      {
        ...base,
        user_id: "u2",
        id: "e",
        message: "I need help",
        created_at: "2026-12-14T21:59:55Z",
      },
      {
        ...base,
        status: "resolved",
        id: "f",
        message: "I need help",
        created_at: "2026-12-10T00:00:00Z",
      },
    ];
    const g = groupSupport(rows);
    expect(g).toHaveLength(4);
    const first = g.find((x) => x.id === "c");
    expect(first?.ids).toEqual(["c", "b", "a"]);
    expect(first?.sentAt).toHaveLength(3);
    expect(g.find((x) => x.id === "e")?.ids).toEqual(["e"]);
    expect(g.find((x) => x.id === "f")?.ids).toEqual(["f"]);
  });
});
