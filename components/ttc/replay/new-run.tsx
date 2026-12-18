"use client";

import * as React from "react";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { advance, defaults, observe, ranges, start, version } from "@/lib/engine/simulator.js";
import type { History, Network } from "@/lib/ttc";
import type { Run } from "./types";

export type Operator = {
  id: string;
  provider: string;
  label: string;
  name: string;
  hosted: boolean;
  digest?: string;
  subscription?: boolean;
  cli?: string;
  effort?: string;
};

// Runs one AI operator through every year. Throws on any failure: no non-AI fallback.
export async function runModel(
  net: Network,
  hist: History,
  cfg: typeof defaults,
  op: Operator,
  signal: AbortSignal,
  onYear: (year: number) => void,
  // Called after each simulated year with the partial run, so the map can show it as it builds.
  onFrame?: (run: Run) => void,
): Promise<Run> {
  const result: Run = start(net, hist, cfg, "ai");
  result.created = new Date().toISOString();
  for (let i = 0; i < cfg.years; i++) {
    onYear(i + 1);
    const observation = observe(result);
    const res = await fetch("/api/bench/operate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-TTC-Run": "1" },
      body: JSON.stringify({ id: op.id, observation }),
      signal,
    });
    const payload = await res.json();
    if (!res.ok) throw Error(payload.error);
    if (payload.model?.provider !== op.provider || payload.model?.name !== op.name || payload.model?.effort !== op.effort)
      throw Error("Unexpected operator identity");
    if (
      payload.version !== version ||
      (result.model &&
        (result.model.digest !== payload.model.digest ||
          result.model.id !== payload.model.id ||
          result.model.cli !== payload.model.cli ||
          result.model.effort !== payload.model.effort ||
          result.promptDigest !== payload.promptDigest))
    )
      throw Error("Engine, prompt or model changed during this run");
    result.model = payload.model;
    result.system = payload.system;
    result.promptDigest = payload.promptDigest;
    advance(result, payload.actions, {
      model: payload.model,
      // Subscription CLIs cannot set temperature or seed; record that instead of a false value.
      temperature: op.subscription ? null : 0.2,
      seed: op.subscription ? null : observation.year,
      ...(payload.warnings?.length ? { warnings: payload.warnings } : {}),
      ...(payload.usage ? { usage: payload.usage } : {}),
      // The model's public summary of this year's plan, and the call's wall time.
      ...(payload.summary ? { summary: payload.summary } : {}),
      ...(payload.ms != null ? { ms: payload.ms } : {}),
    });
    onFrame?.(result);
  }
  return result;
}

export type Failure = { name: string; error: string };
// Benchmark seeds: the chosen seed, then the next ones (wrapping inside the allowed range).
export const seedsFrom = (seed: number, n: number) =>
  Array.from({ length: n }, (_, k) => ((seed - 1 + k) % 999999) + 1);
export const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const fields: Record<string, string> = {
  years: "Years from 2027",
  seed: "Random seed",
  growth: "Demand growth % / yr",
  funding: "Annual funds · CAD M",
  wear: "Wear multiplier",
  capital: "Annual capital · CAD M",
  synthetic: "New demand × (0.4–1.8)",
};
const baselines = [
  ["planner", "Capital planner · non-AI"],
  ["fixed", "TTC baseline · non-AI"],
  ["adaptive", "Rule operator · non-AI"],
] as const;

export function NewRun({
  net,
  hist,
  initial,
  onComplete,
  onSaved,
  onBenchmark,
  onWatch,
}: {
  net: Network;
  hist: History;
  initial: Run["config"];
  onComplete: (result: Run | null, cfg: Run["config"], agent: string) => void;
  onSaved: (result: Run, cfg: Run["config"]) => void;
  onBenchmark: (cfg: Run["config"], failures: Failure[], seeds: number[]) => void;
  // One AI operator: the replay runs it on the map so each year shows as it arrives.
  onWatch: (cfg: typeof defaults, op: Operator) => void;
}) {
  const [mode, setMode] = React.useState<"single" | "benchmark">("single");
  const [choice, setChoice] = React.useState("planner");
  const [chosen, setChosen] = React.useState<string[]>([]);
  const [repeats, setRepeats] = React.useState("3");
  const [values, setValues] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(Object.keys(fields).map((k) => [k, String(initial[k])])),
  );
  const [ops, setOps] = React.useState<{ ollama: boolean; operators: Operator[] } | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState("");
  const abort = React.useRef<AbortController | null>(null);
  const form = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    let alive = true;
    fetch("/api/bench/models")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => alive && setOps(d))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      abort.current?.abort();
    };
  }, []);

  const selected = ops?.operators.find((o) => o.id === choice);
  const years = +values.years || 0;
  const picks = ops?.operators.filter((o) => chosen.includes(o.id)) ?? [];
  const n = Math.min(3, Math.max(1, Math.floor(+repeats) || 1));
  const billed = [...new Set(picks.filter((o) => o.hosted).map((o) => o.label))];
  const plans = [...new Set(picks.filter((o) => o.subscription).map((o) => o.label))];
  const planNote = (labels: string[]) =>
    ` ${labels.join(" and ")} calls use your plan's usage limits through the CLI on this machine, not an API key. Long runs can hit those limits and stop.`;
  const benchEstimate =
    picks.length < 2
      ? "Pick at least 2 AI models. For one model, use One operator."
      : `Up to ${picks.length * years * n} model calls: ${picks.length} models × ${n} run${n === 1 ? "" : "s"} (seeds ${seedsFrom(+values.seed || 1, n).join(", ")}) × ${years} years, one call per model per year.` +
        (billed.length
          ? ` Hosted calls are billed to the API keys on this machine (${billed.join(", ")}; about 6k input and up to 1.6k output tokens each).`
          : "") +
        (plans.length ? planNote(plans) : "") +
        (!billed.length && !plans.length ? " Local only, no paid API." : "") +
        " Models run one after another. Closing stops the benchmark and keeps finished runs.";
  const estimate = selected
    ? selected.hosted
      ? `Up to ${years} calls to ${selected.label}, one per year, billed to the API key on this machine (about 6k input and up to 1.6k output tokens each). Each year plays on the map as it arrives. Cancel stops the run.`
      : selected.subscription
        ? `Up to ${years} calls, one per year, through the ${selected.cli} tool.` + planNote([selected.label]) + " Each year plays on the map as it arrives. Cancel stops the run."
        : `Up to ${years} local calls · one per year. No paid API. Each year plays on the map as it arrives. Cancel stops the run.`
    : "0 model calls · deterministic baseline";

  async function startRun(e: React.FormEvent) {
    e.preventDefault();
    if (!form.current?.reportValidity()) return;
    const cfg = { ...defaults, ...Object.fromEntries(Object.keys(fields).map((k) => [k, Number(values[k])])) };
    if (mode === "benchmark") return picks.length >= 2 && startBenchmark(cfg);
    if (!selected) return onComplete(null, cfg, choice);
    onWatch(cfg, selected);
  }

  // Each chosen model drives the same scenario in turn. Finished runs are saved one by one,
  // so closing the dialog keeps them. A failed model is reported, never replaced.
  async function startBenchmark(cfg: typeof defaults) {
    const picked = picks;
    setBusy(true);
    abort.current = new AbortController();
    const signal = abort.current.signal;
    const failures: Failure[] = [];
    const seeds = seedsFrom(cfg.seed, n);
    for (const [k, seed] of seeds.entries())
      for (const [m, op] of picked.entries()) {
        const name = op.label + " · " + op.name + (n > 1 ? " · seed " + seed : "");
        const run = { ...cfg, seed };
        try {
          const result = await runModel(net, hist, run, op, signal, (y) =>
            setProgress(
              `Run ${k + 1} of ${n} · model ${m + 1} of ${picked.length} · ${name} · year ${y} of ${cfg.years}…`,
            ),
          );
          onSaved(result, run);
        } catch (err) {
          if (signal.aborted) return;
          failures.push({ name, error: message(err) });
        }
      }
    onBenchmark(cfg, failures, seeds);
  }

  const local = ops?.operators.filter((o) => o.provider === "ollama") ?? [];
  const plan = ops?.operators.filter((o) => o.subscription) ?? [];
  const hosted = ops?.operators.filter((o) => o.hosted) ?? [];
  return (
    <form ref={form} onSubmit={startRun} className="prose-ttc space-y-3">
      <h2>New simulation</h2>
      <p>
        Delegate operations and expansion for one year per step. Every run gets matched non-AI baselines. All operators
        get the same observations, rules, validation and seeded events.
      </p>
      <label className="field">
        Mode
        <NativeSelect
          id="mode"
          value={mode}
          disabled={busy}
          onChange={(e) => setMode(e.target.value as "single" | "benchmark")}
          className="w-full"
        >
          <NativeSelectOption value="single">One operator</NativeSelectOption>
          <NativeSelectOption value="benchmark">Model benchmark · 2+ AI models, same scenario</NativeSelectOption>
        </NativeSelect>
      </label>
      {mode === "benchmark" ? (
        <fieldset id="models" className="field" disabled={busy}>
          <legend>AI models · each one runs every year and designs its own new lines</legend>
          {ops && !ops.operators.length && <p className="muted">No AI models found. Start Ollama or add a provider key.</p>}
          {ops?.operators.map((o) => (
            <label key={o.id} className="check">
              <input
                type="checkbox"
                value={o.id}
                checked={chosen.includes(o.id)}
                onChange={(e) =>
                  setChosen(e.target.checked ? [...chosen, o.id] : chosen.filter((x) => x !== o.id))
                }
              />
              {o.name} · {o.hosted ? o.label + " · hosted" : o.subscription ? o.label : "local AI"}
            </label>
          ))}
          <label className="field">
            Runs per model · seeds {seedsFrom(+values.seed || 1, n).join(", ")}
            <Input
              id="p-runs"
              type="number"
              min={1}
              max={3}
              step={1}
              value={repeats}
              onChange={(e) => setRepeats(e.target.value)}
              required
            />
          </label>
        </fieldset>
      ) : (
        <label className="field">
          Operator
          <NativeSelect id="model" value={choice} disabled={busy} onChange={(e) => setChoice(e.target.value)} className="w-full">
            <NativeSelectOptGroup label="Baselines">
              {baselines.map(([id, name]) => (
                <NativeSelectOption key={id} value={id}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
            {local.length > 0 && (
              <NativeSelectOptGroup label="Local · Ollama">
                {local.map((o) => (
                  <NativeSelectOption key={o.id} value={o.id}>
                    {o.name} · local AI
                  </NativeSelectOption>
                ))}
              </NativeSelectOptGroup>
            )}
            {["Claude subscription", "ChatGPT subscription"].map((p) => {
              const list = plan.filter((o) => o.label === p);
              return list.length ? (
                <NativeSelectOptGroup key={p} label={p + " · your plan"}>
                  {list.map((o) => (
                    <NativeSelectOption key={o.id} value={o.id}>
                      {o.name}
                      {o.effort ? " · effort " + o.effort : ""} · {p}
                    </NativeSelectOption>
                  ))}
                </NativeSelectOptGroup>
              ) : null;
            })}
            {["Anthropic", "OpenAI", "Google"].map((p) => {
              const list = hosted.filter((o) => o.label === p);
              return list.length ? (
                <NativeSelectOptGroup key={p} label={p + " · hosted"}>
                  {list.map((o) => (
                    <NativeSelectOption key={o.id} value={o.id}>
                      {o.name} · {p}
                    </NativeSelectOption>
                  ))}
                </NativeSelectOptGroup>
              ) : null;
            })}
          </NativeSelect>
        </label>
      )}
      <div id="params" className="grid grid-cols-2 gap-2">
        {Object.entries(fields).map(([k, name]) => (
          <label key={k} className="field">
            {name}
            <Input
              id={"p-" + k}
              type="number"
              min={(ranges as Record<string, number[]>)[k][0]}
              max={(ranges as Record<string, number[]>)[k][1]}
              step={["seed", "years"].includes(k) ? 1 : "any"}
              value={values[k]}
              disabled={busy}
              required
              onChange={(e) => setValues({ ...values, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <p id="connection" className="muted">
        {!ops && !failed
          ? "Looking for local and hosted models…"
          : failed
            ? "Model list unavailable. Open the app with npm run dev on localhost. Baselines work offline."
            : [
                ops!.ollama
                  ? `Local Ollama · ${local.length} model${local.length === 1 ? "" : "s"}.`
                  : "Ollama not running.",
                plan.length
                  ? `Subscriptions · ${[...new Set(plan.map((o) => o.label))].join(", ")} (CLI found).`
                  : "No subscription CLI found (claude, codex).",
                hosted.length
                  ? `Hosted · ${[...new Set(hosted.map((o) => o.label))].join(", ")}.`
                  : "No hosted provider keys set (ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY in .env.local).",
                "Only completed runs are saved in this browser.",
              ].join(" ")}
      </p>
      <p
        id="estimate"
        className={
          (mode === "benchmark" ? billed.length || plans.length : selected?.hosted || selected?.subscription)
            ? "estimate warn"
            : "estimate"
        }
      >
        {mode === "benchmark" ? benchEstimate : estimate}
      </p>
      <Button id="start" type="submit" disabled={busy || (mode === "benchmark" && picks.length < 2)}>
        {busy ? <Loader2 className="animate-spin" /> : <Play />}
        {busy ? "Running…" : mode === "benchmark" ? "Start benchmark" : "Start simulation"}
      </Button>
      <p role="status" id="progress" className="muted">
        {progress}
      </p>
    </form>
  );
}
