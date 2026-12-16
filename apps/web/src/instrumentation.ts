import * as Sentry from "@sentry/nextjs";
import { baseOptions } from "@/lib/sentry-options";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    Sentry.init(baseOptions);
  }
}

type RequestErrorArgs = Parameters<typeof Sentry.captureRequestError>;

/**
 * A page or API failed on the server: Sentry (when its key is set) and our own Site health list,
 * which emails owners and admins about a new kind of fault. Never throws.
 */
export async function onRequestError(...args: RequestErrorArgs) {
  Sentry.captureRequestError(...args);
  // Written as one "if" so the edge bundle leaves the server-only code out.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const [error, request] = args;
      const { recordServerError } = await import("@/lib/site-health");
      await recordServerError({
        message:
          error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        path: request.path,
        method: request.method,
      });
    } catch {
      /* never let error reporting cause another error */
    }
  }
}
