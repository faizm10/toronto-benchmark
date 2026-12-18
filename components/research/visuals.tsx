"use client";

// SVG figures for /research. Coordinates arrive normalized from lib/research/load.js:
// x 0..1 west to east, y 0..1/aspect north to south. Charts measure their own width so text
// stays at its real size on phones; each one has a title, a description and a hidden table.
import * as React from "react";

type Pt = [number, number];

// Line colours in the order the research data lists lines: 1, 2, then 4 from engine 6.
const LINE = ["var(--rs-l1)", "var(--rs-l2)", "var(--rs-l4)"];
const LINE_NO = ["1", "2", "4"];

function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = React.useRef<T>(null);
  const [w, setW] = React.useState(fallback);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => {
      const cw = Math.round(e.contentRect.width);
      if (cw > 0) setW(cw);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

// ---------- formatting ----------
const compact = (v: number) =>
  Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + "M" : Math.abs(v) >= 1e4 ? Math.round(v / 1e3) + "k" : Math.round(v).toLocaleString("en-CA");
export function fmt(v: number, unit: string) {
  switch (unit) {
    case "CAD":
      return "$" + v.toFixed(2);
    case "CAD M":
      return Math.abs(v) >= 1000 ? "$" + (v / 1000).toFixed(1) + "B" : "$" + Math.round(v) + "M";
    case "%":
      return Math.round(v) + "%";
    case "%1":
      return v.toFixed(1) + "%";
    case "trips":
      return compact(v);
    default:
      return Math.round(v).toLocaleString("en-CA");
  }
}
const trim = (x: number) => String(+x.toFixed(2));
function axisFmt(v: number, unit: string) {
  if (unit === "CAD M") return Math.abs(v) >= 1000 ? "$" + trim(v / 1000) + "B" : "$" + trim(v) + "M";
  if (unit === "%" || unit === "%1") return trim(v) + "%";
  if (unit === "CAD") return "$" + v.toFixed(2);
  if (Math.abs(v) >= 1e6) return trim(v / 1e6) + "M";
  if (Math.abs(v) >= 1e3) return trim(v / 1e3) + "k";
  return trim(v);
}
export function niceTicks(lo: number, hi: number, n = 4) {
  const span = hi - lo || 1;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const e = raw / mag;
  const step = (e >= 7.5 ? 10 : e >= 3.5 ? 5 : e >= 1.5 ? 2 : 1) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toFixed(10));
  return out;
}
// Year ticks: first, last and round decades, dropping any closer than 42px to a kept one.
const yearTicks = (years: number[], X: (i: number) => number) => {
  const last = years.length - 1;
  const decades = years.map((_, i) => i).filter((i) => i > 0 && i < last && years[i] % 10 === 0);
  const kept = [0];
  for (const i of decades) if (X(i) - X(kept.at(-1)!) >= 42 && X(last) - X(i) >= 42) kept.push(i);
  return [...kept, last];
};

// Pushes labels apart vertically (min gap) and keeps them inside [lo, hi].
function spread<T extends { y: number }>(items: T[], gap: number, lo: number, hi: number) {
  const s = [...items].sort((a, b) => a.y - b.y);
  for (let i = 1; i < s.length; i++) if (s[i].y - s[i - 1].y < gap) s[i].y = s[i - 1].y + gap;
  if (s.length && s[s.length - 1].y > hi) {
    s[s.length - 1].y = hi;
    for (let i = s.length - 2; i >= 0; i--) if (s[i + 1].y - s[i].y < gap) s[i].y = s[i + 1].y - gap;
  }
  for (const x of s) x.y = Math.max(lo, x.y);
}

// Visually hidden table: every fifth year, the ends and the marked year.
function SrTable({ caption, years, cols, mark }: { caption: string; years: number[]; cols: { name: string; values: number[]; unit: string }[]; mark?: number }) {
  const idx = years.map((_, i) => i).filter((i) => i === 0 || i === years.length - 1 || years[i] % 5 === 0 || years[i] === mark);
  return (
    <div className="rs-sr">
      <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Year</th>
          {cols.map((c) => (
            <th scope="col" key={c.name}>
              {c.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {idx.map((i) => (
          <tr key={i}>
            <th scope="row">{years[i]}</th>
            {cols.map((c) => (
              <td key={c.name}>{fmt(c.values[i], c.unit)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
      </div>
  );
}

// ---------- hero (static SVG; also the fallback for the 3D scene) ----------
const box = (groups: Pt[][], w: number, pad: number) => {
  const all = groups.flat();
  const xs = all.map((p) => p[0] * w),
    ys = all.map((p) => p[1] * w);
  const x0 = Math.min(...xs) - pad,
    y0 = Math.min(...ys) - pad;
  return `${x0.toFixed(1)} ${y0.toFixed(1)} ${(Math.max(...xs) - x0 + pad).toFixed(1)} ${(Math.max(...ys) - y0 + pad).toFixed(1)}`;
};
const d = (pts: Pt[], w: number) => "M" + pts.map(([x, y]) => (x * w).toFixed(1) + " " + (y * w).toFixed(1)).join("L");

export function HeroMap({ lines, stations, animate = true }: { lines: Pt[][]; stations: Pt[][]; animate?: boolean }) {
  const w = 1000;
  return (
    <svg className="rs-hero-map" viewBox={box(lines, w, 24)} role="img" aria-labelledby="hero-map-title">
      <title id="hero-map-title">{`${lines.length > 2 ? "Lines 1, 2 and 4" : "Lines 1 and 2"} of the Toronto subway, drawn from TTC GTFS shapes`}</title>
      {lines.map((pts, i) => (
        <g key={i}>
          <path d={d(pts, w)} className="rs-casing" />
          <path id={"rs-line-" + i} d={d(pts, w)} stroke={LINE[i]} className="rs-line" />
        </g>
      ))}
      {stations.map((list, i) =>
        list.map(([x, y], k) => <circle key={i + "-" + k} cx={x * w} cy={y * w} r={4.2} className="rs-station" stroke={LINE[i]} />),
      )}
      {animate && (
        <g className="rs-trains" aria-hidden>
          {lines.flatMap((pts, i) =>
            [0, 1, 2].map((k) => (
              <circle key={i + "-" + k} r={8} stroke={LINE[i]} className="rs-train">
                <animateMotion dur={(i ? 26 : 32) + "s"} begin={-k * (i ? 8.7 : 10.6) + "s"} repeatCount="indefinite" keyPoints={k % 2 ? "1;0" : "0;1"} keyTimes="0;1" calcMode="linear">
                  <mpath href={"#rs-line-" + i} />
                </animateMotion>
              </circle>
            )),
          )}
        </g>
      )}
    </svg>
  );
}

// ---------- story figures ----------
export type LineFig = {
  kind: "lines";
  title: string;
  unit: string;
  years: number[];
  mark?: number;
  series: { name: string; values: number[]; tone: "op" | "base" }[];
  ref?: { value: number; label: string };
};
export type Spark2Fig = { kind: "spark2"; years: number[]; mark: number; items: { label: string; unit: string; values: number[] }[] };
export type BarsFig = {
  kind: "bars";
  title: string;
  unit: string;
  items: { label: string; note?: string; value: number; tone: "good" | "bad" | "neutral"; display?: string }[];
};
export type CashDebtFig = { kind: "cashdebt"; title: string; years: number[]; capital: number[]; debt: number[]; mark?: number };
export type Fig = LineFig | Spark2Fig | BarsFig | CashDebtFig;

export function Figure({ fig, accent }: { fig: Fig; accent?: string }) {
  if (fig.kind === "lines") return <MultiSeriesLine fig={fig} accent={accent} />;
  if (fig.kind === "spark2") return <SparkPair fig={fig} accent={accent} />;
  if (fig.kind === "bars") return <BarPair fig={fig} />;
  return <CashDebt fig={fig} accent={accent} />;
}

export function MultiSeriesLine({ fig, accent = "var(--rs-ink-strong)" }: { fig: LineFig; accent?: string }) {
  const [ref, W] = useWidth<HTMLElement>(520);
  const id = React.useId();
  const { years, series, unit } = fig;
  const H = 236,
    T = 42,
    B = 26,
    L = 46,
    R = Math.min(124, Math.max(92, Math.round(W * 0.22)));
  const all = series.flatMap((s) => s.values).concat(fig.ref ? [fig.ref.value] : []);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(...all, Math.min(0, ...all) + 1), 3);
  const lo = Math.min(0, ...all, ticks[0]),
    hi = Math.max(...all, ticks.at(-1)!);
  const n = years.length;
  const X = (i: number) => L + (i * (W - L - R)) / Math.max(1, n - 1);
  const Y = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);
  const line = (vals: number[]) => vals.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1)).join("");
  const mi = fig.mark != null ? years.indexOf(fig.mark) : -1;
  const main = series[0].values;
  const ends = series.map((s) => ({ s, y0: Y(s.values[n - 1]), y: Y(s.values[n - 1]) }));
  spread(ends, 30, T, H - B - 8);
  // Annotate the main series' high and low when they are not already the marked year or an end.
  const maxI = main.reduce((b, v, i) => (v > main[b] ? i : b), 0);
  const minI = main.reduce((b, v, i) => (v < main[b] ? i : b), 0);
  const clear = (i: number) => (mi < 0 || Math.abs(i - mi) > 3) && i > 1 && i < n - 3;
  const notes: { i: number; text: string; above: boolean }[] = [];
  if (main[maxI] !== main[minI]) {
    if (clear(maxI)) notes.push({ i: maxI, text: "high " + fmt(main[maxI], unit), above: true });
    if (clear(minI) && main.filter((v) => v === main[minI]).length <= 2 && Math.abs(minI - maxI) > 4)
      notes.push({ i: minI, text: "low " + fmt(main[minI], unit), above: false });
  }
  const mv = mi >= 0 ? main[mi] : 0;
  const callout = mi >= 0 ? `${years[mi]} · ${fmt(mv, unit)}` : "";
  const cw = callout.length * 7.1 + 26;
  const cx = mi >= 0 ? Math.min(Math.max(X(mi) - cw / 2, 2), W - cw - 2) : 0;
  const desc =
    series.map((s) => `${s.name}: ${fmt(s.values[0], unit)} in ${years[0]}, ${fmt(s.values[n - 1], unit)} in ${years[n - 1]}`).join("; ") +
    (mi >= 0 ? `. Marked: ${callout}.` : ".");
  return (
    <figure className="rs-fig" ref={ref}>
      <figcaption>{fig.title}</figcaption>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${id}t ${id}d`}>
        <title id={id + "t"}>{fig.title}</title>
        <desc id={id + "d"}>{desc}</desc>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R + 4} y1={Y(t)} y2={Y(t)} className="rs-gridline" />
            <text x={L - 8} y={Y(t) + 4} textAnchor="end" className="rs-tick">
              {axisFmt(t, unit)}
            </text>
          </g>
        ))}
        {yearTicks(years, X).map((i) => (
          <text key={i} x={X(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="rs-tick">
            {years[i]}
          </text>
        ))}
        {fig.ref && fig.ref.value <= hi && (
          <g>
            <line x1={L} x2={W - R + 4} y1={Y(fig.ref.value)} y2={Y(fig.ref.value)} className="rs-refline" />
            <text x={L + 4} y={Y(fig.ref.value) - 5} className="rs-ref-text">
              {fig.ref.label}
            </text>
          </g>
        )}
        {mi >= 0 && <line x1={X(mi)} x2={X(mi)} y1={30} y2={H - B} className="rs-markline" />}
        {series.length === 1 && <path d={`${line(main)}L${X(n - 1)} ${Y(lo)}L${X(0)} ${Y(lo)}Z`} className="rs-area" />}
        {[...series].reverse().map((s) => (
          <path key={s.name} d={line(s.values)} className={"rs-series rs-series-" + s.tone} />
        ))}
        {notes.map((t) => (
          <g key={t.i} className="rs-anno">
            <circle cx={X(t.i)} cy={Y(main[t.i])} r={3} />
            <text x={X(t.i)} y={Y(main[t.i]) + (t.above ? -9 : 17)} textAnchor="middle">
              {t.text}
            </text>
          </g>
        ))}
        {ends.map((e) => (
          <g key={e.s.name} className={"rs-end rs-end-" + e.s.tone}>
            <path d={`M${X(n - 1) + 4} ${e.y0}L${W - R + 8} ${e.y}`} className="rs-leader" />
            <circle cx={X(n - 1)} cy={e.y0} r={3} />
            <text x={W - R + 12} y={e.y - 2} className="rs-end-name">
              {e.s.name}
            </text>
            <text x={W - R + 12} y={e.y + 13} className="rs-end-value">
              {fmt(e.s.values[n - 1], unit)}
            </text>
          </g>
        ))}
        {mi >= 0 && (
          <g>
            <circle cx={X(mi)} cy={Y(mv)} r={5.5} fill={accent} className="rs-mark-dot" />
            <g transform={`translate(${cx.toFixed(1)},4)`}>
              <rect width={cw} height={24} rx={12} className="rs-callout-box" />
              <circle cx={13} cy={12} r={4.5} fill={accent} />
              <text x={23} y={16.5} className="rs-callout-text">
                {callout}
              </text>
            </g>
          </g>
        )}
      </svg>
      <SrTable caption={fig.title + " (selected years)"} years={years} mark={fig.mark} cols={series.map((s) => ({ name: s.name, values: s.values, unit }))} />
    </figure>
  );
}

function SparkCell({ it, years, mark, accent }: { it: Spark2Fig["items"][number]; years: number[]; mark: number; accent: string }) {
  const [ref, W] = useWidth<HTMLDivElement>(220);
  const id = React.useId();
  const H = 64,
    px = 10;
  const v = it.values;
  const lo = Math.min(...v),
    hi = Math.max(...v);
  const X = (i: number) => px + (i * (W - 2 * px)) / Math.max(1, v.length - 1);
  const Y = (x: number) => 10 + ((hi - x) * (H - 26)) / (hi - lo || 1);
  const i = Math.max(0, years.indexOf(mark));
  const change = v[i] - v[0];
  return (
    <div className="rs-spark-cell" ref={ref}>
      <span className="rs-spark-label">{it.label}</span>
      <b className="rs-spark-value">{fmt(v[i], it.unit)}</b>
      <span className="rs-spark-sub">
        in {years[i]}
        {i > 0 && (
          <>
            {" "}
            · {change >= 0 ? "up" : "down"} from {fmt(v[0], it.unit)} in {years[0]}
          </>
        )}
      </span>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={id}>
        <title id={id}>{`${it.label}: ${v.map((x, k) => `${fmt(x, it.unit)} in ${years[k]}`).join(", ")}`}</title>
        <polyline points={v.map((x, k) => X(k).toFixed(1) + "," + Y(x).toFixed(1)).join(" ")} className="rs-spark-line" />
        {v.map((x, k) => (
          <circle key={k} cx={X(k)} cy={Y(x)} r={k === i ? 5.5 : 3} fill={k === i ? accent : "var(--rs-ink)"} className={k === i ? "rs-mark-dot" : undefined} />
        ))}
        <text x={X(0)} y={H - 2} className="rs-tick">
          {years[0]}
        </text>
        <text x={X(v.length - 1)} y={H - 2} textAnchor="end" className="rs-tick">
          {years.at(-1)}
        </text>
      </svg>
    </div>
  );
}

export function SparkPair({ fig, accent = "var(--rs-ink-strong)" }: { fig: Spark2Fig; accent?: string }) {
  return (
    <figure className="rs-fig rs-spark2">
      <figcaption>
        {fig.years[0]}–{fig.years.at(-1)}, around the {fig.mark} change
      </figcaption>
      <div className="rs-spark2-grid">
        {fig.items.map((it) => (
          <SparkCell key={it.label} it={it} years={fig.years} mark={fig.mark} accent={accent} />
        ))}
      </div>
    </figure>
  );
}

export function BarPair({ fig }: { fig: BarsFig }) {
  const max = Math.max(...fig.items.map((i) => i.value), 1);
  return (
    <figure className="rs-fig rs-bars">
      <figcaption>{fig.title}</figcaption>
      <ul>
        {fig.items.map((it) => (
          <li key={it.label} data-tone={it.tone}>
            <div className="rs-bars-head">
              <span>
                {it.label}
                {it.note && <small>{it.note}</small>}
              </span>
              <b>{it.display ?? fmt(it.value, fig.unit)}</b>
            </div>
            <div className="rs-bars-track" aria-hidden>
              <span style={{ width: ((100 * it.value) / max).toFixed(1) + "%" }} />
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function CashDebt({ fig, accent = "var(--rs-ink-strong)" }: { fig: CashDebtFig; accent?: string }) {
  const [ref, W] = useWidth<HTMLElement>(520);
  const id = React.useId();
  const { years, capital, debt } = fig;
  const n = years.length;
  const H = 236,
    T = 30,
    B = 26,
    L = 52,
    R = Math.min(124, Math.max(92, Math.round(W * 0.22)));
  const ticks = niceTicks(0, Math.max(...capital, ...debt, 1), 3);
  const hi = Math.max(...capital, ...debt, ticks.at(-1)!);
  // Step-after: each year holds its year-end value until the next year.
  const X = (i: number) => L + (i * (W - L - R)) / n;
  const Y = (v: number) => T + ((hi - v) * (H - T - B)) / (hi || 1);
  const step = (vals: number[]) => `M${X(0)} ${Y(0)}` + vals.map((v, i) => `L${X(i).toFixed(1)} ${Y(v).toFixed(1)}L${X(i + 1).toFixed(1)} ${Y(v).toFixed(1)}`).join("") + `L${X(n)} ${Y(0)}Z`;
  const top = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}L${X(i + 1).toFixed(1)} ${Y(v).toFixed(1)}`).join("");
  const peak = debt.reduce((b, v, i) => (v > debt[b] ? i : b), 0);
  const ends = [
    { name: "Debt", v: debt[n - 1], y: Y(debt[n - 1]), y0: Y(debt[n - 1]), tone: "bad" },
    { name: "Capital fund", v: capital[n - 1], y: Y(capital[n - 1]), y0: Y(capital[n - 1]), tone: "op" },
  ];
  spread(ends, 30, T, H - B - 8);
  const mi = fig.mark != null ? years.indexOf(fig.mark) : -1;
  const px = X(peak) + (X(1) - X(0)) / 2;
  return (
    <figure className="rs-fig" ref={ref}>
      <figcaption>{fig.title}</figcaption>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${id}t ${id}d`}>
        <title id={id + "t"}>{fig.title}</title>
        <desc id={id + "d"}>{`Debt peaked at ${fmt(debt[peak], "CAD M")} in ${years[peak]} and was ${fmt(debt[n - 1], "CAD M")} in ${years[n - 1]}. The capital fund ended at ${fmt(capital[n - 1], "CAD M")}.`}</desc>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R + 4} y1={Y(t)} y2={Y(t)} className="rs-gridline" />
            <text x={L - 8} y={Y(t) + 4} textAnchor="end" className="rs-tick">
              {axisFmt(t, "CAD M")}
            </text>
          </g>
        ))}
        {yearTicks(years, X).map((i) => (
          <text key={i} x={X(i) + (i === n - 1 ? X(1) - X(0) : 0)} y={H - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="rs-tick">
            {years[i]}
          </text>
        ))}
        <path d={step(capital)} className="rs-step rs-step-op" />
        <path d={top(capital)} className="rs-step-line rs-step-line-op" />
        <path d={step(debt)} className="rs-step rs-step-bad" />
        <path d={top(debt)} className="rs-step-line rs-step-line-bad" />
        {mi >= 0 && <line x1={X(mi)} x2={X(mi)} y1={T - 6} y2={H - B} className="rs-markline" />}
        {debt[peak] > 0 && (
          <g className="rs-anno">
            <circle cx={px} cy={Y(debt[peak])} r={4} fill={accent} className="rs-mark-dot" />
            <text x={Math.min(Math.max(px, L + 60), W - R - 60)} y={Y(debt[peak]) - 10} textAnchor="middle">
              {`peak ${fmt(debt[peak], "CAD M")} · ${years[peak]}`}
            </text>
          </g>
        )}
        {ends.map((e) => (
          <g key={e.name} className={"rs-end rs-end-" + e.tone}>
            <path d={`M${X(n) + 2} ${e.y0}L${W - R + 8} ${e.y}`} className="rs-leader" />
            <text x={W - R + 12} y={e.y - 2} className="rs-end-name">
              {e.name}
            </text>
            <text x={W - R + 12} y={e.y + 13} className="rs-end-value">
              {fmt(e.v, "CAD M")}
            </text>
          </g>
        ))}
      </svg>
      <SrTable
        caption={fig.title + " (selected years)"}
        years={years}
        mark={fig.mark}
        cols={[
          { name: "Capital fund", values: capital, unit: "CAD M" },
          { name: "Debt", values: debt, unit: "CAD M" },
        ]}
      />
    </figure>
  );
}

// ---------- mini map ----------
export type MapFig = {
  kind: "sections" | "project";
  paths: { pts: Pt[]; line: number | null }[];
  labels: { xy: Pt; text: string; kind: string }[];
  focus?: string | null;
};

// Splits a long "A–B" name over two lines at the dash.
const wrap = (t: string) => (t.length > 20 && t.includes("–") ? [t.slice(0, t.indexOf("–") + 1), t.slice(t.indexOf("–") + 1)] : [t]);

export function MiniMap({ lines, map }: { lines: Pt[][]; map: MapFig }) {
  const [ref, W] = useWidth<HTMLElement>(340);
  const S = 1000;
  // Frame the highlighted paths with context around them, at a 4:3 aspect.
  const hl = map.paths.flatMap((p) => p.pts);
  const xs = hl.map((p) => p[0]),
    ys = hl.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  let w = Math.max((Math.max(...xs) - Math.min(...xs)) * 1.5, 0.3),
    h = Math.max((Math.max(...ys) - Math.min(...ys)) * 1.5, w * 0.75);
  w = Math.max(w, h / 0.75);
  h = w * 0.75;
  const vb = [(cx - w / 2) * S, (cy - h / 2) * S, w * S, h * S];
  const k = vb[2] / W; // viewBox units per CSS pixel
  const Hpx = Math.round(W * 0.75);
  const dd = (pts: Pt[]) => d(pts, S);
  const project = map.kind === "project";
  const colour = (p: MapFig["paths"][number]) => (p.line == null ? "var(--rs-project)" : LINE[p.line] ?? "var(--rs-ink)");
  // Labels: corridor names above the route, terminal stops below its ends (pointing outward),
  // section names beside them. Any label that would overlap one already placed is dropped.
  const xsAll = map.labels.map((l) => l.xy[0]);
  const west = Math.min(...xsAll),
    east = Math.max(...xsAll);
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const labels = map.labels.flatMap((l) => {
    const x = l.xy[0] * S,
      y = l.xy[1] * S;
    const text = wrap(l.text);
    const fs = (l.kind === "corridor" ? 12.5 : 11.5) * k;
    const tw = Math.max(...text.map((t) => t.length)) * fs * 0.56;
    let anchor: "start" | "end" | "middle", tx: number, ty: number;
    if (l.kind === "corridor") {
      anchor = "middle";
      tx = x;
      ty = y - 14 * k - (text.length - 1) * fs * 1.15;
    } else if (l.kind === "stop") {
      anchor = l.xy[0] === west && west !== east ? "end" : l.xy[0] === east && west !== east ? "start" : "middle";
      tx = x + (anchor === "end" ? 4 : anchor === "start" ? -4 : 0) * k;
      ty = y + 20 * k;
    } else {
      anchor = l.xy[0] * S > vb[0] + vb[2] * 0.62 ? "end" : "start";
      tx = x + (anchor === "end" ? -12 : 12) * k;
      ty = y - (text.length > 1 ? 10 : 4) * k;
    }
    // Keep labels inside the frame.
    const x0 = anchor === "start" ? tx : anchor === "end" ? tx - tw : tx - tw / 2;
    const shift = Math.max(0, vb[0] + 6 * k - x0) - Math.max(0, x0 + tw - (vb[0] + vb[2] - 6 * k));
    tx += shift;
    const bx = { x0: x0 + shift, x1: x0 + shift + tw, y0: ty - fs, y1: ty + (text.length - 1) * fs * 1.15 + 3 * k };
    if (placed.some((p) => bx.x0 < p.x1 && p.x0 < bx.x1 && bx.y0 < p.y1 && p.y0 < bx.y1)) return [];
    placed.push(bx);
    return [{ l, text, fs, anchor, tx, ty }];
  });
  const usedLines = [...new Set(map.paths.map((p) => p.line).filter((x): x is number => x != null))];
  const what = project
    ? `${map.labels[0]?.text ?? "Project"}, a conceptual route from ${map.labels[1]?.text ?? "?"} to ${map.labels[2]?.text ?? "?"}`
    : `slow-zone sections: ${map.labels.map((l) => l.text).join(", ")}`;
  return (
    <figure className="rs-minimap" ref={ref}>
      <div className="rs-map-badges" aria-hidden>
        {lines.map((_, i) => (
          <span key={i} className="rs-lbadge" data-line={LINE_NO[i]} data-dim={!project && !usedLines.includes(i) ? "" : undefined}>
            {LINE_NO[i]}
          </span>
        ))}
        <span className="rs-map-tag">{project ? "New line · conceptual" : "Slow zones"}</span>
      </div>
      <svg width={W} height={Hpx} viewBox={vb.map((x) => x.toFixed(1)).join(" ")} role="img" aria-label={"Map of " + what}>
        {lines.map((pts, i) => (
          <path key={i} d={dd(pts)} stroke={LINE[i]} strokeWidth={2.6 * k} className="rs-mini-line" />
        ))}
        {map.paths.map((p, i) => (
          <g key={i}>
            <path d={dd(p.pts)} strokeWidth={11 * k} className="rs-mini-casing" />
            <path d={dd(p.pts)} strokeWidth={5.5 * k} stroke={colour(p)} className="rs-mini-hl" />
          </g>
        ))}
        {project &&
          map.paths.flatMap((p, i) =>
            p.pts.map(([x, y], j) => <circle key={i + "-" + j} cx={x * S} cy={y * S} r={3.6 * k} strokeWidth={2 * k} className="rs-mini-stop" />),
          )}
        {labels.map(({ l, text, fs, anchor, tx, ty }) => (
          <text key={l.text + l.xy[0]} x={tx} y={ty} fontSize={fs} strokeWidth={3.5 * k} textAnchor={anchor} className={"rs-mini-label rs-mini-label-" + l.kind}>
            {text.map((t, j) => (
              <tspan key={j} x={tx} dy={j ? fs * 1.15 : 0}>
                {t}
              </tspan>
            ))}
          </text>
        ))}
      </svg>
    </figure>
  );
}
