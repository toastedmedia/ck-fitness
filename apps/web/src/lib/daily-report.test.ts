import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { sendRaw } = vi.hoisted(() => ({ sendRaw: vi.fn() }));
vi.mock("@/lib/email/send", () => ({ sendRaw }));
import { runReportReminder } from "./daily-report";

/** Just enough of app_settings: read one key, read a range of keys, save. */
function fakeDb(rows: Record<string, unknown> = {}) {
  const q = (keep: (k: string) => boolean = () => true) => {
    const list = () =>
      Object.entries(rows)
        .filter(([k]) => keep(k))
        .map(([key, value]) => ({ key, value }));
    const self = {
      select: () => self,
      eq: (_: string, v: string) => q((k) => keep(k) && k === v),
      gte: (_: string, v: string) => q((k) => keep(k) && k >= v),
      lte: (_: string, v: string) => q((k) => keep(k) && k <= v),
      maybeSingle: async () => ({ data: list()[0] ?? null, error: null }),
      upsert: async (r: { key: string; value: unknown }) => {
        rows[r.key] = r.value;
        return { error: null };
      },
      then: (ok: (v: unknown) => unknown) => ok({ data: list(), error: null }),
    };
    return self;
  };
  return { rows, db: { from: () => q() } as never };
}
// 2026-12-23 in Vancouver (UTC-8 on older time-zone data, UTC-7 on newer: both give the same answers).
const before9 = new Date("2026-12-24T03:30:00Z");
const after9 = new Date("2026-12-24T05:05:00Z");

describe("the 9 PM report reminder", () => {
  beforeEach(() => {
    sendRaw.mockReset();
    sendRaw.mockResolvedValue(true);
  });

  it("sends once in the evening and not before 9", async () => {
    const { db } = fakeDb();
    expect(await runReportReminder(db, before9)).toBe(false);
    expect(await runReportReminder(db, after9)).toBe(true);
    expect(await runReportReminder(db, after9)).toBe(false);
    expect(sendRaw).toHaveBeenCalledTimes(1);
    expect(sendRaw.mock.calls[0]![0].html).toContain("/admin/reports?day=2026-12-23");
  });

  it("stays quiet when the report is already in", async () => {
    const { db } = fakeDb({ "daily_report:2026-12-23": { sales: 2 } });
    expect(await runReportReminder(db, after9)).toBe(false);
    expect(sendRaw).not.toHaveBeenCalled();
  });

  it("tries again on the next run when the email was not accepted", async () => {
    sendRaw.mockResolvedValueOnce(false);
    const { db } = fakeDb();
    expect(await runReportReminder(db, after9)).toBe(false);
    expect(await runReportReminder(db, after9)).toBe(true);
  });
});
