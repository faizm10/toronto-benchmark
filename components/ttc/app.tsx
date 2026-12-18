"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { BookOpen, Maximize, Minus, Moon, Newspaper, Plus, Sun, TriangleAlert, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MapCanvas, type MapHandle } from "./map-canvas";
import { NetworkLayer, type Dot } from "./network-layer";
import { DataPanel } from "./data-panel";
import { StationSearch } from "./station-search";
import { Cite, Methods } from "./sources";
import { LineBadge } from "./line-badge";
import { Replay, type ReplayHandle } from "./replay/replay";
import { Explorer } from "./history/explorer";
import { fmt, LINES, stationXY, type History, type Network } from "@/lib/ttc";
import { ontarioLine } from "@/lib/engine/ontario.js";
import type { XY } from "@/lib/map-engine";
import type { CatalogEntry } from "./replay/types";

type Data = { net: Network; history: History };

// Lines and stations never change; neither does the checked-in run list.
const none: CatalogEntry[] = [];

export function App({ catalog = none }: { catalog?: CatalogEntry[] }) {
  const params = useSearchParams();
  const legacy = params.has("history");
  const [data, setData] = React.useState<Data | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    Promise.all(["network", "incidents", "demand"].map((f) => fetch("/data/" + f + ".json").then((r) => (r.ok ? r.json() : Promise.reject(r.status)))))
      .then(([net, history, census]) => setData({ net: { ...net, census }, history }))
      .catch(() => setError("Could not load the TTC data files from /data. Reload to try again."));
  }, []);
  if (error)
    return (
      <div className="grid h-dvh place-items-center p-6 text-center">
        <div className="space-y-3">
          <TriangleAlert className="mx-auto size-6 text-destructive" />
          <p>{error}</p>
          <Button onClick={() => location.reload()}>Reload</Button>
        </div>
      </div>
    );
  if (!data)
    return (
      <div className="app-shell" aria-busy="true">
        <header className="app-header">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-8 w-72" />
        </header>
        <main className="app-main">
          <section className="canvas grid place-items-center">
            <p className="muted animate-pulse">Loading GTFS geography and incident logs…</p>
          </section>
        </main>
      </div>
    );
  return <Shell data={data} legacy={legacy} catalog={catalog} />;
}

function Shell({ data: { net, history }, legacy, catalog }: { data: Data; legacy: boolean; catalog: CatalogEntry[] }) {
  const { resolvedTheme, setTheme } = useTheme();
  const theme = resolvedTheme === "light" ? "light" : "dark";
  const [sim, setSim] = React.useState(true);
  const [year, setYear] = React.useState(2026);
  const [filter, setFilter] = React.useState(0);
  const [metric, setMetric] = React.useState<"usage" | "count">("usage");
  const [selected, setSelected] = React.useState("");
  const [impact, setImpact] = React.useState(false);
  const [sources, setSources] = React.useState<null | "top" | "setup">(null);
  const [provider, setProvider] = React.useState("");
  const [benchYear, setBenchYear] = React.useState(2026);
  const map = React.useRef<MapHandle>(null);
  const replay = React.useRef<ReplayHandle>(null);
  const canvas = React.useRef<HTMLElement>(null);
  const aside = React.useRef<HTMLElement>(null);
  const lines: number[] = filter ? [filter] : [...LINES];

  const fit = React.useCallback(() => {
    const el = canvas.current;
    if (!el) return;
    const narrow = el.clientWidth < 600;
    const points: XY[] = lines.flatMap((n) => net[n].path);
    if (sim) points.push(...(replay.current?.points() ?? []));
    else points.push(...ontarioLine.stations.map((s) => s.xy as XY));
    // The replay keeps an operator column on the left, the decision feed on the right and the
    // timeline between them: fit the network to the space they leave.
    const c = el.getBoundingClientRect();
    const box = (id: string) => (sim && !narrow ? document.getElementById(id)?.getBoundingClientRect() : undefined);
    const [op, feed, dock] = [box("operator"), box("feed"), box("dock")];
    map.current?.fit(points, {
      left: op ? op.right - c.left + 16 : sim && !narrow ? Math.min(330, el.clientWidth * 0.26) : narrow ? 23 : 70,
      right: feed ? c.right - feed.left + 16 : narrow ? 24 : sim ? Math.min(260, el.clientWidth * 0.2) : 55,
      top: sim ? (narrow ? 118 : 80) : narrow ? 120 : 90,
      bottom: dock ? c.bottom - dock.top + 16 : sim ? (narrow ? 250 : 262) : narrow ? 145 : 175,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim, filter, net]);

  React.useEffect(() => {
    requestAnimationFrame(fit);
  }, [fit]);

  const home = () => {
    setSelected("");
    setImpact(false);
    requestAnimationFrame(fit);
    aside.current?.scrollTo(0, 0);
  };
  const openStation = (k: string, scenario = false) => {
    if (sim && !legacy && replay.current) return replay.current.station(k);
    if (sim) {
      setYear(legacy ? benchYear : 2026);
      setSim(false);
    }
    if (scenario) setFilter(0);
    setSelected(k);
    setImpact(scenario);
    aside.current?.scrollTo(0, 0);
    const xy = stationXY(net, k);
    if (xy && !scenario) requestAnimationFrame(() => map.current?.focus(xy));
    if (scenario) requestAnimationFrame(fit);
    if (matchMedia("(max-width:800px)").matches)
      requestAnimationFrame(() => aside.current?.scrollIntoView({ block: "start" }));
  };
  const toData = (k?: string) => {
    setYear(legacy ? benchYear : 2026);
    setSim(false);
    setFilter(0);
    setImpact(false);
    setSelected(k ?? "");
    if (k) {
      const xy = stationXY(net, k);
      if (xy) requestAnimationFrame(() => map.current?.focus(xy));
    }
  };

  const size = (v: number | null | undefined) =>
    6 + Math.sqrt((v || 0) / (metric === "usage" ? 183091 : 1200)) * ((canvas.current?.clientWidth ?? 1000) < 600 ? 14 : 19);
  const ride = <Cite id="ride" title="TTC Ridership" date="Sep 2024 – Nov 2025" />;
  const log = <Cite id="log" title="TTC Delay Data" date={"Jan – Oct " + year} />;
  const dataDots: Dot[] = React.useMemo(() => {
    if (sim) return [];
    const grouped: Record<string, { n: number; v: number | null | undefined }[]> = {};
    for (const n of lines)
      for (const k of Object.keys(net[n].stations))
        (grouped[k] ??= []).push({
          n,
          v: metric === "usage" ? net[n].stations[k].usage : history[year][n].stations[k]?.count,
        });
    return Object.entries(grouped).map(([k, list]) => {
      const { n, v } = list.reduce((a, b) => ((a.v || 0) >= (b.v || 0) ? a : b));
      const s = net[n].stations[k];
      return {
        k,
        n,
        xy: s.xy,
        name: s.name,
        size: size(v),
        missing: v == null,
        chosen: selected === k,
        tip: (
          <>
            <strong>{s.name}</strong>
            {list.map((t) => (
              <div key={t.n}>
                <LineBadge n={t.n} /> {t.v == null ? "No match" : fmt(t.v) + (metric === "usage" ? " weekday uses" : " incidents")}
              </div>
            ))}
            {metric === "usage" ? ride : log}
          </>
        ),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim, filter, metric, year, selected, net, history]);

  return (
    <div className={"app-shell" + (sim ? " sim" : " data")}>
      <header className="app-header">
        <div className="brand">
          {/* Line bullets for Lines 1, 2 and 4, as on /research. */}
          <span className="brand-lines" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span className="brand-name">
            TTC Subway Benchmark
            {legacy && <small>Historical review challenge</small>}
          </span>
        </div>
        {/* The three views are one segmented switch; Sources and Research are plain links. */}
        <nav className="app-nav" aria-label="Views">
          <Button variant="ghost" size="sm" id="explore" aria-pressed={sim} onClick={() => (setSim(true), setSelected(""), setImpact(false))}>
            {legacy ? "Challenge" : "Replay"}
          </Button>
          <Button variant="ghost" size="sm" id="overview" aria-pressed={!sim && !impact} onClick={() => (toData(), home())}>
            Network
          </Button>
          <Button variant="ghost" size="sm" id="impact" aria-pressed={!sim && impact} onClick={() => (setSim(false), openStationAfterSwitch())}>
            Ontario Line
          </Button>
        </nav>
        <div className="header-tools">
          <Button variant="ghost" size="sm" id="sources" className="header-link" aria-label="Sources" onClick={() => setSources("top")}>
            <BookOpen className="header-link-icon" />
            <span>Sources</span>
          </Button>
          <Button variant="ghost" size="sm" id="research" className="header-link" asChild>
            <a href="/" aria-label="Research">
              <Newspaper className="header-link-icon" />
              <span>Research</span>
            </a>
          </Button>
          <StationSearch net={net} onPick={(k) => openStation(k)} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Toggle theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
                {theme === "dark" ? <Sun /> : <Moon />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{theme === "dark" ? "Light" : "Dark"} theme</TooltipContent>
          </Tooltip>
        </div>
      </header>
      <main className="app-main">
        <section id="canvas" ref={canvas} className="canvas" aria-label="Toronto subway map">
          <MapCanvas ref={map} theme={theme} onProvider={setProvider} onReady={fit}>
            <div className={sim ? "contents" : "hidden"}>
              {legacy ? (
                <Explorer
                  net={net}
                  data={history}
                  onStation={(k) => openStation(k)}
                  onSources={() => setSources("top")}
                  onOpenData={() => toData()}
                  onYear={setBenchYear}
                  visible={sim}
                />
              ) : (
                <Replay
                  ref={replay}
                  net={net}
                  hist={history}
                  catalog={catalog}
                  onOpenData={toData}
                  onSources={() => setSources("top")}
                  focus={(xy) => map.current?.focus(xy)}
                  fit={fit}
                  active={sim}
                />
              )}
            </div>
            {!sim && (
              <>
                <NetworkLayer
                  net={net}
                  lines={lines}
                  ontario="construction"
                  dots={dataDots}
                  onStation={(k) => openStation(k)}
                  onOntario={() => openStation("BLOORYONGE", true)}
                />
                <div id="tools" className="map-tools">
                  <div className="glass seg" id="lines" role="group" aria-label="Lines">
                    {[0, ...LINES].map((l) => (
                      <button key={l} data-l={l} aria-pressed={filter === l} onClick={() => (setFilter(l), home())}>
                        {l ? (
                          <>
                            <LineBadge n={l} />
                            Line {l}
                          </>
                        ) : (
                          "All lines"
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="glass seg" id="metric" role="group" aria-label="Station measure">
                    <button data-m="usage" aria-pressed={metric === "usage"} onClick={() => (setMetric("usage"), impact && home())}>
                      <Users className="size-3.5" />
                      Station usage
                    </button>
                    <button data-m="count" aria-pressed={metric === "count"} onClick={() => (setMetric("count"), impact && home())}>
                      <TriangleAlert className="size-3.5" />
                      Incidents
                    </button>
                  </div>
                </div>
                <div className="glass legend" id="legend">
                  <strong>{metric === "usage" ? "Weekday platform usage" : "Logged incidents"}</strong>
                  <div className="key">
                    {(metric === "usage" ? [10000, 50000, 150000] : [50, 400, 1000]).map((v) => (
                      <span key={v}>
                        <i style={{ width: size(v), height: size(v) }} />
                        {v >= 1000 ? v / 1000 + "k" : v}
                      </span>
                    ))}
                  </div>
                  <div className="ol-key">
                    <i /> Ontario Line · under construction, approximate
                  </div>
                  {metric === "usage" ? ride : log}
                </div>
              </>
            )}
          </MapCanvas>
          <div id="zoom" className="zoom">
            <div className="glass zoom-pair">
              <Button variant="ghost" size="icon-sm" aria-label="Zoom in" id="plus" onClick={() => map.current?.zoom(1)}>
                <Plus />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Zoom out" id="minus" onClick={() => map.current?.zoom(-1)}>
                <Minus />
              </Button>
            </div>
            <Button variant="ghost" size="icon-sm" className="glass" id="fit" aria-label="Fit routes" title="Fit routes" onClick={fit}>
              <Maximize />
            </Button>
          </div>
          <button id="provider" className="provider" onClick={() => setSources("setup")}>
            {provider}
          </button>
        </section>
        {!sim && (
          <aside ref={aside} className="data-aside">
            <div id="panel">
              <DataPanel
                net={net}
                history={history}
                year={year}
                setYear={setYear}
                selected={selected}
                impact={impact}
                lines={lines}
                onStation={openStation}
                onHome={home}
              />
            </div>
          </aside>
        )}
      </main>
      <Dialog open={!!sources} onOpenChange={(o) => !o && setSources(null)}>
        <DialogContent className="task-dialog sm:max-w-2xl" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Sources & methodology</DialogTitle>
          </DialogHeader>
          <article
            ref={(el) => {
              if (el && sources === "setup") requestAnimationFrame(() => el.querySelector("#setup")?.scrollIntoView());
            }}
          >
            <Methods
              year={year}
              data={history[year]}
              setup={provider === "Mapbox" ? "Mapbox active" : "Fallback active"}
            />
          </article>
        </DialogContent>
      </Dialog>
    </div>
  );

  function openStationAfterSwitch() {
    if (sim) setYear(legacy ? benchYear : 2026);
    setFilter(0);
    setSelected("BLOORYONGE");
    setImpact(true);
    requestAnimationFrame(fit);
  }
}
