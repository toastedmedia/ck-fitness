import { describe, expect, it } from "vitest";
import { openWhenLoaded } from "./open-when-loaded";

function fakeWindow(readyState: string, pathname = "/home") {
  const assigned: string[] = [];
  const onLoad: Array<() => void> = [];
  const timers: Array<() => void> = [];
  const win = {
    document: { readyState },
    location: { pathname, search: "", hash: "", assign: (u: string) => assigned.push(u) },
    addEventListener: (_: "load", fn: () => void) => onLoad.push(fn),
    setTimeout: (fn: () => void) => timers.push(fn),
  };
  return { win, assigned, onLoad, timers };
}

describe("openWhenLoaded (notification taps and email links in the app)", () => {
  it("waits for a page that is still loading, so the first load is never cancelled", () => {
    const f = fakeWindow("interactive");
    openWhenLoaded("/notifications", f.win);
    expect(f.assigned).toEqual([]);
    expect(f.timers).toHaveLength(0);
    f.onLoad.forEach((fn) => fn());
    expect(f.assigned).toEqual([]); // still one tick later
    f.timers.forEach((fn) => fn());
    expect(f.assigned).toEqual(["/notifications"]);
  });

  it("opens straight after a tick when the page has already loaded", () => {
    const f = fakeWindow("complete");
    openWhenLoaded("/progress", f.win);
    expect(f.onLoad).toHaveLength(0);
    f.timers.forEach((fn) => fn());
    expect(f.assigned).toEqual(["/progress"]);
  });

  it("does not reload the page she is already on", () => {
    const f = fakeWindow("complete", "/home");
    openWhenLoaded("/home", f.win);
    f.timers.forEach((fn) => fn());
    expect(f.assigned).toEqual([]);
  });
});
