// Server-only list of the AI runs checked in under replays/, for the simulator's model
// gallery. Small display fields only: the runs themselves load on demand from
// /replays/<file>.json. Scores use the same summary as the benchmark (summary.js).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { policies, version, versions } from "../engine/simulator.js";
import { row } from "../engine/summary.js";
import { modelName } from "./stories.js";

const runners = {
  "claude-code": "Claude subscription",
  codex: "ChatGPT subscription",
  "grok-build": "SuperGrok subscription",
  anthropic: "Anthropic API",
  openai: "OpenAI API",
  google: "Google API",
  xai: "xAI API",
  ollama: "Ollama · local",
};
const families = { anthropic: "anthropic", "claude-code": "anthropic", openai: "openai", codex: "openai", "grok-build": "xai", google: "google", xai: "xai" };

export function catalog() {
  const dir = path.join(process.cwd(), "replays");
  let files = [];
  try {
    files = readdirSync(dir).filter((f) => /^[a-z0-9-]+\.json$/.test(f));
  } catch {
    return [];
  }
  return files
    .map((f) => {
      const run = JSON.parse(readFileSync(path.join(dir, f), "utf8")).current;
      if (run?.agent !== "ai" || !versions.includes(run.version)) return null;
      const m = run.model ?? {};
      const r = row(run);
      return {
        file: f.replace(/\.json$/, ""),
        model: modelName(run, policies).split(" · ")[0],
        effort: m.effort ?? null,
        runner: runners[m.provider ?? "ollama"] ?? m.provider ?? "AI model",
        family: families[m.provider ?? ""] ?? "local",
        version: run.version,
        current: run.version === version,
        seed: run.config.seed,
        years: run.config.years,
        created: run.created ?? null,
        // Engine 4+ ranks by adjusted trips per weekday; earlier engines by the 0–100 score.
        score: r.adjusted ?? r.overall,
        adjusted: r.adjusted != null,
        built: r.built,
        rejected: r.rejected,
      };
    })
    .filter(Boolean)
    .sort((a, b) => Number(b.current) - Number(a.current) || b.version.localeCompare(a.version) || b.score - a.score);
}
