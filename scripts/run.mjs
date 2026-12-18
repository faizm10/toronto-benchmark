// Runs one AI operator through the default scenario without the browser, with the same
// observation, system prompt, checks and export format as New run in the app.
//
//   node scripts/run.mjs claude-code:claude-opus-5-5 --effort high --seeds 42,43,44 --name opus-5-5-high --yes
//
// Each seed is one model call per simulated year (30 by default). Hosted providers bill the
// key in .env.local; subscription CLIs use the plan they are logged in to. Nothing is called
// without --yes. A failed call stops that run and nothing is saved for it: no rule fills in.
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { advance, defaults, observe, simulate, start, version } from "../lib/engine/simulator.js";
import { hosted, operate, split } from "../lib/server/operator.js";
import { subscriptions } from "../lib/server/subscriptions.js";

const args = process.argv.slice(2);
const flag = (k, d) => {
  const i = args.indexOf("--" + k);
  return i >= 0 ? args[i + 1] : d;
};
const id = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1]?.startsWith("--") !== true);
if (!id) {
  console.error("Usage: node scripts/run.mjs <provider:model> [--effort level] [--seeds 42,43,44] [--name file-prefix] [--yes]");
  process.exit(1);
}
const [provider, model] = split(id);
const sub = subscriptions[provider];
const spec = sub ?? hosted[provider];
const requested = flag("effort");
let effort;
if (requested) {
  if (!spec?.effortEnv) {
    console.error(provider + " does not take --effort.");
    process.exit(1);
  }
  effort = requested.trim().toLowerCase();
  if (!spec.efforts.includes(effort)) {
    console.error('Unknown effort "' + requested + '". Use ' + spec.efforts.join(", ") + ".");
    process.exit(1);
  }
  process.env[spec.effortEnv] = effort;
}
const seeds = flag("seeds", "42").split(",").map(Number);
const name = flag("name", model.replace(/^claude-/, "").replace(/\./g, "-") + (effort ? "-" + effort : ""));
const minutes = Number(flag("timeout", "10"));
const calls = seeds.length * defaults.years;

console.log(`${id}${effort ? " · effort " + effort : ""} · engine ${version} · seeds ${seeds.join(", ")}`);
console.log(`About ${calls} model calls (${defaults.years} per seed).`);
console.log(sub ? `Uses your ${sub.label.toLowerCase()} through the ${sub.cli} CLI; no API key.` : "Bills the provider key in .env.local at the provider's prices.");
if (!args.includes("--yes")) {
  console.log("Add --yes to start.");
  process.exit(0);
}

const read = (p) => JSON.parse(readFileSync(path.join("public", "data", p), "utf8"));
const net = { ...read("network.json"), census: read("demand.json") };
const hist = read("incidents.json");

for (const seed of seeds) {
  const file = path.join("replays", `${name}-seed${seed}.json`);
  if (existsSync(file)) {
    console.log(`${file} exists; skipping seed ${seed}.`);
    continue;
  }
  const cfg = { ...defaults, seed };
  // A failed call saves nothing final. This sidecar lets a restarted process continue
  // the same seed instead of paying for the years that already succeeded.
  const partial = path.join("/tmp", `ttc-${name}-seed${seed}.json`);
  let run;
  let done = 0;
  if (existsSync(partial)) {
    run = JSON.parse(readFileSync(partial, "utf8"));
    done = run.frames.length;
    // Census is kept off the export. Put the same grid back before the next observation.
    if (run.demand?.reference != null)
      Object.defineProperty(run, "census", { value: { ...net.census, reference: run.demand.reference }, enumerable: false });
    console.log(`Resuming seed ${seed} at simulated year ${done + 1} of ${cfg.years}.`);
  } else {
    run = start(net, hist, cfg, "ai");
    run.created = new Date().toISOString();
  }
  for (let i = done; i < cfg.years; i++) {
    const observation = observe(run);
    const payload = await operate(id, observation, AbortSignal.timeout(minutes * 60_000));
    // Same identity checks as the app: the model, effort, engine and prompt must not change.
    if (payload.model?.provider !== provider || payload.model?.name !== model || (payload.model?.effort ?? undefined) !== effort)
      throw Error("Unexpected operator identity");
    if (
      payload.version !== version ||
      (run.model &&
        (run.model.digest !== payload.model.digest ||
          run.model.id !== payload.model.id ||
          run.model.cli !== payload.model.cli ||
          run.model.effort !== payload.model.effort ||
          run.promptDigest !== payload.promptDigest))
    )
      throw Error("Engine, prompt or model changed during this run");
    run.model = payload.model;
    run.system = payload.system;
    run.promptDigest = payload.promptDigest;
    advance(run, payload.actions, {
      model: payload.model,
      temperature: sub ? null : 0.2,
      seed: sub ? null : observation.year,
      ...(payload.warnings?.length ? { warnings: payload.warnings } : {}),
      ...(payload.usage ? { usage: payload.usage } : {}),
      ...(payload.summary ? { summary: payload.summary } : {}),
      ...(payload.ms != null ? { ms: payload.ms } : {}),
    });
    const f = run.frames.at(-1);
    const refused = f.log.filter((x) => x.status === "Rejected").length;
    const draft = partial + ".tmp";
    writeFileSync(draft, JSON.stringify(run));
    renameSync(draft, partial);
    console.log(
      `seed ${seed} · ${f.year} · ${(payload.ms / 1000).toFixed(0)} s · ${payload.usage?.input ?? "?"} in / ${payload.usage?.output ?? "?"} out · ` +
        `${f.log.length} requests, ${refused} refused · ${Math.round(f.metrics.adjusted).toLocaleString("en-CA")} adjusted trips`,
    );
  }
  // The export pairs the run with the TTC baseline on the same settings, as the app does.
  writeFileSync(file, JSON.stringify({ current: run, other: simulate(net, hist, cfg, "fixed") }, null, 2));
  unlinkSync(partial);
  console.log("Saved " + file);
}
