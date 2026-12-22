"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { useMap } from "../map-canvas";
import { money, stationXY, type Network } from "@/lib/ttc";
import type { XY } from "@/lib/map-engine";
import type { Frame, LogEntry, Run } from "./types";

// Follow mode: a cursor that steps through one simulated year's recorded requests, in the
// order the operator submitted them. It replays saved decisions and their public rationale.
// It is not a view of the model working, and it never shows private reasoning.

// One-line label for any request, including engine 4 fare, track and borrowing.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function requestTitle(r: any, account?: string) {
  if (r.type === "fare") return `Fare ${r.amount > 0 ? "+" : ""}${r.amount}¢`;
  if (r.type === "track") return `L${r.line} · track section ${r.section} · ${r.method}`;
  if (r.type === "allocate") return `Move $${r.amount}M capital to operations`;
  if (r.type === "borrow" || r.type === "repay") return `${r.type === "borrow" ? "Borrow" : "Repay"} $${r.amount}M`;
  if (r.type === "addstop") return `${r.id} · add stop ${r.stop?.name ?? ""} at ${r.at}`;
  if (r.type === "dropstop") return `${r.id} · drop stop ${r.at}`;
  if (account) return `${r.type} · ${r.id ?? r.amount}`;
  return `L${r.line} · ${r.type} ${r.amount}${r.type === "repair" ? "M CAD" : r.type === "service" ? " pts" : " trains"}`;
}

export type FollowStep = {
  kind: "line" | "track" | "project" | "finance" | "summary" | "idle";
  // Where the cursor points (null: parks beside the year panel) and what to highlight.
  xy: XY | null;
  path: XY[];
  title: string;
  entry?: LogEntry;
  project?: string;
};

const mid = (path: XY[]) => path[Math.floor((path.length - 1) / 2)] ?? null;

// Plain-language headline for a request, using the project and track names the viewer sees.
const verbs: Record<string, string> = {
  propose: "Propose",
  revise: "Revise",
  quote: "Get a quote for",
  commit: "Commit to building",
  pause: "Pause",
  resume: "Resume",
  cancel: "Cancel",
  equip: "Order trains for",
  dispatch: "Start service on",
  pattern: "Change the stopping pattern on",
  maintain: "Maintain",
  close: "Close",
  remove: "Remove",
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function headline(r: any, run: Run, frame: Frame, line: number, account?: string) {
  const project = typeof r.id === "string" ? (frame.projects.find((p) => p.id === r.id)?.name ?? r.name ?? r.id) : null;
  const amount = Number(r.amount);
  if (r.type === "service" && line >= 0) return `Line ${r.line} service ${amount >= 0 ? "+" : "−"}${Math.abs(amount)}%`;
  if (r.type === "repair" && line >= 0) return `Line ${r.line} repairs · $${amount}M`;
  if (r.type === "renew" && line >= 0) return `Line ${r.line} · order ${amount} replacement train${amount === 1 ? "" : "s"}`;
  if (r.type === "track" && line >= 0) {
    const name = run.initial?.lines?.[line]?.sections?.[r.section]?.name;
    return `Line ${r.line} track renewal${name ? " · " + name : ""}${r.method ? " (" + r.method + ")" : ""}`;
  }
  if (r.type === "addstop" && project) return `Add ${r.stop?.name ?? "a stop"} to ${project}`;
  if (r.type === "dropstop" && project) return `Drop a stop from ${project}`;
  if (project && verbs[r.type]) return `${verbs[r.type]} ${project}`;
  return r.type ? requestTitle(r, account) : "Invalid request";
}

// The year's requests as cursor stops, then the model's public summary if it gave one.
export function followSteps(run: Run, frame: Frame, net: Network): FollowStep[] {
  const steps = frame.log.map((entry): FollowStep => {
    const r = entry.request ?? {};
    const line = frame.lines.findIndex((l) => l.line === r.line);
    const title = headline(r, run, frame, line, entry.account);
    const stations = line >= 0 ? net[r.line]?.stations : undefined;
    if (r.type === "track" && stations) {
      const keys: string[] = run.initial?.lines?.[line]?.sections?.[r.section]?.keys ?? [];
      const path = keys.map((k) => stations[k]?.xy).filter(Boolean) as XY[];
      if (path.length) return { kind: "track", xy: mid(path), path, title, entry };
    }
    if (["service", "repair", "renew"].includes(r.type) && stations) {
      const path = Object.values(stations).map((s) => s.xy as XY);
      return { kind: "line", xy: mid(path), path, title, entry };
    }
    if (typeof r.id === "string") {
      const p = frame.projects.find((x) => x.id === r.id);
      const path = p
        ? p.path.map((t) => t.xy as XY)
        : // A rejected proposal never enters the plan: point at the stops it asked for.
          ((r.stops ?? []) as (string | { xy?: XY })[])
            .map((s) => (typeof s === "string" ? stationXY(net, s) : s?.xy))
            .filter((xy): xy is XY => Array.isArray(xy));
      if (path.length) {
        const at = ["addstop", "dropstop"].includes(r.type) && Number.isInteger(r.at) ? path[Math.min(r.at, path.length - 1)] : mid(path);
        return { kind: "project", xy: at, path, title, entry, project: p?.id };
      }
    }
    // Fares, borrowing, repayment, capital transfers and malformed requests have no place.
    return { kind: "finance", xy: null, path: [], title, entry };
  });
  if (frame.metadata?.summary) steps.push({ kind: "summary", xy: null, path: [], title: "Public summary" });
  if (!steps.length) steps.push({ kind: "idle", xy: null, path: [], title: "No new requests" });
  return steps;
}

const rejected = (s?: FollowStep) => s?.entry?.status === "Rejected";
type Pt = { x: number; y: number };

// Screen point for a step, relative to the map container. Placeless steps park at the
// right edge of the operator panel, whose Network tab holds the budget and finance detail.
function locate(proj: NonNullable<ReturnType<typeof useMap>["proj"]>, s: FollowStep): Pt {
  if (s.xy) return proj.xy(s.xy);
  const base = document.getElementById("base")?.getBoundingClientRect();
  const panel = document.getElementById("operator")?.getBoundingClientRect();
  if (!base) return { x: 80, y: 120 };
  if (!panel || panel.width === 0) return { x: Math.max(0, -base.left) + 96, y: 140 };
  // Phones: the panel spans the screen, so park just below it instead of beside it.
  if (panel.width > innerWidth * 0.6) return { x: panel.left - base.left + 48, y: panel.bottom - base.top + 10 };
  return { x: panel.right - base.left + 6, y: panel.top - base.top + 18 };
}

// The part of the map not covered by panels, in container coordinates.
function clearArea(): { left: number; top: number; right: number; bottom: number } | null {
  const base = document.getElementById("base")?.getBoundingClientRect();
  if (!base) return null;
  const box = (id: string) => {
    const r = document.getElementById(id)?.getBoundingClientRect();
    return r && r.width > 0 && r.height > 0 ? r : null;
  };
  let left = Math.max(base.left, 0) + 24;
  let right = Math.min(base.right, innerWidth) - 24;
  let top = Math.max(base.top, 0) + 24;
  let bottom = Math.min(base.bottom, innerHeight) - 24;
  const mid = (left + right) / 2;
  const panel = box("operator");
  if (panel && panel.right < mid + 80) left = Math.max(left, panel.right + 24);
  for (const id of ["feed", "benchActions"]) {
    const r = box(id);
    if (r && r.left > mid - 80) right = Math.min(right, r.left - 24);
  }
  const dock = box("dock");
  if (dock) bottom = Math.min(bottom, dock.top - 24);
  if (right - left < 160 || bottom - top < 140) {
    // Phones: panels cover most of the screen, so use the middle of what is visible.
    const vw = Math.min(base.right, innerWidth) - Math.max(base.left, 0);
    left = Math.max(base.left, 0) + vw * 0.2;
    right = left + vw * 0.6;
    top = Math.max(top, base.top + 60);
    bottom = Math.max(top + 120, (dock?.top ?? innerHeight) - 24);
  }
  return { left: left - base.left, right: right - base.left, top: top - base.top, bottom: bottom - base.top };
}

export const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// The cursor, its name tag and a highlight of what the request touches. On the flat map the
// camera pans only when the target is hidden behind a panel or off screen; in 3D it glides to
// every target. It never changes zoom.
export function FollowCursor({ step, who, camera, duration }: { step: FollowStep; who: string; camera: boolean; duration: number }) {
  const { proj } = useMap();
  // The glide from the previous target: set while rendering so the first frame never jumps ahead.
  const [move, setMove] = React.useState({ from: step, to: step });
  const [t, setT] = React.useState(1);
  if (move.to !== step) {
    setMove({ from: move.to, to: step });
    setT(reducedMotion() ? 1 : 0);
  }

  React.useEffect(() => {
    if (move.from === move.to || reducedMotion()) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / duration);
      setT(k);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [move, duration]);

  React.useEffect(() => {
    if (!camera || !proj || !step.xy) return;
    const area = clearArea();
    if (!area) return;
    // 3D: the tilted camera glides to every request's place, keeping zoom, tilt and bearing,
    // and centres it in the part of the map the panels leave open.
    const base = document.getElementById("base");
    if (proj.view3d?.on && base) {
      const offset: [number, number] = [(area.left + area.right - base.clientWidth) / 2, (area.top + area.bottom - base.clientHeight) / 2];
      proj.view3d.ease(step.xy, offset, !reducedMotion());
      return;
    }
    const p = proj.xy(step.xy);
    if (p.x >= area.left && p.x <= area.right && p.y >= area.top && p.y <= area.bottom) return;
    proj.panBy(p.x - (area.left + area.right) / 2, p.y - (area.top + area.bottom) / 2, !reducedMotion());
  }, [step, camera, proj]);

  if (!proj) return null;
  const a = locate(proj, move.from);
  const b = locate(proj, step);
  const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const x = a.x + (b.x - a.x) * e;
  const y = a.y + (b.y - a.y) * e;
  const trail = step.path.map((xy) => proj.xy(xy)).map((p) => p.x + "," + p.y).join(" ");
  const bad = rejected(step);
  return (
    <>
      {trail && (
        <svg id="follow-trail" className="pointer-events-none absolute inset-0 z-3 size-full" aria-hidden data-kind={step.kind}>
          <polyline
            key={trail.length + step.title}
            className="follow-trail"
            data-rejected={bad || undefined}
            points={trail}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {step.xy && t === 1 && <circle className="follow-ping" data-rejected={bad || undefined} cx={b.x} cy={b.y} r={10} />}
        </svg>
      )}
      <div
        id="follow-cursor"
        className="follow-cursor"
        data-kind={step.kind}
        data-rejected={bad || undefined}
        aria-hidden
        style={{ transform: `translate(${x}px, ${y}px)` }}
      >
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M3 2.5 20 10.2l-7.2 2.2-3.1 7.1Z" />
        </svg>
        <span className="follow-cursor__tag">
          <b>{who}</b>
          {step.kind === "summary" ? "Year summary" : step.kind === "idle" ? "No new requests" : step.title}
        </span>
      </div>
    </>
  );
}

// The decision feed: every request of the year in submitted order, the current one open
// with the engine's verdict, the money and the public reason, then the public summary.
export function DecisionFeed({
  steps,
  at,
  year,
  ai,
  summary,
  onPick,
  onOpen,
}: {
  steps: FollowStep[];
  at: number;
  year: number;
  ai: boolean;
  summary?: string;
  onPick: (k: number) => void;
  onOpen: (project: string) => void;
}) {
  const list = React.useRef<HTMLOListElement>(null);
  // Keep the open row in view inside the list without scrolling the page.
  React.useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>("[data-current]");
    if (!box || !row) return;
    const top = row.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTo({ top: Math.max(0, top - 8), behavior: reducedMotion() ? "auto" : "smooth" });
  }, [at, year]);
  return (
    <div id="decisions" className="feed">
      <ol ref={list} className="feed-list" aria-label={`Requests in ${year}, in submitted order`}>
        {steps.map((s, k) => {
          const e = s.entry;
          const open = k === at;
          return (
            <li key={k} data-current={open || undefined} data-kind={s.kind} data-rejected={rejected(s) || undefined}>
              <button type="button" className="feed-row" aria-current={open ? "step" : undefined} onClick={() => onPick(k)}>
                <i aria-hidden />
                <span className="feed-title">
                  {s.kind === "summary" ? (ai ? `${year} plan · public summary` : `${year} summary`) : s.title}
                </span>
                {e && <small className={e.status === "Rejected" ? "reject" : "ok"}>{e.status}</small>}
              </button>
              {open && (
                <div className="feed-detail" aria-live="polite">
                  {s.kind === "summary" ? (
                    <p>{summary}</p>
                  ) : s.kind === "idle" ? (
                    <p>Existing service continues.</p>
                  ) : (
                    <>
                      <p>{e?.request?.reason || "No explanation supplied"}</p>
                      <small>
                        {s.kind === "finance" ? "Budget · no map location. " : ""}
                        {e?.decision}. {e?.effect}. Quote {e?.quote == null ? "—" : money(e.quote)} · Applied {money(e?.cost ?? 0)}
                      </small>
                      {s.project && (
                        <Button variant="secondary" size="xs" className="self-start" onClick={() => onOpen(s.project!)}>
                          Open project
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="feed-note">
        Replaying recorded decisions · simulated. {ai ? "Public rationale only, no private reasoning." : "Rule-based policy, not AI."}
      </p>
    </div>
  );
}
