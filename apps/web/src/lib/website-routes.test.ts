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
      "/programs",
      "/programs/chardikala_inperson.html",
      "/programs/chardikala_onlineprograms.html",
      "/onlineconsultation",
      "/OnlineConsultation",
      "/winter-challenge",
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
    expect(await page("/onlineconsultation")).toBe("/site/consult.html");
    // Stripe's return address for Winter Challenge buyers still shows the thank-you.
    expect(await page("/?paid=1")).toBe("/site/index.html");
  });
  it("sends only sign-in and app pages to the app", async () => {
    expect((await visit("/signup?ref=A")).to).toBe(
      "https://app.chardikalafitness.com/signup?ref=A",
    );
    expect((await visit("/privacy")).to).toContain("app.chardikalafitness.com/privacy");
  });
  it("keeps an unknown address on the website", async () => {
    const r = await visit("/something-old?utm_source=x");
    expect(r.status).toBe(302);
    expect(r.to).toBe("https://chardikalafitness.com/?utm_source=x");
  });
});
