// Five small original isometric illustrations for the "Five things that make it hard" cards.
// Decorative (the card text carries the meaning), drawn from boxes on an isometric grid.
type BoxProps = { x: number; y: number; z?: number; w: number; d: number; h: number; c: [string, string, string] };

const S = 6.2;
const O: [number, number] = [78, 34];
const P = (x: number, y: number, z = 0) => [O[0] + (x - y) * 0.866 * S, O[1] + (x + y) * 0.5 * S - z * S] as const;
const pts = (...v: (readonly [number, number])[]) => v.map(([a, b]) => a.toFixed(1) + "," + b.toFixed(1)).join(" ");

// An isometric box: top face, then the two visible sides (+y facing left, +x facing right).
function Box({ x, y, z = 0, w, d, h, c }: BoxProps) {
  return (
    <g>
      <polygon points={pts(P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h))} fill={c[1]} />
      <polygon points={pts(P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h))} fill={c[2]} />
      <polygon points={pts(P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h))} fill={c[0]} />
    </g>
  );
}
// A stripe painted on the +y side of a box between two heights.
function Band({ x, y, z, w, h, fill }: { x: number; y: number; z: number; w: number; h: number; fill: string }) {
  return <polygon points={pts(P(x, y, z), P(x + w, y, z), P(x + w, y, z + h), P(x, y, z + h))} fill={fill} />;
}
function Person({ x, y, z = 1, fill = "#e9e4d8" }: { x: number; y: number; z?: number; fill?: string }) {
  const [a, b] = P(x, y, z);
  return (
    <g>
      <rect x={a - 1.5} y={b - 7} width={3} height={6} rx={1.5} fill={fill} />
      <circle cx={a} cy={b - 8.6} r={1.7} fill={fill} />
    </g>
  );
}
// A train along +x: grey body with a band in the line colour and a dark window strip.
function Train({ x, y, z, len, accent }: { x: number; y: number; z: number; len: number; accent: string }) {
  return (
    <g>
      <Box x={x} y={y} z={z} w={len} d={1.8} h={1.7} c={["#d9d5cb", "#a9a398", "#8d877c"]} />
      <Band x={x} y={y + 1.8} z={z + 0.95} w={len} h={0.45} fill="#2b2926" />
      <Band x={x} y={y + 1.8} z={z + 0.3} w={len} h={0.35} fill={accent} />
    </g>
  );
}
const ground: [string, string, string] = ["#4a453e", "#35312c", "#2c2925"];
const deck: [string, string, string] = ["#6b6358", "#4f4941", "#433e37"];

function Frame({ children, label, sky }: { children: React.ReactNode; label: string; sky?: string }) {
  return (
    <svg className="rs-illo" viewBox="0 0 160 112" aria-hidden data-label={label}>
      {sky && <rect x="0" y="0" width="160" height="112" rx="10" fill={sky} />}
      {children}
    </svg>
  );
}

// 1 · Bloor–Yonge: two lines meet at one interchange, one budget.
function Interchange() {
  return (
    <Frame label="Two subway lines crossing at an interchange">
      <Box x={0} y={0} w={12} d={7} h={1} c={ground} />
      <Train x={0.4} y={3.6} z={1} len={11} accent="var(--rs-l2)" />
      <Box x={0.5} y={0.6} z={1} w={10.6} d={2.4} h={0.5} c={deck} />
      {/* upper deck carried on two piers, with the Line 1 train across it */}
      <Box x={4.2} y={-1.6} z={1} w={0.6} d={0.6} h={3.6} c={deck} />
      <Box x={7.6} y={-1.6} z={1} w={0.6} d={0.6} h={3.6} c={deck} />
      <Box x={3.4} y={-2.4} z={4.6} w={5.6} d={2.2} h={0.5} c={deck} />
      <Train x={3.6} y={-2.2} z={5.1} len={5.2} accent="var(--rs-l1)" />
      {/* stairs between the two platforms */}
      {[0, 1, 2, 3].map((k) => (
        <Box key={k} x={9.4 - k * 0.5} y={0.9} z={1.5 + k * 0.8} w={0.5} d={1.4} h={0.8} c={["#8a8174", "#5d564d", "#4d473f"]} />
      ))}
      <Person x={2} y={1.4} z={1.5} />
      <Person x={3.4} y={2.2} z={1.5} />
      <Person x={6} y={1.6} z={1.5} fill="var(--rs-l1)" />
    </Frame>
  );
}

// 2 · Ontario Line construction: money goes in years before anyone rides.
function Construction() {
  return (
    <Frame label="A construction site with a crane and tunnel rings">
      <Box x={0} y={0} w={12} d={7} h={1} c={ground} />
      {/* the dig: a dark pit in the ground */}
      <polygon points={pts(P(1.5, 2.2, 1), P(6.5, 2.2, 1), P(6.5, 5.4, 1), P(1.5, 5.4, 1))} fill="#151412" />
      <polygon points={pts(P(1.5, 2.2, 1), P(6.5, 2.2, 1), P(6.5, 2.2, 0.2), P(1.5, 2.2, 0.2))} fill="#24221f" />
      {/* tunnel rings waiting to go in */}
      {[0, 1, 2].map((k) => {
        const [a, b] = P(8.4 + k * 1.1, 4.6, 1.9);
        return <ellipse key={k} cx={a} cy={b} rx={6.5} ry={7.5} fill="none" stroke="#b9b1a3" strokeWidth={2.2} />;
      })}
      {/* crane: mast, jib, counterweight, cable and a load in the line colour */}
      <Box x={8.6} y={0.6} z={1} w={0.6} d={0.6} h={10} c={["#f0c84a", "#c99d24", "#a8811a"]} />
      {(() => {
        const top = P(8.9, 0.9, 11),
          tip = P(1.6, 0.9, 11),
          back = P(11.6, 0.9, 11),
          hook = P(3.6, 0.9, 6.4);
        return (
          <g>
            <line x1={tip[0]} y1={tip[1]} x2={back[0]} y2={back[1]} stroke="#f0c84a" strokeWidth={2} />
            <line x1={top[0]} y1={top[1] - 6} x2={tip[0]} y2={tip[1]} stroke="#c99d24" strokeWidth={0.8} />
            <rect x={back[0] - 4} y={back[1] - 1} width={6} height={4} fill="#57504a" />
            <line x1={P(3.6, 0.9, 11)[0]} y1={P(3.6, 0.9, 11)[1]} x2={hook[0]} y2={hook[1]} stroke="#d9d5cb" strokeWidth={0.7} />
          </g>
        );
      })()}
      <Box x={3.1} y={0.4} z={4.8} w={1.1} d={1} h={1.2} c={["var(--rs-l2)", "#007a45", "#006a3c"]} />
      {/* the planned alignment, dashed */}
      <polyline points={pts(P(0.4, 6.2, 1), P(11.6, 6.2, 1))} stroke="var(--rs-l2)" strokeWidth={1.6} strokeDasharray="3 3" fill="none" />
      <Person x={7.2} y={5.6} />
    </Frame>
  );
}

// 3 · Worn track: wear keeps coming whether or not anyone acts.
function WornTrack() {
  const ties = Array.from({ length: 11 }, (_, k) => k);
  return (
    <Frame label="Worn railway track with cracked ties and a slow sign">
      <Box x={0} y={0} w={12} d={7} h={1} c={ground} />
      <Box x={0.2} y={2} z={1} w={11.6} d={3.2} h={0.3} c={["#5b544b", "#433e37", "#3a3630"]} />
      {ties.map((k) => (
        <Box key={k} x={0.6 + k * 1.05} y={2.2} z={1.3} w={0.5} d={2.8} h={0.25} c={k === 4 || k === 7 ? ["#2e2a25", "#24211d", "#1f1c19"] : ["#8a7a64", "#6a5d4c", "#5a4f41"]} />
      ))}
      {[2.9, 4.3].map((y) => (
        <polyline key={y} points={pts(P(0.2, y, 1.65), P(11.8, y, 1.65))} stroke="#cfc9bd" strokeWidth={1.4} fill="none" />
      ))}
      {/* a crack and rust on the worn stretch */}
      <polyline points={pts(P(4.7, 2.4, 1.56), P(4.9, 3.6, 1.56), P(4.6, 4.8, 1.56))} stroke="var(--rs-bad)" strokeWidth={0.9} fill="none" />
      <polyline points={pts(P(7.8, 2.4, 1.56), P(7.6, 3.8, 1.56))} stroke="var(--rs-bad)" strokeWidth={0.9} fill="none" />
      {/* slow-zone sign */}
      {(() => {
        const base = P(9.6, 6, 1),
          top = P(9.6, 6, 5.2);
        return (
          <g>
            <line x1={base[0]} y1={base[1]} x2={top[0]} y2={top[1]} stroke="#9c958a" strokeWidth={1.4} />
            <rect x={top[0] - 6} y={top[1] - 6} width={12} height={12} rx={1.5} transform={`rotate(45 ${top[0]} ${top[1]})`} fill="var(--rs-l3)" />
            <rect x={top[0] - 3.4} y={top[1] - 0.8} width={6.8} height={1.6} fill="#151413" />
          </g>
        );
      })()}
    </Frame>
  );
}

// 4 · Platform crowding: what riders do shows up only in the numbers.
function Crowding() {
  const crowd: [number, number][] = [
    [1.2, 1.2], [2.1, 0.8], [2.6, 1.9], [3.4, 1.1], [4.2, 1.7], [4.9, 0.9], [5.6, 1.6], [6.4, 1.1],
    [7.1, 1.8], [7.9, 1.0], [8.6, 1.6], [9.4, 1.2], [3.0, 2.6], [5.2, 2.5], [6.9, 2.6], [8.8, 2.5],
  ];
  return (
    <Frame label="A crowded platform beside a train, with a departures board">
      <Box x={0} y={0} w={12} d={7} h={1} c={ground} />
      <Box x={0.3} y={0.3} z={1} w={11.4} d={3} h={0.6} c={deck} />
      <Train x={0.4} y={4} z={1} len={11.2} accent="var(--rs-l4)" />
      {crowd.map(([x, y], k) => (
        <Person key={k} x={x} y={y} z={1.6} fill={k % 5 === 2 ? "var(--rs-l4)" : "#e9e4d8"} />
      ))}
      {/* departures board on a post, its bars showing load */}
      {(() => {
        const [a, b] = P(10.8, 0.6, 5.6);
        return (
          <g>
            <line x1={P(10.8, 0.6, 1.6)[0]} y1={P(10.8, 0.6, 1.6)[1]} x2={a} y2={b} stroke="#9c958a" strokeWidth={1.2} />
            <rect x={a - 9} y={b - 9} width={18} height={11} rx={1.5} fill="#151413" stroke="#57504a" strokeWidth={0.6} />
            <rect x={a - 7} y={b - 7} width={12} height={1.6} fill="var(--rs-l4)" />
            <rect x={a - 7} y={b - 4} width={14} height={1.6} fill="var(--rs-bad)" />
            <rect x={a - 7} y={b - 1} width={8} height={1.6} fill="#cfc9bd" />
          </g>
        );
      })()}
    </Frame>
  );
}

// 5 · Night work: overnight jobs cost more, weekend closures cost riders.
function NightWork() {
  const stars: [number, number][] = [[14, 14], [30, 8], [52, 18], [96, 10], [118, 20], [140, 9], [126, 34], [20, 32]];
  const lamp = P(8.6, 1.2, 7.4);
  return (
    <Frame label="Overnight track work under a lamp, with the moon and stars" sky="#141a26">
      {stars.map(([x, y], k) => (
        <circle key={k} cx={x} cy={y} r={k % 3 ? 0.8 : 1.2} fill="#e9e4d8" opacity={0.8} />
      ))}
      <circle cx={136} cy={22} r={7} fill="#e9e4d8" />
      <circle cx={139} cy={20} r={6} fill="#141a26" />
      <polygon points={pts(lamp, P(3, 2.5, 1.4), P(7.4, 6.4, 1.4))} fill="var(--rs-l5)" opacity={0.22} />
      <Box x={0} y={0} w={12} d={7} h={1} c={["#3a3631", "#2a2723", "#23201d"]} />
      {Array.from({ length: 11 }, (_, k) => (
        <Box key={k} x={0.6 + k * 1.05} y={2.4} z={1} w={0.5} d={2.6} h={0.25} c={["#7a6d5b", "#5d5244", "#50473b"]} />
      ))}
      {[3, 4.4].map((y) => (
        <polyline key={y} points={pts(P(0.2, y, 1.35), P(11.8, y, 1.35))} stroke="#cfc9bd" strokeWidth={1.3} fill="none" />
      ))}
      <line x1={P(8.6, 1.2, 1)[0]} y1={P(8.6, 1.2, 1)[1]} x2={lamp[0]} y2={lamp[1]} stroke="#8d877c" strokeWidth={1.4} />
      <rect x={lamp[0] - 4} y={lamp[1] - 3} width={8} height={4} rx={1} fill="#ffe3b0" />
      <Person x={5} y={3.6} z={1.3} fill="var(--rs-l5)" />
      <Person x={6.4} y={4.2} z={1.3} fill="var(--rs-l5)" />
      <Box x={2} y={5.2} z={1} w={1.6} d={1} h={0.7} c={["var(--rs-l5)", "#c96500", "#a85400"]} />
    </Frame>
  );
}

export function Illustration({ n }: { n: number }) {
  return [<Interchange key={1} />, <Construction key={2} />, <WornTrack key={3} />, <Crowding key={4} />, <NightWork key={5} />][n - 1] ?? null;
}
