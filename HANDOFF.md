# Toronto subway benchmark · portable handoff

**Repository** [faizm10/toronto-benchmark](https://github.com/faizm10/toronto-benchmark) · **Branch** `main` · **Engine at handoff** `toronto-capital-2`

## Brief to give another agent

> Continue the existing TTC Subway Benchmark. Read AGENTS.md and inspect the current implementation before changing it. Preserve the Toronto map, official data, deterministic baselines and historical challenge. Keep the map, timeline, decisions, spending and scores synchronized. Explain any new modeling assumptions and verify the change with tests. My next task is …

Append the actual task and any acceptance criteria. Share the commit SHA alongside this file when a precise starting point matters. This guide describes the current implementation, without assigning a new feature or authorizing external actions.

## What is running

The project is a Vite app using JavaScript modules, a local simulation engine and optional loopback Ollama middleware. Start with Node 22.12+, `npm ci` and `npm run dev`. Open the printed URL. No provider key is needed. Static hosting of `dist/` supports baseline replay. The local model endpoints require the Vite dev or preview server.

| View | What to inspect |
| --- | --- |
| Home | Capital planner versus TTC baseline, seed 42, 2027–2056. Play, scrub, change metrics, click a corridor or open the capital plan. |
| Scores & export | Six separate scores, underlying metrics, seed sensitivity, demand stress tests and JSON download for both runs. |
| TTC data | Source map, line filters, station details, historical incident years, budgets and Bloor–Yonge scenarios. |
| `/?history=1` | Separate location-selection backtest for 2019–2026. The recorded Qwen result concerns that task alone. |
| `/methodology.html` | Assumptions, source periods, project rules, score formulas and interpretation limits. |

## One useful regression case

Use the [committed seed 42 replay](replays/capital-seed42.json). In the Capital planner run, North Crosstown is proposed in 2027, quoted in 2028 and committed in 2029. Works open in 2034 with zero passengers. First service follows in 2035. Select that corridor to see the requested benefit, funding, stages and realized synthetic trips.

The following check runs from the repository root, without network requests or inference. It verifies every saved frame on both sides against the matching engine and cleaned data.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { start, advance, version } from './simulator.js'
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const pair = read('replays/capital-seed42.json')
for (const saved of [pair.current, pair.other]) {
  assert.equal(saved.version, version)
  const replay = start(read('public/data/network.json'),
    read('public/data/incidents.json'), saved.config, saved.agent)
  for (const frame of saved.frames) {
    const requests = frame.log.map(entry => entry.request)
    assert.deepEqual(advance(replay, requests, frame.metadata), frame)
  }
  console.log(saved.agent, replay.frames.length, 'frames matched')
}
JS
```

The older `replays/toronto-seed42.json` belongs to the earlier fixed-network model. Use its original code version for exact reproduction.

## Context that does not travel with a clone

- Browser runs live in origin-specific local storage. Export runs before changing browser, port or computer. A Git clone carries only committed examples. The JSON check above is a programmatic replay, not a UI import.
- Raw official downloads are ignored. For source changes obtain the original bundle, extract into `raw/`, read its inventory and budget index, verify checksums and follow [README.md](README.md). Never infer missing OD flows, actual train trajectories or line-specific spending.
- The map uses a restricted public `MAPBOX_PUBLIC_TOKEN` when configured. MapLibre with OpenFreeMap and a Leaflet fallback use the same GTFS overlay. Tiles need network access.
- Local Ollama installations and model weights are machine-specific. The capital adapter has a stub test. A new live model run requires explicit initiation in **New run**. Check model identity and digest before making claims about real AI performance.

## Interpretation

The purpose is to compare decisions under shared assumptions. Projects use simplified straight segments and synthetic catchments. The model omits detailed trip assignment, competing modes, land use, engineering feasibility and legal approvals. A seed changes external events. A demand stress test replays the same actions. A new agent run permits changed decisions. Keep these experiments distinct.

For implementation details see [AGENTS.md](AGENTS.md), [OPERATOR.md](OPERATOR.md) and [the methodology](public/methodology.html).
