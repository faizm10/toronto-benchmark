import type { Metadata } from "next";
import Link from "next/link";
import { loadResearch } from "@/lib/research/load.js";
import { ideas } from "@/lib/research/stories.js";
import { economy } from "@/lib/engine/simulator.js";
import { BarPair, Figure, MiniMap, type Fig, type MapFig } from "@/components/research/visuals";
import { CostScatter, type CostPoint } from "@/components/research/cost-scatter";
import { Stories, type StoryItem } from "@/components/research/stories";
import { HeroScene, type HeroData } from "@/components/research/hero-scene";
import { Illustration } from "@/components/research/illustrations";
import type { Family } from "@/components/research/provider-logo";
import { SignHeading } from "@/components/research/sign";
import { Reveal } from "@/components/research/rail";
import { EarlierBoard, Leaderboard, Plate, type LbRow, type Links } from "@/components/research/leaderboard";
import { isoDay, mil, signedPct } from "@/components/research/format";
import "./research/research.css";

export const metadata: Metadata = {
  title: "Thirty years at the controls · Toronto Subway Benchmark",
  description:
    "We gave AI models and simple rule-based operators a simulated TTC subway for 30 years: fares, worn track, debt and new lines. Here is who ran it best.",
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
  model: string;
  effort: string | null;
  family: Family;
  policy: string | null;
  run: string | null;
  seed: number;
  stories: Story[];
  video?: string | null;
  poster?: string | null;
  report?: string | null;
};

const whole = (x: number) => Math.round(x).toLocaleString("en-CA");
const ideaList = Object.entries(ideas) as [keyof typeof ideas, string][];
const ideaNumber = (k: keyof typeof ideas) => ideaList.findIndex(([x]) => x === k) + 1;

// One short caveat per story type, in plain words. Same limits as the methodology.
const caveats: Record<string, string> = {
  slow: "Track wear is simulated, not taken from TTC inspections.",
  fare: "How riders react to fares is an assumption, not a forecast.",
  closures: "Lost trips are simulated weekday trips, not time lost by riders.",
  debt: "Loans follow the simulator's rules, not real TTC or City borrowing.",
  expansion: "New lines are rough sketches, not plans or real routes.",
  stops: "New stops are judged by Census residents nearby. Residents aren't riders, and jobs aren't counted.",
  crowding: "Crowding is simulated demand against scheduled capacity, not a platform count.",
  maintenance: "The backlog is simulated repair work, not the TTC's real repair list.",
  rejections: "The simulator's rules decide rejections. A rejected move changes nothing.",
};
// How each story's numbers are found in the run (lib/research/stories.js), in plain words.
const counted: Record<string, string> = {
  slow: "A slow zone is a track section below 40 out of 100 at year end. We take the year with the most of them and count every finished track renewal over 30 years. The map shows the slow sections in that year. The dashed line is the TTC baseline on the same seed.",
  fare: "The biggest fare change the operator made. Rider share and fare money compare the year before the change with two years after it (or the last year). Fare money is what came in that year.",
  closures: "Finished track renewals, split into weekend closures and overnight work. Trips lost is the simulator's weekday loss from closures in the worst year.",
  debt: "Borrowed adds up every finished loan; the peak is the highest debt at year end. Repayments are interest plus principal paid from operating money each year. The capital fund is unspent capital money at year end.",
  expansion: "The first project to open. The years it was proposed, approved, opened and started service, and what it cost to build, all come from the run. Trips are the project's weekday trips, shown year by year in the chart.",
  stops: "Stops the simulator let the operator add or close on its own lines. We describe the first one; trips are that line's weekday trips in the last year.",
  crowding: "Each year, the fullest line or project: demand divided by capacity. The peak year and the busiest place come from the run. The dashed line is the TTC baseline on the same seed.",
  maintenance: "Repair work owed at year end across all lines. Repair spending adds up every repair request. The dashed line is the TTC baseline on the same seed.",
  rejections: "Moves the simulator turned down. The most common reason is quoted from the simulator's own message, not the operator's.",
};
const reason = /\s*Its public reason: (“[^”]*”)\s*/;

// The simulator state a story points at: an export, or a policy on a seed, at a year. With a
// story key the simulator opens in story mode at that story.
function simLink(p: Panel, year?: number, focus?: string | null, story?: string) {
  const q = new URLSearchParams();
  if (p.run) q.set("run", p.run);
  else if (p.policy) {
    q.set("run", p.policy);
    q.set("seed", String(p.seed));
  } else return null;
  if (year) q.set("year", String(year));
  if (focus) q.set("focus", focus);
  if (story) q.set("story", story);
  return "/simulation?" + q.toString();
}

function StoryCard({ s, p, lines }: { s: Story; p: Panel; lines: [number, number][][] }) {
  const n = ideaNumber(s.idea);
  const m = s.body.match(reason);
  const body = m ? s.body.replace(reason, " ").trim() : s.body;
  const link = simLink(p, s.year, s.map?.focus, s.key);
  const hasMap = !!s.map && s.map.paths.length > 0;
  return (
    <li className="rs-story" data-idea={s.idea} id={"story-" + p.key + "-" + s.key}>
      <header className="rs-story-head">
        <span className="rs-idea">
          <i data-n={n}>{n}</i>
          {ideas[s.idea]}
        </span>
        <h3>{s.title}</h3>
        <p>{body}</p>
      </header>
      {(hasMap || s.figure) && (
        <div className="rs-story-figs" data-cols={hasMap && s.figure ? 2 : 1}>
          {hasMap && <MiniMap lines={lines} map={s.map!} />}
          {s.figure && <Figure fig={s.figure} accent={`var(--rs-l${n})`} />}
        </div>
      )}
      {m && (
        <blockquote className="rs-quote">
          <p>{m[1]}</p>
          <footer>{p.ai ? `Reason given by ${p.model}` : `Reason written into the ${p.model.toLowerCase()}'s script`}</footer>
        </blockquote>
      )}
      <p className="rs-caveat">{caveats[s.key] ?? "Simulated outcome, not a TTC forecast."}</p>
      <div className="rs-story-foot">
        <details className="rs-how">
          <summary>How we counted</summary>
          <p>{counted[s.key]}</p>
        </details>
        {link && (
          <a className="rs-open-link" href={link}>
            Open run, year {s.year} <span aria-hidden>↗</span>
          </a>
        )}
      </div>
    </li>
  );
}

function PanelView({ p, lines, engine }: { p: Panel; lines: [number, number][][]; engine: string }) {
  const sim = simLink(p);
  return (
    <article className="rs-panel">
      <p className="rs-panel-note">
        {p.ai ? "From its run" : "From its best run"} on seed {p.seed} · engine {engine}
        {p.report && (
          <>
            {" · "}
            <a href={p.report}>Full run report</a>
          </>
        )}
      </p>
      <ol className="rs-stories">
        {p.stories.map((s) => (
          <StoryCard key={s.key} s={s} p={p} lines={lines} />
        ))}
      </ol>
      {p.video && (
        <aside className="rs-replay-card">
          <video controls muted playsInline preload="none" poster={p.poster ?? undefined} src={p.video}>
            <a href={p.video}>Download the replay video</a>
          </video>
          <div>
            <h3>Watch the full replay</h3>
            <p>All 30 years in under 30 seconds, recorded from this run. No sound; the captions come from the run itself.</p>
            <p className="rs-replay-links">
              {p.report && <a href={p.report}>Full run report ↗</a>}
              {sim && <a href={sim}>Open in simulator ↗</a>}
            </p>
          </div>
        </aside>
      )}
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
  const p = economy.penalty;
  const rows = current.rows as LbRow[];
  const base = current.baseline;
  const bestRow = rows[0];
  const beat = rows.filter((r) => r.policy !== "fixed" && r.baseline != null && (r.adjusted ?? 0) > r.baseline).length;
  const aiSeeds = [...new Set(rows.filter((r) => r.ai).flatMap((r) => r.seeds))].sort();
  const costPoints: CostPoint[] = rows
    .filter((r) => r.ai && r.adjusted != null)
    .map((r) => ({ key: r.key, model: r.model, effort: r.effort, family: r.family, score: r.adjusted!, tokens: r.tokens, reasoning: r.reasoning, ms: r.ms, rejected: r.rejected }));
  const meta = (p: Panel) => {
    const i = rows.findIndex((r) => r.key === p.key);
    return i >= 0 ? `#${i + 1} of ${rows.length} · ${mil(rows[i].adjusted ?? 0)} trips/day` : "";
  };
  const items: StoryItem[] = [
    ...(current.panels as Panel[]).map((p) => ({
      key: "v4-" + p.key,
      label: p.model.replace(/^Claude /, "") + (p.effort ? " · " + p.effort : ""),
      group: "Engine " + engineNo,
      model: p.model,
      effort: p.effort,
      family: p.family,
      meta: meta(p),
      sim: simLink(p),
      node: <PanelView p={p} lines={lines} engine={data.version} />,
    })),
    ...((earlier?.panels ?? []) as Panel[]).map((p) => {
      const r = (earlier!.rows as LbRow[]).find((x) => x.key === p.key);
      return {
        key: "v3-" + p.key,
        label: p.model.replace(/^Claude /, "") + (p.effort ? " · " + p.effort : ""),
        group: "Earlier engine 3",
        model: p.model,
        effort: p.effort,
        family: p.family,
        meta: `Engine 3 · ${(r?.overall ?? 0).toFixed(1)} / 100 · one run`,
        sim: simLink(p),
        node: <PanelView p={p} lines={lines} engine={earlier!.version} />,
      };
    }),
  ];
  const links: Links = Object.fromEntries((current.panels as Panel[]).map((x) => [x.key, { report: x.report ?? null, sim: simLink(x) }]));
  const toc = [
    { id: "why", label: "Why the subway" },
    { id: "hard", label: "Why it's hard" },
    { id: "experiment", label: "How it works" },
    { id: "results", label: "Results" },
    { id: "stories", label: "Stories" },
    { id: "cost", label: "Cost" },
    { id: "method", label: "Method" },
  ];
  return (
    <div className="rs">
      <header className="rs-top">
        <Link href="/" className="rs-float rs-brand">
          <span aria-hidden className="rs-brand-lines">
            <i />
            <i />
            <i />
          </span>
          Toronto Subway Benchmark
        </Link>
        <nav aria-label="Research" className="rs-float rs-topnav">
          <a href="#results">Results</a>
          <a href="#stories">Stories</a>
          <a href="/research/methodology">Methodology</a>
        </nav>
        <Link href="/simulation" className="rs-float rs-open">
          Open simulator
        </Link>
      </header>

      <section className="rs-hero" aria-labelledby="rs-title">
        <HeroScene data={data.hero as HeroData} flat={{ lines, stations: data.stations as [number, number][][] }} />
        <div className="rs-hero-text">
          <p className="rs-eyebrow">Research · Toronto Subway Benchmark</p>
          <h1 id="rs-title">Thirty years at the controls</h1>
          <p className="rs-dek">
            We handed Toronto&apos;s subway to AI models and a few simple rule-based operators: three lines, a budget
            and 30 years. Fix track, buy trains, set fares, build new lines. Then live with it.
          </p>
          <div className="rs-cta">
            <a href="#results" className="rs-button">
              See the results
            </a>
            <Link href="/simulation" className="rs-button ghost">
              Watch a replay
            </Link>
          </div>
        </div>
        <p className="rs-hero-note">
          Lines 1, 2 and 4 from TTC GTFS. The tags show real decisions from the runs; their movement is just for show,
          not simulated trains.
        </p>
      </section>

      {/* The page's sections as stops on a strip map, like the line diagram above a train's doors. */}
      <nav className="rs-toc" aria-label="On this page">
        <ol>
          {toc.map((r) => (
            <li key={r.id}>
              <a href={"#" + r.id}>
                <i aria-hidden />
                {r.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="rs-layout">
        <main className="rs-body">
        <section id="why" className="rs-prose rs-reveal">
          <SignHeading>Why the subway</SignHeading>
          <p>
            Line 1 Yonge–University and Line 2 Bloor–Danforth are the backbone of the TTC. In the latest count they
            carried <strong>{whole(f.boardings[0])}</strong> and <strong>{whole(f.boardings[1])}</strong> boardings on
            a typical weekday, across {f.stations[0]} and {f.stations[1]} stations. From January to October 2026 they
            logged <strong>{whole(f.incidents[0])}</strong> and <strong>{whole(f.incidents[1])}</strong> delays.
          </p>
          <p>
            Running a subway is a juggling act. Fix one line and another one waits. Some choices only pay off, or blow
            up, years later. That&apos;s what we test: can an operator keep the whole network in its head long enough to
            live with its own calls?
          </p>
          <p className="rs-source">
            Sources: TTC Ridership (Sep 2024 – Nov 2025), TTC Delay Data (Jan–Oct 2026). Everything after this is
            simulated.
          </p>
        </section>

        <section id="hard" className="rs-wide rs-reveal">
          <SignHeading>Why it&apos;s hard</SignHeading>
          <p className="rs-intro">Five things any TTC fan will recognise.</p>
          <ol className="rs-ideas">
            {[
              "Repairs, service, new trains and new lines all come out of the same pot.",
              "Fare money lands a year later. Loans come due before new lines open. Riders change slowly.",
              "Track wears out every year. Let it slip and you get slow zones, and riders leave.",
              "Each stretch of track wears at its own hidden rate. You only learn it by watching.",
              "Weekend closures are cheap but annoy riders. Higher fares raise cash but lose riders.",
            ].map((text, i) => (
              <li key={i} id={"idea-" + (i + 1)}>
                <Illustration n={i + 1} />
                <div className="rs-idea-text">
                  <h3>
                    <span className="rs-badge" data-n={i + 1}>
                      {i + 1}
                    </span>
                    {ideaList[i][1]}
                  </h3>
                  <p>{text}</p>
                </div>
                <a className="rs-idea-go" href={"#story-" + ideaList[i][0]} aria-label={"See a story: " + ideaList[i][1]}>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
                    <path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </a>
              </li>
            ))}
          </ol>
        </section>

        <section id="experiment" className="rs-prose rs-reveal">
          <SignHeading>How it works</SignHeading>
          <p>
            Every operator starts with the same network, built from TTC schedules for Lines 1, 2 and 4, the 2026 delay
            log and a few stated assumptions. Each year from 2027 to 2056 it gets a status report and can make up to{" "}
            {economy.actions} moves: more or less service, repairs, new trains, track work, fare changes, loans, and new
            lines it draws itself. The simulator checks every move. A rejected move does nothing.
          </p>
          <p>
            Commuter demand grows the same way for everyone. The subway&apos;s share of it doesn&apos;t: it goes up and
            down with the fare and with trip times, and slow zones and crowding make trips longer. Line 1 has{" "}
            {f.sections[0]} track sections and Line 2 has {f.sections[1]}, each in different shape; on seed 42,{" "}
            {f.startSlow} are already slow zones in 2027. The average fare starts at ${f.fare.toFixed(2)}.
          </p>
          {f.demandReference && (
            <p id="census-demand">
              New stations are judged by who lives nearby. We spread the 2021 Census population of Toronto&apos;s 158
              neighbourhoods over a 500 m grid ({Math.round((f.residents ?? 0) / 1000).toLocaleString("en-CA")}k
              residents on the map). A new stop counts the people within 800 m who don&apos;t already have a closer
              station, compared with a typical station ({whole(f.demandReference)} residents). Each year the operator
              sees the {f.demandBlocks} biggest pockets of people without a station, and can add or close stops on its
              own lines or branch new lines from them. Residents aren&apos;t riders, and jobs aren&apos;t counted, so
              downtown looks emptier than it really is.
            </p>
          )}
          <div className="rs-formula" role="group" aria-label="How the score works">
            <p>
              <b>Score</b> = trips on an average weekday, minus penalties for:
            </p>
            <ul>
              <li>Running a deficit: {whole(p.deficit)} trips per $1M</li>
              <li>Debt payments over {economy.debtShare * 100}% of the operating budget: {whole(p.debt)} trips per $1M</li>
              <li>Each severe slow zone: {whole(p.severe)} trips</li>
              <li>Repair backlog over ${p.backlogFree}M: {whole(p.backlog)} trips per $1M</li>
            </ul>
            <p>
              We call this <b>adjusted trips</b>. It&apos;s averaged over all 30 years, then over seeds {f.seeds.join(", ")}.
            </p>
          </div>
          <p>
            Three simple rule-based operators set the bar. The <b>TTC baseline</b> keeps the 2026 timetable and a fixed
            repair budget. The <b>rule operator</b> reacts to crowding, the repair backlog and track condition. The{" "}
            <b>capital planner</b> follows a set investment plan. The AI models get one call per simulated year, through
            local Ollama, a hosted API or a subscription CLI.
          </p>
          {data.demo.video && (
            <figure className="rs-video" id="demo-video">
              <video controls muted playsInline preload="none" poster={data.demo.poster ?? undefined} src={data.demo.video}>
                <a href={data.demo.video}>Download the replay video</a>
              </video>
              <figcaption>
                What a replay looks like: the capital planner (not AI) on seed {data.demo.seed}, 30 years in under 30
                seconds. No sound; the captions come from the run.
              </figcaption>
            </figure>
          )}
        </section>

        <section id="results" className="rs-wide rs-results">
          <SignHeading>Who ran it best?</SignHeading>
          {current.aiRuns === 0 && (
            <p className="rs-callout" id="no-ai">
              No AI model has run engine {engineNo} yet. The table below shows the three rule-based operators on seeds{" "}
              {f.seeds.join(", ")}. AI results show up here once their runs are added to <code>replays/</code>.
            </p>
          )}
          {bestRow && base && (
            <div className="rs-headline">
            <p className="rs-lede">
              {beat} of {rows.length - 1} operators beat the TTC baseline. The best was{" "}
              <strong>{bestRow.model}</strong>
              {bestRow.effort ? ` at ${bestRow.effort} effort` : ""}: <strong>{whole(bestRow.adjusted ?? 0)}</strong>{" "}
              adjusted trips a day, <strong className="rs-up">{signedPct((bestRow.adjusted ?? 0) / (bestRow.baseline ?? 1) - 1)}</strong>{" "}
              over the baseline on the same seed.
            </p>
            <BarPair
              fig={{
                kind: "bars",
                title: `Adjusted trips a day, ${bestRow.seeds.length === 1 ? "seed " + bestRow.seeds[0] : "same seeds"}`,
                unit: "trips",
                items: [
                  { label: bestRow.model + (bestRow.effort ? " · " + bestRow.effort + " effort" : ""), note: "best operator", value: bestRow.adjusted ?? 0, tone: "good", display: whole(bestRow.adjusted ?? 0) },
                  { label: "TTC baseline", note: "2026 timetable, fixed repair budget", value: bestRow.baseline ?? 0, tone: "neutral", display: whole(bestRow.baseline ?? 0) },
                ],
              }}
            />
            </div>
          )}
          <Plate
            rows={rows}
            meta={`Engine ${engineNo} · ${rows.length} operators${current.updated ? " · " + isoDay(current.updated) : ""}`}
            foot={`AI models: one run each on seed ${aiSeeds.join(", ")}. Rule-based operators: average of seeds ${f.seeds.join(", ")}.`}
          />
          <Leaderboard
            id="board-current"
            rows={rows}
            links={links}
            caption={`Engine ${data.version} · 30 years, ${current.rows[0]?.details[0]?.years.join("–")} · each row averages that operator's runs`}
          />
          {base && (
            <p className="rs-note rs-baseline-note">
              Everyone is compared with the TTC baseline on the seeds they ran:{" "}
              <strong>{whole(base.bySeed[42] ?? base.mean)}</strong> adjusted trips a day on seed 42, and{" "}
              <strong>{whole(base.mean)}</strong> averaged over seeds {f.seeds.join(", ")}. The baseline keeps the 2026
              timetable and a fixed repair budget.
            </p>
          )}
          {earlier && (
            <details className="rs-earlier">
              <summary>
                <span>Older engine (engine 3, one run each)</span>
                <small>Can&apos;t be compared with the table above</small>
              </summary>
              <p className="rs-note">
                These three AI runs used engine {earlier.version}, before fares, track sections and debt existed. One run
                each on seed {earlier.seeds.join(", ")} through a subscription CLI, at different effort levels. Treat it as
                a demo, not a ranking. The score is the average of six 0–100 measures.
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
          <p className="rs-intro">
            Each story comes from one run: its numbers, its events and, for AI models, the reasons they gave. The
            coloured numbers match the five problems above. Pick an operator.
          </p>
          <Stories items={items} />
        </section>

        <section id="cost" className="rs-wide rs-reveal">
          <SignHeading>How much did a run cost?</SignHeading>
          <p className="rs-intro">
            Each AI run makes 30 calls, one per simulated year. Subscription tools report tokens, not prices, so we show
            tokens, reasoning tokens, time and rejected moves instead of dollars. Higher is better; further left is
            cheaper.
          </p>
          {costPoints.length > 0 ? (
            <CostScatter
              points={costPoints}
              baseline={base?.bySeed[42] != null ? { value: base.bySeed[42], label: "TTC baseline · seed 42" } : null}
            />
          ) : (
            <p className="rs-intro">No AI runs with token counts yet.</p>
          )}
        </section>

        <section id="method" className="rs-prose rs-reveal">
          <SignHeading>Method and credits</SignHeading>
          <p>
            The <a href="/research/methodology">full methodology</a> covers the data, every assumption, the score and
            its limits. The <a href="/reports/index.html">run reports</a> have a write-up for each model. The
            simulator, prompt and runs are all in the repo, and every run can be replayed exactly.
          </p>
          <p>
            Scheduled service comes from TTC GTFS, delays from TTC delay data and the Ontario Line forecast from
            Metrolinx. Everything else, including riders, fares, track condition, debt and every new line, comes out of
            the simulator from stated assumptions. New lines are sketches, not plans. Scores don&apos;t predict how the
            real TTC would do.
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
