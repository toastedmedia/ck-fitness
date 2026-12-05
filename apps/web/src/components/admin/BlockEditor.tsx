"use client";
import { useEffect, useRef, useState } from "react";
import { bodyToEditorBlocks, editorBlocksToBody, type EditorBlock } from "@ck/core";
import { aInput } from "@/components/admin/ui";

const KINDS: {
  kind: EditorBlock["kind"];
  label: string;
  icon: string;
  make: () => EditorBlock;
}[] = [
  {
    kind: "text",
    label: "Text",
    icon: "M4 6h16M4 11h16M4 16h10",
    make: () => ({ kind: "text", text: "" }),
  },
  {
    kind: "title",
    label: "Section title",
    icon: "M6 4v16M18 4v16M6 12h12",
    make: () => ({ kind: "title", text: "" }),
  },
  {
    kind: "list",
    label: "Ticked list",
    icon: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
    make: () => ({ kind: "list", items: ["", "", ""] }),
  },
  {
    kind: "offer",
    label: "Offer box",
    icon: "M4 6h16v4a2 2 0 000 4v4H4v-4a2 2 0 000-4zM10 9v6",
    make: () => ({ kind: "offer", label: "This week only", big: "", line: "", code: "" }),
  },
  {
    kind: "cards",
    label: "3 cards",
    icon: "M3 6h5v12H3zM9.5 6h5v12h-5zM16 6h5v12h-5z",
    make: () => ({
      kind: "cards",
      items: [
        { title: "", text: "" },
        { title: "", text: "" },
        { title: "", text: "" },
      ],
    }),
  },
];
const NAME: Record<EditorBlock["kind"], string> = {
  text: "Text",
  title: "Section title",
  list: "Ticked list",
  offer: "Offer box",
  cards: "3 cards",
};

function Icon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/**
 * The message as blocks you add, edit, move and delete. It writes the same plain text the email
 * has always used (into a hidden "body" field), so every older email still opens here.
 */
export function BlockEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (body: string) => void;
}) {
  const [blocks, setBlocks] = useState<EditorBlock[]>(() => {
    const b = bodyToEditorBlocks(value);
    return b.length ? b : [{ kind: "text", text: "" }];
  });
  const [sel, setSel] = useState(0);
  const last = useRef(value);
  // When a template replaces the whole message, start again from it.
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      const b = bodyToEditorBlocks(value);
      setBlocks(b.length ? b : [{ kind: "text", text: "" }]);
      setSel(0);
    }
  }, [value]);
  const commit = (next: EditorBlock[]) => {
    setBlocks(next);
    const body = editorBlocksToBody(next);
    last.current = body;
    onChange(body);
  };
  const update = (i: number, b: EditorBlock) =>
    commit(blocks.map((x, k) => (k === i ? b : x)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
    setSel(j);
  };
  const add = (make: () => EditorBlock) => {
    const at = Math.min(sel + 1, blocks.length);
    commit([...blocks.slice(0, at), make(), ...blocks.slice(at)]);
    setSel(at);
  };
  const remove = (i: number) => {
    const next = blocks.filter((_, k) => k !== i);
    commit(next.length ? next : [{ kind: "text", text: "" }]);
    setSel(Math.max(0, i - 1));
  };
  const small = `${aInput} mt-1`;

  return (
    <div className="grid gap-3">
      <ol className="grid gap-2">
        {blocks.map((b, i) => (
          <li
            key={i}
            className={`rounded-2xl border bg-white p-3 ${sel === i ? "border-accent shadow-[0_0_0_2px_rgba(199,154,59,0.25)]" : "border-[#e6e9f0]"}`}
            onFocusCapture={() => setSel(i)}
            onClick={() => setSel(i)}
          >
            <div className="mb-1 flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                {NAME[b.kind]}
              </span>
              <span className="ml-auto flex gap-1">
                <button
                  type="button"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label="Move up"
                  className="grid size-7 place-items-center rounded-lg bg-page text-xs font-bold text-brand disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  disabled={i === blocks.length - 1}
                  aria-label="Move down"
                  className="grid size-7 place-items-center rounded-lg bg-page text-xs font-bold text-brand disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => remove(i)}
                  aria-label="Delete block"
                  className="grid size-7 place-items-center rounded-lg bg-page text-xs font-bold text-danger"
                >
                  ✕
                </button>
              </span>
            </div>
            {b.kind === "text" ? (
              <textarea
                aria-label="Text"
                rows={3}
                value={b.text}
                onChange={(e) => update(i, { ...b, text: e.target.value })}
                placeholder="Write a short paragraph. {{name}} becomes their first name."
                className={`${aInput} py-2`}
              />
            ) : b.kind === "title" ? (
              <input
                aria-label="Section title"
                value={b.text}
                onChange={(e) => update(i, { ...b, text: e.target.value })}
                placeholder="A short title"
                className={aInput}
              />
            ) : b.kind === "list" ? (
              <div className="grid gap-1.5">
                {b.items.map((it, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <span className="text-success" aria-hidden="true">
                      ✓
                    </span>
                    <input
                      aria-label={`Point ${k + 1}`}
                      value={it}
                      onChange={(e) =>
                        update(i, {
                          ...b,
                          items: b.items.map((x, n) => (n === k ? e.target.value : x)),
                        })
                      }
                      className={aInput}
                    />
                    <button
                      type="button"
                      aria-label="Remove point"
                      onClick={() =>
                        update(i, { ...b, items: b.items.filter((_, n) => n !== k) })
                      }
                      className="text-xs text-muted"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => update(i, { ...b, items: [...b.items, ""] })}
                  className="justify-self-start text-xs font-bold text-brand underline"
                >
                  + Add a point
                </button>
              </div>
            ) : b.kind === "offer" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-xs font-bold text-brand">
                  Small label
                  <input
                    value={b.label}
                    onChange={(e) => update(i, { ...b, label: e.target.value })}
                    className={small}
                  />
                </label>
                <label className="text-xs font-bold text-brand">
                  Big words
                  <input
                    value={b.big}
                    onChange={(e) => update(i, { ...b, big: e.target.value })}
                    placeholder="50% off joining"
                    className={small}
                  />
                </label>
                <label className="text-xs font-bold text-brand">
                  One short line
                  <input
                    value={b.line}
                    onChange={(e) => update(i, { ...b, line: e.target.value })}
                    className={small}
                  />
                </label>
                <label className="text-xs font-bold text-brand">
                  Code (optional)
                  <input
                    value={b.code}
                    onChange={(e) => update(i, { ...b, code: e.target.value })}
                    className={small}
                  />
                </label>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-3">
                {b.items.map((c, k) => (
                  <div key={k} className="grid gap-1">
                    <input
                      aria-label={`Card ${k + 1} title`}
                      value={c.title}
                      placeholder="Title"
                      onChange={(e) =>
                        update(i, {
                          ...b,
                          items: b.items.map((x, n) =>
                            n === k ? { ...x, title: e.target.value } : x,
                          ),
                        })
                      }
                      className={aInput}
                    />
                    <input
                      aria-label={`Card ${k + 1} text`}
                      value={c.text}
                      placeholder="Short line"
                      onChange={(e) =>
                        update(i, {
                          ...b,
                          items: b.items.map((x, n) =>
                            n === k ? { ...x, text: e.target.value } : x,
                          ),
                        })
                      }
                      className={aInput}
                    />
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div>
        <p className="mb-1.5 text-xs font-bold text-brand">
          Add a block under the selected one
        </p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              onClick={() => add(k.make)}
              className="flex flex-col items-center gap-1 rounded-xl border border-[#e6e9f0] bg-white px-2 py-2.5 text-[11px] font-bold text-brand hover:border-accent"
            >
              <span className="text-[#5B4BD6]">
                <Icon d={k.icon} />
              </span>
              {k.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
