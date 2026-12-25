/* The game: what is being planned, what is playing, and what the panels say. */
'use strict';

const $ = (id) => document.getElementById(id);
const ALL = TOWNS.map((_, id) => id);
const DIST = Solver.distanceMatrix(TOWNS);
const HOME = TOWNS.findIndex((t) => t.name === BENCHMARK.start_town); // Kariega
const NIGHT_HOURS = 10; // Santa works from 20:00 to 06:00
const METHODS = { nearest: 'Nearest town', twoOpt: '2-opt', anneal: 'Annealing' };
const WIDE = '(min-width: 1264px) and (min-height: 590px)'; // same as in style.css
const SPEEDS = [['1×', 1, 'normal'], ['3×', 3, 'fast'], ['½×', 0.5, 'slow']];

const game = {
  picked: new Set(ALL),   // towns on the route
  start: HOME,            // where the trip starts and finishes
  wantedStart: HOME,      // the start to go back to when that town is on the route again
  method: 'twoOpt',
  begin: 'nearest',       // or 'tangle'
  tangle: null,           // the random order waiting to be untangled
  speed: 0,
  santa: true,
  zoomed: false,
  route: [],              // the route on the map, as town numbers
  results: {},            // best distance found by each method
  annealRuns: 0,
  target: null,           // { km, tour, proven } the best route we know of
  run: null,              // an algorithm being replayed
  flight: null,           // the sleigh in the air
  puzzle: null,           // "beat the algorithm"
};

const kmText = (km) => `${Math.round(km).toLocaleString('en-ZA').replace(/[\u00a0\u202f,]/g, ' ')} km`;
const routeKm = (tour) => Solver.tourLength(tour, DIST);
const pathKm = (path) => path.slice(1).reduce((km, id, k) => km + DIST[path[k]][id], 0);
const longerBy = (km, target) => (100 * (km / target - 1)).toFixed(1);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()]; };
const remember = (key, value) => { try { localStorage.setItem(`sleigh-route-${key}`, value); } catch { /* storage is optional */ } };
const recall = (key) => { try { return localStorage.getItem(`sleigh-route-${key}`); } catch { return null; } };

/* The solvers number towns 0, 1, 2... within the current choice, with the start
   first. This gives them a small distance table and turns answers back. */
function problem(ids, start) {
  const order = [start, ...ids.filter((id) => id !== start)];
  return {
    dist: order.map((a) => order.map((b) => DIST[a][b])),
    toIds: (tour) => tour.map((k) => order[k]),
    fromIds: (ids) => ids.map((id) => order.indexOf(id)),
  };
}

/* The best route to compare against: proven where we can, best found where we cannot. */
function findTarget(ids, start) {
  if (ids.length === TOWNS.length) {
    const tour = BENCHMARK.optimum_tour, at = tour.indexOf(start);
    return { km: BENCHMARK.optimum_km, tour: [...tour.slice(at), ...tour.slice(0, at)], proven: true };
  }
  const { dist, toIds } = problem(ids, start);
  if (ids.length <= 13) {
    const tour = Solver.shortestTour(dist);
    return { km: Solver.tourLength(tour, dist), tour: toIds(tour), proven: true };
  }
  const greedy = Solver.nearestNeighbour(dist);
  const tries = [1, 2, 3, 4, 5, 6].map((seed) => Solver.anneal(greedy, dist, { seed, steps: 200000 }));
  const best = tries.reduce((a, b) => (b.km < a.km ? b : a));
  return { km: best.km, tour: toIds(best.tour), proven: false };
}

/* How many pairs of legs cross each other on the map. */
function countCrossings(tour) {
  const at = (id) => [TOWNS[id].lon, TOWNS[id].lat];
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const legs = tour.map((id, k) => [id, tour[(k + 1) % tour.length]]);
  let crossings = 0;
  legs.forEach(([a, b], k) => legs.slice(k + 1).forEach(([c, d]) => {
    if (a === c || a === d || b === c || b === d) return;
    const [p, q, r, s] = [a, b, c, d].map(at);
    if (side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q)) crossings++;
  }));
  return crossings;
}

// ---- Eshy the elf ---------------------------------------------------------------------
const elf = { words: '', shownLetters: 0, clock: 0 };
function say(text) {
  elf.words = text.replaceAll('2-opt', '2\u2060-\u2060opt'); // the joiners stop a line break at the hyphen
  elf.shownLetters = matchMedia('(prefers-reduced-motion: reduce)').matches ? text.length : 0;
  $('words-live').textContent = text;
}
function drawElf(time, dt) {
  const talking = elf.shownLetters < elf.words.length;
  if (talking) {
    elf.shownLetters = Math.min(elf.words.length, elf.shownLetters + dt * 95);
  }
  const visible = elf.words.slice(0, Math.floor(elf.shownLetters));
  if ($('words').firstChild?.data !== visible) {
    const rest = document.createElement('span'); // holds the space, so the panel does not jump
    rest.style.visibility = 'hidden';
    rest.textContent = elf.words.slice(visible.length);
    $('words').replaceChildren(visible, rest);
  }
  const rows = talking && Math.floor(time / 110) % 2 ? ELF_TALK : time % 4200 < 130 ? ELF_BLINK : ELF;
  const colours = game.santa ? {} : { g: '#3f7fb5', G: '#2a5684', l: '#7fb4dc' };
  const ctx = $('elf').getContext('2d');
  ctx.clearRect(0, 0, 40, 40);
  ctx.drawImage(World.sprite(rows, { colours }), 0, 0);
}

// ---- side panels ----------------------------------------------------------------------------
function drawSky(share) {
  const ctx = $('sky').getContext('2d'), w = 132, h = 30;
  const bands = game.santa ? ['#141b46', '#1c2758', '#27356c', '#3a4681', '#5a5691'] : ['#5fb2dc', '#79c3e2', '#96d2e6', '#b9e0e6', '#e3ecd6'];
  bands.forEach((colour, k) => { ctx.fillStyle = colour; ctx.fillRect(0, k * 6, w, 6); });
  if (game.santa) {
    ctx.fillStyle = '#fff6e6';
    for (let k = 0; k < 34; k++) ctx.fillRect(Math.floor(World.hash(k, 1, 3) * w), Math.floor(World.hash(k, 2, 3) * 20), 1, 1);
  }
  const x = Math.round(54 + share * (w - 64)), y = Math.round(20 - Math.sin(share * Math.PI) * 13);
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
    if (dx * dx + dy * dy > 27) continue;
    ctx.fillStyle = game.santa ? (dx + dy > 3 ? '#cfc6d8' : '#fff6e6') : (dx + dy > 3 ? '#f2b73f' : '#ffd75e');
    ctx.fillRect(x + dx, y + dy, 1, 1);
  }
  ctx.fillStyle = game.santa ? '#0f1536' : '#5f9a4c';
  for (let k = 0; k < w; k++) {
    const hill = Math.round(4 + Math.sin(k / 15) * 2.2 + Math.sin(k / 6.3 + 2) * 1.2);
    ctx.fillRect(k, h - hill, 1, hill);
  }
}

function showTrip({ share = 0, flown = 0, left, km, label = 'Flown' }) {
  const from = game.santa ? 20 : 8;
  const minutes = Math.round(share * NIGHT_HOURS * 60);
  const hour = (from + Math.floor(minutes / 60)) % 24;
  $('clock').textContent = `${String(hour).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  $('flown-label').textContent = label;
  $('flown').textContent = kmText(flown);
  $('left').textContent = left;
  $('chip').textContent = `${$('clock').textContent}   ${kmText(flown)}   ${left} left`;
  $('needed').textContent = km ? `${kmText(km / NIGHT_HOURS)}/h` : '–';
  drawSky(share);
}

function showLedger() {
  const rows = [];
  const { puzzle, results, target } = game;
  if (puzzle) {
    const done = puzzle.done;
    rows.push(['You', done ? puzzle.km : null, done ? `Score ${puzzle.score.toFixed(1)}%` : '']);
    rows.push(['Nearest town', done ? puzzle.nearest : null, '']);
    rows.push(['2-opt', done ? puzzle.twoOpt : null, '']);
    rows.push(['Shortest possible', done ? puzzle.best.km : null, '', 'target']);
  } else {
    for (const [key, name] of Object.entries(METHODS)) {
      const note = key === 'anneal' && game.annealRuns > 1 ? `Best of ${game.annealRuns} runs` : '';
      rows.push([name, results[key] ?? null, results[key] ? note : '']);
    }
    rows.push([target.proven ? 'Shortest possible' : 'Best found so far', target.km, target.proven ? '' : 'Not proven to be the shortest', 'target']);
  }
  const goal = puzzle ? puzzle.best.km : target.km;
  const waiting = puzzle ? 'Finish to see' : 'Not run yet';
  const longest = Math.max(...rows.map((r) => r[1] || 0), 1);
  $('ledger').replaceChildren(...rows.map(([name, km, note, kind]) => {
    const item = document.createElement('li');
    item.className = km === null ? 'idle' : kind || '';
    const over = km && kind !== 'target' ? Number(longerBy(km, goal)) : 0;
    const label = document.createElement('span'), value = document.createElement('b');
    label.textContent = name;
    value.textContent = km === null ? (name === 'You' ? 'Still drawing' : waiting) : kmText(km);
    item.append(label, value);
    if (km !== null) {
      const meter = document.createElement('span'), fill = document.createElement('i');
      meter.className = 'meter';
      fill.style.width = `${(100 * km) / longest}%`;
      meter.append(fill);
      item.append(meter);
    }
    const parts = [km && kind !== 'target' ? (over < 0.05 ? 'Matches the best route' : `${over.toFixed(1)}% longer than the best`) : '', note].filter(Boolean);
    if (parts.length) {
      const small = document.createElement('small');
      small.textContent = parts.join('. ');
      item.append(small);
    }
    return item;
  }));
}

/* The falling-distance chart. Steps, not curves, because the route changes in jumps. */
function showChart() {
  const { run, target } = game;
  $('progress').hidden = !run || !!game.puzzle;
  if (!run || game.puzzle) return;
  const svg = $('chart'), width = svg.clientWidth || 240, height = svg.clientHeight || 84;
  const series = run.series.slice(0, run.index + 1);
  const all = run.series;
  // A random tangle starts so high that it would squash the rest, so let it run off the top.
  const top = Math.max(...all.slice(run.method === 'anneal' ? Math.ceil(all.length * 0.03) : 0), target.km) * 1.02, low = run.method === 'nearest' ? 0 : Math.min(...all, target.km) * 0.97;
  const x = (k) => (k / Math.max(1, all.length - 1)) * (width - 2) + 1;
  const y = (km) => height - 3 - ((km - low) / (top - low)) * (height - 8);
  const line = series.map((km, k) => `${k ? `H${x(k).toFixed(1)}V` : `M${x(0)} `}${y(km).toFixed(1)}`).join('');
  const goal = y(target.km).toFixed(1);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.innerHTML = `<path d="M0 ${height - 1}H${width}" stroke="#a87b4d" stroke-width="2" shape-rendering="crispEdges"/>
    <path d="M0 ${goal}H${width}" stroke="#3f7f3b" stroke-width="2" stroke-dasharray="6 4" shape-rendering="crispEdges"/>
    <text x="0" y="${goal - 5}">${target.proven ? 'shortest possible' : 'best found'}</text>
    <path d="${line}" fill="none" stroke="#b5303a" stroke-width="2" shape-rendering="crispEdges"/>`;
  $('progress-title').textContent = { nearest: 'Distance so far', twoOpt: 'Distance after each swap', anneal: 'Distance as it cools' }[run.method];
  $('progress-now').textContent = kmText(series[series.length - 1]);
}

function refreshButtons() {
  const { run, flight, puzzle, route } = game;
  $('plan-tools').hidden = !!puzzle;
  $('puzzle-tools').hidden = !puzzle;
  $('chip').hidden = !flight && !puzzle;
  $('plan').hidden = !!puzzle;
  $('plan').inert = !!flight;
  $('play').textContent = run && !run.done ? (run.playing ? 'Pause' : 'Go on') : 'Play';
  $('play').disabled = $('step').disabled = !!flight;
  $('step').disabled = !!flight || !!(run && run.done);
  $('fly').textContent = flight ? 'Land' : 'Fly';
  $('fly').disabled = !flight && !!run && !run.done;
  document.querySelectorAll('[data-method]').forEach((slot) => {
    const on = slot.dataset.method === game.method;
    slot.setAttribute('aria-checked', on);
    slot.tabIndex = on ? 0 : -1;
    slot.disabled = !!flight;
  });
  if (puzzle) {
    $('undo').disabled = !!flight || puzzle.done || route.length < 2;
    $('clear').disabled = !!flight || route.length < 2;
    $('undo').hidden = puzzle.done;
    for (const id of ['show-best', 'puzzle-fly', 'copy']) $(id).hidden = !puzzle.done;
    $('puzzle-fly').textContent = flight ? 'Land' : 'Fly mine';
    $('show-best').setAttribute('aria-pressed', puzzle.showBest);
  }
}

/* Copy the route into the scene and the trip panel. Runs on every step of an algorithm. */
function refreshRoute() {
  const { puzzle, run, flight } = game;
  const s = Scene.shown;
  s.route = game.route;
  s.start = puzzle ? puzzle.start : game.start;
  s.towns = puzzle ? new Set(puzzle.ids) : game.picked;
  s.ghosts = puzzle ? new Set() : new Set(ALL.filter((id) => !game.picked.has(id)));
  s.closed = puzzle ? puzzle.done : !(run && run.frames[run.index].open);
  s.cut = run && !puzzle ? run.frames[run.index].cut || [] : [];
  s.cutColour = run?.frames[run.index].joined ? '#8be05f' : '#ffd75e';
  s.ghost = puzzle?.done && puzzle.showBest ? puzzle.best.tour : [];
  if (!flight) {
    s.flyer = null;
    s.lit = null;
    const stops = (puzzle ? puzzle.ids.length : game.picked.size) - 1;
    const km = s.closed ? routeKm(game.route) : 0;
    if (puzzle && !puzzle.done) showTrip({ flown: pathKm(game.route), left: stops - game.route.length + 1, km: 0, label: 'Your route' });
    else showTrip({ left: stops, km });
  }
  showChart();
}

/* Everything, for when something other than the route has changed. */
function refresh() {
  refreshRoute();
  showLedger();
  refreshButtons();
  placePins();
}

// ---- planning --------------------------------------------------------------------------------
/* The route that 2-opt and annealing begin with, for the current towns. */
function beginRoute() {
  const { dist, toIds } = problem([...game.picked], game.start);
  const greedy = Solver.nearestNeighbour(dist);
  if (game.begin === 'nearest') return toIds(greedy);
  game.tangle = game.tangle || toIds(Solver.shuffleRest(greedy, Math.random));
  return game.tangle;
}

/* Start again with the nearest-town route after the towns or the start change. */
function replan(message) {
  const ids = [...game.picked];
  game.start = game.picked.has(game.wantedStart) ? game.wantedStart : ids[0];
  const { dist, toIds } = problem(ids, game.start);
  game.run = game.flight = game.tangle = null;
  game.route = toIds(Solver.nearestNeighbour(dist));
  game.results = { nearest: routeKm(game.route) };
  game.annealRuns = 0;
  game.target = findTarget(ids, game.start);
  $('start').replaceChildren(...ids.map((id) => new Option(TOWNS[id].name, id, false, id === game.start)));
  const known = presets().find((p) => p.ids.length === ids.length && p.ids.every((id) => game.picked.has(id)));
  $('preset').value = known ? known.value : 'custom';
  $('preset').querySelector('[value=custom]').hidden = !!known;
  $('preset').querySelector('[value=custom]').textContent = `My own ${ids.length}`;
  if (message) say(message);
  refresh();
}

const provinces = [...new Set(TOWNS.map((t) => t.province))].sort();
const presets = () => [
  { value: 'all', label: 'All 50 towns', ids: ALL },
  ...provinces.map((name) => ({ value: name, label: name, ids: ALL.filter((id) => TOWNS[id].province === name) }))
    .filter((p) => p.ids.length >= 4)
    .map((p) => ({ ...p, label: `${p.label} (${p.ids.length})` })),
];

function describeRoute() {
  const km = game.results.nearest, crossings = countCrossings(game.route);
  const tangled = crossings ? `, and it crosses itself ${['', 'once', 'twice'][crossings] || `${crossings} times`}` : '';
  return `This is the nearest-town route: ${kmText(km)}${tangled}.`;
}

function toggleTown(id) {
  const { name } = TOWNS[id];
  if (game.picked.has(id)) {
    if (game.picked.size <= 4) { say('Keep at least four towns, or there is nothing to plan.'); return; }
    game.picked.delete(id);
  } else game.picked.add(id);
  Sound.step(game.picked.has(id) ? 4 : 1);
  replan(`${name} is ${game.picked.has(id) ? 'back on' : 'off'} the route. ${describeAfter()}`);
}
const describeAfter = () => `That makes ${game.picked.size} towns. Press Play to plan it again.`;

// ---- running a method ----------------------------------------------------------------------------
function buildRun() {
  const ids = [...game.picked];
  const { dist, toIds, fromIds } = problem(ids, game.start);
  const greedy = Solver.nearestNeighbour(dist);
  const { method } = game;
  const begin = fromIds(beginRoute());
  let frames = [], stepMs = 0, km = 0, moves = 0;
  const beginKm = Solver.tourLength(begin, dist);

  if (method === 'nearest') {
    frames = greedy.map((_, k) => ({ route: toIds(greedy.slice(0, k + 1)), open: true, km: pathKm(toIds(greedy.slice(0, k + 1))) }));
    frames.push({ route: toIds(greedy), km: Solver.tourLength(greedy, dist) });
    stepMs = Math.min(320, 6000 / frames.length);
    km = frames[frames.length - 1].km;
  } else if (method === 'twoOpt') {
    const result = Solver.twoOpt(begin, dist);
    const tour = [...begin];
    let length = beginKm;
    frames = [{ route: toIds(tour), km: length }];
    for (const { i, j, change } of result.moves) {
      const n = tour.length;
      const before = [[tour[i - 1], tour[i]], [tour[j], tour[(j + 1) % n]]].map(toIds);
      frames.push({ route: toIds(tour), km: length, cut: before });
      Solver.reverseSection(tour, i, j);
      length += change;
      const after = [[tour[i - 1], tour[i]], [tour[j], tour[(j + 1) % n]]].map(toIds);
      frames.push({ route: toIds(tour), km: length, cut: after, joined: true });
    }
    frames.push({ route: toIds(tour), km: length });
    stepMs = Math.max(60, Math.min(430, 11000 / frames.length));
    km = length;
    moves = result.moves.length;
  } else {
    const result = Solver.anneal(begin, dist, { seed: Math.floor(Math.random() * 1e9), snapshots: 330 });
    frames = result.history.map((h) => ({ route: toIds(h.tour), km: h.km }));
    frames.push({ route: toIds(result.tour), km: result.km });
    stepMs = 26;
    km = result.km;
  }
  return { method, frames, series: frames.map((f) => f.km), index: 0, wait: 0, stepMs, playing: true, done: false, beginKm, km, moves };
}

function showFrame() {
  const { run } = game;
  game.route = run.frames[run.index].route;
  if (run.index < run.frames.length - 1) { refreshRoute(); return; }
  if (!run.done) finishRun();
  refresh();
}

function finishRun() {
  const { run, results } = game;
  run.done = true;
  run.playing = false;
  game.tangle = null; // the next run gets a fresh one
  if (run.method === 'anneal') game.annealRuns++;
  results[run.method] = Math.min(run.km, results[run.method] ?? Infinity);
  if (run.km < game.target.km - 0.01 && !game.target.proven) game.target = { km: run.km, tour: game.route, proven: false };
  Sound.finish();
  const over = Number(longerBy(run.km, game.target.km));
  const goal = game.target.proven ? 'the shortest possible' : 'the best route found so far';
  const gap = over < 0.05 ? (game.target.proven ? "That's the shortest route there is" : "That's the best route found so far") : `That's ${over.toFixed(1)}% longer than ${goal}`;
  const flyer = game.santa ? 'Santa' : 'the plane';
  say({
    nearest: `${kmText(run.km)}. ${gap}. It was quick, but look at the long flights it left for the end. Try 2-opt next.`,
    twoOpt: `${plural(run.moves, 'swap')} took it from ${kmText(run.beginKm)} to ${kmText(run.km)}. ${gap}. ${over < 0.05 ? `Press Fly to send ${flyer} round it.` : 'No single swap helps now, so 2-opt is stuck. Annealing can get past that.'}`,
    anneal: `Cooled down at ${kmText(run.km)}. ${gap}. ${over < 0.05 ? `Press Fly to send ${flyer} round it.` : 'It uses random moves, so run it again and you may get a better one.'}`,
  }[run.method]);
}

const LESSONS = {
  nearest: "Nearest town: always go to the closest town you haven't visited. It's quick, but it skips a few places and has to double back for them.",
  twoOpt: "2-opt: cut two legs, turn the piece between them round and join it up again. Keep the change if it's shorter. Stop when no swap helps.",
  anneal: 'Annealing: try random swaps, and while it is hot, accept some that make the trip longer. That gets it out of dead ends. Then let it cool.',
};

function chooseMethod(method) {
  if (game.flight) return;
  game.method = method;
  if (game.run && (game.run.method !== method || game.run.done)) game.run = null;
  say(LESSONS[method]);
  refresh();
}

function play() {
  if (game.flight) return;
  if (!game.run || game.run.done || game.run.method !== game.method) {
    game.run = buildRun();
    say(LESSONS[game.method]);
  } else game.run.playing = !game.run.playing;
  showFrame();
  refreshButtons();
}

function step() {
  if (game.flight) return;
  if (!game.run || game.run.method !== game.method) game.run = buildRun();
  game.run.playing = false;
  if (game.run.index < game.run.frames.length - 1) game.run.index += game.method === 'anneal' ? Math.min(6, game.run.frames.length - 1 - game.run.index) : 1;
  showFrame();
  refreshButtons();
}

function advanceRun(dt) {
  const { run } = game;
  if (!run || !run.playing) return;
  run.wait += dt * 1000 * SPEEDS[game.speed][1];
  let moved = false;
  while (run.wait >= run.stepMs && run.index < run.frames.length - 1) {
    run.wait -= run.stepMs;
    run.index++;
    moved = true;
  }
  if (!moved) return;
  if (run.method !== 'anneal' && (run.method === 'nearest' || run.frames[run.index].joined)) Sound.step(run.index);
  if (run.method === 'anneal' && run.index % 12 === 0) Sound.step(Math.floor(run.index / 12));
  showFrame();
}

// ---- flying ------------------------------------------------------------------------------------------
function fly() {
  if (game.flight) { land(false); return; }
  if (game.run && !game.run.done) return;
  const { route } = game;
  if (game.run) game.run.index = game.run.frames.length - 1;
  const km = routeKm(route);
  game.flight = { leg: 0, legKm: 0, flown: 0, km, seconds: Math.max(9, Math.min(34, route.length * 0.68)), awake: new Set([route[0]]) };
  say(game.santa
    ? `Lights out, everyone's asleep. ${plural(route.length - 1, 'stop')} to make before 06:00.`
    : `Loaded up. ${plural(route.length - 1, 'stop')} to make before 18:00.`);
  refresh();
}

function advanceFlight(dt) {
  const { flight, route } = game;
  if (!flight) return;
  let todo = (flight.km / flight.seconds) * dt * SPEEDS[game.speed][1];
  while (todo > 0 && game.flight) {
    const from = route[flight.leg], to = route[(flight.leg + 1) % route.length];
    const left = DIST[from][to] - flight.legKm;
    const part = Math.min(todo, left);
    flight.legKm += part;
    flight.flown += part;
    todo -= part;
    if (part < left) break;
    flight.leg++;
    flight.legKm = 0;
    if (flight.leg === route.length) { land(true); return; }
    Scene.deliver(to, Scene.middle(to), () => flight.awake.add(to));
    Sound.gift(flight.leg);
  }
  const from = route[flight.leg], to = route[(flight.leg + 1) % route.length];
  const share = DIST[from][to] ? flight.legKm / DIST[from][to] : 0;
  const [ax, ay] = Scene.middle(from), [bx, by] = Scene.middle(to);
  Scene.shown.flyer = { x: ax + (bx - ax) * share, y: ay + (by - ay) * share, left: bx < ax, leg: flight.leg };
  Scene.shown.lit = flight.awake;
  showTrip({ share: flight.flown / flight.km, flown: flight.flown, left: route.length - 1 - flight.leg, km: flight.km });
}

function land(finished) {
  const { flight, route } = game;
  game.flight = null;
  refresh();
  if (!finished) { say('Landed early. Press Fly to start the trip again.'); return; }
  showTrip({ share: 1, flown: flight.km, left: 0, km: flight.km });
  Scene.burst(...Scene.middle(route[0]), 24, ['#ffd75e', '#fff6e6', '#d8433b']);
  Sound.finish();
  const over = game.puzzle ? 0 : Number(longerBy(flight.km, game.target.km));
  const saved = (flight.km - (game.puzzle ? flight.km : game.target.km)) / NIGHT_HOURS;
  say(`Home at ${game.santa ? '06:00' : '18:00'}. ${kmText(flight.km)} in ten hours means averaging ${kmText(flight.km / NIGHT_HOURS)}/h.${over >= 0.05 ? ` On the best route it would be ${kmText(saved)}/h slower.` : ''}`);
}

// ---- beat the algorithm --------------------------------------------------------------------------------
const PUZZLE_SIZE = 12, FAR_APART_KM = 135;

function startPuzzle(daily) {
  const [year, month, day] = today();
  const seed = daily ? year * 10000 + month * 100 + day : Math.floor(Math.random() * 1e9);
  const random = Solver.randomFrom(seed);
  const ids = [];
  for (const id of Solver.shuffleRest([-1, ...ALL], random).slice(1)) {
    if (ids.length < PUZZLE_SIZE && ids.every((other) => DIST[id][other] > FAR_APART_KM)) ids.push(id);
  }
  const start = ids[0];
  const { dist } = problem(ids, start);
  const greedy = Solver.nearestNeighbour(dist);
  game.run = game.flight = null;
  game.puzzle = {
    ids, start, daily, done: false, showBest: false,
    nearest: Solver.tourLength(greedy, dist),
    twoOpt: Solver.tourLength(Solver.twoOpt(greedy, dist).tour, dist),
    best: findTarget(ids, start),
  };
  game.route = [start];
  $('stage').scrollIntoView({ block: 'nearest' });
  say(`${daily ? "Today's puzzle, the same for everyone" : 'A new puzzle'}: ${PUZZLE_SIZE} towns. Start at ${TOWNS[start].name} and choose the towns in the order you'd visit them. I'll join up the last leg home.`);
  refresh();
}

function visit(id) {
  const { puzzle, route } = game;
  if (puzzle.done || game.flight) return;
  if (route.includes(id)) {
    if (id === route[route.length - 1] && route.length > 1) undo();
    else say(`You've already been to ${TOWNS[id].name}. Undo goes back one town.`);
    return;
  }
  game.route = [...route, id];
  Sound.step(route.length);
  if (game.route.length === puzzle.ids.length) finishPuzzle();
  refresh();
}

function undo() {
  if (game.puzzle.done || game.route.length < 2) return;
  game.route = game.route.slice(0, -1);
  Sound.undo();
  refresh();
}

function finishPuzzle() {
  const { puzzle } = game;
  puzzle.done = true;
  puzzle.km = routeKm(game.route);
  puzzle.score = Math.min(100, (100 * puzzle.best.km) / puzzle.km);
  Scene.shown.pointer = null;
  const perfect = puzzle.km < puzzle.best.km + 0.01;
  const beaten = [puzzle.km < puzzle.nearest - 0.01 && 'nearest town', puzzle.km < puzzle.twoOpt - 0.01 && '2-opt'].filter(Boolean);
  let text = perfect
    ? `Perfect! ${kmText(puzzle.km)} is the shortest route there is.`
    : `${kmText(puzzle.km)}, which is ${longerBy(puzzle.km, puzzle.best.km)}% longer than the shortest possible.`;
  text += beaten.length ? ` You beat ${beaten.join(' and ')}.` : perfect ? '' : ' The algorithms win this one.';
  if (puzzle.daily) {
    const key = `best-${today().join('-')}`, before = Number(recall(key) || 0);
    if (puzzle.score > before) remember(key, puzzle.score);
    if (before > puzzle.score + 0.05) text += ` Your best today is ${before.toFixed(1)}%.`;
  }
  say(text);
  Sound.finish();
  Scene.burst(...Scene.middle(puzzle.start), perfect ? 36 : 14, ['#ffd75e', '#fff6e6', '#d8433b']);
}

async function copyScore() {
  const { puzzle } = game;
  const [year, month, day] = today();
  const when = puzzle.daily ? `today's puzzle (${day}/${month}/${year})` : 'a random puzzle';
  const text = `I scored ${puzzle.score.toFixed(1)}% on ${when} in Sleigh Route: ${kmText(puzzle.km)} round ${puzzle.ids.length} South African towns, and the shortest possible is ${kmText(puzzle.best.km)}.${SITE.live ? ` ${SITE.live}` : ''}`;
  try {
    await navigator.clipboard.writeText(text);
    say('Copied. Paste it wherever you like.');
  } catch {
    say(`I couldn't reach your clipboard, so here it is: ${text}`);
  }
}

function leavePuzzle() {
  game.puzzle = game.flight = null;
  Scene.shown.pointer = null;
  replan('Back to planning. Pick a method and press Play.');
}

// ---- the map: pointer, keyboard and signs ----------------------------------------------------------------
let signTimer = 0;
function showSign(id, note, canStart) {
  clearTimeout(signTimer);
  const sign = $('sign');
  $('sign-name').textContent = TOWNS[id].name;
  $('sign-note').textContent = note;
  $('sign-start').hidden = !canStart;
  $('sign-start').dataset.id = id;
  sign.hidden = false;
  const [x, y] = Scene.toCss(Scene.homeOf(id));
  const world = $('world'), stage = $('stage');
  const left = Math.max(stage.scrollLeft + 6, Math.min(x - sign.offsetWidth / 2, stage.scrollLeft + stage.clientWidth - sign.offsetWidth - 6, world.offsetWidth - sign.offsetWidth - 6));
  const above = y - 13 * Scene.pixel - sign.offsetHeight - 4;
  const roof = matchMedia(WIDE).matches ? 62 : 4; // stay clear of the header
  sign.style.left = `${left}px`;
  sign.style.top = `${above > stage.scrollTop + roof ? above : y + 8 * Scene.pixel}px`;
}
function hideSign(delay = 0) {
  clearTimeout(signTimer);
  signTimer = setTimeout(() => { $('sign').hidden = true; Scene.shown.hover = -1; }, delay);
}

function hoverNote(id) {
  const { puzzle, route } = game;
  if (game.flight) return TOWNS[id].province;
  if (puzzle) {
    const stop = route.indexOf(id);
    if (stop === 0) return 'The start';
    return stop > 0 ? `Stop ${stop}` : `${kmText(DIST[route[route.length - 1]][id])} from here`;
  }
  if (id === game.start) return `${TOWNS[id].province}. The start`;
  return `${TOWNS[id].province}. Click to ${game.picked.has(id) ? 'skip it' : 'add it'}`;
}

function touchTown(id) {
  if (game.flight) return;
  if (game.puzzle) {
    visit(id);
    showSign(id, hoverNote(id), false);
    return;
  }
  if (id === game.start) { showSign(id, 'The start. Choose another start to skip it', false); return; }
  toggleTown(id);
  const on = game.picked.has(id);
  showSign(id, on ? 'On the route' : 'Off the route', on);
}

function placePins() {
  const pins = $('pins');
  if (!pins.children.length) {
    pins.append(...ALL.map((id) => {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.dataset.id = id;
      pin.tabIndex = id ? -1 : 0;
      return pin;
    }));
  }
  const inPlay = game.puzzle ? new Set(game.puzzle.ids) : new Set(ALL);
  for (const pin of pins.children) {
    const id = Number(pin.dataset.id), [x, y] = Scene.toCss(Scene.homeOf(id));
    pin.style.left = `${x}px`;
    pin.style.top = `${y}px`;
    pin.hidden = !inPlay.has(id);
    pin.setAttribute('aria-label', TOWNS[id].name);
    pin.setAttribute('aria-pressed', game.puzzle ? game.route.includes(id) : game.picked.has(id));
  }
}

/* Arrow keys jump to the closest town in that direction. */
function movePin(event) {
  const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (!way || !event.target.dataset.id) return;
  event.preventDefault();
  const from = Scene.homeOf(Number(event.target.dataset.id));
  let best = null, bestCost = Infinity;
  for (const pin of $('pins').children) {
    if (pin.hidden || pin === event.target) continue;
    const to = Scene.homeOf(Number(pin.dataset.id));
    const dx = to[0] - from[0], dy = to[1] - from[1];
    const ahead = dx * way[0] + dy * way[1], aside = Math.abs(dx * way[1]) + Math.abs(dy * way[0]);
    if (ahead <= 0 || aside > ahead * 2) continue;
    if (ahead + aside * 1.5 < bestCost) { bestCost = ahead + aside * 1.5; best = pin; }
  }
  if (!best) return;
  event.target.tabIndex = -1;
  best.tabIndex = 0;
  best.focus();
}

function connectMap() {
  const stage = $('stage');
  let drag = null;
  const locate = (event) => {
    const box = $('world').getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  stage.addEventListener('pointermove', (event) => {
    if (event.target.closest('#sign')) { clearTimeout(signTimer); return; }
    if (event.pointerType !== 'mouse') return;
    if (drag) {
      stage.scrollLeft = drag.left - (event.clientX - drag.x);
      stage.scrollTop = drag.top - (event.clientY - drag.y);
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) drag.moved = true;
      return;
    }
    const [x, y] = locate(event);
    const id = Scene.townAt(x, y, 20);
    if (game.puzzle && !game.puzzle.done) Scene.shown.pointer = id >= 0 && !game.route.includes(id) ? Scene.middle(id) : [x / Scene.pixel, y / Scene.pixel];
    stage.style.cursor = id >= 0 && !game.flight ? 'pointer' : game.zoomed ? 'grab' : '';
    if (id >= 0 && id !== Scene.shown.hover) {
      Scene.shown.hover = id;
      showSign(id, hoverNote(id), false);
    } else if (id < 0 && !$('sign').hidden) hideSign(350);
  });
  stage.addEventListener('pointerleave', () => { Scene.shown.pointer = null; hideSign(350); });
  stage.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && game.zoomed) drag = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop, moved: false };
  });
  let dragged = false;
  addEventListener('pointerup', () => { dragged = !!drag?.moved; drag = null; });
  stage.addEventListener('click', (event) => {
    if (event.target.closest('#sign, #pins') || dragged) return;
    const id = Scene.townAt(...locate(event), 26);
    if (id < 0) { hideSign(); return; }
    Scene.shown.hover = id;
    touchTown(id);
  });
  $('pins').addEventListener('click', (event) => { if (event.target.dataset.id) touchTown(Number(event.target.dataset.id)); });
  $('pins').addEventListener('keydown', movePin);
  $('pins').addEventListener('focusin', (event) => {
    const id = Number(event.target.dataset.id);
    Scene.shown.hover = id;
    showSign(id, hoverNote(id).replace('Click', 'Press Enter'), false);
  });
  $('pins').addEventListener('focusout', () => hideSign());
  $('sign-start').addEventListener('click', () => {
    game.start = game.wantedStart = Number($('sign-start').dataset.id);
    hideSign();
    replan(`Starting and finishing in ${TOWNS[game.start].name}. Press Play to plan it.`);
  });
}

// ---- town list ----------------------------------------------------------------------------------------------
function openList() {
  $('list-body').replaceChildren(...provinces.map((province) => {
    const group = document.createElement('fieldset'), title = document.createElement('legend');
    title.textContent = province;
    group.append(title, ...ALL.filter((id) => TOWNS[id].province === province).map((id) => {
      const label = document.createElement('label'), box = document.createElement('input'), name = document.createElement('span');
      label.className = 'choice';
      box.type = 'checkbox';
      box.value = id;
      box.checked = game.picked.has(id);
      name.textContent = TOWNS[id].name;
      label.append(box, name);
      return label;
    }));
    return group;
  }));
  $('list-note').textContent = '';
  $('list').showModal();
}
function closeList() {
  const ids = [...$('list-body').querySelectorAll('input:checked')].map((box) => Number(box.value));
  if (ids.length < 4) { $('list-note').textContent = 'Choose at least four towns.'; return; }
  $('list').close();
  game.picked = new Set(ids);
  replan(describeAfter());
}

// ---- layout and page views --------------------------------------------------------------------------------------
function layout() {
  if ($('view-play').hidden) return;
  const wide = matchMedia(WIDE).matches;
  const box = (id) => $(id).getBoundingClientRect();
  const insets = wide
    ? { left: Math.max(box('plan').right, document.querySelector('.talk').getBoundingClientRect().right) + 8, right: innerWidth - box('side').left + 8, top: 62, bottom: 112 }
    : { left: 8, right: 8, top: 10, bottom: 14 };
  Scene.layout({ night: game.santa, zoomed: game.zoomed, insets });
  placePins();
  hideSign();
}

function showView() {
  const how = location.hash === '#how';
  document.body.dataset.view = how ? 'how' : 'play';
  $('view-how').hidden = !how;
  $('view-play').hidden = how;
  for (const [id, on] of [['tab-play', !how], ['tab-how', how]]) {
    if (on) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current');
  }
  scrollTo(0, 0);
  if (how) HowItWorks.render($('view-how'));
  else layout();
}

function setSeason(santa) {
  game.santa = santa;
  if (santa) document.documentElement.dataset.season = 'santa'; else delete document.documentElement.dataset.season;
  $('santa').setAttribute('aria-checked', santa);
  layout();
  if (!game.flight) refresh();
}

// ---- wiring --------------------------------------------------------------------------------------------------------
function connect() {
  document.querySelectorAll('canvas[data-icon]').forEach((canvas) => {
    canvas.width = canvas.height = 16;
    canvas.getContext('2d').drawImage(World.sprite(SPRITES[canvas.dataset.icon]), 0, 0);
  });
  $('preset').append(...presets().map((p) => new Option(p.label, p.value)), new Option('A random 12', 'random'), new Option('My own', 'custom'));
  $('preset').addEventListener('change', () => {
    const value = $('preset').value;
    const chosen = value === 'random' ? Solver.shuffleRest([-1, ...ALL], Math.random).slice(1, 13).sort((a, b) => a - b) : presets().find((p) => p.value === value)?.ids;
    if (!chosen) return;
    game.picked = new Set(chosen);
    replan(`${chosen.length} towns. Press Play to plan the route.`);
  });
  $('start').addEventListener('change', () => { game.start = game.wantedStart = Number($('start').value); replan(`Starting and finishing in ${TOWNS[game.start].name}.`); });
  $('begin').addEventListener('change', (event) => {
    game.begin = event.target.value;
    game.run = null;
    if (game.method === 'nearest') game.method = 'twoOpt';
    say(game.begin === 'tangle' ? 'I shuffled the towns into a random order. Press Play and watch it come undone.' : 'Back to beginning with the nearest-town route.');
    game.tangle = null;
    game.route = beginRoute();
    refresh();
  });
  $('open-list').addEventListener('click', openList);
  $('list-done').addEventListener('click', closeList);
  $('list-all').addEventListener('click', () => $('list-body').querySelectorAll('input').forEach((box) => { box.checked = true; }));
  $('list-none').addEventListener('click', () => $('list-body').querySelectorAll('input').forEach((box) => { box.checked = false; }));

  document.querySelector('.slots').addEventListener('click', (event) => {
    const slot = event.target.closest('[data-method]');
    if (slot) chooseMethod(slot.dataset.method);
  });
  document.querySelector('.slots').addEventListener('keydown', (event) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const names = Object.keys(METHODS);
    chooseMethod(names[(names.indexOf(game.method) + by + 3) % 3]);
    document.querySelector(`[data-method=${game.method}]`).focus();
  });
  $('play').addEventListener('click', play);
  $('step').addEventListener('click', step);
  $('speed').addEventListener('click', () => {
    game.speed = (game.speed + 1) % SPEEDS.length;
    $('speed').textContent = SPEEDS[game.speed][0];
    $('speed').setAttribute('aria-label', `Speed: ${SPEEDS[game.speed][2]}`);
  });
  $('fly').addEventListener('click', fly);
  $('to-puzzle').addEventListener('click', () => startPuzzle(true));
  $('new-puzzle').addEventListener('click', () => startPuzzle(false));
  $('to-plan').addEventListener('click', leavePuzzle);
  $('undo').addEventListener('click', undo);
  $('clear').addEventListener('click', () => {
    Object.assign(game.puzzle, { done: false, showBest: false });
    game.route = [game.puzzle.start];
    say(`Back to ${TOWNS[game.puzzle.start].name}. Try another order.`);
    refresh();
  });
  $('show-best').addEventListener('click', () => { game.puzzle.showBest = !game.puzzle.showBest; refresh(); });
  $('puzzle-fly').addEventListener('click', fly);
  $('copy').addEventListener('click', copyScore);
  $('santa').addEventListener('click', () => {
    setSeason(!game.santa);
    remember('santa', game.santa ? 'on' : 'off');
    if (!game.flight) say(game.santa ? "Snow in the Karoo, in December. Don't ask. Santa's on duty." : 'Daytime rules: a courier plane, ten hours of light, and the same maths.');
  });
  $('sound').addEventListener('click', () => $('sound').setAttribute('aria-checked', Sound.toggle()));
  $('zoom').addEventListener('click', () => {
    const stage = $('stage');
    game.zoomed = !game.zoomed;
    $('zoom').textContent = game.zoomed ? 'Zoom out' : 'Zoom in';
    stage.classList.toggle('zoomed', game.zoomed);
    layout();
    const [x, y] = Scene.toCss(Scene.homeOf(game.puzzle ? game.route[game.route.length - 1] : 5));
    stage.scrollLeft = x - stage.clientWidth / 2;
    stage.scrollTop = y - stage.clientHeight / 2;
  });
  addEventListener('hashchange', showView);
  addEventListener('keydown', (event) => {
    if (event.target.closest('input, select, textarea, button, a, dialog') || event.ctrlKey || event.metaKey || event.altKey || document.body.dataset.view !== 'play') return;
    const methods = { 1: 'nearest', 2: 'twoOpt', 3: 'anneal' };
    if (event.key === ' ' && !game.puzzle) { event.preventDefault(); play(); }
    else if (event.key.toLowerCase() === 'f' && (!game.puzzle || game.puzzle.done)) fly();
    else if (methods[event.key] && !game.puzzle) chooseMethod(methods[event.key]);
    else if (game.puzzle && (event.key === 'Backspace' || event.key.toLowerCase() === 'z')) undo();
  });
  let resizing = 0;
  new ResizeObserver(() => { clearTimeout(resizing); resizing = setTimeout(() => { layout(); showChart(); }, 120); }).observe($('stage'));
}

let before = 0;
function tick(time) {
  const dt = Math.min(0.1, (time - before) / 1000 || 0);
  before = time;
  if (!$('view-play').hidden) {
    advanceRun(dt);
    advanceFlight(dt);
    Scene.draw(time, dt);
    Scene.follow();
    drawElf(time, dt);
  }
  requestAnimationFrame(tick);
}

Scene.setup({ stage: $('stage'), world: $('world'), ground: $('ground'), actors: $('actors'), labels: $('labels') });
game.santa = recall('santa') !== 'off';
if (game.santa) document.documentElement.dataset.season = 'santa'; else delete document.documentElement.dataset.season;
$('santa').setAttribute('aria-checked', game.santa);
connect();
connectMap();
Scene.layout({ night: game.santa, zoomed: false, insets: { left: 8, right: 8, top: 10, bottom: 14 } });
replan();
showView();
say(`I'm Eshy, and I plan the route. ${describeRoute()} Press Play and I'll untangle it with 2-opt.`);
requestAnimationFrame(tick);
