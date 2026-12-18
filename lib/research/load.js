// Server-only data for /research. Reads checked-in exports in replays/, recomputes the
// non-AI baselines with the same engine and settings, and returns small, serializable
// tables, stories and map geometry. Every number traces back to an export or a baseline run.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { simulate, defaults, policies, version, lineIds } from "../engine/simulator.js";
import { bounds } from "../engine/capital.js";
import { average, ranked, summarize } from "../engine/summary.js";
import { stories, modelName } from "./stories.js";

const [W, S, E, N] = bounds;
const aspect = ((E - W) * Math.cos((43.73 * Math.PI) / 180)) / (N - S);
// Normalized map coordinates: x 0..1 west to east, y 0..1/aspect north to south.
const norm = ([lon, lat]) => [+((lon - W) / (E - W)).toFixed(4), +(((N - lat) / (N - S)) / aspect).toFixed(4)];
const benchSeeds = [42, 43, 44];
const ids = ["planner", "adaptive", "fixed"];

// Who ran a row, as separate display fields: model, effort, how it was called, and the
// provider family that picks its badge. Non-AI policies get family "policy".
const runners = {
  "claude-code": ["anthropic", (cli) => "Claude Code " + (cli ?? "").replace(/\s*\(Claude Code\)\s*/, "").trim()],
  codex: ["openai", (cli) => "Codex CLI " + (cli ?? "").replace(/^codex-cli\s*/, "").trim()],
  "grok-build": ["xai", (cli) => "Grok Build " + (cli ?? "").replace(/^grok\s*/i, "").trim()],
  anthropic: ["anthropic", () => "Anthropic API"],
  openai: ["openai", () => "OpenAI API"],
  google: ["google", () => "Google API"],
  xai: ["xai", () => "xAI API"],
  ollama: ["local", () => "Ollama (local)"],
};
function identity(run, name) {
  if (run.agent !== "ai") return { model: name, effort: null, runner: "Non-AI policy", family: "policy", policy: run.agent };
  const m = run.model ?? {};
  const [family, label] = runners[m.provider ?? "ollama"] ?? ["local", () => m.provider ?? "AI model"];
  return { model: name.split(" · ")[0], effort: m.effort ?? null, runner: label(m.cli).trim(), family, policy: null };
}

// Per-run figures for the leaderboard's expanded rows. Averages run over all years, like the
// score; "End" values are the last simulated year. Engine 3 runs lack money and track fields.
function detail(entry) {
  const run = entry.run;
  const f = run.frames;
  const last = f.at(-1);
  const has = (k) => f.every((x) => x.metrics?.[k] != null);
  const mean = (pick) => f.reduce((t, x) => t + (pick(x) ?? 0), 0) / f.length;
  const m = (k) => (has(k) ? mean((x) => x.metrics[k]) : null);
  const end = (k) => last.metrics?.[k] ?? null;
  const pen = (k) => (f.every((x) => x.penalties) ? mean((x) => x.penalties[k]) : null);
  return {
    seed: run.config.seed,
    adjusted: entry.adjusted,
    overall: entry.overall,
    completed: entry.trips,
    penalty: has("penalty") ? entry.penalty : null,
    penalties: { deficit: pen("deficit"), debt: pen("debt"), track: pen("track"), backlog: pen("backlog") },
    riders: m("riders"),
    additional: m("additional"),
    shareStart: f[0].metrics?.share ?? null,
    shareEnd: end("share"),
    completedEnd: end("completed"),
    fareEnd: end("fare"),
    revenueEnd: end("revenue"),
    debtEnd: end("debt"),
    debtPeak: has("debt") ? Math.max(...f.map((x) => x.metrics.debt)) : null,
    capitalSpent: entry.capitalSpent,
    built: entry.built,
    slowEnd: end("slowZones"),
    backlogEnd: end("backlog"),
    rejected: entry.rejected,
    tokens: entry.tokens,
    reasoning: entry.reasoning,
    ms: entry.ms,
    created: run.created ?? null,
    years: [f[0].year, last.year],
  };
}
// Mean of each numeric field across a row's runs (the "Average" tab).
function meanDetail(list) {
  const out = {};
  for (const k of Object.keys(list[0])) {
    const v = list.map((d) => d[k]);
    if (k === "years") out[k] = list[0].years;
    else if (k === "penalties") out[k] = Object.fromEntries(Object.keys(v[0]).map((p) => [p, v.every((x) => x[p] != null) ? v.reduce((t, x) => t + x[p], 0) / v.length : null]));
    else out[k] = v.every((x) => typeof x === "number") ? v.reduce((t, x) => t + x, 0) / v.length : null;
  }
  return out;
}

function board(runs) {
  const rows = average(summarize(runs, (r) => modelName(r, policies)));
  // The TTC baseline on each seed, so every row is compared on the seeds it actually ran.
  const fixed = rows.find((r) => r.run.agent === "fixed");
  const bySeed = Object.fromEntries((fixed?.runs ?? []).map((x) => [x.run.config.seed, x.adjusted ?? x.overall]));
  return {
    adjusted: ranked(rows),
    baseline: fixed ? { name: fixed.name, bySeed, mean: fixed.adjusted ?? fixed.overall } : null,
    rows: rows.map((r) => {
      const seeds = [...r.seeds].sort((a, b) => a - b);
      const matched = seeds.every((s) => bySeed[s] != null) ? seeds.reduce((t, s) => t + bySeed[s], 0) / seeds.length : null;
      const details = r.runs.map(detail).sort((a, b) => a.seed - b.seed);
      return {
        key: r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: r.name,
        ai: r.ai,
        ...identity(r.run, r.name),
        provider: r.run.model?.provider ?? null,
        cli: r.run.model?.cli ?? null,
        adjusted: r.adjusted,
        overall: r.overall,
        trips: r.trips,
        penalty: r.penalty,
        built: r.built,
        capitalSpent: r.capitalSpent,
        rejected: r.rejected,
        runs: r.runs.length,
        seeds,
        baseline: matched,
        tokens: r.tokens,
        output: r.output,
        reasoning: r.reasoning,
        ms: r.ms,
        turns: r.turns,
        details: details.length > 1 ? [{ ...meanDetail(details), seed: null }, ...details] : details,
      };
    }),
  };
}

// Map geometry and labels for each story. Slow-zone maps keep the line each section is on;
// project maps carry the route with its terminal stops and its name. Labels are station,
// section or project names from the export and the GTFS station list.
function storyGeometry(list, run, names) {
  const nm = (k) => names[k] ?? k;
  return list.map((s) => {
    if (!s.map) return s;
    if (s.map.kind === "project") {
      const same = (p) => p.path.length === s.map.path.length && p.path.every((t, i) => t.xy[0] === s.map.path[i][0] && t.xy[1] === s.map.path[i][1]);
      const proj = run.frames.at(-1).projects.find(same);
      const pts = s.map.path.map(norm);
      const labels = proj
        ? [
            { xy: pts[Math.floor((pts.length - 1) / 2)], text: proj.name, kind: "corridor" },
            { xy: pts[0], text: nm(proj.path[0].name), kind: "stop" },
            { xy: pts.at(-1), text: nm(proj.path.at(-1).name), kind: "stop" },
          ]
        : [];
      return { ...s, map: { kind: "project", paths: [{ pts, line: null }], labels, focus: proj?.id ?? null } };
    }
    const geo = run.frames[0].observation.geography;
    // Lines by position, not number: engine 6 operates 1, 2 and 4.
    const sections = s.map.lines.flatMap(({ line, sections }) => {
      const at = run.initial.lines.findIndex((l) => l.line === line);
      return sections.map((k) => {
        const sec = run.initial.lines[at].sections[k];
        return { pts: sec.keys.map((key) => norm(geo[at].find((g) => g[0] === key).slice(1))), line: at, name: sec.name };
      });
    });
    const labels = sections.slice(0, 3).map((x) => ({ xy: x.pts[Math.floor((x.pts.length - 1) / 2)], text: x.name, kind: "section" }));
    return { ...s, map: { kind: "sections", paths: sections.map(({ pts, line }) => ({ pts, line })), labels, focus: null } };
  });
}

// Chart data for each story, from the same run and, for comparison, the TTC baseline on the
// same seed and engine (none when the story is about the baseline itself).
function figure(s, run, base, who) {
  const years = run.frames.map((f) => f.year);
  const m = (r, k) => r.frames.map((f) => f.metrics?.[k] ?? 0);
  const vs = base && base !== run ? base : null;
  const pair = (k, title, unit, extra = {}) => ({
    kind: "lines",
    title,
    unit,
    years,
    mark: s.year,
    series: [{ name: who, values: m(run, k), tone: "op" }, ...(vs ? [{ name: "TTC baseline", values: m(vs, k), tone: "base" }] : [])],
    ...extra,
  });
  switch (s.key) {
    case "slow":
      return pair("slowZones", "Slow zones: track sections below condition 40", "sections");
    case "crowding":
      return pair("crowding", "Busiest line or project, demand ÷ capacity", "%", { ref: { value: 100, label: "capacity" } });
    case "maintenance":
      return pair("backlog", "Maintenance backlog at year end", "CAD M");
    case "fare": {
      // Four years around the change: the year before, the change and two after, shifted
      // back when the change falls at the end of the run.
      const i = years.indexOf(s.year);
      const a = Math.max(0, Math.min(i - 1, years.length - 4)),
        b = Math.min(years.length, a + 4);
      return {
        kind: "spark2",
        years: years.slice(a, b),
        mark: s.year,
        items: [
          { label: "Average fare", unit: "CAD", values: m(run, "fare").slice(a, b) },
          { label: "Rider share of commuters", unit: "%1", values: m(run, "share").slice(a, b) },
        ],
      };
    }
    case "closures": {
      const jobs = run.frames.flatMap((f) => f.log.filter((x) => x.request?.type === "track" && x.status === "Completed"));
      const weekend = jobs.filter((x) => x.request.method === "weekend").length;
      return {
        kind: "bars",
        title: "Completed track renewals by method, 30 years",
        unit: "jobs",
        items: [
          { label: "Weekend closures", note: "cheaper, closes the line", value: weekend, tone: "bad" },
          { label: "Overnight jobs", note: "costs more, trains keep running", value: jobs.length - weekend, tone: "neutral" },
        ],
      };
    }
    case "debt":
      return { kind: "cashdebt", title: "Capital fund balance and debt at year end", years, capital: m(run, "capital"), debt: m(run, "debt"), mark: s.year };
    default:
      return s.chart ? { kind: "lines", title: s.chart.label, unit: s.chart.unit, years: s.chart.years, mark: s.year, series: [{ name: who, values: s.chart.values, tone: "op" }] } : null;
  }
}

// Recordings from scripts/record.mjs. AI exports use the export's name without the seed;
// non-AI baselines use <policy>-v<engine>-seed<seed>, as the recorder names them.
const recording = (run, file) =>
  file ? file.replace(/-seed\d+\.json$/, "") : `${run.agent}-${run.version.replace(/^toronto-[a-z]+-/, "v")}-seed${run.config.seed}`;
function media(base) {
  const has = (p) => existsSync(path.join(process.cwd(), "public", "reports", p));
  return {
    video: has(base + "-demo.mp4") ? "/reports/" + base + "-demo.mp4" : null,
    poster: has(base + "-poster.jpg") ? "/reports/" + base + "-poster.jpg" : null,
    report: has(base + ".html") ? "/reports/" + base + ".html" : null,
  };
}

// One panel per operator: stories from its best-scoring run, plus its media if any.
function panels(runs, files, ctx) {
  const rows = average(summarize(runs, (r) => modelName(r, policies)));
  return rows.map((r) => {
    const best = [...r.runs].sort((a, b) => (b.adjusted ?? b.overall) - (a.adjusted ?? a.overall))[0].run;
    const short = r.ai ? r.name.split(" · ")[0].replace(/^Claude /, "") : r.name;
    const base = ctx.baselines.find((x) => x.agent === "fixed" && x.version === best.version && x.config.seed === best.config.seed);
    const file = files.get(best);
    return {
      key: r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name: r.name,
      ai: r.ai,
      ...identity(best, r.name),
      seed: best.config.seed,
      version: best.version,
      // How the simulator finds this run again: an export file, or a policy and seed.
      run: file ? file.replace(/\.json$/, "") : null,
      stories: storyGeometry(stories(best, short), best, ctx.names).map((s) => ({ ...s, figure: figure(s, best, base, short) })),
      ...(file || !r.ai ? media(recording(best, file)) : {}),
    };
  });
}

// Hero scene: GTFS lines and stations in longitude/latitude, and callouts that each replay one
// real decision from an exported AI run (the top-ranked runs first), tied to the line it was on.
const verbs = { track: "Renewing track", renew: "Ordering trains", repair: "Clearing repairs", service: "Adding service" };
function hero(net, operated, rows, runs) {
  const ranked = rows.filter((r) => r.ai).map((r) => ({ r, run: runs.find((x) => modelName(x, policies) === r.name) })).filter((x) => x.run);
  const plan = [
    [1, ["track"]],
    [2, ["renew", "track"]],
    [4, ["track", "repair"]],
    [1, ["service"]],
  ];
  const callouts = [];
  plan.forEach(([line, types], i) => {
    const pick = ranked[i % Math.max(1, ranked.length)];
    if (!pick) return;
    for (const t of types)
      for (const f of pick.run.frames) {
        const x = f.log.find(
          (e) => e.request?.line === line && e.request.type === t && ["Completed", "Approved order"].includes(e.status) && (t !== "service" || e.request.amount > 0),
        );
        if (x) {
          callouts.push({ line, model: pick.r.model.replace(/^Claude /, ""), family: pick.r.family, status: verbs[t], year: f.year, effect: x.effect ?? "" });
          return;
        }
      }
  });
  return {
    lines: operated.map((n) => net[n].path.filter((_, i) => i % 2 === 0).map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)])),
    stations: operated.map((n) => Object.values(net[n].stations).map((st) => st.xy)),
    lineIds: operated,
    callouts,
  };
}

// Reads the checked-in network and incident data, then builds the page data.
export function loadResearch() {
  const read = (p) => JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", p), "utf8"));
  return research({ ...read("network.json"), census: read("demand.json") }, read("incidents.json"));
}

export function research(net, hist) {
  const dir = path.join(process.cwd(), "replays");
  const files = new Map();
  const ai = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const run = JSON.parse(readFileSync(path.join(dir, f), "utf8")).current;
      files.set(run, f);
      return run;
    })
    .filter((r) => r.agent === "ai");

  // Current engine: baselines on three seeds plus any saved AI runs on default settings.
  const same = (r) => JSON.stringify({ ...r.config, seed: 0 }) === JSON.stringify({ ...defaults, seed: 0 });
  const base4 = benchSeeds.flatMap((seed) => ids.map((id) => simulate(net, hist, { ...defaults, seed }, id)));
  const ai4 = ai.filter((r) => r.version === version && same(r));
  // Engine 3: the earlier one-seed demonstration runs and their matched baselines.
  const ai3 = ai.filter((r) => r.version === "toronto-capital-3" && same(r));
  const seeds3 = [...new Set(ai3.map((r) => r.config.seed))];
  const base3 = seeds3.flatMap((seed) => ids.map((id) => simulate(net, hist, { ...defaults, seed }, id, "toronto-capital-3")));

  // The lines the current engine operates, in order (1, 2 and, from engine 6, 4).
  const operated = lineIds(version);
  const lines = operated.map((n) => net[n].path.filter((_, i) => i % 2 === 0).map(norm));
  const stations = operated.map((n) => Object.values(net[n].stations).map((s) => norm(s.xy)));
  const first = base4.find((r) => r.agent === "fixed" && r.config.seed === 42);
  // GTFS station names by key, for map labels; baselines for each story's comparison series.
  const names = Object.fromEntries(operated.flatMap((n) => Object.entries(net[n].stations).map(([k, st]) => [k, st.name])));
  const ctx = { names, baselines: [...base4, ...base3] };

  const currentBoard = board([...base4, ...ai4]);
  return {
    version,
    aspect,
    hero: hero(net, operated, currentBoard.rows, ai4),
    lines,
    stations,
    lineIds: operated,
    facts: {
      boardings: [net[1].boardings, net[2].boardings],
      trips: [net[1].trips, net[2].trips],
      stations: [Object.keys(net[1].stations).length, Object.keys(net[2].stations).length],
      incidents: [hist[2026][1].count, hist[2026][2].count],
      minutes: [hist[2026][1].minutes, hist[2026][2].minutes],
      startTrips: first.frames[0].metrics.completed,
      startSlow: first.frames[0].observation.lines.reduce((t, l) => t + l.track.filter((x) => x.condition < 40).length, 0),
      sections: first.frames[0].observation.lines.map((l) => l.track.length),
      fare: first.frames[0].observation.fare,
      demandReference: first.demand?.reference ?? null,
      demandBlocks: first.frames[0].observation.demandMap?.length ?? 0,
      residents: first.demand?.residents ?? null,
      seeds: benchSeeds,
    },
    demo: { ...media(recording(base4.find((r) => r.agent === "planner" && r.config.seed === 42))), seed: 42 },
    current: {
      ...currentBoard,
      panels: panels([...base4, ...ai4], files, ctx),
      aiRuns: ai4.length,
      // Latest export date among the current engine's AI runs (ISO), for the leaderboard plate.
      updated: ai4.map((r) => r.created).filter(Boolean).sort().at(-1) ?? null,
    },
    earlier: ai3.length
      ? { version: "toronto-capital-3", seeds: seeds3, ...board([...base3, ...ai3]), panels: panels(ai3, files, ctx) }
      : null,
  };
}
