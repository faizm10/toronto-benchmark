// Geometry and costs are synthetic planning rules. Coordinates are [longitude, latitude].
export const bounds = [-79.64, 43.63, -79.16, 43.84];
export const tools = [
  "propose",
  "revise",
  "quote",
  "commit",
  "pause",
  "resume",
  "cancel",
  "equip",
  "dispatch",
  "pattern",
  "maintain",
  "close",
  "remove",
  "allocate",
];
// Engine 5 adds stop editing on the operator's own rail lines.
export const stopTools = ["addstop", "dropstop"];
const km = (a, b) => Math.hypot((a[0] - b[0]) * 80, (a[1] - b[1]) * 111);
const check = (ok, msg) => {
  if (!ok) throw Error(msg);
};
const round = (x) => Math.round(x * 1000) / 1000;
const text = (x) =>
  typeof x === "string" && x.trim().length > 0 && x.length <= 48;
const valid = (xy) =>
  Array.isArray(xy) &&
  xy.length === 2 &&
  xy.every(Number.isFinite) &&
  xy[0] >= bounds[0] &&
  xy[0] <= bounds[2] &&
  xy[1] >= bounds[1] &&
  xy[1] <= bounds[3];
const orient = (a, b, c) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function crosses(a, b, c, d) {
  return (
    orient(a, b, c) * orient(a, b, d) <= 0 &&
    orient(c, d, a) * orient(c, d, b) <= 0 &&
    [0, 1].every(
      (i) =>
        Math.max(a[i], b[i]) >= Math.min(c[i], d[i]) &&
        Math.min(a[i], b[i]) <= Math.max(c[i], d[i]),
    )
  );
}
export function geography(net) {
  return [1, 2].map((n) =>
    Object.entries(net[n].stations).map(([key, s]) => [key, ...s.xy]),
  );
}
// Engine 5: catchments from 2021 Census residents. `census` comes from the simulator:
// { origin, step, cols, rows, residents, reference }. A cell is served when its centre is
// within `walk` km of a station; each stop counts unserved residents nearest to it.
export const walk = 0.8;
const live = (p) => !["cancelled", "removed", "rejected"].includes(p.stage);
function cells(census, xy, r) {
  const { origin, step, cols, rows } = census;
  const c0 = Math.max(0, Math.floor((xy[0] - r / 80 - origin[0]) / step[0])),
    c1 = Math.min(cols - 1, Math.floor((xy[0] + r / 80 - origin[0]) / step[0])),
    r0 = Math.max(0, Math.floor((xy[1] - r / 111 - origin[1]) / step[1])),
    r1 = Math.min(rows - 1, Math.floor((xy[1] + r / 111 - origin[1]) / step[1]));
  const out = [];
  for (let y = r0; y <= r1; y++)
    for (let x = c0; x <= c1; x++) {
      const at = [origin[0] + (x + 0.5) * step[0], origin[1] + (y + 0.5) * step[1]];
      if (km(at, xy) <= r) out.push({ i: y * cols + x, at });
    }
  return out;
}
// Points that already serve residents: TTC stations plus stops of live projects.
export function servedPoints(obs, projects, skip) {
  return [
    ...obs.geography.flat().map((g) => g.slice(1)),
    ...projects.filter((p) => p !== skip && live(p)).flatMap((p) => p.path.map((t) => t.xy)),
  ];
}
// Residents per 1 km block that no station serves, largest first.
export function demandMap(census, served, limit = 60) {
  const { origin, step, cols, rows, residents } = census;
  const blocks = new Map();
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const n = residents[y * cols + x];
      if (!n) continue;
      const at = [origin[0] + (x + 0.5) * step[0], origin[1] + (y + 0.5) * step[1]];
      if (served.some((s) => km(s, at) <= walk)) continue;
      const key = (y >> 1) * cols + (x >> 1);
      const b = blocks.get(key) ?? { x: x >> 1, y: y >> 1, n: 0 };
      b.n += n;
      blocks.set(key, b);
    }
  return [...blocks.values()]
    .sort((a, b) => b.n - a.n || a.y - b.y || a.x - b.x)
    .slice(0, limit)
    .map((b) => {
      const at = [origin[0] + (b.x + 0.5) * 2 * step[0], origin[1] + (b.y + 0.5) * 2 * step[1]];
      const near = Math.min(...served.map((s) => km(s, at)));
      return [round(at[0]), round(at[1]), Math.round(b.n), Math.round(near * 10) / 10];
    });
}
// Unserved residents near each added stop ÷ the median existing station's residents, capped at 2.
function catchments5(census, path, served) {
  const added = path.filter((t) => !t.anchor);
  return added.map((t) => {
    let n = 0;
    for (const { i, at } of cells(census, t.xy, walk)) {
      if (served.some((s) => km(s, at) <= walk)) continue;
      const d = km(t.xy, at);
      if (added.some((o) => o !== t && km(o.xy, at) < d)) continue;
      n += census.residents[i];
    }
    return round(Math.min(2, n / census.reference));
  });
}
// Residents within walking distance of a point, served or not (used for the reference).
export function residentsNear(census, xy) {
  return cells(census, xy, walk).reduce((t, { i }) => t + census.residents[i], 0);
}
// Shared corridor geometry checks. Returns the length in km.
function shape(path, kind) {
  let length = 0;
  path.forEach(({ xy }, i) => {
    for (let j = 0; j < i; j++)
      check(km(xy, path[j].xy) >= 0.3, "Stops must be at least 300 m apart");
    if (!i) return;
    const before = path[i - 1].xy,
      d = km(before, xy);
    check(d <= (kind === "transfer" ? 1.6 : 4), "Segment too long");
    if (i > 1)
      check(
        km(path[i - 2].xy, xy) > Math.max(d, km(path[i - 2].xy, before)) * 0.8,
        "Route doubles back",
      );
    for (let j = 1; j < i - 1; j++)
      check(
        !crosses(path[j - 1].xy, path[j].xy, before, xy),
        "Self-crossing corridor",
      );
    length += d;
  });
  check(length <= 18, "Corridor exceeds 18 km");
  return length;
}
const uncertainty = (seed, path) =>
  Math.sin(seed * 109 + path.reduce((s, t) => s + t.xy[0] * 127 + t.xy[1] * 71, 0)) * 9876;
const projectStop = /^([A-Za-z][A-Za-z0-9_-]{0,15}):(\d{1,2})$/;
function proposal(a, obs, projects, ctx = {}) {
  const { kind, id, stops, name, expected, reason } = a;
  check(
    ["new", "extend", "infill", "transfer"].includes(kind) && text(name),
    "Choose a valid project kind and name",
  );
  check(
    Number.isInteger(expected) && expected >= 0 && expected <= 500000,
    "Supply expected weekday completed trips from 0 to 500000",
  );
  check(
    Array.isArray(stops) && stops.length >= 2 && stops.length <= 8,
    "Use 2–8 ordered stops",
  );
  const [one, two] = obs.geography;
  const all = [...one, ...two];
  const order = (key) =>
    obs.geography.map((list) => list.findIndex((x) => x[0] === key));
  const path = stops.map((s) => {
    const link = ctx.census && typeof s === "string" && s.match(projectStop);
    if (link) {
      const q = projects.find((x) => x.id === link[1]);
      const t = q?.path[+link[2]];
      check(
        t && ["new", "extend"].includes(q.kind) && ["committed", "under construction", "paused", "opened", "closed"].includes(q.stage),
        "Project stop must be on a committed or built line of yours",
      );
      return { name: t.name, xy: t.xy, anchor: true, ref: s };
    }
    if (typeof s === "string") {
      const pt = all.find((x) => x[0] === s);
      check(pt, "Unknown TTC anchor");
      return { name: s, xy: pt.slice(1), anchor: true };
    }
    check(
      text(s?.name) && valid(s.xy),
      "Invalid stop name or coordinate outside Toronto sandbox",
    );
    check(
      !all.some((pt) => km(pt.slice(1), s.xy) < 0.22),
      "New stop too near TTC station. Use station ID.",
    );
    return { name: s.name, xy: s.xy, anchor: false };
  });
  const added = path.filter((s) => !s.anchor);
  const first = path[0],
    last = path.at(-1);
  check(
    path.some((s) => s.anchor),
    "Connect to a TTC station by ID",
  );
  if (kind === "new")
    check(
      path.length >= 3 && added.length,
      "New lines need ≥3 stops including a new stop",
    );
  if (ctx.census && !["new", "extend"].includes(kind))
    check(!path.some((s) => s.ref), "Project stops can anchor only new lines and extensions");
  const terminal = (s) => {
    const m = s.ref?.match(projectStop);
    const q = m && projects.find((x) => x.id === m[1]);
    return !!q && [0, q.path.length - 1].includes(+m[2]);
  };
  if (kind === "extend")
    check(
      first.anchor &&
        ([one, two].some((l) => [l[0][0], l.at(-1)[0]].includes(first.name)) || terminal(first)) &&
        added.length === path.length - 1,
      ctx.census ? "Extend from a TTC or project terminal to new stops" : "Extend from a TTC terminal to new stops",
    );
  if (kind === "infill") {
    check(
      path.length === 3 &&
        added.length === 1 &&
        first.anchor &&
        last.anchor &&
        order(first.name).some(
          (i, n) =>
            i >= 0 &&
            order(last.name)[n] >= 0 &&
            Math.abs(i - order(last.name)[n]) === 1,
        ),
      "Infill requires adjacent TTC stops around a new stop",
    );
    check(
      km(first.xy, path[1].xy) + km(last.xy, path[1].xy) <
        km(first.xy, last.xy) * 1.08,
      "Infill must lie along the existing segment",
    );
  }
  if (kind === "transfer")
    check(
      path.length === 2 &&
        !added.length &&
        order(first.name).every((i, n) => i < 0 || order(last.name)[n] < 0),
      "Transfer requires two stations on distinct lines",
    );
  const length = shape(path, kind);
  for (const p of projects.filter(
    (p) => !["cancelled", "removed", "rejected"].includes(p.stage),
  )) {
    check(
      !added.some((s) => p.path.some((t) => km(s.xy, t.xy) < 0.3)),
      "Overlapping project stops",
    );
    if (kind === "transfer")
      check(
        !p.path.every((s) => path.some((t) => s.name === t.name)),
        "Duplicate transfer",
      );
  }
  const catchments = ctx.census
    ? catchments5(ctx.census, path, servedPoints(obs, projects))
    : added.map((t) =>
        round(
          Math.min(1, Math.min(...all.map((row) => km(row.slice(1), t.xy))) / 1.2),
        ),
      );
  return {
    id,
    name,
    kind,
    expected,
    reason,
    path,
    catchments,
    skipped: [],
    ...(ctx.census ? { census: true, mix: uncertainty(obs.seed, path) } : {}),
    km: round(length),
    stage: "proposed",
    proposed: obs.year,
    paid: 0,
    progress: 0,
    fleet: 0,
    pending: 0,
    service: 0,
    backlog: 0,
    completed: 0,
    cumulative: 0,
  };
}
function estimate(p) {
  const stops = p.path.filter((s) => !s.anchor).length,
    rail = ["new", "extend"].includes(p.kind);
  const build = rail
    ? Math.round(230 * p.km + 120 * stops)
    : p.kind === "infill"
      ? 230
      : Math.round(90 + 80 * p.km);
  const trains = rail ? Math.ceil(p.km * 0.6) + 1 : 0;
  const duration = rail ? Math.ceil(p.km / 3) + 2 : 2;
  return {
    build,
    duration,
    trains,
    annual: rail ? Math.ceil(6 * p.km + 6 * stops) : 6,
    nominal:
      rail || (p.census && stops)
        ? Math.round(p.catchments.reduce((a, b) => a + b, 0) * 13500)
        : stops
          ? 9000
          : 5500,
  };
}
// Project management mutates only the working copy for the current year.
export function program(obs, ctx = {}) {
  const projects = structuredClone(obs.projects);
  const events = [];
  const edited = new Set();
  let capital = obs.capitalAvailable,
    transfer = 0;
  const year = obs.year;
  function call(a, free) {
    const { type, id, reason, amount } = a;
    let p = projects.find((x) => x.id === id),
      quote = null,
      cost = 0,
      decision = "Accepted",
      effect = "",
      status = "Accepted";
    try {
      check(
        typeof reason === "string" && reason.trim() && reason.length <= 320,
        "Public reason required",
      );
      if (type === "allocate") {
        check(
          Number.isInteger(amount) &&
            amount >= 1 &&
            amount <= 150 &&
            transfer + amount <= 150 &&
            amount <= capital,
          "Transfer up to $150M per year within capital balance",
        );
        capital -= amount;
        transfer += amount;
        free += amount;
        effect =
          "Moved $" + amount + "M capital to operations, repairs or renewals";
      } else {
        check(
          typeof id === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,15}$/.test(id),
          "Use a short project ID",
        );
        if (type === "propose") {
          check(
            !p && projects.length < 8,
            "Use a unique ID within eight projects",
          );
          p = proposal(a, obs, projects, ctx);
          projects.push(p);
          effect = "Corridor recorded for review only";
        } else {
          check(p, "Unknown project");
          const stage = (...allowed) =>
            check(
              allowed.includes(p.stage),
              "Cannot " + type + " while " + p.stage,
            );
          const integer = (min, max) =>
            check(
              Number.isInteger(amount) && amount >= min && amount <= max,
              "Amount must be an integer from " + min + " to " + max,
            );
          if (type === "revise") {
            stage("proposed", "quoted");
            const replacement = proposal(
              a,
              obs,
              projects.filter((x) => x !== p),
              ctx,
            );
            projects[projects.indexOf(p)] = replacement;
            p = replacement;
            effect = "Revised geometry. Prior quote void.";
          } else if (type === "quote") {
            stage("proposed");
            p.quote = estimate(p);
            p.quoted = year;
            quote = p.quote.build;
            p.stage = "quoted";
            effect =
              "Construction estimate only. Fleet and operations separate";
          } else if (type === "commit") {
            stage("quoted");
            check(
              year > p.quoted,
              "Review quote for one step before committing",
            );
            quote = p.quote.build;
            check(
              capital >= Math.ceil(quote / p.quote.duration),
              "Need first annual instalment available",
            );
            p.stage = "committed";
            p.committed = year;
            effect = "Works authorized. First draw next year";
          } else if (type === "pause") {
            stage("committed", "under construction");
            p.stage = "paused";
            effect = "No construction draw this year";
          } else if (type === "resume") {
            stage("paused");
            p.stage = "under construction";
            effect = "Resume annual draws";
          } else if (type === "cancel") {
            stage(
              "proposed",
              "quoted",
              "paused",
              "committed",
              "under construction",
            );
            p.stage = "cancelled";
            effect = "Stopped permanently. Sunk costs retained";
          } else if (type === "equip") {
            stage(
              "committed",
              "under construction",
              "paused",
              "opened",
              "closed",
            );
            integer(1, 12);
            check(
              p.fleet + p.pending + amount <= p.quote.trains + (p.due || 0),
              "Exceeds dedicated fleet requirement",
            );
            quote = amount * 45;
            check(quote <= capital, "Insufficient capital for trains");
            cost = quote;
            capital -= cost;
            p.pending += amount;
            p.fleetPaid = (p.fleetPaid || 0) + cost;
            effect = "Replacement or additional fleet delivered next year";
          } else if (type === "dispatch") {
            stage("opened", "closed");
            check(
              [50, 100].includes(amount),
              "Select 50 or 100 percent service",
            );
            check(p.fleet >= p.quote.trains, "Required fleet not delivered");
            const change = (p.quote.annual * (amount - p.service)) / 100;
            quote = change;
            check(
              change <= 0 || change <= free,
              "Annual service is unaffordable",
            );
            cost = change;
            free -= cost;
            p.service = amount;
            p.stage = "opened";
            effect = "Annual service set to " + amount + "%";
          } else if (type === "pattern") {
            stage("opened", "closed");
            const { skip } = a;
            check(
              ["new", "extend"].includes(p.kind) &&
                Array.isArray(skip) &&
                new Set(skip).size === skip.length &&
                skip.every(
                  (i) =>
                    Number.isInteger(i) &&
                    i > 0 &&
                    i < p.path.length - 1 &&
                    !p.path[i].anchor,
                ),
              "Skip only distinct interior non-anchor stop indices",
            );
            check(
              skip.length < p.catchments.length,
              "Keep at least one added stop",
            );
            p.skipped = [...skip];
            effect = skip.length
              ? "Bypass " +
                skip.map((i) => p.path[i].name).join(", ") +
                " to increase effective capacity at remaining stops"
              : "Restored all stops";
          } else if (type === "maintain") {
            stage("opened", "closed");
            integer(1, Math.floor(p.backlog));
            quote = amount;
            check(amount <= free, "Insufficient repair funds");
            cost = amount;
            free -= amount;
            p.backlog -= amount;
            effect = "Work completed";
          } else if (type === "close") {
            stage("opened");
            cost = (-p.quote.annual * p.service) / 100;
            free -= cost;
            p.service = 0;
            p.stage = "closed";
            effect = "Service withdrawn. Assets retained";
          } else if (type === "remove") {
            stage("closed");
            quote = Math.ceil(0.05 * p.quote.build) + Math.ceil(p.backlog);
            check(capital >= quote, "Insufficient decommissioning funds");
            cost = quote;
            capital -= cost;
            p.stage = "removed";
            p.backlog = 0;
            p.fleet = 0;
            p.vehicles = [];
            p.pending = 0;
            effect = "Route retired permanently. No resale credit";
          } else if (ctx.census && stopTools.includes(type)) {
            stage("proposed", "quoted", "committed", "under construction", "paused", "opened", "closed");
            check(["new", "extend"].includes(p.kind), "Edit stops only on your new lines and extensions");
            check(!edited.has(p.id), "One stop edit per project per year");
            const at = a.at;
            const planned = ["proposed", "quoted"].includes(p.stage);
            const building = ["committed", "under construction", "paused"].includes(p.stage);
            let path;
            if (type === "addstop") {
              const stop = a.stop;
              check(Number.isInteger(at) && at >= 1 && at <= p.path.length, "at must be an index from 1 to the number of stops");
              check(text(stop?.name) && valid(stop.xy), "Invalid stop name or coordinate outside Toronto sandbox");
              check(
                !obs.geography.flat().some((g) => km(g.slice(1), stop.xy) < 0.22),
                "New stop too near TTC station. Use a project anchor or TTC ID in a proposal",
              );
              check(
                !projects.some((x) => live(x) && x.path.some((t) => km(t.xy, stop.xy) < 0.3)),
                "Overlapping project stops",
              );
              check(p.path.length < 10, "At most 10 stops per line");
              path = [...p.path.slice(0, at), { name: stop.name, xy: stop.xy, anchor: false }, ...p.path.slice(at)];
            } else {
              check(Number.isInteger(at) && at >= 1 && at < p.path.length && !p.path[at].anchor, "Drop a non-anchor stop by its index");
              path = p.path.filter((_, i) => i !== at);
              const added = path.filter((t) => !t.anchor).length;
              check(
                added >= 1 && path.length >= (p.kind === "new" ? 3 : 2),
                "Keep at least one new stop, and three stops on a new line",
              );
            }
            // Planned lines are redrawn; built track stays, so only an extension adds length.
            const length = planned || type === "addstop" ? shape(path, p.kind) : p.km;
            const extra = Math.max(0, length - p.km);
            if (type === "addstop") {
              quote = Math.ceil(120 + 230 * extra);
              if (!planned && !building) {
                check(quote <= capital, "Insufficient capital for the new stop");
                cost = quote;
                capital -= cost;
                path[at].from = year + 2;
              }
              if (building) p.quote.build += quote;
              p.skipped = p.skipped.map((i) => (i >= at ? i + 1 : i));
            } else p.skipped = p.skipped.filter((i) => i !== at).map((i) => (i > at ? i - 1 : i));
            const name = type === "addstop" ? a.stop.name : p.path[at].name;
            p.path = path;
            p.km = round(planned ? length : Math.max(p.km, length));
            p.catchments = catchments5(ctx.census, path, servedPoints(obs, projects, p));
            edited.add(p.id);
            if (planned) {
              delete p.quote;
              p.stage = "proposed";
              effect = (type === "addstop" ? "Added " : "Removed ") + name + " from the plan. Prior quote void";
            } else {
              const fresh = estimate(p);
              Object.assign(p.quote, { trains: fresh.trains, annual: fresh.annual, nominal: fresh.nominal });
              effect =
                type === "addstop"
                  ? building
                    ? "Added " + name + ". $" + quote + "M added to construction; it opens with the line"
                    : "Building " + name + " now; it opens in " + (year + 2) + ". Line needs " + fresh.trains + " trains"
                  : "Closed " + name + " permanently. No refund; track stays";
            }
          } else throw Error("Unknown project tool");
        }
        status = p.stage;
      }
    } catch (e) {
      status = "Rejected";
      decision = e.message;
      effect = "No change";
      cost = 0;
      if (
        type === "propose" &&
        !p &&
        typeof id === "string" &&
        /^[A-Za-z][A-Za-z0-9_-]{0,15}$/.test(id) &&
        projects.length < 8
      ) {
        const path = Array.isArray(a.stops)
          ? a.stops
              .slice(0, 8)
              .map((s) =>
                typeof s === "string"
                  ? {
                      name: s,
                      xy: obs.geography
                        .flat()
                        .find((x) => x[0] === s)
                        ?.slice(1),
                    }
                  : s,
              )
              .filter((s) => valid(s?.xy) && text(s.name))
          : [];
        projects.push({
          id,
          name: text(a.name) ? a.name : id,
          stage: "rejected",
          path,
          reason: String(reason ?? ""),
          error: decision,
          completed: 0,
          backlog: 0,
          service: 0,
          proposed: year,
        });
      }
    }
    return {
      free,
      entry: {
        request: a,
        status,
        decision,
        effect,
        cost,
        quote,
        account: ["maintain", "dispatch", "close"].includes(type)
          ? "operations"
          : "capital",
      },
    };
  }
  function finish() {
    for (const p of projects) {
      if (
        p.committed < year &&
        ["committed", "under construction"].includes(p.stage)
      ) {
        const q = p.quote;
        const bill = Math.min(
          q.build - p.paid,
          Math.ceil(q.build / q.duration),
        );
        if (bill > capital) {
          p.stage = "paused";
          events.push({
            id: p.id,
            year,
            type: "paused",
            cost: 0,
            reason: "Insufficient capital for $" + bill + "M draw",
          });
        } else {
          capital -= bill;
          p.paid += bill;
          p.progress++;
          p.stage = "under construction";
          events.push({
            id: p.id,
            year,
            type: "construction",
            cost: bill,
            reason: "Instalment " + p.progress + " of " + q.duration,
          });
          if (p.paid === q.build) {
            p.stage = "opened";
            p.opened = year;
            events.push({
              id: p.id,
              year,
              type: "opened",
              cost: 0,
              reason: "Civil works complete. Dispatch required",
            });
          }
        }
      }
      p.completed = 0;
      p.operating = 0;
      p.pressure = 0;
      if (!["opened", "closed"].includes(p.stage)) continue;
      const q = p.quote;
      p.backlog = round(
        p.backlog + q.annual * 0.18 * (p.service ? 1 : 0.45) * obs.wear,
      );
      p.operating = (q.annual * p.service) / 100;
      // Stable location-specific uncertainty, independent of action order. Engine 5 fixes
      // it when the line is proposed, so later stop edits do not re-roll it.
      const mix = p.mix ?? uncertainty(obs.seed, p.path);
      const served = p.path
        .filter((t) => !t.anchor)
        .reduce(
          (s, t, i) =>
            s + (p.skipped.includes(p.path.indexOf(t)) || t.from > year ? 0 : p.catchments[i]),
          0,
        );
      const reach =
        p.skipped.length || p.path.some((t) => t.from > year)
          ? served / (p.catchments.reduce((a, b) => a + b, 0) || 1)
          : 1;
      p.demand = Math.round(
        q.nominal *
          reach *
          obs.synthetic *
          (0.75 + 0.5 * (mix - Math.floor(mix))) *
          Math.pow(1 + obs.growthPercent / 100, year - 2027),
      );
      p.reliability = Math.max(0.55, 0.98 - p.backlog / (q.annual * 20));
      if (!p.service || p.fleet < q.trains || p.stage !== "opened") continue;
      const capacity =
        ((q.nominal * 1.25 * p.service) / 100) *
        p.reliability *
        (1 + 0.04 * p.skipped.length);
      p.completed = Math.round(Math.min(capacity, p.demand * p.reliability));
      p.pressure = round((100 * p.demand) / capacity);
      p.cumulative += p.completed;
      if (!p.firstService) p.firstService = year;
    }
    return { projects, events, capital: round(capital), transfer };
  }
  // Engine 4 borrowing adds to the capital balance; repayment draws it down.
  function fund(delta) {
    check(capital + delta >= 0, "Only $" + round(capital) + "M capital available");
    capital = round(capital + delta);
  }
  return { call, finish, fund, balance: () => capital };
}

// Engine 5 planner corridor: start at the TTC station nearest the largest unserved block and
// walk to the next largest block 0.8–3 km ahead without doubling back, up to four new stops.
function corridor(obs, k) {
  const cells = obs.demandMap.filter((c) => c[2] >= 3000 && c[3] >= 0.5);
  const top = cells[0];
  if (!top) return null;
  const station = obs.geography.flat().reduce((b, g) => (km(g.slice(1), top) < km(b.slice(1), top) ? g : b));
  if (km(station.slice(1), top) > 4) return null;
  const path = [station.slice(1), top.slice(0, 2)];
  // An 800 m walk covers about 1.5 blocks' worth of residents, capped at 2 like catchments.
  const worth = (n) => Math.min(2, (1.5 * n) / obs.demandReference);
  let expected = worth(top[2]);
  while (path.length < 5) {
    const [a, b] = path.slice(-2);
    const next = cells
      .filter((c) => !path.some((x) => km(x, c) < 0.8))
      .filter((c) => {
        const d = km(b, c);
        return d >= 0.8 && d <= 3 && km(a, c) > Math.max(d, km(a, b)) * 0.8;
      })[0];
    if (!next) break;
    path.push(next.slice(0, 2));
    expected += worth(next[2]);
  }
  if (path.length < 3) return null;
  return {
    id: "demand" + (k + 1),
    kind: "new",
    name: "Demand line " + (k + 1),
    expected: Math.round(expected * 13500),
    stops: [station[0], ...path.slice(1).map((xy, i) => ({ name: "Demand " + (k + 1) + "." + (i + 1), xy }))],
    reason: "Serve the largest groups of residents without a station, starting from the nearest TTC station.",
  };
}

// Public demonstration policy, deliberately deterministic and independent of any language model.
export function planner(obs) {
  const actions = [];
  const list = [
    {
      year: 2027,
      id: "north",
      kind: "new",
      name: "North Crosstown",
      expected: 39500,
      stops: [
        "SHEPPARDWEST",
        { name: "Bathurst North", xy: [-79.442, 43.753] },
        { name: "Senlac", xy: [-79.426, 43.758] },
        "SHEPPARDYONGE",
        { name: "Willow Park", xy: [-79.386, 43.766] },
      ],
      reason:
        "Link both branches and add three synthetic catchments to the north.",
    },
    {
      year: 2029,
      id: "east",
      kind: "extend",
      name: "Kennedy North",
      expected: 32000,
      stops: [
        "KENNEDY",
        { name: "Midland North", xy: [-79.262, 43.75] },
        { name: "East Centre", xy: [-79.255, 43.77] },
      ],
      reason: "Extend the eastern terminal toward two potential markets.",
    },
    {
      year: 2032,
      id: "walk",
      kind: "transfer",
      name: "Museum–Bay link",
      expected: 6500,
      stops: ["MUSEUM", "BAY"],
      reason: "Test a shorter interchange between the two core lines.",
    },
    {
      year: 2035,
      id: "local",
      kind: "infill",
      name: "Lawrence North",
      expected: 9500,
      stops: [
        "YORKMILLS",
        { name: "Valley South", xy: [-79.40425, 43.735] },
        "LAWRENCE",
      ],
      reason: "Add access in a long gap between stations.",
    },
  ];
  // Engine 5: the two rail lines follow the largest groups of unserved residents instead.
  const plan = obs.demandMap
    ? [
        ...list.filter((x) => !["new", "extend"].includes(x.kind)),
        ...[2027, 2029].flatMap((year, k) => (year === obs.year ? (corridor(obs, k) ?? []) : [])),
      ]
    : list;
  for (const { year, ...a } of plan)
    if ((year ?? obs.year) === obs.year && obs.remaining > 4)
      actions.push({ type: "propose", ...a });
  for (const p of obs.projects) {
    const add = (type, reason, amount) =>
      actions.push({ type, id: p.id, reason, ...(amount ? { amount } : {}) });
    if (p.stage === "proposed")
      add("quote", "Check capital, fleet and schedule before committing.");
    if (p.stage === "quoted" && obs.remaining > p.quote.duration + 1) {
      if (p.quote.nominal * obs.synthetic < p.expected * 0.55)
        add(
          "cancel",
          "Demand assumption falls below the investment threshold.",
        );
      else if (obs.capitalAvailable >= p.quote.build / p.quote.duration)
        add("commit", "Annual capital can cover the first milestone.");
    }
    if (p.stage === "paused")
      add("resume", "Retry the next draw with new funding.");
    if (
      p.stage === "under construction" &&
      p.progress === p.quote.duration - 1 &&
      p.quote.trains > 0 &&
      !p.fleet
    )
      add(
        "equip",
        "Order dedicated trains for the first operating year.",
        p.quote.trains,
      );
    if (p.stage === "opened" && obs.demandMap && ["new", "extend"].includes(p.kind) && p.service && obs.remaining > 3 && !p.path.some((t) => t.from)) {
      const [a, b] = p.path.slice(-2).map((t) => t.xy);
      const best = obs.demandMap
        .filter(([x, y]) => {
          const d = km(b, [x, y]);
          return d >= 0.8 && d <= 3 && km(a, [x, y]) > Math.max(d, km(a, b)) * 0.8;
        })
        .sort((u, v) => v[2] - u[2])[0];
      if (best && best[2] >= 4000 && obs.capitalAvailable >= 120 + 230 * 3 + 45 * 2) {
        actions.push({
          type: "addstop",
          id: p.id,
          at: p.path.length,
          stop: {
            name: p.id.startsWith("demand") ? "Demand " + p.id.slice(6) + "." + p.path.length : p.name + " stop " + (p.path.length + 1),
            xy: [best[0], best[1]],
          },
          reason: "Extend to the largest nearby group of residents without a station.",
        });
        // A longer line needs more trains from next year; order them now.
        const more = Math.ceil((p.km + km(b, [best[0], best[1]])) * 0.6) + 1 - p.quote.trains;
        if (more > 0)
          actions.push({ type: "equip", id: p.id, amount: more, reason: "Trains for the longer line." });
        continue;
      }
    }
    if (p.stage === "opened") {
      if (p.fleet - p.due < p.quote.trains && obs.remaining > 1)
        add(
          "equip",
          "Maintain the dedicated fleet through scheduled retirements.",
          p.quote.trains - p.fleet + p.due,
        );
      else if (!p.service)
        add("dispatch", "Start full service after delivery.", 100);
      if (p.backlog >= 3)
        add(
          "maintain",
          "Address accumulated asset wear.",
          Math.floor(p.backlog),
        );
    }
  }
  return actions;
}
