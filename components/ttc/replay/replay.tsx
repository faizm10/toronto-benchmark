"use client";

import * as React from "react";
import { BarChart3, ChevronDown, ChevronUp, Database, Info, ListTree, Pause, Play, SkipBack, SkipForward, TriangleAlert, Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { LineChart } from "@/components/fabricui/chart";
import { Scrubber, type ScrubberItem } from "@/components/fabricui/scrubber";
import { defaults, policies, version, versions } from "@/lib/engine/simulator.js";
import { toast } from "sonner";
import { summarize } from "@/lib/engine/summary.js";
import { money, percent, stationName, stationXY, whole, type History, type Network } from "@/lib/ttc";
import type { XY } from "@/lib/map-engine";
import { NetworkLayer, type Dot } from "../network-layer";
import { LineBadge } from "../line-badge";
import { CapitalPlan, ProjectDetail, ProjectLayer, projectPoints } from "./projects";
import { Report } from "./report";
import { NewRun, message, runModel, type Failure, type Operator } from "./new-run";
import { DecisionFeed, FollowCursor, followSteps, requestTitle } from "./follow";
import { ModelGallery, runFamily, runModelName, runRunner } from "./gallery";
import { BenchmarkSummary } from "./benchmark";
import { DecisionTable } from "./decision-log";
import { available, explain, label, loadRuns, match, metrics, sameScenario, span, storageKey } from "./runs";
import { SlowZoneLayer } from "./track";
import { DemandLayer } from "./demand";
import { StoryMode, storySteps, type StoryStep } from "./story-mode";
import { ProviderLogo } from "@/components/research/provider-logo";
import { View3DButton, type View3DControl } from "../view-3d";
import { Union3D } from "./union-3d";
import { Underground } from "../underground/underground";
import type { CatalogEntry, LogEntry, Run } from "./types";

// Chart windows in years, centred on the selected year. Only those shorter than the run are offered.
const windows = [25, 20, 15, 10, 5, 2];

// Line-wide load (demand ÷ capacity at the busiest point) in plain words.
const crowd = (p: number) =>
  p >= 100 ? ["over capacity", "over"] : p >= 90 ? ["near capacity", "high"] : p >= 75 ? ["busy", "mid"] : ["room to spare", "low"];

function Guide({ current, other, onClose }: { current: Run; other: Run; onClose: () => void }) {
  return (
    <div id="guide" className="guide">
      <div className="guide-head">
        <strong>How to read this</strong>
        <Button variant="ghost" size="icon-xs" aria-label="Close guide" onClick={onClose}>
          <X />
        </Button>
      </div>
      <p>
        A simulated operator runs Lines {current.frames[0]?.lines.some((l) => l.line === 4) ? "1, 2 and 4" : "1 and 2"} from {span(current)}, one year at a time. Each year it chooses
        service, repairs, new trains and expansion projects within a budget.
      </p>
      <ul>
        {(["planner", "adaptive", "fixed"] as const).map((k) => (
          <li key={k}>
            <b>{label({ agent: k } as Run)}</b> {explain[k]}
          </li>
        ))}
      </ul>
      <p>
        These three are rule-based policies, not AI. Use <b>New run</b> to add an AI operator.{" "}
        <b>Seed {current.config.seed}</b> fixes the random events, such as disruptions and the Ontario Line opening
        year, so every operator in a comparison faces the same luck.
      </p>
      {current.frames[0]?.revenue != null && (
        <p>
          This engine also models fares and rider choice, track wear with <b>slow zones</b> (orange on the map),
          fare revenue and borrowing. The score is <b>adjusted trips</b>: completed weekday trips minus penalties
          for deficits, heavy debt, severe slow zones and repair backlog.
        </p>
      )}
      <p>
        On the chart, <span className="swatch blue" /> blue is {label(current)} and <span className="swatch grey" /> grey
        is {label(other)}. Each timeline tick is a year. Taller ticks mark disruptions, project milestones or rejected
        requests. Click a station or a tick for details.
      </p>
      <p className="muted">Simulated outcomes. Official TTC figures are under TTC data.</p>
    </div>
  );
}

type Modal =
  | { kind: "project"; id: string; stop?: number }
  | { kind: "report" }
  | { kind: "summary"; scenario: Run; failures?: Failure[] }
  | null;

export type ReplayHandle = { station: (k: string) => void; points: () => XY[] };

function Requests({ log }: { log: LogEntry[] }) {
  if (!log.length) return <p>No new requests. Existing service continues.</p>;
  return (
    <>
      {log.map((a, i) => {
        const r = a.request || {};
        const head = requestTitle(r, a.account);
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
  catalog = [],
  view3d,
}: {
  net: Network;
  hist: History;
  ref: React.Ref<ReplayHandle>;
  onOpenData: (k?: string) => void;
  onSources: () => void;
  focus: (xy: XY) => void;
  fit: () => void;
  active?: boolean;
  // Checked-in AI runs (replays/), listed in the model gallery and loaded on demand.
  catalog?: CatalogEntry[];
  // The 3D view of Union Station: toggle, availability and recentre.
  view3d?: View3DControl;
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
  const [range, setRange] = React.useState(0);
  const [place, setPlace] = React.useState("");
  const [expanded, setExpanded] = React.useState(false);
  const [showDemand, setShowDemand] = React.useState(false);
  // Phones start with the operator panel folded so the map and the decision feed show.
  const [fold, setFold] = React.useState(() => innerWidth <= 800);
  const [tab, setTab] = React.useState<"models" | "run" | "network">("models");
  // The Run tab mounts on first visit (it probes local models), then stays mounted so a
  // benchmark keeps running while the viewer looks elsewhere.
  const [runSeen, setRunSeen] = React.useState(false);
  const [side, setSide] = React.useState<"decisions" | "plan">("decisions");
  const [opening, setOpening] = React.useState<string | null>(null);
  const loaded = React.useRef(new Map<string, Run>());
  const [modal, setModal] = React.useState<Modal>(null);
  const [log, setLog] = React.useState(false);
  const [help, setHelp] = React.useState(false);
  const [storageFull, setStorageFull] = React.useState(false);
  // The timeline's height, as --dock-h on the canvas, so the phone feed sits just above it.
  const dockRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const dock = dockRef.current;
    const host = dock?.closest<HTMLElement>(".canvas");
    if (!dock || !host) return;
    const fitDock = () => host.style.setProperty("--dock-h", dock.offsetHeight + "px");
    fitDock();
    const ro = new ResizeObserver(fitDock);
    ro.observe(dock);
    return () => ro.disconnect();
  }, [active]);
  // The operator is always followed: a cursor walks through each year's requests in order.
  const [step, setStep] = React.useState(0);
  // A single AI run streaming onto the map. `back` is the run to return to if it stops.
  const [live, setLive] = React.useState<{ name: string; years: number; year: number; back: Run; abort: AbortController; error?: string } | null>(null);

  const f = current.frames[Math.min(idx, current.frames.length - 1)];
  const of = other.frames[Math.min(idx, other.frames.length - 1)];
  const last = current.frames.length - 1;

  const steps = React.useMemo(() => followSteps(current, f, net), [current, f, net]);
  const at = Math.min(step, steps.length - 1);
  // Per-step dwell: long enough to read, but a busy year never takes much more than 20 s at 1×.
  const dwell = (steps[at]?.kind === "summary" ? 3200 : steps[at]?.kind === "idle" ? 1200 : Math.max(900, Math.min(2400, 20000 / steps.length))) / speed;

  React.useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      if (at < steps.length - 1) return setStep(at + 1);
      if (idx >= last) return setPlaying(false);
      setIdx(idx + 1);
      setStep(0);
    }, dwell);
    return () => clearTimeout(t);
  }, [playing, at, steps.length, idx, last, dwell]);

  // Manual map moves and Escape pause following, so the camera never fights the user.
  React.useEffect(() => {
    if (!playing) return;
    const stop = () => setPlaying(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && stop();
    const base = document.getElementById("base");
    base?.addEventListener("pointerdown", stop);
    base?.addEventListener("wheel", stop, { passive: true });
    addEventListener("keydown", key);
    return () => {
      base?.removeEventListener("pointerdown", stop);
      base?.removeEventListener("wheel", stop);
      removeEventListener("keydown", key);
    };
  }, [playing]);

  const jump = (i: number) => {
    setPlaying(false);
    setIdx(Math.max(0, Math.min(last, i)));
    setStep(0);
  };
  // One request back or forward, crossing into the neighbouring year.
  const stepBy = (d: number) => {
    setPlaying(false);
    const k = at + d;
    if (k >= 0 && k < steps.length) return setStep(k);
    if (d > 0 && idx < last) {
      setIdx(idx + 1);
      setStep(0);
    } else if (d < 0 && idx > 0) {
      setIdx(idx - 1);
      setStep(Number.MAX_SAFE_INTEGER);
    }
  };
  const choose = (r: Run) => {
    setCurrent(r);
    setOther(null);
    setIdx(0);
    setStep(0);
    setPlace("");
    setExpanded(false);
    setPlaying(false);
    requestAnimationFrame(fit);
  };
  const station = (k: string) => {
    setPlaying(false);
    setPlace(k);
    setFold(false);
    setTab("network");
    setExpanded(false);
    const xy = stationXY(net, k);
    if (xy) focus(xy);
  };
  React.useImperativeHandle(ref, () => ({ station, points: () => projectPoints(f) }));

  // Story mode: the run's /research stories as steps. Shown only while that run is selected.
  const [tour, setTour] = React.useState<{ run: Run; steps: StoryStep[]; at: number } | null>(null);

  // Deep links from the research page: ?run=<export name> or ?run=planner|adaptive|fixed&seed=<n>, then
  // optional &year=<yyyy> and &focus=<project id or station key>, or &story=<story key> for story
  // mode. Exports load read-only from /replays and are never saved to this browser's run list.
  // A checked-in export, loaded once and added to the run list (never saved to this browser).
  async function openExport(file: string) {
    const have = loaded.current.get(file);
    if (have) return have;
    const res = await fetch(`/replays/${file}.json`);
    if (!res.ok) throw new Error(String(res.status));
    const run = (await res.json()).current as Run;
    if (!versions.includes(run.version)) throw new Error(run.version);
    let r = runs.find((x) => x.agent === "ai" && x.version === run.version && x.created === run.created && label(x) === label(run));
    if (!r) {
      pair(run.config, run.version);
      runs.push(run);
      r = run;
    }
    loaded.current.set(file, r);
    return r;
  }
  // Gallery: watch a checked-in run.
  async function pick(file: string) {
    if (live && !live.error) return;
    setOpening(file);
    try {
      choose(await openExport(file));
      rerender();
    } catch {
      toast.error("That run could not be opened.");
    } finally {
      setOpening(null);
    }
  }
  const activeFile = [...loaded.current].find(([, r]) => r === current)?.[0] ?? null;

  // With no deep link, open the best checked-in AI run on the current engine.
  React.useEffect(() => {
    const q = new URLSearchParams(location.search);
    const key = q.get("run") ?? q.get("operator");
    const top = catalog.find((c) => c.current);
    if (!key || !/^[a-z0-9-]+$/.test(key)) {
      if (top) pick(top.file);
      return;
    }
    let live = true;
    (async () => {
      let r: Run | undefined;
      if (key in policies) {
        const cfg = { ...defaults, seed: Number(q.get("seed") ?? defaults.seed) };
        pair(cfg, version);
        r = runs.find((x) => x.agent === key && x.version === version && JSON.stringify(x.config) === JSON.stringify(cfg));
      } else r = await openExport(key);
      if (!live || !r) return;
      const run = r;
      choose(run);
      const i = run.frames.findIndex((fr) => fr.year === Number(q.get("year")));
      if (i >= 0) setIdx(i);
      const at = run.frames[Math.max(0, i)];
      const steps = q.has("story") ? storySteps(run) : [];
      const spot = q.get("focus");
      if (steps.length) {
        const k = Math.max(0, steps.findIndex((s) => s.key === q.get("story")));
        const j = run.frames.findIndex((fr) => fr.year === steps[k].year);
        if (j >= 0) setIdx(j);
        setTour({ run, steps, at: k });
      } else if (spot && stationXY(net, spot)) station(spot);
      else if (spot && at.projects.some((p) => p.id === spot)) setModal({ kind: "project", id: spot });
      rerender();
    })().catch(() => live && toast.error("That run could not be opened. Showing the default replay."));
    return () => {
      live = false;
    };
    // Runs once: the link describes the state to open at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Map overlay
  const dots: Dot[] = React.useMemo(() => {
    const keys = [...new Set(f.lines.flatMap((l) => Object.keys(net[l.line].stations)))];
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
  const measures = available(current);
  const shown = measures.includes(measure) ? measure : "completed";
  const [metric, unit, display] = metrics[shown];
  // 0 means the whole run, however long its horizon.
  const count = Math.min(range || current.frames.length, current.frames.length);
  const offset = Math.min(Math.max(0, idx - Math.floor(count / 2)), current.frames.length - count);
  const labels = React.useMemo(
    () => current.frames.slice(offset, offset + count).map((fr) => String(fr.year)),
    [current, offset, count],
  );
  const series = React.useMemo(
    () => [
      {
        name: label(current),
        values: current.frames.slice(offset, offset + count).map((fr) => fr.metrics[shown]),
        color: "#4f8dff",
        area: true,
      },
      {
        name: label(other),
        values: other.frames.slice(offset, offset + count).map((fr) => fr.metrics[shown]),
        color: "#8a94a6",
        width: 1.5,
      },
    ],
    [current, other, offset, count, shown],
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

  // Selected minus comparison, in the metric's own units (percent metrics as points).
  const gap = f.metrics[shown] - of.metrics[shown];
  const size = Math.abs(gap);
  const gapText =
    size < 0.05
      ? "Same as comparison"
      : (gap > 0 ? "+" : "−") + (display === percent ? size.toFixed(1) + " pts" : display(size)) + " vs comparison";

  const who = runModelName(current);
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

  // One AI operator, watched on the map: each finished year replaces the view, newest year
  // first. Nothing is saved until every year succeeds; a failed or cancelled run stays on
  // screen, marked incomplete, until the viewer goes back.
  async function watch(cfg: typeof defaults, op: Operator) {
    if (live && !live.error) return;
    const abort = new AbortController();
    const back = live?.back ?? current;
    pair(cfg, version);
    setModal(null);
    setPlaying(false);
    setTab("models");
    setLive({ name: op.label + " · " + op.name, years: cfg.years, year: 1, back, abort });
    try {
      const result = await runModel(
        net,
        hist,
        cfg,
        op,
        abort.signal,
        (y) => setLive((l) => l && { ...l, year: y }),
        (run) => {
          const snap = { ...run, frames: [...run.frames] };
          setCurrent(snap);
          setOther(null);
          setIdx(snap.frames.length - 1);
          setStep(0);
          setPlace("");
          setPlaying(true);
        },
      );
      setLive(null);
      complete(result, cfg, "ai");
      setIdx(result.frames.length - 1);
    } catch (err) {
      setPlaying(false);
      setLive((l) => l && { ...l, error: abort.signal.aborted ? "Cancelled" : message(err) });
    }
  }
  // Leaving the page stops a running model; later state updates are ignored.
  const liveRef = React.useRef(live);
  React.useEffect(() => {
    liveRef.current = live;
  }, [live]);
  React.useEffect(() => () => liveRef.current?.abort.abort(), []);
  const leave = () => {
    if (!live) return;
    live.abort.abort();
    setLive(null);
    choose(live.back);
  };

  // After a model benchmark: replay the best-scoring run on its scenario, then show the summary page.
  function benchmarked(cfg: Run["config"], failures: Failure[], seeds: number[]) {
    for (const seed of seeds) pair({ ...cfg, seed }, version);
    const same = runs.filter(
      (x) => x.version === version && seeds.includes(x.config.seed) && sameScenario(x.config, cfg),
    );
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
        lines={f.lines.map((l) => l.line)}
        widths={widths}
        ontario={!ontario ? "hidden" : ontario.status === "open" ? "open" : "construction"}
        dots={dots}
        onStation={station}
        onOntario={() => onOpenData()}
      />
      <DemandLayer frame={f} show={showDemand} />
      <SlowZoneLayer run={current} frame={f} />
      <ProjectLayer frame={f} onProject={(id, stop) => setModal({ kind: "project", id, stop })} />
      {steps[at] && <FollowCursor step={steps[at]} who={who} camera={playing || !!live} duration={Math.min(650, dwell * 0.45)} />}
      {view3d?.under ? (
        <Underground net={net} run={current} frame={f} focus={steps[at]?.xy ?? null} onExit={() => view3d.underground(false)} />
      ) : (
        view3d?.on && (
          <Union3D
            net={net}
            frame={f}
            onProject={(id) => setModal({ kind: "project", id })}
            onRecentre={view3d.home}
            onUnderground={() => view3d.underground(true)}
            photo={view3d.photo}
            onStreetView={view3d.streetView}
          />
        )
      )}
      {live && (
        <div id="livebar" className="glass live-pill" role="status" data-state={live.error ? "stopped" : "running"}>
          <i aria-hidden />
          {live.error ? (
            <span>
              <b>{live.name}</b> stopped in year {live.year} of {live.years}: {live.error}. Partial run, not saved.
            </span>
          ) : (
            <span>
              <b>Live · {live.name}</b> · year {live.year} of {live.years} · waiting for its decision…
            </span>
          )}
          <Button size="xs" variant={live.error ? "secondary" : "ghost"} id="livestop" onClick={leave}>
            {live.error ? "Back to saved runs" : "Cancel"}
          </Button>
        </div>
      )}

      {tour && tour.run === current && (
        <StoryMode
          steps={tour.steps}
          at={tour.at}
          onStep={(k) => {
            const step = tour.steps[k];
            if (!step) return;
            setTour({ ...tour, at: k });
            const j = current.frames.findIndex((fr) => fr.year === step.year);
            if (j >= 0) jump(j);
          }}
          onClose={() => {
            setTour(null);
            const u = new URL(location.href);
            u.searchParams.delete("story");
            history.replaceState(history.state, "", u);
          }}
          onShow={(id) => {
            const from = tour.steps[tour.at].year;
            const j = current.frames.findIndex((fr) => fr.year >= from && fr.projects.some((p) => p.id === id));
            if (j < 0) return;
            jump(j);
            setModal({ kind: "project", id });
          }}
        />
      )}
      {/* Scores, Benchmark and TTC data share one quiet pill above the decision feed. */}
      <div id="benchActions" className="bench-actions">
        <div className="glass bench-group" role="group" aria-label="Results">
          <Button variant="ghost" size="sm" id="about" aria-label="Scores and methodology" onClick={() => setModal({ kind: "report" })}>
            <BarChart3 className="bench-icon" />
            <span>Scores</span>
          </Button>
          <Button variant="ghost" size="sm" id="benchmark" aria-label="Benchmark summary" onClick={() => setModal({ kind: "summary", scenario: current })}>
            <Trophy className="bench-icon" />
            <span>Benchmark</span>
          </Button>
          <Button variant="ghost" size="sm" id="network" aria-label="TTC data" onClick={() => onOpenData()}>
            <Database className="bench-icon" />
            <span>TTC data</span>
          </Button>
          {view3d && <View3DButton view={view3d} />}
        </div>
      </div>

      {/* Operator: who is running the subway, which AI run to watch, and how to start a new one. */}
      <aside id="operator" className={"glass panel-card op-panel" + (fold ? " folded" : "")} aria-label="Operator">
        <header className="op-head">
          <span className="op-logo">
            <ProviderLogo family={runFamily(current)} size={26} title="" />
          </span>
          <span className="op-who">
            <small>{current.agent === "ai" ? "AI operator" : "Non-AI policy"}</small>
            <b id="opname">{who}</b>
            <small>
              {[
                current.agent === "ai" && current.model?.effort && "effort " + current.model.effort,
                runRunner(current),
                "seed " + current.config.seed,
                live && runs.indexOf(current) < 0 ? (live.error ? "partial · not saved" : "running") : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            id="fold"
            aria-expanded={!fold}
            aria-controls="op-body"
            aria-label={fold ? "Show operator panel" : "Hide operator panel"}
            onClick={() => setFold(!fold)}
          >
            {fold ? <ChevronDown /> : <ChevronUp />}
          </Button>
        </header>
        <div id="op-body" className="op-body" hidden={fold}>
          <div className="seg-tabs" role="tablist" aria-label="Operator panel">
            {(
              [
                ["models", "Models"],
                ["run", "Run a model"],
                ["network", "Network"],
              ] as const
            ).map(([k, t]) => (
              <button
                key={k}
                type="button"
                role="tab"
                id={"tab-" + k}
                aria-selected={tab === k}
                aria-controls={"panel-" + k}
                onClick={() => {
                  setTab(k);
                  if (k === "run") setRunSeen(true);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <div role="tabpanel" id="panel-models" aria-labelledby="tab-models" className="op-scroll" hidden={tab !== "models"}>
            <ModelGallery
              catalog={catalog}
              saved={runs.filter((r) => r.agent === "ai" && ![...loaded.current.values()].includes(r))}
              current={current}
              activeFile={activeFile}
              opening={opening}
              live={live}
              onPick={pick}
              onChoose={choose}
              onRun={() => {
                setTab("run");
                setRunSeen(true);
              }}
            />
          </div>
          <div role="tabpanel" id="panel-run" aria-labelledby="tab-run" className="op-scroll" hidden={tab !== "run"}>
            {runSeen && (
              <NewRun
                net={net}
                hist={hist}
                initial={current.config}
                onComplete={complete}
                onSaved={(r, cfg) => save(r, cfg, "ai")}
                onBenchmark={benchmarked}
                onWatch={watch}
                locked={!!live && !live.error}
              />
            )}
          </div>
          <div role="tabpanel" id="panel-network" aria-labelledby="tab-network" className="op-scroll" hidden={tab !== "network"}>
          <div id="choices" className="choices-body card-body">
            <p className="op-year">
              Simulated year {f.year} · {idx + 1} of {current.frames.length}
            </p>
            {help && <Guide current={current} other={other} onClose={() => setHelp(false)} />}
            <h3>{place ? stationName(net, place) : "Network operations"}</h3>
            {f.lines
              .filter((l) => !place || net[l.line].stations[place])
              .map((l) => {
                const [word, tone] = crowd(l.pressure);
                return (
                  <div className="lineStat" key={l.line} data-tone={tone}>
                    <LineBadge n={l.line} />
                    <span>
                      <b>
                        {place
                          ? whole((net[l.line].stations[place].usage * l.riders) / l.boardings)
                          : whole(l.deliveredTrips)}
                      </b>{" "}
                      {place ? "weekday uses" : "trips/day"}
                    </span>
                    <strong title="Line demand ÷ capacity at its busiest point">
                      {percent(l.pressure)} load
                    </strong>
                    <span className="meter" aria-hidden>
                      <i style={{ width: Math.min(100, l.pressure) + "%" }} />
                    </span>
                    <small className="crowd">{word}</small>
                  </div>
                );
              })}
            {ontario && (
              <div className="ontario-status chip">
                <i />
                <span>
                  Ontario Line ·{" "}
                  {ontario.status === "open"
                    ? `open since ${ontario.opened} · Line 1 relief ${percent(ontario.relief * 100)}`
                    : "under construction · opening year unknown"}
                </span>
              </div>
            )}
            {f.observation?.demandMap?.length > 0 && (
              <button
                type="button"
                className="chip demand-chip"
                id="demandchip"
                aria-pressed={showDemand}
                onClick={() => setShowDemand(!showDemand)}
                title="2021 Census residents more than 800 m from any station: what the operator sees each year. Residents, not riders."
              >
                <i />
                {showDemand ? "Hide" : "Show"} residents without a station ·{" "}
                {whole(f.observation.demandMap.reduce((t: number, c: number[]) => t + c[2], 0))} in top{" "}
                {f.observation.demandMap.length} blocks
              </button>
            )}
            {f.metrics.slowZones > 0 && (
              <div className="chip slow-chip" id="slowchip">
                <i />
                {f.metrics.slowZones} slow zone{f.metrics.slowZones === 1 ? "" : "s"} on worn track
                {f.metrics.severeZones ? ` · ${f.metrics.severeZones} severe` : ""}
              </div>
            )}
            {events.map((l) => (
              <button
                key={l.line}
                className="shock chip"
                data-site={l.event!}
                onClick={() => {
                  station(l.event!);
                  setExpanded(true);
                }}
              >
                <TriangleAlert className="size-3.5" aria-hidden />
                Line {l.line} disruption at {stationName(net, l.event!)}
              </button>
            ))}
            <small className="muted">
              {place
                ? "Uses are simulated trips to and from this station’s platforms. Load is how full the whole line gets at its busiest point."
                : "Circle size shows simulated weekday platform use. Load is how full each line gets at its busiest point (demand ÷ capacity)."}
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
            <button
              id="log"
              className="log-toggle"
              aria-expanded={expanded}
              onClick={() => {
                setPlaying(false);
                setExpanded(!expanded);
              }}
            >
              <span className="log-main">
                <b>{label(current)}’s decisions</b>
                <small>
                  {f.log.length} requests · {rejected} rejected
                </small>
              </span>
              <span>{expanded ? "Hide −" : "More detail +"}</span>
            </button>
            {expanded && (
              <div className="records">
                <strong>Operating budget · {f.year}</strong>
                <dl className="ledger">
                  <div>
                    <dt>Available</dt>
                    <dd>{money(f.observation.funds + f.transfer)}</dd>
                  </div>
                  <div>
                    <dt>Spent</dt>
                    <dd>{money(f.metrics.spending)}</dd>
                  </div>
                  <div>
                    <dt>Carried over</dt>
                    <dd>{money(f.cash)}</dd>
                  </div>
                  <div>
                    <dt>Expired</dt>
                    <dd>{money(f.expired)}</dd>
                  </div>
                </dl>
                <strong>Capital budget</strong>
                <p>
                  {money(f.observation.capitalAvailable)} available · {money(f.transfer)} shifted to operations ·{" "}
                  {money(f.metrics.capitalSpent)} spent
                </p>
                <strong>Line condition (modeled)</strong>
                {f.lines.map((l) => (
                  <div className="line-health" key={l.line}>
                    <LineBadge n={l.line} />
                    <p>
                      {percent(l.reliability)} reliability · {whole(l.incidentMinutes)} delay min ·{" "}
                      {money(l.backlog)} repair backlog · {l.delivered} replacement trains delivered
                      {l.event
                        ? ". " + stationName(net, l.event) + " disruption adds $12M wear and 0.55 to the incident multiplier"
                        : ""}
                    </p>
                  </div>
                ))}
                {f.revenue != null && (
                  <>
                    <strong>Riders & money</strong>
                    <dl className="ledger">
                      <div>
                        <dt>Average fare</dt>
                        <dd>${f.metrics.fare.toFixed(2)}</dd>
                      </div>
                      <div>
                        <dt>Rider share</dt>
                        <dd>{percent(f.metrics.share)}</dd>
                      </div>
                      <div>
                        <dt>Fare revenue (next year)</dt>
                        <dd>{money(f.revenue)}</dd>
                      </div>
                      <div>
                        <dt>Debt · paid this year</dt>
                        <dd>
                          {money(f.debt ?? 0)} · {money(f.metrics.debtService)}
                        </dd>
                      </div>
                    </dl>
                    <strong>Track sections (simulated)</strong>
                    {f.lines.map((l) => (
                      <div className="line-health" key={"t" + l.line}>
                        <LineBadge n={l.line} />
                        <div className="track-bars">
                          {(l.track ?? []).map((t, i) => (
                            <span
                              key={i}
                              data-status={t.condition < 20 ? "severe" : t.condition < 40 ? "slow" : "ok"}
                              title={`${i} · ${t.name} · condition ${Math.round(t.condition)} · ${t.status}`}
                            >
                              <i style={{ height: Math.max(8, t.condition) + "%" }} />
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                    {f.metrics.penalty > 0 && (
                      <p>
                        Score penalty {whole(f.metrics.penalty)} trips/day:{" "}
                        {Object.entries(f.penalties ?? {})
                          .filter(([, v]) => v > 0)
                          .map(([k, v]) => k + " " + whole(v))
                          .join(" · ")}
                      </p>
                    )}
                  </>
                )}
                {f.metadata?.summary && (
                  <blockquote className="year-summary" id="yearsummary">
                    <b>{label(current)} · its public summary</b>
                    {f.metadata.summary}
                  </blockquote>
                )}
                <strong>Requests this year</strong>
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
          </div>
        </div>
      </aside>

      {/* What the operator did this year, always followed; story mode takes this place while open. */}
      {!(tour && tour.run === current) && (
        <aside id="feed" className="glass panel-card feed-panel" aria-label="What the operator did">
          <div className="seg-tabs" role="tablist" aria-label="This year">
            <button type="button" role="tab" id="tab-decisions" aria-selected={side === "decisions"} aria-controls="panel-decisions" onClick={() => setSide("decisions")}>
              Decisions · {f.log.length}
            </button>
            <button type="button" role="tab" id="tab-plan" aria-selected={side === "plan"} aria-controls="panel-plan" onClick={() => setSide("plan")}>
              Capital plan · {f.projects.length}
            </button>
          </div>
          <div className="feed-sub">
            <span>
              <i aria-hidden data-ai={current.agent === "ai" || undefined} />
              {current.agent === "ai" ? "Following " + who : who + " · non-AI"}
            </span>
            <span id="feed-step">
              {f.year} · {at + 1}/{steps.length}
            </span>
          </div>
          <div role="tabpanel" id="panel-decisions" aria-labelledby="tab-decisions" className="feed-scroll" hidden={side !== "decisions"}>
            <DecisionFeed
              steps={steps}
              at={at}
              year={f.year}
              ai={current.agent === "ai"}
              summary={f.metadata?.summary}
              onPick={(k) => {
                setPlaying(false);
                setStep(k);
              }}
              onOpen={(id) => setModal({ kind: "project", id })}
            />
          </div>
          <div role="tabpanel" id="panel-plan" aria-labelledby="tab-plan" className="feed-scroll" hidden={side !== "plan"}>
            <CapitalPlan embedded frame={f} onProject={(id) => setModal({ kind: "project", id })} />
          </div>
        </aside>
      )}

      <div id="dock" ref={dockRef} className="glass dock dock--replay">
        <div id="transport">
          <strong id="runname">
            {f.year} <small>· simulated</small>
          </strong>
          <div className="flex items-center gap-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              id="prev"
              aria-label="Previous decision"
              onClick={() => stepBy(-1)}
            >
              <SkipBack />
            </Button>
            <Button
              variant="default"
              size="icon-sm"
              id="play"
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => {
                if (playing) return setPlaying(false);
                if (idx >= last && at >= steps.length - 1) {
                  setIdx(0);
                  setStep(0);
                }
                setPlaying(true);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              id="next"
              aria-label="Next decision"
              onClick={() => stepBy(1)}
            >
              <SkipForward />
            </Button>
            <Button variant="ghost" size="sm" id="speed" aria-label={`Speed ${speed}×`} onClick={() => setSpeed(speed === 8 ? 1 : speed * 2)}>
              {speed}×
            </Button>
          </div>
          <div className="dock-selects">
            <label className="dock-field">
              <span>Show</span>
              <NativeSelect size="sm" id="measure" aria-label="Performance metric" value={shown} onChange={(e) => setMeasure(e.target.value)}>
                {[...measures]
                  .sort((a, b) => (a === "adjusted" ? -1 : b === "adjusted" ? 1 : 0))
                  .map((k) => [k, metrics[k]] as const)
                  .map(([k, [v]]) => (
                  <NativeSelectOption key={k} value={k}>
                    {v}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <label className="dock-field">
              <span>Range</span>
              <NativeSelect size="sm" id="window" aria-label="Time range" value={range} onChange={(e) => setRange(+e.target.value)}>
                <NativeSelectOption value={0}>All years</NativeSelectOption>
                {windows
                  .filter((w) => w < current.frames.length || w === range)
                  .map((w) => (
                    <NativeSelectOption key={w} value={w}>
                      {w} years
                    </NativeSelectOption>
                  ))}
              </NativeSelect>
            </label>
            <label className="dock-field">
              <span>Compare with</span>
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
            </label>
            <Button
              variant={help ? "secondary" : "ghost"}
              size="icon-sm"
              className="self-end"
              aria-label="How to read the chart and timeline"
              aria-expanded={help}
              aria-controls="guide"
              onClick={() => {
                setHelp(!help);
                setFold(false);
                setTab("network");
              }}
            >
              <Info />
            </Button>
          </div>
        </div>
        <div id="plot">
          <div id="summary">
            <b>{metric}</b>
            <strong>{display(f.metrics[shown])}</strong>
            <span>{unit}</span>
            <div className="vs">
              <i />
              {label(other)} {display(of.metrics[shown])}
            </div>
            <div className="gap" data-sign={Math.sign(gap)}>
              {gapText}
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

