// Server-rendered SVG figures for /research. Coordinates arrive normalized from
// lib/research/load.js: x 0..1 west to east, y 0..1/aspect north to south.
type Pt = [number, number];

// Bounding box of every point, padded, in the w-scaled coordinate space.
function box(groups: Pt[][], w: number, pad: number) {
  const all = groups.flat();
  const xs = all.map((p) => p[0] * w),
    ys = all.map((p) => p[1] * w);
  const x0 = Math.min(...xs) - pad,
    y0 = Math.min(...ys) - pad;
  return `${x0.toFixed(1)} ${y0.toFixed(1)} ${(Math.max(...xs) - x0 + pad).toFixed(1)} ${(Math.max(...ys) - y0 + pad).toFixed(1)}`;
}
const d = (pts: Pt[], w: number) => "M" + pts.map(([x, y]) => (x * w).toFixed(1) + " " + (y * w).toFixed(1)).join("L");

// Line colours in the order the research data lists lines: 1, 2, then 4 from engine 6.
const colours = ["var(--line-1)", "var(--line-2)", "var(--line-4)"];

export function HeroMap({ lines, stations, aspect }: { lines: Pt[][]; stations: Pt[][]; aspect: number }) {
  void aspect;
  const w = 1000;
  return (
    <svg className="rs-hero-map" viewBox={box(lines, w, 24)} role="img" aria-labelledby="hero-map-title">
      <title id="hero-map-title">{`${lines.length > 2 ? "Lines 1, 2 and 4" : "Lines 1 and 2"} of the Toronto subway, drawn from TTC GTFS shapes`}</title>
      {lines.map((pts, i) => (
        <g key={i}>
          <path d={d(pts, w)} className="rs-casing" />
          <path id={"rs-line-" + i} d={d(pts, w)} stroke={colours[i]} className="rs-line" />
        </g>
      ))}
      {stations.map((list, i) =>
        list.map(([x, y], k) => <circle key={i + "-" + k} cx={x * w} cy={y * w} r={4.2} className="rs-station" stroke={colours[i]} />),
      )}
      <g className="rs-trains" aria-hidden>
        {lines.flatMap((pts, i) =>
          [0, 1, 2].map((k) => (
            <circle key={i + "-" + k} r={8} stroke={colours[i]} className="rs-train">
              <animateMotion dur={(i ? 26 : 32) + "s"} begin={-k * (i ? 8.7 : 10.6) + "s"} repeatCount="indefinite" keyPoints={k % 2 ? "1;0" : "0;1"} keyTimes="0;1" calcMode="linear">
                <mpath href={"#rs-line-" + i} />
              </animateMotion>
            </circle>
          )),
        )}
      </g>
    </svg>
  );
}

export type Series = { label: string; unit: string; years: number[]; values: number[] };
const fmt = (v: number, unit: string) =>
  unit === "CAD"
    ? "$" + v.toFixed(2)
    : unit === "CAD M"
      ? v >= 1000
        ? "$" + (v / 1000).toFixed(1) + "B"
        : "$" + Math.round(v) + "M"
      : unit === "%"
        ? Math.round(v) + "%"
        : Math.round(v).toLocaleString("en-CA");

export function Spark({ s, mark }: { s: Series; mark?: number }) {
  const w = 320,
    h = 96,
    pad = 6;
  const lo = Math.min(0, ...s.values),
    hi = Math.max(...s.values, lo + 1e-9);
  const x = (i: number) => pad + (i * (w - 2 * pad)) / Math.max(1, s.values.length - 1);
  const y = (v: number) => h - 18 - ((v - lo) * (h - 36)) / (hi - lo || 1);
  const pts = s.values.map((v, i) => x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ");
  const at = mark != null ? s.years.indexOf(mark) : -1;
  const peak = s.values.reduce((b, v, i) => (v > s.values[b] ? i : b), 0);
  const i = at >= 0 ? at : peak;
  return (
    <figure className="rs-spark">
      <figcaption>{s.label}</figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${s.label}: ${fmt(s.values[0], s.unit)} in ${s.years[0]}, ${fmt(s.values[i], s.unit)} in ${s.years[i]}, ${fmt(s.values.at(-1)!, s.unit)} in ${s.years.at(-1)}`}>
        <polygon points={`${x(0)},${h - 18} ${pts} ${x(s.values.length - 1)},${h - 18}`} className="rs-area" />
        <polyline points={pts} className="rs-stroke" />
        <line x1={x(i)} x2={x(i)} y1={8} y2={h - 18} className="rs-mark" />
        <circle cx={x(i)} cy={y(s.values[i])} r={3.5} className="rs-dot" />
        <text x={Math.min(w - 4, Math.max(4, x(i)))} y={y(s.values[i]) - 7} textAnchor={x(i) > w * 0.8 ? "end" : x(i) < w * 0.2 ? "start" : "middle"} className="rs-value">
          {fmt(s.values[i], s.unit)}
        </text>
        <text x={pad} y={h - 3} className="rs-axis">
          {s.years[0]}
        </text>
        <text x={w - pad} y={h - 3} textAnchor="end" className="rs-axis">
          {s.years.at(-1)}
        </text>
        {i > 2 && i < s.years.length - 4 && (
          <text x={x(i)} y={h - 3} textAnchor="middle" className="rs-axis">
            {s.years[i]}
          </text>
        )}
      </svg>
    </figure>
  );
}

export function MiniMap({ lines, aspect, paths, warn }: { lines: Pt[][]; aspect: number; paths: Pt[][]; warn?: boolean }) {
  void aspect;
  const w = 300;
  return (
    <svg className="rs-mini" viewBox={box([...lines, ...paths], w, 10)} role="img" aria-label={warn ? "Map of slow-zone sections" : "Map of the project's route"}>
      {lines.map((pts, i) => (
        <path key={i} d={d(pts, w)} className="rs-mini-line" stroke={colours[i]} />
      ))}
      {paths.map((pts, i) => (
        <path key={"h" + i} d={d(pts, w)} className={warn ? "rs-mini-warn" : "rs-mini-project"} />
      ))}
      {!warn &&
        paths.flatMap((pts, i) => pts.map(([px, py], k) => <circle key={i + "-" + k} cx={px * w} cy={py * w} r={2.6} className="rs-mini-stop" />))}
    </svg>
  );
}

// Score against reported tokens per run, log-scaled. Only runs with reported tokens appear.
export function TokenChart({ points, adjusted }: { points: { name: string; score: number; tokens: number }[]; adjusted: boolean }) {
  if (!points.length) return null;
  const w = 640,
    h = 300,
    l = 64,
    b = 40;
  const tx = points.map((p) => Math.log10(p.tokens));
  const lo = Math.floor(Math.min(...tx) * 2) / 2 - 0.25,
    hi = Math.ceil(Math.max(...tx) * 2) / 2 + 0.25;
  const sv = points.map((p) => p.score);
  const slo = Math.min(...sv) - (adjusted ? 20000 : 1),
    shi = Math.max(...sv) + (adjusted ? 20000 : 1);
  const X = (t: number) => l + ((Math.log10(t) - lo) * (w - l - 20)) / (hi - lo);
  const Y = (s: number) => 16 + ((shi - s) * (h - b - 16)) / (shi - slo);
  const ticks = [];
  for (let e = Math.ceil(lo); e <= hi; e += 0.5) ticks.push(Math.pow(10, e));
  const label = (t: number) => (t >= 1e6 ? (t / 1e6).toFixed(t >= 1e7 ? 0 : 1) + "M" : Math.round(t / 1e3) + "k");
  return (
    <svg className="rs-scatter" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Score against tokens per run">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={X(t)} x2={X(t)} y1={16} y2={h - b} className="rs-grid" />
          <text x={X(t)} y={h - b + 18} textAnchor="middle" className="rs-axis">
            {label(t)}
          </text>
        </g>
      ))}
      <text x={(w + l) / 2} y={h - 4} textAnchor="middle" className="rs-axis">
        Tokens per 30-year run (input + output, log scale)
      </text>
      <text x={14} y={h / 2} transform={`rotate(-90 14 ${h / 2})`} textAnchor="middle" className="rs-axis">
        {adjusted ? "Adjusted trips/day" : "Score (0–100)"}
      </text>
      {points.map((p) => (
        <g key={p.name}>
          <circle cx={X(p.tokens)} cy={Y(p.score)} r={6} className="rs-point" />
          <text x={X(p.tokens) + 10} y={Y(p.score) + 4} className="rs-point-label">
            {p.name.split(" · ")[0]} · {adjusted ? Math.round(p.score).toLocaleString("en-CA") : p.score.toFixed(1)}
          </text>
        </g>
      ))}
    </svg>
  );
}
