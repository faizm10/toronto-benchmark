import test from "node:test";
import assert from "node:assert/strict";
import { simulate, defaults } from "./simulator.js";
import { row, summarize, findings, average } from "./summary.js";
import network from "../../public/data/network.json" with { type: "json" };
import history from "../../public/data/incidents.json" with { type: "json" };
import demand from "../../public/data/demand.json" with { type: "json" };
network.census = demand;

const cfg = { ...defaults, years: 12 };
const baselines = ["planner", "adaptive", "fixed"].map((id) => simulate(network, history, cfg, id));
// Stub AI runs: real engine output relabelled, so no model is called.
const stub = (from, name) => ({ ...structuredClone(from), agent: "ai", model: { provider: "ollama", name } });

test("a summary row matches the run's own frames", () => {
  const r = baselines[0];
  const s = row(r);
  const last = r.frames.at(-1);
  assert.equal(s.built, last.projects.filter((p) => p.opened != null).length);
  assert.ok(s.built > 0, "the capital planner opens at least one line in 12 years");
  assert.ok(s.overall > 0 && s.overall <= 100);
  assert.equal(s.capitalSpent, r.frames.reduce((t, f) => t + f.metrics.capitalSpent, 0));
  assert.equal(row(baselines[2]).built, 0);
});

test("rows are sorted best first and findings only use the numbers", () => {
  const runs = [...baselines, stub(baselines[1], "model-a"), stub(baselines[0], "model-b")];
  const rows = summarize(runs, (r) => r.model?.name ?? r.agent);
  // Engine 4 ranks by adjusted trips per weekday.
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].adjusted >= rows[i].adjusted);
  const v3 = summarize(
    ["planner", "fixed"].map((id) => simulate(network, history, cfg, id, "toronto-capital-3")),
    (r) => r.agent,
  );
  assert.equal(v3[0].adjusted, null);
  assert.ok(v3[0].overall >= v3[1].overall);
  const text = findings(rows);
  assert.ok(text.length >= 3);
  assert.match(text.join(" "), /model-b built the most useful new lines/);
  assert.match(text.join(" "), /capital planner/);
  assert.deepEqual(findings(rows), text);
  assert.deepEqual(findings(summarize(baselines, (r) => r.agent)), []);
});

test("several seeds average per operator and keep each run", () => {
  const runs = [42, 43].flatMap((seed) =>
    ["planner", "fixed"].map((id) => simulate(network, history, { ...cfg, seed }, id)),
  );
  const rows = average(summarize(runs, (r) => r.agent));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].seeds.sort(), [42, 43]);
  assert.equal(rows[0].adjusted, (rows[0].runs[0].adjusted + rows[0].runs[1].adjusted) / 2);
  assert.ok(rows[0].adjusted >= rows[1].adjusted);
});

test("usage totals tokens by kind and keeps unreported kinds null", async () => {
  const { usage } = await import("./summary.js");
  const r = simulate(network, history, { ...defaults, years: 3 }, "fixed");
  assert.deepEqual(usage(r), { calls: 0, input: null, cached: null, output: null, reasoning: null, ms: null, summaries: 0, years: [] });
  r.frames[0].metadata = { model: { name: "m" }, usage: { input: 100, cached: 60, output: 30, reasoning: null }, ms: 1200, summary: "Plan" };
  r.frames[1].metadata = { model: { name: "m" }, usage: { input: 50, cached: null, output: 10, reasoning: null }, ms: 800 };
  const u = usage(r);
  assert.equal(u.calls, 2);
  assert.equal(u.input, 150);
  assert.equal(u.cached, 60);
  assert.equal(u.output, 40);
  assert.equal(u.reasoning, null);
  assert.equal(u.ms, 2000);
  assert.equal(u.summaries, 1);
  assert.deepEqual(u.years.map((y) => y.year), [2027, 2028]);
});
