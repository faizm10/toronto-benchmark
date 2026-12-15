import { planner, tools, program, bounds, geography } from "./capital.js";
import { ontarioAssumptions } from "./ontario.js";
// Annual aggregate sandbox. Monetary values are millions of constant CAD.
// toronto-capital-3 adds the seeded Ontario Line opening. toronto-capital-2 runs replay
// unchanged when started with that engine, so older exports stay reproducible.
export const version = "toronto-capital-3";
export const versions = ["toronto-capital-2", "toronto-capital-3"];
const legacy = (v) => v === "toronto-capital-2";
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
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sum = (lines, key) => lines.reduce((s, x) => s + x[key], 0);
const round = (x) => Math.round(x * 10000) / 10000;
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
  const lines = [1, 2].map((n, i) => {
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
      fleet: assumptions.baseFleet[i],
      age: assumptions.baseAge[i],
      backlog: assumptions.baseWork[i],
      service: 100,
      orders: 0,
      demand: boardings,
      pressure: 100 / assumptions.capacityFactor[i],
      reliability: 96,
    };
  });
  return {
    version: engine,
    scenario: "Toronto • network development",
    config,
    assumptions,
    agent,
    geography: geography(network),
    initial: { lines, cash: 0, projects: [], capital: 0 },
    frames: [],
  };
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
    ((assumptions.systemGross * assumptions.operatingShare * l.trips) /
      l.networkTrips) *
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
    const { weights, ...state } = old;
    const age = round(Math.max(0, old.age - (old.orders * 30) / old.fleet));
    const demand = Math.round(
      old.demand * (1 + config.growth / 100 + (rng() - 0.5) * 0.05),
    );
    const disruption = rng() < 0.24;
    let pos = rng() * sum(base.weights, "usage");
    const location = base.weights.find((x) => (pos -= x.usage) <= 0);
    const shock = round(0.85 + rng() * 0.3 + (disruption ? 0.55 : 0));
    return {
      ...state,
      networkTrips: sum(initial.lines, "trips"),
      age,
      demand,
      shock,
      event: disruption ? location.key : null,
      delivered: old.orders,
      orders: 0,
    };
  });
  const funds = round(config.funding + prev.cash);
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
    committed: round(extra + lines.reduce((s, l) => s + opCost(l), 0)),
    annualFunding: config.funding,
    growthPercent: config.growth,
    wear: config.wear,
    limits: assumptions,
    ...(legacy(run.version)
      ? {}
      : { ontario: ontarioState(config.seed, 2027 + i) }),
  };
}
export function policy(obs, id) {
  if (!policies[id]) throw Error("Unknown operator");
  const actions = [];
  for (const l of obs.lines) {
    const line = l.line;
    if (id === "fixed") {
      actions.push({
        line,
        type: "repair",
        amount: 45,
        reason:
          "Keep the reference timetable and a constant annual repair allowance.",
      });
      continue;
    }
    const target =
      l.demand /
      ((l.boardings * assumptions.capacityFactor[line - 1] * l.service) / 100);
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
      amount: l.backlog > 110 || l.event ? 70 : 50,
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
    return [
      ...actions.filter((a) => a.type !== "renew"),
      ...planner(obs),
      ...actions.filter((a) => a.type === "renew"),
    ].slice(0, 12);
  }
  return actions;
}
export function advance(run, requests, metadata = {}) {
  if (!Array.isArray(requests) || requests.length > 12)
    throw Error("Expected at most 12 actions");
  const obs = observe(run),
    lines = structuredClone(obs.lines),
    log = [];
  let free = round(obs.funds - obs.committed);
  const works = program(obs);
  const seen = new Set();
  for (const raw of requests) {
    const { type, line, amount, reason } = raw ?? {};
    if (tools.includes(type)) {
      const result = works.call(raw, free);
      free = result.free;
      log.push(result.entry);
      continue;
    }
    const l = Number.isInteger(line) ? lines[line - 1] : undefined,
      id = JSON.stringify([line, type]);
    let error = "",
      quote = null,
      effect = "";
    if (
      ![1, 2].includes(line) ||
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
        Math.ceil((assumptions.baseTrains[line - 1] * next) / 100) > l.fleet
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
  for (const l of lines) {
    const capacity = l.boardings * assumptions.capacityFactor[l.line - 1];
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
  const metrics = {
    riders: sum(lines, "riders"),
    completed:
      Math.round(sum(lines, "riders") * 0.85) + sum(projects, "completed"),
    additional: sum(projects, "completed"),
    capital: development.capital,
    capitalSpent: round(
      obs.capitalAvailable - development.capital - development.transfer,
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
    metadata,
  };
  run.frames.push(frame);
  return frame;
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
