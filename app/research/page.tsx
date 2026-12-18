import type { Metadata } from "next";
import Link from "next/link";
import { loadResearch } from "@/lib/research/load.js";
import { ideas } from "@/lib/research/stories.js";
import { economy } from "@/lib/engine/simulator.js";
import { BarPair, Figure, HeroMap, MiniMap, type Fig, type MapFig } from "@/components/research/visuals";
import { CostScatter, type CostPoint } from "@/components/research/cost-scatter";
import { Picker } from "@/components/research/picker";
import { SignHeading } from "@/components/research/sign";
import { Rail, Reveal, type RailItem } from "@/components/research/rail";
import { EarlierBoard, Leaderboard, Plate, type LbRow, type Links } from "@/components/research/leaderboard";
import { isoDay, signedPct } from "@/components/research/format";
import "./research.css";

export const metadata: Metadata = {
  title: "Thirty years at the controls · Toronto Subway Benchmark",
  description:
    "How language models and simple policies run a simulated Toronto subway for 30 years: fares, worn track, debt and new lines, scored in adjusted trips per weekday.",
};

type Story = {
  key: string;
  idea: keyof typeof ideas;
  year: number;
  title: string;
  body: string;
  figure?: Fig | null;
  map?: MapFig;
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
const ideaList = Object.entries(ideas) as [keyof typeof ideas, string][];
const ideaNumber = (k: keyof typeof ideas) => ideaList.findIndex(([x]) => x === k) + 1;

function PanelView({ p, lines, engine }: { p: Panel; lines: [number, number][][]; engine: string }) {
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
              {s.map && s.map.paths.length > 0 && <MiniMap lines={lines} map={s.map} />}
              {s.figure && <Figure fig={s.figure} accent={`var(--rs-l${ideaNumber(s.idea)})`} />}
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
      node: <PanelView p={p} lines={lines} engine={data.version} />,
    })),
    ...((earlier?.panels ?? []) as Panel[]).map((p) => ({
      key: "v3-" + p.key,
      label: p.name.split(" · ")[0],
      note: p.name.split(" · ")[1],
      group: "Engine 3 · one run each",
      node: <PanelView p={p} lines={lines} engine={earlier!.version} />,
    })),
  ];
  const p = economy.penalty;
  const rows = current.rows as LbRow[];
  const base = current.baseline;
  const bestRow = rows[0];
  const beat = rows.filter((r) => r.policy !== "fixed" && r.baseline != null && (r.adjusted ?? 0) > r.baseline).length;
  const aiSeeds = [...new Set(rows.filter((r) => r.ai).flatMap((r) => r.seeds))].sort();
  const costPoints: CostPoint[] = rows
    .filter((r) => r.ai && r.adjusted != null)
    .map((r) => ({ key: r.key, model: r.model, effort: r.effort, family: r.family, score: r.adjusted!, tokens: r.tokens, reasoning: r.reasoning, ms: r.ms, rejected: r.rejected }));
  const links: Links = Object.fromEntries((current.panels as Panel[]).map((x) => [x.key, { report: x.report ?? null }]));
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
    { id: "cost", label: "Cost per run" },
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
          <HeroMap lines={lines} stations={data.stations as [number, number][][]} />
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

        <section id="results" className="rs-wide rs-results">
          <SignHeading>Who ran it best?</SignHeading>
          {current.aiRuns === 0 && (
            <p className="rs-callout" id="no-ai">
              No AI model has run engine {engineNo} yet. The table below shows the three non-AI policies on seeds{" "}
              {f.seeds.join(", ")}. AI results appear here when their exports are added to <code>replays/</code>.
            </p>
          )}
          {bestRow && base && (
            <div className="rs-headline">
            <p className="rs-lede">
              {beat} of {rows.length - 1} operators beat the TTC baseline on the same seeds. The best,{" "}
              <strong>{bestRow.model}</strong>
              {bestRow.effort ? ` at ${bestRow.effort} effort` : ""}, averaged{" "}
              <strong>{whole(bestRow.adjusted ?? 0)}</strong> adjusted trips a day,{" "}
              <strong className="rs-up">{signedPct((bestRow.adjusted ?? 0) / (bestRow.baseline ?? 1) - 1)}</strong> on the baseline.
            </p>
            <BarPair
              fig={{
                kind: "bars",
                title: `Adjusted trips per weekday, ${bestRow.seeds.length === 1 ? "seed " + bestRow.seeds[0] : "same seeds"}`,
                unit: "trips",
                items: [
                  { label: bestRow.model + (bestRow.effort ? " · " + bestRow.effort + " effort" : ""), note: "best operator", value: bestRow.adjusted ?? 0, tone: "good", display: whole(bestRow.adjusted ?? 0) },
                  { label: "TTC baseline", note: "2026 timetable, fixed repair allowance", value: bestRow.baseline ?? 0, tone: "neutral", display: whole(bestRow.baseline ?? 0) },
                ],
              }}
            />
            </div>
          )}
          <Plate
            rows={rows}
            meta={`Engine ${engineNo} · ${rows.length} operators${current.updated ? " · " + isoDay(current.updated) : ""}`}
            foot={`AI models: one run each on seed ${aiSeeds.join(", ")}. Non-AI policies: average of seeds ${f.seeds.join(", ")}.`}
          />
          <Leaderboard
            id="board-current"
            rows={rows}
            links={links}
            caption={`Engine ${data.version} · 30 years, ${current.rows[0]?.details[0]?.years.join("–")} · rows average each operator's runs`}
          />
          {base && (
            <p className="rs-note rs-baseline-note">
              Every operator is measured against the TTC baseline on the seeds it ran:{" "}
              <strong>{whole(base.bySeed[42] ?? base.mean)}</strong> adjusted trips/day on seed 42 and{" "}
              <strong>{whole(base.mean)}</strong> averaged over seeds {f.seeds.join(", ")}. The baseline keeps the 2026
              timetable and a fixed repair allowance.
            </p>
          )}
          {earlier && (
            <details className="rs-earlier">
              <summary>
                <span>Earlier engine (engine 3, one run each)</span>
                <small>Not comparable with the table above</small>
              </summary>
              <p className="rs-note">
                These three AI runs used engine {earlier.version}, before fares, track sections and debt existed. Each is
                a single run on seed {earlier.seeds.join(", ")} through a subscription CLI, at different effort levels,
                so treat it as a demonstration, not a ranking. Score is the average of six 0–100 measures.
              </p>
              <EarlierBoard
                id="board-earlier"
                rows={earlier.rows as LbRow[]}
                caption={`Engine ${earlier.version} · 30 years · seed ${earlier.seeds.join(", ")} · listed by score, not ranked`}
              />
            </details>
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

        <section id="cost" className="rs-wide rs-reveal">
          <SignHeading>How much did a run cost?</SignHeading>
          <p className="rs-measure">
            Each AI run makes 30 calls, one per simulated year. Subscription tools report tokens but not prices, so we
            plot tokens, reasoning tokens, wall-clock time and rejected actions instead of dollars. Higher is better;
            further left is cheaper.
          </p>
          {costPoints.length > 0 ? (
            <CostScatter
              points={costPoints}
              baseline={base?.bySeed[42] != null ? { value: base.bySeed[42], label: "TTC baseline · seed 42" } : null}
            />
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
