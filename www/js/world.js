// Letterhold – Thành Chữ · world.js (tổng đạo diễn viết)
// Luật chơi ngoài chiến đấu: tạo màn, anh hùng, khai thác, chữ, ghép từ, chế, xây, NPC, pha, điểm, lưu.
"use strict";
(function () {
  var W = {};
  LH.world = W;
  var R = LH.RULES;
  var ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  // ---------------- Hồ sơ ----------------
  LH.profile = LH.store.get("profile", null) || { words: {}, stars: {}, unlocked: 1, wordbook: {}, endlessBest: 0, settings: { music: 0.6, sfx: 0.8, voice: true } };
  if (!LH.profile.settings) LH.profile.settings = { music: 0.6, sfx: 0.8, voice: true };
  function saveProfile() { LH.store.set("profile", LH.profile); }
  W.saveProfile = saveProfile;

  function S() { return LH.state; }
  function toast(text, kind) { LH.bus.emit("toast", { text: text, kind: kind || "info" }); var s = S(); if (s) { s.log.push(text); if (s.log.length > 6) s.log.shift(); } }
  function err(text) { LH.bus.emit("error", { text: text }); return { ok: false, reason: text }; }
  // Tập xây thành: từ chỉ tính trong phần tập (s.done), không ghi vào hồ sơ
  function learned(word) { var s = LH.state; if (s && s.mode === "tutorial") return !!s.done[word]; return !!LH.profile.words[word]; }
  function qk() { var s = LH.state; return (s && s.level && s.level.craftSpeed) || 0.6; }
  W.learned = learned;

  // ---------------- Tạo màn ----------------
  var DEFAULT_MIX = { grass: 28, forest: 20, hill: 12, mountain: 7, river: 6, shallow: 5, desert: 8, sea: 6, beach: 4, ash: 4 };
  var DEFAULT_MUST = { tree: 12, rock: 12, clayp: 6, dune: 5, ironv: 5, coalv: 5, sulf: 3, oilw: 3, berry: 4 };

  function endlessLevel(e) {
    var big = e.w * e.h > 8000;
    return { id: 0, name: "Vô tận", endless: true,
      map: { w: e.w, h: e.h, shape: e.shape, seed: e.seed, gates: big ? 4 : 3, mix: DEFAULT_MIX, must: DEFAULT_MUST },
      words: LH.ENDLESS.words.slice(), bonus: [], start: LH.copy(LH.ENDLESS.start), buildTime: LH.ENDLESS.firstBuild,
      threshold: Infinity, breakTime: 20, waves: [] };
  }

  function emptyInv() {
    var inv = { letters: {} }, k;
    for (var i = 0; i < 26; i++) inv.letters[ALPHA[i]] = 0;
    for (k in LH.RES) inv[k] = 0;
    for (k in LH.MAT) inv[k] = 0;
    return inv;
  }

  function coreStartLevel() {
    var best = 0;
    for (var i = 1; i < LH.CORE_LEVELS.length; i++) if (learned(LH.CORE_LEVELS[i].word)) best = i;
    return Math.max(0, best - 1);
  }

  W.newGame = function (opts) {
    opts = opts || {};
    LH.state = null;   // learned() không được đọc nhầm trạng thái màn cũ
    var tut = !!(opts.tutorial || opts.mode === "tutorial");
    var level, mode = tut ? "tutorial" : opts.endless ? "endless" : "campaign";
    if (tut) level = LH.TUTORIAL;
    else if (opts.endless) level = endlessLevel(opts.endless);
    else level = LH.LEVELS[opts.levelIndex || 0];
    var seed = level.map.seed;
    var map = LH.mapgen.generate(level.map, seed);
    var rng = LH.rng(seed * 7 + 13);

    // từ của màn
    var required = level.words.slice(), bonus = level.bonus.slice();
    var known = Object.keys(LH.profile.words).filter(function (w) { return LH.WORDS[w] && required.indexOf(w) < 0 && bonus.indexOf(w) < 0; });
    rng.shuffle(known);
    var review = mode === "campaign" ? known.slice(0, R.reviewCards) : [];
    var needReq = opts.placed ? opts.placed.required : tut ? required.slice() : required.filter(function (w) { return !learned(w); });
    var needBonus = opts.placed ? opts.placed.bonus : bonus.filter(function (w) { return !learned(w); });
    LH.mapgen.placeLetters(map, { required: needReq, bonus: needBonus }, LH.rng(seed * 3 + 5));

    var s = {
      mode: mode, level: level, levelIndex: opts.levelIndex || 0, endlessSpec: opts.endless || null, seed: seed, map: map,
      phase: "build", t: 0, buildLeft: level.buildTime, warnLeft: 0, breakLeft: 0,
      wave: 0, waveCount: mode === "endless" ? Infinity : level.waves.length, paused: false,
      hero: null, inv: emptyInv(),
      levelWords: { required: required, bonus: bonus, review: review }, done: {}, placed: { required: needReq, bonus: needBonus },
      pinned: null, buildings: [], occ: new Int32Array(map.w * map.h), enemies: [], allies: [], projectiles: [],
      core: null, coreLevel: tut ? 0 : coreStartLevel(),
      craft: { core: [], oven: [], forge: [], workshop: [] }, repair: null, repairQueue: [], pending: [],
      bell: { cd: 0, active: 0 }, stats: { dp: 0, ap: 0, mpt: 0, threshold: level.threshold },
      flowDirty: true, focusId: null, log: [], result: null,
      combo: 0, comboT: 0, wellT: 0, eruptT: 120, regrowT: 0, statT: 0, surroundT: 0, warnedByMpt: false, endlessBuild: false,
      tut: { h: {}, c: {} }, pendingCore: false
    };
    for (var i = 0; i < s.occ.length; i++) s.occ[i] = -1;
    LH.state = s;
    if (LH.siege && typeof LH.siege.reset === "function") LH.siege.reset();
    for (var k in level.start) s.inv[k] = (s.inv[k] || 0) + level.start[k];

    prepareGrounds();
    // lõi
    var cl = LH.CORE_LEVELS[s.coreLevel];
    var core = mkBuilding("core", map.base.x, map.base.y, 3);
    core.maxHp = core.hp = cl.hp;
    s.core = core;
    s.hero = { x: map.base.x + 1.5, y: map.base.y + 4.0, path: [], speed: R.heroSpeed, action: null, shoutCd: 0, homeCd: 0, slowed: false, face: 1, hasteT: 0 };
    // vị trí anh hùng phải đi được
    var hp = nearestWalkable(Math.floor(s.hero.x), Math.floor(s.hero.y));
    if (hp) { s.hero.x = hp.x + 0.5; s.hero.y = hp.y + 0.5; }

    assignQuests(rng);
    // ghim từ bắt buộc đầu tiên chưa học
    for (i = 0; i < required.length; i++) if (!learned(required[i])) { s.pinned = required[i]; break; }
    W.computeStats();
    LH.bus.emit("terrainChanged", {});
    LH.bus.emit("phase", { phase: "build" });
    toast(tut ? "Tập xây thành: làm theo từng bước để xây Lâu đài!" : level.name + ": tìm chữ, ghép từ, dựng thành!", "big");
    return s;
  };

  function mkBuilding(type, x, y, size) {
    var s = S(), def = LH.BUILDINGS[type];
    var b = { id: LH.uid(), type: type, x: x, y: y, size: size || (def ? def.size : 1), hp: def ? def.hp : 100, maxHp: def ? def.hp : 100,
      level: 1, cd: 0, prodT: 0, spawned: [], respawnT: 0, trapUses: def && def.trap ? def.trap.uses : 0, rearmT: 0, burning: 0, flash: 0 };
    s.buildings.push(b);
    for (var dy = 0; dy < b.size; dy++) for (var dx = 0; dx < b.size; dx++) s.occ[(y + dy) * s.map.w + x + dx] = b.id;
    s.flowDirty = true;
    return b;
  }
  W.getBuilding = function (id) { var a = S().buildings; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; };

  // ---------------- Truy vấn ô ----------------
  W.terrainAt = function (x, y) { var m = S().map; if (x < 0 || y < 0 || x >= m.w || y >= m.h) return 0; return m.terrain[y * m.w + x]; };
  W.walkable = function (x, y) { return LH.TERRAIN_INFO[W.terrainAt(x, y)].walk > 0; };
  W.buildingAt = function (x, y) { var s = S(), m = s.map; if (x < 0 || y < 0 || x >= m.w || y >= m.h) return null; var id = s.occ[y * m.w + x]; return id >= 0 ? W.getBuilding(id) : null; };
  function nodeAt(x, y) { var m = S().map; if (x < 0 || y < 0 || x >= m.w || y >= m.h) return null; var id = m.nodeAt[y * m.w + x]; if (id < 0) return null; return nodeById(id); }
  function nodeById(id) { var n = S().map.nodes; for (var i = 0; i < n.length; i++) if (n[i].id === id) return n[i]; return null; }
  function heroPass(x, y) { // anh hùng đi qua được ô này?
    if (!W.walkable(x, y)) return false;
    var b = W.buildingAt(x, y);
    if (!b) return true;
    var def = LH.BUILDINGS[b.type];
    return !!(def && def.cat === "defense" && def.size === 1); // thành chủ đi qua được rào, tường, cổng, hào, bẫy của mình
  }
  function nearestWalkable(x, y) {
    for (var r = 0; r < 12; r++) for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (heroPass(x + dx, y + dy)) return { x: x + dx, y: y + dy };
    }
    return null;
  }

  // ---------------- Đất của thành (bản 1.7) ----------------
  // Lõi to dần theo cấp: Trại 3×3 → Đồn 5×5 → Lâu đài 7×7, tâm luôn ở base + 1.5.
  // Vùng 7×7 quanh căn cứ dành riêng cho thành: dọn sạch cây đá, chữ; không cho xây công trình khác.
  var GROUND_PAD = 2;
  function coreSizeOf(cl) { var c = LH.CORE_LEVELS[cl]; return (c && c.size) || 3; }
  function inGrounds(x, y) { var b = S().map.base; return x >= b.x - GROUND_PAD && x <= b.x + 2 + GROUND_PAD && y >= b.y - GROUND_PAD && y <= b.y + 2 + GROUND_PAD; }
  W.inGrounds = function (x, y) { return inGrounds(Math.floor(x), Math.floor(y)); };
  function prepareGrounds() {
    var s = S(), m = s.map, b = m.base, x, y;
    for (y = b.y - GROUND_PAD; y <= b.y + 2 + GROUND_PAD; y++) for (x = b.x - GROUND_PAD; x <= b.x + 2 + GROUND_PAD; x++) {
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) continue;
      var i = y * m.w + x;
      if (!m.terrain[i] || !LH.TERRAIN_INFO[m.terrain[i]].build) m.terrain[i] = LH.T.GRASS;
      var nid = m.nodeAt[i];
      if (nid >= 0) { var n = nodeById(nid); m.nodeAt[i] = -1; if (n) m.nodes.splice(m.nodes.indexOf(n), 1); }
    }
    // chữ nằm trong đất thành thì dời ra ô trống gần nhất
    m.letters.forEach(function (l) {
      if (l.taken || !inGrounds(l.x, l.y)) return;
      for (var r = 1; r < 10; r++) for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
        var tx = l.x + dx, ty = l.y + dy;
        if (inGrounds(tx, ty) || !W.walkable(tx, ty) || nodeAt(tx, ty)) continue;
        if (m.letters.some(function (o) { return o !== l && !o.taken && o.x === tx && o.y === ty; })) continue;
        l.x = tx; l.y = ty; return;
      }
    });
  }
  function rectHit(o, x, y, sz) { return o.x + o.size > x && o.x < x + sz && o.y + o.size > y && o.y < y + sz; }
  // nở lõi theo cấp hiện tại; dời mọi thứ đang nằm trong chỗ mới (silent: khi nạp bản lưu)
  function growCore(silent) {
    var s = S(), c = s.core, ns = coreSizeOf(s.coreLevel); if (!c || ns <= c.size) return false;
    var m = s.map, b = m.base, nx = b.x - (ns - 3) / 2, ny = b.y - (ns - 3) / 2, moved = [], k, dx, dy;
    s.buildings.slice().forEach(function (o) {
      if (o === c || !rectHit(o, nx, ny, ns)) return;
      var def = LH.BUILDINGS[o.type]; for (k in def.cost) s.inv[k] = (s.inv[k] || 0) + def.cost[k];
      removeBuilding(o); moved.push(def.name);
    });
    s.pending = s.pending.filter(function (p) { return !rectHit({ x: p.x, y: p.y, size: LH.BUILDINGS[p.type].size }, nx, ny, ns); });
    for (dy = 0; dy < c.size; dy++) for (dx = 0; dx < c.size; dx++) { k = (c.y + dy) * m.w + c.x + dx; if (s.occ[k] === c.id) s.occ[k] = -1; }
    c.x = nx; c.y = ny; c.size = ns;
    for (dy = 0; dy < ns; dy++) for (dx = 0; dx < ns; dx++) s.occ[(ny + dy) * m.w + nx + dx] = c.id;
    s.flowDirty = true;
    function out(o) { // đưa người, lính ra khỏi tường thành mới
      if (o.fly || o.x < nx || o.x >= nx + ns || o.y < ny || o.y >= ny + ns) return;
      var p = nearestWalkable(Math.floor(o.x), Math.floor(o.y)); if (!p) return;
      o.x = p.x + 0.5; o.y = p.y + 0.5; if (o.path) o.path = []; if (o.action) o.action = null;
    }
    out(s.hero); s.enemies.forEach(out); s.allies.forEach(out);
    if (!silent && moved.length) toast("Thành nở rộng! Đã dời " + moved.join(", ") + " (hoàn lại đủ nguyên liệu)", "info");
    return true;
  }

  // ---------------- Tìm đường A* 8 hướng ----------------
  function astar(sx, sy, tx, ty, maxNodes) {
    var s = S(), m = s.map, w = m.w, h = m.h, N = w * h;
    if (!W._g || W._g.length !== N) { W._g = new Float32Array(N); W._from = new Int32Array(N); W._stamp = new Int32Array(N); W._closed = new Int32Array(N); W._run = 0; }
    var g = W._g, from = W._from, stamp = W._stamp, closed = W._closed, run = ++W._run;
    var heap = [], start = sy * w + sx, goal = ty * w + tx;
    function hcost(i) { var x = i % w, y = (i / w) | 0, dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); }
    function push(i, f) { heap.push([f, i]); var c = heap.length - 1; while (c > 0) { var p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; var t = heap[p]; heap[p] = heap[c]; heap[c] = t; c = p; } }
    function pop() { var top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; var c = 0; for (;;) { var l = c * 2 + 1, r = l + 1, mm = c; if (l < heap.length && heap[l][0] < heap[mm][0]) mm = l; if (r < heap.length && heap[r][0] < heap[mm][0]) mm = r; if (mm === c) break; var t = heap[mm]; heap[mm] = heap[c]; heap[c] = t; c = mm; } } return top; }
    stamp[start] = run; g[start] = 0; from[start] = -1; push(start, hcost(start));
    var count = 0, best = start, bestH = hcost(start);
    while (heap.length) {
      var cur = pop()[1];
      if (closed[cur] === run) continue;
      closed[cur] = run;
      if (cur === goal) { best = cur; break; }
      var hc = hcost(cur); if (hc < bestH) { bestH = hc; best = cur; }
      if (++count > (maxNodes || 20000)) break;
      var cx = cur % w, cy = (cur / w) | 0;
      for (var d = 0; d < 8; d++) {
        var dx = [1, -1, 0, 0, 1, 1, -1, -1][d], dy = [0, 0, 1, -1, 1, -1, 1, -1][d];
        var nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        var ni = ny * w + nx;
        if (closed[ni] === run) continue;
        if (!heroPass(nx, ny) && ni !== goal) continue;
        if (ni === goal && !heroPass(nx, ny)) continue;
        if (dx && dy && (!heroPass(cx + dx, cy) || !heroPass(cx, cy + dy))) continue; // không cắt góc
        var walk = LH.TERRAIN_INFO[m.terrain[ni]].walk || 1;
        var ng = g[cur] + (dx && dy ? 1.414 : 1) / walk;
        if (stamp[ni] !== run || ng < g[ni]) { stamp[ni] = run; g[ni] = ng; from[ni] = cur; push(ni, ng + hcost(ni)); }
      }
    }
    var path = [], c = best;
    while (c !== -1 && c !== start) { path.push({ x: c % w, y: (c / w) | 0 }); c = from[c]; }
    path.reverse();
    return path;
  }

  // ---------------- Anh hùng ----------------
  W.heroGo = function (tx, ty, action) {
    var s = S(); if (!s) return;
    var hero = s.hero, m = s.map;
    tx = LH.clamp(Math.floor(tx), 0, m.w - 1); ty = LH.clamp(Math.floor(ty), 0, m.h - 1);
    var dest = { x: tx, y: ty };
    if (!heroPass(tx, ty)) { var n = nearestWalkable(tx, ty); if (!n) return; dest = n; }
    hero.path = astar(Math.floor(hero.x), Math.floor(hero.y), dest.x, dest.y);
    if (LH.render && typeof LH.render.follow === "function") LH.render.follow(true);
    hero.action = action || null;
    if (!hero.path.length && action) startAction(); // đã đứng sẵn cạnh mục tiêu
  };

  // chạm vào ô: đi tới rồi tương tác
  W.heroTap = function (tx, ty) {
    var s = S(); if (!s || s.paused) return;
    tx = Math.floor(tx); ty = Math.floor(ty);
    var m = s.map, i, best = null, bd = 0.85;
    // NPC
    for (i = 0; i < m.npcs.length; i++) { var p = m.npcs[i], d = LH.dist(p.x + 0.5, p.y + 0.5, tx + 0.5, ty + 0.5); if (d < bd) { bd = d; best = { kind: "npc", target: p }; } }
    // rương
    for (i = 0; i < m.chests.length; i++) { var c = m.chests[i]; if (c.opened) continue; d = LH.dist(c.x + 0.5, c.y + 0.5, tx + 0.5, ty + 0.5); if (d < bd) { bd = d; best = { kind: "chest", target: c }; } }
    if (!best) { var nd = nodeAt(tx, ty); if (nd && nd.ready) best = { kind: "harvest", target: nd }; }
    if (best) {
      var t = best.target, adj = adjacentFree(t.x, t.y);
      if (!adj) { toast("Không tới được chỗ đó", "warn"); return; }
      W.heroGo(adj.x, adj.y, best);
      LH.bus.emit("click", {});
      return;
    }
    W.heroGo(tx, ty, null);
  };

  function adjacentFree(x, y) {
    var s = S(), hero = s.hero, best = null, bd = 1e9;
    if (heroPass(x, y) && !nodeAt(x, y)) return { x: x, y: y };
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      var nx = x + dx, ny = y + dy;
      if (!heroPass(nx, ny)) continue;
      var d = LH.dist(nx, ny, hero.x, hero.y);
      if (d < bd) { bd = d; best = { x: nx, y: ny }; }
    }
    return best;
  }

  function startAction() {
    var s = S(), a = s.hero.action; if (!a) return;
    a.t = a.kind === "harvest" ? R.harvestTime : 0;
    a.started = true;
  }

  function finishAction() {
    var s = S(), a = s.hero.action; s.hero.action = null;
    if (!a) return;
    if (a.kind === "harvest") {
      var n = a.target; if (!n.ready) return;
      var def = LH.NODE[n.kind];
      n.ready = false; n.regrowAt = s.t + def.regrow;
      s.inv[def.res] += def.yield;
      LH.bus.emit("harvest", { res: def.res, n: def.yield, x: n.x + 0.5, y: n.y + 0.5 });
      questProgress();
    } else if (a.kind === "chest") openChest(a.target);
    else if (a.kind === "npc") { LH.bus.emit("npc", { id: a.target.id }); if (a.target.quest && a.target.state === "new") LH.bus.emit("quest", { id: a.target.id, state: "seen" }); }
  }

  function updateHero(dt) {
    var s = S(), h = s.hero, m = s.map;
    if (h.shoutCd > 0) h.shoutCd -= dt;
    if (h.homeCd > 0) h.homeCd -= dt;
    if (h.hasteT > 0) h.hasteT -= dt;
    if (h.path.length) {
      var nx = h.path[0].x + 0.5, ny = h.path[0].y + 0.5;
      var t = m.terrain[Math.floor(h.y) * m.w + Math.floor(h.x)];
      var walk = LH.TERRAIN_INFO[t].walk || 0.5;
      var sp = h.speed * walk * (h.slowed ? R.heroSlowWhenSurrounded : 1) * dt;
      var dx = nx - h.x, dy = ny - h.y, d = Math.sqrt(dx * dx + dy * dy);
      if (Math.abs(dx - dy) > 0.01) h.face = (dx - dy) > 0 ? 1 : -1;
      if (d <= sp) { h.x = nx; h.y = ny; h.path.shift(); if (!h.path.length && h.action) startAction(); }
      else { h.x += dx / d * sp; h.y += dy / d * sp; }
    } else if (h.action) {
      if (!h.action.started) startAction();
      h.action.t -= dt;
      if (h.action.t <= 0) finishAction();
    }
    // tự hút chữ & mở rương khi đi ngang
    var L = m.letters;
    for (var i = 0; i < L.length; i++) {
      var l = L[i]; if (l.taken) continue;
      if (Math.abs(l.x + 0.5 - h.x) > R.pickupRadius || Math.abs(l.y + 0.5 - h.y) > R.pickupRadius) continue;
      if (LH.dist(l.x + 0.5, l.y + 0.5, h.x, h.y) <= R.pickupRadius) pickLetter(l);
    }
    for (i = 0; i < m.chests.length; i++) { var c = m.chests[i]; if (!c.opened && LH.dist(c.x + 0.5, c.y + 0.5, h.x, h.y) < 1.1) openChest(c); }
    if (s.comboT > 0) { s.comboT -= dt; if (s.comboT <= 0) s.combo = 0; }
    // bị địch vây
    s.surroundT -= dt;
    if (s.surroundT <= 0) {
      s.surroundT = 0.25; var cnt = 0;
      for (i = 0; i < s.enemies.length; i++) { var e = s.enemies[i]; if (!e.fly && Math.abs(e.x - h.x) < 1.3 && Math.abs(e.y - h.y) < 1.3) cnt++; }
      h.slowed = cnt >= 2;
    }
  }

  function pickLetter(l) {
    var s = S(); l.taken = true;
    s.inv.letters[l.ch] = (s.inv.letters[l.ch] || 0) + 1;
    s.combo++; s.comboT = 2.0;
    LH.bus.emit("letter", { ch: l.ch, x: l.x + 0.5, y: l.y + 0.5, combo: s.combo });
    checkReadyWords();
  }

  function giveLetter(ch, silent) {
    var s = S(); s.inv.letters[ch] = (s.inv.letters[ch] || 0) + 1;
    if (!silent) LH.bus.emit("letter", { ch: ch, x: s.hero.x, y: s.hero.y, combo: 1 });
  }

  function openChest(c) {
    var s = S(); if (c.opened) return; c.opened = true;
    var rng = LH.rng(s.seed + c.id * 31), n = 3 + Math.floor(rng() * 3), got = [];
    for (var i = 0; i < n; i++) { var ch = W.neededLetter(rng) || randomLetter(rng); giveLetter(ch, true); got.push(ch); }
    // thêm chút tài nguyên
    var res = rng.pick(["wood", "stone", "food", "clay"]); s.inv[res] += 4;
    LH.bus.emit("chest", { x: c.x + 0.5, y: c.y + 0.5, letters: got });
    toast("Rương báu: " + got.join(" ") + " + 4 " + LH.RES[res].name, "good");
    checkReadyWords();
  }

  function randomLetter(rng) { var pool = "AAABCDEEEEFGHIIILLMNNOOORRRSSSTTTUW"; return pool[Math.floor((rng || Math.random)() * pool.length)]; }

  W.heroHome = function () {
    var s = S(); if (!s || s.hero.homeCd > 0) return;
    var b = s.map.base, p = nearestWalkable(b.x + 1, b.y + 3) || nearestWalkable(b.x + 1, b.y - 1);
    if (!p) return;
    s.hero.x = p.x + 0.5; s.hero.y = p.y + 0.5; s.hero.path = []; s.hero.action = null; s.hero.homeCd = R.homeCooldown;
    if (LH.render && typeof LH.render.follow === "function") { LH.render.follow(true); if (LH.render.centerOn) LH.render.centerOn(s.hero.x, s.hero.y); }
    LH.bus.emit("toast", { text: "Về thành!", kind: "info" });
    if (LH.render && LH.render.fx) LH.render.fx("build", s.hero.x, s.hero.y);
  };

  W.heroShout = function () {
    var s = S(); if (!s || s.hero.shoutCd > 0) return;
    s.hero.shoutCd = R.shout.cooldown;
    s.hero.hasteT = R.shout.hasteDur;
    if (LH.siege && typeof LH.siege.shout === "function") LH.siege.shout();
    LH.bus.emit("shout", { x: s.hero.x, y: s.hero.y });
  };

  // ---------------- Chữ & từ ----------------
  function letterCounts() { var c = {}, L = S().inv.letters; for (var k in L) c[k] = L[k]; return c; }
  function isReview(word) { return S().levelWords.review.indexOf(word) >= 0; }

  W.wordInfo = function (word) {
    var s = S(), def = LH.WORDS[word] || { vi: "", icon: "", kind: "blueprint" };
    var rev = isReview(word);
    var done = rev ? !!s.done[word] : learned(word);
    var have = [], cnt = letterCounts(), all = true, miss = "";
    for (var i = 0; i < word.length; i++) {
      var ch = word[i], ok = rev || done || cnt[ch] > 0;
      if (!rev && !done && cnt[ch] > 0) cnt[ch]--;
      have.push(ok); if (!ok) all = false; miss += ok ? ch : "?";
    }
    return { word: word, vi: def.vi, icon: def.icon, kind: def.kind, hint: def.hint || "", review: rev,
      required: s.levelWords.required.indexOf(word) >= 0,
      state: done ? "learned" : (all ? "ready" : "missing"), have: have, missing: miss, pinned: s.pinned === word };
  };
  W.wordList = function () {
    var s = S(), out = [], lw = s.levelWords;
    lw.required.forEach(function (w) { out.push(W.wordInfo(w)); });
    lw.bonus.forEach(function (w) { out.push(W.wordInfo(w)); });
    lw.review.forEach(function (w) { out.push(W.wordInfo(w)); });
    return out;
  };
  W.readyCount = function () { return W.wordList().filter(function (w) { return w.state === "ready"; }).length; };

  W.spellStart = function (word) {
    var s = S(), rng = LH.rng(s.seed + Math.floor(s.t * 10) + word.length);
    var letters = word.split("");
    var nd = s.mode === "endless" ? 1 : (s.levelIndex >= 6 ? 2 : s.levelIndex >= 3 ? 1 : 0);
    for (var i = 0; i < nd; i++) letters.push(randomLetter(rng));
    rng.shuffle(letters);
    // tránh trùng nguyên thứ tự đúng
    if (letters.join("") === word && letters.length > 1) { var t = letters[0]; letters[0] = letters[1]; letters[1] = t; }
    return { word: word, letters: letters, vi: (LH.WORDS[word] || {}).vi, icon: (LH.WORDS[word] || {}).icon };
  };

  var REVIEW_REWARD = { WOOD: "wood", STONE: "stone", CLAY: "clay", FISH: "food", IRON: "iron", COAL: "coal", SAND: "sand", OIL: "oil", WATER: "food", FIRE: "coal" };
  W.spellCommit = function (word) {
    var s = S(), info = W.wordInfo(word);
    if (info.state !== "ready") return err("Chưa đủ chữ để ghép " + word);
    if (info.review) {
      s.done[word] = true;
      var r = REVIEW_REWARD[word];
      if (r) { s.inv[r] += 10; toast("Ôn đúng " + word + "! +10 " + LH.RES[r].name, "good"); }
      else { for (var j = 0; j < 3; j++) giveLetter(W.neededLetter() || randomLetter(), true); toast("Ôn đúng " + word + "! +3 chữ", "good"); }
    } else {
      for (var i = 0; i < word.length; i++) s.inv.letters[word[i]]--;
      if (s.mode !== "tutorial") LH.profile.words[word] = true;
      s.done[word] = true;
      toast("Đã học từ " + word + " (" + info.vi + ")", "big");
    }
    if (s.mode !== "tutorial") LH.profile.wordbook[word] = (LH.profile.wordbook[word] || 0) + 1;
    saveProfile();
    LH.bus.emit("spell", { word: word });
    s.guideT = 0; // bản 1.7: tính lại bước hướng dẫn ngay, nút Sổ từ thôi nháy liền
    if (s.pinned === word) { s.pinned = null; autoPin(); }
    W.computeStats();
    return { ok: true };
  };
  function autoPin() {
    var s = S(), lw = s.levelWords, i;
    for (i = 0; i < lw.required.length; i++) if (!learned(lw.required[i])) { s.pinned = lw.required[i]; return; }
    for (i = 0; i < lw.bonus.length; i++) if (!learned(lw.bonus[i])) { s.pinned = lw.bonus[i]; return; }
  }
  W.pin = function (word) { var s = S(); s.pinned = s.pinned === word ? null : word; LH.bus.emit("pin", { word: s.pinned }); };

  var lastReady = 0;
  function checkReadyWords() {
    var n = W.readyCount();
    if (n > lastReady) toast("Có từ ghép được rồi! Chạm vào từ đó ở bảng Từ vựng", "good");
    lastReady = n;
  }

  // chữ đang cần nhất (ghim → bắt buộc → thêm)
  W.neededLetter = function (rng) {
    var s = S(); if (!s) return null;
    var lists = [], lw = s.levelWords;
    if (s.pinned) lists.push([s.pinned]);
    lists.push(lw.required.filter(function (w) { return !learned(w); }));
    lists.push(lw.bonus.filter(function (w) { return !learned(w); }));
    var cnt = letterCounts();
    // trừ cả chữ đang nằm trên map gần căn cứ? Không – chỉ tính túi.
    for (var li = 0; li < lists.length; li++) {
      var missing = [];
      for (var wi = 0; wi < lists[li].length; wi++) {
        var c2 = {}; for (var k in cnt) c2[k] = cnt[k];
        var w = lists[li][wi];
        for (var i = 0; i < w.length; i++) { if (c2[w[i]] > 0) c2[w[i]]--; else missing.push(w[i]); }
      }
      if (missing.length) return missing[Math.floor((rng || Math.random)() * missing.length)];
    }
    return null;
  };

  W.exchange = function (give, want) {
    var s = S(); if (!give || give.length !== R.exchangeRate) return err("Cần đúng " + R.exchangeRate + " chữ để đổi");
    var cnt = letterCounts();
    for (var i = 0; i < give.length; i++) { if (!(cnt[give[i]] > 0)) return err("Không đủ chữ " + give[i]); cnt[give[i]]--; }
    for (i = 0; i < give.length; i++) s.inv.letters[give[i]]--;
    giveLetter(want);
    toast("Đổi được chữ " + want, "good");
    checkReadyWords();
    return { ok: true };
  };

  W.addLetter = function (ch, x, y) {
    var s = S(), m = s.map, tx = LH.clamp(Math.floor(x), 0, m.w - 1), ty = LH.clamp(Math.floor(y), 0, m.h - 1);
    if (!W.walkable(tx, ty)) { var p = nearestWalkable(tx, ty); if (p) { tx = p.x; ty = p.y; } }
    var l = { id: LH.uid(), ch: ch || randomLetter(), x: tx, y: ty, taken: false, key: false, drop: true };
    m.letters.push(l);
    return l;
  };

  // ---------------- Chế tạo ----------------
  function stationExists(st) {
    if (st === "core") return true;
    var a = S().buildings; for (var i = 0; i < a.length; i++) if (a[i].type === st) return true;
    return false;
  }
  function recipeUnlocked(r) {
    for (var i = 0; i < r.need.length; i++) if (!learned(r.need[i])) return false;
    if (r.station === "workshop" && !learned("MACHINE")) return false;
    if (r.station === "oven" && !learned("OVEN")) return false;
    if (r.station === "forge" && !learned("FORGE")) return false;
    return true;
  }
  function hasAll(cost, mult) { var inv = S().inv; mult = mult || 1; for (var k in cost) if ((inv[k] || 0) < cost[k] * mult) return false; return true; }
  function missingOf(cost) { var inv = S().inv, m = {}; for (var k in cost) { var d = cost[k] - (inv[k] || 0); if (d > 0) m[k] = d; } return m; }
  function pay(cost, mult) { var inv = S().inv; mult = mult || 1; for (var k in cost) inv[k] -= cost[k] * mult; }
  function refund(cost, frac) { var inv = S().inv; for (var k in cost) inv[k] += Math.floor(cost[k] * frac); }
  W.recipeById = function (id) { for (var i = 0; i < LH.RECIPES.length; i++) if (LH.RECIPES[i].id === id) return LH.RECIPES[i]; return null; };
  function recipeFor(mat) { for (var i = 0; i < LH.RECIPES.length; i++) if (LH.RECIPES[i].out === mat) return LH.RECIPES[i]; return null; }

  W.recipes = function () {
    var s = S();
    return LH.RECIPES.map(function (r) {
      var unlocked = recipeUnlocked(r), st = stationExists(r.station), q = s.craft[r.station].length;
      var reason = !unlocked ? "Cần từ: " + r.need.concat(r.station === "oven" ? ["OVEN"] : r.station === "forge" ? ["FORGE"] : r.station === "workshop" ? ["MACHINE"] : []).filter(function (w) { return !learned(w); }).join(", ")
        : !st ? "Cần xây " + (LH.BUILDINGS[r.station] ? LH.BUILDINGS[r.station].name : "trạm") : q >= LH.CRAFT_QUEUE_MAX ? "Hàng chờ đầy" : !hasAll(r.in) ? "Thiếu nguyên liệu" : "";
      return { recipe: r, unlocked: unlocked, station: st, can: !reason, reason: reason, missing: missingOf(r.in) };
    });
  };

  W.craft = function (id, n) {
    var s = S(), r = W.recipeById(id); if (!r) return err("Không có công thức");
    n = n || 1; var made = 0;
    for (var i = 0; i < n; i++) {
      if (!recipeUnlocked(r)) return err("Chưa mở công thức này");
      if (!stationExists(r.station)) return err("Cần xây trạm chế trước");
      if (s.craft[r.station].length >= LH.CRAFT_QUEUE_MAX) break;
      if (!hasAll(r.in)) { if (!made) return err("Thiếu nguyên liệu"); break; }
      pay(r.in); s.craft[r.station].push({ recipe: r.id, left: r.time, total: r.time }); made++;
    }
    if (made) LH.bus.emit("click", {});
    return { ok: made > 0, n: made };
  };

  function updateCraft(dt) {
    var s = S();
    for (var st in s.craft) {
      var q = s.craft[st]; if (!q.length) continue;
      q[0].left -= dt;
      if (q[0].left <= 0) {
        var r = W.recipeById(q.shift().recipe);
        s.inv[r.out] += r.n;
        LH.bus.emit("craft", { recipe: r.id, out: r.out });
        if (st === "core" && s.core) LH.bus.emit("harvest", { res: r.out, n: r.n, x: s.core.x + s.core.size / 2, y: s.core.y + s.core.size / 2 });
      }
    }
  }

  // ---------------- Xây ----------------
  function typeUnlocked(type) {
    var def = LH.BUILDINGS[type]; if (!def) return false;
    if (def.word && !learned(def.word)) return false;
    if (def.needWords) for (var i = 0; i < def.needWords.length; i++) if (!learned(def.needWords[i])) return false;
    return true;
  }
  function countType(type) { var n = 0, a = S().buildings; for (var i = 0; i < a.length; i++) if (a[i].type === type) n++; return n; }

  W.buildList = function () {
    var s = S(), out = [], cap = LH.CORE_LEVELS[s.coreLevel].prodCap;
    for (var type in LH.BUILDINGS) {
      var def = LH.BUILDINGS[type], unlocked = typeUnlocked(type), reason = "";
      if (!unlocked) reason = "Cần từ: " + [def.word].concat(def.needWords || []).filter(function (w) { return w && !learned(w); }).join(", ");
      else if (def.cat === "prod" && countType(type) >= cap) reason = "Đã đủ " + cap + " cái (nâng lõi để xây thêm)";
      else if (def.cat === "station" && countType(type) >= 1) reason = "Đã có";
      else if (!hasAll(def.cost)) reason = "Thiếu nguyên liệu";
      out.push({ type: type, def: def, unlocked: unlocked, can: !reason, reason: reason, costMissing: missingOf(def.cost), quick: unlocked && !hasAll(def.cost) && !!quickPlan(def.cost) });
    }
    return out;
  };

  W.canPlace = function (type, x, y) {
    var s = S(), m = s.map, def = LH.BUILDINGS[type]; if (!def) return { ok: false, reason: "?" };
    x = Math.floor(x); y = Math.floor(y);
    var size = def.size, cl = LH.CORE_LEVELS[s.coreLevel];
    var cx = s.core.x + s.core.size / 2, cy = s.core.y + s.core.size / 2;
    for (var dy = 0; dy < size; dy++) for (var dx = 0; dx < size; dx++) {
      var tx = x + dx, ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return { ok: false, reason: "Ra ngoài bản đồ" };
      var t = m.terrain[ty * m.w + tx];
      if (!LH.TERRAIN_INFO[t].build) return { ok: false, reason: "Không xây được trên " + (LH.TERRAIN_INFO[t].name || "chỗ này") };
      if (s.occ[ty * m.w + tx] >= 0) return { ok: false, reason: "Đã có công trình" };
      if (inGrounds(tx, ty)) return { ok: false, reason: "Đất dành cho thành lớn lên" };
      for (var pi = 0; pi < s.pending.length; pi++) {
        var pp = s.pending[pi], ps = LH.BUILDINGS[pp.type].size;
        if (tx >= pp.x && tx < pp.x + ps && ty >= pp.y && ty < pp.y + ps) return { ok: false, reason: "Thợ đang chuẩn bị xây ở đây" };
      }
      if (m.nodeAt[ty * m.w + tx] >= 0) return { ok: false, reason: "Vướng tài nguyên" };
      for (var g = 0; g < m.gates.length; g++) if (LH.dist(tx, ty, m.gates[g].x, m.gates[g].y) < R.noBuildNearGate) return { ok: false, reason: "Quá gần cổng địch" };
      if (LH.dist(tx + 0.5, ty + 0.5, cx, cy) > cl.territory + 0.5) return { ok: false, reason: "Xa thành quá! Chọn ô trong vòng nét đứt" };
      for (var li = 0; li < m.letters.length; li++) { var l = m.letters[li]; if (!l.taken && l.x === tx && l.y === ty) return { ok: false, reason: "Có chữ ở đây, nhặt trước đã" }; }
    }
    if (def.prod) {
      var ok = false;
      for (var ny = y - 3; ny < y + size + 3 && !ok; ny++) for (var nx = x - 3; nx < x + size + 3 && !ok; nx++) {
        var n = nodeAt(nx, ny); if (n && def.prod.near.indexOf(n.kind) >= 0) ok = true;
      }
      if (!ok) return { ok: false, reason: "Phải đặt gần " + def.prod.near.map(function (k) { return LH.NODE[k].name; }).join(" / ") + " (3 ô)" };
    }
    return { ok: true, reason: "" };
  };

  W.place = function (type, x, y) {
    var s = S(), def = LH.BUILDINGS[type];
    if (!typeUnlocked(type)) return err("Chưa có bản vẽ");
    var bl = W.buildList().filter(function (b) { return b.type === type; })[0];
    if (bl && !bl.can && bl.reason !== "Thiếu nguyên liệu") return err(bl.reason);
    if (!hasAll(def.cost)) return err("Thiếu nguyên liệu");
    var c = W.canPlace(type, x, y); if (!c.ok) return err(c.reason);
    pay(def.cost);
    var b = mkBuilding(type, Math.floor(x), Math.floor(y));
    LH.bus.emit("build", { type: type, x: b.x, y: b.y, id: b.id, size: def.size });
    W.computeStats();
    return { ok: true, id: b.id };
  };

  // Xây nhanh: tính chuỗi chế còn thiếu (đệ quy) từ tài nguyên thô hiện có
  // kho trừ phần đã giữ cho công trình đang chờ thợ (bản 1.5: Xây nhanh 2 lần liền không còn giành nguyên liệu của nhau)
  function reservedInv(except) {
    var s = S(), inv = {}, k; for (k in s.inv) if (k !== "letters") inv[k] = s.inv[k];
    s.pending.forEach(function (p) {
      if (p === except) return;
      var c = LH.BUILDINGS[p.type].cost; for (var m in c) inv[m] = Math.max(0, (inv[m] || 0) - c[m]);
    });
    return inv;
  }
  function hasAllIn(inv, cost) { for (var k in cost) if ((inv[k] || 0) < cost[k]) return false; return true; }
  function queuePlan(plan) {
    var s = S();
    plan.forEach(function (r) { pay(r.in); s.craft[r.station].push({ recipe: r.id, left: r.time * qk(), total: r.time * qk(), forPending: true }); });
  }
  function quickPlan(cost, except) {
    var s = S(), inv = reservedInv(except), k;
    var crafts = [];
    function need(mat, n, depth) {
      if (depth > 6) return false;
      var have = inv[mat] || 0;
      if (have >= n) { inv[mat] = have - n; return true; }
      var lack = n - have; inv[mat] = 0;
      var r = recipeFor(mat); if (!r || !recipeUnlocked(r) || !stationExists(r.station)) return false;
      var times = Math.ceil(lack / r.n);
      for (var kk in r.in) if (!need(kk, r.in[kk] * times, depth + 1)) return false;
      for (var t = 0; t < times; t++) crafts.push(r);
      inv[mat] += times * r.n - lack;
      return true;
    }
    for (k in cost) if (!need(k, cost[k], 0)) return null;
    return crafts;
  }
  W.quickBuild = function (type, x, y) {
    var s = S(), def = LH.BUILDINGS[type];
    if (!typeUnlocked(type)) return err("Chưa có bản vẽ");
    var c = W.canPlace(type, x, y); if (!c.ok) return err(c.reason);
    if (hasAllIn(reservedInv(), def.cost)) return W.place(type, x, y);
    var plan = quickPlan(def.cost); if (!plan) return err("Thiếu tài nguyên thô");
    // trả tài nguyên đầu vào ngay, xếp hàng chế (bỏ qua giới hạn hàng chờ)
    queuePlan(plan);
    s.pending.push({ type: type, x: Math.floor(x), y: Math.floor(y) });
    toast("Đang chế nguyên liệu cho " + def.name + "…", "info");
    return { ok: true, pending: true };
  };
  function updatePending() {
    var s = S(), busy = false, st0;
    for (st0 in s.craft) if (s.craft[st0].length) busy = true;
    // xử lý theo thứ tự bấm (cái bấm trước xây trước)
    for (var i = 0; i < s.pending.length; ) {
      var p = s.pending[i], def = LH.BUILDINGS[p.type];
      if (!hasAll(def.cost)) {
        if (!busy) {
          // thợ đã hết việc mà vẫn thiếu: chế bù phần thiếu; không chế được thì hủy để khỏi kẹt mãi (bản 1.5)
          var plan = quickPlan(def.cost, p);
          if (plan && plan.length) { queuePlan(plan); busy = true; }
          else { s.pending.splice(i, 1); toast("Thiếu nguyên liệu để xây " + def.name + ", em lấy thêm rồi bấm Xây nhanh lại nhé", "warn"); continue; }
        }
        i++; continue;
      }
      s.pending.splice(i, 1);
      var c = W.canPlace(p.type, p.x, p.y);
      if (c.ok) W.place(p.type, p.x, p.y); else toast("Không đặt được " + def.name + ": " + c.reason + " (nguyên liệu đã vào kho)", "warn");
    }
    if (s.pendingEvo) {
      var eb = W.getBuilding(s.pendingEvo), ei = eb && W.evolveInfo(eb.id);
      if (!ei) s.pendingEvo = null;
      else if (ei.can) { s.pendingEvo = null; doEvolve(eb); }
      else {
        var busyE = false; for (var stE in s.craft) if (s.craft[stE].length) busyE = true;
        if (!busyE) { s.pendingEvo = null; toast("Chưa đủ nguyên liệu để làm " + ei.name, "warn"); }
      }
    }
    if (s.pendingCore) {
      var ci = W.coreInfo();
      if (ci.max) s.pendingCore = false;
      else if (ci.can) { s.pendingCore = false; W.upgradeCore(); }
      else {
        var busy = false; for (var st in s.craft) if (s.craft[st].length) busy = true;
        if (!busy) { s.pendingCore = false; toast("Chưa đủ nguyên liệu để nâng thành", "warn"); }
      }
    }
  }

  W.upgradeCost = function (b) {
    if (typeof b === "number") b = W.getBuilding(b); if (!b) return null;
    var def = LH.BUILDINGS[b.type]; if (!def || b.level >= 3) return null;
    var mul = LH.UPGRADE.costMul[b.level], cost = {};
    for (var k in def.cost) cost[k] = Math.ceil(def.cost[k] * mul);
    if (b.level === 2) { if (learned("MACHINE")) cost.powder = (cost.powder || 0) + 2; else cost.block = (cost.block || 0) + 4; }
    return cost;
  };
  W.upgradeInfo = function (id) {
    var s = S(), b = W.getBuilding(id); if (!b || b.type === "core") return null;
    var def = LH.BUILDINGS[b.type];
    if (def.cat !== "engine") return { can: false, reason: "Không nâng cấp được" };
    if (b.level >= 3) return { can: false, reason: "Đã tối đa" };
    var cap = LH.CORE_LEVELS[s.coreLevel].upgCap, need = b.level + 1;
    if (def.mech && need === 3 && cap < 4) return { can: false, reason: "Cần lõi Pháo đài", cost: W.upgradeCost(b) };
    if (cap < need) return { can: false, reason: "Cần lõi " + LH.CORE_LEVELS[need - 1].name, cost: W.upgradeCost(b) };
    var cost = W.upgradeCost(b);
    return { can: hasAll(cost), reason: hasAll(cost) ? "" : "Thiếu nguyên liệu", cost: cost };
  };
  W.upgrade = function (id) {
    var s = S(), b = W.getBuilding(id), info = W.upgradeInfo(id);
    if (!info || !info.can) return err(info ? info.reason : "?");
    pay(info.cost);
    b.level++;
    var frac = b.hp / b.maxHp; b.maxHp = Math.round(LH.BUILDINGS[b.type].hp * LH.UPGRADE.hpMul[b.level - 1]); b.hp = Math.round(b.maxHp * frac);
    LH.bus.emit("upgrade", { id: b.id, level: b.level, x: b.x + 0.5, y: b.y + 0.5 });
    W.computeStats();
    return { ok: true };
  };

  // ---------------- Hóa khí cụ (bản 1.8) ----------------
  // Tháp canh + RADAR → Súng phòng không; Máy bắn đá + ROCKET → Giàn tên lửa. Đổi ngay tại chỗ, giữ cấp.
  W.evolveInfo = function (id) {
    var s = S(), b = W.getBuilding(id); if (!b) return null;
    var ev = LH.EVOLVE[b.type]; if (!ev) return null;
    var to = LH.BUILDINGS[ev.to], word = to.word;
    var reason = !learned(word) ? "Cần từ " + word : s.coreLevel < ev.core ? "Cần lõi " + LH.CORE_LEVELS[ev.core].name : !hasAll(ev.cost) ? "Thiếu nguyên liệu" : "";
    return { to: ev.to, name: to.name, word: word, cost: ev.cost, core: ev.core, can: !reason, reason: reason,
      quick: !!reason && reason === "Thiếu nguyên liệu" && !!quickPlan(ev.cost), pending: s.pendingEvo === id };
  };
  function doEvolve(b) {
    var s = S(), ev = LH.EVOLVE[b.type], from = b.type, def = LH.BUILDINGS[ev.to];
    pay(ev.cost);
    var frac = b.maxHp ? b.hp / b.maxHp : 1;
    b.type = ev.to; b.cd = 0;
    b.maxHp = Math.round(def.hp * LH.UPGRADE.hpMul[(b.level || 1) - 1]); b.hp = Math.max(Math.round(b.maxHp * frac), Math.round(b.maxHp * 0.6));
    LH.bus.emit("evolve", { id: b.id, from: from, to: ev.to, name: def.name, x: b.x + 0.5, y: b.y + 0.5 });
    LH.bus.emit("upgrade", { id: b.id, level: b.level, x: b.x + 0.5, y: b.y + 0.5, evolve: true });
    W.computeStats();
    return { ok: true };
  }
  W.evolve = function (id) {
    var b = W.getBuilding(id), info = W.evolveInfo(id);
    if (!info) return err("Không hóa được");
    if (!info.can) return err(info.reason);
    return doEvolve(b);
  };
  // Nâng nhanh: thợ tự chế phần còn thiếu (khối đá, gạch) rồi tự hóa
  W.quickEvolve = function (id) {
    var s = S(), info = W.evolveInfo(id); if (!info) return err("Không hóa được");
    if (info.can) return W.evolve(id);
    if (s.pendingEvo) return err("Thợ đang chế nguyên liệu cho khí cụ khác");
    if (info.reason !== "Thiếu nguyên liệu") return err(info.reason);
    var plan = quickPlan(info.cost); if (!plan) return err("Thiếu tài nguyên thô");
    queuePlan(plan); s.pendingEvo = id;
    toast("Thợ đang chế nguyên liệu để làm " + info.name + "…", "info");
    return { ok: true, pending: true };
  };

  function repairCost(b) {
    if (typeof b === "number") b = W.getBuilding(b); if (!b) return {};
    if (b.type === "core") { var n = 3 * (S().coreLevel + 1); return { plank: n, block: n }; }
    var def = LH.BUILDINGS[b.type], c = {};
    for (var k in def.cost) c[k] = Math.ceil(def.cost[k] * LH.REPAIR.costFrac);
    return c;
  }
  W.repairCost = repairCost;
  W.repair = function (id) {
    var s = S(), b = W.getBuilding(id); if (!b) return err("?");
    if (b.hp >= b.maxHp) return err("Công trình còn nguyên");
    if (s.repair) { if (s.repairQueue.indexOf(id) < 0 && s.repair.id !== id) s.repairQueue.push(id); toast("Đã xếp hàng sửa", "info"); return { ok: true, queued: true }; }
    var c = repairCost(b); if (!hasAll(c)) return err("Thiếu nguyên liệu để sửa");
    pay(c); s.repair = { id: id, left: LH.REPAIR.time, per: b.maxHp * LH.REPAIR.frac / LH.REPAIR.time };
    LH.bus.emit("repair", { id: id });
    return { ok: true };
  };
  W.repairAll = function () {
    var s = S(), n = 0;
    s.buildings.forEach(function (b) { if (b.maxHp > 0 && b.hp < b.maxHp && !(s.repair && s.repair.id === b.id) && s.repairQueue.indexOf(b.id) < 0) { s.repairQueue.push(b.id); n++; } });
    if (!s.repair) nextRepair();
    toast(n ? "Sửa lần lượt " + n + " công trình" : "Không có gì cần sửa", "info");
    return { ok: true, n: n };
  };
  function nextRepair() {
    var s = S();
    while (s.repairQueue.length && !s.repair) {
      var id = s.repairQueue.shift(), b = W.getBuilding(id);
      if (!b || b.hp >= b.maxHp) continue;
      var c = repairCost(b);
      if (!hasAll(c)) { toast("Hết nguyên liệu sửa chữa", "warn"); s.repairQueue = []; return; }
      pay(c); s.repair = { id: id, left: LH.REPAIR.time, per: b.maxHp * LH.REPAIR.frac / LH.REPAIR.time };
      LH.bus.emit("repair", { id: id });
    }
  }
  function updateRepair(dt) {
    var s = S(); if (!s.repair) { if (s.repairQueue.length) nextRepair(); return; }
    var b = W.getBuilding(s.repair.id);
    if (!b) { s.repair = null; return; }
    b.hp = Math.min(b.maxHp, b.hp + s.repair.per * dt);
    s.repair.left -= dt;
    if (s.repair.left <= 0 || b.hp >= b.maxHp) { s.repair = null; nextRepair(); }
  }

  W.demolish = function (id) {
    var s = S(), b = W.getBuilding(id); if (!b || b.type === "core") return err("Không phá được");
    refund(LH.BUILDINGS[b.type].cost, 0.5);
    removeBuilding(b);
    W.computeStats();
    return { ok: true };
  };
  function removeBuilding(b) {
    var s = S(), i = s.buildings.indexOf(b); if (i >= 0) s.buildings.splice(i, 1);
    for (var dy = 0; dy < b.size; dy++) for (var dx = 0; dx < b.size; dx++) { var k = (b.y + dy) * s.map.w + b.x + dx; if (s.occ[k] === b.id) s.occ[k] = -1; }
    s.allies = s.allies.filter(function (a) { return a.homeId !== b.id; });
    s.flowDirty = true;
    if (s.repair && s.repair.id === b.id) s.repair = null;
  }

  W.coreInfo = function () {
    var s = S(), next = LH.CORE_LEVELS[s.coreLevel + 1];
    if (!next) return { max: true, cur: LH.CORE_LEVELS[s.coreLevel] };
    var reason = !learned(next.word) ? "Cần từ " + next.word : !hasAll(next.cost) ? "Thiếu nguyên liệu" : "";
    return { cur: LH.CORE_LEVELS[s.coreLevel], next: next, cost: next.cost, can: !reason, reason: reason, missing: missingOf(next.cost), quick: learned(next.word) && !hasAll(next.cost) && !!quickPlan(next.cost) };
  };
  W.upgradeCore = function () {
    var s = S(), info = W.coreInfo(); if (info.max) return err("Lõi đã tối đa");
    if (!info.can) return err(info.reason);
    pay(info.cost);
    s.coreLevel++;
    var cl = LH.CORE_LEVELS[s.coreLevel], frac = s.core.hp / s.core.maxHp;
    s.core.maxHp = cl.hp; s.core.hp = Math.max(Math.round(cl.hp * frac), Math.round(cl.hp * 0.5));
    var size0 = s.core.size, grew = growCore();
    // bản 1.7: báo cho phần vẽ, giao diện làm màn nâng thành hoành tráng
    LH.bus.emit("coreUp", { level: s.coreLevel, name: cl.name, grew: grew, size0: size0, size: s.core.size, x: s.map.base.x + 1.5, y: s.map.base.y + 1.5,
      terr0: LH.CORE_LEVELS[s.coreLevel - 1].territory, terr1: cl.territory });
    LH.bus.emit("upgrade", { id: s.core.id, level: s.coreLevel, x: s.core.x + s.core.size / 2, y: s.core.y + s.core.size / 2, core: true });
    // (bản 1.7) lời chúc nâng thành hiện bằng dải chữ lớn ở giao diện (sự kiện coreUp)
    W.computeStats();
    return { ok: true };
  };

  // Nâng nhanh lõi (bản 1.4): tự chế các bộ phận còn thiếu từ tài nguyên thô, đủ thì tự nâng
  W.quickCore = function () {
    var s = S(), info = W.coreInfo(); if (info.max) return err("Lõi đã tối đa");
    if (s.pendingCore) return err("Thợ đang chế nguyên liệu để nâng lõi");
    if (info.can) return W.upgradeCore();
    if (!learned(info.next.word)) return err("Cần từ " + info.next.word);
    var plan = quickPlan(info.next.cost); if (!plan) return err("Thiếu tài nguyên thô");
    plan.forEach(function (r) { pay(r.in); s.craft[r.station].push({ recipe: r.id, left: r.time * qk(), total: r.time * qk(), forPending: true }); });
    s.pendingCore = true;
    toast("Thợ đang chế nguyên liệu để nâng thành lên " + info.next.name + "…", "info");
    return { ok: true, pending: true };
  };

  // ---------------- Sát thương công trình (siege gọi) ----------------
  W.damageBuilding = function (b, amt, dtype) {
    var s = S(); if (!b || b.hp <= 0) return;
    var def = LH.BUILDINGS[b.type];
    if (def && def.indestructible) return;
    b.hp -= amt; b.flash = 0.12;
    if (b.type === "core") {
      LH.bus.emit("coreHit", { hp: Math.max(0, b.hp), maxHp: b.maxHp });
      if (b.hp <= 0) b.hp = 0;
      return;
    }
    if (b.hp <= 0) W.destroyBuilding(b);
  };
  W.destroyBuilding = function (b) {
    if (b.type === "core") return;
    removeBuilding(b);
    LH.bus.emit("destroyed", { id: b.id, type: b.type, x: b.x, y: b.y, size: b.size });
    W.computeStats();
  };

  // ---------------- Chỉ số ----------------
  W.computeStats = function () {
    var s = S(); if (!s) return;
    var dp = 0, ap = 0;
    s.buildings.forEach(function (b) {
      var d;
      if (b.type === "core") { d = LH.CORE_LEVELS[s.coreLevel].dp; dp += d * (b.maxHp ? b.hp / b.maxHp : 1); return; }
      var def = LH.BUILDINGS[b.type];
      dp += (def.dp || 0) * (b.maxHp > 0 ? b.hp / b.maxHp : 1);
      ap += (def.ap || 0) * LH.UPGRADE.apMul[b.level - 1];
    });
    s.stats.dp = Math.round(dp); s.stats.ap = Math.round(ap); s.stats.mpt = s.stats.dp + s.stats.ap;
    s.stats.threshold = s.level.threshold;
  };

  // ---------------- Pha ----------------
  function setPhase(p) { var s = S(); s.phase = p; LH.bus.emit("phase", { phase: p }); }
  function toWarning(why) {
    var s = S(); if (s.phase !== "build") return;
    s.warnLeft = R.warningTime; setPhase("warning");
    toast(why === "mpt" ? "Thành đã lớn mạnh, quân địch phát hiện ra rồi! Còn " + R.warningTime + " giây" : why === "ready" ? "Sẵn sàng! Quân địch đang tới" : "Hết giờ dựng thành! Quân địch đang tới", "big");
  }
  W.ready = function () {
    var s = S(); if (!s || s.phase !== "build" || s.mode === "tutorial") return;
    var bonus = Math.min(3, Math.floor(s.buildLeft / 30) * R.readyBonusPer30s);
    var got = [];
    for (var i = 0; i < bonus; i++) { var ch = W.neededLetter() || randomLetter(); giveLetter(ch, true); got.push(ch); }
    if (got.length) toast("Thưởng sẵn sàng sớm: " + got.join(" "), "good");
    if (s.endlessBuild) { s.endlessBuild = false; LH.siege.startWave(s.wave + 1); return; }
    // nhớ lúc bấm sớm để màn thua giải thích được (bản 1.5)
    s.readyEarly = { left: Math.round(s.buildLeft), towers: s.buildings.filter(function (b) { return LH.BUILDINGS[b.type] && LH.BUILDINGS[b.type].gun; }).length };
    toWarning("ready");
  };
  W.callWave = function () {
    var s = S(); if (!s || s.phase !== "break") return;
    for (var i = 0; i < R.callEarlyBonus; i++) giveLetter(W.neededLetter() || randomLetter(), false);
    if (LH.siege && typeof LH.siege.callWave === "function") LH.siege.callWave();
    else { s.breakLeft = 0; }
  };
  W.bell = function () {
    var s = S(); if (!s) return;
    if (s.phase !== "siege" && s.phase !== "break") return err("Chuông chỉ dùng khi công thành");
    if (s.bell.cd > 0) return err("Chuông đang hồi");
    s.bell.cd = R.bellCooldown;
    if (LH.siege && typeof LH.siege.bell === "function") LH.siege.bell();
    else { s.bell.active = R.bellDur; s.buildings.forEach(function (b) { if (b.maxHp > 0) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * R.bellHeal); }); }
    LH.bus.emit("bell", {});
    return { ok: true };
  };

  function updatePhase(dt) {
    var s = S();
    if (s.mode === "tutorial") return;   // Tập xây thành: không giới hạn giờ, không có địch
    if (s.phase === "build") {
      s.buildLeft -= dt;
      if (!s.endlessBuild && s.stats.mpt >= s.stats.threshold && !s.warnedByMpt) { s.warnedByMpt = true; toWarning("mpt"); }
      else if (s.buildLeft <= 0) {
        if (s.endlessBuild) { s.endlessBuild = false; LH.siege.startWave(s.wave + 1); }
        else toWarning("time");
      }
    } else if (s.phase === "warning") {
      s.warnLeft -= dt;
      if (s.warnLeft <= 0) {
        if (LH.siege && typeof LH.siege.startWave === "function") LH.siege.startWave(1);
        else setPhase("siege");
      }
    }
    if (s.bell.cd > 0) s.bell.cd -= dt;
    if (s.bell.active > 0) s.bell.active -= dt;
    // Vô tận: siege tự chuyển sang pha "build" sau mỗi buildEvery đợt (đặt buildLeft); world chỉ đánh dấu
    if (s.mode === "endless" && s.phase === "build" && s.wave > 0 && !s.endlessBuild && s._lastEndlessBuild !== s.wave) {
      s._lastEndlessBuild = s.wave; s.endlessBuild = true; toast("Nghỉ dựng thành " + LH.fmtTime(s.buildLeft) + "!", "big");
    }
    if (s.mode === "endless" && s.wave > LH.profile.endlessBest) { LH.profile.endlessBest = s.wave; }
  }

  // ---------------- Kinh tế: hồi node, sản xuất, giếng chữ, núi lửa ----------------
  function updateEconomy(dt) {
    var s = S(), m = s.map, i;
    s.regrowT -= dt;
    if (s.regrowT <= 0) {
      s.regrowT = 0.5;
      for (i = 0; i < m.nodes.length; i++) { var n = m.nodes[i]; if (!n.ready && s.t >= n.regrowAt) n.ready = true; }
    }
    for (i = 0; i < s.buildings.length; i++) {
      var b = s.buildings[i], def = LH.BUILDINGS[b.type];
      if (!def || !def.prod) continue;
      b.prodT += dt;
      if (b.prodT >= def.prod.interval) { b.prodT -= def.prod.interval; s.inv[def.prod.res]++; if (Math.random() < 0.35) LH.bus.emit("harvest", { res: def.prod.res, n: 1, x: b.x + 1, y: b.y + 1, auto: true }); }
    }
    // Giếng chữ
    s.wellT += dt;
    if (s.wellT >= R.wellEvery) {
      s.wellT = 0;
      var ch = W.neededLetter();
      if (ch) {
        var c = s.core, spot = null, rng = LH.rng(Math.floor(s.t * 100));
        for (var tries = 0; tries < 20 && !spot; tries++) {
          var tx = c.x - 1 + rng.int(0, 4), ty = c.y - 1 + rng.int(0, 4);
          if ((tx < c.x || tx > c.x + c.size - 1 || ty < c.y || ty > c.y + c.size - 1) && heroPass(tx, ty) && !nodeAt(tx, ty) && !W.buildingAt(tx, ty)) spot = { x: tx, y: ty };
        }
        if (spot) { W.addLetter(ch, spot.x, spot.y); if (LH.render && LH.render.fx) LH.render.fx("spark", spot.x + 0.5, spot.y + 0.5); }
        else giveLetter(ch);
      }
    }
    // Núi lửa phun: rải điểm lưu huỳnh / than mới trên sườn tro
    s.eruptT -= dt;
    if (s.eruptT <= 0) {
      s.eruptT = 120;
      var rr = LH.rng(Math.floor(s.t) + 99), added = 0;
      for (var k = 0; k < 400 && added < 5; k++) {
        var x = rr.int(0, m.w - 1), y = rr.int(0, m.h - 1), idx = y * m.w + x;
        if (m.terrain[idx] !== LH.T.ASH || m.nodeAt[idx] >= 0 || s.occ[idx] >= 0) continue;
        var node = { id: LH.uid() + 100000, kind: rr() < 0.5 ? "sulf" : "coalv", x: x, y: y, ready: true, regrowAt: 0 };
        m.nodes.push(node); m.nodeAt[idx] = node.id; added++;
      }
      if (added) { toast("Núi lửa phun! Có thêm lưu huỳnh và than", "info"); LH.bus.emit("terrainChanged", {}); }
    }
  }

  // ---------------- NPC & nhiệm vụ ----------------
  function assignQuests(rng) {
    var s = S(), lw = s.levelWords;
    var quizPool = lw.required.concat(lw.bonus).concat(Object.keys(LH.profile.words)).filter(function (w, i, a) { return LH.WORDS[w] && a.indexOf(w) === i; });
    s.map.npcs.forEach(function (npc, i) {
      var tpl = LH.QUESTS[(i + rng.int(0, LH.QUESTS.length - 1)) % LH.QUESTS.length];
      var q = { type: tpl.type, reward: tpl.reward, rn: tpl.rn || 0, text: tpl.text };
      if (tpl.type === "bring") { q.res = tpl.res; q.n = tpl.n; q.text = tpl.text.replace("{n}", tpl.n).replace("{res}", LH.RES[tpl.res].name.toLowerCase()); }
      else {
        var w = rng.pick(quizPool); q.word = w;
        q.text = tpl.text.replace("{word}", w);
        if (tpl.type === "quiz") {
          var others = Object.keys(LH.WORDS).filter(function (x) { return x !== w; }); rng.shuffle(others);
          var opts = [w, others[0], others[1]]; rng.shuffle(opts);
          q.options = opts.map(function (o) { return { label: LH.WORDS[o].vi, icon: LH.WORDS[o].icon }; });
          q.answer = opts.indexOf(w);
        } else { // spell: chọn cách viết đúng
          var wrong1 = swapLetters(w, rng), wrong2 = dropLetter(w, rng);
          var sp = [w, wrong1, wrong2]; rng.shuffle(sp);
          q.text = "Từ nào viết đúng nghĩa \"" + LH.WORDS[w].vi + "\"? Đúng thì ta tặng cả bộ chữ!";
          q.options = sp.map(function (o) { return { label: o, icon: "" }; });
          q.answer = sp.indexOf(w);
        }
      }
      npc.quest = q; npc.state = "new";
    });
  }
  function swapLetters(w, rng) { if (w.length < 3) return w + w[0]; var a = w.split(""), i = rng.int(0, a.length - 2); var t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; var r = a.join(""); return r === w ? w.slice(1) + w[0] : r; }
  function dropLetter(w, rng) { var i = rng.int(1, w.length - 1); return w.slice(0, i) + w.slice(i + 1) + (w.length < 4 ? "E" : ""); }

  W.npcInfo = function (id) {
    var s = S(), npc = null; s.map.npcs.forEach(function (n) { if (n.id === id) npc = n; });
    if (!npc) return null;
    var q = npc.quest, canTurnIn = false;
    if (q && q.type === "bring") canTurnIn = (s.inv[q.res] || 0) >= q.n;
    var rewardText = q.reward === "word" ? "cả bộ chữ của một từ" : q.rn + " chữ cái đang cần";
    return { id: id, name: npc.name, state: npc.state, type: q.type, text: npc.state === "done" ? "Cảm ơn cháu nhiều nhé! Chúc cháu giữ thành thật vững." : q.text,
      res: q.res, n: q.n, have: q.res ? s.inv[q.res] : 0, word: q.word, options: q.options || null, canTurnIn: canTurnIn, reward: rewardText,
      choices: q.options ? q.options.map(function (o) { return { text: o.label, icon: o.icon }; }) : null,
      quest: { type: q.type, word: q.word, res: q.res, n: q.n, choices: q.options ? q.options.map(function (o) { return { text: o.label, icon: o.icon }; }) : null } };
  };
  W.npcAccept = function (id) { var s = S(); s.map.npcs.forEach(function (n) { if (n.id === id && n.state === "new") { n.state = "active"; LH.bus.emit("quest", { id: id, state: "active" }); } }); return { ok: true }; };
  function rewardNpc(npc) {
    var s = S(), q = npc.quest, got = [];
    if (q.reward === "word") {
      var w = null, lw = s.levelWords;
      if (s.pinned && !learned(s.pinned)) w = s.pinned;
      if (!w) for (var i = 0; i < lw.required.length; i++) if (!learned(lw.required[i])) { w = lw.required[i]; break; }
      if (w) { var info = W.wordInfo(w); for (var j = 0; j < w.length; j++) if (!info.have[j]) { giveLetter(w[j], true); got.push(w[j]); } }
      if (!got.length) for (j = 0; j < 3; j++) { var ch = randomLetter(); giveLetter(ch, true); got.push(ch); }
    } else for (var k = 0; k < q.rn; k++) { var c = W.neededLetter() || randomLetter(); giveLetter(c, true); got.push(c); }
    npc.state = "done";
    LH.bus.emit("quest", { id: npc.id, state: "done" });
    LH.bus.emit("chest", { x: npc.x + 0.5, y: npc.y + 0.5, letters: got });
    toast(npc.name + " tặng chữ: " + got.join(" "), "good");
    checkReadyWords();
  }
  W.npcTurnIn = function (id) {
    var s = S(), npc = null; s.map.npcs.forEach(function (n) { if (n.id === id) npc = n; });
    if (!npc || npc.state === "done") return err("Nhiệm vụ đã xong");
    var q = npc.quest; if (q.type !== "bring") return err("Hãy trả lời câu đố");
    if ((s.inv[q.res] || 0) < q.n) return err("Chưa đủ " + q.n + " " + LH.RES[q.res].name);
    s.inv[q.res] -= q.n; rewardNpc(npc);
    return { ok: true };
  };
  W.npcAnswer = function (id, choice) {
    var s = S(), npc = null; s.map.npcs.forEach(function (n) { if (n.id === id) npc = n; });
    if (!npc || npc.state === "done") return err("Nhiệm vụ đã xong");
    var q = npc.quest;
    if (choice === q.answer) { if (LH.audio && LH.audio.say) LH.audio.say(q.word); rewardNpc(npc); return { ok: true, correct: true }; }
    LH.bus.emit("error", { text: "Chưa đúng, thử lại nhé!" }); LH.bus.emit("quizWrong", { word: q.word });
    return { ok: true, correct: false };
  };
  function questProgress() { /* chỗ để mở rộng: báo khi đủ tài nguyên nhiệm vụ */
    var s = S();
    s.map.npcs.forEach(function (n) { if (n.state === "active" && n.quest.type === "bring" && s.inv[n.quest.res] >= n.quest.n && !n._told) { n._told = true; toast("Đủ " + LH.RES[n.quest.res].name + " cho " + n.name + " rồi!", "good"); } });
  }

  // ---------------- Kết thúc màn ----------------
  LH.bus.on("won", function () {
    var s = S(); if (!s || s._final) return; s._final = true;
    if (s.mode === "tutorial") {
      s.result = { win: true, tutorial: true, stars: 3, coreFrac: 1, wordsLearned: Object.keys(s.done) };
      LH.profile.tutorialDone = true; saveProfile(); W.clearSave();
      return;
    }
    var frac = s.core.maxHp ? s.core.hp / s.core.maxHp : 0, stars = 1;
    if (frac >= R.stars[1]) stars = 2; if (frac >= R.stars[2]) stars = 3;
    var learnedHere = Object.keys(s.done);
    s.result = { win: true, stars: stars, coreFrac: frac, wordsLearned: learnedHere };
    if (s.mode === "campaign") {
      var id = s.level.id;
      LH.profile.stars[id] = Math.max(LH.profile.stars[id] || 0, stars);
      LH.profile.unlocked = Math.max(LH.profile.unlocked, Math.min(LH.LEVELS.length, id + 1));
    }
    saveProfile(); W.clearSave();
  });
  LH.bus.on("lost", function () {
    var s = S(); if (!s || s._final) return; s._final = true;
    s.result = { win: false, stars: 0, coreFrac: 0, wordsLearned: Object.keys(s.done), tip: lossTip() };
    if (s.mode === "endless") LH.profile.endlessBest = Math.max(LH.profile.endlessBest, s.wave - 1);
    saveProfile(); W.clearSave();
  });
  function lossTip() {
    var s = S(), types = {};
    var re = s.readyEarly;
    if (re && re.left >= 90 && s.wave <= 1) return "Em đã bấm Sẵn sàng khi còn " + LH.fmtTime(re.left) + " để xây" + (re.towers ? "" : " mà thành chưa có tháp canh") + ". Lần sau hãy xây tháp canh quanh thành rồi mới gọi địch nhé!";
    s.enemies.forEach(function (e) { types[e.type] = (types[e.type] || 0) + 1; });
    var worst = null, n = 0; for (var k in types) if (types[k] > n) { n = types[k]; worst = k; }
    var tips = { ram: ["flame", "catapult"], siegetower: ["flame", "catapult"], shield: ["catapult", "crossbow", "trap"], wolf: ["trap", "guardpost", "fence"],
      balloon: ["tower", "flak", "crossbow", "rocket"], bees: ["flak", "laser", "tower"], tank: ["cannon", "laser"], airship: ["flak", "rocket", "laser"], sapper: ["moat", "guardpost"],
      slinger: ["catapult", "rocket"], healer: ["crossbow", "cannon"], grunt: ["tower", "trap"], boss1: ["catapult", "crossbow"], boss2: ["laser", "rocket"] };
    if (!worst) return "Xây thêm Tháp canh quanh lõi thành nhé!";
    var opts = (tips[worst] || ["tower"]).filter(function (t) { return typeUnlocked(t); });
    var name = LH.ENEMIES[worst] ? LH.ENEMIES[worst].name : "địch";
    if (!opts.length) return name + " rất mạnh. Hãy tìm thêm từ mới để có khí cụ khắc chế!";
    return name + " đã phá thành. Thử xây thêm " + opts.map(function (t) { return LH.BUILDINGS[t].name; }).join(" hoặc ") + ".";
  }


  // ---------------- Hướng dẫn từng bước (màn 1) ----------------
  // state.guide = { step, total, text, target: {x, y} | null, button: "bWords"|"bBuild"|"ready"|"home"|"bShout"|null }
  var GUIDE_TOTAL = 9;
  function nearestOf(list, pred) {
    var h = S().hero, best = null, bd = 1e9;
    for (var i = 0; i < list.length; i++) { var o = list[i]; if (!pred(o)) continue; var dx = o.x + 0.5 - h.x, dy = o.y + 0.5 - h.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = o; } }
    return best;
  }
  function wordStep(step, word) {
    var s = S(), info = W.wordInfo(word);
    if (info.state === "learned") return null;
    s.pinned = word;
    if (info.state === "ready") return { step: step, text: "Đủ chữ " + word + " rồi! Chạm từ " + word + " ở bảng Từ vựng (hoặc bấm Sổ từ đang nháy) để ghép.", button: "bWords", word: word, ph: "Bấm Ghép ở từ " + word + " (đang nháy), rồi chạm các chữ theo đúng thứ tự.", target: null };
    var need = {}, miss = [];
    for (var i = 0; i < word.length; i++) if (!info.have[i]) { need[word[i]] = 1; miss.push(word[i]); }
    var L = nearestOf(s.map.letters, function (l) { return !l.taken && need[l.ch]; });
    return { step: step, text: "Đi nhặt chữ " + miss.join(" ") + " để ghép từ " + word + " (" + info.vi + "). Đi theo mũi tên hồng, đi ngang qua chữ là nhặt được.",
      button: null, target: L ? { x: L.x + 0.5, y: L.y + 0.5 } : null, tip: L ? "Đi nhặt chữ " + L.ch : null, find: true };
  }
  var GATHER_TIP = { wood: "Chạm vào cây để chặt gỗ", stone: "Chạm vào tảng đá", clay: "Chạm vào bãi đất sét", food: "Chạm vào bụi quả", sand: "Chạm vào đụn cát", iron: "Chạm vào mạch sắt", coal: "Chạm vào vỉa than" };
  function gatherStep(step, res, need, text) {
    var s = S(), kinds = {};
    for (var k in LH.NODE) if (LH.NODE[k].res === res) kinds[k] = 1;
    var N = nearestOf(s.map.nodes, function (n) { return n.ready && kinds[n.kind]; });
    return { step: step, text: text + " (đang có " + (s.inv[res] || 0) + "/" + need + ")", button: null, target: N ? { x: N.x + 0.5, y: N.y + 0.5 } : null, tip: GATHER_TIP[res] || "Chạm vào đây", find: true };
  }
  // bản 1.6: trước khi xây hay nâng thành, đưa bé về căn cứ (đứng xa thì bấm Về thành)
  function homeStep(step, why) {
    var s = S(), c = s.core, cx = c.x + c.size / 2, cy = c.y + c.size / 2;
    if (LH.dist(s.hero.x, s.hero.y, cx, cy) <= 6.5) return null;
    var can = !(s.hero.homeCd > 0);
    return { step: step, text: why + " Trước hết về căn cứ: " + (can ? "bấm Về thành (đang nháy)." : "đi theo mũi tên hồng về thành."),
      button: can ? "home" : null, target: { x: cx, y: cy }, tip: can ? "Bấm Về thành" : "Đi về thành", home: true };
  }
  function computeGuide() {
    var s = S(), g;
    if (s.phase === "won" || s.phase === "lost") return null;
    // tháp đang chờ thợ chế nguyên liệu (Xây nhanh) cũng tính, để bước hướng dẫn không lùi (bản 1.5)
    var towers = 0, pendT = 0; s.buildings.forEach(function (b) { if (b.type === "tower") towers++; });
    s.pending.forEach(function (p) { if (p.type === "tower") { towers++; pendT++; } });
    var c = s.core, cx = c.x + c.size / 2, cy = c.y + c.size / 2, far = LH.dist(s.hero.x, s.hero.y, cx, cy) > R.commandRadius;
    if (s.phase === "warning") return { step: 8, text: "Quân địch sắp tới từ cổng cắm cờ đỏ (mũi tên đỏ)! " + (far ? "Bấm Về thành (đang nháy) để đứng gần thành: tháp sẽ bắn nhanh hơn." : "Đứng gần thành để tháp bắn nhanh hơn nhé."), button: far ? "home" : null, target: far ? { x: cx, y: cy } : null };
    if (s.phase === "siege" || s.phase === "break") {
      if (far) return { step: 9, text: "Về gần thành để chỉ huy: bấm Về thành (đang nháy).", button: "home", target: { x: cx, y: cy } };
      return { step: 9, text: "Địch tới gần thì bấm Hô! để làm chậm chúng. Thành hay tháp bị hư: chạm vào nó rồi bấm Sửa. Giữ thành tới hết " + s.waveCount + " đợt là thắng!", button: "bShout", target: null };
    }
    if ((g = wordStep(1, "WOOD"))) return g;
    if (towers === 0 && s.inv.wood + s.inv.plank * 2 < 12) return gatherStep(2, "wood", 12, "Từ WOOD mở cách làm ván gỗ. Chạm vào cái cây có mũi tên để chặt gỗ, đứng chờ một chút là có gỗ.");
    if ((g = wordStep(3, "STONE"))) return g;
    if (towers === 0 && s.inv.stone + s.inv.block * 2 < 6) return gatherStep(4, "stone", 6, "Từ STONE mở cách làm khối đá. Chạm vào tảng đá có mũi tên để lấy đá.");
    if ((g = wordStep(5, "TOWER"))) return g;
    if (towers < 3) {
      var cost = LH.BUILDINGS.tower.cost;
      if (!hasAll(cost) && !quickPlan(cost)) {
        var lackWood = s.inv.wood + s.inv.plank * 2 < 10;
        return gatherStep(6, lackWood ? "wood" : "stone", lackWood ? 10 : 4, "Cần thêm " + (lackWood ? "gỗ" : "đá") + " để xây tháp canh thứ " + (towers + 1) + ". Chạm vào " + (lackWood ? "cây" : "tảng đá") + " có mũi tên.");
      }
      var hs6 = homeStep(6, "Đủ nguyên liệu xây tháp canh " + (towers + 1) + "/3!"); if (hs6) return hs6;
      return { step: 6, text: "Xây tháp canh " + (towers + 1) + "/3: bấm Xây (đang nháy).", button: "bBuild", build: "tower", tab: LH.BUILDINGS.tower.cat,
        ph: "Bấm nút đang nháy ở Tháp canh, rồi chạm một ô cỏ trong vòng nét đứt quanh thành và bấm ✓.", target: { x: cx, y: cy } };
    }
    if (pendT && s.phase === "build") return { step: 6, text: "Thợ đang làm nguyên liệu cho " + pendT + " tháp canh, chờ chút nhé! Tháp sẽ tự mọc lên.", button: null, target: { x: cx, y: cy }, wait: true };
    if (s.phase === "build") return { step: 7, text: "Thành đã có 3 tháp canh! Bấm Sẵn sàng! (đang nháy) để gọi địch sớm và được thưởng chữ. Hoặc đi nhặt thêm chữ F E N C E để xây hàng rào.", button: "ready", target: null };
    return null;
  }
  // ---------------- Tập xây thành: 25 bước tới Lâu đài có khí cụ hiện đại (bản 1.4, bản 1.8 thêm khí cụ bắt buộc) ----------------
  // Mỗi bước tự xong khi bé làm xong việc; bước lấy tài nguyên tính đúng số còn thiếu cho việc kế tiếp.
  var TUT_TOTAL = 25;
  // xong phần tập khi: Lâu đài + có Súng phòng không + có Giàn tên lửa
  function tutDone() { var s = S(); return s.coreLevel >= 2 && countType("flak") > 0 && countType("rocket") > 0; }
  W.tutDone = function () { var s = S(); return !!s && s.mode === "tutorial" && tutDone(); };
  // bước xây một khí cụ (bắt buộc): đủ đồ thì về thành, bấm Xây; thiếu thì dẫn đi lấy
  function tutBuildStep(step, type, why) {
    var s = S(), def = LH.BUILDINGS[type];
    for (var i = 0; i < s.pending.length; i++) if (s.pending[i].type === type) return { step: step, text: "Thợ đang chuẩn bị nguyên liệu để xây " + def.name + ", chờ chút nhé! Khí cụ sẽ tự mọc lên.", button: null, target: coreTarget(), wait: true };
    if (!hasAll(def.cost) && !quickPlan(def.cost)) return tutGather(step, rawShort(def.cost), "Cần thêm nguyên liệu để xây " + def.name + ".");
    var hs = homeStep(step, why); if (hs) return hs;
    return { step: step, text: why + " Bấm Xây (đang nháy) để xây " + def.name + ".", button: "bBuild", tab: def.cat, build: type,
      ph: "Bấm nút đang nháy ở " + def.name + ", rồi chạm ô sáng gần thành và bấm ✓.", target: coreTarget() };
  }
  // bước hóa khí cụ: chạm vào khí cụ cũ, bấm nút Hóa (đang nháy)
  function tutEvolveStep(step, from, why) {
    var s = S(), b = null, ev = LH.EVOLVE[from], to = LH.BUILDINGS[ev.to];
    for (var i = 0; i < s.buildings.length; i++) if (s.buildings[i].type === from) { b = s.buildings[i]; break; }
    if (!b) return tutBuildStep(step, from, "Cần có " + LH.BUILDINGS[from].name + " trước đã.");
    if (s.pendingEvo) return { step: step, text: "Thợ đang chế nguyên liệu để làm " + to.name + ". Chờ một chút nhé!", button: null, target: { x: b.x + 0.5, y: b.y + 0.5 }, wait: true };
    if (!hasAll(ev.cost) && !quickPlan(ev.cost)) return tutGather(step, rawShort(ev.cost), "Cần thêm nguyên liệu để làm " + to.name + ".");
    var hs = homeStep(step, why); if (hs) return hs;
    return { step: step, text: why + " Chạm vào " + LH.BUILDINGS[from].name + ", bấm Hóa (đang nháy).", button: null, bld: b.id, evolve: true,
      tip: "Chạm vào " + LH.BUILDINGS[from].name, ph: "Bấm nút đang nháy để " + LH.BUILDINGS[from].name + " hóa thành " + to.name + ".", target: { x: b.x + 0.5, y: b.y + 0.5 } };
  }
  LH.bus.on("harvest", function (d) { var s = S(); if (s && s.mode === "tutorial" && d && !d.auto && LH.RES[d.res]) s.tut.h[d.res] = (s.tut.h[d.res] || 0) + 1; });
  LH.bus.on("craft", function (d) { var s = S(); if (s && s.mode === "tutorial" && d) s.tut.c[d.recipe] = (s.tut.c[d.recipe] || 0) + 1; });
  // bản 1.5: chỉ tính lần khai thác SAU khi học từ, để bước "chặt cây / đập đá / đào sét" luôn được tập (trước đó bé có thể lỡ tay đập đá)
  var TUT_RES = { WOOD: "wood", STONE: "stone", CLAY: "clay" };
  LH.bus.on("spell", function (d) { var s = S(); if (s && s.mode === "tutorial" && d && TUT_RES[d.word]) s.tut.h[TUT_RES[d.word]] = 0; });
  // tài nguyên thô còn thiếu để có đủ "cost" (tính qua các công thức chế)
  function rawShort(cost) {
    var s = S(), inv = {}, short = {}, k;
    for (k in s.inv) if (k !== "letters") inv[k] = s.inv[k];
    function need(mat, n, depth) {
      var have = inv[mat] || 0;
      if (have >= n) { inv[mat] = have - n; return; }
      var lack = n - have; inv[mat] = 0;
      var r = recipeFor(mat);
      if (!r || LH.RES[mat] || depth > 6) { short[mat] = (short[mat] || 0) + lack; return; }
      var times = Math.ceil(lack / r.n);
      for (var kk in r.in) need(kk, r.in[kk] * times, depth + 1);
      inv[mat] += times * r.n - lack;
    }
    for (k in cost) need(k, cost[k], 0);
    return short;
  }
  var NODE_WORD = { wood: "cái cây", stone: "tảng đá", clay: "bãi đất sét", food: "bụi quả", sand: "đụn cát", iron: "mạch sắt", coal: "vỉa than" };
  function tutGather(step, short, why) {
    var s = S(), best = null, k;
    for (k in short) if (LH.RES[k] && (!best || short[k] > short[best])) best = k;
    if (!best) return { step: step, text: why + " Thiếu " + Object.keys(short).map(function (m) { return (LH.MAT[m] || {}).name || m; }).join(", ") + ".", button: null, target: null };
    var nm = LH.RES[best].name.toLowerCase();
    return gatherStep(step, best, (s.inv[best] || 0) + short[best], why + " Còn thiếu " + short[best] + " " + nm + ": chạm vào " + (NODE_WORD[best] || "chỗ có " + nm) + " có mũi tên hồng để lấy");
  }
  function coreTarget() { var c = S().core; return { x: c.x + c.size / 2, y: c.y + c.size / 2 }; }
  function coreStep(step) {
    var s = S(), info = W.coreInfo(); if (info.max) return null;
    var nm = info.next.name;
    if (!info.can && !info.quick) return tutGather(step, rawShort(info.next.cost), "Để nâng thành lên " + nm + " cần thêm nguyên liệu.");
    var bn = info.can ? "⬆ Nâng lõi" : "⚡ Nâng nhanh";
    var hs = homeStep(step, "Từ " + info.next.word + " mở bản vẽ " + nm + "!"); if (hs) return hs;
    return { step: step, text: "Từ " + info.next.word + " mở bản vẽ " + nm + "! Chạm vào thành (mũi tên hồng), bấm " + bn + ".", button: null, core: true, tip: "Chạm vào thành",
      ph: "Bấm " + bn + " (đang nháy): thợ tự làm phần còn thiếu rồi nâng thành lên " + nm + ".", target: coreTarget() };
  }
  function computeTutorial() {
    var s = S(), g, h = s.tut.h, c = s.tut.c;
    if (s.phase === "won" || tutDone()) return null;
    if (s.pendingCore) return { step: s.coreLevel === 0 ? 7 : 21, text: "Thợ đang làm ván, khối đá, gạch, tường… để nâng thành. Chờ một chút nhé! (Bấm Chế để xem tiến độ.)", button: null, target: coreTarget(), wait: true };
    if ((g = wordStep(1, "WOOD"))) return g;
    if (!h.wood) return gatherStep(2, "wood", (s.inv.wood || 0) + 3, "Từ WOOD (gỗ) giúp em chặt cây. Chạm vào cái cây có mũi tên hồng, đứng chờ một chút là có gỗ");
    if (!c.plank) {
      if (s.craft.core.length) return { step: 3, text: "Thợ đang bào ván gỗ ở thành, chờ một chút nhé!", button: null, target: coreTarget(), wait: true };
      return { step: 3, text: "Gỗ làm được ván. Bấm Chế (đang nháy).", button: "bCraft", tab: "core", recipe: "plank", ph: "Bấm ×1 ở Ván (đang nháy), thợ sẽ bào ván.", target: null };
    }
    if ((g = wordStep(4, "STONE"))) return g;
    if (!h.stone) return gatherStep(5, "stone", (s.inv.stone || 0) + 3, "Từ STONE (đá) giúp em đập đá. Chạm vào tảng đá có mũi tên hồng để lấy đá");
    if (s.coreLevel < 1) {
      if ((g = wordStep(6, "FORT"))) return g;
      return coreStep(7);
    }
    // bản 1.8: thành phải có khí cụ để giữ thành, nên xây tháp canh và máy bắn đá là bắt buộc
    if ((g = wordStep(8, "TOWER"))) return g;
    if (!countType("tower") && !countType("flak")) return tutBuildStep(9, "tower", "Thành đã lên Đồn! Thành cần khí cụ để bắn quân địch. Tháp canh bắn tên được cả lính bay.");
    if ((g = wordStep(10, "CATAPULT"))) return g;
    if (!countType("catapult") && !countType("rocket")) return tutBuildStep(11, "catapult", "Máy bắn đá ném đá thật xa, phá được xe húc và lính khiên.");
    if ((g = wordStep(12, "CLAY"))) return g;
    if (!h.clay) return gatherStep(13, "clay", (s.inv.clay || 0) + 2, "Từ CLAY (đất sét) giúp em đào đất sét ở bờ sông. Chạm vào bãi đất sét có mũi tên hồng");
    if ((g = wordStep(14, "FIRE"))) return g;
    if ((g = wordStep(15, "OVEN"))) return g;
    if (!countType("oven")) {
      var oc = LH.BUILDINGS.oven.cost;
      if (s.pending.length) return { step: 16, text: "Thợ đang chuẩn bị đá và gỗ để xây Lò nung, chờ chút nhé!", button: null, target: coreTarget(), wait: true };
      if (!hasAll(oc) && !quickPlan(oc)) return tutGather(16, rawShort(oc), "Cần thêm nguyên liệu để xây Lò nung.");
      var hs12 = homeStep(16, "Có lửa (FIRE) và bản vẽ lò (OVEN) rồi!"); if (hs12) return hs12;
      return { step: 16, text: "Có lửa (FIRE) và bản vẽ lò (OVEN) rồi! Bấm Xây (đang nháy) để xây Lò nung.", button: "bBuild", tab: "station", build: "oven",
        ph: "Bấm nút đang nháy ở Lò nung, rồi chạm một ô cỏ trong vòng nét đứt quanh thành và bấm ✓.", target: coreTarget() };
    }
    if (!c.brick) {
      if (s.craft.oven.length) return { step: 17, text: "Gạch đang nung trong lò, chờ một chút nhé!", button: null, target: null, wait: true };
      var bc = LH.RECIPES.filter(function (r) { return r.id === "brick"; })[0].in;
      if (!hasAll(bc)) return tutGather(17, rawShort(bc), "Lò nung cần đất sét để làm gạch.");
      return { step: 17, text: "Lò nung biến đất sét thành gạch. Bấm Chế (đang nháy).", button: "bCraft", tab: "oven", recipe: "brick", ph: "Bấm ×1 ở Gạch (đang nháy), chờ gạch ra lò.", target: null };
    }
    if ((g = wordStep(18, "WALL"))) return g;
    if ((g = wordStep(19, "GATE"))) return g;
    if ((g = wordStep(20, "CASTLE"))) return g;
    if (s.coreLevel < 2) return coreStep(21);
    // bản 1.8: nâng khí cụ lên đời mới (bắt buộc)
    if ((g = wordStep(22, "RADAR"))) return g;
    if (!countType("flak")) return tutEvolveStep(23, "tower", "Có ra-đa rồi! Tháp canh sẽ hóa thành Súng phòng không, bắn rơi lính bay.");
    if ((g = wordStep(24, "ROCKET"))) return g;
    if (!countType("rocket")) return tutEvolveStep(25, "catapult", "Có tên lửa rồi! Máy bắn đá sẽ hóa thành Giàn tên lửa, bắn xa nhất.");
    return null;
  }
  function updateGuide(dt) {
    var s = S(), tut = s.mode === "tutorial";
    if (!(tut || (s.mode === "campaign" && s.levelIndex === 0)) || s.guideOff) { s.guide = null; return; }
    s.guideT = (s.guideT || 0) - dt;
    if (s.guideT > 0) return;
    s.guideT = 0.3;
    var g = tut ? computeTutorial() : computeGuide();
    if (g) g.total = tut ? TUT_TOTAL : GUIDE_TOTAL;
    if (g && (!s.guide || s.guide.step !== g.step)) LH.bus.emit("guide", { step: g.step });
    s.guide = g;
  }
  W.guideOff = function () { var s = S(); if (s) { s.guideOff = true; s.guide = null; } };
  W.guideOn = function () { var s = S(); if (s) { s.guideOff = false; s.guideT = 0; } };

  // ---------------- Vòng cập nhật ----------------
  W.update = function (dt) {
    var s = S(); if (!s || s.paused) return;
    if (s.phase === "won" || s.phase === "lost") { if (LH.siege && LH.siege.update && s.phase !== "lost") { /* để hiệu ứng tàn */ } return; }
    s.t += dt;
    updateHero(dt);
    updateEconomy(dt);
    updateCraft(dt);
    updatePending();
    updateRepair(dt);
    updatePhase(dt);
    updateGuide(dt);
    // bản 1.7: chờ màn nâng thành chạy xong rồi mới hiện màn chiến thắng của phần tập
    // bản 1.8: phần tập xong khi có Lâu đài, Súng phòng không và Giàn tên lửa
    if (s.mode === "tutorial" && tutDone() && s.phase === "build" && !s.pendingEvo) {
      s.tutWinT = s.tutWinT == null ? 3.8 : s.tutWinT - dt;
      if (s.tutWinT <= 0) { setPhase("won"); s.guide = null; LH.bus.emit("won", { tutorial: true }); return; }
    }
    for (var i = 0; i < s.buildings.length; i++) { var b = s.buildings[i]; if (b.flash > 0) b.flash -= dt; }
    if (s.phase === "siege" || s.phase === "break" || s.phase === "warning") { if (LH.siege && typeof LH.siege.update === "function") LH.siege.update(dt); }
    s.statT -= dt;
    if (s.statT <= 0) { s.statT = 0.25; W.computeStats(); }
  };

  // ---------------- Lưu / nạp ----------------
  W.save = function () {
    var s = S(); if (!s || s.result) return;
    var m = s.map;
    var data = {
      v: 1, mode: s.mode, levelIndex: s.levelIndex, endless: s.endlessSpec, t: s.t, savedAt: Date.now(), levelName: s.level.name,
      phase: s.phase, buildLeft: s.buildLeft, wave: s.wave, inv: s.inv, done: s.done, pinned: s.pinned, coreLevel: s.coreLevel, coreHp: s.core.hp,
      review: s.levelWords.review, warnedByMpt: s.warnedByMpt, placed: s.placed,
      hero: { x: s.hero.x, y: s.hero.y },
      buildings: s.buildings.filter(function (b) { return b.type !== "core"; }).map(function (b) { return [b.type, b.x, b.y, b.level, Math.round(b.hp)]; }),
      nodes: m.nodes.filter(function (n) { return !n.ready || n.id >= 100000; }).map(function (n) { return [n.id >= 100000 ? 1 : 0, n.kind, n.x, n.y, n.ready ? 0 : Math.max(0, n.regrowAt - s.t)]; }),
      lettersTaken: m.letters.filter(function (l) { return l.taken && !l.drop; }).map(function (l) { return l.x + "," + l.y + l.ch; }),
      lettersDrop: m.letters.filter(function (l) { return l.drop && !l.taken; }).map(function (l) { return [l.ch, l.x, l.y]; }),
      chests: m.chests.map(function (c) { return c.opened ? 1 : 0; }),
      npcs: m.npcs.map(function (n) { return n.state; }),
      craft: s.craft, tut: s.tut, pendingCore: s.pendingCore
    };
    LH.store.set("save", data);
    saveProfile();
    s.savedAt = data.savedAt;
    return { ok: true, at: data.savedAt };
  };
  // thông tin bản lưu cho nút "Chơi tiếp"
  W.saveInfo = function () {
    var d = LH.store.get("save", null); if (!d) return null;
    return { mode: d.mode, levelIndex: d.levelIndex, name: d.levelName || (d.mode === "endless" ? "Vô tận" : "Màn " + (d.levelIndex + 1)), at: d.savedAt || 0, phase: d.phase, wave: d.wave || 0 };
  };
  W.hasSave = function () { return !!LH.store.get("save", null); };
  W.clearSave = function () { LH.store.set("save", null); };
  W.load = function () {
    var d = LH.store.get("save", null); if (!d) return null;
    var s;
    try {
      s = W.newGame(d.mode === "endless" ? { endless: d.endless, placed: d.placed } : d.mode === "tutorial" ? { tutorial: true, placed: d.placed } : { levelIndex: d.levelIndex, placed: d.placed });
      s.t = d.t; s.inv = d.inv; s.done = d.done || {}; s.pinned = d.pinned; s.levelWords.review = d.review || s.levelWords.review; s.warnedByMpt = !!d.warnedByMpt;
      s.coreLevel = d.coreLevel; s.core.maxHp = LH.CORE_LEVELS[s.coreLevel].hp; s.core.hp = d.coreHp;
      growCore(true);
      s.hero.x = d.hero.x; s.hero.y = d.hero.y;
      d.buildings.forEach(function (a) {
        // bản lưu cũ có công trình nằm trong đất thành: hoàn nguyên liệu thay vì đặt chồng lên thành
        var sz = LH.BUILDINGS[a[0]].size, hit = false;
        for (var yy = 0; yy < sz && !hit; yy++) for (var xx = 0; xx < sz && !hit; xx++) if (inGrounds(a[1] + xx, a[2] + yy)) hit = true;
        if (hit) { var cs = LH.BUILDINGS[a[0]].cost; for (var kk in cs) s.inv[kk] = (s.inv[kk] || 0) + cs[kk]; return; }
        var b = mkBuilding(a[0], a[1], a[2]); b.level = a[3]; b.maxHp = Math.round(LH.BUILDINGS[a[0]].hp * LH.UPGRADE.hpMul[b.level - 1]); b.hp = a[4]; });
      var m = s.map, byPos = {};
      m.nodes.forEach(function (n) { byPos[n.x + "," + n.y] = n; });
      d.nodes.forEach(function (a) {
        if (inGrounds(a[2], a[3])) return;
        var n = a[0] ? null : byPos[a[2] + "," + a[3]];
        if (!n) { n = { id: LH.uid() + 100000, kind: a[1], x: a[2], y: a[3], ready: true, regrowAt: 0 }; m.nodes.push(n); m.nodeAt[a[3] * m.w + a[2]] = n.id; }
        if (a[4] > 0) { n.ready = false; n.regrowAt = s.t + a[4]; }
      });
      var taken = {}; d.lettersTaken.forEach(function (k) { taken[k] = 1; });
      m.letters.forEach(function (l) { if (taken[l.x + "," + l.y + l.ch]) l.taken = true; });
      d.lettersDrop.forEach(function (a) { W.addLetter(a[0], a[1], a[2]); });
      m.chests.forEach(function (c, i) { if (d.chests[i]) c.opened = true; });
      m.npcs.forEach(function (n, i) { if (d.npcs[i]) n.state = d.npcs[i]; });
      if (d.craft) s.craft = d.craft;
      if (d.tut) s.tut = d.tut;
      s.pendingCore = !!d.pendingCore;
      if (s.mode === "tutorial") { s.phase = "build"; s.buildLeft = Infinity; }
      else if (d.phase === "build" || d.phase === "warning") { s.phase = "build"; s.buildLeft = Math.max(20, d.buildLeft); }
      else { s.wave = d.wave; s.phase = "break"; s.breakLeft = 10; }
      LH.bus.emit("phase", { phase: s.phase });
      LH.bus.emit("terrainChanged", {});
      W.computeStats();
    } catch (e) { console.error("load", e); W.clearSave(); return null; }
    return s;
  };
})();
