"use client";

import * as React from "react";
import { Database, Info, Pause, Play, Plus, SkipBack, SkipForward, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LineChart } from "@/components/fabricui/chart";
import { Scrubber } from "@/components/fabricui/scrubber";
import { years, locations, values, top, regression, score, prompt } from "@/lib/engine/bench.js";
import saved from "@/lib/engine/public-run.json";
import { NetworkLayer, type Dot } from "../network-layer";
import { LineBadge } from "../line-badge";
import type { History, Network } from "@/lib/ttc";

type Round = { year: number; picks: number[]; attempt?: number; ms?: number; digest?: string };
type Raw = { name: string; date?: string; rounds: Round[] };
type Result = { year: number; picks: number[]; minutes: number; total: number; possible: number; coverage: number; score: number };
type Entry = Raw & { label: string; results: Result[]; mean: number };

const number = (n: number) => n.toLocaleString("en-CA");
const clean = (s: string) => s.replace(/[^A-Za-z0-9_.: /-]/g, "");
const pretty = (s: string) => clean(s).replace("qwen3.5:4b", "Qwen 3.5 4B");
const LOCAL = "ttc-runs-v1";

export function Explorer({
  net,
  data,
  onStation,
  onSources,
  onOpenData,
  onYear,
  visible = true,
}: {
  net: Network;
  data: History;
  onStation: (k: string) => void;
  onSources: () => void;
  onOpenData: () => void;
  onYear: (y: number) => void;
  visible?: boolean;
}) {
  const sites = React.useMemo(() => locations(net), [net]);
  const build = React.useCallback(
    (list: Raw[]) => {
      const out: Entry[] = [];
      for (const r of list) {
        const index = out.filter((t) => t.name === r.name).length + 1;
        const results = r.rounds.map(({ year, picks }) => score(data, sites, year, picks));
        out.push({
          ...r,
          label: pretty(r.name) + (r.date ? " · Run " + index : ""),
          results,
          mean: results.reduce((s: number, x: Result) => s + x.score, 0) / results.length,
        });
      }
      return out;
    },
    [data, sites],
  );
  const [raw, setRaw] = React.useState<Raw[]>(() => {
    let local: Raw[] = [];
    try {
      local = JSON.parse(localStorage.getItem(LOCAL) || "[]");
    } catch {}
    return [
      saved as Raw,
      { name: "Prior year", rounds: years.map((year: number) => ({ year, picks: top(values(data, sites, year - 1)) })) },
      { name: "Linear regression", rounds: years.map((year: number) => ({ year, picks: regression(data, sites, year) })) },
      ...local,
    ];
  });
  const runs = React.useMemo(() => build(raw), [build, raw]);
  const [run, setRun] = React.useState(0);
  const [cmp, setCmp] = React.useState(1);
  const [key, setKey] = React.useState<"score" | "coverage" | "minutes">("score");
  const [idx, setIdx] = React.useState(7);
  const [playing, setPlaying] = React.useState(false);
  const [speed, setSpeed] = React.useState(1);
  const [fold, setFold] = React.useState(() => innerWidth <= 800);
  const [modal, setModal] = React.useState<"rules" | "run" | null>(null);

  const compare = cmp === run ? (run === 1 ? 0 : 1) : cmp;
  const active = runs[run],
    other = runs[compare];
  const r = active.results[idx],
    y = r.year;
  React.useEffect(() => onYear(y), [y, onYear]);
  React.useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setIdx((i) => {
        if (i + 1 >= 7) setPlaying(false);
        return Math.min(7, i + 1);
      });
    }, 1500 / speed);
    return () => clearInterval(t);
  }, [playing, speed]);

  const display = (v: number) => (key === "minutes" ? number(Math.round(v)) : v.toFixed(1) + "%");
  const actual = values(data, sites, y);
  const picked = r.picks
    .map((id: number) => ({ ...sites[id], id, v: actual[id] }))
    .sort((a: { v: number }, b: { v: number }) => b.v - a.v);
  const labels = React.useMemo(() => years.map(String), []);
  const series = React.useMemo(
    () => [
      { name: active.label, values: active.results.map((x) => x[key]), color: "#4f8dff", area: true },
      { name: other.label, values: other.results.map((x) => x[key]), color: "#8a94a6", width: 1.5 },
    ],
    [active, other, key],
  );
  const dots: Dot[] = React.useMemo(() => {
    const keys = [...new Set([1, 2].flatMap((n) => Object.keys(net[n].stations)))];
    return keys.map((k) => {
      const n = (net[1].stations[k] ? 1 : 2) as 1 | 2;
      const usage = Math.max(...[1, 2].map((l) => net[l].stations[k]?.usage ?? 0));
      return {
        k,
        n,
        xy: net[n].stations[k].xy,
        name: net[n].stations[k].name,
        size: 6 + Math.sqrt(usage / 183091) * 14,
        picked: picked.some((p: { k: string }) => p.k === k),
        tip: <strong>{net[n].stations[k].name}</strong>,
      };
    });
  }, [net, picked]);

  return (
    <>
      {visible && (
        <>
      <NetworkLayer net={net} lines={[1, 2]} ontario="construction" dots={dots} onStation={onStation} onOntario={onOpenData} />
      <div id="benchbar" className="glass bench-bar">
        <NativeSelect id="run" aria-label="Model and run" value={run} onChange={(e) => setRun(+e.target.value)} className="min-w-0 flex-1">
          {runs.map((t, i) => (
            <NativeSelectOption key={i} value={i}>
              {t.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div id="benchActions" className="bench-actions">
        <Button variant="secondary" size="sm" className="glass" id="about" aria-label="Benchmark rules" onClick={() => setModal("rules")}>
          <Info />
        </Button>
        <Button variant="secondary" size="sm" className="glass" id="network" onClick={onOpenData}>
          <Database />
          <span className="hidden sm:inline">TTC data</span>
        </Button>
        <Button size="sm" id="newrun" onClick={() => setModal("run")}>
          <Plus />
          Run model
        </Button>
      </div>
      <div id="choices" className={"glass panel-card choices" + (fold ? " compact" : "")}>
        <button id="fold" className="card-head" onClick={() => setFold(!fold)} aria-expanded={!fold}>
          <span>Jan–Oct {y} · 8 picks</span>
          {fold ? <Plus className="size-3.5" /> : <Minus className="size-3.5" />}
        </button>
        {!fold && (
          <div className="card-body">
            {picked.map((p: { id: number; n: number; k: string; name: string; v: number }) => (
              <button key={p.id} data-pick={p.id} className="pick-row" onClick={() => onStation(p.k)}>
                <LineBadge n={p.n} />
                <span>{p.name}</span>
                <strong>{number(p.v)}</strong>
              </button>
            ))}
            <small className="muted">TTC delay minutes · {number(r.minutes)} total</small>
          </div>
        )}
      </div>
      <div id="dock" className="glass dock">
        <div id="transport">
          <strong id="runname">{active.label}</strong>
          <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="icon-sm" id="prev" aria-label="Previous year" onClick={() => (setPlaying(false), setIdx((idx + 7) % 8))}>
              <SkipBack />
            </Button>
            <Button
              size="icon-sm"
              id="play"
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => {
                if (playing) return setPlaying(false);
                if (idx === 7) setIdx(0);
                setPlaying(true);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </Button>
            <Button variant="ghost" size="icon-sm" id="next" aria-label="Next year" onClick={() => (setPlaying(false), setIdx((idx + 1) % 8))}>
              <SkipForward />
            </Button>
            <Button variant="ghost" size="sm" id="speed" onClick={() => setSpeed(speed === 4 ? 1 : speed * 2)}>
              {speed}×
            </Button>
          </div>
          <div className="dock-selects">
            <NativeSelect size="sm" id="measure" aria-label="Performance metric" value={key} onChange={(e) => setKey(e.target.value as typeof key)}>
              <NativeSelectOption value="score">Score</NativeSelectOption>
              <NativeSelectOption value="coverage">Coverage</NativeSelectOption>
              <NativeSelectOption value="minutes">Minutes</NativeSelectOption>
            </NativeSelect>
            <NativeSelect size="sm" id="compare" aria-label="Comparison" value={compare} onChange={(e) => setCmp(+e.target.value)}>
              {runs.map((t, i) => (
                <NativeSelectOption key={i} value={i}>
                  vs {t.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div id="plot">
          <div id="summary">
            <b>
              {key[0].toUpperCase() + key.slice(1)} · {y}
            </b>
            <strong>{display(r[key])}</strong>
            <div className="vs">
              <i />
              vs {display(other.results[idx][key])}
            </div>
            <Button variant="link" size="xs" id="rules" onClick={() => setModal("rules")}>
              How it works ↗
            </Button>
          </div>
          <div id="chart">
            <LineChart labels={labels} series={series} format={display} ticks="all" fit title={`${key} · ${active.label} vs ${other.label}`} />
          </div>
        </div>
        <Scrubber
          id="timeline"
          orientation="horizontal"
          label="Benchmark year"
          items={active.results.map((x) => ({
            id: String(x.year),
            title: String(x.year),
            detail: `${x.score.toFixed(1)}% score · ${number(x.minutes)} minutes`,
          }))}
          value={idx}
          onSelect={(i) => (setPlaying(false), setIdx(i))}
        />
      </div>
        </>
      )}
      <Dialog open={!!modal} onOpenChange={(o) => !o && setModal(null)}>
        <DialogContent id="task" className="task-dialog sm:max-w-2xl" aria-describedby={undefined}>
          <DialogTitle className="sr-only">{modal === "run" ? "Run a model" : "Benchmark rules"}</DialogTitle>
          <div id="instructions" className="prose-ttc">
            {modal === "rules" && (
              <>
                <h2>Toronto subway benchmark</h2>
                <p>
                  Which eight station-line pairs should get a reliability review? Each round uses earlier January–October
                  logs to target the next January–October. Blue rings mark the picks. Click a station for its TTC data.
                </p>
                <h3>
                  {r.year} · {active.label}
                </h3>
                <p>
                  The model picked locations accounting for {number(r.minutes)} of {number(r.total)} matched delay minutes (
                  {r.coverage.toFixed(1)}% coverage). The best eight in hindsight covered {number(r.possible)}. Dividing the
                  model’s minutes by that maximum gives a score of {r.score.toFixed(1)}%.
                </p>
                <h3>Mean score · 2019–2026</h3>
                {[...runs]
                  .sort((a, b) => b.mean - a.mean)
                  .map((t, i) => (
                    <div className="pair" key={i}>
                      {t.label} <strong>{t.mean.toFixed(1)}%</strong>
                    </div>
                  ))}
                <p>
                  Solid blue shows the selected run. Grey shows its comparator. Each round counts equally. Prior year
                  repeats the last top eight. Linear regression fits the two preceding years’ minutes to later minutes
                  using only past rounds, starting with 2016 targets.
                </p>
                <p>
                  Local language models get three earlier years of anonymized counts in fixed station order. No target
                  outcomes are in the prompt. Missing matches count as zero, interchanges compete separately and unlocated
                  rows are excluded. Reporting patterns, station order and pandemic shifts can affect results. This
                  historical exercise measures targeting accuracy, without estimating avoided delays or passenger impacts.
                </p>
                {active.date && (
                  <details>
                    <summary>Run details & prompt</summary>
                    <p>
                      {active.date} · {active.rounds[idx].attempt} attempt(s) · {active.rounds[idx].ms} ms
                    </p>
                    <pre>{prompt(data, sites, r.year)}</pre>
                  </details>
                )}
                <p>Source · TTC subway delays, Jan–Oct 2014–2026. Geography · merged GTFS, 15 Dec 2026.</p>
                <Button variant="outline" id="method" onClick={() => (setModal(null), onSources())}>
                  Full TTC methodology ↗
                </Button>
              </>
            )}
            {modal === "run" && (
              <RunModel
                onDone={(result) => {
                  const local = [...raw.slice(3), result];
                  localStorage.setItem(LOCAL, JSON.stringify(local));
                  setRaw([...raw, result]);
                  setCmp(run);
                  setRun(raw.length);
                  setIdx(7);
                  setModal(null);
                }}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RunModel({ onDone }: { onDone: (r: Raw) => void }) {
  const [list, setList] = React.useState<{ name: string; digest: string }[] | null>(null);
  const [model, setModel] = React.useState("");
  const [status, setStatus] = React.useState("Looking for installed models…");
  const [busy, setBusy] = React.useState(false);
  const abort = React.useRef<AbortController | null>(null);
  const key = (m: string) => "ttc-progress-v1-" + m;
  const draft = React.useCallback(
    (m: string): Raw =>
      JSON.parse(localStorage.getItem(key(m)) || "null") || { name: m, date: new Date().toISOString(), rounds: [] },
    [],
  );
  React.useEffect(() => {
    fetch("/api/bench")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((l) => {
        if (!l.length) throw Error();
        setList(l);
        const m = l.some((x: { name: string }) => x.name === saved.name) ? saved.name : l[0].name;
        setModel(m);
      })
      .catch(() =>
        setStatus("Start Ollama with an installed local model and open the app using npm run dev or npm start on localhost."),
      );
    return () => abort.current?.abort();
  }, []);
  React.useEffect(() => {
    if (model) setStatus(draft(model).rounds.length + " of 8 rounds saved.");
  }, [model, draft]);
  async function go() {
    abort.current = new AbortController();
    const r = draft(model);
    setBusy(true);
    try {
      for (const year of years.slice(r.rounds.length)) {
        setStatus("Running " + year + " · " + r.rounds.length + " of 8 complete");
        const res = await fetch("/api/bench", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-TTC-Run": "1" },
          body: JSON.stringify({ name: r.name, year }),
          signal: abort.current.signal,
        });
        const round = await res.json();
        if (!res.ok) throw Error(round.error);
        if (r.rounds.length && r.rounds[0].digest !== round.digest)
          throw Error("Model version changed. Restore the original version to resume.");
        r.rounds.push(round);
        localStorage.setItem(key(model), JSON.stringify(r));
      }
      localStorage.removeItem(key(model));
      onDone(r);
    } catch (e) {
      setBusy(false);
      setStatus((e instanceof Error ? e.message : String(e)) + " · " + r.rounds.length + " rounds saved.");
    }
  }
  return (
    <>
      <h2>Run a model</h2>
      <p>
        Use local Ollama to pick eight review locations per year. Eight rounds, 2019–2026. Results stay in this browser.
        Closing pauses the run. Hosted providers are available in the simulation replay, not this historical challenge.
      </p>
      <NativeSelect id="model" value={model} disabled={busy || !list} onChange={(e) => setModel(e.target.value)} className="w-full">
        {(list ?? []).map((m) => (
          <NativeSelectOption key={m.name} value={m.name}>
            {m.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button id="start" disabled={!model || busy} onClick={go} className="mt-3">
        {model && draft(model).rounds.length ? "Resume benchmark" : "Start benchmark"}
      </Button>
      <p role="status" id="status" className="muted">
        {status}
      </p>
    </>
  );
}
