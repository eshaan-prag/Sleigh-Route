"""Three ways to find a short route. All are fast; none is guaranteed to be perfect."""

import math
import random


def nearest_neighbour(dist, start=0):
    """Always go to the closest town that has not been visited yet."""
    unvisited = set(range(len(dist))) - {start}
    tour = [start]
    while unvisited:
        here = tour[-1]
        closest = min(unvisited, key=lambda town: dist[here][town])
        tour.append(closest)
        unvisited.remove(closest)
    return tour


def reversal_change(tour, dist, i, j):
    """How much the route length changes if tour[i..j] is flown backwards.

    Only two legs change: the one going into the section and the one coming
    out of it. So the cost is four look-ups, not a sum over the whole route.
    """
    before, first = tour[i - 1], tour[i]
    last, after = tour[j], tour[(j + 1) % len(tour)]
    return (
        dist[before][last] + dist[first][after]
        - dist[before][first] - dist[last][after]
    )


def two_opt(tour, dist):
    """Keep making the single best reversal until no reversal helps.

    Reversing a section is the same as cutting two legs of the route and
    joining the loose ends the other way round, which removes crossings.
    """
    tour = list(tour)
    n = len(tour)
    while True:
        best_change, best_move = -1e-9, None
        for i in range(1, n - 1):
            for j in range(i + 1, n):
                change = reversal_change(tour, dist, i, j)
                if change < best_change:
                    best_change, best_move = change, (i, j)
        if best_move is None:
            return tour
        i, j = best_move
        tour[i : j + 1] = reversed(tour[i : j + 1])


def simulated_annealing(
    tour, dist, seed=0, steps=400_000, start_temp=150.0, end_temp=10.0
):
    """Try random reversals, and sometimes accept a worse route on purpose.

    A change that makes the route `c` km longer is accepted with probability
    exp(-c / temperature). Early on the temperature is high, so the search can
    climb out of a dead end. As it cools, it only accepts improvements.
    """
    rng = random.Random(seed)
    tour = list(tour)
    n = len(tour)
    length = sum(dist[tour[k - 1]][tour[k]] for k in range(n))
    best_tour, best_length = list(tour), length
    cooling = (end_temp / start_temp) ** (1 / steps)
    temp = start_temp

    for _ in range(steps):
        i, j = sorted(rng.sample(range(1, n), 2))
        change = reversal_change(tour, dist, i, j)
        if change < 0 or rng.random() < math.exp(-change / temp):
            tour[i : j + 1] = reversed(tour[i : j + 1])
            length += change
            if length < best_length - 1e-9:
                best_tour, best_length = list(tour), length
        temp *= cooling
    return best_tour
