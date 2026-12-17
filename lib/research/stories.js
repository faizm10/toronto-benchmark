// Story detectors for the research write-up. Each one reads a single exported run and
// returns a short, factual story built only from numbers and public reasons in that export,
// or null when the run has nothing to say on that theme. No text here is model-generated
// except quoted public reasons, which are attributed to the operator that wrote them.

const whole = (x) => Math.round(x).toLocaleString("en-CA");
const money = (x) => (Math.abs(x) >= 1000 ? "$" + (x / 1000).toFixed(1) + "B" : "$" + Math.round(x) + "M");
const dollars = (x) => "$" + x.toFixed(2);
const quote = (s) => (s ? "“" + String(s).trim().replace(/\s+/g, " ").slice(0, 220) + "”" : "");
const series = (run, label, pick, unit) => ({
  label,
  unit,
  years: run.frames.map((f) => f.year),
  values: run.frames.map((f) => pick(f) ?? 0),
});
const peakOf = (values) => values.reduce((b, v, i) => (v > values[b] ? i : b), 0);
const requests = (run, type) =>
  run.frames.flatMap((f) => f.log.filter((x) => x.request?.type === type).map((x) => ({ ...x, year: f.year })));
const v4 = (run) => run.frames[0]?.metrics?.adjusted != null;

// The systems idea each story illustrates, keyed to the five ideas on the page.
export const ideas = {
  budget: "Everything shares one budget",
  delay: "Consequences arrive late",
  decay: "Standing still is not standing still",
  learn: "Some rules only show up in the data",
  tradeoff: "Every fix costs someone",
};

function slowZones(run, who) {
  if (!v4(run)) return null;
  const s = series(run, "Slow zones on Lines 1 and 2", (f) => f.metrics.slowZones, "sections");
  const i = peakOf(s.values);
  const peak = s.values[i];
  if (!peak) return null;
  const jobs = requests(run, "track").filter((x) => x.status === "Completed");
  const last = s.values.at(-1);
  const lines = run.frames[i].lines.map((l) => ({
    line: l.line,
    sections: (l.track ?? []).map((t, k) => (t.condition < 40 ? k : -1)).filter((k) => k >= 0),
  }));
  return {
    key: "slow",
    idea: "decay",
    year: run.frames[i].year,
    title: `Slow zones peaked at ${peak} in ${run.frames[i].year}`,
    body:
      `Track keeps wearing whether or not anyone touches it. ${who} renewed ${jobs.length} track section${jobs.length === 1 ? "" : "s"} over the run, ` +
      `yet ${peak} section${peak === 1 ? " was" : "s were"} below the slow-zone threshold in ${run.frames[i].year}. ` +
      (last ? `${last} remained in ${run.frames.at(-1).year}.` : `None remained by ${run.frames.at(-1).year}.`),
    chart: s,
    map: { kind: "sections", lines },
  };
}

function fareMove(run, who) {
  if (!v4(run)) return null;
  const moves = requests(run, "fare").filter((x) => x.status === "Completed");
  if (!moves.length) return null;
  const big = [...moves].sort((a, b) => Math.abs(b.request.amount) - Math.abs(a.request.amount) || a.year - b.year)[0];
  const i = run.frames.findIndex((f) => f.year === big.year);
  const before = run.frames[i - 1] ?? run.frames[i];
  const after = run.frames[Math.min(i + 2, run.frames.length - 1)];
  const f = run.frames[i];
  const dir = big.request.amount > 0 ? "raised" : "cut";
  return {
    key: "fare",
    idea: "tradeoff",
    year: big.year,
    title: `${who} ${dir} the average fare to ${dollars(f.metrics.fare)} in ${big.year}`,
    body:
      `It changed the fare ${moves.length} time${moves.length === 1 ? "" : "s"} in all. ` +
      `Around the ${big.year} change, the subway's share of commuters went from ${before.metrics.share.toFixed(1)}% to ${after.metrics.share.toFixed(1)}% ` +
      `by ${after.year}, and fare revenue from ${money(before.revenue)} to ${money(after.revenue)} a year. ` +
      (big.request.reason ? `Its public reason: ${quote(big.request.reason)}` : ""),
    chart: series(run, "Average fare", (x) => x.metrics.fare, "CAD"),
  };
}

function closures(run, who) {
  if (!v4(run)) return null;
  const jobs = requests(run, "track").filter((x) => x.status === "Completed");
  if (!jobs.length) return null;
  const weekend = jobs.filter((x) => x.request.method === "weekend").length;
  const overnight = jobs.length - weekend;
  const s = series(run, "Weekday trips lost to weekend closures", (f) => f.metrics.closureLoss, "trips");
  const i = peakOf(s.values);
  return {
    key: "closures",
    idea: "tradeoff",
    year: run.frames[i].year,
    title: `${weekend} weekend closure${weekend === 1 ? "" : "s"}, ${overnight} overnight job${overnight === 1 ? "" : "s"}`,
    body:
      `Weekend work is cheaper but closes the line, and some riders do not come back. Overnight work costs more and keeps trains running. ` +
      (s.values[i]
        ? `${who}'s most disruptive year was ${run.frames[i].year}, when weekend work cost about ${whole(s.values[i])} trips a weekday.`
        : `${who} never closed a line for weekend work.`),
    chart: s,
  };
}

function debt(run, who) {
  if (!v4(run)) return null;
  const loans = requests(run, "borrow").filter((x) => x.status === "Completed");
  if (!loans.length) return null;
  const s = series(run, "Debt at year end", (f) => f.metrics.debt, "CAD M");
  const i = peakOf(s.values);
  const paid = run.frames.reduce((t, f) => t + (f.metrics.debtService ?? 0), 0);
  return {
    key: "debt",
    idea: "delay",
    year: run.frames[i].year,
    title: `Borrowed ${money(loans.reduce((t, x) => t + x.request.amount, 0))}, peaking at ${money(s.values[i])} owed`,
    body:
      `${who} took ${loans.length} loan${loans.length === 1 ? "" : "s"}. Repayments start the year after borrowing, often before anything opens. ` +
      `Over the run it paid ${money(paid)} in interest and principal from operating funds, and ${s.values.at(-1) > 0.5 ? "owed " + money(s.values.at(-1)) + " at the end" : "had repaid it all by the end"}.`,
    chart: s,
  };
}

function expansion(run, who) {
  const last = run.frames.at(-1);
  const built = last.projects.filter((p) => p.opened != null).sort((a, b) => a.opened - b.opened);
  if (!built.length) {
    const proposed = last.projects.filter((p) => p.stage !== "rejected");
    return proposed.length
      ? {
          key: "expansion",
          idea: "delay",
          year: proposed[0].proposed,
          title: `${who} proposed ${proposed.length} project${proposed.length === 1 ? "" : "s"} but opened none`,
          body: `Its plans stopped at ${[...new Set(proposed.map((p) => p.stage))].join(", ")}.`,
        }
      : null;
  }
  const p = built[0];
  const why = requests(run, "propose").find((x) => x.request.id === p.id)?.request.reason;
  const s = series(run, p.name + " · weekday trips", (f) => f.projects.find((x) => x.id === p.id)?.completed, "trips");
  return {
    key: "expansion",
    idea: "delay",
    year: p.firstService ?? p.opened,
    title: p.firstService
      ? `${p.name}: proposed in ${p.proposed}, carrying riders in ${p.firstService}`
      : `${p.name} opened in ${p.opened} but never ran trains`,
    body:
      `${who} proposed ${p.name} in ${p.proposed}${p.committed ? ", committed in " + p.committed : ""} and paid ${money(p.paid)} for construction. ` +
      `It opened in ${p.opened}` +
      (p.firstService ? ` and started service in ${p.firstService}. ` : ". ") +
      `By ${last.year} it carried ${whole(p.completed)} trips a weekday. ` +
      (built.length > 1 ? `${built.length - 1} more project${built.length > 2 ? "s" : ""} opened later. ` : "") +
      (why ? `Its public reason: ${quote(why)}` : ""),
    chart: s,
    map: { kind: "project", path: p.path.map((t) => t.xy) },
  };
}

// Engine 5: stops added to or closed on the operator's own lines.
function stopEdits(run, who) {
  const edits = run.frames.flatMap((f) =>
    f.log
      .filter((x) => ["addstop", "dropstop"].includes(x.request?.type) && x.status !== "Rejected")
      .map((x) => ({ ...x, year: f.year })),
  );
  if (!edits.length) return null;
  const added = edits.filter((x) => x.request.type === "addstop");
  const first = edits[0];
  const last = run.frames.at(-1);
  const p = last.projects.find((x) => x.id === first.request.id);
  const stop = first.request.type === "addstop" ? p?.path.find((t) => t.name === first.request.stop?.name) : null;
  return {
    key: "stops",
    idea: "learn",
    year: first.year,
    title: `${who} added ${added.length} stop${added.length === 1 ? "" : "s"} and closed ${edits.length - added.length} on its own lines`,
    body:
      `The first change was in ${first.year}: ${first.effect.replace(/\.$/, "")}. ` +
      (p ? `By ${last.year}, ${p.name} had ${p.path.length} stops and carried ${whole(p.completed)} trips a weekday. ` : "") +
      (first.request.reason ? `Its public reason: ${quote(first.request.reason)}` : ""),
    ...(p ? { chart: series(run, p.name + " · weekday trips", (f) => f.projects.find((x) => x.id === p.id)?.completed, "trips") } : {}),
    ...(p && p.path ? { map: { kind: "project", path: p.path.map((t) => t.xy) } } : {}),
    ...(stop ? { opens: stop.from } : {}),
  };
}

function crowding(run, who) {
  const s = series(run, "Busiest line, demand ÷ capacity", (f) => f.metrics.crowding, "%");
  const i = peakOf(s.values);
  const f = run.frames[i];
  const where = [...f.lines.map((l) => ({ name: "Line " + l.line, p: l.pressure })), ...f.projects.map((p) => ({ name: p.name, p: p.pressure ?? 0 }))].sort(
    (a, b) => b.p - a.p,
  )[0];
  return {
    key: "crowding",
    idea: "budget",
    year: f.year,
    title: `Crowding peaked at ${Math.round(s.values[i])}% of capacity in ${f.year}`,
    body:
      `The busiest part of ${who}'s network that year was ${where.name}. ` +
      (s.values[i] > 100
        ? "Above 100%, more people want to ride than the trains can carry."
        : "It stayed under capacity, leaving room for growth."),
    chart: s,
  };
}

function maintenance(run, who) {
  const s = series(run, "Maintenance backlog", (f) => f.metrics.backlog, "CAD M");
  const spent = requests(run, "repair").reduce((t, x) => t + (x.cost ?? 0), 0);
  const first = s.values[0],
    last = s.values.at(-1);
  return {
    key: "maintenance",
    idea: "decay",
    year: run.frames.at(-1).year,
    title: `Repair backlog went from ${money(first)} to ${money(last)}`,
    body: `${who} spent ${money(spent)} on core-line repairs over ${run.frames.length} years. Wear adds new work every year, faster on older trains and busier service.`,
    chart: s,
  };
}

function rejections(run, who) {
  const bad = run.frames.flatMap((f) => f.log.filter((x) => x.status === "Rejected").map((x) => ({ ...x, year: f.year })));
  if (!bad.length) return null;
  const count = new Map();
  for (const x of bad) count.set(x.decision, (count.get(x.decision) ?? 0) + 1);
  const [reason, n] = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  const chart = series(run, "Rejected requests", (f) => f.log.filter((x) => x.status === "Rejected").length, "requests");
  return {
    key: "rejections",
    idea: "learn",
    year: chart.years[peakOf(chart.values)],
    title: `${bad.length} request${bad.length === 1 ? " was" : "s were"} rejected`,
    body: `The simulator refuses requests that break the rules and changes nothing. ${who}'s most common refusal (${n} time${n === 1 ? "" : "s"}): ${quote(reason)}`,
    chart,
  };
}

// Up to five stories per run, most specific first.
export function stories(run, who, limit = 5) {
  const order = v4(run)
    ? [stopEdits, slowZones, fareMove, closures, debt, expansion, crowding, maintenance, rejections]
    : [expansion, maintenance, crowding, rejections];
  return order
    .map((d) => d(run, who))
    .filter(Boolean)
    .slice(0, limit);
}

// Display name for an exported run: model and effort, or the non-AI policy name.
export function modelName(run, policies) {
  if (run.agent !== "ai") return policies[run.agent] ?? run.agent;
  const raw = run.model?.name ?? "AI model";
  const pretty = raw.startsWith("gpt-")
    ? "GPT-" + raw.slice(4).split("-").map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join(" ")
    : raw
        .split("-")
        .reduce((out, w) => (/^\d+$/.test(w) && /\d$/.test(out.at(-1) ?? "") ? [...out.slice(0, -1), out.at(-1) + "." + w] : [...out, w]), [])
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(" ");
  return pretty + (run.model?.effort ? " · " + run.model.effort + " effort" : "");
}
