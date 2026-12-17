// Benchmark summary: one row of plain numbers per run, plus short findings built only
// from those numbers. Runs must share config and engine version to be compared.
const avg = (frames, pick) => frames.reduce((t, f) => t + pick(f), 0) / (frames.length || 1);

// What a model run used: calls, tokens by kind and wall time, as the provider reported them.
// A field is null when no call reported it (subscription CLIs, for example, report no
// reasoning split). Reasoning is part of output and cached is part of input.
export function usage(run) {
  const calls = run.frames.filter((f) => f.metadata?.model);
  const total = (k) => (calls.some((f) => f.metadata?.usage?.[k] != null) ? calls.reduce((t, f) => t + (f.metadata?.usage?.[k] ?? 0), 0) : null);
  const ms = calls.some((f) => f.metadata?.ms != null) ? calls.reduce((t, f) => t + (f.metadata?.ms ?? 0), 0) : null;
  return {
    calls: calls.length,
    input: total("input"),
    cached: total("cached"),
    output: total("output"),
    reasoning: total("reasoning"),
    ms,
    summaries: calls.filter((f) => f.metadata?.summary).length,
    years: calls.map((f) => ({ year: f.year, ...(f.metadata?.usage ?? {}), ms: f.metadata?.ms ?? null })),
  };
}

export function row(run) {
  const frames = run.frames;
  const last = frames.at(-1);
  return {
    overall: avg(frames, (f) => {
      const s = Object.values(f.scores);
      return s.reduce((a, b) => a + b, 0) / (s.length || 1);
    }),
    trips: avg(frames, (f) => f.metrics.completed),
    built: (last?.projects ?? []).filter((p) => p.opened != null).length,
    extra: avg(frames, (f) => f.metrics.additional ?? 0),
    capitalSpent: frames.reduce((t, f) => t + (f.metrics.capitalSpent ?? 0), 0),
    rejected: frames.reduce((t, f) => t + f.log.filter((a) => a.status === "Rejected").length, 0),
    // Engine 4: adjusted trips per weekday averaged over all years, and its penalties.
    adjusted: frames.every((f) => f.metrics.adjusted != null) && frames.length ? avg(frames, (f) => f.metrics.adjusted) : null,
    penalty: avg(frames, (f) => f.metrics.penalty ?? 0),
    // Model calls and reported tokens. Subscription CLIs may not report tokens.
    turns: frames.filter((f) => f.metadata?.model).length,
    reasoning: usage(run).reasoning,
    ms: usage(run).ms,
    tokens: frames.some((f) => f.metadata?.usage)
      ? frames.reduce((t, f) => t + (f.metadata?.usage?.input ?? 0) + (f.metadata?.usage?.output ?? 0), 0)
      : null,
    output: frames.some((f) => f.metadata?.usage)
      ? frames.reduce((t, f) => t + (f.metadata?.usage?.output ?? 0), 0)
      : null,
  };
}
// Engine 4 ranks by adjusted trips; earlier engines by the 0–100 overall score.
export const ranked = (rows) => rows.length > 0 && rows.every((r) => r.adjusted != null);
const key = (r, adjusted) => (adjusted ? r.adjusted : r.overall);

// Sorted best first by overall score. `name` turns a run into a display label.
export function summarize(runs, name) {
  const rows = runs.map((run) => ({ run, name: name(run), ai: run.agent === "ai", ...row(run) }));
  const adjusted = ranked(rows);
  return rows.sort((a, b) => key(b, adjusted) - key(a, adjusted));
}

// Several seeds per operator: mean of each numeric field, keeping the per-run rows.
export function average(rows) {
  const groups = new Map();
  for (const r of rows) {
    const k = r.name;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const out = [...groups.values()].map((list) => {
    const mean = (f) => (list.every((r) => r[f] != null) ? list.reduce((t, r) => t + r[f], 0) / list.length : null);
    return {
      ...list[0],
      runs: list,
      seeds: list.map((r) => r.run.config.seed),
      ...Object.fromEntries(["overall", "trips", "built", "extra", "capitalSpent", "rejected", "adjusted", "penalty", "turns", "tokens", "output", "reasoning", "ms"].map((f) => [f, mean(f)])),
    };
  });
  const adjusted = ranked(out);
  return out.sort((a, b) => key(b, adjusted) - key(a, adjusted));
}

const one = (x) => Math.round(x * 10) / 10;
const whole = (x) => Math.round(x).toLocaleString("en-CA");

export function findings(rows) {
  const ai = rows.filter((r) => r.ai);
  if (!ai.length) return [];
  const out = [];
  const best = ai[0];
  out.push(
    best.adjusted != null
      ? `${best.name} had the best AI score: ${whole(best.adjusted)} adjusted trips per weekday.`
      : `${best.name} had the best AI score: ${one(best.overall)} out of 100.`,
  );
  const builder = [...ai].sort((a, b) => b.extra - a.extra || b.built - a.built)[0];
  out.push(
    builder.built
      ? `${builder.name} built the most useful new lines: ${builder.built} opened, adding about ${whole(builder.extra)} trips a day on average.`
      : "No AI model opened a new line.",
  );
  const planner = rows.find((r) => r.run.agent === "planner");
  if (planner) {
    const adj = planner.adjusted != null;
    const beat = ai.filter((r) => (adj ? r.adjusted > planner.adjusted : r.overall > planner.overall));
    const bar = adj ? whole(planner.adjusted) + " adjusted trips" : one(planner.overall);
    out.push(
      beat.length
        ? `${beat.length} of ${ai.length} AI models scored higher than the scripted capital planner (${bar}).`
        : `No AI model scored higher than the scripted capital planner (${bar}).`,
    );
  }
  const careless = [...ai].sort((a, b) => b.rejected - a.rejected)[0];
  if (careless.rejected)
    out.push(`${careless.name} had the most rejected requests: ${careless.rejected} over ${careless.run.frames.length} years.`);
  return out;
}
