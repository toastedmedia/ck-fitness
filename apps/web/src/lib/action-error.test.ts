import { describe, expect, it } from "vitest";
import { isFrameworkSignal, isStaleVersion } from "./action-error";

describe("action errors", () => {
  it("passes Next.js redirects and not-found on", () => {
    expect(
      isFrameworkSignal(
        Object.assign(new Error("x"), { digest: "NEXT_REDIRECT;replace;/login;307;" }),
      ),
    ).toBe(true);
    expect(
      isFrameworkSignal(
        Object.assign(new Error("x"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" }),
      ),
    ).toBe(true);
  });
  it("treats network and server failures as retryable", () => {
    expect(isFrameworkSignal(new TypeError("Load failed"))).toBe(false);
    expect(isFrameworkSignal(Object.assign(new Error("x"), { digest: "123456" }))).toBe(
      false,
    );
    expect(isFrameworkSignal(null)).toBe(false);
  });
  it("spots a page left open across a new version", () => {
    expect(
      isStaleVersion(new Error('Server Action "abc123" was not found on the server.')),
    ).toBe(true);
    expect(isStaleVersion(new TypeError("Failed to fetch"))).toBe(false);
  });
});
