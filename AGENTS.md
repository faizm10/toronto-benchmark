# TTC Subway Benchmark · coding agent guide

Continue the existing Toronto simulator. The default experience is a map-first replay of annual decisions about service, assets and expansion. The user watches operators make decisions. Keep the experience usable without a model, credentials or the original archive.

For a portable brief and reproducible example, read [HANDOFF.md](HANDOFF.md). For an agent playing the simulated operator, use [OPERATOR.md](OPERATOR.md). The [methodology](public/methodology.html) defines the intended interpretation of the results.

## First steps

1. Check `git status -sb` and the relevant files. Preserve unrelated work.
2. Use Node 22.12+ and npm. On a fresh checkout run `npm ci`. Run `npm run dev` and open Vite’s printed URL. Reuse a running server when possible.
3. Pick the relevant subsystem below. The checked-in JSON is sufficient for the app and tests.

| Change | Start here | Also check |
| --- | --- | --- |
| Annual state, budgets, scoring | `simulator.js` | `simulator.test.js`, methodology, report in `replay.js` |
| Proposal geometry, staging, financial draws, scripted planner | `capital.js` | `corridors.js`, `operator.js`, `OPERATOR.md` |
| Map, TTC data and station details | `main.js`, `map.js`, `sources.js` | `index.html`, `style.css` |
| Simulation timeline and projects | `replay.js`, `corridors.js` | `replay.css`, shared `explore.css`, `check.mjs` |
| Local model inference | `operator.js`, `local-api.js`, `runner.js` | `vite.config.js`, cancellation and identity checks in `replay.js` |
| Historical review challenge | `bench.js`, `explore.js`, `runner.js` | `public-run.json`, `/?history=1` |
| Official input processing | `build.py`, `requirements.txt` | `public/data/`, `sources.js`, README data dictionary |

## Preserve these properties

- Keep scheduled GTFS service, historical incidents, Metrolinx forecasts and simulator outputs separately labeled. Platform use includes travel to and from platforms. It cannot recover station pairs. Service delay minutes do not measure passenger time lost.
- Keep Lines 1 and 2 tied to GTFS. Label expansion geometry as conceptual. Never treat a proposal, quote or construction draw as service. Check opening, fleet and dispatch separately.
- Give operators the same observations, funding rules, validation and seeded external events. Avoid future observations in prompts. Preserve request order, rejection reasons, prices, automatic events and results in exports.
- Only attribute decisions to a model that produced them. Keep its digest and public explanations. The three built-in policies are non-AI. Do not silently substitute one for failed inference.
- Keep inference opt-in with an estimated call count. Use a stub for automated tests. Keep the adapter on loopback and secrets out of browser bundles, logs and commits. Only a restricted public Mapbox token belongs in the browser.
- Preserve reproducibility. If replay semantics or the saved schema change, review the engine version, old exports, storage keys, documentation and fixtures together. Keep old benchmark versions distinguishable.

## Verification and handoff

Run `npm test` and `npm run build`. For browser changes, run `npm run test:browser` with local Chrome and Vite running. Set `URL` if the server is outside the default port 5173. Check desktop and phone layouts, timeline controls, station and project clicks, matching comparators and exports. See the README for source rebuild instructions.

Report the behavior changed, tests actually run, assumptions and remaining gaps. The owner has preferred one descriptive commit per file. Follow the current task’s Git instructions and avoid publishing without authorization.
