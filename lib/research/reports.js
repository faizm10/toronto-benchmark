// Benchmark reports: static pages in public/reports, written in plain language. Every number
// comes from a checked-in export in replays/ or from a non-AI baseline recomputed with the
// same engine, seed and settings. Quoted text is the operator's own public reason or summary.
// Regenerate with `npm run reports`; `npm test` fails when the pages are out of date.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { simulate, defaults, policies, version as current, versions, lineIds } from "../engine/simulator.js";
import { average, findings, summarize, usage } from "../engine/summary.js";
import { stories, modelName } from "./stories.js";

const ids = ["planner", "adaptive", "fixed"];
const benchSeeds = [42, 43, 44];

// ---------- formatting ----------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const whole = (x) => Math.round(x).toLocaleString("en-CA");
const one = (x) => (Math.round(x * 10) / 10).toFixed(1);
const money = (x) => (!Math.round(x) ? "$0" : Math.abs(x) >= 1000 ? "$" + (x / 1000).toFixed(1) + "B" : "$" + Math.round(x) + "M");
const kilo = (x) => (x >= 1e6 ? (x / 1e6).toFixed(2) + "M" : x >= 1000 ? (x / 1000).toFixed(1) + "k" : String(Math.round(x)));
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0) + "%";
const ordinal = (n) => {
  const t = n % 100;
  return n + (t >= 11 && t <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
};
const numbers = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const count = (n) => numbers[n] ?? String(n);
const plural = (n, w, ws = w + "s") => `${count(n)} ${n === 1 ? w : ws}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const date = (iso) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;
const quote = (s, n = 240) => {
  const t = String(s ?? "").trim().replace(/\s+/g, " ");
  return t ? "“" + esc(t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t) + "”" : "";
};
const short = (name) => name.split(" · ")[0];
const engineNo = (v) => v.match(/(\d+)$/)?.[1] ?? v;
const v4 = (run) => run.frames.every((f) => f.metrics.adjusted != null);
// What each engine added, in plain words, so a page can say what an older run lacks.
const added = {
  "toronto-capital-3": "the Ontario Line opening",
  "toronto-network-4": "rider choice, fares, track wear and borrowing",
  "toronto-network-5": "2021 Census residents and stop editing",
  "toronto-network-6": "Line 4 Sheppard",
};
const since = (v) => {
  const list = versions.slice(versions.indexOf(v) + 1).map((x) => added[x]).filter(Boolean);
  return list.length > 1 ? list.slice(0, -1).join("; ") + "; and " + list.at(-1) : list[0] ?? "";
};
const lineWords = (v) => {
  const ids = lineIds(v);
  return "Lines " + ids.slice(0, -1).join(", ") + " and " + ids.at(-1);
};

// ---------- what the numbers mean ----------
const measures = [
  ["completed", "Trips", "Weekday trips the network carried, against a goal of 20% more riders than today."],
  ["service", "Trains run", "Train trips that actually ran, against today's weekday timetable."],
  ["crowding", "Room on board", "100 means no line ran over capacity. Lower means more packed trains."],
  ["reliability", "Reliability", "How much planned service ran without breakdowns, weighted by riders."],
  ["finance", "Money", "100 means the operator never ended a year in the red."],
  ["maintenance", "Repairs", "How little repair work was left waiting. $1B of overdue work scores 0."],
];
const kinds = {
  new: "New line",
  extend: "Line extension",
  infill: "New station on Line 1 or 2",
  transfer: "Transfer link",
};
const providers = {
  "claude-code": "Claude Code CLI on a Claude plan, no API key",
  codex: "Codex CLI on a ChatGPT plan, no API key",
  "grok-build": "Grok Build CLI on a SuperGrok plan, no API key",
  anthropic: "Anthropic API",
  openai: "OpenAI API",
  google: "Google Gemini API",
  xai: "xAI API",
  ollama: "Ollama on this computer",
};
const verbs = {
  propose: "proposed",
  commit: "started building",
  cancel: "cancelled",
  pause: "paused",
  resume: "resumed",
  addstop: "added a stop to",
  dropstop: "closed a stop on",
  close: "closed",
  remove: "removed",
};
const happenings = {
  opened: "opened",
  "external opening": "the Ontario Line opened (outside the operator's control)",
  retirement: "trains retired on",
  paused: "work paused on",
};

const meanScore = (run, key) => run.frames.reduce((t, f) => t + (f.scores[key] ?? 0), 0) / run.frames.length;
const primary = (r) => (r.adjusted != null ? r.adjusted : r.overall);
const primaryText = (r) => (r.adjusted != null ? whole(r.adjusted) + " adjusted trips a day" : one(r.overall) + " out of 100");
const requests = (run) => run.frames.reduce((t, f) => t + f.log.length, 0);
const operator = (r) => (r.ai ? "AI model" : "Simple rule");

// Rank of `me` among rows on one value; ties share the better rank.
const rankOf = (rows, me, pick) => 1 + rows.filter((r) => pick(r) > pick(me) + 1e-9).length;

// ---------- page frame ----------
function page({ title, description, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<link rel="stylesheet" href="report.css" />
</head>
<body>
<!-- Generated by scripts/report.mjs from replays/*.json. Edit lib/research/reports.js, not this file. -->
${body}
</body>
</html>
`;
}

// `text` lists the columns that hold words; every other column is a number kept on one line.
const table = (head, rows, { cls = "", text = [0] } = {}) => {
  const at = (i) => (text.includes(i) ? ' class="t"' : "");
  return `<div class="scroll"><table${cls ? ` class="${cls}"` : ""}>
<thead><tr>${head.map((h, i) => `<th${at(i)}>${h}</th>`).join("")}</tr></thead>
<tbody>
${rows.map((r) => `<tr${r.me ? ' class="me"' : ""}>${r.cells.map((c, i) => `<td${at(i)}>${c}</td>`).join("")}</tr>`).join("\n")}
</tbody>
</table></div>`;
};

const video = (base, caption, media) =>
  media.has(base + "-demo.mp4")
    ? `<figure>
<video controls playsinline preload="metadata"${media.has(base + "-poster.jpg") ? ` poster="${base}-poster.jpg"` : ""}>
<source src="${base}-demo.mp4" type="video/mp4" />
Your browser cannot play this video. <a href="${base}-demo.mp4">Download the MP4</a>.
</video>
<figcaption>${esc(caption)} The recording is silent; its captions come from the run itself.</figcaption>
</figure>`
    : "";

const nav = (index) =>
  `<nav><a href="/simulation">Toronto simulator</a>${index ? "" : ` · <a href="index.html">All reports</a>`} · <a href="/">Research</a> · <a href="/research/methodology">Method</a></nav>`;

// ---------- one comparison field ----------
// Every operator that ran the same engine, settings and seed: the AI exports plus the three
// non-AI policies recomputed here.
function fields(net, hist, exports) {
  const groups = new Map();
  for (const e of exports.filter((e) => e.run.agent === "ai")) {
    const key = [e.run.version, JSON.stringify(e.run.config)].join("|");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  return [...groups.values()].map((list) => {
    const { version, config } = list[0].run;
    const base = ids.map((id) => simulate(net, hist, { ...config }, id, version));
    const files = new Map(list.map((e) => [e.run, e]));
    const rows = summarize([...list.map((e) => e.run), ...base], (r) => modelName(r, policies)).map((r) => ({
      ...r,
      file: files.get(r.run)?.file ?? null,
      base: files.get(r.run)?.base ?? null,
      page: files.get(r.run)?.page ?? null,
      scores: Object.fromEntries(measures.map(([k]) => [k, meanScore(r.run, k)])),
      requests: requests(r.run),
    }));
    return { version, config, rows };
  });
}

// ---------- model page ----------
function verdict(field, me) {
  const { rows } = field;
  const n = rows.length;
  const place = rows.indexOf(me) + 1;
  const rules = rows.filter((r) => !r.ai);
  const beaten = rules.filter((r) => primary(me) > primary(r));
  const bestRule = rules[0];
  const gap = primary(me) - primary(bestRule);
  const gapText = me.adjusted != null ? whole(Math.abs(gap)) + " adjusted trips a day" : one(Math.abs(gap)) + " points";
  const out = [];
  out.push(
    `<strong>It came ${ordinal(place)} of ${n}</strong> with ${primaryText(me)}. ` +
      (beaten.length === rules.length
        ? `That beat all ${count(rules.length)} simple rules, including the best one (${esc(bestRule.name)}) by ${gapText}.`
        : beaten.length
          ? `It beat ${count(beaten.length)} of the ${count(rules.length)} simple rules but finished ${gapText} behind the best one (${esc(bestRule.name)}).`
          : `Every simple rule did better. The best one (${esc(bestRule.name)}) was ${gapText} ahead.`),
  );
  const ranks = measures.map(([k, label]) => ({
    k,
    label,
    rank: rankOf(rows, me, (r) => r.scores[k]),
    value: me.scores[k],
    best: [...rows].sort((a, b) => b.scores[k] - a.scores[k])[0],
    spread: Math.max(...rows.map((r) => r.scores[k])) - Math.min(...rows.map((r) => r.scores[k])),
  }));
  const varied = ranks.filter((m) => m.spread > 0.05);
  if (varied.length) {
    // Strongest: best rank, then highest score. Weakest: furthest behind the leader on that score.
    const best = [...varied].sort((a, b) => a.rank - b.rank || b.value - a.value)[0];
    const behind = (m) => m.best.scores[m.k] - m.value;
    const worst = [...varied].sort((a, b) => behind(b) - behind(a))[0];
    out.push(
      `<strong>Strongest on ${best.label.toLowerCase()}:</strong> ${one(best.value)} out of 100, ${best.rank === 1 ? "the top score of all " + count(n) : ordinal(best.rank) + " of " + n}.`,
    );
    if (worst.k !== best.k && behind(worst) > 0.05)
      out.push(
        `<strong>Furthest behind on ${worst.label.toLowerCase()}:</strong> ${one(worst.value)} out of 100, against ${one(worst.best.scores[worst.k])} for ${esc(worst.best.name)} (${ordinal(worst.rank)} of ${n}).`,
      );
  }
  const projects = me.run.frames.at(-1).projects;
  const opened = projects.filter((p) => p.opened != null);
  out.push(
    opened.length
      ? `<strong>It opened ${plural(opened.length, "project")}</strong> and spent ${money(me.capitalSpent)} on construction and trains.`
      : `<strong>It opened no new lines or stations</strong>` + (me.capitalSpent ? ` and spent ${money(me.capitalSpent)} of capital.` : "."),
  );
  out.push(
    `<strong>The simulator refused ${whole(me.rejected)} of its ${whole(me.requests)} requests</strong> (${pct(me.rejected, me.requests)}). A refused request changes nothing.`,
  );
  return out;
}

function scorecard(field, me) {
  const { rows } = field;
  const n = rows.length;
  const lines = measures.map(([k, label, means]) => {
    const best = [...rows].sort((a, b) => b.scores[k] - a.scores[k])[0];
    return {
      cells: [
        `<strong>${label}</strong><span class="note">${esc(means)}</span>`,
        one(me.scores[k]),
        `${ordinal(rankOf(rows, me, (r) => r.scores[k]))} of ${n}`,
        best === me ? "This model" : `${one(best.scores[k])} · ${esc(short(best.name))}`,
      ],
    };
  });
  const top = [
    {
      me: true,
      cells: [
        `<strong>Overall</strong><span class="note">The plain average of the six scores below.</span>`,
        one(me.overall),
        `${ordinal(rankOf(rows, me, (r) => r.overall))} of ${n}`,
        ((top) => (top === me ? "This model" : `${one(top.overall)} · ${esc(short(top.name))}`))([...rows].sort((a, b) => b.overall - a.overall)[0]),
      ],
    },
  ];
  if (me.adjusted != null)
    top.unshift({
      me: true,
      cells: [
        `<strong>Adjusted trips a day</strong><span class="note">Weekday trips minus penalties for deficits, heavy debt, slow zones and repair backlog. This is the ranking measure.</span>`,
        whole(me.adjusted),
        `${ordinal(rankOf(rows, me, (r) => r.adjusted))} of ${n}`,
        rows[0] === me ? "This model" : `${whole(rows[0].adjusted)} · ${esc(short(rows[0].name))}`,
      ],
    });
  return table(["Measure", "Score", "Rank", "Best in this field"], [...top, ...lines], { cls: "card", text: [0, 3] });
}

function built(run) {
  const last = run.frames.at(-1);
  const projects = last.projects;
  if (!projects.length) return `<p>It did not propose any new lines or stations.</p>`;
  const peak = (p) => Math.max(0, ...run.frames.map((f) => f.projects.find((x) => x.id === p.id)?.completed ?? 0));
  const state = (p) => (p.opened != null ? String(p.opened) : p.stage === "rejected" ? "Refused" : p.stage[0].toUpperCase() + p.stage.slice(1));
  const rows = projects.map((p) => ({
    cells: [
      `<strong>${esc(p.name)}</strong><span class="note">${kinds[p.kind] ?? esc(p.kind)}${p.path && p.kind !== "transfer" ? ` · ${plural(p.path.filter((t) => !t.anchor).length, "new stop")}` : ""}</span>`,
      String(p.proposed ?? "—"),
      p.committed != null ? String(p.committed) : "—",
      state(p),
      p.paid || p.fleetPaid ? money((p.paid ?? 0) + (p.fleetPaid ?? 0)) : "—",
      p.expected != null ? whole(p.expected) : "—",
      p.opened != null ? whole(peak(p)) : "—",
      p.opened != null ? whole(p.completed) : "—",
    ],
  }));
  const opened = projects.filter((p) => p.opened != null);
  const over = opened.filter((p) => p.expected != null && peak(p) > p.expected);
  return (
    table(["Project", "Proposed", "Building from", "Opened", "Cost", "Expected trips a day", "Best year", `In ${last.year}`], rows) +
    `<p class="note">Cost is construction plus dedicated trains. “Expected” is the operator's own estimate when it proposed the project. Trips are simulated weekday trips on that project.${
      !opened.length
        ? ""
        : over.length === opened.length
          ? ` ${opened.length === 1 ? "The opened project" : opened.length === 2 ? "Both opened projects" : "All " + count(opened.length) + " opened projects"} beat ${opened.length === 1 ? "its" : "their"} estimate in ${opened.length === 1 ? "its" : "their"} best year.`
          : ` ${cap(count(over.length))} of the ${count(opened.length)} opened projects beat their estimate in their best year.`
    } Project geometry is conceptual.</p>`
  );
}

function refusals(run) {
  const bad = run.frames.flatMap((f) => f.log.filter((x) => x.status === "Rejected").map((x) => ({ ...x, year: f.year })));
  if (!bad.length) return `<p>The simulator accepted every request.</p>`;
  const groups = new Map();
  for (const x of bad) {
    const g = groups.get(x.decision) ?? { reason: x.decision, n: 0, first: x.year, types: new Set() };
    g.n++;
    g.types.add(x.request?.type);
    groups.set(x.decision, g);
  }
  const list = [...groups.values()].sort((a, b) => b.n - a.n || a.first - b.first);
  return (
    `<p>The simulator checks every request against the rules. It refused ${whole(bad.length)}, for ${plural(list.length, "reason")}. Most refusals are format or limit mistakes, and each one means the action simply did not happen that year.</p>` +
    table(
      ["Why it was refused", "Times", "Request type", "First time"],
      list.slice(0, 8).map((g) => ({ cells: [esc(g.reason), String(g.n), [...g.types].map(esc).join(", "), String(g.first)] })),
      { text: [0, 2] },
    ) +
    (list.length > 8 ? `<p class="note">${cap(plural(list.length - 8, "rarer reason"))} not shown.</p>` : "")
  );
}

function costs(run) {
  const u = usage(run);
  const m = run.model ?? {};
  const facts = [
    ["Model", esc(m.id ?? m.name ?? "unknown")],
    ["Ran through", esc(providers[m.provider] ?? m.provider ?? "unknown")],
    ...(m.cli ? [["Version", esc(m.cli)]] : []),
    ...(m.digest ? [["Model digest", `<code>${esc(m.digest.slice(0, 12))}…</code>`]] : []),
    ["Effort", esc(m.effort ?? "default")],
    ["Model calls", `${whole(u.calls)}, one per simulated year`],
  ];
  if (u.input != null) facts.push(["Input tokens", `${kilo(u.input)} in all · about ${kilo(u.input / u.calls)} per call` + (u.cached ? ` · ${kilo(u.cached)} read from cache` : "")]);
  if (u.output != null) facts.push(["Output tokens", `${kilo(u.output)} in all · about ${kilo(u.output / u.calls)} per call`]);
  facts.push(["Reasoning tokens", u.reasoning != null ? `${kilo(u.reasoning)} (counted inside output)` : "Not reported by this provider"]);
  facts.push(["Time", u.ms != null ? `${one(u.ms / 1000 / 60)} minutes in all · about ${one(u.ms / 1000 / u.calls)} s per call` : "Not recorded in this export"]);
  facts.push(["Prompt digest", run.promptDigest ? `<code>${esc(run.promptDigest.slice(0, 12))}…</code> (SHA-256 of the system prompt)` : "—"]);
  const sub = ["claude-code", "codex", "grok-build"].includes(m.provider);
  return (
    `<dl class="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` +
    `<p class="note">${
      sub
        ? "This run used a subscription CLI, so it has no per-token bill. The CLI cannot fix temperature or seed."
        : "Token counts are what the provider reported. Hosted providers bill by token at their own prices."
    } Only the public reasons and summaries the model returned are stored; private reasoning is never requested.</p>`
  );
}

function yearByYear(run) {
  const named = (f, id) => f.projects.find((p) => p.id === id)?.name ?? id;
  const rows = run.frames.map((f) => {
    const moves = f.log
      .filter((x) => verbs[x.request?.type] && x.status !== "Rejected")
      .map((x) => `${verbs[x.request.type]} ${esc(x.request.name ?? named(f, x.request.id))}`);
    const events = (f.events ?? [])
      .filter((e) => happenings[e.type])
      .map((e) =>
        e.type === "external opening"
          ? happenings[e.type]
          : e.type === "opened"
            ? `${esc(named(f, e.id))} opened`
            : `${happenings[e.type]} ${esc(named(f, e.id))}`,
      );
    const refused = f.log.filter((x) => x.status === "Rejected").length;
    const said = f.metadata?.summary;
    return {
      cells: [
        String(f.year),
        whole(f.metrics.completed),
        ...(v4(run) ? [whole(f.metrics.adjusted)] : []),
        money(f.cash ?? 0),
        `${f.log.length - refused}${refused ? ` <span class="bad">(${refused} refused)</span>` : ""}`,
        [...moves.map((m) => "It " + m), ...events.map((e) => e[0].toUpperCase() + e.slice(1))].join("; ") +
          (said ? `<span class="note">${quote(said, 300)}</span>` : ""),
      ],
    };
  });
  return table(
    ["Year", "Trips a day", ...(v4(run) ? ["Adjusted"] : []), "Cash", "Requests done", "What changed"],
    rows,
    { cls: "years", text: [v4(run) ? 6 : 5] },
  );
}

function caveats(field, me) {
  const ai = field.rows.filter((r) => r.ai);
  const efforts = [...new Set(ai.map((r) => r.run.model?.effort ?? "default"))];
  const out = [
    `This is one run on one seed (${field.config.seed}). The same model can make different choices on a rerun, so a small gap may not hold up.`,
  ];
  const next = field.rows[field.rows.indexOf(me) + 1];
  const prev = field.rows[field.rows.indexOf(me) - 1];
  const close = [prev, next].filter(Boolean).filter((r) => Math.abs(primary(r) - primary(me)) < (me.adjusted != null ? 10000 : 1));
  if (close.length)
    out.push(`The gap to ${close.map((r) => esc(r.name)).join(" and ")} is small: under ${me.adjusted != null ? "10,000 adjusted trips a day" : "one point"}.`);
  if (efforts.length > 1)
    out.push(`The AI models ran at different effort levels (${efforts.map(esc).join(", ")}), so some differences may come from effort rather than the model.`);
  if (field.version !== current)
    out.push(
      `This run used engine ${engineNo(field.version)}. Since then the engine has added ${since(field.version)} (current: engine ${engineNo(current)}), so these scores do not carry over to it.`,
    );
  out.push(
    "Scores are simulator outputs, not forecasts of how the real TTC would do. New lines and stations are conceptual sketches, and the Ontario Line is approximate, hand-placed geometry, not GTFS or a verified alignment.",
  );
  return `<ul>${out.map((x) => `<li>${x}</li>`).join("")}</ul>`;
}

function modelPage(field, me, media) {
  const run = me.run;
  const first = run.frames[0].year;
  const last = run.frames.at(-1).year;
  const m = run.model ?? {};
  const list = stories(run, short(me.name));
  const body = `${nav(false)}
<header>
<p class="kicker">Benchmark report · engine ${engineNo(field.version)}${field.version === current ? "" : " (earlier engine)"}</p>
<h1>${esc(me.name)}</h1>
<p class="lede">${esc(short(me.name))} ran a simulated Toronto subway for ${run.frames.length} years (${first}–${last}). It came <strong>${ordinal(field.rows.indexOf(me) + 1)} of ${field.rows.length}</strong> operators, against ${count(field.rows.filter((r) => r.ai).length - 1)} other AI ${field.rows.filter((r) => r.ai).length === 2 ? "model" : "models"} and ${count(field.rows.filter((r) => !r.ai).length)} simple rules that saw the same events and budget.</p>
<p class="meta">Engine <code>${esc(field.version)}</code> · seed ${field.config.seed} · default funding and growth · run ${esc(date(run.created) ?? "date not recorded")} · ${esc(providers[m.provider] ?? m.provider ?? "")} · effort ${esc(m.effort ?? "default")}</p>
</header>

<section>
<h2>The short version</h2>
<ul class="verdict">${verdict(field, me).map((x) => `<li>${x}</li>`).join("")}</ul>
</section>

${video(me.base, `A short walkthrough of ${short(me.name)}'s 30 years.`, media)}

<section>
<h2>Scorecard</h2>
<p>Each score is out of 100 and averaged over all ${run.frames.length} years. Higher is better.</p>
${scorecard(field, me)}
</section>

<section>
<h2>What it built</h2>
${built(run)}
</section>

${
  list.length
    ? `<section>
<h2>What happened</h2>
${list.map((s) => `<article class="story"><p class="kicker">${esc(String(s.year))}</p><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p></article>`).join("\n")}
<p class="note">Written from the export's numbers. Quotes are the model's own public reasons.</p>
</section>`
    : ""
}

<section>
<h2>Mistakes</h2>
${refusals(run)}
</section>

<section>
<h2>What it took to run</h2>
${costs(run)}
</section>

<section>
<details>
<summary><h2>Year by year</h2></summary>
${yearByYear(run)}
<p class="note">Trips are simulated weekday trips. Cash is the operating balance at the end of the year.</p>
</details>
</section>

<section>
<h2>Read with care</h2>
${caveats(field, me)}
</section>

<footer>
<p>Source: <code>replays/${esc(me.file)}</code>, the full export with every request, reason, refusal and price. Open it in the simulator under <strong>Load replay</strong>. The simple rules are recomputed with the same engine and seed. Formulas and limits are in the <a href="/research/methodology">methodology</a>.</p>
</footer>`;
  return page({
    title: `${short(me.name)} benchmark report`,
    description: `${me.name} on the Toronto subway benchmark: ${ordinal(field.rows.indexOf(me) + 1)} of ${field.rows.length}, ${primaryText(me)}.`,
    body,
  });
}

// ---------- index ----------
function leaderboard(field) {
  const adj = field.rows.every((r) => r.adjusted != null);
  return table(
    ["#", "Operator", adj ? "Adjusted trips a day" : "Overall score", "Trips a day", "Projects opened", "Capital spent", "Refused requests", "Model calls"],
    field.rows.map((r, i) => ({
      me: r.ai,
      cells: [
        String(i + 1),
        (r.page ? `<a href="${r.page}">${esc(r.name)}</a>` : esc(r.name)) + `<span class="note">${operator(r)}</span>`,
        adj ? whole(r.adjusted) : one(r.overall),
        whole(r.trips),
        String(r.built),
        money(r.capitalSpent),
        String(r.rejected),
        r.ai ? String(r.turns) : "—",
      ],
    })),
    { text: [1] },
  );
}

function cards(field, media) {
  const ai = field.rows.filter((r) => r.ai);
  return `<div class="cards">${ai
    .map((r) => {
      const opened = r.run.frames.at(-1).projects.filter((p) => p.opened != null).length;
      const img = media.has(r.base + "-poster.jpg") ? `<img src="${r.base}-poster.jpg" alt="Opening frame of ${esc(short(r.name))}'s replay video" loading="lazy" />` : "";
      return `<a class="card" href="${r.page}">${img}<strong>${esc(r.name)}</strong><span>${ordinal(field.rows.indexOf(r) + 1)} of ${field.rows.length} · ${primaryText(r)}</span><span>${plural(opened, "project")} opened · ${money(r.capitalSpent)} · ${r.rejected} refused</span></a>`;
    })
    .join("")}</div>`;
}

function baselines(net, hist, media, tried) {
  const runs = benchSeeds.flatMap((seed) => ids.map((id) => simulate(net, hist, { ...defaults, seed }, id)));
  const rows = average(summarize(runs, (r) => modelName(r, policies)));
  const what = {
    "Capital planner": "Follows a fixed build plan: two demand-led lines, an interchange and an infill station, plus routine repairs.",
    "Rule operator": "Adjusts service to crowding, repairs by backlog, replaces old trains and nudges the fare to balance the books.",
    "TTC baseline": "Keeps today's timetable and spends a fixed amount on repairs each year. Builds nothing.",
  };
  return `<section id="current">
<p class="kicker">Current engine · ${esc(current)}</p>
<h2>The bar to beat</h2>
<p>Engine ${engineNo(current)} runs ${lineWords(current)} with rider choice, fares, track wear, borrowing and new stops valued by where people live (2021 Census residents). ${tried ? "AI runs on this engine are listed above, one seed at a time." : "No AI model has run it yet."} These are the three simple rules ${tried ? "they are" : "it will be"} compared with, averaged over seeds ${benchSeeds.join(", ")}.</p>
${table(
  ["#", "Operator", "Adjusted trips a day", "Trips a day", "Penalties a day", "Projects opened", "Capital spent"],
  rows.map((r, i) => ({
    cells: [String(i + 1), `${esc(r.name)}<span class="note">${esc(what[r.name] ?? "")}</span>`, whole(r.adjusted), whole(r.trips), whole(r.penalty), one(r.built).replace(/\.0$/, ""), money(r.capitalSpent)],
  })),
  { text: [1] },
)}
<p class="note">Adjusted trips are weekday trips minus penalties for deficits, heavy debt, severe slow zones and repair backlog. Each figure is the mean of ${count(benchSeeds.length)} 30-year runs.</p>
${video("planner-v" + engineNo(current) + "-seed42", `The capital planner on engine ${engineNo(current)}, seed 42: it draws two lines toward the largest blocks of residents without a station, then adds a stop.`, media)}
<p>To add a model, run it on seeds ${benchSeeds.join(", ")} from <strong>New run</strong> in the simulator, save each export to <code>replays/</code>, and run <code>npm run reports</code>. See <a href="https://github.com/faizm10/toronto-benchmark/blob/main/CONTRIBUTING.md">CONTRIBUTING.md</a>.</p>
</section>`;
}

function indexPage(list, net, hist, media) {
  const sections = list
    .map((field) => {
      const ai = field.rows.filter((r) => r.ai);
      // One model: its own short version. Several: comparisons across them.
      const lines = ai.length === 1 ? verdict(field, ai[0]) : findings(field.rows).map(esc);
      return `<section>
<p class="kicker">Engine ${engineNo(field.version)}${field.version === current ? "" : " (earlier engine)"} · seed ${field.config.seed}</p>
<h2>${ai.length === 1 ? `How ${esc(ai[0].name)} did` : `How ${count(ai.length)} AI models did`}</h2>
<ul class="verdict">${lines.map((x) => `<li>${x}</li>`).join("")}</ul>
${cards(field, media)}
${leaderboard(field)}
<p class="note">${field.rows.every((r) => r.adjusted != null) ? "Ranked by adjusted trips a day." : "Ranked by the overall score: the average of six 0–100 scores over 30 years."} AI rows are highlighted. Each AI model ran once, on seed ${field.config.seed}${new Set(ai.map((r) => r.run.model?.effort)).size > 1 ? ", at different effort levels" : ""}, so read this as a demonstration rather than a firm ranking.${field.version !== current ? ` Engine ${engineNo(field.version)} predates ${since(field.version)}, so these scores are not comparable with engine ${engineNo(current)}.` : ""}</p>
</section>`;
    })
    .join("\n");
  const body = `${nav(true)}
<header>
<p class="kicker">Toronto subway benchmark</p>
<h1>Can an AI model run a subway?</h1>
<p class="lede">Each operator, either an AI model or a simple rule, runs a simulated version of Toronto's subway (${lineWords(current)}) for 30 years. Everyone gets the same budget, the same breakdowns and the same growth. We score how many trips people could make, how crowded and reliable the trains were, and whether the money and repairs held up.</p>
</header>

<section>
<h2>How a run works</h2>
<ol class="steps">
<li><strong>Read.</strong> Each simulated year, the operator gets a report: riders, crowding, train ages, repair backlog, cash and anything that went wrong.</li>
<li><strong>Decide.</strong> It replies with a short list of actions: change service, repair track, buy trains, move money, or propose and build new lines and stations.</li>
<li><strong>Check.</strong> The simulator checks every action against the rules. Anything invalid is refused and changes nothing.</li>
<li><strong>Score.</strong> After 30 years, each score is averaged over every year. The simple rules run the exact same scenario as a yardstick.</li>
</ol>
</section>

${sections}

${baselines(net, hist, media, list.some((f) => f.version === current))}

<section>
<h2>What the scores mean</h2>
<dl class="facts">${measures.map(([, label, means]) => `<dt>${label}</dt><dd>${esc(means)}</dd>`).join("")}<dt>Adjusted trips</dt><dd>Engine 4 and later: weekday trips minus penalties for deficits, heavy debt, severe slow zones and repair backlog. This is the ranking measure.</dd></dl>
</section>

<section>
<h2>Read with care</h2>
<ul>
<li>This is a simplified planning game, not a model of real TTC operations. Scores are simulator outputs, not forecasts.</li>
<li>${lineWords(current)} come from TTC GTFS schedules. New lines and stations are conceptual sketches. The Ontario Line is approximate, hand-placed geometry, not GTFS or a verified alignment.</li>
<li>Census residents show where people live, not where they ride or work.</li>
<li>Only decisions a model actually returned are credited to it. A failed call stops the run; it is never filled in by a rule.</li>
</ul>
</section>

<footer>
<p>Every number on these pages comes from the exports in <code>replays/</code> or from the simple rules rerun with the same engine and seed. Regenerate with <code>npm run reports</code>. Formulas and limits are in the <a href="/research/methodology">methodology</a>.</p>
</footer>`;
  return page({
    title: "Toronto subway benchmark",
    description: "Plain-language benchmark reports: AI models and simple rules running a simulated Toronto subway for 30 years.",
    body,
  });
}

// ---------- entry points ----------
// Pure: data in, { "index.html": html, "<base>.html": html, ... } out.
export function buildReports({ net, hist, exports, media = new Set() }) {
  const seen = exports.reduce((m, e) => m.set(e.base, (m.get(e.base) ?? 0) + 1), new Map());
  const named = exports.map((e) => ({ ...e, page: seen.get(e.base) > 1 ? `${e.base}-seed${e.run.config.seed}.html` : e.base + ".html" }));
  // Current engine first, then earlier engines, newest first.
  const list = fields(net, hist, named).sort(
    (a, b) => (b.version === current) - (a.version === current) || b.version.localeCompare(a.version) || a.config.seed - b.config.seed,
  );
  const out = { "index.html": indexPage(list, net, hist, media) };
  for (const field of list) for (const r of field.rows.filter((r) => r.ai)) out[r.page] = modelPage(field, r, media);
  return out;
}

// Reads the checked-in data, exports and media names from disk.
export function loadReports(root = process.cwd()) {
  const read = (p) => JSON.parse(readFileSync(path.join(root, "public", "data", p), "utf8"));
  const dir = path.join(root, "replays");
  const exports = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((file) => ({ file, base: file.replace(/-seed\d+\.json$/, "").replace(/\.json$/, ""), run: JSON.parse(readFileSync(path.join(dir, file), "utf8")).current }))
    .filter((e) => e.run?.agent === "ai");
  const media = new Set(readdirSync(path.join(root, "public", "reports")).filter((f) => /\.(mp4|jpg)$/.test(f)));
  return buildReports({ net: { ...read("network.json"), census: read("demand.json") }, hist: read("incidents.json"), exports, media });
}
