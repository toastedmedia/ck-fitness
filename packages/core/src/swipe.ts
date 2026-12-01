/**
 * Swipe navigation in the iPhone app (new design). On a tab page, swiping left opens the next tab
 * and swiping right the previous one. On any other page, swiping right goes back one level
 * (lesson -> its training -> Trainings). Short, slow or mostly vertical moves are ignored, so
 * scrolling never changes page.
 */
export const SWIPE_MIN_PX = 70;
export const SWIPE_MAX_MS = 650;

/** The page one level up: drop the last part of the address; top-level pages go to Home. */
export function parentPath(path: string): string {
  const parts = path.split("?")[0].split("/").filter(Boolean);
  if (parts.length <= 1) return "/home";
  return `/${parts.slice(0, -1).join("/")}`;
}

export function swipeTarget(input: {
  path: string;
  dx: number;
  dy: number;
  ms: number;
  tabs: readonly string[];
}): string | null {
  const { path, dx, dy, ms, tabs } = input;
  if (Math.abs(dx) < SWIPE_MIN_PX || ms > SWIPE_MAX_MS) return null;
  if (Math.abs(dy) > Math.abs(dx) * 0.6) return null;
  const tab = tabs.indexOf(path);
  if (tab >= 0) {
    const next = dx < 0 ? tab + 1 : tab - 1;
    return next >= 0 && next < tabs.length ? tabs[next] : null;
  }
  return dx > 0 ? parentPath(path) : null;
}
