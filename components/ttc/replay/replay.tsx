"use client";

import * as React from "react";
import { BarChart3, Database, ListTree, Minus, Pause, Play, Plus, SkipBack, SkipForward, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { LineChart } from "@/components/fabricui/chart";
import { Scrubber, type ScrubberItem } from "@/components/fabricui/scrubber";
import { version } from "@/lib/engine/simulator.js";
import { summarize } from "@/lib/engine/summary.js";
import { money, percent, stationName, stationXY, whole, type History, type Network } from "@/lib/ttc";
import type { XY } from "@/lib/map-engine";
import { NetworkLayer, type Dot } from "../network-layer";
import { LineBadge } from "../line-badge";
import { CapitalPlan, ProjectDetail, ProjectLayer, projectPoints } from "./projects";
import { Report } from "./report";
import { NewRun, type Failure } from "./new-run";
import { BenchmarkSummary } from "./benchmark";
import { DecisionTable } from "./decision-log";
import { label, loadRuns, match, metrics, storageKey, title } from "./runs";
import type { LogEntry, Run } from "./types";

type Modal =
  | { kind: "project"; id: string; stop?: number }
  | { kind: "report" }
  | { kind: "setup" }
  | { kind: "summary"; scenario: Run; failures?: Failure[] }
  | null;

export type ReplayHandle = { station: (k: string) => void; points: () => XY[] };

function Requests({ log }: { log: LogEntry[] }) {
  if (!log.length) return <p>No new requests. Existing service continues.</p>;
  return (
    <>
      {log.map((a, i) => {
        const r = a.request || {};
        const head = a.account
          ? `${r.type} · ${r.id ?? r.amount}`
          : `L${r.line} · ${r.type} ${r.amount}${r.type === "repair" ? "M CAD" : r.type === "service" ? " pts" : " trains"}`;
        return (
          <div className="action" key={i}>
            <b className={a.status === "Rejected" ? "reject" : "ok"}>{a.status}</b>
            <strong>{head}</strong>
            <p>{r.reason || "No explanation supplied"}</p>
            {r.benefit && <p className="muted">{r.benefit}</p>}
            <div>
              Quote {a.quote == null ? "—" : money(a.quote)} · Applied {money(a.cost)}
            </div>
            <small>
              {a.decision}. {a.effect}.
            </small>
          </div>
        );
      })}
    </>
  );
}

export function Replay({
  net,
  hist,
  ref,
  onOpenData,
  onSources,
  focus,
  fit,
  active = true,
}: {
  net: Network;
  hist: History;
  ref: React.Ref<ReplayHandle>;
  onOpenData: (k?: string) => void;
  onSources: () => void;
  focus: (xy: XY) => void;
  fit: () => void;
  active?: boolean;
}) {
  const [{ runs, existing, pair }] = React.useState(() => loadRuns(net, hist));
  const [, rerender] = React.useReducer((x: number) => x + 1, 0);
  const [current, setCurrent] = React.useState<Run>(runs[0]);
  const compatible = runs.filter((a) => a !== current && match(a, current));
  const [otherPick, setOther] = React.useState<Run | null>(null);
  const other =
    otherPick && compatible.includes(otherPick)
      ? otherPick
      : compatible.find((a) => a.agent === "fixed") || compatible[0];
  const [idx, setIdx] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [speed, setSpeed] = React.useState(1);
  const [measure, setMeasure] = React.useState("completed");
  const [range, setRange] = React.useState(30);
  const [place, setPlace] = React.useState("");
  const [expanded, setExpanded] = React.useState(false);
  const [fold, setFold] = React.useState(() => innerWidth <= 800);
  const [modal, setModal] = React.useState<Modal>(null);
  const [log, setLog] = React.useState(false);
  const [storageFull, setStorageFull] = React.useState(false);
  const choices = React.useRef<HTMLDivElement>(null);

  const f = current.frames[Math.min(idx, current.frames.length - 1)];
  const of = other.frames[Math.min(idx, other.frames.length - 1)];
  const last = current.frames.length - 1;

  React.useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setIdx((i) => {
        if (i >= last) {
          setPlaying(false);
          return i;
        }
        if (i + 1 >= last) setPlaying(false);
        return i + 1;
      });
    }, 1500 / speed);
    return () => clearInterval(t);
  }, [playing, speed, last]);

  const jump = (i: number) => {
    setPlaying(false);
    setIdx(Math.max(0, Math.min(last, i)));
  };
  const choose = (r: Run) => {
    setCurrent(r);
    setOther(null);
    setIdx(0);
    setPlace("");
    setExpanded(false);
    setPlaying(false);
    requestAnimationFrame(fit);
  };
  const station = (k: string) => {
    setPlaying(false);
    setPlace(k);
    setFold(false);
    setExpanded(false);
    const xy = stationXY(net, k);
    if (xy) focus(xy);
  };
  React.useImperativeHandle(ref, () => ({ station, points: () => projectPoints(f) }));

  // Map overlay
  const dots: Dot[] = React.useMemo(() => {
    const keys = [...new Set([1, 2].flatMap((n) => Object.keys(net[n].stations)))];
    return keys.map((k) => {
      const lines = f.lines.filter((l) => net[l.line].stations[k]);
      const uses = lines.map((l) => ({ l, v: (net[l.line].stations[k].usage * l.riders) / l.boardings }));
      const top = uses.reduce((a, b) => (a.v >= b.v ? a : b));
      return {
        k,
        n: top.l.line,
        xy: net[top.l.line].stations[k].xy,
        name: net[top.l.line].stations[k].name,
        size: 6 + Math.sqrt(top.v / 180000) * 13,
        disrupted: lines.some((l) => l.event === k),
        picked: place === k,
        tip: (
          <>
            <strong>
              {stationName(net, k)} · {f.year}
            </strong>
            {uses.map(({ l, v }) => (
              <div key={l.line}>
                <LineBadge n={l.line} /> {whole(v)} simulated weekday uses
              </div>
            ))}
          </>
        ),
      };
    });
  }, [net, f, place]);
  const ontario = f.observation.ontario;
  const widths = Object.fromEntries(f.lines.map((l) => [l.line, (5.5 * l.service) / 100]));

  // Chart window and timeline
  const [metric, unit, display] = metrics[measure];
  const count = Math.min(range, current.frames.length);
  const offset = Math.min(Math.max(0, idx - Math.floor(count / 2)), current.frames.length - count);
  const labels = React.useMemo(
    () => current.frames.slice(offset, offset + count).map((fr) => String(fr.year)),
    [current, offset, count],
  );
  const series = React.useMemo(
    () => [
      {
        name: label(current),
        values: current.frames.slice(offset, offset + count).map((fr) => fr.metrics[measure]),
        color: "#4f8dff",
        area: true,
      },
      {
        name: label(other),
        values: other.frames.slice(offset, offset + count).map((fr) => fr.metrics[measure]),
        color: "#8a94a6",
        width: 1.5,
      },
    ],
    [current, other, offset, count, measure],
  );
  const items: ScrubberItem[] = React.useMemo(
    () =>
      current.frames.map((fr) => {
        const shock = fr.lines.some((l) => l.event);
        const milestone =
          fr.events.some((e) => e.type === "opened" || e.type === "external opening") ||
          fr.log.some((x) => ["committed", "proposed"].includes(x.status));
        const rejected = fr.log.filter((l) => l.status === "Rejected").length;
        return {
          id: String(fr.year),
          title: fr.year + " decisions",
          detail: [
            fr.log.length + " requests",
            rejected ? rejected + " rejected" : "",
            shock ? "disruption" : "",
            fr.events.some((e) => e.id === "ontario") ? "Ontario Line opens" : milestone ? "project milestone" : "",
          ]
            .filter(Boolean)
            .join(" · "),
          weight: milestone || shock || rejected ? 2 : 1,
        };
      }),
    [current],
  );

  const events = f.lines.filter((l) => l.event);
  const rejected = f.log.filter((a) => a.status === "Rejected").length;

  // Adds a run (and its matched baselines) to the list and saves it in this browser.
  function save(result: Run | null, cfg: Run["config"], agent: string) {
    pair(cfg, version);
    let r = result;
    if (r) runs.push(r);
    else r = runs.find((x) => x.agent === agent && x.version === version && JSON.stringify(x.config) === JSON.stringify(cfg))!;
    if (!existing.includes(r) && !existing.some((x) => r!.agent !== "ai" && x.agent === r!.agent && match(x, r!))) {
      existing.push(r);
      try {
        localStorage.setItem(storageKey, JSON.stringify(existing));
      } catch {
        setStorageFull(true);
      }
    }
    rerender();
    return r;
  }

  function complete(result: Run | null, cfg: Run["config"], agent: string) {
    const r = save(result, cfg, agent);
    setModal(null);
    choose(r);
    if (storageFull) setModal({ kind: "report" });
  }

  // After a model benchmark: replay the best-scoring run on that scenario, then show the summary page.
  function benchmarked(cfg: Run["config"], failures: Failure[]) {
    pair(cfg, version);
    const same = runs.filter((x) => x.version === version && JSON.stringify(x.config) === JSON.stringify(cfg));
    const best = summarize(same, (r: Run) => r.agent).find((r: { ai: boolean }) => r.ai)?.run ?? same[0];
    choose(best);
    setModal({ kind: "summary", scenario: best, failures });
  }

  return (
    <>
      {active && (
        <>
      <NetworkLayer
        net={net}
        lines={[1, 2]}
        widths={widths}
        ontario={!ontario ? "hidden" : ontario.status === "open" ? "open" : "construction"}
        dots={dots}
        onStation={station}
        onOntario={() => onOpenData()}
      />
      <ProjectLayer frame={f} onProject={(id, stop) => setModal({ kind: "project", id, stop })} />

      <div id="benchbar" className="glass bench-bar">
        <NativeSelect
          id="run"
          aria-label="Model and run"
          value={runs.indexOf(current)}
          onChange={(e) => choose(runs[+e.target.value])}
          className="min-w-0 flex-1"
        >
          {runs.map((a, i) => (
            <NativeSelectOption key={i} value={i}>
              {title(a, runs)} · {a.config.years}y
              {runs.filter((x) => x.config.seed === a.config.seed && x.config.years === a.config.years && x.agent === a.agent && x.version === a.version).length > 1
                ? " · #" + (i + 1)
                : ""}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div id="benchActions" className="bench-actions">
        <Button variant="secondary" size="sm" className="glass" id="about" aria-label="Scores and methodology" onClick={() => setModal({ kind: "report" })}>
          <BarChart3 />
          <span className="hidden sm:inline">Scores</span>
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="glass"
          id="benchmark"
          aria-label="Benchmark summary"
          onClick={() => setModal({ kind: "summary", scenario: current })}
        >
          <Trophy />
          <span className="hidden sm:inline">Benchmark</span>
        </Button>
        <Button variant="secondary" size="sm" className="glass" id="network" onClick={() => onOpenData()}>
          <Database />
          <span className="hidden sm:inline">TTC data</span>
        </Button>
        <Button size="sm" id="newrun" onClick={() => setModal({ kind: "setup" })}>
          <Plus />
          New run
        </Button>
      </div>

      <div id="choices" ref={choices} className={"glass panel-card choices" + (fold ? " compact" : "")}>
        <button id="fold" className="card-head" onClick={() => setFold(!fold)} aria-expanded={!fold}>
          <span>Simulation · {f.year}</span>
          {fold ? <Plus className="size-3.5" /> : <Minus className="size-3.5" />}
        </button>
        {!fold && (
          <div className="card-body">
            <h3>{place ? stationName(net, place) : "Network operations"}</h3>
            {f.lines
              .filter((l) => !place || net[l.line].stations[place])
              .map((l) => (
                <div className="lineStat" key={l.line}>
                  <LineBadge n={l.line} />
                  <span>
                    {place
                      ? whole((net[l.line].stations[place].usage * l.riders) / l.boardings) + " weekday uses"
                      : whole(l.deliveredTrips) + " trips/day"}
                  </span>
                  <strong>{percent(l.pressure)} load</strong>
                </div>
              ))}
            {ontario && (
              <div className="ontario-status">
                <i />
                <span>
                  Ontario Line ·{" "}
                  {ontario.status === "open"
                    ? `open since ${ontario.opened} · Line 1 relief ${percent(ontario.relief * 100)}`
                    : "under construction · opening year unknown"}
                </span>
              </div>
            )}
            <small className="muted">
              {place
                ? "Scaled platform usage · line-wide load"
                : "Circle size shows simulated weekday platform usage. Load is line demand ÷ capacity."}
            </small>
            {place && (
              <div className="flex flex-wrap gap-1.5">
                <Button size="xs" variant="outline" id="original" onClick={() => onOpenData(place)}>
                  View TTC station data ↗
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  id="clearPlace"
                  onClick={() => {
                    setPlace("");
                    fit();
                  }}
                >
                  Back to network
                </Button>
              </div>
            )}
            {events.map((l) => (
              <button
                key={l.line}
                className="shock"
                data-site={l.event!}
                onClick={() => {
                  station(l.event!);
                  setExpanded(true);
                }}
              >
                ● L{l.line} disruption · {stationName(net, l.event!)}
              </button>
            ))}
            <button
              id="log"
              className="log-toggle"
              onClick={() => {
                setPlaying(false);
                setExpanded(!expanded);
              }}
            >
              {f.log.length} requests · {rejected} rejected <span>{expanded ? "Hide −" : "Details +"}</span>
            </button>
            {expanded && (
              <div className="records">
                <strong>
                  {label(current)} · {f.year}
                </strong>
                <p>
                  {money(f.observation.funds + f.transfer)} available · {money(f.metrics.spending)} spent ·{" "}
                  {money(f.cash)} carried · {money(f.expired)} expired
                </p>
                {f.lines.map((l) => (
                  <p key={l.line}>
                    L{l.line} · {l.delivered} replacements delivered.{" "}
                    {l.event ? stationName(net, l.event) + " disruption adds $12M wear and 0.55 to the incident multiplier. " : ""}
                    {whole(l.incidentMinutes)} modeled delay min · {percent(l.reliability)} reliability · {money(l.backlog)}{" "}
                    backlog.
                  </p>
                ))}
                <p>
                  Capital · {money(f.observation.capitalAvailable)} available, {money(f.transfer)} shifted to operations,{" "}
                  {money(f.metrics.capitalSpent)} spent.
                </p>
                {f.events.map((e, i) => (
                  <p key={i}>
                    <b>
                      {e.id} · {e.type}
                    </b>{" "}
                    · {money(e.cost)}
                    <br />
                    {e.reason}
                  </p>
                ))}
                <Requests log={f.log} />
                <details>
                  <summary>Compare · {label(other)}</summary>
                  <Requests log={of.log} />
                </details>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Button size="xs" variant="secondary" onClick={() => setLog(true)}>
                <ListTree />
                Decision log
              </Button>
              <Button size="xs" variant="secondary" id="results" onClick={() => setModal({ kind: "report" })}>
                Scores & export ↗
              </Button>
            </div>
          </div>
        )}
      </div>

      <CapitalPlan frame={f} onProject={(id) => setModal({ kind: "project", id })} />

      <div id="dock" className="glass dock">
        <div id="transport">
          <strong id="runname">{f.year} · Simulated</strong>
          <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="icon-sm" id="prev" aria-label="Previous year" onClick={() => jump(idx - 1)}>
              <SkipBack />
            </Button>
            <Button
              variant="default"
              size="icon-sm"
              id="play"
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => {
                if (playing) return setPlaying(false);
                if (idx >= last) setIdx(0);
                setPlaying(true);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </Button>
            <Button variant="ghost" size="icon-sm" id="next" aria-label="Next year" onClick={() => jump(idx + 1)}>
              <SkipForward />
            </Button>
            <Button variant="ghost" size="sm" id="speed" onClick={() => setSpeed(speed === 4 ? 1 : speed * 2)}>
              {speed}×
            </Button>
          </div>
          <div className="dock-selects">
            <NativeSelect size="sm" id="measure" aria-label="Performance metric" value={measure} onChange={(e) => setMeasure(e.target.value)}>
              {Object.entries(metrics).map(([k, [v]]) => (
                <NativeSelectOption key={k} value={k}>
                  {v}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect size="sm" id="window" aria-label="Time range" value={range} onChange={(e) => setRange(+e.target.value)}>
              <NativeSelectOption value={30}>All years</NativeSelectOption>
              <NativeSelectOption value={10}>10 years</NativeSelectOption>
              <NativeSelectOption value={5}>5 years</NativeSelectOption>
            </NativeSelect>
            <NativeSelect
              size="sm"
              id="compare"
              aria-label="Comparison"
              value={runs.indexOf(other)}
              onChange={(e) => setOther(runs[+e.target.value])}
            >
              {compatible.map((a) => (
                <NativeSelectOption key={runs.indexOf(a)} value={runs.indexOf(a)}>
                  vs {label(a)}
                  {a.agent === "ai" ? " #" + (runs.indexOf(a) + 1) : ""}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div id="plot">
          <div id="summary">
            <b>{metric}</b>
            <strong>{display(f.metrics[measure])}</strong>
            <span>{unit}</span>
            <div className="vs">
              <i />
              vs {display(of.metrics[measure])}
            </div>
            {current.version !== version && <Badge variant="outline">{current.version}</Badge>}
          </div>
          <div id="chart">
            <LineChart
              labels={labels}
              series={series}
              format={display}
              ticks="days"
              readout="tooltip"
              fit
              title={`${metric} · ${label(current)} vs ${label(other)}`}
            />
          </div>
        </div>
        <Scrubber
          id="timeline"
          orientation="horizontal"
          label="Replay year"
          items={items}
          value={idx}
          onSelect={(i) => {
            jump(i);
            setFold(false);
            setPlace("");
            setExpanded(true);
          }}
        />
      </div>
        </>
      )}

      <Sheet open={log} onOpenChange={setLog}>
        <SheetContent side="right" className="decision-sheet overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-3xl">
          <SheetHeader>
            <SheetTitle>Decision log · {f.year}</SheetTitle>
            <SheetDescription>
              Requests in submitted order, with validation result, quote and amount applied. Rejected requests have no
              effect.
            </SheetDescription>
          </SheetHeader>
          <Tabs defaultValue="current" className="px-4 pb-4">
            <TabsList>
              <TabsTrigger value="current">{label(current)}</TabsTrigger>
              <TabsTrigger value="other">{label(other)}</TabsTrigger>
            </TabsList>
            <TabsContent value="current">
              <DecisionTable frame={f} label={label(current)} />
            </TabsContent>
            <TabsContent value="other">
              <DecisionTable frame={of} label={label(other)} />
            </TabsContent>
          </Tabs>
        </SheetContent>
      </Sheet>

      <Dialog open={!!modal} onOpenChange={(o) => !o && setModal(null)}>
        <DialogContent id="task" className="task-dialog sm:max-w-2xl" aria-describedby={undefined}>
          <DialogTitle className="sr-only">
            {modal?.kind === "project"
              ? "Project detail"
              : modal?.kind === "setup"
                ? "New simulation"
                : modal?.kind === "summary"
                  ? "Benchmark summary"
                  : "Simulation report"}
          </DialogTitle>
          <div id="instructions">
            {storageFull && modal?.kind === "report" && <p>Browser storage full. Export this session before leaving.</p>}
            {modal?.kind === "project" && <ProjectDetail run={current} idx={idx} id={modal.id} stop={modal.stop} />}
            {modal?.kind === "report" && (
              <Report
                net={net}
                hist={hist}
                runs={runs}
                current={current}
                other={other}
                idx={idx}
                onSources={() => {
                  setModal(null);
                  onSources();
                }}
              />
            )}
            {modal?.kind === "setup" && (
              <NewRun
                net={net}
                hist={hist}
                initial={current.config}
                onComplete={complete}
                onSaved={(r, cfg) => save(r, cfg, "ai")}
                onBenchmark={benchmarked}
              />
            )}
            {modal?.kind === "summary" && (
              <BenchmarkSummary
                runs={runs}
                scenario={modal.scenario}
                failures={modal.failures}
                onOpen={(r) => {
                  setModal(null);
                  choose(r);
                }}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

