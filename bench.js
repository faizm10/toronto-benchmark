// Decision at the start of each target year. Never include current-year observations.
export const years = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];
export const slots = 8;
export const locations = (net) =>
  [1, 2].flatMap((n) =>
    Object.entries(net[n].stations).map(([k, s]) => ({
      n,
      k,
      name: s.name,
      xy: s.xy,
    })),
  );
export const values = (history, sites, y) =>
  sites.map(({ n, k }) => history[y][n].stations[k]?.minutes ?? 0);
export const top = (arr) =>
  arr
    .map((_, i) => i)
    .sort((a, b) => arr[b] - arr[a] || a - b)
    .slice(0, slots);
export function prompt(history, sites, y) {
  const prior = [3, 2, 1].map((i) => values(history, sites, y - i));
  return `Toronto subway planning challenge for ${y}. Choose exactly 8 distinct station-line IDs to maximize the sum of their next January through October service delay minutes. Each row is ID then minutes in Jan-Oct ${y - 3}, ${y - 2}, ${y - 1}. Use magnitudes, recent trends and consistency. Zero includes missing reports. IDs are anonymous. Reply only with JSON {"picks":[8 different integer IDs from 0 to 68]}.
${sites.map((_, i) => [i, ...prior.map((row) => row[i])].join(" ")).join("\n")}`;
}
export function validate(picks) {
  if (
    !Array.isArray(picks) ||
    picks.length !== slots ||
    new Set(picks).size !== slots ||
    !picks.every((x) => Number.isInteger(x) && x >= 0 && x < 69)
  )
    throw Error("Expected eight unique station IDs");
  return picks;
}
export function score(history, sites, y, picks) {
  const actual = values(history, sites, y),
    sum = (ids) => ids.reduce((a, i) => a + actual[i], 0);
  const minutes = sum(validate(picks)),
    possible = sum(top(actual)),
    total = actual.reduce((a, b) => a + b, 0);
  return {
    year: y,
    picks,
    minutes,
    total,
    possible,
    coverage: (100 * minutes) / total,
    score: (100 * minutes) / possible,
  };
}

// Expanding-window least squares on the two preceding comparable periods.
export function regression(history, sites, y) {
  const features = (t) => [
    values(history, sites, t - 1),
    values(history, sites, t - 2),
  ];
  const rows = [];
  for (let t = 2016; t < y; t++) {
    const [a, b] = features(t);
    values(history, sites, t).forEach((v, i) => rows.push([a[i], b[i], v]));
  }
  const means = [0, 1, 2].map(
    (j) => rows.reduce((s, r) => s + r[j], 0) / rows.length,
  );
  const cov = (i, j) =>
    rows.reduce((s, r) => s + (r[i] - means[i]) * (r[j] - means[j]), 0);
  const aa = cov(0, 0),
    ab = cov(0, 1),
    bb = cov(1, 1),
    ay = cov(0, 2),
    by = cov(1, 2);
  const det = aa * bb - ab * ab;
  const [a, b] = features(y);
  return top(
    a.map(
      (v, i) => ((bb * ay - ab * by) * v + (aa * by - ab * ay) * b[i]) / det,
    ),
  );
}
