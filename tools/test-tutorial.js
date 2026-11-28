// Bot chơi "Tập xây thành" CHỈ theo khung hướng dẫn (như một bé làm đúng từng câu), kiểm tra đi được tới Lâu đài, có Súng phòng không và Giàn tên lửa (bản 1.8).
// Chạy: node tools/test-tutorial.js [--slow 0.6] [--verbose]
"use strict";
global.window = global;
var path = require("path");
var js = path.join(__dirname, "..", "www", "js");
["core.js", "data.js", "mapgen.js", "world.js", "siege.js"].forEach(function (f) { require(path.join(js, f)); });
var args = process.argv.slice(2), verbose = args.indexOf("--verbose") >= 0;
var slow = 0.6, si = args.indexOf("--slow"); if (si >= 0) slow = parseFloat(args[si + 1]);
var W = LH.world, STEP = 0.1, LIMIT = 3600;

// hồ sơ trống để chắc phần tập không dựa vào từ đã học ở chiến dịch
LH.profile.words = {}; LH.profile.wordbook = {};
LH.store = { get: function (k, d) { return d; }, set: function () { } };

var s = W.newGame({ tutorial: true });
s.hero.speed *= slow;
var stepAt = {}, lastStep = 0, idleT = 0, stuck = 0, t0 = Date.now();

function heroIdle() { return !s.hero.path.length && !s.hero.action; }
function placeType(type) {
  var c = s.core;
  for (var r = 3; r <= 8; r++) for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
    var x = Math.floor(c.x + c.size / 2) + dx, y = Math.floor(c.y + c.size / 2) + dy;
    if (W.canPlace(type, x, y).ok) return W.quickBuild(type, x, y);
  }
  return { ok: false, reason: "không có chỗ đặt " + type };
}
function act(g) {
  if (g.button === "bWords") { var r = W.spellCommit(s.pinned); if (!r.ok) console.log("  ghép lỗi:", r.reason); return; }
  if (g.button === "bCraft") { W.craft(g.tab === "oven" ? "brick" : "plank", 1); return; }
  if (g.button === "bBuild") { var rb = placeType(g.build || "oven"); if (!rb.ok) console.log("  xây " + g.build + " lỗi:", rb.reason); return; }
  if (g.evolve && g.bld && !g.home) { var re = W.quickEvolve(g.bld); if (!re.ok) console.log("  hóa khí cụ lỗi:", re.reason); return; }
  if (g.button === "home") { W.heroHome(); return; }
  if (!g.target) return;
  var c = s.core, onCore = Math.abs(g.target.x - (c.x + c.size / 2)) < 0.01 && Math.abs(g.target.y - (c.y + c.size / 2)) < 0.01;
  if (onCore && g.home) { if (heroIdle()) W.heroGo(Math.floor(c.x + c.size / 2), c.y + c.size); return; }
  if (onCore) {
    if (/Nâng/.test(g.text) && !s.pendingCore) { var rc = W.quickCore(); if (!rc.ok) console.log("  nâng lõi lỗi:", rc.reason); }
    return;
  }
  if (!heroIdle()) return;
  var tx = Math.floor(g.target.x), ty = Math.floor(g.target.y), id = s.map.nodeAt[ty * s.map.w + tx];
  if (id >= 0) W.heroTap(tx, ty); else W.heroGo(tx, ty);
}

var actT = 0;
while (s.t < LIMIT && s.phase !== "won") {
  W.update(STEP);
  var g = s.guide;
  if (g && g.step !== lastStep) {
    stepAt[g.step] = stepAt[g.step] || s.t;
    if (verbose || g.step < lastStep) console.log((g.step < lastStep ? "  ⚠ LÙI " : "") + "t=" + s.t.toFixed(0) + "s bước " + g.step + "/" + g.total + ": " + g.text.slice(0, 110));
    lastStep = g.step;
  }
  actT -= STEP;
  if (g && actT <= 0) { actT = 0.5; act(g); }
}
var ok = s.phase === "won" && s.coreLevel >= 2 && s.buildings.some(function (b) { return b.type === "flak"; }) && s.buildings.some(function (b) { return b.type === "rocket"; });
console.log((ok ? "XONG" : "CHƯA XONG") + " · thời gian chơi " + Math.round(s.t) + "s (" + (s.t / 60).toFixed(1) + " phút) · lõi: " + LH.CORE_LEVELS[s.coreLevel].name +
  " · từ: " + Object.keys(s.done).join(" ") + " · hồ sơ ghi từ: " + Object.keys(LH.profile.words).length + " · máy chạy " + (Date.now() - t0) + "ms");
var steps = Object.keys(stepAt).map(Number).sort(function (a, b) { return a - b; });
console.log("Mốc bước (giây): " + steps.map(function (k) { return k + "@" + Math.round(stepAt[k]); }).join(" "));
if (!ok && s.guide) console.log("Kẹt ở: bước " + s.guide.step + ": " + s.guide.text);
console.log("Kho cuối: gỗ " + s.inv.wood + ", đá " + s.inv.stone + ", sét " + s.inv.clay + ", gạch " + s.inv.brick + ", ván " + s.inv.plank + ", khối " + s.inv.block);
process.exit(ok ? 0 : 1);
