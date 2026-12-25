"""Write docs/js/data.js from the CSV, the map shapes and the benchmark results.

The website has no server, so everything it needs goes into one script file.
Run this after changing the towns or re-running the benchmark:

    python tools/build_web_data.py
"""

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    with open(ROOT / "data" / "sa_towns.csv", newline="", encoding="utf-8") as f:
        towns = [
            [r["town"], r["province"], float(r["latitude"]), float(r["longitude"])]
            for r in csv.DictReader(f)
        ]
    shapes = json.loads((ROOT / "data" / "map_shapes.json").read_text(encoding="utf-8"))
    report = json.loads((ROOT / "results" / "benchmark.json").read_text(encoding="utf-8"))

    def compact(value):
        return json.dumps(value, separators=(",", ":"), ensure_ascii=False)

    lines = [
        "/* Made by tools/build_web_data.py. Change the source files, not this one. */",
        "'use strict';",
        "const TOWNS = [",
        *(f"  {compact(t)}," for t in towns),
        "].map(([name, province, lat, lon]) => ({ name, province, lat, lon }));",
        f"const BENCHMARK = {compact(report)};",
        f"const SHAPES = {compact(shapes)};",
        "if (typeof module !== 'undefined') module.exports = { TOWNS, BENCHMARK };",
        "",
    ]
    (ROOT / "docs" / "js" / "data.js").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
