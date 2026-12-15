const palette = {
  proposed: ["#8757cc", "3 6"],
  quoted: ["#396dd3", "9 5"],
  committed: ["#5640a5", "15 3"],
  "under construction": ["#e47915", "7 4"],
  opened: ["#048977", ""],
  paused: ["#95651c", "2 6"],
  cancelled: ["#727987", "4 6"],
  rejected: ["#c34255", "3 6"],
  closed: ["#404956", "4 4"],
  removed: ["#888", "1 7"],
};
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const cash = (v) => "$" + Math.round(v || 0).toLocaleString("en-CA") + "M";
const num = (n) => Math.round(n).toLocaleString("en-CA");
const colour = (p) => palette[p.stage][0];
const state = (p) =>
  p.stage === "opened" ? (p.service ? "In service" : "Opened · idle") : p.stage;
export function corridors(projectClick) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.id = "corridors";
  document.getElementById("dots").after(svg);
  const card = document.createElement("section");
  card.id = "program";
  card.className = "box bench";
  document.getElementById("canvas").append(card);
  let frame,
    projector,
    compact = innerWidth < 800;
  function draw(map = projector) {
    projector = map;
    if (!map || !frame) return;
    svg.innerHTML = frame.projects
      .map((p) => {
        if (!p.path.length) return "";
        const pts = p.path.map((t) => map.xy(t.xy));
        const line = pts.map((pt) => pt.x + "," + pt.y).join(" ");
        const [color, dash] = palette[p.stage];
        const faded = ["cancelled", "removed", "rejected"].includes(p.stage);
        return `<g data-id="${p.id}" style="color:${color};opacity:${faded ? 0.52 : 1}" role="button" tabindex="0" aria-label="Project ${esc(p.name)}"><title>${esc(p.name)} · ${state(p)}</title>
 <polyline points="${line}" stroke="transparent" stroke-width="19"/>
 <polyline points="${line}" stroke="white" stroke-width="8"/>
 <polyline points="${line}" stroke="currentColor" stroke-width="4.5" stroke-dasharray="${dash || "none"}"/>
 ${pts.map((pt, i) => `<circle cx="${pt.x}" cy="${pt.y}" r="${p.path[i].anchor ? 7 : 5.5}" data-stop="${i}" fill="${p.skipped?.includes(i) ? "#aaa" : p.service && !p.path[i].anchor ? color : "white"}" stroke="currentColor" stroke-width="2.8"><title>${esc(p.path[i].name)}</title></circle>`).join("")}</g>`;
      })
      .join("");
  }
  function activate(e) {
    const node = e.target.closest("[data-id]");
    if (node) projectClick(node.dataset.id, e.target.dataset.stop);
  }
  svg.addEventListener("click", activate);
  svg.addEventListener("keydown", (e) => {
    if (e.key === "Enter") activate(e);
  });
  function update(f) {
    const open = card.querySelector("details")?.open;
    frame = f;
    card.classList.toggle("collapsed", compact);
    card.innerHTML = `<button id="programToggle">Capital plan · ${f.projects.length} <span>${compact ? "＋" : "−"}</span></button>
 <div><div class="balance">${cash(f.capital)} <span>capital left</span></div>
 ${f.projects.map((p) => `<button data-plan="${p.id}"><i style="background:${colour(p)}"></i><span>${esc(p.name)}<small>${state(p)}${p.quote ? " · " + cash(p.paid) + " / " + cash(p.quote.build) : ""}</small></span>›</button>`).join("") || "<small>No proposals this year</small>"}
 <details id="stageKey"><summary>Map key · synthetic routes</summary>${Object.entries(
   palette,
 )
   .map(
     ([k, [c, d]]) =>
       `<span><i style="border-top:3px ${d ? "dashed" : "solid"} ${c}"></i>${k}</span>`,
   )
   .join(
     "",
   )}<small>Concepts only. No engineering or planning approval.</small></details></div>`;
    if (open) card.querySelector("details").open = true;
    card.querySelector("#programToggle").onclick = () => {
      compact = !compact;
      update(f);
    };
    card
      .querySelectorAll("[data-plan]")
      .forEach((b) => (b.onclick = () => projectClick(b.dataset.plan)));
  }
  return { draw, update };
}
export function projectDetail(run, idx, id, stop) {
  const f = run.frames[idx],
    p = f.projects.find((x) => x.id === id),
    q = p.quote;
  const route = p.path
    .map((s, i) =>
      p.skipped?.includes(i)
        ? "<s>" + esc(s.name) + "</s>"
        : i === +stop
          ? "<b>" + esc(s.name) + "</b>"
          : esc(s.name),
    )
    .join(" → ");
  const final = run.frames.at(-1).projects.find((x) => x.id === id);
  const timeline = run.frames
    .slice(0, idx + 1)
    .flatMap((t) => [
      ...t.log
        .filter((a) => a.request?.id === id)
        .map(
          (a) =>
            `<p><b>${t.year} · ${esc(a.request.type)} · ${a.status}</b><br>${esc(a.request.reason)}<br>${esc(a.decision)} · ${cash(a.cost)} applied. ${esc(a.effect)}</p>`,
        ),
      ...t.events
        .filter((e) => e.id === id)
        .map(
          (e) =>
            `<p><b>${t.year} · ${e.type}</b> · ${cash(e.cost)}<br>${e.reason}</p>`,
        ),
    ]);
  return `<small>SIMULATION · ${f.year} · ${state(p)}</small><h2>${esc(p.name)}</h2>
 <p>${route}</p><p>${esc(p.reason)}</p>${p.error ? "<p>" + esc(p.error) + "</p>" : ""}
 ${p.km ? `<p>${p.kind} · ${p.km.toFixed(1)} km · hypothetical straight segments</p>` : ""}
 <h3>Expectations and outcomes</h3>
 <p>${p.expected != null ? num(p.expected) + " additional completed weekday trips expected. " : ""}${num(p.completed)} modeled in ${f.year}.${p.firstService ? " Difference from proposal · " + num(p.completed - p.expected) + " trips." : " No service yet."}</p>
 ${
   q
     ? `<p>Quote · ${cash(q.build)} construction plus ${cash(45 * q.trains)} dedicated fleet. ${cash(q.annual)} per full operating year.</p>
 <p>Paid · ${cash(p.paid)} works and ${cash(p.fleetPaid)} fleet from capital. Current operations ${cash(p.operating)} · outstanding maintenance ${cash(p.backlog)}.</p>
 <p>Build · ${p.progress} of ${q.duration} annual draws. ${p.committed ? "Target " + (p.committed + q.duration) + "." : ""} ${p.opened ? "Opened " + p.opened + "." : ""} ${p.firstService ? "First service " + p.firstService + "." : ""}</p>
 <p>Trains · ${p.fleet} available of ${q.trains} required, ${p.pending} ordered. Service ${p.service}%. ${p.demand ? "Synthetic demand " + num(p.demand) + " per weekday." : ""}</p>`
     : "<p>No construction quote yet.</p>"
 }
 <p>Model scenario only. Neither a forecast nor evidence of buildability.</p>
 <details><summary>Final outcome · ${run.frames.at(-1).year}</summary><p>${state(final)} · ${num(final.completed)} simulated trips per weekday. ${final.firstService ? "Service began in " + final.firstService + "." : "Never carried passengers."} ${cash(final.paid)} spent on construction.</p></details>
 <h3>Project history through ${f.year}</h3>${timeline.join("")}`;
}
