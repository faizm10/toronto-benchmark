import { simulate, defaults, policies, version, versions } from "@/lib/engine/simulator.js";
import { money, percent, whole, type History, type Network } from "@/lib/ttc";
import type { Run } from "./types";

export const metrics: Record<string, [string, string, (x: number) => string]> = {
  completed: ["Completed trips", "synthetic / weekday", whole],
  additional: ["Expansion trips", "synthetic / weekday", whole],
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
};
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
  "claude-code": "Claude subscription",
  codex: "ChatGPT subscription",
};

export const label = (r: Run) =>
  (policies as Record<string, string>)[r.agent] ||
  (r.model ? (providerNames[r.model.provider ?? "ollama"] ?? r.model.provider) + " · " + r.model.name + (r.model.effort ? " · effort " + r.model.effort : "") : "AI operator");
export const match = (a: Run, b: Run) =>
  JSON.stringify(a.config) === JSON.stringify(b.config) && a.version === b.version;
export const legacyTag = (r: Run) => (r.version === version ? "" : " · " + r.version.replace("toronto-capital-", "v"));
export const title = (r: Run, runs: Run[]) =>
  label(r) + " · S" + r.config.seed + (r.agent === "ai" ? " #" + (runs.indexOf(r) + 1) : "") + legacyTag(r);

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
