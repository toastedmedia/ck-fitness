"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { moveLead } from "@/app/admin/leads/actions";

export interface BoardCard {
  id: string;
  name: string;
  meta: string;
  stage: string;
  phone: string | null;
  tags: string[];
  consult: string | null;
  followUpDue: boolean;
}

const digits = (p: string | null) => (p ?? "").replace(/\D/g, "");

/**
 * The Leads pipeline. Drag a card to another column to change its stage (saved at once); click a name
 * to open the lead in a popup. Keyboard and touch: open the lead and use Stage in the popup.
 */
export function LeadBoard({
  stages,
  cards: initial,
  leadHref,
}: {
  stages: { key: string; label: string }[];
  cards: BoardCard[];
  /** Board address plus "lead=" ready for an id, e.g. "/admin/leads?view=board&lead=". */
  leadHref: string;
}) {
  const router = useRouter();
  const [cards, setCards] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => setCards(initial), [initial]);

  async function drop(stage: string) {
    const id = dragId;
    setOver(null);
    setDragId(null);
    if (!id) return;
    const card = cards.find((c) => c.id === id);
    if (!card || card.stage === stage) return;
    const before = card.stage;
    setCards((cs) => cs.map((c) => (c.id === id ? { ...c, stage } : c)));
    const label = stages.find((s) => s.key === stage)?.label ?? stage;
    const r = await moveLead(id, stage).catch(() => ({ ok: false }));
    if (!r.ok) {
      setCards((cs) => cs.map((c) => (c.id === id ? { ...c, stage: before } : c)));
      setMsg(`Could not move ${card.name}. Try again.`);
      return;
    }
    setMsg(`${card.name} moved to ${label}.`);
    router.refresh();
  }

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {msg}
      </p>
      {msg ? (
        <p className="text-xs font-bold text-success" aria-hidden="true">
          {msg}
        </p>
      ) : null}
      <div className="-mx-4 overflow-x-auto px-4 pb-3 md:mx-0 md:px-0">
        <div className="flex gap-3">
          {stages.map((s) => {
            const col = cards.filter((c) => c.stage === s.key);
            return (
              <section
                key={s.key}
                aria-label={s.label}
                onDragOver={(e) => {
                  if (!dragId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (over !== s.key) setOver(s.key);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void drop(s.key);
                }}
                className={`flex w-[248px] shrink-0 flex-col rounded-card p-2 transition-colors ${over === s.key ? "bg-brand-soft ring-2 ring-accent" : "bg-page"}`}
              >
                <h2 className="flex items-center justify-between px-1 pb-2 text-sm font-bold text-brand">
                  {s.label}
                  <span className="rounded-full bg-surface px-2 text-xs text-muted">
                    {col.length}
                  </span>
                </h2>
                <ul className="grid min-h-24 content-start gap-2">
                  {col.slice(0, 100).map((c) => (
                    <li
                      key={c.id}
                      draggable
                      onDragStart={(e) => {
                        setDragId(c.id);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", c.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOver(null);
                      }}
                      className={`cursor-grab rounded-card border border-line bg-surface p-3 shadow-sm active:cursor-grabbing ${dragId === c.id ? "opacity-50" : ""}`}
                    >
                      <Link
                        href={`${leadHref}${c.id}`}
                        scroll={false}
                        draggable={false}
                        className="block break-words font-bold text-brand underline-offset-2 hover:underline"
                      >
                        {c.name}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted">{c.meta}</p>
                      {c.consult ? (
                        <p className="mt-1 text-xs font-bold text-success">
                          Consult {c.consult}
                        </p>
                      ) : null}
                      {c.followUpDue ? (
                        <p className="mt-1 text-xs font-bold text-danger">
                          Follow-up due
                        </p>
                      ) : null}
                      {c.tags.length ? (
                        <p className="mt-1.5 flex flex-wrap gap-1">
                          {c.tags.map((t) => (
                            <span
                              key={t}
                              className="rounded-full bg-page px-2 py-0.5 text-[11px] font-semibold text-brand"
                            >
                              {t}
                            </span>
                          ))}
                        </p>
                      ) : null}
                      {c.phone ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <a
                            href={`tel:${c.phone}`}
                            draggable={false}
                            className="inline-flex min-h-9 items-center rounded-button border border-[#dfe3ec] px-2.5 text-xs font-bold text-brand"
                          >
                            Call
                          </a>
                          <a
                            href={`https://wa.me/${digits(c.phone)}`}
                            target="_blank"
                            rel="noopener"
                            draggable={false}
                            className="inline-flex min-h-9 items-center rounded-button border border-[#dfe3ec] px-2.5 text-xs font-bold text-brand"
                          >
                            WhatsApp
                          </a>
                        </div>
                      ) : null}
                    </li>
                  ))}
                  {col.length > 100 ? (
                    <li className="px-1 text-xs text-muted">
                      +{col.length - 100} more. Use search or the List view.
                    </li>
                  ) : null}
                  {!col.length ? (
                    <li className="rounded-card border-2 border-dashed border-line px-2 py-5 text-center text-xs text-muted">
                      {dragId ? "Drop here" : "No one here yet."}
                    </li>
                  ) : null}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
