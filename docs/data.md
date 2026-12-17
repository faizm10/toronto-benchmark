# Data

What the official TTC, City and Metrolinx sources show, how to rebuild `public/data/` from them, and what each generated field means. Licences are in the README's [License and data](../README.md#license-and-data) section.

## Findings

| Measure | Line 1 · Yonge–University | Line 2 · Bloor–Danforth | Source and period |
|---|---:|---:|---|
| Typical weekday boardings | 643,211 | 437,107 | [TTC ridership p. 1](https://cdn.ttc.ca/-/media/Project/TTC/DevProto/Documents/Home/Transparency-and-accountability/Subway-Ridership-20242025.pdf?rev=a6abbd4e64cf4a219784c11149638754), Sep 2024–Nov 2025 |
| Scheduled trips | 715 | 763 | [Merged GTFS](https://open.toronto.ca/dataset/merged-gtfs-ttc-routes-and-schedules/), Tue 15 Dec 2026 |
| Logged incidents | 12,606 | 10,953 | [TTC delay CSV](https://open.toronto.ca/dataset/ttc-subway-delay-data/), Jan–Oct 2026 |
| Zero-minute rows | 8,252 | 7,454 | Same CSV, Jan–Oct 2026 |
| Service delay minutes | 30,259 | 28,411 | Same CSV, Jan–Oct 2026 |
| Train orders and options | 25 growth | 55 replacement | [April update pp. 4, 13–14](https://www.toronto.ca/legdocs/mmis/2026/ttc/bgrd/backgroundfile-287291.pdf), 30 Apr 2026 |

Line 1 had more weekday boardings in the survey period. Line 2 had more scheduled trips on the selected day. The periods differ, so dividing these numbers would misstate loads. Compared with Jan–Oct 2025, both lines logged more incidents in Jan–Oct 2026. Line 1 delay minutes fell by 2,899 and Line 2 rose by 6,068 under the same line filter ([TTC CSV](https://open.toronto.ca/dataset/ttc-subway-delay-data/)). Changes in reporting, exposure and operations could affect the comparison.

Line 1 growth lacked full funding at the April update. The budget sources ([2026 TTC budget](https://www.toronto.ca/wp-content/uploads/2026/03/95c0-2026-Public-Book-TTC-V1.pdf#page=2), [capital needs](https://www.toronto.ca/legdocs/mmis/2026/bu/bgrd/backgroundfile-261512.pdf#page=9), [Q3 report](https://www.toronto.ca/legdocs/mmis/2027/ex/bgrd/backgroundfile-291040.pdf#page=83)) identify approved cash flows, longer-term unfunded needs and later actuals and forecasts. No complete per-line operating or maintenance allocation was available.

At Bloor–Yonge the [Metrolinx business case, printed p. 77](https://assets.metrolinx.com/image/upload/v1663237577/Documents/Metrolinx/2020-12-08-Ontario-Line-PDBC-Public-Final.pdf#page=90) estimates either 15% or 22% less busiest-hour crowding in 2041 versus its future base case. These are separate designs. [Ontario Builds, 14 Sep 2026](https://data.ontario.ca/dataset/aefd72d3-f67c-44ed-b017-b74e7ecd9258/resource/35dc5416-2b86-4a79-b3e6-acbfe004c81a/download/ontbuilds-all-20260914.csv) gives no target completion date. Revenue service remains uncertain. The Ontario Line drawn in the app uses approximate hand-placed station positions, not a verified alignment (see [Ontario Line](guide.md#ontario-line)).

## Reproduce the data

The extracted originals are preserved in the git-ignored `raw/` folder, and the source archive is not published in this repository. The checked-in JSON in `public/data/` is enough to run the app and tests. To rebuild it, download the originals from the public URLs in [sources.tsx](../components/ttc/sources.tsx). `build.py` expects the archive layout, so a full rebuild currently needs the archive. Keep the original archive separate. For a fresh checkout, extract Toronto-TTC-Benchmark-Official-Sources.zip directly into `raw/` so `raw/INVENTORY.md` is at its root. Use Python 3.11+.

```sh
(cd raw && shasum -a 256 -c SHA256SUMS.txt)
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python build.py
```

[build.py](../build.py) targets this snapshot. It checks the 273,049 input rows, station joins, year coverage, incident reconciliation and key values on the cited PDF pages. Review layout and IDs before using later feeds or reports. The narrative and small budget and scenario tables in [data-panel.tsx](../components/ttc/data-panel.tsx) are manually transcribed. [sources.tsx](../components/ttc/sources.tsx) supplies the original public URLs and in-app methodology. No raw PDFs, workbooks or credentials are needed by the browser.

### Data dictionary

- [network.json](../public/data/network.json) is keyed by route ID: 1, 2 and 4 (Line 4 Sheppard, operated from engine 6). Stations follow the longest scheduled pattern; Line 4 boardings and station use come from its own block in the ridership table. `trips` counts scheduled trip IDs after calendar and exception filtering. Feed validity is 1 Nov–19 Dec 2026 despite later calendar dates. The second feed starts 20 Dec. `shape` is the most frequent shape among trips with the most calls, ties by feed order. `path` preserves ordered GTFS longitude and latitude pairs. Each station’s `xy` averages distinct stop coordinates by line and normalized parent name, falling back to platform name. `departures`, `first` and `last` use nonfinal pickup-eligible calls across directions in Toronto service time, including hours beyond 24.
- `boardings` counts typical weekday line boardings. Station `usage` is typical weekday travel both to and from platforms. The 69 records represent 66 distinct station names. At interchanges the larger visible line value sets the marker, with both values available separately. No station pairs or unique-customer totals can be recovered. Estimation would need surveys or anonymized trip chains reconciled to time-specific entries, exits, transfer counts and directional loads, with uncertainty checks.
- [demand.json](../public/data/demand.json) holds 2021 Census residents on a 500 m grid for engine 5. [build_demand.py](../build_demand.py) downloads the City of Toronto [Neighbourhood Profiles](https://open.toronto.ca/dataset/neighbourhood-profiles/) workbook (158-neighbourhood model; the "Total - Age groups of the population" row, 25% sample data) and the [Neighbourhoods](https://open.toronto.ca/dataset/neighbourhoods/) boundaries (EPSG:4326 GeoJSON) into the ignored `raw/census/` folder, checks their SHA-256 against the recorded values, and spreads each neighbourhood's population evenly over its area using 36 sample points per cell. `origin` is the south-west corner [longitude, latitude], `step` the cell size in degrees (500 m at 80 km per degree of longitude and 111 km per degree of latitude, as in [capital.js](../lib/engine/capital.js)), and `residents` is row-major from the south, `cols` per row. `total` is the city population (2,761,290) and `placed` the part inside the simulator's bounds (2,609,159); the rest lies in east Scarborough and on the south Etobicoke shore. Residents are where people live, not riders or jobs. Rebuild with `.venv/bin/python build_demand.py`; it needs only `python-calamine` and network access on the first run.
- [incidents.json](../public/data/incidents.json) uses year → line → normalized station key under `stations`. The original [2014–24 workbooks and 2025–26 CSV](https://open.toronto.ca/dataset/ttc-subway-delay-data/) cover 1 Jan 2014–31 Oct 2026. Every year uses Jan–Oct inclusive. `count` includes every trimmed uppercase YU, BD or SHP row (SHP is Line 4; its "YONGE SHP" records are Sheppard–Yonge), `zero` counts zero-minute rows and `minutes` sums Min Delay. `unknown` counts codes absent from both dictionaries. `excluded` counts all other line values, including ambiguous, blank and unrelated records. `unlocated` counts included rows lacking a confident station match. Missing keys indicate no matched rows. The script includes the complete alias list. There is no fuzzy match or redistribution.
- Incidents are historical log entries. They may repeat events or miss disruptions. Actual arrival, cancellation, occupancy and exposure data would be needed to quantify reliability or passenger time lost. Station openings, closures, renaming and pandemic conditions also affect comparisons.
