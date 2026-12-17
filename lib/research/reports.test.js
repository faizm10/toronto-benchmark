import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildReports, loadReports } from "./reports.js";
import network from "../../public/data/network.json" with { type: "json" };
import history from "../../public/data/incidents.json" with { type: "json" };
import demand from "../../public/data/demand.json" with { type: "json" };

const net = { ...network, census: demand };
const saved = (f) => JSON.parse(readFileSync(new URL("../../replays/" + f, import.meta.url))).current;
const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

test("checked-in reports match the exports (run npm run reports after changing either)", () => {
  const pages = loadReports();
  assert.ok(pages["index.html"]);
  for (const [name, html] of Object.entries(pages))
    assert.equal(readFileSync(new URL("../../public/reports/" + name, import.meta.url), "utf8"), html, name + " is out of date");
});

test("a model page states its place, refusals and tokens from the export", () => {
  const run = saved("opus-5-5-low-seed42.json");
  const pages = buildReports({ net, hist: history, exports: [{ file: "opus-5-5-low-seed42.json", base: "opus", run }] });
  assert.deepEqual(Object.keys(pages).sort(), ["index.html", "opus.html"]);
  const page = text(pages["opus.html"]);
  const rejected = run.frames.reduce((t, f) => t + f.log.filter((x) => x.status === "Rejected").length, 0);
  const total = run.frames.reduce((t, f) => t + f.log.length, 0);
  // Alone with the three non-AI rules, so four operators.
  assert.match(page, / of 4 /);
  assert.match(page, new RegExp(`refused ${rejected} of its ${total} requests`));
  assert.match(page, /30, one per simulated year/);
  assert.match(page, /Not reported by this provider/);
  assert.match(page, /Scarborough North/);
  assert.doesNotMatch(page, /NaN|undefined|\bnull\b/);
  // Untrusted text from the export is escaped.
  const evil = structuredClone(run);
  evil.frames[0].log[0].request.reason = "<script>alert(1)</script>";
  evil.frames[0].projects.push({ ...run.frames.at(-1).projects[0], id: "X9", name: "<b>x</b>" });
  const html = buildReports({ net, hist: history, exports: [{ file: "x.json", base: "x", run: evil }] })["x.html"];
  assert.doesNotMatch(html, /<b>x<\/b>|<script>alert/);
});

test("several seeds of one model get one page each", () => {
  const run = saved("opus-5-5-low-seed42.json");
  const other = { ...structuredClone(run), config: { ...run.config, seed: 43 } };
  const pages = buildReports({
    net,
    hist: history,
    exports: [
      { file: "o-seed42.json", base: "o", run },
      { file: "o-seed43.json", base: "o", run: other },
    ],
  });
  assert.deepEqual(Object.keys(pages).sort(), ["index.html", "o-seed42.html", "o-seed43.html"]);
  assert.match(pages["index.html"], /href="o-seed43.html"/);
});
