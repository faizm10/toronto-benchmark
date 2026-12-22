"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { BookOpen, Crosshair, Maximize, Minus, Moon, Newspaper, Plus, Sun, TriangleAlert, Users } from "lucide-react";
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
import { View3DButton, type View3DControl } from "./view-3d";
import { StreetView } from "./street-view";
import { fmt, LINES, stationName, stationXY, type History, type Network } from "@/lib/ttc";
import { ontarioLine } from "@/lib/engine/ontario.js";
import type { XY } from "@/lib/map-engine";
import type { CatalogEntry } from "./replay/types";

type Data = { net: Network; history: History };

// Lines and stations never change; neither does the checked-in run list.
const none: CatalogEntry[] = [];
// The 3D view opens on Union Station (GTFS Line 1 stop UNION).
const HOME_3D = "UNION";
// Optional public Google Maps key (checked in next.config.ts) for photorealistic 3D and Street View.
const mapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || "";
type Photo = { on: boolean; busy: boolean; error?: string; credits: string[] };
const photoOff: Photo = { on: false, busy: false, credits: [] };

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
  // 3D is requested by ?view=3d or the toggle, and shown only on a WebGL basemap.
  const params = useSearchParams();
  const [three, setThree] = React.useState(() => ["3d", "underground"].includes(params.get("view") ?? ""));
  const [can3d, setCan3d] = React.useState(false);
  const on3d = three && can3d;
  // The schematic Underground scene (?view=underground) is entered from the 3D view and
  // returns to it, so it rides on the same WebGL check.
  const [under, setUnder] = React.useState(() => params.get("view") === "underground");
  const onUnder = on3d && under;
  const map = React.useRef<MapHandle>(null);
  const replay = React.useRef<ReplayHandle>(null);
  const canvas = React.useRef<HTMLElement>(null);
  const aside = React.useRef<HTMLElement>(null);
  const lines: number[] = filter ? [filter] : [...LINES];

  // Fits the network to the space the panels leave. In 3D, "fit" is the tilted Union close-up,
  // centred in that same space.
  const fit = React.useCallback(() => {
    const el = canvas.current;
    if (!el) return;
    const narrow = el.clientWidth < 600;
    // The replay keeps an operator column on the left, the decision feed on the right and the
    // timeline between them.
    const c = el.getBoundingClientRect();
    const box = (id: string) => (sim && !narrow ? document.getElementById(id)?.getBoundingClientRect() : undefined);
    const [op, feed, dock] = [box("operator"), box("feed"), box("dock")];
    const pad = {
      left: op ? op.right - c.left + 16 : sim && !narrow ? Math.min(330, el.clientWidth * 0.26) : narrow ? 23 : 70,
      right: feed ? c.right - feed.left + 16 : narrow ? 24 : sim ? Math.min(260, el.clientWidth * 0.2) : 55,
      top: sim ? (narrow ? 118 : 80) : narrow ? 120 : 90,
      bottom: dock ? c.bottom - dock.top + 16 : sim ? (narrow ? 250 : 262) : narrow ? 145 : 175,
    };
    const view = map.current?.proj?.view3d;
    const home = stationXY(net, HOME_3D);
    if (on3d && view?.on && home) {
      view.home(home, [(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2]);
      return;
    }
    const points: XY[] = lines.flatMap((n) => net[n].path);
    if (sim) points.push(...(replay.current?.points() ?? []));
    else points.push(...ontarioLine.stations.map((s) => s.xy as XY));
    map.current?.fit(points, pad);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim, filter, net, on3d]);

  // Switch the camera mode first, then frame the view for it (effects run in this order).
  React.useEffect(() => {
    map.current?.proj?.view3d?.set(on3d);
  }, [on3d]);
  React.useEffect(() => {
    requestAnimationFrame(fit);
  }, [fit]);

  // The provider is known once the basemap is ready; a later fallback calls this again.
  const ready = () => {
    fit();
    requestAnimationFrame(() => setCan3d(!!map.current?.proj?.view3d));
  };
  // Photorealistic Google 3D Tiles, inside the 3D view only. Closing the 3D view turns it off
  // in the map engine too.
  const [photo, setPhoto] = React.useState<Photo>(photoOff);
  const [street, setStreet] = React.useState(false);
  const photoOn = on3d && photo.on;
  const togglePhoto = async () => {
    const p = map.current?.proj?.view3d?.photoreal;
    const at = stationXY(net, HOME_3D);
    if (!p || !at) return;
    if (photo.on) {
      await p.set(false);
      return setPhoto(photoOff);
    }
    setPhoto({ on: true, busy: true, credits: [] });
    try {
      await p.set(true, {
        at,
        // Busy until the first tiles arrive with their credits.
        onCredits: (credits) => setPhoto((s) => (s.on ? { ...s, busy: false, credits } : s)),
        onError: (error) => {
          void p.set(false);
          setPhoto({ ...photoOff, error });
        },
      });
    } catch (e) {
      setPhoto({ ...photoOff, error: "Photorealistic 3D needs WebGL2 and could not start: " + (e instanceof Error ? e.message : String(e)) });
    }
  };

  // `history` in this component is the incident data.
  const setView = (view: string | null) => {
    const u = new URL(location.href);
    if (view) u.searchParams.set("view", view);
    else u.searchParams.delete("view");
    window.history.replaceState(window.history.state, "", u);
  };
  const toggle3d = () => {
    const next = !on3d;
    if (!next) {
      setPhoto(photoOff);
      setUnder(false);
    }
    setThree(next);
    setView(next ? "3d" : null);
  };
  // Underground covers the map, so Google tiles (if on) stop rather than render unseen.
  const underground = (on: boolean) => {
    if (on && photo.on) {
      void map.current?.proj?.view3d?.photoreal?.set(false);
      setPhoto(photoOff);
    }
    setUnder(on);
    setView(on ? "underground" : "3d");
    if (!on) requestAnimationFrame(fit);
  };
  // The map engine offers photorealistic mode on every WebGL map when the key is set.
  const google = on3d && !!mapsKey;
  const view3d: View3DControl = {
    on: on3d,
    can: can3d,
    toggle: toggle3d,
    home: fit,
    under: onUnder,
    underground,
    ...(google ? { photo: { on: photoOn, busy: photoOn && photo.busy, error: photo.error, toggle: togglePhoto }, streetView: () => setStreet(true) } : {}),
  };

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
        <section id="canvas" ref={canvas} className="canvas" aria-label="Toronto subway map" data-photoreal={photoOn || undefined} data-under={(sim && !legacy && onUnder) || undefined}>
          <MapCanvas ref={map} theme={theme} onProvider={setProvider} onReady={ready}>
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
                  view3d={view3d}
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
            {/* In 3D this is the reset-view control: back to the tilted Union close-up. */}
            <Button
              variant="ghost"
              size="icon-sm"
              className="glass"
              id="fit"
              aria-label={on3d ? "Recentre on Union Station" : "Fit routes"}
              title={on3d ? "Recentre on Union Station" : "Fit routes"}
              onClick={fit}
            >
              {on3d ? <Crosshair /> : <Maximize />}
            </Button>
            {/* The replay has its own 3D button in the results pill. */}
            {(!sim || legacy) && <View3DButton view={view3d} id="view3d-data" className="glass view3d-zoom" />}
          </div>
          <button id="provider" className="provider" onClick={() => setSources("setup")}>
            {provider}
          </button>
          {/* Google's attribution for the 3D tiles in view: its own strip, never under a panel. */}
          {photoOn && (
            <div id="google-credits" className="google-credits" role="note" aria-label="Google Maps attribution">
              <b>Google Maps</b>
              {photo.credits.length > 0 && <span>{photo.credits.join(" · ")}</span>}
            </div>
          )}
        </section>
        {mapsKey && stationXY(net, HOME_3D) && (
          <StreetView open={street} onOpenChange={setStreet} at={stationXY(net, HOME_3D)!} name={stationName(net, HOME_3D) + " Station"} mapsKey={mapsKey} />
        )}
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
