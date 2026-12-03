import Link from "next/link";
import { coachBlocks, type CoachInline } from "@ck/core";

const linkClass = "font-semibold text-brand underline underline-offset-2";

function Inl({ parts, onLink }: { parts: CoachInline[]; onLink?: () => void }) {
  return (
    <>
      {parts.map((p, i) =>
        p.t === "b" ? (
          <b key={i} className="font-semibold text-brand">
            {p.v}
          </b>
        ) : p.t === "link" ? (
          // The consultation page is on the website, so it is a full page load (outside the app).
          p.href.startsWith("/book-consult") ? (
            <a key={i} href={p.href} className={linkClass} onClick={onLink}>
              {p.v}
            </a>
          ) : (
            <Link key={i} href={p.href} className={linkClass} onClick={onLink}>
              {p.v}
            </Link>
          )
        ) : (
          <span key={i}>{p.v}</span>
        ),
      )}
    </>
  );
}

/** The coach's answer: a small, safe subset of Markdown (no HTML, only in-app links). */
export function CoachText({ text, onLink }: { text: string; onLink?: () => void }) {
  return (
    <div className="flex flex-col gap-2 text-[15px] leading-relaxed">
      {coachBlocks(text).map((b, i) =>
        b.type === "p" ? (
          <p key={i}>
            <Inl parts={b.inline} onLink={onLink} />
          </p>
        ) : b.type === "h" ? (
          <p key={i} className="font-semibold text-brand">
            <Inl parts={b.inline} onLink={onLink} />
          </p>
        ) : b.type === "ul" ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>
                <Inl parts={it} onLink={onLink} />
              </li>
            ))}
          </ul>
        ) : (
          <ol key={i} className="list-decimal space-y-1 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>
                <Inl parts={it} onLink={onLink} />
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}
