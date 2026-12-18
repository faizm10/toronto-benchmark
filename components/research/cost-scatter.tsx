"use client";

import * as React from "react";
import type { Family } from "./provider-logo";
import { count, minutes, whole } from "./format";
import { niceTicks } from "./visuals";

// Score against what a run cost: reported tokens, reasoning tokens, wall-clock time or rejected
// actions. Only AI runs that report the chosen measure appear. Clicking a marker opens that
// operator's leaderboard row.
export type CostPoint = {
  key: string;
  model: string;
  effort: string | null;
  family: Family;
  score: number;
  tokens: number | null;
  reasoning: number | null;
  ms: number | null;
  rejected: number | null;
};
type Metric = "tokens" | "reasoning" | "ms" | "rejected";

const METRICS: { k: Metric; label: string; axis: string; log: boolean; fmt: (x: number) => string }[] = [
  { k: "tokens", label: "Tokens", axis: "Tokens per 30-year run, input + output (log scale)", log: true, fmt: count },
  { k: "reasoning", label: "Reasoning tokens", axis: "Reasoning tokens per run (log scale)", log: true, fmt: count },
  { k: "ms", label: "Time", axis: "Wall-clock time per run (log scale)", log: true, fmt: minutes },
  { k: "rejected", label: "Rejected actions", axis: "Requests the simulator rejected, per run", log: false, fmt: (x) => whole(x) },
];
const MARK: Record<Family, { letter: string; ring: string }> = {
  anthropic: { letter: "A", ring: "#c4703f" },
  openai: { letter: "O", ring: "#2f8f66" },
  google: { letter: "G", ring: "#3a6fd1" },
  xai: { letter: "x", ring: "#55534d" },
  local: { letter: "L", ring: "#55534d" },
  policy: { letter: "P", ring: "#55534d" },
};

// Log-axis ticks on a 1–3 sequence (100k, 300k, 1M…), or 1–2–5 when the range is narrow.
function logTicks(lo: number, hi: number, metric: Metric) {
  if (metric === "ms") {
    const mins = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 480].map((m) => m * 60000);
    const inside = mins.filter((m) => m >= lo && m <= hi);
    return inside.length > 5 ? inside.filter((_, i) => i % 2 === 0) : inside;
  }
  const seq = (mults: number[]) => {
    const out: number[] = [];
    for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const m of mults) out.push(m * 10 ** e);
    return out.filter((t) => t >= lo && t <= hi);
  };
  const a = seq([1, 3]);
  return a.length >= 3 ? a : seq([1, 2, 3, 5]);
}
const tickLabel = (t: number, metric: Metric) =>
  metric === "ms"
    ? t >= 3600000
      ? +(t / 3600000).toFixed(1) + " h"
      : Math.round(t / 60000) + " min"
    : t >= 1e6
      ? +(t / 1e6).toFixed(1) + "M"
      : t >= 1e3
        ? +(t / 1e3).toFixed(0) + "k"
        : String(t);

export function CostScatter({ points, baseline }: { points: CostPoint[]; baseline?: { value: number; label: string } | null }) {
  const [metric, setMetric] = React.useState<Metric>("tokens");
  const [hot, setHot] = React.useState<string | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const [W, setW] = React.useState(720);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const m = METRICS.find((x) => x.k === metric)!;
  const pts = points.filter((p) => p[metric] != null && (!m.log || (p[metric] as number) > 0));
  const missing = points.length - pts.length;
  const narrow = W < 560;
  const H = narrow ? 330 : 380,
    L = narrow ? 52 : 64,
    R = narrow ? 14 : 24,
    T = narrow ? 34 : 24,
    B = 50;
  // On phones, "Claude Opus 5.5 · high" becomes "Opus 5.5 · high" so labels fit.
  const name = (p: CostPoint) => (narrow ? p.model.replace(/^Claude /, "") : p.model) + (p.effort ? " · " + p.effort : "");
  const xs = pts.map((p) => p[metric] as number);
  const xlo = m.log ? Math.min(...xs) / 1.6 : 0,
    xhi = m.log ? Math.max(...xs) * 1.6 : Math.max(...xs, 1) * 1.18;
  const X = (v: number) =>
    m.log ? L + ((Math.log10(v) - Math.log10(xlo)) * (W - L - R)) / (Math.log10(xhi) - Math.log10(xlo)) : L + ((v - xlo) * (W - L - R)) / (xhi - xlo);
  const ys = pts.map((p) => p.score).concat(baseline ? [baseline.value] : []);
  const yt = niceTicks(Math.min(...ys) * 0.99, Math.max(...ys) * 1.006, 4);
  const ylo = Math.min(yt[0], ...ys),
    ytop = Math.max(yt.at(-1)!, ...ys),
    yhi = ytop + (ytop - ylo) * 0.08; // headroom so the best run's label fits above it
  const Y = (v: number) => T + ((yhi - v) * (H - T - B)) / (yhi - ylo || 1);
  const xt = m.log ? logTicks(xlo, xhi, metric) : niceTicks(0, xhi, narrow ? 4 : 6).filter((t) => t <= xhi);

  // Efficient frontier: runs that no cheaper run beats on score.
  const frontier = [...pts].sort((a, b) => (a[metric] as number) - (b[metric] as number)).filter((p, i, arr) => arr.slice(0, i).every((q) => q.score < p.score));

  // Permanent labels for the best, the worst and the cheapest and dearest runs; the rest on
  // hover or focus. Labels that would overlap are dropped to hover.
  const by = (f: (p: CostPoint) => number) => [...pts].sort((a, b) => f(a) - f(b));
  const keys = new Set(
    pts.length
      ? [by((p) => -p.score)[0].key, by((p) => p.score)[0].key, by((p) => p[metric] as number)[0].key, by((p) => -(p[metric] as number))[0].key]
      : [],
  );
  if (hot) keys.add(hot);
  const boxes: { x: number; y: number; w: number; h: number }[] = pts.map((p) => ({ x: X(p[metric] as number) - 14, y: Y(p.score) - 14, w: 28, h: 28 }));
  const hit = (b: { x: number; y: number; w: number; h: number }) =>
    b.x < L - 4 || b.x + b.w > W - 2 || b.y < 0 || b.y + b.h > H - B || boxes.some((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h);
  const labels: { p: CostPoint; x: number; y: number; anchor: "start" | "end" | "middle" }[] = [];
  const order = [...pts].sort((a, b) => (a.key === hot ? -1 : b.key === hot ? 1 : b.score - a.score));
  for (const p of order) {
    if (!keys.has(p.key)) continue;
    const px = X(p[metric] as number),
      py = Y(p.score);
    const text = name(p);
    const tw = text.length * 7.3 + 6;
    const tries: [number, number, "start" | "end" | "middle"][] = [
      [px + 19, py + 5, "start"],
      [px - 19, py + 5, "end"],
      [px, py - 22, "middle"],
      [px, py + 32, "middle"],
    ];
    for (const [x, y, anchor] of tries) {
      const bx = anchor === "start" ? x : anchor === "end" ? x - tw : x - tw / 2;
      const b = { x: bx, y: y - 13, w: tw, h: 18 };
      if (!hit(b) || p.key === hot) {
        boxes.push(b);
        labels.push({ p, x, y, anchor });
        break;
      }
    }
  }
  const open = (k: string) => {
    const h = "#lb-" + k;
    if (location.hash === h) dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = h;
  };
  const hp = pts.find((p) => p.key === hot);
  return (
    <div className="rs-cost" ref={ref}>
      <div className="rs-seg rs-cost-seg" role="radiogroup" aria-label="Measure on the horizontal axis">
        {METRICS.map((x) => (
          <button key={x.k} type="button" role="radio" aria-checked={metric === x.k} onClick={() => setMetric(x.k)}>
            {x.label}
          </button>
        ))}
      </div>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="cost-t cost-d" className="rs-cost-svg">
        <title id="cost-t">{`Adjusted trips per day against ${m.label.toLowerCase()} per run`}</title>
        <desc id="cost-d">{pts.map((p) => `${p.model}${p.effort ? " " + p.effort : ""}: ${whole(p.score)} trips/day, ${m.fmt(p[metric] as number)}`).join("; ")}</desc>
        {yt.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} className="rs-gridline" />
            <text x={L - 8} y={Y(t) + 4} textAnchor="end" className="rs-tick">
              {+(t / 1e6).toFixed(3) + "M"}
            </text>
          </g>
        ))}
        {xt.map((t) => (
          <g key={t}>
            <line x1={X(t)} x2={X(t)} y1={T} y2={H - B} className="rs-gridline" />
            <text x={X(t)} y={H - B + 18} textAnchor="middle" className="rs-tick">
              {m.log ? tickLabel(t, metric) : whole(t)}
            </text>
          </g>
        ))}
        <text x={L + (W - L - R) / 2} y={H - 8} textAnchor="middle" className="rs-axis-title">
          {m.axis}
        </text>
        <text x={14} y={T + (H - T - B) / 2} transform={`rotate(-90 14 ${T + (H - T - B) / 2})`} textAnchor="middle" className="rs-axis-title">
          Adjusted trips/day
        </text>
        {baseline && (
          <g>
            <line x1={L} x2={W - R} y1={Y(baseline.value)} y2={Y(baseline.value)} className="rs-refline" />
            <text x={W - R - 4} y={Y(baseline.value) - 6} textAnchor="end" className="rs-ref-text">
              {baseline.label}
            </text>
          </g>
        )}
        {frontier.length > 1 && (
          <path d={frontier.map((p, i) => `${i ? "L" : "M"}${X(p[metric] as number).toFixed(1)} ${Y(p.score).toFixed(1)}`).join("")} className="rs-frontier" />
        )}
        {pts.map((p) => {
          const mk = MARK[p.family] ?? MARK.local;
          return (
            <g
              key={p.key}
              className="rs-marker"
              data-hot={hot === p.key || undefined}
              transform={`translate(${X(p[metric] as number).toFixed(1)},${Y(p.score).toFixed(1)})`}
              role="button"
              tabIndex={0}
              aria-label={`${p.model}${p.effort ? ", " + p.effort + " effort" : ""}: ${whole(p.score)} adjusted trips a day, ${m.fmt(p[metric] as number)}. Open its leaderboard row.`}
              onMouseEnter={() => setHot(p.key)}
              onMouseLeave={() => setHot(null)}
              onFocus={() => setHot(p.key)}
              onBlur={() => setHot(null)}
              onClick={() => open(p.key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  open(p.key);
                }
              }}
            >
              <circle r={14} className="rs-marker-bg" stroke={mk.ring} />
              <text y={4.5} textAnchor="middle" fill={mk.ring} className="rs-marker-letter">
                {mk.letter}
              </text>
            </g>
          );
        })}
        {labels.map(({ p, x, y, anchor }) => (
          <text key={p.key} x={x} y={y} textAnchor={anchor} className="rs-point-label" data-hot={hot === p.key || undefined}>
            {name(p)}
          </text>
        ))}
      </svg>
      <p className="rs-cost-legend">
        <span className="rs-key-frontier" aria-hidden /> Efficient frontier: no cheaper run scored higher.{" "}
        {hp ? (
          <b>
            {hp.model}
            {hp.effort ? " · " + hp.effort + " effort" : ""}: {whole(hp.score)} trips/day, {m.fmt(hp[metric] as number)}
          </b>
        ) : (
          <>Hover or focus a marker for its numbers; click to open its leaderboard row.</>
        )}
        {missing > 0 && ` ${missing} run${missing === 1 ? "" : "s"} did not report this measure.`}
      </p>
      <div className="rs-sr">
      <table>
        <caption>Adjusted trips per day and cost measures for each AI run</caption>
        <thead>
          <tr>
            <th scope="col">Model</th>
            <th scope="col">Adjusted trips/day</th>
            {METRICS.map((x) => (
              <th scope="col" key={x.k}>
                {x.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.key}>
              <th scope="row">{p.model + (p.effort ? ", " + p.effort + " effort" : "")}</th>
              <td>{whole(p.score)}</td>
              {METRICS.map((x) => (
                <td key={x.k}>{p[x.k] != null ? x.fmt(p[x.k] as number) : "not reported"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
