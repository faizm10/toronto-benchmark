// Shared data shapes and formatting for the TTC views.
import type { XY } from "./map-engine";

export type Station = {
  name: string;
  xy: XY;
  departures: number;
  first: string;
  last: string;
  usage: number;
};
export type Line = {
  name: string;
  trips: number;
  boardings: number;
  path: XY[];
  stations: Record<string, Station>;
};
// `census` is the 2021 Census residents grid (public/data/demand.json) that engine 5 reads.
export type Census = { source: string; origin: [number, number]; step: [number, number]; cols: number; rows: number; total: number; placed: number; residents: number[] };
export type Network = Record<"1" | "2" | "4", Line> & Record<number, Line> & { census?: Census };
export type IncidentStats = { count: number; minutes: number; zero: number };
export type History = Record<
  string,
  Record<number, IncidentStats & { unlocated: number; unknown: Record<string, number>; stations: Record<string, IncidentStats> }> & {
    excluded: Record<string, number>;
  }
>;

// TTC subway lines drawn from GTFS. Line 4 Sheppard is operated from engine toronto-network-6.
export const LINES = [1, 2, 4] as const;
export const lineColour = { 1: "var(--line-1)", 2: "var(--line-2)", 4: "var(--line-4)" } as const;

export const fmt = (x: number | null | undefined) =>
  x == null ? "—" : typeof x === "number" ? x.toLocaleString("en-CA") : String(x);
export const whole = (x: number) => Math.round(x).toLocaleString("en-CA");
export const money = (x: number) => (x < 0 ? "−" : "") + "$" + Math.abs(x).toFixed(1) + "M";
export const cash = (v: number) => "$" + Math.round(v || 0).toLocaleString("en-CA") + "M";
export const percent = (x: number) => x.toFixed(1) + "%";
export const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

const onLine = (net: Network, k: string) => LINES.map((n) => net[n]?.stations[k]).find(Boolean);
export const stationName = (net: Network, k: string) => onLine(net, k)?.name || k;
export const stationXY = (net: Network, k: string) => onLine(net, k)?.xy;
export const stationKeys = (net: Network, lines: number[] = [...LINES]) =>
  [...new Set(lines.flatMap((n) => Object.keys(net[n].stations)))].sort();

export const LABELLED = [
  "VAUGHANMETROPOLITANCENTRE",
  "FINCH",
  "KENNEDY",
  "KIPLING",
  "UNION",
  "BLOORYONGE",
  "EGLINTON",
  "YORKUNIVERSITY",
  "STCLAIRWEST",
  "JANE",
  "PAPE",
];
export const labelSide = (k: string) =>
  ["KIPLING", "UNION", "JANE", "PAPE"].includes(k)
    ? "below"
    : ["YORKUNIVERSITY", "STCLAIRWEST", "VAUGHANMETROPOLITANCENTRE"].includes(k)
      ? "left"
      : ["KENNEDY", "BLOORYONGE"].includes(k)
        ? "above"
        : "right";
