"use client";

import * as React from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpFromLine, Footprints, Orbit, TrainFront } from "lucide-react";
import { Button } from "@/components/ui/button";
import { economy } from "@/lib/engine/simulator.js";
import { ontarioLine } from "@/lib/engine/ontario.js";
import { headway } from "@/lib/underground.js";
import type { XY } from "@/lib/map-engine";
import type { Network } from "@/lib/ttc";
import { reducedMotion } from "../replay/follow";
import { palette } from "../replay/projects";
import type { Frame, Run } from "../replay/types";
import type { Mode, Quality, Status, UGData, Underground as Scene } from "./scene";

// Line colours as in app/ttc.css (--line-1, --line-2, --line-4).
const COLOURS: Record<number, string> = { 1: "#f5b800", 2: "#00a05a", 4: "#a2267e" };
const HOME = "UNION";

// The replay year as scene data: GTFS geometry and trips, plus the simulated state.
function sceneData(net: Network, run: Run, f: Frame): UGData {
  const geography = f.observation?.geography as [string, number, number][][] | undefined;
  return {
    origin: net[1].stations[HOME].xy,
    home: HOME,
    lines: f.lines.map((l, j) => {
      const stations = net[l.line].stations;
      const order = geography?.[j] ?? Object.entries(stations).map(([k, s]) => [k, s.xy[0], s.xy[1]] as [string, number, number]);
      return {
        line: l.line,
        colour: COLOURS[l.line] ?? "#8a94a6",
        path: net[l.line].path,
        // Simulated weekday platform uses this year (GTFS-era usage scaled by the line's riders).
        stops: order.map(([k, x, y]) => ({ key: k, name: stations[k]?.name ?? k, xy: [x, y] as XY, uses: ((stations[k]?.usage ?? 0) * l.riders) / Math.max(1, l.boardings) })),
        trips: net[l.line].trips,
        service: l.service,
        track: l.track,
        sections: run.initial?.lines?.[j]?.sections,
        event: l.event,
        depth: l.line === 4 ? 20 : 15,
      };
    }),
    projects: f.projects
      .filter((p) => !["cancelled", "removed", "rejected"].includes(p.stage))
      .map((p) => ({ id: p.id, name: p.name, stage: p.stage, colour: palette[p.stage]?.[0] ?? "#8b5cf6", path: p.path.map((t) => t.xy as XY) })),
    ontario: f.observation?.ontario
      ? { path: ontarioLine.stations.map((s) => s.xy as XY), open: f.observation.ontario.status === "open" }
      : null,
    thresholds: { slow: economy.slow, severe: economy.severe },
  };
}

// High unless the device looks modest (phones, ≤4 cores or ≤4 GB); the choice is remembered here.
const QUALITY_KEY = "ttc-underground-quality";
function initialQuality(): Quality {
  try {
    const saved = localStorage.getItem(QUALITY_KEY);
    if (saved === "high" || saved === "low") return saved;
  } catch {}
  const nav = navigator as Navigator & { deviceMemory?: number };
  const modest = matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  return modest ? "low" : "high";
}

const pad = [
  ["forward", ArrowUp, "Walk forward"],
  ["left", ArrowLeft, "Step left"],
  ["back", ArrowDown, "Walk back"],
  ["right", ArrowRight, "Step right"],
] as const;

export function Underground({ net, run, frame, focus, onExit }: { net: Network; run: Run; frame: Frame; focus: XY | null; onExit: () => void }) {
  const host = React.useRef<HTMLDivElement>(null);
  const scene = React.useRef<Scene | null>(null);
  const [mode, setMode] = React.useState<Mode>("walk");
  const [dir, setDir] = React.useState<1 | -1>(-1);
  const [status, setStatus] = React.useState<Status>({ mode: "walk" });
  const [error, setError] = React.useState("");
  const [ready, setReady] = React.useState(false);
  const [quality, setQuality] = React.useState<Quality>(initialQuality);
  // The station Walk stands at and Ride leaves from: "line:KEY".
  const [place, setPlace] = React.useState("1:" + HOME);
  const data = React.useMemo(() => sceneData(net, run, frame), [net, run, frame]);
  const latest = React.useRef({ data, focus, quality });
  React.useEffect(() => {
    latest.current = { data, focus, quality };
  });

  // three.js loads only when the scene opens.
  React.useEffect(() => {
    let alive = true;
    // three.js, post-processing, textures and the font load only when the scene opens.
    import("./scene")
      .then(async ({ createUnderground }) => {
        if (!alive || !host.current) return;
        const s = await createUnderground(host.current, {
          onStatus: (st) => alive && setStatus(st),
          reduced: reducedMotion(),
          quality: latest.current.quality,
        });
        if (!alive) return s.dispose();
        scene.current = s;
        s.setData(latest.current.data);
        s.setFocus(latest.current.focus);
        s.setMode("walk");
        setReady(true);
      })
      .catch((e) => alive && setError("The underground view needs WebGL and could not start: " + (e instanceof Error ? e.message : String(e))));
    return () => {
      alive = false;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  React.useEffect(() => scene.current?.setData(data), [data]);
  React.useEffect(() => scene.current?.setFocus(focus), [focus]);

  const choosePlace = (v: string) => {
    setPlace(v);
    const [line, key] = v.split(":");
    scene.current?.setPlace(Number(line), key);
  };
  const chooseQuality = (q: Quality) => {
    setQuality(q);
    scene.current?.setQuality(q);
    try {
      localStorage.setItem(QUALITY_KEY, q);
    } catch {}
  };
  const choose = (m: Mode) => {
    setMode(m);
    scene.current?.setMode(m);
  };
  // Esc leaves walking (to the overview), never the scene.
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && mode === "walk" && choose("overview");
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const hint =
    mode === "walk"
      ? `${status.at ?? "Union"} · Line ${status.line ?? 1} platform. Drag to look around; WASD or the arrows to walk along the platform. Ride to travel.`
      : mode === "ride"
        ? status.terminal
          ? `End of the line at ${status.towards}.`
          : `Line ${status.line ?? 1} towards ${status.towards ?? "…"} · ${status.at ? "at " + status.at : "next " + (status.next ?? "…")}`
        : "Drag to orbit, scroll or pinch to zoom. The blue grid is street level; tunnels run below it.";

  return (
    <div id="underground" className="underground" data-mode={mode}>
      <div ref={host} className="underground-scene" />
      {!ready && !error && <p className="underground-status">Going underground…</p>}
      {error && (
        <p className="underground-status" role="alert">
          {error}
        </p>
      )}
      <section id="ug-card" className="glass panel-card ug-card" aria-label="Underground view">
        <header className="ug-head">
          <span>
            <b>Underground · schematic</b>
            <small>{frame.year} · simulated trains</small>
          </span>
          <Button size="xs" variant="secondary" id="ug-back" onClick={onExit}>
            <ArrowUpFromLine />
            Back to street
          </Button>
        </header>
        <div className="seg-tabs" role="group" aria-label="Camera">
          {(
            [
              ["walk", Footprints, "Walk"],
              ["ride", TrainFront, "Ride"],
              ["overview", Orbit, "Overview"],
            ] as const
          ).map(([m, Icon, text]) => (
            <button key={m} type="button" id={"ug-" + m} aria-pressed={mode === m} onClick={() => choose(m)}>
              <Icon className="size-3.5" aria-hidden />
              {text}
            </button>
          ))}
        </div>
        {mode !== "overview" && (
          <label className="ug-place">
            <span>Station</span>
            <select id="ug-station" value={place} onChange={(e) => choosePlace(e.target.value)}>
              {data.lines.map((l) => (
                <optgroup key={l.line} label={"Line " + l.line}>
                  {l.stops.map((st) => (
                    <option key={st.key} value={l.line + ":" + st.key}>
                      {st.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <p id="ug-status" className="ug-status" aria-live="polite">
          {hint}
        </p>
        {mode === "ride" && (
          <Button
            size="xs"
            variant="secondary"
            id="ug-direction"
            className="self-start"
            onClick={() => {
              const next = dir === 1 ? -1 : 1;
              setDir(next);
              scene.current?.setRide(next);
            }}
          >
            Ride the other way
          </Button>
        )}
        {mode === "walk" && (
          <div className="ug-pad" role="group" aria-label="Walk">
            {pad.map(([k, Icon, text]) => (
              <button
                key={k}
                type="button"
                data-k={k}
                aria-label={text}
                onPointerDown={() => scene.current?.move(k, true)}
                onPointerUp={() => scene.current?.move(k, false)}
                onPointerLeave={() => scene.current?.move(k, false)}
                onPointerCancel={() => scene.current?.move(k, false)}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        )}
        <div className="ug-quality" role="group" aria-label="Quality">
          <span>Quality</span>
          {(["high", "low"] as const).map((q) => (
            <button key={q} type="button" id={"ug-quality-" + q} aria-pressed={quality === q} onClick={() => chooseQuality(q)}>
              {q === "high" ? "High" : "Low"}
            </button>
          ))}
        </div>
        <details className="ug-legend">
          <summary>Legend · train frequency</summary>
          <ul>
            {data.lines.map((l) => (
              <li key={l.line}>
                <i style={{ background: l.colour }} /> Line {l.line} · a train every {(headway(l.trips, l.service) / 60).toFixed(1)} min each way
              </li>
            ))}
            <li>
              <i className="slow" /> Slow zone · <i className="severe" /> severe
            </li>
            <li>
              <i className="wire" /> Proposed or building · conceptual
            </li>
            <li>
              <i className="people" /> People on platforms: estimated from this year&apos;s simulated riders, not counts
            </li>
          </ul>
        </details>
        <p id="ug-note" className="muted ug-note">
          Schematic: tunnels follow GTFS routes at an assumed depth; platforms are simplified; parts of Lines 1 and 2
          actually run above ground. Trains are simulated from GTFS trips and this year&apos;s service level, not live.
        </p>
      </section>
    </div>
  );
}
