import { describe, expect, it } from "vitest";
import { fcmMessage, isDeadFcmToken, isFcmToken, pushPlatformOf } from "./fcm";

const android = `${"a".repeat(22)}:APA91b${"X".repeat(130)}`;
const apple = "a".repeat(64);

describe("Android push rules", () => {
  it("accepts a real-looking FCM token and rejects junk", () => {
    expect(isFcmToken(android)).toBe(true);
    expect(isFcmToken("short")).toBe(false);
    expect(isFcmToken(`${android} `)).toBe(false);
    expect(isFcmToken(123)).toBe(false);
    expect(isFcmToken("x".repeat(250))).toBe(false);
  });

  it("tells Apple and Android tokens apart", () => {
    expect(pushPlatformOf(apple)).toBe("ios");
    expect(pushPlatformOf(android)).toBe("android");
  });

  it("builds the message with a safe link", () => {
    const m = fcmMessage(android, {
      title: "Hi",
      body: "There",
      link: "https://evil.example",
    });
    expect(m.message.token).toBe(android);
    expect(m.message.data.link).toBe("/notifications");
    expect(fcmMessage(android, { title: "Hi", link: "/home" }).message.data.link).toBe(
      "/home",
    );
    expect(m.message.notification.body).toBe("There");
  });

  it("forgets tokens Google says are gone", () => {
    expect(isDeadFcmToken(404)).toBe(true);
    expect(isDeadFcmToken(400, "INVALID_ARGUMENT")).toBe(true);
    expect(isDeadFcmToken(400, "OTHER")).toBe(false);
    expect(isDeadFcmToken(500)).toBe(false);
  });
});
