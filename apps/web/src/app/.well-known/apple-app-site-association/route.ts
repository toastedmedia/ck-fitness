import { appleAppSiteAssociation } from "@ck/core";

/**
 * Tells iOS which app.chardikalafitness.com links open the installed iPhone app (universal links) and
 * that the app may use saved passwords for this site. Apple fetches it through its CDN, so a change
 * can take a day or so to reach phones. Rules: packages/core/src/app-links.ts.
 */
export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(appleAppSiteAssociation()), {
    headers: {
      "content-type": "application/json",
      "cache-control": "public, max-age=3600",
    },
  });
}
