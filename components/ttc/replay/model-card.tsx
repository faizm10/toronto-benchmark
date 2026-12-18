"use client";

import * as React from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usage } from "@/lib/engine/summary.js";
import type { Run } from "./types";

// Token counts as the provider reported them: "—" when it reported nothing.
export const tokens = (x: number | null | undefined) =>
  x == null ? "—" : x >= 1e6 ? (x / 1e6).toFixed(2) + "M" : x >= 1e4 ? Math.round(x / 1e3) + "k" : Math.round(x).toLocaleString("en-CA");
export const seconds = (ms: number | null | undefined) =>
  ms == null ? "—" : ms >= 60000 ? (ms / 60000).toFixed(1) + " min" : (ms / 1000).toFixed(1) + " s";

const providers: Record<string, string> = {
  ollama: "Local Ollama",
  anthropic: "Anthropic API",
  openai: "OpenAI API",
  google: "Google API",
  xai: "xAI API",
  "claude-code": "Claude Code CLI · your Claude plan",
  codex: "Codex CLI · your ChatGPT plan",
  "grok-build": "Grok Build CLI · your SuperGrok plan",
};

// Who made an AI run's decisions, what it used, and its public summary each year.
export function ModelCard({ run }: { run: Run }) {
  const m = run.model;
  if (!m) return null;
  const u = usage(run);
  const warnings = [...new Set(run.frames.flatMap((f) => f.metadata?.warnings ?? []))] as string[];
  const per = (x: number | null) => (x == null || !u.calls ? null : x / u.calls);
  return (
    <section className="model-card" id="model-card" aria-label="Model and usage">
      <dl>
        <div>
          <dt>Model</dt>
          <dd>
            {m.name}
            {m.id && m.id !== m.name ? <small> · reported {m.id}</small> : null}
          </dd>
        </div>
        <div>
          <dt>Provider</dt>
          <dd>
            {providers[m.provider ?? "ollama"] ?? m.provider}
            {m.cli ? <small> · {m.cli}</small> : null}
          </dd>
        </div>
        <div>
          <dt>Reasoning effort</dt>
          <dd>{m.effort ?? "provider default"}</dd>
        </div>
        <div>
          <dt>Calls</dt>
          <dd>
            {u.calls} · one per simulated year · {seconds(u.ms)} in all
          </dd>
        </div>
        <div>
          <dt>Tokens in</dt>
          <dd>
            {tokens(u.input)}
            {u.cached != null ? <small> · {tokens(u.cached)} from cache</small> : null}
          </dd>
        </div>
        <div>
          <dt>Tokens out</dt>
          <dd>
            {tokens(u.output)}
            <small>
              {" · "}
              {u.reasoning != null ? tokens(u.reasoning) + " reasoning" : "reasoning not reported separately"}
            </small>
          </dd>
        </div>
        <div>
          <dt>Per call</dt>
          <dd>
            {tokens(per(u.input))} in · {tokens(per(u.output))} out · {seconds(per(u.ms))}
          </dd>
        </div>
        <div>
          <dt>Prompt</dt>
          <dd>
            {run.promptDigest ? <code>{run.promptDigest.slice(0, 16)}…</code> : "not recorded"}
            {m.digest ? (
              <small>
                {" "}
                · model digest <code>{m.digest.slice(0, 12)}…</code>
              </small>
            ) : null}
          </dd>
        </div>
      </dl>
      {warnings.length > 0 && <p className="muted">Provider notes · {warnings.join(" · ")}</p>}
      <details>
        <summary>
          Each year · tokens, time and the model&apos;s public summary ({u.summaries} of {u.calls} years summarized)
        </summary>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Year</TableHead>
              <TableHead className="text-right">In</TableHead>
              <TableHead className="text-right">Out</TableHead>
              <TableHead className="text-right">Reasoning</TableHead>
              <TableHead className="text-right">Time</TableHead>
              <TableHead>Summary</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {run.frames.map((f) => (
              <TableRow key={f.year}>
                <TableCell className="tabular-nums">{f.year}</TableCell>
                <TableCell className="text-right tabular-nums">{tokens(f.metadata?.usage?.input)}</TableCell>
                <TableCell className="text-right tabular-nums">{tokens(f.metadata?.usage?.output)}</TableCell>
                <TableCell className="text-right tabular-nums">{tokens(f.metadata?.usage?.reasoning)}</TableCell>
                <TableCell className="text-right tabular-nums">{seconds(f.metadata?.ms)}</TableCell>
                <TableCell className="cell-text">{f.metadata?.summary ?? <span className="muted">none</span>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
      <p className="muted">
        Counts are what the provider reported. Reasoning tokens are part of output; cached tokens are part of input.
        Summaries are the model&apos;s public explanation of each year. Private reasoning is never requested or stored.
      </p>
    </section>
  );
}
