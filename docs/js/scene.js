/* Draws everything that moves: routes, cottages, the sleigh, snow and the sea.
   The game logic lives in app.js, which hands this file a description of what
   to show (`shown`) and calls draw() on every frame. */
'use strict';

const Scene = (() => {
  const ROOFS = [['#c0503f', '#8f3432'], ['#3f7fb5', '#2a5684'], ['#4f9a4a', '#357443'], ['#c79a4b', '#8f6a2c']];
  const LIT = '#ffd75e', ASLEEP = '#3d4a78', DAY_GLASS = '#8fc4dc';
  const COUNTRIES = [['Namibia', 18.2, -24.2], ['Botswana', 23.6, -23.2], ['Zimbabwe', 28.6, -21.4], ['Mozambique', 33.4, -22.9]];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let el, view, ctx, ground, pixel = 2, zoom = 1, night = true;
  let homes = [], flakes = [], sparks = [], drops = [];

  const shown = {
    route: [], closed: true,      // town numbers in order
    cut: [], cutColour: LIT,      // legs to pick out while 2-opt works
    ghost: [],                    // the best route, for comparison
    towns: new Set(), ghosts: new Set(), // on the route / taken off it
    start: 0, hover: -1,
    lit: null,                    // null = lights on; a Set = only these are awake
    flyer: null,                  // { x, y, left, flown } while someone is in the air
    pointer: null,                // [x, y] end of the line being drawn by hand
  };

  function setup(elements) {
    el = elements;
    ctx = el.actors.getContext('2d');
  }

  /* Fit South Africa into the part of the stage that the panels leave free. */
  function layout(options) {
    night = options.night;
    const { insets } = options;
    const width = el.stage.clientWidth, height = el.stage.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    const small = width < 600;
    zoom = options.zoomed ? (small ? 2.3 : 2) : 1;
    let chunky = height > 1250 && width > 1900 ? 3 : small ? 1 : 2; // screen pixels per art pixel
    if (small && options.zoomed) chunky = 1.5; // bigger cottages are easier to tap
    pixel = Math.max(1, Math.round(chunky * ratio)) / ratio; // whole screen pixels, so nothing blurs

    const roomX = (width - insets.left - insets.right) / pixel, roomY = (height - insets.top - insets.bottom) / pixel;
    const perDegree = Math.min(roomX / (16.9 * World.SQUASH), roomY / 13.1) * zoom;
    const w = Math.ceil((width * zoom) / pixel), h = Math.ceil((height * zoom) / pixel);
    const centreX = ((insets.left + (width - insets.left - insets.right) / 2) / pixel) * zoom;
    const centreY = ((insets.top + (height - insets.top - insets.bottom) / 2) / pixel) * zoom;
    view = World.makeView(w, h, perDegree, centreX, centreY);

    homes = World.spreadOut(TOWNS.map((t) => view.project(t.lon, t.lat)), 12, 10);
    ground = World.paint(view, { night, keepClear: homes });
    for (const canvas of [el.ground, el.actors]) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${w * pixel}px`;
      canvas.style.height = `${h * pixel}px`;
    }
    el.world.style.width = `${width * zoom}px`;
    el.world.style.height = `${height * zoom}px`;
    el.ground.getContext('2d').drawImage(ground.canvas, 0, 0);

    el.labels.replaceChildren(...COUNTRIES.flatMap(([name, lon, lat]) => {
      const [x, y] = view.project(lon, lat);
      const edge = zoom > 1 ? 40 : 50;
      if (x * pixel < insets.left * zoom + edge || x * pixel > w * pixel - insets.right * zoom - edge || y < 34 || y > h) return [];
      const label = document.createElement('span');
      label.textContent = name;
      label.style.left = `${x * pixel}px`;
      label.style.top = `${y * pixel}px`;
      return [label];
    }));

    flakes = Array.from({ length: Math.min(260, Math.round((w * h) / 2600)) }, (_, k) => ({
      x: World.hash(k, 1, 7) * w, y: World.hash(k, 2, 7) * h, fall: 9 + World.hash(k, 3, 7) * 16, size: World.hash(k, 4, 7) > 0.8 ? 2 : 1, sway: World.hash(k, 5, 7) * 7,
    }));
    sparks = [];
    drops = [];
  }

  const homeOf = (id) => homes[id];
  const toCss = ([x, y]) => [x * pixel, y * pixel];
  const middle = (id) => [homes[id][0], homes[id][1] - 3];

  /* The town closest to a point given in CSS pixels, if one is within reach. */
  function townAt(cssX, cssY, reach) {
    let best = -1, bestGap = reach;
    for (const id of [...shown.towns, ...shown.ghosts]) {
      const [x, y] = toCss(middle(id));
      const gap = Math.hypot(cssX - x, cssY - y);
      if (gap < bestGap) { best = id; bestGap = gap; }
    }
    return best;
  }

  // ---- drawing -------------------------------------------------------------------------
  function strokePixels(points, closed, paint) {
    const last = closed ? points.length : points.length - 1;
    let along = 0;
    for (let k = 0; k < last; k++) {
      const [ax, ay] = points[k], [bx, by] = points[(k + 1) % points.length];
      World.linePixels(ax, ay, bx, by, (x, y, step) => paint(x, y, along + step));
      along += Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    }
  }

  function drawRoute(points, closed, stripes) {
    ctx.fillStyle = '#1f1220';
    strokePixels(points, closed, (x, y) => ctx.fillRect(x - 1, y - 1, 4, 4));
    strokePixels(points, closed, (x, y, along) => {
      ctx.fillStyle = stripes[Math.floor(along / 4) % stripes.length];
      ctx.fillRect(x, y, 2, 2);
    });
  }

  function drawGlow(x, y) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255, 178, 74, 0.13)';
    for (const r of [15, 11, 7]) {
      for (let dy = -r; dy <= r; dy++) {
        const half = Math.round(Math.sqrt(r * r - dy * dy));
        ctx.fillRect(x - half, y + dy, half * 2, 1);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawHome(id, time) {
    const [x, y] = homes[id];
    const gabled = TOWNS[id].province === 'Western Cape';
    const rows = gabled ? SPRITES.gabled : SPRITES.cottage;
    const left = x - 6, top = y - 8;
    const off = shown.ghosts.has(id);
    const awake = !off && (!shown.lit || shown.lit.has(id));
    if (id === shown.hover) {
      const white = Object.fromEntries([...new Set(rows.join(''))].map((c) => [c, '#ffffff']));
      const outline = World.sprite(rows, { colours: white });
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.drawImage(outline, left + dx, top + dy);
    }
    const [roof, roofDark] = ROOFS[id % 4];
    const glass = awake ? (night ? LIT : DAY_GLASS) : night ? ASLEEP : '#5d7f92';
    const colours = off
      ? { 1: '#8d8c96', 2: '#6f6e79', q: '#8d8c96', Q: '#6f6e79', w: '#b9b8c0', v: '#9d9ca6', n: '#6f6e79', b: '#6f6e79', o: '#6f6e79' }
      : { 1: roof, 2: roofDark, o: glass };
    ctx.globalAlpha = off ? 0.62 : 1;
    ctx.drawImage(World.sprite(rows, { night, colours, glow: 'o' }), left, top);
    if (night) ctx.drawImage(World.sprite(gabled ? SPRITES.gableSnow : SPRITES.roofSnow, {}), left, top);
    ctx.globalAlpha = 1;

    if (awake && !gabled && !calm.matches) { // chimney smoke
      const puff = (time / 900 + id * 0.37) % 1;
      ctx.fillStyle = night ? 'rgba(220, 228, 245, 0.55)' : 'rgba(255, 255, 255, 0.7)';
      ctx.fillRect(left + 9 + Math.round(Math.sin(puff * 5 + id)), top - 1 - Math.round(puff * 6), puff > 0.5 ? 1 : 2, puff > 0.5 ? 1 : 2);
    }
    if (shown.lit?.has(id)) {
      const gift = night ? SPRITES.present : SPRITES.parcel;
      ctx.drawImage(World.sprite(gift, { colours: { K: PALETTE.y } }), left + 9, top + 11 - gift.length + 1);
    }
    if (id === shown.start) {
      ctx.drawImage(World.sprite(SPRITES.flag), x - 1, top - 8);
    }
  }

  function drawFlyer({ x, y, left }, time) {
    const beat = calm.matches ? 0 : time;
    const bob = Math.round(Math.sin(beat / 260) * 2);
    const stamp = (rows, dx, dy, width, options = {}) => {
      const at = left ? x + 24 - dx - width : x - 24 + dx;
      ctx.drawImage(World.sprite(rows, { ...options, flip: left }), Math.round(at), Math.round(y - 30 + dy + bob));
    };
    ctx.fillStyle = 'rgba(16, 12, 34, 0.35)';
    ctx.fillRect(Math.round(x) - 14, Math.round(y) + 1, 28, 2);
    ctx.fillRect(Math.round(x) - 10, Math.round(y), 20, 4);
    if (night) {
      const legs = Math.floor(beat / 130) % 2;
      stamp(legs ? SPRITES.deer1 : SPRITES.deer2, 34, 0, 14);
      stamp(legs ? SPRITES.deer2 : SPRITES.deer1, 21, 1, 14, { colours: { r: '#2b1a1e' } });
      ctx.fillStyle = '#7a2b2b';
      for (let dx = 18; dx < 42; dx++) ctx.fillRect(Math.round(left ? x + 23 - dx : x - 24 + dx), Math.round(y - 22 + bob), 1, 1);
      stamp(SPRITES.sleigh, 0, -2, 21);
    } else {
      stamp(SPRITES.plane, 10, 0, 24);
      stamp(Math.floor(beat / 60) % 2 ? SPRITES.prop1 : SPRITES.prop2, 34, 2, 1);
    }
  }

  /* A present falls from the sleigh, then the lights come on. */
  function deliver(id, from, onLanding) {
    drops.push({ id, from, age: 0, onLanding });
  }

  function burst(x, y, count, colours) {
    if (calm.matches) return;
    for (let k = 0; k < count; k++) {
      const angle = (k / count) * Math.PI * 2;
      sparks.push({ x, y, vx: Math.cos(angle) * (12 + (k % 3) * 9), vy: Math.sin(angle) * (12 + (k % 3) * 9) - 12, age: 0, life: 0.7, colour: colours[k % colours.length] });
    }
  }

  function drawSea(time) {
    if (calm.matches) return;
    const cycle = (time / 1000) % 16;
    const [wx, wy] = view.project(24.6, -34.75);
    if (cycle < 7 && ground.isSea(wx, wy) && wy < view.height - 4) {
      const rise = Math.min(1, cycle / 0.8, (7 - cycle) / 0.8);
      const rows = SPRITES.whale.slice(0, Math.max(1, Math.round(rise * SPRITES.whale.length)));
      ctx.drawImage(World.sprite(rows, { night }), Math.round(wx + cycle * 2), Math.round(wy - rows.length));
      if (cycle > 1.5 && cycle < 4) ctx.drawImage(World.sprite(SPRITES.spout, { night: false }), Math.round(wx + cycle * 2) + 3, Math.round(wy - 12));
    }
    const [bx, by] = view.project(31.9, -30.9);
    const sail = Math.sin(time / 14000) * 16;
    if (ground.isSea(bx + sail, by)) {
      const rows = SPRITES.boat;
      ctx.drawImage(World.sprite(rows, { night, flip: Math.cos(time / 14000) < 0 }), Math.round(bx + sail), Math.round(by + Math.sin(time / 700)) - 5);
    }
  }

  function draw(time, dt) {
    if (!view) return;
    ctx.clearRect(0, 0, view.width, view.height);
    drawSea(time);

    const stripes = night ? ['#e2403a', '#fff6e6'] : ['#ffd75e', '#d8433b'];
    if (shown.ghost.length) drawRoute(shown.ghost.map(middle), true, ['#ffd75e', '#ffd75e', '#8a6a1c']);
    if (shown.route.length) {
      const points = shown.route.map(middle);
      if (points.length > 1) drawRoute(points, shown.closed, stripes);
      if (shown.pointer) drawRoute([points[points.length - 1], shown.pointer], false, ['#fff6e6', '#8f86a3']);
      if (shown.flyer) drawRoute([...points.slice(0, shown.flyer.leg + 1), [shown.flyer.x, shown.flyer.y]], false, ['#ffd75e', '#ffb648']);
    }
    const pulse = Math.floor(time / 110) % 2;
    for (const [a, b] of shown.cut) drawRoute([middle(a), middle(b)], false, [pulse ? '#ffffff' : shown.cutColour, shown.cutColour]);

    const order = [...shown.towns, ...shown.ghosts].sort((a, b) => homes[a][1] - homes[b][1]);
    if (night) for (const id of order) if (!shown.ghosts.has(id) && (!shown.lit || shown.lit.has(id))) drawGlow(homes[id][0], homes[id][1]);
    for (const id of order) drawHome(id, time);

    drops = drops.filter((drop) => {
      drop.age += dt * 2.4;
      const t = Math.min(1, drop.age), [hx, hy] = homes[drop.id];
      const x = drop.from[0] + (hx - drop.from[0]) * t, y = drop.from[1] - 16 + (hy - drop.from[1] + 14) * t * t;
      ctx.drawImage(World.sprite(night ? SPRITES.present : SPRITES.parcel, { colours: { K: PALETTE.y } }), Math.round(x) - 2, Math.round(y));
      if (t < 1) return true;
      burst(hx, hy - 4, 9, ['#ffd75e', '#fff6e6', '#f08a70']);
      drop.onLanding();
      return false;
    });
    if (shown.flyer) {
      if (!calm.matches && Math.random() < dt * 40) {
        sparks.push({ x: shown.flyer.x + (shown.flyer.left ? 20 : -20), y: shown.flyer.y - 16 + Math.random() * 6, vx: 0, vy: 6, age: 0, life: 0.9, colour: Math.random() > 0.5 ? '#ffd75e' : '#fff6e6' });
      }
      drawFlyer(shown.flyer, time);
    }
    sparks = sparks.filter((spark) => {
      spark.age += dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vy += 26 * dt;
      ctx.fillStyle = spark.colour;
      const size = spark.age < spark.life / 2 ? 2 : 1;
      ctx.fillRect(Math.round(spark.x), Math.round(spark.y), size, size);
      return spark.age < spark.life;
    });

    if (night && !calm.matches) {
      ctx.fillStyle = 'rgba(240, 246, 255, 0.85)';
      for (const flake of flakes) {
        flake.y += flake.fall * dt;
        if (flake.y > view.height) flake.y = -2;
        ctx.fillRect(Math.round(flake.x + Math.sin(time / 1300 + flake.sway) * 5), Math.round(flake.y), flake.size, flake.size);
      }
    }
  }

  /* When zoomed in, keep the sleigh in the middle of the stage. */
  function follow() {
    if (zoom === 1 || !shown.flyer) return;
    const [x, y] = toCss([shown.flyer.x, shown.flyer.y]);
    el.stage.scrollLeft = x - el.stage.clientWidth / 2;
    el.stage.scrollTop = y - el.stage.clientHeight / 2;
  }

  return { setup, layout, draw, follow, townAt, homeOf, middle, toCss, deliver, burst, shown, get pixel() { return pixel; }, get view() { return view; } };
})();
