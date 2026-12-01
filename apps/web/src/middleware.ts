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
const SITE_PAGES: Record<string, string> = {
  "/": "/site/index.html",
  "/links": "/site/links.html",
  "/consult": "/site/consult.html",
  "/book": "/site/consult.html",
  "/index.html": "/site/index.html",
  // The older website pages (in-person and online programs).
  "/programs": "/site/programs/index.html",
  "/programs/index.html": "/site/programs/index.html",
  "/programs/chardikala_inperson.html": "/site/programs/inperson.html",
  "/programs/chardikala_onlineprograms.html": "/site/programs/online.html",
};
/** Addresses on the website domain that belong to the app (old emails and bookmarks). */
const APP_PATHS =
  /^\/(signup|login|forgot-password|reset-password|auth|privacy|terms|support|home|onboarding|membership|accountability|profile|progress|notifications|community|nutrition|admin|api|booking|dev)(\/|$)/i;

export function middleware(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").split(":")[0];
  if (WEBSITE.test(host)) {
    const path = request.nextUrl.pathname;
    const short = SHORT_LINKS[path.replace(/\/$/, "").toLowerCase()];
    if (short) return NextResponse.redirect(short, 302);
    const page = SITE_PAGES[path.replace(/\/$/, "") || "/"];
    if (page) {
      const url = request.nextUrl.clone();
      url.pathname = page;
      return NextResponse.rewrite(url);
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
    return NextResponse.redirect(new URL(`/${request.nextUrl.search}`, request.url), 302);
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icon.png|apple-icon.png|.*\\.(?:svg|png|jpg|jpeg|webp|ico|mp4|js)$).*)",
  ],
};
