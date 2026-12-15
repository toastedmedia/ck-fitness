import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { fcmAssertion, fcmConfigured } = await import("./fcm");

describe("fcmAssertion", () => {
  it("makes an RS256 request Google can verify with the service account key", () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const jwt = fcmAssertion(
      {
        project_id: "p",
        client_email: "svc@p.iam.gserviceaccount.com",
        private_key: pem,
      },
      1_700_000_000,
    );
    const [h, c, s] = jwt.split(".");
    const dec = (x: string) => JSON.parse(Buffer.from(x, "base64url").toString());
    expect(dec(h)).toEqual({ alg: "RS256", typ: "JWT" });
    expect(dec(c)).toMatchObject({
      iss: "svc@p.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: 1_700_000_000,
      exp: 1_700_003_600,
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${h}.${c}`),
        createPublicKey(privateKey),
        Buffer.from(s, "base64url"),
      ),
    ).toBe(true);
  });

  it("is off until the service account is set", () => {
    delete process.env.FCM_SERVICE_ACCOUNT;
    expect(fcmConfigured()).toBe(false);
    process.env.FCM_SERVICE_ACCOUNT = "not json";
    expect(fcmConfigured()).toBe(false);
    process.env.FCM_SERVICE_ACCOUNT = JSON.stringify({ project_id: "p" });
    expect(fcmConfigured()).toBe(false);
    delete process.env.FCM_SERVICE_ACCOUNT;
  });
});
