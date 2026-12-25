/* The route-finding methods. The same ones are in the Python package, and the
   tests check that both give the same answers. A tour is a list of town
   numbers, and dist[a][b] is the distance in km between towns a and b. */
'use strict';

const Solver = (() => {
  const EARTH_RADIUS_KM = 6371;
  const radians = (degrees) => (degrees * Math.PI) / 180;

  /* Great-circle distance, because the earth is round. */
  function haversineKm(a, b) {
    const halfLat = radians(b.lat - a.lat) / 2;
    const halfLon = radians(b.lon - a.lon) / 2;
    const h = Math.sin(halfLat) ** 2 +
      Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(halfLon) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
  }

  const distanceMatrix = (towns) => towns.map((a) => towns.map((b) => haversineKm(a, b)));

  /* Length of the round trip, including the last leg home. */
  function tourLength(tour, dist) {
    let km = 0;
    for (let k = 0; k < tour.length; k++) km += dist[tour[k]][tour[(k + 1) % tour.length]];
    return km;
  }

  /* A random number generator that gives the same numbers for the same seed. */
  function randomFrom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Put a list in random order, leaving the first item (the start town) alone. */
  function shuffleRest(list, random) {
    const out = [...list];
    for (let k = out.length - 1; k > 1; k--) {
      const other = 1 + Math.floor(random() * k);
      [out[k], out[other]] = [out[other], out[k]];
    }
    return out;
  }

  /* Method 1: always go to the closest town not visited yet. */
  function nearestNeighbour(dist, start = 0) {
    const unvisited = new Set(dist.keys());
    unvisited.delete(start);
    const tour = [start];
    while (unvisited.size) {
      const here = tour[tour.length - 1];
      let closest = -1;
      for (const town of unvisited) {
        if (closest < 0 || dist[here][town] < dist[here][closest]) closest = town;
      }
      tour.push(closest);
      unvisited.delete(closest);
    }
    return tour;
  }

  /* How the length changes if tour[i..j] is flown backwards. Only the leg in
     and the leg out are different, so there is no need to add up the route. */
  function reversalChange(tour, dist, i, j) {
    const before = tour[i - 1], first = tour[i];
    const last = tour[j], after = tour[(j + 1) % tour.length];
    return dist[before][last] + dist[first][after] - dist[before][first] - dist[last][after];
  }

  function reverseSection(tour, i, j) {
    while (i < j) {
      const swap = tour[i];
      tour[i++] = tour[j];
      tour[j--] = swap;
    }
  }

  /* Method 2: make the single best reversal, again and again, until none helps.
     Returns the finished tour and every move, so the page can replay them. */
  function twoOpt(startTour, dist) {
    const tour = [...startTour];
    const moves = [];
    for (;;) {
      let best = { change: -1e-9 };
      for (let i = 1; i < tour.length - 1; i++) {
        for (let j = i + 1; j < tour.length; j++) {
          const change = reversalChange(tour, dist, i, j);
          if (change < best.change) best = { i, j, change };
        }
      }
      if (best.i === undefined) return { tour, moves };
      reverseSection(tour, best.i, best.j);
      moves.push(best);
    }
  }

  /* Method 3: random reversals. One that makes the route `change` km longer is
     still accepted with probability exp(-change / temperature). */
  function anneal(startTour, dist, options = {}) {
    const { seed = 1, steps = 400000, startTemp = 150, endTemp = 10, snapshots = 0 } = options;
    const random = randomFrom(seed);
    const tour = [...startTour];
    const n = tour.length;
    let km = tourLength(tour, dist);
    let best = [...tour], bestKm = km;
    let temp = startTemp;
    const cooling = (endTemp / startTemp) ** (1 / steps);
    const every = snapshots ? Math.floor(steps / snapshots) : Infinity;
    const history = [];

    for (let step = 0; step < steps; step++) {
      let i = 1 + Math.floor(random() * (n - 1));
      let j = 1 + Math.floor(random() * (n - 1));
      if (i > j) [i, j] = [j, i];
      if (i !== j) {
        const change = reversalChange(tour, dist, i, j);
        if (change < 0 || random() < Math.exp(-change / temp)) {
          reverseSection(tour, i, j);
          km += change;
          if (km < bestKm - 1e-9) { best = [...tour]; bestKm = km; }
        }
      }
      temp *= cooling;
      if (step % every === 0) history.push({ tour: [...tour], km, temp });
    }
    return { tour: best, km: tourLength(best, dist), history };
  }

  /* The exact answer for a small number of towns (Held-Karp dynamic programming).
     cost[set][last] is the shortest way to visit every town in `set` and stop at
     `last`. The work doubles with each extra town, so it is only for about 13. */
  function shortestTour(dist) {
    const n = dist.length, m = n - 1, sets = 1 << m;
    const cost = new Float64Array(sets * m).fill(Infinity);
    const from = new Int8Array(sets * m).fill(-1);
    for (let k = 0; k < m; k++) cost[(1 << k) * m + k] = dist[0][k + 1];
    for (let set = 1; set < sets; set++) {
      for (let last = 0; last < m; last++) {
        const soFar = cost[set * m + last];
        if (soFar === Infinity) continue;
        for (let next = 0; next < m; next++) {
          if (set & (1 << next)) continue;
          const slot = (set | (1 << next)) * m + next;
          const total = soFar + dist[last + 1][next + 1];
          if (total < cost[slot]) { cost[slot] = total; from[slot] = last; }
        }
      }
    }
    let set = sets - 1, last = 0;
    for (let k = 1; k < m; k++) {
      if (cost[set * m + k] + dist[k + 1][0] < cost[set * m + last] + dist[last + 1][0]) last = k;
    }
    const tour = [];
    while (last >= 0) {
      tour.push(last + 1);
      const previous = from[set * m + last];
      set &= ~(1 << last);
      last = previous;
    }
    return [0, ...tour.reverse()];
  }

  return {
    haversineKm, distanceMatrix, tourLength, randomFrom, shuffleRest, nearestNeighbour,
    reversalChange, reverseSection, twoOpt, anneal, shortestTour,
  };
})();

if (typeof module !== 'undefined') module.exports = Solver;
