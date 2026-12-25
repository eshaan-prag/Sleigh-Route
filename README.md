# Sleigh Route

Santa has one night to visit 50 South African towns, starting and finishing in Kariega. This project finds him a short route, shows how the search works, and measures how close each method gets to the proven shortest route.

![A tangled route is shortened by simulated annealing, then Santa flies it](docs/assets/demo.gif)

It has two parts:

- **A pixel-art web game** where you choose the towns, watch three algorithms improve the route step by step, send Santa round it, and try to beat the algorithms on a daily puzzle.
- **A Python package** with the same algorithms, an exact solver, a benchmark and tests.

## Results

The shortest possible round trip is **6 655 km**. That is proven, not estimated.

| Method | Runs | Average gap | Best | Worst | Found the shortest route |
|---|---:|---:|---:|---:|---:|
| Nearest town | 50 | 23.4% | 10.1% | 35.8% | 0% |
| 2-opt | 50 | 5.5% | 3.1% | 7.3% | 0% |
| Simulated annealing | 100 | 1.2% | 0.0% | 4.7% | 29% |

The gap is how much longer a route is than the shortest possible one.

![Gap to the shortest route for every run of each method](results/gap_to_best.png)

- Nearest town and 2-opt ran once from each of the 50 starting towns.
- Simulated annealing is random, so it ran with 100 seeds, each beginning with the nearest-town route from Kariega. The 95% bootstrap interval for its average gap is 0.9% to 1.5%.
- The annealing temperatures were tuned on seeds 0 to 59. The benchmark uses seeds 1000 to 1099.

## How it works

This is the travelling salesman problem. With 50 towns there are about 3 × 10⁶² possible round trips, so checking them all is impossible.

1. **Distances.** The haversine formula gives the distance between each pair of towns over the earth's surface.
2. **Nearest town.** Always go to the closest town not visited yet. This is fast, but it leaves awkward towns for the end.
3. **2-opt.** Cut two legs of the route, reverse the section between them and join it up again. Make the reversal that saves the most, and stop when none helps. Each check needs only four distance look-ups.
4. **Simulated annealing.** Try random reversals. One that makes the route `c` km longer is still accepted with probability `exp(-c / T)`. The temperature `T` falls over time, so the search can leave a dead end early on and settle later.
5. **Exact solver.** An integer programme picks 50 of the 1 225 possible legs so that every town has exactly two. If the answer comes back as several separate loops, those loops are banned and it is solved again. The first single loop is the shortest route. This took 3 solves and well under a second.

## Why it matters beyond Santa

Many quantitative finance problems have the same shape: a huge number of combinations and one number to make as small as possible. Choosing a small set of assets from a large market is one example. [Woodside-Oriakhi, Lucas and Beasley (2011)](https://ideas.repec.org/a/eee/ejores/v213y2011i3p538-550.html) compare simulated annealing with two other search methods on that problem, using up to 1 318 assets.

This project does not model markets. What carries over is the method: define the objective, search it in a way that can escape dead ends, and measure the result against an exact answer.

## Run it

**The game.** Open `docs/index.html` in a browser. There is nothing to install.

**The Python code.** You need Python 3.10 or newer.

```bash
pip install -r requirements.txt
python -m sleigh_route.benchmark     # prints the table above and saves results/
python -m pytest                     # Python tests
node --test tests/solver.test.mjs    # JavaScript tests, needs Node 20 or newer
```

After changing the towns or the benchmark, run `python tools/build_web_data.py` to update the game.

## What's in the folder

| Path | What it is |
|---|---|
| `sleigh_route/distances.py` | Loads the towns and works out the distances |
| `sleigh_route/heuristics.py` | Nearest town, 2-opt and simulated annealing |
| `sleigh_route/exact.py` | The exact solver |
| `sleigh_route/benchmark.py` | Runs every method and saves the results |
| `docs/js/solver.js` | The same methods in JavaScript, plus an exact solver for small puzzles |
| `docs/js/world.js` | Turns the real coastline into the pixel-art map |
| `docs/js/scene.js` | Draws the routes, cottages, sleigh and snow |
| `docs/js/app.js` | The game logic |
| `tests/` | Tests for both languages, including a check that they agree |

## Limits

- Distances are straight lines over the earth's surface, not roads.
- Stops take no time. The "speed needed" figure assumes ten hours for the whole trip.
- The annealing temperatures were tuned on this map, so the gap may be larger on a new one.
- With 14 to 49 towns the game compares routes with the best one it can find, which is not proven to be the shortest. It says so on screen.

## Credits

- Town coordinates: [GeoNames](https://www.geonames.org), CC BY 4.0
- Coastline, borders and rivers: [Natural Earth](https://www.naturalearthdata.com), public domain
- Fonts: [Jersey 15](https://fonts.google.com/specimen/Jersey+15) and [Nunito](https://fonts.google.com/specimen/Nunito), from Google Fonts
- All pixel art was made for this project

Released under the [MIT licence](LICENSE).
