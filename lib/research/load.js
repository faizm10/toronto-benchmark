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

function board(runs) {
  const rows = average(summarize(runs, (r) => modelName(r, policies)));
  return {
    adjusted: ranked(rows),
    rows: rows.map((r) => ({
      name: r.name,
      ai: r.ai,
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
      seeds: [...r.seeds].sort((a, b) => a - b),
      tokens: r.tokens,
      output: r.output,
      reasoning: r.reasoning,
      ms: r.ms,
      turns: r.turns,
    })),
  };
}

function storyGeometry(list, run) {
  return list.map((s) => {
    if (!s.map) return s;
    if (s.map.kind === "project") return { ...s, map: { paths: [s.map.path.map(norm)] } };
    const geo = run.frames[0].observation.geography;
    const paths = s.map.lines.flatMap(({ line, sections }) =>
      sections.map((k) =>
        // Lines by position, not number: engine 6 operates 1, 2 and 4.
        ((at) => run.initial.lines[at].sections[k].keys.map((key) => norm(geo[at].find((g) => g[0] === key).slice(1))))(
          run.initial.lines.findIndex((l) => l.line === line),
        ),
      ),
    );
    return { ...s, map: { paths, warn: true } };
  });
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
function panels(runs, files) {
  const rows = average(summarize(runs, (r) => modelName(r, policies)));
  return rows.map((r) => {
    const best = [...r.runs].sort((a, b) => (b.adjusted ?? b.overall) - (a.adjusted ?? a.overall))[0].run;
    const short = r.ai ? r.name.split(" · ")[0].replace(/^Claude /, "") : r.name;
    return {
      key: r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name: r.name,
      ai: r.ai,
      seed: best.config.seed,
      stories: storyGeometry(stories(best, short), best),
      ...(files.get(best) || !r.ai ? media(recording(best, files.get(best))) : {}),
    };
  });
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

  return {
    version,
    aspect,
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
    current: { ...board([...base4, ...ai4]), panels: panels([...base4, ...ai4], files), aiRuns: ai4.length },
    earlier: ai3.length
      ? { version: "toronto-capital-3", seeds: seeds3, ...board([...base3, ...ai3]), panels: panels(ai3, files) }
      : null,
  };
}
