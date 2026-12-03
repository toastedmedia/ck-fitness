"use client";

import { useId, useState } from "react";

/** A line chart you can tap: the nearest point shows its date and value. Last point is selected at first. */
export function TapChart({
  points,
  unit = "",
  label,
  color = "var(--brand)",
  min: minIn,
  max: maxIn,
  band,
}: {
  points: { label: string; value: number }[];
  unit?: string;
  label: string;
  color?: string;
  min?: number;
  max?: number;
  /** Optional shaded band (for example a healthy range). */
  band?: { from: number; to: number; label: string };
}) {
  const [sel, setSel] = useState<number | null>(null);
  const gid = `fill-${useId().replace(/:/g, "")}`;
  if (points.length < 2)
    return (
      <p className="py-4 text-center text-xs text-muted">
        Log one more to see your trend.
      </p>
    );
  const w = 320,
    h = 140,
    padX = 12,
    padTop = 26,
    padBottom = 18;
  const vals = points.map((p) => p.value);
  const lo = minIn ?? Math.min(...vals);
  const hi = maxIn ?? Math.max(...vals);
  const span = hi - lo || 1;
  const min = lo - span * 0.12,
    max = hi + span * 0.12;
  const X = (i: number) => padX + (i * (w - padX * 2)) / (points.length - 1);
  const Y = (v: number) => padTop + ((max - v) / (max - min)) * (h - padTop - padBottom);
  const i = sel ?? points.length - 1;
  const p = points[i];
  const path = points.map((pt, k) => `${k ? "L" : "M"}${X(k)},${Y(pt.value)}`).join(" ");
  const area = `${path} L${X(points.length - 1)},${h - padBottom} L${X(0)},${h - padBottom} Z`;
  const onPick = (clientX: number, rect: DOMRect) => {
    const x = ((clientX - rect.left) / rect.width) * w;
    const k = Math.round(((x - padX) / (w - padX * 2)) * (points.length - 1));
    setSel(Math.min(points.length - 1, Math.max(0, k)));
  };
  return (
    <div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`${label}. Latest ${points[points.length - 1].value}${unit}.`}
        className="w-full touch-none select-none"
        onPointerDown={(e) => onPick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerMove={(e) =>
          e.buttons
            ? onPick(e.clientX, e.currentTarget.getBoundingClientRect())
            : undefined
        }
      >
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.18" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {band && band.to > min && band.from < max ? (
          <>
            <rect
              x={padX}
              width={w - padX * 2}
              y={Y(Math.min(band.to, max))}
              height={Math.max(
                0,
                Y(Math.max(band.from, min)) - Y(Math.min(band.to, max)),
              )}
              fill="#3f9d6b"
              opacity="0.1"
            />
            <text
              x={w - padX}
              y={Y(Math.min(band.to, max)) + 10}
              fontSize="8.5"
              textAnchor="end"
              fill="#3f9d6b"
            >
              {band.label}
            </text>
          </>
        ) : null}
        <path d={area} fill={`url(#${gid})`} />
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <line
          x1={X(i)}
          x2={X(i)}
          y1={padTop - 6}
          y2={h - padBottom}
          stroke="var(--line)"
          strokeDasharray="3 3"
        />
        {points.map((pt, k) => (
          <circle
            key={k}
            cx={X(k)}
            cy={Y(pt.value)}
            r={k === i ? 5 : 2.5}
            fill={k === i ? "var(--accent, #c9a84c)" : color}
          />
        ))}
        <text
          x={Math.min(w - padX, Math.max(padX, X(i)))}
          y={13}
          fontSize="11"
          fontWeight="700"
          textAnchor={X(i) > w * 0.7 ? "end" : X(i) < w * 0.3 ? "start" : "middle"}
          fill="var(--text)"
        >
          {p.value}
          {unit} · {p.label}
        </text>
        <text x={padX} y={h - 4} fontSize="9" fill="var(--text-muted)">
          {points[0].label}
        </text>
        <text
          x={w - padX}
          y={h - 4}
          fontSize="9"
          textAnchor="end"
          fill="var(--text-muted)"
        >
          {points[points.length - 1].label}
        </text>
      </svg>
      <p className="text-center text-[10px] text-muted">
        Tap or drag on the chart to see each day.
      </p>
    </div>
  );
}
