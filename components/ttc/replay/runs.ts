import { simulate, defaults, policies, version, versions } from "@/lib/engine/simulator.js";
import { money, percent, whole, type History, type Network } from "@/lib/ttc";
import type { Run } from "./types";

export const metrics: Record<string, [string, string, (x: number) => string]> = {
  completed: ["Completed trips", "simulated · per weekday", whole],
  additional: ["Expansion trips", "simulated · per weekday", whole],
  capital: ["Capital balance", "CAD at year end", money],
  capitalSpent: ["Capital spending", "works & fleet / yr", money],
  riders: ["Core ridership", "boardings / weekday", whole],
  crowding: ["Crowding", "highest demand / capacity", percent],
  reliability: ["Reliability", "delivered / planned", percent],
  operating: ["Operating costs", "CAD / year", money],
  backlog: ["Maintenance backlog", "CAD at year end", money],
  budget: ["Budget balance", "CAD at year end", money],
  service: ["Service", "trips / weekday", whole],
  spending: ["Operating fund spend", "CAD / year", money],
  // Engine 4 only
  adjusted: ["Adjusted trips", "score · trips minus penalties", whole],
  fare: ["Average fare", "CAD per trip", (x) => "$" + x.toFixed(2)],
  revenue: ["Fare revenue", "CAD / year, paid next year", money],
  share: ["Rider share", "% of commuter market", percent],
  slowZones: ["Slow zones", "track sections below 40", whole],
  debt: ["Debt", "CAD at year end", money],
  penalty: ["Penalties", "trips / weekday deducted", whole],
};
// Metrics this run's engine reports.
export const available = (r: Run) =>
  Object.keys(metrics).filter((k) => r.frames[0]?.metrics[k] != null);
export const scoreLabels: Record<string, string> = {
  completed: "Completed trips",
  service: "Service",
  crowding: "Crowding",
  reliability: "Reliability",
  finance: "Financial sustainability",
  maintenance: "Maintenance",
};
const providerNames: Record<string, string> = {
  ollama: "Local",
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  xai: "xAI",
  "claude-code": "Claude subscription",
  codex: "ChatGPT subscription",
  "grok-build": "SuperGrok subscription",
};

export const label = (r: Run) =>
  (policies as Record<string, string>)[r.agent] ||
  (r.model ? (providerNames[r.model.provider ?? "ollama"] ?? r.model.provider) + " · " + r.model.name + (r.model.effort ? " · effort " + r.model.effort : "") : "AI operator");
// Same settings apart from the seed: runs that a multi-seed benchmark averages together.
export const sameScenario = (a: Run["config"], b: Run["config"]) =>
  JSON.stringify({ ...a, seed: 0 }) === JSON.stringify({ ...b, seed: 0 });
export const match = (a: Run, b: Run) =>
  JSON.stringify(a.config) === JSON.stringify(b.config) && a.version === b.version;
export const legacyTag = (r: Run) => (r.version === version ? "" : " · " + r.version.replace(/^toronto-[a-z]+-/, "v"));
export const title = (r: Run, runs: Run[]) =>
  label(r) + " · S" + r.config.seed + (r.agent === "ai" ? " #" + (runs.indexOf(r) + 1) : "") + legacyTag(r);

// Plain-language summaries of the three built-in non-AI policies, for pickers and explainers.
export const blurbs: Record<string, string> = {
  planner: "scripted plan",
  adaptive: "reacts each year",
  fixed: "status quo",
};
export const explain: Record<string, string> = {
  planner: "follows a scripted investment program: new trains, repairs and expansion on a set schedule.",
  adaptive: "reacts each year to crowding, the repair backlog and train age.",
  fixed: "keeps the 2026 timetable and a fixed repair allowance. It is the usual comparison.",
};
export const span = (r: Run) => "2027–" + (2026 + r.config.years);

// Run picker: options grouped by scenario (engine, seed, years), each named in plain words.
export function pickerGroups(runs: Run[]) {
  const groups: { key: string; label: string; options: { i: number; text: string }[] }[] = [];
  runs.forEach((r, i) => {
    const key = r.version + "|" + r.config.seed + "|" + r.config.years;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, label: `Seed ${r.config.seed} · ${span(r)} (${r.config.years} years)${legacyTag(r)}`, options: [] };
      groups.push(g);
    }
    const twins = runs.filter((x) => x.agent === r.agent && x.version === r.version && match(x, r) && label(x) === label(r));
    const text = label(r) + (blurbs[r.agent] ? " — " + blurbs[r.agent] : "") + (twins.length > 1 ? " · #" + (i + 1) : "");
    g.options.push({ i, text });
  });
  return groups;
}

export const storageKey = version + "-runs";
const legacyKeys = versions.filter((v: string) => v !== version).map((v: string) => v + "-runs");

function read(key: string): Run[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(list) ? list.filter((r) => versions.includes(r?.version)) : [];
  } catch {
    return [];
  }
}

// Saved runs for this engine, plus read-only runs from older engines (each with matched
// non-AI baselines recomputed under that run's own engine).
export function loadRuns(net: Network, hist: History) {
  const existing = read(storageKey);
  const legacy = legacyKeys.flatMap(read);
  const runs: Run[] = [];
  const pair = (config: Run["config"], engine: string) => {
    for (const id of ["planner", "adaptive", "fixed"])
      if (!runs.some((r) => r.agent === id && r.version === engine && JSON.stringify(config) === JSON.stringify(r.config)))
        runs.push(simulate(net, hist, config, id, engine));
  };
  pair(defaults, version);
  for (const r of [...existing, ...legacy]) {
    pair(r.config, r.version);
    if (r.agent === "ai") runs.push(r);
  }
  return { runs, existing, pair };
}
