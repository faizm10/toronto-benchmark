"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { simulate, sensitivity } from "@/lib/engine/simulator.js";
import { ontarioAssumptions } from "@/lib/engine/ontario.js";
import { money, whole, type History, type Network } from "@/lib/ttc";
import { label, metrics, scoreLabels, title } from "./runs";
import type { Run } from "./types";

const average = (r: Run, key: string) => r.frames.reduce((t, f) => t + f.scores[key], 0) / r.frames.length;

export function Report({
  net,
  hist,
  runs,
  current,
  other,
  idx,
  onSources,
}: {
  net: Network;
  hist: History;
  runs: Run[];
  current: Run;
  other: Run;
  idx: number;
  onSources: () => void;
}) {
  const p = current.config,
    f = current.frames[idx],
    o = other.frames[idx];
  const variants = React.useMemo(() => {
    const seeds = [p.seed, p.seed === 999999 ? 1 : p.seed + 1, p.seed > 999997 ? 3 : p.seed + 2];
    return seeds.map(
      (seed) =>
        simulate(net, hist, { ...p, seed }, current.agent === "ai" ? "fixed" : current.agent, current.version) as Run,
    );
  }, [net, hist, p, current.agent, current.version]);
  const stress = React.useMemo(
    () =>
      [0.6, 1, 1.4].map((x) => {
        const per = (r: Run) => Math.round(r.frames.reduce((t, fr) => t + fr.metrics.completed, 0) / r.frames.length);
        const a = per(sensitivity(net, hist, current, x)),
          b = per(sensitivity(net, hist, other, x));
        return { x, a, b };
      }),
    [net, hist, current, other],
  );
  const legacy = current.version === "toronto-capital-2";
  const download = () => {
    const a = document.createElement("a");
    a.download = "toronto-" + p.seed + ".json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ current, other }, null, 2)], { type: "application/json" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const warnings = [...new Set(current.frames.flatMap((fr) => fr.metadata?.warnings ?? []))];
  return (
    <div className="prose-ttc">
      <h2>Simulation report</h2>
      <p>
        {title(current, runs)} vs {label(other)} · 2027–{current.frames.at(-1)!.year} · annual steps · seed {p.seed} ·
        engine {current.version}
      </p>
      <p>
        The TTC baseline holds the 2026 timetable and a fixed repair allowance. The rule operator responds to demand,
        backlog and vehicle age. The capital planner follows a scripted investment program. All three are non-AI
        policies. This is a hypothetical exercise.
      </p>
      <p>
        Blue is the selected operator. Grey is the comparison under identical shocks and assumptions. Long timeline
        ticks mark years with project milestones, disruptions or rejected requests.
      </p>
      {current.model && (
        <div className="identity">
          <b>Decisions by</b> {current.model.provider ?? "ollama"} · {current.model.name}
          {current.model.id && current.model.id !== current.model.name ? ` (reported ${current.model.id})` : ""}
          {current.model.effort ? ` · effort ${current.model.effort}` : ""}
          {current.model.cli ? ` · via ${current.model.cli}, your plan, no API key` : ""}
          <br />
          {current.model.digest ? <>Model digest {current.model.digest.slice(0, 16)}… · </> : null}
          {current.promptDigest ? <>Prompt digest {current.promptDigest.slice(0, 16)}…</> : "Prompt digest not recorded"}
          {warnings.length > 0 && <div>Provider notes · {warnings.join(" · ")}</div>}
        </div>
      )}
      <Button id="download" onClick={download} className="my-2">
        <Download />
        Export both runs · JSON
      </Button>
      <h3>Scores out of 100</h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Metric</TableHead>
            <TableHead className="text-right">{f.year}</TableHead>
            <TableHead className="text-right">Run mean</TableHead>
            <TableHead className="text-right">Other mean</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Object.entries(scoreLabels).map(([k, l]) => (
            <TableRow key={k}>
              <TableCell>{l}</TableCell>
              <TableCell className="text-right tabular-nums">{f.scores[k].toFixed(1)}</TableCell>
              <TableCell className="text-right tabular-nums">{average(current, k).toFixed(1)}</TableCell>
              <TableCell className="text-right tabular-nums">{average(other, k).toFixed(1)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p>
        Each score is 100 times the following ratio, clipped to 0–100. Years count equally. The engine has no combined
        ranking. The benchmark summary ranks runs by the plain average of these six scores.
      </p>
      <ul>
        <li>Completed trips = synthetic weekday journeys / 1,296,382 (120% of core reference boardings).</li>
        <li>Service = delivered weekday trips / 1,478 GTFS trips.</li>
        <li>Crowding = inverse of the highest line demand / capacity ratio.</li>
        <li>Reliability = core delivery ratio blended with new service by nominal capacity.</li>
        <li>Finance = 1 + negative closing balance / annual funding, with surpluses scoring 100.</li>
        <li>Maintenance = 1 − backlog / $1,000M.</li>
      </ul>
      <details>
        <summary>Underlying metrics for {f.year}</summary>
        {Object.entries(metrics).map(([k, [l, u, d]]) => (
          <p key={k}>
            {l} · {d(f.metrics[k])} vs {d(o.metrics[k])} {u}
          </p>
        ))}
        <p>
          Planned weekday trips · {f.lines.reduce((s, l) => s + l.planned, 0)} vs{" "}
          {o.lines.reduce((s, l) => s + l.planned, 0)}
        </p>
      </details>
      <h3>Seed sensitivity · {label(variants[0])}</h3>
      <p>Final synthetic completed weekday trips with the same assumptions</p>
      {variants.map((v) => (
        <div className="pair" key={v.config.seed}>
          Seed {v.config.seed} <strong>{whole(v.frames.at(-1)!.metrics.completed)}</strong>
        </div>
      ))}
      <h3>Synthetic expansion demand</h3>
      <p>
        Mean completed trips per weekday. The same recorded tools are replayed against three new demand multipliers with
        seed {p.seed}. These are stress tests with no new decisions or AI calls.
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Demand</TableHead>
            <TableHead className="text-right">Selected</TableHead>
            <TableHead className="text-right">Other</TableHead>
            <TableHead className="text-right">Gap</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {stress.map(({ x, a, b }) => (
            <TableRow key={x}>
              <TableCell>{x}×</TableCell>
              <TableCell className="text-right tabular-nums">{whole(a)}</TableCell>
              <TableCell className="text-right tabular-nums">{whole(b)}</TableCell>
              <TableCell className="text-right tabular-nums">{whole(a - b)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <h3>Scenario assumptions</h3>
      <p>
        Annual capital {money(p.capital)} · new demand {p.synthetic}×. Map proposals are unverified concepts. Each project
        requires approval, staged funding and dispatch.
      </p>
      <p>
        {p.growth}% annual demand growth with random variation, {money(p.funding)} annual funding and {p.wear}× wear.
        Service starts at the 15 Dec 2026 merged GTFS schedule. Demand starts at TTC Sep 2024–Nov 2025 weekday
        boardings. Jan–Oct 2026 logged service delay minutes set incident scale. Operating costs start at an assumed 22%
        of the $3.028B TTC-wide 2026 gross budget.
      </p>
      {legacy ? (
        <p>Engine toronto-capital-2 has no Ontario Line. This run replays exactly as recorded.</p>
      ) : (
        <p>
          Ontario Line · opens in a seeded year from {ontarioAssumptions.earliest}–{ontarioAssumptions.latest}, the same
          for every operator in this comparison. Line 1 crowding relief then ramps over {ontarioAssumptions.rampYears}{" "}
          years to {ontarioAssumptions.relief * 100}%, from the Metrolinx 80 m design forecast. Operators observe only its
          current status.
        </p>
      )}
      <p>
        These are hypothetical line aggregates. Platform usage scales with modeled boardings. It cannot identify station
        pairs or peak loads. The exercise neither runs TTC service nor measures operator safety.
      </p>
      <p>
        <a href="/methodology.html" target="_blank">
          Simulator formulas & limits ↗
        </a>{" "}
        · <a href="/?history=1">Historical review challenge ↗</a> ·{" "}
        <a href="/reports/opus-5-5-low.html" target="_blank">
          Example run report · Opus 5.5 ↗
        </a>
      </p>
      <Button variant="outline" id="citations" onClick={onSources}>
        TTC sources & methodology ↗
      </Button>
    </div>
  );
}
