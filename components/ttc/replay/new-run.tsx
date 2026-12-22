"use client";

import * as React from "react";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
// Run length offered by this form: 5–30 years, 10 by default whichever run is on screen.
// The engine still accepts 2–30 (ranges.years) and its own default stays 30, so older
// exports, deep links and the 30-year research comparisons replay unchanged.
export const formYears = { min: 5, max: 30, initial: 10 };
// Quick horizon choices; any other length within the form's range goes in Scenario.
const horizons = [5, 10, 15, 20, 25, 30];
const limits = (k: string): number[] =>
  k === "years" ? [formYears.min, formYears.max] : (ranges as Record<string, number[]>)[k];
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
  locked = false,
}: {
  net: Network;
  hist: History;
  initial: Run["config"];
  onComplete: (result: Run | null, cfg: Run["config"], agent: string) => void;
  onSaved: (result: Run, cfg: Run["config"]) => void;
  onBenchmark: (cfg: Run["config"], failures: Failure[], seeds: number[]) => void;
  // One AI operator: the replay runs it on the map so each year shows as it arrives.
  onWatch: (cfg: typeof defaults, op: Operator) => void;
  // A live run is on the map: no second run can start.
  locked?: boolean;
}) {
  const [mode, setMode] = React.useState<"single" | "benchmark">("single");
  const [choice, setChoice] = React.useState("");
  const [chosen, setChosen] = React.useState<string[]>([]);
  const [repeats, setRepeats] = React.useState("3");
  const [values, setValues] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(Object.keys(fields).map((k) => [k, String(k === "years" ? formYears.initial : initial[k])])),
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
        " Models run one after another. Stop ends the benchmark and keeps finished runs.";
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
    if (!choice || locked) return;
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
          if (signal.aborted) {
            setBusy(false);
            setProgress("Benchmark stopped. Finished runs are saved.");
            return;
          }
          failures.push({ name, error: message(err) });
        }
      }
    setBusy(false);
    setProgress("");
    onBenchmark(cfg, failures, seeds);
  }

  const local = ops?.operators.filter((o) => o.provider === "ollama") ?? [];
  const plan = ops?.operators.filter((o) => o.subscription) ?? [];
  const hosted = ops?.operators.filter((o) => o.hosted) ?? [];
  // Where a model can come from, in the order a newcomer is most likely to have it.
  const sources = [
    {
      id: "local",
      title: "Local · Ollama",
      note: "Runs on this machine. No paid API.",
      list: local,
      ready: ops?.ollama ? `Ollama running · ${local.length} model${local.length === 1 ? "" : "s"}` : "Ollama not running",
      empty: "Start Ollama on 127.0.0.1:11434 and pull a JSON-capable text model.",
    },
    {
      id: "plan",
      title: "Your subscription",
      note: "Claude, ChatGPT or SuperGrok plan, through the claude, codex or grok CLI.",
      list: plan,
      ready: plan.length ? [...new Set(plan.map((o) => o.label))].join(", ") + " · CLI found" : "No subscription CLI found",
      empty: "Install and log in to the claude, codex or grok CLI, then reload.",
    },
    {
      id: "hosted",
      title: "Hosted API",
      note: "Billed to the API key on this machine.",
      list: hosted,
      ready: hosted.length ? [...new Set(hosted.map((o) => o.label))].join(", ") + " · key set" : "No provider keys set",
      empty: "Set ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY or XAI_API_KEY in .env.local and restart.",
    },
  ];
  const tag = (o: Operator) => (o.effort ? " · effort " + o.effort : "") + (o.hosted || o.subscription ? " · " + o.label : "");
  const scenario = `Seed ${values.seed} · ${values.years} years · ${values.funding}M funds · ${values.capital}M capital`;
  return (
    <form ref={form} id="runform" onSubmit={startRun} className="run-form">
      <div className="run-mode" role="radiogroup" aria-label="Run mode">
        {(
          [
            ["single", "One model"],
            ["benchmark", "Benchmark · 2+ models"],
          ] as const
        ).map(([v, t]) => (
          <label key={v} className="run-mode__opt">
            <input type="radio" name="mode" id={"mode-" + v} value={v} checked={mode === v} disabled={busy} onChange={() => setMode(v)} />
            {t}
          </label>
        ))}
      </div>
      <p className="muted run-lede">
        {mode === "single"
          ? "Pick a model. It runs every simulated year on the map while you follow its decisions. Nothing is called until you press Start."
          : "Tick two or more models. Each one runs the same scenario in turn and designs its own lines."}
      </p>
      {!ops && !failed && (
        <p className="muted" role="status">
          Looking for local, subscription and hosted models…
        </p>
      )}
      {failed && (
        <p className="run-warn">Model list unavailable. Open the app with npm run dev on localhost. Baselines still work offline.</p>
      )}
      <div id="models" className="run-sources">
        {ops &&
          sources.map((src) => (
            <fieldset key={src.id} className="run-source" data-source={src.id} data-ready={src.list.length > 0 || undefined} disabled={busy}>
              <legend>
                <b>{src.title}</b>
                <small>{src.ready}</small>
              </legend>
              {src.list.length ? (
                src.list.map((o) =>
                  mode === "single" ? (
                    <label key={o.id} className="run-model">
                      <input type="radio" name="model" value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} />
                      <span>
                        {o.name}
                        <small>{tag(o) || " · local"}</small>
                      </span>
                    </label>
                  ) : (
                    <label key={o.id} className="run-model">
                      <input
                        type="checkbox"
                        value={o.id}
                        checked={chosen.includes(o.id)}
                        onChange={(e) => setChosen(e.target.checked ? [...chosen, o.id] : chosen.filter((x) => x !== o.id))}
                      />
                      <span>
                        {o.name}
                        <small>{tag(o) || " · local"}</small>
                      </span>
                    </label>
                  ),
                )
              ) : (
                <p className="run-empty">{src.empty}</p>
              )}
              {src.list.length > 0 && <small className="run-note">{src.note}</small>}
            </fieldset>
          ))}
        {mode === "single" && (
          <details className="run-source run-baselines" open={!!(ops && !ops.operators.length) || baselines.some(([id]) => id === choice)}>
            <summary>
              <b>Non-AI baseline</b>
              <small>Rule-based policies · 0 model calls</small>
            </summary>
            {baselines.map(([id, name]) => (
              <label key={id} className="run-model">
                <input type="radio" name="model" value={id} checked={choice === id} disabled={busy} onChange={() => setChoice(id)} />
                <span>{name}</span>
              </label>
            ))}
          </details>
        )}
      </div>
      {mode === "benchmark" && (
        <label className="field">
          Runs per model · seeds {seedsFrom(+values.seed || 1, n).join(", ")}
          <Input id="p-runs" type="number" min={1} max={3} step={1} value={repeats} disabled={busy} onChange={(e) => setRepeats(e.target.value)} required />
        </label>
      )}
      <div className="run-horizon">
        <span>Years to simulate · from 2027</span>
        <div className="run-mode" role="radiogroup" aria-label="Years to simulate">
          {horizons.map((y) => (
            <label key={y} className="run-mode__opt">
              <input
                type="radio"
                name="horizon"
                id={"horizon-" + y}
                value={y}
                checked={+values.years === y}
                disabled={busy}
                onChange={() => setValues({ ...values, years: String(y) })}
              />
              {y}
            </label>
          ))}
        </div>
      </div>
      <details className="run-scenario" id="scenario">
        <summary>
          <b>Scenario</b>
          <small>{scenario}</small>
        </summary>
        <div id="params" className="grid grid-cols-2 gap-2">
          {Object.entries(fields).map(([k, name]) => (
            <label key={k} className="field">
              {name}
              <Input
                id={"p-" + k}
                type="number"
                min={limits(k)[0]}
                max={limits(k)[1]}
                step={["seed", "years"].includes(k) ? 1 : "any"}
                value={values[k]}
                disabled={busy}
                required
                onChange={(e) => setValues({ ...values, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <small className="muted">Every run gets matched non-AI baselines with the same observations, rules, validation and seeded events.</small>
      </details>
      <p id="connection" className="sr-only">
        {!ops && !failed
          ? "Looking for local and hosted models…"
          : failed
            ? "Model list unavailable."
            : sources.map((x) => x.title + ": " + x.ready + ".").join(" ") + " Only completed runs are saved in this browser."}
      </p>
      <p
        id="estimate"
        className={(mode === "benchmark" ? billed.length || plans.length : selected?.hosted || selected?.subscription) ? "estimate warn" : "estimate"}
      >
        {mode === "benchmark" ? benchEstimate : choice ? estimate : "Pick a model above."}
      </p>
      <div className="run-actions">
        <Button id="start" type="submit" disabled={busy || locked || !(mode === "benchmark" ? picks.length >= 2 : choice)}>
          {busy ? <Loader2 className="animate-spin" /> : <Play />}
          {busy ? "Running…" : mode === "benchmark" ? "Start benchmark" : "Start simulation"}
        </Button>
        {busy && (
          <Button id="stopbench" type="button" variant="ghost" onClick={() => abort.current?.abort()}>
            Stop
          </Button>
        )}
      </div>
      {locked && <small className="muted">A model is running on the map. Cancel it or wait for it to finish.</small>}
      <p role="status" id="progress" className="muted">
        {progress}
      </p>
    </form>
  );
}
