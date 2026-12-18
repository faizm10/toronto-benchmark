"use client";

import * as React from "react";
import { ChevronRight, Minus, Plus } from "lucide-react";
import { useMap } from "../map-canvas";
import { cash, whole, type Network } from "@/lib/ttc";
import type { XY } from "@/lib/map-engine";
import type { Frame, Project, Run } from "./types";

export const palette: Record<string, [string, string]> = {
  proposed: ["#8b5cf6", "3 6"],
  quoted: ["#3b82f6", "9 5"],
  committed: ["#6d5bd0", "15 3"],
  "under construction": ["#f97316", "7 4"],
  opened: ["#10b981", ""],
  paused: ["#b7791f", "2 6"],
  cancelled: ["#7b8494", "4 6"],
  rejected: ["#e11d48", "3 6"],
  closed: ["#525c6b", "4 4"],
  removed: ["#888", "1 7"],
};
export const stageColour = (p: Project) => palette[p.stage][0];
export const projectState = (p: Project) =>
  p.stage === "opened" ? (p.service ? "In service" : "Opened · idle") : p.stage;

export function ProjectLayer({ frame, onProject }: { frame: Frame; onProject: (id: string, stop?: number) => void }) {
  const { proj } = useMap();
  if (!proj) return null;
  return (
    <svg id="corridors" className="pointer-events-none absolute inset-0 z-[2] size-full">
      {frame.projects.map((p) => {
        if (!p.path.length) return null;
        const pts = p.path.map((t) => proj.xy(t.xy as XY));
        const line = pts.map((pt) => pt.x + "," + pt.y).join(" ");
        const [color, dash] = palette[p.stage];
        const faded = ["cancelled", "removed", "rejected"].includes(p.stage);
        return (
          <g
            key={p.id}
            data-id={p.id}
            style={{ color, opacity: faded ? 0.52 : 1 }}
            role="button"
            tabIndex={0}
            aria-label={"Project " + p.name}
            className="pointer-events-auto cursor-pointer"
            fill="none"
            strokeLinejoin="round"
            strokeLinecap="round"
            onClick={() => onProject(p.id)}
            onKeyDown={(e) => e.key === "Enter" && onProject(p.id)}
          >
            <title>{p.name + " · " + projectState(p)}</title>
            <polyline points={line} stroke="transparent" strokeWidth={19} />
            <polyline points={line} className="stroke-[var(--route-casing)]" strokeWidth={8} />
            <polyline points={line} stroke="currentColor" strokeWidth={4.5} strokeDasharray={dash || "none"} />
            {pts.map((pt, i) => (
              <circle
                key={i}
                cx={pt.x}
                cy={pt.y}
                r={p.path[i].anchor ? 7 : 5.5}
                data-stop={i}
                data-opens={p.path[i].from}
                fill={
                  p.skipped?.includes(i)
                    ? "#aaa"
                    : p.service && !p.path[i].anchor && !((p.path[i].from ?? 0) > frame.year)
                      ? color
                      : "var(--route-casing)"
                }
                strokeDasharray={(p.path[i].from ?? 0) > frame.year ? "2 2" : undefined}
                stroke="currentColor"
                strokeWidth={2.8}
                onClick={(e) => {
                  e.stopPropagation();
                  onProject(p.id, i);
                }}
              >
                <title>{p.path[i].name + ((p.path[i].from ?? 0) > frame.year ? " · opens " + p.path[i].from : "")}</title>
              </circle>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

// The capital plan as its own collapsible card, or `embedded` as plain content for a tab.
export function CapitalPlan({ frame, onProject, embedded }: { frame: Frame; onProject: (id: string) => void; embedded?: boolean }) {
  const [open, setOpen] = React.useState(() => typeof window === "undefined" || innerWidth >= 800);
  if (embedded)
    return (
      <div id="program" className="plan-body">
        <PlanBody frame={frame} onProject={onProject} />
      </div>
    );
  return (
    <section id="program" className={"glass panel-card" + (open ? "" : " collapsed")}>
      <button id="programToggle" className="card-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>Capital plan · {frame.projects.length}</span>
        {open ? <Minus className="size-3.5" /> : <Plus className="size-3.5" />}
      </button>
      {open && (
        <div className="card-body">
          <PlanBody frame={frame} onProject={onProject} />
        </div>
      )}
    </section>
  );
}

function PlanBody({ frame, onProject }: { frame: Frame; onProject: (id: string) => void }) {
  return (
        <>
          <div className="balance">
            {cash(frame.capital)} <span>capital left</span>
          </div>
          {frame.projects.length ? (
            frame.projects.map((p) => (
              <button key={p.id} data-plan={p.id} className="plan-row" onClick={() => onProject(p.id)}>
                <i style={{ background: stageColour(p) }} />
                <span>
                  {p.name}
                  <small>
                    {projectState(p)}
                    {p.quote ? " · " + cash(p.paid) + " / " + cash(p.quote.build) : ""}
                  </small>
                </span>
                <ChevronRight className="size-3.5 opacity-50" />
              </button>
            ))
          ) : (
            <small className="muted">No proposals this year</small>
          )}
          <details id="stageKey">
            <summary>Map key · synthetic routes</summary>
            <div className="stage-key">
              {Object.entries(palette).map(([k, [c, d]]) => (
                <span key={k}>
                  <i style={{ borderTop: `3px ${d ? "dashed" : "solid"} ${c}` }} />
                  {k}
                </span>
              ))}
              <span>
                <i style={{ borderTop: "3px dotted var(--line-ontario)" }} />
                Ontario Line (external, approximate)
              </span>
            </div>
            <small>Concepts only. No engineering or planning approval.</small>
          </details>
        </>
  );
}

export function ProjectDetail({ run, idx, id, stop }: { run: Run; idx: number; id: string; stop?: number }) {
  const f = run.frames[idx],
    p = f.projects.find((x) => x.id === id);
  if (!p) return <p>Project not found in {f.year}.</p>;
  const q = p.quote;
  const final = run.frames.at(-1)!.projects.find((x) => x.id === id)!;
  const timeline = run.frames.slice(0, idx + 1).flatMap((t) => [
    ...t.log
      .filter((a) => a.request?.id === id)
      .map((a, i) => (
        <p key={t.year + "l" + i}>
          <b>
            {t.year} · {a.request.type} · {a.status}
          </b>
          <br />
          {a.request.reason}
          <br />
          {a.decision} · {cash(a.cost)} applied. {a.effect}
        </p>
      )),
    ...t.events
      .filter((e) => e.id === id)
      .map((e, i) => (
        <p key={t.year + "e" + i}>
          <b>
            {t.year} · {e.type}
          </b>{" "}
          · {cash(e.cost)}
          <br />
          {e.reason}
        </p>
      )),
  ]);
  return (
    <div className="prose-ttc">
      <small className="eyebrow">
        SIMULATION · {f.year} · {projectState(p)}
      </small>
      <h2>{p.name}</h2>
      <p>
        {p.path.map((s, i) => (
          <React.Fragment key={i}>
            {i > 0 && " → "}
            {p.skipped?.includes(i) ? <s>{s.name}</s> : i === stop ? <b>{s.name}</b> : s.name}
            {(s.from ?? 0) > f.year ? <small> (opens {s.from})</small> : null}
          </React.Fragment>
        ))}
      </p>
      <p>{p.reason}</p>
      {p.error && <p>{p.error}</p>}
      {p.census && p.catchments?.length ? (
        <p>
          Census catchment per new stop ·{" "}
          {p.path
            .filter((t) => !t.anchor)
            .map((t, i) => t.name + " " + (p.catchments![i] ?? 0).toFixed(2))
            .join(" · ")}
          . 1.00 is the unserved residents near a typical existing station (2021 Census, residents not riders).
        </p>
      ) : null}
      {p.km ? (
        <p>
          {p.kind} · {p.km.toFixed(1)} km · hypothetical straight segments
        </p>
      ) : null}
      <h3>Expectations and outcomes</h3>
      <p>
        {p.expected != null ? whole(p.expected) + " additional completed weekday trips expected. " : ""}
        {whole(p.completed)} modeled in {f.year}.
        {p.firstService ? " Difference from proposal · " + whole(p.completed - p.expected) + " trips." : " No service yet."}
      </p>
      {q ? (
        <>
          <p>
            Quote · {cash(q.build)} construction plus {cash(45 * q.trains)} dedicated fleet. {cash(q.annual)} per full
            operating year.
          </p>
          <p>
            Paid · {cash(p.paid)} works and {cash(p.fleetPaid)} fleet from capital. Current operations {cash(p.operating)}{" "}
            · outstanding maintenance {cash(p.backlog)}.
          </p>
          <p>
            Build · {p.progress} of {q.duration} annual draws. {p.committed ? "Target " + (p.committed + q.duration) + ". " : ""}
            {p.opened ? "Opened " + p.opened + ". " : ""}
            {p.firstService ? "First service " + p.firstService + "." : ""}
          </p>
          <p>
            Trains · {p.fleet} available of {q.trains} required, {p.pending} ordered. Service {p.service}%.{" "}
            {p.demand ? "Synthetic demand " + whole(p.demand) + " per weekday." : ""}
          </p>
        </>
      ) : (
        <p>No construction quote yet.</p>
      )}
      <p>Model scenario only. Neither a forecast nor evidence of buildability.</p>
      <details>
        <summary>Final outcome · {run.frames.at(-1)!.year}</summary>
        <p>
          {projectState(final)} · {whole(final.completed)} simulated trips per weekday.{" "}
          {final.firstService ? "Service began in " + final.firstService + "." : "Never carried passengers."}{" "}
          {cash(final.paid)} spent on construction.
        </p>
      </details>
      <h3>Project history through {f.year}</h3>
      {timeline}
    </div>
  );
}

export const projectPoints = (f: Frame): XY[] => f.projects.flatMap((p) => p.path.map((t) => t.xy as XY));
export type { Network };
