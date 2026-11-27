// Letterhold · dev/mock-state.js – LH.state giả (đúng hình dạng CONTRACT mục 2) để chạy thử render.js khi chưa có world/mapgen/siege.
"use strict";
(function () {
  var LH = window.LH, T = LH.T;
  var M = LH.mock = {};

  function makeMap(w, h, seed) {
    var n1 = LH.noise2(seed), n2 = LH.noise2(seed + 7), n3 = LH.noise2(seed + 13);
    var ter = new Uint8Array(w * h), x, y;
    var bx = Math.floor(w / 2) - 2, by = Math.floor(h / 2) - 2; // lõi 3×3
    var vx = w - 10, vy = h - 10;                                  // núi lửa
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var t = T.GRASS, e = n1(x / 13, y / 13, 4), f = n2(x / 8, y / 8, 3), db = Math.sqrt((x - bx) * (x - bx) + (y - by) * (y - by));
      if (f > 0.58) t = T.FOREST;
      if (e > 0.6 && db > 9) t = T.HILL;
      if (e > 0.68 && db > 11) t = T.MOUNTAIN;
      if (x > w * 0.7 && y < h * 0.33 && n3(x / 10, y / 10, 3) > 0.42) t = T.DESERT;
      var dv = Math.sqrt((x - vx) * (x - vx) + (y - vy) * (y - vy));
      if (dv < 7.5) t = T.ASH; if (dv < 2.6) t = T.LAVA;
      if (dv > 3 && dv < 6 && Math.abs(Math.atan2(y - vy, x - vx) + 2.3) < 0.18) t = T.LAVA; // dòng dung nham
      var sea = 4 + n3(y / 9, 3, 2) * 4;
      if (x < sea + 2.2) t = T.BEACH;
      if (x < sea) t = T.SEA;
      var rc = 13 + Math.sin(y / 5) * 2.5 - Math.max(0, y - h * 0.8) * 0.8;
      var dr = Math.abs(x - rc);
      if (x >= sea && dr < 1.4) t = (y > 18 && y < 22) ? T.SHALLOW : T.RIVER;
      else if (x >= sea && dr < 2.2 && (t === T.GRASS || t === T.FOREST) && n3(x, y, 1) > 0.55) t = T.SHALLOW;
      if (db < 7) t = T.GRASS;
      if (x + y < 4 || (w - 1 - x) + y < 3) t = T.VOID; // góc vát để thấy mép sa bàn
      ter[y * w + x] = t;
    }
    return { w: w, h: h, name: "Sa bàn thử", shape: "square", terrain: ter, nodes: [], letters: [], chests: [], npcs: [],
      base: { x: bx, y: by }, gates: [], nodeAt: new Int32Array(w * h).fill(-1) };
  }

  function tAt(m, x, y) { return m.terrain[y * m.w + x]; }
  function setT(m, x, y, t) { if (x >= 0 && y >= 0 && x < m.w && y < m.h) m.terrain[y * m.w + x] = t; }

  M.build = function (w, h, seed) {
    w = w || 60; h = h || 60; seed = seed || 4242;
    var r = LH.rng(seed), m = makeMap(w, h, seed), occ = new Int32Array(w * h).fill(-1);
    var S = {
      mode: "campaign", level: LH.LEVELS[3], seed: seed, map: m, phase: "build", t: 0, buildLeft: 300, warnLeft: 0, breakLeft: 0,
      wave: 0, waveCount: 4, paused: false,
      hero: { x: m.base.x + 1.5, y: m.base.y + 4.5, path: [], speed: 5.5, action: null, shoutCd: 0, homeCd: 0, slowed: false, face: 1 },
      inv: { letters: {}, wood: 10, stone: 4 }, levelWords: { required: ["TOWER", "WOOD"], bonus: ["FENCE"], review: [] }, done: {},
      pinned: "TOWER", buildings: [], occ: occ, enemies: [], allies: [], projectiles: [], core: null, coreLevel: 2,
      craft: { core: [], oven: [], forge: [], workshop: [] }, repair: null, bell: { cd: 0, active: 0 }, stats: { dp: 0, ap: 0, mpt: 0, threshold: 340 },
      flowDirty: true, log: [], result: null
    };
    function free(x, y, s) {
      for (var j = 0; j < s; j++) for (var i = 0; i < s; i++) { var xx = x + i, yy = y + j; if (xx < 0 || yy < 0 || xx >= w || yy >= h || occ[yy * w + xx] >= 0) return false; }
      return true;
    }
    function addB(type, x, y, lv, hpFrac) {
      var def = type === "core" ? { size: 3, hp: 1700 } : LH.BUILDINGS[type], s = def.size;
      if (!free(x, y, s)) return null;
      for (var j = 0; j < s; j++) for (var i = 0; i < s; i++) { if (tAt(m, x + i, y + j) !== T.GRASS && tAt(m, x + i, y + j) !== T.HILL) setT(m, x + i, y + j, T.GRASS); occ[(y + j) * w + x + i] = 0; }
      var b = { id: LH.uid(), type: type, x: x, y: y, size: s, hp: 0, maxHp: def.hp || 100, level: lv || 1, cd: 0, prodT: 0, spawned: [], respawnT: 0, trapUses: 6, rearmT: 0, burning: 0, flash: 0 };
      b.hp = Math.round(b.maxHp * (hpFrac == null ? 1 : hpFrac));
      for (j = 0; j < s; j++) for (i = 0; i < s; i++) occ[(y + j) * w + x + i] = b.id;
      S.buildings.push(b); return b;
    }
    var bx = m.base.x, by = m.base.y;
    S.core = addB("core", bx, by, 1, 1);
    // sản xuất + trạm (size 2) – hàng phía trên lõi
    var two = ["lumber", "quarry", "claypit", "fishery", "ironmine", "coalmine", "sandpit", "oilrig", "oven", "forge", "workshop"];
    for (var i = 0; i < two.length; i++) addB(two[i], bx - 15 + (i % 6) * 3 + 1, by - 8 + Math.floor(i / 6) * 3, 1 + (i % 3), i === 4 ? 0.3 : 1);
    // khí cụ cấp 1–3 – ba hàng phía dưới
    var eng = ["tower", "guardpost", "catapult", "flame", "crossbow", "cannon", "rocket", "robotbay", "laser"];
    for (var lv = 1; lv <= 3; lv++) for (i = 0; i < eng.length; i++) addB(eng[i], bx - 9 + i * 2, by + 6 + (lv - 1) * 2, lv, lv === 2 && i === 0 ? 0.55 : 1);
    // tường, hàng rào, cổng, hào, bẫy – bên phải lõi
    for (i = 0; i < 5; i++) addB("wall", bx + 6, by - 2 + i, 1 + (i > 2 ? 1 : 0));
    addB("gate", bx + 6, by + 3, 1);
    for (i = 0; i < 4; i++) addB("fence", bx + 8 + i, by - 3, 1);
    for (i = 0; i < 6; i++) addB("moat", bx + 8, by - 1 + i, 1);
    addB("moat", bx + 9, by + 2, 1);
    var tp = addB("trap", bx + 10, by + 0, 1); addB("trap", bx + 10, by + 1, 1); var tp2 = addB("trap", bx + 10, by + 3, 1); if (tp2) tp2.rearmT = 10;
    var burn = S.buildings[3]; if (burn) burn.burning = 5;

    // node
    var kinds = [["tree", [T.FOREST], 40], ["rock", [T.HILL, T.GRASS], 10], ["ironv", [T.HILL], 6], ["clayp", [T.GRASS, T.BEACH], 6], ["fish", [T.SHALLOW], 6],
      ["berry", [T.GRASS, T.FOREST], 8], ["dune", [T.DESERT, T.BEACH], 8], ["coalv", [T.ASH, T.HILL], 5], ["sulf", [T.ASH], 4], ["oilw", [T.DESERT], 4]];
    var nid = 0;
    for (var k = 0; k < kinds.length; k++) {
      var placed = 0, tries = 0;
      while (placed < kinds[k][2] && tries++ < 4000) {
        var x = r.int(0, w - 1), y = r.int(0, h - 1), t = tAt(m, x, y);
        if (kinds[k][1].indexOf(t) < 0 || occ[y * w + x] >= 0 || m.nodeAt[y * w + x] >= 0) continue;
        m.nodes.push({ id: nid, kind: kinds[k][0], x: x, y: y, ready: r() > 0.2, regrowAt: 0 }); m.nodeAt[y * w + x] = nid; nid++; placed++;
      }
    }
    // chữ, rương, NPC
    var AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", want = "TOWERTOWERWOOD", lid = 0;
    for (i = 0; i < 60; i++) {
      var tries2 = 0, ok = false;
      while (!ok && tries2++ < 200) {
        x = r.int(1, w - 2); y = r.int(1, h - 2); t = tAt(m, x, y);
        ok = LH.TERRAIN_INFO[t].walk > 0 && occ[y * w + x] < 0 && m.nodeAt[y * w + x] < 0;
      }
      if (ok) m.letters.push({ id: lid++, ch: i < want.length ? want.charAt(i) : AZ.charAt(r.int(0, 25)), x: x, y: y, taken: false, key: i < want.length });
    }
    m.letters.push({ id: lid++, ch: "T", x: bx + 4, y: by - 1, taken: false, key: true });
    m.letters.push({ id: lid++, ch: "A", x: bx - 1, y: by + 4, taken: false, key: false });
    m.chests.push({ id: 1, x: bx - 3, y: by + 2, opened: false }, { id: 2, x: bx + 4, y: by + 4, opened: true }, { id: 3, x: 40, y: 8, opened: false });
    var npcP = [[bx - 3, by - 1, "new"], [bx + 4, by + 2, "active"], [44, 40, "done"]];
    for (i = 0; i < npcP.length; i++) m.npcs.push({ id: i, name: LH.NPC_NAMES[i], x: npcP[i][0], y: npcP[i][1], quest: {}, state: npcP[i][2] });
    m.gates.push({ x: w - 2, y: 12 }, { x: Math.floor(w / 2), y: h - 2 });
    for (i = 0; i < m.gates.length; i++) setT(m, m.gates[i].x, m.gates[i].y, T.GRASS);

    // địch
    var et = ["grunt", "grunt", "grunt", "wolf", "wolf", "shield", "shield", "ram", "sapper", "sapper", "slinger", "balloon", "siegetower", "healer", "tank", "bees", "bees", "airship", "boss1", "boss2"];
    for (i = 0; i < et.length; i++) {
      var def = LH.ENEMIES[et[i]], ex = bx + 12 + (i % 5) * 2.2, ey = by - 6 + Math.floor(i / 5) * 3;
      var e = { id: LH.uid(), type: et[i], x: ex + 0.5, y: ey + 0.5, hp: def.hp, maxHp: def.hp, speed: def.speed, slowT: 0, slowMul: 1, burnT: 0, burnDps: 0, cd: 0,
        state: et[i] === "sapper" && i === 9 ? "tunnel" : "walk", targetId: null, fly: !!def.fly, carrying: 0, phase: 0, hitFlash: 0, gate: 0, _ox: ex + 0.5, _oy: ey + 0.5 };
      if (i % 3 === 1) e.hp = Math.round(def.hp * 0.45);
      if (i === 5) e.burnT = 99;
      S.enemies.push(e);
    }
    // đồng minh
    var gp = null, rb = null;
    for (i = 0; i < S.buildings.length; i++) { if (S.buildings[i].type === "guardpost" && !gp) gp = S.buildings[i]; if (S.buildings[i].type === "robotbay" && !rb) rb = S.buildings[i]; }
    if (gp) { S.allies.push({ id: LH.uid(), type: "guard", x: gp.x + 1.5, y: gp.y - 0.5, hp: 60, maxHp: 90, homeId: gp.id, cd: 0, targetId: null }); S.allies.push({ id: LH.uid(), type: "guard", x: gp.x - 0.5, y: gp.y - 0.4, hp: 90, maxHp: 90, homeId: gp.id, cd: 0, targetId: null }); }
    if (rb) S.allies.push({ id: LH.uid(), type: "robot", x: rb.x + 0.5, y: rb.y - 0.6, hp: 260, maxHp: 260, homeId: rb.id, cd: 0, targetId: null });
    return S;
  };

  // ---------- mô phỏng nhẹ: anh hùng đi vòng, địch nhúc nhích, khí cụ bắn đạn ----------
  var KIND = { tower: "arrow", catapult: "stone", flame: "fire", crossbow: "bolt", cannon: "cannon", rocket: "rocket", laser: "laser" };
  var ARC = { stone: true, cannon: true };
  M.update = function (S, dt) {
    S.t += dt;
    var h = S.hero, bx = S.map.base.x + 1.5, by = S.map.base.y + 1.5, a = S.t * 0.25;
    if (!M.heroTarget) {
      var nx = bx + Math.cos(a) * 5.5, ny = by + Math.sin(a) * 5.5;
      var sx = (nx - ny) - (h.x - h.y); if (Math.abs(sx) > 0.001) h.face = sx > 0 ? 1 : -1;
      h.x = nx; h.y = ny; h.path = [1];
    } else {
      var dx = M.heroTarget.x - h.x, dy = M.heroTarget.y - h.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 0.1) { h.path = []; }
      else { var st = Math.min(d, 5.5 * dt); h.x += dx / d * st; h.y += dy / d * st; h.path = [1]; var s2 = dx - dy; if (Math.abs(s2) > 0.01) h.face = s2 > 0 ? 1 : -1; }
    }
    for (var i = 0; i < S.enemies.length; i++) {
      var e = S.enemies[i];
      e.x = e._ox + Math.sin(S.t * 0.6 + i) * 1.2; e.y = e._oy + Math.cos(S.t * 0.45 + i * 0.7) * 0.8;
    }
    // bắn
    M.shootT = (M.shootT || 0) - dt;
    if (M.shootT <= 0 && S.enemies.length) {
      M.shootT = 0.18;
      var eng = [];
      for (i = 0; i < S.buildings.length; i++) if (KIND[S.buildings[i].type]) eng.push(S.buildings[i]);
      var b = eng[Math.floor(Math.random() * eng.length)], tg = S.enemies[Math.floor(Math.random() * S.enemies.length)];
      if (b && tg && tg.state !== "tunnel") {
        var kd = KIND[b.type], fx = b.x + 0.5, fy = b.y + 0.5, ddx = tg.x - fx, ddy = tg.y - fy, dd = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
        var dur = kd === "laser" ? 0.25 : Math.max(0.3, dd / (ARC[kd] ? 7 : 12));
        S.projectiles.push({ id: LH.uid(), kind: kd, x: fx, y: fy, z: kd === "laser" ? 0 : 16, fx: fx, fy: fy, tx: tg.x, ty: tg.y, vx: ddx / dur, vy: ddy / dur, t: 0, dur: dur, dmg: 5 + Math.round(Math.random() * 60),
          dtype: "pierce", splash: ARC[kd] ? 1.5 : 0, targetId: tg.id, fromId: b.id, arc: !!ARC[kd] });
      }
    }
    for (i = S.projectiles.length - 1; i >= 0; i--) {
      var p = S.projectiles[i]; p.t += dt;
      var u = Math.min(1, p.t / p.dur); p.x = p.fx + (p.tx - p.fx) * u; p.y = p.fy + (p.ty - p.fy) * u;
      if (u >= 1) {
        S.projectiles.splice(i, 1);
        var t2 = null; for (var j = 0; j < S.enemies.length; j++) if (S.enemies[j].id === p.targetId) t2 = S.enemies[j];
        if (t2) { t2.hp = Math.max(1, t2.hp - Math.round(p.dmg * 0.2)); if (t2.hp <= 1) t2.hp = t2.maxHp; LH.bus.emit("hit", { id: t2.id, dmg: p.dmg, x: t2.x, y: t2.y }); }
        if (p.arc || p.kind === "rocket") LH.bus.emit("explode", { x: p.tx, y: p.ty, r: p.splash || 1 });
      }
    }
  };
})();
