import { androidAssetLinks } from "@ck/core";

/**
 * Tells Android which app may open app.chardikalafitness.com links (Android App Links) and share
 * saved passwords. Rules and signing keys: packages/core/src/app-links.ts.
 */
export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(androidAssetLinks()), {
    headers: {
      "content-type": "application/json",
      "cache-control": "public, max-age=3600",
    },
  });
}
