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
  // Google Maps Platform content is opt-in: nothing may load from Google until the viewer asks.
  const google = [];
  page.on("request", (r) => /googleapis\.com|maps\.gstatic\.com/.test(r.url()) && google.push(r.url()));
  // Underground textures and its font load only when going underground.
  const underAssets = [];
  page.on("request", (r) => /textures\/underground|jost/i.test(r.url()) && underAssets.push(r.url()));

  // The replay opens on the best checked-in AI run, always followed: cursor plus decision feed.
  await page.goto(new URL("/simulation", base).href);
  await page.waitForSelector(ticks, { timeout: 30000 });
  await page.waitForSelector("#gallery .model-card[data-active]", { timeout: 15000 });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: shots + "/desk.png" });
  assert.equal(await page.locator("#follow").count(), 0);
  assert.equal(await page.getAttribute("#gallery .model-card[data-active]", "data-file"), "opus-5-5-high-e6-seed42");
  assert.ok((await page.locator("#gallery .model-card[data-file]").count()) >= 5);
  assert.match(await page.innerText("#opname"), /Claude Opus 5\.5/);
  await page.waitForSelector("#follow-cursor");
  assert.match(await page.innerText("#feed"), /following claude opus 5\.5/i);
  assert.match(await page.innerText("#feed"), /Public rationale only, no private reasoning/);
  assert.match(await page.innerText("#feed-step"), /2027 · 1\/\d+/);
  await page.click("#next");
  assert.match(await page.innerText("#feed-step"), /2027 · 2\//);
  await page.locator("#decisions .feed-row").nth(3).click();
  assert.match(await page.innerText("#feed-step"), /2027 · 4\//);
  await page.click("#prev");
  assert.match(await page.innerText("#feed-step"), /2027 · 3\//);
  // Another checked-in model from the gallery.
  await page.click('#gallery .model-card[data-file="grok-4-6-seed42"]');
  await page.waitForFunction(() => document.querySelector("#opname")?.textContent.includes("Grok 4.6"));

  // 3D view: a tilted close-up of Union Station with its place card, shareable as ?view=3d.
  // The Leaflet fallback (no WebGL) keeps the toggle disabled with a reason.
  await page.waitForFunction(
    () => !document.querySelector("#view3d")?.disabled || /Fallback|GTFS only/.test(document.querySelector("#provider")?.textContent ?? ""),
    null,
    { timeout: 15000 },
  );
  if (await page.isDisabled("#view3d")) assert.match(await page.getAttribute("#view3d", "aria-label"), /needs the WebGL map/);
  else {
    await page.click("#view3d");
    assert.equal(await page.getAttribute("#view3d", "aria-pressed"), "true");
    assert.match(page.url(), /view=3d/);
    const card = await page.innerText("#union3d");
    assert.match(card, /Union Station/);
    assert.match(card, /183,091/);
    assert.match(card, /GO Transit, UP Express and the PATH are not modelled/);
    assert.equal(await page.getAttribute("#fit", "aria-label"), "Recentre on Union Station");
    // With a Google Maps key the card offers photorealistic 3D and Street View, both off;
    // without one neither control exists. Either way Google has not been contacted.
    if (await page.locator("#realistic").count()) {
      assert.equal(await page.getAttribute("#photoreal", "aria-pressed"), "false");
      assert.ok(await page.isVisible("#streetview-open"));
    } else assert.equal(await page.locator("#photoreal, #streetview-open, #google-credits").count(), 0);
    assert.deepEqual(google, []);
    await page.waitForTimeout(1800);
    await page.screenshot({ path: shots + "/desk3d.png" });
    // Union sits in the open map area between the operator panel and the feed.
    const [union, op, feed] = await Promise.all(['.point[data-key="UNION"]', "#operator", "#feed"].map((s) => page.locator(s).boundingBox()));
    assert.ok(union.x > op.x + op.width && union.x < feed.x, "Union is centred between the panels");
    await page.click("#view3d");
    assert.equal(await page.locator("#union3d").count(), 0);
    assert.doesNotMatch(page.url(), /view=3d/);
    await page.goto(new URL("/simulation?view=3d", base).href);
    await page.waitForSelector("#union3d", { timeout: 30000 });
    assert.equal(await page.getAttribute("#view3d", "aria-pressed"), "true");

    // Underground: schematic tunnels, platforms and simulated trains, starting on the Union platform.
    assert.deepEqual(underAssets, []);
    await page.click("#underground-enter");
    await page.waitForSelector("#underground canvas", { timeout: 20000 });
    assert.ok(underAssets.some((u) => /wall-color\.jpg/.test(u)), "CC0 textures load on entry");
    await page.click("#ug-quality-low");
    assert.equal(await page.getAttribute("#ug-quality-low", "aria-pressed"), "true");
    await page.click("#ug-quality-high");
    assert.equal(await page.getAttribute("#ug-quality-high", "aria-pressed"), "true");
    assert.match(page.url(), /view=underground/);
    assert.match(await page.innerText("#ug-note"), /Schematic: tunnels follow GTFS routes at an assumed depth/);
    await page.waitForFunction(() => /Union · Line 1 platform/.test(document.querySelector("#ug-status")?.textContent ?? ""));
    assert.equal(await page.isVisible("#operator"), false);
    assert.ok(await page.isVisible("#feed"));
    assert.ok(await page.isVisible("#timeline"));
    // Any station on any line: Walk moves there.
    await page.selectOption("#ug-station", "2:BLOORYONGE");
    await page.waitForFunction(() => /Bloor-Yonge · Line 2 platform/.test(document.querySelector("#ug-status")?.textContent ?? ""));
    await page.selectOption("#ug-station", "1:UNION");
    await page.waitForFunction(() => /Union · Line 1 platform/.test(document.querySelector("#ug-status")?.textContent ?? ""));
    await page.click("#ug-ride");
    await page.waitForFunction(() => /towards Finch/.test(document.querySelector("#ug-status")?.textContent ?? ""));
    await page.click("#ug-direction");
    await page.waitForFunction(() => /towards Vaughan/.test(document.querySelector("#ug-status")?.textContent ?? ""));
    await page.click("#ug-overview");
    assert.match(await page.innerText("#ug-status"), /street level/);
    await page.waitForTimeout(800);
    await page.screenshot({ path: shots + "/underground.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.screenshot({ path: shots + "/underground-phone.png" });
    await page.setViewportSize({ width: 1390, height: 910 });
    await page.click("#ug-back");
    await page.waitForSelector("#union3d");
    assert.match(page.url(), /view=3d/);
    assert.equal(await page.locator("#underground").count(), 0);
    await page.goto(new URL("/simulation?view=underground", base).href);
    await page.waitForSelector("#underground canvas", { timeout: 30000 });
    assert.deepEqual(google, []);
  }

  // Capital planner vs TTC baseline by deep link, seed 42, engine toronto-network-6.
  await page.goto(new URL("/simulation?run=planner", base).href);
  await page.waitForSelector(ticks, { timeout: 30000 });
  await page.waitForTimeout(1500);
  assert.match(await page.innerText("#feed"), /Rule-based policy, not AI/);
  await page.click("#tab-network");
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
  await page.click("#tab-plan");
  await page.click('[data-plan="demand1"]');
  assert.match(await page.innerText("#instructions"), /Opened 2033/);
  assert.match(await page.innerText("#instructions"), /First service 2034/);
  await page.keyboard.press("Escape");
  await page.click("#tab-decisions");
  // Seed 42 opens the Ontario Line in 2032; relief ramps 5% → 10% → 15%.
  await year(5);
  assert.match(await page.innerText("#choices"), /open since 2032 · Line 1 relief 5\.0%/);
  // Play walks through every decision of a year before moving on; 8× keeps this short.
  await year(0);
  for (let k = 0; k < 3; k++) await page.click("#speed");
  assert.equal(await page.innerText("#speed"), "8×");
  await page.click("#play");
  await page.waitForFunction(() => document.querySelector("#runname").textContent.startsWith("2028"), null, { timeout: 20000 });
  // A manual map drag pauses following.
  await page.mouse.move(700, 420);
  await page.mouse.down();
  await page.mouse.move(740, 440);
  await page.mouse.up();
  assert.equal(await page.getAttribute("#play", "aria-label"), "Play");
  await page.click("#speed");
  await page.selectOption("#measure", "backlog");
  assert.deepEqual(await page.$$eval("#window option", (o) => o.map((x) => x.value)), ["0", "25", "20", "15", "10", "5", "2"]);
  await page.selectOption("#window", "15");
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#chart .ch-table tr:has(td)").count(), 15);
  await page.selectOption("#window", "5");
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#chart .ch-table tr:has(td)").count(), 5);
  await year(0);
  assert.match(await page.innerText("#decisions"), /Rejected/i);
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

  // A new deterministic run from the inline Run tab, then station search and TTC data.
  await page.click("#tab-run");
  await page.waitForSelector("#runform");
  await page.waitForFunction(() => !document.querySelector("#connection").textContent.startsWith("Looking"));
  assert.match(await page.textContent("#connection"), /Local · Ollama: Ollama (running|not running)|Model list unavailable/);
  assert.ok(await page.isDisabled("#start"));
  // New runs default to 10 years whatever run is on screen; the form allows 5–30.
  assert.equal(await page.inputValue("#p-years"), "10");
  assert.ok(await page.isChecked("#horizon-10"));
  assert.equal(await page.locator("#horizon-2").count(), 0);
  await page.click("#scenario summary");
  assert.equal(await page.getAttribute("#p-years", "min"), "5");
  assert.equal(await page.getAttribute("#p-years", "max"), "30");
  await page.fill("#p-years", "6");
  await page.fill("#p-seed", "111");
  await page.click(".run-baselines summary");
  await page.check('input[name="model"][value="fixed"]');
  assert.match(await page.innerText("#estimate"), /0 model calls/);
  await page.click("#start");
  await page.waitForFunction((s) => document.querySelectorAll(s).length === 6, ticks);
  await page.fill("#station-search input", "Union");
  await page.keyboard.press("Enter");
  assert.match(await page.innerText("#choices"), /Union/);
  await page.click("#original");
  assert.match(await page.innerText("aside"), /183,091/);
  await page.click("#explore");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  // Phones start with the operator panel folded: the feed and the map show first.
  await page.waitForSelector(ticks, { timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shots + "/simphone.png" });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.ok(await page.isVisible("#feed"));
  await page.click("#fold");
  await page.click("#tab-network");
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
  await bench.goto(new URL("/simulation?run=planner", base).href);
  await bench.waitForSelector(ticks, { timeout: 30000 });
  await bench.click("#benchmark");
  assert.match(await bench.innerText("#benchmark-empty"), /No AI runs/);
  assert.equal(await bench.locator("#benchmark-table tbody tr").count(), 3);
  await bench.keyboard.press("Escape");
  await bench.click("#tab-run");
  await bench.waitForFunction(() => !document.querySelector("#connection").textContent.startsWith("Looking"));
  await bench.check(`input[name="model"][value="${plan.id}"]`);
  assert.match(await bench.innerText("#estimate"), /through the claude tool\. Claude subscription calls use your plan's usage limits/);
  // Horizon presets set the years field and the call estimate.
  await bench.check("#horizon-5");
  assert.equal(await bench.inputValue("#p-years"), "5");
  assert.match(await bench.innerText("#estimate"), /Up to 5 calls/);
  assert.match(await bench.textContent("#connection"), /Your subscription: Claude subscription · CLI found/);
  assert.match(await bench.textContent("#connection"), /Local · Ollama: Ollama running · 3 models/);
  await bench.check("#mode-benchmark");
  await bench.click("#scenario summary");
  assert.ok(await bench.isDisabled("#start"));
  for (const o of fake) await bench.check(`#models input[value="${o.id}"]`);
  await bench.fill("#p-years", "6");
  // A length that isn't a preset leaves the preset row unselected.
  assert.equal(await bench.locator('input[name="horizon"]:checked').count(), 0);
  await bench.fill("#p-seed", "7");
  assert.match(await bench.innerText("#estimate"), /Up to 54 model calls: 3 models × 3 runs \(seeds 7, 8, 9\)/);
  await bench.check(`#models input[value="${plan.id}"]`);
  assert.match(await bench.innerText("#estimate"), /Up to 72 model calls.*not an API key/);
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
  await bench.setViewportSize({ width: 1390, height: 910 });
  await bench.click("#tab-models");
  assert.match(await bench.innerText("#gallery"), /saved in this browser/i);
  assert.ok((await bench.locator("#gallery .model-card", { hasText: /Fake A[\s\S]*seed 7/i }).count()) > 0);
  assert.equal(await bench.locator(ticks).count(), 6);
  // The model card and yearly public summary for a stubbed AI run.
  await bench.locator("#gallery .model-card", { hasText: /Fake B[\s\S]*seed 7/i }).first().click();
  assert.match(await bench.innerText("#opname"), /Fake B/i);
  await bench.click("#about");
  const card = await bench.innerText("#model-card");
  assert.match(card, /fake-b/);
  // Six stubbed years: 6 × 6,000 in, 6 × 120 reasoning, 6 × 1.5 s.
  assert.match(card, /36k/);
  assert.match(card, /720 reasoning/);
  assert.match(card, /9\.0 s in all/);
  await bench.keyboard.press("Escape");
  await bench.click("#tab-network");
  await bench.click("text=Decision log");
  assert.match(await bench.innerText(".decision-sheet [data-summary]"), /Stub plan: repair Line 1 first/);
  await bench.keyboard.press("Escape");
  // One AI operator streams onto the map year by year, then saves only once every year succeeds.
  await bench.click("#tab-run");
  await bench.check("#mode-single");
  await bench.check(`input[name="model"][value="${fake[1].id}"]`);
  assert.match(await bench.innerText("#estimate"), /Each year plays on the map as it arrives/);
  await bench.fill("#p-years", "5");
  slow = 800;
  // Watched in 3D, then underground: the live pill, decision feed and timeline stay on top.
  const in3d = !(await bench.isDisabled("#view3d"));
  if (in3d) await bench.click("#view3d");
  await bench.click("#start");
  await bench.waitForSelector("#livebar");
  assert.match(await bench.innerText("#livebar"), /Live · Ollama · fake-b · year 1 of 5/);
  assert.ok(await bench.isDisabled("#start"));
  assert.match(await bench.innerText("#gallery"), /running now/i);
  if (in3d) {
    await bench.waitForSelector("#follow-cursor", { timeout: 10000 });
    assert.ok(await bench.isVisible("#union3d"));
    assert.match(await bench.innerText("#feed"), /Public rationale only, no private reasoning/);
    await bench.click("#underground-enter");
    await bench.waitForSelector("#underground canvas", { timeout: 20000 });
    assert.ok(await bench.isVisible("#livebar"));
    // The feed keeps following the model year by year while underground.
    await bench.waitForFunction(() => /^2028/.test(document.querySelector("#feed-step")?.textContent ?? ""), null, { timeout: 15000 });
    assert.match(await bench.innerText("#ug-card"), /simulated trains/);
  }
  await bench.waitForSelector("#livebar", { state: "detached", timeout: 20000 });
  if (in3d) {
    await bench.click("#ug-back");
    await bench.click("#view3d");
  }
  assert.equal(await bench.locator(ticks).count(), 5);
  assert.match(await bench.innerText("#opname"), /Fake B/i);
  // A failed run stays on screen as an unsaved partial run until the viewer goes back.
  const saved = await bench.locator("#gallery button.model-card").count();
  await bench.click("#tab-run");
  await bench.check(`input[name="model"][value="${fake[2].id}"]`);
  await bench.click("#start");
  await bench.waitForSelector('#livebar[data-state="stopped"]', { timeout: 20000 });
  assert.match(await bench.innerText("#livebar"), /Stub model offline\. Partial run, not saved/);
  await bench.click("#livestop");
  assert.equal(await bench.locator("#livebar").count(), 0);
  assert.equal(await bench.locator("#gallery button.model-card").count(), saved);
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
