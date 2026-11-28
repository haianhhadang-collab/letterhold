// Bot chơi tự động (không giao diện) để kiểm cân bằng: node tools/test-play.js [màn từ] [màn đến] [--slow 0.6] [--verbose]
// Bot đi thật theo tốc độ anh hùng (nhân hệ số chậm để giống trẻ em), nhặt chữ, khai thác, ghép từ, xây, rồi giữ thành.
"use strict";
global.window = global;
var path = require("path"), fs = require("fs");
var js = path.join(__dirname, "..", "www", "js");
["core.js", "data.js", "mapgen.js", "world.js", "siege.js"].forEach(function (f) {
  var p = path.join(js, f);
  if (fs.existsSync(p)) require(p); else console.log("(chưa có " + f + ")");
});
var args = process.argv.slice(2);
var from = parseInt(args[0] || "1", 10), to = parseInt(args[1] || String(from), 10);
var slow = 0.6, verbose = args.indexOf("--verbose") >= 0, keep = args.indexOf("--keep") >= 0;
var si = args.indexOf("--slow"); if (si >= 0) slow = parseFloat(args[si + 1]);

var W = LH.world, R = LH.RULES;
var STEP = 0.1;

function plan(s) {
  // danh sách khí cụ muốn có, theo thứ tự ưu tiên (chỉ những thứ đã mở)
  var lv = s.levelIndex + 1, want = [];
  function add(t, n) { for (var i = 0; i < n; i++) want.push(t); }
  add("tower", 3);
  if (W.learned("GUARD")) add("guardpost", 1);
  if (W.learned("CATAPULT")) add("catapult", 2);
  if (W.learned("FLAME")) add("flame", 2);
  if (W.learned("CROSSBOW")) add("crossbow", 2);
  if (W.learned("CANNON")) add("cannon", 2);
  if (W.learned("ROCKET")) add("rocket", 2);
  if (W.learned("LASER")) add("laser", 2);
  if (W.learned("ROBOT")) add("robotbay", 1);
  add("tower", Math.min(6, lv));
  if (W.learned("TRAP")) add("trap", 3);
  return want;
}
var STATIONS = ["oven", "forge", "workshop"];
var PRODS = ["lumber", "quarry", "claypit", "ironmine", "coalmine", "sandpit", "oilrig"];

function ringSpots(s) {
  // ô quanh lõi, ưu tiên phía các cổng
  var c = s.core, cx = c.x + c.size / 2, cy = c.y + c.size / 2, out = [];
  for (var r = 3; r <= 9; r++) for (var a = 0; a < 24; a++) {
    var ang = a / 24 * Math.PI * 2, x = Math.floor(cx + Math.cos(ang) * r), y = Math.floor(cy + Math.sin(ang) * r);
    var score = r;
    s.map.gates.forEach(function (g) { var d = Math.atan2(g.y - cy, g.x - cx) - ang; d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); score += d * 2; });
    out.push({ x: x, y: y, score: score });
  }
  out.sort(function (a, b) { return a.score - b.score; });
  return out;
}

function findPlace(s, type) {
  var def = LH.BUILDINGS[type];
  if (def.prod) {
    // tìm node phù hợp gần lõi
    var best = null, bd = 1e9, c = s.core;
    s.map.nodes.forEach(function (n) {
      if (def.prod.near.indexOf(n.kind) < 0) return;
      var d = LH.dist(n.x, n.y, c.x + c.size / 2, c.y + c.size / 2); if (d > LH.CORE_LEVELS[s.coreLevel].territory) return;
      for (var dy = -3; dy <= 2; dy++) for (var dx = -3; dx <= 2; dx++) if (d < bd && W.canPlace(type, n.x + dx, n.y + dy).ok) { bd = d; best = { x: n.x + dx, y: n.y + dy }; }
    });
    return best;
  }
  var spots = ringSpots(s);
  for (var i = 0; i < spots.length; i++) if (W.canPlace(type, spots[i].x, spots[i].y).ok) return spots[i];
  return null;
}

function nearest(s, list, pred) {
  var h = s.hero, best = null, bd = 1e9;
  for (var i = 0; i < list.length; i++) { var o = list[i]; if (!pred(o)) continue; var d = LH.dist(o.x, o.y, h.x, h.y); if (d < bd) { bd = d; best = o; } }
  return best;
}

function neededChars(s) {
  var need = {};
  W.wordList().forEach(function (wi) { if (wi.state === "missing" && !wi.review) for (var i = 0; i < wi.word.length; i++) if (!wi.have[i]) need[wi.word[i]] = (need[wi.word[i]] || 0) + 1; });
  return need;
}

function rawNeed(s, cost) {
  // tài nguyên thô còn thiếu cho một bảng giá (đệ quy theo công thức)
  var lack = {};
  function go(k, n) {
    var have = s.inv[k] || 0; if (have >= n) return;
    var r = null; LH.RECIPES.forEach(function (x) { if (x.out === k) r = x; });
    if (!r || LH.RES[k]) { lack[k] = (lack[k] || 0) + n - have; return; }
    var t = Math.ceil((n - have) / r.n); for (var kk in r.in) go(kk, r.in[kk] * t);
  }
  for (var k in cost) go(k, cost[k]);
  return lack;
}

function runLevel(idx) {
  if (!keep) LH.profile = { words: {}, stars: {}, unlocked: 10, wordbook: {}, endlessBest: 0, settings: {} };
  // màn sau giả định đã học hết từ của các màn trước (như khi chơi lần lượt)
  for (var i = 0; i < idx; i++) LH.LEVELS[i].words.concat(LH.LEVELS[i].bonus).forEach(function (w) { LH.profile.words[w] = true; });
  var s = W.newGame({ levelIndex: idx });
  s.hero.speed = R.heroSpeed * slow;
  var log = [], idle = 0, t0 = Date.now(), siegeAt = null, built = 0, learnedAt = {};
  var want = null, think = 0, skip = {};
  var wantStations = function () { return STATIONS.filter(function (st) { return W.learned(LH.BUILDINGS[st].word) && !s.buildings.some(function (b) { return b.type === st; }); }); };
  while (s.phase !== "won" && s.phase !== "lost" && s.t < 1800) {
    W.update(STEP);
    think -= STEP;
    if (think > 0) continue;
    think = 0.3;
    // 1. ghép từ sẵn sàng
    W.wordList().forEach(function (wi) { if (wi.state === "ready") { W.spellCommit(wi.word); learnedAt[wi.word] = Math.round(s.t); } });
    // nâng lõi khi được
    var ci = W.coreInfo(); if (ci && !ci.max && ci.can) W.upgradeCore();
    // khi công thành: chuông, sửa, hô
    if (s.phase === "siege" || s.phase === "break") {
      if (s.core.hp < s.core.maxHp * 0.6) { W.bell(); W.repairAll(); }
      var near = s.enemies.filter(function (e) { return LH.dist(e.x, e.y, s.hero.x, s.hero.y) < 3; }).length;
      if (near >= 2) W.heroShout();
    }
    if (s.hero.path.length || s.hero.action) continue;
    // bot "nghỉ" ngẫu nhiên giống trẻ em
    if (Math.random() < (1 - slow) * 0.3) { think = 1; continue; }
    // 2. trạm chế, sản xuất, khí cụ
    var pl = plan(s);
    want = pl.slice(0, 3).concat(wantStations()).concat(PRODS.filter(function (p) { return W.learned(LH.BUILDINGS[p].word) && !s.buildings.some(function (b) { return b.type === p; }); })).concat(pl.slice(3));
    var have = {}; s.buildings.forEach(function (b) { have[b.type] = (have[b.type] || 0) + 1; });
    var target = null, cnt = {};
    for (i = 0; i < want.length; i++) { var t = want[i]; if (skip[t] && skip[t] > s.t) continue; cnt[t] = (cnt[t] || 0) + 1; if ((have[t] || 0) < cnt[t]) { target = t; break; } }
    var cost = null;
    if (target) {
      var bl = W.buildList().filter(function (b) { return b.type === target; })[0];
      if (bl && bl.unlocked && (bl.can || bl.quick)) {
        var spot = findPlace(s, target);
        if (spot) { var r = W.quickBuild(target, spot.x, spot.y); if (r.ok) { built++; continue; } }
        else { skip[target] = s.t + 60; continue; }
      }
      cost = LH.BUILDINGS[target].cost;
    }
    // 3. chữ còn thiếu (ưu tiên)
    var need = neededChars(s);
    var L = nearest(s, s.map.letters, function (l) { return !l.taken && need[l.ch]; });
    if (L && LH.dist(L.x, L.y, s.hero.x, s.hero.y) < 40) { W.heroGo(L.x, L.y); continue; }
    // 4. tài nguyên thô thiếu nhiều nhất cho mục tiêu (hoặc cho nâng lõi)
    var lack = cost ? rawNeed(s, cost) : {};
    if (ci && !ci.max && W.learned(ci.next.word)) { var l2 = rawNeed(s, ci.next.cost); for (var k in l2) lack[k] = (lack[k] || 0) + l2[k]; }
    var res = null, mx = 0; for (k in lack) if (lack[k] > mx && LH.RES[k]) { mx = lack[k]; res = k; }
    if (!res) res = ["wood", "stone"][Math.floor(s.t) % 2];
    var N = nearest(s, s.map.nodes, function (n) { return n.ready && LH.NODE[n.kind].res === res; });
    if (N) { W.heroTap(N.x, N.y); continue; }
    if (L) { W.heroGo(L.x, L.y); continue; }
    idle++;
    if (s.phase === "build" && s.t > 120 && W.readyCount() === 0 && !target) W.ready();
    if (siegeAt === null && s.phase !== "build") siegeAt = s.t;
  }
  if (siegeAt === null) siegeAt = s.t;
  if (s.phase !== "won" && s.phase !== "lost") s.enemies.slice(0, 3).forEach(function (e) { console.log("   còn sót:", e.type, e.state, e.x.toFixed(1), e.y.toFixed(1), "hp", Math.round(e.hp)); });
  var req = s.levelWords.required, got = req.filter(function (w) { return W.learned(w); });
  var bt = {}; s.buildings.forEach(function (b) { bt[b.type] = (bt[b.type] || 0) + 1; });
  return { level: idx + 1, result: s.phase, t: Math.round(s.t), wave: s.wave + "/" + s.waveCount, core: Math.round(100 * s.core.hp / s.core.maxHp) + "%",
    words: got.length + "/" + req.length, learnedAt: learnedAt, mpt: s.stats.mpt + "/" + s.stats.threshold, coreLevel: LH.CORE_LEVELS[s.coreLevel].name, buildings: bt, ms: Date.now() - t0 };
}

var bad = 0;
for (var lv = from; lv <= to; lv++) {
  var r;
  try { r = runLevel(lv - 1); } catch (e) { console.log("Màn " + lv + ": LỖI", e.stack); bad++; continue; }
  console.log("Màn " + r.level + ": " + r.result + " · " + r.t + "s · đợt " + r.wave + " · lõi " + r.core + " · từ " + r.words + " · MPT " + r.mpt + " · " + r.coreLevel + " · " + r.ms + "ms");
  if (verbose) { console.log("   học lúc:", JSON.stringify(r.learnedAt)); console.log("   công trình:", JSON.stringify(r.buildings)); }
  if (r.result !== "won") bad++;
}
process.exit(bad ? 1 : 0);
