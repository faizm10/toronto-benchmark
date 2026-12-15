import test from "node:test";
import assert from "node:assert/strict";
import { simulate, defaults } from "./simulator.js";
import { row, summarize, findings } from "./summary.js";
import network from "../../public/data/network.json" with { type: "json" };
import history from "../../public/data/incidents.json" with { type: "json" };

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
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].overall >= rows[i].overall);
  const text = findings(rows);
  assert.ok(text.length >= 3);
  assert.match(text.join(" "), /model-b built the most useful new lines/);
  assert.match(text.join(" "), /capital planner/);
  assert.deepEqual(findings(rows), text);
  assert.deepEqual(findings(summarize(baselines, (r) => r.agent)), []);
});
