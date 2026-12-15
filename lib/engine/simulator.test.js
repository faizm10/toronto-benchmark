import test from "node:test";
import assert from "node:assert/strict";
import { simulate, observe, advance, start, defaults } from "./simulator.js";
import network from "../../public/data/network.json" with { type: "json" };
import history from "../../public/data/incidents.json" with { type: "json" };
const run = (policy = "adaptive", seed = 42) =>
  simulate(network, history, { ...defaults, seed }, policy);
test("both baselines reproduce all observations, decisions and results from seed", () => {
  for (const id of ["fixed", "adaptive"]) {
    const a = run(id);
    assert.deepEqual(a, run(id));
    assert.equal(a.frames.length, 30);
    assert.notDeepEqual(a.frames, run(id, 43).frames);
    for (const f of a.frames) {
      for (const score of Object.values(f.scores))
        assert.ok(score >= 0 && score <= 100);
      assert.ok(
        Math.abs(
          f.metrics.spending + f.cash + f.expired - f.observation.funds,
        ) < 0.001,
      );
    }
  }
});
test("the paired agents face identical demand, shocks and stations", () => {
  const events = (r) =>
    r.frames.map((f) => f.lines.map((l) => [l.shock, l.event, l.demand]));
  assert.deepEqual(events(run()), events(run("fixed")));
});
test("replaying exported actions produces the same frames", () => {
  const a = JSON.parse(JSON.stringify(run()));
  const b = start(network, history, a.config, a.agent);
  for (const f of a.frames)
    advance(
      b,
      f.log.map((x) => x.request),
    );
  assert.deepEqual(b.frames, a.frames);
});
test("invalid, duplicate and unaffordable actions never spend or alter service", () => {
  const b = start(network, history, { funding: 720 });
  const request = (type, amount) => ({ line: 1, type, amount, reason: "Test" });
  const f = advance(b, [
    request("service", 100),
    request("renew", 3),
    request("repair", 20),
    request("repair", 10),
    null,
  ]);
  assert.deepEqual(
    f.log.map((a) => a.status),
    ["Rejected", "Rejected", "Completed", "Rejected", "Rejected"],
  );
  assert.equal(f.lines[0].service, 100);
  assert.equal(f.metrics.spending, 686.16);
  assert.equal(f.lines[0].orders, 0);
  assert.equal(f.log[1].quote, 135);
  assert.equal(f.log[1].cost, 0);
});
test("a funded renewal only reduces average age the following year", () => {
  const b = start(network, history);
  const f = advance(b, [
    { line: 2, type: "renew", amount: 2, reason: "Refresh fleet" },
  ]);
  assert.equal(f.lines[1].delivered, 0);
  assert.equal(f.lines[1].age, 26);
  assert.equal(observe(b).lines[1].delivered, 2);
  assert.ok(observe(b).lines[1].age < 26);
});

test("local operator adapter returns the selected digest and validated actions with a stub transport", async (t) => {
  const { operate } = await import("../server/operator.js");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url);
    if (url.endsWith("/tags"))
      return Response.json({
        models: [{ name: "test-local", digest: "fixture", size: 5e9 }],
      });
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, "test-local");
    assert.equal(JSON.parse(payload.prompt).year, 2027);
    return Response.json({
      response: JSON.stringify({
        actions: [
          { line: 2, type: "repair", amount: 99, reason: "Test over limit" },
        ],
      }),
    });
  });
  const r = start(network, history, defaults, "ai");
  const reply = await operate(
    "ollama:test-local",
    observe(r),
    AbortSignal.timeout(1000),
  );
  assert.equal(reply.model.digest, "fixture");
  assert.equal(advance(r, reply.actions).log[0].status, "Rejected");
  assert.deepEqual(calls, [
    "http://127.0.0.1:11434/api/tags",
    "http://127.0.0.1:11434/api/generate",
  ]);
});

import { sensitivity } from "./simulator.js";
const tool = (type, amount) => ({
  type,
  id: "west",
  reason: "Test staged expansion",
  ...(amount ? { amount } : {}),
});
const proposal = {
  ...tool("propose"),
  kind: "extend",
  name: "West",
  expected: 12000,
  stops: ["KIPLING", { name: "West gate", xy: [-79.555, 43.644] }],
};
function ready() {
  const b = start(network, history, defaults, "ai");
  advance(b, [proposal]);
  advance(b, [tool("quote")]);
  return b;
}
test("proposals, quotes and unfinished works have no capacity or completed trips", () => {
  const b = ready();
  assert.deepEqual(
    b.frames.map((f) => f.projects[0].stage),
    ["proposed", "quoted"],
  );
  assert.ok(
    b.frames.every((f) => !f.metrics.additional && !f.metrics.capitalSpent),
  );
  const accepted = advance(b, [tool("commit")]);
  assert.equal(accepted.projects[0].stage, "committed");
  assert.equal(accepted.metrics.capitalSpent, 0);
  const first = advance(b, [tool("dispatch", 100)]);
  assert.equal(first.log[0].status, "Rejected");
  assert.ok(first.metrics.capitalSpent > 0);
  assert.equal(first.projects[0].stage, "under construction");
  assert.equal(first.metrics.additional, 0);
  const hold = advance(b, [tool("pause")]);
  assert.equal(hold.projects[0].paid, first.projects[0].paid);
  assert.equal(hold.metrics.capitalSpent, 0);
  advance(b, [tool("resume")]);
  const built = advance(b, []).projects[0];
  assert.equal(built.stage, "opened");
  assert.equal(built.paid, built.quote.build);
  assert.equal(built.completed, 0);
  const delivery = advance(b, [
    tool("equip", built.quote.trains),
    tool("dispatch", 100),
  ]);
  assert.equal(delivery.log[1].status, "Rejected");
  assert.equal(delivery.metrics.additional, 0);
  const live = advance(b, [tool("dispatch", 100)]);
  assert.ok(live.metrics.additional > 0);
  assert.ok(live.projects[0].operating > 0);
  assert.equal(advance(b, [tool("close")]).metrics.additional, 0);
  assert.ok(advance(b, [tool("dispatch", 50)]).metrics.additional > 0);
  const removed = advance(b, [tool("close"), tool("remove")]);
  assert.equal(removed.projects[0].stage, "removed");
  assert.equal(removed.metrics.additional, 0);
  assert.equal(advance(b, [tool("dispatch", 100)]).log[0].status, "Rejected");
});
test("cancel stops future draws without recovering sunk spend", () => {
  const b = ready();
  advance(b, [tool("commit")]);
  const f = advance(b, []);
  const g = advance(b, [tool("cancel")]);
  assert.equal(g.projects[0].stage, "cancelled");
  assert.equal(f.projects[0].paid, g.projects[0].paid);
  assert.equal(advance(b, []).metrics.capitalSpent, 0);
});
test("reject disconnected, off-map and overlapping proposals. Require a fresh quote for revisions", () => {
  for (const stops of [
    [
      { name: "A", xy: [-79.365, 43.77] },
      { name: "B", xy: [-79.385, 43.77] },
    ],
    ["KIPLING", { name: "X", xy: [0, 0] }],
    ["KIPLING", { name: "X", xy: [-79.5358, 43.6375] }],
  ]) {
    const r = start(network, history);
    const f = advance(r, [{ ...proposal, stops }]);
    assert.equal(f.projects[0].stage, "rejected");
    assert.equal(f.metrics.additional, 0);
  }
  const b = ready();
  const f = advance(b, [
    { ...proposal, type: "revise", name: "New version" },
    tool("commit"),
  ]);
  assert.equal(f.log[1].status, "Rejected");
  assert.equal(f.projects[0].quote, undefined);
});
test("capital replay conserves both accounts and is deterministic across serialization", () => {
  const r = run("planner");
  const saved = JSON.parse(JSON.stringify(r));
  const replay = start(network, history, saved.config, "planner");
  for (const f of saved.frames) {
    const b = advance(
      replay,
      f.log.map((a) => a.request),
    );
    assert.deepEqual(b, f);
    assert.ok(
      Math.abs(
        f.capital +
          f.transfer +
          f.metrics.capitalSpent -
          f.observation.capitalAvailable,
      ) < 0.001,
    );
    assert.ok(
      Math.abs(
        f.metrics.spending +
          f.cash +
          f.expired -
          f.observation.funds -
          f.transfer,
      ) < 0.001,
    );
    assert.ok(f.capital >= 0);
    assert.ok(
      f.projects.every(
        (p) =>
          p.completed === 0 ||
          (p.stage === "opened" &&
            p.service &&
            p.fleet >= p.quote.trains &&
            p.paid === p.quote.build),
      ),
    );
  }
  assert.equal(r.frames.at(-1).projects.length, 4);
  const low = sensitivity(network, history, r, 0.6),
    high = sensitivity(network, history, r, 1.4);
  assert.ok(
    low.frames.at(-1).metrics.completed < high.frames.at(-1).metrics.completed,
  );
  assert.deepEqual(
    low.frames.map((f) => f.log.map((a) => a.request)),
    high.frames.map((f) => f.log.map((a) => a.request)),
  );
});
test("capital shortfall automatically pauses work without a partial charge", () => {
  const b = start(network, history, { capital: 100 });
  advance(b, [proposal, tool("quote")]);
  advance(b, [tool("commit")]);
  advance(b, []);
  const f = advance(b, [
    { type: "allocate", reason: "Core operations", amount: 150 },
  ]);
  assert.equal(f.projects[0].stage, "paused");
  assert.equal(f.metrics.capitalSpent, 0);
});

test("changing stopping pattern removes bypassed catchments and protects interchanges", () => {
  const r = run("planner");
  r.frames = r.frames.slice(0, 10);
  const f = advance(r, [
    {
      type: "pattern",
      id: "north",
      skip: [3],
      reason: "Invalid interchange skip",
    },
    { type: "pattern", id: "north", skip: [1], reason: "Limited stop service" },
  ]);
  assert.equal(f.log[0].status, "Rejected");
  assert.deepEqual(f.projects[0].skipped, [1]);
  const g = advance(r, [
    { type: "pattern", id: "north", skip: [], reason: "Restore full access" },
  ]);
  assert.ok(g.projects[0].demand > f.projects[0].demand);
});
test("dedicated train retirement stops service when no replacement was ordered", () => {
  const r = run("planner");
  r.frames = r.frames.slice(0, 10);
  while (r.frames.length < 30) advance(r, []);
  const retired = r.frames.find((f) =>
    f.events.some((e) => e.type === "retirement" && e.id === "north"),
  );
  assert.ok(retired);
  assert.equal(retired.projects[0].service, 0);
  assert.equal(retired.projects[0].completed, 0);
});

import { readFileSync } from "node:fs";
import { ontarioOpening, version, versions } from "./simulator.js";
test("saved toronto-capital-2 replay reproduces every frame under its own engine", () => {
  const pair = JSON.parse(
    readFileSync(new URL("../../replays/capital-seed42.json", import.meta.url)),
  );
  for (const saved of [pair.current, pair.other]) {
    assert.equal(saved.version, "toronto-capital-2");
    const r = start(network, history, saved.config, saved.agent, saved.version);
    for (const frame of saved.frames)
      assert.deepEqual(
        advance(r, frame.log.map((e) => e.request), frame.metadata),
        frame,
      );
  }
});
test("Ontario Line opens in a seeded 2031–2035 year shared by every operator and stays hidden until then", () => {
  assert.equal(version, "toronto-capital-3");
  assert.deepEqual(versions, ["toronto-capital-2", "toronto-capital-3"]);
  const years = new Set();
  for (let seed = 1; seed <= 200; seed++) years.add(ontarioOpening(seed));
  assert.deepEqual([...years].sort(), [2031, 2032, 2033, 2034, 2035]);
  const opens = ontarioOpening(42);
  const a = run("planner"),
    b = run("fixed");
  for (const r of [a, b])
    for (const f of r.frames) {
      const o = f.observation.ontario;
      if (f.year < opens) assert.deepEqual(o, { status: "under construction", opened: null, relief: 0 });
      else {
        assert.equal(o.status, "open");
        assert.equal(o.opened, opens);
        assert.equal(o.relief, Math.round(1500 * Math.min(1, (f.year - opens + 1) / 3)) / 10000);
      }
    }
  const event = (r) => r.frames.flatMap((f) => f.events.filter((e) => e.id === "ontario").map((e) => e.year));
  assert.deepEqual(event(a), [opens]);
  assert.deepEqual(event(b), [opens]);
});
test("before the Ontario Line opens, engine 3 matches engine 2 decisions and results", () => {
  const opens = ontarioOpening(42);
  const now = simulate(network, history, defaults, "planner");
  const old = simulate(network, history, defaults, "planner", "toronto-capital-2");
  assert.equal(old.version, "toronto-capital-2");
  now.frames.forEach((f, i) => {
    const o = old.frames[i];
    if (f.year < opens) {
      assert.deepEqual(f.metrics, o.metrics);
      assert.deepEqual(f.scores, o.scores);
      assert.deepEqual(f.log, o.log);
    }
  });
  const after = now.frames.find((f) => f.year === opens + 3),
    before = old.frames.find((f) => f.year === opens + 3);
  assert.ok(after.lines[0].relief === 0.15);
  assert.ok(after.lines[0].pressure < before.lines[0].pressure);
});
