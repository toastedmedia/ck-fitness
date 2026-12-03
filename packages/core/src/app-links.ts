/**
 * Universal links (iPhone app 1.0.2 build 18 and later): a tap on an app.chardikalafitness.com link in an
 * email or message opens the installed iPhone app on that page; without the app it opens the browser as
 * before. Apple reads which addresses open the app from /.well-known/apple-app-site-association.
 *
 * Billing and purchase pages, Admin, the public booking page and the website stay in the browser
 * (App Store rule: nothing sold or linked for purchase inside the app). Adding `?web=1` to any link
 * forces the browser.
 */

export const APP_HOST = "app.chardikalafitness.com";
export const IOS_TEAM_ID = "AXHBG6UX98";
export const IOS_BUNDLE_ID = "com.chardikalafitness.app";
/** App Store id (apps.apple.com/app/chardikala-fitness/id6822478487), used by the Smart App Banner. */
export const IOS_APP_STORE_ID = "6822478487";

type Component = {
  "/"?: string;
  "?"?: Record<string, string>;
  exclude?: boolean;
  comment: string;
};

/** First match wins, so exclusions come before the catch-all. */
export const APP_LINK_RULES: Component[] = [
  { "?": { web: "1" }, exclude: true, comment: "?web=1 forces the browser" },
  { "/": "/membership*", exclude: true, comment: "billing stays on the web" },
  { "/": "/admin*", exclude: true, comment: "staff portal" },
  { "/": "/booking/*", exclude: true, comment: "public consultation booking page" },
  { "/": "/dev*", exclude: true, comment: "developer pages" },
  { "/": "/site/*", exclude: true, comment: "website files" },
  {
    "/": "/api/email/click*",
    comment: "tracked email buttons open the app, then redirect",
  },
  {
    "/": "/api/*",
    exclude: true,
    comment: "other server endpoints (Stripe, unsubscribe, ...)",
  },
  { "/": "/*", comment: "every other app page, including /auth/confirm email links" },
];

/** The JSON Apple downloads (via its CDN) when the app is installed or updated. */
export function appleAppSiteAssociation(teamId = IOS_TEAM_ID, bundleId = IOS_BUNDLE_ID) {
  const appID = `${teamId}.${bundleId}`;
  return {
    applinks: { details: [{ appIDs: [appID], components: APP_LINK_RULES }] },
    // Lets iCloud Keychain offer and save the member's password inside the app (Password AutoFill).
    webcredentials: { apps: [appID] },
  };
}

function globMatch(pattern: string, path: string): boolean {
  const re = new RegExp(
    `^${pattern
      .split("*")
      .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}$`,
  );
  return re.test(path);
}

/** Mirrors Apple's matching for our rules: would this address open the app? (Used by tests and docs.) */
export function opensInApp(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.hostname !== APP_HOST) return false;
  for (const rule of APP_LINK_RULES) {
    const pathOk = rule["/"] === undefined || globMatch(rule["/"], u.pathname);
    const queryOk =
      rule["?"] === undefined ||
      Object.entries(rule["?"]).every(([k, v]) => u.searchParams.get(k) === v);
    if (pathOk && queryOk) return !rule.exclude;
  }
  return false;
}

/**
 * The page to show inside the app for a link the phone handed to it, or null to ignore it.
 * Only our own host over https; the result is always a same-site path (never another site).
 */
export function appLinkPath(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 4000) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== APP_HOST) return null;
  const path = `${u.pathname}${u.search}${u.hash}`;
  return path.startsWith("/") && !path.startsWith("//") ? path : null;
}

/* ------------------------------------------------------------------ Android */
export const ANDROID_PACKAGE = "com.chardikalafitness.app";
/**
 * Signing certificates allowed to open app links: the Android test builds' key (GitHub Actions keeps one
 * debug key in its cache; the "Android test app" run prints its SHA-256). Add the Google Play
 * app-signing key here when the app is on Play.
 */
export const ANDROID_CERT_SHA256: string[] = [
  // Android test builds (GitHub Actions cache key ck-android-test-keystore-v2), 2026-12-03.
  "F8:5D:9E:30:1B:D4:72:8D:0A:4A:34:48:BC:B9:FC:AC:B2:87:4B:7F:1D:86:0E:A3:E0:6A:18:0C:B9:C8:98:F7",
];
/** Paths that open the Android app (Android cannot exclude paths, so it lists the app pages instead). */
export const ANDROID_LINK_PREFIXES = [
  "/auth",
  "/home",
  "/programs",
  "/progress",
  "/accountability",
  "/profile",
  "/notifications",
  "/coach",
  "/help",
  "/nutrition",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/onboarding",
  "/api/email/click",
];

/** /.well-known/assetlinks.json: lets Android open our links in the app and share saved passwords. */
export function androidAssetLinks(pkg = ANDROID_PACKAGE, certs = ANDROID_CERT_SHA256) {
  return [
    {
      relation: [
        "delegate_permission/common.handle_all_urls",
        "delegate_permission/common.get_login_creds",
      ],
      target: {
        namespace: "android_app",
        package_name: pkg,
        sha256_cert_fingerprints: certs,
      },
    },
  ];
}
