// Geometry and train timing for the schematic Underground scene. Pure functions, no three.js.
//
// Positions are local metres around an origin (Union Station): x east, z south, so three.js's
// y axis points up and −z points north. Tunnels follow the GTFS route shapes; their depth,
// platforms and train behaviour are assumptions for display, not survey or schedule data.

const M_PER_DEG = 111320;

// [longitude, latitude] → [x, z] metres from `origin` (equirectangular; exact enough at city scale).
export function projector([lon0, lat0]) {
  const k = Math.cos((lat0 * Math.PI) / 180);
  return ([lon, lat]) => [(lon - lon0) * k * M_PER_DEG, (lat0 - lat) * M_PER_DEG];
}

// Drops points closer than `gap` metres to the last kept one (the last point is always kept),
// so tubes stay smooth and light without losing the route's shape.
export function simplify(pts, gap) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, z] = out[out.length - 1];
    if (Math.hypot(pts[i][0] - x, pts[i][1] - z) >= gap) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// A polyline with cumulative distances, for lookups by distance along the route.
export function measure(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, length: cum[cum.length - 1] };
}

// Point and heading (radians in the x–z plane, 0 = +x) at distance d, clamped to the ends.
export function pointAt(line, d) {
  const { pts, cum, length } = line;
  const t = Math.max(0, Math.min(length, d));
  let lo = 0,
    hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= t) lo = mid;
    else hi = mid;
  }
  const [a, b] = [pts[lo], pts[hi]];
  const seg = cum[hi] - cum[lo] || 1;
  const f = (t - cum[lo]) / seg;
  return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

// Distance along the line of the nearest point to p, and how far p is from it sideways.
export function locate(line, p) {
  const { pts, cum } = line;
  let best = { d: 0, off: Infinity };
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const dx = bx - ax,
      dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    const f = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / len2));
    const off = Math.hypot(p[0] - (ax + dx * f), p[1] - (az + dz * f));
    if (off < best.off) best = { d: cum[i - 1] + f * Math.sqrt(len2), off };
  }
  return best;
}

// Track sections in poor condition as distance ranges along the line. `stops` maps station
// key → distance; a section spans its first to last station. Thresholds are the engine's.
export function slowRanges(stops, sections, track, { slow, severe }) {
  const out = [];
  (track ?? []).forEach((t, i) => {
    if (!(t?.condition < slow)) return;
    const ds = (sections?.[i]?.keys ?? []).map((k) => stops.get(k)).filter((d) => d != null);
    if (ds.length < 2) return;
    out.push({ from: Math.min(...ds), to: Math.max(...ds), level: t.condition < severe ? "severe" : "slow", section: i });
  });
  return out;
}

// Speeds in m/s, dwell in s, acceleration and braking in m/s² (typical metro values, assumed).
export const motion = { cruise: 16, slow: 7, severe: 4, dwell: 22, accel: 1.1 };

// One trip from the first stop to the last: legs in time order. A leg either dwells at a stop
// or moves with constant acceleration `a` from speed `v0` (a = 0 for steady running). Trains
// pull away from each stop, run at the line or slow-zone speed, then brake into the next stop.
// `stops` are sorted distances along the line. Without `accel` (or with Infinity) trains start
// and stop instantly, as in the first version of the scene.
export function profile(stops, ranges = [], opts = motion) {
  const legs = [];
  let t = 0;
  const A = opts.accel ?? Infinity;
  const speedAt = (d) => {
    let v = opts.cruise;
    for (const r of ranges) if (d >= r.from && d <= r.to) v = Math.min(v, r.level === "severe" ? opts.severe : opts.slow);
    return v;
  };
  const push = (d0, d1, dt, v0, a) => {
    legs.push({ t0: t, t1: t + dt, d0, d1, v0, a });
    t += dt;
  };
  for (let i = 0; i < stops.length - 1; i++) {
    const [a, b] = [stops[i], stops[i + 1]];
    const len = b - a;
    // Speed-up and braking distances, each at most half the leg.
    const vStart = speedAt(a + Math.min(1, len / 2));
    const vEnd = speedAt(b - Math.min(1, len / 2));
    const sa = Number.isFinite(A) ? Math.min((vStart * vStart) / (2 * A), len / 2) : 0;
    const sb = Number.isFinite(A) ? Math.min((vEnd * vEnd) / (2 * A), len / 2) : 0;
    if (sa > 0) push(a, a + sa, Math.sqrt((2 * sa) / A), 0, A);
    // Steady running between, split where a slow range starts or ends.
    const [c0, c1] = [a + sa, b - sb];
    const cuts = [c0, c1, ...ranges.flatMap((r) => [r.from, r.to]).filter((d) => d > c0 && d < c1)].sort((x, y) => x - y);
    for (let j = 0; j < cuts.length - 1; j++) {
      const [d0, d1] = [cuts[j], cuts[j + 1]];
      if (d1 - d0 < 1e-6) continue;
      const v = speedAt((d0 + d1) / 2);
      push(d0, d1, (d1 - d0) / v, v, 0);
    }
    if (sb > 0) {
      const v0 = Math.sqrt(2 * A * sb);
      push(b - sb, b, v0 / A, v0, -A);
    }
    if (i < stops.length - 2) {
      legs.push({ t0: t, t1: t + opts.dwell, d0: b, d1: b, v0: 0, a: 0, stop: i + 1 });
      t += opts.dwell;
    }
  }
  return { legs, duration: t, from: stops[0], to: stops[stops.length - 1] };
}

// Distance along the line `elapsed` seconds after leaving the first stop.
export function positionAt(prof, elapsed) {
  const { legs } = prof;
  if (!legs.length || elapsed <= 0) return prof.from;
  if (elapsed >= prof.duration) return prof.to;
  let lo = 0,
    hi = legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (legs[mid].t1 < elapsed) lo = mid + 1;
    else hi = mid;
  }
  const l = legs[lo];
  if (l.d1 === l.d0) return l.d0;
  const tau = elapsed - l.t0;
  if (l.a) return Math.min(l.d1, Math.max(l.d0, l.d0 + l.v0 * tau + 0.5 * l.a * tau * tau));
  const f = l.t1 > l.t0 ? tau / (l.t1 - l.t0) : 0;
  return l.d0 + (l.d1 - l.d0) * f;
}

// The same trip run from the far end: mirror stops and ranges, then map back with length − d.
export function reverse(stops, ranges, length) {
  return {
    stops: stops.map((d) => length - d).reverse(),
    ranges: ranges.map((r) => ({ ...r, from: length - r.to, to: length - r.from })),
  };
}

// Seconds between trains in one direction. GTFS trips/day counts both directions over a
// service day of about 19 hours; the simulated service % scales it.
export function headway(tripsPerDay, servicePct = 100, hours = 19) {
  const perDirection = (tripsPerDay / 2) * Math.max(0.05, servicePct / 100);
  return (hours * 3600) / Math.max(1, perDirection);
}

// Elapsed times of every train on the line at `clock` seconds, one leaving every `gap`.
export function trainsAt(prof, gap, clock) {
  const out = [];
  const first = ((clock % gap) + gap) % gap;
  for (let e = first; e <= prof.duration; e += gap) out.push(e);
  return out;
}
