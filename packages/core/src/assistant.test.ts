import { describe, expect, it } from "vitest";
import {
  cleanAssistantHistory,
  cleanPush,
  pushAudienceText,
  pushSalesProblem,
} from "./assistant";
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
