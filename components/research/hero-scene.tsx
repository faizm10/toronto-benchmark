"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { HeroMap } from "./visuals";
import { ProviderLogo, type Family } from "./provider-logo";

type LngLat = [number, number];
export type HeroCallout = { line: number; model: string; family: Family; status: string; year: number; effect: string };
export type HeroData = { lines: LngLat[][]; stations: LngLat[][]; lineIds: number[]; callouts: HeroCallout[] };

// Line colours for the 3D scene (MapLibre paints need literal colours, not CSS variables).
const COLOUR: Record<number, string> = { 1: "#ffc524", 2: "#00a05a", 4: "#b0368f" };
const STYLE = "https://tiles.openfreemap.org/styles/dark";

function webgl() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

// Cumulative distances along a line, for moving a chip at constant speed.
function measure(coords: LngLat[]) {
  const k = Math.cos((43.7 * Math.PI) / 180);
  const d = [0];
  for (let i = 1; i < coords.length; i++)
    d.push(d[i - 1] + Math.hypot((coords[i][0] - coords[i - 1][0]) * k, coords[i][1] - coords[i - 1][1]));
  return d;
}
function along(coords: LngLat[], dist: number[], t: number): LngLat {
  const target = t * dist[dist.length - 1];
  let i = 1;
  while (i < dist.length - 1 && dist[i] < target) i++;
  const f = (target - dist[i - 1]) / (dist[i] - dist[i - 1] || 1);
  return [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * f, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * f];
}

// A decision posted on the line like a TTC paper transfer: a line-coloured stub with the line
// and year, a perforated tear edge, then who did what. A stem and ringed dot point at the exact
// spot on the track the tag is riding.
function Tag({ c }: { c: HeroCallout }) {
  return (
    <div className="rs-tag" data-line={c.line} title={`${c.year}: ${c.effect}`} style={{ "--tag": COLOUR[c.line] ?? "#fffdf7" } as React.CSSProperties}>
      <div className="rs-tag-ticket">
        <span className="rs-tag-stub">
          <small>Line {c.line}</small>
          <b>{c.year}</b>
        </span>
        <span className="rs-tag-body">
          <span className="rs-tag-who">
            <ProviderLogo family={c.family} size={16} title="" />
            {c.model}
          </span>
          <span className="rs-tag-what">{c.status}</span>
        </span>
      </div>
      <span className="rs-tag-stem" />
      <span className="rs-tag-dot" />
    </div>
  );
}

// Full-bleed 3D hero: OpenFreeMap basemap with extruded buildings, the GTFS lines on top and
// tags that replay real decisions from exported runs (their motion is decorative). The static
// SVG map shows first and stays for reduced motion, missing WebGL or a failed load.
export function HeroScene({ data, flat }: { data: HeroData; flat: { lines: [number, number][][]; stations: [number, number][][] } }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [live, setLive] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [motion, setMotion] = React.useState(true);
  const [els, setEls] = React.useState<HTMLElement[]>([]);
  const [rotate, setRotate] = React.useState(false);
  const pausedRef = React.useRef(false);
  pausedRef.current = paused;

  React.useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    setMotion(!reduce.matches);
    if (reduce.matches || !webgl() || !box.current) return;
    const el = box.current;
    let map: import("maplibre-gl").Map | null = null;
    let raf = 0;
    let gone = false;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);
    const start = async () => {
      try {
        const lib = (await import("maplibre-gl")).default;
        await import("maplibre-gl/dist/maplibre-gl.css");
        if (gone) return;
        const coarse = matchMedia("(pointer: coarse)").matches;
        map = new lib.Map({
          container: el,
          style: STYLE,
          center: [-79.392, 43.676],
          zoom: el.clientWidth < 700 ? 12.4 : 13.05,
          pitch: 58,
          bearing: -24,
          scrollZoom: false,
          dragPan: false,
          dragRotate: false,
          touchZoomRotate: false,
          doubleClickZoom: false,
          keyboard: false,
          attributionControl: { compact: true },
          fadeDuration: 0,
        });
        const m = map;
        // The canvas is decorative and not keyboard-operable; the attribution links stay reachable.
        m.getCanvas().setAttribute("tabindex", "-1");
        m.getCanvas().setAttribute("aria-hidden", "true");
        const fail = setTimeout(() => {
          if (!gone && !m.loaded()) {
            m.remove();
            map = null;
          }
        }, 15000);
        m.on("load", () => {
          clearTimeout(fail);
          if (gone) return;
          const firstSymbol = m.getStyle().layers.find((l) => l.type === "symbol")?.id;
          if (m.getLayer("building")) m.setLayoutProperty("building", "visibility", "none");
          m.addLayer(
            {
              id: "rs-buildings",
              type: "fill-extrusion",
              source: "openmaptiles",
              "source-layer": "building",
              minzoom: 12,
              paint: {
                "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 8], 0, "#34312b", 40, "#4f483e", 150, "#75695a", 300, "#9a8b76"],
                "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
                "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
                "fill-extrusion-opacity": 0.92,
              },
            },
            firstSymbol,
          );
          m.addSource("rs-ttc", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: data.lines.map((coordinates, i) => ({
                type: "Feature",
                properties: { colour: COLOUR[data.lineIds[i]] ?? "#fff" },
                geometry: { type: "LineString", coordinates },
              })),
            },
          });
          m.addSource("rs-stations", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: data.stations.flat().map((coordinates) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates } })),
            },
          });
          const round = { "line-cap": "round", "line-join": "round" } as const;
          m.addLayer({ id: "rs-casing", type: "line", source: "rs-ttc", layout: round, paint: { "line-color": "#fffdf7", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 7, 15, 16] } });
          m.addLayer({ id: "rs-lines", type: "line", source: "rs-ttc", layout: round, paint: { "line-color": ["get", "colour"], "line-width": ["interpolate", ["linear"], ["zoom"], 11, 4, 15, 10] } });
          m.addLayer({
            id: "rs-stops",
            type: "circle",
            source: "rs-stations",
            paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 2.6, 15, 6], "circle-color": "#fffdf7", "circle-stroke-color": "#161614", "circle-stroke-width": 1.4 },
          });
          // Left-drag turns the scene (bearing) and tilts it (pitch). Touch keeps page scrolling.
          if (!coarse) {
            const area = m.getCanvasContainer();
            let drag: { x: number; y: number; b: number; p: number } | null = null;
            area.addEventListener("pointerdown", (e) => {
              if (e.button !== 0) return;
              drag = { x: e.clientX, y: e.clientY, b: m.getBearing(), p: m.getPitch() };
              area.setPointerCapture(e.pointerId);
            });
            area.addEventListener("pointermove", (e) => {
              if (drag) m.jumpTo({ bearing: drag.b - (e.clientX - drag.x) * 0.25, pitch: Math.max(30, Math.min(70, drag.p - (e.clientY - drag.y) * 0.15)) });
            });
            const end = () => (drag = null);
            area.addEventListener("pointerup", end);
            area.addEventListener("pointercancel", end);
            setRotate(true);
          }
          // One tag per callout, pinned to the line its decision was on (two on a phone).
          const shown = data.callouts.slice(0, el.clientWidth < 700 ? 2 : 4);
          const paths = shown.map((c) => {
            const at = data.lineIds.indexOf(c.line);
            const coords = data.lines[Math.max(0, at)];
            return { coords, dist: measure(coords) };
          });
          const markers = shown.map((c, i) => {
            const div = document.createElement("div");
            div.setAttribute("aria-hidden", "true");
            // The tag's bottom is its 12px dot: shift down half of it so the dot centres on the line.
            return new lib.Marker({ element: div, anchor: "bottom", offset: [0, 6] }).setLngLat(paths[i].coords[0]).addTo(m);
          });
          setEls(markers.map((x) => x.getElement()));
          // Each tag travels only along the stretch of its line where the whole tag (ticket, stem
          // and dot) is on screen and clear of the headline, controls and attribution. Tags
          // sharing a line split that stretch.
          const ranges: ([number, number] | null)[] = shown.map(() => null);
          // Half the ticket's width and the tag's height above the dot, measured once rendered.
          let size = markers.map(() => ({ hw: 125, h: 92 }));
          const fit = () => {
            const box = el.getBoundingClientRect();
            const W = box.width;
            const H = box.height;
            const avoid = [...(el.closest(".rs-hero")?.querySelectorAll(".rs-hero-text > *, .rs-hero-note, .rs-scene-ctl") ?? [])]
              .map((n) => n.getBoundingClientRect())
              .filter((r) => r.width > 0)
              .map((r) => ({ l: r.left - box.left - 10, r: r.right - box.left + 10, t: r.top - box.top - 10, b: r.bottom - box.top + 10 }));
            size = markers.map((mk, i) => {
              const t = mk.getElement().firstElementChild as HTMLElement | null;
              return t?.offsetWidth ? { hw: t.offsetWidth / 2 + 6, h: t.offsetHeight + 4 } : size[i];
            });
            const ok = (x: number, y: number, i: number) => {
              const c = { l: x - size[i].hw, r: x + size[i].hw, t: y - size[i].h, b: y + 10 };
              if (c.l < 8 || c.r > W - 8 || c.t < 96 || c.b > H - 30) return false;
              return !avoid.some((a) => c.l < a.r && c.r > a.l && c.t < a.b && c.b > a.t);
            };
            const N = 240;
            const runs = paths.map((p, i) => {
              let best: [number, number] | null = null;
              let start = -1;
              for (let k = 0; k <= N; k++) {
                const pt = k < N ? m.project(along(p.coords, p.dist, k / N)) : null;
                const good = !!pt && ok(pt.x, pt.y, i);
                if (good && start < 0) start = k;
                if (!good && start >= 0) {
                  if (!best || (k - 1 - start) / N > best[1] - best[0]) best = [start / N, (k - 1) / N];
                  start = -1;
                }
              }
              return best && best[1] - best[0] > 0.015 ? best : null;
            });
            shown.forEach((c, i) => {
              const r = runs[i];
              const same = shown.map((x, j) => j).filter((j) => shown[j].line === c.line);
              const slot = same.indexOf(i);
              ranges[i] = r && [r[0] + ((r[1] - r[0]) * slot) / same.length, r[0] + ((r[1] - r[0]) * (slot + 1)) / same.length];
            });
          };
          fit();
          // Measure again once React has rendered the tags into their markers.
          setTimeout(() => !gone && fit(), 250);
          m.on("moveend", fit);
          m.on("resize", fit);
          let t0 = performance.now();
          let held = 0;
          const tick = (now: number) => {
            raf = requestAnimationFrame(tick);
            if (pausedRef.current || !visible || document.hidden) {
              held += now - t0;
              t0 = now;
              return;
            }
            t0 = now;
            const s = (now - held) / 1000;
            // Where two tags would overlap (an interchange, a narrow phone map), the later one
            // fades out until they separate.
            const placed: { l: number; r: number; t: number; b: number }[] = [];
            markers.forEach((mk, i) => {
              const r = ranges[i];
              const el = mk.getElement();
              el.style.visibility = r ? "" : "hidden";
              if (!r) return;
              // Ping-pong with eased turns; each tag has its own phase and a ~28 s round trip.
              const phase = (s / 28 + i * 0.37) % 1;
              const u = phase < 0.5 ? phase * 2 : 2 - phase * 2;
              const t = u * u * (3 - 2 * u);
              const at = along(paths[i].coords, paths[i].dist, r[0] + t * (r[1] - r[0]));
              mk.setLngLat(at);
              const p = m.project(at);
              const b = { l: p.x - size[i].hw, r: p.x + size[i].hw, t: p.y - size[i].h, b: p.y + 10 };
              const clash = placed.some((o) => b.l < o.r && b.r > o.l && b.t < o.b && b.b > o.t);
              el.toggleAttribute("data-clash", clash);
              if (!clash) placed.push(b);
            });
          };
          raf = requestAnimationFrame(tick);
          setLive(true);
        });
        m.on("error", (e) => {
          // A failed style before load means no usable map: keep the static fallback.
          if (!m.loaded() && !gone && /style|Failed to fetch/i.test(String(e?.error?.message ?? ""))) {
            clearTimeout(fail);
            m.remove();
            map = null;
          }
        });
      } catch {
        // maplibre failed to load; the SVG stays.
      }
    };
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 150));
    idle(() => void start());
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      map?.remove();
    };
  }, [data]);

  return (
    <div className="rs-scene" data-live={live || undefined}>
      <div className="rs-scene-flat" aria-hidden={live || undefined}>
        <HeroMap lines={flat.lines} stations={flat.stations} animate={motion} />
      </div>
      <div ref={box} className="rs-scene-map" />
      {els.map((el, i) => data.callouts[i] && createPortal(<Tag c={data.callouts[i]} />, el, "tag" + i))}
      {live && (
        <div className="rs-scene-ctl">
          <button type="button" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
            {paused ? (
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
                <path d="M5 3.5v9l7-4.5z" fill="currentColor" />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
                <path d="M4.5 3.5h2.5v9H4.5zM9 3.5h2.5v9H9z" fill="currentColor" />
              </svg>
            )}
            {paused ? "Play" : "Pause"}
          </button>
          {rotate && <span>Drag to rotate</span>}
        </div>
      )}
    </div>
  );
}
