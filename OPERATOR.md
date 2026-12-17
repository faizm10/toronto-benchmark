# TTC simulated executive · agent brief

Use this file when asking a model to play one annual decision step. Give it the current JSON observation from `observe(run)`. The application sends the same system prompt in [operator.js](lib/server/operator.js) to every provider: local Ollama, Anthropic, OpenAI and Google. This document explains that interface for humans and external agents. Editing this document alone does not change inference.

## Role and objective

Manage a hypothetical Toronto subway over the remaining years. Under engine toronto-network-4 the score is adjusted trips per weekday: completed trips minus penalties for operating deficits, heavy debt service, severe slow zones and maintenance backlog, averaged over every year. Balance completed weekday journeys, core service, crowding, reliability, financial sustainability and maintenance. Choose your own investments. You may leave the network unchanged. Protect the two existing TTC lines. Use only the supplied observation and rules. All monetary amounts are millions of constant Canadian dollars.

Read the current year, remaining horizon, funds, committed operating cost, capital available, line states, projects, geography, last decisions and the `ontario` status. Check pending deliveries, retirements, recurring costs and outstanding construction before allocating funds. Quote a project before committing. After opening, check that vehicles and operations are funded.

## Response

Return only one JSON object containing a public `summary` of the year's plan (one to three sentences, up to 600 characters) and an ordered `actions` array of up to 16 calls (12 under engines 2 and 3). Each call needs a `type` and a short public `reason` of 1–320 characters. Include a concise anticipated `benefit` where helpful. Keep private reasoning out of the response: the summary is published with the run. Use integer quantities. An empty array requests no new actions. Ongoing commitments still advance.

This example proposes a corridor and requests a quote in a fresh default scenario. It is an illustrative fixture.

```json
{
  "summary": "Test an eastern extension before committing capital.",
  "actions": [
    {
      "type": "propose",
      "id": "E1",
      "kind": "extend",
      "name": "East concept",
      "expected": 12500,
      "stops": ["KENNEDY", {"name": "East stop", "xy": [-79.25, 43.75]}],
      "reason": "Test access to a new eastern catchment."
    },
    {
      "type": "quote",
      "id": "E1",
      "reason": "Check construction and fleet costs before committing."
    }
  ]
}
```

## Tool reference

| Type | Required fields beyond type and reason | Effect or constraint |
| --- | --- | --- |
| `service` | `line`, `amount` | Line 1 or 2 (and 4 under engine 6), ±5 percentage points, 85–115% of GTFS subject to fleet. |
| `repair` | `line`, `amount` | Spend 1–80 on core backlog up to opening work. |
| `renew` | `line`, `amount` | Order 1–3 replacement trains at 45 each. Delivery follows next year. |
| `allocate` | `amount` | Move capital to operations, up to 150 total annually. |
| `propose`, `revise` | `id`, `kind`, `name`, `expected`, `stops` | Expected additional weekday trips must be 0–500,000. Revision before commitment voids an earlier quote. |
| `quote` | `id` | Obtain build cost, duration, train requirement and annual operating cost. No charge or service. |
| `commit` | `id` | Earliest in the year after quotation. Requires the first instalment available. Draws begin the following year. |
| `pause`, `resume`, `cancel` | `id` | Manage works before opening. Funding shortfalls can pause construction. Cancellation preserves sunk costs. |
| `equip` | `id`, `amount` | Buy 1–12 dedicated trains within project need including due replacements. Each costs 45. Delivery next year, retirement after 20 years. |
| `dispatch` | `id`, `amount` | Start or restore 50% or 100% service after opening with required fleet and operating funds. |
| `pattern` | `id`, `skip` | Zero-based list of interior new stops to bypass on an opened or closed rail addition. Protect anchors and endpoints. Use [] to restore all stops. |
| `maintain` | `id`, `amount` | Spend on an opened or closed project up to its existing backlog. |
| `close`, `remove` | `id` | Suspend an opened addition. Retiring a closed addition costs 5% of construction plus backlog, rounded up separately. |
| `fare` | `amount` | Engine 4. Change the average fare by −50, −25, 25 or 50 cents within $1.50–$4.00, once a year. Riders respond this year. Revenue arrives next year. |
| `track` | `line`, `section`, `method` | Engine 4. Renew one track section (index into that line's `track`) to condition 100 from operating funds: `weekend` $15M with closures that lose about 1.5% of the line's riders this year, or `overnight` $24M with no closures. Up to two per line per year. |
| `borrow` | `amount` | Engine 4. Add $25–500M capital, once a year, up to $3,000M total debt. From next year interest plus 5% of principal is due from operating funds. |
| `repay` | `amount` | Engine 4. Pay down debt from capital. |
| `addstop` | `id`, `at`, `stop` | Engine 5. Insert `stop` (`{name, xy}`) before index `at` on your own `new` or `extend` line; `at` equal to the number of stops appends. Before commitment it redraws the plan and voids the quote. During construction it adds 120 + 230 per added km to the build cost. On a built line it is paid now from capital and opens two years later; the line's train requirement rises at once. At most 10 stops. |
| `dropstop` | `id`, `at` | Engine 5. Close the non-anchor stop at index `at` permanently. No refund; built track stays. A new line keeps at least three stops and one new stop. |

Core service, repair and renewal each allow one approved call per line per year. Under engine 5, each project allows one stop edit (`addstop` or `dropstop`) per year. The simulator validates calls sequentially. Check the next observation for results before assuming approval. Invalid envelopes can stop the run. The simulator records rejected actions separately from automatic project events.

## Ontario Line (engine toronto-capital-3)

`ontario` reports `status` ("under construction" or "open"), `opened` (year, or null) and `relief` (0–0.15). The opening year is a seeded scenario in 2031–2035, shown only once it arrives. No tool affects it. After opening, Line 1 crowding relief ramps to 15% over three years. Load is demand × (1 − relief) ÷ capacity. Take this into account before buying Line 1 capacity.

## Riders, track and money (engine toronto-network-4)

Each line has a commuter `market` that grows on the seeded path, the same for every operator. Demand is market × `share`. Each year share moves 40% of the way toward exp(−0.35 × (fare ÷ $2.35 − 1) − 0.6 × (time − 1)), where `time` is trip time relative to 2027: slow sections are weighted by length (+35% in a slow zone below condition 40, +80% in a severe one below 20), plus crowding above capacity. Weekend closures also lower share slightly.

Track sections are groups of about five stations. They wear each year at hidden seeded rates, faster with more service and where disruptions occur. Watch how conditions change to infer rates.

Operating `funds` are a fixed `subsidy` plus last year's `fareRevenue` (fare × completed trips × 310 days) plus opening cash. `debtService` (interest at the seeded `interestRate` plus 5% of principal) is part of `committed`.

## Line 4 Sheppard (engine toronto-network-6)

Engine 6 adds Line 4 to `lines` with `line: 4`. Service, repair, renew and track work apply to it like Lines 1 and 2; it has one track section. It starts with 4 four-car trains in service, 6 owned, and about half its capacity in use. Its stations are anchors for new lines and extensions, and Don Mills and Sheppard–Yonge are its terminals.

## Where people live (engines toronto-network-5 and 6)

`demandMap` lists up to 60 blocks of about 1 km as [longitude, latitude, residents, km to the nearest station or live project stop], largest first. Residents come from the 2021 Census of Population for Toronto's 158 neighbourhoods, spread evenly over each neighbourhood. Only residents more than 800 m from every station and live project stop count. They show where people live, not jobs, schools or other destinations, so employment areas look emptier than their trip demand.

A new stop's catchment is the unserved residents within 800 m who are closer to it than to any other new stop on the same project, divided by `demandReference` (residents within 800 m of a typical existing Line 1 or 2 station), capped at 2. Nominal demand is 13,500 weekday trips per 1.0 of catchment for new lines, extensions and infill. Catchments are fixed when a project is proposed or its stops change; a later project does not count residents an earlier live project already serves. A stop still under construction (`from` after this year) carries no one.

A new line or extension may anchor on a stop of your own committed or built `new` or `extend` line, written `"projectId:stopIndex"` (for example `"E1:2"`). An extension must start at that line's first or last stop.

## Geography

Use a unique project ID beginning with a letter, followed by up to 15 letters, digits, underscores or hyphens. Use `geography` entries as ordered [ID, longitude, latitude] references. Each new stop needs a name and `xy` in longitude-first order. Stay within the supplied bounds and connect to TTC station IDs. Allow up to eight project records, 2–8 stops per corridor, 0.3–4 km between successive stops and 18 km total. Avoid crossings within the route, duplicate stops and overlaps.

- `new` needs at least three stops including a source station and a new stop.
- `extend` starts at an existing terminal followed by new stops.
- `infill` places a new midpoint between two consecutive existing stations.
- `transfer` connects two distinct-line stations within 1.6 km.

All demand for additions is modelled: engine 5 scales it from Census residents, earlier engines from distance to the nearest station. Quotes do not establish feasibility or permission. See [capital.js](lib/engine/capital.js) for validation, [simulator.js](lib/engine/simulator.js) for scoring and [the methodology](public/methodology.html) for assumptions.
