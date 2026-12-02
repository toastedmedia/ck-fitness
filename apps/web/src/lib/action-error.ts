/**
 * When a button calls the server and the call itself fails (signal drops, an in-app browser such as
 * Gmail's cuts the request, or the page was opened before a new version went live), React would
 * otherwise replace the whole screen with "Something went wrong". Callers catch the error and show
 * this line instead, so she keeps what she typed and can simply tap the button again.
 *
 * Next.js's own signals (redirect, not found) are passed on unchanged.
 */
export const CONNECTION_MESSAGE =
  "That did not go through. Please check your connection and tap the button again. What you typed is kept.";

export function isFrameworkSignal(e: unknown): boolean {
  const digest = (e as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_");
}

/** True when the page is older than the live site (a new version went live while it was open). */
export function isStaleVersion(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return /Server Action .* was not found|failed-to-find-server-action/i.test(msg);
}
