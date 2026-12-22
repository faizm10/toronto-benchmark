"use client";

import * as React from "react";
import { ArrowDownToLine, Crosshair, Footprints, Mountain } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Cite } from "../sources";
import { LineBadge } from "../line-badge";
import type { PhotoControl } from "../view-3d";
import { ontarioLine } from "@/lib/engine/ontario.js";
import { LINES, percent, whole, type Network } from "@/lib/ttc";
import type { XY } from "@/lib/map-engine";
import { projectState, stageColour } from "./projects";
import type { Frame } from "./types";

// The 3D view's place card: Union Station as the data has it. Scheduled GTFS service, TTC
// ridership and the selected run's simulated year are labelled apart. GO Transit, UP Express
// and the PATH are outside the data and are named as such, not drawn.
const KEY = "UNION";
const NEAR_KM = 1.5;
const ride = <Cite id="ride" title="TTC Ridership" date="Sep 2024 – Nov 2025" />;
const gt = <Cite id="gt" title="TTC merged GTFS" date="15 Dec 2026" />;

// Short distances in Toronto: an equirectangular approximation is well within a metre.
const km = ([x1, y1]: XY, [x2, y2]: XY) => {
  const k = Math.cos(((y1 + y2) / 2) * (Math.PI / 180));
  return Math.hypot((x2 - x1) * k, y2 - y1) * 111.32;
};

export function Union3D({
  net,
  frame,
  onProject,
  onRecentre,
  onUnderground,
  photo,
  onStreetView,
}: {
  net: Network;
  frame: Frame;
  onProject: (id: string) => void;
  onRecentre: () => void;
  onUnderground: () => void;
  // Present only with a public Google Maps key.
  photo?: PhotoControl;
  onStreetView?: () => void;
}) {
  // Phones start folded so the 3D map stays visible.
  const [open] = React.useState(() => typeof innerWidth === "undefined" || innerWidth > 800);
  const served = LINES.filter((n) => net[n].stations[KEY]);
  if (!served.length) return null;
  const s = net[served[0]].stations[KEY];
  const lines = frame.lines.filter((l) => net[l.line].stations[KEY]);
  const near = frame.projects
    .filter((p) => !["cancelled", "removed", "rejected"].includes(p.stage))
    .map((p) => ({ p, d: Math.min(...p.path.map((t) => km(t.xy as XY, s.xy))) }))
    .filter((x) => x.d <= NEAR_KM)
    .sort((a, b) => a.d - b.d);
  const ol = ontarioLine.stations.map((t) => ({ t, d: km(t.xy as XY, s.xy) })).reduce((a, b) => (a.d <= b.d ? a : b));
  const ontario = frame.observation?.ontario;
  return (
    <details id="union3d" className="glass panel-card union3d" open={open}>
      <summary>
        <span>
          <b>{s.name} Station</b>
          <small>3D view · {frame.year} · simulated</small>
        </span>
        <span className="flex gap-0.5">
          {/* Reachable while the card is folded (phones). */}
          <Button
            variant="ghost"
            size="icon-xs"
            id="underground-icon"
            aria-label="Go underground"
            title="Go underground"
            onClick={(e) => {
              e.preventDefault();
              onUnderground();
            }}
          >
            <ArrowDownToLine />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Recentre on Union Station"
            title="Recentre on Union Station"
            onClick={(e) => {
              e.preventDefault();
              onRecentre();
            }}
          >
            <Crosshair />
          </Button>
        </span>
      </summary>
      <div className="union3d-body">
        <section>
          <Button size="sm" id="underground-enter" className="self-start" onClick={onUnderground}>
            <ArrowDownToLine />
            Go underground
          </Button>
          <p className="muted">Walk the Union platform, ride Line 1 or see the whole network below the street. Schematic.</p>
        </section>
        {photo && (
          <section id="realistic">
            <h4>Realistic view · Google Maps</h4>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="xs"
                variant={photo.on ? "default" : "secondary"}
                id="photoreal"
                aria-pressed={photo.on}
                disabled={photo.busy}
                onClick={photo.toggle}
              >
                <Mountain />
                {photo.busy ? "Loading Google 3D…" : photo.on ? "Photorealistic on" : "Photorealistic 3D"}
              </Button>
              {onStreetView && (
                <Button size="xs" variant="secondary" id="streetview-open" onClick={onStreetView}>
                  <Footprints />
                  Street View
                </Button>
              )}
            </div>
            {photo.error && (
              <p className="reject" role="alert">
                {photo.error} Showing the basemap buildings instead.
              </p>
            )}
            <p className="muted">
              {photo.on
                ? "Buildings, ground and imagery: Google Maps Photorealistic 3D Tiles. Lines, stations and projects: this simulator, drawn on top."
                : "Loads Google Map Tiles with the key on this site; Google bills that account per session. Off by default."}
            </p>
          </section>
        )}
        <section>
          <h4>Scheduled · GTFS</h4>
          <p className="union3d-lines">
            {served.map((n) => (
              <span key={n}>
                <LineBadge n={n} /> {net[n].name}
              </span>
            ))}
          </p>
          <dl className="ledger">
            <div>
              <dt>Planned departures</dt>
              <dd>{whole(s.departures)}</dd>
            </div>
            <div>
              <dt>First / last · Toronto</dt>
              <dd>
                {s.first} / {s.last}
              </dd>
            </div>
          </dl>
          {gt}
        </section>
        <section>
          <h4>Platform usage · TTC ridership</h4>
          <p>
            <b>{whole(s.usage)}</b> weekday uses, including travel to and from the platforms
          </p>
          {ride}
        </section>
        {lines.length > 0 && (
          <section>
            <h4>Simulated · {frame.year}</h4>
            {lines.map((l) => (
              <p key={l.line} className="union3d-sim">
                <LineBadge n={l.line} /> <b>{whole((s.usage * l.riders) / l.boardings)}</b> weekday uses ·{" "}
                {percent(l.pressure)} line load · service {l.service}%
                {l.event === KEY && <strong className="reject"> · disruption here this year</strong>}
              </p>
            ))}
          </section>
        )}
        <section>
          <h4>Within {NEAR_KM} km in this run</h4>
          {near.length ? (
            <ul className="union3d-projects">
              {near.map(({ p, d }) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onProject(p.id)}>
                    <i style={{ background: stageColour(p) }} aria-hidden />
                    <span>{p.name}</span>
                    <small>
                      {projectState(p)} · {d.toFixed(1)} km
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No operator projects near Union this year.</p>
          )}
          <p className="muted">Expansion geometry is conceptual.</p>
        </section>
        {ontario && (
          <section>
            <h4>Ontario Line · approximate, not GTFS</h4>
            <p>
              Nearest stop {ol.t.name}, {ol.d.toFixed(1)} km.{" "}
              {ontario.status === "open" ? `Open in this run since ${ontario.opened}.` : "Under construction in this run."}
            </p>
          </section>
        )}
        <p className="muted union3d-note">
          GO Transit, UP Express and the PATH are not modelled. Track is drawn at street level, not underground.
          {photo?.on ? "" : " Building heights come from the basemap's OpenStreetMap data."}
        </p>
      </div>
    </details>
  );
}
