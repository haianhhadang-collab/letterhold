// Letterhold: deterministic maps and exploration rewards, Chrome 83.
(function (LH) {
  "use strict";
  var T = LH.T, INFO = LH.TERRAIN_INFO;
  function walk(t) { return INFO[t].walk > 0; }
  function distance(m, i) {
    var dx = i % m.w - m.base.x - 1, dy = Math.floor(i / m.w) - m.base.y - 1;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function core(m, i, pad) {
    var x = i % m.w, y = Math.floor(i / m.w);
    return x >= m.base.x - pad && x <= m.base.x + 2 + pad && y >= m.base.y - pad && y <= m.base.y + 2 + pad;
  }
  function neighbors(m, i, fn) {
    var x = i % m.w, y = Math.floor(i / m.w);
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && x + dx >= 0 && x + dx < m.w && y + dy >= 0 && y + dy < m.h) fn(i + dy * m.w + dx);
    }
  }
  function near(m, i, predicate) {
    var yes = false;
    neighbors(m, i, function (j) { if (predicate(m.terrain[j])) yes = true; });
    return yes;
  }
  function water(t) { return t === T.SHALLOW || t === T.RIVER || t === T.SEA; }
  function mountainSupport(m, i) {
    if (m.terrain[i] !== T.MOUNTAIN) return false;
    var needed = false;
    neighbors(m, i, function (j) {
      var id = m.nodeAt[j];
      if (id >= 0 && LH.NODE[m.nodes[id].kind].nearMountain) needed = true;
    });
    return needed;
  }
  function waterSupport(m, i) {
    if (!water(m.terrain[i])) return false;
    var needed = false;
    neighbors(m, i, function (j) {
      var id = m.nodeAt[j];
      if (id >= 0 && (LH.NODE[m.nodes[id].kind].nearWater || m.nodes[id].kind === "fish")) needed = true;
    });
    return needed;
  }
  function reachable(m, fx, fy) {
    var seen = new Uint8Array(m.w * m.h), q = new Int32Array(seen.length), head = 0, tail = 0;
    fx = Math.floor(fx); fy = Math.floor(fy);
    if (fx < 0 || fy < 0 || fx >= m.w || fy >= m.h || !walk(m.terrain[fy * m.w + fx])) return seen;
    var start = fy * m.w + fx; seen[start] = 1; q[tail++] = start;
    while (head < tail) {
      var i = q[head++], x = i % m.w, y = Math.floor(i / m.w);
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var nx = x + dx, ny = y + dy, j = i + dy * m.w + dx;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= m.w || ny >= m.h || seen[j] || !walk(m.terrain[j])) continue;
        if (dx && dy && (!walk(m.terrain[i + dx]) || !walk(m.terrain[i + dy * m.w]))) continue;
        seen[j] = 1; q[tail++] = j;
      }
    }
    return seen;
  }
  function connect(m) {
    var size = m.w * m.h, q = new Int32Array(size), parent = new Int32Array(size);
    for (;;) {
      var seen = reachable(m, m.base.x + 1, m.base.y + 1), missing = -1, i;
      for (i = 0; i < size; i++) if (walk(m.terrain[i]) && !seen[i]) { missing = i; break; }
      if (missing < 0) return seen;
      // Multi-source BFS finds the shortest cut into another walkable component.
      parent.fill(-1); var head = 0, tail = 0, end = -1;
      for (i = 0; i < size; i++) if (seen[i]) { q[tail++] = i; parent[i] = i; }
      while (head < tail && end < 0) {
        i = q[head++]; var x = i % m.w, y = Math.floor(i / m.w);
        var adj = [x > 0 ? i - 1 : -1, x + 1 < m.w ? i + 1 : -1, y > 0 ? i - m.w : -1, y + 1 < m.h ? i + m.w : -1];
        for (var k = 0; k < 4; k++) {
          var j = adj[k];
          if (j < 0 || !m.terrain[j] || parent[j] !== -1 || mountainSupport(m, j)) continue;
          parent[j] = i; q[tail++] = j;
          if (walk(m.terrain[j]) && !seen[j]) { end = j; break; }
        }
      }
      if (end < 0) {
        for (i = 0; i < size; i++) if (walk(m.terrain[i]) && !seen[i]) m.terrain[i] = T.MOUNTAIN;
        return seen;
      }
      while (!seen[end]) {
        if (!walk(m.terrain[end])) m.terrain[end] = water(m.terrain[end]) ? T.SHALLOW : T.HILL;
        end = parent[end];
      }
    }
  }
  function occupied(m) {
    var a = new Uint8Array(m.w * m.h);
    [m.nodes, m.letters, m.npcs, m.chests, m.gates].forEach(function (list) {
      list.forEach(function (p) { a[p.y * m.w + p.x] = 1; });
    });
    return a;
  }
  function freeCells(m, busy) {
    var a = [];
    for (var i = 0; i < m.terrain.length; i++) if (walk(m.terrain[i]) && !core(m, i, 0) && !busy[i]) a.push(i);
    return a;
  }
  function spread(m, cells, placed, rng) {
    if (!cells.length) throw new Error("No space for exploration rewards");
    var best = cells[0], score = -1;
    for (var k = 0; k < Math.min(100, cells.length); k++) {
      var i = cells[Math.floor(rng() * cells.length)], x = i % m.w, y = Math.floor(i / m.w), d = Infinity;
      placed.forEach(function (p) { var dx = x - p.x, dy = y - p.y; d = Math.min(d, dx * dx + dy * dy); });
      if (d > score) { best = i; score = d; }
    }
    return best;
  }
  function placeNpcs(m, rng, n) {
    rng = rng || LH.rng(1);
    var busy = occupied(m), cells = freeCells(m, busy), inner = cells.filter(function (i) { return distance(m, i) <= LH.RULES.keyRadius; });
    n = n == null ? 3 : n;
    for (var k = 0; k < n; k++) {
      var pool = k < Math.min(2, n) ? inner : cells.filter(function (i) { return distance(m, i) > LH.RULES.keyRadius; });
      pool = pool.filter(function (i) { return !busy[i]; });
      if (!pool.length) pool = cells.filter(function (i) { return !busy[i]; });
      var i = spread(m, pool, m.npcs, rng); busy[i] = 1;
      m.npcs.push({ id: m.npcs.length, name: LH.NPC_NAMES[m.npcs.length % LH.NPC_NAMES.length], x: i % m.w, y: Math.floor(i / m.w), quest: null, state: "new" });
    }
  }
  function habitat(m, i, kind) {
    var def = LH.NODE[kind], t = m.terrain[i];
    return walk(t) && def.on.indexOf(INFO[t].key) >= 0 && (!def.nearWater || near(m, i, water)) &&
      (!def.nearMountain || near(m, i, function (v) { return v === T.MOUNTAIN; })) &&
      (kind !== "fish" || t === T.SHALLOW || near(m, i, water));
  }
  function addNode(m, i, kind) {
    var id = m.nodes.length;
    m.nodes.push({ id: id, kind: kind, x: i % m.w, y: Math.floor(i / m.w), ready: true, regrowAt: 0 }); m.nodeAt[i] = id;
  }
  function planGates(m, cells, n, rng) {
    var w = m.w, h = m.h, boundary = cells.filter(function (i) {
      var x = i % w, y = Math.floor(i / w);
      return !x || !y || x === w - 1 || y === h - 1 || !m.terrain[i - 1] || !m.terrain[i + 1] || !m.terrain[i - w] || !m.terrain[i + w];
    });
    rng.shuffle(boundary);
    var offsets = [[0, 0], [0, -0.1], [0, 0.1], [-0.1, 0], [0.1, 0], [0, -0.17], [0, 0.17], [-0.12, -0.12], [0.12, 0.12]];
    for (var o = 0; o < offsets.length; o++) {
      m.base.x = Math.floor(w * (0.5 + offsets[o][0])) - 1;
      m.base.y = Math.floor(h * (0.5 + offsets[o][1])) - 1;
      var pool = boundary.filter(function (i) { return distance(m, i) >= Math.hypot(w, h) * 0.4; });
      for (var attempt = 0; attempt < Math.min(32, pool.length); attempt++) {
        var selected = [pool[Math.floor(attempt * pool.length / Math.min(32, pool.length))]];
        while (selected.length < n) {
          var best = -1, score = -1;
          for (var k = 0; k < pool.length; k++) {
            var i = pool[k], d = Infinity;
            selected.forEach(function (j) { d = Math.min(d, Math.hypot(i % w - j % w, Math.floor(i / w) - Math.floor(j / w))); });
            if (d > score) { best = i; score = d; }
          }
          if (score < Math.min(w, h) * 0.2) break;
          selected.push(best);
        }
        if (selected.length >= n) return selected.slice(0, n);
      }
      if (!n) return [];
    }
    throw new Error("Cannot fit separated gates on silhouette");
  }
  function ensureNodes(m, must, rng) {
    var radius = LH.RULES.keyRadius, pool = [];
    for (var i = 0; i < m.terrain.length; i++) if (m.terrain[i] && !core(m, i, 2) && distance(m, i) <= radius && !m.gates.some(function (g) { return g.y * m.w + g.x === i; })) pool.push(i);
    rng.shuffle(pool);
    Object.keys(must).forEach(function (kind) {
      var count = 0;
      m.nodes.forEach(function (n) { if (n.kind === kind && distance(m, n.y * m.w + n.x) <= radius) count++; });
      while (count < must[kind]) {
        var chosen = -1, k;
        for (k = 0; k < pool.length; k++) if (m.nodeAt[pool[k]] < 0 && habitat(m, pool[k], kind)) { chosen = pool[k]; break; }
        if (chosen < 0) {
          // Small guaranteed habitats outside the build clearing; preserve existing nodes.
          for (k = 0; k < pool.length; k++) {
            var candidate = pool[k], support = -1;
            if (m.nodeAt[candidate] >= 0 || !walk(m.terrain[candidate]) || distance(m, candidate) < 8 || mountainSupport(m, candidate) || waterSupport(m, candidate)) continue;
            neighbors(m, candidate, function (j) {
              var nextToNode = false;
              neighbors(m, j, function (v) { if (m.nodeAt[v] >= 0) nextToNode = true; });
              if (support < 0 && m.terrain[j] && m.nodeAt[j] < 0 && distance(m, j) > 7 && !mountainSupport(m, j) &&
                  (!LH.NODE[kind].nearMountain || (!nextToNode && !waterSupport(m, j)))) support = j;
            });
            if ((LH.NODE[kind].nearWater || LH.NODE[kind].nearMountain || kind === "fish") && support < 0) continue;
            chosen = candidate; m.terrain[chosen] = T[LH.NODE[kind].on[0].toUpperCase()];
            if (LH.NODE[kind].nearWater || kind === "fish") m.terrain[support] = T.SHALLOW;
            if (LH.NODE[kind].nearMountain) m.terrain[support] = T.MOUNTAIN;
            break;
          }
        }
        if (chosen < 0) throw new Error("Insufficient habitat: " + kind);
        addNode(m, chosen, kind); count++;
      }
    });
  }
  function generate(spec, seed) {
    seed = seed == null ? (spec.seed == null ? 1 : spec.seed) : seed;
    var rng = LH.rng(seed), elevation = LH.noise2(seed), moisture = LH.noise2(seed + 971), biome = LH.noise2(seed + 2917);
    var w = spec.w, h = spec.h, size = w * h;
    var m = { w: w, h: h, name: spec.name || "", shape: spec.shape || "square", terrain: new Uint8Array(size),
      nodes: [], letters: [], chests: [], npcs: [], base: { x: Math.floor(w / 2) - 1, y: Math.floor(h / 2) - 1 }, gates: [], nodeAt: new Int32Array(size) };
    m.nodeAt.fill(-1);
    var cells = [], e = new Float32Array(size), wet = new Float32Array(size), b = new Float32Array(size);
    var river = new Float32Array(size), coast = new Float32Array(size), volcano = new Float32Array(size);
    var phase = rng() * 6.28, side = rng() < 0.5, vx = w * (side ? 0.73 : 0.27), vy = h * 0.28;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var i = y * w + x, nx = (x + 0.5 - w / 2) / (w / 2), ny = (y + 0.5 - h / 2) / (h / 2);
      var edge = biome(x / 13, y / 13, 2) - 0.5, inside = true;
      if (m.shape === "circle") inside = nx * nx + ny * ny <= 1;
      if (m.shape === "free") {
        var angle = Math.atan2(ny, nx), r = 0.94 + 0.055 * Math.sin(angle * 3 + phase) + 0.04 * Math.sin(angle * 5 - phase) + edge * 0.08;
        inside = nx * nx + ny * ny <= r * r;
      }
      if (m.shape === "parallelogram") inside = x >= 0.3 * w * y / (h - 1) + edge * 1.2 && x < 0.7 * w + 0.3 * w * y / (h - 1) + edge * 1.2;
      if (!inside) continue;
      m.terrain[i] = T.GRASS; cells.push(i);
      e[i] = elevation(x / 14, y / 14, 3); wet[i] = moisture(x / 17, y / 17, 3); b[i] = biome(x / 25, y / 25, 2);
      river[i] = Math.abs(x - (w * 0.29 + Math.sin(y / 11 + phase) * w * 0.09 + Math.sin(y / 5 + phase) * 1.3));
      coast[i] = (side ? w - 1 - x : x) / w + 0.06 * (b[i] - 0.5);
      volcano[i] = Math.pow((x - vx) / w, 2) + Math.pow((y - vy) / h, 2) + 0.002 * (e[i] - 0.5);
    }
    var planned = planGates(m, cells, spec.gates == null ? 3 : spec.gates, rng);
    m.gates = planned.map(function (i) { return { x: i % w, y: Math.floor(i / w) }; });
    var mix = spec.mix || { grass: 30, forest: 20, hill: 12, mountain: 8, river: 6, shallow: 5, desert: 8, sea: 3, beach: 3, ash: 4, lava: 1 };
    var sum = Object.keys(mix).reduce(function (s, k) { return s + mix[k]; }, 0), available = cells.slice();
    function assign(key, score) {
      var n = Math.round(cells.length * (mix[key] || 0) / sum), t = T[key.toUpperCase()];
      if (!n) return;
      available.sort(function (a, c) { return score(a) - score(c) || a - c; });
      for (var k = 0; k < Math.min(n, available.length); k++) m.terrain[available[k]] = t;
      available = available.slice(n);
    }
    assign("sea", function (i) { return coast[i]; });
    assign("beach", function (i) { return mix.sea ? coast[i] : wet[i] - e[i]; });
    assign("lava", function (i) { return volcano[i]; }); assign("ash", function (i) { return volcano[i]; });
    var channels = Math.max(1, Math.ceil(cells.length * (mix.river || 0) / sum / (h * 2.2)));
    for (i = 0; i < size; i++) if (m.terrain[i]) {
      for (var channel = 1; channel < channels; channel++) river[i] = Math.min(river[i], Math.abs(i % w - (w * (0.29 + channel * 0.5 / channels) + Math.sin(Math.floor(i / w) / 11 + phase + channel) * w * 0.09)));
    }
    assign("river", function (i) { return river[i]; });
    // Two ford bands cross every channel, including maps with no shallow quota.
    for (y = 0; y < h; y++) if (Math.abs(y - Math.floor(h * 0.32)) <= 1 || Math.abs(y - Math.floor(h * 0.72)) <= 1) {
      for (x = 0; x < w; x++) { i = y * w + x; if (m.terrain[i] === T.RIVER) m.terrain[i] = T.SHALLOW; }
    }
    assign("shallow", function (i) { return mix.river ? river[i] : wet[i] - e[i]; });
    assign("mountain", function (i) { return -e[i]; }); assign("hill", function (i) { return -e[i]; });
    assign("desert", function (i) { return wet[i] + b[i] * 0.5; }); assign("forest", function (i) { return -wet[i] + b[i] * 0.3; });
    cells.forEach(function (j) { if (distance(m, j) <= 6 && !INFO[m.terrain[j]].build) m.terrain[j] = mix.desert > (mix.grass || 0) ? T.DESERT : T.GRASS; });
    planned.forEach(function (j) { m.terrain[j] = T.GRASS; });
    connect(m);
    ensureNodes(m, spec.must || { tree: 10, rock: 10, clayp: 6, dune: 5, ironv: 5, coalv: 5, sulf: 3, oilw: 3, fish: 3 }, rng);
    connect(m);
    var kinds = Object.keys(LH.NODE), land = cells.filter(function (j) { return walk(m.terrain[j]); });
    var target = Math.round(land.length / LH.RULES.nodeDensity); rng.shuffle(land);
    for (var k = 0; k < land.length && m.nodes.length < target; k++) {
      i = land[k]; if (m.nodeAt[i] >= 0 || core(m, i, 2) || planned.indexOf(i) >= 0) continue;
      var eligible = kinds.filter(function (kind) { return habitat(m, i, kind); });
      if (eligible.length) addNode(m, i, eligible[Math.floor(rng() * eligible.length)]);
    }
    connect(m);
    var count = Math.min(10, 4 + Math.ceil(Math.max(0, land.length - 2500) / 1600));
    var busy = occupied(m), free = freeCells(m, busy);
    for (k = 0; k < count; k++) {
      var far = free.filter(function (j) { return !busy[j] && distance(m, j) > LH.RULES.keyRadius; });
      i = spread(m, far.length ? far : free.filter(function (j) { return !busy[j]; }), m.chests, rng);
      busy[i] = 1; m.chests.push({ id: k, x: i % w, y: Math.floor(i / w), opened: false });
    }
    placeNpcs(m, rng, Math.min(6, 3 + Math.floor(land.length / 3500)));
    return m;
  }
  function placeLetters(m, words, rng) {
    rng = rng || LH.rng(1);
    var busy = occupied(m), pool = freeCells(m, busy), totals = {}, have = {}, hints = {};
    m.letters.forEach(function (l) { have[l.ch] = (have[l.ch] || 0) + 1; }); rng.shuffle(pool);
    var terrainHints = { WOOD: [T.FOREST], STONE: [T.HILL], IRON: [T.HILL], FISH: [T.SHALLOW, T.RIVER, T.SEA],
      WATER: [T.SHALLOW, T.RIVER, T.SEA], CLAY: [T.SHALLOW, T.RIVER, T.SEA], SAND: [T.DESERT, T.BEACH], OIL: [T.DESERT, T.BEACH], COAL: [T.ASH], FIRE: [T.ASH] };
    function put(ch, key, word) {
      var best = -1, fallback = -1, hint = terrainHints[word];
      for (var k = 0; k < pool.length; k++) {
        var i = pool[k]; if (busy[i] || (key && distance(m, i) > LH.RULES.keyRadius)) continue;
        if (fallback < 0) fallback = i;
        if (!hint || hint.indexOf(m.terrain[i]) >= 0 || near(m, i, function (t) { return hint.indexOf(t) >= 0; })) { best = i; break; }
      }
      if (best < 0) best = fallback;
      if (best < 0) throw new Error("Insufficient space for letters");
      busy[best] = 1; m.letters.push({ id: m.letters.length, ch: ch, x: best % m.w, y: Math.floor(best / m.w), taken: false, key: key });
      have[ch] = (have[ch] || 0) + 1;
    }
    (words.required || []).concat(words.bonus || []).forEach(function (word) {
      word.split("").forEach(function (ch) { totals[ch] = (totals[ch] || 0) + 1; if (LH.WORDS[word] && LH.WORDS[word].kind === "element") hints[ch] = word; });
    });
    (words.required || []).forEach(function (word) { word.split("").forEach(function (ch) { put(ch, true, word); }); });
    Object.keys(totals).forEach(function (ch) { while ((have[ch] || 0) < Math.ceil(totals[ch] * 1.5)) put(ch, false, hints[ch]); });
    var land = 0; for (var i = 0; i < m.terrain.length; i++) if (walk(m.terrain[i])) land++;
    var alphabet = "ABCDEFGHIKLMNOPRSTUVWY";
    while (m.letters.length < Math.round(land / LH.RULES.letterDensity)) put(alphabet[Math.floor(rng() * alphabet.length)], false);
  }
  function economyNeed(level) {
    var need = {}, recipes = {};
    LH.RECIPES.forEach(function (r) { recipes[r.out] = r; });
    function expand(cost, scale, stack) {
      Object.keys(cost).forEach(function (key) {
        var amount = cost[key] * scale, r = recipes[key];
        if (LH.RES[key]) need[key] = (need[key] || 0) + amount;
        else if (r && stack.indexOf(key) < 0) expand(r.in, amount / r.n, stack.concat(key));
        else throw new Error("Invalid resource recipe: " + key);
      });
    }
    var words = (level.words || []).concat(level.bonus || []);
    Object.keys(LH.BUILDINGS).forEach(function (key) {
      var def = LH.BUILDINGS[key];
      if (words.indexOf(def.word) >= 0 && LH.WORDS[def.word].kind === "blueprint") expand(def.cost, 1, []);
    });
    expand(LH.BUILDINGS.tower.cost, 3, []);
    LH.CORE_LEVELS.forEach(function (def) { if ((level.words || []).indexOf(def.word) >= 0) expand(def.cost, 1, []); });
    return need;
  }
  function checkEconomy(level) {
    var m = generate(level.map, level.map.seed), need = economyNeed(level), have = {}, ratio = Infinity;
    Object.keys(LH.RES).forEach(function (key) { have[key] = (level.start || {})[key] || 0; });
    m.nodes.forEach(function (node) {
      var d = LH.NODE[node.kind];
      if (distance(m, node.y * m.w + node.x) <= LH.RULES.keyRadius * 1.5) have[d.res] += d.yield * (1 + Math.floor(600 / d.regrow));
    });
    Object.keys(need).forEach(function (key) { if (need[key] > 0) ratio = Math.min(ratio, (have[key] || 0) / need[key]); });
    return { ok: ratio >= 2, need: need, have: have, ratio: ratio };
  }
  LH.mapgen = { generate: generate, placeLetters: placeLetters, placeNpcs: placeNpcs, reachable: reachable, checkEconomy: checkEconomy };
})(window.LH);
