"use client";

import { useEffect, useRef, useState } from "react";

type Series = { key: string; label: string; color: string; values: number[] };

const niceMax = (v: number) => {
  if (v <= 5) return 5;
  const step = v > 200 ? 50 : v > 50 ? 10 : 5;
  return Math.ceil(v / step) * step;
};

/** Line chart with switchable lines and a hover/touch readout of each point. */
export function TrendChart({
  labels,
  series,
  initial,
  unit,
}: {
  labels: string[];
  series: Series[];
  initial: string[];
  unit: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [on, setOn] = useState<string[]>(initial);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shown = series.filter((s) => on.includes(s.key));
  const H = 240,
    pl = 36,
    pr = 12,
    pt = 14,
    pb = 28;
  const iw = w - pl - pr,
    ih = H - pt - pb,
    n = labels.length;
  const max = niceMax(Math.max(1, ...shown.flatMap((s) => s.values)));
  const x = (i: number) => pl + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
  const y = (v: number) => pt + ih - (v / max) * ih;
  const every = Math.ceil(n / (w < 520 ? 4 : 8));
  const pick = (clientX: number) => {
    const b = box.current?.getBoundingClientRect();
    if (!b) return;
    setHover(
      Math.max(0, Math.min(n - 1, Math.round(((clientX - b.left - pl) / iw) * (n - 1)))),
    );
  };
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {series.map((s) => {
          const active = on.includes(s.key);
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={active}
              onClick={() =>
                setOn((v) =>
                  active
                    ? v.length > 1
                      ? v.filter((k) => k !== s.key)
                      : v
                    : [...v, s.key],
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold ${active ? "bg-brand text-white" : "bg-page text-muted"}`}
            >
              <span
                className={`size-2 rounded-full ${active ? "ring-1 ring-white/70" : ""}`}
                style={{ background: s.color }}
              />
              {s.label}
            </button>
          );
        })}
      </div>
      <div ref={box} className="relative" onMouseLeave={() => setHover(null)}>
        <svg
          width={w}
          height={H}
          viewBox={`0 0 ${w} ${H}`}
          role="img"
          aria-label={`Chart by ${unit}`}
          className="block max-w-full"
        >
          {[0, 1, 2, 3, 4].map((t) => {
            const v = (max * t) / 4;
            return (
              <g key={t}>
                <line x1={pl} x2={w - pr} y1={y(v)} y2={y(v)} stroke="#eceef4" />
                <text
                  x={pl - 6}
                  y={y(v) + 4}
                  textAnchor="end"
                  fontSize="10.5"
                  fill="#7a7f96"
                >
                  {Math.round(v)}
                </text>
              </g>
            );
          })}
          {labels.map((l, i) =>
            (i % every === 0 && n - 1 - i >= every * 0.7) || i === n - 1 ? (
              <text
                key={i}
                x={x(i)}
                y={H - 8}
                fontSize="10.5"
                fill="#7a7f96"
                textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
              >
                {l}
              </text>
            ) : null,
          )}
          {shown.map((s) => {
            const d = s.values
              .map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
              .join(" ");
            return (
              <g key={s.key}>
                <path
                  d={`${d} L${x(n - 1)} ${y(0)} L${x(0)} ${y(0)}Z`}
                  fill={s.color}
                  opacity={shown.length > 1 ? 0.06 : 0.12}
                />
                <path
                  d={d}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                <circle
                  cx={x(n - 1)}
                  cy={y(s.values[n - 1] ?? 0)}
                  r="4"
                  fill={s.color}
                  stroke="#fff"
                  strokeWidth="2"
                />
                {hover != null ? (
                  <circle
                    cx={x(hover)}
                    cy={y(s.values[hover] ?? 0)}
                    r="4"
                    fill={s.color}
                  />
                ) : null}
              </g>
            );
          })}
          {hover != null ? (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={pt}
              y2={pt + ih}
              stroke="#9aa0b5"
              strokeDasharray="3 3"
            />
          ) : null}
          <rect
            x={pl}
            y={pt}
            width={iw}
            height={ih}
            fill="transparent"
            onMouseMove={(e) => pick(e.clientX)}
            onTouchStart={(e) => pick(e.touches[0].clientX)}
            onTouchMove={(e) => pick(e.touches[0].clientX)}
          />
        </svg>
        {hover != null ? (
          <div
            className="pointer-events-none absolute top-2 rounded-xl bg-brand px-3 py-2 text-xs text-white shadow-lg"
            style={{ left: Math.min(Math.max(x(hover) - 80, 0), w - 170) }}
          >
            <div className="opacity-70">{labels[hover]}</div>
            {shown.map((s) => (
              <div key={s.key} className="flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full ring-1 ring-white/70"
                  style={{ background: s.color }}
                />
                {s.label}: <b className="tabular-nums">{s.values[hover] ?? 0}</b>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Small trend line for a coloured tile (uses the tile's text colour). */
export function Spark({ values }: { values: number[] }) {
  const w = 200,
    h = 34,
    max = Math.max(1, ...values),
    st = w / Math.max(values.length - 1, 1);
  const pts = values.map((v, i) => [i * st, h - 3 - (v / max) * (h - 8)]);
  const d = pts
    .map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
    .join(" ");
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="mt-2 block h-8 w-full"
      aria-hidden="true"
    >
      <path d={`${d} L${w} ${h} L0 ${h}Z`} fill="currentColor" opacity=".18" />
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Progress ring with the percentage in the middle. */
export function Ring({
  value,
  color,
  size = 76,
}: {
  value: number;
  color: string;
  size?: number;
}) {
  const r = 30,
    c = 2 * Math.PI * r;
  return (
    <svg
      viewBox="0 0 74 74"
      width={size}
      height={size}
      role="img"
      aria-label={`${value}%`}
      className="shrink-0"
    >
      <circle cx="37" cy="37" r={r} fill="none" stroke="#eceef4" strokeWidth="9" />
      <circle
        cx="37"
        cy="37"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={`${((c * value) / 100).toFixed(1)} ${c.toFixed(1)}`}
        transform="rotate(-90 37 37)"
      />
      <text
        x="37"
        y="42"
        textAnchor="middle"
        fontSize="15"
        fontWeight="700"
        fill="#1b1b36"
      >
        {value}%
      </text>
    </svg>
  );
}
