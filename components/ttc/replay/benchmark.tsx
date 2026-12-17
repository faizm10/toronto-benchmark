"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { average, findings, ranked, summarize } from "@/lib/engine/summary.js";
import { money, whole } from "@/lib/ttc";
import { label, sameScenario } from "./runs";
import { seconds } from "./model-card";
import type { Failure } from "./new-run";
import type { Run } from "./types";

type Row = ReturnType<typeof average>[number];
const compact = (x: number | null) =>
  x == null ? "—" : x >= 1e6 ? (x / 1e6).toFixed(1) + "M" : x >= 1e3 ? Math.round(x / 1e3) + "k" : String(Math.round(x));

// Ranks every saved run on one scenario (same settings and engine, any seed): the AI
// models that drove it, plus the three non-AI baselines. Several seeds are averaged.
export function BenchmarkSummary({
  runs,
  scenario,
  failures = [],
  onOpen,
}: {
  runs: Run[];
  scenario: Run;
  failures?: Failure[];
  onOpen: (r: Run) => void;
}) {
  const same = runs.filter((r) => r === scenario || (r.version === scenario.version && sameScenario(r.config, scenario.config)));
  const rows: Row[] = average(summarize(same, (r: Run) => label(r)));
  const adjusted = ranked(rows);
  const notes = findings(rows);
  const p = scenario.config;
  const seeds = [...new Set(same.map((r) => r.config.seed))].sort((a, b) => a - b);
  const ai = rows.filter((r) => r.ai).length;
  const download = () => {
    const a = document.createElement("a");
    a.download = "toronto-benchmark-" + seeds.join("-") + ".json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ version: scenario.version, config: p, seeds, runs: same }, null, 2)], {
        type: "application/json",
      }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return (
    <div className="prose-ttc" id="benchmark-summary">
      <h2>Benchmark summary</h2>
      <p>
        Seed{seeds.length > 1 ? "s" : ""} {seeds.join(", ")} · {p.years} years from 2027 · engine {scenario.version}.
        Every operator faced the same demand, events and rules on each seed. AI models made every yearly decision
        themselves, including which new lines to design and build.
        {seeds.length > 1 ? " Rows average each operator's runs across seeds." : ""}
      </p>
      {!ai && <p id="benchmark-empty">No AI runs on this scenario yet. Start a model benchmark from New run.</p>}
      {failures.length > 0 && (
        <div className="estimate warn" id="benchmark-failures">
          {failures.map((x) => (
            <div key={x.name}>
              {x.name} stopped and has no result: {x.error}
            </div>
          ))}
        </div>
      )}
      {notes.length > 0 && (
        <>
          <h3>Findings</h3>
          <ul className="findings">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      )}
      <h3>Results</h3>
      <Table id="benchmark-table">
        <TableHeader>
          <TableRow>
            <TableHead>Operator</TableHead>
            <TableHead className="text-right">{adjusted ? "Adjusted trips" : "Score"}</TableHead>
            <TableHead className="text-right">Trips/day</TableHead>
            {adjusted && <TableHead className="text-right">Penalties</TableHead>}
            <TableHead className="text-right">Lines opened</TableHead>
            <TableHead className="text-right">Capital</TableHead>
            <TableHead className="text-right">Rejected</TableHead>
            <TableHead className="text-right">Runs</TableHead>
            <TableHead className="text-right">Tokens/run</TableHead>
            <TableHead className="text-right">Reasoning</TableHead>
            <TableHead className="text-right">Time/run</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.name} data-ai={r.ai ? "1" : "0"}>
              <TableCell className="cell-text">
                <button type="button" className="src text-left" onClick={() => onOpen(r.run)}>
                  {r.name}
                </button>
                <span className="cell-sub">{r.ai ? "AI model" : "Non-AI baseline"}</span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {adjusted ? whole(r.adjusted ?? 0) : (r.overall ?? 0).toFixed(1)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{whole(r.trips ?? 0)}</TableCell>
              {adjusted && <TableCell className="text-right tabular-nums">−{whole(r.penalty ?? 0)}</TableCell>}
              <TableCell className="text-right tabular-nums">{(r.built ?? 0).toFixed(r.runs.length > 1 ? 1 : 0)}</TableCell>
              <TableCell className="text-right tabular-nums">{money(r.capitalSpent ?? 0)}</TableCell>
              <TableCell className="text-right tabular-nums">{(r.rejected ?? 0).toFixed(r.runs.length > 1 ? 1 : 0)}</TableCell>
              <TableCell className="text-right tabular-nums">{r.runs.length}</TableCell>
              <TableCell className="text-right tabular-nums">{r.ai ? compact(r.tokens) : "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{r.ai ? compact(r.reasoning) : "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{r.ai ? seconds(r.ms) : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="muted">
        {adjusted
          ? "Adjusted trips are completed weekday trips minus penalties for operating deficits, heavy debt service, severe slow zones and repair backlog, averaged over every year. "
          : "Score is the plain average of the six scores (trips, service, crowding, reliability, money, maintenance) over all years, out of 100. "}
        Trips are simulated weekday trips, not real TTC counts. Capital is total capital spent. Tokens and time are what
        the provider reported per run; reasoning tokens are part of output, and providers that do not split them show —. Findings are written from these numbers, not by an AI.
      </p>
      <Button id="benchmark-download" onClick={download} className="my-2">
        <Download />
        Export all runs · JSON
      </Button>
    </div>
  );
}
