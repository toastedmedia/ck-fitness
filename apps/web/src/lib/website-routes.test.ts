import { existsSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "../middleware";

const visit = async (path: string, host = "chardikalafitness.com") => {
  const res = await middleware(
    new NextRequest(`https://${host}${path}`, { headers: { host } }),
  );
  return {
    status: res.status,
    to: res.headers.get("location"),
    page: res.headers.get("x-middleware-rewrite"),
  };
};

describe("website addresses", () => {
  it("shows the website pages, with files that exist", async () => {
    for (const path of [
      "/",
      "/links",
      "/consult",
      "/book",
      "/winter-challenge",
      "/nutritionhandout",
      "/onlineconsultation/",
      "/OnlineConsultation",
      "/register/",
      "/studiotraining/index.html",
    ]) {
      const r = await visit(path);
      expect(r.to, path).toBeNull();
      const file = new URL(r.page!).pathname;
      expect(existsSync(join(__dirname, "../../public", file)), path).toBe(true);
    }
  });
  it("opens the links page at home, the Winter Challenge and consultation on their own pages", async () => {
    const page = async (p: string) => new URL((await visit(p)).page!).pathname;
    expect(await page("/")).toBe("/site/links.html");
    expect(await page("/winter-challenge")).toBe("/site/index.html");
    // The old Hostinger consultation form keeps its address.
    expect(await page("/onlineconsultation/")).toBe(
      "/site/onlineconsultation/index.html",
    );
    // Stripe's return address for Winter Challenge buyers still shows the thank-you.
    expect(await page("/?paid=1")).toBe("/site/index.html");
  });
  it("sends the retired offers to the free consultation, keeping campaign tags", async () => {
    for (const path of [
      "/onlineclub",
      "/OnlineClub/",
      "/bootcamp/index.html",
      "/bootcamp/chardikala_programs_hub.html",
      "/studiotraining/chardikala_programs_hub.html",
      "/chardikala_programs_hub.html",
      "/programs",
      "/programs/chardikala_inperson.html",
      "/programs/chardikala_onlineprograms.html",
      "/site/programs/online.html",
    ]) {
      const r = await visit(`${path}?utm_source=x`);
      expect(r.status, path).toBe(302);
      expect(r.to, path).toBe("https://chardikalafitness.com/consult?utm_source=x");
    }
    expect((await visit("/studiotraining")).to).toBeNull();
    // The app's own trainings are not touched.
    const app = await visit("/programs/start-here", "app.chardikalafitness.com");
    expect(app.to ?? "").not.toContain("/consult");
  });
  it("sends only sign-in and app pages to the app", async () => {
    expect((await visit("/signup?ref=A")).to).toBe(
      "https://app.chardikalafitness.com/signup?ref=A",
    );
    expect((await visit("/privacy")).to).toContain("app.chardikalafitness.com/privacy");
  });
  it("passes the old Hostinger folders through unchanged once connected", async () => {
    process.env.LEGACY_SITE_ORIGIN = "https://old.chardikalafitness.com";
    try {
      for (const p of ["/freetraining/", "/some-other-folder/page.html?x=1"]) {
        const r = await visit(p);
        expect(r.to, p).toBeNull();
        expect(r.page, p).toBe(`https://old.chardikalafitness.com${p}`);
      }
      // Our own pages, app paths and short links are unchanged.
      expect(new URL((await visit("/")).page!).pathname).toBe("/site/links.html");
      expect(new URL((await visit("/winter-challenge")).page!).pathname).toBe(
        "/site/index.html",
      );
      expect((await visit("/login")).to).toContain("app.chardikalafitness.com/login");
      expect((await visit("/dm")).status).toBe(302);
    } finally {
      delete process.env.LEGACY_SITE_ORIGIN;
    }
  });
  it("keeps an unknown address on the website", async () => {
    const r = await visit("/something-old?utm_source=x");
    expect(r.status).toBe(302);
    expect(r.to).toBe("https://chardikalafitness.com/?utm_source=x");
  });
});

describe("the join address", () => {
  it("opens without signing in, while Membership itself still asks", async () => {
    const app = "app.chardikalafitness.com";
    expect((await visit("/membership/join?o=winter", app)).to).toBeNull();
    expect((await visit("/membership/join/details", app)).to).toBeNull();
    expect((await visit("/membership", app)).to).toContain("/login");
    expect((await visit("/membership/other", app)).to).toContain("/login");
  });
});
