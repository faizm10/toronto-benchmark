"use client";

import * as React from "react";
import { BarChart3, Database, Info, ListTree, Minus, MousePointer2, Pause, Play, Plus, SkipBack, SkipForward, TriangleAlert, Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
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
import { FollowCard, FollowCursor, followSteps, requestTitle } from "./follow";
import { modelName } from "@/lib/research/stories.js";
import { BenchmarkSummary } from "./benchmark";
import { DecisionTable } from "./decision-log";
import { available, explain, label, loadRuns, match, metrics, pickerGroups, sameScenario, span, storageKey } from "./runs";
import { SlowZoneLayer } from "./track";
import { DemandLayer } from "./demand";
import { StoryMode, storySteps, type StoryStep } from "./story-mode";
import { ProviderLogo, type Family } from "@/components/research/provider-logo";
import type { LogEntry, Run } from "./types";

// Provider family for the small logo beside the operator picker (non-AI policies get a signal).
const families: Record<string, Family> = { anthropic: "anthropic", "claude-code": "anthropic", openai: "openai", codex: "openai", google: "google", xai: "xai" };
const family = (r: Run): Family => (r.agent !== "ai" ? "policy" : (families[r.model?.provider ?? ""] ?? "local"));

// Per-viewer convenience: whether Follow mode was left on. Not part of any run or export.
const followKey = "ttc-follow-mode";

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
  const [showDemand, setShowDemand] = React.useState(false);
  const [fold, setFold] = React.useState(() => innerWidth <= 800);
  const [modal, setModal] = React.useState<Modal>(null);
  const [log, setLog] = React.useState(false);
  const [help, setHelp] = React.useState(false);
  const [storageFull, setStorageFull] = React.useState(false);
  const choices = React.useRef<HTMLDivElement>(null);
  // Follow mode: a cursor walks through each year's requests in submitted order. Remembered
  // per browser; storage can be blocked, so it falls back to off.
  const [follow, setFollowState] = React.useState(() => {
    try {
      return localStorage.getItem(followKey) === "1";
    } catch {
      return false;
    }
  });
  const setFollow = (on: boolean) => {
    setFollowState(on);
    try {
      localStorage.setItem(followKey, on ? "1" : "0");
    } catch {}
  };
  const followRef = React.useRef(follow);
  React.useEffect(() => {
    followRef.current = follow;
  }, [follow]);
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
    if (!playing || !follow) return;
    const t = setTimeout(() => {
      if (at < steps.length - 1) return setStep(at + 1);
      if (idx >= last) return setPlaying(false);
      setIdx(idx + 1);
      setStep(0);
    }, dwell);
    return () => clearTimeout(t);
  }, [playing, follow, at, steps.length, idx, last, dwell]);

  // Manual map moves and Escape pause following, so the camera never fights the user.
  React.useEffect(() => {
    if (!playing || !follow) return;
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
  }, [playing, follow]);

  React.useEffect(() => {
    if (!playing || follow) return;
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
  }, [playing, speed, last, follow]);

  const jump = (i: number) => {
    setPlaying(false);
    setIdx(Math.max(0, Math.min(last, i)));
    setStep(0);
  };
  // Follow mode: one request back or forward, crossing into the neighbouring year.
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
  React.useEffect(() => {
    const q = new URLSearchParams(location.search);
    const key = q.get("run") ?? q.get("operator");
    if (!key || !/^[a-z0-9-]+$/.test(key)) return;
    let live = true;
    (async () => {
      let r: Run | undefined;
      if (key in policies) {
        const cfg = { ...defaults, seed: Number(q.get("seed") ?? defaults.seed) };
        pair(cfg, version);
        r = runs.find((x) => x.agent === key && x.version === version && JSON.stringify(x.config) === JSON.stringify(cfg));
      } else {
        const res = await fetch(`/replays/${key}.json`);
        if (!res.ok) throw new Error(String(res.status));
        const run = (await res.json()).current as Run;
        if (!versions.includes(run.version)) throw new Error(run.version);
        r = runs.find((x) => x.agent === "ai" && x.version === run.version && x.created === run.created && label(x) === label(run));
        if (!r) {
          pair(run.config, run.version);
          runs.push(run);
          r = run;
        }
      }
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

  const who = current.agent === "ai" ? modelName(current, policies).split(" · ")[0] : label(current);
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
          if (followRef.current) setPlaying(true);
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
      {follow && steps[at] && <FollowCursor step={steps[at]} who={who} camera={playing || !!live} duration={Math.min(650, dwell * 0.45)} />}
      {follow && steps[at] && !(tour && tour.run === current) && (
        <FollowCard
          step={steps[at]}
          at={at}
          total={steps.length}
          year={f.year}
          who={who}
          ai={current.agent === "ai"}
          summary={f.metadata?.summary}
          onPrev={() => stepBy(-1)}
          onNext={() => stepBy(1)}
          onOpen={steps[at].project ? () => setModal({ kind: "project", id: steps[at].project! }) : undefined}
          onClose={() => {
            setFollow(false);
            setPlaying(false);
          }}
        />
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
      <div id="benchbar" className="glass bench-bar">
        <span className="bench-logo">
          <ProviderLogo family={family(current)} size={22} title="" />
        </span>
        <NativeSelect
          id="run"
          aria-label="Operator to watch"
          value={runs.indexOf(current)}
          onChange={(e) => choose(runs[+e.target.value])}
          className="min-w-0 flex-1"
          disabled={!!live}
        >
          {runs.indexOf(current) < 0 && (
            <NativeSelectOption value={-1}>
              {label(current)} · {live && !live.error ? "running" : "incomplete"}
            </NativeSelectOption>
          )}
          {pickerGroups(runs).map((g) => (
            <NativeSelectOptGroup key={g.key} label={g.label}>
              {g.options.map((o) => (
                <NativeSelectOption key={o.i} value={o.i}>
                  {o.text}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          ))}
        </NativeSelect>
        <Button
          variant={help ? "secondary" : "ghost"}
          size="icon-sm"
          id="help"
          aria-label="How to read this"
          aria-expanded={help}
          aria-controls="guide"
          onClick={() => {
            setHelp(!help);
            setFold(false);
          }}
        >
          <Info />
        </Button>
      </div>
      {/* Three quiet reading buttons in one group, then the single primary action. Text on
          wide screens, icons on phones (ttc.css). */}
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
        </div>
        <Button size="sm" id="newrun" aria-label="New run" disabled={!!live && !live.error} onClick={() => setModal({ kind: "setup" })}>
          <Plus />
          <span>New run</span>
        </Button>
      </div>

      <div id="choices" ref={choices} className={"glass panel-card choices" + (fold ? " compact" : "")}>
        <button id="fold" className="card-head" onClick={() => setFold(!fold)} aria-expanded={!fold}>
          <span>
            Simulated year {f.year} · {idx + 1} of {current.frames.length}
          </span>
          {fold ? <Plus className="size-3.5" /> : <Minus className="size-3.5" />}
        </button>
        {!fold && (
          <div className="card-body">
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
        )}
      </div>

      <CapitalPlan frame={f} onProject={(id) => setModal({ kind: "project", id })} />

      <div id="dock" className="glass dock">
        <div id="transport">
          <strong id="runname">
            {f.year} <small>· simulated</small>
          </strong>
          <div className="flex items-center gap-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              id="prev"
              aria-label={follow ? "Previous decision" : "Previous year"}
              onClick={() => (follow ? stepBy(-1) : jump(idx - 1))}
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
                if (idx >= last && (!follow || at >= steps.length - 1)) {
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
              aria-label={follow ? "Next decision" : "Next year"}
              onClick={() => (follow ? stepBy(1) : jump(idx + 1))}
            >
              <SkipForward />
            </Button>
            <Button variant="ghost" size="sm" id="speed" onClick={() => setSpeed(speed === 4 ? 1 : speed * 2)}>
              {speed}×
            </Button>
            <Button
              variant={follow ? "secondary" : "ghost"}
              size="sm"
              id="follow"
              aria-label="Follow the operator"
              aria-pressed={follow}
              title="Follow the operator: a cursor steps through each year's recorded requests"
              onClick={() => {
                const on = !follow;
                setFollow(on);
                setStep(0);
                if (on && tour) setTour(null);
                // Phones: the year panel covers the map, so fold it to show the cursor.
                if (on && matchMedia("(max-width:800px)").matches) setFold(true);
              }}
            >
              <MousePointer2 />
              <span className="follow-label">Follow</span>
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
                <NativeSelectOption value={30}>All years</NativeSelectOption>
                <NativeSelectOption value={10}>10 years</NativeSelectOption>
                <NativeSelectOption value={5}>5 years</NativeSelectOption>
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
                onWatch={watch}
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

