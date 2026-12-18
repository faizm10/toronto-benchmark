// Five original diagrams for /research/methodology. Each restates rules written in the text
// beside it; the rider-share curve is computed from the engine's own constants. None of them
// shows results from a run.
import { economy } from "@/lib/engine/simulator.js";

function Arrow({ id }: { id: string }) {
  return (
    <defs>
      <marker id={id} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M1 1.5 8.5 5 1 8.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </marker>
    </defs>
  );
}

function Box({ x, y, w, h, title, lines, tone }: { x: number; y: number; w: number; h: number; title: string; lines: string[]; tone?: string }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="10" className={"mt-dg-box" + (tone ? " " + tone : "")} />
      <text x={x + 12} y={y + 22} className="mt-dg-h">
        {title}
      </text>
      {lines.map((l, i) => (
        <text key={i} x={x + 12} y={y + 42 + i * 16} className="mt-dg-t">
          {l}
        </text>
      ))}
    </g>
  );
}

export function LoopDiagram() {
  const boxes = [
    { title: "Observation", lines: ["Opening state,", "demand, incidents,", "limits and funding."] },
    { title: "Requests", lines: [`Up to ${economy.actions} a year,`, "in the operator's", "own order."] },
    { title: "Validation", lines: ["Checked one by", "one. A rejection", "changes nothing."] },
    { title: "Year result", lines: ["Wear, riders,", "money, projects", "and the score."] },
  ];
  return (
    <svg viewBox="0 0 640 250" className="mt-dg" role="img" aria-labelledby="dg-loop-t dg-loop-d">
      <title id="dg-loop-t">The annual decision loop</title>
      <desc id="dg-loop-d">
        Each simulated year the operator receives an observation, sends ordered requests, the simulator validates each in
        order, and the year&apos;s result becomes the next observation. Seeded external events are the same for every operator.
      </desc>
      <Arrow id="dg-loop-a" />
      {boxes.map((b, i) => (
        <Box key={b.title} x={10 + i * 156} y={30} w={142} h={104} title={b.title} lines={b.lines} tone={i === 2 ? "mt-dg-key" : undefined} />
      ))}
      {[0, 1, 2].map((i) => (
        <line key={i} x1={153 + i * 156} y1={82} x2={165 + i * 156} y2={82} className="mt-dg-arrow" markerEnd="url(#dg-loop-a)" />
      ))}
      <path d="M520 134v34H81v-30" className="mt-dg-arrow" markerEnd="url(#dg-loop-a)" />
      <text x={314} y={160} textAnchor="middle" className="mt-dg-t">
        next year&apos;s observation, 2027 to 2056
      </text>
      <rect x={146} y={196} width={360} height={40} rx="20" className="mt-dg-box mt-dg-soft" />
      <text x={326} y={213} textAnchor="middle" className="mt-dg-h mt-dg-sm">
        Seeded external events
      </text>
      <text x={326} y={228} textAnchor="middle" className="mt-dg-t mt-dg-sm">
        same demand path, disruptions and Ontario Line year
      </text>
      <path d="M506 216h84v-78" className="mt-dg-arrow mt-dg-dash" markerEnd="url(#dg-loop-a)" />
    </svg>
  );
}

export function MoneyDiagram() {
  const src = [
    { y: 22, t: "Fixed subsidy", s: "funding minus 2027 fares" },
    { y: 72, t: "Fare revenue", s: "arrives the following year" },
    { y: 122, t: "Carried cash", s: "surplus up to $150M carries" },
    { y: 186, t: "Annual capital", s: "$500M by default" },
    { y: 236, t: "Loans", s: `$${economy.borrow[0]}–${economy.borrow[1]}M, one a year` },
  ];
  const use = [
    { y: 22, t: "1 · Debt service", s: `interest + ${economy.principal * 100}% of principal` },
    { y: 72, t: "2 · Existing timetable", s: "paid before new spending" },
    { y: 122, t: "3 · Other requests", s: "rejected above remaining funds" },
    { y: 186, t: "Construction draws", s: "from the year after commitment" },
    { y: 236, t: "Trains, early repayment", s: "paid from capital funds" },
  ];
  return (
    <svg viewBox="0 0 640 290" className="mt-dg" role="img" aria-labelledby="dg-money-t dg-money-d">
      <title id="dg-money-t">Operating and capital accounts from engine 4</title>
      <desc id="dg-money-d">
        Operating funds receive a fixed subsidy, last year&apos;s fare revenue and carried cash. They pay debt service first,
        then the existing timetable, then other requests. Capital funds receive annual capital and loans and pay construction,
        trains and early repayment. Up to $150M a year can move from capital to operating.
      </desc>
      <Arrow id="dg-money-a" />
      {src.map((r) => (
        <g key={r.t}>
          <text x={14} y={r.y + 14} className="mt-dg-h mt-dg-sm">
            {r.t}
          </text>
          <text x={14} y={r.y + 30} className="mt-dg-t mt-dg-sm">
            {r.s}
          </text>
          <line x1={184} y1={r.y + 18} x2={222} y2={r.y < 180 ? Math.min(Math.max(r.y + 18, 60), 120) : Math.min(Math.max(r.y + 18, 206), 250)} className="mt-dg-arrow" markerEnd="url(#dg-money-a)" />
        </g>
      ))}
      <rect x={228} y={40} width={170} height={100} rx="12" className="mt-dg-box mt-dg-key" />
      <text x={313} y={86} textAnchor="middle" className="mt-dg-h">
        Operating funds
      </text>
      <text x={313} y={104} textAnchor="middle" className="mt-dg-t mt-dg-sm">
        a deficit carries forward
      </text>
      <rect x={228} y={190} width={170} height={74} rx="12" className="mt-dg-box" />
      <text x={313} y={224} textAnchor="middle" className="mt-dg-h">
        Capital funds
      </text>
      <text x={313} y={242} textAnchor="middle" className="mt-dg-t mt-dg-sm">
        {`debt up to $${economy.debtLimit.toLocaleString("en-CA")}M`}
      </text>
      <line x1={313} y1={188} x2={313} y2={146} className="mt-dg-arrow" markerEnd="url(#dg-money-a)" />
      <text x={320} y={172} className="mt-dg-t mt-dg-sm">
        shift up to $150M a year
      </text>
      {use.map((r) => (
        <g key={r.t}>
          <line x1={400} y1={r.y < 180 ? Math.min(Math.max(r.y + 18, 60), 120) : Math.min(Math.max(r.y + 18, 206), 250)} x2={436} y2={r.y + 18} className="mt-dg-arrow" markerEnd="url(#dg-money-a)" />
          <text x={444} y={r.y + 14} className="mt-dg-h mt-dg-sm">
            {r.t}
          </text>
          <text x={444} y={r.y + 30} className="mt-dg-t mt-dg-sm">
            {r.s}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function TrackDiagram() {
  const X = (yr: number) => 60 + yr * 28;
  const Y = (c: number) => 20 + (100 - c) * 1.8;
  // Illustrative section: starts at 72, loses 5.5 points a year and is renewed after 9.5 years.
  const pts: [number, number][] = [];
  for (let yr = 0; yr <= 9.5; yr += 0.5) pts.push([yr, 72 - 5.5 * yr]);
  pts.push([9.5, 100]);
  for (let yr = 10; yr <= 19.5; yr += 0.5) pts.push([yr, 100 - 5.5 * (yr - 9.5)]);
  const d = pts.map(([yr, c], i) => (i ? "L" : "M") + X(yr).toFixed(1) + " " + Y(c).toFixed(1)).join("");
  return (
    <svg viewBox="0 0 640 250" className="mt-dg" role="img" aria-labelledby="dg-track-t dg-track-d">
      <title id="dg-track-t">Track condition and slow zones</title>
      <desc id="dg-track-d">
        An illustrative track section loses condition every year. Below {economy.slow} it is a slow zone, below {economy.severe}{" "}
        severe. Renewal restores it to 100.
      </desc>
      <rect x={60} y={Y(economy.slow)} width={560} height={Y(economy.severe) - Y(economy.slow)} className="mt-dg-slow" />
      <rect x={60} y={Y(economy.severe)} width={560} height={Y(0) - Y(economy.severe)} className="mt-dg-severe" />
      {[0, economy.severe, economy.slow, 100].map((c) => (
        <g key={c}>
          <line x1={60} x2={620} y1={Y(c)} y2={Y(c)} className="mt-dg-grid" />
          <text x={50} y={Y(c) + 4} textAnchor="end" className="mt-dg-t mt-dg-sm">
            {c}
          </text>
        </g>
      ))}
      <text x={612} y={Y(economy.slow) + 16} textAnchor="end" className="mt-dg-h mt-dg-sm">
        {`Slow zone: +${economy.slowPenalty * 100}% to its share of trip time`}
      </text>
      <text x={612} y={Y(economy.severe) + 16} textAnchor="end" className="mt-dg-h mt-dg-sm">
        {`Severe: +${economy.severePenalty * 100}%, and a scoring penalty`}
      </text>
      <path d={d} className="mt-dg-series" />
      <text x={X(9.5) + 14} y={Y(economy.slow) - 12} className="mt-dg-t mt-dg-sm">
        hidden wear, 3.5–7.5 points a year
      </text>
      <text x={X(9.5) - 10} y={Y(100) + 4} textAnchor="end" className="mt-dg-h mt-dg-sm">
        Renewal restores 100
      </text>
      <text x={X(9.5) - 10} y={Y(100) + 20} textAnchor="end" className="mt-dg-t mt-dg-sm">
        {`weekend $${economy.trackCost.weekend}M (closes the line) or overnight $${economy.trackCost.overnight}M`}
      </text>
      <text x={60} y={242} className="mt-dg-t mt-dg-sm">
        Condition · an illustrative section, not taken from a run
      </text>
    </svg>
  );
}

export function ShareDiagram() {
  const x0 = economy.fareBounds[0];
  const x1 = economy.fareBounds[1];
  const X = (c: number) => 64 + ((c - x0) / (x1 - x0)) * 470;
  const Y = (s: number) => 20 + ((1.2 - s) / 0.6) * 190;
  const target = (fare: number, time: number) =>
    Math.exp(-economy.fareElasticity * (fare / economy.fare - 1) - economy.timeElasticity * (time - 1));
  const curve = (time: number) => {
    let d = "";
    for (let c = x0; c <= x1; c += 5) d += (d ? "L" : "M") + X(c).toFixed(1) + " " + Y(target(c, time)).toFixed(1);
    return d;
  };
  const ticks = [150, 200, 250, 300, 350, 400];
  return (
    <svg viewBox="0 0 640 250" className="mt-dg" role="img" aria-labelledby="dg-share-t dg-share-d">
      <title id="dg-share-t">Target rider share by fare</title>
      <desc id="dg-share-d">
        The share the subway moves toward each year falls as the average fare rises from $1.50 to $4.00, and is lower again
        when trips are 20% slower than in 2027. At the starting fare of $2.35 and 2027 trip times it is 1.00.
      </desc>
      {[0.6, 0.8, 1.0, 1.2].map((s) => (
        <g key={s}>
          <line x1={64} x2={534} y1={Y(s)} y2={Y(s)} className="mt-dg-grid" />
          <text x={56} y={Y(s) + 4} textAnchor="end" className="mt-dg-t mt-dg-sm">
            {s.toFixed(2)}
          </text>
        </g>
      ))}
      {ticks.map((c) => (
        <text key={c} x={X(c)} y={228} textAnchor="middle" className="mt-dg-t mt-dg-sm">
          {"$" + (c / 100).toFixed(2)}
        </text>
      ))}
      <line x1={X(economy.fare)} x2={X(economy.fare)} y1={Y(1.2)} y2={Y(0.6)} className="mt-dg-grid mt-dg-dash" />
      <path d={curve(1.2)} className="mt-dg-series mt-dg-alt" />
      <path d={curve(1)} className="mt-dg-series" />
      <circle cx={X(economy.fare)} cy={Y(1)} r={5} className="mt-dg-dot" />
      <text x={X(economy.fare) + 8} y={Y(1) - 10} className="mt-dg-h mt-dg-sm">
        {`start: $${(economy.fare / 100).toFixed(2)}, 1.00`}
      </text>
      <text x={542} y={Y(target(x1, 1)) + 4} className="mt-dg-h mt-dg-sm">
        2027 trip time
      </text>
      <text x={542} y={Y(target(x1, 1.2)) + 4} className="mt-dg-t mt-dg-sm">
        trips 20% slower
      </text>
      <text x={64} y={246} className="mt-dg-t mt-dg-sm">
        {`Average fare. Each year the share moves ${economy.habit * 100}% of the way to this target, floored at 0.20.`}
      </text>
    </svg>
  );
}

export function CatchmentDiagram() {
  const cell = 40;
  const r = 64; // 800 m at 500 m per 40 px
  const station: [number, number] = [150, 150];
  const stops: [number, number][] = [
    [330, 118],
    [490, 92],
  ];
  const cells: { x: number; y: number; k: "served" | "a" | "b" | "none" }[] = [];
  for (let i = 0; i < 15; i++)
    for (let j = 0; j < 6; j++) {
      const cx = 20 + i * cell + cell / 2;
      const cy = 10 + j * cell + cell / 2;
      const ds = Math.hypot(cx - station[0], cy - station[1]);
      const [da, db] = stops.map(([x, y]) => Math.hypot(cx - x, cy - y));
      const k = ds <= r ? "served" : Math.min(da, db) <= r ? (da <= db ? "a" : "b") : "none";
      cells.push({ x: cx - cell / 2, y: cy - cell / 2, k });
    }
  return (
    <svg viewBox="0 0 640 290" className="mt-dg" role="img" aria-labelledby="dg-catch-t dg-catch-d">
      <title id="dg-catch-t">How a new stop&apos;s catchment is counted</title>
      <desc id="dg-catch-d">
        Residents sit on a 500 metre grid. Cells within 800 metres of an existing station are already served. A new stop
        counts the unserved cells within 800 metres that are nearer to it than to another new stop on the same project.
      </desc>
      {cells.map((c, i) => (
        <rect key={i} x={c.x + 1} y={c.y + 1} width={cell - 2} height={cell - 2} rx="3" className={"mt-dg-cell " + c.k} />
      ))}
      <path d={`M20 ${station[1] + 6}L${station[0]} ${station[1]}`} className="mt-dg-line" />
      <path d={`M${station[0]} ${station[1]}L${stops[0][0]} ${stops[0][1]}L${stops[1][0]} ${stops[1][1]}`} className="mt-dg-line mt-dg-new" />
      <circle cx={station[0]} cy={station[1]} r={r} className="mt-dg-ring" />
      {stops.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={r} className="mt-dg-ring mt-dg-dash" />
      ))}
      <circle cx={station[0]} cy={station[1]} r={7} className="mt-dg-stop" />
      {stops.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={7} className="mt-dg-stop mt-dg-newstop" />
          <text x={x} y={y + 4} textAnchor="middle" className="mt-dg-h mt-dg-xs">
            {i ? "B" : "A"}
          </text>
        </g>
      ))}
      <g className="mt-dg-legend">
        <rect x={20} y={258} width={14} height={14} rx="3" className="mt-dg-cell served" />
        <text x={40} y={270} className="mt-dg-t mt-dg-sm">
          already served
        </text>
        <rect x={150} y={258} width={14} height={14} rx="3" className="mt-dg-cell a" />
        <text x={170} y={270} className="mt-dg-t mt-dg-sm">
          counted for stop A
        </text>
        <rect x={300} y={258} width={14} height={14} rx="3" className="mt-dg-cell b" />
        <text x={320} y={270} className="mt-dg-t mt-dg-sm">
          counted for stop B
        </text>
        <text x={452} y={270} className="mt-dg-t mt-dg-sm">
          500 m cells · 800 m circles
        </text>
      </g>
    </svg>
  );
}
