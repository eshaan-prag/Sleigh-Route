import itertools
import random

import pytest

from sleigh_route.distances import distance_matrix, haversine_km, load_towns, tour_length
from sleigh_route.exact import shortest_tour
from sleigh_route.heuristics import (
    nearest_neighbour,
    reversal_change,
    simulated_annealing,
    two_opt,
)

TOWNS = load_towns()
DIST = distance_matrix(TOWNS)
NAMES = [t["town"] for t in TOWNS]


def test_there_are_fifty_different_towns():
    assert len(set(NAMES)) == 50


def test_haversine_on_known_distances():
    # A quarter of the way round the equator is a quarter of the circumference.
    assert haversine_km(0, 0, 0, 90) == pytest.approx(10007.5, abs=0.1)
    assert haversine_km(-33.9, 18.4, -33.9, 18.4) == 0
    cape_town, johannesburg = NAMES.index("Cape Town"), NAMES.index("Johannesburg")
    assert DIST[cape_town][johannesburg] == pytest.approx(1262, abs=1)


def test_distances_are_symmetric():
    assert all(DIST[a][b] == pytest.approx(DIST[b][a]) for a in range(50) for b in range(50))


@pytest.mark.parametrize("start", [0, 7, 49])
def test_every_method_visits_every_town_once(start):
    greedy = nearest_neighbour(DIST, start)
    for tour in (greedy, two_opt(greedy, DIST), simulated_annealing(greedy, DIST, steps=5000)):
        assert sorted(tour) == list(range(50))
        assert tour[0] == start


def test_reversal_change_matches_measuring_the_whole_route():
    rng = random.Random(3)
    tour = nearest_neighbour(DIST)
    for _ in range(200):
        i, j = sorted(rng.sample(range(1, 50), 2))
        flipped = tour[:i] + tour[i : j + 1][::-1] + tour[j + 1 :]
        real = tour_length(flipped, DIST) - tour_length(tour, DIST)
        assert reversal_change(tour, DIST, i, j) == pytest.approx(real, abs=1e-6)


def test_two_opt_only_improves_and_stops_when_nothing_helps():
    greedy = nearest_neighbour(DIST)
    better = two_opt(greedy, DIST)
    assert tour_length(better, DIST) < tour_length(greedy, DIST)
    assert two_opt(better, DIST) == better


def test_simulated_annealing_is_repeatable_with_a_seed():
    greedy = nearest_neighbour(DIST)
    runs = [simulated_annealing(greedy, DIST, seed=5, steps=5000) for _ in range(2)]
    assert runs[0] == runs[1]


@pytest.mark.parametrize("seed", range(5))
def test_exact_solver_matches_checking_every_route(seed):
    towns = random.Random(seed).sample(TOWNS, 8)
    dist = distance_matrix(towns)
    every_route = ((0, *rest) for rest in itertools.permutations(range(1, 8)))
    shortest = min(tour_length(route, dist) for route in every_route)
    tour, _ = shortest_tour(dist)
    assert sorted(tour) == list(range(8))
    assert tour_length(tour, dist) == pytest.approx(shortest)


def test_no_method_beats_the_proven_optimum():
    best = tour_length(shortest_tour(DIST)[0], DIST)
    for start in range(50):
        assert tour_length(two_opt(nearest_neighbour(DIST, start), DIST), DIST) >= best - 1e-6
