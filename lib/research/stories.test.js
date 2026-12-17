import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate, defaults, policies } from "../engine/simulator.js";
import { stories, modelName } from "./stories.js";
import network from "../../public/data/network.json" with { type: "json" };
import history from "../../public/data/incidents.json" with { type: "json" };
import demand from "../../public/data/demand.json" with { type: "json" };
network.census = demand;

const saved = (f) => JSON.parse(readFileSync(new URL("../../replays/" + f, import.meta.url))).current;

test("stories come only from the run's own numbers and stay within five", () => {
  const run = simulate(network, history, defaults, "fixed");
  const list = stories(run, "The baseline");
  assert.ok(list.length >= 3 && list.length <= 5);
  const slow = list.find((s) => s.key === "slow");
  assert.ok(slow);
  const peak = Math.max(...run.frames.map((f) => f.metrics.slowZones));
  assert.match(slow.title, new RegExp("peaked at " + peak + " "));
  for (const s of list) {
    assert.ok(s.title && s.body && s.idea);
    if (s.chart) assert.equal(s.chart.values.length, run.frames.length);
  }
  assert.deepEqual(stories(run, "The baseline"), list);
});

test("engine 3 model exports produce expansion stories with the model's public reason", () => {
  const run = saved("opus-5-5-low-seed42.json");
  const list = stories(run, "Opus");
  const e = list.find((s) => s.key === "expansion");
  assert.match(e.title, /Scarborough North: proposed in 2027, carrying riders in 2033/);
  assert.match(e.body, /Its public reason: “/);
  assert.ok(!list.some((s) => ["slow", "fare", "debt", "closures"].includes(s.key)));
});

test("model names read naturally", () => {
  assert.equal(modelName(saved("opus-5-5-low-seed42.json"), policies), "Claude Opus 5.5 · low effort");
  assert.equal(modelName(saved("gpt-6-2-sol-medium-seed42.json"), policies), "GPT-6.2 Sol · medium effort");
  assert.equal(modelName({ agent: "planner" }, policies), "Capital planner");
});

test("engine 5 stop edits become a story with the line's map and trips", () => {
  const run = simulate(network, history, defaults, "planner");
  const s = stories(run, "The planner").find((x) => x.key === "stops");
  assert.ok(s);
  assert.match(s.title, /added 1 stop and closed 0/);
  assert.match(s.body, /Demand 1\.5/);
  assert.equal(s.map.kind, "project");
  assert.equal(s.chart.values.length, run.frames.length);
});
