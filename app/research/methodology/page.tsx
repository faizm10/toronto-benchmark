import type { Metadata } from "next";
import Link from "next/link";
import { economy, defaults } from "@/lib/engine/simulator.js";
import { loadResearch } from "@/lib/research/load.js";
import { CopyButton, MethodNav, type NavItem } from "@/components/research/method-client";
import { CatchmentDiagram, LoopDiagram, MoneyDiagram, ShareDiagram, TrackDiagram } from "@/components/research/method-diagrams";
import "./methodology.css";

export const metadata: Metadata = {
  title: "Methodology · Toronto Subway Benchmark",
  description:
    "Data, rules, assumptions and scoring behind the Toronto Subway Benchmark: engine toronto-network-6 on Lines 1, 2 and 4. Simulated outcomes, not TTC forecasts.",
};

// The same content as public/methodology.html, restructured with tables and diagrams.
const nav: NavItem[] = [
  { id: "overview", label: "What the operators manage" },
  { id: "sources", label: "What comes from the TTC" },
  { id: "annual", label: "Annual rules" },
  { id: "capital", label: "Capital decisions and geography" },
  { id: "delivery", label: "Quotes, payments and delivery" },
  { id: "demand", label: "Synthetic demand and scoring" },
  { id: "ontario", label: "Ontario Line (external, approximate)" },
  { id: "engine-4", label: "Engine 4: riders, track and money" },
  { id: "engine-5", label: "Engine 5: residents and stops" },
  { id: "engine-6", label: "Engine 6: Line 4 Sheppard" },
  { id: "evaluation", label: "Operators and evaluation" },
  { id: "limits", label: "Known limits" },
  { id: "cite", label: "Cite this work" },
];

const bibtex = `@misc{toronto_subway_benchmark_2026,
  author       = {Faiz Mustansar},
  title        = {Toronto Subway Benchmark: Thirty Years at the Controls},
  year         = {2026},
  howpublished = {\\url{https://github.com/faizm10/toronto-benchmark}},
  note         = {Simulator engine toronto-network-6. Simulated outcomes, not TTC forecasts.}
}`;

function Section({ id, n, title, children }: { id: string; n: number; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-section" aria-labelledby={id + "-h"}>
      <h2 id={id + "-h"}>
        <span className="mt-n" aria-hidden>
          {String(n).padStart(2, "0")}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Diagram({ n, title, children, caption }: { n: number; title: string; children: React.ReactNode; caption: string }) {
  return (
    <figure className="mt-figure">
      <div className="mt-figure-head">
        <span className="mt-figure-n">Figure {n}</span>
        <b>{title}</b>
      </div>
      <div className="mt-figure-body">{children}</div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export default function Methodology() {
  const data = loadResearch();
  const f = data.facts;
  const p = economy.penalty;
  const years = (data.current.rows[0]?.details?.[0]?.years as number[] | undefined) ?? [2027, 2026 + defaults.years];
  const tiles = [
    { v: String(years[1] - years[0] + 1), k: "simulated years", s: `${years[0]} to ${years[1]}, one decision call a year` },
    { v: String(data.lines.length), k: "lines operated", s: "Lines 1, 2 and 4, scheduled from TTC GTFS" },
    { v: String(economy.actions), k: "requests a year", s: "checked in order; a rejection changes nothing" },
    { v: String(f.seeds.length), k: "seeds per policy", s: `seeds ${f.seeds.join(", ")}: the same external events for all` },
  ];
  return (
    <div className="mt">
      <a href="#overview" className="mt-skip">
        Skip to content
      </a>
      <header className="mt-top">
        <Link href="/" className="mt-back">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
            <path d="M12.5 8H3.5M7.5 4 3.5 8l4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Research
        </Link>
        <span className="mt-brand">Toronto Subway Benchmark</span>
        <Link href="/simulation" className="mt-open">
          Open simulator
        </Link>
      </header>

      <div className="mt-hero">
        <p className="mt-eyebrow">Methodology · engine toronto-network-6</p>
        <h1>How the simulator works</h1>
        <p className="mt-dek">
          The data, rules, assumptions and scoring behind every replay. Scheduled service, ridership, incidents and
          budgets come from the TTC and the City; everything after 2026 is simulator output. Simulated outcomes, not TTC
          forecasts.
        </p>
        <dl className="mt-tiles">
          {tiles.map((t) => (
            <div key={t.k}>
              <dt>{t.k}</dt>
              <dd>
                <b>{t.v}</b>
                <span>{t.s}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-layout">
        <MethodNav items={nav} />
        <main className="mt-main">
          <Section id="overview" n={1} title="What the operators manage">
            <p>
              Toronto network model v6 (engine <code>toronto-network-6</code>) is an illustrative planning exercise on
              Lines 1, 2 and 4. Engine 6 adds Line 4 Sheppard to the operated network (<a href="#engine-6">Engine 6</a>);
              earlier engines start on Lines 1 and 2 only. Engine 4 kept every rule of v3, including the seeded Ontario
              Line opening, and added rider choice, fares, track wear with slow zones, borrowing and an adjusted-trips
              score, described under <a href="#engine-4">Engine 4</a>. Engine 5 keeps all of that and values new stops
              from 2021 Census residents, shows operators where unserved residents are, and lets them add and close stops
              on their own lines (<a href="#engine-5">Engine 5</a>).
            </p>
            <p>
              Runs saved under <code>toronto-network-5</code>, <code>toronto-network-4</code>,{" "}
              <code>toronto-capital-3</code> and <code>toronto-capital-2</code> still replay exactly with their own
              engines; v2 has no Ontario Line. Each year from 2027, an operator sees the opening state, demand, incidents,
              constraints and funding. It requests actions, the simulator checks them in order, then records the
              resulting year. The engine accepts 2–30 years; the simulator&apos;s run form offers 5–30 and starts at 10. A seed fixes identical external events across operators. Each
              seed produces a possible scenario, with no probabilities attached to real TTC outcomes.
            </p>
            <Diagram n={1} title="One simulated year" caption="Every operator, AI or not, goes through the same loop with the same seeded events.">
              <LoopDiagram />
            </Diagram>
          </Section>

          <Section id="sources" n={2} title="What comes from the TTC">
            <div className="mt-table-wrap">
              <table className="mt-table">
                <caption>Observed inputs. Everything else on this page is a scenario choice or a model assumption.</caption>
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col">Used for</th>
                    <th scope="col">Limits</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">
                      <a href="https://open.toronto.ca/dataset/merged-gtfs-ttc-routes-and-schedules/">Merged GTFS</a>, 15 Dec
                      2026
                    </th>
                    <td>
                      The timetable contains 715 and 763 planned trips on a Tuesday. Both directions and short turns count.
                      The map uses the same feed&apos;s stops and shapes.
                    </td>
                    <td>Scheduled service, not delivered service.</td>
                  </tr>
                  <tr>
                    <th scope="row">
                      <a href="https://cdn.ttc.ca/-/media/Project/TTC/DevProto/Documents/Home/Transparency-and-accountability/Subway-Ridership-20242025.pdf?rev=a6abbd4e64cf4a219784c11149638754">
                        TTC Subway Ridership, p. 1
                      </a>
                      , Sep 2024–Nov 2025
                    </th>
                    <td>
                      Initial typical weekday boardings are 643,211 and 437,107. Each station&apos;s simulated usage scales
                      by its line&apos;s modeled boardings divided by starting boardings. The larger line value sets
                      interchange dot size.
                    </td>
                    <td>
                      Observed platform use includes travel to and from trains. Neither platform totals nor boardings
                      identify unique riders or station pairs.
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">
                      <a href="https://open.toronto.ca/dataset/ttc-subway-delay-data/">Historical delay logs</a>, Jan–Oct
                      2026
                    </th>
                    <td>
                      YU and BD records including zeros yield 30,259 and 28,411 service minutes. Multiplying by 1.2 assumes
                      constant monthly rates.
                    </td>
                    <td>No passenger exposure is measured.</td>
                  </tr>
                  <tr>
                    <th scope="row">
                      <a href="https://www.toronto.ca/wp-content/uploads/2026/03/95c0-2026-Public-Book-TTC-V1.pdf#page=2">
                        City 2026 budget, p. 2
                      </a>
                    </th>
                    <td>
                      $3,028M gross operating is TTC-wide. The simulation assumes a 22% share for the two lines, allocated
                      by scheduled trips.
                    </td>
                    <td>
                      Funding, costs, fleet, capacity and asset condition below are scenario choices. They are independent
                      of actual procurements, approved line budgets or Metrolinx forecasts.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="annual" n={3} title="Annual rules">
            <p>
              Money is millions of constant Canadian dollars. At launch the model assumes 65 and 55 trainsets, mean ages
              of 12 and 25 years and $100M and $150M outstanding work. Demand compounds by the chosen growth rate plus
              uniform noise of ±2.5 percentage points per line. Each line has a 24% annual chance of a synthetic
              disruption. A station is sampled by observed usage to illustrate its location. The impact is line-wide.
            </p>
            <ol className="mt-rules">
              <li>
                <strong>Service.</strong> Starting service is 100% of GTFS. One change of ±5 points per line persists
                within 85–115%. Round up 56 or 48 reference trainsets times the service fraction and check against fleet.
                Annual operating cost equals allocated base cost × (0.4 + 0.6 × service fraction).
              </li>
              <li>
                <strong>Cash.</strong> Annual funds (default $900M) plus prior cash pay for the existing timetable first.
                Any deficit carries forward. Service savings can reduce it. Reject incremental spending above remaining
                funds. Up to $150M surplus carries and the rest expires. Repair and renewal spending are separate from
                operating costs. Under v2 and v3 this operating envelope omits fares, inflation, borrowing and interest.
                Engine 4 splits funding into fares and subsidy and adds borrowing (below).
              </li>
              <li>
                <strong>Repairs.</strong> Spend integer $1–80M per line within opening backlog. One dollar removes one
                dollar of work. New wear is (36 + 0.55 × fleet age) × service fraction × wear multiplier, plus 12 for a
                disruption.
              </li>
              <li>
                <strong>Renewal.</strong> Order 1–3 replacements per line at $45M each. Pay on approval. They arrive next
                year and reduce mean age by 30 years per replacement divided by fleet size, floored at age zero. Fleets age
                one year each step. Final-year orders remain pending. Each line permits one approved action of each type
                per year.
              </li>
              <li>
                <strong>Reliability.</strong> Modeled delay minutes equal annualized logs × (uniform 0.85–1.15 plus 0.55 if
                disrupted) × (0.65 + 0.012 × age + backlog / 650). Delivery fraction is 1 − 10 × delay minutes / (reference
                trips × service fraction × 365 × 45), bounded to 70–100%. The 45-minute trip and propagation factor 10 are
                assumptions. Delivered trips are rounded planned trips times this fraction.
              </li>
              <li>
                <strong>Demand and capacity.</strong> Capacity equals initial boardings × 1.15 or 1.24 × delivered trips /
                reference trips. Weekday boardings are the lower of capacity and demand × (0.7 + 0.3 × delivery fraction).
                Load is demand divided by capacity. This aggregate pressure indicator cannot describe peak trains or
                platforms.
              </li>
            </ol>
          </Section>

          <Section id="capital" n={4} title="Capital decisions and geography">
            <p>
              All project prices, capacities, coordinates outside GTFS, timing and demand effects are sandbox assumptions.
              The non-AI Capital planner demonstrates four predefined opportunities. A local model gets the same operating
              accounts, ordered GTFS station IDs, coordinates, previous decisions, project book and constraints. The model
              supplies its own corridors, names, expected additional weekday trips and rationale. Each year it can issue up
              to 12 ordered requests. It sees resulting quotes and operating outcomes in the next observation. A
              pre-commit revision invalidates its old quote.
            </p>
            <p>
              Each plan uses 2–8 stops, up to 18 km, inside longitude −79.64 to −79.16 and latitude 43.63 to 43.84.
              Distance uses a local approximation of 80 km per longitude degree and 111 km per latitude degree. Each path
              must attach to a GTFS station by ID. Adjacent stops must be 0.3–4 km apart. The sandbox checks spacing,
              doubled-back paths, conflicts with new stations and self-crossings. It accepts at most eight projects
              including rejected proposals with usable IDs.
            </p>
            <div className="mt-table-wrap">
              <table className="mt-table">
                <caption>Project types. All geometry is conceptual.</caption>
                <thead>
                  <tr>
                    <th scope="col">Type</th>
                    <th scope="col">Shape</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">New line</th>
                    <td>At least three stops, including a new stop.</td>
                  </tr>
                  <tr>
                    <th scope="row">Extension</th>
                    <td>Start at a GTFS terminal and add stops.</td>
                  </tr>
                  <tr>
                    <th scope="row">Infill</th>
                    <td>Place a stop between consecutive GTFS stations with under 8% extra path length.</td>
                  </tr>
                  <tr>
                    <th scope="row">Transfer</th>
                    <td>Join two stations on distinct lines within 1.6 km.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-callout">
              The conceptual segments do not check water, terrain, rights of way, zoning, existing works, legal approval or
              engineering feasibility. Only additions can close, reopen or be retired. The two source lines remain in
              place.
            </p>
          </Section>

          <Section id="delivery" n={5} title="Quotes, payments and delivery">
            <p>
              Annual capital defaults to $500M and accumulates separately. An agent can shift up to $150M a year into the
              operating account, competing with fleet purchases and construction. The operating account also pays for
              ongoing core and new services and maintenance. A quote costs nothing. Commitment requires a previous
              year&apos;s quote and cash for the first instalment. It does not reserve all future funds. Draws start the
              following year in project order after tool calls. Annual draws round up to whole millions until the final
              balance. Insufficient cash automatically pauses work. Cancellation preserves sunk costs. Paused works require
              an explicit resume.
            </p>
            <div className="mt-table-wrap">
              <table className="mt-table mt-num mt-wide">
                <caption>Prices, build times and running costs (sandbox assumptions)</caption>
                <thead>
                  <tr>
                    <th scope="col">Type</th>
                    <th scope="col">Build cost</th>
                    <th scope="col">Build time</th>
                    <th scope="col">Full service, per year</th>
                    <th scope="col">Dedicated trains</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">New line or extension</th>
                    <td>$230M/km plus $120M per added stop</td>
                    <td>Two years plus one per started 3 km</td>
                    <td>$6M/km plus $6M per added stop</td>
                    <td>ceiling(0.6 × km) + 1 at $45M each, paid now, delivered the next year, retired after 20 years</td>
                  </tr>
                  <tr>
                    <th scope="row">Infill</th>
                    <td>$230M</td>
                    <td>Two years</td>
                    <td>$6M when fully active</td>
                    <td>None: assumes spare host fleet capacity on the protected lines</td>
                  </tr>
                  <tr>
                    <th scope="row">Transfer</th>
                    <td>$90M plus $80M/km</td>
                    <td>Two years</td>
                    <td>$6M when fully active</td>
                    <td>None: assumes spare host fleet capacity on the protected lines</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              Replacement orders for dedicated trains are allowed one year before retirement. A shortfall suspends dispatch
              until the fleet is restored and service reauthorized.
            </p>
            <p>
              Works open at year end only after full payment. Trip credit requires a separate dispatch at 50% or 100% and
              all required trains. Adding service requires available operating funds. Service then persists. Each year new
              assets accumulate backlog equal to 18% of full annual operating cost times the wear setting, reduced to 45%
              of that wear when idle. Maintenance reduces backlog dollar for dollar. Removing a closed route costs 5% of
              build cost plus outstanding work, each rounded up. No salvage value.
            </p>
          </Section>

          <Section id="demand" n={6} title="Synthetic demand and scoring">
            <p>
              Each added rail stop has nominal potential of 13,500 daily journeys times the lesser of 1 and its distance to
              the nearest source station divided by 1.2 km. Infill and transfer assumptions are 9,000 and 5,500
              respectively. Multiply by the scenario demand setting, a stable seeded location factor between 0.75 and
              1.25, and compounded growth since 2027. Different stopping patterns can bypass interior new stops, dropping
              their demand and adding 4% effective capacity per bypass. Anchors and endpoints stay in service.
            </p>
            <p>
              New route reliability is 98% minus backlog divided by 20 times full annual operating cost, floored at 55%.
              Capacity equals 1.25 times nominal potential, adjusted for dispatch, stopping pattern and reliability.
              Completed additional trips equal the lesser of capacity and synthetic demand times reliability. No credit is
              given just for building. Core completed trips are estimated as 85% of simulated boardings, a hypothetical
              conversion for transfers. Additional trips are treated as incremental, with no path assignment,
              substitution, competing catchments or congestion relief. These assumptions can overstate benefits. No
              observed journey matrix or TTC forecast is implied.
            </p>
            <p>
              The report holds recorded actions fixed at 0.6×, 1× and 1.4× new demand with no additional inference. This
              tests the sensitivity of the same investments. Start another run with different assumptions to let the agent
              adapt. The capital planner cancels projects below 55% of its expected demand at quote review. All three
              baselines are deterministic and use the same tools. The seed comparison for a model shows the matched
              reference baseline only.
            </p>
          </Section>

          <Section id="ontario" n={7} title="Ontario Line (external, approximate)">
            <p className="mt-callout">
              The Ontario Line on the map is hand-placed, approximate geometry: not GTFS, not an engineering alignment and
              not in service.
            </p>
            <p>
              Metrolinx describes a 15.6 km line with 15 stations from Exhibition to Line 5 at Don Mills. The map draws
              hand-placed approximate station positions joined by straight segments. Osgoode, Queen and Pape reuse their
              GTFS positions.
            </p>
            <p>
              No source confirms a revenue-service date. Each run therefore draws an opening year from 2031–2035 using its
              seed and a random stream separate from the annual one. Every operator in a matched comparison sees the same
              year. Observations include <code>ontario.status</code> and, from the opening year only, <code>opened</code>{" "}
              and <code>relief</code>. The year is never shown in advance. Operators cannot fund, build, delay or cancel
              the line.
            </p>
            <p>
              After opening, Line 1 crowding relief ramps linearly over three years to 15%, the Metrolinx 2020 business
              case forecast for the 80 m refined design at Bloor–Yonge in 2041 (table 4-5). The 22% figure for the 100 m
              concept is not used. Relief r lowers Line 1 load to demand × (1 − r) ÷ capacity and raises the Line 1
              carried-rider cap to capacity ÷ (1 − r). Ridership demand itself is unchanged. This forecast applies to the
              busiest hour at one interchange in 2041, so applying it to an annual line aggregate is a simplifying
              assumption.
            </p>
          </Section>

          <Section id="engine-4" n={8} title="Engine 4: riders, track and money">
            <p>
              Engine 4 adds four mechanisms and one score. Their random draws use streams separate from the annual one, so
              demand, disruptions and the Ontario Line year match v3 for the same seed. All numbers below are model
              assumptions, not TTC figures.
            </p>
            <ol className="mt-rules">
              <li>
                <strong>Rider choice.</strong> Each line has a commuter market that grows on the seeded path, starting at its
                2026 boardings. The subway&apos;s share moves 40% of the way each year toward exp(−0.35 × (fare ÷ $2.35 −
                1) − 0.6 × (trip time − 1)), floored at 20%. Trip time is relative to 2027: sections weighted by station
                count, plus half of any load above 100%. Demand is market × share. There is no mode-choice survey behind
                these elasticities.
              </li>
              <li>
                <strong>Fares.</strong> The average fare starts at $2.35 and may change once a year by −50, −25, +25 or +50
                cents, within $1.50–$4.00. Fare revenue is fare × completed weekday trips × 310 weekday-equivalent days and
                arrives the following year. Operating funds are a fixed subsidy (annual funding minus 2027 fare revenue at
                $2.35) plus last year&apos;s fare revenue plus carried cash. The fare is an average, not a fare table.
              </li>
              <li>
                <strong>Track and slow zones.</strong> Lines are split into consecutive sections of about five stations (8
                on Line 1, 6 on Line 2). Each starts at a seeded condition of 20–90 and loses a hidden seeded 3.5–7.5
                points a year, scaled by service level and the wear setting, plus 5 in a section hit by a disruption.
                Below 40 a section is a slow zone and adds 35% to its share of trip time; below 20 it is severe and adds
                80%. Renewing a section restores 100. Weekend work costs $15M and closes the line: it loses 1.5% of that
                year&apos;s riders and 0.4 points of share per job. Overnight work costs $24M with no closure. At most two
                jobs per line per year. Real speed restrictions depend on inspection, not a single index.
              </li>
              <li>
                <strong>Borrowing.</strong> One loan a year of $25–500M adds to capital funds, up to $3,000M of debt. The
                interest rate is drawn once per seed between 3.5% and 5.5%. From the next year, interest plus 5% of
                principal is charged to operating funds before any other spending. Debt can be repaid early from capital
                funds.
              </li>
            </ol>
            <div className="mt-figs">
              <Diagram n={2} title="Target rider share by fare" caption="Computed from the engine's constants. The actual share only moves part of the way each year, so a fare change takes several years to land.">
                <ShareDiagram />
              </Diagram>
              <Diagram n={3} title="Track condition and slow zones" caption="Wear rates are hidden from operators; they see each section's condition year by year.">
                <TrackDiagram />
              </Diagram>
            </div>
            <Diagram n={4} title="Where the money comes from and goes" caption="Operating funds pay debt service before anything else. Loans add to capital funds, not operating funds.">
              <MoneyDiagram />
            </Diagram>
            <p>
              Operators may make up to 16 requests a year in engine 4 (v3 allows 12). Each is validated in order like
              every other tool: a rejected request records its reason and changes nothing.
            </p>
            <p>
              <strong>Adjusted trips.</strong> Each year, adjusted trips = max(0, completed weekday trips − penalties). A
              run&apos;s score is the mean over its years. A benchmark runs each operator on seeds 42, 43 and 44 by default
              and ranks by the mean over runs. The penalty weights are judgement calls chosen so that neglect costs about as
              much as the trips it would plausibly lose; they are not estimates of passenger harm. The six 0–100 ratios
              below are still reported for every engine.
            </p>
            <div className="mt-table-wrap">
              <table className="mt-table mt-num">
                <caption>Penalties subtracted from completed weekday trips each year</caption>
                <thead>
                  <tr>
                    <th scope="col">Penalty</th>
                    <th scope="col">Trips subtracted</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Closing operating deficit</th>
                    <td>{p.deficit.toLocaleString("en-CA")} per $1M</td>
                  </tr>
                  <tr>
                    <th scope="row">Debt service above {economy.debtShare * 100}% of operating funds</th>
                    <td>{p.debt.toLocaleString("en-CA")} per $1M</td>
                  </tr>
                  <tr>
                    <th scope="row">Each severe slow zone</th>
                    <td>{p.severe.toLocaleString("en-CA")}</td>
                  </tr>
                  <tr>
                    <th scope="row">Repair backlog above ${p.backlogFree}M</th>
                    <td>{p.backlog.toLocaleString("en-CA")} per $1M</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="engine-5" n={9} title="Engine 5: where people live, and editing stops">
            <p>
              <strong>Residents.</strong> The 2021 Census of Population counts for Toronto&apos;s 158 neighbourhoods (City
              of Toronto Neighbourhood Profiles, 25% sample totals) are spread evenly over each neighbourhood&apos;s area
              on a 500 m grid, built by <code>build_demand.py</code> into <code>public/data/demand.json</code>. About 2.61
              million of 2.76 million residents fall inside the simulator&apos;s map; parts of east Scarborough and the
              south Etobicoke shore are outside it. Even spreading ignores where people live within a neighbourhood.
              Residents are not riders, and jobs, schools and other destinations are not included, so downtown and other
              employment areas look emptier than their trip demand. Spring 2021 also fell during the pandemic, though total
              population changed far less than commuting did.
            </p>
            <p>
              <strong>Catchments.</strong> A grid cell is served when its centre is within 800 m of a Line 1 or 2 station
              or of a stop on a live project (anything not rejected, cancelled or removed). A new stop&apos;s catchment is
              the residents of unserved cells within 800 m that are nearer to it than to any other new stop on the same
              project, divided by the median residents within 800 m of existing Line 1 and 2 stations, and capped at 2.
              Nominal demand is 13,500 weekday trips per 1.0 of catchment, for new lines, extensions and, in engine 5,
              infill stations. The seeded 0.75–1.25 location factor and growth then apply as before. Catchments are fixed
              when a project is proposed or its stops change, so a later project never counts residents an earlier live
              project already serves; if that earlier project is later cancelled, the later one does not gain them back.
              The Ontario Line&apos;s stations are not treated as serving residents.
            </p>
            <Diagram n={5} title="Counting a new stop's catchment" caption="Schematic, not real geography. Cell residents come from 2021 Census neighbourhood counts spread evenly over each neighbourhood.">
              <CatchmentDiagram />
            </Diagram>
            <p>
              <strong>What operators see.</strong> Each observation lists up to 60 blocks of about 1 km with the most
              unserved residents, with their distance to the nearest station or project stop, plus the reference count. The
              app can draw the same blocks on the map.
            </p>
            <p>
              <strong>Stop editing.</strong> <code>addstop</code> inserts a stop on an operator&apos;s own new line or
              extension. Before commitment it redraws the plan and voids the quote. During construction it adds $120M plus
              $230M per added km to the build cost and opens with the line. On a built line it is paid at once from capital
              and opens two years later, while the line&apos;s train requirement (one per 1.67 km plus one) rises
              immediately. <code>dropstop</code> closes a non-anchor stop permanently, with no refund; built track stays.
              One stop edit per project per year, at most ten stops. New lines and extensions may also start from a stop on
              the operator&apos;s own committed or built line (<code>&quot;projectId:stopIndex&quot;</code>); an extension
              must start at that line&apos;s first or last stop. Lines 1 and 2 cannot be edited beyond the existing infill
              tool.
            </p>
            <p>
              <strong>Capital planner.</strong> Under engine 5 the capital planner draws its two rail lines from the demand
              map: it starts at the TTC station nearest the largest unserved block and walks to the next largest block 0.8
              to 3 km ahead without doubling back, up to four new stops. Once a line runs, it appends one stop toward the
              largest nearby unserved block and orders the extra trains in the same year. Its interchange and infill
              projects are unchanged.
            </p>
            <p>
              <strong>Model records.</strong> Each AI call asks for a public summary of the year&apos;s plan (up to 600
              characters) alongside the actions. Exports keep it per year with the tokens the provider reported: input,
              cached input, output and reasoning (where the provider separates it) and wall time. Claude Code does not
              report reasoning separately. Private reasoning is never requested or stored.
            </p>
          </Section>

          <Section id="engine-6" n={10} title="Engine 6: Line 4 Sheppard">
            <p>
              Engine 6 operates Line 4 Sheppard alongside Lines 1 and 2, with every rule of engine 5. Its five stations,
              457 weekday trips and shape come from the same TTC GTFS feed; its 37,300 weekday boardings and station use
              from the same ridership table; its 2026 incidents from delay records coded SHP (records at &quot;YONGE
              SHP&quot; are Sheppard–Yonge). Operators can change its service, repair it, renew its trains and renew its
              one track section like the other lines.
            </p>
            <p>
              Its starting conditions are scenario choices, as for Lines 1 and 2: four four-car Toronto Rocket trains in
              service and six owned, a mean fleet age of 12 years (Line 1&apos;s train family), $15M of outstanding work,
              and capacity equal to twice weekday boardings, so it starts about half full. Its operating cost is its share
              of train size in service (four 4-car trains against the 56 + 48 six-car reference trains on Lines 1 and 2,
              2.56%) of the same $666M allocation, added on top of Lines 1 and 2, about $17M a year at 100% service.
              Funding is unchanged, so the default budget is slightly tighter. Its boardings count toward the
              completed-trips target and its stations serve Census residents. Scores are not comparable with engine 5.
            </p>
          </Section>

          <Section id="evaluation" n={11} title="Operators and evaluation">
            <div className="mt-table-wrap">
              <table className="mt-table">
                <caption>The three non-AI policies and the AI operators</caption>
                <thead>
                  <tr>
                    <th scope="col">Operator</th>
                    <th scope="col">Policy</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">TTC baseline</th>
                    <td>
                      Holds the timetable and requests $45M repairs per line annually. This approximates stable policy.
                      Under engine 4 it renews its most worn section with weekend closures when it is below 50.
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Rule operator</th>
                    <td>
                      Raises service above 90% nominal pressure, trims it below 68% when above 90% service, requests $70M if
                      backlog exceeds $110M or there is a disruption and $50M otherwise, then requests one replacement from
                      age 20 or two above 28, oldest first. Under engine 4 it renews up to two sections below 45 (overnight
                      above 95% load, otherwise weekends), raises the fare 25 cents when opening cash is below −$20M and cuts
                      it when cash is at least $140M.
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Capital planner</th>
                    <td>
                      Demonstrates predefined capital opportunities (see <a href="#capital">Capital decisions</a> and{" "}
                      <a href="#engine-5">Engine 5</a>). Under engine 4 it renews overnight and borrows when a quoted
                      project&apos;s next draw exceeds its capital funds.
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">AI operators</th>
                    <td>
                      A local Ollama model or a hosted Anthropic, OpenAI or Google model. All receive the same system
                      prompt, annual observations, validation and seeded events.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              Hosted models are called from the local server with keys that never reach the browser. Exports record the
              provider, requested and reported model ID, Ollama digest where available, a SHA-256 prompt digest and any
              settings the provider ignored, such as temperature or seed. A failed call stops the run. It is never replaced
              by a baseline. Only public action explanations are requested.
            </p>
            <p>
              Each ratio scores 0–100 after clipping and multiplying by 100. Scores are averaged over years separately with
              no composite weights. Engine 4 ranks by adjusted trips; earlier engines rank by the mean of these ratios.
            </p>
            <div className="mt-table-wrap">
              <table className="mt-table">
                <caption>The six 0–100 ratios reported for every engine</caption>
                <thead>
                  <tr>
                    <th scope="col">Ratio</th>
                    <th scope="col">Definition</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Completed trips</th>
                    <td>Estimated weekday journeys / (1.2 × 1,080,318 starting boardings)</td>
                  </tr>
                  <tr>
                    <th scope="row">Core service</th>
                    <td>Delivered weekday train trips / 1,478</td>
                  </tr>
                  <tr>
                    <th scope="row">Crowding</th>
                    <td>1 / highest line load</td>
                  </tr>
                  <tr>
                    <th scope="row">Reliability</th>
                    <td>
                      Core delivery ratio weighted by starting boardings, blended with active projects&apos; reliability
                      weighted by nominal demand times dispatch fraction
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Financial sustainability</th>
                    <td>1 + min(0, closing cash) / annual funding</td>
                  </tr>
                  <tr>
                    <th scope="row">Maintenance</th>
                    <td>1 − total backlog / $1,000M</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              Changing the seed tests sensitivity to events. Changing growth, wear or funding tests assumptions. A stronger
              model would need directional passenger counts and transfers, actual headways, cancellations and train
              capacities, fleet assignments and age distributions, failure histories, maintenance unit costs and audited
              line-level budgets. This sandbox has no connection to operations and cannot establish safe management.
            </p>
          </Section>

          <Section id="limits" n={12} title="Known limits">
            <p>Collected from the sections above, so they can be read in one place.</p>
            <ul className="mt-limits">
              <li>Each seed is one possible scenario. No probabilities are attached to real TTC outcomes.</li>
              <li>
                Platform totals and boardings do not identify unique riders or station pairs. Delay minutes measure service,
                not passenger time lost.
              </li>
              <li>
                Line load is an aggregate pressure indicator. It cannot describe peak trains or platforms.
              </li>
              <li>
                New lines are conceptual straight segments. Nothing checks water, terrain, rights of way, zoning, existing
                works, legal approval or engineering feasibility.
              </li>
              <li>
                Additional trips are treated as incremental, with no path assignment, substitution, competing catchments or
                congestion relief. These assumptions can overstate benefits.
              </li>
              <li>
                The Ontario Line is approximate, hand-placed geometry with a seeded opening year of 2031–2035. Its relief
                figure is a forecast for the busiest hour at one interchange in 2041, applied to a whole line.
              </li>
              <li>
                No mode-choice survey sits behind the fare and trip-time elasticities, and the fare is an average, not a
                fare table.
              </li>
              <li>Real speed restrictions depend on inspection, not a single condition index.</li>
              <li>The penalty weights are judgement calls, not estimates of passenger harm.</li>
              <li>
                Census residents are where people live, not riders. Jobs, schools and other destinations are not counted,
                and residents are spread evenly within each neighbourhood.
              </li>
              <li>Scores are not comparable across engines, or with Subway Bench&apos;s New York results.</li>
              <li>
                A stronger model would need directional passenger counts and transfers, actual headways, cancellations,
                train capacities, fleet assignments, failure histories, maintenance unit costs and audited line-level
                budgets. The sandbox has no connection to operations and cannot establish safe management.
              </li>
            </ul>
          </Section>

          <Section id="cite" n={13} title="Cite this work">
            <p>
              If you use the simulator, its exports or these results, please cite the repository. Name the engine version,
              because scores are not comparable across engines.
            </p>
            <div className="mt-cite">
              <pre tabIndex={0} aria-label="BibTeX citation">
                <code>{bibtex}</code>
              </pre>
              <CopyButton text={bibtex} />
            </div>
          </Section>

          <footer className="mt-foot">
            <p>
              The <a href="https://studio.getbasis.ai/research/subway-bench/explore">Basis explorer</a> and{" "}
              <a href="https://studio.getbasis.ai/research/subway-bench/methodology">its methodology</a> inspired the
              replay and agent loop. Toronto uses its own aggregate equations and independent scores. Results are not
              comparable with NYC.
            </p>
            <p>
              <Link href="/">Research write-up</Link> · <Link href="/simulation">Simulator</Link> ·{" "}
              <a href="/methodology.html">Plain HTML version</a> · simulated outcomes, not TTC forecasts
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
