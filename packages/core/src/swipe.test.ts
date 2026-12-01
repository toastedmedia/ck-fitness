import { describe, expect, it } from "vitest";
import { parentPath, swipeTarget } from "./swipe";

const tabs = ["/home", "/programs", "/progress", "/accountability"];
const s = (path: string, dx: number, dy = 0, ms = 250) =>
  swipeTarget({ path, dx, dy, ms, tabs });

describe("swipeTarget", () => {
  it("moves to the next and previous tab", () => {
    expect(s("/home", -120)).toBe("/programs");
    expect(s("/progress", 120)).toBe("/programs");
  });
  it("stops at the first and last tab", () => {
    expect(s("/home", 120)).toBeNull();
    expect(s("/accountability", -120)).toBeNull();
  });
  it("goes back one level from a detail page", () => {
    expect(s("/programs/twelve-week/abc", 120)).toBe("/programs/twelve-week");
    expect(s("/programs/twelve-week", 120)).toBe("/programs");
    expect(s("/notifications", 120)).toBe("/home");
    expect(s("/programs/twelve-week", -120)).toBeNull();
  });
  it("ignores short, slow and mostly vertical moves", () => {
    expect(s("/home", -40)).toBeNull();
    expect(s("/home", -120, 0, 900)).toBeNull();
    expect(s("/home", -120, 100)).toBeNull();
  });
});

describe("parentPath", () => {
  it("drops the last part, top level goes Home", () => {
    expect(parentPath("/accountability/checkin")).toBe("/accountability");
    expect(parentPath("/profile")).toBe("/home");
    expect(parentPath("/progress/photos?x=1")).toBe("/progress");
  });
});
