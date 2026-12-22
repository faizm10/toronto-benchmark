import { LINES, type History } from "@/lib/ttc";

export const url = {
  gt: "https://open.toronto.ca/dataset/merged-gtfs-ttc-routes-and-schedules/",
  ride: "https://cdn.ttc.ca/-/media/Project/TTC/DevProto/Documents/Home/Transparency-and-accountability/Subway-Ridership-20242025.pdf?rev=a6abbd4e64cf4a219784c11149638754",
  log: "https://open.toronto.ca/dataset/ttc-subway-delay-data/",
  fleet: "https://www.toronto.ca/legdocs/mmis/2026/ttc/bgrd/backgroundfile-287291.pdf#page=4",
  budget: "https://www.toronto.ca/wp-content/uploads/2026/03/95c0-2026-Public-Book-TTC-V1.pdf#page=2",
  needs: "https://www.toronto.ca/legdocs/mmis/2026/bu/bgrd/backgroundfile-261512.pdf#page=9",
  q3: "https://www.toronto.ca/legdocs/mmis/2027/ex/bgrd/backgroundfile-291040.pdf#page=83",
  ol: "https://assets.metrolinx.com/image/upload/v1663237577/Documents/Metrolinx/2020-12-08-Ontario-Line-PDBC-Public-Final.pdf#page=90",
  olProject: "https://www.metrolinx.com/en/projects-and-programs/ontario-line",
  city: "https://www.toronto.ca/legdocs/mmis/2026/te/bgrd/backgroundfile-261289.pdf#page=6",
  builds:
    "https://data.ontario.ca/dataset/aefd72d3-f67c-44ed-b017-b74e7ecd9258/resource/35dc5416-2b86-4a79-b3e6-acbfe004c81a/download/ontbuilds-all-20260914.csv",
  census: "https://open.toronto.ca/dataset/neighbourhood-profiles/",
  hoods: "https://open.toronto.ca/dataset/neighbourhoods/",
} as const;
export type SourceId = keyof typeof url;

export function Src({ id, children }: { id: SourceId; children: React.ReactNode }) {
  return (
    <a className="src" target="_blank" rel="noopener" href={url[id]}>
      {children} ↗
    </a>
  );
}
export function Cite({ id, title, date }: { id: SourceId; title: string; date: string }) {
  return (
    <small className="cite">
      <Src id={id}>{title}</Src> · {date}
    </small>
  );
}

const codes = (o: Record<string, number>) =>
  Object.entries(o)
    .map(([k, v]) => k.replace(/[<>&]/g, "") + " × " + v)
    .join(", ") || "None";

export function Methods({ year, data, setup }: { year: number; data: History[string]; setup: string }) {
  return (
    <div className="prose-ttc">
      <p>
        Toronto · We collected these sources on 15 December 2026. The map filter only changes which lines you see. The
        comparison always covers both lines. Only the incident numbers change when you pick a year.
      </p>
      <h3>Planned service & map</h3>
      <p>
        <Src id="gt">TTC merged GTFS</Src> · completegtfs.zip, valid 1 Nov–19 Dec 2026. GTFS is the TTC&apos;s published
        timetable. We used the Tuesday timetable for 15 Dec, with that day&apos;s changes. The next timetable starts 20
        Dec. We use subway Lines 1, 2 and 4 (engines before toronto-network-6 operate Lines 1 and 2 only). Every scheduled trip counts once, including trips that turn back early.
        Station departures count both directions, but not the last stop or stops where riders can&apos;t board. Times
        follow TTC service hours, so 25:00 means 1 am the next day. This is the plan, not what really ran: it does not
        show real gaps between trains, cancelled trips or how full trains were.
      </p>
      <p>
        Each line is drawn along its most common full-length route. Each station dot sits at the average position of its
        platforms. Where two lines share a station, the line with the bigger number sets the dot&apos;s size, colour and
        position. Click it to see both lines. A grey dot means no incident could be matched to that station. Bigger dots
        mean bigger counts (size grows with the square root). Zoom in or search for a station to pull apart dots that
        overlap. Past incidents are placed on today&apos;s map, so years before an extension or closure don&apos;t compare
        perfectly.
      </p>
      <h3>A normal weekday</h3>
      <p>
        <Src id="ride">TTC Subway Ridership 2024–25, p. 1</Src> · Sep 2024–Nov 2025. Line boardings (people getting on a
        line) and platform usage are two different counts. Platform usage includes people walking to and from the
        platforms. Transfer stations are counted once on each line, so never add them up as if they were different
        people. Dundas is now TMU and Eglinton West is now Cedarvale.
      </p>
      <p>
        These totals can&apos;t tell us where people travel from and to. Working that out would need entries and exits by
        time of day, trip surveys or anonymous trip records, transfer routes and how full each train is in each
        direction. So the map draws no passenger flows.
      </p>
      <h3>Past incident records</h3>
      <p>
        <Src id="log">City of Toronto · TTC subway delays</Src> · 1 Jan 2014–31 Oct 2026. Yearly spreadsheets up to 2024,
        then one file since 2025. Every year uses 1 Jan–31 Oct so years compare fairly. Only rows marked YU (Line 1) or
        BD (Line 2) count toward each line. Every row counts, even ones with zero minutes or no known cause. Some delays
        may be logged twice and some may be missing. Delay minutes are how long service was held up. They are not the
        time passengers lost.
      </p>
      <p>
        A record is matched to a station when its name matches a station on that line, after removing punctuation and
        words like &ldquo;station&rdquo; or the line name. Common other names, like Bloor/Yonge, Downsview and Sheppard,
        also match. Records at yards, or with a conflicting or unclear location, only count toward the line total. If
        a station has no record, nothing matched, which includes stations that had not opened yet.
      </p>
      <h3>Jan–Oct {year} check</h3>
      {LINES.map((n) => (
        <p key={n}>
          Line {n} · {data[n].unlocated} rows could not be matched to a station. Delay codes we could not look up (number
          of rows) · {codes(data[n].unknown)}.
        </p>
      ))}
      <details>
        <summary>
          Rows left out because the line code isn&apos;t YU, BD or SHP ·{" "}
          {Object.values(data.excluded).reduce((a, b) => a + b, 0)} rows
        </summary>
        <p>{codes(data.excluded)}</p>
      </details>
      <h3>Money & forecasts</h3>
      <p>
        <Src id="fleet">TTC April 2026, pp. 4, 13–14</Src> covers buying trains, not trains for new extensions.{" "}
        <Src id="budget">City 2026, p. 2</Src>, <Src id="needs">TTC 2026–40, p. 9</Src> and{" "}
        <Src id="q3">City Q3 2026, p. 83</Src> cover different time periods and partly overlap, so don&apos;t add them
        together. All amounts are in Canadian dollars. Full running and repair costs for each line are not published.
      </p>
      <h3>Ontario Line</h3>
      <p>
        <Src id="ol">Metrolinx Dec 2020, table 4-5</Src> forecasts options for 2041.{" "}
        <Src id="city">City Q4 2025, p. 6</Src> and <Src id="builds">Ontario Builds Sep 2026</Src> don&apos;t give an
        opening date. <Src id="olProject">Metrolinx</Src> describes a 15.6 km line with 15 stations from Exhibition to
        Line 5 at Don Mills. We placed the stations by hand at approximate spots and joined them with straight lines. It
        is not GTFS, not a verified alignment (the real route may differ) and not in service. The transfer stations use
        the real GTFS positions of Osgoode, Queen and Pape.
      </p>
      <h3>Where people live</h3>
      <p>
        <Src id="census">Neighbourhood Profiles, 2021 Census</Src> gives the population of each of Toronto&apos;s 158
        neighbourhoods, and <Src id="hoods">Neighbourhoods</Src> gives their boundaries. Engine 5 spreads each
        neighbourhood&apos;s residents evenly over its area on a 500 m grid and values new stops by the residents within 800
        m who have no station. These are residents, not riders: jobs and other destinations are not included, and the
        Census was taken in spring 2021.
      </p>
      <h3 id="setup">Mapbox setup</h3>
      <p>
        {setup}. Set <code>NEXT_PUBLIC_MAPBOX_TOKEN</code> (or the older <code>MAPBOX_PUBLIC_TOKEN</code>) in your
        hosting environment or local ignored <code>.env.local</code> and restart or rebuild. Use a dedicated public pk.
        token with minimal map read scopes restricted to your origins. Browser tokens are visible. Never use a secret.
        Without Mapbox, MapLibre uses OpenFreeMap. Leaflet with OpenStreetMap tiles provides a further fallback with the
        same local GTFS overlay.
      </p>
      <h3 id="google">Google 3D and Street View (optional)</h3>
      <p>
        With <code>NEXT_PUBLIC_GOOGLE_MAPS_KEY</code> set, the 3D view offers{" "}
        <a className="src" target="_blank" rel="noopener" href="https://developers.google.com/maps/documentation/tile/3d-tiles">
          Google Photorealistic 3D Tiles ↗
        </a>{" "}
        and Google&apos;s own Street View panorama at Union Station. Both are off until chosen, load straight from Google
        in the browser and are billed to that key&apos;s account. Google&apos;s imagery is shown with its attribution and is
        never downloaded, stored or used to build models. Restrict the key by HTTP referrer and to the Map Tiles API and
        Maps JavaScript API. Lines, stations and projects drawn over it are this simulator&apos;s own data.
      </p>
      <p>
        <a href="/data/network.json" download>
          Network JSON ↓
        </a>{" "}
        ·{" "}
        <a href="/data/incidents.json" download>
          Incidents JSON ↓
        </a>{" "}
        ·{" "}
        <a href="/data/demand.json" download>
          Census residents JSON ↓
        </a>
      </p>
    </div>
  );
}
