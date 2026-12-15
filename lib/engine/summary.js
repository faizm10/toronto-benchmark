// Benchmark summary: one row of plain numbers per run, plus short findings built only
// from those numbers. Runs must share config and engine version to be compared.
const avg = (frames, pick) => frames.reduce((t, f) => t + pick(f), 0) / (frames.length || 1);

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
  };
}

// Sorted best first by overall score. `name` turns a run into a display label.
export function summarize(runs, name) {
  return runs
    .map((run) => ({ run, name: name(run), ai: run.agent === "ai", ...row(run) }))
    .sort((a, b) => b.overall - a.overall);
}

const one = (x) => Math.round(x * 10) / 10;
const whole = (x) => Math.round(x).toLocaleString("en-CA");

export function findings(rows) {
  const ai = rows.filter((r) => r.ai);
  if (!ai.length) return [];
  const out = [];
  const best = ai[0];
  out.push(`${best.name} had the best AI score: ${one(best.overall)} out of 100.`);
  const builder = [...ai].sort((a, b) => b.extra - a.extra || b.built - a.built)[0];
  out.push(
    builder.built
      ? `${builder.name} built the most useful new lines: ${builder.built} opened, adding about ${whole(builder.extra)} trips a day on average.`
      : "No AI model opened a new line.",
  );
  const planner = rows.find((r) => r.run.agent === "planner");
  if (planner) {
    const beat = ai.filter((r) => r.overall > planner.overall);
    out.push(
      beat.length
        ? `${beat.length} of ${ai.length} AI models scored higher than the scripted capital planner (${one(planner.overall)}).`
        : `No AI model scored higher than the scripted capital planner (${one(planner.overall)}).`,
    );
  }
  const careless = [...ai].sort((a, b) => b.rejected - a.rejected)[0];
  if (careless.rejected)
    out.push(`${careless.name} had the most rejected requests: ${careless.rejected} over ${careless.run.frames.length} years.`);
  return out;
}
