// Giả lập tối thiểu LH.world / LH.render / LH.siege / LH.audio để thử giao diện. Chỉ dùng trong www/dev.
(function () {
"use strict";
var LH = window.LH;
LH.profile = LH.profile || { words: { WOOD: true, TOWER: true, FENCE: true }, stars: { 1: 3, 2: 1 }, unlocked: 3, wordbook: { WOOD: 3, TOWER: 1 }, endlessBest: 7, settings: { music: 0.6, sfx: 0.8, voice: true } };
var log = [];

function mkMap(w, h) {
  var t = new Uint8Array(w * h), i;
  for (i = 0; i < w * h; i++) { var x = i % w, y = (i / w) | 0; t[i] = (x * 7 + y * 13) % 11 === 0 ? 2 : (x > 40 ? 6 : 1); }
  return { w: w, h: h, shape: "square", terrain: t, base: { x: 22, y: 22 }, gates: [{ x: 2, y: 2 }],
    nodes: [{ id: 1, kind: "tree", x: 26, y: 24, ready: true }, { id: 2, kind: "rock", x: 18, y: 25, ready: true }],
    letters: [{ id: 1, ch: "F", x: 24, y: 28, taken: false }, { id: 2, ch: "E", x: 20, y: 19, taken: false }],
    chests: [{ id: 1, x: 28, y: 20, opened: false }],
    npcs: [{ id: 1, name: "Bác Thợ Rèn Tôn", x: 25.5, y: 21.5, quest: { type: "bring", text: "Cháu mang giúp bác 10 gỗ nhé!" }, state: "new" },
           { id: 2, name: "Cô Ngư Dân Mai", x: 20.5, y: 24.5, quest: { type: "quiz", word: "FISH", text: "Đố cháu: từ FISH nghĩa là gì?", choices: [{ text: "con cá", icon: "🐟" }, { text: "cái bàn", icon: "🪑" }, { text: "quả táo", icon: "🍎" }] }, state: "new" }] };
}
function newState(opts) {
  var lvl = opts.mode === "campaign" ? LH.LEVELS[opts.levelIndex] : { id: 0, name: "Vô tận", threshold: 0, words: [] };
  var m = mkMap(50, 50), core = { id: 1, type: "core", x: 22, y: 22, size: 3, hp: 500, maxHp: 500, level: 1 };
  var s = LH.state = {
    mode: opts.mode, level: lvl, seed: 1, map: m, phase: "build", t: 0, buildLeft: 300, warnLeft: 0, breakLeft: 0, wave: 0, waveCount: lvl.waves ? lvl.waves.length : 0,
    paused: false, hero: { x: 24.5, y: 24.5, path: [], speed: 5.5, shoutCd: 0, homeCd: 0 },
    inv: { letters: { F: 2, I: 1, R: 1, E: 3, T: 1, O: 1, W: 1, D: 2, A: 4 }, wood: 14, stone: 6, clay: 3, food: 2, plank: 3, block: 1 },
    levelWords: { required: lvl.words || ["WOOD", "STONE", "TOWER"], bonus: lvl.bonus || ["FENCE"], review: ["FIRE", "CLAY"] }, done: { WOOD: true }, pinned: "TOWER",
    buildings: [core], occ: null, enemies: [], allies: [], projectiles: [], core: core, coreLevel: 0,
    craft: { core: [{ recipe: "plank", left: 1.2 }, { recipe: "block", left: 2 }], oven: [], forge: [], workshop: [] }, bell: { cd: 30, active: 0 },
    stats: { dp: 40, ap: 25, mpt: 65, threshold: lvl.threshold || 80 }, focusId: null, result: null };
  s.buildings.push({ id: 2, type: "tower", x: 26, y: 22, size: 1, hp: 120, maxHp: 160, level: 1 });
  s.buildings.push({ id: 3, type: "oven", x: 19, y: 20, size: 2, hp: 200, maxHp: 200, level: 1 });
  s.buildings.push({ id: 4, type: "fence", x: 28, y: 26, size: 1, hp: 80, maxHp: 80, level: 1 });
  return s;
}
function have(word) {
  var inv = LH.state.inv.letters, tmp = {}, k, out = [];
  for (k in inv) tmp[k] = inv[k];
  word.split("").forEach(function (c) { if (tmp[c] > 0) { tmp[c]--; out.push(true); } else out.push(false); });
  return out;
}
function info(word) {
  var h = have(word), all = h.every(function (x) { return x; }), K = LH.WORDS[word];
  var st = LH.state.done[word] ? "learned" : (all ? "ready" : "missing");
  return { word: word, vi: K.vi, icon: K.icon, kind: K.kind, state: st, have: h, missing: word.split("").map(function (c, i) { return h[i] ? c : "?"; }).join("") };
}
function afford(c) { for (var k in c) if ((LH.state.inv[k] || 0) < c[k]) return false; return true; }

LH.world = LH.world || {
  newGame: function (o) { newState(o); },
  update: function (dt) {
    var s = LH.state; if (!s || s.paused) return; s.t += dt;
    if (s.phase === "build") s.buildLeft = Math.max(0, s.buildLeft - dt);
    if (s.phase === "warning") s.warnLeft = Math.max(0, s.warnLeft - dt);
    if (s.phase === "break") s.breakLeft = Math.max(0, s.breakLeft - dt);
    s.hero.shoutCd = Math.max(0, s.hero.shoutCd - dt); s.hero.homeCd = Math.max(0, s.hero.homeCd - dt); s.bell.cd = Math.max(0, s.bell.cd - dt);
    var q = s.craft.core; if (q.length) { q[0].left -= dt; if (q[0].left <= 0) q.shift(); }
    var h = s.hero;
    if (h.path.length) { var p = h.path[0], dx = p[0] - h.x, dy = p[1] - h.y, d = Math.sqrt(dx * dx + dy * dy); if (d < 0.1) h.path.shift(); else { h.x += dx / d * 5 * dt; h.y += dy / d * 5 * dt; } }
  },
  hasSave: function () { return true; },
  load: function () { newState({ mode: "campaign", levelIndex: 0 }); return true; },
  save: function () { log.push("save"); },
  heroGo: function (x, y) { LH.state.hero.path = [[x + 0.5, y + 0.5]]; log.push("heroGo " + x + "," + y); },
  heroTap: function (x, y) {
    log.push("heroTap " + x + "," + y); LH.state.hero.path = [[x + 0.5, y + 0.5]];
    LH.state.map.npcs.forEach(function (n) { if (Math.floor(n.x) === x && Math.floor(n.y) === y) LH.bus.emit("npc", { id: n.id }); });
  },
  heroHome: function () { LH.state.hero.homeCd = 15; log.push("home"); },
  heroShout: function () { LH.state.hero.shoutCd = 12; log.push("shout"); },
  walkable: function () { return true; },
  buildingAt: function (x, y) { var r = null; LH.state.buildings.forEach(function (b) { if (x >= b.x && x < b.x + b.size && y >= b.y && y < b.y + b.size) r = b; }); return r; },
  wordInfo: function (w) { return info(w); },
  wordList: function () { var lw = LH.state.levelWords; return lw.required.concat(lw.bonus, lw.review).map(info); },
  spellStart: function (w) { var l = w.split(""); l.push("Z", "Q"); return { letters: l.sort(function () { return Math.random() - 0.5; }) }; },
  spellCommit: function (w) { LH.state.done[w] = true; LH.profile.words[w] = true; LH.bus.emit("spell", { word: w }); LH.bus.emit("toast", { text: "Đã học " + w + "!" }); log.push("commit " + w); },
  pin: function (w) { LH.state.pinned = w; LH.bus.emit("pin", { word: w }); },
  exchange: function (g, w) { log.push("exchange " + g.join("") + ">" + w); LH.bus.emit("toast", { text: "Đã đổi " + g.join("") + " lấy " + w }); },
  recipes: function () { return LH.RECIPES.map(function (r) { return { recipe: r, can: afford(r.in), reason: afford(r.in) ? "" : "Thiếu nguyên liệu" }; }); },
  craft: function (id, n) { log.push("craft " + id + "x" + n); LH.state.craft.core.push({ recipe: id, left: 2 }); },
  buildList: function () {
    var out = [];
    for (var t in LH.BUILDINGS) { var d = LH.BUILDINGS[t], un = !d.word || LH.profile.words[d.word] || LH.state.done[d.word]; out.push({ type: t, def: d, unlocked: !!un, can: !!un && afford(d.cost), reason: "" }); }
    return out;
  },
  canPlace: function (t, x, y) { return (x + y) % 5 === 0 ? { ok: false, reason: "Ô này bị chặn" } : { ok: true }; },
  place: function (t, x, y) { log.push("place " + t + " " + x + "," + y); LH.state.buildings.push({ id: 100 + LH.state.buildings.length, type: t, x: x, y: y, size: LH.BUILDINGS[t].size, hp: 100, maxHp: 100, level: 1 }); return true; },
  quickBuild: function (t) { log.push("quick " + t); return true; },
  upgrade: function (id) { log.push("upgrade " + id); },
  repair: function (id) { log.push("repair " + id); },
  repairAll: function () { log.push("repairAll"); },
  demolish: function (id) { log.push("demolish " + id); },
  upgradeCore: function () { log.push("upgradeCore"); },
  ready: function () { LH.state.phase = "warning"; LH.state.warnLeft = 25; LH.state.wave = 1; log.push("ready"); },
  callWave: function () { LH.state.phase = "siege"; log.push("callWave"); },
  bell: function () { LH.state.bell.cd = 90; log.push("bell"); },
  npcInfo: function (id) { var n = LH.state.map.npcs[id - 1]; return { name: n.name, text: n.quest.text, state: n.state, quest: n.quest, word: n.quest.word, choices: n.quest.choices }; },
  npcAccept: function (id) { LH.state.map.npcs[id - 1].state = "active"; log.push("accept " + id); },
  npcTurnIn: function (id) { log.push("turnin " + id); },
  npcAnswer: function (id, i) { log.push("answer " + id + " " + i); }
};

// Render giả: vẽ ô isometric đơn giản để thử chạm
LH.render = LH.render || (function () {
  var cv, g, r = { cam: { x: 0, y: 0, zoom: 1 }, ghost: null };
  r.init = function (c) { cv = c; g = c.getContext("2d"); r.resize(); window.addEventListener("resize", r.resize); };
  r.resize = function () { cv.width = innerWidth; cv.height = innerHeight; };
  r.screenToTile = function (sx, sy) {
    var z = r.cam.zoom, X = (sx - cv.width / 2) / z + r.cam.x, Y = (sy - cv.height / 2) / z + r.cam.y;
    var a = X / 32, b = Y / 16; return { x: (a + b) / 2, y: (b - a) / 2 };
  };
  r.tileToScreen = function (x, y) { var z = r.cam.zoom; return { x: ((x - y) * 32 - r.cam.x) * z + cv.width / 2, y: ((x + y) * 16 - r.cam.y) * z + cv.height / 2 }; };
  r.pan = function (dx, dy) { r.cam.x += dx / r.cam.zoom; r.cam.y += dy / r.cam.zoom; };
  r.zoomAt = function (f) { r.cam.zoom = LH.clamp(r.cam.zoom * f, 0.4, 3); };
  r.centerOn = function (x, y) { r.cam.x = (x - y) * 32; r.cam.y = (x + y) * 16; };
  r.follow = function () { };
  r.drawMinimap = function (g2, w, h) { g2.fillStyle = "#7cc36a"; g2.fillRect(0, 0, w, h); g2.fillStyle = "#e33"; g2.fillRect(w / 2 - 3, h / 2 - 3, 6, 6); };
  r.minimapToTile = function (mx, my) { return { x: mx / 4, y: my / 3 }; };
  r.draw = function () {
    g.fillStyle = "#3d7a4a"; g.fillRect(0, 0, cv.width, cv.height);
    var s = LH.state; if (!s) return;
    var m = s.map, x, y, z = r.cam.zoom;
    for (y = 0; y < m.h; y++) for (x = 0; x < m.w; x++) {
      var p = r.tileToScreen(x, y); if (p.x < -40 || p.y < -40 || p.x > cv.width + 40 || p.y > cv.height + 40) continue;
      g.fillStyle = m.terrain[y * m.w + x] === 6 ? "#4a8fd0" : m.terrain[y * m.w + x] === 2 ? "#2f6b3a" : ((x + y) % 2 ? "#7fc46d" : "#74b863");
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + 32 * z, p.y + 16 * z); g.lineTo(p.x, p.y + 32 * z); g.lineTo(p.x - 32 * z, p.y + 16 * z); g.fill();
    }
    s.buildings.forEach(function (b) { var q = r.tileToScreen(b.x + b.size / 2, b.y + b.size / 2); g.fillStyle = b.type === "core" ? "#d9a441" : "#b86b3c"; g.fillRect(q.x - 14 * z * b.size / 1.2, q.y - 22 * z, 28 * z * b.size / 1.2, 24 * z); });
    var hp = r.tileToScreen(s.hero.x, s.hero.y); g.fillStyle = "#fff"; g.beginPath(); g.arc(hp.x, hp.y, 8 * z, 0, 7); g.fill();
    if (r.ghost) { var gp = r.tileToScreen(r.ghost.x + 0.5, r.ghost.y + 0.5); g.fillStyle = r.ghost.ok ? "rgba(60,220,90,.7)" : "rgba(230,60,50,.7)"; g.fillRect(gp.x - 16 * z, gp.y - 24 * z, 32 * z, 28 * z); }
  };
  return r;
})();
LH.siege = LH.siege || { intel: function () { return [{ type: "grunt", n: 8, counters: ["tower", "flame"], have: true }, { type: "shield", n: 4, counters: ["crossbow", "catapult", "tower"], have: false }, { type: "ram", n: 2, counters: ["flame", "catapult"], have: false }]; } };
LH.audio = LH.audio || { say: function (t) { log.push("say " + t); }, music: function (m) { log.push("music " + m); }, setVolume: function () { }, sfx: function () { } };

// Lệnh điều khiển từ console
window.dev = {
  phase: function (p) { var s = LH.state; s.phase = p; s.warnLeft = 25; s.breakLeft = 15; s.wave = 2; s.waveCount = 4; },
  enemy: function () { LH.state.enemies.push({ id: 9, x: 25, y: 25, state: "walk" }); },
  win: function () { var s = LH.state; s.phase = "won"; s.result = { win: true, stars: 2, coreFrac: 0.72, wordsLearned: ["WOOD", "STONE", "TOWER"] }; LH.bus.emit("won", { stars: 2 }); },
  lose: function () { var s = LH.state; s.phase = "lost"; s.result = { win: false, stars: 0, coreFrac: 0, wordsLearned: ["WOOD"] }; LH.bus.emit("lost", {}); },
  hurt: function () { LH.state.core.hp = 120; },
  log: log
};
})();
