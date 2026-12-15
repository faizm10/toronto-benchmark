export const url = {
  gt: "https://open.toronto.ca/dataset/merged-gtfs-ttc-routes-and-schedules/",
  ride: "https://cdn.ttc.ca/-/media/Project/TTC/DevProto/Documents/Home/Transparency-and-accountability/Subway-Ridership-20242025.pdf?rev=a6abbd4e64cf4a219784c11149638754",
  log: "https://open.toronto.ca/dataset/ttc-subway-delay-data/",
  fleet:
    "https://www.toronto.ca/legdocs/mmis/2026/ttc/bgrd/backgroundfile-287291.pdf#page=4",
  budget:
    "https://www.toronto.ca/wp-content/uploads/2026/03/95c0-2026-Public-Book-TTC-V1.pdf#page=2",
  needs:
    "https://www.toronto.ca/legdocs/mmis/2026/bu/bgrd/backgroundfile-261512.pdf#page=9",
  q3: "https://www.toronto.ca/legdocs/mmis/2027/ex/bgrd/backgroundfile-291040.pdf#page=83",
  ol: "https://assets.metrolinx.com/image/upload/v1663237577/Documents/Metrolinx/2020-12-08-Ontario-Line-PDBC-Public-Final.pdf#page=90",
  city: "https://www.toronto.ca/legdocs/mmis/2026/te/bgrd/backgroundfile-261289.pdf#page=6",
  builds:
    "https://data.ontario.ca/dataset/aefd72d3-f67c-44ed-b017-b74e7ecd9258/resource/35dc5416-2b86-4a79-b3e6-acbfe004c81a/download/ontbuilds-all-20260914.csv",
};
export const link = (id, label) =>
  `<a target="_blank" rel="noopener" href="${url[id]}">${label} ↗</a>`;
export function methods(year, data, setup) {
  const codes = (o) =>
    Object.entries(o)
      .map(([k, v]) => k.replace(/[<>&]/g, "") + " × " + v)
      .join(", ") || "None";
  return `
<p>Toronto · Source snapshot collected 15 December 2026. The map filter changes visible routes. The comparison always covers both lines. Only incident measures change with the year.</p>
<h3>Planned service & geography</h3>
<p>${link("gt", "TTC merged GTFS")} · completegtfs.zip, 1 Nov–19 Dec 2026 by feed_info. Applied Tuesday service and calendar exceptions for 15 Dec. The next feed starts 20 Dec. Route type 1, routes 1 and 2. Each scheduled trip ID counts once, including short turns. Station departures include both directions, excluding final stops and no-pickup calls. Times use Toronto service hours, so 25:00 means 1 am the next day. No actual headways, cancellations or loads are inferred.</p>
<p>Each route follows the most frequent full-length shape among longest trips, breaking ties by feed order. Points average distinct platform coordinates by line and parent station or stop name. At shared stations, the larger visible line value determines circle size, colour and position. Select it to see both records. Grey dots mean no incident match. Circle diameter follows the square root of the count plus a minimum size. Zoom or use the station list to separate close points. Historical incidents use this fixed geography. Extensions and closures change comparability.</p>
<h3>Typical weekday demand</h3>
<p>${link("ride", "TTC Subway Ridership 2024–25, p. 1")} · Sep 2024–Nov 2025. Line boardings and platform usage are different measures. Usage includes travel to and from platforms. Interchanges appear on each line. Never sum them as unique people. Dundas is TMU and Eglinton West is Cedarvale.</p>
<p>These totals cannot identify station pairs. Estimation would require station entries and exits by time, surveyed or anonymized trip chains, transfer paths and directional train loads to calibrate and validate estimates with uncertainty. No passenger flows are drawn.</p>
<h3>Historical incident logs</h3>
<p>${link("log", "City of Toronto · TTC subway delays")} · 1 Jan 2014–31 Oct 2026. Annual workbooks through 2024, then the since-2025 CSV. All years use 1 Jan–31 Oct, including leap days. Only trimmed, uppercased YU and BD enter the respective totals. Each row counts, including zero minutes and unknown causes. Rows may repeat disruptions or omit events. Min Delay sums service minutes, never passenger-minutes lost.</p>
<p>Station matches require a name on that line after stripping punctuation, station and line suffixes, with aliases including Bloor/Yonge, Downsview and Sheppard. Yards, conflicts and uncertain locations stay in line totals only. A missing station record means no match, including stations that had yet to open.</p>
<h3>Jan–Oct ${year} audit</h3>
${[1, 2].map((n) => `<p>Line ${n} · ${data[n].unlocated} rows without a station match. Codes absent from both the current CSV and historical workbook (rows) · ${codes(data[n].unknown)}.</p>`).join("")}
<details><summary>Excluded line values · ${Object.values(data.excluded).reduce((a, b) => a + b, 0)} rows</summary><p>${codes(data.excluded)}</p></details>
<h3>Funding & forecasts</h3>
<p>${link("fleet", "TTC April 2026, pp. 4, 13–14")} covers procurement, excluding extension trains. ${link("budget", "City 2026, p. 2")}, ${link("needs", "TTC 2026–40, p. 9")} and ${link("q3", "City Q3 2026, p. 83")} have different reporting periods and overlapping scopes. All amounts in CAD. Complete operating and maintenance costs by line are unavailable.</p>
<p>${link("ol", "Metrolinx Dec 2020, table 4-5")} models alternatives for 2041. ${link("city", "City Q4 2025, p. 6")} and ${link("builds", "Ontario Builds Sep 2026")} do not establish a revenue-service date. No verified Ontario Line geometry is included.</p>
<h3 id="setup">Mapbox setup</h3><p>${setup}. Set <code>MAPBOX_PUBLIC_TOKEN</code> in your hosting environment or local ignored <code>.env.local</code> and restart or rebuild. Use a dedicated public pk. token with minimal map read scopes restricted to your origins. Browser tokens are visible. Never use a secret. Without Mapbox, MapLibre uses OpenFreeMap. Leaflet with OpenStreetMap tiles provides a further fallback with the same local GTFS overlay.</p>
<p><a href="/data/network.json" download>Network JSON ↓</a> · <a href="/data/incidents.json" download>Incidents JSON ↓</a></p>`;
}
