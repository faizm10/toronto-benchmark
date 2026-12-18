// Number formatting shared by the /research components. All inputs come from the loader.
export const whole = (x: number) => Math.round(x).toLocaleString("en-CA");
export const short = (x: number) => {
  const a = Math.abs(x);
  const s = a >= 1e6 ? (a / 1e6).toFixed(2) + "M" : a >= 1e3 ? Math.round(a / 1e3) + "k" : String(Math.round(a));
  return (x < 0 ? "−" : "") + s;
};
// Scores sit within a few percent of each other, so leaderboards keep three decimals: 1.324M.
export const mil = (x: number) => (x / 1e6).toFixed(3) + "M";
// Tokens and similar counts: 483,760 → 484k, 1,124,645 → 1.12M.
export const count = (x: number) => (x >= 1e6 ? (x / 1e6).toFixed(2) + "M" : x >= 1e3 ? Math.round(x / 1e3) + "k" : String(Math.round(x)));
export const money = (m: number) => (Math.abs(m) >= 1000 ? "$" + (m / 1000).toFixed(1) + "B" : "$" + Math.round(m) + "M");
export const signedPct = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x * 100).toFixed(1) + "%";
export const minutes = (ms: number) => {
  const min = Math.round(ms / 60000);
  return min >= 90 ? Math.floor(min / 60) + " h " + String(min % 60).padStart(2, "0") + " min" : min + " min";
};
// A mean over seeds can be fractional (3.0 lines, 0.7 slow zones); a single run is a whole number.
export const maybeOne = (x: number) => (Number.isInteger(Math.round(x * 1000) / 1000) ? String(Math.round(x)) : x.toFixed(1));
export const isoDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Toronto" });
