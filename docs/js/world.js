/* Paints the pixel-art map. It takes the real coastline, borders and rivers,
   turns them into a grid of land and sea, then colours each pixel by region. */
'use strict';

const World = (() => {
  const SQUASH = Math.cos((29 * Math.PI) / 180); // a degree of longitude is narrower than one of latitude
  const SEA = 0, HOME = 1, ABROAD = 2;

  // Rough vegetation regions: [longitude, latitude, name].
  const REGIONS = [
    [18.5, -33.2, 'fynbos'], [19.3, -34.1, 'fynbos'], [20.6, -34.2, 'fynbos'], [18.6, -32.2, 'fynbos'], [22.3, -33.9, 'fynbos'], [24.2, -33.9, 'fynbos'],
    [20.4, -32.6, 'karoo'], [22, -32.4, 'karoo'], [23.7, -32.2, 'karoo'], [22.6, -31, 'karoo'], [24.6, -31, 'karoo'], [20.6, -30.9, 'karoo'], [25.2, -32.9, 'karoo'],
    [18, -30.6, 'desert'], [17.6, -29.2, 'desert'], [19.4, -29.4, 'desert'],
    [21, -27, 'kalahari'], [20.3, -25.6, 'kalahari'], [22.7, -26.6, 'kalahari'], [22, -28.6, 'kalahari'], [23.4, -28, 'kalahari'],
    [25.6, -29.6, 'highveld'], [26.8, -28.4, 'highveld'], [28.6, -27.4, 'highveld'], [25.2, -27.4, 'highveld'], [29.7, -26.6, 'highveld'], [27.2, -30.3, 'highveld'], [27, -26.7, 'highveld'],
    [27, -24.9, 'bushveld'], [29, -24.4, 'bushveld'], [29.8, -22.9, 'bushveld'], [31.4, -24.2, 'bushveld'], [31.5, -25.6, 'bushveld'], [28.2, -23.4, 'bushveld'], [25.4, -25.8, 'bushveld'],
    [31.4, -28.4, 'coast'], [30.4, -29.8, 'coast'], [29.2, -31, 'coast'], [32.2, -27.3, 'coast'], [27.6, -32.6, 'coast'], [28.6, -31.8, 'coast'], [26.4, -33.4, 'coast'], [30, -28.4, 'coast'],
  ];

  // Light, middle and dark ground colour for each region.
  const GROUND = {
    fynbos: ['#8fb35a', '#7ea250', '#6b8e47'],
    karoo: ['#dcb679', '#cfa668', '#bd9259'],
    desert: ['#e8c084', '#dcae6e', '#c9985c'],
    kalahari: ['#e6a062', '#d98d50', '#c67a44'],
    highveld: ['#c3c765', '#b0b957', '#98a64c'],
    bushveld: ['#a3b857', '#8ea74c', '#799343'],
    coast: ['#77bb5b', '#64a94f', '#529545'],
    abroad: ['#aeac80', '#a5a377', '#9a996e'],
    lesotho: ['#a9ad8a', '#9a9e7d', '#888d70'],
  };
  const DEEP = ['#2f86b5', '#2b7caa'], SHELF = '#4aa5c4', SHALLOW = '#79c9d0', FOAM = '#e9f8f4';
  const SAND = ['#f3dfa6', '#e2c786'], CLIFF = ['#a3764a', '#7d5638'], RIVER = ['#4aa5c4', '#79c9d0'];

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

  /* Moonlight: darker, and shifted towards blue. */
  function atNight([r, g, b]) {
    const grey = 0.3 * r + 0.59 * g + 0.11 * b;
    const mix = (c) => c * 0.94 + grey * 0.06;
    return [mix(r) * 0.47 + 4, mix(g) * 0.5 + 14, mix(b) * 0.6 + 46];
  }
  const shade = (hex, night) => (night ? atNight(rgb(hex)) : rgb(hex)).map(Math.round);
  const nightHex = (hex) => '#' + shade(hex, true).map((v) => v.toString(16).padStart(2, '0')).join('');

  // ---- smooth random noise, the same every time ------------------------------
  function hash(x, y, seed) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, y, seed) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const top = hash(x0, y0, seed) * (1 - sx) + hash(x0 + 1, y0, seed) * sx;
    const low = hash(x0, y0 + 1, seed) * (1 - sx) + hash(x0 + 1, y0 + 1, seed) * sx;
    return top * (1 - sy) + low * sy;
  }

  // ---- sprites -----------------------------------------------------------------
  const spriteCache = new Map();
  /* Turn a text drawing into a small canvas. `colours` overrides the palette. */
  function sprite(rows, { colours = {}, night = false, glow = '', flip = false } = {}) {
    const key = rows.join('') + JSON.stringify(colours) + night + glow + flip;
    if (spriteCache.has(key)) return spriteCache.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = rows[0].length;
    canvas.height = rows.length;
    const ctx = canvas.getContext('2d');
    rows.forEach((row, y) => [...row].forEach((letter, x) => {
      if (letter === '.') return;
      const hex = colours[letter] || PALETTE[letter];
      ctx.fillStyle = night && !glow.includes(letter) ? nightHex(hex) : hex;
      ctx.fillRect(flip ? canvas.width - 1 - x : x, y, 1, 1);
    }));
    spriteCache.set(key, canvas);
    return canvas;
  }

  /* Work out which pixels are land. Each country is filled on its own canvas. */
  function fillMask(rings, view, widen) {
    const canvas = document.createElement('canvas');
    canvas.width = view.width;
    canvas.height = view.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.lineWidth = widen;
    for (const ring of rings) {
      ctx.beginPath();
      ring.forEach(([lon, lat], k) => {
        const [x, y] = view.project(lon, lat);
        if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
      if (widen) ctx.stroke();
    }
    return ctx.getImageData(0, 0, view.width, view.height).data;
  }

  /* Distance from every pixel to the nearest one where `inside` is true (two sweeps). */
  function distanceTo(inside, w, h) {
    const d = new Float32Array(w * h).fill(99);
    for (let i = 0; i < d.length; i++) if (inside(i)) d[i] = 0;
    const pull = (i, j, cost) => { if (d[j] + cost < d[i]) d[i] = d[j] + cost; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x) pull(i, i - 1, 1);
      if (y) { pull(i, i - w, 1); if (x) pull(i, i - w - 1, 1.4); if (x < w - 1) pull(i, i - w + 1, 1.4); }
    }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) pull(i, i + 1, 1);
      if (y < h - 1) { pull(i, i + w, 1); if (x) pull(i, i + w - 1, 1.4); if (x < w - 1) pull(i, i + w + 1, 1.4); }
    }
    return d;
  }

  /* A view says how longitude and latitude map to art pixels. */
  function makeView(width, height, perDegree, centreX, centreY) {
    const lon0 = 24.65, lat0 = -28.5;
    return {
      width, height, perDegree,
      project: (lon, lat) => [
        centreX + (lon - lon0) * perDegree * SQUASH,
        centreY - (lat - lat0) * perDegree,
      ],
      unproject: (x, y) => [
        lon0 + (x - centreX) / (perDegree * SQUASH),
        lat0 - (y - centreY) / perDegree,
      ],
    };
  }

  function paint(view, { night, keepClear = [] }) {
    const { width: w, height: h } = view;
    const abroad = fillMask(SHAPES.neighbours.concat(SHAPES.eswatini, SHAPES.lesotho), view, 1.5);
    const home = fillMask(SHAPES.southAfrica, view, 0);
    const lesotho = fillMask(SHAPES.lesotho, view, 0);
    const eswatini = fillMask(SHAPES.eswatini, view, 0);

    const kind = new Uint8Array(w * h);
    for (let i = 0; i < kind.length; i++) {
      const a = i * 4 + 3;
      if (home[a] > 127) kind[i] = HOME;
      if (abroad[a] > 127 && !(home[a] > 127)) kind[i] = ABROAD;
      if (lesotho[a] > 127 || eswatini[a] > 127) kind[i] = ABROAD;
    }
    const isLand = (i) => kind[i] !== SEA;
    const toLand = distanceTo(isLand, w, h);
    const toSea = distanceTo((i) => !isLand(i), w, h);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(w, h);
    const tone = {};
    for (const [name, hexes] of Object.entries(GROUND)) tone[name] = hexes.map((c) => shade(c, night));
    if (night) tone.abroad = tone.abroad.map((c) => c.map((v) => Math.round(v * 0.8))); // so South Africa stands out
    const colour = {
      deep: DEEP.map((c) => shade(c, night)), shelf: shade(SHELF, night), shallow: shade(SHALLOW, night), foam: shade(FOAM, night),
      sand: SAND.map((c) => shade(c, night)), cliff: CLIFF.map((c) => shade(c, night)), border: shade('#6b4f3a', night),
      snow: [[203, 216, 240], [186, 202, 232]],
    };

    const regionAt = new Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const [lon, lat] = view.unproject(x, y);
      let c;
      if (kind[i] === SEA) {
        const wobble = noise(lon * 3, lat * 3, 5) * 5;
        const shore = toLand[i];
        const under = (dy) => y >= dy && isLand(i - dy * w);
        if (under(1)) c = colour.cliff[0];
        else if (under(2)) c = colour.cliff[1];
        else if (shore <= 1.5 || under(3)) c = colour.foam;
        else if (shore < 3.5 + wobble * 0.5) c = colour.shallow;
        else if (shore < 8 + wobble * 2) c = colour.shelf;
        else c = colour.deep[noise(lon * 1.1, lat * 2.6, 9) > 0.55 ? 1 : 0];
      } else {
        let region = 'abroad';
        if (kind[i] === HOME) {
          const bendX = (noise(lon * 1.6, lat * 1.6, 1) - 0.5) * 2.2;
          const bendY = (noise(lon * 1.6, lat * 1.6, 2) - 0.5) * 2.2;
          let nearest = Infinity;
          for (const [rx, ry, name] of REGIONS) {
            const d = (rx - lon - bendX) ** 2 + (ry - lat - bendY) ** 2;
            if (d < nearest) { nearest = d; region = name; }
          }
        } else if (lesotho[i * 4 + 3] > 127) region = 'lesotho';
        regionAt[i] = region;
        const patch = noise(lon * 2.7, lat * 2.7, 3) * 0.65 + noise(lon * 7, lat * 7, 4) * 0.35;
        c = tone[region][patch > 0.6 ? 0 : patch > 0.4 ? 1 : 2];
        if (night) {
          const high = region === 'lesotho' ? 0.2 : region === 'karoo' || region === 'highveld' ? 0.02 : 0;
          const drift = noise(lon * 1.5, lat * 1.5, 21) * 0.78 + noise(lon * 6, lat * 6, 22) * 0.22 + high;
          if (kind[i] === HOME || region === 'lesotho') {
            // Solid drifts in the middle, scattered flakes round the edge.
            if (drift > 0.75) c = colour.snow[0];
            else if (drift > 0.71 ? (x + y) % 2 === 0 : drift > 0.66 && x % 2 === 0 && y % 2 === 0) c = colour.snow[1];
          }
        }
        if (toSea[i] <= 2.4 && kind[i] === HOME) c = colour.sand[toSea[i] <= 1.4 ? 0 : 1];
        const right = x < w - 1 ? kind[i + 1] : kind[i], below = y < h - 1 ? kind[i + w] : kind[i];
        const edge = (right !== SEA && right !== kind[i]) || (below !== SEA && below !== kind[i]);
        if (edge && (x + y) % 4 < 3) c = colour.border;
      }
      image.data.set([c[0], c[1], c[2], 255], i * 4);
    }

    // Rivers, one pixel wide with a lighter pixel now and then.
    const riverTones = RIVER.map((c) => shade(c, night));
    for (const line of SHAPES.rivers) {
      for (let k = 1; k < line.length; k++) {
        const [ax, ay] = view.project(...line[k - 1]), [bx, by] = view.project(...line[k]);
        linePixels(ax, ay, bx, by, (x, y) => {
          if (x < 0 || y < 0 || x >= w || y >= h || kind[y * w + x] === SEA) return;
          image.data.set([...riverTones[hash(x, y, 6) > 0.8 ? 1 : 0], 255], (y * w + x) * 4);
        });
      }
    }
    ctx.putImageData(image, 0, 0);

    scatter(ctx, view, { night, keepClear, kind, regionAt, toSea, toLand });
    return { canvas, isSea: (x, y) => x >= 0 && y >= 0 && x < w && y < h && kind[(y | 0) * w + (x | 0)] === SEA };
  }

  /* Call `plot` for every pixel on a straight line. */
  function linePixels(ax, ay, bx, by, plot) {
    let x = Math.round(ax), y = Math.round(ay);
    const x1 = Math.round(bx), y1 = Math.round(by);
    const dx = Math.abs(x1 - x), dy = -Math.abs(y1 - y), sx = x < x1 ? 1 : -1, sy = y < y1 ? 1 : -1;
    let error = dx + dy, step = 0;
    for (;;) {
      plot(x, y, step++);
      if (x === x1 && y === y1) return;
      const twice = 2 * error;
      if (twice >= dy) { error += dy; x += sx; }
      if (twice <= dx) { error += dx; y += sy; }
    }
  }

  // ---- trees, mountains and animals ------------------------------------------------
  const RANGES = [ // real mountain ranges, as lines of longitude and latitude
    [[29.5, -30.3], [29.35, -29.5], [29.1, -28.95], [28.75, -28.65]],
    [[28.3, -30.75], [27.4, -31.0], [26.7, -31.3]],
    [[30.3, -26.9], [30.3, -25.2], [30.4, -24.3]],
    [[19.1, -32.1], [19.2, -32.8], [19.9, -33.35]],
    [[20.8, -33.4], [21.7, -33.35], [22.7, -33.4]],
    [[29.2, -23.0], [30.1, -22.95]],
  ];
  const PLANTS = {
    fynbos: ['bush', 'bush', 'flowers', 'flowers', 'scrub', 'tree'],
    karoo: ['scrub', 'scrub', 'aloe', 'koppie', 'rock'],
    desert: ['aloe', 'rock', 'scrub', 'flowers'],
    kalahari: ['acacia', 'scrub', 'scrub', 'rock'],
    highveld: ['tree', 'scrub', 'bush', 'pine'],
    bushveld: ['acacia', 'acacia', 'tree', 'bush'],
    coast: ['tree', 'tree', 'pine', 'bush', 'flowers'],
    abroad: ['scrub', 'acacia'],
    lesotho: ['mountain'],
  };
  const DENSITY = { fynbos: 0.5, karoo: 0.34, desert: 0.3, kalahari: 0.34, highveld: 0.36, bushveld: 0.62, coast: 0.66, abroad: 0.07, lesotho: 0.55 };
  const SNOW_CAP = { tree: 'treeSnow', pine: 'pineSnow', acacia: 'acaciaSnow', mountain: 'mountainSnow' };

  function scatter(ctx, view, { night, keepClear, kind, regionAt, toSea, toLand }) {
    const { width: w, height: h } = view;
    const things = [];
    const add = (name, x, y) => things.push({ name, x: Math.round(x), y: Math.round(y) });
    const clearOf = (x, y, gap) => keepClear.every(([cx, cy]) => Math.abs(cx - x) > gap || Math.abs(cy - y) > gap);

    for (const range of RANGES) for (let k = 1; k < range.length; k++) {
      const [ax, ay] = view.project(...range[k - 1]), [bx, by] = view.project(...range[k]);
      const count = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 8));
      for (let s = 0; s < count; s++) {
        const t = (s + 0.5) / count, wobble = (hash(s, k, 31) - 0.5) * 6;
        const x = ax + (bx - ax) * t + wobble, y = ay + (by - ay) * t;
        if (clearOf(x, y, 11)) add('mountain', x, y);
      }
    }
    const step = 9;
    for (let gy = 0; gy * step < h; gy++) for (let gx = 0; gx * step < w; gx++) {
      const x = Math.round((gx + 0.15 + hash(gx, gy, 41) * 0.7) * step);
      const y = Math.round((gy + 0.15 + hash(gx, gy, 42) * 0.7) * step);
      const i = y * w + x;
      if (x >= w || y >= h || kind[i] === SEA || toSea[i] < 5) continue;
      const region = regionAt[i];
      const [lon, lat] = view.unproject(x, y);
      const clump = noise(lon * 1.9, lat * 1.9, 43);
      if (hash(gx, gy, 44) > DENSITY[region] * (0.45 + clump * 1.1)) continue;
      if (!clearOf(x, y, 10)) continue;
      if (things.some((t) => t.name === 'mountain' && Math.abs(t.x - x) < 10 && Math.abs(t.y - y) < 7)) continue;
      const list = PLANTS[region];
      add(list[Math.floor(hash(gx, gy, 45) * list.length)], x, y);
    }
    const friends = [['sheep', 21.3, -31.6], ['sheep', 21.75, -31.75], ['sheep', 24.0, -31.5], ['elephant', 31.45, -23.9], ['elephant', 25.75, -33.55], ['sheep', 27.9, -27.3]];
    for (const [name, lon, lat] of friends) {
      const [x, y] = view.project(lon, lat);
      if (!clearOf(x, y, 9)) continue;
      for (let k = things.length - 1; k >= 0; k--) if (Math.abs(things[k].x - x) < 9 && Math.abs(things[k].y - y) < 7) things.splice(k, 1);
      add(name, x, y);
    }
    things.sort((a, b) => a.y - b.y);
    for (const { name, x, y } of things) {
      const rows = SPRITES[name];
      const left = x - (rows[0].length >> 1), top = y - rows.length + 1;
      ctx.drawImage(sprite(rows, { night }), left, top);
      if (night && SNOW_CAP[name]) ctx.drawImage(sprite(SPRITES[SNOW_CAP[name]], { colours: { x: '#d5e2f6', X: '#a9bfe3' } }), left, top);
    }

    // Short wave marks on open water.
    const crest = night ? nightHex('#8fd3dc') : '#6dbbd2';
    ctx.fillStyle = crest;
    for (let gy = 0; gy * 17 < h; gy++) for (let gx = 0; gx * 23 < w; gx++) {
      const x = Math.floor((gx + hash(gx, gy, 51)) * 23), y = Math.floor((gy + hash(gx, gy, 52)) * 17);
      if (x < 4 || x > w - 8 || y >= h || toLand[y * w + x] < 14) continue;
      ctx.fillRect(x, y, 2, 1);
      ctx.fillRect(x + 2, y - 1, 2, 1);
      ctx.fillRect(x + 4, y, 2, 1);
    }
  }

  /* Push cottages apart so that close towns do not sit on top of each other. */
  function spreadOut(points, gapX, gapY) {
    const at = points.map(([x, y]) => [x, y]);
    for (let round = 0; round < 60; round++) {
      for (let a = 0; a < at.length; a++) for (let b = a + 1; b < at.length; b++) {
        const dx = (at[b][0] - at[a][0]) / gapX, dy = (at[b][1] - at[a][1]) / gapY;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d >= 1) continue;
        const push = ((1 - d) / d) * 0.25;
        at[a][0] -= dx * gapX * push; at[a][1] -= dy * gapY * push;
        at[b][0] += dx * gapX * push; at[b][1] += dy * gapY * push;
      }
      at.forEach((p, k) => { p[0] += (points[k][0] - p[0]) * 0.04; p[1] += (points[k][1] - p[1]) * 0.04; });
    }
    return at.map(([x, y]) => [Math.round(x), Math.round(y)]);
  }

  return { makeView, paint, sprite, spreadOut, linePixels, hash, nightHex, SQUASH };
})();
