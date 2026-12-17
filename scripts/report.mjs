// Writes the plain-language benchmark reports in public/reports from replays/*.json.
//   npm run reports            write the pages
//   npm run reports -- --check exit 1 if any page is out of date
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadReports } from "../lib/research/reports.js";

const check = process.argv.includes("--check");
const dir = path.join(process.cwd(), "public", "reports");
const stale = [];
for (const [name, html] of Object.entries(loadReports())) {
  const file = path.join(dir, name);
  const same = existsSync(file) && readFileSync(file, "utf8") === html;
  if (same) continue;
  stale.push(name);
  if (!check) writeFileSync(file, html);
}
if (check && stale.length) {
  console.error("Out of date: " + stale.join(", ") + ". Run npm run reports.");
  process.exit(1);
}
console.log(stale.length ? (check ? "" : "Wrote " + stale.join(", ")) : "Reports are up to date.");
