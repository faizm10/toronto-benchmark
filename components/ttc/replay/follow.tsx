"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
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

// The year's requests as cursor stops, then the model's public summary if it gave one.
export function followSteps(run: Run, frame: Frame, net: Network): FollowStep[] {
  const steps = frame.log.map((entry): FollowStep => {
    const r = entry.request ?? {};
    const title = r.type ? requestTitle(r, entry.account) : "Invalid request";
    const line = frame.lines.findIndex((l) => l.line === r.line);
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
// right edge of the year panel, which holds the budget and finance detail.
function locate(proj: NonNullable<ReturnType<typeof useMap>["proj"]>, s: FollowStep): Pt {
  if (s.xy) return proj.xy(s.xy);
  const base = document.getElementById("base")?.getBoundingClientRect();
  const panel = document.getElementById("choices")?.getBoundingClientRect();
  if (!base) return { x: 80, y: 120 };
  if (!panel || panel.width === 0) return { x: Math.max(0, -base.left) + 96, y: 140 };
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
  const choices = box("choices");
  if (choices && choices.right < mid + 80) left = Math.max(left, choices.right + 24);
  for (const id of ["program", "follow-card"]) {
    const r = box(id);
    if (r && r.left > mid - 80) right = Math.min(right, r.left - 24);
  }
  const bar = box("benchbar");
  if (bar) top = Math.max(top, bar.bottom + 24);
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

// The cursor, its name tag and a highlight of what the request touches. The camera pans
// only when the target is hidden behind a panel or off screen, and never changes zoom.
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

// The caption for the current step: what was asked, the engine's verdict and the public reason.
export function FollowCard({
  step,
  at,
  total,
  year,
  who,
  ai,
  summary,
  onPrev,
  onNext,
  onOpen,
  onClose,
}: {
  step: FollowStep;
  at: number;
  total: number;
  year: number;
  who: string;
  ai: boolean;
  summary?: string;
  onPrev: () => void;
  onNext: () => void;
  onOpen?: () => void;
  onClose: () => void;
}) {
  const [bottom, setBottom] = React.useState<number | null>(null);
  // Sit just above the timeline dock, whatever its current height.
  React.useEffect(() => {
    const dock = document.querySelector<HTMLElement>(".dock");
    if (!dock) return;
    const fit = () => setBottom(dock.offsetHeight + 24);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(dock);
    return () => ro.disconnect();
  }, []);
  const e = step.entry;
  const r = e?.request ?? {};
  return (
    <section
      id="follow-card"
      className="glass follow-card"
      aria-labelledby="follow-card-title"
      style={bottom != null ? { bottom } : undefined}
      onKeyDown={(ev) => {
        if (ev.key === "ArrowRight") onNext();
        if (ev.key === "ArrowLeft") onPrev();
      }}
    >
      <header className="follow-card__head">
        <span className="follow-card__mode">
          <i aria-hidden />
          Following {who}
        </span>
        <span className="follow-card__step" aria-label={`Step ${at + 1} of ${total} in ${year}`}>
          {year} · {at + 1}/{total}
        </span>
        <Button variant="ghost" size="icon-sm" aria-label="Stop following" onClick={onClose}>
          <X />
        </Button>
      </header>
      <div aria-live="polite" className="follow-card__body">
        {step.kind === "summary" ? (
          <>
            <h2 id="follow-card-title">{ai ? "Its public summary" : "Year summary"}</h2>
            <p className="follow-card__reason">{summary}</p>
          </>
        ) : step.kind === "idle" ? (
          <>
            <h2 id="follow-card-title">No new requests</h2>
            <p className="follow-card__reason">Existing service continues.</p>
          </>
        ) : (
          <>
            <p className="follow-card__status">
              <b className={e?.status === "Rejected" ? "reject" : "ok"}>{e?.status}</b>
              {step.kind === "finance" && <span>No map location · budget</span>}
            </p>
            <h2 id="follow-card-title">{step.title}</h2>
            <p className="follow-card__reason">{r.reason || "No explanation supplied"}</p>
            <small className="follow-card__effect">
              {e?.decision}. {e?.effect}. Quote {e?.quote == null ? "—" : money(e.quote)} · Applied {money(e?.cost ?? 0)}
            </small>
          </>
        )}
      </div>
      <footer className="follow-card__foot">
        <Button variant="secondary" size="sm" id="follow-prev" onClick={onPrev}>
          <ChevronLeft />
          Prev
        </Button>
        {onOpen && (
          <Button variant="ghost" size="sm" id="follow-open" onClick={onOpen}>
            Open project
          </Button>
        )}
        <Button size="sm" id="follow-next" onClick={onNext}>
          Next
          <ChevronRight />
        </Button>
      </footer>
      <p className="follow-card__note">
        Replaying recorded decisions · simulated.{" "}
        {ai ? "Public rationale only, no private reasoning." : "Rule-based policy, not AI."}
      </p>
    </section>
  );
}
