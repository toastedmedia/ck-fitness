import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "./lib/supabase/middleware";

/** The public website lives on chardikalafitness.com (and www); the app on app.chardikalafitness.com. */
const WEBSITE = /^(www\.)?chardikalafitness\.com$/i;
/**
 * Short links for Instagram etc.: chardikalafitness.com/dm -> the free app sign-up with UTM tags,
 * so Google Analytics shows "instagram / dm" (Reports -> Acquisition -> Traffic acquisition).
 * Temporary (302) redirects, so a destination can be changed later.
 */
const APP_SIGNUP = "https://app.chardikalafitness.com/signup";
const LINKS_PAGE = "https://chardikalafitness.com/links";
const SHORT_LINKS: Record<string, string> = {
  // Instagram DMs -> straight to the free app sign-up.
  "/dm": `${APP_SIGNUP}?utm_source=instagram&utm_medium=dm&utm_campaign=ig_dm`,
  // Instagram bio and stories -> the links page (book a call, WhatsApp, app, challenge).
  "/bio": `${LINKS_PAGE}?utm_source=instagram&utm_medium=bio&utm_campaign=ig_bio`,
  "/story": `${LINKS_PAGE}?utm_source=instagram&utm_medium=story&utm_campaign=ig_story`,
};
const WINTER_PAGE = "/site/index.html";
/** Folders from the old Hostinger site, kept at their addresses (files in public/site/<folder>/). */
const HOSTINGER_FOLDERS = [
  "bootcamp",
  "nutritionhandout",
  "onlineclub",
  "onlineconsultation",
  "register",
  "studiotraining",
];
const SITE_PAGES: Record<string, string> = {
  // The home address opens the links page (book a consultation, Winter Challenge, app, WhatsApp).
  "/": "/site/links.html",
  "/links": "/site/links.html",
  "/consult": "/site/consult.html",
  "/book": "/site/consult.html",
  "/online-consultation": "/site/consult.html",
  "/consultation": "/site/consult.html",
  // The 30-Day Winter Fitness Challenge has its own page.
  "/winter-challenge": WINTER_PAGE,
  "/winter": WINTER_PAGE,
  "/winterchallenge": WINTER_PAGE,
  "/index.html": WINTER_PAGE,
  // The pages that lived in folders on Hostinger, at the same addresses (copied 2026-12-05).
  ...Object.fromEntries(
    HOSTINGER_FOLDERS.flatMap((f) => [
      [`/${f}`, `/site/${f}/index.html`],
      [`/${f}/index.html`, `/site/${f}/index.html`],
    ]),
  ),
  // Their "All programs" link pointed to a page that no longer existed; it opens the programs page.
  "/bootcamp/chardikala_programs_hub.html": "/site/programs/index.html",
  "/studiotraining/chardikala_programs_hub.html": "/site/programs/index.html",
  "/chardikala_programs_hub.html": "/site/programs/index.html",
  // The older website pages (in-person and online programs).
  "/programs": "/site/programs/index.html",
  "/programs/index.html": "/site/programs/index.html",
  "/programs/chardikala_inperson.html": "/site/programs/inperson.html",
  "/programs/chardikala_onlineprograms.html": "/site/programs/online.html",
};
/**
 * The older website still lives on Hostinger (folders such as /bootcamp, /freetraining,
 * /nutritionhandout, /onlineclub, /onlineconsultation, /register, /studiotraining). The domain now
 * points to Vercel, so any address the website does not know is passed through, unchanged, to the
 * Hostinger copy at LEGACY_SITE_ORIGIN (for example https://old.chardikalafitness.com, a Hostinger
 * subdomain that serves the same public_html). Visitors keep the chardikalafitness.com address.
 */
export function legacyOrigin(): string | null {
  const v = (process.env.LEGACY_SITE_ORIGIN ?? "").trim().replace(/\/$/, "");
  return /^https:\/\/[a-z0-9.-]+$/i.test(v) ? v : null;
}
/** Addresses on the website domain that belong to the app (old emails and bookmarks). */
const APP_PATHS =
  /^\/(signup|login|forgot-password|reset-password|auth|privacy|terms|support|home|onboarding|membership|accountability|profile|progress|notifications|community|nutrition|admin|api|booking|dev)(\/|$)/i;

export function middleware(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").split(":")[0];
  if (WEBSITE.test(host)) {
    const path = request.nextUrl.pathname;
    const short = SHORT_LINKS[path.replace(/\/$/, "").toLowerCase()];
    if (short) return NextResponse.redirect(short, 302);
    const key = path.replace(/\/$/, "").toLowerCase() || "/";
    // Stripe sends Winter Challenge buyers back to "/?paid=1": show them the challenge's thank-you.
    const legacy = legacyOrigin();
    const page =
      key === "/" && request.nextUrl.searchParams.get("paid") === "1"
        ? WINTER_PAGE
        : SITE_PAGES[key];
    if (page) {
      // A fresh address (not a copy) so "/bootcamp/" does not become ".../index.html/".
      return NextResponse.rewrite(
        new URL(`${page}${request.nextUrl.search}`, request.url),
      );
    }
    // Website files and the tracking endpoint stay on the website.
    if (
      path.startsWith("/site/") ||
      path === "/api/meta-capi" ||
      path.startsWith("/api/booking")
    )
      return NextResponse.next();
    // Sign-in and app pages belong to the app. Anything unknown stays on the website (home page):
    // never silently send a website visitor into the app. Temporary (302) so browsers do not keep it.
    if (APP_PATHS.test(path))
      return NextResponse.redirect(
        new URL(`${path}${request.nextUrl.search}`, "https://app.chardikalafitness.com"),
        302,
      );
    // Anything else: the Hostinger folders (same address), or the home page if not connected.
    if (legacy)
      return NextResponse.rewrite(new URL(`${path}${request.nextUrl.search}`, legacy));
    return NextResponse.redirect(new URL(`/${request.nextUrl.search}`, request.url), 302);
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icon.png|apple-icon.png|.*\\.(?:svg|png|jpg|jpeg|webp|ico|mp4|js|wasm|task)$).*)",
  ],
};
