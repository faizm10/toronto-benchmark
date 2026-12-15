import {
  years,
  locations,
  values,
  top,
  regression,
  score,
  prompt,
} from "./bench";
import saved from "./public-run.json";
const $ = (id) => document.getElementById(id);
const number = (n) => n.toLocaleString("en-CA");
const clean = (s) => s.replace(/[^A-Za-z0-9_.: /-]/g, "");
const pretty = (s) => clean(s).replace("qwen3.5:4b", "Qwen 3.5 4B");
const item = (name, value) => new Option(name, value);
export function explorer(net, data, station, sources) {
  const sites = locations(net);
  const local = JSON.parse(localStorage.getItem("ttc-runs-v1") || "[]");
  const runs = [];
  const add = (r) => {
    const index = runs.filter((t) => t.name === r.name).length + 1;
    const label = pretty(r.name) + (r.date ? " · Run " + index : "");
    const results = r.rounds.map(({ year, picks }) =>
      score(data, sites, year, picks),
    );
    runs.push({
      ...r,
      label,
      results,
      mean: results.reduce((s, r) => s + r.score, 0) / results.length,
    });
    for (const id of ["run", "compare"])
      $(id).add(item((id === "compare" ? "vs " : "") + label, runs.length - 1));
  };
  add(saved);
  add({
    name: "Prior year",
    rounds: years.map((year) => ({
      year,
      picks: top(values(data, sites, year - 1)),
    })),
  });
  add({
    name: "Linear regression",
    rounds: years.map((year) => ({
      year,
      picks: regression(data, sites, year),
    })),
  });
  local.forEach(add);
  $("compare").value = "1";
  $("find").add(item("Find station", ""));
  [...new Set(sites.map((s) => s.k))]
    .sort()
    .forEach((k) => $("find").add(item(sites.find((s) => s.k === k).name, k)));
  $("find").onchange = () => {
    if ($("find").value) station($("find").value);
    $("find").value = "";
  };
  if (matchMedia("(max-width:800px)").matches)
    $("choices").classList.add("compact");
  let idx = 7,
    timer,
    speed = 1;
  const stop = () => {
    clearInterval(timer);
    timer = null;
    $("play").innerHTML = "▶";
    $("play").ariaLabel = "Play";
  };
  function render() {
    const active = runs[$("run").value];
    if ($("run").value === $("compare").value)
      $("compare").value = $("run").value === "1" ? "0" : "1";
    const other = runs[$("compare").value];
    const key = $("measure").value,
      display = (v) => (key === "minutes" ? number(v) : v.toFixed(1) + "%");
    const r = active.results[idx],
      y = r.year,
      actual = values(data, sites, y);
    $("runname").textContent = active.label;
    const picked = r.picks
      .map((id) => ({ ...sites[id], id, v: actual[id] }))
      .sort((a, b) => b.v - a.v);
    $("choices").innerHTML =
      `<button id="fold">Jan–Oct ${y} · 8 picks <span>⌃</span></button><div>${picked.map((p) => `<button data-pick="${p.id}"><b class="badge ${p.n === 1 ? "one" : "two"}">${p.n}</b><span>${p.name}</span><strong>${number(p.v)}</strong></button>`).join("")}<small>TTC delay minutes · ${number(r.minutes)} total</small></div>`;
    $("fold").onclick = () => $("choices").classList.toggle("compact");
    $("choices")
      .querySelectorAll("[data-pick]")
      .forEach((b) => (b.onclick = () => station(sites[b.dataset.pick].k)));
    document.querySelectorAll(".point").forEach((el) => {
      const on = picked.some((p) => p.k === el.dataset.key);
      el.classList.toggle("picked", on);
    });
    $("summary").innerHTML =
      `<b>${$("measure").selectedOptions[0].text} · ${y}</b><strong>${display(r[key])}</strong><span>vs ${display(other.results[idx][key])}</span><button id="rules">How it works ↗</button>`;
    $("rules").onclick = explain;
    const series = [active, other].map((run) => run.results.map((r) => r[key]));
    const max = Math.max(...series.flat()),
      min = Math.min(...series.flat());
    const pad = Math.max((max - min) * 0.2, 1),
      low = Math.max(0, min - pad),
      high = max + pad;
    const height = (v) => 100 - (100 * (v - low)) / (high - low);
    const path = (arr) =>
      arr.map((v, i) => i * 100 + "," + height(v)).join(" ");
    $("chart").innerHTML =
      `<div class="grid"><small>${display(key === "minutes" ? Math.round(high) : high)}</small><small>${display(key === "minutes" ? Math.round(low) : low)}</small><svg viewBox="0 0 700 100" preserveAspectRatio="none"><defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#4088ff" stop-opacity=".32"/><stop offset="1" stop-color="#4088ff" stop-opacity=".02"/></linearGradient></defs><polygon points="0,100 ${path(series[0])} 700,100" fill="url(#shade)"/><polyline points="${path(series[1])}" stroke="#8994a3" stroke-dasharray="4 4"/><polyline points="${path(series[0])}" stroke="#377ff4"/></svg>${years.map((y, i) => `<button style="left:${(100 * i) / 7}%" class="${i === idx ? "cursor" : ""}" title="${y} · ${display(series[0][i])} vs ${display(series[1][i])}"><span>${y}</span><i style="top:${height(series[0][i])}%"></i></button>`).join("")}</div>`;
    $("chart")
      .querySelectorAll("button")
      .forEach(
        (b, i) =>
          (b.onclick = () => {
            stop();
            idx = i;
            render();
          }),
      );
  }
  function explain() {
    const a = runs[$("run").value],
      r = a.results[idx];
    $("instructions").innerHTML = `<h2>Toronto subway benchmark</h2>
 <p>Which eight station-line pairs should get a reliability review? Each round uses earlier January–October logs to target the next January–October. Blue rings mark the picks. Click a station for its TTC data.</p>
 <h3>${r.year} · ${a.label}</h3><p>The model picked locations accounting for ${number(r.minutes)} of ${number(r.total)} matched delay minutes (${r.coverage.toFixed(1)}% coverage). The best eight in hindsight covered ${number(r.possible)}. Dividing the model’s minutes by that maximum gives a score of ${r.score.toFixed(1)}%.</p>
 <h3>Mean score · 2019–2026</h3>${[...runs]
   .sort((a, b) => b.mean - a.mean)
   .map(
     (t) =>
       `<div class="pair">${t.label} <strong>${t.mean.toFixed(1)}%</strong></div>`,
   )
   .join("")}
 <p>Solid blue shows the selected run. Dashed grey shows its comparator. Each round counts equally. Prior year repeats the last top eight. Linear regression fits the two preceding years’ minutes to later minutes using only past rounds, starting with 2016 targets.</p>
 <p>Local language models get three earlier years of anonymized counts in fixed station order. No target outcomes are in the prompt. Missing matches count as zero, interchanges compete separately and unlocated rows are excluded. Reporting patterns, station order and pandemic shifts can affect results. This historical exercise measures targeting accuracy, without estimating avoided delays or passenger impacts.</p>
 ${a.date ? `<details><summary>Run details & prompt</summary><p>${a.date} · ${a.rounds[idx].attempt} attempt(s) · ${a.rounds[idx].ms} ms</p><pre></pre></details>` : ""}
 <p>Source · TTC subway delays, Jan–Oct 2014–2026. Geography · merged GTFS, 15 Dec 2026.</p><button id="method">Full TTC methodology ↗</button>`;
    if (a.date)
      $("instructions").querySelector("pre").textContent = prompt(
        data,
        sites,
        r.year,
      );
    $("method").onclick = () => {
      $("task").close();
      sources();
    };
    $("task").showModal();
  }
  $("about").onclick = explain;
  $("run").onchange = $("compare").onchange = $("measure").onchange = render;
  $("prev").onclick = () => {
    stop();
    idx = (idx + 7) % 8;
    render();
  };
  $("next").onclick = () => {
    stop();
    idx = (idx + 1) % 8;
    render();
  };
  function play() {
    if (timer) return stop();
    if (idx === 7) idx = 0;
    render();
    $("play").textContent = "Ⅱ";
    $("play").ariaLabel = "Pause";
    timer = setInterval(() => {
      idx++;
      render();
      if (idx === 7) stop();
    }, 1500 / speed);
  }
  $("play").onclick = play;
  $("speed").onclick = () => {
    speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
    $("speed").textContent = speed + "×";
    if (timer) {
      stop();
      play();
    }
  };
  let request;
  $("task").onclose = () => request?.abort();
  $("newrun").onclick = async () => {
    stop();
    $("instructions").innerHTML =
      '<h2>Run a model</h2><p>Use local Ollama to pick eight review locations per year. Eight rounds, 2019–2026. Results stay in this browser. Closing pauses the run.</p><select id="model"></select><button id="start" disabled>Start benchmark</button><p role="status" id="status">Looking for installed models…</p>';
    $("task").showModal();
    const status = $("status"),
      start = $("start"),
      model = $("model");
    try {
      const res = await fetch("/api/bench");
      const list = await res.json();
      if (!list.length) throw Error();
      for (const m of list) model.add(item(m.name, m.name));
      if (list.some((m) => m.name === saved.name)) model.value = saved.name;
    } catch {
      status.textContent =
        "Start Ollama with an installed local model and open the app using npm run dev or npm run preview on localhost.";
      return;
    }
    const key = () => "ttc-progress-v1-" + model.value;
    const draft = () =>
      JSON.parse(localStorage.getItem(key()) || "null") || {
        name: model.value,
        date: new Date().toISOString(),
        rounds: [],
      };
    model.onchange = () => {
      start.disabled = false;
      start.textContent = draft().rounds.length
        ? "Resume benchmark"
        : "Start benchmark";
      status.textContent = draft().rounds.length + " of 8 rounds saved.";
    };
    model.onchange();
    start.onclick = async () => {
      request = new AbortController();
      const signal = request.signal,
        r = draft();
      start.disabled = model.disabled = true;
      try {
        for (const year of years.slice(r.rounds.length)) {
          status.textContent =
            "Running " + year + " · " + r.rounds.length + " of 8 complete";
          const res = await fetch("/api/bench", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-TTC-Run": "1" },
            body: JSON.stringify({ name: r.name, year }),
            signal,
          });
          const round = await res.json();
          if (!res.ok) throw Error(round.error);
          if (r.rounds.length && r.rounds[0].digest !== round.digest)
            throw Error(
              "Model version changed. Restore the original version to resume.",
            );
          r.rounds.push(round);
          localStorage.setItem(key(), JSON.stringify(r));
        }
        local.push(r);
        localStorage.setItem("ttc-runs-v1", JSON.stringify(local));
        localStorage.removeItem(key());
        add(r);
        $("compare").value = $("run").value;
        $("run").value = runs.length - 1;
        $("task").close();
        idx = 7;
        render();
      } catch (e) {
        model.disabled = false;
        model.onchange();
        status.textContent =
          e.message + " · " + r.rounds.length + " rounds saved.";
      }
    };
  };
  render();
  return { render, stop, year: () => years[idx] };
}
