"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ideas, modelName, stories } from "@/lib/research/stories.js";
import { policies } from "@/lib/engine/simulator.js";
import type { Run } from "./types";

export type StoryStep = { key: string; idea: keyof typeof ideas; year: number; title: string; body: string; project: string | null };

const ideaKeys = Object.keys(ideas) as (keyof typeof ideas)[];

// The same stories /research shows for this run (lib/research/stories.js), in the same order.
// A project story carries the id of the project it describes so the card can open it.
export function storySteps(run: Run): StoryStep[] {
  const who = run.agent === "ai" ? modelName(run, policies).split(" · ")[0].replace(/^Claude /, "") : modelName(run, policies);
  const last = run.frames.at(-1);
  type Raw = { key: string; idea: keyof typeof ideas; year: number; title: string; body: string; map?: { kind: string; path?: [number, number][] } };
  return (stories(run, who) as Raw[]).map((s) => {
    const path = s.map?.kind === "project" ? s.map.path : undefined;
    const proj = path
      ? last?.projects.find((p) => p.path.length === path.length && p.path.every((t, i) => t.xy[0] === path[i][0] && t.xy[1] === path[i][1]))
      : undefined;
    return { key: s.key, idea: s.idea, year: s.year, title: s.title, body: s.body, project: proj?.id ?? null };
  });
}

// Story mode: a small card that walks through a run's stories year by year. Opened from the
// research page (/) with /simulation?run=…&story=<key>; closing it leaves the replay where it is.
export function StoryMode({
  steps,
  at,
  onStep,
  onClose,
  onShow,
}: {
  steps: StoryStep[];
  at: number;
  onStep: (i: number) => void;
  onClose: () => void;
  onShow: (project: string) => void;
}) {
  const ref = React.useRef<HTMLElement>(null);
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
  const s = steps[at];
  if (!s) return null;
  const n = ideaKeys.indexOf(s.idea) + 1;
  const back = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // Came straight from the research page: go back so its scroll position is kept.
    let fromResearch = false;
    try {
      const r = new URL(document.referrer);
      fromResearch = r.origin === location.origin && r.pathname === "/";
    } catch {}
    if (fromResearch && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  };
  return (
    <section
      ref={ref}
      className="glass story-card"
      aria-labelledby="story-card-title"
      style={bottom != null ? { bottom } : undefined}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        if (e.key === "ArrowRight" && at < steps.length - 1) onStep(at + 1);
        if (e.key === "ArrowLeft" && at > 0) onStep(at - 1);
      }}
    >
      <header className="story-card__head">
        <a href="/#stories" className="story-card__back" aria-label="Back to the research stories" onClick={back}>
          <ChevronLeft />
        </a>
        <span className="story-card__mode">Story mode</span>
        <span className="story-card__step" aria-label={`Story ${at + 1} of ${steps.length}`}>
          {at + 1} / {steps.length}
        </span>
        <Button variant="ghost" size="icon-sm" aria-label="Close story mode" onClick={onClose}>
          <X />
        </Button>
      </header>
      <div aria-live="polite">
        <p className="story-card__idea">
          <i data-n={n}>{n}</i>
          {ideas[s.idea]} · {s.year}
        </p>
        <h2 id="story-card-title">{s.title}</h2>
        <p className="story-card__body">{s.body}</p>
      </div>
      <footer className="story-card__foot">
        <Button variant="secondary" size="sm" onClick={() => onStep(at - 1)} disabled={at === 0}>
          <ChevronLeft />
          Prev
        </Button>
        {s.project && (
          <Button variant="ghost" size="sm" onClick={() => onShow(s.project!)}>
            Show project
          </Button>
        )}
        <Button size="sm" onClick={() => onStep(at + 1)} disabled={at === steps.length - 1}>
          Next
          <ChevronRight />
        </Button>
      </footer>
      <p className="story-card__note">Simulated outcomes, not TTC forecasts.</p>
    </section>
  );
}
