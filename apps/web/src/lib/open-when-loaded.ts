/**
 * Opens one of our own pages with a full page load from inside the iPhone app, but only once the page
 * on screen has finished loading.
 *
 * Why: when a notification tap or an email link starts the app from closed, its handler runs while the
 * first page is still loading. A new page load at that moment cancels the first one, WebKit reports the
 * cancelled load as a failure, and Capacitor answers ANY failed load with its "You appear to be offline"
 * screen (seen 2026-12-21: tapping a coach push opened the offline screen instead of the app).
 * Waiting for the "load" event (plus one tick, so the app shell hears the load finish first) avoids it.
 */
type Win = {
  document: { readyState: string };
  location: {
    pathname: string;
    search: string;
    hash: string;
    assign: (url: string) => void;
  };
  addEventListener: (type: "load", fn: () => void, opts: { once: true }) => void;
  setTimeout: (fn: () => void, ms: number) => unknown;
};

/** Delay after the load event before navigating (lets the native side finish its own bookkeeping). */
export const AFTER_LOAD_MS = 150;

export function openWhenLoaded(path: string, win: Win = window as unknown as Win): void {
  const go = () => {
    const here = `${win.location.pathname}${win.location.search}${win.location.hash}`;
    if (path !== here) win.location.assign(path);
  };
  const later = () => void win.setTimeout(go, AFTER_LOAD_MS);
  if (win.document.readyState === "complete") later();
  else win.addEventListener("load", later, { once: true });
}
