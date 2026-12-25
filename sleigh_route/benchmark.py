"""Compare every method with the proven shortest route and save the results.

Run it from the project folder with:  python -m sleigh_route.benchmark
"""

import json
import random
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from .distances import distance_matrix, load_towns, tour_length
from .exact import shortest_tour
from .heuristics import nearest_neighbour, simulated_annealing, two_opt

RESULTS = Path(__file__).resolve().parent.parent / "results"

# The cooling schedule was tuned on seeds 0-59, so the benchmark uses new ones.
# Reporting the tuning seeds would make simulated annealing look better than it is.
SEEDS = range(1000, 1100)

TOWNS = load_towns()
DIST = distance_matrix(TOWNS)
START = [t["town"] for t in TOWNS].index("Kariega")  # where Santa starts and finishes


def anneal_with_seed(seed):
    return simulated_annealing(nearest_neighbour(DIST, START), DIST, seed)


def bootstrap_mean_interval(values, draws=10_000, seed=0):
    """95% confidence interval for the mean, by resampling the runs."""
    rng = random.Random(seed)
    means = sorted(sum(rng.choices(values, k=len(values))) / len(values) for _ in range(draws))
    return [means[int(0.025 * draws)], means[int(0.975 * draws)]]


def summarise(tours, best_km):
    lengths = [tour_length(t, DIST) for t in tours]
    gaps = [100 * (km / best_km - 1) for km in lengths]
    return {
        "runs": len(tours),
        "mean_gap_pct": round(sum(gaps) / len(gaps), 2),
        "best_gap_pct": round(max(min(gaps), 0), 2),
        "worst_gap_pct": round(max(gaps), 2),
        "found_optimum": sum(g < 1e-6 for g in gaps),
        "gaps_pct": [round(max(g, 0), 3) for g in gaps],
    }


def plot_gaps(methods, path):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, ax = plt.subplots(figsize=(9, 3.6), dpi=160)
    rng = random.Random(1)
    for row, (name, stats) in enumerate(methods.items()):
        jitter = [row + rng.uniform(-0.2, 0.2) for _ in stats["gaps_pct"]]
        ax.scatter(stats["gaps_pct"], jitter, s=26, color="#2a78d6", alpha=0.55, linewidths=0)
        mean = stats["mean_gap_pct"]
        ax.plot([mean, mean], [row - 0.34, row + 0.34], color="#0b0b0b", lw=2.2)
        ax.text(mean, row - 0.4, f"mean {mean:.1f}%", ha="center", va="bottom", fontsize=9)
    ax.set_yticks(range(len(methods)), [f"{k}\n({v['runs']} runs)" for k, v in methods.items()])
    ax.set_ylim(len(methods) - 0.45, -0.75)
    ax.set_xlim(-0.8, None)
    ax.xaxis.set_major_formatter(lambda x, _: f"{x:.0f}%")
    ax.set_xlabel("How much longer than the shortest possible route")
    ax.grid(axis="x", color="#e1e0d9", lw=0.8)
    ax.set_axisbelow(True)
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.tick_params(length=0)
    fig.tight_layout()
    fig.savefig(path)


def main():
    RESULTS.mkdir(exist_ok=True)

    started = time.perf_counter()
    best_tour, rounds = shortest_tour(DIST)
    exact_seconds = time.perf_counter() - started
    best_km = tour_length(best_tour, DIST)

    nearest = [nearest_neighbour(DIST, start) for start in range(len(TOWNS))]
    improved = [two_opt(tour, DIST) for tour in nearest]
    with ProcessPoolExecutor() as pool:
        annealed = list(pool.map(anneal_with_seed, SEEDS))

    methods = {
        "Nearest town": summarise(nearest, best_km),
        "2-opt": summarise(improved, best_km),
        "Simulated annealing": summarise(annealed, best_km),
    }
    interval = bootstrap_mean_interval(methods["Simulated annealing"]["gaps_pct"])
    methods["Simulated annealing"]["mean_gap_95ci"] = [round(x, 2) for x in interval]

    report = {
        "towns": len(TOWNS),
        "optimum_km": round(best_km, 3),
        "optimum_tour": best_tour,
        "optimum_solves": rounds,
        "start_town": TOWNS[START]["town"],
        "from_start_km": {
            "nearest_town": round(tour_length(nearest[START], DIST), 3),
            "two_opt": round(tour_length(improved[START], DIST), 3),
        },
        "methods": methods,
    }
    (RESULTS / "benchmark.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    plot_gaps(methods, RESULTS / "gap_to_best.png")

    print(f"Shortest possible route: {best_km:,.0f} km")
    print(f"Proven in {exact_seconds:.2f} s, solving the integer programme {rounds} times\n")
    print(f"{'Method':<22}{'Runs':>5}{'Mean gap':>10}{'Best':>8}{'Worst':>8}{'Perfect':>9}")
    for name, s in methods.items():
        print(
            f"{name:<22}{s['runs']:>5}{s['mean_gap_pct']:>9.1f}%{s['best_gap_pct']:>7.1f}%"
            f"{s['worst_gap_pct']:>7.1f}%{s['found_optimum']:>9}"
        )
    low, high = interval
    print(f"\nSimulated annealing mean gap, 95% interval: {low:.1f}% to {high:.1f}%")


if __name__ == "__main__":
    main()
