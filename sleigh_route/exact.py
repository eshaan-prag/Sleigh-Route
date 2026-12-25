"""Find the shortest possible route and prove that nothing shorter exists.

This is the Dantzig-Fulkerson-Johnson formulation, solved as an integer
programme. Each leg between two towns is a yes/no variable, and every town must
have exactly two legs. That alone allows several separate loops, so whenever
the solver returns more than one loop we add a rule banning each of them and
solve again. The first answer that is a single loop is the optimum.
"""

import itertools

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import csr_array


def _loops(chosen_legs, n):
    """Split the chosen legs into separate loops of towns."""
    neighbours = {town: [] for town in range(n)}
    for a, b in chosen_legs:
        neighbours[a].append(b)
        neighbours[b].append(a)
    loops, unseen = [], set(range(n))
    while unseen:
        town = min(unseen)
        loop = []
        while town is not None:
            loop.append(town)
            unseen.discard(town)
            town = next((t for t in neighbours[town] if t in unseen), None)
        loops.append(loop)
    return loops


def shortest_tour(dist):
    """Return (tour, number of times the integer programme was solved)."""
    n = len(dist)
    legs = list(itertools.combinations(range(n), 2))
    cost = np.array([dist[a][b] for a, b in legs])

    # Every town has exactly two legs: one in, one out.
    two_legs = np.zeros((n, len(legs)))
    for k, (a, b) in enumerate(legs):
        two_legs[a, k] = two_legs[b, k] = 1
    rules, low, high = [*two_legs], [2] * n, [2] * n

    for rounds in itertools.count(1):
        result = milp(
            cost,
            integrality=np.ones(len(legs)),
            bounds=Bounds(0, 1),
            constraints=LinearConstraint(csr_array(np.array(rules)), low, high),
            options={"mip_rel_gap": 0},
        )
        if not result.success:
            raise RuntimeError(result.message)
        chosen = [leg for leg, x in zip(legs, result.x) if x > 0.5]
        loops = _loops(chosen, n)
        if len(loops) == 1:
            return loops[0], rounds
        for loop in loops:
            inside = set(loop)
            rules.append(
                np.array([float(a in inside and b in inside) for a, b in legs])
            )
            low.append(-np.inf)
            high.append(len(loop) - 1)
