import "@fontsource-variable/public-sans/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import "./style.css";
import "./explore.css";
import { replay } from "./replay.js";
import "./replay.css";
import { explorer } from "./explore.js";
import { BrainCircuit, Info, Play, SkipBack, SkipForward } from "lucide";
import {
  createIcons,
  TrainFront,
  Map as MapIcon,
  Waypoints,
  BookOpen,
  Users,
  TriangleAlert,
  Plus,
  Minus,
  Maximize,
  X,
  CalendarDays,
  Clock3,
  ChevronRight,
  ArrowLeft,
  Search,
} from "lucide";
import { createMap } from "./map";
import { link, methods } from "./sources";
const icons = {
  BrainCircuit,
  Info,
  Play,
  SkipBack,
  SkipForward,
  TrainFront,
  Map: MapIcon,
  Waypoints,
  BookOpen,
  Users,
  TriangleAlert,
  Plus,
  Minus,
  Maximize,
  X,
  CalendarDays,
  Clock3,
  ChevronRight,
  ArrowLeft,
  Search,
};
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const [network, history] = await Promise.all(
  ["network", "incidents"].map((file) =>
    fetch("/data/" + file + ".json").then((r) => r.json()),
  ),
);
const nums = [1, 2],
  fmt = (x) => (x == null ? "—" : x.toLocaleString("en-CA"));
let year = 2026,
  filter = 0,
  metric = "usage",
  selected = "",
  impact = false,
  controller,
  markers = [];
const active = () => (filter ? [filter] : nums);
const incident = (n, k) => history[year][n].stations[k];
const stat = (n, k) =>
  metric === "usage" ? network[n].stations[k].usage : incident(n, k)?.count;
const badge = (n) => `<b class="badge ${n === 1 ? "one" : "two"}">${n}</b>`;
const source = (id, title, date) =>
  `<small>${link(id, title)} · ${date}</small>`;
const ride = source("ride", "TTC Ridership", "Sep 2024 – Nov 2025");
const gt = source("gt", "TTC merged GTFS", "15 Dec 2026");
const log = () => source("log", "TTC Delay Data", "Jan – Oct " + year);
const title = (icon, label) => `<h3><i data-lucide="${icon}"></i>${label}</h3>`;
const selectYear = () =>
  `<label class="year"><i data-lucide="calendar-days"></i>Incident year<select aria-label="Incident year">${Object.keys(
    history,
  )
    .reverse()
    .map((y) => `<option ${year == y ? "selected" : ""}>${y}</option>`)
    .join("")}</select></label>`;
const names = (k) =>
  nums.map((n) => network[n].stations[k]?.name).find(Boolean);
const stationMenu = () =>
  `<label class="search"><i data-lucide="search"></i><select aria-label="Find a station"><option value="">Find a station</option>${[
    ...new Set(active().flatMap((n) => Object.keys(network[n].stations))),
  ]
    .sort()
    .map(
      (k) =>
        `<option value="${k}" ${k === selected ? "selected" : ""}>${names(k)}</option>`,
    )
    .join("")}</select></label>`;
function row(label, a, b, bars = false) {
  return `<div class="row ${bars ? "bars" : ""}"><span>${label}</span>${[a, b].map((v) => `<strong>${fmt(v)}${bars ? `<em style="--length:${(100 * v) / Math.max(a, b)}%"></em>` : ""}</strong>`).join("")}</div>`;
}
function comparison() {
  const a = history[year][1],
    b = history[year][2];
  const prev = history[year - 1];
  const change = (n, field) => {
    const diff = history[year][n][field] - prev[n][field];
    return (diff > 0 ? "+" : "") + fmt(diff);
  };
  return `<div class="heading"><h2>Line comparison</h2><div class="lookup">${stationMenu()}</div></div>
 <div class="columns"><span>Toronto subway</span>${nums.map((n) => `<div>${badge(n)} Line ${n}</div>`).join("")}</div>
 <section>${title("users", "Ridership")}
 ${row("Weekday boardings", network[1].boardings, network[2].boardings, true)}${ride}</section>
 <section>${title("clock-3", "Scheduled service")}
 ${row("Planned trips", network[1].trips, network[2].trips, true)}
 ${row("Stations", ...nums.map((n) => Object.keys(network[n].stations).length))}${gt}</section>
 <section><div class="heading">${title("triangle-alert", "Incidents")}${selectYear()}</div>
 ${row("Logged incidents", a.count, b.count, true)}
 ${row("Delay minutes", a.minutes, b.minutes)}
 ${row("Zero-minute records", a.zero, b.zero)}${log()}
 ${
   prev
     ? `<details><summary>Change vs Jan–Oct ${year - 1}</summary>
 ${row("Incident change", change(1, "count"), change(2, "count"))}
 ${row("Minute change", change(1, "minutes"), change(2, "minutes"))}
 <p>Current period minus the same months in ${year - 1}. Logs include zero-minute incidents. Exposure and reporting may change.</p>${source("log", "TTC Delay Data", "Jan–Oct " + (year - 1) + " & " + year)}</details>`
     : ""
 }</section>
 <section>${title("train-front", "Fleet & funding")}
 ${row("New trains", "25 growth", "55 replacement")}
 ${row("Approved, 2026–35", "$284.7M", "$2,516.7M")}
 ${source("fleet", "TTC Major Projects", "30 Apr 2026 · CAD")}
 <details><summary>Budget details & funding gaps</summary>
 <p>Approved cash flow covers these train projects only. Line 1 growth lacked full funding. Projected final costs were $1,133.2M for Line 1 and $2,678.2M for Line 2. ${link("fleet", "TTC Apr 2026, p. 4")}</p>
 <p>The TTC-wide 2026 budget approved $3.028B gross operating and $1.635B capital, with $16.657B in the 2026–35 capital plan. ${link("budget", "City p. 2")}</p>
 <p>Of $53.994B in TTC-wide capital needs for 2026–40, $37.336B was unfunded. These needs overlap the approved plan. ${link("needs", "TTC p. 9")}</p>
 <p>Subway car state-of-good-repair overhaul across lines had a revised $54.015M budget for 2026, $34.929M spent through 30 Sep and $47.418M forecast for year end. ${link("q3", "City Q3 p. 83")}</p>
 <p>All figures in CAD. Full line-level operating and maintenance allocations are unavailable.</p></details></section>`;
}
const back =
  '<button class="back"><i data-lucide="arrow-left"></i>Line comparison</button>';
const detail = (name, value) =>
  `<div class="pair"><span>${name}</span><strong>${fmt(value)}</strong></div>`;
function station() {
  return (
    back +
    stationMenu() +
    nums
      .filter((n) => network[n].stations[selected])
      .map((n) => {
        const s = network[n].stations[selected],
          d = incident(n, selected);
        return `<section><h3>${badge(n)} ${network[n].name}</h3>
 ${detail("Weekday platform usage", s.usage)}${ride}
 <p>Travel to and from this line’s platforms. Transfers can appear on multiple lines.</p>
 ${detail("Planned departures", s.departures)}${detail("First / last · Toronto", s.first + " / " + s.last)}${gt}
 <p>Both directions combined. Hours above 23 continue into the following day.</p>
 ${n === nums.find((i) => network[i].stations[selected]) ? selectYear() : ""}
 ${d ? detail("Logged incidents", d.count) + detail("Delay minutes", d.minutes) + detail("Zero-minute records", d.zero) : "<p>No matching station records for this period.</p>"}${log()}</section>`;
      })
      .join("") +
    (selected === "BLOORYONGE"
      ? '<button class="feature">Ontario Line forecast →</button>'
      : "")
  );
}
function scenario() {
  return `${back}<h2>Bloor–Yonge</h2><p>Ontario Line · 2041 crowding forecast</p>
 <section>${title("users", "Busiest hour at the interchange")}
 <p>Metrolinx compared two Ontario Line designs with the same future network without the project. Each estimate measures fewer trips through Bloor–Yonge.</p>
 ${[
   [15, "80 m refined design", "10,000"],
   [22, "100 m original concept", "14,000"],
 ]
   .map(
     ([v, name, t]) =>
       `<div class="scenario"><b>−${v}%</b><div><strong>${name}</strong><br>${t} fewer trips</div></div>`,
   )
   .join("")}
 <p>These are alternatives. Neither is an observed change or an opening-day estimate. The model assumes 2041 population and employment, GO Expansion and subway extensions.</p>
 ${source("ol", "Metrolinx PDBC, table 4-5", "Dec 2020")}</section>
 <section>${title("calendar-days", "Opening date uncertain")}
 <p>The ${link("city", "City’s Q4 2025 update")} expected construction to finish in 2031. ${link("builds", "Ontario Builds, 14 Sep 2026")} lists construction underway and target completion to be determined. Testing and passenger service have no confirmed dates here.</p>
 <p>The map highlights the existing interchange. The bundle lacks a verified Ontario Line alignment.</p>
 <button class="feature">Explore station data →</button></section>`;
}
function panel(reset = true) {
  $("#overview").classList.toggle("current", !impact);
  $("#impact").classList.toggle("current", impact);
  $("#panel").innerHTML = impact
    ? scenario()
    : selected
      ? station()
      : comparison();
  if (reset) $("aside").scrollTop = 0;
  createIcons({ icons });
  if ($(".back")) $(".back").onclick = home;
  if ($(".feature"))
    $(".feature").onclick = () => openStation("BLOORYONGE", !impact);
  if ($(".search select"))
    $(".search select").onchange = (e) =>
      e.target.value ? openStation(e.target.value) : home();
  if ($(".year select"))
    $(".year select").onchange = (e) => {
      year = +e.target.value;
      panel(false);
      overlay();
      $(".year select").focus({ preventScroll: true });
    };
}
function fit() {
  const points = active().flatMap((n) => network[n].path);
  if (sim() && bench?.coordinates) points.push(...bench.coordinates());
  const extent = (fn) => [0, 1].map((i) => fn(...points.map((p) => p[i])));
  const narrow = $("#canvas").clientWidth < 600;
  controller?.current.fit([extent(Math.min), extent(Math.max)], {
    left:
      sim() && !narrow
        ? Math.min(310, $("#canvas").clientWidth * 0.25)
        : narrow
          ? 23
          : 55,
    right: narrow
      ? 24
      : sim() && document.body.classList.contains("operations")
        ? Math.min(240, $("#canvas").clientWidth * 0.2)
        : 55,
    top: sim() ? (narrow ? 118 : 68) : narrow ? 120 : 97,
    bottom: sim() ? (narrow ? 230 : 220) : narrow ? 145 : 158,
  });
}
function resetView() {
  if (selected)
    controller?.current.focus(
      network[active().find((n) => network[n].stations[selected])].stations[
        selected
      ].xy,
    );
  else fit();
  redraw();
}
function home() {
  selected = "";
  impact = false;
  panel();
  overlay();
  fit();
  window.scrollTo(0, 0);
}
function openStation(k, scenario = false) {
  if (sim() && bench?.station) return bench.station(k);
  if (sim()) {
    year = bench.year();
    switchMode(false);
  }
  if (scenario) filter = 0;
  selected = k;
  impact = scenario;
  panel();
  overlay();
  resetView();
  if (matchMedia("(max-width:800px)").matches)
    $("aside").scrollIntoView({ block: "start" });
}
function redraw() {
  if (!controller) return;
  const map = controller.current;
  $("#routes").innerHTML = active()
    .map((n) => {
      const d = network[n].path
        .map((p) => {
          const { x, y } = map.xy(p);
          return x.toFixed(1) + "," + y.toFixed(1);
        })
        .join(" ");
      return `<polyline points="${d}" stroke="white" stroke-width="9"/><polyline points="${d}" stroke="var(--c${n})" stroke-width="5.5"/>`;
    })
    .join("");
  if (sim()) bench?.draw?.(map);
  const level = map.level();
  for (const { el, xy, k } of markers) {
    const { x, y } = map.xy(xy);
    el.style.transform = `translate(${x}px,${y}px)`;
    el.classList.toggle(
      "labelled",
      level >= 15.3 ||
        k === selected ||
        [
          "VAUGHANMETROPOLITANCENTRE",
          "FINCH",
          "KENNEDY",
          "KIPLING",
          "UNION",
          "BLOORYONGE",
          "EGLINTON",
          "YORKUNIVERSITY",
          "STCLAIRWEST",
          "JANE",
          "PAPE",
        ].includes(k),
    );
  }
  $("#tip").hidden = true;
}
function overlay() {
  all("[data-l]").forEach((b) =>
    b.setAttribute("aria-pressed", +b.dataset.l === filter),
  );
  all("[data-m]").forEach((b) =>
    b.setAttribute("aria-pressed", b.dataset.m === metric),
  );
  const usage = metric === "usage";
  $("#legend").innerHTML =
    `<strong>${usage ? "Weekday platform usage" : "Logged incidents"}</strong><div class="key">${(usage ? [10000, 50000, 150000] : [50, 400, 1000]).map((v) => `<span><i style="width:${size(v)}px"></i>${v >= 1000 ? v / 1000 + "k" : v}</span>`).join("")}</div>${usage ? ride : log()}`;
  $("#dots").innerHTML = "";
  markers = [];
  const grouped = {};
  for (const n of active())
    for (const [k, s] of Object.entries(network[n].stations)) {
      (grouped[k] ??= []).push({ n, s, v: stat(n, k) });
    }
  for (const [k, list] of Object.entries(grouped)) {
    const { n, s, v } = list.reduce((a, b) =>
      (a.v || 0) >= (b.v || 0) ? a : b,
    );
    const el = document.createElement("button");
    el.dataset.key = k;
    el.className =
      "point l" +
      n +
      (selected === k ? " chosen" : "") +
      (v == null ? " missing" : "");
    el.setAttribute("aria-label", s.name);
    el.style.setProperty("--size", size(v) + "px");
    el.innerHTML = `<i></i><span class="${["KIPLING", "UNION", "JANE", "PAPE"].includes(k) ? "below" : ["YORKUNIVERSITY", "STCLAIRWEST", "VAUGHANMETROPOLITANCENTRE"].includes(k) ? "left" : ["KENNEDY", "BLOORYONGE"].includes(k) ? "above" : ""}">${s.name.replace("Vaughan Metropolitan Centre", "Vaughan MC")}</span>`;
    el.onclick = () => openStation(k);
    el.onmouseenter = el.onfocus = () => {
      const tip = $("#tip"),
        rect = $("#canvas").getBoundingClientRect(),
        pos = el.getBoundingClientRect();
      tip.innerHTML =
        sim() && el.dataset.sim
          ? el.dataset.sim
          : `<strong>${s.name}</strong>` +
            list
              .map(
                (t) =>
                  `<div>${badge(t.n)} ${t.v == null ? "No match" : fmt(t.v) + (usage ? " weekday uses" : " incidents")}</div>`,
              )
              .join("") +
            (usage ? ride : log());
      tip.hidden = false;
      tip.style.left =
        Math.max(
          5,
          Math.min(
            rect.width - tip.offsetWidth - 5,
            pos.x - rect.x - tip.offsetWidth / 2,
          ),
        ) + "px";
      tip.style.top =
        (pos.y - rect.y > tip.offsetHeight + 75
          ? pos.y - rect.y - tip.offsetHeight - 15
          : pos.y - rect.y + 25) + "px";
    };
    el.onmouseleave = el.onblur = () => ($("#tip").hidden = true);
    $("#dots").append(el);
    markers.push({ el, k, xy: s.xy });
  }
  redraw();
}
function size(v) {
  return (
    6 +
    Math.sqrt((v || 0) / (metric === "usage" ? 183091 : 1200)) *
      (levelSmall() ? 14 : 19)
  );
}
function levelSmall() {
  return $("#canvas").clientWidth < 600;
}
all("[data-l]").forEach(
  (b) =>
    (b.onclick = () => {
      filter = +b.dataset.l;
      home();
    }),
);
all("[data-m]").forEach(
  (b) =>
    (b.onclick = () => {
      metric = b.dataset.m;
      if (impact) home();
      else overlay();
    }),
);
$("#overview").onclick = () => {
  filter = 0;
  home();
};
$("#impact").onclick = () => openStation("BLOORYONGE", true);
$("#fit").onclick = fit;
$("#plus").onclick = () => controller.current.zoom(1);
$("#minus").onclick = () => controller.current.zoom(-1);
$("#close").onclick = () => $("dialog").close();
$("#provider").onclick = $("#sources").onclick = (e) => {
  $("article").innerHTML = methods(
    year,
    history[year],
    $("#provider").textContent === "Mapbox"
      ? "Mapbox active"
      : "Fallback active",
  );
  $("dialog").showModal();
  $("dialog").scrollTop = e.currentTarget.id === "provider" ? 99999 : 0;
};
function sim() {
  return document.body.classList.contains("sim");
}
let bench;
function switchMode(on) {
  document.body.classList.toggle("sim", on);
  bench?.stop();
  filter = 0;
  home();
  if (on) bench?.render();
}
$("#network").onclick = () => {
  year = bench.year();
  switchMode(false);
};
$("#explore").onclick = () => switchMode(true);
panel();
controller = await createMap(redraw, resetView);
fit();
overlay();
new ResizeObserver(() => {
  controller.current.size();
  resetView();
}).observe($("#canvas"));

const legacy = new URLSearchParams(location.search).has("history");
if (legacy)
  bench = explorer(
    network,
    history,
    (k) => openStation(k),
    () => $("#sources").click(),
  );
else
  bench = replay(
    network,
    history,
    (k) => {
      switchMode(false);
      if (k) openStation(k);
    },
    () => $("#sources").click(),
    (xy) => controller.current.focus(xy),
    () => controller.current,
  );
