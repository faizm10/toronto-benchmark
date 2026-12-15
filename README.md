# TTC Subway Benchmark

For other agents, start with the [portable handoff](HANDOFF.md), [coding guide](AGENTS.md) or [simulated operator brief](OPERATOR.md).

## Operations replay

Run `npm ci` and `npm run dev` using Node 22.12+ and open the printed local URL. The home page runs without credentials. It starts with the **Capital planner** versus **TTC baseline**, seed 42, annual steps from 2027 to 2056. All three built-in policies are non-AI scenarios. The TTC baseline holds GTFS service and requests a steady repair allowance. The Rule operator adjusts service and repairs using demand and asset condition. None represents an official operating plan.

- Use the run selector to swap operators. The solid blue chart and map follow the selected run. Dashed grey shows the comparator. Only identical scenario settings, version, horizon and seed are eligible. Use play, step, speed, the year slider and the 5-year, 10-year or full chart window to explore. Click any chart year for proposals, quotes, accepted or rejected actions and their effects. Select a station on the map or type its name with the station selector focused.
- **New run** adjusts funding, demand growth, asset wear, horizon and seed. Matching baselines are generated locally. **Scores & export** shows six independent scores, a three-seed baseline sensitivity check and a JSON download with both full histories. Repeat a model with several seeds for model-specific sensitivity. New completed runs are saved in browser local storage on this origin. Reloading opens the default pair and keeps saved runs in the selector. Export before clearing storage.
- [Methodology](public/methodology.html) documents formulas, sources, simplifications, and missing data. [simulator.js](simulator.js) implements the shared state transition. The project draws on the [Basis interaction design](https://studio.getbasis.ai/research/subway-bench/explore) and [agent loop](https://studio.getbasis.ai/research/subway-bench/methodology). Its Toronto model has no validated passenger, safety or real-world operating interpretation.

### Autonomous expansion

The default replay follows a scripted non-AI investment policy. Pick **New run** and choose a local model for autonomous decisions. The user sets only scenarios and operator. No drawing or manual construction authorizations are needed. The operator can decline expansion. Click a hypothetical station, line or project in **Capital plan** to see its public rationale, expected additional trips, simulated cost, construction draws, dedicated fleet and actual modeled outcomes. The map key distinguishes proposal, quote, commitment, construction, opening and inactive states.

[capital.js](capital.js) implements the project tools. [operator.js](operator.js) gives the model geography and a common tool contract. The model submits an ordered JSON actions array. Every tool uses a public reason. A proposal includes id, name, kind, expected additional weekday trips and ordered stops. Stops may be GTFS station IDs or named longitude/latitude pairs. Project tools include `propose`, `revise`, `quote`, `commit`, `pause`, `resume`, `cancel`, `equip`, `dispatch`, `pattern`, `maintain`, `close`, `remove` and `allocate`. The simulator validates each call. Automatic draws and opening events are recorded separately from operator requests.

The full [methodology](public/methodology.html) covers geometry limits, budget rules, construction time, the synthetic completed-trip proxy and sensitivity. The stress table replays saved decisions at three demand levels without calling any models. The [seed 42 example](replays/capital-seed42.json) contains the non-AI capital planner and the matched TTC baseline. Previous fixed-network runs use an earlier schema and remain separate.

### Local AI

Start Ollama on its default loopback address with a local JSON-capable text model installed. Run Vite dev or preview on localhost. Open **New run**, select an installed model, check the call count, choose a short horizon first and explicitly press **Start simulation**. Static hosting supports deterministic baselines without the adapter. There is no paid provider, cloud fallback, credential or automatic inference. Keep this Vite middleware loopback-only. Any future hosted provider must read its credentials in server code from the hosting environment, never a client or VITE variable.

[operator.js](operator.js) and [local-api.js](local-api.js) send each annual observation to the selected local model. One generation per step, no retries. Each response is a JSON object with an ordered actions array of up to 12 records. Each action needs a type and brief public reason. The [tool reference](OPERATOR.md) lists the remaining fields by action. Invalid actions are logged. A malformed envelope, changed model digest or timeout stops the run. Closing the dialog cancels the request. Only complete operations runs are saved. Each export includes the local model name, digest, prompt, inputs and decisions. Re-running inference may vary. Replaying saved actions does not require inference.

### Tests

`npm test` runs CPU-only reproducibility and validation tests. To reconstruct an exported run in Node, call `start(network, history, current.config, current.agent)` and feed each saved frame to `advance(run, frame.log.map(entry => entry.request), frame.metadata)` in order using the same version and data. Compare resulting frames with the export. No API calls are required.

## TTC data view

**TTC data** opens a snapshot of Toronto Lines 1 and 2 from the official-source bundle collected 15 December 2026. Choose a line to filter the map. Select a station or use **Find station** for line-specific details. The side panel continues comparing both lines when one is hidden. Select **Network** to restore the full map.

## Historical review challenge

Open `/?history=1` for the separate **historical reliability review challenge**. Select a run at top left, choose a comparator and metric below and click a year or play through the eight rounds. Click a blue station or a pick to see the original TTC detail for that year. **TTC data** opens the source dashboard. **AI runs** returns to the replay. The information button opens the leaderboard and prompt.

**Run model** uses locally installed models from Ollama at 127.0.0.1:11434. Start Ollama with an installed local text model supporting structured JSON, then use the loopback Vite dev or preview server. The app does not download models. Each run can take minutes. Closing the run dialog cancels the in-flight request and keeps finished rounds in local storage. Reopen and choose that model to resume. Runs are browser and origin specific. A static deployment supports replay and comparison only. The loopback middleware accepts fixed benchmark tasks only. Do not expose this development server publicly.

### Interpretation and reproducibility

- [Basis Subway Explorer](https://studio.getbasis.ai/research/subway-bench/explore) inspired the interface. This is a Toronto backtest on fixed TTC geography. The bundle cannot support a validated network construction or ridership simulation.
- [bench.js](bench.js) defines the prompt, station ID order, comparison models and scoring. Each 2019–2026 round provides three earlier Jan–Oct periods of station-level service delay minutes. Anonymous numeric IDs follow the order in network.json, separately by line. The task is to choose eight distinct IDs from 69. No target-year data, names, GTFS schedule, or passenger counts enter the prompt. Public historical data may still be represented in training. Missing matches count as zero. The roster uses current geography. Earlier closures and station openings affect historical inputs.
- Score is selected minutes divided by hindsight top-eight minutes, in percent. Coverage uses all matched station minutes as denominator. Each year has equal weight in the leaderboard. These are retrospective metrics of concentration, not estimates of prevented delay or passenger benefit. The prior-year rule repeats the latest top eight. The regression fits an intercept and two annual lags on all available station-year examples from 2016 through the prior year, then ranks predictions.
- [public-run.json](public-run.json) is a recorded Qwen 3.5 4B run with model digest, picks, attempts and elapsed time per round. Its mean score was **76.8%**, behind prior year **88.6%** and linear regression **91.3%**. In Jan–Oct 2026 its picks covered **10,382 of 52,921** matched minutes (19.6%). One run does not establish a model ranking in general. A Qwen 2.5 Coder 7B attempt timed out and was excluded.
- [runner.js](runner.js) runs one inference per round with temperature 0.2, seed year plus attempt, 4,096 context, 140 generated token cap, and thinking disabled for Qwen 3.5. Invalid choices get up to two retries with an additional uniqueness reminder. Repeated runs can be identical. To repeat from the CLI use `node runner.js qwen3.5:4b`. This writes a completed result into public/data/qwen3.5-4b.json. It leaves the included recording intact. The UI uses [local-api.js](local-api.js) and stores additional runs locally.

## Run

Use Node 22.12+ and npm. The cleaned data is included.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. For a static deployment, run `npm run build` and serve only `dist/` at the site root over HTTP(S). Use `npm run preview` to inspect it locally. With Google Chrome installed and the dev server running, use `npm run test:browser` for the Playwright desktop and mobile smoke test, or `URL=http://127.0.0.1:4173 npm run test:browser` against preview.

### Mapbox

1. Create a dedicated public browser token in the [Mapbox account](https://account.mapbox.com/access-tokens/). Use only read access needed for the basemap, styles and fonts. Restrict allowed URLs to your app origins, including the exact local origin for development. Scope and URL restrictions are managed in Mapbox and cannot be verified from the token prefix.
2. Set **MAPBOX_PUBLIC_TOKEN** in the host’s build environment settings. For local development set the same variable in an ignored project-root `.env.local` using the editor. Never put a token in source, chat or Git. Never use a secret token.
3. Restart Vite or rebuild and redeploy. A public token is visible to browsers. The config passes only a public-format value into the build. It rejects secret and malformed values without printing them.

Without a public key, MapLibre displays OpenFreeMap. With unavailable WebGL or a failed initial map load, Leaflet displays the same local GTFS overlay on OpenStreetMap. Basemap tiles require network connectivity. Routes, points and panels still work without tiles. For production traffic use Mapbox or provision suitable tile hosting. The included fallback is intended for light interactive use.

## Findings

| Measure | Line 1 · Yonge–University | Line 2 · Bloor–Danforth | Source and period |
|---|---:|---:|---|
| Typical weekday boardings | 643,211 | 437,107 | [TTC ridership p. 1](raw/gtfs-ridership/Subway-Ridership-20242025.pdf), Sep 2024–Nov 2025 |
| Scheduled trips | 715 | 763 | [Merged GTFS](raw/gtfs-ridership/completegtfs.zip), Tue 15 Dec 2026 |
| Logged incidents | 12,606 | 10,953 | [TTC delay CSV](raw/delays/ttc-subway-delay-data-since-2025.csv), Jan–Oct 2026 |
| Zero-minute rows | 8,252 | 7,454 | Same CSV, Jan–Oct 2026 |
| Service delay minutes | 30,259 | 28,411 | Same CSV, Jan–Oct 2026 |
| Train orders and options | 25 growth | 55 replacement | [April update pp. 4, 13–14](raw/budgets/2026-April-TTC-Major-Projects-Update.pdf), 30 Apr 2026 |

Line 1 had more weekday boardings in the survey period. Line 2 had more scheduled trips on the selected day. The periods differ, so dividing these numbers would misstate loads. Compared with Jan–Oct 2025, both lines logged more incidents in Jan–Oct 2026. Line 1 delay minutes fell by 2,899 and Line 2 rose by 6,068 under the same line filter ([TTC CSV](raw/delays/ttc-subway-delay-data-since-2025.csv)). Changes in reporting, exposure and operations could affect the comparison.

Line 1 growth lacked full funding at the April update. The [budget index](raw/budgets/README-Source-Index.md) identifies approved cash flows, longer-term unfunded needs and later actuals and forecasts. No complete per-line operating or maintenance allocation was available.

At Bloor–Yonge the [Metrolinx business case, printed p. 77](raw/ontario-line/Ontario-Line-PDBC-2020.pdf#page=90) estimates either 15% or 22% less busiest-hour crowding in 2041 versus its future base case. These are separate designs. [Ontario Builds, 14 Sep 2026](raw/ontario-line/Ontario-Builds-projects-2026-09-14.csv) gives no target completion date. Revenue service remains uncertain. No Ontario Line geometry was inferred.

## Reproduce the data

The extracted originals are preserved in ignored `raw/`. Keep the original archive separate. For a fresh checkout, extract Toronto-TTC-Benchmark-Official-Sources.zip directly into `raw/` so [INVENTORY.md](raw/INVENTORY.md) is at its root. Use Python 3.11+.

```sh
(cd raw && shasum -a 256 -c SHA256SUMS.txt)
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python build.py
```

[build.py](build.py) targets this snapshot. It checks the 273,049 input rows, station joins, year coverage, incident reconciliation and key values on the cited PDF pages. Review layout and IDs before using later feeds or reports. The narrative and small budget and scenario tables in [main.js](main.js) are manually transcribed. [sources.js](sources.js) supplies the original public URLs and in-app methodology. No raw PDFs, workbooks or credentials are needed by the browser.

### Data dictionary

- [network.json](public/data/network.json) is keyed by route ID. `trips` counts scheduled trip IDs after calendar and exception filtering. Feed validity is 1 Nov–19 Dec 2026 despite later calendar dates. The second feed starts 20 Dec. `shape` is the most frequent shape among trips with the most calls, ties by feed order. `path` preserves ordered GTFS longitude and latitude pairs. Each station’s `xy` averages distinct stop coordinates by line and normalized parent name, falling back to platform name. `departures`, `first` and `last` use nonfinal pickup-eligible calls across directions in Toronto service time, including hours beyond 24.
- `boardings` counts typical weekday line boardings. Station `usage` is typical weekday travel both to and from platforms. The 69 records represent 66 distinct station names. At interchanges the larger visible line value sets the marker, with both values available separately. No station pairs or unique-customer totals can be recovered. Estimation would need surveys or anonymized trip chains reconciled to time-specific entries, exits, transfer counts and directional loads, with uncertainty checks.
- [incidents.json](public/data/incidents.json) uses year → line → normalized station key under `stations`. The original [2014–24 workbooks and 2025–26 CSV](raw/delays/) cover 1 Jan 2014–31 Oct 2026. Every year uses Jan–Oct inclusive. `count` includes every trimmed uppercase YU or BD row, `zero` counts zero-minute rows and `minutes` sums Min Delay. `unknown` counts codes absent from both dictionaries. `excluded` counts all other line values, including ambiguous, blank and unrelated records. `unlocated` counts included rows lacking a confident station match. Missing keys indicate no matched rows. The script includes the complete alias list. There is no fuzzy match or redistribution.
- Incidents are historical log entries. They may repeat events or miss disruptions. Actual arrival, cancellation, occupancy and exposure data would be needed to quantify reliability or passenger time lost. Station openings, closures, renaming and pandemic conditions also affect comparisons.
