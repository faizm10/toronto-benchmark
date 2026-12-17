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
function proposal(a, obs, projects) {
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
  if (kind === "extend")
    check(
      first.anchor &&
        [one, two].some((l) => [l[0][0], l.at(-1)[0]].includes(first.name)) &&
        added.length === path.length - 1,
      "Extend from a TTC terminal to new stops",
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
  const catchments = added.map((t) =>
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
    nominal: rail
      ? Math.round(p.catchments.reduce((a, b) => a + b, 0) * 13500)
      : stops
        ? 9000
        : 5500,
  };
}
// Project management mutates only the working copy for the current year.
export function program(obs) {
  const projects = structuredClone(obs.projects);
  const events = [];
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
          p = proposal(a, obs, projects);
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
      // Stable location-specific uncertainty, independent of action order.
      const mix =
        Math.sin(
          obs.seed * 109 +
            p.path.reduce((s, t) => s + t.xy[0] * 127 + t.xy[1] * 71, 0),
        ) * 9876;
      const served = p.path
        .filter((t) => !t.anchor)
        .reduce(
          (s, t, i) =>
            s + (p.skipped.includes(p.path.indexOf(t)) ? 0 : p.catchments[i]),
          0,
        );
      const reach = p.skipped.length
        ? served / p.catchments.reduce((a, b) => a + b, 0)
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
  for (const { year, ...a } of list)
    if (year === obs.year && obs.remaining > 4)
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
