/* The "How it works" page. Every number comes from the benchmark results in
   data.js, so re-running the benchmark updates the page. */
'use strict';

const HowItWorks = (() => {
  const { methods, optimum_km: bestKm, optimum_tour: bestTour, optimum_solves: rounds, start_town: startTown } = BENCHMARK;
  const km = (value) => `${Math.round(value).toLocaleString('en-ZA').replace(/[\u00a0\u202f,]/g, ' ')} km`;
  const AXIS = 40; // the gap chart runs from 0% to 40%

  /* A small outline map with one route drawn on it. */
  function miniMap(tour) {
    const view = World.makeView(300, 236, 17.2, 150, 118);
    const path = (points) => points.map(([lon, lat], k) => `${k ? 'L' : 'M'}${view.project(lon, lat).map((v) => v.toFixed(1)).join(' ')}`).join('');
    const stops = tour.map((id) => [TOWNS[id].lon, TOWNS[id].lat]);
    const dots = stops.map(([lon, lat]) => { const [x, y] = view.project(lon, lat); return `<rect x="${(x - 2).toFixed(1)}" y="${(y - 2).toFixed(1)}" width="4" height="4"/>`; }).join('');
    return `<svg viewBox="0 0 300 236" role="img" aria-label="Map of the route">
      <path d="${SHAPES.southAfrica.map((ring) => `${path(ring)}Z`).join('')}${SHAPES.lesotho.map((ring) => `${path(ring)}Z`).join('')}" fill="#7ea250" fill-rule="evenodd"/>
      <path d="${path(stops)}Z" fill="none" stroke="#2f1a14" stroke-width="5" stroke-linejoin="round"/>
      <path d="${path(stops)}Z" fill="none" stroke="#fff6e6" stroke-width="2" stroke-linejoin="round"/>
      <g fill="#d8433b" stroke="#2f1a14">${dots}</g></svg>`;
  }

  const strip = () => `<div class="strip" id="strip">
    ${Object.entries(methods).map(([name, m]) => `<div class="row"><div><b>${name}</b><small>${m.runs} runs</small></div>
      <div class="track" data-method="${name}">${m.gaps_pct.map((gap, k) => `<i data-run="${k}" data-gap="${gap}" style="left:${(100 * gap) / AXIS}%;top:${40 + World.hash(k, name.length, 8) * 34}px"></i>`).join('')}
      <div class="mean" style="left:${(100 * m.mean_gap_pct) / AXIS}%"><span>average ${m.mean_gap_pct.toFixed(1)}%</span></div></div></div>`).join('')}
    <div class="row foot"><span></span><div class="ticks">${[0, 10, 20, 30, 40].map((t) => `<span style="left:${(100 * t) / AXIS}%">${t}%</span>`).join('')}</div></div>
    <p class="axis">How much longer than the shortest possible route</p>
    <div class="tip" hidden></div></div>`;

  const table = () => `<div class="scroll"><table class="numbers"><thead><tr><th>Method</th><th>Average</th><th>Best</th><th>Worst</th><th>Perfect</th></tr></thead><tbody>
    ${Object.entries(methods).map(([name, m]) => `<tr><td>${name}</td><td>${m.mean_gap_pct.toFixed(1)}%</td><td>${m.best_gap_pct.toFixed(1)}%</td><td>${m.worst_gap_pct.toFixed(1)}%</td><td>${Math.round((100 * m.found_optimum) / m.runs)}%</td></tr>`).join('')}
    </tbody></table></div>`;

  function page() {
    const dist = Solver.distanceMatrix(TOWNS);
    const greedy = Solver.nearestNeighbour(dist, TOWNS.findIndex((t) => t.name === startTown));
    const swapped = Solver.twoOpt(greedy, dist).tour;
    const length = (tour) => km(Solver.tourLength(tour, dist));
    const annealing = methods['Simulated annealing'];
    const [low, high] = annealing.mean_gap_95ci;
    return `
    <section class="panel">
      <h2>The shortest trip round 50 towns is ${km(bestKm)}</h2>
      <p class="lead">Start in ${startTown}, visit 50 South African towns once each and get home again. There are about 3 × 10<sup>62</sup> different routes, far too many to check. So this project tries three quick methods and measures each one against the proven shortest route.</p>
      ${strip()}
    </section>

    <section class="panel">
      <h3>The three methods</h3>
      <div class="methods">
        <div><h3><canvas data-pic="toolNearest"></canvas>Nearest town</h3>
          <p>Always go to the closest town you haven't visited. It takes one pass, but it leaves awkward towns behind and pays for them at the end.</p>
          <figure>${miniMap(greedy)}<figcaption>From ${startTown}: ${length(greedy)}</figcaption></figure></div>
        <div><h3><canvas data-pic="toolTwoOpt"></canvas>2-opt</h3>
          <p>Cut two legs, reverse the piece between them and join it up. Make the swap that saves the most, and repeat until no swap saves anything. Then it's stuck, even if a better route exists.</p>
          <figure>${miniMap(swapped)}<figcaption>Starting from that route: ${length(swapped)}</figcaption></figure></div>
        <div><h3><canvas data-pic="toolAnneal"></canvas>Simulated annealing</h3>
          <p>Try random swaps. One that makes the trip <em>c</em> km longer is still accepted with probability e<sup>−c/T</sup>. The temperature T starts high and falls, so early mistakes can lead out of a dead end.</p>
          <figure>${miniMap(bestTour)}<figcaption>Its best runs: ${km(bestKm)}</figcaption></figure></div>
      </div>
    </section>

    <div class="pair">
      <section class="panel">
        <h3>How we know the best route</h3>
        <p>Python solves it exactly as an integer programme. Each of the 1&nbsp;225 possible legs is a yes-or-no choice, and every town must have two legs.</p>
        <p>The first answer comes back as several separate loops. So the program bans those loops and solves again. After ${rounds} solves the answer was a single loop, and no shorter one can exist.</p>
        <p>That's what turns "this looks good" into "this is ${annealing.mean_gap_pct.toFixed(1)}% off".</p>
      </section>
      <section class="panel">
        <h3>How the runs were counted</h3>
        <ul>
          <li>Nearest town and 2-opt ran from all 50 starting towns, so those averages have no sampling error.</li>
          <li>Annealing is random, so it ran with 100 different seeds. The 95% bootstrap interval for its average is ${low.toFixed(1)}% to ${high.toFixed(1)}%.</li>
          <li>The cooling schedule was tuned on other seeds, but on this same map. It may do worse on a new map.</li>
        </ul>
      </section>
    </div>

    <section class="panel">
      <h3>What this has to do with quant work</h3>
      <div class="scroll"><table><thead><tr><th>On this map</th><th>In a portfolio</th></tr></thead><tbody>
        <tr><td>Choose the order of 50 towns</td><td>Choose which few assets to hold out of hundreds</td></tr>
        <tr><td>Make the distance as small as possible</td><td>Make the risk as small as possible for a given return</td></tr>
        <tr><td>Too many routes to check</td><td>Too many combinations to check, once you limit how many assets you may hold</td></tr>
        <tr><td>Simulated annealing, compared with a proven best route</td><td>Simulated annealing is one of three methods <a href="https://ideas.repec.org/a/eee/ejores/v213y2011i3p538-550.html">Woodside-Oriakhi, Lucas and Beasley (2011)</a> tested on portfolios drawn from up to 1&nbsp;318 assets</td></tr>
      </tbody></table></div>
      <p>A delivery route isn't a portfolio, and this project doesn't model markets. What carries over is the way of working: write the problem as one number to make smaller, search it with a method that can escape dead ends, and check the result against an exact answer.</p>
    </section>

    <div class="pair">
      <section class="panel">
        <h3>What it leaves out</h3>
        <ul>
          <li>Distances are straight lines over the earth's surface, not roads.</li>
          <li>Stops take no time, and "speed needed" assumes ten hours for the whole trip.</li>
          <li>Cottages are nudged a few pixels apart so they don't overlap. The distances use the real coordinates.</li>
          <li>With 14 to 49 towns the game compares you with the best route it can find, not a proven one, and says so.</li>
        </ul>
      </section>
      <section class="panel">
        <h3>The numbers behind the chart</h3>
        ${table()}
        <p class="credits">"Perfect" is the share of runs that found the shortest possible route.</p>
        ${SITE.code ? `<p><a href="${SITE.code}">See the code on GitHub</a></p>` : ''}
        <p class="credits">Built by Eshaan Prag. Town coordinates from <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0). Coastline, borders and rivers from <a href="https://www.naturalearthdata.com">Natural Earth</a>. All pixel art drawn for this project.</p>
      </section>
    </div>`;
  }

  /* Point at the chart to read the closest run. */
  function connectStrip(root) {
    const strip = root.querySelector('#strip'), tip = strip.querySelector('.tip');
    let near = null;
    const clear = () => { near?.classList.remove('near'); near = null; tip.hidden = true; };
    strip.addEventListener('pointermove', (event) => {
      const track = event.target.closest('.track');
      if (!track) { clear(); return; }
      let gap = 26, found = null;
      for (const dot of track.querySelectorAll('i')) {
        const box = dot.getBoundingClientRect();
        const d = Math.hypot(event.clientX - box.left - 4, event.clientY - box.top - 4);
        if (d < gap) { gap = d; found = dot; }
      }
      if (found === near) return;
      clear();
      if (!found) return;
      near = found;
      near.classList.add('near');
      const run = Number(near.dataset.run), over = Number(near.dataset.gap).toFixed(1);
      tip.textContent = `${track.dataset.method === 'Simulated annealing' ? `Seed ${1000 + run}` : `From ${TOWNS[run].name}`}: ${over}%`;
      tip.hidden = false;
      const box = near.getBoundingClientRect(), frame = strip.getBoundingClientRect();
      tip.style.left = `${Math.max(tip.offsetWidth / 2, Math.min(box.left - frame.left + 4, frame.width - tip.offsetWidth / 2))}px`;
      tip.style.top = `${box.top - frame.top}px`;
    });
    strip.addEventListener('pointerleave', clear);
  }

  return {
    render(root) {
      if (root.childElementCount) return;
      root.innerHTML = page();
      root.querySelectorAll('canvas[data-pic]').forEach((canvas) => {
        canvas.width = canvas.height = 16;
        canvas.getContext('2d').drawImage(World.sprite(SPRITES[canvas.dataset.pic]), 0, 0);
      });
      connectStrip(root);
    },
  };
})();
