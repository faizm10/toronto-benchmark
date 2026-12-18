// Records a short, silent, captioned replay video of one exported run.
//
//   npm run dev                       # in another terminal
//   node scripts/record.mjs replays/opus-5-5-low-seed42.json   # a saved export
//   node scripts/record.mjs --policy planner                   # a non-AI policy, default scenario
//
// Options: --out <dir> (default public/reports), --name <basename> (default from the file),
// --speed 1|2|4 (default 2), URL=http://127.0.0.1:3000. Needs local Chrome and ffmpeg.
// Captions come only from the export: openings, fares, loans, proposals, track work and
// rejected requests. The recording never calls a model.
import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaults, policies, simulate, version } from "../lib/engine/simulator.js";
import { modelName } from "../lib/research/stories.js";

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes("--" + k) ? args[args.indexOf("--" + k) + 1] : d);
const file = args.find((a) => a.endsWith(".json"));
const policy = opt("policy");
if (!file && !policies[policy]) {
  console.error(
    "Usage: node scripts/record.mjs <export.json> | --policy planner|adaptive|fixed\n" +
      "       [--out dir] [--name base] [--speed 1|2|4]",
  );
  process.exit(1);
}
const base = process.env.URL || "http://127.0.0.1:3000";
const out = opt("out", "public/reports");
const speed = +opt("speed", 2);
let run;
if (file) {
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  run = saved.current ?? saved;
} else {
  // A built-in non-AI policy on the default scenario, recomputed exactly as the app does.
  const read = (p) => JSON.parse(fs.readFileSync(path.join("public", "data", p), "utf8"));
  run = simulate({ ...read("network.json"), census: read("demand.json") }, read("incidents.json"), defaults, policy, version);
}
const name = opt(
  "name",
  file ? path.basename(file).replace(/-seed\d+\.json$/, "").replace(/\.json$/, "") : `${policy}-${version.replace(/^toronto-[a-z]+-/, "v")}-seed${run.config.seed}`,
);
const who = modelName(run, policies);
const ffmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
if (!ffmpeg) {
  console.error("ffmpeg not found on PATH");
  process.exit(1);
}

// One caption per year, from the exported frame only.
const money = (x) => (x >= 1000 ? "$" + (x / 1000).toFixed(1) + "B" : "$" + Math.round(x) + "M");
const named = (f, id) => f.projects.find((p) => p.id === id)?.name ?? id;
function caption(f) {
  const bits = [];
  for (const e of f.events)
    if (e.type === "external opening") bits.push("Ontario Line opens (seeded)");
    else if (e.type === "opened") bits.push(named(f, e.id) + " opens");
  for (const x of f.log) {
    if (x.status === "Rejected") continue;
    const r = x.request ?? {};
    if (r.type === "fare") bits.push("Fare → $" + f.metrics.fare.toFixed(2));
    if (r.type === "borrow") bits.push("Borrows " + money(r.amount));
    if (r.type === "propose") bits.push("Proposes " + (r.name ?? r.id));
    if (r.type === "commit") bits.push("Commits to " + named(f, r.id));
    if (r.type === "dispatch") bits.push("Starts service on " + named(f, r.id));
    if (r.type === "addstop") bits.push("Adds " + (r.stop?.name ?? "a stop") + " to " + named(f, r.id));
    if (r.type === "dropstop") bits.push("Closes a stop on " + named(f, r.id));
  }
  const weekend = f.log.filter((x) => x.status !== "Rejected" && x.request?.type === "track" && x.request.method === "weekend").length;
  if (weekend) bits.push(weekend + " weekend closure" + (weekend > 1 ? "s" : ""));
  const rejected = f.log.filter((x) => x.status === "Rejected").length;
  if (rejected) bits.push(rejected + " rejected");
  const score =
    f.metrics.adjusted != null
      ? "Adjusted trips " + Math.round(f.metrics.adjusted).toLocaleString("en-CA") + " · slow zones " + f.metrics.slowZones
      : "Completed trips " + Math.round(f.metrics.completed).toLocaleString("en-CA");
  const routine = f.log.filter((x) => x.status !== "Rejected").length;
  const quiet = routine ? ` · ${routine} routine request${routine > 1 ? "s" : ""}` : " · no changes";
  return { head: f.year + (bits.length ? " · " + bits.slice(0, 3).join(" · ") : quiet), score };
}
const captions = Object.fromEntries(run.frames.map((f) => [f.year, caption(f)]));
const last = run.frames.at(-1).year;
const effort = run.model?.effort ? `Effort ${run.model.effort} · ` : "";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ttc-record-"));
const browser = await chromium.launch({ channel: "chrome" });
const size = { width: 1280, height: 800 };
const context = await browser.newContext({ viewport: size, recordVideo: { dir: tmp, size }, colorScheme: "dark" });
// Saved AI runs load from browser storage; non-AI runs are recomputed by the app itself.
await context.addInitScript(
  ([key, list]) => {
    try {
      localStorage.setItem(key, list);
    } catch {}
  },
  [run.version + "-runs", JSON.stringify(run.agent === "ai" ? [run] : [])],
);
const page = await context.newPage();
page.setDefaultTimeout(30000);
await page.goto(new URL("/simulation", base).href);
await page.waitForSelector("#timeline .scrub__tick");

// Pick the run: same seed group, then the operator's option.
const chosen = await page.evaluate(
  ({ seed, label, legacy }) => {
    const groups = [...document.querySelectorAll("#run optgroup")].filter(
      (g) => g.label.startsWith("Seed " + seed + " ") && g.label.includes(" · v") === legacy,
    );
    const option = groups.flatMap((g) => [...g.querySelectorAll("option")]).find((o) => o.textContent.includes(label));
    return option?.value ?? null;
  },
  {
    seed: run.config.seed,
    label: run.agent === "ai" ? run.model.name : policies[run.agent],
    legacy: run.version !== version,
  },
);
if (chosen == null) throw Error("Run not found in the picker. Check the engine version and URL.");
await page.selectOption("#run", chosen);
for (let i = 0; i < 3 && (await page.innerText("#speed")) !== speed + "×"; i++) await page.click("#speed");

// Title card, then captions driven by the year shown in the dock.
await page.addStyleTag({
  content: `
  #rec-title{position:fixed;inset:0;z-index:99;display:grid;place-content:center;gap:10px;text-align:center;background:#0b0d12;color:#f2f4f7;font:600 40px/1.15 system-ui;letter-spacing:-.02em}
  #rec-title small{font:500 18px system-ui;color:#a0a8b8}
  #rec-title em{font:400 13px system-ui;color:#6b7385;font-style:normal}
  #rec-cap{position:fixed;left:50%;top:70px;translate:-50% 0;z-index:98;max-width:760px;padding:10px 16px;border-radius:12px;background:rgb(11 13 18/.86);color:#f2f4f7;font:600 18px/1.3 system-ui;text-align:center;box-shadow:0 8px 24px rgb(0 0 0/.35)}
  #rec-cap small{display:block;margin-top:3px;font:500 13px system-ui;color:#a0a8b8}`,
});
await page.evaluate(
  ({ who, effort, seed, years }) => {
    const t = document.createElement("div");
    t.id = "rec-title";
    t.innerHTML = `<div>${who.split(" · ")[0]} runs the TTC subway</div><small>${effort}seed ${seed} · ${years} simulated years · one decision per year</small><em>Simulator outputs, not forecasts. Expansion geometry is conceptual.</em>`;
    document.body.append(t);
  },
  { who, effort, seed: run.config.seed, years: run.frames.length },
);
await page.waitForTimeout(3200);
await page.evaluate((captions) => {
  document.getElementById("rec-title")?.remove();
  const cap = document.createElement("div");
  cap.id = "rec-cap";
  document.body.append(cap);
  const show = () => {
    const year = parseInt(document.querySelector("#runname")?.textContent ?? "", 10);
    const c = captions[year];
    if (c) cap.innerHTML = c.head + "<small>" + c.score + "</small>";
  };
  new MutationObserver(show).observe(document.querySelector("#runname"), { subtree: true, characterData: true, childList: true });
  show();
}, captions);
await page.click("#play");
await page.waitForFunction((y) => document.querySelector("#runname")?.textContent.startsWith(String(y)), last, {
  timeout: (run.frames.length * 1600) / speed + 10000,
});
await page.waitForTimeout(2500);
const video = page.video();
await context.close();
await browser.close();
const webm = await video.path();

fs.mkdirSync(out, { recursive: true });
const mp4 = path.join(out, name + "-demo.mp4");
const poster = path.join(out, name + "-poster.jpg");
// Drop the first second of page load, encode small H.264 without audio.
const encode = spawnSync(
  "ffmpeg",
  ["-y", "-loglevel", "error", "-ss", "1", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "30", "-preset", "slow", "-movflags", "+faststart", "-an", mp4],
  { stdio: "inherit" },
);
if (encode.status) throw Error("ffmpeg could not encode the video");
fs.rmSync(tmp, { recursive: true, force: true });
const seconds = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4]).stdout.toString().trim();
// Poster from the final year, after the map has settled.
spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(Math.max(0, +seconds - 1.5)), "-i", mp4, "-frames:v", "1", "-q:v", "4", poster], { stdio: "inherit" });
console.log(`Saved ${mp4} (${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB, ${Math.round(+seconds)} s) and ${poster}`);
