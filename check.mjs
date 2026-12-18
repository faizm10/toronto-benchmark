// Browser regression check. Start `npm run dev` (or `npm run build && npm start`) first.
// URL defaults to the Next.js server on http://127.0.0.1:3000.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";

const base = process.env.URL || "http://127.0.0.1:3000";
const shots = process.env.SHOTS || "/tmp";
const browser = await chromium.launch({ channel: "chrome" });
const ticks = "#timeline .scrub__tick";
try {
  const page = await browser.newPage({ viewport: { width: 1390, height: 910 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e);
    console.log(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 120));
  });
  const year = (i) => page.locator(ticks).nth(i).click();

  // Replay: capital planner vs TTC baseline, seed 42, engine toronto-network-6.
  await page.goto(new URL("/simulation", base).href);
  await page.waitForSelector(ticks, { timeout: 30000 });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: shots + "/desk.png" });
  // 70 stations: Lines 1 and 2, plus Line 4 (Sheppard-Yonge is shared with Line 1).
  assert.equal(await page.locator(".point").count(), 70);
  assert.equal(await page.locator(ticks).count(), 30);
  assert.equal(await page.locator(".ol-stop").count(), 12);
  assert.match(await page.innerText("#choices"), /Ontario Line · under construction/);
  // Engine 4: worn track sections draw as slow zones and the adjusted-trips score is selectable.
  assert.ok((await page.locator("#slowzones polyline").count()) > 0);
  assert.match(await page.innerText("#slowchip"), /slow zone/);
  await page.selectOption("#measure", "adjusted");
  assert.match(await page.innerText("#summary"), /Adjusted trips/i);
  await page.selectOption("#measure", "completed");
  // Engine 5: the operator's view of residents without a station, drawn on request.
  assert.equal(await page.locator("#demandmap").count(), 0);
  assert.match(await page.innerText("#demandchip"), /residents without a station/);
  await page.click("#demandchip");
  assert.equal(await page.locator("#demandmap circle").count(), 60);
  await page.click("#demandchip");
  await page.click("#corridors circle[data-stop='1']");
  assert.match(await page.innerText("#instructions"), /Demand 1\.1/);
  assert.match(await page.innerText("#instructions"), /Census catchment per new stop/);
  assert.match(await page.innerText("#instructions"), /No construction quote/);
  await page.keyboard.press("Escape");
  await year(7);
  await page.click('[data-plan="demand1"]');
  assert.match(await page.innerText("#instructions"), /Opened 2033/);
  assert.match(await page.innerText("#instructions"), /First service 2034/);
  await page.keyboard.press("Escape");
  // Seed 42 opens the Ontario Line in 2032; relief ramps 5% → 10% → 15%.
  await year(5);
  assert.match(await page.innerText("#choices"), /open since 2032 · Line 1 relief 5\.0%/);
  await year(0);
  await page.click("#play");
  await page.waitForFunction(() => document.querySelector("#runname").textContent.startsWith("2028"));
  await page.click("#play");
  await page.selectOption("#measure", "backlog");
  await page.selectOption("#window", "5");
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#chart .ch-table tr:has(td)").count(), 5);
  await year(0);
  assert.match(await page.innerText("#choices"), /Rejected/i);
  await page.click("text=Decision log");
  await page.waitForSelector(".decision-sheet .dt tbody tr");
  assert.match(await page.innerText(".decision-sheet"), /Rejected/i);
  await page.keyboard.press("Escape");
  await page.click("#about");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
  const exported = JSON.parse(fs.readFileSync(await download.path()));
  assert.equal(exported.current.frames.length, 30);
  assert.equal(exported.current.version, "toronto-network-6");
  assert.deepEqual(exported.current.config, exported.other.config);
  await page.keyboard.press("Escape");

  // Follow mode: a cursor steps through each year's recorded requests in submitted order.
  await year(0);
  await page.click("#follow");
  assert.equal(await page.getAttribute("#follow", "aria-pressed"), "true");
  await page.waitForSelector("#follow-cursor");
  const first = await page.innerText("#follow-card");
  assert.match(first, /2027 · 1\/\d+/);
  assert.match(first, /Replaying recorded decisions · simulated\. Rule-based policy, not AI/);
  await page.click("#next");
  assert.notEqual(await page.innerText("#follow-card"), first);
  await page.click("#prev");
  assert.equal(await page.innerText("#follow-card"), first);
  await page.click("#speed");
  await page.click("#speed");
  await page.click("#play");
  await page.waitForFunction(() => document.querySelector("#runname").textContent.startsWith("2028"), null, { timeout: 20000 });
  // A manual map drag pauses following.
  await page.mouse.move(700, 400);
  await page.mouse.down();
  await page.mouse.move(740, 420);
  await page.mouse.up();
  assert.equal(await page.getAttribute("#play", "aria-label"), "Play");
  await page.click("#speed");
  await page.click("#follow");
  assert.equal(await page.locator("#follow-card, #follow-cursor").count(), 0);

  // A new deterministic run, then station search and TTC data.
  await page.click("#newrun");
  await page.waitForFunction(() => !document.querySelector("#connection").textContent.startsWith("Looking"));
  assert.match(await page.innerText("#connection"), /Local Ollama|Ollama not running|Model list unavailable/);
  await page.fill("#p-years", "4");
  await page.fill("#p-seed", "111");
  await page.selectOption("#model", "fixed");
  assert.match(await page.innerText("#estimate"), /0 model calls/);
  await page.click("#start");
  await page.waitForFunction((s) => document.querySelectorAll(s).length === 4, ticks);
  await page.fill("#station-search input", "Union");
  await page.keyboard.press("Enter");
  assert.match(await page.innerText("#choices"), /Union/);
  await page.click("#original");
  assert.match(await page.innerText("aside"), /183,091/);
  await page.click("#explore");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForSelector(ticks);
  await page.screenshot({ path: shots + "/simphone.png" });
  await page.click("#fold");
  await page.click("#log");
  assert.match(await page.innerText("#choices"), /Completed/i);
  await page.setViewportSize({ width: 1390, height: 910 });

  // Model benchmark with stubbed operators: no real model is called. fake-c fails on purpose.
  const bench = await browser.newPage({ viewport: { width: 1390, height: 910 } });
  bench.setDefaultTimeout(8000);
  bench.on("pageerror", (e) => errors.push(e));
  const fake = ["fake-a", "fake-b", "fake-c"].map((name) => ({
    id: "ollama:" + name,
    provider: "ollama",
    label: "Ollama",
    name,
    digest: "sha256:" + name,
    hosted: false,
  }));
  const plan = { id: "claude-code:sub-x", provider: "claude-code", label: "Claude subscription", name: "sub-x", cli: "claude", hosted: false, subscription: true };
  await bench.route("**/api/bench/models", (r) => r.fulfill({ json: { ollama: true, operators: [...fake, plan] } }));
  let slow = 0;
  await bench.route("**/api/bench/operate", async (r) => {
    const op = fake.find((o) => o.id === r.request().postDataJSON().id);
    if (slow) await new Promise((done) => setTimeout(done, slow));
    if (op.name === "fake-c") return r.fulfill({ status: 502, json: { error: "Stub model offline" } });
    const actions = op.name === "fake-b" ? [{ line: 1, type: "repair", amount: 30, reason: "Stub repair" }] : [];
    await r.fulfill({
      json: {
        actions,
        ...(op.name === "fake-b"
          ? { summary: "Stub plan: repair Line 1 first.", usage: { input: 6000, cached: 4000, output: 300, reasoning: 120 }, ms: 1500 }
          : {}),
        model: { provider: "ollama", name: op.name, digest: op.digest },
        version: "toronto-network-6",
        system: "stub",
        promptDigest: "stub",
      },
    });
  });
  await bench.goto(new URL("/simulation", base).href);
  await bench.waitForSelector(ticks, { timeout: 30000 });
  await bench.click("#benchmark");
  assert.match(await bench.innerText("#benchmark-empty"), /No AI runs/);
  assert.equal(await bench.locator("#benchmark-table tbody tr").count(), 3);
  await bench.keyboard.press("Escape");
  await bench.click("#newrun");
  await bench.waitForFunction(() => !document.querySelector("#connection").textContent.startsWith("Looking"));
  await bench.selectOption("#model", plan.id);
  assert.match(await bench.innerText("#estimate"), /through the claude tool\. Claude subscription calls use your plan's usage limits/);
  assert.match(await bench.innerText("#connection"), /Subscriptions · Claude subscription/);
  await bench.selectOption("#mode", "benchmark");
  assert.ok(await bench.isDisabled("#start"));
  for (const o of fake) await bench.check(`#models input[value="${o.id}"]`);
  await bench.fill("#p-years", "3");
  await bench.fill("#p-seed", "7");
  assert.match(await bench.innerText("#estimate"), /Up to 27 model calls: 3 models × 3 runs \(seeds 7, 8, 9\)/);
  await bench.check(`#models input[value="${plan.id}"]`);
  assert.match(await bench.innerText("#estimate"), /Up to 36 model calls.*not an API key/);
  await bench.uncheck(`#models input[value="${plan.id}"]`);
  await bench.click("#start");
  await bench.waitForSelector("#benchmark-table", { timeout: 20000 });
  assert.equal(await bench.locator('#benchmark-table tbody tr[data-ai="1"]').count(), 2);
  assert.equal(await bench.locator('#benchmark-table tbody tr[data-ai="0"]').count(), 3);
  assert.match(await bench.innerText("#benchmark-failures"), /fake-c · seed 7 stopped and has no result: Stub model offline/);
  assert.match(await bench.innerText("#benchmark-summary"), /had the best AI score/);
  assert.equal(await bench.locator("#benchmark-empty").count(), 0);
  await bench.setViewportSize({ width: 390, height: 844 });
  await bench.screenshot({ path: shots + "/benchphone.png" });
  await bench.keyboard.press("Escape");
  assert.ok((await bench.locator('#run optgroup[label^="Seed 7 "] option', { hasText: "Local · fake-a" }).count()) > 0);
  assert.equal(await bench.locator(ticks).count(), 3);
  // The model card and yearly public summary for a stubbed AI run.
  const fakeB = await bench.evaluate(() =>
    [...document.querySelectorAll('#run optgroup[label^="Seed 7 "] option')].find((o) => o.textContent.includes("fake-b"))?.value,
  );
  await bench.selectOption("#run", fakeB);
  await bench.click("#about");
  const card = await bench.innerText("#model-card");
  assert.match(card, /fake-b/);
  assert.match(card, /18k/);
  assert.match(card, /360 reasoning/);
  assert.match(card, /4\.5 s in all/);
  await bench.keyboard.press("Escape");
  await bench.click("text=Decision log");
  assert.match(await bench.innerText(".decision-sheet [data-summary]"), /Stub plan: repair Line 1 first/);
  await bench.keyboard.press("Escape");
  // One AI operator streams onto the map year by year, then saves only once every year succeeds.
  await bench.click("#newrun");
  await bench.waitForFunction(() => !document.querySelector("#connection").textContent.startsWith("Looking"));
  await bench.selectOption("#model", fake[1].id);
  assert.match(await bench.innerText("#estimate"), /Each year plays on the map as it arrives/);
  await bench.fill("#p-years", "2");
  slow = 800;
  await bench.click("#start");
  await bench.waitForSelector("#livebar");
  assert.match(await bench.innerText("#livebar"), /Live · Ollama · fake-b · year 1 of 2/);
  assert.ok(await bench.isDisabled("#newrun"));
  await bench.waitForSelector("#livebar", { state: "detached", timeout: 20000 });
  assert.equal(await bench.locator(ticks).count(), 2);
  assert.match(await bench.$eval("#run", (s) => s.selectedOptions[0].textContent), /fake-b/);
  // A failed run stays on screen as an unsaved partial run until the viewer goes back.
  const saved = await bench.locator("#run option").count();
  await bench.click("#newrun");
  await bench.waitForFunction(() => !document.querySelector("#connection").textContent.startsWith("Looking"));
  await bench.selectOption("#model", fake[2].id);
  await bench.click("#start");
  await bench.waitForSelector('#livebar[data-state="stopped"]', { timeout: 20000 });
  assert.match(await bench.innerText("#livebar"), /Stub model offline\. Partial run, not saved/);
  await bench.click("#livestop");
  assert.equal(await bench.locator("#livebar").count(), 0);
  assert.equal(await bench.locator("#run option").count(), saved);
  await bench.close();

  // The model list never exposes hosted keys and is loopback-only.
  const models = await page.evaluate(async () => (await fetch("/api/bench/models")).json());
  assert.ok(Array.isArray(models.operators));
  assert.ok(!JSON.stringify(models).match(/sk-|api[_-]?key/i));
  const foreign = await page.evaluate(async () => (await fetch("/api/bench/models", { headers: { "x-forwarded-for": "203.0.113.9" } })).status);
  assert.equal(foreign, 403);
  const unsigned = await page.evaluate(async () =>
    (await fetch("/api/bench/operate", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status,
  );
  assert.equal(unsigned, 400);

  // Research write-up: built from checked-in exports and recomputed baselines.
  const rs = await browser.newPage({ viewport: { width: 1390, height: 910 } });
  rs.setDefaultTimeout(15000);
  rs.on("pageerror", (e) => errors.push(e));
  await rs.goto(new URL("/", base).href);
  assert.ok((await rs.locator("#board-current tbody tr").count()) >= 3);
  if (!(await rs.locator("#board-current tbody tr[data-ai='1']").count()))
    assert.match(await rs.innerText("#no-ai"), /No AI model has run engine 6 yet/);
  assert.match(await rs.innerText("#census-demand"), /2021 Census/);
  assert.equal(await rs.locator("#board-earlier tbody tr[data-ai='1']").count(), 3);
  const demo = await rs.getAttribute("#demo-video video", "src");
  assert.equal((await rs.request.get(new URL(demo, base).href)).headers()["content-type"], "video/mp4");
  // The engine 3 Opus run; current-engine AI runs have their own tabs above it.
  await rs.click("#tab-v3-claude-opus-5-5-low-effort");
  assert.match(await rs.innerText("#panel-v3-claude-opus-5-5-low-effort"), /Scarborough North: proposed in 2027/);
  await rs.setViewportSize({ width: 390, height: 844 });
  assert.equal(await rs.evaluate(() => document.documentElement.scrollWidth), 390);
  await rs.screenshot({ path: shots + "/research.png" });
  await rs.close();

  // Historical review challenge.
  await page.goto(new URL("/simulation?history=1", base).href);
  await page.waitForSelector(ticks);
  await page.click("#about");
  assert.match(await page.innerText("#instructions"), /76.8%/);
  await page.keyboard.press("Escape");
  await page.click("#prev");
  await page.selectOption("#compare", "2");
  await page.click("#network");
  assert.equal(await page.inputValue(".year select"), "2025");
  await page.selectOption(".year select", "2026");
  await page.click('summary:has-text("Change vs")');
  assert.match(await page.innerText("aside"), /1,835/);
  await page.click('summary:has-text("Budget details")');
  assert.match(await page.innerText("aside"), /34.929M/);
  await page.selectOption(".search select", "BLOORYONGE");
  assert.match(await page.innerText("aside"), /131,711/);
  assert.match(await page.innerText("aside"), /141,795/);
  await page.click("#overview");
  await page.click('[data-l="1"]');
  assert.equal(await page.locator(".point").count(), 38);
  await page.click("#overview");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: shots + "/mob.png", fullPage: true });
  await page.click('[data-l="2"]');
  assert.equal(await page.locator(".point").count(), 31);
  await page.click("[data-m=count]");
  await page.selectOption(".year select", "2025");
  await page.click('[aria-label="Kipling"]', { timeout: 2000 });
  assert.match(await page.innerText("aside"), /93,284/);
  await page.click("#impact");
  assert.match(await page.innerText("aside"), /14,000/);
  assert.match(await page.innerText("aside"), /approximate|hand-placed/i);
  assert.equal(await page.locator("#ontario polyline[stroke-dasharray]").count(), 1);
  await page.click("#sources");
  assert.match(await page.innerText("[role=dialog]"), /not a verified alignment/);
  assert.match(await page.innerText("[role=dialog]"), /They are not the time passengers lost/);
  await page.keyboard.press("Escape");
  await page.click("#overview");
  assert.deepEqual(errors, []);
  console.log("Browser check passed");
} finally {
  await browser.close();
}
