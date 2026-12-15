import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1390, height: 910 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e);
    console.log(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 90));
  });
  await page.goto(process.env.URL || "http://127.0.0.1:5173");
  await page.waitForSelector("#chart button", { timeout: 20000 });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: "/tmp/desk.png" });
  assert.equal(await page.locator(".point").count(), 66);
  assert.equal(await page.locator("#chart button").count(), 30);
  await page.click("#corridors circle[data-stop='1']");
  assert.match(
    await page.innerText("#instructions"),
    /North|Crosstown|Bathurst/,
  );
  assert.match(await page.innerText("#instructions"), /No construction quote/);
  await page.keyboard.press("Escape");
  await page.fill("#scrub", "7");
  await page.click('[data-plan="north"]');
  assert.match(await page.innerText("#instructions"), /Opened 2034/);
  await page.keyboard.press("Escape");
  await page.fill("#scrub", "8");
  await page.click('[data-plan="north"]');
  assert.match(await page.innerText("#instructions"), /First service 2035/);
  await page.keyboard.press("Escape");
  await page.fill("#scrub", "0");
  await page.click("#play");
  await page.waitForFunction(
    () => document.querySelector("#scrub").value === "1",
  );
  await page.click("#play");
  await page.selectOption("#measure", "backlog");
  await page.selectOption("#window", "5");
  assert.equal(await page.locator("#chart button").count(), 5);
  await page.fill("#scrub", "6");
  await page.click('[aria-label="2033 decisions"]');
  assert.match(await page.innerText("#choices"), /Rejected/);
  await page.click("#about");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#download"),
  ]);
  const fs = await import("node:fs");
  const exported = JSON.parse(fs.readFileSync(await download.path()));
  assert.equal(exported.current.frames.length, 30);
  assert.deepEqual(exported.current.config, exported.other.config);
  await page.keyboard.press("Escape");
  await page.click("#newrun");
  await page.fill("#p-years", "4");
  await page.fill("#p-seed", "111");
  await page.selectOption("#model", "fixed");
  await page.click("#start");
  assert.equal(await page.locator("#chart button").count(), 4);
  await page.fill("#find", "Union");
  await page.keyboard.press("Enter");
  assert.match(await page.innerText("#choices"), /Union/);
  await page.click("#original");
  assert.match(await page.innerText("aside"), /183,091/);
  await page.click("#explore");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForSelector("#scrub");
  await page.screenshot({ path: "/tmp/simphone.png" });
  await page.click("#fold");
  await page.click("#log");
  assert.match(await page.innerText("#choices"), /Completed/);
  await page.setViewportSize({ width: 1390, height: 910 });
  await page.goto(
    new URL("/?history=1", process.env.URL || "http://127.0.0.1:5173").href,
  );
  await page.waitForSelector("#chart button");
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
  await page.screenshot({ path: "/tmp/mob.png", fullPage: true });
  await page.click('[data-l="2"]');
  assert.equal(await page.locator(".point").count(), 31);
  await page.click("[data-m=count]");
  await page.selectOption(".year select", "2025");
  await page.click('[aria-label="Kipling"]', { timeout: 2000 });
  assert.match(await page.innerText("aside"), /93,284/);
  await page.click("#impact");
  assert.match(await page.innerText("aside"), /14,000/);
  await page.click("#sources");
  await page.click("#close");
  await page.click("#overview");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
