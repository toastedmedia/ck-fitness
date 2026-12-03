import { describe, expect, it } from "vitest";
import {
  ANDROID_LINK_PREFIXES,
  IOS_APP_STORE_ID,
  androidAssetLinks,
  appLinkPath,
  appleAppSiteAssociation,
  opensInApp,
} from "./app-links";

const A = "https://app.chardikalafitness.com";

describe("opensInApp", () => {
  it("opens email confirmation and password links in the app", () => {
    expect(
      opensInApp(`${A}/auth/confirm?token_hash=abc&type=email&next=/onboarding`),
    ).toBe(true);
    expect(
      opensInApp(`${A}/auth/confirm?token_hash=abc&type=recovery&next=/reset-password`),
    ).toBe(true);
  });
  it("opens member pages and tracked email buttons in the app", () => {
    expect(opensInApp(`${A}/home`)).toBe(true);
    expect(opensInApp(`${A}/programs/winter-challenge`)).toBe(true);
    expect(opensInApp(`${A}/accountability/checkin?week=last`)).toBe(true);
    expect(opensInApp(`${A}/api/email/click?u=x&s=y`)).toBe(true);
    expect(opensInApp(`${A}/`)).toBe(true);
  });
  it("keeps billing, admin, booking, server endpoints and ?web=1 in the browser", () => {
    expect(opensInApp(`${A}/membership`)).toBe(false);
    expect(opensInApp(`${A}/membership?rejoin=1`)).toBe(false);
    expect(opensInApp(`${A}/admin/users`)).toBe(false);
    expect(opensInApp(`${A}/booking/tok123`)).toBe(false);
    expect(opensInApp(`${A}/api/stripe/checkout`)).toBe(false);
    expect(opensInApp(`${A}/api/email/unsubscribe?c=lead`)).toBe(false);
    expect(opensInApp(`${A}/home?web=1`)).toBe(false);
  });
  it("never claims the website or other hosts", () => {
    expect(opensInApp("https://chardikalafitness.com/links")).toBe(false);
    expect(opensInApp("http://app.chardikalafitness.com/home")).toBe(false);
    expect(opensInApp("not a url")).toBe(false);
  });
});

describe("appleAppSiteAssociation", () => {
  it("names the app for links and saved passwords", () => {
    const f = appleAppSiteAssociation();
    expect(f.applinks.details[0].appIDs).toEqual([
      "AXHBG6UX98.com.chardikalafitness.app",
    ]);
    expect(f.webcredentials.apps).toEqual(["AXHBG6UX98.com.chardikalafitness.app"]);
    expect(f.applinks.details[0].components.at(-1)).toMatchObject({ "/": "/*" });
  });
});

describe("appLinkPath", () => {
  it("returns the path, query and hash for our host", () => {
    expect(appLinkPath(`${A}/auth/confirm?token_hash=a&type=email#x`)).toBe(
      "/auth/confirm?token_hash=a&type=email#x",
    );
  });
  it("ignores other hosts, other schemes and junk", () => {
    expect(appLinkPath("https://evil.example/auth/confirm")).toBeNull();
    expect(appLinkPath("capacitor://localhost/home")).toBeNull();
    expect(appLinkPath("https://app.chardikalafitness.com.evil.example/home")).toBeNull();
    expect(appLinkPath(42)).toBeNull();
    expect(appLinkPath("")).toBeNull();
  });
});

describe("IOS_APP_STORE_ID", () => {
  it("is the live App Store id used by the Smart App Banner", () => {
    expect(IOS_APP_STORE_ID).toBe("6822478487");
  });
});

describe("Android app links", () => {
  it("names the package, the signing key and never the billing pages", () => {
    const [entry] = androidAssetLinks();
    expect(entry.target.package_name).toBe("com.chardikalafitness.app");
    expect(entry.target.sha256_cert_fingerprints.length).toBeGreaterThan(0);
    for (const fp of entry.target.sha256_cert_fingerprints)
      expect(fp).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    expect(ANDROID_LINK_PREFIXES).toContain("/auth");
    expect(
      ANDROID_LINK_PREFIXES.some(
        (p) => p.startsWith("/membership") || p.startsWith("/admin"),
      ),
    ).toBe(false);
  });
});
