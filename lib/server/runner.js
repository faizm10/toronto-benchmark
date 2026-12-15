import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { years, locations, validate, prompt } from "../engine/bench.js";
const read = (name) =>
  JSON.parse(
    readFileSync(join(process.cwd(), "public/data", name + ".json"), "utf8"),
  );
const sites = locations(read("network")),
  history = read("incidents");
const host = "http://127.0.0.1:11434/api/";
export async function models() {
  const res = await fetch(host + "tags", { signal: AbortSignal.timeout(2500) });
  return (await res.json()).models
    .filter((m) => !m.name.includes("cloud") && !m.remote_host && m.size > 1e8)
    .map(({ name, digest }) => ({ name, digest }));
}
export async function run(model, year, signal) {
  if (!years.includes(year)) throw Error("Invalid year");
  const meta = (await models()).find((m) => m.name === model);
  if (!meta) throw Error("Model unavailable");
  const start = Date.now();
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(host + "generate", {
      method: "POST",
      signal,
      body: JSON.stringify({
        model,
        prompt:
          prompt(history, sites, year) +
          (attempt > 1 ? " IMPORTANT: eight unique IDs, no duplicates." : ""),
        stream: false,
        ...(model.startsWith("qwen3.5") ? { think: false } : {}),
        format: {
          type: "object",
          properties: {
            picks: {
              type: "array",
              items: { type: "integer", minimum: 0, maximum: 68 },
              minItems: 8,
              maxItems: 8,
            },
          },
          required: ["picks"],
        },
        options: {
          temperature: 0.2,
          seed: year + attempt,
          num_predict: 140,
          num_ctx: 4096,
        },
      }),
    });
    if (!res.ok) throw Error("Ollama failed " + res.status);
    const output = await res.json();
    try {
      return {
        year,
        picks: validate(JSON.parse(output.response).picks),
        attempt,
        ms: Date.now() - start,
        digest: meta.digest,
      };
    } catch {
      if (attempt === 3) throw Error("Invalid choices after three attempts");
    }
  }
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  for (const name of process.argv.slice(2)) {
    const result = { name, date: new Date().toISOString(), rounds: [] };
    for (const y of years) {
      try {
        const r = await run(name, y, AbortSignal.timeout(120000));
        console.log(name, y, r.picks.join(","), r.ms);
        result.rounds.push(r);
      } catch (e) {
        console.error(e);
        break;
      }
    }
    if (result.rounds.length === years.length)
      writeFileSync(
        "public/data/" + name.replace(":", "-") + ".json",
        JSON.stringify(result),
      );
  }
}
