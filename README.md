# TTC Subway Benchmark

[![CI](https://github.com/faizm10/toronto-benchmark/actions/workflows/ci.yml/badge.svg)](https://github.com/faizm10/toronto-benchmark/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A map-based simulator of Toronto's subway (Lines 1 and 2), built on TTC open data. Each year from 2027 to 2056, an operator decides on service levels, repairs, new trains and new lines. The operator can be a built-in non-AI policy or an AI model. Every operator gets the same information, budget and random events, so you can replay and compare their runs side by side.

The results are simulator outputs, not forecasts. This project is not affiliated with or endorsed by the TTC, the City of Toronto, Metrolinx or the Province of Ontario.

## Quick start

```sh
npm ci
npm run dev   # open http://127.0.0.1:3000 (research) or /simulation (simulator)
npm test
```

You need Node 22.12 or later. No API keys or models are needed to run the app or the tests.

## What you can do

- **Watch an AI operator.** `/simulation` opens on the best checked-in AI run and follows it decision by decision on the map, against a non-AI comparator, with a timeline, charts and a log of every decision. Pick another model from the **Models** tab.
- **Run a model.** Open **Run a model**, pick a local Ollama model, your Claude or ChatGPT plan, or a hosted API, and set the budget, demand growth, asset wear, horizon and random seed under *Scenario*.
- **Benchmark AI models.** Switch **Run a model** to *Model benchmark* to run several models on the same scenario and rank them against the non-AI policies.
- **Read the example reports.** The [model run reports](public/reports/index.html) show finished AI runs, each with a short video.
- **Explore the TTC data.** **TTC data** shows ridership, service and delay figures for each line and station. Open `/simulation?history=1` for a separate delay-prediction challenge.

## AI operators

AI runs are optional and only start when you press **Start**. The **Run a model** tab shows how many model calls a run will make first.

| Option | Setup | Who pays |
| --- | --- | --- |
| Local | Run [Ollama](https://ollama.com) with a model that can return JSON | Free |
| Hosted | Copy [.env.example](.env.example) to `.env.local` and add an Anthropic, OpenAI, Google or xAI API key | Your API account |
| Your plan | Install and log in to the `claude` or `codex` CLI | Your Claude or ChatGPT plan's usage limits |

You can change the model lists and reasoning effort with environment variables. See [.env.example](.env.example). Keep the server on `127.0.0.1`: anyone who can reach it can spend your credit. Details are in the [user guide](docs/guide.md#ai-operators).

## How it works

- [simulator.js](lib/engine/simulator.js) runs one year at a time: it builds the observation, checks each requested action and records the result.
- [capital.js](lib/engine/capital.js) handles expansion projects, from proposal and quote to construction and opening.
- [operator.js](lib/server/operator.js) sends each year's observation to the chosen model and reads back a list of actions. If a model call fails, the run stops. It is never quietly replaced by a non-AI policy.
- Six scores (trips, service, crowding, reliability, finance and maintenance) are averaged into an overall score. The [methodology](public/methodology.html) explains every formula and limit.

## Documentation

- [User guide](docs/guide.md): every feature in detail, the Ontario Line assumption, testing and Mapbox setup.
- [Data](docs/data.md): what the TTC sources show, how to rebuild the data and what each field means.
- [Methodology](public/methodology.html): formulas, sources and simplifications.
- [Operator brief](OPERATOR.md): the actions an AI operator can take.
- [Contributing](CONTRIBUTING.md), [security](SECURITY.md) and the [code of conduct](CODE_OF_CONDUCT.md).
- For coding agents: the [coding guide](AGENTS.md) and [handoff](HANDOFF.md).

## License and data

The code is released under the [MIT License](LICENSE). Vendored and third-party components keep their own licences, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The data is not covered by the MIT License:

- `public/data/` is derived from TTC and City of Toronto open data (Merged GTFS and the TTC subway delay data). Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).
- Ontario Builds project data contains information licensed under the [Open Government Licence – Ontario](https://www.ontario.ca/page/open-government-licence-ontario).
- Figures quoted from TTC, City of Toronto and Metrolinx reports (ridership, budgets, the Ontario Line business case) are cited with links. The documents themselves are not redistributed and remain the property of their owners.
- Map tiles and basemap data come from OpenFreeMap and OpenStreetMap contributors ([ODbL](https://www.openstreetmap.org/copyright)), or from Mapbox if you set your own token.
