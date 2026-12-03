import Link from "next/link";
import { coachBlocks, type CoachInline } from "@ck/core";

function Inl({ parts }: { parts: CoachInline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.t === "b" ? (
          <b key={i} className="font-semibold text-brand">
            {p.v}
          </b>
        ) : p.t === "link" ? (
          <Link
            key={i}
            href={p.href}
            className="font-semibold text-brand underline underline-offset-2"
          >
            {p.v}
          </Link>
        ) : (
          <span key={i}>{p.v}</span>
        ),
      )}
    </>
  );
}

/** The coach's answer: a small, safe subset of Markdown (no HTML, only in-app links). */
export function CoachText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 text-[15px] leading-relaxed">
      {coachBlocks(text).map((b, i) =>
        b.type === "p" ? (
          <p key={i}>
            <Inl parts={b.inline} />
          </p>
        ) : b.type === "h" ? (
          <p key={i} className="font-display text-base text-brand">
            <Inl parts={b.inline} />
          </p>
        ) : b.type === "ul" ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>
                <Inl parts={it} />
              </li>
            ))}
          </ul>
        ) : (
          <ol key={i} className="list-decimal space-y-1 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>
                <Inl parts={it} />
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}
