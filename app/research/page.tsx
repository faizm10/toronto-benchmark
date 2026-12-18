import type { Metadata } from "next";
import Link from "next/link";
import { loadResearch } from "@/lib/research/load.js";
import { ideas } from "@/lib/research/stories.js";
import { economy } from "@/lib/engine/simulator.js";
import { HeroMap, MiniMap, Spark, TokenChart, type Series } from "@/components/research/visuals";
import { Picker } from "@/components/research/picker";
import { SignHeading } from "@/components/research/sign";
import { Rail, Reveal, type RailItem } from "@/components/research/rail";
import "./research.css";

export const metadata: Metadata = {
  title: "Thirty years at the controls · Toronto Subway Benchmark",
  description:
    "How language models and simple policies run a simulated Toronto subway for 30 years: fares, worn track, debt and new lines, scored in adjusted trips per weekday.",
};

type Row = ReturnType<typeof loadResearch>["current"]["rows"][number];
type Story = {
  key: string;
  idea: keyof typeof ideas;
  year: number;
  title: string;
  body: string;
  chart?: Series;
  map?: { paths: [number, number][][]; warn?: boolean };
};
type Panel = {
  key: string;
  name: string;
  ai: boolean;
  seed: number;
  stories: Story[];
  video?: string | null;
  poster?: string | null;
  report?: string | null;
};

const whole = (x: number) => Math.round(x).toLocaleString("en-CA");
const short = (x: number) => (x >= 1e6 ? (x / 1e6).toFixed(2) + "M" : x >= 1e3 ? Math.round(x / 1e3) + "k" : String(Math.round(x)));
const ideaList = Object.entries(ideas) as [keyof typeof ideas, string][];
const ideaNumber = (k: keyof typeof ideas) => ideaList.findIndex(([x]) => x === k) + 1;

function Board({ rows, adjusted, caption, id }: { rows: Row[]; adjusted: boolean; caption: string; id: string }) {
  const score = (r: Row) => (adjusted ? short(r.adjusted ?? 0) : (r.overall ?? 0).toFixed(1));
  return (
    <div className="rs-board" id={id}>
      <ol className="rs-podium">
        {rows.slice(0, 3).map((r, i) => (
          <li key={r.name} data-ai={r.ai ? "1" : "0"}>
            <span className="rs-rank">{i + 1}</span>
            <strong>{r.name}</strong>
            <b>{score(r)}</b>
            <small>{adjusted ? "adjusted trips/day" : "score out of 100"}</small>
            <em>{r.ai ? "AI model" : "Non-AI policy"}</em>
          </li>
        ))}
      </ol>
      <div className="rs-table-wrap">
        <table className="rs-table">
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Operator</th>
              <th scope="col">{adjusted ? "Adjusted trips/day" : "Score"}</th>
              <th scope="col">Completed trips/day</th>
              {adjusted && <th scope="col">Penalties</th>}
              <th scope="col">Lines opened</th>
              <th scope="col">Rejected</th>
              <th scope="col">Runs</th>
              <th scope="col">Tokens/run</th>
              <th scope="col">Reasoning/run</th>
              <th scope="col">Time/run</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.name} data-ai={r.ai ? "1" : "0"}>
                <td>{String(i + 1).padStart(2, "0")}</td>
                <th scope="row">
                  {r.name}
                  <small>{r.ai ? (r.cli ?? r.provider ?? "AI model") : "Non-AI policy"}</small>
                </th>
                <td className="rs-strong">{score(r)}</td>
                <td>{short(r.trips ?? 0)}</td>
                {adjusted && <td>{r.penalty ? "−" + short(r.penalty) : "0"}</td>}
                <td>{(r.built ?? 0).toFixed(r.runs > 1 ? 1 : 0)}</td>
                <td>{(r.rejected ?? 0).toFixed(r.runs > 1 ? 1 : 0)}</td>
                <td>
                  {r.runs} <small>seed{r.runs > 1 ? "s" : ""} {r.seeds.join(", ")}</small>
                </td>
                <td>{r.tokens != null ? short(r.tokens) : "—"}</td>
                <td>{r.reasoning != null ? short(r.reasoning) : "—"}</td>
                <td>{r.ms != null ? Math.round(r.ms / 60000) + " min" : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PanelView({ p, lines, aspect, engine }: { p: Panel; lines: [number, number][][]; aspect: number; engine: string }) {
  return (
    <article className="rs-panel">
      <header>
        <h3>{p.name}</h3>
        <p>
          {p.ai ? "AI operator" : "Non-AI policy"} · stories from its best run (seed {p.seed}) · engine {engine}
          {p.report && (
            <>
              {" · "}
              <a href={p.report}>Full run report</a>
            </>
          )}
        </p>
      </header>
      {p.video && (
        <figure className="rs-video">
          <video controls muted playsInline preload="none" poster={p.poster ?? undefined} src={p.video}>
            <a href={p.video}>Download the replay video</a>
          </video>
          <figcaption>Recorded replay of this run in the simulator. Silent; captions come from the exported run.</figcaption>
        </figure>
      )}
      <ol className="rs-stories">
        {p.stories.map((s) => (
          <li key={s.key} className="rs-story">
            <div className="rs-story-text">
              <span className="rs-idea">
                <i>{ideaNumber(s.idea)}</i>
                {ideas[s.idea]}
              </span>
              <h4>{s.title}</h4>
              <p>{s.body}</p>
            </div>
            <div className="rs-story-figs">
              {s.chart && s.chart.values.some((v) => v) && <Spark s={s.chart} mark={s.year} />}
              {s.map && s.map.paths.length > 0 && <MiniMap lines={lines} aspect={aspect} paths={s.map.paths} warn={s.map.warn} />}
            </div>
          </li>
        ))}
      </ol>
    </article>
  );
}

export default function Research() {
  const data = loadResearch();
  const f = data.facts;
  const lines = data.lines as [number, number][][];
  const current = data.current;
  const earlier = data.earlier;
  const engineNo = data.version.match(/\d+$/)?.[0] ?? data.version;
  const items = [
    ...(current.panels as Panel[]).map((p) => ({
      key: "v4-" + p.key,
      label: p.name.split(" · ")[0],
      note: p.ai ? "AI" : "non-AI",
      group: "Engine " + engineNo + " · " + f.seeds.length + " seeds",
      node: <PanelView p={p} lines={lines} aspect={data.aspect} engine={data.version} />,
    })),
    ...((earlier?.panels ?? []) as Panel[]).map((p) => ({
      key: "v3-" + p.key,
      label: p.name.split(" · ")[0],
      note: p.name.split(" · ")[1],
      group: "Engine 3 · one run each",
      node: <PanelView p={p} lines={lines} aspect={data.aspect} engine={earlier!.version} />,
    })),
  ];
  const points = (rows: Row[], adjusted: boolean) =>
    rows
      .filter((r) => r.ai && r.tokens)
      .map((r) => ({ name: r.name, tokens: r.tokens!, score: (adjusted ? r.adjusted : r.overall) ?? 0 }));
  const p = economy.penalty;
  const rail: RailItem[] = [
    { id: "why", label: "Why a subway" },
    {
      id: "hard",
      label: "Five things that make it hard",
      children: ideaList.map(([, label], i) => ({ href: "#idea-" + (i + 1), label, n: i + 1 })),
    },
    { id: "experiment", label: "The experiment" },
    { id: "results", label: "Results" },
    { id: "stories", label: "What the operators did" },
    { id: "cost", label: "Tokens per run" },
    { id: "method", label: "Method & credits" },
  ];
  return (
    <div className="rs">
      <header className="rs-top">
        <Link href="/" className="rs-float rs-brand">
          <span aria-hidden className="rs-brand-dot" /> Toronto Subway Benchmark
        </Link>
        <nav aria-label="Research" className="rs-float rs-topnav">
          <a href="#results">Results</a>
          <a href="#stories">Stories</a>
          <a href="/methodology.html">Methodology</a>
        </nav>
        <Link href="/" className="rs-float rs-open">
          Open simulator
        </Link>
      </header>

      <section className="rs-hero">
        <div className="rs-hero-text">
          <p className="rs-eyebrow">Research · Toronto Subway Benchmark</p>
          <h1>Thirty years at the controls</h1>
          <p className="rs-dek">
            We give an operator Toronto&apos;s two main subway lines, a budget and thirty years. Every year it sets
            fares, fixes track, buys trains and decides whether to build. Then it lives with what it decided.
          </p>
          <div className="rs-cta">
            <a href="#results" className="rs-button">
              See the results
            </a>
            <Link href="/" className="rs-button ghost">
              Watch a replay
            </Link>
          </div>
        </div>
        <figure className="rs-hero-fig">
          <HeroMap lines={lines} stations={data.stations as [number, number][][]} aspect={data.aspect} />
          <figcaption>Lines 1, 2 and 4 from TTC GTFS shapes. Moving dots are decorative, not simulated trains.</figcaption>
        </figure>
      </section>

      <nav className="rs-toc" aria-label="On this page">
        {rail.map((r) => (
          <a key={r.id} href={"#" + r.id}>
            {r.label}
          </a>
        ))}
      </nav>

      <div className="rs-layout">
        <Rail items={rail} />
        <main className="rs-body">
        <section id="why" className="rs-prose rs-reveal">
          <SignHeading>Why a subway</SignHeading>
          <p>
            Line 1 Yonge–University and Line 2 Bloor–Danforth are the spine of Toronto&apos;s transit. In the TTC&apos;s
            latest ridership count they carried <strong>{whole(f.boardings[0])}</strong> and{" "}
            <strong>{whole(f.boardings[1])}</strong> weekday boardings across {f.stations[0]} and {f.stations[1]}{" "}
            stations. From January to October 2026 the TTC logged <strong>{whole(f.incidents[0])}</strong> and{" "}
            <strong>{whole(f.incidents[1])}</strong> delay incidents on them.
          </p>
          <p>
            Running a network like this is a systems problem. A choice made on one line shows up on the other. Some
            consequences arrive years later. Some only show up if you watch the numbers closely. That is the skill we
            want to measure: can an operator keep the whole system in mind, for long enough to pay for its own
            decisions?
          </p>
          <p className="rs-source">
            Sources: TTC Ridership (Sep 2024 – Nov 2025), TTC Delay Data (Jan–Oct 2026). Everything after this point is
            simulated.
          </p>
        </section>

        <section id="hard" className="rs-wide rs-reveal">
          <SignHeading>Five things that make it hard</SignHeading>
          <ol className="rs-ideas">
            {[
              "Track repairs, extra service, new trains and new lines all draw on the same operating and capital money. A dollar spent on one line is not spent on the other.",
              "Fare revenue arrives a year after the fare is set. Loans are repaid before the line they paid for opens. Riders change habits over several years, not overnight.",
              "Track wears every year whether or not anyone touches it. Below a threshold a section becomes a slow zone, trips get longer and riders drift away.",
              "Each section wears at its own hidden rate. The operator only sees conditions year by year and has to work out which sections will fail next.",
              "Weekend closures are cheaper than overnight work but turn riders away. A higher fare raises money and loses riders. Most fixes have a cost for someone.",
            ].map((text, i) => (
              <li key={i} id={"idea-" + (i + 1)} data-n={i + 1}>
                <i>{i + 1}</i>
                <h3>{ideaList[i][1]}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="experiment" className="rs-prose rs-reveal">
          <SignHeading>The experiment</SignHeading>
          <p>
            Every operator inherits the same simulated network, built from TTC schedules for Lines 1, 2 and 4, the 2026
            incident log and a few stated assumptions. For thirty years, 2027 to 2056, it receives one observation a year
            and answers with up to {economy.actions} actions: service levels, repairs, replacement trains, track
            renewals, the fare, loans, and proposals for new lines that it designs itself. The simulator checks every
            action. A rejected action changes nothing.
          </p>
          <p>
            The region&apos;s commuter market grows on a seeded path that is the same for every operator. The
            subway&apos;s share of it is not: it rises and falls with the fare and with trip times, which slow zones and
            crowding stretch. The {f.sections[0]} track sections on Line 1 and {f.sections[1]} on Line 2 start in
            different condition; on seed 42, {f.startSlow} are already slow zones in 2027. The average fare starts at $
            {f.fare.toFixed(2)}.
          </p>
          {f.demandReference && (
            <p id="census-demand">
              New stations are valued by where people live. The simulator places the 2021 Census population of
              Toronto&apos;s 158 neighbourhoods on a 500 m grid ({Math.round((f.residents ?? 0) / 1000).toLocaleString("en-CA")}k
              residents inside the map). A new stop counts the residents within 800 m who have no closer station,
              compared with a typical existing station ({whole(f.demandReference)} residents). Each year the operator
              sees the {f.demandBlocks} largest blocks of residents without a station, and can add or close stops on its
              own lines or branch new lines from them. Residents are not riders, and jobs are not counted, so downtown
              looks emptier than it is.
            </p>
          )}
          <div className="rs-formula" role="group" aria-label="Scoring formula">
            <p>
              <b>Adjusted trips per weekday</b> = completed trips − penalties
            </p>
            <ul>
              <li>Operating deficit: {whole(p.deficit)} trips per $1M</li>
              <li>Debt service above {economy.debtShare * 100}% of operating funds: {whole(p.debt)} trips per $1M</li>
              <li>Each severe slow zone: {whole(p.severe)} trips</li>
              <li>Repair backlog above ${p.backlogFree}M: {whole(p.backlog)} trips per $1M</li>
            </ul>
            <p>Averaged over all thirty years, then over seeds {f.seeds.join(", ")}.</p>
          </div>
          <p>
            Three non-AI policies set the bar. The <b>TTC baseline</b> keeps the 2026 timetable and a fixed repair
            allowance. The <b>rule operator</b> reacts to crowding, backlog and track condition. The{" "}
            <b>capital planner</b> follows a scripted investment program. AI models run through local Ollama, a hosted
            API or a subscription command-line tool, with one call per simulated year.
          </p>
          {data.demo.video && (
            <figure className="rs-video" id="demo-video">
              <video controls muted playsInline preload="none" poster={data.demo.poster ?? undefined} src={data.demo.video}>
                <a href={data.demo.video}>Download the replay video</a>
              </video>
              <figcaption>
                What a replay looks like: the capital planner (non-AI) on seed {data.demo.seed}, thirty years in under
                half a minute. Silent; captions come from the run itself.
              </figcaption>
            </figure>
          )}
        </section>

        <section id="results" className="rs-wide">
          <SignHeading>Who ran it best?</SignHeading>
          {current.aiRuns === 0 && (
            <p className="rs-callout" id="no-ai">
              No AI model has run engine {engineNo} yet. The table below shows the three non-AI policies on seeds{" "}
              {f.seeds.join(", ")}. AI results appear here when their exports are added to <code>replays/</code>.
            </p>
          )}
          <Board
            id="board-current"
            rows={current.rows}
            adjusted={current.adjusted}
            caption={`Engine ${data.version} · 30 years · seeds ${f.seeds.join(", ")} · rows average each operator's runs`}
          />
          {earlier && (
            <>
              <h3 className="rs-sub">Earlier engine: one run per model</h3>
              <p className="rs-note">
                These three AI runs used engine {earlier.version}, before fares, track sections and debt existed. Each is
                a single run on seed {earlier.seeds.join(", ")} through a subscription CLI, at different effort levels,
                so treat it as a demonstration, not a ranking. Score is the average of six 0–100 measures.
              </p>
              <Board
                id="board-earlier"
                rows={earlier.rows}
                adjusted={earlier.adjusted}
                caption={`Engine ${earlier.version} · 30 years · seed ${earlier.seeds.join(", ")}`}
              />
            </>
          )}
        </section>

        <section id="stories" className="rs-wide">
          <SignHeading>What the operators did</SignHeading>
          <p className="rs-note">
            Each story is assembled from one exported run: its numbers, its events and, for AI models, the public reasons
            the model gave. Numbers in the circles refer to the five ideas above.
          </p>
          <Picker items={items} />
        </section>

        <section id="cost" className="rs-prose rs-reveal">
          <SignHeading>How many tokens did a run take?</SignHeading>
          <p>
            Each AI run makes {30} calls, one per simulated year. Subscription tools report tokens but not prices, so we
            plot tokens instead of dollars.
          </p>
          {points(current.rows, current.adjusted).length > 0 ? (
            <TokenChart points={points(current.rows, current.adjusted)} adjusted={current.adjusted} />
          ) : earlier ? (
            <>
              <TokenChart points={points(earlier.rows, false)} adjusted={false} />
              <p className="rs-source">Engine {earlier.version} runs. Engine {engineNo} AI runs will replace this chart.</p>
            </>
          ) : (
            <p>No AI runs with reported tokens yet.</p>
          )}
        </section>

        <section id="method" className="rs-prose rs-reveal">
          <SignHeading>Method & credits</SignHeading>
          <p>
            The <a href="/methodology.html">full methodology</a> covers the data, every assumption, the scoring formula
            and its limits. The <a href="/reports/index.html">run reports</a> hold the earlier per-model write-ups. The
            simulator, prompt and exports are in the repository, and every run can be replayed exactly from its export.
          </p>
          <p>
            Scheduled service comes from TTC GTFS, incidents from TTC delay data and the Ontario Line forecast from
            Metrolinx. Everything else, including riders, fares, track condition, debt and every new line, is simulator
            output from stated assumptions. New lines are concepts, not plans. Scores do not predict real TTC
            performance.
          </p>
          <p>
            This project was inspired by{" "}
            <a href="https://studio.getbasis.ai/research/subway-bench" rel="noopener">
              Subway Bench
            </a>
            , Basis&apos;s systems-thinking benchmark on a simulated New York subway. The Toronto simulator, scoring and
            this write-up are independent.
          </p>
        </section>
        </main>
      </div>
      <Reveal />
      <footer className="rs-foot">
        <Link href="/">Toronto Subway Benchmark</Link> · simulated outcomes, not TTC forecasts
      </footer>
    </div>
  );
}
