"""Run from project root after extracting bundle into raw/."""

import csv, io, re, json, zipfile, datetime
from collections import Counter, defaultdict
from pathlib import Path
from statistics import mean
import pymupdf
from python_calamine import CalamineWorkbook

root = Path("raw")
gt = root / "gtfs-ridership"
dl = root / "delays"


def save(name, data):
    Path("public/data/" + name + ".json").write_text(
        json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    )


def key(name):
    return re.sub("[^A-Z0-9]", "", name.upper())


def read(f):
    return csv.DictReader(io.TextIOWrapper(feed.open(f + ".txt"), encoding="utf-8-sig"))


feed = zipfile.ZipFile(gt / "completegtfs.zip")
date = "20261215"
info = next(read("feed_info"))
assert info["feed_start_date"] <= date <= info["feed_end_date"]
services = {
    r["service_id"]
    for r in read("calendar")
    if r["start_date"] <= date <= r["end_date"] and r["tuesday"] == "1"
}
for r in read("calendar_dates"):
    if r["date"] == date:
        (services.add if r["exception_type"] == "1" else services.discard)(
            r["service_id"]
        )
lines = {
    r["route_id"]: dict(name=r["route_long_name"], trips=0, stations={})
    for r in read("routes")
    if r["route_type"] == "1" and r["route_id"] in ("1", "2", "4")
}
trips = {
    r["trip_id"]: r
    for r in read("trips")
    if r["route_id"] in lines and r["service_id"] in services
}
stops = {r["stop_id"]: r for r in read("stops")}
calls = defaultdict(list)
for row in csv.reader(io.TextIOWrapper(feed.open("stop_times.txt"))):
    if row[0] in trips:
        calls[row[0]].append((int(row[4]), row[3], row[2], row[6]))
assert calls.keys() == trips.keys()
shapes = defaultdict(list)
wanted = {t["shape_id"] for t in trips.values()}
for row in csv.reader(io.TextIOWrapper(feed.open("shapes.txt"))):
    if row[0] in wanted:
        shapes[row[0]].append((int(row[3]), float(row[2]), float(row[1])))
for n, line in lines.items():
    platforms = defaultdict(set)
    patterns = Counter()
    for tid, trip in trips.items():
        if trip["route_id"] != n:
            continue
        seq = sorted(calls[tid])
        line["trips"] += 1
        patterns[len(seq), trip["shape_id"]] += 1
        for i, (_, sid, time, pickup) in enumerate(seq):
            stop = stops[sid]
            name = (
                stops[stop["parent_station"]]["stop_name"]
                if stop["parent_station"]
                else stop["stop_name"].split(" Station")[0]
            )
            k = key(name)
            platforms[k].add(sid)
            s = line["stations"].setdefault(k, dict(name=name, times=[]))
            if i < len(seq) - 1 and pickup != "1":
                s["times"].append(time)
    length, shape = max(patterns, key=lambda p: (p[0], patterns[p]))
    # Stations in the order of the longest pattern, so a short-turn trip seen first
    # cannot scramble them. Lines 1 and 2 already come out in this order.
    full = next(tid for tid, t in trips.items() if t["route_id"] == n and t["shape_id"] == shape and len(calls[tid]) == length)
    order = []
    for _, sid, _, _ in sorted(calls[full]):
        stop = stops[sid]
        k = key(stops[stop["parent_station"]]["stop_name"] if stop["parent_station"] else stop["stop_name"].split(" Station")[0])
        if k not in order:
            order.append(k)
    assert sorted(order) == sorted(line["stations"]), (n, order)
    if list(line["stations"]) not in (order, order[::-1]):
        line["stations"] = {k: line["stations"][k] for k in order}
    line["shape"] = shape
    line["path"] = [pt[1:] for pt in sorted(shapes[shape])]
    for k, s in line["stations"].items():
        s["xy"] = [
            round(
                mean(float(stops[sid]["stop_" + axis]) for sid in sorted(platforms[k])),
                6,
            )
            for axis in ("lon", "lat")
        ]
        times = sorted(s.pop("times"))
        s.update(departures=len(times), first=times[0], last=times[-1])

# Two columns interleaved for 31 rows followed by the last seven Line 1 values.
pdf = pymupdf.open(gt / "Subway-Ridership-20242025.pdf")
words = [s.strip() for s in pdf[0].get_text().splitlines() if s.strip()]
start = words.index("LINE 1 YONGE-UNIVERSITY")
alias = {
    "DUNDAS": "TMU",
    "EGLINTONWEST": "CEDARVALE",
    "DOWNSVIEW": "SHEPPARDWEST",
    "BLOOR": "BLOORYONGE",
    "YONGE": "BLOORYONGE",
    "SHEPPARD": "SHEPPARDYONGE",
    "NORTHYORKCTR": "NORTHYORKCENTRE",
    "VMC": "VAUGHANMETROPOLITANCENTRE",
    "VAUGHANMC": "VAUGHANMETROPOLITANCENTRE",
    "YORKU": "YORKUNIVERSITY",
    "HWY407": "HIGHWAY407",
}
for n, line in lines.items():
    if n == "4":
        # Line 4 has its own block after the two-column table: line total, then
        # station and usage pairs.
        at = words.index("LINE 4 SHEPPARD")
        line["boardings"] = int(words[at + 1].replace(",", ""))
        for j in range(len(line["stations"])):
            k = key(words[at + 2 + 2 * j])
            line["stations"][alias.get(k, k)]["usage"] = int(words[at + 3 + 2 * j].replace(",", ""))
        assert all(s.get("usage") for s in line["stations"].values())
        continue
    line["boardings"] = int(words[start + 2 * int(n) - 1].replace(",", ""))
    for j in range(len(line["stations"])):
        idx = start + 4 + (4 * j + 2 * (int(n) - 1) if j < 31 else 124 + 2 * (j - 31))
        k = key(words[idx])
        s = line["stations"][alias.get(k, k)]
        s["usage"] = int(words[idx + 1].replace(",", ""))
    assert all(s["usage"] for s in line["stations"].values())
save("network", lines)


def sheets(path):
    book = CalamineWorkbook.from_path(str(path))
    for name in book.sheet_names:
        yield book.get_sheet_by_name(name).to_python()


def records():
    for f in sorted(dl.glob("*.xlsx")):
        if "codes" in f.name or "readme" in f.name:
            continue
        for sheet in sheets(f):
            for row in sheet[1:]:
                if row[0]:
                    yield row
    with next(dl.glob("*since*.csv")).open() as stream:
        for row in list(csv.reader(stream))[1:]:
            yield [datetime.date.fromisoformat(row[1]), *row[2:]]


known = {r["CODE"] for r in csv.DictReader((dl / "code-descriptions.csv").open())}
for r in next(sheets(next(dl.glob("*codes.xlsx"))))[1:]:
    known.update((r[1], r[5]))


def stats():
    return dict(count=0, minutes=0, zero=0, unknown=Counter())


def update(d, m, c):
    d["count"] += 1
    d["minutes"] += m
    d["zero"] += int(m == 0)
    if c not in known:
        d["unknown"][c] += 1


years = defaultdict(
    lambda: dict(
        excluded=Counter(),
        **{n: dict(**stats(), unlocated=0, stations=defaultdict(stats)) for n in lines}
    )
)
miss = Counter()
for total, r in enumerate(records(), 1):
    day, _, _, station, code, minutes, _, _, line = r[:9]
    if day.month > 10:
        continue
    y = years[day.year]
    n = {"YU": "1", "BD": "2", "SHP": "4"}.get(str(line).strip().upper())
    if not n:
        y["excluded"][str(line) or "(blank)"] += 1
        continue
    minutes = int(minutes)
    update(y[n], minutes, code)
    k = re.sub("STATIO[N]?$", "", key(str(station)))
    k = re.sub({"1": "YUS?$", "2": "BD$", "4": "SHP$"}[n], "", k)
    # Delay logs call Sheppard-Yonge "YONGE SHP" on Line 4; elsewhere YONGE means Bloor-Yonge.
    k = "SHEPPARDYONGE" if n == "4" and k == "YONGE" else alias.get(k, k)
    if k in lines[n]["stations"]:
        update(y[n]["stations"][k], minutes, code)
    else:
        y[n]["unlocated"] += 1
        miss[n, station] += 1
print(total, miss.most_common(25))
assert total == 273049
save("incidents", years)


# Check the transcribed financial and scenario references used in the panel.
def check_page(pattern, page, *values):
    with pymupdf.open(next(root.glob(pattern))) as doc:
        text = doc[page - 1].get_text()
        for value in values:
            assert value in text, (pattern, page, value)


check_page(
    "budgets/2026-April*",
    4,
    "2,516.7",
    "284.7",
    "2,678.2",
    "1,133.2",
    "25 Growth",
    "55",
)
check_page("budgets/2026-City*", 2, "3.028", "1.635", "16.657")
check_page("budgets/2026-2040*", 9, "53,993.8", "37,336.4")
check_page("budgets/2026-Q3*", 83, "54.015", "34.929", "47.418")
check_page(
    "ontario-line/Ontario-Line-PDBC*",
    90,
    "-15%",
    "-22%",
    "10,000 fewer trips",
    "14,000 fewer trips",
)
check_page("ontario-line/Ontario-Line-city*", 6, "2031")
assert any(
    row[3:6] == ["Ontario Line", "Under construction", "To Be Determined"]
    for row in csv.reader(next((root / "ontario-line").glob("*.csv")).open())
)
assert sorted(years) == list(range(2014, 2027))
for y in years.values():
    for n in lines:
        line = y[n]
        assert (
            line["count"]
            == sum(s["count"] for s in line["stations"].values()) + line["unlocated"]
        )
