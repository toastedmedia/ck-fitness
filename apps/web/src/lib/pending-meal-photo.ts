/** Where "Log meal" leaves the photo it just took, for the next screen to estimate. Browser only, never stored on a server. */
export const PENDING_MEAL_PHOTO = "ck-pending-meal-photo";
/** A photo older than this is ignored, so an old one never gets scanned by surprise. */
export const PENDING_MAX_AGE_MS = 15 * 60_000;

export function dataUrlToBlob(dataUrl: string): Blob | null {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  const bytes = atob(m[2]!);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes.charCodeAt(i);
  return new Blob([out], { type: m[1] });
}
