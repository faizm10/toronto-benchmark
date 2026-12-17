"use client";

import * as React from "react";
import { ArrowLeft, CalendarDays, Clock3, TrainFront, TriangleAlert, Users, Waypoints } from "lucide-react";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Cite, Src } from "./sources";
import { LineBadge } from "./line-badge";
import { More } from "./more";
import { ontarioLine, ontarioAssumptions } from "@/lib/engine/ontario.js";
import { fmt, LINES, stationKeys, stationName, type History, type Network } from "@/lib/ttc";

const ride = <Cite id="ride" title="TTC Ridership" date="Sep 2024 – Nov 2025" />;
const gt = <Cite id="gt" title="TTC merged GTFS" date="15 Dec 2026" />;
const log = (year: number) => <Cite id="log" title="TTC Delay Data" date={"Jan – Oct " + year} />;

function Title({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <h3 className="panel-title">
      <Icon className="size-4" aria-hidden />
      {children}
    </h3>
  );
}
// One value per line: Line 1, Line 2, Line 4.
function Row({ label, a, b, c, bars }: { label: string; a: number | string; b: number | string; c: number | string; bars?: boolean }) {
  const max = Math.max(Number(a) || 0, Number(b) || 0, Number(c) || 0);
  return (
    <div className={"row" + (bars ? " bars" : "")}>
      <span>{label}</span>
      {[a, b, c].map((v, i) => (
        <strong key={i}>
          {typeof v === "number" ? fmt(v) : v}
          {bars && <em className={["one", "two", "four"][i]} style={{ ["--length" as string]: (100 * Number(v)) / max + "%" }} />}
        </strong>
      ))}
    </div>
  );
}
function Pair({ name, value }: { name: string; value: number | string }) {
  return (
    <div className="pair">
      <span>{name}</span>
      <strong>{typeof value === "number" ? fmt(value) : value}</strong>
    </div>
  );
}

export function YearSelect({ year, years, onChange }: { year: number; years: string[]; onChange: (y: number) => void }) {
  return (
    <label className="year">
      <CalendarDays className="size-3.5" aria-hidden />
      Incident year
      <NativeSelect size="sm" aria-label="Incident year" value={year} onChange={(e) => onChange(+e.target.value)}>
        {[...years].reverse().map((y) => (
          <NativeSelectOption key={y} value={y}>
            {y}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}

export function StationSelect({
  net,
  lines,
  selected,
  onChange,
}: {
  net: Network;
  lines: number[];
  selected: string;
  onChange: (k: string) => void;
}) {
  return (
    <label className="search">
      <NativeSelect aria-label="Find a station" value={selected} onChange={(e) => onChange(e.target.value)} className="w-full">
        <NativeSelectOption value="">Find a station</NativeSelectOption>
        {stationKeys(net, lines).map((k) => (
          <NativeSelectOption key={k} value={k}>
            {stationName(net, k)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}

type PanelProps = {
  net: Network;
  history: History;
  year: number;
  setYear: (y: number) => void;
  selected: string;
  impact: boolean;
  lines: number[];
  onStation: (k: string, scenario?: boolean) => void;
  onHome: () => void;
};

export function DataPanel(props: PanelProps) {
  if (props.impact) return <Scenario {...props} />;
  if (props.selected) return <StationDetail {...props} />;
  return <Comparison {...props} />;
}

function Back({ onHome }: { onHome: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="back -ml-2" onClick={onHome}>
      <ArrowLeft />
      Line comparison
    </Button>
  );
}

function Comparison({ net, history, year, setYear, selected, lines, onStation, onHome }: PanelProps) {
  const a = history[year][1],
    b = history[year][2],
    c = history[year][4];
  const prev = history[year - 1];
  const change = (n: 1 | 2 | 4, field: "count" | "minutes") => {
    const diff = history[year][n][field] - prev[n][field];
    return (diff > 0 ? "+" : "") + fmt(diff);
  };
  return (
    <>
      <div className="heading">
        <h2>Line comparison</h2>
        <StationSelect net={net} lines={lines} selected={selected} onChange={(k) => (k ? onStation(k) : onHome())} />
      </div>
      <p className="intro">Official TTC figures for Lines 1, 2 and 4, not simulation results. Each card names its source.</p>
      <div className="columns">
        <span>Toronto subway</span>
        {LINES.map((n) => (
          <div key={n}>
            <LineBadge n={n} /> Line {n}
          </div>
        ))}
      </div>
      <section>
        <Title icon={Users}>Ridership</Title>
        <Row label="Weekday boardings" a={net[1].boardings} b={net[2].boardings} c={net[4].boardings} bars />
        {ride}
      </section>
      <section>
        <Title icon={Clock3}>Scheduled service</Title>
        <Row label="Planned trips, one weekday" a={net[1].trips} b={net[2].trips} c={net[4].trips} bars />
        <Row
          label="Stations"
          a={Object.keys(net[1].stations).length}
          b={Object.keys(net[2].stations).length}
          c={Object.keys(net[4].stations).length}
        />
        {gt}
      </section>
      <section>
        <div className="heading">
          <Title icon={TriangleAlert}>Incidents</Title>
          <YearSelect year={year} years={Object.keys(history)} onChange={setYear} />
        </div>
        <Row label="Logged incidents" a={a.count} b={b.count} c={c.count} bars />
        <Row label="Delay minutes" a={a.minutes} b={b.minutes} c={c.minutes} />
        <p className="hint">Minutes of service delay the TTC logged. Not time lost by passengers.</p>
        {log(year)}
        <More id="incidents" summary={prev ? `More detail · change vs Jan–Oct ${year - 1}` : "More detail"}>
          <Row label="Zero-minute records" a={a.zero} b={b.zero} c={c.zero} />
          <p className="hint">Incidents logged that caused no measured delay.</p>
          {prev && (
            <>
              <Row label="Incident change" a={change(1, "count")} b={change(2, "count")} c={change(4, "count")} />
              <Row label="Minute change" a={change(1, "minutes")} b={change(2, "minutes")} c={change(4, "minutes")} />
              <p>
                Current period minus the same months in {year - 1}. Logs include zero-minute incidents. Exposure and
                reporting may change.
              </p>
              <Cite id="log" title="TTC Delay Data" date={`Jan–Oct ${year - 1} & ${year}`} />
            </>
          )}
        </More>
      </section>
      <section>
        <Title icon={TrainFront}>Fleet & funding</Title>
        <Row label="Trains on order" a="25 to add capacity" b="55 to replace old trains" c="None listed" />
        <Row label="Approved funding, 2026–35" a="$284.7M" b="$2,516.7M" c="—" />
        <Cite id="fleet" title="TTC Major Projects" date="30 Apr 2026 · CAD" />
        <More id="funding" summary="More detail · budget details & funding gaps">
          <p>
            Approved cash flow covers these train projects only. Line 1 growth lacked full funding. Projected final
            costs were $1,133.2M for Line 1 and $2,678.2M for Line 2. <Src id="fleet">TTC Apr 2026, p. 4</Src>
          </p>
          <p>
            The TTC-wide 2026 budget approved $3.028B gross operating and $1.635B capital, with $16.657B in the 2026–35
            capital plan. <Src id="budget">City p. 2</Src>
          </p>
          <p>
            Of $53.994B in TTC-wide capital needs for 2026–40, $37.336B was unfunded. These needs overlap the approved
            plan. <Src id="needs">TTC p. 9</Src>
          </p>
          <p>
            Subway car state-of-good-repair overhaul across lines had a revised $54.015M budget for 2026, $34.929M spent
            through 30 Sep and $47.418M forecast for year end. <Src id="q3">City Q3 p. 83</Src>
          </p>
          <p>All figures in CAD. Full line-level operating and maintenance allocations are unavailable.</p>
        </More>
      </section>
      <section>
        <Title icon={Waypoints}>Ontario Line</Title>
        <p>
          Under construction · {ontarioLine.km} km · {ontarioLine.stations.length} stations. Drawn as an approximate
          dashed line, not GTFS.
        </p>
        <Button variant="outline" size="sm" className="feature" onClick={() => onStation("BLOORYONGE", true)}>
          Bloor–Yonge forecast & Ontario Line →
        </Button>
      </section>
    </>
  );
}

function StationDetail({ net, history, year, setYear, selected, lines, onStation, onHome }: PanelProps) {
  const present = LINES.filter((n) => net[n].stations[selected]);
  const ol = ontarioLine.stations.find((s) => s.ttc === selected);
  return (
    <>
      <Back onHome={onHome} />
      <StationSelect net={net} lines={lines} selected={selected} onChange={(k) => (k ? onStation(k) : onHome())} />
      {present.map((n, i) => {
        const s = net[n].stations[selected],
          d = history[year][n].stations[selected];
        return (
          <section key={n}>
            <h3 className="panel-title">
              <LineBadge n={n} /> {net[n].name}
            </h3>
            <Pair name="Weekday platform usage" value={s.usage} />
            {ride}
            <p>Travel to and from this line’s platforms. Transfers can appear on multiple lines.</p>
            <Pair name="Planned departures" value={s.departures} />
            <Pair name="First / last · Toronto" value={s.first + " / " + s.last} />
            {gt}
            <p>Both directions combined. Hours above 23 continue into the following day.</p>
            {i === 0 && <YearSelect year={year} years={Object.keys(history)} onChange={setYear} />}
            {d ? (
              <>
                <Pair name="Logged incidents" value={d.count} />
                <Pair name="Delay minutes" value={d.minutes} />
                <Pair name="Zero-minute records" value={d.zero} />
              </>
            ) : (
              <p>No matching station records for this period.</p>
            )}
            {log(year)}
          </section>
        );
      })}
      {ol && (
        <section>
          <Title icon={Waypoints}>Future Ontario Line interchange</Title>
          <p>
            {ol.name} is planned as an Ontario Line interchange with Line {ol.line}. No opening date is confirmed. The
            map shows an approximate alignment.
          </p>
        </section>
      )}
      {selected === "BLOORYONGE" && (
        <Button variant="outline" size="sm" className="feature" onClick={() => onStation("BLOORYONGE", true)}>
          Ontario Line forecast →
        </Button>
      )}
    </>
  );
}

function Scenario({ onStation, onHome }: PanelProps) {
  const { earliest, latest, relief, rampYears } = ontarioAssumptions;
  return (
    <>
      <Back onHome={onHome} />
      <h2>Bloor–Yonge</h2>
      <p className="lede">Ontario Line · 2041 crowding forecast</p>
      <section>
        <Title icon={Users}>Busiest hour at the interchange</Title>
        <p>
          Metrolinx compared two Ontario Line designs with the same future network without the project. Each estimate
          measures fewer trips through Bloor–Yonge.
        </p>
        {(
          [
            [15, "80 m refined design", "10,000"],
            [22, "100 m original concept", "14,000"],
          ] as const
        ).map(([v, name, t]) => (
          <div className="scenario" key={v}>
            <b>−{v}%</b>
            <div>
              <strong>{name}</strong>
              <br />
              {t} fewer trips
            </div>
          </div>
        ))}
        <p>
          These are alternatives. Neither is an observed change or an opening-day estimate. The model assumes 2041
          population and employment, GO Expansion and subway extensions.
        </p>
        <Cite id="ol" title="Metrolinx PDBC, table 4-5" date="Dec 2020" />
      </section>
      <section>
        <Title icon={CalendarDays}>Opening date uncertain</Title>
        <p>
          The <Src id="city">City’s Q4 2025 update</Src> expected construction to finish in 2031.{" "}
          <Src id="builds">Ontario Builds, 14 Sep 2026</Src> lists construction underway and target completion to be
          determined. Testing and passenger service have no confirmed dates here.
        </p>
      </section>
      <section>
        <Title icon={Waypoints}>Approximate line on the map</Title>
        <p>
          <Src id="olProject">Metrolinx</Src> describes {ontarioLine.km} km and {ontarioLine.stations.length} stations
          from Exhibition to Line 5 at Don Mills. The dashed cyan line joins hand-placed station positions with straight
          segments. It is not an engineering alignment. Interchanges reuse the GTFS positions of Osgoode, Queen and Pape.
        </p>
        <ol className="ol-list">
          {ontarioLine.stations.map((s) => (
            <li key={s.name}>
              {s.ttc ? (
                <button type="button" onClick={() => onStation(s.ttc!)}>
                  {s.name} <LineBadge n={s.line!} />
                </button>
              ) : (
                s.name
              )}
            </li>
          ))}
        </ol>
      </section>
      <section>
        <Title icon={TrainFront}>In the simulation</Title>
        <p>
          Each replay draws an opening year from {earliest}–{latest} with its seed. Every operator in a comparison sees
          the same year, and only once it arrives. After opening, Line 1 crowding relief ramps over {rampYears} years to{" "}
          {relief * 100}%, the 80 m design’s forecast. Operators cannot build, fund or delay it.
        </p>
      </section>
      <Button variant="outline" size="sm" className="feature" onClick={() => onStation("BLOORYONGE")}>
        Explore station data →
      </Button>
    </>
  );
}
