import { planner, tools, stopTools, program, bounds, geography, demandMap, servedPoints, residentsNear, walk } from "./capital.js";
import { ontarioAssumptions } from "./ontario.js";
// Annual aggregate sandbox. Monetary values are millions of constant CAD.
// toronto-capital-3 adds the seeded Ontario Line opening. toronto-network-4 adds track
// sections with slow zones, fares with rider choice, fare revenue and borrowing, and an
// adjusted-trips score. toronto-network-5 prices new stops from 2021 Census residents,
// shows unserved residents to operators and lets them add and drop stops on their own
// lines. toronto-network-6 adds Line 4 Sheppard to the operated network. Older engines
// replay unchanged when started with their version and run Lines 1 and 2 only.
export const version = "toronto-network-6";
export const versions = ["toronto-capital-2", "toronto-capital-3", "toronto-network-4", "toronto-network-5", "toronto-network-6"];
const legacy = (v) => v === "toronto-capital-2";
const rich = (v) => ["toronto-network-4", "toronto-network-5", "toronto-network-6"].includes(v);
const census5 = (v) => v === "toronto-network-5" || v === "toronto-network-6";
// The TTC lines an engine operates, by GTFS route number.
export const lineIds = (v) => (v === "toronto-network-6" ? [1, 2, 4] : [1, 2]);
// Engine 4 assumptions. Fares are average revenue per completed trip in constant CAD
// cents, after passes and concessions. Rider response uses constant elasticities.
export const economy = {
  fare: 235,
  fareBounds: [150, 400],
  fareSteps: [-50, -25, 25, 50],
  fareElasticity: 0.35,
  timeElasticity: 0.6,
  habit: 0.4,
  days: 310,
  sectionSize: 5,
  slow: 40,
  severe: 20,
  slowPenalty: 0.35,
  severePenalty: 0.8,
  crowdPenalty: 0.5,
  trackCost: { weekend: 15, overnight: 24 },
  trackLimit: 2,
  closureLoss: 0.015,
  closureShare: 0.004,
  borrow: [25, 500],
  debtLimit: 3000,
  principal: 0.05,
  rate: [3.5, 5.5],
  debtShare: 0.15,
  penalty: { deficit: 1000, debt: 1000, severe: 3000, backlog: 100, backlogFree: 400 },
  actions: 16,
};
export const defaults = {
  seed: 42,
  years: 30,
  growth: 1.25,
  funding: 900,
  wear: 1,
  capital: 500,
  synthetic: 1,
};
export const ranges = {
  years: [2, 30],
  seed: [1, 999999],
  growth: [-2, 4],
  funding: [600, 1300],
  wear: [0.5, 2],
  capital: [100, 1200],
  synthetic: [0.4, 1.8],
};
export const policies = {
  fixed: "TTC baseline",
  adaptive: "Rule operator",
  planner: "Capital planner",
};
const assumptions = {
  systemGross: 3028,
  operatingShare: 0.22,
  renewalPrice: 45,
  carryLimit: 150,
  baseTrains: [56, 48],
  baseFleet: [65, 55],
  baseAge: [12, 25],
  baseWork: [100, 150],
  capacityFactor: [1.15, 1.24],
  minService: 85,
  maxService: 115,
  step: 5,
  repairLimit: 80,
  renewLimit: 3,
};
// Engine 6: Line 4 Sheppard starting conditions. Scenario choices like those for Lines 1
// and 2, not measurements: four-car Toronto Rocket trains (4 in service, 6 owned), the same
// train family and age as Line 1, a small backlog for five stations, and capacity at twice
// weekday boardings because Line 4 runs well below capacity. Its operating cost is its
// share of train size in service: four 4-car trains against the 56 + 48 six-car reference
// trains of Lines 1 and 2, on top of their allocated budget.
const line4 = { baseTrains: 4, baseFleet: 6, baseAge: 12, baseWork: 15, capacityFactor: 2, operatingWeight: 0.0256 };
const base = (line, key) => (line === 4 ? line4[key] : assumptions[key][line - 1]);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sum = (lines, key) => lines.reduce((s, x) => s + x[key], 0);
// −0 becomes 0 so a run equals its JSON round trip (JSON already writes −0 as 0).
const round = (x) => {
  const r = Math.round(x * 10000) / 10000;
  return r === 0 ? 0 : r;
};
const pct = (x) => round(100 * clamp(x, 0, 1));
export function start(
  network,
  history,
  cfg = defaults,
  agent = "fixed",
  engine = version,
) {
  if (!versions.includes(engine)) throw Error("Unknown engine " + engine);
  const config = { ...defaults, ...cfg };
  for (const [k, [a, b]] of Object.entries(ranges)) {
    const v = config[k];
    if (
      !Number.isFinite(v) ||
      v < a ||
      v > b ||
      (["years", "seed"].includes(k) && !Number.isInteger(v))
    )
      throw Error("Invalid " + k);
  }
  const lines = lineIds(engine).map((n) => {
    const { trips, boardings, stations } = network[n];
    const incidents = history[2026][n];
    return {
      line: n,
      trips,
      boardings,
      baseMinutes: incidents.minutes,
      baseRows: incidents.count,
      weights: Object.entries(stations).map(([key, s]) => ({
        key,
        name: s.name,
        usage: s.usage,
      })),
      fleet: base(n, "baseFleet"),
      age: base(n, "baseAge"),
      backlog: base(n, "baseWork"),
      service: 100,
      orders: 0,
      demand: boardings,
      pressure: 100 / base(n, "capacityFactor"),
      reliability: 96,
    };
  });
  const initial = { lines, cash: 0, projects: [], capital: 0 };
  if (rich(engine)) {
    // Seeded starting condition and hidden wear rate per track section, on their own
    // random stream so they never shift demand or shocks.
    const rng = draw(config.seed, 2000003);
    for (const l of lines) {
      l.sections = sections(l.weights);
      l.track = l.sections.map((s) => ({ name: s.name, condition: Math.round(20 + 70 * rng()), status: "" }));
      for (const s of l.sections) s.rate = round(3.5 + 4 * rng());
      for (const t of l.track) t.status = status(t.condition);
      l.market = l.boardings;
      l.share = 1;
      l.time0 = travelTime(l);
      l.time = 1;
      l.closures = 0;
    }
    const base = round((economy.fare / 100) * sum(lines, "boardings") * 0.85 * economy.days / 1e6);
    Object.assign(initial, {
      fare: economy.fare,
      revenue: base,
      subsidy: round(config.funding - base),
      debt: 0,
      rate: round(economy.rate[0] + (economy.rate[1] - economy.rate[0]) * draw(config.seed, 3000017)()),
    });
  }
  const run = {
    version: engine,
    scenario: "Toronto • network development",
    config,
    assumptions: lineIds(engine).includes(4) ? { ...assumptions, line4 } : assumptions,
    ...(rich(engine) ? { economy } : {}),
    agent,
    geography: geography(network, lineIds(engine)),
    initial,
    frames: [],
  };
  if (census5(engine)) {
    const grid = network.census;
    if (!grid?.residents) throw Error("Engine 5 needs the 2021 Census grid (public/data/demand.json) as network.census");
    // A typical station: median residents within walking distance of the operated lines' stations.
    const near = run.geography.flat().map((g) => residentsNear(grid, g.slice(1))).sort((a, b) => a - b);
    const reference = near[Math.floor(near.length / 2)];
    run.demand = { source: grid.source, walkKm: walk, reference, residents: grid.placed ?? grid.total };
    // The grid itself stays out of exports and storage; callers pass it with the network.
    Object.defineProperty(run, "census", { value: { ...grid, reference }, enumerable: false });
  }
  return run;
}
// Consecutive groups of about five stations, named by their end stations.
function sections(stations) {
  const out = [],
    last = stations.length - 1;
  for (let a = 0; a < last; ) {
    let b = Math.min(a + economy.sectionSize, last);
    if (last - b === 1) b = last;
    out.push({
      name: stations[a].name + "–" + stations[b].name,
      from: a,
      to: b,
      keys: stations.slice(a, b + 1).map((s) => s.key),
    });
    a = b;
  }
  return out;
}
const status = (c) => (c < economy.severe ? "severe slow zone" : c < economy.slow ? "slow zone" : "normal");
// Relative trip time: slow sections weighted by length, plus crowding above capacity.
function travelTime(l, secs = l.sections) {
  const total = sum(secs.map((s) => ({ n: s.to - s.from })), "n");
  const track = l.track.reduce((t, x, i) => {
    const s = secs[i];
    const p = x.condition < economy.severe ? economy.severePenalty : x.condition < economy.slow ? economy.slowPenalty : 0;
    return t + ((s.to - s.from) / total) * (1 + p);
  }, 0);
  return round(track + (Math.max(0, l.pressure - 100) / 100) * economy.crowdPenalty);
}
// The year indexes the random stream independently of the operator.
function draw(seed, index) {
  let a = (seed + Math.imul(index + 1, 0x9e3779b9)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Separate stream index so the opening year never shifts annual demand or shocks.
export function ontarioOpening(seed) {
  const { earliest, latest } = ontarioAssumptions;
  return earliest + Math.floor(draw(seed, 1000003)() * (latest - earliest + 1));
}
// Only what is known at the start of `year`: the opening year stays hidden until reached.
function ontarioState(seed, year) {
  const opens = ontarioOpening(seed);
  if (year < opens)
    return { status: "under construction", opened: null, relief: 0 };
  const { relief, rampYears } = ontarioAssumptions;
  return {
    status: "open",
    opened: opens,
    relief: round(relief * Math.min(1, (year - opens + 1) / rampYears)),
  };
}
const opCost = (l) =>
  round(
    (l.line === 4
      ? assumptions.systemGross * assumptions.operatingShare * line4.operatingWeight
      : (assumptions.systemGross * assumptions.operatingShare * l.trips) / l.networkTrips) *
      (0.4 + 0.006 * l.service),
  );
export function observe(run) {
  const { config, initial, frames } = run,
    prev = frames.at(-1) ?? initial,
    i = frames.length;
  if (i >= config.years) throw Error("Horizon reached");
  const rng = draw(config.seed, i);
  const lines = prev.lines.map((old, j) => {
    const base = initial.lines[j];
    const { weights, sections: _s, ...state } = old;
    const age = round(Math.max(0, old.age - (old.orders * 30) / old.fleet));
    const factor = 1 + config.growth / 100 + (rng() - 0.5) * 0.05;
    // Engine 4: the commuter market grows on the seeded path; the subway's share of it
    // depends on the operator's fares, slow zones and crowding.
    const market = rich(run.version) ? Math.round(old.market * factor) : undefined;
    const demand = rich(run.version) ? Math.round(market * old.share) : Math.round(old.demand * factor);
    const disruption = rng() < 0.24;
    let pos = rng() * sum(base.weights, "usage");
    const location = base.weights.find((x) => (pos -= x.usage) <= 0);
    const shock = round(0.85 + rng() * 0.3 + (disruption ? 0.55 : 0));
    return {
      ...state,
      // Lines 1 and 2 share the allocated operating budget by trips; Line 4 costs the same per trip on top.
      networkTrips: sum(initial.lines.filter((x) => x.line !== 4), "trips"),
      age,
      demand,
      shock,
      event: disruption ? location.key : null,
      delivered: old.orders,
      orders: 0,
      ...(market ? { market } : {}),
    };
  });
  const r4 = rich(run.version);
  const debtService = r4 ? round(prev.debt * (prev.rate ?? initial.rate) / 100 + prev.debt * economy.principal) : 0;
  const funds = round((r4 ? initial.subsidy + prev.revenue : config.funding) + prev.cash);
  const projects = structuredClone(prev.projects);
  for (const p of projects) {
    if (!p.quote || ["removed", "cancelled"].includes(p.stage)) continue;
    const yr = 2027 + i;
    p.vehicles ??= [];
    p.retired = p.vehicles.filter((retire) => retire === yr).length;
    p.vehicles = p.vehicles.filter((retire) => retire > yr);
    if (p.pending) {
      p.vehicles.push(...Array(p.pending).fill(yr + 20));
      p.delivery = { year: yr, count: p.pending };
      p.pending = 0;
    }
    p.fleet = p.vehicles.length;
    p.due = p.vehicles.filter((retire) => retire === yr + 1).length;
    if (p.fleet < p.quote.trains && p.service) {
      p.service = 0;
      p.operating = 0;
    }
  }
  const extra = projects.reduce((s, p) => s + (p.operating || 0), 0);
  return {
    bounds,
    projects,
    seed: config.seed,
    synthetic: config.synthetic,
    capitalAvailable: round(prev.capital + config.capital),
    capitalAnnual: config.capital,
    geography: run.geography,
    lastDecisions: (prev.log ?? []).map((a) => ({
      type: a.request?.type ?? null,
      id: a.request?.id ?? null,
      line: a.request?.line ?? null,
      status: a.status,
      decision: a.decision,
    })),
    year: 2027 + i,
    remaining: config.years - i,
    lines,
    openingCash: prev.cash,
    funds,
    committed: round(extra + debtService + lines.reduce((s, l) => s + opCost(l), 0)),
    annualFunding: config.funding,
    growthPercent: config.growth,
    wear: config.wear,
    limits: run.assumptions ?? assumptions,
    ...(legacy(run.version)
      ? {}
      : { ontario: ontarioState(config.seed, 2027 + i) }),
    ...(r4
      ? {
          engine: run.version,
          fare: prev.fare / 100,
          fareRevenue: prev.revenue,
          subsidy: initial.subsidy,
          debt: prev.debt,
          interestRate: initial.rate,
          debtService,
          ...(census5(run.version) ? demand5(run, projects) : {}),
          rules: {
            fareBounds: economy.fareBounds.map((c) => c / 100),
            fareSteps: economy.fareSteps,
            trackCost: economy.trackCost,
            trackLimit: economy.trackLimit,
            slowBelow: economy.slow,
            severeBelow: economy.severe,
            borrow: economy.borrow,
            debtLimit: economy.debtLimit,
            principalShare: economy.principal,
          },
        }
      : {}),
  };
}
// Engine 5 observation: where residents live without a station within walking distance.
function demand5(run, projects) {
  if (!run.census) throw Error("Engine 5 needs the 2021 Census grid (public/data/demand.json) as network.census");
  const obs = { geography: run.geography };
  return {
    demandReference: run.census.reference,
    demandMap: demandMap(run.census, servedPoints(obs, projects)),
  };
}
const fit = (obs, l, amount) =>
  obs.engine === "toronto-network-6" ? Math.max(1, Math.min(amount, Math.floor(l.backlog))) : amount;
export function policy(obs, id) {
  if (!policies[id]) throw Error("Unknown operator");
  const actions = [];
  for (const l of obs.lines) {
    const line = l.line;
    if (id === "fixed") {
      actions.push({
        line,
        type: "repair",
        amount: fit(obs, l, 45),
        reason:
          "Keep the reference timetable and a constant annual repair allowance.",
      });
      continue;
    }
    const target =
      l.demand /
      ((l.boardings * base(line, "capacityFactor") * l.service) / 100);
    if (target > 0.9 && l.service < 115)
      actions.push({
        line,
        type: "service",
        amount: 5,
        reason: "Demand exceeds 90% of nominal capacity.",
      });
    else if (target < 0.68 && l.service > 90)
      actions.push({
        line,
        type: "service",
        amount: -5,
        reason: "Reduce lightly used service to release funds.",
      });
    actions.push({
      line,
      type: "repair",
      // Engine 6: never more than the outstanding work, since short Line 4 can owe less than a
      // standard request. Earlier engines keep their recorded behaviour.
      amount: fit(obs, l, l.backlog > 110 || l.event ? 70 : 50),
      reason: l.event
        ? "Prioritize the disruption response."
        : "Scale annual repairs to outstanding work.",
    });
  }
  if (id !== "fixed")
    for (const l of [...obs.lines].sort((a, b) => b.age - a.age)) {
      if (l.age >= 20)
        actions.push({
          line: l.line,
          type: "renew",
          amount: l.age > 28 ? 2 : 1,
          reason: "Replace older trains to reduce future failures.",
        });
    }
  if (id === "planner") {
    const target = Math.max(
      0,
      Math.min(
        150,
        Math.floor(obs.capitalAvailable),
        Math.ceil(240 - obs.funds + obs.committed),
      ),
    );
    if (target)
      actions.unshift({
        type: "allocate",
        amount: target,
        reason: "Reserve cash for repairs and ageing fleet before expanding.",
      });
    const four = obs.engine ? policy4(obs, id) : [];
    return [
      ...four.filter((a) => a.type === "borrow"),
      ...actions.filter((a) => a.type !== "renew"),
      ...four.filter((a) => a.type !== "borrow"),
      ...planner(obs),
      ...actions.filter((a) => a.type === "renew"),
    ].slice(0, obs.engine ? economy.actions : 12);
  }
  return obs.engine ? [...actions, ...policy4(obs, id)] : actions;
}
// Engine 4 levers for the non-AI policies: track work, fares and borrowing.
function policy4(obs, id) {
  const out = [];
  for (const l of obs.lines) {
    const worst = l.track
      .map((t, section) => ({ ...t, section }))
      .sort((a, b) => a.condition - b.condition);
    if (id === "fixed") {
      if (worst[0].condition < 50)
        out.push({
          line: l.line,
          type: "track",
          section: worst[0].section,
          method: "weekend",
          reason: "Fixed allowance: renew the most worn section with weekend closures.",
        });
      continue;
    }
    for (const t of worst.filter((t) => t.condition < 45).slice(0, economy.trackLimit))
      out.push({
        line: l.line,
        type: "track",
        section: t.section,
        method: id === "planner" || l.pressure > 95 ? "overnight" : "weekend",
        reason:
          id === "planner" || l.pressure > 95
            ? "Renew worn track overnight to keep daytime service running."
            : "Renew worn track with weekend closures while the line has spare room.",
      });
  }
  if (id === "adaptive") {
    if (obs.openingCash < -20 && obs.fare * 100 + 25 <= economy.fareBounds[1])
      out.push({ type: "fare", amount: 25, reason: "Close an operating deficit with a modest fare increase." });
    else if (obs.openingCash >= 140 && obs.fare * 100 > economy.fare)
      out.push({ type: "fare", amount: -25, reason: "Return surplus to riders with a lower fare." });
  }
  if (id === "planner") {
    const need = obs.projects
      .filter((p) => (p.stage === "quoted" && obs.remaining > p.quote.duration + 1) || p.stage === "paused")
      .map((p) => Math.min(p.quote.build - (p.paid ?? 0), Math.ceil(p.quote.build / p.quote.duration)))
      .find((draw) => draw > obs.capitalAvailable);
    if (need && obs.debt + 500 <= economy.debtLimit && obs.debtService < obs.funds * economy.debtShare)
      out.push({
        type: "borrow",
        amount: Math.min(economy.borrow[1], Math.max(economy.borrow[0], need - Math.floor(obs.capitalAvailable) + 25)),
        reason: "Borrow to cover the first construction draw of a quoted project.",
      });
  }
  return out;
}
export function advance(run, requests, metadata = {}) {
  const r4 = rich(run.version),
    most = r4 ? economy.actions : 12;
  if (!Array.isArray(requests) || requests.length > most)
    throw Error("Expected at most " + most + " actions");
  const obs = observe(run),
    lines = structuredClone(obs.lines),
    log = [];
  let free = round(obs.funds - obs.committed);
  const works = program(obs, census5(run.version) ? { census: run.census } : {});
  const seen = new Set();
  // Engine 4 finance state for this year.
  const money4 = { fare: r4 ? Math.round(obs.fare * 100) : 0, debt: r4 ? obs.debt : 0, borrowed: 0, repaid: 0, track: {} };
  if (r4) for (const l of lines) l.closures = 0;
  for (const raw of requests) {
    const { type, line, amount, reason } = raw ?? {};
    if (r4 && ["fare", "track", "borrow", "repay"].includes(type)) {
      const result = act4(raw, { lines, money4, seen, free, works, obs });
      free = result.free;
      log.push(result.entry);
      continue;
    }
    if (tools.includes(type) || (census5(run.version) && stopTools.includes(type))) {
      const result = works.call(raw, free);
      free = result.free;
      log.push(result.entry);
      continue;
    }
    const l = Number.isInteger(line) ? lines.find((x) => x.line === line) : undefined,
      id = JSON.stringify([line, type]);
    let error = "",
      quote = null,
      effect = "";
    if (
      !l ||
      !["service", "repair", "renew"].includes(type) ||
      !Number.isInteger(amount) ||
      typeof reason !== "string" ||
      !reason.trim() ||
      reason.length > 320
    )
      error = "Invalid action, line, integer quantity or public explanation";
    else if (seen.has(id)) error = "One approved action of each type per line";
    else if (type === "service") {
      const next = l.service + amount;
      if (Math.abs(amount) !== 5 || next < 85 || next > 115)
        error = "Service must move five points within 85–115%";
      else if (
        Math.ceil((base(line, "baseTrains") * next) / 100) > l.fleet
      )
        error = "Insufficient trainsets for target service";
      else {
        quote = round(opCost({ ...l, service: next }) - opCost(l));
        effect =
          "Service " +
          l.service +
          "% → " +
          next +
          "% of GTFS, effective this year";
      }
    } else if (type === "repair") {
      if (amount < 1 || amount > 80 || amount > l.backlog)
        error = "Repairs must be $1–80M and cannot exceed opening backlog";
      else {
        quote = amount;
        effect = "Removed $" + amount + "M of work before new wear";
      }
    } else {
      if (amount < 1 || amount > 3 || amount > l.fleet)
        error = "Renew 1–3 existing trains per line";
      else {
        quote = amount * assumptions.renewalPrice;
        effect =
          "Paid now. " + amount + " replacement(s) due " + (obs.year + 1);
      }
    }
    if (!error && quote > 0 && quote > free)
      error = "Only $" + free.toFixed(1) + "M available after commitments";
    if (!error) {
      seen.add(id);
      free = round(free - quote);
      if (type === "service") l.service += amount;
      if (type === "repair") l.backlog -= amount;
      if (type === "renew") l.orders = amount;
    }
    log.push({
      request: raw,
      quote,
      status: error
        ? "Rejected"
        : type === "renew"
          ? "Approved order"
          : "Completed",
      cost: error ? 0 : quote,
      decision: error || "Within line limits and available funds",
      effect: error ? "No change" : effect,
    });
  }
  if (r4)
    lines.forEach((l, j) => {
      const secs = run.initial.lines[j].sections;
      // Wear after this year's track work. A disruption adds extra wear where it happens.
      l.track.forEach((t, i) => {
        const hit = l.event && secs[i].keys.includes(l.event) ? 5 : 0;
        t.condition = round(Math.max(0, t.condition - (secs[i].rate * l.service) / 100 * obs.wear - hit));
        t.status = status(t.condition);
      });
      // Riders move part of the way toward the share their fare and trip time support.
      l.time = round(travelTime(l, secs) / l.time0);
      const target = Math.exp(
        -economy.fareElasticity * (money4.fare / economy.fare - 1) - economy.timeElasticity * (l.time - 1),
      );
      l.share = round(Math.max(0.2, l.share + economy.habit * (target - l.share) - economy.closureShare * l.closures));
      l.demand = Math.round(l.market * l.share);
    });
  for (const l of lines) {
    const capacity = l.boardings * base(l.line, "capacityFactor");
    l.operating = opCost(l);
    l.wear = round(
      (((36 + l.age * 0.55) * l.service) / 100) * obs.wear + (l.event ? 12 : 0),
    );
    l.backlog = round(l.backlog + l.wear);
    l.incidentMinutes = Math.round(
      l.baseMinutes * 1.2 * l.shock * (0.65 + l.age * 0.012 + l.backlog / 650),
    );
    l.reliability = round(
      clamp(
        100 -
          (l.incidentMinutes / (((l.trips * l.service) / 100) * 365 * 45)) *
            1000,
        70,
        100,
      ),
    );
    l.planned = Math.round((l.trips * l.service) / 100);
    l.deliveredTrips = round((l.planned * l.reliability) / 100);
    l.capacity = Math.round((capacity * l.deliveredTrips) / l.trips);
    // Ontario Line relief lowers the share of Line 1 demand at the busiest point.
    const relief =
      obs.ontario && l.line === ontarioAssumptions.line ? obs.ontario.relief : 0;
    if (obs.ontario && l.line === ontarioAssumptions.line) l.relief = relief;
    l.pressure = round((100 * l.demand * (1 - relief)) / l.capacity);
    l.riders = Math.min(
      Math.round(l.capacity / (1 - relief)),
      Math.round(l.demand * (0.7 + 0.003 * l.reliability)),
    );
    if (r4) {
      // Weekend closures cost riders this year (annual weekday-equivalent average).
      l.closureLoss = Math.round(l.riders * economy.closureLoss * l.closures);
      l.riders -= l.closureLoss;
    }
    l.age = round(l.age + 1);
  }
  const development = works.finish();
  const projects = development.projects;
  const serving = projects.filter((p) => p.service > 0);
  const plannedNew = serving.reduce(
    (s, p) => s + (p.quote.nominal * p.service) / 100,
    0,
  );
  const reliableNew = serving.reduce(
    (s, p) => s + ((p.quote.nominal * p.service) / 100) * p.reliability,
    0,
  );
  const coreWeight = sum(lines, "boardings");
  const cash = round(Math.min(assumptions.carryLimit, free));
  const borrowed = round(money4.borrowed - money4.repaid);
  const metrics = {
    riders: sum(lines, "riders"),
    completed:
      Math.round(sum(lines, "riders") * 0.85) + sum(projects, "completed"),
    additional: sum(projects, "completed"),
    capital: development.capital,
    capitalSpent: round(
      obs.capitalAvailable + borrowed - development.capital - development.transfer,
    ),
    crowding: round(
      Math.max(...[...lines, ...projects].map((l) => l.pressure)),
    ),
    reliability: round(
      (100 *
        ((coreWeight * sum(lines, "deliveredTrips")) / sum(lines, "planned") +
          reliableNew)) /
        (coreWeight + plannedNew),
    ),
    operating: round(sum(lines, "operating") + sum(projects, "operating")),
    backlog: round(sum(lines, "backlog") + sum(projects, "backlog")),
    budget: cash,
    service: round(sum(lines, "deliveredTrips")),
    spending: round(obs.funds + development.transfer - free),
  };
  const scores = {
    completed: pct(metrics.completed / (coreWeight * 1.2)),
    service: pct(metrics.service / sum(lines, "trips")),
    crowding: pct(100 / metrics.crowding),
    reliability: metrics.reliability,
    finance: pct(1 + Math.min(0, cash) / obs.annualFunding),
    maintenance: pct(1 - metrics.backlog / 1000),
  };
  const finance4 = r4 ? close4(run, obs, lines, projects, metrics, money4, cash) : {};
  if (obs.ontario?.opened === obs.year)
    development.events.unshift({
      id: "ontario",
      type: "external opening",
      cost: 0,
      year: obs.year,
      reason:
        "Ontario Line opens in this seeded scenario year. Outside operator control. Line 1 crowding relief ramps to 15% over three years.",
    });
  for (const p of projects)
    if (p.retired)
      development.events.unshift({
        id: p.id,
        type: "retirement",
        cost: 0,
        year: obs.year,
        reason: p.retired + " dedicated trains retired after 20 years",
      });
  for (const p of projects)
    if (p.delivery?.year === obs.year)
      development.events.unshift({
        id: p.id,
        type: "fleet delivered",
        cost: 0,
        year: obs.year,
        reason: p.delivery.count + " dedicated trains delivered",
      });
  const frame = {
    ...development,
    year: obs.year,
    observation: obs,
    log,
    lines,
    cash,
    expired: round(free - cash),
    metrics,
    scores,
    ...finance4,
    metadata,
  };
  run.frames.push(frame);
  return frame;
}
// Engine 4 requests: fare, track, borrow and repay. Same validation contract as the
// other tools: a rejected request records its reason and changes nothing.
function act4(raw, { lines, money4, seen, free, works }) {
  const { type, line, amount, reason, section, method } = raw;
  const dollars = (c) => "$" + (c / 100).toFixed(2);
  let error = "",
    quote = null,
    cost = 0,
    effect = "";
  const fail = (m) => (error ||= m);
  if (typeof reason !== "string" || !reason.trim() || reason.length > 320) fail("Public reason required");
  else if (type === "fare") {
    const next = money4.fare + amount;
    if (seen.has("fare")) fail("One fare change per year");
    else if (!economy.fareSteps.includes(amount)) fail("Change the fare by -50, -25, 25 or 50 cents");
    else if (next < economy.fareBounds[0] || next > economy.fareBounds[1])
      fail("Average fare must stay between " + dollars(economy.fareBounds[0]) + " and " + dollars(economy.fareBounds[1]));
    else {
      seen.add("fare");
      quote = 0;
      effect = "Average fare " + dollars(money4.fare) + " → " + dollars(next) + " this year. Fare revenue arrives next year";
      money4.fare = next;
    }
  } else if (type === "track") {
    const l = lines.find((x) => x.line === line) ?? null;
    const t = l && Number.isInteger(section) ? l.track[section] : null;
    const key = "track:" + line + ":" + section;
    if (!t) fail("Choose line " + (lines.length > 2 ? "1, 2 or 4" : "1 or 2") + " and a valid track section index");
    else if (!["weekend", "overnight"].includes(method)) fail("Method must be weekend or overnight");
    else if (seen.has(key)) fail("Section already renewed this year");
    else if ((money4.track[line] ?? 0) >= economy.trackLimit)
      fail("At most " + economy.trackLimit + " track renewals per line per year");
    else if (economy.trackCost[method] > free)
      fail("Only $" + free.toFixed(1) + "M available after commitments");
    else {
      seen.add(key);
      money4.track[line] = (money4.track[line] ?? 0) + 1;
      quote = cost = economy.trackCost[method];
      free = round(free - cost);
      t.condition = 100;
      t.status = status(100);
      if (method === "weekend") l.closures += 1;
      effect =
        t.name +
        " renewed " +
        (method === "weekend"
          ? "with weekend closures. Line " + line + " loses about 1.5% of this year's riders"
          : "overnight. No daytime closures");
    }
  } else if (type === "borrow") {
    if (seen.has("borrow")) fail("One loan per year");
    else if (!Number.isInteger(amount) || amount < economy.borrow[0] || amount > economy.borrow[1])
      fail("Borrow an integer $" + economy.borrow.join("–") + "M");
    else if (money4.debt + amount > economy.debtLimit) fail("Debt cannot exceed $" + economy.debtLimit + "M");
    else {
      seen.add("borrow");
      works.fund(amount);
      money4.debt += amount;
      money4.borrowed += amount;
      effect = "Capital +$" + amount + "M. Interest plus 5% of principal is due from operating funds each year from next year";
    }
  } else if (type === "repay") {
    if (!Number.isInteger(amount) || amount < 1 || amount > money4.debt) fail("Repay an integer amount up to the debt");
    else
      try {
        works.fund(-amount);
        money4.debt -= amount;
        money4.repaid += amount;
        quote = cost = amount;
        effect = "Paid $" + amount + "M of debt from capital";
      } catch (e) {
        fail(e.message);
      }
  }
  return {
    free,
    entry: {
      request: raw,
      quote,
      status: error ? "Rejected" : "Completed",
      cost: error ? 0 : cost,
      decision: error || "Within engine 4 limits and available funds",
      effect: error ? "No change" : effect,
      ...(type === "track" ? {} : { account: type === "fare" ? "operations" : "capital" }),
    },
  };
}
// Engine 4 year end: fare revenue for next year, debt after this year's payment, and the
// adjusted-trips score (completed trips minus penalties).
function close4(run, obs, lines, projects, metrics, money4, cash) {
  const p = economy.penalty;
  const revenue = round((money4.fare / 100) * metrics.completed * economy.days / 1e6);
  const debt = round(money4.debt - obs.debt * economy.principal);
  const track = lines.flatMap((l) => l.track);
  const severe = track.filter((t) => t.condition < economy.severe).length;
  const penalties = {
    deficit: Math.round(Math.max(0, -cash) * p.deficit),
    debt: Math.round(Math.max(0, obs.debtService - obs.funds * economy.debtShare) * p.debt),
    track: severe * p.severe,
    backlog: Math.round(Math.max(0, metrics.backlog - p.backlogFree) * p.backlog),
  };
  const penalty = Object.values(penalties).reduce((a, b) => a + b, 0);
  Object.assign(metrics, {
    adjusted: Math.max(0, metrics.completed - penalty),
    penalty,
    fare: money4.fare / 100,
    revenue,
    debt,
    debtService: obs.debtService,
    slowZones: track.filter((t) => t.condition < economy.slow).length,
    severeZones: severe,
    share: round((100 * sum(lines, "demand")) / sum(lines, "market")),
    closureLoss: sum(lines, "closureLoss"),
  });
  return { fare: money4.fare, revenue, debt, penalties };
}
export function simulate(net, hist, cfg, agent, engine = version) {
  const run = start(net, hist, cfg, agent, engine);
  while (run.frames.length < run.config.years)
    advance(run, policy(observe(run), agent));
  return run;
}

// Fixed-decision sensitivity never calls the model or attributes a new strategy to it.
export function sensitivity(net, hist, source, synthetic) {
  const trial = start(
    net,
    hist,
    { ...source.config, synthetic },
    "counterfactual",
    source.version,
  );
  for (const frame of source.frames)
    advance(
      trial,
      frame.log.map((x) => x.request),
    );
  return trial;
}
