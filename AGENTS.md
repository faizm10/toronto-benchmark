# TTC Subway Benchmark · coding agent guide

Continue the existing Toronto simulator. The default experience is a map-first replay of annual decisions about service, assets and expansion. The user watches operators make decisions. Keep the experience usable without a model, credentials or the original archive.

For a portable brief and reproducible example, read [HANDOFF.md](HANDOFF.md). For an agent playing the simulated operator, use [OPERATOR.md](OPERATOR.md). The [methodology](public/methodology.html) defines the intended interpretation of the results.

## First steps

1. Check `git status -sb` and the relevant files. Preserve unrelated work.
2. Use Node 22.12+ and npm. On a fresh checkout run `npm ci`. Run `npm run dev` and open http://127.0.0.1:3000 (Next.js 16 App Router): the research write-up is the home page and the simulator is at `/simulation`. Reuse a running server when possible.
3. Pick the relevant subsystem below. The checked-in JSON is sufficient for the app and tests.

| Change | Start here | Also check |
| --- | --- | --- |
| Annual state, budgets, scoring, engine versions | `lib/engine/simulator.js` | `lib/engine/simulator.test.js`, methodology, `components/ttc/replay/report.tsx` |
| Ontario Line geometry and opening assumption | `lib/engine/ontario.js` | `simulator.js` (`ontarioOpening`), `network-layer.tsx`, `data-panel.tsx` |
| Proposal geometry, staging, financial draws, scripted planner, Census catchments, stop editing | `lib/engine/capital.js` | `components/ttc/replay/projects.tsx`, `demand.tsx`, `lib/server/operator.js`, `OPERATOR.md` |
| Map, TTC data and station details | `components/ttc/app.tsx`, `lib/map-engine.ts`, `components/ttc/data-panel.tsx`, `components/ttc/sources.tsx` | `network-layer.tsx`, `app/ttc.css` |
| 3D view, Union card, Google photorealistic 3D and Street View | `lib/map-engine.ts` (`view3d`), `components/ttc/view-3d.tsx`, `components/ttc/replay/union-3d.tsx`, `lib/google-3d.ts`, `lib/google-maps.ts`, `components/ttc/street-view.tsx` | `lib/google.js` (+ test), `next.config.ts`, `follow.tsx` 3D camera, `check.mjs` |
| Underground scene (schematic tunnels, platforms, simulated trains) | `components/ttc/underground/scene.ts`, `look.ts` (materials, textures, station styling), `underground.tsx`, `lib/underground.js` | `docs/3d-assets.md` (asset sources and licences), `public/textures/underground/`, `lib/underground.test.js`, `replay.tsx`, `app.tsx` (`?view=underground`), `check.mjs` |
| Simulation screen: operator panel (Models, Run a model, Network), decision feed and follow cursor, capital plan, live runs | `components/ttc/replay/replay.tsx`, `gallery.tsx`, `new-run.tsx`, `follow.tsx`, `projects.tsx`, `runs.ts` | `lib/research/catalog.js` (checked-in AI exports, read server-side in `app/simulation/page.tsx`), Fabric Kit `Scrubber`, `LineChart`, `DataTable`, `check.mjs` |
| Model inference (Ollama and hosted providers), usage and yearly summaries | `lib/server/operator.js`, `lib/server/subscriptions.js`, `lib/server/guard.ts`, `app/api/bench/*` | `lib/server/providers.test.js`, `new-run.tsx` identity checks, `model-card.tsx`, `lib/engine/summary.js` `usage()`, `.env.example` |
| Benchmark reports in `public/reports` (generated) | `lib/research/reports.js`, `scripts/report.mjs` (`npm run reports`) | `lib/research/reports.test.js`, `public/reports/report.css`, `lib/research/stories.js` |
| Historical review challenge | `lib/engine/bench.js`, `components/ttc/history/explorer.tsx`, `lib/server/runner.js` | `lib/engine/public-run.json`, `/simulation?history=1` |
| Official input processing | `build.py`, `build_demand.py` (2021 Census grid), `requirements.txt` | `public/data/`, `components/ttc/sources.tsx`, data dictionary in `docs/data.md` |
| UI primitives | `components/ui/*` (shadcn), `components/fabricui/*` + `lib/fabricui/*` (Fabric Kit) | `components.json`, `app/globals.css` |

## Preserve these properties

- Keep scheduled GTFS service, historical incidents, Metrolinx forecasts, 2021 Census residents and simulator outputs separately labeled. Census residents are where people live, not riders or jobs. The Ontario Line is approximate, hand-placed geometry and must stay labelled as not GTFS and not a verified alignment. Platform use includes travel to and from platforms. It cannot recover station pairs. Service delay minutes do not measure passenger time lost.
- Underground assets must stay CC0 or permissively licensed and listed in `docs/3d-assets.md` and `THIRD_PARTY_NOTICES.md`; no TTC logos, typefaces, signage artwork or liveries.
- Keep the Underground scene labelled schematic: tunnels follow GTFS routes at an assumed depth, platforms are simplified and trains are simulated from GTFS trips and the replay's service level, never live positions.
- Keep Lines 1, 2 and 4 tied to GTFS (engines before `toronto-network-6` operate Lines 1 and 2 only). Label expansion geometry as conceptual. Never treat a proposal, quote or construction draw as service. Check opening, fleet and dispatch separately.
- Give operators the same observations, funding rules, validation and seeded external events. Avoid future observations in prompts. Preserve request order, rejection reasons, prices, automatic events and results in exports.
- Only attribute decisions to a model that produced them. Keep its digest, public explanations, yearly public summary and reported token usage. Never request or store private reasoning. The three built-in policies are non-AI. Do not silently substitute one for failed inference.
- Keep inference opt-in with an estimated call count and a billing note for hosted providers. Use a stub or mock model for automated tests. Keep the inference routes on loopback and provider keys (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`) in server code only, out of browser bundles, logs, API responses and commits. Only two public keys belong in the browser: a restricted Mapbox token (`NEXT_PUBLIC_MAPBOX_TOKEN`) and an optional Google Maps Platform key restricted by referrer to the Map Tiles and Maps JavaScript APIs (`NEXT_PUBLIC_GOOGLE_MAPS_KEY`, validated in `next.config.ts` and refused if it equals the Gemini key). Keep Google 3D Tiles and Street View opt-in and off by default, keep Google's logo text and tile credits visible, and never download, cache, stitch or derive models from Google imagery.
- Preserve reproducibility. If replay semantics or the saved schema change, review the engine version, old exports, storage keys, documentation and fixtures together. Keep old benchmark versions distinguishable.

## Verification and handoff

Run `npm test` and `npm run build`. For browser changes, run `npm run test:browser` with local Chrome and `npm run dev` running. Set `URL` if the server is outside the default http://127.0.0.1:3000. `next.config.ts` disables Next's automatic AGENTS.md rewriting, so keep this file hand-maintained. Check desktop and phone layouts, timeline controls, station and project clicks, matching comparators and exports. See [docs/data.md](docs/data.md) for source rebuild instructions and [docs/guide.md](docs/guide.md) for feature details.

Report the behavior changed, tests actually run, assumptions and remaining gaps. Follow the current task’s Git instructions and avoid publishing without authorization.

## Commits

Every agent must follow these rules when committing in this repository:

- **One file per commit.** Stage and commit each changed file on its own (`git add -- <file>` then `git commit`). The one exception is a rename or move: commit the old and new paths together so Git keeps the history.
- **Conventional Commits.** Write each subject as `type(scope): summary`, for example `feat(engine): add seeded Ontario Line opening` or `fix(replay): stop timeline clicks scrolling the map`.
  - Types: `feat` (new behavior), `fix` (bug fix), `refactor` (no behavior change, including moves), `perf`, `style` (CSS or formatting), `test`, `docs`, `build` (dependencies, config, tooling), `chore` (housekeeping such as removals or ignores), `ci`.
  - Scope is optional and names the area: `engine`, `server`, `api`, `replay`, `map`, `ui`, `data`, `docs`, `deps` and so on.
  - Use the imperative mood, lower case after the colon, no trailing period, at most about 72 characters.
  - Mark breaking changes with `!` after the type or scope, for example `feat(engine)!: …`.
- **Unique messages.** No two commits may share a subject. Name the specific file or change, not just the area.
- Never commit `.env*` files except `.env.example`.
