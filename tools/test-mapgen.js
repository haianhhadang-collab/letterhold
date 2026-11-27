"use strict";
global.window = global;
require("../www/js/core.js");
require("../www/js/data.js");
require("../www/js/mapgen.js");
var assert = require("assert"), performance = require("perf_hooks").performance;
var LH = global.LH, T = LH.T, rows = [], errors = [], maps = [];
function dist(m, p) { return Math.hypot(p.x - m.base.x - 1, p.y - m.base.y - 1); }
function core(m, p, pad) { return p.x >= m.base.x - pad && p.x <= m.base.x + 2 + pad && p.y >= m.base.y - pad && p.y <= m.base.y + 2 + pad; }
function around(m, p, predicate) {
  for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
    var x = p.x + dx, y = p.y + dy;
    if ((dx || dy) && x >= 0 && y >= 0 && x < m.w && y < m.h && predicate(m.terrain[y * m.w + x])) return true;
  }
  return false;
}
function water(t) { return t === T.SHALLOW || t === T.RIVER || t === T.SEA; }
// Independent reference flood, so a broken production BFS cannot validate itself.
function flood(m) {
  var seen = new Uint8Array(m.w * m.h), queue = [m.base.y * m.w + m.w + m.base.x + 1]; seen[queue[0]] = 1;
  function open(x, y) { return x >= 0 && y >= 0 && x < m.w && y < m.h && LH.TERRAIN_INFO[m.terrain[y * m.w + x]].walk > 0; }
  for (var head = 0; head < queue.length; head++) {
    var i = queue[head], x = i % m.w, y = Math.floor(i / m.w);
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      var j = i + dy * m.w + dx;
      if ((!dx && !dy) || !open(x + dx, y + dy) || seen[j]) continue;
      if (dx && dy && (!open(x + dx, y) || !open(x, y + dy))) continue;
      seen[j] = 1; queue.push(j);
    }
  }
  return seen;
}
function verify(m, spec, words, seed) {
  assert(m.terrain instanceof Uint8Array); assert(m.nodeAt instanceof Int32Array);
  assert.strictEqual(m.terrain.length, m.w * m.h); assert.strictEqual(m.nodeAt.length, m.terrain.length);
  var seen = flood(m), land = 0, counts = {}, occupied = new Set(), nodeIds = new Set();
  assert.deepStrictEqual(LH.mapgen.reachable(m, m.base.x + 1, m.base.y + 1), seen, "reference BFS differs");
  m.terrain.forEach(function (t, i) {
    assert(LH.TERRAIN_INFO[t], "unknown terrain"); counts[t] = (counts[t] || 0) + 1;
    var p = { x: i % m.w, y: Math.floor(i / m.w) };
    if (LH.TERRAIN_INFO[t].walk > 0) { land++; assert(seen[i], "disconnected walkable tile " + i); }
    if (dist(m, p) <= 6) assert(LH.TERRAIN_INFO[t].build, "base clearing " + i);
    if (spec.shape === "circle") {
      var nx = (p.x + 0.5 - m.w / 2) / (m.w / 2), ny = (p.y + 0.5 - m.h / 2) / (m.h / 2);
      assert.strictEqual(t !== T.VOID, nx * nx + ny * ny <= 1, "ellipse silhouette");
    }
    if (spec.shape === "square" || spec.shape === "rect") assert(t !== T.VOID, "rectangle hole");
  });
  var nonvoid = m.terrain.length - (counts[0] || 0), mix = spec.mix;
  if (mix) {
    var total = Object.keys(mix).reduce(function (s, key) { return s + mix[key]; }, 0);
    Object.keys(mix).forEach(function (key) {
      var expected = nonvoid * mix[key] / total, actual = counts[T[key.toUpperCase()]] || 0;
      assert(Math.abs(actual - expected) <= expected * 0.4 + 2, "mix " + key + ": " + actual + "/" + expected.toFixed(1));
    });
  }
  assert.strictEqual(m.gates.length, spec.gates);
  m.gates.forEach(function (g) {
    assert(seen[g.y * m.w + g.x], "gate unreachable");
    assert(dist(m, g) >= Math.hypot(m.w, m.h) * 0.4, "gate too close");
    assert(g.x === 0 || g.y === 0 || g.x === m.w - 1 || g.y === m.h - 1 || around(m, g, function (t) { return t === T.VOID; }), "gate off boundary");
    m.gates.forEach(function (other) { if (other !== g) assert(Math.hypot(g.x - other.x, g.y - other.y) >= Math.min(m.w, m.h) * 0.2, "gates clustered"); });
  });
  var mustCounts = {};
  m.nodes.forEach(function (p) {
    var i = p.y * m.w + p.x, def = LH.NODE[p.kind];
    assert(!occupied.has(i), "overlapping node"); occupied.add(i);
    assert(!nodeIds.has(p.id)); nodeIds.add(p.id);
    assert.strictEqual(m.nodeAt[i], p.id); assert(!core(m, p, 2), "node near core");
    assert(def.on.indexOf(LH.TERRAIN_INFO[m.terrain[i]].key) >= 0, "node terrain " + p.kind);
    assert(seen[i] || (p.kind === "fish" && around(m, p, function (t) { return LH.TERRAIN_INFO[t].walk > 0; })), "node unreachable");
    if (def.nearWater || p.kind === "fish") assert(m.terrain[i] === T.SHALLOW || around(m, p, water), "node needs water " + p.kind);
    if (def.nearMountain) assert(around(m, p, function (t) { return t === T.MOUNTAIN; }), "iron needs mountain");
    if (dist(m, p) <= LH.RULES.keyRadius) mustCounts[p.kind] = (mustCounts[p.kind] || 0) + 1;
  });
  m.nodeAt.forEach(function (id, i) { assert.strictEqual(id, occupied.has(i) ? m.nodes.find(function (p) { return p.y * m.w + p.x === i; }).id : -1, "nodeAt empty slot"); });
  Object.keys(spec.must || {}).forEach(function (kind) { assert((mustCounts[kind] || 0) >= spec.must[kind], "missing must " + kind); });
  assert(Math.abs(m.nodes.length - land / LH.RULES.nodeDensity) <= land / LH.RULES.nodeDensity * 0.4, "node density");
  assert(m.chests.length >= 4 && m.chests.length <= 10); assert(m.npcs.length >= 3 && m.npcs.length <= 6);
  assert(m.chests.filter(function (p) { return dist(m, p) > LH.RULES.keyRadius; }).length > m.chests.length / 2);
  var innerNpcs = m.npcs.filter(function (p) { return dist(m, p) <= LH.RULES.keyRadius; }).length;
  assert(innerNpcs >= 1 && innerNpcs <= 2, "NPCs in key radius");
  m.chests.concat(m.npcs, m.gates).forEach(function (p) {
    var i = p.y * m.w + p.x; assert(seen[i]); assert(!core(m, p, 0)); assert(!occupied.has(i), "overlapping entity"); occupied.add(i);
  });
  m.npcs.forEach(function (p) { assert(LH.NPC_NAMES.indexOf(p.name) >= 0); assert.strictEqual(p.quest, null); assert.strictEqual(p.state, "new"); });
  assert.strictEqual(m.letters.length, 0, "generate must not place letters");
  LH.mapgen.placeLetters(m, words, LH.rng(seed + 17));
  var totals = {}, keys = {}, required = {}, all = {};
  words.required.forEach(function (w) { w.split("").forEach(function (ch) { required[ch] = (required[ch] || 0) + 1; }); });
  words.required.concat(words.bonus).forEach(function (w) { w.split("").forEach(function (ch) { all[ch] = (all[ch] || 0) + 1; }); });
  m.letters.forEach(function (p) {
    var i = p.y * m.w + p.x; assert(seen[i]); assert(!core(m, p, 0)); assert(!occupied.has(i), "letter collision"); occupied.add(i);
    assert.strictEqual(p.taken, false); assert(/^[A-Z]$/.test(p.ch));
    totals[p.ch] = (totals[p.ch] || 0) + 1;
    if (p.key) { assert(dist(m, p) <= LH.RULES.keyRadius); keys[p.ch] = (keys[p.ch] || 0) + 1; }
  });
  Object.keys(required).forEach(function (ch) { assert((keys[ch] || 0) >= required[ch], "missing key " + ch); });
  Object.keys(all).forEach(function (ch) { assert((totals[ch] || 0) >= Math.ceil(1.5 * all[ch]), "missing letter " + ch); });
  return land;
}
function run(label, spec, seed, words, level) {
  var row = { case: label, size: spec.w + "x" + spec.h, shape: spec.shape };
  try {
    var start = performance.now(), map = LH.mapgen.generate(spec, seed), ms = performance.now() - start;
    var twin = LH.mapgen.generate(JSON.parse(JSON.stringify(spec)), seed);
    assert.deepStrictEqual(map, twin, "same seed must reproduce complete map");
    row.land = verify(map, spec, words, seed); row.nodes = map.nodes.length; row.letters = map.letters.length;
    LH.mapgen.placeLetters(twin, words, LH.rng(seed + 17)); assert.deepStrictEqual(map, twin, "letter reproducibility");
    if (level) {
      var econ = LH.mapgen.checkEconomy(level); row.economy = econ.ratio.toFixed(2);
      assert(econ.ok, "economy " + JSON.stringify(econ)); maps[level.id] = map;
    } else row.economy = "-";
    row.ms = ms.toFixed(1); assert(ms < 300, "generation >=300ms: " + ms); row.result = "PASS";
  } catch (e) { row.result = "FAIL"; errors.push(label + ": " + e.message); }
  rows.push(row);
}
// Corner blocking and invalid origins exercise reachable separately from generation.
var corner = { w: 2, h: 2, terrain: new Uint8Array([T.GRASS, T.MOUNTAIN, T.SEA, T.GRASS]) };
assert.deepStrictEqual(Array.from(LH.mapgen.reachable(corner, 0, 0)), [1, 0, 0, 0]);
assert.deepStrictEqual(Array.from(LH.mapgen.reachable(corner, -1, 0)), [0, 0, 0, 0]);
LH.LEVELS.forEach(function (level) { run("Level " + level.id, level.map, level.map.seed, { required: level.words, bonus: level.bonus }, level); });
var fixed = LH.rng(20261127);
LH.ENDLESS.sizes.forEach(function (size) {
  LH.ENDLESS.shapes.forEach(function (shape) {
    var spec = { w: size[0], h: size[1], shape: shape, gates: 4,
      mix: { grass: 26, forest: 20, hill: 12, mountain: 8, river: 6, shallow: 5, desert: 10, sea: 6, beach: 4, ash: 3 },
      must: { tree: 12, rock: 12, clayp: 6, dune: 6, ironv: 6, coalv: 6, sulf: 4, oilw: 4 } };
    run("Endless " + size.join("x") + " " + shape, spec, Math.floor(fixed() * 4294967296), { required: LH.ENDLESS.words, bonus: [] });
  });
});
console.table(rows);
var ascii = process.argv.indexOf("--ascii");
if (ascii >= 0) {
  var n = Number(process.argv[ascii + 1]), map = maps[n];
  if (!map) errors.push("--ascii requires a passing campaign level number 1..10");
  else {
    var symbols = [" ", ".", "f", "h", "^", "~", "=", "s", ":", "d", "a", "*"];
    var chars = Array.from(map.terrain, function (t) { return symbols[t]; });
    map.letters.forEach(function (p) { chars[p.y * map.w + p.x] = p.ch; });
    [[map.chests, "C"], [map.npcs, "N"], [map.gates, "G"]].forEach(function (pair) { pair[0].forEach(function (p) { chars[p.y * map.w + p.x] = pair[1]; }); });
    for (var y = map.base.y; y < map.base.y + 3; y++) for (var x = map.base.x; x < map.base.x + 3; x++) chars[y * map.w + x] = "B";
    console.log("ASCII level " + n + ": .=grass f=forest h=hill ^=mountain ~=shallow ==river s=sea :=beach d=desert a=ash *=lava; B/G/N/C=core/gate/NPC/chest");
    for (y = 0; y < map.h; y++) console.log(chars.slice(y * map.w, (y + 1) * map.w).join(""));
  }
}
errors.forEach(function (e) { console.error(e); });
console.log((rows.length - errors.length) + "/" + rows.length + " cases passed; " + errors.length + " errors.");
process.exitCode = errors.length ? 1 : 0;
