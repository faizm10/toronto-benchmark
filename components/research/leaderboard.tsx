"use client";

import * as React from "react";
import { ProviderLogo, familyName, type Family } from "./provider-logo";
import { count, maybeOne, mil, minutes, money, short, signedPct, whole } from "./format";

// Leaderboard for /research: a bolted plate for the top three, then a slim table with
// filter chips and expandable rows. Every figure comes from lib/research/load.js.
type Penalties = { deficit: number | null; debt: number | null; track: number | null; backlog: number | null };
export type Detail = {
  seed: number | null;
  adjusted: number | null;
  overall: number | null;
  completed: number | null;
  penalty: number | null;
  penalties: Penalties;
  riders: number | null;
  additional: number | null;
  shareStart: number | null;
  shareEnd: number | null;
  completedEnd: number | null;
  fareEnd: number | null;
  revenueEnd: number | null;
  debtEnd: number | null;
  debtPeak: number | null;
  capitalSpent: number | null;
  built: number | null;
  slowEnd: number | null;
  backlogEnd: number | null;
  rejected: number | null;
  tokens: number | null;
  reasoning: number | null;
  ms: number | null;
  years: [number, number];
};
export type LbRow = {
  key: string;
  name: string;
  ai: boolean;
  model: string;
  effort: string | null;
  runner: string;
  family: Family;
  policy: string | null;
  adjusted: number | null;
  overall: number | null;
  trips: number | null;
  penalty: number | null;
  built: number | null;
  rejected: number | null;
  seeds: number[];
  baseline: number | null;
  tokens: number | null;
  reasoning: number | null;
  ms: number | null;
  details: Detail[];
};
export type Links = Record<string, { report?: string | null; sim?: string | null }>;

const METHOD = "/research/methodology#engine-4";
const seedText = (s: number[]) => (s.length === 1 ? "seed " + s[0] : "avg of seeds " + s.join(", "));
const dash = "—";

// A dotted-underline term with a tooltip; the link goes to the methodology.
export function Term({ children, tip, href = METHOD, end }: { children: React.ReactNode; tip: string; href?: string; end?: boolean }) {
  const id = React.useId();
  return (
    <span className="rs-term" data-end={end || undefined}>
      <a href={href} aria-describedby={id}>
        {children}
      </a>
      <span role="tooltip" id={id} className="rs-tip">
        {tip}
      </span>
    </span>
  );
}

function Effort({ e }: { e: string | null }) {
  return e ? <span className="rs-effort">{e} effort</span> : null;
}

export function Plate({ rows, meta, foot }: { rows: LbRow[]; meta: string; foot?: React.ReactNode }) {
  return (
    <figure className="rs-plate" aria-labelledby="plate-title">
      {["tl", "tr", "bl", "br"].map((k) => (
        <i key={k} className="rs-screw" data-at={k} aria-hidden />
      ))}
      <div className="rs-plate-in">
        <header>
          <h3 id="plate-title">Leaderboard</h3>
          <p>{meta}</p>
        </header>
        <ol>
          {rows.slice(0, 3).map((r, i) => (
            <li key={r.key}>
              <span className="rs-medal" data-rank={i + 1} aria-label={"Rank " + (i + 1)}>
                {i + 1}
              </span>
              <span className="rs-plate-name">
                <strong>{r.model}</strong>
                <span className="rs-plate-id">
                  <ProviderLogo family={r.family} size={20} />
                  {r.ai ? familyName(r.family) : "Non-AI policy"}
                  {r.effort && <span className="rs-effort">{r.effort} effort</span>}
                </span>
              </span>
              <span className="rs-plate-score">
                <b>{mil(r.adjusted ?? 0)}</b>
                <small>trips/day</small>
              </span>
            </li>
          ))}
        </ol>
        {foot && <p className="rs-plate-foot">{foot}</p>}
      </div>
    </figure>
  );
}

function Chevron() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Item({ k, v, strong, bad }: { k: React.ReactNode; v: React.ReactNode; strong?: boolean; bad?: boolean }) {
  return (
    <div data-strong={strong || undefined} data-bad={bad || undefined}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

const pen = (x: number | null) => (x == null ? dash : x > 0.5 ? "−" + whole(x) : "0");

function Details({ r, links }: { r: LbRow; links?: Links[string] }) {
  const [tab, setTab] = React.useState(0);
  const tabs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const d = r.details[tab];
  const [y0, y1] = d.years;
  const names = r.details.map((x) => (x.seed == null ? "Average" : "Seed " + x.seed));
  const move = (i: number) => {
    const n = (i + names.length) % names.length;
    setTab(n);
    tabs.current[n]?.focus();
  };
  const p = d.penalties;
  return (
    <div className="rs-detail">
      {names.length > 1 ? (
        <div className="rs-seg" role="tablist" aria-label={"Runs of " + r.name}>
          {names.map((n, i) => (
            <button
              key={n}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              role="tab"
              aria-selected={tab === i}
              tabIndex={tab === i ? 0 : -1}
              onClick={() => setTab(i)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") move(i + 1);
                if (e.key === "ArrowLeft") move(i - 1);
              }}
            >
              {n}
            </button>
          ))}
        </div>
      ) : (
        <p className="rs-seg-one">Seed {d.seed} · one run</p>
      )}
      <div className="rs-dl-grid" role={names.length > 1 ? "tabpanel" : undefined}>
        <section>
          <h4>Score</h4>
          <dl>
            <Item k={`Completed trips/day, ${y0}–${y1} avg`} v={d.completed != null ? whole(d.completed) : dash} />
            <Item k="Operating deficit" v={pen(p.deficit)} bad={!!p.deficit} />
            <Item k="Debt service over the cap" v={pen(p.debt)} bad={!!p.debt} />
            <Item k={<Term tip="Track sections below the severe threshold. Each costs a fixed number of trips a day.">Severe slow zones</Term>} v={pen(p.track)} bad={!!p.track} />
            <Item k={<Term tip="Repair work owed above the free allowance, charged per $1M.">Repair backlog</Term>} v={pen(p.backlog)} bad={!!p.backlog} />
            <Item
              k={<Term tip="Completed trips minus penalties, averaged over all thirty years. This is the score.">Adjusted trips/day</Term>}
              v={d.adjusted != null ? whole(d.adjusted) : d.overall != null ? d.overall.toFixed(1) + " / 100" : dash}
              strong
            />
          </dl>
        </section>
        <section>
          <h4>Ridership</h4>
          <dl>
            <Item k="Core-line boardings/day, avg" v={d.riders != null ? short(d.riders) : dash} />
            <Item k="Trips on new lines/day, avg" v={d.additional != null ? short(d.additional) : dash} />
            <Item
              k={<Term tip="Subway demand as a percentage of the seeded commuter market. It moves with fare and trip times.">Rider share</Term>}
              v={d.shareStart != null && d.shareEnd != null ? `${d.shareStart.toFixed(1)}% → ${d.shareEnd.toFixed(1)}%` : dash}
            />
            <Item k={`Completed trips/day in ${y1}`} v={d.completedEnd != null ? short(d.completedEnd) : dash} />
          </dl>
        </section>
        <section>
          <h4>Finances</h4>
          <dl>
            <Item k={`Debt at end of ${y1}`} v={d.debtEnd != null ? money(d.debtEnd) : dash} />
            <Item k="Peak debt" v={d.debtPeak != null ? money(d.debtPeak) : dash} />
            <Item k={`Average fare, ${y1}`} v={d.fareEnd != null ? "$" + d.fareEnd.toFixed(2) : dash} />
            <Item k={`Fare revenue, ${y1}`} v={d.revenueEnd != null ? money(d.revenueEnd) : dash} />
            <Item k="Capital spent, 30 years" v={d.capitalSpent != null ? money(d.capitalSpent) : dash} />
          </dl>
        </section>
        <section>
          <h4>Network in {y1}</h4>
          <dl>
            <Item k="New lines opened" v={d.built != null ? maybeOne(d.built) : dash} />
            <Item k={<Term tip="Track sections below condition 40, where trains slow down and trips get longer.">Slow zones</Term>} v={d.slowEnd != null ? maybeOne(d.slowEnd) : dash} />
            <Item k="Repair backlog" v={d.backlogEnd != null ? money(d.backlogEnd) : dash} />
          </dl>
        </section>
      </div>
      <footer className="rs-run-foot">
        <span>
          <em>Tokens</em> {d.tokens != null ? count(d.tokens) : dash}
        </span>
        <span>
          <em>Reasoning tokens</em> {d.reasoning != null ? count(d.reasoning) : dash}
        </span>
        <span>
          <em>Wall-clock</em> {d.ms != null ? minutes(d.ms) : dash}
        </span>
        <span>
          <em>Rejected actions</em> {d.rejected != null ? maybeOne(d.rejected) : dash}
        </span>
        <span>
          <em>Runner</em> {r.runner}
        </span>
        {(links?.report || links?.sim) && (
          <span className="rs-run-links">
            {links.report && <a href={links.report}>Run report ↗</a>}
            {links.sim && <a href={links.sim}>Open in simulator ↗</a>}
          </span>
        )}
      </footer>
    </div>
  );
}

export function Leaderboard({ id, rows, caption, links }: { id: string; rows: LbRow[]; caption: string; links?: Links }) {
  const [filter, setFilter] = React.useState("all");
  const [open, setOpen] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  const best = Math.max(...rows.map((r) => r.adjusted ?? 0));
  const families = [...new Set(rows.filter((r) => r.ai).map((r) => r.family))];
  const chips: [string, string][] = [
    ["all", "All"],
    ["ai", "AI models"],
    ["policy", "Non-AI policies"],
    ...families.map((f) => [f, familyName(f)] as [string, string]),
  ];
  // The TTC baseline stays visible under every filter: it is the reference row.
  const keep = (r: LbRow) =>
    filter === "all" || r.policy === "fixed" || (filter === "ai" ? r.ai : filter === "policy" ? !r.ai : r.family === filter);
  const shown = rows.map((r, i) => ({ r, rank: i + 1 })).filter((x) => keep(x.r));
  const visible = more ? shown : shown.slice(0, 10);
  const toggle = (k: string) => setOpen((o) => (o === k ? null : k));

  // #lb-<key> (from the cost chart or a shared link) opens and centres that row.
  React.useEffect(() => {
    const go = () => {
      const m = location.hash.match(/^#lb-(.+)$/);
      if (!m || !rows.some((r) => r.key === m[1])) return;
      setFilter("all");
      setMore(true);
      setOpen(m[1]);
      requestAnimationFrame(() =>
        document.getElementById("lb-" + m[1])?.scrollIntoView({
          block: "center",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        }),
      );
    };
    go();
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, [rows]);

  return (
    <div className="rs-lb" id={id}>
      <div className="rs-chips" role="group" aria-label="Filter operators">
        {chips.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {k !== "all" && k !== "ai" && <ProviderLogo family={(k === "policy" ? "policy" : k) as Family} size={16} title="" />}
            {label}
          </button>
        ))}
      </div>
      <table className="rs-table rs-lb-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Operator</th>
            <th scope="col" className="num">
              Score
              <small>
                <Term tip="Completed trips minus penalties, averaged over all thirty years." end>
                  Adjusted trips/day
                </Term>
              </small>
            </th>
            <th scope="col" className="num">
              vs TTC baseline
              <small>same seeds</small>
            </th>
            <th scope="col" className="num rs-hide-sm">
              Completed
              <small>30-year avg</small>
            </th>
            <th scope="col" className="num rs-hide-sm">
              Penalties
              <small>trips deducted</small>
            </th>
            <th scope="col">
              <span className="rs-sr">Details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {visible.map(({ r, rank }) => {
            const delta = r.baseline && r.adjusted != null ? r.adjusted / r.baseline - 1 : null;
            const isRef = r.policy === "fixed";
            return (
              <React.Fragment key={r.key}>
                <tr
                  id={"lb-" + r.key}
                  data-ai={r.ai ? "1" : "0"}
                  data-ref={isRef || undefined}
                  data-open={open === r.key || undefined}
                  data-top={rank === 1 || undefined}
                  onClick={() => toggle(r.key)}
                >
                  <td className="rs-rk">{String(rank).padStart(2, "0")}</td>
                  <th scope="row">
                    <span className="rs-op">
                      <ProviderLogo family={r.family} />
                      <span className="rs-op-text">
                        <span className="rs-op-name">{isRef ? "TTC baseline (no changes)" : r.model}</span>
                        <span className="rs-op-meta">
                          <Effort e={r.effort} />
                          <span className="rs-kind" data-kind={r.ai ? "ai" : "policy"}>
                            {r.ai ? "AI" : isRef ? "Reference" : "Policy"}
                          </span>
                          <small>{seedText(r.seeds)}</small>
                        </span>
                      </span>
                    </span>
                  </th>
                  <td className="num rs-score">
                    <b>{mil(r.adjusted ?? 0)}</b>
                    <span className="rs-bar" aria-hidden>
                      <span style={{ width: ((100 * (r.adjusted ?? 0)) / best).toFixed(1) + "%" }} />
                    </span>
                  </td>
                  <td className="num">
                    {isRef ? (
                      <span className="rs-ref">baseline</span>
                    ) : delta == null ? (
                      dash
                    ) : (
                      <span className={delta >= 0 ? "rs-up" : "rs-down"}>{signedPct(delta)}</span>
                    )}
                  </td>
                  <td className="num rs-hide-sm">{r.trips != null ? mil(r.trips) : dash}</td>
                  <td className="num rs-hide-sm rs-pen">{r.penalty && r.penalty > 0.5 ? "−" + short(r.penalty) : "0"}</td>
                  <td className="rs-chev-cell">
                    <button
                      type="button"
                      className="rs-chev"
                      aria-expanded={open === r.key}
                      aria-controls={"lbd-" + r.key}
                      aria-label={"Details for " + r.name}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(r.key);
                      }}
                    >
                      <Chevron />
                    </button>
                  </td>
                </tr>
                <tr className="rs-lb-detail" id={"lbd-" + r.key} hidden={open !== r.key}>
                  <td colSpan={7}>{open === r.key && <Details r={r} links={links?.[r.key]} />}</td>
                </tr>
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
      {shown.length > 10 && !more && (
        <button type="button" className="rs-pill outline rs-more" onClick={() => setMore(true)}>
          Show {shown.length - 10} more
        </button>
      )}
    </div>
  );
}

// Engine 3: a single run per operator, scored 0–100. No rank numbers, so it does not read
// as a second leaderboard.
export function EarlierBoard({ id, rows, caption }: { id: string; rows: LbRow[]; caption: string }) {
  return (
    <div className="rs-lb rs-lb-earlier" id={id}>
      <table className="rs-table rs-lb-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="rs-sr">Marker</span>
            </th>
            <th scope="col">Operator</th>
            <th scope="col" className="num">
              Score<small>0–100</small>
            </th>
            <th scope="col" className="num rs-hide-sm">
              Completed<small>trips/day</small>
            </th>
            <th scope="col" className="num">
              Lines<small>opened</small>
            </th>
            <th scope="col" className="num rs-hide-sm">
              Tokens<small>per run</small>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-ai={r.ai ? "1" : "0"}>
              <td className="rs-rk">{dash}</td>
              <th scope="row">
                <span className="rs-op">
                  <ProviderLogo family={r.family} />
                  <span className="rs-op-text">
                    <span className="rs-op-name">{r.model}</span>
                    <span className="rs-op-meta">
                      <Effort e={r.effort} />
                      <span className="rs-kind" data-kind={r.ai ? "ai" : "policy"}>
                        {r.ai ? "AI" : "Policy"}
                      </span>
                    </span>
                  </span>
                </span>
              </th>
              <td className="num">
                <b>{(r.overall ?? 0).toFixed(1)}</b>
              </td>
              <td className="num rs-hide-sm">{r.trips != null ? short(r.trips) : dash}</td>
              <td className="num">{r.built != null ? maybeOne(r.built) : dash}</td>
              <td className="num rs-hide-sm">{r.tokens != null ? count(r.tokens) : dash}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
