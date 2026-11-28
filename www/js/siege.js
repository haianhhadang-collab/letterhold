// Letterhold – Thành Chữ · siege.js
// Module công thành: sinh lính theo đợt, flow field (Dijkstra ngược từ lõi), di chuyển, tấn công, khí cụ bắn,
// đạn, sát thương, cháy, làm chậm, quân mình (lính gác/người máy), bẫy, hào, thợ đào, tháp công thành, phi thuyền,
// boss, rơi chữ, kỹ năng anh hùng (Hô xung phong, Chuông thành), pha công thành → nghỉ → thắng/thua.
// Script thường, cú pháp Chrome 83 (không ?. ?? ||= class field .at replaceAll). Gắn vào window.LH.siege.
"use strict";
(function () {
  var LH = window.LH;

  // ---------- Hằng số ----------
  var DX = [1, -1, 0, 0, 1, 1, -1, -1];
  var DY = [0, 0, 1, -1, 1, -1, 1, -1];
  var DL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
  var OPP = [1, 0, 3, 2, 7, 6, 5, 4];
  var HASH = 4;                 // spatial hash 4×4 ô
  var FLOW_MIN_GAP = 0.25;      // tính lại flow field tối đa 1 lần / 0,25 s
  var RANDOM_LETTERS = "ABCDEFGHIKLMNOPRSTUVWY"; // bỏ J Q X Z

  // Khắc chế (theo GDD §6.2; thêm máy bắn đá cho xe tăng vì data.js cho blast ×1,5 với giáp sắt)
  var COUNTERS = {
    grunt: ["tower", "trap"],
    wolf: ["trap", "guardpost"],
    shield: ["catapult", "crossbow"],
    ram: ["flame", "catapult"],
    sapper: ["moat", "guardpost"],
    slinger: ["catapult", "rocket"],
    balloon: ["tower", "flak", "crossbow", "rocket"],
    siegetower: ["flame", "catapult"],
    healer: ["crossbow", "cannon"],
    tank: ["cannon", "laser", "catapult"],
    bees: ["flak", "laser", "tower"],
    airship: ["flak", "rocket", "laser"],
    boss1: ["catapult", "crossbow", "cannon"],
    boss2: ["laser", "rocket", "cannon"]
  };
  var SHOT_KIND = { tower: "arrow", catapult: "stone", flame: "fire", crossbow: "bolt", cannon: "cannon", rocket: "rocket", laser: "laser", flak: "bolt" };
  var DTYPE_KIND = { pierce: "arrow", blast: "stone", fire: "fire", energy: "laser" };
  var SHOT_SPEED = { arrow: 14, bolt: 18, fire: 9, rocket: 10, laser: 60 };

  var WALK = new Float32Array(32);
  (function () { for (var i = 0; i < LH.TERRAIN_INFO.length; i++) WALK[i] = LH.TERRAIN_INFO[i].walk; })();

  function now() { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }

  // ---------- Trạng thái nội bộ module ----------
  var S = null;                 // LH.state hiện hành
  var F = null;                 // flow field
  var simT = 0, lastFlowT = -1e9;
  var bmap = new Map();         // id công trình → công trình
  var eMap = new Map();         // id địch → địch
  var queues = [], qTimers = [], qPos = [];
  var pending = [];             // địch mới tạo trong lúc duyệt (thả quân, gọi thêm)
  var projPool = [];
  var rng = Math.random;
  var endlessCache = {};
  var heapI = null, heapK = null, heapN = 0, popKey = 0;
  var hW = 0, hH = 0, hHead = null, hNext = new Int32Array(256);
  var obsCache = {};
  var sepX = 0, sepY = 0;
  var OPT = { armorPen: 0, noFlash: false };
  var NOFLASH = { armorPen: 0, noFlash: true };
  var hitIds = [];              // mảng tạm (laser nảy, hơi thở rồng)
  var coreCX = 0, coreCY = 0;

  function reset(st) {
    S = st; F = null; simT = 0; lastFlowT = -1e9;
    bmap.clear(); eMap.clear();
    queues = []; qTimers = []; qPos = []; pending.length = 0; endlessCache = {};
    rng = LH.rng((((st && st.seed) | 0) ^ 0x5eed1) >>> 0 || 1);
    if (st && st.enemies) for (var i = 0; i < st.enemies.length; i++) eMap.set(st.enemies[i].id, st.enemies[i]);
  }
  function ensure() {
    var st = LH.state;
    if (st !== S) reset(st);
    if (!st) return null;
    if (!st.enemies) st.enemies = [];
    if (!st.allies) st.allies = [];
    if (!st.projectiles) st.projectiles = [];
    if (!st.bell) st.bell = { cd: 0, active: 0 };
    return st;
  }

  function isEndless() { return S && S.mode === "endless"; }
  function totalWaves() { return (S.level && S.level.waves) ? S.level.waves.length : 0; }
  function emit(n, d) { LH.bus.emit(n, d); }
  function setPhase(p) { if (S.phase === p) return; S.phase = p; emit("phase", { phase: p }); }

  // ---------- Công trình ----------
  function indexBuildings() {
    bmap.clear();
    var bs = S.buildings || [];
    for (var i = 0; i < bs.length; i++) bmap.set(bs[i].id, bs[i]);
    var c = S.core;
    if (c) { bmap.set(c.id, c); coreCX = c.x + (c.size || 3) / 2; coreCY = c.y + (c.size || 3) / 2; }
  }
  function bdef(b) { return LH.BUILDINGS[b.type]; }
  // Vật cản = công trình còn máu, không phải hào/bẫy (lính phải đập mới qua). Lõi luôn là vật cản.
  function isObs(b) {
    if (!b || b.hp <= 0) return false;
    var o = obsCache[b.type];
    if (o === undefined) {
      var d = LH.BUILDINGS[b.type];
      o = !d || !(d.trap || d.slow || d.passable || d.indestructible);
      obsCache[b.type] = o;
    }
    return o;
  }
  function inCore(tx, ty) {
    var c = S.core; if (!c) return false;
    var s = c.size || 3;
    return tx >= c.x && ty >= c.y && tx < c.x + s && ty < c.y + s;
  }
  function bAtIdx(i) {
    var occ = S.occ; if (!occ) return null;
    var id = occ[i]; if (id < 0) return null;
    return bmap.get(id) || null;
  }
  function obstacleAt(tx, ty) {
    var w = S.map.w;
    if (tx < 0 || ty < 0 || tx >= w || ty >= S.map.h) return null;
    if (inCore(tx, ty)) return S.core;
    var b = bAtIdx(ty * w + tx);
    return isObs(b) ? b : null;
  }
  function bcx(b) { return b.x + (b.size || 1) / 2; }
  function bcy(b) { return b.y + (b.size || 1) / 2; }
  function distRect(px, py, b) {
    var s = b.size || 1, dx = 0, dy = 0;
    if (px < b.x) dx = b.x - px; else if (px > b.x + s) dx = px - b.x - s;
    if (py < b.y) dy = b.y - py; else if (py > b.y + s) dy = py - b.y - s;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function hurtBuilding(b, amt, dtype) {
    if (!b || b.hp <= 0 || amt <= 0) return;
    var W = LH.world;
    if (W && W.damageBuilding) { W.damageBuilding(b, amt, dtype); return; }
    // Dự phòng khi world.js chưa có (để test): tự trừ máu, tự phá.
    b.hp -= amt; b.flash = 0.15;
    if (b === S.core) { if (b.hp < 0) b.hp = 0; emit("coreHit", { hp: b.hp, maxHp: b.maxHp }); return; }
    if (b.hp <= 0) {
      b.hp = 0;
      var bs = S.buildings, i = bs.indexOf(b);
      if (i >= 0) bs.splice(i, 1);
      var s = b.size || 1, w = S.map.w;
      if (S.occ) for (var yy = b.y; yy < b.y + s; yy++) for (var xx = b.x; xx < b.x + s; xx++) if (S.occ[yy * w + xx] === b.id) S.occ[yy * w + xx] = -1;
      S.flowDirty = true;
      emit("destroyed", { id: b.id, type: b.type, x: b.x, y: b.y });
    }
  }

  // ---------- Flow field ----------
  function allocField(w, h) {
    var N = w * h;
    F = {
      w: w, h: h,
      cost: new Float32Array(N), open: new Uint8Array(N),
      tcost: new Float32Array(N), topen: new Uint8Array(N),
      dist: new Float32Array(N), dir: new Int8Array(N),      // lớp đi bộ
      tdist: new Float32Array(N), tdir: new Int8Array(N),    // lớp thợ đào
      inside: new Uint8Array(N), q: new Int32Array(N),
      version: 0, ms: 0, farIdx: -1
    };
    heapI = new Int32Array(N * 8 + 64); heapK = new Float32Array(N * 8 + 64);
    hW = Math.ceil(w / HASH); hH = Math.ceil(h / HASH); hHead = new Int32Array(hW * hH);
  }
  function hpush(i, k) {
    var n = heapN++;
    while (n > 0) { var p = (n - 1) >> 1; if (heapK[p] <= k) break; heapI[n] = heapI[p]; heapK[n] = heapK[p]; n = p; }
    heapI[n] = i; heapK[n] = k;
  }
  function hpop() {
    var top = heapI[0]; popKey = heapK[0]; heapN--;
    if (heapN > 0) {
      var li = heapI[heapN], lk = heapK[heapN], n = 0;
      for (;;) {
        var c = 2 * n + 1; if (c >= heapN) break;
        if (c + 1 < heapN && heapK[c + 1] < heapK[c]) c++;
        if (heapK[c] >= lk) break;
        heapI[n] = heapI[c]; heapK[n] = heapK[c]; n = c;
      }
      heapI[n] = li; heapK[n] = lk;
    }
    return top;
  }
  // Dijkstra ngược từ các ô lõi. Đi từ u sang v tốn cost[v] × độ dài bước. Đi chéo chỉ khi hai ô kề vuông góc đều "open".
  function dijkstra(cost, open, dist, dir) {
    var w = F.w, h = F.h, c = S.core;
    dist.fill(Infinity); dir.fill(-1); heapN = 0;
    if (!c) return;
    var s = c.size || 3;
    for (var yy = c.y; yy < c.y + s; yy++) for (var xx = c.x; xx < c.x + s; xx++) {
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      var si = yy * w + xx; dist[si] = 0; hpush(si, 0);
    }
    while (heapN > 0) {
      var v = hpop(), dv = popKey;
      if (dv > dist[v]) continue;
      var vx = v % w, vy = (v - vx) / w, cv = cost[v];
      for (var k = 0; k < 8; k++) {
        var ux = vx + DX[k], uy = vy + DY[k];
        if (ux < 0 || uy < 0 || ux >= w || uy >= h) continue;
        var u = uy * w + ux;
        if (cost[u] === Infinity) continue;
        if (k >= 4 && (!open[uy * w + vx] || !open[vy * w + ux])) continue;
        var nd = dv + cv * DL[k];
        if (nd < dist[u]) { dist[u] = nd; dir[u] = OPP[k]; hpush(u, nd); }
      }
    }
  }
  // Vùng "trong thành": các ô trống đi được nối (4 hướng) với lõi mà không qua công trình chặn.
  function insideMask() {
    var w = F.w, h = F.h, ins = F.inside, open = F.open, q = F.q, qh = 0, qt = 0, c = S.core;
    ins.fill(0);
    if (!c) return;
    var s = c.size || 3;
    for (var yy = c.y - 1; yy <= c.y + s; yy++) for (var xx = c.x - 1; xx <= c.x + s; xx++) {
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || inCore(xx, yy)) continue;
      var i = yy * w + xx;
      if (open[i] && !ins[i]) { ins[i] = 1; q[qt++] = i; }
    }
    while (qh < qt) {
      var v = q[qh++], vx = v % w, vy = (v - vx) / w;
      for (var k = 0; k < 4; k++) {
        var ux = vx + DX[k], uy = vy + DY[k];
        if (ux < 0 || uy < 0 || ux >= w || uy >= h) continue;
        var u = uy * w + ux;
        if (!ins[u] && open[u]) { ins[u] = 1; q[qt++] = u; }
      }
    }
  }
  function computeFlow() {
    var t0 = now(), map = S.map, w = map.w, h = map.h, N = w * h;
    if (!F || F.w !== w || F.h !== h) allocField(w, h);
    indexBuildings();
    var ter = map.terrain, occ = S.occ;
    var cost = F.cost, open = F.open, tcost = F.tcost, topen = F.topen;
    for (var i = 0; i < N; i++) {
      var wk = WALK[ter[i]];
      if (wk <= 0) { cost[i] = Infinity; tcost[i] = Infinity; open[i] = 0; topen[i] = 0; continue; }
      var base = 1 / wk, c = base, tc = base, op = 1, top = 1;
      var id = occ ? occ[i] : -1;
      if (id >= 0) {
        var b = bmap.get(id);
        if (b) {
          var d = LH.BUILDINGS[b.type];
          if (d && d.slow) { c = base / Math.max(0.1, 1 - d.slow); if (d.stopsSapper) { tc = Infinity; top = 0; } }
          else if (isObs(b)) { c = base + b.hp / 40; op = 0; }
        }
      }
      cost[i] = c; tcost[i] = tc; open[i] = op; topen[i] = top;
    }
    var core = S.core;
    if (core) {
      var s = core.size || 3;
      for (var yy = core.y; yy < core.y + s; yy++) for (var xx = core.x; xx < core.x + s; xx++) {
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        var ci = yy * w + xx; cost[ci] = 1; tcost[ci] = 1; open[ci] = 0; topen[ci] = 0;
      }
    }
    dijkstra(cost, open, F.dist, F.dir);
    dijkstra(tcost, topen, F.tdist, F.tdir);
    insideMask();
    F.farIdx = -1; F.version++;
    F.ms = now() - t0;
    S.flowDirty = false; lastFlowT = simT;
  }
  function needFlow() {
    if (!F || F.w !== S.map.w || F.h !== S.map.h) return true;
    return S.flowDirty && (simT - lastFlowT >= FLOW_MIN_GAP);
  }

  // ---------- Spatial hash (chỉ số trong S.enemies) ----------
  function buildHash() {
    var en = S.enemies, n = en.length;
    if (hNext.length < n) hNext = new Int32Array(n * 2 + 16);
    hHead.fill(-1);
    for (var i = 0; i < n; i++) {
      var e = en[i]; if (e.state === "dead") continue;
      var hx = Math.floor(e.x / HASH), hy = Math.floor(e.y / HASH);
      if (hx < 0) hx = 0; else if (hx >= hW) hx = hW - 1;
      if (hy < 0) hy = 0; else if (hy >= hH) hy = hH - 1;
      var c = hy * hW + hx; hNext[i] = hHead[c]; hHead[c] = i;
    }
  }

  // ---------- Địch ----------
  function makeEnemy(type, x, y, gate) {
    var d = LH.ENEMIES[type]; if (!d) return null;
    var e = {
      id: LH.uid(), type: type, x: x, y: y, hp: d.hp, maxHp: d.hp, speed: d.speed,
      slowT: 0, slowMul: 1, burnT: 0, burnDps: 0, burnAcc: 0, burnTick: 0,
      cd: 0.2 + rng() * 0.4, state: d.tunnel ? "tunnel" : "walk", targetId: -1, tgtKind: "",
      fly: !!d.fly, carrying: d.carrier ? d.carrier.n : 0, phase: 0, hitFlash: 0, gate: gate,
      vx: 0, vy: 0, armor: d.armor, retT: 0, healT: d.heal ? d.heal.every : 0, summoned: false,
      leaveT: 0, trapId: -1, stuckT: 0, lx: x, ly: y, face: 1, boss: !!d.boss, quietT: 0
    };
    pending.push(e); eMap.set(e.id, e);
    emit("spawn", { id: e.id, type: type });
    return e;
  }
  function flushPending() {
    if (!pending.length) return;
    for (var i = 0; i < pending.length; i++) S.enemies.push(pending[i]);
    pending.length = 0;
  }
  function killEnemy(e) {
    if (e.state === "dead") return;
    e.state = "dead"; e.hp = 0;
    emit("enemyDie", { id: e.id, type: e.type, x: e.x, y: e.y });
    var d = LH.ENEMIES[e.type];
    var ch = (d && d.drop ? d.drop : 0) * (LH.RULES.enemyDropChance == null ? 1 : LH.RULES.enemyDropChance);
    if (ch > 0 && rng() < ch) dropLetter(e);
  }
  function removeSilent(e) { e.state = "dead"; e.gone = true; e.hp = 0; }
  function dropLetter(e) {
    var W = LH.world; if (!W || !W.addLetter) return;
    var c = null;
    if (W.neededLetter) { try { c = W.neededLetter(); } catch (err) { c = null; } }
    if (!c) c = RANDOM_LETTERS.charAt(Math.floor(rng() * RANDOM_LETTERS.length));
    W.addLetter(c, e.x, e.y);
  }
  function damageEnemy(e, amt, dtype, opts) {
    if (!e || e.state === "dead" || !(amt > 0)) return 0;
    e.quietT = 0;
    var ar = LH.ARMOR[e.armor] || LH.ARMOR.normal;
    var m = ar[dtype]; if (m === undefined) m = 1;
    var pen = opts && opts.armorPen ? opts.armorPen : 0;
    if (pen > 0 && m < 1) m = 1 - (1 - m) * (1 - pen);
    if (e.fly) { var ab = LH.AIR_BONUS[dtype]; if (ab) m *= ab; }
    var dmg = amt * m;
    if (dmg <= 0) return 0;
    e.hp -= dmg;
    if (!(opts && opts.noFlash)) { e.hitFlash = 0.12; emit("hit", { id: e.id, dmg: Math.round(dmg), x: e.x, y: e.y }); }
    if (e.hp <= 0) killEnemy(e);
    return dmg;
  }
  function applySlow(e, mul, dur) {
    if (mul < 0.5) mul = 0.5;
    if (e.slowT > 0 && e.slowMul < mul) return;      // làm chậm yếu hơn không đè, không cộng dồn
    e.slowMul = mul; if (dur > e.slowT) e.slowT = dur;
  }
  function applyBurn(e, dps, dur) {
    if (e.burnT <= 0 || dps > e.burnDps) e.burnDps = dps;
    if (dur > e.burnT) e.burnT = dur;
  }
  function slowF(e, moatMul) {
    var m = e.slowT > 0 ? e.slowMul : 1;
    if (moatMul < m) m = moatMul;
    return m < 0.5 ? 0.5 : m;
  }

  // Ô trống gần một điểm (cho thả quân, gọi thêm, trồi lên, hạ cánh).
  // insideOnly: chỉ ô "trong thành"; refDist: chỉ ô có flow dist nhỏ hơn (gần lõi hơn); center/R: vùng tìm.
  var cand = [];
  function findCells(cx, cy, R, n, insideOnly, refDist, sx, sy) {
    var w = F.w, h = F.h, x0 = Math.floor(cx), y0 = Math.floor(cy);
    cand.length = 0;
    for (var yy = y0 - R; yy <= y0 + R; yy++) {
      if (yy < 0 || yy >= h) continue;
      for (var xx = x0 - R; xx <= x0 + R; xx++) {
        if (xx < 0 || xx >= w || inCore(xx, yy)) continue;
        var i = yy * w + xx;
        if (!F.open[i]) continue;
        if (insideOnly && !F.inside[i]) continue;
        if (refDist !== Infinity && !(F.dist[i] < refDist)) continue;
        var ddx = xx + 0.5 - sx, ddy = yy + 0.5 - sy;
        cand.push(i, ddx * ddx + ddy * ddy);
      }
    }
    var out = [];
    var m = cand.length / 2;
    for (var k = 0; k < n && k < m; k++) {
      var best = -1, bs = Infinity;
      for (var j = 0; j < m; j++) { var sc = cand[j * 2 + 1]; if (sc < bs) { bs = sc; best = j; } }
      if (best < 0) break;
      out.push(cand[best * 2]); cand[best * 2 + 1] = Infinity;
    }
    return out;
  }
  function spawnAround(type, n, cells, fx, fy, gate) {
    var w = F.w;
    for (var i = 0; i < n; i++) {
      var x = fx, y = fy;
      if (cells.length) { var c = cells[i % cells.length]; x = (c % w) + 0.5; y = Math.floor(c / w) + 0.5; }
      x += (rng() - 0.5) * 0.4; y += (rng() - 0.5) * 0.4;
      var e = makeEnemy(type, x, y, gate);
      if (e && e.state === "tunnel") e.state = "walk";
    }
  }
  function relocateFree(e) {
    if (!blockedAt(e.x, e.y, false)) return;
    var cells = findCells(e.x, e.y, 6, 1, false, Infinity, e.x, e.y);
    if (cells.length) { e.x = (cells[0] % F.w) + 0.5; e.y = Math.floor(cells[0] / F.w) + 0.5; }
  }

  // Va chạm mặt đất: địa hình không đi được, lõi, công trình chặn (đồng minh đi qua được cổng thành của mình)
  function blockedAt(x, y, ally) {
    var map = S.map, tx = Math.floor(x), ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return true;
    var i = ty * map.w + tx;
    if (WALK[map.terrain[i]] <= 0) return true;
    if (inCore(tx, ty)) return true;
    var b = bAtIdx(i);
    if (b && isObs(b)) { if (ally) { var d = bdef(b); if (d && d.friendlyPass) return false; } return true; }
    return false;
  }
  function blockedTunnel(x, y) {
    var tx = Math.floor(x), ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= F.w || ty >= F.h) return true;
    if (inCore(tx, ty)) return true;
    return F.tcost[ty * F.w + tx] === Infinity;
  }
  function moveGround(o, mx, my, ally, tunnel) {
    var R = 0.22;
    var cb = tunnel ? blockedTunnel(o.x, o.y) : blockedAt(o.x, o.y, ally);
    var nx = o.x + mx, ny = o.y + my;
    if (!cb) {
      var px = nx + (mx > 0 ? R : mx < 0 ? -R : 0);
      if (tunnel ? blockedTunnel(px, o.y) : blockedAt(px, o.y, ally)) nx = o.x;
      var py = ny + (my > 0 ? R : my < 0 ? -R : 0);
      if (tunnel ? blockedTunnel(nx, py) : blockedAt(nx, py, ally)) ny = o.y;
    }
    var map = S.map;
    if (nx < 0.05) nx = 0.05; else if (nx > map.w - 0.05) nx = map.w - 0.05;
    if (ny < 0.05) ny = 0.05; else if (ny > map.h - 0.05) ny = map.h - 0.05;
    o.x = nx; o.y = ny;
  }
  function separation(e) {
    sepX = 0; sepY = 0;
    var hx = Math.floor(e.x / HASH), hy = Math.floor(e.y / HASH), en = S.enemies;
    for (var cy = hy - 1; cy <= hy + 1; cy++) {
      if (cy < 0 || cy >= hH) continue;
      for (var cx = hx - 1; cx <= hx + 1; cx++) {
        if (cx < 0 || cx >= hW) continue;
        for (var j = hHead[cy * hW + cx]; j >= 0; j = hNext[j]) {
          var o = en[j];
          if (o === e || o.state === "dead" || o.fly !== e.fly || (o.state === "tunnel") !== (e.state === "tunnel")) continue;
          var dx = e.x - o.x, dy = e.y - o.y, d2 = dx * dx + dy * dy;
          if (d2 >= 0.36) continue;
          if (d2 < 1e-6) { dx = ((e.id * 7) % 11) / 11 - 0.5; dy = ((e.id * 13) % 7) / 7 - 0.5; d2 = dx * dx + dy * dy + 1e-6; }
          var d = Math.sqrt(d2), p = (0.6 - d) / 0.6;
          sepX += dx / d * p; sepY += dy / d * p;
        }
      }
    }
  }
  function steer(o, tx, ty, spd, dt) {
    var dx = tx - o.x, dy = ty - o.y, d = Math.sqrt(dx * dx + dy * dy);
    var vx = 0, vy = 0;
    if (d > 1e-4) { vx = dx / d * spd; vy = dy / d * spd; }
    var k = dt * 10; if (k > 1) k = 1;
    o.vx += (vx - o.vx) * k; o.vy += (vy - o.vy) * k;
    if (o.vx > 0.05) o.face = 1; else if (o.vx < -0.05) o.face = -1;
  }
  function brake(o, dt) { var k = dt * 10; if (k > 1) k = 1; o.vx -= o.vx * k; o.vy -= o.vy * k; }

  // Đi theo hướng giảm dần của field (nhìn trước 2 ô để rẽ mượt)
  function fieldTarget(e, dirArr, openArr) {
    var w = F.w, cx = Math.floor(e.x), cy = Math.floor(e.y);
    if (cx < 0) cx = 0; else if (cx >= w) cx = w - 1;
    if (cy < 0) cy = 0; else if (cy >= F.h) cy = F.h - 1;
    var k = dirArr[cy * w + cx];
    if (k < 0) { sepX = coreCX; sepY = coreCY; return false; }
    var nx = cx + DX[k], ny = cy + DY[k], tx = nx + 0.5, ty = ny + 0.5;
    var ni = ny * w + nx, k2 = dirArr[ni];
    if (k2 >= 0 && openArr[ni]) {
      var n2i = (ny + DY[k2]) * w + nx + DX[k2];
      if (openArr[n2i]) { tx = (tx + nx + DX[k2] + 0.5) * 0.5; ty = (ty + ny + DY[k2] + 0.5) * 0.5; }
    }
    sepX = tx; sepY = ty; return true;
  }

  function allyNear(x, y, reach) {
    var al = S.allies, best = null, bd = reach;
    for (var i = 0; i < al.length; i++) {
      var a = al[i]; if (a.hp <= 0) continue;
      var d = LH.dist(x, y, a.x, a.y);
      if (d <= bd) { bd = d; best = a; }
    }
    return best;
  }
  function allyById(id) {
    var al = S.allies;
    for (var i = 0; i < al.length; i++) if (al[i].id === id) return al[i];
    return null;
  }
  function hurtAlly(a, amt) {
    if (!a || a.hp <= 0) return;
    a.hp -= amt; a.hitFlash = 0.12;
    if (a.hp < 0) a.hp = 0;
  }

  // Tấn công công trình (cả hơi thở rồng)
  function attackBuilding(e, d, b) {
    if (d.breath) { breath(e, d, b); return; }
    if (d.atk > 0) hurtBuilding(b, d.atk, "melee");
  }
  function breath(e, d, b) {
    var tx = bcx(b), ty = bcy(b), dx = tx - e.x, dy = ty - e.y, L = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= L; dy /= L;
    var len = d.breath.len, amt = d.breath.dps * (d.rate || 1);
    emit("shoot", { kind: "fire", x: e.x, y: e.y, tx: e.x + dx * len, ty: e.y + dy * len });
    hurtBuilding(b, d.atk, "fire");
    hitIds.length = 0; hitIds.push(b.id);
    for (var s = 0.5; s <= len + 0.01; s += 0.5) {
      var px = e.x + dx * s, py = e.y + dy * s, o = obstacleAt(Math.floor(px), Math.floor(py));
      if (o && hitIds.indexOf(o.id) < 0) { hitIds.push(o.id); hurtBuilding(o, amt, "fire"); }
    }
    var al = S.allies;
    for (var i = 0; i < al.length; i++) {
      var a = al[i]; if (a.hp <= 0) continue;
      var ax = a.x - e.x, ay = a.y - e.y, along = ax * dx + ay * dy;
      if (along < 0 || along > len) continue;
      var perp = Math.abs(ax * dy - ay * dx);
      if (perp <= 0.8) hurtAlly(a, amt);
    }
  }

  function enemyShot(e, kind, tx, ty, tgtKind, tid, dmg, arc) {
    var p = projPool.pop() || {};
    var dx = tx - e.x, dy = ty - e.y, dd = Math.sqrt(dx * dx + dy * dy);
    p.id = LH.uid(); p.kind = kind; p.x = e.x; p.y = e.y; p.z = 0.5; p.sx = e.x; p.sy = e.y; p.tx = tx; p.ty = ty;
    p.t = 0; p.dur = arc ? 0.6 + dd * 0.08 : Math.max(0.08, dd / 9);
    p.vx = dx / p.dur; p.vy = dy / p.dur;
    p.dmg = dmg; p.dtype = "blast"; p.splash = 0; p.targetId = tid; p.fromId = e.id; p.arc = !!arc;
    p.homing = tgtKind === "a"; p.enemy = true; p.tgtKind = tgtKind;
    p.burnDps = 0; p.burnDur = 0; p.pierceN = 0; p.armorPen = 0; p.air = false; p.ground = true; p.dead = false;
    S.projectiles.push(p);
    emit("shoot", { kind: kind, x: e.x, y: e.y, tx: tx, ty: ty });
  }

  // Chống giằng co (tổng đạo diễn thêm): lính đánh xa đứng ngoài tầm mọi tháp quá 25 giây mà không bị trúng đòn thì tiến sát (tầm 3)
  function effRange(e, d) { return e.quietT > 25 ? Math.min(d.range, 3) : d.range; }
  function pickRanged(e, d) {
    var best = null, bd = effRange(e, d), bs = S.buildings, kind = "b";
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i]; if (!isObs(b)) continue;
      var dd = distRect(e.x, e.y, b);
      if (dd <= bd) { bd = dd; best = b; }
    }
    if (S.core && S.core.hp > 0 && distRect(e.x, e.y, S.core) <= bd) { best = S.core; bd = distRect(e.x, e.y, S.core); }
    if (d.target === "any") {
      var a = allyNear(e.x, e.y, bd);
      if (a) { e.targetId = a.id; e.tgtKind = "a"; return; }
    }
    e.targetId = best ? best.id : -1; e.tgtKind = best ? "b" : "";
  }

  function dropCarrier(e, d, nearB) {
    var c = d.carrier, cells;
    var w = F.w, ci = Math.floor(e.y) * w + Math.floor(e.x);
    if (c.at === "inside") cells = findCells(coreCX, coreCY, 5, c.n, true, Infinity, e.x, e.y);
    else {
      var ref = (ci >= 0 && ci < F.dist.length) ? F.dist[ci] : Infinity;
      var fx = nearB ? bcx(nearB) : e.x, fy = nearB ? bcy(nearB) : e.y;
      cells = findCells(fx, fy, 6, c.n, true, ref, fx, fy);
      if (!cells.length) cells = findCells(e.x, e.y, 3, c.n, false, Infinity, e.x, e.y);
    }
    spawnAround(c.unit, c.n, cells, e.x, e.y, e.gate);
    e.carrying = 0; e.state = "leave"; e.leaveT = 15; e.targetId = -1;
    emit("toast", { text: (d.name || e.type) + " thả quân!", kind: "warn" });
  }

  function trapCheck(e, b, bd) {
    if (e.trapId === b.id) return;
    e.trapId = b.id;
    if (b.trapUses === undefined || b.trapUses === null) b.trapUses = bd.trap.uses;
    if (b.trapUses <= 0) return;
    b.trapUses--; b.flash = 0.2;
    damageEnemy(e, bd.trap.dmg, bd.trap.dtype || "crush");
    if (b.trapUses <= 0) b.rearmT = bd.trap.rearm;
  }

  function updEnemy(e, dt) {
    var d = LH.ENEMIES[e.type];
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) { e.slowT = 0; e.slowMul = 1; } }
    if (e.burnT > 0) {
      e.burnT -= dt;
      var dealt = damageEnemy(e, e.burnDps * dt, "fire", NOFLASH);
      e.burnAcc += dealt; e.burnTick -= dt;
      if (e.burnTick <= 0) { e.burnTick = 0.5; if (e.burnAcc >= 1) { emit("hit", { id: e.id, dmg: Math.round(e.burnAcc), x: e.x, y: e.y, burn: true }); e.burnAcc = 0; } }
      if (e.burnT <= 0) { e.burnT = 0; e.burnDps = 0; }
      if (e.state === "dead") return;
    }
    if (d.heal) {
      e.healT -= dt;
      if (e.healT <= 0) { e.healT = d.heal.every; healAround(e, d.heal); }
    }
    if (d.summon && !e.summoned && e.hp <= d.summon.atHp * e.maxHp) {
      e.summoned = true;
      var cells = findCells(e.x, e.y, 3, d.summon.n, false, Infinity, e.x, e.y);
      spawnAround(d.summon.unit, d.summon.n, cells, e.x, e.y, e.gate);
      emit("toast", { text: d.name + " gọi thêm quân!", kind: "warn" });
    }
    if (d.phases) {
      var fr = e.hp / e.maxHp, ph = 0;
      for (var pi = d.phases.length - 1; pi > 0; pi--) if (fr <= d.phases[pi]) { ph = pi; break; }
      if (ph > e.phase) { e.phase = ph; emit("toast", { text: d.name + " nổi giận! (giai đoạn " + (ph + 1) + ")", kind: "boss" }); }
      if (d.landAt && e.fly && fr <= d.landAt) {
        e.fly = false; e.state = "walk"; relocateFree(e);
        emit("toast", { text: d.name + " hạ cánh!", kind: "boss" });
      }
    }
    if (e.state === "leave") { updLeave(e, d, dt); return; }
    if (e.fly) updFly(e, d, dt);
    else if (e.state === "tunnel") updTunnel(e, d, dt);
    else updGround(e, d, dt);
  }

  function healAround(e, hl) {
    var en = S.enemies, r2 = hl.radius * hl.radius;
    for (var i = 0; i < en.length; i++) {
      var o = en[i]; if (o.state === "dead" || o.hp >= o.maxHp) continue;
      var dx = o.x - e.x, dy = o.y - e.y;
      if (dx * dx + dy * dy <= r2) { o.hp += hl.amt; if (o.hp > o.maxHp) o.hp = o.maxHp; }
    }
  }

  function updLeave(e, d, dt) {
    e.leaveT -= dt;
    var g = gatePos(e.gate);
    if (e.leaveT <= 0 || LH.dist(e.x, e.y, g.x, g.y) < 1) { removeSilent(e); return; }
    var spd = d.speed * slowF(e, 1);
    steer(e, g.x, g.y, spd, dt);
    if (e.fly) { e.x += e.vx * dt; e.y += e.vy * dt; }
    else moveGround(e, e.vx * dt, e.vy * dt, false, false);
  }

  function updTunnel(e, d, dt) {
    var w = F.w, cx = Math.floor(e.x), cy = Math.floor(e.y);
    var ci = cy * w + cx, td = (cx >= 0 && cy >= 0 && cx < w && cy < F.h) ? F.tdist[ci] : Infinity;
    if (td === Infinity || td <= 2.5) { e.state = "walk"; relocateFree(e); return; }
    var spd = d.speed * Math.max(0.3, WALK[S.map.terrain[ci]]) * slowF(e, 1);
    fieldTarget(e, F.tdir, F.topen);
    steer(e, sepX, sepY, spd, dt);
    moveGround(e, e.vx * dt, e.vy * dt, false, true);
  }

  function updGround(e, d, dt) {
    e.quietT += dt;
    var map = S.map, w = map.w, cx = Math.floor(e.x), cy = Math.floor(e.y);
    if (cx < 0) cx = 0; else if (cx >= w) cx = w - 1;
    if (cy < 0) cy = 0; else if (cy >= map.h) cy = map.h - 1;
    var ci = cy * w + cx, moatMul = 1;
    var here = bAtIdx(ci);
    if (here) {
      var hd = bdef(here);
      if (hd && hd.slow) moatMul = 1 - hd.slow;
      if (hd && hd.trap) { trapCheck(e, here, hd); if (e.state === "dead") return; }
      else e.trapId = -1;
    } else e.trapId = -1;

    var reach = d.range > 0.9 ? d.range : 0.9;
    var tb = null, ta = null;
    if (d.siegeRanged) {
      e.retT -= dt;
      if (e.retT <= 0) { e.retT = 0.3; pickRanged(e, d); }
      if (e.targetId >= 0) {
        if (e.tgtKind === "a") { ta = allyById(e.targetId); if (ta && (ta.hp <= 0 || LH.dist(e.x, e.y, ta.x, ta.y) > effRange(e, d))) ta = null; }
        else { tb = bmap.get(e.targetId) || null; if (tb && (tb.hp <= 0 || distRect(e.x, e.y, tb) > effRange(e, d))) tb = null; }
        if (!ta && !tb) e.targetId = -1;
      }
    } else {
      if (d.target === "any" && d.atk > 0) ta = allyNear(e.x, e.y, reach + 0.1);
      if (!ta) {
        var ob = obstacleAt(cx, cy);
        if (!ob) { var k = F.dir[ci]; if (k >= 0) ob = obstacleAt(cx + DX[k], cy + DY[k]); }
        if (!ob && e.stuckT > 1.5) {          // kẹt: đập công trình chặn kề bên
          for (var kk = 0; kk < 8 && !ob; kk++) ob = obstacleAt(cx + DX[kk], cy + DY[kk]);
        }
        if (ob && distRect(e.x, e.y, ob) <= reach) tb = ob;
      }
    }

    if (tb || ta) {
      if (d.carrier && e.carrying > 0 && tb) { dropCarrier(e, d, tb); return; }
      e.state = "attack"; e.stuckT = 0;
      brake(e, dt);
      var tx = ta ? ta.x : bcx(tb), ty = ta ? ta.y : bcy(tb);
      e.face = tx >= e.x ? 1 : -1;
      e.targetId = ta ? ta.id : tb.id; e.tgtKind = ta ? "a" : "b";
      if (d.rate > 0 && (d.atk > 0 || d.breath)) {
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd += d.rate * (e.phase >= 1 ? 0.75 : 1); if (e.cd < 0) e.cd = 0;
          if (d.siegeRanged) {
            if (ta) enemyShot(e, "cannon", ta.x, ta.y, "a", ta.id, d.atk, false);
            else enemyShot(e, e.type === "tank" ? "cannon" : "stone", tx, ty, "b", tb.id, d.atk, e.type !== "tank");
          } else if (ta) hurtAlly(ta, d.atk);
          else attackBuilding(e, d, tb);
        }
      }
      return;
    }

    e.state = "walk";
    if (e.cd < 0) e.cd = 0;
    var spd = d.speed * Math.max(0.3, WALK[map.terrain[ci]]) * slowF(e, moatMul);
    if (F.dist[ci] === Infinity) { sepX = coreCX; sepY = coreCY; }
    else fieldTarget(e, F.dir, F.open);
    steer(e, sepX, sepY, spd, dt);
    separation(e);
    var ox = e.x, oy = e.y;
    moveGround(e, (e.vx + sepX * 0.9) * dt, (e.vy + sepY * 0.9) * dt, false, false);
    var mv = Math.abs(e.x - ox) + Math.abs(e.y - oy);
    if (mv < spd * dt * 0.2) e.stuckT += dt; else if (e.stuckT > 0) e.stuckT -= dt * 0.5;
  }

  function pickFlyTarget(e) {
    var bs = S.buildings, best = null, bd = Infinity, any = null, ad = Infinity;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i]; if (b.hp <= 0 || !(b.maxHp > 0)) continue;
      var d = bdef(b); if (d && (d.indestructible || d.trap || d.slow)) continue;
      var dd = LH.dist(e.x, e.y, bcx(b), bcy(b));
      if (d && d.cat === "engine") { if (dd < bd) { bd = dd; best = b; } }
      else if (dd < ad) { ad = dd; any = b; }
    }
    if (!best && !any && S.core && S.core.hp > 0) any = S.core;
    return best || any;
  }

  function updFly(e, d, dt) {
    var spd = d.speed * slowF(e, 1);
    if (d.carrier) {
      if (e.carrying > 0) {
        if (LH.dist(e.x, e.y, coreCX, coreCY) <= 2.5) { dropCarrier(e, d, null); return; }
        e.state = "walk"; steer(e, coreCX, coreCY, spd, dt);
        e.x += e.vx * dt; e.y += e.vy * dt;
        return;
      }
      e.state = "leave"; e.leaveT = 15; return;
    }
    var b = (e.targetId >= 0 && e.tgtKind === "b") ? (bmap.get(e.targetId) || null) : null;
    if (!b || b.hp <= 0) { b = pickFlyTarget(e); e.targetId = b ? b.id : -1; e.tgtKind = "b"; }
    if (!b) { brake(e, dt); return; }
    var reach = d.range > 0.6 ? d.range : 0.6;
    if (distRect(e.x, e.y, b) <= reach) {
      if (d.kamikaze) {
        hurtBuilding(b, d.atk, "blast");
        emit("explode", { x: e.x, y: e.y, r: 1 });
        removeSilent(e); return;
      }
      e.state = "attack"; brake(e, dt);
      e.face = bcx(b) >= e.x ? 1 : -1;
      if (d.rate > 0) {
        e.cd -= dt;
        if (e.cd <= 0) { e.cd += d.rate * (e.phase >= 1 ? 0.75 : 1); if (e.cd < 0) e.cd = 0; attackBuilding(e, d, b); }
      }
      return;
    }
    e.state = "walk";
    steer(e, bcx(b), bcy(b), spd, dt);
    separation(e);
    e.x += (e.vx + sepX * 0.6) * dt; e.y += (e.vy + sepY * 0.6) * dt;
  }

  // ---------- Sinh đợt ----------
  function gatePos(gi) {
    var gs = S.map.gates;
    if (gs && gs.length) { var g = gs[((gi | 0) % gs.length + gs.length) % gs.length]; return { x: g.x + 0.5, y: g.y + 0.5 }; }
    if (F.farIdx < 0) {
      var best = -1, bd = -1;
      for (var i = 0; i < F.dist.length; i++) { var v = F.dist[i]; if (v !== Infinity && v > bd) { bd = v; best = i; } }
      F.farIdx = best < 0 ? 0 : best;
    }
    return { x: (F.farIdx % F.w) + 0.5, y: Math.floor(F.farIdx / F.w) + 0.5 };
  }
  function spawnAt(type, gi) {
    var d = LH.ENEMIES[type]; if (!d) return;
    var g = gatePos(gi), n = d.swarm || 1;
    for (var i = 0; i < n; i++) {
      var a = rng() * Math.PI * 2, r = n > 1 ? 0.3 + rng() * 0.6 : rng() * 0.3;
      makeEnemy(type, g.x + Math.cos(a) * r, g.y + Math.sin(a) * r, gi);
    }
  }
  function spawnTick(dt) {
    var gap = LH.RULES.spawnGap || 0.9;
    for (var gi = 0; gi < queues.length; gi++) {
      var q = queues[gi];
      if (qPos[gi] >= q.length) continue;
      qTimers[gi] -= dt;
      while (qTimers[gi] <= 0 && qPos[gi] < q.length) { spawnAt(q[qPos[gi]++], gi); qTimers[gi] += gap; }
    }
  }
  function spawnDone() {
    for (var gi = 0; gi < queues.length; gi++) if (qPos[gi] < queues[gi].length) return false;
    return true;
  }

  function unitSM(type) { var d = LH.ENEMIES[type]; return d ? d.sm * (d.swarm || 1) : 0; }
  function knownWords() {
    var w = {}, i, k;
    var E = LH.ENDLESS; if (E && E.words) for (i = 0; i < E.words.length; i++) w[E.words[i]] = true;
    var pw = LH.profile && LH.profile.words; if (pw) for (k in pw) if (pw[k]) w[k] = true;
    return w;
  }
  // Đợt Vô tận n (1-based): SM = baseSM × growth^n, rút loại có trọng số 1/sm (lính rẻ ra nhiều), boss mỗi bossEvery đợt.
  function genEndless(n) {
    if (endlessCache[n]) return endlessCache[n];
    var E = LH.ENDLESS, budget = E.baseSM * Math.pow(E.growth, n), cap = budget * 0.5;
    var r = LH.rng((((S.seed | 0) * 31 + n * 7919) >>> 0) || 1);
    var counts = {}, order = [];
    function add(u) { if (!counts[u]) { counts[u] = 0; order.push(u); } counts[u]++; }
    if (E.bossEvery && n % E.bossEvery === 0) {
      var boss = ((n / E.bossEvery) % 2 === 1) ? "boss1" : "boss2";
      add(boss); budget -= unitSM(boss);
    }
    var pool = [], words = knownWords(), lvTypes = S.level && S.level.enemyTypes, t;
    for (t in LH.ENEMIES) {
      var d = LH.ENEMIES[t]; if (d.boss) continue;
      if (lvTypes) { if (lvTypes.indexOf(t) < 0) continue; }
      else {
        var cs = COUNTERS[t] || [], ok = false;
        for (var i = 0; i < cs.length; i++) { var bd = LH.BUILDINGS[cs[i]]; if (bd && words[bd.word]) { ok = true; break; } }
        if (!ok) continue;
      }
      pool.push(t);
    }
    if (!pool.length) pool.push("grunt");
    for (var guard = 0; guard < 500; guard++) {
      var tot = 0, j;
      for (j = 0; j < pool.length; j++) { var s1 = unitSM(pool[j]); if (s1 <= budget && (s1 <= cap || order.length === 0 && s1 <= budget)) tot += 1 / s1; }
      if (tot <= 0) break;
      var pick = r() * tot, chosen = null;
      for (j = 0; j < pool.length; j++) {
        var s2 = unitSM(pool[j]);
        if (s2 <= budget && (s2 <= cap || order.length === 0 && s2 <= budget)) { pick -= 1 / s2; if (pick <= 0) { chosen = pool[j]; break; } }
      }
      if (!chosen) break;
      add(chosen); budget -= unitSM(chosen);
    }
    if (!order.length) add("grunt");
    var wave = [];
    for (var o = 0; o < order.length; o++) wave.push({ u: order[o], n: counts[order[o]], g: -1 });
    endlessCache[n] = wave;
    return wave;
  }
  function waveDef(i0) {
    if (isEndless()) return genEndless(i0 + 1);
    var lv = S.level;
    return (lv && lv.waves && i0 >= 0 && i0 < lv.waves.length) ? lv.waves[i0] : null;
  }

  function startWave(n) {
    var st = ensure(); if (!st) return false;
    n = (n | 0) || 1;
    var def = waveDef(n - 1);
    if (!def) return false;
    if (!F || st.flowDirty) computeFlow();
    st.wave = n;
    st.waveCount = isEndless() ? 0 : totalWaves();
    var G = (st.map.gates && st.map.gates.length) ? st.map.gates.length : 1;
    queues = []; qTimers = []; qPos = [];
    for (var gi = 0; gi < G; gi++) { queues.push([]); qTimers.push(0); qPos.push(0); }
    var rr = 0;
    for (var i = 0; i < def.length; i++) {
      var grp = def[i], cnt = grp.n | 0;
      for (var k = 0; k < cnt; k++) {
        var g = (grp.g == null || grp.g < 0) ? (rr++) % G : grp.g % G;
        queues[g].push(grp.u);
      }
    }
    st.breakLeft = 0;
    setPhase("siege");
    emit("wave", { n: n, total: st.waveCount });
    return true;
  }
  function callWave() {
    var st = ensure(); if (!st) return false;
    if (st.phase !== "break") return false;
    return startWave(st.wave + 1);
  }

  // ---------- Quân mình ----------
  function spawnAlly(b, sp) {
    var ad = LH.ALLIES[sp.unit]; if (!ad) return;
    var cx = bcx(b), cy = bcy(b);
    var cells = findCells(cx, cy, 2, 6, false, Infinity, cx, cy);
    var x = cx, y = cy + (b.size || 1) * 0.5 + 0.3;
    if (cells.length) { var c = cells[Math.floor(rng() * cells.length)]; x = (c % F.w) + 0.5; y = Math.floor(c / F.w) + 0.5; }
    var a = { id: LH.uid(), type: sp.unit, x: x, y: y, hp: ad.hp, maxHp: ad.hp, homeId: b.id, cd: 0, targetId: -1,
              hitFlash: 0, px: x, py: y, state: "idle", face: 1, vx: 0, vy: 0, retT: 0 };
    S.allies.push(a); b.spawned.push(a.id);
  }
  function nearestGround(x, y, r, hx, hy, leash) {
    var en = S.enemies, best = null, bd = r;
    var x0 = Math.floor((x - r) / HASH), x1 = Math.floor((x + r) / HASH), y0 = Math.floor((y - r) / HASH), y1 = Math.floor((y + r) / HASH);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= hW) x1 = hW - 1; if (y1 >= hH) y1 = hH - 1;
    for (var cy = y0; cy <= y1; cy++) for (var cx = x0; cx <= x1; cx++) {
      for (var j = hHead[cy * hW + cx]; j >= 0; j = hNext[j]) {
        var e = en[j];
        if (e.state === "dead" || e.state === "tunnel" || e.fly) continue;
        var d = LH.dist(x, y, e.x, e.y);
        if (d <= bd && LH.dist(hx, hy, e.x, e.y) <= leash) { bd = d; best = e; }
      }
    }
    return best;
  }
  function updAllies(dt) {
    var bs = S.buildings, i;
    for (i = 0; i < bs.length; i++) {
      var b = bs[i], def = bdef(b);
      if (!def || !def.spawn || b.hp <= 0) continue;
      var sp = def.spawn;
      if (!b.spawned) b.spawned = [];
      if (!b.allyInit) { b.allyInit = true; while (b.spawned.length < sp.max) spawnAlly(b, sp); b.respawnT = sp.respawn; }
      else if (b.spawned.length < sp.max) {
        b.respawnT -= dt;
        if (b.respawnT <= 0) { spawnAlly(b, sp); b.respawnT = sp.respawn; }
      } else b.respawnT = sp.respawn;
    }
    var al = S.allies;
    for (i = 0; i < al.length; i++) {
      var a = al[i]; if (a.hp <= 0) continue;
      if (a.hitFlash > 0) a.hitFlash -= dt;
      var home = bmap.get(a.homeId);
      if (!home || home.hp <= 0) { a.hp = 0; continue; }
      var ad = LH.ALLIES[a.type], hdef = bdef(home), leash = (hdef && hdef.spawn) ? hdef.spawn.leash : 4;
      var hx = bcx(home), hy = bcy(home);
      var t = a.targetId >= 0 ? eMap.get(a.targetId) : null;
      if (t && (t.state === "dead" || t.state === "tunnel" || t.fly || LH.dist(hx, hy, t.x, t.y) > leash + 1 || LH.dist(a.x, a.y, t.x, t.y) > 4)) t = null;
      a.retT -= dt;
      if (!t || a.retT <= 0) { a.retT = 0.4; var t2 = nearestGround(a.x, a.y, 3, hx, hy, leash + 1); if (t2) t = t2; }
      a.targetId = t ? t.id : -1;
      if (t) {
        var dd = LH.dist(a.x, a.y, t.x, t.y);
        a.face = t.x >= a.x ? 1 : -1;
        if (dd > ad.range) {
          a.state = "walk"; steer(a, t.x, t.y, ad.speed, dt);
          moveGround(a, a.vx * dt, a.vy * dt, true, false);
        } else {
          a.state = "attack"; brake(a, dt);
          a.cd -= dt;
          if (a.cd <= 0) { a.cd += ad.rate; if (a.cd < 0) a.cd = 0; damageEnemy(t, ad.dmg, ad.dtype); }
        }
      } else if (LH.dist(a.x, a.y, a.px, a.py) > 0.25) {
        a.state = "walk"; steer(a, a.px, a.py, ad.speed, dt);
        moveGround(a, a.vx * dt, a.vy * dt, true, false);
      } else { a.state = "idle"; brake(a, dt); }
    }
    for (i = al.length - 1; i >= 0; i--) {
      var x = al[i];
      if (x.hp > 0) continue;
      var hb = bmap.get(x.homeId);
      if (hb && hb.spawned) { var k = hb.spawned.indexOf(x.id); if (k >= 0) hb.spawned.splice(k, 1); }
      al[i] = al[al.length - 1]; al.pop();
    }
  }

  // ---------- Khí cụ ----------
  function canHit(e, g) {
    if (e.state === "dead" || e.state === "tunnel") return false;
    if (e.fly) return !!g.air;
    return g.ground !== false;
  }
  function pickTarget(x, y, range, g) {
    var fid = S.focusId;
    if (fid != null && fid >= 0) {
      var f = eMap.get(fid);
      if (f && canHit(f, g)) {
        var fd = LH.dist(x, y, f.x, f.y);
        if (fd <= range && !(g.minRange && fd < g.minRange)) return f;
      }
    }
    var en = S.enemies, best = null, bs = Infinity, r2 = range * range, mr2 = g.minRange ? g.minRange * g.minRange : 0;
    var x0 = Math.floor((x - range) / HASH), x1 = Math.floor((x + range) / HASH), y0 = Math.floor((y - range) / HASH), y1 = Math.floor((y + range) / HASH);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= hW) x1 = hW - 1; if (y1 >= hH) y1 = hH - 1;
    for (var cy = y0; cy <= y1; cy++) for (var cx = x0; cx <= x1; cx++) {
      for (var j = hHead[cy * hW + cx]; j >= 0; j = hNext[j]) {
        var e = en[j];
        if (!canHit(e, g)) continue;
        var dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
        if (d2 > r2 || d2 < mr2) continue;
        var ex = e.x - coreCX, ey = e.y - coreCY, sc = ex * ex + ey * ey;   // ưu tiên tên gần lõi nhất
        if (g.preferAir && e.fly) sc -= 1e6;
        if (sc < bs) { bs = sc; best = e; }
      }
    }
    return best;
  }
  function fire(b, g, t, dmg, x, y) {
    var kind = SHOT_KIND[b.type] || DTYPE_KIND[g.dtype] || "arrow";
    b.targetId = t.id;
    if (g.chain) { laserChain(g, t, dmg, x, y); return; }
    var arc = kind === "stone" || kind === "cannon";
    var dx = t.x - x, dy = t.y - y, dd = Math.sqrt(dx * dx + dy * dy);
    var dur = arc ? 0.5 + dd * 0.07 : Math.max(0.05, dd / (SHOT_SPEED[kind] || 12));
    var tx = t.x, ty = t.y;
    if (arc) { tx += t.vx * dur; ty += t.vy * dur; }
    var p = projPool.pop() || {};
    p.id = LH.uid(); p.kind = kind; p.x = x; p.y = y; p.z = 0.8; p.sx = x; p.sy = y; p.tx = tx; p.ty = ty;
    p.t = 0; p.dur = dur; p.vx = (tx - x) / dur; p.vy = (ty - y) / dur;
    p.dmg = dmg; p.dtype = g.dtype; p.splash = g.splash || 0; p.targetId = t.id; p.fromId = b.id; p.arc = arc;
    p.homing = !arc; p.enemy = false; p.tgtKind = "e";
    p.burnDps = g.burn ? g.burn.dps : 0; p.burnDur = g.burn ? g.burn.dur : 0;
    p.pierceN = g.pierceN || 0; p.armorPen = g.armorPen || 0; p.air = !!g.air; p.ground = g.ground !== false; p.dead = false;
    S.projectiles.push(p);
    emit("shoot", { kind: kind, x: x, y: y, tx: tx, ty: ty });
  }
  function laserChain(g, t, dmg, x, y) {
    hitIds.length = 0;
    var cur = t, fx = x, fy = y, amt = dmg, n = 1 + (g.chain || 0);
    OPT.armorPen = g.armorPen || 0; OPT.noFlash = false;
    for (var k = 0; k < n && cur; k++) {
      emit("shoot", { kind: "laser", x: fx, y: fy, tx: cur.x, ty: cur.y });
      hitIds.push(cur.id);
      damageEnemy(cur, amt, g.dtype, OPT);
      fx = cur.x; fy = cur.y; amt *= 0.8;
      var en = S.enemies, nb = null, nd = 2.5;
      for (var i = 0; i < en.length; i++) {
        var e = en[i];
        if (!canHit(e, g) || hitIds.indexOf(e.id) >= 0) continue;
        var d = LH.dist(fx, fy, e.x, e.y);
        if (d <= nd) { nd = d; nb = e; }
      }
      cur = nb;
    }
  }
  function updGuns(dt) {
    var hero = S.hero, R = LH.RULES, cmd = 0;
    if (hero && S.core && LH.dist(hero.x, hero.y, coreCX, coreCY) <= R.commandRadius) {
      var cl = LH.CORE_LEVELS[S.coreLevel | 0]; cmd = cl ? cl.command : 0;
    }
    var base = (1 + cmd) * ((S.bell && S.bell.active > 0) ? R.bellHaste : 1);
    var heroHaste = hero && hero.hasteT > 0, U = LH.UPGRADE;
    var bs = S.buildings;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i], def = bdef(b); if (!def) continue;
      if (def.trap) {
        if (b.trapUses === undefined || b.trapUses === null) b.trapUses = def.trap.uses;
        if (b.trapUses <= 0) { b.rearmT -= dt; if (b.rearmT <= 0) { b.trapUses = def.trap.uses; b.rearmT = 0; } }
        continue;
      }
      var g = def.gun; if (!g || b.hp <= 0) continue;
      var x = bcx(b), y = bcy(b), m = base;
      if (heroHaste && LH.dist(hero.x, hero.y, x, y) <= 6) m *= R.shout.haste;
      b.cd = (b.cd || 0) - dt * m;
      if (b.cd > 0) continue;
      var lv = (b.level || 1) - 1; if (lv < 0) lv = 0; else if (lv > 2) lv = 2;
      var range = g.range + U.rangeAdd[lv];
      var t = pickTarget(x, y, range, g);
      if (!t) { b.cd = 0; b.targetId = -1; continue; }
      fire(b, g, t, g.dmg * U.dmgMul[lv], x, y);
      b.cd += g.rate; if (b.cd < 0) b.cd = 0;
    }
  }

  // ---------- Đạn ----------
  function splashAt(x, y, r, dmg, dtype, air, ground, pen) {
    emit("explode", { x: x, y: y, r: r });
    var en = S.enemies;
    OPT.armorPen = pen || 0; OPT.noFlash = false;
    var x0 = Math.floor((x - r) / HASH), x1 = Math.floor((x + r) / HASH), y0 = Math.floor((y - r) / HASH), y1 = Math.floor((y + r) / HASH);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= hW) x1 = hW - 1; if (y1 >= hH) y1 = hH - 1;
    for (var cy = y0; cy <= y1; cy++) for (var cx = x0; cx <= x1; cx++) {
      for (var j = hHead[cy * hW + cx]; j >= 0; j = hNext[j]) {
        var e = en[j];
        if (e.state === "dead" || e.state === "tunnel") continue;
        if (e.fly ? !air : !ground) continue;
        var d = LH.dist(x, y, e.x, e.y);
        if (d > r) continue;
        damageEnemy(e, dmg * (1 - 0.5 * d / r), dtype, OPT);
      }
    }
  }
  function pierceExtra(p, t) {
    var dx = t.x - p.sx, dy = t.y - p.sy, L = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= L; dy /= L;
    var maxAlong = L + 2.5, en = S.enemies, left = p.pierceN - 1;
    OPT.armorPen = p.armorPen; OPT.noFlash = false;
    hitIds.length = 0; hitIds.push(t.id);
    while (left > 0) {
      var best = null, ba = Infinity;
      for (var i = 0; i < en.length; i++) {
        var e = en[i];
        if (e.state === "dead" || e.state === "tunnel" || hitIds.indexOf(e.id) >= 0) continue;
        if (e.fly ? !p.air : !p.ground) continue;
        var ex = e.x - p.sx, ey = e.y - p.sy, along = ex * dx + ey * dy;
        if (along < 0.3 || along > maxAlong) continue;
        if (Math.abs(ex * dy - ey * dx) > 0.5) continue;
        if (along < ba) { ba = along; best = e; }
      }
      if (!best) break;
      hitIds.push(best.id); damageEnemy(best, p.dmg, p.dtype, OPT); left--;
    }
  }
  function impact(p) {
    if (p.enemy) {
      if (p.tgtKind === "a") {
        var a = allyById(p.targetId);
        if (a && a.hp > 0 && LH.dist(a.x, a.y, p.tx, p.ty) < 1.2) hurtAlly(a, p.dmg);
      } else {
        var b = bmap.get(p.targetId);
        if (!b || b.hp <= 0) b = obstacleAt(Math.floor(p.tx), Math.floor(p.ty));
        if (b && b.hp > 0) hurtBuilding(b, p.dmg, p.dtype);
        if (p.arc) emit("explode", { x: p.tx, y: p.ty, r: 0.6 });
      }
      return;
    }
    if (p.splash > 0) { splashAt(p.tx, p.ty, p.splash, p.dmg, p.dtype, p.air, p.ground, p.armorPen); return; }
    var t = eMap.get(p.targetId);
    if (!t || t.state === "dead") return;
    OPT.armorPen = p.armorPen; OPT.noFlash = false;
    damageEnemy(t, p.dmg, p.dtype, OPT);
    if (p.burnDps > 0 && t.state !== "dead") applyBurn(t, p.burnDps, p.burnDur);
    if (p.pierceN > 1) pierceExtra(p, t);
  }
  function updProjectiles(dt) {
    var ps = S.projectiles;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      p.t += dt;
      if (p.homing) {
        if (p.tgtKind === "e") { var t = eMap.get(p.targetId); if (t && t.state !== "dead") { p.tx = t.x; p.ty = t.y; } }
        else if (p.tgtKind === "a") { var a = allyById(p.targetId); if (a && a.hp > 0) { p.tx = a.x; p.ty = a.y; } }
      }
      var k = p.t / p.dur; if (k > 1) k = 1;
      var nx = p.sx + (p.tx - p.sx) * k, ny = p.sy + (p.ty - p.sy) * k;
      if (dt > 0) { p.vx = (nx - p.x) / dt; p.vy = (ny - p.y) / dt; }
      p.x = nx; p.y = ny;
      p.z = p.arc ? 0.6 + 2.5 * 4 * k * (1 - k) : 0.8 - 0.3 * k;   // z tính bằng ô (render nhân với TH hoặc HZ)
      if (p.t >= p.dur) { impact(p); p.dead = true; }
    }
    for (var j = ps.length - 1; j >= 0; j--) {
      if (!ps[j].dead) continue;
      projPool.push(ps[j]); ps[j] = ps[ps.length - 1]; ps.pop();
    }
  }

  // ---------- Pha, thắng thua ----------
  function starsFor(frac) {
    var st = LH.RULES.stars, s = 0;
    for (var i = 0; i < st.length; i++) if (frac >= st[i] && frac > 0) s = i + 1;
    return s;
  }
  function wordsLearned() { var out = [], d = S.done || {}; for (var k in d) if (d[k]) out.push(k); return out; }
  function checkEnd() {
    var core = S.core;
    if (core && core.hp <= 0) {
      setPhase("lost");
      if (!S.result) S.result = { win: false, stars: 0, coreFrac: 0, wordsLearned: wordsLearned() };
      emit("lost", {});
      return;
    }
    if (S.phase !== "siege" || !spawnDone() || S.enemies.length > 0 || pending.length > 0) return;
    if (isEndless()) {
      var E = LH.ENDLESS;
      if (E.buildEvery && S.wave % E.buildEvery === 0) { S.buildLeft = E.buildTime; setPhase("build"); }
      else { S.breakLeft = (S.level && S.level.breakTime) || 20; setPhase("break"); }
      return;
    }
    if (S.wave < totalWaves()) { S.breakLeft = (S.level && S.level.breakTime) || 20; setPhase("break"); return; }
    var frac = core ? core.hp / core.maxHp : 1, stars = starsFor(frac);
    setPhase("won");
    if (!S.result) S.result = { win: true, stars: stars, coreFrac: frac, wordsLearned: wordsLearned() };
    emit("won", { stars: stars });
  }

  function update(dt) {
    var st = ensure(); if (!st || !st.map) return;
    if (st.paused || st.phase === "won" || st.phase === "lost") return;
    if (!(dt > 0)) return;
    if (dt > 0.1) dt = 0.1;
    simT += dt;
    if (st.bell.active > 0) { st.bell.active -= dt; if (st.bell.active < 0) st.bell.active = 0; }
    if (st.hero && st.hero.hasteT > 0) { st.hero.hasteT -= dt; if (st.hero.hasteT < 0) st.hero.hasteT = 0; }
    indexBuildings();
    if (needFlow()) computeFlow();
    if (st.phase === "siege") spawnTick(dt);
    else if (st.phase === "break") {
      st.breakLeft -= dt;
      if (st.breakLeft <= 0) { st.breakLeft = 0; startWave(st.wave + 1); }
    }
    flushPending();
    buildHash();
    var en = st.enemies, i;
    for (i = 0; i < en.length; i++) { var e = en[i]; if (e.state !== "dead") updEnemy(e, dt); }
    flushPending();
    buildHash();
    updAllies(dt);
    updGuns(dt);
    updProjectiles(dt);
    for (i = en.length - 1; i >= 0; i--) {
      if (en[i].state !== "dead") continue;
      eMap.delete(en[i].id);
      if (st.focusId === en[i].id) st.focusId = -1;
      en[i] = en[en.length - 1]; en.pop();
    }
    checkEnd();
  }

  // ---------- Kỹ năng anh hùng, chuông ----------
  function shout() {
    var st = ensure(); if (!st || !st.hero) return 0;
    var h = st.hero, sh = LH.RULES.shout, en = st.enemies, n = 0;
    for (var i = 0; i < en.length; i++) {
      var e = en[i];
      if (e.state === "dead" || e.state === "tunnel") continue;
      if (LH.dist(h.x, h.y, e.x, e.y) > sh.radius) continue;
      applySlow(e, 1 - sh.slow, sh.slowDur);
      damageEnemy(e, sh.dmg, sh.dtype);
      n++;
    }
    h.hasteT = sh.hasteDur;
    return n;
  }
  function bell() {
    var st = ensure(); if (!st) return false;
    var bs = st.buildings || [], R = LH.RULES, healedCore = false;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (!(b.maxHp > 0) || b.hp <= 0) continue;
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * R.bellHeal);
      if (b === st.core) healedCore = true;
    }
    if (st.core && !healedCore && st.core.hp > 0) st.core.hp = Math.min(st.core.maxHp, st.core.hp + st.core.maxHp * R.bellHeal);
    st.bell.active = R.bellDur;
    return true;
  }

  // ---------- Tình báo, sức mạnh ----------
  function intel(waveIndex) {
    var st = ensure(); if (!st) return [];
    var def = waveDef(waveIndex | 0);
    if (!def) return [];
    var built = {}, bs = st.buildings || [], i;
    for (i = 0; i < bs.length; i++) if (bs[i].hp > 0 || (LH.BUILDINGS[bs[i].type] && LH.BUILDINGS[bs[i].type].indestructible)) built[bs[i].type] = true;
    var words = (LH.profile && LH.profile.words) || {}, done = st.done || {};
    var out = [], idx = {};
    for (i = 0; i < def.length; i++) {
      var g = def[i], d = LH.ENEMIES[g.u]; if (!d) continue;
      var cnt = (g.n | 0) * (d.swarm || 1);
      if (idx[g.u] !== undefined) { out[idx[g.u]].n += cnt; continue; }
      var cs = [], have = false, isBuilt = false, list = COUNTERS[g.u] || [];
      for (var k = 0; k < list.length; k++) {
        var bd = LH.BUILDINGS[list[k]]; if (!bd) continue;
        cs.push(list[k]);
        if (built[list[k]]) { have = true; isBuilt = true; }
        else if (words[bd.word] || done[bd.word]) have = true;
      }
      idx[g.u] = out.length;
      out.push({ type: g.u, name: d.name, n: cnt, counters: cs, have: have, built: isBuilt });
    }
    return out;
  }
  function wavePower(def) {
    var s = 0; if (!def) return 0;
    for (var i = 0; i < def.length; i++) s += (def[i].n | 0) * unitSM(def[i].u);
    return s;
  }
  function enemyPower(level) {
    if (typeof level === "number") level = LH.LEVELS[level];
    if (!level) { ensure(); level = S ? S.level : null; }
    if (!level) return 0;
    if (level.waves) { var s = 0; for (var i = 0; i < level.waves.length; i++) s += wavePower(level.waves[i]); return Math.round(s); }
    if (S && isEndless()) return Math.round(wavePower(genEndless((S.wave | 0) + 1)));   // Vô tận: sức mạnh đợt kế tiếp
    return 0;
  }
  function flowField() {
    var st = ensure(); if (!st || !st.map) return null;
    if (!F || st.flowDirty || F.w !== st.map.w || F.h !== st.map.h) computeFlow();
    return F;
  }
  function pickEnemy(x, y, r) {
    var st = ensure(); if (!st) return null;
    var en = st.enemies, best = null, bd = r || 1;
    for (var i = 0; i < en.length; i++) {
      var e = en[i]; if (e.state === "dead" || e.state === "tunnel") continue;
      var d = LH.dist(x, y, e.x, e.y); if (d <= bd) { bd = d; best = e; }
    }
    return best;
  }

  LH.siege = {
    startWave: startWave, update: update, callWave: callWave,
    enemyPower: enemyPower, wavePower: function (i) { ensure(); return Math.round(wavePower(waveDef(i | 0))); },
    intel: intel, damageEnemy: damageEnemy, flowField: flowField,
    shout: shout, bell: bell, pickEnemy: pickEnemy,
    setFocus: function (id) { var st = ensure(); if (st) st.focusId = id == null ? -1 : id; },
    endlessWave: function (n) { ensure(); return genEndless(n | 0 || 1); },
    reset: function () { reset(LH.state); },
    COUNTERS: COUNTERS
  };
})();

// YÊU CẦU CHO MODULE KHÁC:
// --- world.js ---
// W1. LH.world.damageBuilding(b, amt, dtype): trừ máu; hp ≤ 0 thì phá (bỏ khỏi buildings, occ = −1, flowDirty = true,
//     emit "destroyed"); với lõi chỉ kẹp hp về 0 và emit "coreHit" (siege tự thấy core.hp ≤ 0 → phase "lost").
// W2. LH.world.addLetter(ch, x, y) (siege gọi khi lính rơi chữ); nên có thêm LH.world.neededLetter() → chữ đang cần
//     (không có thì siege rút ngẫu nhiên, trừ J Q X Z).
// W3. Gọi LH.siege.update(dt) khi phase ∈ warning/siege/break; hết cảnh báo thì gọi LH.siege.startWave(1);
//     nút Gọi đợt → LH.siege.callWave() (chỉ có tác dụng ở phase "break"; world tự thưởng callEarlyBonus nếu trả về true).
// W4. heroShout(): world kiểm hero.shoutCd, đặt shoutCd = RULES.shout.cooldown, emit "shout", rồi gọi LH.siege.shout().
//     bell(): world kiểm bell.cd, đặt bell.cd = RULES.bellCooldown, emit "bell", rồi gọi LH.siege.bell().
//     Siege chỉ tự giảm bell.active và hero.hasteT; world giảm bell.cd và hero.shoutCd.
// W5. Vật cản với địch = MỌI công trình còn máu trừ hào (slow) và bẫy (trap) – kể cả tháp, xưởng; cổng thành chặn địch,
//     đồng minh đi qua (friendlyPass). A* của anh hùng nên dùng cùng quy ước.
// W6. Vô tận: hết đợt n với n % ENDLESS.buildEvery === 0 thì siege đặt phase "build" và state.buildLeft = ENDLESS.buildTime;
//     world lo build → warning rồi gọi LH.siege.startWave(state.wave + 1). state.waveCount = 0 nghĩa là không giới hạn.
//     Thua ở Vô tận: world ghi profile.endlessBest (siege chỉ emit "lost").
// W7. Thắng/thua: siege đặt state.result nếu còn null ({ win, stars theo RULES.stars, coreFrac, wordsLearned = keys(state.done) });
//     world được ghi đè (thêm từ đã học…).
// W8. Nếu newGame dùng lại CÙNG object LH.state thì gọi LH.siege.reset(); đổi object khác thì siege tự reset.
// W9. Trường công trình siege dùng/ghi: cd, targetId, trapUses, rearmT, spawned, respawnT, allyInit. world tạo công trình
//     nên có spawned: [] và trapUses = def.trap.uses (không có thì siege tự khởi tạo).
// --- ui.js ---
// U1. Tập trung bắn: LH.siege.pickEnemy(x, y, r) → địch gần nhất; LH.siege.setFocus(id) (−1 = bỏ). Siege tự xóa focusId khi địch chết.
// U2. Tình báo: LH.siege.intel(i) với i = chỉ số 0-based trong level.waves, nên gọi intel(state.wave) để xem ĐỢT KẾ TIẾP
//     (lúc cảnh báo wave = 0 → đợt 1; lúc nghỉ sau đợt n → đợt n+1). Trả thêm trường built (đã xây khí cụ khắc chế).
//     LH.siege.wavePower(i), LH.siege.enemyPower(level) (Vô tận: sức mạnh đợt kế tiếp).
// --- render.js ---
// R1. Enemy.state có thêm "leave" (tháp công thành/phi thuyền thả quân xong đang rút) – vẽ như "walk".
//     Enemy có vx, vy, face (±1), boss, hitFlash; thợ đào state "tunnel" = đang dưới đất (vẽ ụ đất, không bắn được).
// R2. Proj có kind (arrow|stone|fire|bolt|cannon|rocket), x, y, z (độ cao tính bằng Ô, nhân TH hoặc HZ tùy ý), vx, vy, arc,
//     enemy (đạn của địch). Laser KHÔNG có Proj: vẽ tia từ sự kiện "shoot" kind "laser" (mỗi lần nảy một sự kiện).
//     Hơi thở rồng: "shoot" kind "fire" từ rồng. Cháy: sự kiện "hit" có burn: true (gộp 0,5 s một lần).
// R3. Ally có state (idle|walk|attack), face, hitFlash.
// --- data.js (đề xuất cân bằng, chưa sửa) ---
// D1. Màn 1: test cho thấy lõi Trại 500 máu + 2 tháp canh (anh hùng ở lõi) THUA ở đợt 3; 3 tháp thắng còn 66% lõi.
//     Đề xuất CORE_LEVELS[0].hp 500 → 700 (2 tháp thắng 1 sao, 3 tháp 2 sao) hoặc đợt 3 màn 1 còn 7 grunt + 3 wolf.
// D2. Sức mạnh địch (Σ sm): màn 5 = 1664 nhưng màn 6 = 1458 (giảm), trái nguyên tắc "mỗi màn tăng 30–60%" (GDD §6.3);
//     màn 9 → 10 tăng 76%. Đề xuất thêm khoảng 8 shield cho màn 6 và bớt một nhóm tank ở màn 10.
// D3. Nên đưa bảng khắc chế (COUNTERS trong tệp này) vào data.js (LH.COUNTERS) để ui và siege dùng chung.
//     Siege thêm máy bắn đá vào khắc chế Xe Tăng vì ARMOR.iron.blast = 1,5.
// --- Giả định của siege (ghi lại để soát) ---
// - Laser: trúng mục tiêu rồi nảy thêm `chain` lần (mỗi lần ×0,8 sát thương, tầm nảy 2,5 ô).
// - Nổ lan: 100% ở tâm, 50% ở mép bán kính. Khí cụ ưu tiên địch gần lõi nhất (ưu tiên bay nếu preferAir).
// - Vô tận: rút loại có trọng số 1/sm (lính rẻ ra nhiều hơn), một con ≤ 50% ngân sách đợt; chỉ rút loại có ít nhất một khí cụ
//   khắc chế mà từ của nó nằm trong ENDLESS.words hoặc profile.words; boss1/boss2 luân phiên mỗi bossEvery đợt.
// - Tháp công thành/phi thuyền thả quân xong thì rút về cổng và biến mất sau tối đa 15 s (không rơi chữ).
// - Bóng bay nổ thì biến mất, không rơi chữ, không emit "enemyDie" (có emit "explode").
