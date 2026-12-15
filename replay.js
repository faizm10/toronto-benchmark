import { corridors, projectDetail } from "./corridors.js";
import {
  simulate,
  sensitivity,
  start,
  advance,
  observe,
  defaults,
  ranges,
  policies,
  version,
} from "./simulator";
const $ = (id) => document.getElementById(id);
const safe = (s) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const fmt = (x) => Math.round(x).toLocaleString("en-CA");
const money = (x) => (x < 0 ? "−" : "") + "$" + Math.abs(x).toFixed(1) + "M";
const percent = (x) => x.toFixed(1) + "%";
const metrics = {
  completed: ["Completed trips", "synthetic / weekday", fmt],
  additional: ["Expansion trips", "synthetic / weekday", fmt],
  capital: ["Capital balance", "CAD at year end", money],
  capitalSpent: ["Capital spending", "works & fleet / yr", money],
  riders: ["Core ridership", "boardings / weekday", fmt],
  crowding: ["Crowding", "highest demand / capacity", percent],
  reliability: ["Reliability", "delivered / planned", percent],
  operating: ["Operating costs", "CAD / year", money],
  backlog: ["Maintenance backlog", "CAD at year end", money],
  budget: ["Budget balance", "CAD at year end", money],
  service: ["Service", "trips / weekday", fmt],
  spending: ["Operating fund spend", "CAD / year", money],
};
const badge = (n) => `<b class="badge ${n === 1 ? "one" : "two"}">${n}</b>`;
const option = (name, value) => new Option(name, value);
const match = (a, b) =>
  JSON.stringify(a.config) === JSON.stringify(b.config) &&
  a.version === b.version;
const label = (r) => policies[r.agent] || r.model?.name || "Local AI";
const labels = {
  completed: "Completed trips",
  service: "Service",
  crowding: "Crowding",
  reliability: "Reliability",
  finance: "Financial sustainability",
  maintenance: "Maintenance",
};
const average = (r, key) =>
  r.frames.reduce((t, f) => t + f.scores[key], 0) / r.frames.length;
const storageKey = version + "-runs";
export function replay(net, hist, openData, sources, focus, getMap) {
  document.body.classList.add("operations");
  $("explore").textContent = "Replay";
  const existing = JSON.parse(localStorage.getItem(storageKey) || "[]");
  const runs = [];
  const pair = (config) => {
    for (const id of ["planner", "adaptive", "fixed"])
      if (
        !runs.some(
          (r) =>
            r.agent === id &&
            JSON.stringify(config) === JSON.stringify(r.config),
        )
      )
        runs.push(simulate(net, hist, config, id));
  };
  pair(defaults);
  for (const r of existing) {
    pair(r.config);
    if (r.agent === "ai") runs.push(r);
  }
  let current = runs[0],
    other = runs[1],
    idx = 0,
    timer,
    speed = 1,
    place = "",
    expanded = false,
    fold = innerWidth <= 800;
  const plan = corridors((id, stopIndex) =>
    modal(projectDetail(current, idx, id, stopIndex)),
  );
  const title = (r) =>
    label(r) +
    " · S" +
    r.config.seed +
    (r.agent === "ai" ? " #" + (runs.indexOf(r) + 1) : "");
  const stations = [
    ...new Set([1, 2].flatMap((n) => Object.keys(net[n].stations))),
  ].sort();
  const name = (k) => net[1].stations[k]?.name || net[2].stations[k]?.name;
  $("find").outerHTML =
    '<input type="search" id="find" list="places" autocomplete="off" aria-label="Station search" placeholder="Search"><datalist id="places"></datalist>';
  $("places").replaceChildren(...stations.map((k) => option(name(k), name(k))));
  const normalize = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  function lookup(partial) {
    const q = normalize($("find").value);
    const key =
      stations.find((k) => k === q) ||
      (partial && q && stations.find((k) => k.includes(q)));
    if (key) {
      $("find").value = "";
      $("find").blur();
      station(key);
    }
  }
  $("find").oninput = (e) => {
    if (!e.inputType || e.inputType === "insertReplacementText") lookup(false);
  };
  $("find").onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      lookup(true);
    }
  };
  document.addEventListener("keydown", (e) => {
    if (
      (e.metaKey || e.ctrlKey) &&
      e.key.toLowerCase() === "k" &&
      document.body.classList.contains("sim") &&
      !document.querySelector("dialog[open]")
    ) {
      e.preventDefault();
      $("find").focus();
    }
  });
  $("newrun").lastChild.textContent = "New run";
  $("newrun").onclick = setup;
  $("network").onclick = () => openData();
  $("about").onclick = info;
  $("about").title = "Scores and methodology";
  $("measure").replaceChildren(
    ...Object.entries(metrics).map(([k, [v]]) => option(v, k)),
  );
  $("compare").insertAdjacentHTML(
    "beforebegin",
    '<select id="window" aria-label="Time range"><option value="30">All years</option><option value="10">10 years</option><option value="5">5 years</option></select>',
  );
  $("dock").insertAdjacentHTML(
    "beforeend",
    '<input id="scrub" type="range" min="0" step="1" aria-label="Replay year">',
  );
  $("play").innerHTML = "▶";
  $("measure").onchange = render;
  $("window").onchange = render;
  $("speed").insertAdjacentHTML(
    "afterend",
    '<div class="legendEvents"><span>Decision</span><span>Disruption</span><span>Rejected</span><span>Project</span></div>',
  );
  function choose(r) {
    current = r;
    idx = 0;
    place = "";
    expanded = false;
    stop();
    $("run").replaceChildren(
      ...runs.map((a, i) =>
        option(
          title(a) +
            " · " +
            a.config.years +
            "y" +
            (runs.filter(
              (x) =>
                x.config.seed === a.config.seed &&
                x.config.years === a.config.years &&
                x.agent === a.agent,
            ).length > 1
              ? " · #" + (i + 1)
              : ""),
          i,
        ),
      ),
    );
    $("run").value = runs.indexOf(r);
    const compatible = runs.filter((a) => a !== r && match(a, r));
    $("compare").replaceChildren(
      ...compatible.map((a) =>
        option(
          "vs " +
            label(a) +
            (a.agent === "ai" ? " #" + (runs.indexOf(a) + 1) : ""),
          runs.indexOf(a),
        ),
      ),
    );
    other = compatible.find((a) => a.agent === "fixed") || compatible[0];
    $("compare").value = runs.indexOf(other);
    $("scrub").max = r.frames.length - 1;
    render();
  }
  $("run").onchange = () => choose(runs[+$("run").value]);
  $("compare").onchange = () => {
    other = runs[+$("compare").value];
    render();
  };
  function jump(i) {
    stop();
    idx = i;
    render();
  }
  $("scrub").oninput = (e) => jump(+e.target.value);
  $("next").onclick = () => jump(Math.min(idx + 1, current.frames.length - 1));
  $("prev").onclick = () => jump(Math.max(0, idx - 1));
  function stop() {
    clearInterval(timer);
    timer = null;
    $("play").innerHTML = "▶";
    $("play").ariaLabel = "Play";
  }
  function play() {
    if (timer) return stop();
    if (idx === current.frames.length - 1) idx = 0;
    $("play").textContent = "Ⅱ";
    $("play").ariaLabel = "Pause";
    render();
    timer = setInterval(() => {
      idx++;
      render();
      if (idx >= current.frames.length - 1) stop();
    }, 1500 / speed);
  }
  $("play").onclick = play;
  $("speed").onclick = () => {
    speed = speed === 4 ? 1 : speed * 2;
    $("speed").textContent = speed + "×";
    if (timer) {
      stop();
      play();
    }
  };
  function station(k) {
    stop();
    place = k;
    fold = false;
    expanded = false;
    focus((net[1].stations[k] || net[2].stations[k]).xy);
    render();
  }
  function mapFrame(f) {
    $("tip").hidden = true;
    for (const el of document.querySelectorAll(".point")) {
      const k = el.dataset.key;
      const lines = f.lines.filter((l) => net[l.line].stations[k]);
      const intensity = Math.max(
        ...lines.map(
          (l) => (net[l.line].stations[k].usage * l.riders) / l.boardings,
        ),
      );
      el.style.setProperty(
        "--volume",
        6 + Math.sqrt(intensity / 180000) * 13 + "px",
      );
      el.classList.toggle(
        "disrupted",
        lines.some((l) => l.event === k),
      );
      el.classList.toggle("picked", place === k);
      el.dataset.sim =
        "<strong>" +
        name(k) +
        " · " +
        f.year +
        "</strong>" +
        lines
          .map(
            (l) =>
              `<div>${badge(l.line)} ${fmt((net[l.line].stations[k].usage * l.riders) / l.boardings)} simulated weekday uses</div>`,
          )
          .join("");
    }
    f.lines.forEach((l) =>
      $("canvas").style.setProperty(
        "--width" + l.line,
        (2.7 * l.service) / 100 + "px",
      ),
    );
  }
  function actions(f) {
    return (
      f.log
        .map((a) => {
          const r = a.request || {};
          if (a.account)
            return `<div class="action"><b class="${a.status === "Rejected" ? "reject" : "ok"}">${a.status}</b><strong>${safe(r.type)} · ${safe(r.id || r.amount)}</strong><p>${safe(r.reason)}</p>${r.benefit ? safe(r.benefit) : ""}<div>Quote ${a.quote == null ? "—" : money(a.quote)} · ${money(a.cost)} applied</div><small>${safe(a.decision)}. ${safe(a.effect)}</small></div>`;

          return `<div class="action"><b class="${a.status === "Rejected" ? "reject" : "ok"}">${a.status}</b><strong>L${safe(r.line)} · ${safe(r.type)} ${safe(r.amount)}${r.type === "repair" ? "M CAD" : r.type === "service" ? " pts" : " trains"}</strong>
 <p>${safe(r.reason || "No explanation supplied")}</p>
 <div>Quote ${a.quote == null ? "unavailable" : money(a.quote)} · Applied ${money(a.cost)}</div><small>${a.decision}. ${a.effect}.</small></div>`;
        })
        .join("") || "<p>No new requests. Existing service continues.</p>"
    );
  }
  function panel(f) {
    const el = $("choices"),
      rejected = f.log.filter((a) => a.status === "Rejected").length;
    const oldScroll = el.scrollTop;
    const events = f.lines.filter((l) => l.event);
    const status = place ? name(place) : "Network operations";
    el.classList.toggle("compact", fold);
    el.innerHTML = `<button id="fold"><span>Simulation · ${f.year}</span>${fold ? "＋" : "−"}</button><div>
 <h3>${status}</h3>
 ${f.lines
   .filter((l) => !place || net[l.line].stations[place])
   .map(
     (l) =>
       `<div class="lineStat">${badge(l.line)}<span>${place ? fmt((net[l.line].stations[place].usage * l.riders) / l.boardings) + " weekday uses" : fmt(l.deliveredTrips) + " trips/day"}</span><strong>${percent(l.pressure)} load</strong></div>`,
   )
   .join("")}
 <small>${place ? "Scaled platform usage · line-wide load" : "Circle size shows simulated weekday platform usage. Load is line demand ÷ capacity."}</small>
 ${place ? '<button id="original">View TTC station data ↗</button><button id="clearPlace">Back to network</button>' : ""}
 ${events.map((l) => `<button class="shock" data-site="${l.event}">● L${l.line} disruption · ${name(l.event)}</button>`).join("")}
 <button id="log">${f.log.length} requests · ${rejected} rejected <span>${expanded ? "Hide −" : "Details +"}</span></button>
 ${
   expanded
     ? `<div class="records"><strong>${safe(label(current))} · ${f.year}</strong>
 <p>${money(f.observation.funds + f.transfer)} available · ${money(f.metrics.spending)} spent · ${money(f.cash)} carried · ${money(f.expired)} expired</p>
 ${f.lines.map((l) => `<p>L${l.line} · ${l.delivered} replacements delivered. ${l.event ? name(l.event) + " disruption adds $12M wear and 0.55 to the incident multiplier. " : ""}${fmt(l.incidentMinutes)} modeled delay min · ${percent(l.reliability)} reliability · ${money(l.backlog)} backlog.</p>`).join("")}
 <p>Capital · ${money(f.observation.capitalAvailable)} available, ${money(f.transfer)} shifted to operations, ${money(f.metrics.capitalSpent)} spent.</p>
 ${f.events.map((e) => `<p><b>${safe(e.id)} · ${e.type}</b> · ${money(e.cost)}<br>${e.reason}</p>`).join("")}
 ${actions(f)}
 <details><summary>Compare · ${safe(label(other))}</summary>${actions(other.frames[idx])}</details></div>`
     : ""
 }
 <button id="results">Scores & export <span>↗</span></button></div>`;
    $("fold").onclick = () => {
      fold = !fold;
      panel(f);
    };
    $("log").onclick = () => {
      stop();
      expanded = !expanded;
      panel(f);
      if (expanded) el.scrollTop = $("log").offsetTop - 6;
    };
    $("results").onclick = info;
    el.querySelectorAll("[data-site]").forEach(
      (b) =>
        (b.onclick = () => {
          station(b.dataset.site);
          expanded = true;
          panel(f);
        }),
    );
    if (place) {
      $("original").onclick = () => openData(place);
      $("clearPlace").onclick = () => {
        place = "";
        $("fit").click();
        render();
      };
    }
    if (expanded) el.scrollTop = oldScroll;
  }
  function render() {
    const f = current.frames[idx],
      key = $("measure").value,
      [metric, unit, display] = metrics[key];
    const count = Math.min(+$("window").value, current.frames.length);
    const offset = Math.min(
      Math.max(0, idx - Math.floor(count / 2)),
      current.frames.length - count,
    );
    const series = [current, other].map((r) =>
      r.frames.slice(offset, offset + count).map((frame) => frame.metrics[key]),
    );
    const max = Math.max(...series.flat()),
      min = Math.min(...series.flat()),
      pad = Math.max(0.1, (max - min) * 0.16);
    const low = min - pad,
      high = max + pad;
    const y = (v) => (100 * (high - v)) / (high - low);
    const x = (i) => (100 * i) / (count - 1);
    const path = (a) => a.map((v, i) => x(i) + "," + y(v)).join(" ");
    $("runname").textContent = f.year + " · Simulated";
    $("summary").innerHTML =
      `<b>${metric}</b><strong>${display(f.metrics[key])}</strong><span>${unit}</span><div>vs ${display(other.frames[idx].metrics[key])}</div>`;
    $("scrub").value = idx;
    $("scrub").ariaValueText = String(f.year);
    $("chart").innerHTML =
      `<div class="grid"><small>${display(high)}</small><small>${display(low)}</small><svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#3279fc" stop-opacity=".32"/><stop offset="1" stop-color="#3279fc" stop-opacity=".01"/></linearGradient></defs><polygon points="0,100 ${path(series[0])} 100,100" fill="url(#shade)"/><polyline points="${path(series[1])}" stroke="#8695aa" stroke-dasharray="4 4"/><polyline points="${path(series[0])}" stroke="#3176eb"/></svg>
 ${series[0]
   .map((v, i) => {
     const a = current.frames[i + offset],
       shock = a.lines.some((l) => l.event),
       milestone =
         a.events.some((e) => e.type === "opened") ||
         a.log.some((x) => ["committed", "proposed"].includes(x.status)),
       rejected = a.log.some((l) => l.status === "Rejected");
     const tick =
       i === count - 1 ||
       i === 0 ||
       (i % Math.ceil(count / (innerWidth < 800 ? 4 : 9)) === 0 &&
         count - 1 - i >= Math.ceil(count / (innerWidth < 800 ? 6 : 14)));
     return `<button style="left:${x(i)}%;width:${100 / (count - 1)}%;max-width:62px" class="${idx === i + offset ? "cursor" : ""}" aria-label="${a.year} decisions" title="${a.year} · ${display(v)} vs ${display(series[1][i])} · ${a.log.length} requests${shock ? " · disruption" : ""}${rejected ? " · rejection" : ""}">${tick ? "<span>" + a.year + "</span>" : ""}<i style="top:${y(v)}%"></i><em class="${milestone ? "milestone" : shock ? "alert" : ""} ${rejected ? "denied" : ""}"></em></button>`;
   })
   .join("")}</div>`;
    $("chart")
      .querySelectorAll("button")
      .forEach(
        (b, i) =>
          (b.onclick = () => {
            fold = false;
            place = "";
            expanded = true;
            jump(offset + i);
            $("choices").scrollTop = $("log").offsetTop - 6;
          }),
      );
    plan.update(f);
    plan.draw(getMap());
    mapFrame(f);
    panel(f);
  }
  function modal(html) {
    stop();
    $("instructions").innerHTML = html;
    $("task").showModal();
    $("task").scrollTop = 0;
  }
  function scenarioTest() {
    const demand = [0.6, 1, 1.4];
    const base = current.config;
    const results = demand.map((x) => {
      const a = sensitivity(net, hist, current, x),
        b = sensitivity(net, hist, other, x);

      const per = (r) =>
        Math.round(
          r.frames.reduce((t, f) => t + f.metrics.completed, 0) /
            r.frames.length,
        );
      return `<tr><td>${x}×</td><td>${fmt(per(a))}</td><td>${fmt(per(b))}</td><td>${fmt(per(a) - per(b))}</td></tr>`;
    });
    return `<h3>Synthetic expansion demand</h3><p>Mean completed trips per weekday. The same recorded tools are replayed against three new demand multipliers with seed ${base.seed}. These are stress tests with no new decisions or AI calls.</p>
 <table><thead><tr><th>Demand</th><th>Selected</th><th>Other</th><th>Gap</th></tr></thead><tbody>${results.join("")}</tbody></table>`;
  }
  function info() {
    const p = current.config,
      f = current.frames[idx];
    const seeds = [
      p.seed,
      p.seed === 999999 ? 1 : p.seed + 1,
      p.seed > 999997 ? 3 : p.seed + 2,
    ];
    const variants = seeds.map((seed) =>
      simulate(
        net,
        hist,
        { ...p, seed },
        current.agent === "ai" ? "fixed" : current.agent,
      ),
    );
    modal(`<h2>Simulation report</h2><p>${safe(title(current))} vs ${safe(label(other))} · 2027–${current.frames.at(-1).year} · annual steps · seed ${p.seed}</p>
 <p>The TTC baseline holds the 2026 timetable and a fixed repair allowance. The rule operator responds to demand, backlog and vehicle age. Both are non-AI policies. This is a hypothetical exercise.</p><p>Blue is the selected operator. Dashed grey is the comparison under identical shocks and assumptions. Timeline dots mark decisions, purple marks project milestones, orange marks disruptions and a red outline marks rejected requests.</p>
 <button class="primary" id="download">Export both runs · JSON ↓</button>
 <h3>Scores out of 100</h3>
 <table><thead><tr><th>Metric</th><th>${f.year}</th><th>Run mean</th><th>Other mean</th></tr></thead><tbody>${Object.entries(
   labels,
 )
   .map(
     ([k, l]) =>
       `<tr><td>${l}</td><td>${f.scores[k].toFixed(1)}</td><td>${average(current, k).toFixed(1)}</td><td>${average(other, k).toFixed(1)}</td></tr>`,
   )
   .join("")}</tbody></table>
 <p>Each score is 100 times the following ratio, clipped to 0–100. Years count equally. No combined ranking.</p>
 <ul><li>Completed trips = synthetic weekday journeys / 1,296,382 (120% of core reference boardings).</li><li>Service = delivered weekday trips / 1,478 GTFS trips.</li><li>Crowding = inverse of the highest line demand / capacity ratio.</li><li>Reliability = core delivery ratio blended with new service by nominal capacity.</li><li>Finance = 1 + negative closing balance / annual funding, with surpluses scoring 100.</li><li>Maintenance = 1 − backlog / $1,000M.</li></ul>
 <details><summary>Underlying metrics for ${f.year}</summary>${Object.entries(
   metrics,
 )
   .map(
     ([k, [l, u, d]]) =>
       `<p>${l} · ${d(f.metrics[k])} vs ${d(other.frames[idx].metrics[k])} ${u}</p>`,
   )
   .join(
     "",
   )}<p>Planned weekday trips · ${f.lines.reduce((s, l) => s + l.planned, 0)} vs ${other.frames[idx].lines.reduce((s, l) => s + l.planned, 0)}</p></details>
 <h3>Seed sensitivity · ${label(variants[0])}</h3>
 <p>Final synthetic completed weekday trips with the same assumptions</p>${variants.map((v) => `<div class="pair">Seed ${v.config.seed} <strong>${fmt(v.frames.at(-1).metrics.completed)}</strong></div>`).join("")}
 ${scenarioTest()}<h3>Scenario assumptions</h3>
 <p>Annual capital ${money(p.capital)} · new demand ${p.synthetic}×. The non-AI Capital planner follows a scripted investment program. Map proposals are unverified concepts. Each project requires approval, staged funding and dispatch.</p>
 <p>${p.growth}% annual demand growth with random variation, ${money(p.funding)} annual funding and ${p.wear}× wear. Service starts at the 15 Dec 2026 merged GTFS schedule. Demand starts at TTC Sep 2024–Nov 2025 weekday boardings. Jan–Oct 2026 logged service delay minutes set incident scale. Operating costs start at an assumed 22% of the $3.028B TTC-wide 2026 gross budget.</p>
 <p>These are hypothetical line aggregates. Platform usage scales with modeled boardings. It cannot identify station pairs or peak loads. The exercise neither runs TTC service nor measures operator safety.</p>
 <p><a href="/methodology.html" target="_blank">Simulator formulas & limits ↗</a> · <a href="/?history=1">Historical review challenge ↗</a></p><button id="citations">TTC sources & methodology ↗</button>`);
    $("citations").onclick = () => {
      $("task").close();
      sources();
    };
    $("download").onclick = () => {
      const a = document.createElement("a");
      a.download = "toronto-" + p.seed + ".json";
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify({ current, other }, null, 2)], {
          type: "application/json",
        }),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
  }
  let abort;
  $("task").addEventListener("close", () => abort?.abort());
  async function setup() {
    const fields = {
      years: "Years from 2027",
      seed: "Random seed",
      growth: "Demand growth % / yr",
      funding: "Annual funds · CAD M",
      wear: "Wear multiplier",
      capital: "Annual capital · CAD M",
      synthetic: "New demand × (0.4–1.8)",
    };
    modal(`<h2>New simulation</h2><p>Delegate operations and expansion for one year per step. Every run gets matched non-AI baselines.</p>
 <label>Operator<select id="model"><option value="planner">Capital planner · non-AI</option><option value="adaptive">Rule operator · non-AI</option><option value="fixed">TTC baseline · non-AI</option></select></label>
 <div id="params">${Object.entries(fields)
   .map(
     ([k, label]) =>
       `<label>${label}<input id="p-${k}" type="number" min="${ranges[k][0]}" max="${ranges[k][1]}" step="${["seed", "years"].includes(k) ? 1 : "any"}" value="${current.config[k]}" required></label>`,
   )
   .join("")}</div>
 <p id="connection">Looking for local Ollama models…</p><p id="estimate"></p>
 <button id="start">Start simulation</button><p role="status" id="progress"></p>`);
    const model = $("model"),
      conn = $("connection"),
      btn = $("start"),
      progress = $("progress");
    const inputs = Object.keys(fields).map((k) => $("p-" + k));
    const estimate = () => {
      $("estimate").textContent = model.value.startsWith("ai:")
        ? `Up to ${inputs[0].value} local calls · one per year. No paid API. Closing stops the run.`
        : "0 model calls · deterministic baseline";
    };
    inputs[0].oninput = model.onchange = estimate;
    estimate();
    btn.onclick = async () => {
      if (!inputs.every((i) => i.reportValidity())) return;
      const cfg = {
        ...defaults,
        ...Object.fromEntries(
          Object.keys(fields).map((k, i) => [k, inputs[i].valueAsNumber]),
        ),
      };
      const ai = model.value.startsWith("ai:");
      const lock = (v) =>
        [btn, model, ...inputs].forEach((b) => (b.disabled = v));
      lock(true);
      try {
        let result;
        if (ai) {
          abort = new AbortController();
          const signal = abort.signal;
          result = start(net, hist, cfg, "ai");
          result.created = new Date().toISOString();
          for (let i = 0; i < cfg.years; i++) {
            progress.textContent = `Year ${i + 1} of ${cfg.years} · waiting for local decision…`;
            const observation = observe(result);
            const res = await fetch("/api/bench/operate", {
              method: "POST",
              headers: { "Content-Type": "application/json", "X-TTC-Run": "1" },
              body: JSON.stringify({ name: model.value.slice(3), observation }),
              signal,
            });
            const payload = await res.json();
            if (!res.ok) throw Error(payload.error);
            if (payload.model?.name !== model.value.slice(3))
              throw Error("Unexpected operator identity");
            if (
              payload.version !== version ||
              (result.model && result.model.digest !== payload.model.digest)
            )
              throw Error("Engine or model changed during this run");
            result.model = payload.model;
            result.system = payload.system;
            advance(result, payload.actions, {
              model: payload.model,
              temperature: 0.2,
              seed: observation.year,
            });
          }
        }
        pair(cfg);
        if (ai) runs.push(result);
        else
          result = runs.find(
            (r) =>
              r.agent === model.value &&
              JSON.stringify(r.config) === JSON.stringify(cfg),
          );
        let stored = true;
        if (
          !existing.includes(result) &&
          !existing.some(
            (r) =>
              result.agent !== "ai" &&
              r.agent === result.agent &&
              match(r, result),
          )
        ) {
          existing.push(result);
          try {
            localStorage.setItem(storageKey, JSON.stringify(existing));
          } catch {
            stored = false;
          }
        }
        $("task").close();
        choose(result);
        if (!stored) {
          info();
          $("instructions").insertAdjacentHTML(
            "afterbegin",
            "<p>Browser storage full. Export this session before leaving.</p>",
          );
        }
      } catch (e) {
        progress.textContent = "Run stopped. " + e.message;
        lock(false);
      }
    };
    try {
      const list = await (await fetch("/api/bench")).json();
      if (!list.length) throw Error();
      for (const m of list)
        model.add(option(m.name + " · local AI", "ai:" + m.name));
      conn.textContent =
        "Local Ollama available. Only completed runs are saved in this browser.";
    } catch {
      conn.textContent =
        "For local AI, start Ollama with a text model and open the Vite app on localhost. Both baselines work offline.";
    }
  }
  choose(current);
  requestAnimationFrame(() => $("fit").click());
  return {
    render,
    stop,
    station,
    draw: plan.draw,
    coordinates: () =>
      current.frames[idx].projects.flatMap((p) => p.path.map((t) => t.xy)),
    year: () => 2026,
  };
}
