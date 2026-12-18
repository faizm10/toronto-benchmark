# Contributing

Thanks for helping. This project is a Toronto subway simulator and model benchmark. Bug fixes, clearer docs, new data checks and new example runs are all welcome. For a larger change, such as a new engine rule or a change to scoring, open an issue first so we can agree on the approach.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

1. Install Node 22.12 or later and npm.
2. `npm ci`
3. `npm run dev`, then open http://127.0.0.1:3000.

No API keys, model or source archive are needed. To try AI operators, copy [.env.example](.env.example) to `.env.local` and follow the [AI operators](docs/guide.md#ai-operators) section of the user guide. Never commit `.env.local` or any key.

The [coding guide](AGENTS.md) maps each area of the code to its files. It's written for coding agents and works just as well for people.

## Before you open a pull request

- `npm test` passes. It covers the engine, the benchmark summary and the model providers, with mock models only.
- `npm run build` passes.
- For UI changes, run `npm run test:browser` with local Chrome while `npm run dev` is running. Check desktop and phone widths.
- New behaviour has a test where practical. Tests never call a real model or a paid API.

CI runs `npm test` and `npm run build` on every pull request. The browser check needs local Chrome, so CI doesn't run it.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org): `type(scope): summary`, in the imperative and lower case, about 72 characters at most. Examples: `fix(replay): stop timeline clicks scrolling the map`, `docs(readme): explain the seed setting`. Use the types `feat`, `fix`, `refactor`, `perf`, `style`, `test`, `docs`, `build`, `chore` and `ci`.

The repository's own history keeps one file per commit, with unique subjects. You're welcome to do the same. Maintainers may squash a pull request when merging.

## Rules that keep results honest

These come from the [coding guide](AGENTS.md). Please keep them:

- **Label sources separately.** Keep scheduled GTFS service, historical incidents, Metrolinx forecasts and simulator outputs clearly labelled. The Ontario Line and all expansion geometry are approximate or conceptual and must stay labelled that way. A proposal, quote or construction draw is never service.
- **Same inputs for every operator.** Every operator gets the same observations, funding rules, validation and seeded events, with no future information in prompts.
- **No silent fallback.** Only attribute decisions to a model that produced them. If inference fails, the run stops. It is never replaced by a non-AI policy.
- **Keys stay on the server.** Provider keys must not reach browser bundles, logs, API responses or commits. Inference routes stay on loopback. Only a restricted public Mapbox token belongs in the browser.
- **Reproducibility.** If you change replay semantics or the saved run schema, bump the engine version and update old exports, storage keys, docs and fixtures together.

## Adding a model run report

Example runs live in [public/reports](public/reports), with their exports in [replays](replays). The [research write-up](app/page.tsx), the home page at `/`, is built only from these files and from non-AI baselines it recomputes.

1. From **New run**, run the model on the default scenario (engine `toronto-network-6`, seed 42, 30 years) with **Runs per model** set to 3. That is 90 model calls per model, on seeds 42, 43 and 44. Ask whoever pays for the API key or plan before you start.
   Or run it without the browser: `node scripts/run.mjs claude-code:claude-opus-5-5 --effort high --seeds 42,43,44 --name opus-5-5-high`. [run.mjs](scripts/run.mjs) uses the same observation, prompt, identity checks and export format as **New run**, prints the call count and billing note, and calls nothing until you add `--yes`. It writes `replays/<name>-seed<seed>.json` and skips seeds already saved.
2. Export each run with **Scores & export** and save it as `replays/<model>-<effort>-seed<seed>.json`. Keep exports from earlier engines: they still replay and appear on the research page under the earlier engine.
3. Record a short video with `npm run dev` running in another terminal:

   ```sh
   node scripts/record.mjs replays/<model>-<effort>-seed42.json
   ```

   This plays the run in the app with local Chrome, adds captions taken only from the export, and writes `public/reports/<model>-<effort>-demo.mp4` (silent, under about 40 seconds) and `-poster.jpg`. It needs `ffmpeg` on your `PATH` and never calls a model. `node scripts/record.mjs --policy planner` records a non-AI policy on the default scenario instead. Options: `--speed 1|2|4`, `--name`, `--out`, and `URL` for a server outside http://127.0.0.1:3000.
4. Run `npm run reports`. [report.mjs](scripts/report.mjs) rewrites [public/reports/index.html](public/reports/index.html) and writes one plain-language page per export (`<model>-<effort>.html`, or `-seed<seed>.html` when a model has several exports): place, scorecard, projects, stories, refusals, tokens and caveats, each taken from the export or from the non-AI rules rerun on the same engine and seed. Don't edit those pages by hand; change [reports.js](lib/research/reports.js) instead. `npm test` fails when they are out of date.
5. Check the research page at `/`: the new runs join the leaderboard, their stories come from the best-scoring run, and the video appears with them.

State plainly that a few runs on a few seeds aren't a general ranking.

## Data

`public/data/` is generated by [build.py](build.py) from the official sources listed in [sources.tsx](components/ttc/sources.tsx). See [Reproduce the data](docs/data.md#reproduce-the-data). Don't edit the generated JSON by hand. Don't commit the raw source files or the archive.
