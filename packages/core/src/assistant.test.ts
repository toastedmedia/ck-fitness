import { describe, expect, it } from "vitest";
import {
  ASSISTANT_DEFAULTS,
  mondayOf,
  planCandidates,
  planIntro,
  readWeeklyPlan,
  weekdayOf,
  weeklyPlanBody,
  weeklyPlanDue,
  type WeeklyFacts,
  inQuietHours,
  planAlerts,
  readAssistantSettings,
  addStyleExample,
  followupsDue,
  leadNeedsFollowUp,
  readFollowups,
  recentlyHandled,
  styleBlock,
  leadNeedsDraft,
  pruneInbox,
  readInbox,
  whatsappLink,
  briefingLine,
  notesBlock,
  readNotes,
  CHANGE_LIMIT,
  cleanAssistantHistory,
  cleanChange,
  cleanPush,
  duePushes,
  parseSendAt,
  readSummarySetting,
  summaryBody,
  summaryDue,
  pushAudienceText,
  pushSalesProblem,
} from "./assistant";
import { zonedTime } from "./booking";
import { coachBlocks } from "./coach";

describe("pushSalesProblem", () => {
  it("lets ordinary news through", () => {
    expect(
      pushSalesProblem(
        "Our new winter program is starting soon. Visit the app for more info.",
      ),
    ).toBeNull();
    expect(pushSalesProblem("Time for your Monday check-in")).toBeNull();
    expect(pushSalesProblem("New trainings for CK Members this week")).toBeNull();
  });
  it("stops selling", () => {
    expect(pushSalesProblem("Join CK Membership before Dec 31 and get perks")).toMatch(
      /membership/,
    );
    expect(pushSalesProblem("Only $49.99 a month")).toMatch(/price/);
    expect(pushSalesProblem("Upgrade today")).toMatch(/upgrad/);
    expect(pushSalesProblem("50% off the joining fee")).toMatch(/discount/);
    expect(pushSalesProblem("Buy the winter challenge")).toMatch(/buying/);
  });
});

describe("cleanPush", () => {
  it("cleans a good push", () => {
    const r = cleanPush({
      title: " Winter program ",
      body: "Starts soon",
      link: "/programs",
      audience: "member",
      app_only: true,
    });
    expect(r).toEqual({
      ok: true,
      push: {
        title: "Winter program",
        body: "Starts soon",
        link: "/programs",
        audience: "member",
        tag_id: null,
        app_only: true,
      },
    });
  });
  it("refuses outside links, admin links, no title and sales wording", () => {
    expect(cleanPush({ title: "Hi", link: "https://x.com" }).ok).toBe(false);
    expect(cleanPush({ title: "Hi", link: "/admin" }).ok).toBe(false);
    expect(cleanPush({ title: "", body: "x" }).ok).toBe(false);
    expect(cleanPush({ title: "Upgrade now" }).ok).toBe(false);
  });
  it("defaults the audience to everyone", () => {
    const r = cleanPush({ title: "Hi", audience: "nobody" });
    expect(r.ok && r.push.audience).toBe("all");
  });
});

describe("pushAudienceText", () => {
  it("reads in plain English", () => {
    expect(pushAudienceText({ audience: "free", app_only: true }, "Winter")).toBe(
      'free members tagged "Winter", only people with the iPhone app',
    );
  });
});

describe("cleanAssistantHistory", () => {
  it("keeps valid turns and starts with the owner", () => {
    expect(
      cleanAssistantHistory([
        { role: "assistant", content: "hello" },
        { role: "user", content: "send a push" },
        { role: "system", content: "x" },
        { role: "assistant", content: "" },
        { role: "assistant", content: "ok" },
      ]),
    ).toEqual([
      { role: "user", content: "send a push" },
      { role: "assistant", content: "ok" },
    ]);
    expect(cleanAssistantHistory("nope")).toEqual([]);
  });
});

describe("admin links in the assistant's answers", () => {
  it("are clickable only in admin mode", () => {
    const text = "See [Campaigns](/admin/emails/campaigns).";
    const member = coachBlocks(text)[0];
    const admin = coachBlocks(text, true)[0];
    expect(member.type === "p" && member.inline.some((x) => x.t === "link")).toBe(false);
    expect(
      admin.type === "p" &&
        admin.inline.some((x) => x.t === "link" && x.href.startsWith("/admin")),
    ).toBe(true);
    const api = coachBlocks("[x](/api/secret)", true)[0];
    expect(api.type === "p" && api.inline.some((x) => x.t === "link")).toBe(false);
  });
});

describe("assistant stage 2", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  const stages = ["new", "contacted", "client", "lost"];

  it("cleans changes and refuses bad ones", () => {
    const r = cleanChange(
      { type: "member_tag_add", tag: " VIP ", user_ids: [A, A, "x", B] },
      stages,
    );
    expect(r).toEqual({
      ok: true,
      action: { type: "member_tag_add", tag: "VIP", user_ids: [A, B] },
    });
    expect(
      cleanChange({ type: "lead_stage", stage: "won", contact_ids: [A] }, stages).ok,
    ).toBe(false);
    expect(
      cleanChange({ type: "lead_stage", stage: "client", contact_ids: [] }, stages).ok,
    ).toBe(false);
    expect(cleanChange({ type: "delete_everyone" }, stages).ok).toBe(false);
    const many = Array.from(
      { length: CHANGE_LIMIT + 1 },
      (_, i) => `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
    );
    expect(
      cleanChange({ type: "give_training", program_id: A, user_ids: many }, stages).ok,
    ).toBe(false);
    expect(
      cleanChange(
        { type: "lead_follow_up", contact_id: A, title: "Call", due: "tomorrow" },
        stages,
      ).ok,
    ).toBe(false);
    expect(cleanChange({ type: "daily_summary", on: false }, stages)).toEqual({
      ok: true,
      action: { type: "daily_summary", on: false },
    });
  });

  it("parses a send time in Vancouver and refuses past or far times", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const to = (d: string, t: string) => zonedTime(d, t, "America/Vancouver");
    const r = parseSendAt("2026-12-20T09:00", to, now);
    expect(r.ok && r.at.toISOString()).toBe("2026-12-20T16:00:00.000Z");
    expect(parseSendAt("2026-12-01T09:00", to, now).ok).toBe(false);
    expect(parseSendAt("2027-06-01T09:00", to, now).ok).toBe(false);
    expect(parseSendAt("next friday", to, now).ok).toBe(false);
  });

  it("splits scheduled pushes into due and waiting", () => {
    const p = (id: string, at: string) => ({ id, at }) as never;
    const r = duePushes(
      [p("b", "2026-12-17T00:00:00Z"), p("a", "2026-12-16T00:00:00Z"), null],
      new Date("2026-12-16T12:00:00Z"),
    );
    expect(r.due.map((x) => x.id)).toEqual(["a"]);
    expect(r.rest.map((x) => x.id)).toEqual(["b"]);
    expect(duePushes("junk").due).toEqual([]);
  });

  it("sends the daily summary once a day after the chosen hour", () => {
    const s = readSummarySetting({ hour: 7, last_sent: "2026-12-15" });
    expect(s.on).toBe(true);
    expect(summaryDue(s, "2026-12-16", 6)).toBe(false);
    expect(summaryDue(s, "2026-12-16", 7)).toBe(true);
    expect(summaryDue({ ...s, last_sent: "2026-12-16" }, "2026-12-16", 9)).toBe(false);
    expect(summaryDue(readSummarySetting({ on: false }), "2026-12-16", 9)).toBe(false);
    expect(readSummarySetting(null).hour).toBe(7);
  });

  it("writes the summary body", () => {
    const body = summaryBody({
      day: "2026-12-16",
      signups: 3,
      finishedSetup: 2,
      notFinished: 1,
      leads: [{ name: "Ravi K", source: "website" }],
      help: 1,
      consults: ["7:00 PM Simran"],
      membersStarted: 0,
      pastDue: 0,
      atRisk: 4,
      unhelpful: 0,
      bounced: 0,
      scheduled: [],
    });
    expect(body).toContain("3 new app sign-ups (2 finished setup, 1 not yet)");
    expect(body).toContain("- Ravi K (website)");
    expect(body).toContain("1 help request is waiting");
    expect(body).toContain("4 members have gone quiet");
    expect(body).not.toContain("payments");
    expect(
      summaryBody({
        signups: 0,
        finishedSetup: 0,
        notFinished: 0,
        leads: [],
        help: 0,
        consults: [],
        membersStarted: 0,
        pastDue: 0,
        atRisk: 0,
        unhelpful: 0,
        bounced: 0,
        scheduled: [],
        day: "x",
      }),
    ).toContain("Nothing urgent");
  });
});

describe("assistant stage 3", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  it("checks replies, messages, personal emails and notes", () => {
    expect(
      cleanChange({ type: "support_reply", request_ids: [A], reply: "Hi!" }, []),
    ).toEqual({
      ok: true,
      action: {
        type: "support_reply",
        request_ids: [A],
        reply: "Hi!",
        status: "resolved",
      },
    });
    expect(
      cleanChange({ type: "support_reply", request_ids: [A], reply: " " }, []).ok,
    ).toBe(false);
    expect(
      cleanChange({ type: "member_message", user_ids: [A], text: "Proud of you!" }, [])
        .ok,
    ).toBe(true);
    expect(
      cleanChange(
        { type: "member_message", user_ids: [A], text: "Membership is $49.99 now" },
        [],
      ).ok,
    ).toBe(false);
    expect(
      cleanChange(
        { type: "email_person", to: "lead", id: A, subject: "Hi", body: "Thanks" },
        [],
      ).ok,
    ).toBe(true);
    expect(
      cleanChange({ type: "email_person", to: "x", id: A, subject: "Hi", body: "B" }, [])
        .ok,
    ).toBe(false);
    expect(cleanChange({ type: "note_add", text: "Closed Dec 25 to Jan 1" }, []).ok).toBe(
      true,
    );
    expect(cleanChange({ type: "note_remove" }, []).ok).toBe(false);
  });

  it("reads notes and writes the instructions block", () => {
    const notes = readNotes([
      { id: "a1", text: "Closed Dec 25", by: "x", at: "2026-12-16T00:00:00Z" },
      5,
    ]);
    expect(notes).toHaveLength(1);
    expect(notesBlock(notes)).toContain("- [a1] 2026-12-16: Closed Dec 25");
    expect(notesBlock([])).toContain("none yet");
  });

  it("writes the briefing line", () => {
    expect(briefingLine({ signups: 2, leads: 1, help: 0, bookings: 0 })).toBe(
      "1 new enquiry, 2 new sign-ups",
    );
    expect(briefingLine({ signups: 0, leads: 0, help: 0, bookings: 0 })).toBeNull();
  });
});

describe("assistant stage 4", () => {
  const item = (id: string, state: string, created_at: string, done_at?: string) =>
    ({ id, ref: "r", body: "b", state, created_at, done_at }) as never;
  it("reads and prunes the inbox", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const list = readInbox([
      item("a", "pending", "2026-12-15T00:00:00Z"),
      item("b", "sent", "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"),
      item("c", "pending", "2026-11-20T00:00:00Z"),
      item("d", "weird", "2026-12-15T00:00:00Z"),
      null,
    ]);
    expect(list.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(pruneInbox(list, now).map((i) => i.id)).toEqual(["a"]);
  });
  it("drafts only for real new enquiries", () => {
    const base = {
      source: "website",
      stage: "new",
      created_by: null,
      external_id: null,
      email: "a@b.c",
      phone: null,
    };
    expect(leadNeedsDraft(base)).toBe(true);
    expect(leadNeedsDraft({ ...base, source: "app" })).toBe(false);
    expect(leadNeedsDraft({ ...base, stage: "consult_booked" })).toBe(false);
    expect(leadNeedsDraft({ ...base, created_by: "x" })).toBe(false);
    expect(leadNeedsDraft({ ...base, external_id: "ghl1" })).toBe(false);
    expect(leadNeedsDraft({ ...base, email: null })).toBe(false);
  });
  it("builds WhatsApp links", () => {
    expect(whatsappLink("(672) 962-2219", "Hi there")).toBe(
      "https://wa.me/16729622219?text=Hi%20there",
    );
    expect(whatsappLink("123", "x")).toBeNull();
  });
});

describe("assistant stage 5", () => {
  it("keeps the follow-up count per day and forgets old handled people", () => {
    const s = readFollowups(
      {
        day: "2026-12-15",
        count: 6,
        handled: { "quiet:a": "2026-12-10", "quiet:b": "2026-08-01" },
      },
      "2026-12-16",
    );
    expect(s.count).toBe(0);
    expect(Object.keys(s.handled)).toEqual(["quiet:a"]);
    expect(followupsDue(s, 9)).toBe(false);
    expect(followupsDue(s, 10)).toBe(true);
    expect(followupsDue({ ...s, count: 6 }, 12)).toBe(false);
    expect(recentlyHandled(s, "quiet:a", "2026-12-16", 30)).toBe(true);
    expect(recentlyHandled(s, "quiet:a", "2026-12-16", 3)).toBe(false);
  });
  it("follows up contacted leads after 3 quiet days only", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const l = {
      stage: "contacted",
      last_activity_at: "2026-12-12T12:00:00Z",
      email: "a@b.c",
      phone: null,
    };
    expect(leadNeedsFollowUp(l, now)).toBe(true);
    expect(
      leadNeedsFollowUp({ ...l, last_activity_at: "2026-12-15T12:00:00Z" }, now),
    ).toBe(false);
    expect(
      leadNeedsFollowUp({ ...l, last_activity_at: "2026-11-01T12:00:00Z" }, now),
    ).toBe(false);
    expect(leadNeedsFollowUp({ ...l, stage: "new" }, now)).toBe(false);
  });
  it("learns from real edits, not typos", () => {
    const ex = (before: string, after: string) => ({
      kind: "lead",
      before,
      after,
      at: "x",
    });
    expect(addStyleExample([], ex("Hi Ravi, thanks!", "Hi Ravi, thanks!!"))).toHaveLength(
      0,
    );
    const one = addStyleExample(
      [],
      ex(
        "Hello Ravi, thank you for reaching out to us today.",
        "Hey Ravi! So glad you messaged. Want a quick call this week?",
      ),
    );
    expect(one).toHaveLength(1);
    expect(styleBlock(one)).toContain("What they sent:");
    expect(styleBlock([])).toBe("");
  });
});

describe("assistant stage 6", () => {
  it("reads settings safely", () => {
    expect(readAssistantSettings(null)).toEqual(ASSISTANT_DEFAULTS);
    const s = readAssistantSettings({
      alerts: "loud",
      quiet_start: 30,
      followups_per_day: 99,
      alert_to: ["x", "11111111-1111-4111-8111-111111111111"],
      followup_quiet: false,
    });
    expect(s.alerts).toBe("each");
    expect(s.quiet_start).toBe(21);
    expect(s.followups_per_day).toBe(6);
    expect(s.alert_to).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(s.followup_quiet).toBe(false);
  });
  it("knows quiet hours across midnight", () => {
    expect(inQuietHours(22, 21, 8)).toBe(true);
    expect(inQuietHours(3, 21, 8)).toBe(true);
    expect(inQuietHours(8, 21, 8)).toBe(false);
    expect(inQuietHours(14, 13, 15)).toBe(true);
    expect(inQuietHours(14, 9, 9)).toBe(false);
  });
  it("plans alerts: each, combined, quiet and the morning catch-up", () => {
    const s = ASSISTANT_DEFAULTS;
    expect(planAlerts(s, ["A", "B"], 12, 0).notices.map((n) => n.title)).toEqual([
      "A",
      "B",
    ]);
    expect(
      planAlerts({ ...s, alerts: "combined" }, ["A", "B"], 12, 0).notices,
    ).toHaveLength(1);
    expect(planAlerts(s, ["A"], 23, 2)).toEqual({ notices: [], backlog: 3 });
    const morning = planAlerts(s, [], 9, 3);
    expect(morning.notices[0].title).toBe("3 replies are ready in the Assistant");
    expect(morning.backlog).toBe(0);
    expect(planAlerts({ ...s, alerts: "off" }, ["A"], 12, 4)).toEqual({
      notices: [],
      backlog: 0,
    });
  });
});

describe("Monday plan", () => {
  const facts: WeeklyFacts = {
    week: "2026-12-14",
    last: {
      signups: 9,
      finishedSetup: 6,
      enquiries: 4,
      consultsDone: 2,
      noShows: 1,
      newClients: 1,
      workouts: 120,
      trained: "40%",
    },
    consultDone: [{ name: "Aman K", days: 3 }],
    newLeads: ["Ravi S", "Jas P"],
    tasksDue: [],
    consultsThisWeek: [],
    quiet: 5,
    notFinished: 0,
    help: 0,
    ready: 0,
    pastDue: 0,
    scheduled: [],
  };

  it("works out weeks", () => {
    expect(weekdayOf("2026-12-14")).toBe(0);
    expect(weekdayOf("2026-12-20")).toBe(6);
    expect(mondayOf("2026-12-17")).toBe("2026-12-14");
    expect(mondayOf("2026-12-14")).toBe("2026-12-14");
  });

  it("is due on Monday from the hour, once a week", () => {
    const s = { weekly_plan: true, weekly_hour: 8 };
    expect(weeklyPlanDue(s, null, "2026-12-14", 7)).toBe(false);
    expect(weeklyPlanDue(s, null, "2026-12-14", 8)).toBe(true);
    expect(weeklyPlanDue(s, "2026-12-14", "2026-12-14", 9)).toBe(false);
    expect(weeklyPlanDue(s, "2026-12-07", "2026-12-15", 9)).toBe(false);
    expect(weeklyPlanDue({ ...s, weekly_plan: false }, null, "2026-12-14", 9)).toBe(
      false,
    );
  });

  it("lists the useful items first and always one member message", () => {
    const items = planCandidates(facts);
    expect(items[0]!.title).toBe("Follow up 1 consultation");
    expect(items[1]!.why).toContain("Ravi S, Jas P");
    expect(items.map((i) => i.title)).toContain("Check in with 5 quiet members");
    expect(items[items.length - 1]!.title).toBe("One message to members this week");
    expect(planIntro(facts)).toContain("9 new sign-ups");
  });

  it("reads a stored plan safely", () => {
    expect(readWeeklyPlan({ week: "bad" })).toBeNull();
    const p = readWeeklyPlan({
      week: "2026-12-14",
      intro: "Hi",
      items: [{ title: "A", ask: "do a" }, { title: "", ask: "x" }, "junk"],
    });
    expect(p?.items).toEqual([{ title: "A", why: "", ask: "do a" }]);
    expect(weeklyPlanBody(p!, facts)).toContain("- 1. A: ");
  });
});
