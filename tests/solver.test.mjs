// Run with:  node --test tests/solver.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const Solver = require('../docs/js/solver.js');
const { TOWNS, BENCHMARK } = require('../docs/js/data.js');

const dist = Solver.distanceMatrix(TOWNS);
const start = TOWNS.findIndex((t) => t.name === BENCHMARK.start_town);
const greedy = Solver.nearestNeighbour(dist, start);
const everyTown = [...dist.keys()];
const sorted = (tour) => [...tour].sort((a, b) => a - b);
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} should be ${b}`);

test('nearest town gives the same length as the Python version', () => {
  close(Solver.tourLength(greedy, dist), BENCHMARK.from_start_km.nearest_town);
});

test('2-opt gives the same length as the Python version', () => {
  close(Solver.tourLength(Solver.twoOpt(greedy, dist).tour, dist), BENCHMARK.from_start_km.two_opt);
});

test('the proven best route has the length the benchmark says', () => {
  assert.deepEqual(sorted(BENCHMARK.optimum_tour), everyTown);
  close(Solver.tourLength(BENCHMARK.optimum_tour, dist), BENCHMARK.optimum_km);
});

test('every method visits every town once and starts in the right place', () => {
  const annealed = Solver.anneal(greedy, dist, { steps: 20000, seed: 4 });
  for (const tour of [greedy, Solver.twoOpt(greedy, dist).tour, annealed.tour]) {
    assert.deepEqual(sorted(tour), everyTown);
    assert.equal(tour[0], start);
  }
  close(annealed.km, Solver.tourLength(annealed.tour, dist));
});

test('replaying the 2-opt moves gives the finished route', () => {
  const { tour, moves } = Solver.twoOpt(greedy, dist);
  const replay = [...greedy];
  let km = Solver.tourLength(replay, dist);
  for (const { i, j, change } of moves) {
    Solver.reverseSection(replay, i, j);
    km += change;
    close(km, Solver.tourLength(replay, dist));
  }
  assert.deepEqual(replay, tour);
});

test('the exact solver matches checking every route', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const towns = Solver.shuffleRest(TOWNS, Solver.randomFrom(seed)).slice(0, 7);
    const small = Solver.distanceMatrix(towns);
    let shortest = Infinity;
    const tryAll = (tour, left) => {
      if (!left.length) shortest = Math.min(shortest, Solver.tourLength(tour, small));
      left.forEach((town, k) => tryAll([...tour, town], left.filter((_, at) => at !== k)));
    };
    tryAll([0], [1, 2, 3, 4, 5, 6]);
    close(Solver.tourLength(Solver.shortestTour(small), small), shortest);
  }
});
