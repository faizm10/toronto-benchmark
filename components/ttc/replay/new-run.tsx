"use client";

import * as React from "react";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { advance, defaults, observe, ranges, start, version } from "@/lib/engine/simulator.js";
import type { History, Network } from "@/lib/ttc";
import type { Run } from "./types";

type Operator = { id: string; provider: string; label: string; name: string; hosted: boolean; digest?: string };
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
}: {
  net: Network;
  hist: History;
  initial: Run["config"];
  onComplete: (result: Run | null, cfg: Run["config"], agent: string) => void;
}) {
  const [choice, setChoice] = React.useState("planner");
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
  const estimate = selected
    ? selected.hosted
      ? `Up to ${years} calls to ${selected.label}, one per year, billed to the API key on this machine (about 6k input and up to 1.6k output tokens each). Closing stops the run.`
      : `Up to ${years} local calls · one per year. No paid API. Closing stops the run.`
    : "0 model calls · deterministic baseline";

  async function startRun(e: React.FormEvent) {
    e.preventDefault();
    if (!form.current?.reportValidity()) return;
    const cfg = { ...defaults, ...Object.fromEntries(Object.keys(fields).map((k) => [k, Number(values[k])])) };
    if (!selected) return onComplete(null, cfg, choice);
    setBusy(true);
    abort.current = new AbortController();
    const signal = abort.current.signal;
    try {
      const result: Run = start(net, hist, cfg, "ai");
      result.created = new Date().toISOString();
      for (let i = 0; i < cfg.years; i++) {
        setProgress(`Year ${i + 1} of ${cfg.years} · waiting for ${selected.label} decision…`);
        const observation = observe(result);
        const res = await fetch("/api/bench/operate", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-TTC-Run": "1" },
          body: JSON.stringify({ id: selected.id, observation }),
          signal,
        });
        const payload = await res.json();
        if (!res.ok) throw Error(payload.error);
        if (payload.model?.provider !== selected.provider || payload.model?.name !== selected.name)
          throw Error("Unexpected operator identity");
        if (
          payload.version !== version ||
          (result.model &&
            (result.model.digest !== payload.model.digest ||
              result.model.id !== payload.model.id ||
              result.promptDigest !== payload.promptDigest))
        )
          throw Error("Engine, prompt or model changed during this run");
        result.model = payload.model;
        result.system = payload.system;
        result.promptDigest = payload.promptDigest;
        advance(result, payload.actions, {
          model: payload.model,
          temperature: 0.2,
          seed: observation.year,
          ...(payload.warnings?.length ? { warnings: payload.warnings } : {}),
          ...(payload.usage ? { usage: payload.usage } : {}),
        });
      }
      onComplete(result, cfg, "ai");
    } catch (err) {
      setProgress("Run stopped. " + (err instanceof Error ? err.message : String(err)));
      setBusy(false);
    }
  }

  const local = ops?.operators.filter((o) => !o.hosted) ?? [];
  const hosted = ops?.operators.filter((o) => o.hosted) ?? [];
  return (
    <form ref={form} onSubmit={startRun} className="prose-ttc space-y-3">
      <h2>New simulation</h2>
      <p>
        Delegate operations and expansion for one year per step. Every run gets matched non-AI baselines. All operators
        get the same observations, rules, validation and seeded events.
      </p>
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
                hosted.length
                  ? `Hosted · ${[...new Set(hosted.map((o) => o.label))].join(", ")}.`
                  : "No hosted provider keys set (ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY in .env.local).",
                "Only completed runs are saved in this browser.",
              ].join(" ")}
      </p>
      <p id="estimate" className={selected?.hosted ? "estimate warn" : "estimate"}>
        {estimate}
      </p>
      <Button id="start" type="submit" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Play />}
        {busy ? "Running…" : "Start simulation"}
      </Button>
      <p role="status" id="progress" className="muted">
        {progress}
      </p>
    </form>
  );
}
