"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { ProviderLogo, type Family } from "@/components/research/provider-logo";
import { row } from "@/lib/engine/summary.js";
import { modelName } from "@/lib/research/stories.js";
import { policies, version } from "@/lib/engine/simulator.js";
import { whole } from "@/lib/ttc";
import { label } from "./runs";
import type { CatalogEntry, Run } from "./types";

// Model gallery: the AI runs a viewer can watch. Checked-in runs from replays/ (current engine
// first, ranked), runs saved in this browser, and a run in progress. Non-AI policies are the
// comparison in the timeline, not operators to watch here.

const families: Record<string, Family> = { anthropic: "anthropic", "claude-code": "anthropic", openai: "openai", codex: "openai", "grok-build": "xai", google: "google", xai: "xai" };
const runners: Record<string, string> = {
  "claude-code": "Claude subscription",
  codex: "ChatGPT subscription",
  "grok-build": "SuperGrok subscription",
  anthropic: "Anthropic API",
  openai: "OpenAI API",
  google: "Google API",
  xai: "xAI API",
  ollama: "Ollama · local",
};
export const runFamily = (r: Run): Family => (r.agent !== "ai" ? "policy" : (families[r.model?.provider ?? ""] ?? "local"));
export const runRunner = (r: Run) => (r.agent !== "ai" ? "Non-AI policy" : (runners[r.model?.provider ?? "ollama"] ?? r.model?.provider ?? "AI model"));
export const runModelName = (r: Run) => (r.agent === "ai" ? modelName(r, policies).split(" · ")[0] : label(r));

const score = (v: number, adjusted: boolean) => (adjusted ? (v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : whole(v)) : v.toFixed(1));

function Card({
  name,
  sub,
  family,
  value,
  unit,
  rank,
  active,
  busy,
  disabled,
  onClick,
  data,
}: {
  name: string;
  sub: string;
  family: Family;
  value?: string;
  unit?: string;
  rank?: number;
  active: boolean;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
  data?: Record<string, string>;
}) {
  return (
    <button type="button" className="model-card" aria-pressed={active} data-active={active || undefined} disabled={disabled} onClick={onClick} {...data}>
      {rank != null && <i className="model-card__rank">{rank}</i>}
      <span className="model-card__logo">
        <ProviderLogo family={family} size={22} title="" />
      </span>
      <span className="model-card__name">
        <b>{name}</b>
        <small>{sub}</small>
      </span>
      {busy ? (
        <Loader2 className="size-4 animate-spin opacity-60" aria-label="Loading" />
      ) : (
        value && (
          <span className="model-card__score">
            <b>{value}</b>
            <small>{unit}</small>
          </span>
        )
      )}
    </button>
  );
}

export function ModelGallery({
  catalog,
  saved,
  current,
  activeFile,
  opening,
  live,
  onPick,
  onChoose,
  onRun,
}: {
  catalog: CatalogEntry[];
  saved: Run[];
  current: Run;
  activeFile: string | null;
  opening: string | null;
  live: { name: string; year: number; years: number; error?: string } | null;
  onPick: (file: string) => void;
  onChoose: (r: Run) => void;
  onRun: () => void;
}) {
  const now = catalog.filter((c) => c.current);
  const earlier = catalog.filter((c) => !c.current);
  const locked = !!live && !live.error;
  const mine = React.useMemo(
    () =>
      saved
        .map((r) => ({ r, s: row(r) }))
        .sort((a, b) => String(b.r.created ?? "").localeCompare(String(a.r.created ?? ""))),
    [saved],
  );
  const entry = (c: CatalogEntry, rank?: number) => (
    <Card
      key={c.file}
      name={c.model}
      sub={[c.effort && "effort " + c.effort, c.runner].filter(Boolean).join(" · ")}
      family={c.family as Family}
      value={score(c.score, c.adjusted)}
      unit={c.adjusted ? "adj. trips/day" : "score /100"}
      rank={rank}
      active={activeFile === c.file}
      busy={opening === c.file}
      disabled={locked}
      onClick={() => onPick(c.file)}
      data={{ "data-file": c.file }}
    />
  );
  return (
    <div id="gallery" className="gallery">
      {live && (
        <section className="gallery-group" aria-label="Run in progress">
          <h4>{live.error ? "Stopped · not saved" : "Running now"}</h4>
          <div className="model-card model-card--live" data-state={live.error ? "stopped" : "running"} data-active={activeFile == null && !saved.includes(current) || undefined}>
            <span className="model-card__logo">
              <ProviderLogo family={runFamily(current)} size={22} title="" />
            </span>
            <span className="model-card__name">
              <b>{live.name}</b>
              <small>{live.error ? `Stopped in year ${live.year} of ${live.years}` : `Deciding year ${live.year} of ${live.years}…`}</small>
            </span>
            <i className="model-card__pulse" aria-hidden />
          </div>
        </section>
      )}
      {now.length > 0 && (
        <section className="gallery-group" aria-labelledby="gallery-now">
          <h4 id="gallery-now">
            Benchmark runs · engine {version.replace(/^toronto-[a-z]+-/, "")} · seed {now[0].seed}
          </h4>
          {now.map((c, i) => entry(c, i + 1))}
        </section>
      )}
      {mine.length > 0 && (
        <section className="gallery-group" aria-labelledby="gallery-mine">
          <h4 id="gallery-mine">Saved in this browser</h4>
          {mine.map(({ r, s }) => (
            <Card
              key={(r.created ?? "") + label(r)}
              name={runModelName(r)}
              sub={[r.model?.effort && "effort " + r.model.effort, runRunner(r), "seed " + r.config.seed, r.config.years + " yrs"].filter(Boolean).join(" · ")}
              family={runFamily(r)}
              value={score(s.adjusted ?? s.overall, s.adjusted != null)}
              unit={s.adjusted != null ? "adj. trips/day" : "score /100"}
              active={r === current}
              disabled={locked}
              onClick={() => onChoose(r)}
            />
          ))}
        </section>
      )}
      {earlier.length > 0 && (
        <details className="gallery-group gallery-earlier" open={earlier.some((c) => c.file === activeFile)}>
          <summary>
            <h4>Earlier engines · not comparable</h4>
          </summary>
          {earlier.map((c) => entry(c))}
        </details>
      )}
      {!catalog.length && !mine.length && !live && (
        <p className="gallery-empty">No AI runs yet. Start one from Run a model, with a local model or your own plan or key.</p>
      )}
      <button type="button" className="gallery-run" onClick={onRun} disabled={locked}>
        <b>Run a model yourself</b>
        <small>Local Ollama, your Claude, ChatGPT or SuperGrok plan, or a hosted API key</small>
      </button>
      <p className="gallery-note">
        Scores are simulated: adjusted weekday trips averaged over every year. The non-AI policies (capital planner, rule
        operator, TTC baseline) appear as the comparison in the timeline.
      </p>
    </div>
  );
}
