// Kiểm thử siege.js – chạy: node tools/test-siege.js (từ thư mục letterhold)
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm");
global.window = global;
var ROOT = path.join(__dirname, "..");
function load(f) { vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }); }
load("www/js/core.js"); load("www/js/data.js"); load("www/js/siege.js");
var LH = global.LH, T = LH.T;

var fails = 0;
function ok(cond, name, info) {
  console.log((cond ? "  ĐẠT  " : "  SAI  ") + name + (info ? "  – " + info : ""));
  if (!cond) fails++;
}

// ---------- Dựng state giả lập ----------
function makeMap(w, h) {
  var N = w * h, ter = new Uint8Array(N);
  for (var i = 0; i < N; i++) ter[i] = T.GRASS;
  // sông dọc ở x = 15..16, chỗ lội (suối nông) ở y = 30..32
  for (var y = 0; y < h; y++) for (var x = 15; x <= 16; x++) ter[y * w + x] = (y >= 30 && y <= 32) ? T.SHALLOW : T.RIVER;
  var nodeAt = new Int32Array(N); nodeAt.fill(-1);
  return { w: w, h: h, name: "Test", shape: "square", terrain: ter, nodes: [], letters: [], chests: [], npcs: [],
           base: { x: 23, y: 23 }, gates: [{ x: 1, y: 10 }], nodeAt: nodeAt };
}
var letters = [];
function makeState(opts) {
  opts = opts || {};
  var map = opts.map || makeMap(50, 50), N = map.w * map.h;
  var level = opts.level || LH.LEVELS[0];
  var st = {
    mode: opts.mode || "campaign", level: level, seed: opts.seed || 4242, map: map, phase: "warning", t: 0,
    buildLeft: 0, warnLeft: 0, breakLeft: 0, wave: 0, waveCount: level.waves ? level.waves.length : 0, paused: false,
    hero: { x: map.base.x + 1.5, y: map.base.y + 1.5, path: [], speed: 5.5, action: null, shoutCd: 0, homeCd: 0, slowed: false, face: 1, hasteT: 0 },
    inv: { letters: {} }, levelWords: { required: [], bonus: [], review: [] }, done: { TOWER: true }, pinned: null,
    buildings: [], occ: new Int32Array(N).fill(-1), enemies: [], allies: [], projectiles: [], core: null, coreLevel: 0,
    craft: { core: [], oven: [], forge: [], workshop: [] }, repair: null, bell: { cd: 0, active: 0 },
    stats: {}, flowDirty: true, log: [], result: null, focusId: -1
  };
  LH.state = st;
  addB(st, "core", map.base.x, map.base.y);
  return st;
}
function addB(st, type, x, y) {
  var def = LH.BUILDINGS[type], size = type === "core" ? 3 : def.size;
  var hp = type === "core" ? LH.CORE_LEVELS[st.coreLevel || 0].hp : def.hp;
  var b = { id: LH.uid(), type: type, x: x, y: y, size: size, hp: hp, maxHp: hp, level: 1, cd: 0, prodT: 0, spawned: [],
            respawnT: 0, trapUses: def && def.trap ? def.trap.uses : 0, rearmT: 0, burning: 0, flash: 0 };
  st.buildings.push(b);
  for (var yy = y; yy < y + size; yy++) for (var xx = x; xx < x + size; xx++) st.occ[yy * st.map.w + xx] = b.id;
  if (type === "core") st.core = b;
  st.flowDirty = true;
  return b;
}
function ring(st, type, r) {   // vòng công trình bán kính Chebyshev r quanh tâm lõi (24,24)
  var c = st.core, cx = Math.floor(c.x + c.size / 2), cy = Math.floor(c.y + c.size / 2), out = [];
  for (var y = cy - r; y <= cy + r; y++) for (var x = cx - r; x <= cx + r; x++) {
    if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
    out.push(addB(st, type, x, y));
  }
  return out;
}
function cheb(st, e) { var c = st.core; return Math.max(Math.abs(e.x - (c.x + c.size / 2)), Math.abs(e.y - (c.y + c.size / 2))); }

// Stub world tối thiểu
var destroyedN = 0;
LH.world = {
  damageBuilding: function (b, amt) {
    var st = LH.state; if (b.hp <= 0) return;
    b.hp -= amt; b.flash = 0.15;
    if (b === st.core) { if (b.hp < 0) b.hp = 0; LH.bus.emit("coreHit", { hp: b.hp, maxHp: b.maxHp }); return; }
    if (b.hp <= 0) this.destroyBuilding(b);
  },
  destroyBuilding: function (b) {
    var st = LH.state; b.hp = 0;
    var i = st.buildings.indexOf(b); if (i >= 0) st.buildings.splice(i, 1);
    for (var yy = b.y; yy < b.y + b.size; yy++) for (var xx = b.x; xx < b.x + b.size; xx++) if (st.occ[yy * st.map.w + xx] === b.id) st.occ[yy * st.map.w + xx] = -1;
    st.flowDirty = true; destroyedN++;
    LH.bus.emit("destroyed", { id: b.id, type: b.type, x: b.x, y: b.y });
  },
  addLetter: function (ch, x, y) { letters.push({ ch: ch, x: x, y: y }); }
};

var ev = {};
["wave", "phase", "won", "lost", "spawn", "shoot", "hit", "explode", "enemyDie", "destroyed", "coreHit", "toast"].forEach(function (n) {
  LH.bus.on(n, function () { ev[n] = (ev[n] || 0) + 1; });
});
function resetEv() { ev = {}; letters.length = 0; destroyedN = 0; }

function run(st, maxT, each) {
  var dt = 1 / 30, t = 0;
  for (; t < maxT; t += dt) {
    st.t += dt;
    LH.siege.update(dt);
    if (each && each(st, t)) break;
    if (st.phase === "won" || st.phase === "lost") break;
  }
  return t;
}
function level(waves, breakTime) { return { id: 99, name: "Thử", waves: waves, breakTime: breakTime || 5 }; }

// ---------- Ca 0: flow field qua chỗ lội ----------
console.log("Ca 0: flow field đi qua chỗ lội");
(function () {
  var st = makeState();
  var F = LH.siege.flowField();
  var w = st.map.w, i = 10 * w + 1, steps = 0, ford = false;
  var DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
  while (F.dir[i] >= 0 && steps < 500) {
    var x = i % w, y = (i - x) / w;
    if (st.map.terrain[i] === T.SHALLOW) ford = true;
    var k = F.dir[i]; i = (y + DY[k]) * w + x + DX[k]; steps++;
  }
  ok(isFinite(F.dist[10 * w + 1]) && ford && st.occ[i] === st.core.id, "đường từ cổng qua chỗ lội tới lõi", steps + " bước, dist=" + F.dist[10 * w + 1].toFixed(1));
})();

// ---------- Ca 1: màn 1 với 3 tháp canh → thắng ----------
console.log("Ca 1: màn 1, 3 tháp canh");
(function () {
  resetEv();
  var st = makeState();
  addB(st, "tower", 21, 26); addB(st, "tower", 22, 22); addB(st, "tower", 25, 27);
  LH.siege.startWave(1);
  var t = run(st, 900);
  ok(st.phase === "won", "thắng màn 1", "phase=" + st.phase + ", " + t.toFixed(0) + " s, lõi " + Math.round(st.core.hp) + "/" + st.core.maxHp +
     ", hạ " + (ev.enemyDie || 0) + " địch, rơi " + letters.length + " chữ, sao=" + (st.result && st.result.stars));
  ok(ev.wave === 3 && ev.won === 1, "đủ 3 đợt, emit won", "wave=" + ev.wave + ", won=" + ev.won);
  ok((ev.enemyDie || 0) === 27, "hạ đủ 27 địch (21 Lính Cỏ + 6 Kỵ Sói)", String(ev.enemyDie));
  ok((ev.shoot || 0) > 0 && (ev.hit || 0) > 0, "có shoot/hit", "shoot=" + ev.shoot + ", hit=" + ev.hit);
})();

// ---------- Ca 1b: căn cứ đủ (tháp, rào, máy bắn đá, chòi lính, bẫy) → thắng ----------
console.log("Ca 1b: căn cứ đủ (tháp, rào, máy bắn đá, chòi lính, bẫy), màn 2 (một cổng)");
(function () {
  resetEv();
  var st = makeState({ level: LH.LEVELS[1] });
  addB(st, "tower", 21, 26); addB(st, "tower", 22, 22); addB(st, "catapult", 26, 21);
  for (var y = 27; y <= 31; y++) addB(st, "fence", 19, y);
  var gp = addB(st, "guardpost", 20, 24); addB(st, "trap", 18, 28); addB(st, "trap", 18, 29);
  LH.siege.startWave(1);
  var maxAllies = 0;
  var t = run(st, 900, function (s) { if (s.allies.length > maxAllies) maxAllies = s.allies.length; });
  ok(st.phase === "won", "thắng màn 2 với căn cứ đủ", "phase=" + st.phase + ", " + t.toFixed(0) + " s, lõi " + Math.round(st.core.hp) + "/" + st.core.maxHp + ", explode=" + (ev.explode || 0));
  ok(maxAllies === 2, "chòi lính giữ 2 lính gác", "tối đa " + maxAllies);
})();

// ---------- Ca 2: không khí cụ → thua ----------
console.log("Ca 2: màn 1, không có khí cụ");
(function () {
  resetEv();
  var st = makeState();
  LH.siege.startWave(1);
  var t = run(st, 900);
  ok(st.phase === "lost" && ev.lost === 1, "thua khi không có khí cụ", "phase=" + st.phase + " sau " + t.toFixed(0) + " s");
})();

// ---------- Ca 3: rào kín → đập rào ----------
console.log("Ca 3: lính bị hàng rào chặn kín");
(function () {
  resetEv();
  var st = makeState({ level: level([[{ u: "grunt", n: 4, g: 0 }]]) });
  var fences = ring(st, "fence", 3);
  var ids = {}; fences.forEach(function (f) { ids[f.id] = true; });
  LH.siege.startWave(1);
  var leaked = false, attackedFence = false, firstBreakT = -1, coreHitT = -1;
  run(st, 400, function (s, t) {
    var allAlive = destroyedN === 0;
    for (var i = 0; i < s.enemies.length; i++) {
      var e = s.enemies[i];
      if (allAlive && cheb(s, e) < 2.6) leaked = true;
      if (e.state === "attack" && ids[e.targetId]) attackedFence = true;
    }
    if (destroyedN > 0 && firstBreakT < 0) firstBreakT = t;
    if (s.core.hp < s.core.maxHp && coreHitT < 0) coreHitT = t;
    return coreHitT >= 0;
  });
  ok(attackedFence, "lính đứng đánh hàng rào");
  ok(!leaked, "không lọt vào trong khi rào còn nguyên");
  ok(firstBreakT > 0 && coreHitT > firstBreakT, "phá rào rồi mới đánh lõi", "rào vỡ ở " + firstBreakT.toFixed(1) + " s, lõi trúng ở " + coreHitT.toFixed(1) + " s");
})();

// ---------- Ca 4: thợ đào ----------
console.log("Ca 4: thợ đào");
(function () {
  // 4a: rào kín, không hào → đào dưới rào, trồi lên trong thành
  resetEv();
  var st = makeState({ level: level([[{ u: "sapper", n: 1, g: 0 }]]) });
  ring(st, "fence", 3);
  LH.siege.startWave(1);
  var tunneled = false, surfaceCheb = -1;
  run(st, 200, function (s) {
    var e = s.enemies[0]; if (!e) return false;
    if (e.state === "tunnel") tunneled = true;
    else if (tunneled && surfaceCheb < 0) { surfaceCheb = cheb(s, e); return true; }
  });
  ok(tunneled && surfaceCheb >= 0 && surfaceCheb < 3, "không hào: đào ngầm, trồi lên trong vòng rào", "trồi lên cách tâm lõi " + surfaceCheb.toFixed(2) + " ô (Chebyshev), rào vỡ " + destroyedN);

  // 4b: vòng hào bán kính 6 + rào → không đào qua được, trồi lên ngoài hào
  resetEv();
  st = makeState({ level: level([[{ u: "sapper", n: 1, g: 0 }]]) });
  ring(st, "fence", 3); ring(st, "moat", 6);
  LH.siege.startWave(1);
  var everTunnelInside = false, walkedFirstCheb = -1, attackedFence = false;
  run(st, 300, function (s) {
    var e = s.enemies[0]; if (!e) return false;
    if (e.state === "tunnel" && cheb(s, e) < 6.5) everTunnelInside = true;
    if (e.state !== "tunnel" && walkedFirstCheb < 0) walkedFirstCheb = cheb(s, e);
    if (e.state === "attack") { attackedFence = true; return true; }
  });
  ok(!everTunnelInside && walkedFirstCheb > 6, "có hào: trồi lên ngoài hào, đi bộ", "trồi lên cách tâm " + walkedFirstCheb.toFixed(1) + " ô");
  ok(attackedFence, "sau đó lội hào, đập rào");
})();

// ---------- Ca 5: tháp công thành, phi thuyền ----------
console.log("Ca 5: tháp công thành / phi thuyền thả quân");
(function () {
  resetEv();
  var st = makeState({ level: level([[{ u: "siegetower", n: 1, g: 0 }]]) });
  ring(st, "wall", 3);
  LH.siege.startWave(1);
  var dropped = null;
  run(st, 400, function (s) {
    var gr = s.enemies.filter(function (e) { return e.type === "grunt"; });
    if (gr.length) { dropped = gr; return true; }
  });
  var inside = dropped && dropped.every(function (e) { return cheb(st, e) < 3 && !(cheb(st, e) < 1.5); });
  ok(dropped && dropped.length === 4 && inside, "tháp công thành thả 4 Lính Cỏ bên trong tường",
     dropped ? dropped.map(function (e) { return "(" + e.x.toFixed(1) + "," + e.y.toFixed(1) + ")"; }).join(" ") : "không thả");
  var tw = st.enemies.filter(function (e) { return e.type === "siegetower"; })[0];
  ok(tw && tw.carrying === 0 && tw.state === "leave", "tháp đã thả xong thì rút", tw ? tw.state : "?");

  // carrier bị hạ trước khi thả → không thả
  resetEv();
  st = makeState({ level: level([[{ u: "siegetower", n: 1, g: 0 }]]) });
  ring(st, "wall", 3);
  LH.siege.startWave(1);
  run(st, 2, null);
  var t0 = st.enemies[0]; LH.siege.damageEnemy(t0, 99999, "fire");
  run(st, 5, null);
  ok(st.enemies.length === 0 && st.phase === "won", "tháp bị hạ trước khi thả: không thả quân, thắng");

  // phi thuyền: bay qua tường, thả 4 Lính Khiên trong thành
  resetEv();
  st = makeState({ level: level([[{ u: "airship", n: 1, g: 0 }]]) });
  ring(st, "wall", 3);
  LH.siege.startWave(1);
  var sh = null;
  run(st, 300, function (s) {
    var g = s.enemies.filter(function (e) { return e.type === "shield"; });
    if (g.length) { sh = g; return true; }
  });
  ok(sh && sh.length === 4 && sh.every(function (e) { return cheb(st, e) < 3; }), "phi thuyền thả 4 Lính Khiên trong tường",
     sh ? sh.map(function (e) { return "(" + e.x.toFixed(1) + "," + e.y.toFixed(1) + ")"; }).join(" ") : "không thả");
})();

// ---------- Ca 6: thời gian flow field 90×160 ----------
console.log("Ca 6: flow field trên map 90×160");
(function () {
  var w = 90, h = 160, N = w * h, ter = new Uint8Array(N), nz = LH.noise2(77);
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var v = nz(x / 14, y / 14);
    ter[y * w + x] = v < 0.3 ? T.RIVER : v < 0.34 ? T.SHALLOW : v < 0.55 ? T.GRASS : v < 0.68 ? T.FOREST : v < 0.78 ? T.HILL : v < 0.83 ? T.MOUNTAIN : T.GRASS;
  }
  var base = { x: 44, y: 78 };
  for (y = base.y - 8; y < base.y + 11; y++) for (x = base.x - 8; x < base.x + 11; x++) ter[y * w + x] = T.GRASS;
  var map = { w: w, h: h, terrain: ter, nodes: [], letters: [], chests: [], npcs: [], base: base, gates: [{ x: 2, y: 2 }, { x: 87, y: 157 }], nodeAt: new Int32Array(N).fill(-1) };
  var st = makeState({ map: map, level: LH.LEVELS[9] });
  var types = ["wall", "fence", "tower", "moat", "trap", "catapult"], r = LH.rng(5), placed = 0;
  ring(st, "wall", 6); ring(st, "moat", 9);
  while (placed < 250) {
    var bx = r.int(0, w - 1), by = r.int(0, h - 1), i = by * w + bx;
    if (st.occ[i] >= 0 || LH.TERRAIN_INFO[ter[i]].walk <= 0) continue;
    addB(st, r.pick(types), bx, by); placed++;
  }
  var times = [], F;
  for (var k = 0; k < 25; k++) { st.flowDirty = true; F = LH.siege.flowField(); times.push(F.ms); }
  times.sort(function (a, b) { return a - b; });
  var med = times[12], max = times[24];
  ok(med < 15, "tính flow field (2 lớp + vùng trong thành) < 15 ms", "trung vị " + med.toFixed(2) + " ms, chậm nhất " + max.toFixed(2) + " ms (gồm lần đầu cấp phát)");
  // chạy thử 1 đợt nặng để đo update
  LH.siege.startWave(1);
  var t0 = Date.now(), frames = 0;
  run(st, 20, function () { frames++; });
  var per = (Date.now() - t0) / frames;
  ok(per < 4, "update() đợt 1 màn 10 trên map 90×160", per.toFixed(2) + " ms/khung, " + st.enemies.length + " địch đang sống");
})();

// ---------- Ca 7: API phụ ----------
console.log("Ca 7: intel, enemyPower, Vô tận, Hô xung phong, Chuông, bẫy, làm chậm");
(function () {
  var st = makeState();
  addB(st, "tower", 21, 26);
  LH.profile = { words: { TOWER: true, TRAP: true } };
  var it = LH.siege.intel(0);
  ok(it.length === 1 && it[0].type === "grunt" && it[0].n === 5 && it[0].have && it[0].counters.indexOf("tower") >= 0, "intel(0) màn 1", JSON.stringify(it[0]));
  var it3 = LH.siege.intel(2);
  var wolf = it3.filter(function (x) { return x.type === "wolf"; })[0];
  ok(wolf && wolf.n === 4 && wolf.have === true, "intel(2): Kỵ Sói, khắc chế bẫy (đã biết TRAP)", JSON.stringify(wolf));
  var pw = LH.LEVELS.map(function (l) { return LH.siege.enemyPower(l); });
  ok(pw[0] === 273, "enemyPower(màn 1) = 273", pw.join(", "));

  // Vô tận
  var se = makeState({ mode: "endless", level: { breakTime: 20 } });
  LH.profile = { words: {} };
  var w1 = LH.siege.endlessWave(1), w10 = LH.siege.endlessWave(10), w20 = LH.siege.endlessWave(20);
  function sm(wv) { return wv.reduce(function (s, g) { var d = LH.ENEMIES[g.u]; return s + g.n * d.sm * (d.swarm || 1); }, 0); }
  ok(sm(w1) <= 138 && sm(w1) > 100 && w10[0].u === "boss1" && w20[0].u === "boss2", "Vô tận: SM đợt 1 ≈ 138, boss ở đợt 10/20",
     "đợt1 " + JSON.stringify(w1) + " SM=" + sm(w1) + "; đợt10 SM=" + sm(w10) + " (" + w10.map(function (g) { return g.u + "×" + g.n; }).join(" ") + ")");
  var anyAir = false;
  for (var wn = 1; wn <= 30; wn++) if (LH.siege.endlessWave(wn).some(function (g) { return g.u === "airship"; })) anyAir = true;
  ok(!anyAir, "Vô tận không ra phi thuyền khi chưa biết ROCKET/LASER (30 đợt đầu)");
  LH.siege.startWave(1);
  ok(se.phase === "siege" && se.waveCount === 0, "Vô tận: startWave(1) → siege, total = 0");

  // Hô xung phong + làm chậm không cộng dồn
  st = makeState({ level: level([[{ u: "shield", n: 1, g: 0 }]]) });
  LH.siege.startWave(1); run(st, 0.1, null);
  var e = st.enemies[0]; e.x = st.hero.x + 1; e.y = st.hero.y;
  var hp0 = e.hp, n = LH.siege.shout();
  ok(n === 1 && e.hp < hp0 && e.slowMul === 0.5 && st.hero.hasteT > 0, "Hô: trúng 1 địch, chậm 50%, hasteT", "hp " + hp0 + "→" + e.hp.toFixed(1));
  e.slowT = 0; e.slowMul = 1;
  // giả lập làm chậm mạnh + yếu
  var sl = { slowT: 0, slowMul: 1 };
  e.slowT = 2; e.slowMul = 0.5;
  // gọi Hô lần 2 (0.5) rồi kiểm tra không xuống dưới 0.5
  LH.siege.shout();
  ok(e.slowMul >= 0.5, "làm chậm tối đa 50%", "slowMul=" + e.slowMul);

  // Chuông
  st.core.hp = 200; LH.siege.bell();
  ok(Math.abs(st.core.hp - (200 + st.core.maxHp * LH.RULES.bellHeal)) < 1e-6 && st.bell.active === LH.RULES.bellDur, "Chuông: lõi hồi 10% máu tối đa, bell.active = 5", "lõi " + st.core.hp);

  // Bẫy: lính bước vào bẫy trúng 25 và giảm uses
  st = makeState({ level: level([[{ u: "grunt", n: 6, g: 0 }]]) });
  var F = LH.siege.flowField();
  // đặt bẫy trên đường đi ở gần chỗ lội
  var w = st.map.w, i = 10 * w + 1, DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
  for (var s = 0; s < 8; s++) { var x = i % w, y = (i - x) / w, k = F.dir[i]; i = (y + DY[k]) * w + x + DX[k]; }
  var trap = addB(st, "trap", i % w, Math.floor(i / w));
  LH.siege.startWave(1);
  var hits = 0; LH.bus.on("hit", function (d) { if (d.dmg === 25) hits++; });
  run(st, 25, null);
  ok(hits >= 1 && trap.trapUses < 6, "bẫy gây 25 sát thương, giảm uses", "trúng " + hits + " lần, còn " + trap.trapUses + " lượt");
})();

// ---------- Ca 8: chạy thử mọi loại địch với khí cụ đủ loại ----------
console.log("Ca 8: mọi loại địch, boss, mọi khí cụ (không lỗi, hành vi đặc biệt)");
(function () {
  resetEv();
  var waves = [[{ u: "grunt", n: 4, g: 0 }, { u: "wolf", n: 2, g: 0 }, { u: "shield", n: 3, g: 0 }, { u: "ram", n: 1, g: 0 }, { u: "sapper", n: 2, g: 0 },
                { u: "slinger", n: 1, g: 0 }, { u: "balloon", n: 2, g: 0 }, { u: "healer", n: 1, g: 0 }, { u: "tank", n: 1, g: 0 }, { u: "bees", n: 1, g: 0 },
                { u: "siegetower", n: 1, g: 0 }, { u: "airship", n: 1, g: 0 }],
               [{ u: "boss1", n: 1, g: 0 }], [{ u: "boss2", n: 1, g: 0 }]];
  var st = makeState({ level: level(waves, 3) });
  st.coreLevel = 3; st.core.hp = st.core.maxHp = 30000;
  ring(st, "wall", 4);
  var spots = [[21, 21], [24, 21], [27, 21], [21, 27], [24, 27], [27, 27], [21, 24], [27, 24], [22, 22]];   // trong vòng tường
  ["tower", "catapult", "laser", "crossbow", "cannon", "rocket", "flame", "robotbay", "guardpost"].forEach(function (t, i) {
    addB(st, t, spots[i][0], spots[i][1]).level = 3;
  });
  addB(st, "trap", 18, 30); addB(st, "moat", 17, 31);
  var summoned = false, landed = false, phases = 0, burned = false, focusOk = false, kinds = {};
  LH.bus.on("shoot", function (d) { kinds[d.kind] = true; });
  LH.siege.startWave(1);
  var err = null;
  try {
    run(st, 900, function (s) {
      for (var i = 0; i < s.enemies.length; i++) {
        var e = s.enemies[i];
        if (e.type === "boss1" && e.summoned) summoned = true;
        if (e.type === "boss2") { if (!e.fly) landed = true; if (e.phase > phases) phases = e.phase; }
        if (e.burnT > 0) burned = true;
      }
      if (s.focusId < 0 && s.enemies.length > 3 && !focusOk) { s.focusId = s.enemies[2].id; focusOk = true; }
    });
  } catch (x) { err = x; }
  ok(!err, "không lỗi khi chạy", err ? (err.stack || String(err)) : "");
  ok(st.phase === "won", "hạ hết mọi loại địch và 2 boss", "phase=" + st.phase + ", lõi " + Math.round(st.core.hp) + ", công trình bị phá " + destroyedN);
  ok(summoned, "Người Khổng Lồ gọi thêm quân dưới 50% máu");
  ok(landed && phases >= 2, "Rồng Bánh Răng qua 3 giai đoạn và hạ cánh");
  ok(burned, "Tháp lửa đốt cháy");
  var need = ["arrow", "stone", "fire", "bolt", "cannon", "rocket", "laser"];
  ok(need.every(function (k) { return kinds[k]; }), "đủ kiểu shoot", Object.keys(kinds).join(","));
})();

// ---------- Dò cân bằng (không tính đạt/sai) ----------
console.log("Dò cân bằng màn 1 theo số tháp canh (hero ở lõi):");
[0, 1, 2, 3].forEach(function (n) {
  var st = makeState();
  var spots = [[21, 26], [22, 22], [25, 27]];
  for (var i = 0; i < n; i++) addB(st, "tower", spots[i][0], spots[i][1]);
  LH.siege.startWave(1);
  var t = run(st, 900);
  console.log("   " + n + " tháp: " + st.phase + " sau " + t.toFixed(0) + " s, lõi " + Math.round(st.core.hp) + "/" + st.core.maxHp + ", đợt " + st.wave);
});

console.log(fails ? ("\nCÓ " + fails + " CA SAI") : "\nTẤT CẢ ĐẠT");
process.exit(fails ? 1 : 0);
