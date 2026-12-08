import { splitPrices } from "@ck/core";

/** Shows text with every price's cents small and raised beside the dollars ($199.99 -> $199 .99). */
export function PriceText({ children }: { children: string }) {
  return (
    <>
      {splitPrices(children).map((p, i) =>
        typeof p === "string" ? (
          p
        ) : (
          <span key={i} className="whitespace-nowrap">
            {p.dollars}
            <span className="align-[0.55em] text-[0.6em] leading-none">{p.cents}</span>
          </span>
        ),
      )}
    </>
  );
}
