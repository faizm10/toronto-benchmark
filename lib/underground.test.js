import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { headway, locate, measure, pointAt, positionAt, profile, projector, reverse, simplify, slowRanges, trainsAt } from "./underground.js";

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test("projects longitude and latitude to metres east and south of the origin", () => {
  const to = projector([-79.38, 43.65]);
  assert.deepEqual(to([-79.38, 43.65]), [0, 0]);
  const [x, z] = to([-79.37, 43.66]);
  near(x, 0.01 * Math.cos((43.65 * Math.PI) / 180) * 111320, 1e-6);
  near(z, -1113.2, 1e-6); // north is −z
});

test("measures a polyline and finds points, headings and nearest distances along it", () => {
  const line = measure([
    [0, 0],
    [100, 0],
    [100, 50],
  ]);
  assert.equal(line.length, 150);
  assert.deepEqual(pointAt(line, 50), { x: 50, z: 0, heading: 0 });
  const p = pointAt(line, 125);
  near(p.x, 100);
  near(p.z, 25);
  near(p.heading, Math.PI / 2);
  assert.deepEqual(pointAt(line, 999), { x: 100, z: 50, heading: Math.PI / 2 });
  const hit = locate(line, [40, 6]);
  near(hit.d, 40);
  near(hit.off, 6);
});

test("simplify keeps both ends and drops points closer than the gap", () => {
  const pts = [
    [0, 0],
    [5, 0],
    [30, 0],
    [31, 0],
    [60, 0],
  ];
  assert.deepEqual(simplify(pts, 20), [
    [0, 0],
    [30, 0],
    [60, 0],
  ]);
});

test("slow ranges span a section's stations, at the engine's thresholds", () => {
  const stops = new Map([
    ["A", 0],
    ["B", 1000],
    ["C", 2500],
    ["D", 4000],
  ]);
  const sections = [{ keys: ["A", "B", "C"] }, { keys: ["C", "D"] }];
  const r = slowRanges(stops, sections, [{ condition: 30 }, { condition: 10 }], { slow: 40, severe: 20 });
  assert.deepEqual(r, [
    { from: 0, to: 2500, level: "slow", section: 0 },
    { from: 2500, to: 4000, level: "severe", section: 1 },
  ]);
  assert.deepEqual(slowRanges(stops, sections, [{ condition: 80 }, { condition: 55 }], { slow: 40, severe: 20 }), []);
});

test("a trip dwells at intermediate stops and slows through slow zones", () => {
  const opts = { cruise: 10, slow: 5, severe: 2, dwell: 20, accel: Infinity };
  const plain = profile([0, 1000, 2000], [], opts);
  assert.equal(plain.duration, 100 + 20 + 100);
  assert.equal(positionAt(plain, 50), 500);
  assert.equal(positionAt(plain, 110), 1000); // dwelling
  assert.equal(positionAt(plain, 170), 1500);
  assert.equal(positionAt(plain, 999), 2000);
  const slowed = profile([0, 1000, 2000], [{ from: 1000, to: 1500, level: "slow" }], opts);
  assert.equal(slowed.duration, 100 + 20 + 100 + 50);
  const back = reverse([0, 1000, 2000], [{ from: 1000, to: 1500, level: "slow" }], 2000);
  assert.deepEqual(back.stops, [0, 1000, 2000]);
  assert.deepEqual(back.ranges, [{ from: 500, to: 1000, level: "slow" }]);
});

test("trains pull away and brake smoothly into stops", () => {
  const opts = { cruise: 10, slow: 5, severe: 2, dwell: 20, accel: 1 };
  const prof = profile([0, 1000], [], opts);
  // 50 m to reach 10 m/s in 10 s, 900 m at speed, 50 m braking in 10 s.
  assert.equal(prof.duration, 10 + 90 + 10);
  near(positionAt(prof, 2), 2); // ½·1·2²
  near(positionAt(prof, 10), 50);
  near(positionAt(prof, 60), 550);
  near(positionAt(prof, 105), 987.5); // braking: 950 + 10·5 − ½·25
  assert.equal(positionAt(prof, 110), 1000);
  // Distance never goes backwards.
  let last = 0;
  for (let t = 0; t <= prof.duration; t += 0.5) {
    const d = positionAt(prof, t);
    assert.ok(d >= last - 1e-9);
    last = d;
  }
  // A short hop never reaches full speed: it speeds up for half and brakes for half.
  const hop = profile([0, 40], [], opts);
  near(hop.duration, 2 * Math.sqrt(40));
  near(positionAt(hop, Math.sqrt(40)), 20);
});

test("headway follows GTFS trips and the simulated service level", () => {
  near(headway(720, 100, 20), 200);
  near(headway(720, 50, 20), 400);
  const prof = { duration: 1000 };
  assert.deepEqual(trainsAt(prof, 300, 650), [50, 350, 650, 950]);
  assert.equal(trainsAt(prof, 300, 0).length, 4);
});

test("every Line 1 station projects onto the GTFS route in route order", () => {
  const net = JSON.parse(fs.readFileSync(new URL("../public/data/network.json", import.meta.url)));
  const to = projector(net[1].stations.UNION.xy);
  const line = measure(net[1].path.map(to));
  const hits = Object.values(net[1].stations).map((s) => locate(line, to(s.xy)));
  assert.ok(hits.every((h) => h.off < 120), "stations sit on the route");
  const union = locate(line, [0, 0]);
  assert.ok(union.d > 10000 && union.d < line.length - 10000, "Union is mid-route on the U");
});
