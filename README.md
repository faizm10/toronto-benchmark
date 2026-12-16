# TTC Subway Benchmark

[![CI](https://github.com/faizm10/toronto-benchmark/actions/workflows/ci.yml/badge.svg)](https://github.com/faizm10/toronto-benchmark/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A map-first simulator of Toronto's subway, Lines 1 and 2, built on TTC open data. An operator makes one decision a year, from 2027 to 2056, about service, repairs, trains and new lines. The operator can be one of three built-in non-AI policies or an AI model: local (Ollama), hosted (Anthropic, OpenAI, Google) or through your own Claude or ChatGPT plan. Every operator gets the same observations, funding rules and seeded shocks, so runs can be replayed and compared. See the [model run reports](public/reports/index.html) for examples.

The results are simulator outputs for an illustrative planning exercise. They are not forecasts and are not affiliated with or endorsed by the TTC, the City of Toronto, Metrolinx or the Province of Ontario.

## Quick start

```sh
npm ci
npm run dev   # http://127.0.0.1:3000
npm test      # engine and provider tests, no model or credentials needed
```

Use Node 22.12 or later. The app runs without API keys, a model or the original source archive. To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

For other agents, start with the [portable handoff](HANDOFF.md), [coding guide](AGENTS.md) or [simulated operator brief](OPERATOR.md).

## Operations replay

Run `npm ci` and `npm run dev` using Node 22.12+ and open http://127.0.0.1:3000. The home page runs without credentials. It starts with the **Capital planner** versus **TTC baseline**, seed 42, annual steps from 2027 to 2056. All three built-in policies are non-AI scenarios. The TTC baseline holds GTFS service and requests a steady repair allowance. The Rule operator adjusts service and repairs using demand and asset condition. None represents an official operating plan.

- Use the run selector to swap operators. The blue chart line and the map follow the selected run. Grey shows the comparator. Only identical scenario settings, engine version, horizon and seed are eligible. Use play, step, speed, the year timeline and the 5-year, 10-year or full chart window to explore. Long timeline ticks mark years with project milestones, disruptions or rejected requests. Click a tick for that year's proposals, quotes, accepted or rejected actions and their effects. **Decision log** opens a searchable, sortable table for both operators. Select a station on the map or use the header search (⌘K / Ctrl+K).
- **New run** adjusts funding, demand growth, asset wear, horizon and seed. Matching baselines are generated locally. **Scores & export** shows six independent scores, a three-seed baseline sensitivity check and a JSON download with both full histories. Repeat a model with several seeds for model-specific sensitivity. New completed runs are saved in browser local storage on this origin. Reloading opens the default pair and keeps saved runs in the selector. Export before clearing storage.
- [Methodology](public/methodology.html) documents formulas, sources, simplifications, and missing data. [simulator.js](lib/engine/simulator.js) implements the shared state transition. The project draws on the [Basis interaction design](https://studio.getbasis.ai/research/subway-bench/explore) and [agent loop](https://studio.getbasis.ai/research/subway-bench/methodology). Its Toronto model has no validated passenger, safety or real-world operating interpretation.

### Autonomous expansion

The default replay follows a scripted non-AI investment policy. Pick **New run** and choose a local or hosted model for autonomous decisions. The user sets only scenarios and operator. No drawing or manual construction authorizations are needed. The operator can decline expansion. Click a hypothetical station, line or project in **Capital plan** to see its public rationale, expected additional trips, simulated cost, construction draws, dedicated fleet and actual modeled outcomes. The map key distinguishes proposal, quote, commitment, construction, opening and inactive states.

[capital.js](lib/engine/capital.js) implements the project tools. [operator.js](lib/server/operator.js) gives the model geography and a common tool contract. The model submits an ordered JSON actions array. Every tool uses a public reason. A proposal includes id, name, kind, expected additional weekday trips and ordered stops. Stops may be GTFS station IDs or named longitude/latitude pairs. Project tools include `propose`, `revise`, `quote`, `commit`, `pause`, `resume`, `cancel`, `equip`, `dispatch`, `pattern`, `maintain`, `close`, `remove` and `allocate`. The simulator validates each call. Automatic draws and opening events are recorded separately from operator requests.

The full [methodology](public/methodology.html) covers geometry limits, budget rules, construction time, the synthetic completed-trip proxy and sensitivity. The stress table replays saved decisions at three demand levels without calling any models. [Model run reports](public/reports/index.html) (served at `/reports/index.html`) compare example AI runs with the non-AI policies, each with a short video: [Claude Sonnet 5.5 at high effort](public/reports/claude-sonnet-5-5-high.html) ([export](replays/claude-sonnet-5-5-high-seed42.json)), [Claude Opus 5.5 at low effort](public/reports/opus-5-5-low.html) ([export](replays/opus-5-5-low-seed42.json)) and [GPT-6.2-Sol at medium effort](public/reports/gpt-6-2-sol-medium.html) ([export](replays/gpt-6-2-sol-medium-seed42.json)). The [seed 42 example](replays/capital-seed42.json) contains the non-AI capital planner and the matched TTC baseline recorded with engine `toronto-capital-2`. Previous fixed-network runs use an earlier schema and remain separate.

### Ontario Line

The map draws the Ontario Line as a dashed cyan line with diamond stops: 15 named stations from Exhibition to Science Centre at hand-placed approximate positions, joined by straight segments ([ontario.js](lib/engine/ontario.js)). Osgoode, Queen and Pape reuse their GTFS positions. It is not GTFS, not a verified alignment and not in service. **Ontario Line** in the header opens the Bloor–Yonge forecast, the station list and the simulation assumption.

Engine `toronto-capital-3` treats the line as an external project outside operator control. Each run draws an opening year from 2031–2035 using its seed and a separate random stream, so every operator in a comparison sees the same year. The observation reports only its current status until it opens. Line 1 crowding relief then ramps over three years to 15%, the Metrolinx 80 m design forecast. Runs, exports and browser storage from `toronto-capital-2` still replay exactly with that engine and appear in the run selector with a `v2` tag. Up to the opening year, decisions and results match engine 2.

### AI operators

**Local (Ollama).** Start Ollama on its default loopback address with a local JSON-capable text model installed. Installed models appear under *Local · Ollama* in **New run**. No paid API is used.

**Hosted (Anthropic, OpenAI, Google).** Copy [.env.example](.env.example) to `.env.local` and set any of `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GOOGLE_GENERATIVE_AI_API_KEY`, then restart `npm run dev`. Only providers with a key are listed. The defaults are `claude-opus-5-5`, `claude-sonnet-5-5` and `claude-haiku-5-5`; `gpt-6-astra` and `gpt-5.4-mini`; and `gemini-4-argon` and `gemini-3.5-flash`. Override a list with `TTC_ANTHROPIC_MODELS`, `TTC_OPENAI_MODELS` or `TTC_GOOGLE_MODELS` (comma-separated). Hosted calls are billed to your key. The dialog shows the maximum number of calls before you start.

**Your subscriptions (Claude plan, ChatGPT plan).** If the [Claude Code](https://code.claude.com) CLI (`claude`) or the Codex CLI (`codex`) is installed and logged in, its models appear under *Claude subscription · your plan* or *ChatGPT subscription · your plan*. Calls go through that CLI and use your plan's usage limits, not an API key. Long runs can hit those limits, which stops the run. Provider API keys are removed from the CLI's environment so it can't bill them instead. Each call starts the CLI without a shell, in an empty temporary folder, with the same system prompt and observation as every other operator. Claude Code runs with `--safe-mode` (no CLAUDE.md, plugins, hooks or MCP) and no tools. Codex runs with a read-only sandbox, ignores your config and rules, and has apps, browser and plugins turned off. Its read-only shell can't be removed, and the system prompt goes at the start of the message. Neither CLI can set temperature or seed. Each run records these limits as provider notes, along with the CLI version. These runs are labelled separately from API runs of the same model, so compare them with care. Override the model lists with `TTC_CLAUDE_CODE_MODELS` or `TTC_CODEX_MODELS`. Set `TTC_CLAUDE_CODE_EFFORT` (`low`, `medium`, `high`, `xhigh` or `max`) to pass `--effort` to Claude Code, or `TTC_CODEX_EFFORT` (`minimal` to `ultra`) to set `model_reasoning_effort` for Codex. The level is saved with the run and shown in its label, so runs at different efforts stay distinguishable. Keep the server on loopback: anyone who can reach it would be using your plan.

Open **New run**, pick an operator, check the estimate, choose a short horizon first and explicitly press **Start simulation**. Inference is never automatic.

**Model benchmark.** In **New run**, set *Mode* to *Model benchmark* and tick two or more AI models. They drive the same scenario one after another, and each one designs its own lines. The estimate shows the total call count (models × years) and a billing note for hosted providers before you press **Start benchmark**. Each finished run is saved and joins the run selector. A failed model is listed as failed and never replaced by a baseline. Closing the dialog stops the benchmark and keeps finished runs. When it ends, **Benchmark** shows the summary for that scenario. It ranks the AI runs and the three non-AI baselines by the plain average of the six scores, along with trips, lines opened, trips on new lines, capital spent and rejected requests. It also lists a few findings written by code from those numbers, and exports every run as JSON. The summary logic is in [summary.js](lib/engine/summary.js).

[operator.js](lib/server/operator.js) sends each annual observation to the selected model with the same system prompt. Hosted models go through the [AI SDK](https://ai-sdk.dev) in JSON mode. Settings are temperature 0.2, seed = year and up to 1,600 output tokens. Providers that ignore temperature or seed report it, and the run records their notes. There is one generation per step and no retries. Each response is a JSON object with an ordered actions array of up to 12 records. Each action needs a type and brief public reason. The [tool reference](OPERATOR.md) lists the remaining fields by action. Invalid actions are logged. A malformed envelope, a changed model identity (digest or reported model ID), a changed prompt digest, a provider error or a timeout stops the run. It is never replaced by a baseline. Closing the dialog cancels the request. Only complete runs are saved. Each export includes provider, model name, reported model ID, Ollama digest where available, prompt, prompt digest, inputs, decisions and token usage. Re-running inference may vary. Replaying saved actions does not require inference.

The inference routes in [app/api/bench](app/api/bench) are loopback-only. `npm run dev` and `npm start` bind to 127.0.0.1. Requests also need a localhost Host header, a matching Origin, loopback forwarding and an `X-TTC-Run` header. One run is active at a time. API keys are read only in server code. They are never sent to the browser, logged or returned by `/api/bench/models`. Do not deploy these routes publicly with keys set.

### Tests

`npm test` runs CPU-only reproducibility and validation tests, including the Ontario Line assumptions and a mock hosted provider. It makes no network calls. To reconstruct an exported run in Node, call `start(network, history, current.config, current.agent, current.version)` from [simulator.js](lib/engine/simulator.js) and feed each saved frame to `advance(run, frame.log.map(entry => entry.request), frame.metadata)` in order using the same version and data. Compare resulting frames with the export. No API calls are required.

## TTC data view

**TTC data** (or **Network** in the header) opens a snapshot of Toronto Lines 1 and 2 from the official-source bundle collected 15 December 2026. Choose a line to filter the map. Select a station or use **Find a station** for line-specific details. The side panel continues comparing both lines when one is hidden. Select **Network** to restore the full map. The dashed Ontario Line is drawn for context only.

## Historical review challenge

Open `/?history=1` for the separate **historical reliability review challenge**. Select a run at top left, choose a comparator and metric below and click a year or play through the eight rounds. Click a blue station or a pick to see the original TTC detail for that year. **TTC data** opens the source dashboard. **Challenge** returns to the challenge. The information button opens the leaderboard and prompt.

**Run model** uses locally installed models from Ollama at 127.0.0.1:11434. Start Ollama with an installed local text model supporting structured JSON, then use the loopback `npm run dev` or `npm start` server. This challenge stays local-only. Hosted providers are offered in the replay. The app does not download models. Each run can take minutes. Closing the run dialog cancels the in-flight request and keeps finished rounds in local storage. Reopen and choose that model to resume. Runs are browser and origin specific. A static deployment supports replay and comparison only. The loopback middleware accepts fixed benchmark tasks only. Do not expose this development server publicly.

### Interpretation and reproducibility

- [Basis Subway Explorer](https://studio.getbasis.ai/research/subway-bench/explore) inspired the interface. This is a Toronto backtest on fixed TTC geography. The bundle cannot support a validated network construction or ridership simulation.
- [bench.js](lib/engine/bench.js) defines the prompt, station ID order, comparison models and scoring. Each 2019–2026 round provides three earlier Jan–Oct periods of station-level service delay minutes. Anonymous numeric IDs follow the order in network.json, separately by line. The task is to choose eight distinct IDs from 69. No target-year data, names, GTFS schedule, or passenger counts enter the prompt. Public historical data may still be represented in training. Missing matches count as zero. The roster uses current geography. Earlier closures and station openings affect historical inputs.
- Score is selected minutes divided by hindsight top-eight minutes, in percent. Coverage uses all matched station minutes as denominator. Each year has equal weight in the leaderboard. These are retrospective metrics of concentration, not estimates of prevented delay or passenger benefit. The prior-year rule repeats the latest top eight. The regression fits an intercept and two annual lags on all available station-year examples from 2016 through the prior year, then ranks predictions.
- [public-run.json](lib/engine/public-run.json) is a recorded Qwen 3.5 4B run with model digest, picks, attempts and elapsed time per round. Its mean score was **76.8%**, behind prior year **88.6%** and linear regression **91.3%**. In Jan–Oct 2026 its picks covered **10,382 of 52,921** matched minutes (19.6%). One run does not establish a model ranking in general. A Qwen 2.5 Coder 7B attempt timed out and was excluded.
- [runner.js](lib/server/runner.js) runs one inference per round with temperature 0.2, seed year plus attempt, 4,096 context, 140 generated token cap, and thinking disabled for Qwen 3.5. Invalid choices get up to two retries with an additional uniqueness reminder. Repeated runs can be identical. To repeat from the CLI use `node lib/server/runner.js qwen3.5:4b` from the repository root. This writes a completed result into public/data/qwen3.5-4b.json. It leaves the included recording intact. The UI uses [app/api/bench/route.ts](app/api/bench/route.ts) and stores additional runs locally.

## Run

Use Node 22.12+ and npm. The cleaned data is included.

```sh
npm ci
npm run dev        # http://127.0.0.1:3000
```

The app is a Next.js 16 App Router site. It uses Tailwind CSS v4 and [shadcn/ui](https://ui.shadcn.com) primitives (button, dialog, sheet, tabs, native select, command search, table and tooltip). [Fabric Kit](https://fabrickit.org) components, installed through the shadcn registry, provide the year timeline (Scrubber), the metric chart (LineChart) and the decision log (Data table). They are copied into [components/fabricui](components/fabricui) and [lib/fabricui](lib/fabricui). The line chart has one local addition: a `fit` option for data-fitted y ranges with negative values. MapLibre or Mapbox draws the basemap under the project's own SVG overlay. The theme toggle switches dark and light modes, including the basemap.

`npm run build` then `npm start` serves a production build on 127.0.0.1:3000. The baselines, replay and data views work on any Next.js host. The inference routes are meant for a local machine only. With Google Chrome installed and a server running, use `npm run test:browser` for the Playwright desktop and mobile check, or `URL=http://127.0.0.1:3001 npm run test:browser` for another port.

### Mapbox

1. Create a dedicated public browser token in the [Mapbox account](https://account.mapbox.com/access-tokens/). Use only read access needed for the basemap, styles and fonts. Restrict allowed URLs to your app origins, including the exact local origin for development. Scope and URL restrictions are managed in Mapbox and cannot be verified from the token prefix.
2. Set **NEXT_PUBLIC_MAPBOX_TOKEN** (the older **MAPBOX_PUBLIC_TOKEN** also works) in the host’s build environment settings. For local development set the same variable in an ignored project-root `.env.local` using the editor. Never put a token in source, chat or Git. Never use a secret token.
3. Restart `npm run dev` or rebuild and redeploy. A public token is visible to browsers. The config passes only a public-format value into the build. It rejects secret and malformed values without printing them.

Without a public key, MapLibre displays OpenFreeMap. With unavailable WebGL or a failed initial map load, Leaflet displays the same local GTFS overlay on OpenStreetMap. Basemap tiles require network connectivity. Routes, points and panels still work without tiles. For production traffic use Mapbox or provision suitable tile hosting. The included fallback is intended for light interactive use.

## Findings

| Measure | Line 1 · Yonge–University | Line 2 · Bloor–Danforth | Source and period |
|---|---:|---:|---|
| Typical weekday boardings | 643,211 | 437,107 | [TTC ridership p. 1](https://cdn.ttc.ca/-/media/Project/TTC/DevProto/Documents/Home/Transparency-and-accountability/Subway-Ridership-20242025.pdf?rev=a6abbd4e64cf4a219784c11149638754), Sep 2024–Nov 2025 |
| Scheduled trips | 715 | 763 | [Merged GTFS](https://open.toronto.ca/dataset/merged-gtfs-ttc-routes-and-schedules/), Tue 15 Dec 2026 |
| Logged incidents | 12,606 | 10,953 | [TTC delay CSV](https://open.toronto.ca/dataset/ttc-subway-delay-data/), Jan–Oct 2026 |
| Zero-minute rows | 8,252 | 7,454 | Same CSV, Jan–Oct 2026 |
| Service delay minutes | 30,259 | 28,411 | Same CSV, Jan–Oct 2026 |
| Train orders and options | 25 growth | 55 replacement | [April update pp. 4, 13–14](https://www.toronto.ca/legdocs/mmis/2026/ttc/bgrd/backgroundfile-287291.pdf), 30 Apr 2026 |

Line 1 had more weekday boardings in the survey period. Line 2 had more scheduled trips on the selected day. The periods differ, so dividing these numbers would misstate loads. Compared with Jan–Oct 2025, both lines logged more incidents in Jan–Oct 2026. Line 1 delay minutes fell by 2,899 and Line 2 rose by 6,068 under the same line filter ([TTC CSV](https://open.toronto.ca/dataset/ttc-subway-delay-data/)). Changes in reporting, exposure and operations could affect the comparison.

Line 1 growth lacked full funding at the April update. The budget sources ([2026 TTC budget](https://www.toronto.ca/wp-content/uploads/2026/03/95c0-2026-Public-Book-TTC-V1.pdf#page=2), [capital needs](https://www.toronto.ca/legdocs/mmis/2026/bu/bgrd/backgroundfile-261512.pdf#page=9), [Q3 report](https://www.toronto.ca/legdocs/mmis/2027/ex/bgrd/backgroundfile-291040.pdf#page=83)) identify approved cash flows, longer-term unfunded needs and later actuals and forecasts. No complete per-line operating or maintenance allocation was available.

At Bloor–Yonge the [Metrolinx business case, printed p. 77](https://assets.metrolinx.com/image/upload/v1663237577/Documents/Metrolinx/2020-12-08-Ontario-Line-PDBC-Public-Final.pdf#page=90) estimates either 15% or 22% less busiest-hour crowding in 2041 versus its future base case. These are separate designs. [Ontario Builds, 14 Sep 2026](https://data.ontario.ca/dataset/aefd72d3-f67c-44ed-b017-b74e7ecd9258/resource/35dc5416-2b86-4a79-b3e6-acbfe004c81a/download/ontbuilds-all-20260914.csv) gives no target completion date. Revenue service remains uncertain. The Ontario Line drawn in the app uses approximate hand-placed station positions, not a verified alignment (see [Ontario Line](#ontario-line)).

## Reproduce the data

The extracted originals are preserved in the git-ignored `raw/` folder, and the source archive is not published in this repository. The checked-in JSON in `public/data/` is enough to run the app and tests. To rebuild it, download the originals from the public URLs in [sources.tsx](components/ttc/sources.tsx). `build.py` expects the archive layout, so a full rebuild currently needs the archive. Keep the original archive separate. For a fresh checkout, extract Toronto-TTC-Benchmark-Official-Sources.zip directly into `raw/` so `raw/INVENTORY.md` is at its root. Use Python 3.11+.

```sh
(cd raw && shasum -a 256 -c SHA256SUMS.txt)
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python build.py
```

[build.py](build.py) targets this snapshot. It checks the 273,049 input rows, station joins, year coverage, incident reconciliation and key values on the cited PDF pages. Review layout and IDs before using later feeds or reports. The narrative and small budget and scenario tables in [data-panel.tsx](components/ttc/data-panel.tsx) are manually transcribed. [sources.tsx](components/ttc/sources.tsx) supplies the original public URLs and in-app methodology. No raw PDFs, workbooks or credentials are needed by the browser.

### Data dictionary

- [network.json](public/data/network.json) is keyed by route ID. `trips` counts scheduled trip IDs after calendar and exception filtering. Feed validity is 1 Nov–19 Dec 2026 despite later calendar dates. The second feed starts 20 Dec. `shape` is the most frequent shape among trips with the most calls, ties by feed order. `path` preserves ordered GTFS longitude and latitude pairs. Each station’s `xy` averages distinct stop coordinates by line and normalized parent name, falling back to platform name. `departures`, `first` and `last` use nonfinal pickup-eligible calls across directions in Toronto service time, including hours beyond 24.
- `boardings` counts typical weekday line boardings. Station `usage` is typical weekday travel both to and from platforms. The 69 records represent 66 distinct station names. At interchanges the larger visible line value sets the marker, with both values available separately. No station pairs or unique-customer totals can be recovered. Estimation would need surveys or anonymized trip chains reconciled to time-specific entries, exits, transfer counts and directional loads, with uncertainty checks.
- [incidents.json](public/data/incidents.json) uses year → line → normalized station key under `stations`. The original [2014–24 workbooks and 2025–26 CSV](https://open.toronto.ca/dataset/ttc-subway-delay-data/) cover 1 Jan 2014–31 Oct 2026. Every year uses Jan–Oct inclusive. `count` includes every trimmed uppercase YU or BD row, `zero` counts zero-minute rows and `minutes` sums Min Delay. `unknown` counts codes absent from both dictionaries. `excluded` counts all other line values, including ambiguous, blank and unrelated records. `unlocated` counts included rows lacking a confident station match. Missing keys indicate no matched rows. The script includes the complete alias list. There is no fuzzy match or redistribution.
- Incidents are historical log entries. They may repeat events or miss disruptions. Actual arrival, cancellation, occupancy and exposure data would be needed to quantify reliability or passenger time lost. Station openings, closures, renaming and pandemic conditions also affect comparisons.

## License and data

The code is released under the [MIT License](LICENSE). Vendored and third-party components keep their own licences, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The data is not covered by the MIT License:

- `public/data/` is derived from TTC and City of Toronto open data (Merged GTFS and the TTC subway delay data). Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).
- Ontario Builds project data contains information licensed under the [Open Government Licence – Ontario](https://www.ontario.ca/page/open-government-licence-ontario).
- Figures quoted from TTC, City of Toronto and Metrolinx reports (ridership, budgets, the Ontario Line business case) are cited with links. The documents themselves are not redistributed and remain the property of their owners.
- Map tiles and basemap data come from OpenFreeMap and OpenStreetMap contributors ([ODbL](https://www.openstreetmap.org/copyright)), or from Mapbox if you set your own token.
