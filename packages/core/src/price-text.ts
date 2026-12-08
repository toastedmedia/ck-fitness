/**
 * Prices are shown with the cents smaller, just beside the dollars: $199.99 reads as $199 with a
 * small ".99" (owner, 2026-12-08). Works on any text, so emails and pages need no special markup.
 */

/** "$199.99", "$1,249.98": the dollars and the two cents digits. */
const PRICE_RE = /\$(\d[\d,]*)\.(\d{2})(?!\d)/g;

export type PricePart = string | { dollars: string; cents: string };

/** Splits text into plain parts and prices, for rendering the cents small. */
export function splitPrices(text: string): PricePart[] {
  const out: PricePart[] = [];
  let last = 0;
  for (const m of text.matchAll(PRICE_RE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push({ dollars: `$${m[1]}`, cents: `.${m[2]}` });
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Inline style for the small cents in emails (email clients ignore classes). */
export const SMALL_CENTS_STYLE = "font-size:0.6em;vertical-align:0.55em;line-height:0";

/** For already-escaped email HTML text: puts the cents of every price in a small raised span. */
export function smallCentsHtml(html: string): string {
  return html.replace(PRICE_RE, `$$$1<span style="${SMALL_CENTS_STYLE}">.$2</span>`);
}
