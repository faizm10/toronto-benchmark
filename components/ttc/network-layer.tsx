"use client";

import * as React from "react";
import { useMap } from "./map-canvas";
import { ontarioLine } from "@/lib/engine/ontario.js";
import { LABELLED, labelSide, type Network } from "@/lib/ttc";
import type { XY } from "@/lib/map-engine";

export type Dot = {
  k: string;
  n: number;
  xy: XY;
  name: string;
  size: number;
  missing?: boolean;
  chosen?: boolean;
  picked?: boolean;
  disrupted?: boolean;
  tip: React.ReactNode;
};
export type OntarioMode = "construction" | "open" | "hidden";

export function NetworkLayer({
  net,
  lines,
  widths = { 1: 5.5, 2: 5.5, 4: 5.5 },
  ontario,
  dots,
  onStation,
  onOntario,
}: {
  net: Network;
  lines: number[];
  widths?: Record<number, number>;
  ontario: OntarioMode;
  dots: Dot[];
  onStation: (k: string) => void;
  onOntario?: () => void;
}) {
  const { proj, tick } = useMap();
  const [tip, setTip] = React.useState<{ x: number; y: number; body: React.ReactNode } | null>(null);
  const canvas = React.useRef<HTMLDivElement>(null);
  // The basemap moved: an anchored tooltip would now point at the wrong place.
  const [movedAt, setMovedAt] = React.useState(tick);
  if (movedAt !== tick) {
    setMovedAt(tick);
    setTip(null);
  }
  if (!proj) return <div ref={canvas} />;
  const pt = (xy: XY) => proj.xy(xy);
  const pts = (path: XY[]) =>
    path
      .map((p) => {
        const { x, y } = pt(p);
        return x.toFixed(1) + "," + y.toFixed(1);
      })
      .join(" ");
  const level = proj.level();
  const show = (el: HTMLElement, body: React.ReactNode) => {
    const box = canvas.current?.parentElement?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (box) setTip({ x: r.x - box.x + r.width / 2, y: r.y - box.y, body });
  };
  const olPath = pts(ontarioLine.stations.map((s) => s.xy as XY));
  return (
    <div ref={canvas} className="pointer-events-none absolute inset-0 z-[1]">
      <svg id="routes" className="absolute inset-0 size-full" aria-hidden>
        {lines.map((n) => (
          <g key={n} fill="none" strokeLinejoin="round" strokeLinecap="round">
            <polyline points={pts(net[n].path)} className="stroke-[var(--route-casing)]" strokeWidth={widths[n] + 3.5} />
            <polyline points={pts(net[n].path)} stroke={`var(--line-${n})`} strokeWidth={widths[n]} />
          </g>
        ))}
        {ontario !== "hidden" && (
          <g fill="none" strokeLinejoin="round" strokeLinecap="round" id="ontario">
            <polyline points={olPath} className="stroke-[var(--route-casing)]" strokeWidth={8} />
            <polyline
              points={olPath}
              stroke="var(--line-ontario)"
              strokeWidth={4.5}
              strokeDasharray={ontario === "construction" ? "2 7" : undefined}
            />
          </g>
        )}
      </svg>
      {ontario !== "hidden" &&
        ontarioLine.stations
          .filter((s) => !s.ttc)
          .map((s) => {
            const { x, y } = pt(s.xy as XY);
            return (
              <button
                key={s.name}
                type="button"
                className="ol-stop pointer-events-auto"
                style={{ transform: `translate(${x}px,${y}px)` }}
                aria-label={`${s.name} · Ontario Line, approximate position`}
                onClick={onOntario}
                onMouseEnter={(e) =>
                  show(
                    e.currentTarget,
                    <>
                      <strong>{s.name}</strong>
                      <div>Ontario Line · {ontario === "open" ? "open in this simulation" : "under construction"}</div>
                      <small>Approximate position · not GTFS</small>
                    </>,
                  )
                }
                onMouseLeave={() => setTip(null)}
              >
                <i />
                {level >= 13.6 && <span>{s.name}</span>}
              </button>
            );
          })}
      <div id="dots">
        {dots.map((d) => {
          const { x, y } = pt(d.xy);
          const labelled = level >= 15.3 || d.chosen || LABELLED.includes(d.k);
          return (
            <button
              key={d.k}
              type="button"
              data-key={d.k}
              className={[
                "point pointer-events-auto",
                "l" + d.n,
                d.chosen && "chosen",
                d.missing && "missing",
                d.picked && "picked",
                d.disrupted && "disrupted",
                labelled && "labelled",
              ]
                .filter(Boolean)
                .join(" ")}
              style={{ transform: `translate(${x}px,${y}px)`, ["--size" as string]: d.size + "px" }}
              aria-label={d.name}
              onClick={() => onStation(d.k)}
              onMouseEnter={(e) => show(e.currentTarget, d.tip)}
              onFocus={(e) => show(e.currentTarget, d.tip)}
              onMouseLeave={() => setTip(null)}
              onBlur={() => setTip(null)}
            >
              <i />
              <span className={labelSide(d.k)}>{d.name.replace("Vaughan Metropolitan Centre", "Vaughan MC")}</span>
            </button>
          );
        })}
      </div>
      {tip && (
        <div
          id="tip"
          role="tooltip"
          className="map-tip"
          style={{ left: tip.x, top: tip.y > 110 ? tip.y - 12 : tip.y + 26, translate: tip.y > 110 ? "-50% -100%" : "-50% 0" }}
        >
          {tip.body}
        </div>
      )}
    </div>
  );
}
