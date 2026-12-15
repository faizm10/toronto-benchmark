"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { findings, summarize } from "@/lib/engine/summary.js";
import { money, whole } from "@/lib/ttc";
import { match, title } from "./runs";
import type { Failure } from "./new-run";
import type { Run } from "./types";

type Row = ReturnType<typeof summarize>[number];

// Ranks every saved run on one scenario (same settings and engine): the AI models that
// drove it, plus the three non-AI baselines.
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
  const same = runs.filter((r) => r === scenario || match(r, scenario));
  const rows: Row[] = summarize(same, (r: Run) => title(r, runs));
  const notes = findings(rows);
  const p = scenario.config;
  const ai = rows.filter((r) => r.ai).length;
  const download = () => {
    const a = document.createElement("a");
    a.download = "toronto-benchmark-" + p.seed + ".json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ version: scenario.version, config: p, runs: same }, null, 2)], {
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
        Seed {p.seed} · {p.years} years from 2027 · engine {scenario.version}. Every operator below faced the same
        demand, events and rules. AI models made every yearly decision themselves, including which new lines to design
        and build.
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
            <TableHead className="text-right">Score</TableHead>
            <TableHead className="text-right">Trips/day</TableHead>
            <TableHead className="text-right">Lines opened</TableHead>
            <TableHead className="text-right">New-line trips</TableHead>
            <TableHead className="text-right">Capital</TableHead>
            <TableHead className="text-right">Rejected</TableHead>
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
              <TableCell className="text-right tabular-nums">{r.overall.toFixed(1)}</TableCell>
              <TableCell className="text-right tabular-nums">{whole(r.trips)}</TableCell>
              <TableCell className="text-right tabular-nums">{r.built}</TableCell>
              <TableCell className="text-right tabular-nums">{whole(r.extra)}</TableCell>
              <TableCell className="text-right tabular-nums">{money(r.capitalSpent)}</TableCell>
              <TableCell className="text-right tabular-nums">{r.rejected}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="muted">
        Score is the plain average of the six scores (trips, service, crowding, reliability, money, maintenance) over all
        years, out of 100. It is a quick way to rank. Open Scores to see each one. Trips are simulated weekday trips, not
        real TTC counts. Capital is total capital spent. New-line trips are average daily trips on lines the operator
        built. Findings are written from these numbers, not by an AI.
      </p>
      <Button id="benchmark-download" onClick={download} className="my-2">
        <Download />
        Export all runs · JSON
      </Button>
    </div>
  );
}
