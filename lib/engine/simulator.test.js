import test from "node:test";
import assert from "node:assert/strict";
import { simulate, observe, advance, start, defaults } from "./simulator.js";
import network from "../../public/data/network.json" with { type: "json" };
import history from "../../public/data/incidents.json" with { type: "json" };
import demand from "../../public/data/demand.json" with { type: "json" };
// Engine 5 reads the 2021 Census grid from the network, as the app and research page pass it.
network.census = demand;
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
  // Engine 4 riders respond to each operator's choices, so the shared input is the
  // commuter market. Engine 3 shares demand itself.
  const events = (r) =>
    r.frames.map((f) => f.lines.map((l) => [l.shock, l.event, l.market ?? l.demand]));
  assert.deepEqual(events(run()), events(run("fixed")));
  const v3 = (id) => simulate(network, history, defaults, id, "toronto-capital-3");
  assert.deepEqual(events(v3("adaptive")), events(v3("fixed")));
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
  // Lines 1 and 2 as before, plus Line 4's operating cost under engine 6.
  assert.equal(f.metrics.spending, 703.2137);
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

// The scripted engine 4 planner builds "north"; engine 5 draws its lines from the demand map.
const planner4 = () => simulate(network, history, defaults, "planner", "toronto-network-4");
test("changing stopping pattern removes bypassed catchments and protects interchanges", () => {
  const r = planner4();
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
  const r = planner4();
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
  assert.equal(version, "toronto-network-6");
  assert.deepEqual(versions, ["toronto-capital-2", "toronto-capital-3", "toronto-network-4", "toronto-network-5", "toronto-network-6"]);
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
  const now = simulate(network, history, defaults, "planner", "toronto-capital-3");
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

test("saved engine 3 model runs reproduce every frame under their own engine", () => {
  for (const file of ["opus-5-5-low-seed42.json", "claude-sonnet-5-5-high-seed42.json", "gpt-6-2-sol-medium-seed42.json"]) {
    const saved = JSON.parse(readFileSync(new URL("../../replays/" + file, import.meta.url))).current;
    assert.equal(saved.version, "toronto-capital-3");
    const r = start(network, history, saved.config, saved.agent, saved.version);
    // Exports are JSON, which stores -0 as 0, so compare through the same round trip.
    for (const frame of saved.frames)
      assert.deepEqual(JSON.parse(JSON.stringify(advance(r, frame.log.map((e) => e.request), frame.metadata))), frame);
  }
});

// Engine 4 mechanics. Each test changes one lever against an otherwise identical run.
import { economy } from "./simulator.js";
const four = (cfg = {}) => start(network, history, { ...defaults, ...cfg }, "ai");
const hold = (r, years, plan = () => []) => {
  while (r.frames.length < years) advance(r, plan(observe(r)));
  return r;
};
test("engine 4 starts with the same year-one funds as engine 3 and seeded track sections", () => {
  const a = four(), b = start(network, history, defaults, "ai", "toronto-capital-3");
  assert.equal(observe(a).funds, observe(b).funds);
  const o = observe(a);
  assert.equal(o.lines[0].track.length, 8);
  assert.equal(o.lines[1].track.length, 6);
  assert.deepEqual(o.lines.map((l) => l.track), observe(four()).lines.map((l) => l.track));
  assert.notDeepEqual(o.lines[0].track, observe(four({ seed: 43 })).lines[0].track);
  assert.ok(!("rate" in o.lines[0].track[0]), "wear rates stay hidden");
  assert.ok(!("sections" in o.lines[0]));
});
test("a fare rise lowers riders and raises next year's fare revenue", () => {
  const base = hold(four(), 3);
  const up = hold(four(), 3, (o) => (o.year === 2027 ? [{ type: "fare", amount: 50, reason: "Test" }] : []));
  assert.equal(up.frames[0].log[0].status, "Completed");
  assert.equal(up.frames[0].metrics.fare, 2.85);
  assert.ok(up.frames[0].metrics.riders < base.frames[0].metrics.riders);
  assert.ok(up.frames[2].metrics.share < base.frames[2].metrics.share);
  assert.ok(up.frames[0].revenue > base.frames[0].revenue);
  assert.ok(observe(up).funds > observe(base).funds);
});
test("fare, track, borrow and repay requests are validated and rejected without effect", () => {
  const r = four();
  const f = advance(r, [
    { type: "fare", amount: 30, reason: "Bad step" },
    { type: "fare", amount: 25, reason: "Ok" },
    { type: "fare", amount: 25, reason: "Second" },
    { type: "track", line: 1, section: 99, method: "weekend", reason: "Bad section" },
    { type: "track", line: 1, section: 0, method: "daytime", reason: "Bad method" },
    { type: "borrow", amount: 900, reason: "Too much" },
    { type: "repay", amount: 10, reason: "No debt" },
  ]);
  assert.deepEqual(f.log.map((x) => x.status), ["Rejected", "Completed", "Rejected", "Rejected", "Rejected", "Rejected", "Rejected"]);
  assert.equal(f.metrics.fare, 2.6);
  assert.equal(f.debt, 0);
});
test("weekend closures cost riders this year; overnight work costs more money instead", () => {
  const job = (method) => [{ type: "track", line: 1, section: 0, method, reason: "Test" }];
  const none = advance(four(), []);
  const weekend = advance(four(), job("weekend"));
  const night = advance(four(), job("overnight"));
  assert.ok(weekend.lines[0].closureLoss > 0);
  assert.equal(night.lines[0].closureLoss, 0);
  assert.ok(weekend.metrics.riders < night.metrics.riders);
  assert.equal(night.metrics.spending - weekend.metrics.spending, economy.trackCost.overnight - economy.trackCost.weekend);
  assert.ok(night.lines[0].track[0].condition > none.lines[0].track[0].condition);
});
test("without track work slow zones spread and trips fall", () => {
  const idle = hold(four(), 20);
  const kept = hold(four(), 20, (o) =>
    o.lines.flatMap((l) =>
      l.track
        .map((t, section) => ({ ...t, section }))
        .sort((a, b) => a.condition - b.condition)
        .slice(0, 2)
        .map((t) => ({ type: "track", line: l.line, section: t.section, method: "overnight", reason: "Keep track" })),
    ),
  );
  const z = (r) => r.frames.at(-1).metrics;
  assert.ok(z(idle).slowZones > z(kept).slowZones);
  assert.ok(z(idle).severeZones > 0);
  assert.ok(z(idle).share < z(kept).share);
  assert.ok(z(idle).penalty > 0);
});
test("borrowing adds capital now and charges interest plus principal from next year", () => {
  const r = four();
  const f = advance(r, [{ type: "borrow", amount: 300, reason: "Test" }]);
  assert.equal(f.capital, observe(four()).capitalAvailable + 300 - f.metrics.capitalSpent);
  assert.equal(f.debt, 300);
  const o = observe(r);
  assert.equal(o.debtService, Math.round((300 * o.interestRate) / 100 * 10000 + 300 * economy.principal * 10000) / 10000);
  const g = advance(r, [{ type: "repay", amount: 100, reason: "Pay down" }]);
  assert.equal(g.debt, Math.round((300 - 100 - 300 * economy.principal) * 10000) / 10000);
});
test("adjusted trips are completed trips minus itemised penalties", () => {
  for (const id of ["fixed", "adaptive", "planner"])
    for (const f of simulate(network, history, defaults, id).frames) {
      const sumP = Object.values(f.penalties).reduce((a, b) => a + b, 0);
      assert.equal(f.metrics.penalty, sumP);
      assert.equal(f.metrics.adjusted, Math.max(0, f.metrics.completed - sumP));
    }
});

// Engine 4 must replay exactly as it did before engine 5. Fingerprints of whole runs, taken
// before the engine 5 change.
import { createHash } from "node:crypto";
test("engine 4 baselines are unchanged by engine 5", () => {
  const expect = {
    "42 planner": "2b0d38065448f378",
    "42 adaptive": "2c3cad6f5a546a13",
    "42 fixed": "9706373cb513842f",
    "43 planner": "9b39df735f9b9c04",
    "43 adaptive": "2c281fc5b9fe4064",
    "43 fixed": "456bc95fa1fc5886",
  };
  for (const [k, digest] of Object.entries(expect)) {
    const [seed, id] = k.split(" ");
    const r = simulate(network, history, { ...defaults, seed: +seed }, id, "toronto-network-4");
    assert.equal(createHash("sha256").update(JSON.stringify(r)).digest("hex").slice(0, 16), digest, k);
    assert.ok(!("demandMap" in r.frames[0].observation));
  }
});

// Engine 5: census demand and stop editing.
const five = () => start(network, history, defaults, "ai");
const line = {
  type: "propose",
  id: "w1",
  kind: "new",
  name: "Waterfront",
  expected: 30000,
  stops: [
    "UNION",
    { name: "Spadina Quay", xy: [-79.396, 43.639] },
    { name: "Bathurst Quay", xy: [-79.405, 43.636] },
    { name: "Ontario Drive", xy: [-79.415, 43.633] },
  ],
  reason: "Serve dense waterfront blocks",
};
const step = (r, ...actions) => advance(r, actions.map((a) => ({ reason: "Test", ...a })));
function built() {
  const r = five();
  step(r, line);
  step(r, { type: "quote", id: "w1" });
  step(r, { type: "commit", id: "w1" }, { type: "borrow", amount: 500 });
  while (r.frames.at(-1).projects[0].stage !== "opened") step(r);
  const p = r.frames.at(-1).projects[0];
  step(r, { type: "equip", id: "w1", amount: p.quote.trains });
  step(r, { type: "dispatch", id: "w1", amount: 100 });
  return r;
}
test("engine 5 shows unserved residents and needs the census grid", () => {
  const o = observe(five());
  assert.ok(o.demandMap.length > 20 && o.demandMap.length <= 60);
  assert.ok(o.demandMap.every(([x, y, n, d], i) => n > 0 && d > 0 && (!i || n <= o.demandMap[i - 1][2])));
  assert.ok(o.demandReference > 1000);
  assert.ok(!("census" in JSON.parse(JSON.stringify(five()))), "the grid stays out of exports");
  const { census: _c, ...plain } = network;
  assert.throws(() => start(plain, history, defaults, "ai"), /Census grid/);
  assert.doesNotThrow(() => start(plain, history, defaults, "ai", "toronto-network-4"));
});
test("census catchments are larger in dense areas and count shared residents once", () => {
  const r = five();
  const f = step(r, line, {
    type: "propose",
    id: "far",
    kind: "extend",
    name: "Far west",
    expected: 1000,
    stops: ["KIPLING", { name: "Industrial", xy: [-79.56, 43.65] }],
  });
  const [w, far] = f.projects;
  assert.ok(w.catchments.every((c) => c > far.catchments[0]));
  const twin = five();
  const g = step(twin, line, { ...line, id: "w2", stops: ["UNION", { name: "Next door", xy: [-79.39, 43.636] }, { name: "Further", xy: [-79.37, 43.636] }] });
  assert.ok(g.projects[1].catchments[0] < w.catchments[0], "blocks already served by w1 are not counted again");
});
test("addstop extends a running line, charges capital and serves riders two years later", () => {
  const r = built();
  const before = r.frames.at(-1).projects[0];
  const f = step(r, { type: "addstop", id: "w1", at: before.path.length, stop: { name: "Liberty", xy: [-79.42, 43.638] } });
  assert.equal(f.log[0].decision, "Accepted", f.log[0].decision);
  const p = f.projects[0];
  assert.equal(p.path.length, before.path.length + 1);
  assert.equal(p.path.at(-1).from, f.year + 2);
  assert.ok(f.metrics.capitalSpent >= f.log[0].cost && f.log[0].cost > 120);
  assert.ok(p.quote.nominal > before.quote.nominal);
  assert.ok(p.quote.trains >= before.quote.trains);
  assert.ok(p.demand <= before.demand * 1.02, "the new stop carries no one while it is built");
  const wait = step(r, { type: "equip", id: "w1", amount: Math.max(1, p.quote.trains - p.fleet) });
  assert.ok(wait.projects[0].demand <= before.demand * 1.03);
  const open = step(r, { type: "dispatch", id: "w1", amount: 100 });
  assert.ok(open.projects[0].demand > before.demand * 1.05, "riders arrive when the stop opens");
  const twice = step(r, { type: "addstop", id: "w1", at: 1, stop: { name: "X", xy: [-79.4, 43.65] } }, { type: "dropstop", id: "w1", at: 1 });
  assert.equal(twice.log[1].status, "Rejected");
  assert.match(twice.log[1].decision, /One stop edit/);
});
test("addstop and dropstop reject bad requests without effect", () => {
  const r = built();
  const p = r.frames.at(-1).projects[0];
  const f = step(
    r,
    { type: "addstop", id: "w1", at: 0, stop: { name: "Head", xy: [-79.41, 43.637] } },
    { type: "addstop", id: "w1", at: 1, stop: { name: "Station", xy: [-79.3806, 43.6453] } },
    { type: "dropstop", id: "w1", at: 0 },
    { type: "addstop", id: "nope", at: 1, stop: { name: "X", xy: [-79.41, 43.637] } },
  );
  assert.deepEqual(f.log.map((x) => x.status), ["Rejected", "Rejected", "Rejected", "Rejected"]);
  assert.deepEqual(f.projects[0].path, p.path);
  assert.equal(f.metrics.capitalSpent, 0);
  const four = start(network, history, defaults, "ai", "toronto-network-4");
  assert.equal(advance(four, [{ type: "addstop", id: "w1", at: 1, reason: "Engine 4" }]).log[0].status, "Rejected");
});
test("dropstop removes a stop's riders permanently with no refund", () => {
  const r = built();
  step(r);
  const before = r.frames.at(-1).projects[0];
  const f = step(r, { type: "dropstop", id: "w1", at: 2 });
  assert.equal(f.log[0].decision, "Accepted", f.log[0].decision);
  assert.equal(f.projects[0].path.length, before.path.length - 1);
  assert.ok(f.projects[0].demand < before.demand);
  assert.equal(f.projects[0].km, before.km, "built track stays");
  assert.equal(f.log[0].cost, 0);
});
test("dropstop and addstop on a planned line redraw it and void the quote", () => {
  const r = five();
  step(r, line);
  step(r, { type: "quote", id: "w1" });
  const f = step(r, { type: "addstop", id: "w1", at: 4, stop: { name: "Liberty", xy: [-79.42, 43.638] } });
  assert.equal(f.log[0].decision, "Accepted", f.log[0].decision);
  assert.equal(f.projects[0].stage, "proposed");
  assert.equal(f.projects[0].quote, undefined);
  assert.equal(f.log[0].cost, 0);
});
test("a new line can branch from a stop on the operator's own line", () => {
  const r = built();
  const f = step(r, {
    type: "propose",
    id: "b1",
    kind: "extend",
    name: "Branch",
    expected: 8000,
    stops: ["w1:3", { name: "Fort York", xy: [-79.405, 43.645] }],
  });
  assert.equal(f.log[0].decision, "Accepted", f.log[0].decision);
  assert.equal(f.projects[1].path[0].ref, "w1:3");
  const bad = step(r, { type: "propose", id: "b2", kind: "extend", name: "Bad", expected: 1, stops: ["w1:1", { name: "Mid", xy: [-79.4, 43.645] }] });
  assert.equal(bad.log[0].status, "Rejected");
  assert.match(bad.log[0].decision, /terminal/);
});
test("the engine 5 planner draws its lines from the demand map and adds a stop", () => {
  const r = run("planner");
  const lines = r.frames.at(-1).projects.filter((p) => p.id.startsWith("demand"));
  assert.equal(lines.length, 2);
  assert.ok(lines.every((p) => p.firstService));
  assert.ok(r.frames.some((f) => f.log.some((x) => x.request.type === "addstop" && x.decision === "Accepted")));
});
