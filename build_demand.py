"""Build public/data/demand.json: 2021 Census residents on a 500 m grid.

Run from the project root. Downloads two City of Toronto Open Data files into the
git-ignored raw/census/ folder (or reuses them), checks their SHA-256, then spreads each
neighbourhood's 2021 Census population evenly over its land within the sandbox bounds.

    .venv/bin/python build_demand.py

Residents are where people live, not where they travel. Jobs, schools and shopping are not
included, so employment centres such as downtown look emptier than their trip demand.
"""

import hashlib, json, math, urllib.request
from pathlib import Path
from python_calamine import CalamineWorkbook

raw = Path("raw/census")
files = {
    "profile": (
        "nbhd_2021_census_profile_full_158model.xlsx",
        "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/6e19a90f-971c-46b3-852c-0c48c436d1fc/resource/19d4a806-7385-4889-acf2-256f1e079060/download/nbhd_2021_census_profile_full_158model.xlsx",
        "9a3c372907e9de09407d847398703146a9cfc0f5b2217446fd61ab8ab35345eb",
    ),
    "boundaries": (
        "neighbourhoods-4326.geojson",
        "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/fc443770-ef0a-4025-9c2c-2cb558bfab00/resource/0719053b-28b7-48ea-b863-068823a93aaa/download/neighbourhoods-4326.geojson",
        "b0cb58077f5b3a47e0e56a68913c6980cfaf39d37d7d020fd91b60650c480233",
    ),
}
# Same sandbox and distance scale as lib/engine/capital.js (80 km per degree of longitude,
# 111 km per degree of latitude near Toronto).
W, S, E, N = -79.64, 43.63, -79.16, 43.84
step = [0.5 / 80, 0.5 / 111]
cols, rows = math.ceil((E - W) / step[0]), math.ceil((N - S) / step[1])
sub = 6  # samples per cell side for area weighting


def fetch(name):
    file, url, digest = files[name]
    path = raw / file
    if not path.exists():
        raw.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(url, path)
    got = hashlib.sha256(path.read_bytes()).hexdigest()
    assert got == digest, f"{file}: SHA-256 {got} does not match the recorded source"
    return path


sheet = CalamineWorkbook.from_path(fetch("profile")).get_sheet_by_index(0).to_python()
label = {str(r[0]).strip(): r for r in sheet[:10]}
numbers = [int(float(x)) for x in label["Neighbourhood Number"][1:]]
population_row = next(r for r in sheet if str(r[0]).startswith("Total - Age groups of the population"))
population = dict(zip(numbers, (int(float(x)) for x in population_row[1:])))
assert len(population) == 158

shapes = {}
for f in json.loads(fetch("boundaries").read_text())["features"]:
    polys = f["geometry"]["coordinates"]
    shapes[int(f["properties"]["AREA_SHORT_CODE"])] = [
        (ring, min(p[0] for p in ring[0]), max(p[0] for p in ring[0]), min(p[1] for p in ring[0]), max(p[1] for p in ring[0]))
        for ring in ([poly[0]] + poly[1:] for poly in polys)
    ]
assert set(shapes) == set(population)


def inside(x, y, ring):
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def where(x, y):
    for n, parts in shapes.items():
        for rings, x0, x1, y0, y1 in parts:
            if x0 <= x <= x1 and y0 <= y <= y1 and inside(x, y, rings[0]) and not any(inside(x, y, h) for h in rings[1:]):
                return n
    return None


# Count samples per neighbourhood over the whole city (the sandbox clips a little of the
# south and east shore), then share each population by its samples inside each cell.
x0 = min(part[1] for parts in shapes.values() for part in parts)
y0 = min(part[3] for parts in shapes.values() for part in parts)
x1 = max(part[2] for parts in shapes.values() for part in parts)
y1 = max(part[4] for parts in shapes.values() for part in parts)
c0, r0 = math.floor((x0 - W) / step[0]), math.floor((y0 - S) / step[1])
c1, r1 = math.ceil((x1 - W) / step[0]), math.ceil((y1 - S) / step[1])
samples = {}
totals = {n: 0 for n in population}
for r in range(r0, r1):
    for c in range(c0, c1):
        for i in range(sub):
            for j in range(sub):
                n = where(W + (c + (i + 0.5) / sub) * step[0], S + (r + (j + 0.5) / sub) * step[1])
                if n is not None:
                    totals[n] += 1
                    if 0 <= r < rows and 0 <= c < cols:
                        samples[(r, c, n)] = samples.get((r, c, n), 0) + 1
assert all(totals.values()), "a neighbourhood received no samples"
grid = [0.0] * (rows * cols)
for (r, c, n), k in samples.items():
    grid[r * cols + c] += population[n] * k / totals[n]
residents = [round(v) for v in grid]

out = {
    "source": "Statistics Canada 2021 Census of Population via City of Toronto Neighbourhood Profiles (158-neighbourhood model, 25% sample totals) and Neighbourhoods boundaries",
    "urls": [files["profile"][1], files["boundaries"][1]],
    "sha256": {v[0]: v[2] for v in files.values()},
    "method": "Each neighbourhood's population spread evenly over its area; 500 m cells; residents only, no jobs",
    "origin": [W, S],
    "step": step,
    "cols": cols,
    "rows": rows,
    "total": sum(population.values()),
    "placed": sum(residents),
    "residents": residents,
}
Path("public/data/demand.json").write_text(json.dumps(out, separators=(",", ":")))
print(f"{cols}x{rows} cells, {sum(residents):,} of {out['total']:,} residents inside the sandbox")
