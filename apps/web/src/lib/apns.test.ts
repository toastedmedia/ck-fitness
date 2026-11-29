import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { apnsJwt, pemFromEnv } = await import("./apns");

describe("apnsJwt", () => {
  it("makes an ES256 token Apple can verify with the key", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const jwt = apnsJwt(pem.replace(/\n/g, "\\n"), "KEY123", "TEAM456", 1_700_000_000);
    const [h, c, s] = jwt.split(".");
    const dec = (x: string) => JSON.parse(Buffer.from(x, "base64url").toString());
    expect(dec(h)).toEqual({ alg: "ES256", kid: "KEY123" });
    expect(dec(c)).toEqual({ iss: "TEAM456", iat: 1_700_000_000 });
    const ok = verify(
      "sha256",
      Buffer.from(`${h}.${c}`),
      { key: createPublicKey(privateKey), dsaEncoding: "ieee-p1363" },
      Buffer.from(s, "base64url"),
    );
    expect(ok).toBe(true);
  });
});

describe("pemFromEnv", () => {
  it("restores escaped line breaks", () => {
    expect(pemFromEnv("-----BEGIN\\nabc\\n-----END\n")).toBe("-----BEGIN\nabc\n-----END");
  });
});
