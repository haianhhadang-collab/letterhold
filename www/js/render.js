// Letterhold – Thành Chữ · render.js  →  LH.render
// Vẽ sa bàn 2,5D isometric bằng Canvas 2D thuần, không tệp ảnh. Đọc LH.state, không sửa luật chơi
// (chỉ ghi vài trường hiển thị: e.hitFlash, và trường riêng có tiền tố "_r").
// Kỹ thuật: nền địa hình vẽ sẵn theo chunk 16×16 ô (hai độ phân giải, LRU), atlas sprite vẽ lười,
// pool cho hạt/vòng/số nổi/chữ bay. Không shadowBlur, không ctx.filter, devicePixelRatio ≤ 1,5.
// Cú pháp Chrome 83: không ?. ?? class field .at() replaceAll.
"use strict";
(function () {
  var LH = window.LH = window.LH || {};
  var TI = LH.TERRAIN_INFO;
  var HW = 32, HH = 16, TH = 32, HZ = 10, CHN = 16;
  var SS = 1.5;                      // độ phân giải sprite so với zoom 1
  var PI = Math.PI, PI2 = Math.PI * 2;
  var MAXH = 0;
  for (var _i = 0; _i < TI.length; _i++) if (TI[_i].h > MAXH) MAXH = TI[_i].h;
  var EMPTY = [];
  var ZMIN = 0.5, ZMAX = 2;
  var BG = "#1c2b3d";

  var R = LH.render = {
    cam: { x: 0, y: 0, zoom: 1 },
    ghost: null,                     // { type, x, y, ok } – ui đặt khi đang chọn chỗ xây
    pocket: { x: 46, y: 150 },       // điểm (px CSS) chữ bay về khi nhặt – ui có thể đặt lại
    stats: { chunks: 0, built: 0, ents: 0, parts: 0, hi: 0, lo: 0 }
  };

  var canvas = null, ctx = null, dpr = 1, W = 1, H = 1;
  var time = 0, frame = 0, following = true, curMap = null;
  var shakeAmp = 0, shakeT = 0, shakeDur = 0, shX = 0, shY = 0;
  var dusk = 0;
  var bk = 1, be = 0, bf = 0;        // ma trận gốc của lớp thế giới: thiết bị = thế giới × bk + (be, bf)
  var vx0 = 0, vy0 = 0, vx1 = 0, vy1 = 0;  // khung nhìn (px thế giới)
  var camB = { x0: -1000, x1: 1000, y0: -100, y1: 1000 };

  // ======================================================================
  // Tiện ích màu, băm
  // ======================================================================
  function hex2(h) {
    if (h.charAt(0) === "#") h = h.slice(1);
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function sh(h, f) {
    var c = hex2(h), r, g, b;
    if (f <= 1) { r = c[0] * f; g = c[1] * f; b = c[2] * f; }
    else { var k = f - 1; r = c[0] + (255 - c[0]) * k; g = c[1] + (255 - c[1]) * k; b = c[2] + (255 - c[2]) * k; }
    return "rgb(" + Math.round(r) + "," + Math.round(g) + "," + Math.round(b) + ")";
  }
  function shx(h, f) { // như sh nhưng trả về hex (để truyền tiếp vào sh)
    var c = hex2(h), o = "#", i, v;
    for (i = 0; i < 3; i++) {
      v = f <= 1 ? c[i] * f : c[i] + (255 - c[i]) * (f - 1);
      v = Math.max(0, Math.min(255, Math.round(v)));
      o += (v < 16 ? "0" : "") + v.toString(16);
    }
    return o;
  }
  function rgba(h, a) { var c = hex2(h); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
  function hsh(x, y, k) {
    var n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(k | 0, 1442695041)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967296;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ======================================================================
  // Atlas sprite (vẽ lười, xếp kệ vào trang 1024×1024)
  // ======================================================================
  var pages = [], PAGE = 1024;
  function newPage() {
    var cv = document.createElement("canvas"); cv.width = PAGE; cv.height = PAGE;
    var p = { cv: cv, c: cv.getContext("2d"), x: 0, y: 0, rh: 0 };
    pages.push(p); return p;
  }
  function makeSprite(w, h, ax, ay, fn) {
    var cw = Math.ceil(w * SS), chh = Math.ceil(h * SS);
    var p = pages.length ? pages[pages.length - 1] : newPage();
    if (p.x + cw + 2 > PAGE) { p.x = 0; p.y += p.rh + 2; p.rh = 0; }
    if (p.y + chh + 2 > PAGE) p = newPage();
    var px = p.x + 1, py = p.y + 1;
    p.x += cw + 2; if (chh > p.rh) p.rh = chh;
    var c = p.c;
    c.save();
    c.beginPath(); c.rect(px, py, cw, chh); c.clip();
    c.translate(px, py); c.scale(SS, SS); c.translate(ax, ay);
    c.lineJoin = "round"; c.lineCap = "round";
    try { fn(c); } catch (e) { console.error("render sprite", e); }
    c.restore();
    return { cv: p.cv, sx: px, sy: py, sw: cw, sh: chh, w: cw / SS, h: chh / SS, ax: ax, ay: ay };
  }
  function tintOf(s, col, a) {
    return makeSprite(s.w, s.h, s.ax, s.ay, function (c) {
      c.drawImage(s.cv, s.sx, s.sy, s.sw, s.sh, -s.ax, -s.ay, s.w, s.h);
      c.globalCompositeOperation = "source-atop";
      c.globalAlpha = a; c.fillStyle = col; c.fillRect(-s.ax, -s.ay, s.w, s.h);
    });
  }

  // ---------- hình khối dùng khi vẽ sprite (tọa độ cục bộ: gốc = tâm chân đế, đơn vị ô cho u,v; px cho z) ----------
  var OUT = "rgba(45,30,25,0.55)";
  function iso(u, v, z) { return [(u - v) * HW, (u + v) * HH - (z || 0)]; }
  function poly(c, pts, fill, stroke, lw) {
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 0.9; c.stroke(); }
  }
  function box(c, u0, v0, u1, v1, z0, z1, col, noOut) {
    var o = noOut ? null : OUT;
    poly(c, [iso(u0, v1, z0), iso(u1, v1, z0), iso(u1, v1, z1), iso(u0, v1, z1)], sh(col, 0.82), o);
    poly(c, [iso(u1, v1, z0), iso(u1, v0, z0), iso(u1, v0, z1), iso(u1, v1, z1)], sh(col, 0.64), o);
    poly(c, [iso(u0, v0, z1), iso(u1, v0, z1), iso(u1, v1, z1), iso(u0, v1, z1)], col, o);
    var a = iso(u0, v1, z1), b = iso(u0, v0, z1), d = iso(u1, v0, z1);
    c.strokeStyle = "rgba(255,255,255,0.35)"; c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.stroke();
  }
  function quadL(c, v, ua, ub, za, zb, col, st) { poly(c, [iso(ua, v, za), iso(ub, v, za), iso(ub, v, zb), iso(ua, v, zb)], col, st); }
  function quadR(c, u, va, vb, za, zb, col, st) { poly(c, [iso(u, va, za), iso(u, vb, za), iso(u, vb, zb), iso(u, va, zb)], col, st); }
  function quadT(c, u0, v0, u1, v1, z, col, st) { poly(c, [iso(u0, v0, z), iso(u1, v0, z), iso(u1, v1, z), iso(u0, v1, z)], col, st); }
  function line(c, a, b, col, lw) { c.strokeStyle = col; c.lineWidth = lw || 1; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
  function cyl(c, cu, cv, r, z0, z1, col) {
    var p = iso(cu, cv, 0), x = p[0], y = p[1], rx = r * 45.25, ry = r * 22.63;
    var g = c.createLinearGradient(x - rx, 0, x + rx, 0);
    g.addColorStop(0, sh(col, 0.92)); g.addColorStop(0.35, sh(col, 1.1)); g.addColorStop(1, sh(col, 0.6));
    c.beginPath(); c.moveTo(x - rx, y - z1); c.lineTo(x - rx, y - z0);
    c.ellipse(x, y - z0, rx, ry, 0, PI, 0, true); c.lineTo(x + rx, y - z1); c.closePath();
    c.fillStyle = g; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
    c.beginPath(); c.ellipse(x, y - z1, rx, ry, 0, 0, PI2); c.fillStyle = sh(col, 1.12); c.fill(); c.stroke();
  }
  function cone(c, cu, cv, r, z0, hg, col) {
    var p = iso(cu, cv, 0), x = p[0], y = p[1], rx = r * 45.25, ry = r * 22.63;
    var g = c.createLinearGradient(x - rx, 0, x + rx, 0);
    g.addColorStop(0, sh(col, 1.05)); g.addColorStop(0.4, sh(col, 1.15)); g.addColorStop(1, sh(col, 0.62));
    c.beginPath(); c.moveTo(x - rx, y - z0); c.lineTo(x, y - z0 - hg); c.lineTo(x + rx, y - z0);
    c.ellipse(x, y - z0, rx, ry, 0, 0, PI, false); c.closePath();
    c.fillStyle = g; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
  }
  function pyramid(c, u0, v0, u1, v1, z0, hg, col) {
    var cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, A = iso(cu, cv, z0 + hg);
    var N = iso(u0, v0, z0), E = iso(u1, v0, z0), S = iso(u1, v1, z0), Wp = iso(u0, v1, z0);
    poly(c, [N, E, A], sh(col, 1.0), OUT); poly(c, [N, Wp, A], sh(col, 1.12), OUT);
    poly(c, [Wp, S, A], sh(col, 0.86), OUT); poly(c, [S, E, A], sh(col, 0.66), OUT);
  }
  function gable(c, u0, v0, u1, v1, z0, hg, col) {
    var cv = (v0 + v1) / 2, R0 = iso(u0, cv, z0 + hg), R1 = iso(u1, cv, z0 + hg);
    poly(c, [iso(u0, v0, z0), iso(u1, v0, z0), R1, R0], sh(col, 1.06), OUT);
    poly(c, [iso(u0, v1, z0), iso(u1, v1, z0), R1, R0], sh(col, 0.88), OUT);
    poly(c, [iso(u1, v0, z0), iso(u1, v1, z0), R1], sh(col, 0.66), OUT);
  }
  function ball(c, x, y, r, col) {
    var g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r * 1.05);
    g.addColorStop(0, sh(col, 1.35)); g.addColorStop(0.65, col); g.addColorStop(1, sh(col, 0.72));
    c.beginPath(); c.arc(x, y, r, 0, PI2); c.fillStyle = g; c.fill();
    c.strokeStyle = sh(col, 0.45); c.lineWidth = 1.1; c.stroke();
  }
  function ell(c, x, y, rx, ry, col, st, lw) {
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, PI2);
    if (col) { c.fillStyle = col; c.fill(); }
    if (st) { c.strokeStyle = st; c.lineWidth = lw || 1; c.stroke(); }
  }
  function eyes(c, x, y, r, look) {
    look = look || 0;
    for (var i = -1; i <= 1; i += 2) {
      var ex = x + i * r * 0.9;
      ell(c, ex, y, r * 0.62, r * 0.75, "#ffffff", "rgba(0,0,0,0.35)", 0.6);
      c.fillStyle = "#222"; c.beginPath(); c.arc(ex + look * r * 0.22, y + r * 0.12, r * 0.36, 0, PI2); c.fill();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(ex + look * r * 0.22 - r * 0.12, y - r * 0.06, r * 0.13, 0, PI2); c.fill();
    }
  }
  function smile(c, x, y, w) {
    c.strokeStyle = "#3a2420"; c.lineWidth = 1; c.beginPath(); c.arc(x, y - w * 0.4, w * 0.6, 0.2 * PI, 0.8 * PI); c.stroke();
  }
  function cheeks(c, x, y, d, r) {
    c.fillStyle = "rgba(255,110,130,0.45)";
    c.beginPath(); c.ellipse(x - d, y, r, r * 0.65, 0, 0, PI2); c.fill();
    c.beginPath(); c.ellipse(x + d, y, r, r * 0.65, 0, 0, PI2); c.fill();
  }
  // bản 1.6: mặt quân địch dữ dằn (mắt đỏ, mày xếch, nhe răng) để bé nhận ra ngay đâu là địch
  function aeyes(c, x, y, r, look) {
    look = look || 0;
    for (var i = -1; i <= 1; i += 2) {
      var ex = x + i * r * 0.9;
      ell(c, ex, y, r * 0.62, r * 0.7, "#fff6cf", "rgba(20,0,0,0.7)", 0.7);
      c.fillStyle = "#e00000"; c.beginPath(); c.arc(ex + look * r * 0.22, y + r * 0.14, r * 0.34, 0, PI2); c.fill();
      c.fillStyle = "#1a0000"; c.beginPath(); c.arc(ex + look * r * 0.22, y + r * 0.14, r * 0.15, 0, PI2); c.fill();
      c.strokeStyle = "#1b0610"; c.lineWidth = Math.max(1.3, r * 0.4); c.lineCap = "round";
      c.beginPath(); c.moveTo(ex + i * r * 0.8, y - r * 1.0); c.lineTo(ex - i * r * 0.5, y - r * 0.45); c.stroke();
    }
  }
  function grr(c, x, y, w) {
    c.beginPath(); c.moveTo(x - w * 0.75, y - w * 0.15); c.quadraticCurveTo(x, y - w * 0.6, x + w * 0.75, y - w * 0.15);
    c.quadraticCurveTo(x, y + w * 0.3, x - w * 0.75, y - w * 0.15); c.closePath();
    c.fillStyle = "#3a0606"; c.fill(); c.strokeStyle = "#1b0610"; c.lineWidth = 0.7; c.stroke();
    c.fillStyle = "#ffffff";
    c.beginPath(); c.moveTo(x - w * 0.45, y - w * 0.36); c.lineTo(x - w * 0.3, y - w * 0.08); c.lineTo(x - w * 0.15, y - w * 0.42); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(x + w * 0.15, y - w * 0.42); c.lineTo(x + w * 0.3, y - w * 0.08); c.lineTo(x + w * 0.45, y - w * 0.36); c.closePath(); c.fill();
  }
  function nocheek() { }
  function flag(c, x, y, ph, col, big) {
    c.strokeStyle = "#5a4632"; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - ph); c.stroke();
    var fw = big ? 15 : 10, fh = big ? 9 : 6, ty = y - ph + 1;
    c.beginPath(); c.moveTo(x, ty); c.quadraticCurveTo(x + fw * 0.5, ty - 3, x + fw, ty + 1);
    c.lineTo(x + fw, ty + fh + 1); c.quadraticCurveTo(x + fw * 0.5, ty + fh - 2, x, ty + fh); c.closePath();
    c.fillStyle = col; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.8; c.stroke();
    c.fillStyle = "#ffd34d"; c.beginPath(); c.arc(x, y - ph, 1.6, 0, PI2); c.fill();
  }
  function pennant(c, x, y, ph, col) {
    c.strokeStyle = "#5a4632"; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - ph); c.stroke();
    poly(c, [[x, y - ph], [x + 9, y - ph + 3], [x, y - ph + 6]], col, OUT, 0.7);
  }
  function gear(c, x, y, r, n, col) {
    c.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var a = i / (n * 2) * PI2, rr = i % 2 ? r * 0.78 : r;
      var a0 = a - PI / (n * 2) * 0.6, a1 = a + PI / (n * 2) * 0.6;
      c.lineTo(x + Math.cos(a0) * rr, y + Math.sin(a0) * rr * 0.9);
      c.lineTo(x + Math.cos(a1) * rr, y + Math.sin(a1) * rr * 0.9);
    }
    c.closePath(); c.fillStyle = col; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
    ell(c, x, y, r * 0.32, r * 0.29, sh(col, 0.55));
  }
  function star(c, x, y, r, col) {
    c.beginPath();
    for (var i = 0; i < 10; i++) { var a = -PI / 2 + i * PI / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.closePath(); c.fillStyle = col; c.fill();
  }
  function glow(c, x, y, r, col, a) {
    var g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, PI2); c.fill();
  }
  function cren(c, u0, v0, u1, v1, z, t, hg, col) { // răng cưa dọc một cạnh tường
    var n = Math.max(2, Math.round(Math.max(Math.abs(u1 - u0), Math.abs(v1 - v0)) / 0.22));
    for (var i = 0; i <= n; i += 2) {
      var k = i / n, u = u0 + (u1 - u0) * k, v = v0 + (v1 - v0) * k;
      box(c, u - t, v - t, u + t, v + t, z, z + hg, col);
    }
  }

  // ======================================================================
  // Sprite: công trình
  // ======================================================================
  var WOOD = "#a46b3a", WOODL = "#c98f55", WOODD = "#74492a", STONE = "#aab0b8", STONED = "#878d96",
      ROOFR = "#d9543f", ROOFB = "#3f7fd6", GOLD = "#ffd34d", STEEL = "#8d99a8", BRICK = "#c0573f",
      SLAB = "#c2ae8c", DARK = "#2e2622";

  function mkB(s, tall, fn) {
    var w = s * 64 + 30, h = tall + s * 32 + 22;
    return makeSprite(w, h, w / 2, tall + s * 16 + 6, fn);
  }
  function slab(c, s, col) { var f = s / 2 - 0.04; box(c, -f, -f, f, f, -3, 2, col || SLAB); }
  function lvlFlag(c, x, y, lv, col) {
    if (lv >= 3) { flag(c, x, y, 16, col || "#e53935", true); star(c, x + 7, y - 12, 2.6, "#fff6b0"); }
    else if (lv === 2) pennant(c, x, y, 11, col || "#e53935");
  }
  function stripeL(c, v, u0, u1, z, col) { quadL(c, v, u0, u1, z, z + 2.6, col); }
  function stripeR(c, u, v0, v1, z, col) { quadR(c, u, v0, v1, z, z + 2.6, col); }
  function trimOf(lv) { return lv >= 3 ? GOLD : lv === 2 ? "#eef2f6" : null; }

  var BDRAW = {
    // --- lõi theo cấp (size 3) ---
    core0: function (c) { // Trại: lều, cờ, lửa trại
      box(c, -1.45, -1.45, 1.45, 1.45, -3, 1, "#c9a877");
      pyramid(c, -1.25, -1.25, -0.45, -0.45, 1, 20, "#58a35a");
      pyramid(c, 0.45, -1.25, 1.25, -0.45, 1, 20, "#4f86c6");
      quadL(c, -0.45, -1.0, -0.7, 1, 9, DARK); quadL(c, -0.45, 0.7, 1.0, 1, 9, DARK);
      cone(c, 0, 0, 0.78, 1, 46, "#e8574a");
      var p = iso(0, 0, 0), x = p[0], y = p[1] - 1, rx = 0.78 * 45.25, ry = 0.78 * 22.63;
      for (var k = 0; k < 4; k++) {
        var a0 = 0.15 * PI + k * 0.2 * PI, a1 = a0 + 0.1 * PI;
        poly(c, [[x, y - 46], [x + Math.cos(a0) * rx, y + Math.sin(a0) * ry], [x + Math.cos(a1) * rx, y + Math.sin(a1) * ry]], "rgba(255,255,255,0.85)");
      }
      poly(c, [[x - 6, y + ry - 1], [x, y - 14], [x + 6, y + ry - 1]], "#3b2418", OUT);
      flag(c, x, y - 46, 14, "#ffd34d", true);
      // lửa trại
      var f = iso(-0.95, 0.95, 1);
      line(c, [f[0] - 6, f[1] + 1], [f[0] + 6, f[1] - 2], WOODD, 3); line(c, [f[0] - 6, f[1] - 2], [f[0] + 6, f[1] + 1], WOODD, 3);
      glow(c, f[0], f[1] - 4, 12, "#ffb040", 0.6);
      poly(c, [[f[0] - 4, f[1]], [f[0], f[1] - 12], [f[0] + 4, f[1]]], "#ff8a1f");
      poly(c, [[f[0] - 2, f[1]], [f[0], f[1] - 7], [f[0] + 2, f[1]]], "#ffe066");
      box(c, 0.75, 0.7, 1.15, 1.1, 1, 9, WOODL); box(c, 0.85, 0.3, 1.15, 0.6, 1, 7, WOOD);
      var fp = iso(1.2, -0.1, 1); flag(c, fp[0], fp[1], 34, "#e53935", true);
    },
    core1: function (c) { // Đồn: tường gỗ đá
      box(c, -1.47, -1.47, 1.47, 1.47, -3, 3, STONED);
      box(c, -1.4, -1.4, 1.4, -1.15, 3, 20, WOOD); box(c, -1.4, -1.15, -1.15, 1.4, 3, 20, WOOD);
      for (var i = -1.3; i <= 1.31; i += 0.26) { var a = iso(i, -1.28, 20); poly(c, [[a[0] - 4, a[1] + 2], [a[0], a[1] - 5], [a[0] + 4, a[1] + 2]], WOODL, OUT, 0.6); }
      box(c, -0.6, -0.6, 0.6, 0.6, 3, 30, STONE);
      quadL(c, 0.6, -0.35, -0.05, 14, 22, "#3a4250"); quadR(c, 0.6, -0.35, 0.05, 14, 22, "#3a4250");
      pyramid(c, -0.7, -0.7, 0.7, 0.7, 30, 22, ROOFR);
      var t = iso(0, 0, 52); flag(c, t[0], t[1], 14, "#ffd34d", true);
      box(c, -1.15, 1.15, 1.4, 1.4, 3, 20, WOOD); box(c, 1.15, -1.15, 1.4, 1.15, 3, 20, WOOD);
      for (i = -1.2; i <= 1.31; i += 0.26) {
        var b = iso(i, 1.4, 20); poly(c, [[b[0] - 4, b[1] + 1], [b[0], b[1] - 6], [b[0] + 4, b[1] + 1]], WOODL, OUT, 0.6);
        var d = iso(1.4, i, 20); poly(c, [[d[0] - 4, d[1] + 1], [d[0], d[1] - 6], [d[0] + 4, d[1] + 1]], WOODL, OUT, 0.6);
      }
      stripeL(c, 1.4, -1.15, 1.4, 6, "#8d939c"); stripeR(c, 1.4, -1.15, 1.15, 6, "#8d939c");
      quadL(c, 1.4, -0.35, 0.35, 3, 16, "#3b2418", OUT); quadL(c, 1.4, -0.3, 0.3, 14, 16, GOLD);
    },
    core2: function (c) { // Lâu đài: tường, 4 tháp góc, mái vòm, cờ
      box(c, -1.47, -1.47, 1.47, 1.47, -3, 3, STONED);
      function tower(u, v) { cyl(c, u, v, 0.3, 3, 38, STONE); cren(c, u - 0.2, v - 0.2, u + 0.2, v + 0.2, 38, 0.05, 4, STONE); cone(c, u, v, 0.34, 40, 22, ROOFB); var t = iso(u, v, 62); pennant(c, t[0], t[1], 9, "#e53935"); }
      tower(-1.2, -1.2);
      box(c, -1.2, -1.35, 1.2, -1.1, 3, 26, STONE); cren(c, -1.0, -1.22, 1.0, -1.22, 26, 0.06, 5, STONE);
      box(c, -1.35, -1.2, -1.1, 1.2, 3, 26, STONE); cren(c, -1.22, -1.0, -1.22, 1.0, 26, 0.06, 5, STONE);
      tower(1.2, -1.2); tower(-1.2, 1.2);
      box(c, -0.62, -0.62, 0.62, 0.62, 3, 40, "#c4c9d0");
      quadL(c, 0.62, -0.3, 0.3, 18, 30, "#38557d"); quadR(c, 0.62, -0.3, 0.3, 18, 30, "#38557d");
      var k = iso(0, 0, 40), rx = 0.55 * 45.25;
      var g = c.createRadialGradient(k[0] - 8, k[1] - 22, 2, k[0], k[1] - 8, rx * 1.2);
      g.addColorStop(0, "#fff3b0"); g.addColorStop(0.5, GOLD); g.addColorStop(1, "#c08a1a");
      c.beginPath(); c.ellipse(k[0], k[1], rx, 30, 0, PI, PI2); c.ellipse(k[0], k[1], rx, rx * 0.5, 0, 0, PI); c.closePath();
      c.fillStyle = g; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
      flag(c, k[0], k[1] - 30, 18, "#e53935", true);
      box(c, -1.1, 1.1, 1.2, 1.35, 3, 26, STONE); cren(c, -1.0, 1.22, 1.0, 1.22, 26, 0.06, 5, STONE);
      box(c, 1.1, -1.1, 1.35, 1.2, 3, 26, STONE); cren(c, 1.22, -1.0, 1.22, 1.0, 26, 0.06, 5, STONE);
      quadL(c, 1.35, -0.3, 0.3, 3, 19, "#4a2f1c", OUT); quadL(c, 1.35, -0.3, 0.3, 17, 19, GOLD);
      quadR(c, 1.35, -0.6, -0.3, 10, 20, "#3b5a8c"); quadR(c, 1.35, 0.3, 0.6, 10, 20, "#3b5a8c");
      tower(1.2, 1.2);
    },
    core3: function (c) { // Pháo đài: thép, đèn
      var ST = "#7f8b99", STL = "#a9b4c2";
      box(c, -1.47, -1.47, 1.47, 1.47, -3, 3, "#5d6673");
      function turret(u, v) {
        cyl(c, u, v, 0.3, 3, 40, ST); cyl(c, u, v, 0.33, 40, 45, "#4f5864");
        var t = iso(u, v, 50); glow(c, t[0], t[1], 14, "#7ff3ff", 0.55); ell(c, t[0], t[1], 4.5, 4, "#bfffff", OUT, 0.8);
      }
      turret(-1.2, -1.2);
      box(c, -1.2, -1.35, 1.2, -1.1, 3, 28, ST); box(c, -1.35, -1.2, -1.1, 1.2, 3, 28, ST);
      turret(1.2, -1.2); turret(-1.2, 1.2);
      box(c, -0.6, -0.6, 0.6, 0.6, 3, 50, STL);
      for (var z = 14; z < 48; z += 10) { quadL(c, 0.6, -0.35, 0.35, z, z + 4, "#3a8ad8"); quadR(c, 0.6, -0.35, 0.35, z, z + 4, "#2d6fb0"); }
      box(c, -0.3, -0.3, 0.3, 0.3, 50, 58, ST);
      var a = iso(0, 0, 58); line(c, a, [a[0], a[1] - 22], "#3a3f47", 2);
      glow(c, a[0], a[1] - 22, 14, "#ff5050", 0.6); ell(c, a[0], a[1] - 22, 3.5, 3.5, "#ff6b6b", OUT, 0.8);
      flag(c, a[0] - 10, a[1] + 2, 20, "#e53935", true);
      box(c, -1.1, 1.1, 1.2, 1.35, 3, 28, ST); box(c, 1.1, -1.1, 1.35, 1.2, 3, 28, ST);
      for (var u = -1.05; u < 1.1; u += 0.3) { quadL(c, 1.35, u, u + 0.15, 16, 21, "#f2c230"); quadL(c, 1.35, u + 0.15, u + 0.3, 16, 21, "#2b2b2b"); quadR(c, 1.35, u, u + 0.15, 16, 21, "#d6a91f"); quadR(c, 1.35, u + 0.15, u + 0.3, 16, 21, "#222"); }
      quadL(c, 1.35, -0.3, 0.3, 3, 14, "#2a3340", OUT);
      for (u = -0.9; u < 1.0; u += 0.45) { var lp = iso(u, 1.35, 25); ell(c, lp[0], lp[1], 1.6, 1.6, "#ffef8a"); }
      turret(1.2, 1.2);
    },
    // --- sản xuất (size 2) ---
    lumber: function (c, lv) {
      slab(c, 2);
      box(c, -0.9, -0.9, 0.1, 0.1, 2, 20, WOOD); gable(c, -0.98, -0.98, 0.18, 0.18, 20, 14, "#b3452f");
      quadL(c, 0.1, -0.6, -0.25, 2, 14, DARK); quadR(c, 0.1, -0.6, -0.3, 8, 14, "#f6d28a");
      for (var i = 0; i < 3; i++) for (var j = 0; j <= i; j++) {
        var p = iso(0.55 - j * 0.0, 0.25 + j * 0.3 - i * 0.15, 2 + (2 - i) * 8);
        ell(c, p[0] + (i - j) * 9 - 6, p[1], 5, 5, "#c48a52", OUT, 0.8); ell(c, p[0] + (i - j) * 9 - 6, p[1], 2.5, 2.5, null, "#8a5a2e", 0.8);
      }
      var s = iso(-0.5, 0.6, 2); cyl(c, -0.5, 0.6, 0.12, 2, 8, WOODL); line(c, [s[0], s[1] - 8], [s[0] + 6, s[1] - 16], WOODD, 1.6); poly(c, [[s[0] + 3, s[1] - 15], [s[0] + 9, s[1] - 19], [s[0] + 8, s[1] - 13]], "#c7ccd3", OUT, 0.6);
      var t = iso(-0.4, -0.4, 34); lvlFlag(c, t[0], t[1], lv);
    },
    quarry: function (c, lv) {
      slab(c, 2, "#b7a88f");
      quadT(c, -0.2, -0.2, 0.85, 0.85, 2.2, "#6c6f75");
      box(c, -0.9, -0.9, -0.15, -0.15, 2, 16, WOOD); gable(c, -0.96, -0.96, -0.09, -0.09, 16, 11, "#8b6b4a");
      box(c, 0.0, 0.0, 0.35, 0.35, 2, 10, STONE); box(c, 0.4, 0.05, 0.75, 0.4, 2, 10, STONED); box(c, 0.1, 0.45, 0.45, 0.8, 2, 10, STONE); box(c, 0.15, 0.1, 0.5, 0.45, 10, 18, "#b9bec6");
      var a = iso(0.75, -0.75, 2), b = iso(0.75, -0.75, 36); line(c, a, b, WOODD, 2.4);
      var e = iso(0.2, -0.2, 36); line(c, b, e, WOODD, 2); line(c, e, [e[0], e[1] + 14], "#444", 0.8);
      var t = iso(-0.5, -0.5, 28); lvlFlag(c, t[0], t[1], lv);
    },
    claypit: function (c, lv) {
      slab(c, 2, "#c9a17a");
      var p = iso(0.25, 0.25, 2.5); ell(c, p[0], p[1], 34, 15, "#a85a35", OUT); ell(c, p[0] - 3, p[1] - 2, 22, 8, "#c47a4f"); ell(c, p[0] - 9, p[1] - 4, 7, 2.5, "rgba(255,255,255,0.35)");
      box(c, -0.92, -0.92, -0.25, -0.25, 2, 14, WOODL); gable(c, -0.98, -0.98, -0.19, -0.19, 14, 10, "#b3452f");
      cyl(c, 0.65, -0.55, 0.13, 2, 11, "#d9844f"); cyl(c, -0.55, 0.7, 0.11, 2, 9, "#c8703e");
      var t = iso(-0.6, -0.6, 25); lvlFlag(c, t[0], t[1], lv);
    },
    fishery: function (c, lv) {
      slab(c, 2, "#9ec4d6");
      quadT(c, -0.95, -0.95, 0.95, 0.95, 2.1, "#4aa3dc");
      box(c, -0.2, -0.95, 0.95, 0.3, 2, 6, WOODL);
      for (var u = -0.1; u < 0.95; u += 0.2) line(c, iso(u, -0.95, 6), iso(u, 0.3, 6), "rgba(90,55,25,0.6)", 0.7);
      box(c, -0.9, -0.9, -0.15, -0.15, 2, 17, WOOD); gable(c, -0.97, -0.97, -0.08, -0.08, 17, 11, ROOFB);
      cyl(c, 0.6, 0.6, 0.14, 2, 11, "#8a5a2e");
      var f = iso(0.4, -0.5, 6); line(c, f, [f[0], f[1] - 18], WOODD, 1.5); line(c, [f[0], f[1] - 18], [f[0] + 10, f[1] - 18], WOODD, 1.2);
      ell(c, f[0] + 10, f[1] - 11, 2.5, 5, "#ff9f43", OUT, 0.6);
      var t = iso(-0.5, -0.5, 30); lvlFlag(c, t[0], t[1], lv);
    },
    ironmine: function (c, lv) { BDRAW._mine(c, lv, "#8aa0b8", "#cfd8e3"); },
    coalmine: function (c, lv) { BDRAW._mine(c, lv, "#2b2b33", "#5a5a66"); },
    _mine: function (c, lv, ore, oreL) {
      slab(c, 2, "#a89a86");
      box(c, -0.95, -0.95, 0.25, 0.25, 2, 24, "#8f8579");
      quadL(c, 0.25, -0.65, -0.05, 2, 16, "#1d1714"); quadL(c, 0.25, -0.7, -0.62, 2, 18, WOODD); quadL(c, 0.25, -0.08, 0.0, 2, 18, WOODD); quadL(c, 0.25, -0.7, 0.0, 16, 19, WOODD);
      var r1 = iso(-0.3, 0.6, 2.2), r2 = iso(0.7, 0.6, 2.2); line(c, [r1[0], r1[1]], [r2[0], r2[1]], "#6b4a2e", 2);
      box(c, 0.25, 0.4, 0.7, 0.8, 4, 11, "#6f7580");
      for (var i = 0; i < 5; i++) { var p = iso(0.35 + (i % 3) * 0.13, 0.5 + (i > 2 ? 0.15 : 0), 12 + (i > 2 ? 2 : 0)); ell(c, p[0], p[1], 3.2, 2.6, i % 2 ? ore : oreL, OUT, 0.5); }
      var lt = iso(0.25, -0.75, 20); glow(c, lt[0] + 2, lt[1], 7, "#ffd36a", 0.7); ell(c, lt[0] + 2, lt[1], 1.8, 2.2, "#ffe9a0");
      var t = iso(-0.4, -0.4, 34); lvlFlag(c, t[0], t[1], lv);
    },
    sandpit: function (c, lv) {
      slab(c, 2, "#e3c98a");
      var p = iso(0.3, 0.3, 2); c.beginPath(); c.ellipse(p[0], p[1], 30, 20, 0, PI, PI2); c.ellipse(p[0], p[1], 30, 12, 0, 0, PI); c.closePath();
      var g = c.createLinearGradient(p[0] - 30, 0, p[0] + 30, 0); g.addColorStop(0, "#f7e2a3"); g.addColorStop(1, "#c9a452"); c.fillStyle = g; c.fill(); c.strokeStyle = OUT; c.stroke();
      line(c, [p[0] - 16, p[1] - 8], [p[0] + 4, p[1] - 14], "rgba(150,110,40,0.5)", 1); line(c, [p[0] - 10, p[1] - 1], [p[0] + 14, p[1] - 8], "rgba(150,110,40,0.5)", 1);
      box(c, -0.92, -0.92, -0.25, -0.25, 2, 14, WOODL); gable(c, -0.98, -0.98, -0.19, -0.19, 14, 10, "#e0a526");
      var s = iso(0.75, -0.4, 2); line(c, s, [s[0] - 2, s[1] - 18], WOODD, 1.6); poly(c, [[s[0] - 5, s[1] - 18], [s[0] + 1, s[1] - 18], [s[0] - 1, s[1] - 25]], "#c7ccd3", OUT, 0.6);
      var t = iso(-0.6, -0.6, 25); lvlFlag(c, t[0], t[1], lv);
    },
    oilrig: function (c, lv) {
      slab(c, 2, "#9d9488");
      cyl(c, 0.45, 0.4, 0.38, 2, 18, "#2f3440"); quadT(c, 0.3, 0.3, 0.6, 0.5, 18.2, "rgba(255,210,60,0.7)");
      var b0 = iso(-0.75, -0.2, 2), b1 = iso(-0.2, -0.75, 2), b2 = iso(-0.2, -0.2, 2), top = iso(-0.45, -0.45, 52);
      line(c, b0, top, "#4a505a", 2); line(c, b1, top, "#4a505a", 2); line(c, b2, top, "#4a505a", 2.2);
      for (var k = 0.25; k < 0.9; k += 0.2) {
        var l0 = [b0[0] + (top[0] - b0[0]) * k, b0[1] + (top[1] - b0[1]) * k], l2 = [b2[0] + (top[0] - b2[0]) * k, b2[1] + (top[1] - b2[1]) * k], l1 = [b1[0] + (top[0] - b1[0]) * k, b1[1] + (top[1] - b1[1]) * k];
        line(c, l0, l2, "#666d78", 1); line(c, l2, l1, "#666d78", 1);
      }
      ell(c, top[0], top[1], 3, 3, "#ff6b3d", OUT, 0.6);
      var pp = iso(-0.2, 0.2, 5), pq = iso(0.15, 0.3, 5); line(c, pp, pq, "#545b66", 3);
      var t = iso(0.45, 0.4, 18); lvlFlag(c, t[0], t[1], lv);
    },
    // --- trạm chế (size 2) ---
    oven: function (c, lv) {
      slab(c, 2);
      box(c, -0.85, -0.85, 0.85, 0.85, 2, 18, BRICK);
      for (var z = 6; z < 18; z += 5) { line(c, iso(-0.85, 0.85, z), iso(0.85, 0.85, z), "rgba(80,25,15,0.45)", 0.7); line(c, iso(0.85, 0.85, z), iso(0.85, -0.85, z), "rgba(80,25,15,0.45)", 0.7); }
      var k = iso(0, 0, 18);
      c.beginPath(); c.ellipse(k[0], k[1], 34, 26, 0, PI, PI2); c.ellipse(k[0], k[1], 34, 17, 0, 0, PI); c.closePath();
      var g = c.createRadialGradient(k[0] - 10, k[1] - 16, 3, k[0], k[1] - 6, 40); g.addColorStop(0, "#f0b98a"); g.addColorStop(1, "#b0623d"); c.fillStyle = g; c.fill(); c.strokeStyle = OUT; c.stroke();
      quadL(c, 0.85, -0.3, 0.3, 2, 13, "#3a1a10", OUT); quadL(c, 0.85, -0.24, 0.24, 2, 10, "#ff7a1f"); quadL(c, 0.85, -0.14, 0.14, 2, 7, "#ffd34d");
      box(c, -0.6, -0.6, -0.3, -0.3, 18, 46, "#9b4a35");
      var t = iso(0.5, -0.5, 18); lvlFlag(c, t[0], t[1], lv);
    },
    forge: function (c, lv) {
      slab(c, 2);
      box(c, -0.9, -0.9, 0.55, 0.55, 2, 22, STONED);
      quadL(c, 0.55, -0.6, -0.1, 8, 16, "#ff8a1f"); quadL(c, 0.55, -0.5, -0.2, 8, 12, "#ffd34d");
      gable(c, -0.96, -0.96, 0.61, 0.61, 22, 10, "#5b6470");
      box(c, -0.7, -0.7, -0.4, -0.4, 22, 50, "#6f6660");
      var a = iso(0.75, 0.75, 2); box(c, 0.55, 0.62, 0.9, 0.82, 2, 6, "#3b3f46"); box(c, 0.5, 0.6, 0.95, 0.86, 6, 10, "#4b5058");
      line(c, [a[0] + 4, a[1] - 12], [a[0] + 12, a[1] - 20], WOODD, 1.6); box(c, 0.92, 0.55, 1.02, 0.7, 14, 19, "#555");
      var t = iso(0.3, -0.6, 30); lvlFlag(c, t[0], t[1], lv);
    },
    workshop: function (c, lv) {
      slab(c, 2, "#9aa3ad");
      box(c, -0.9, -0.9, 0.9, 0.9, 2, 24, STEEL);
      for (var u = -0.9; u < 0.9; u += 0.3) { quadL(c, 0.9, u, u + 0.15, 4, 8, "#f2c230"); quadL(c, 0.9, u + 0.15, u + 0.3, 4, 8, "#2b2b2b"); }
      gable(c, -0.9, -0.9, 0.9, -0.05, 24, 12, "#6a7686"); gable(c, -0.9, 0.0, 0.9, 0.9, 24, 12, "#6a7686");
      quadL(c, 0.9, -0.5, 0.2, 8, 20, "#3d4552", OUT);
      var gp = iso(0.9, 0, 15); gear(c, gp[0] + 6, gp[1] - 2, 9, 8, "#e3b23c");
      var t = iso(-0.5, -0.5, 36); lvlFlag(c, t[0], t[1], lv);
    },
    // --- phòng thủ (size 1) ---
    fence: function (c) {
      var e = 0.44;
      line(c, iso(-e, -e, 6), iso(e, -e, 6), WOOD, 2); line(c, iso(-e, -e, 11), iso(e, -e, 11), WOOD, 2);
      line(c, iso(-e, -e, 6), iso(-e, e, 6), WOOD, 2); line(c, iso(-e, -e, 11), iso(-e, e, 11), WOOD, 2);
      box(c, -e - 0.05, -e - 0.05, -e + 0.05, -e + 0.05, 0, 15, WOODD);
      box(c, e - 0.05, -e - 0.05, e + 0.05, -e + 0.05, 0, 15, WOODD); box(c, -e - 0.05, e - 0.05, -e + 0.05, e + 0.05, 0, 15, WOODD);
      line(c, iso(-e, e, 6), iso(e, e, 6), WOODL, 2.2); line(c, iso(-e, e, 11), iso(e, e, 11), WOODL, 2.2);
      line(c, iso(e, -e, 6), iso(e, e, 6), WOODL, 2.2); line(c, iso(e, -e, 11), iso(e, e, 11), WOODL, 2.2);
      box(c, e - 0.05, e - 0.05, e + 0.05, e + 0.05, 0, 15, WOODD);
    },
    wall: function (c, lv) {
      box(c, -0.5, -0.5, 0.5, 0.5, -2, 24, STONE);
      for (var z = 6; z < 24; z += 6) { line(c, iso(-0.5, 0.5, z), iso(0.5, 0.5, z), "rgba(60,60,70,0.35)", 0.7); line(c, iso(0.5, 0.5, z), iso(0.5, -0.5, z), "rgba(60,60,70,0.35)", 0.7); }
      cren(c, -0.4, -0.4, 0.4, -0.4, 24, 0.07, 5, STONE); cren(c, -0.4, -0.4, -0.4, 0.4, 24, 0.07, 5, STONE);
      cren(c, -0.4, 0.4, 0.4, 0.4, 24, 0.07, 5, STONE); cren(c, 0.4, -0.4, 0.4, 0.4, 24, 0.07, 5, STONE);
      var tr = trimOf(lv); if (tr) { stripeL(c, 0.5, -0.5, 0.5, 12, tr); stripeR(c, 0.5, -0.5, 0.5, 12, tr); }
    },
    gate: function (c, lv) {
      box(c, -0.5, -0.5, 0.5, -0.25, -2, 30, STONE); box(c, -0.5, 0.25, 0.5, 0.5, -2, 30, STONE);
      box(c, -0.4, -0.25, 0.4, 0.25, 22, 30, STONED);
      quadR(c, 0.42, -0.25, 0.25, 0, 22, "#8a5a2e", OUT);
      for (var v = -0.17; v < 0.25; v += 0.12) line(c, iso(0.42, v, 0), iso(0.42, v, 22), "rgba(60,35,15,0.6)", 0.8);
      line(c, iso(0.42, -0.25, 7), iso(0.42, 0.25, 7), "#4a4f57", 1.6); line(c, iso(0.42, -0.25, 16), iso(0.42, 0.25, 16), "#4a4f57", 1.6);
      var t = iso(0, -0.38, 30); lvlFlag(c, t[0], t[1], Math.max(2, lv));
    },
    // --- khí cụ (size 1) ---
    tower: function (c, lv) { // tháp canh gỗ mái nhọn
      box(c, -0.42, -0.42, 0.42, 0.42, -2, 3, lv >= 3 ? STONE : SLAB);
      var L = 0.3, w = 0.06, zT = 28 + lv * 3;
      box(c, -L - w, -L - w, -L + w, -L + w, 3, zT, WOODD);
      box(c, L - w, -L - w, L + w, -L + w, 3, zT, WOODD); box(c, -L - w, L - w, -L + w, L + w, 3, zT, WOODD);
      line(c, iso(-L, L, 6), iso(L, L, zT - 3), WOOD, 1.6); line(c, iso(-L, L, zT - 3), iso(L, L, 6), WOOD, 1.6);
      line(c, iso(L, L, 6), iso(L, -L, zT - 3), WOOD, 1.6); line(c, iso(L, L, zT - 3), iso(L, -L, 6), WOOD, 1.6);
      box(c, L - w, L - w, L + w, L + w, 3, zT, WOODD);
      box(c, -0.44, -0.44, 0.44, 0.44, zT, zT + 5, WOOD);
      box(c, -0.3, -0.3, 0.3, 0.3, zT + 5, zT + 15, WOODL);
      quadL(c, 0.3, -0.12, 0.12, zT + 7, zT + 13, "#3a2a1c"); quadR(c, 0.3, -0.12, 0.12, zT + 7, zT + 13, "#3a2a1c");
      var tr = trimOf(lv); if (tr) { stripeL(c, 0.44, -0.44, 0.44, zT + 1, tr); stripeR(c, 0.44, -0.44, 0.44, zT + 1, tr); }
      pyramid(c, -0.42, -0.42, 0.42, 0.42, zT + 15, 18 + lv * 2, lv >= 2 ? "#e0483a" : ROOFR);
      var t = iso(0, 0, zT + 33 + lv * 2);
      if (lv >= 3) ell(c, t[0], t[1], 2.4, 2.4, GOLD, OUT, 0.6);
      lvlFlag(c, t[0], t[1], lv);
    },
    guardpost: function (c, lv) {
      slab(c, 1);
      box(c, -0.38, -0.38, 0.3, 0.3, 2, 17, WOOD); gable(c, -0.44, -0.44, 0.36, 0.36, 17, 11, ROOFB);
      quadL(c, 0.3, -0.18, 0.08, 2, 12, DARK);
      var s = iso(0.4, -0.3, 2); line(c, s, [s[0], s[1] - 26], WOODD, 1.4); poly(c, [[s[0] - 2, s[1] - 26], [s[0], s[1] - 32], [s[0] + 2, s[1] - 26]], "#d5dae0", OUT, 0.5);
      var s2 = iso(0.4, -0.1, 2); line(c, s2, [s2[0], s2[1] - 24], WOODD, 1.4); poly(c, [[s2[0] - 2, s2[1] - 24], [s2[0], s2[1] - 30], [s2[0] + 2, s2[1] - 24]], "#d5dae0", OUT, 0.5);
      var b = iso(-0.05, -0.05, 28); flag(c, b[0], b[1], 12, "#3f7fd6", lv >= 2);
      var tr = trimOf(lv); if (tr) stripeL(c, 0.3, -0.38, 0.3, 4, tr);
    },
    catapult: function (c, lv) { // máy bắn đá có cần
      slab(c, 1);
      var wc = lv >= 2 ? "#5b6470" : WOODD;
      var w1 = iso(-0.2, 0.3, 4), w2 = iso(0.25, 0.3, 4);
      box(c, -0.35, -0.25, 0.35, 0.25, 4, 10, WOOD);
      ell(c, w1[0], w1[1], 4.5, 5, wc, OUT); ell(c, w2[0], w2[1], 4.5, 5, wc, OUT); ell(c, w1[0], w1[1], 1.5, 1.5, "#d8c08a"); ell(c, w2[0], w2[1], 1.5, 1.5, "#d8c08a");
      box(c, -0.08, -0.2, 0.06, -0.08, 10, 24, WOODD); box(c, -0.08, 0.08, 0.06, 0.2, 10, 24, WOODD);
      var pv = iso(0, 0, 23);
      box(c, 0.12, -0.12, 0.34, 0.12, 10, 18, "#6f6a66");
      line(c, [pv[0] + 8, pv[1] + 6], [pv[0] - 14, pv[1] - 16], WOODL, 3.2);
      ell(c, pv[0] - 15, pv[1] - 17, 5.5, 3.5, WOODD, OUT); ball(c, pv[0] - 15, pv[1] - 20, 3.6, "#9aa1a9");
      if (lv >= 2) { line(c, [pv[0] + 1, pv[1] - 1], [pv[0] - 4, pv[1] - 6], "#c7ccd3", 3.4); }
      if (lv >= 3) { ell(c, pv[0], pv[1], 2.2, 2.2, GOLD, OUT, 0.6); }
      var t = iso(-0.3, -0.3, 10); lvlFlag(c, t[0], t[1], lv);
    },
    flame: function (c, lv) { // tháp lửa có lò đỏ
      slab(c, 1);
      var zt = 22 + lv * 3;
      cyl(c, 0, 0, 0.3, 2, zt, lv >= 3 ? "#9a8f88" : "#a8624a");
      for (var z = 7; z < zt; z += 6) { var a = iso(0, 0, z); c.strokeStyle = "rgba(70,25,15,0.35)"; c.lineWidth = 0.7; c.beginPath(); c.ellipse(a[0], a[1], 13.5, 6.8, 0, 0.05 * PI, 0.95 * PI); c.stroke(); }
      var d = iso(0.24, 0.24, 4); poly(c, [[d[0] - 4, d[1]], [d[0] - 4, d[1] - 8], [d[0], d[1] - 11], [d[0] + 4, d[1] - 8], [d[0] + 4, d[1]]], "#ff5a1f", OUT, 0.7);
      ell(c, d[0], d[1] - 4, 2, 3, "#ffd34d");
      cyl(c, 0, 0, 0.38, zt, zt + 6, "#3d3f46");
      var tp = iso(0, 0, zt + 6);
      glow(c, tp[0], tp[1] - 4, 18, "#ff7a1f", 0.55);
      poly(c, [[tp[0] - 11, tp[1]], [tp[0] - 6, tp[1] - 14], [tp[0] - 2, tp[1] - 8], [tp[0] + 1, tp[1] - 19], [tp[0] + 5, tp[1] - 9], [tp[0] + 8, tp[1] - 15], [tp[0] + 11, tp[1]]], "#ff6a1f", OUT, 0.6);
      poly(c, [[tp[0] - 6, tp[1]], [tp[0] - 2, tp[1] - 9], [tp[0] + 1, tp[1] - 13], [tp[0] + 4, tp[1] - 7], [tp[0] + 6, tp[1]]], "#ffd34d");
      var tr = trimOf(lv); if (tr) { var r = iso(0, 0, zt + 3); c.strokeStyle = tr; c.lineWidth = 1.6; c.beginPath(); c.ellipse(r[0], r[1], 17, 8.5, 0, 0, PI); c.stroke(); }
      var t = iso(-0.3, -0.3, zt); lvlFlag(c, t[0], t[1], lv);
    },
    crossbow: function (c, lv) { // nỏ lớn
      slab(c, 1);
      var bc = lv >= 2 ? "#7d8796" : WOOD;
      box(c, -0.3, -0.3, 0.3, 0.3, 2, 12, lv >= 3 ? STONE : WOODL);
      box(c, -0.08, -0.08, 0.08, 0.08, 12, 18, WOODD);
      var p = iso(0, 0, 20);
      box(c, -0.36, -0.05, 0.36, 0.05, 18, 21, bc);
      c.strokeStyle = WOODD; c.lineWidth = 3; c.beginPath(); c.moveTo(p[0] - 20, p[1] - 6); c.quadraticCurveTo(p[0] - 2, p[1] - 20, p[0] + 16, p[1] - 6); c.stroke();
      c.strokeStyle = lv >= 3 ? GOLD : "#c48a52"; c.lineWidth = 1.4; c.stroke();
      line(c, [p[0] - 20, p[1] - 6], [p[0] - 4, p[1] + 6], "#f2efe6", 0.8); line(c, [p[0] + 16, p[1] - 6], [p[0] - 4, p[1] + 6], "#f2efe6", 0.8);
      line(c, [p[0] - 4, p[1] + 6], [p[0] + 14, p[1] - 10], "#5a3a1f", 1.8); poly(c, [[p[0] + 12, p[1] - 12], [p[0] + 19, p[1] - 15], [p[0] + 16, p[1] - 8]], "#d5dae0", OUT, 0.6);
      var t = iso(-0.3, -0.3, 12); lvlFlag(c, t[0], t[1], lv);
    },
    cannon: function (c, lv) { // đại bác
      slab(c, 1, "#9aa3ad");
      box(c, -0.36, -0.36, 0.36, 0.36, 2, 8, STONED);
      var w1 = iso(-0.15, 0.24, 9), w2 = iso(0.25, 0.24, 9);
      box(c, -0.22, -0.16, 0.22, 0.16, 8, 14, WOODD);
      var b0 = iso(-0.15, 0, 17), b1 = iso(0.48, 0, 24);
      var bcol = lv >= 3 ? "#d4a23a" : "#2c2f36";
      line(c, b0, b1, sh(bcol === "#2c2f36" ? "#111111" : "#8a6510", 1), 9.5); line(c, b0, b1, bcol, 8);
      line(c, [b0[0] + 1, b0[1] - 2.5], [b1[0], b1[1] - 2.5], "rgba(255,255,255,0.3)", 1.6);
      ell(c, b1[0], b1[1], 3.2, 4.2, "#111", OUT, 0.6);
      if (lv >= 2) { var m = [(b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2]; line(c, [m[0] - 1, m[1] - 4.5], [m[0] + 1, m[1] + 4.5], GOLD, 1.6); }
      ell(c, w1[0], w1[1], 5, 5.5, "#7a4e2a", OUT); ell(c, w2[0], w2[1], 5, 5.5, "#7a4e2a", OUT); ell(c, w1[0], w1[1], 1.6, 1.6, "#2c2f36"); ell(c, w2[0], w2[1], 1.6, 1.6, "#2c2f36");
      ball(c, iso(-0.3, 0.3, 0)[0] - 2, iso(-0.3, 0.3, 0)[1] - 3, 2.6, "#33363d");
      var t = iso(-0.3, -0.3, 8); lvlFlag(c, t[0], t[1], lv);
    },
    rocket: function (c, lv) { // giàn tên lửa
      slab(c, 1, "#9aa3ad");
      box(c, -0.38, -0.38, 0.38, 0.38, 2, 8, "#5d6673");
      box(c, -0.3, -0.06, 0.3, 0.06, 8, 12, "#3e4550");
      var n = 2 + lv;
      for (var i = 0; i < n; i++) {
        var v = -0.25 + i * (0.5 / (n - 1)), b = iso(-0.05, v, 12), tx = b[0] + 12, ty = b[1] - 20;
        line(c, b, [tx, ty], "#2a2e36", 5.5); line(c, b, [tx, ty], i % 2 ? "#e8eef4" : "#ff5a4a", 4);
        poly(c, [[tx - 2, ty + 1], [tx + 4, ty - 6], [tx + 3, ty + 3]], "#ff3b2f", OUT, 0.5);
        poly(c, [[b[0] - 3, b[1] + 2], [b[0] - 1, b[1] - 3], [b[0] + 2, b[1] + 1]], "#ffd34d");
      }
      var tr = trimOf(lv); if (tr) { stripeL(c, 0.38, -0.38, 0.38, 4, tr); stripeR(c, 0.38, -0.38, 0.38, 4, tr); }
      var t = iso(-0.32, -0.32, 8); lvlFlag(c, t[0], t[1], lv);
    },
    flak: function (c, lv) { // súng phòng không: bệ bê tông, mâm xoay, hai nòng dài chĩa lên trời, đĩa ra-đa (bản 1.8)
      slab(c, 1, "#9aa3ad");
      box(c, -0.4, -0.4, 0.4, 0.4, 2, 9, "#6b7a5a");
      for (var sb = -0.3; sb <= 0.31; sb += 0.3) { var sp = iso(0.4, sb, 5); ell(c, sp[0] + 1, sp[1], 3.2, 2.2, "#c9b98a", OUT, 0.5); }
      cyl(c, 0, 0, 0.3, 9, 15, "#4f5d43");
      var tr = trimOf(lv); if (tr) { var rr = iso(0, 0, 13); c.strokeStyle = tr; c.lineWidth = 1.6; c.beginPath(); c.ellipse(rr[0], rr[1], 17, 8.5, 0, 0, PI); c.stroke(); }
      box(c, -0.2, -0.22, 0.12, 0.22, 15, 24, "#5f6f50");
      quadL(c, 0.12, -0.16, 0.16, 17, 22, "#3d4934", OUT);
      for (var bi = 0; bi < 2; bi++) {
        var v = bi ? 0.1 : -0.1, b0 = iso(0.05, v, 22), b1 = [b0[0] + 15, b0[1] - 27];
        line(c, b0, b1, "#1d2219", 4.6); line(c, b0, b1, lv >= 3 ? "#d4a23a" : "#39412f", 3.2);
        line(c, [b0[0] + 9, b0[1] - 16], [b0[0] + 10.5, b0[1] - 19], "#c7ccd3", 4.2);
        ell(c, b1[0], b1[1], 1.8, 1.6, "#111", OUT, 0.4);
      }
      var ra = iso(-0.28, -0.2, 24); line(c, ra, [ra[0], ra[1] - 12], "#3a3f47", 1.6);
      c.save(); c.translate(ra[0], ra[1] - 14); c.rotate(-0.5);
      ell(c, 0, 0, 7, 4, "#e8eef4", OUT, 0.8); ell(c, 0, -0.5, 4.5, 2.4, "#c3ccd6"); line(c, [0, 0], [3, -5], "#3a3f47", 1); ell(c, 3, -5.5, 1.2, 1.2, "#ff5050");
      c.restore();
      var t = iso(-0.32, -0.32, 9); lvlFlag(c, t[0], t[1], lv);
    },
    robotbay: function (c, lv) { // trạm người máy
      slab(c, 1, "#9aa3ad");
      box(c, -0.42, -0.42, 0.42, 0.42, 2, 22, "#7d8b9c");
      quadL(c, 0.42, -0.25, 0.25, 2, 16, "#2d3540", OUT);
      for (var u = -0.25; u < 0.25; u += 0.1) quadL(c, 0.42, u, u + 0.05, 16, 19, "#f2c230");
      var f = iso(0.42, 0, 12); ell(c, f[0] + 6, f[1] - 4, 6, 5, "#c3d2e0", OUT); ell(c, f[0] + 4, f[1] - 4.5, 1.4, 1.4, "#3ff0ff"); ell(c, f[0] + 8, f[1] - 3.5, 1.4, 1.4, "#3ff0ff");
      box(c, -0.42, -0.42, 0.42, 0.42, 22, 25, "#5d6673");
      var a = iso(-0.2, -0.2, 25); line(c, a, [a[0], a[1] - 16], "#3a3f47", 1.4); glow(c, a[0], a[1] - 16, 6, "#ff5050", 0.7); ell(c, a[0], a[1] - 16, 2, 2, "#ff6b6b");
      var tr = trimOf(lv); if (tr) stripeR(c, 0.42, -0.42, 0.42, 8, tr);
      var t = iso(0.1, -0.3, 25); lvlFlag(c, t[0], t[1], lv);
    },
    laser: function (c, lv) { // tháp laser có tinh thể
      slab(c, 1, "#9aa3ad");
      box(c, -0.32, -0.32, 0.32, 0.32, 2, 8, "#6b7685");
      cyl(c, 0, 0, 0.14, 8, 34 + lv * 2, "#c9d3de");
      var tr = trimOf(lv); var r = iso(0, 0, 24); c.strokeStyle = tr || "#7ae6ff"; c.lineWidth = 1.6; c.beginPath(); c.ellipse(r[0], r[1], 8, 4, 0, 0, PI); c.stroke();
      cyl(c, 0, 0, 0.22, 34 + lv * 2, 37 + lv * 2, "#4f5864");
      var col = lv >= 3 ? "#d18cff" : lv === 2 ? "#5ad7ff" : "#58f0e0";
      var k = iso(0, 0, 48 + lv * 2);
      glow(c, k[0], k[1], 22, col, 0.6);
      poly(c, [[k[0], k[1] - 14], [k[0] + 7, k[1]], [k[0], k[1] + 9], [k[0] - 7, k[1]]], col, "#1f5f6a", 1);
      poly(c, [[k[0], k[1] - 14], [k[0] + 7, k[1]], [k[0], k[1] + 9]], sh(col, 0.75));
      poly(c, [[k[0] - 2, k[1] - 8], [k[0], k[1] - 12], [k[0] + 1, k[1] - 4]], "rgba(255,255,255,0.8)");
      var t = iso(-0.28, -0.28, 8); lvlFlag(c, t[0], t[1], lv);
    }
  };
  var BTALL = { core0: 90, core1: 80, core2: 100, core3: 100, lumber: 44, quarry: 44, claypit: 34, fishery: 40, ironmine: 44, coalmine: 44, sandpit: 34, oilrig: 64, oven: 56, forge: 60, workshop: 50,
    fence: 22, wall: 36, gate: 52, tower: 74, guardpost: 46, catapult: 40, flame: 56, crossbow: 34, cannon: 34, rocket: 42, robotbay: 50, laser: 76, flak: 56 };

  // ======================================================================
  // Sprite: node, lính, đồng minh, anh hùng, NPC, chữ, rương, cổng, đạn, hạt
  // ======================================================================
  var TREEC = [["#2f7d32", "#43a047", "#76c776"], ["#3d8b3d", "#7cb342", "#b5dc6a"], ["#2e7d6b", "#3fa08a", "#76d1b5"]];
  function treeShape(c, x, y, k, v) {
    var cl = TREEC[v % 3];
    c.fillStyle = "#7a4e2a"; c.fillRect(x - 2.5 * k, y - 15 * k, 5 * k, 15 * k);
    c.fillStyle = "#5e3a1e"; c.fillRect(x, y - 15 * k, 2.5 * k, 15 * k);
    var t = [[0, -19, 12], [-1, -29, 10], [0.5, -38, 7]];
    for (var i = 0; i < 3; i++) {
      var cx = x + t[i][0] * k, cy = y + t[i][1] * k, r = t[i][2] * k;
      c.beginPath(); c.arc(cx, cy + 2 * k, r, 0, PI2); c.fillStyle = sh(cl[i], 0.72); c.fill();
      c.beginPath(); c.arc(cx, cy, r, 0, PI2); c.fillStyle = cl[i]; c.fill(); c.strokeStyle = "rgba(20,50,20,0.5)"; c.lineWidth = 0.9; c.stroke();
      c.beginPath(); c.arc(cx - r * 0.35, cy - r * 0.35, r * 0.35, 0, PI2); c.fillStyle = "rgba(255,255,255,0.25)"; c.fill();
    }
  }
  function boulder(c, x, y, r, col) {
    c.beginPath(); c.moveTo(x - r, y); c.lineTo(x - r * 0.8, y - r * 0.9); c.lineTo(x - r * 0.1, y - r * 1.3); c.lineTo(x + r * 0.7, y - r * 1.0); c.lineTo(x + r, y - r * 0.2); c.lineTo(x + r * 0.6, y + r * 0.25); c.lineTo(x - r * 0.6, y + r * 0.25); c.closePath();
    c.fillStyle = col; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
    poly(c, [[x - r * 0.8, y - r * 0.9], [x - r * 0.1, y - r * 1.3], [x + r * 0.7, y - r * 1.0], [x + r * 0.05, y - r * 0.55]], sh(col, 1.22));
    poly(c, [[x + r * 0.05, y - r * 0.55], [x + r * 0.7, y - r * 1.0], [x + r, y - r * 0.2], [x + r * 0.6, y + r * 0.25]], sh(col, 0.75));
  }
  var NDRAW = {
    tree: function (c, ok, v) {
      if (!ok) { cyl(c, 0, 0, 0.12, 0, 6, "#8a5a2e"); var p = iso(0, 0, 6); ell(c, p[0], p[1], 3, 1.6, null, "#5e3a1e", 0.7); c.fillStyle = "#6fcf5a"; c.beginPath(); c.ellipse(p[0] + 6, p[1] + 4, 2.5, 1.5, -0.6, 0, PI2); c.fill(); return; }
      var k = [0.95, 1.08, 1.0][v % 3]; treeShape(c, 0, 2, k, v);
    },
    rock: function (c, ok) {
      if (!ok) { boulder(c, -5, 2, 3, "#9aa3ad"); boulder(c, 5, 3, 2.5, "#8d949c"); return; }
      boulder(c, -6, 1, 8, "#a3abb4"); boulder(c, 6, 3, 6, "#959da7"); boulder(c, 1, -3, 9, "#b0b7bf");
    },
    ironv: function (c, ok) {
      if (!ok) { boulder(c, -4, 2, 3, "#8f8478"); boulder(c, 4, 3, 2.5, "#8f8478"); return; }
      boulder(c, -5, 2, 8, "#8f8478"); boulder(c, 5, 0, 9, "#9c9084");
      var sp = [[-7, -5, "#c8743a"], [-2, -9, "#e2e8ef"], [5, -6, "#c8743a"], [8, -10, "#e2e8ef"], [2, -2, "#b0612b"]];
      for (var i = 0; i < sp.length; i++) { c.fillStyle = sp[i][2]; c.beginPath(); c.moveTo(sp[i][0], sp[i][1] - 2); c.lineTo(sp[i][0] + 2, sp[i][1]); c.lineTo(sp[i][0], sp[i][1] + 2); c.lineTo(sp[i][0] - 2, sp[i][1]); c.fill(); }
    },
    coalv: function (c, ok) {
      if (!ok) { boulder(c, -4, 2, 3, "#4a4a52"); boulder(c, 4, 3, 2.5, "#3c3c44"); return; }
      boulder(c, -5, 2, 8, "#55555e"); boulder(c, 5, 1, 8, "#4a4a52");
      var sp = [[-6, -6], [0, -9], [5, -5], [8, -9], [-2, -3]];
      for (var i = 0; i < sp.length; i++) { poly(c, [[sp[i][0] - 2.5, sp[i][1] + 1], [sp[i][0], sp[i][1] - 2.5], [sp[i][0] + 2.5, sp[i][1] + 0.5], [sp[i][0], sp[i][1] + 2]], "#1c1c22"); c.fillStyle = "rgba(255,255,255,0.6)"; c.fillRect(sp[i][0] - 0.8, sp[i][1] - 1.5, 1, 1); }
    },
    sulf: function (c, ok) {
      if (!ok) { ell(c, 0, 2, 9, 4, "rgba(190,170,40,0.5)"); return; }
      var cr = [[-7, 2, 4, 12], [0, 0, 5, 18], [7, 3, 4, 11], [3, 5, 3, 7]];
      for (var i = 0; i < cr.length; i++) {
        var x = cr[i][0], y = cr[i][1], w = cr[i][2], h = cr[i][3];
        poly(c, [[x - w, y], [x - w, y - h], [x, y - h - w], [x, y]], "#f6e65a", OUT, 0.7);
        poly(c, [[x, y], [x, y - h - w], [x + w, y - h], [x + w, y]], "#cdb92a", OUT, 0.7);
        line(c, [x - w * 0.5, y - 2], [x - w * 0.5, y - h + 1], "rgba(255,255,255,0.6)", 0.8);
      }
    },
    clayp: function (c, ok) {
      if (!ok) { ell(c, 0, 2, 13, 6, "#9a6a4c"); return; }
      c.beginPath(); c.ellipse(0, 2, 16, 12, 0, PI, PI2); c.ellipse(0, 2, 16, 7, 0, 0, PI); c.closePath();
      var g = c.createRadialGradient(-5, -5, 2, 0, 0, 18); g.addColorStop(0, "#e39a6c"); g.addColorStop(1, "#a85a35"); c.fillStyle = g; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
      ell(c, -5, -4, 4, 1.8, "rgba(255,255,255,0.4)"); ell(c, 9, 5, 3, 2, "#b86a40", OUT, 0.6);
    },
    fish: function (c, ok) {
      ell(c, 0, 2, 14, 6, null, "rgba(255,255,255,0.7)", 1.2); ell(c, 0, 2, 8, 3.4, null, "rgba(255,255,255,0.5)", 1);
      if (!ok) return;
      c.save(); c.translate(1, -7); c.rotate(-0.5);
      ell(c, 0, 0, 7, 3.6, "#ff9f43", OUT, 0.8); poly(c, [[-6, 0], [-11, -4], [-11, 4]], "#ff7f2a", OUT, 0.7);
      c.fillStyle = "#222"; c.beginPath(); c.arc(4, -0.8, 1, 0, PI2); c.fill(); c.restore();
      ell(c, 9, -2, 1.3, 1.3, "#d8f6ff"); ell(c, -9, -5, 1, 1, "#d8f6ff");
    },
    berry: function (c, ok) {
      var g1 = ok ? "#3f9a45" : "#5a8f4a";
      ball(c, -6, -5, 7, g1); ball(c, 6, -5, 7, g1); ball(c, 0, -10, 8, ok ? "#4caf50" : "#6a9e55");
      if (!ok) return;
      var bs = [[-7, -7], [-3, -12], [3, -9], [7, -4], [0, -4], [5, -13], [-8, -2]];
      for (var i = 0; i < bs.length; i++) { ell(c, bs[i][0], bs[i][1], 2, 2, i % 3 ? "#e53950" : "#8e44ad", "rgba(60,0,20,0.5)", 0.6); c.fillStyle = "rgba(255,255,255,0.7)"; c.fillRect(bs[i][0] - 1, bs[i][1] - 1.2, 0.9, 0.9); }
    },
    dune: function (c, ok) {
      if (!ok) { ell(c, 0, 2, 13, 5, "#dcc07a"); return; }
      c.beginPath(); c.ellipse(0, 3, 18, 13, 0, PI, PI2); c.ellipse(0, 3, 18, 7, 0, 0, PI); c.closePath();
      var g = c.createLinearGradient(-18, 0, 18, 0); g.addColorStop(0, "#fbe7aa"); g.addColorStop(1, "#cfa452"); c.fillStyle = g; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.8; c.stroke();
      c.strokeStyle = "rgba(150,110,40,0.5)"; c.lineWidth = 1;
      c.beginPath(); c.moveTo(-11, -1); c.quadraticCurveTo(-2, -6, 8, -4); c.stroke();
      c.beginPath(); c.moveTo(-13, 4); c.quadraticCurveTo(0, -1, 13, 2); c.stroke();
    },
    oilw: function (c, ok) {
      if (!ok) { ell(c, 0, 2, 12, 5, "rgba(40,35,45,0.5)"); return; }
      boulder(c, -12, 3, 3, "#8d8478"); boulder(c, 12, 2, 3, "#7d7468");
      ell(c, 0, 2, 13, 6.5, "#1d1a24", OUT);
      ell(c, -3, 0, 6, 2.2, "rgba(150,110,220,0.45)"); ell(c, 4, 3, 3, 1.2, "rgba(120,220,200,0.35)");
      ell(c, 2, -1, 1.6, 1.3, "#3a3444"); ell(c, -6, 3, 1.2, 1, "#3a3444");
    }
  };

  // ---------- lính địch ----------
  var EBOX = { grunt: [34, 38, 30], wolf: [46, 44, 36], shield: [38, 40, 34], ram: [64, 52, 38], sapper: [34, 40, 34], slinger: [58, 62, 42],
    balloon: [44, 70, 62], siegetower: [60, 112, 98], healer: [36, 42, 36], tank: [64, 58, 42], bees: [40, 36, 30], airship: [104, 72, 58], boss1: [86, 92, 82], boss2: [110, 96, 82] };
  var EDRAW = {
    grunt: function (c, col) {
      for (var i = -1; i <= 1; i++) poly(c, [[i * 4 - 2.5, -15], [i * 4 + (i * 1.5), -24 - (i === 0 ? 2 : 0)], [i * 4 + 2.5, -15]], shx(col, 1.2), OUT, 0.6);
      ball(c, 0, -9, 9, col); aeyes(c, 0, -10, 3); grr(c, 0, -5, 3.2); nocheek(c, 0, -6.5, 5.5, 1.6);
      line(c, [7, -4], [11, -14], "#8a5a2e", 2.6); ell(c, 11.5, -15, 2.6, 2.6, "#a06a3a", OUT, 0.6);
    },
    wolf: function (c, col) {
      c.fillStyle = sh(col, 0.6); c.fillRect(-9, -6, 3, 6); c.fillRect(-3, -6, 3, 6); c.fillRect(4, -6, 3, 6); c.fillRect(9, -6, 3, 6);
      c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.moveTo(-12, -11); c.quadraticCurveTo(-19, -14, -17, -22); c.stroke();
      ell(c, 0, -10, 13, 7, col, sh(col, 0.5), 1);
      ell(c, 1, -7, 9, 3, shx(col, 1.3));
      poly(c, [[8, -17], [9, -24], [12, -18]], sh(col, 0.8), OUT, 0.6); poly(c, [[13, -18], [15, -24], [16, -17]], sh(col, 0.8), OUT, 0.6);
      ball(c, 12, -13, 6.5, col); ell(c, 17, -11.5, 3.5, 2.4, shx(col, 1.35), OUT, 0.6); ell(c, 20, -12, 1.2, 1, "#222");
      ell(c, 12.5, -14.5, 1.6, 1.9, "#fff"); ell(c, 13, -14.3, 0.9, 1, "#222");
      ball(c, -1, -23, 6, "#c98b4a"); aeyes(c, 0, -24, 2.1, 1); grr(c, 0, -20.5, 2);
      poly(c, [[-7, -26], [5, -28], [6, -25], [-6, -23]], "#e53935", OUT, 0.6);
    },
    shield: function (c, col) {
      ball(c, 3, -10, 10, col); aeyes(c, 4, -12, 3.1, 1); grr(c, 4, -6.5, 3); nocheek(c, 4, -8, 6, 1.6);
      ell(c, 3, -20, 6, 2.6, "#c8b46a", OUT, 0.6);
      ell(c, -6, -9, 7.5, 9.5, "#6b8e3a", "#3e5a22", 1.2);
      c.strokeStyle = "#4e6a28"; c.lineWidth = 0.9;
      c.beginPath(); c.moveTo(-6, -15); c.lineTo(-9, -12); c.lineTo(-9, -7); c.lineTo(-6, -4); c.lineTo(-3, -7); c.lineTo(-3, -12); c.closePath(); c.stroke();
      ell(c, -6, -9, 7.5, 9.5, null, "#d9c77a", 1.2);
    },
    ram: function (c, col) {
      box(c, -0.42, -0.22, 0.42, 0.22, 4, 14, col);
      var lg = iso(-0.5, 0, 9), lf = iso(0.66, 0, 9);
      line(c, lg, lf, "#5a3a1f", 8.5); line(c, lg, lf, "#9b6a3c", 7);
      ell(c, lf[0], lf[1], 4.2, 4.6, "#9aa3ad", OUT, 0.8); ell(c, lf[0] - 1, lf[1] - 1.5, 1.6, 1.2, "#e2e8ef");
      gable(c, -0.46, -0.27, 0.36, 0.27, 14, 9, "#6e4422");
      var w1 = iso(-0.25, 0.22, 4), w2 = iso(0.25, 0.22, 4);
      ell(c, w1[0], w1[1], 4.5, 5, "#4a3020", OUT); ell(c, w2[0], w2[1], 4.5, 5, "#4a3020", OUT); ell(c, w1[0], w1[1], 1.5, 1.5, "#c8a06a"); ell(c, w2[0], w2[1], 1.5, 1.5, "#c8a06a");
      var fe = iso(0.42, 0, 10); aeyes(c, fe[0] - 4, fe[1] - 6, 2.4, 1);
    },
    sapper: function (c, col) {
      ball(c, 0, -9, 9, col);
      ell(c, 0, -6, 5, 3.6, shx(col, 1.4));
      c.fillStyle = "#222"; c.beginPath(); c.arc(-3.2, -11, 1.3, 0, PI2); c.arc(3.2, -11, 1.3, 0, PI2); c.fill();
      ell(c, 0, -7.5, 2.4, 1.8, "#ff8fa8", OUT, 0.6);
      line(c, [-3, -6.5], [-8, -7], "rgba(40,20,10,0.6)", 0.6); line(c, [3, -6.5], [8, -7], "rgba(40,20,10,0.6)", 0.6);
      c.beginPath(); c.arc(0, -14, 8, PI, PI2); c.closePath(); c.fillStyle = "#f2c230"; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
      c.fillStyle = "#d9a91c"; c.fillRect(-9, -14.5, 18, 2);
      glow(c, 0, -19, 6, "#fff4a0", 0.8); ell(c, 0, -19, 2, 2, "#fffbe0", OUT, 0.5);
      line(c, [8, -2], [12, -16], "#8a5a2e", 1.6); poly(c, [[10, -17], [15, -18], [14, -12]], "#b9c0c8", OUT, 0.6);
    },
    slinger: function (c, col) {
      var w1 = iso(-0.2, 0.25, 4), w2 = iso(0.25, 0.25, 4);
      box(c, -0.38, -0.25, 0.38, 0.25, 4, 12, col);
      box(c, -0.06, -0.2, 0.06, -0.1, 12, 26, "#6e4b2a"); box(c, -0.06, 0.1, 0.06, 0.2, 12, 26, "#6e4b2a");
      var pv = iso(0, 0, 25); line(c, [pv[0] + 10, pv[1] + 8], [pv[0] - 16, pv[1] - 20], shx(col, 1.2), 3.4);
      ell(c, pv[0] - 17, pv[1] - 21, 6, 3.6, "#6e4b2a", OUT); ball(c, pv[0] - 17, pv[1] - 24, 4, "#8d949c");
      ell(c, w1[0], w1[1], 4.6, 5, "#4a3020", OUT); ell(c, w2[0], w2[1], 4.6, 5, "#4a3020", OUT);
      var fe = iso(0.38, 0, 8); aeyes(c, fe[0] - 3, fe[1] - 3, 2.3, 1);
      var p = iso(-0.3, -0.2, 12); pennant(c, p[0], p[1], 16, "#d9534f");
    },
    balloon: function (c, col) {
      line(c, [-5, -9], [-9, -32], "rgba(60,40,20,0.8)", 0.8); line(c, [5, -9], [9, -32], "rgba(60,40,20,0.8)", 0.8);
      box(c, -0.13, -0.13, 0.13, 0.13, 0, 9, "#a0763f");
      ball(c, 0, -14, 4.6, "#2b2b33"); line(c, [2, -18], [5, -22], "#6b4a2e", 1); star(c, 5.5, -22.5, 2.6, "#ffcc33");
      ball(c, 0, -44, 15, col);
      c.save(); c.beginPath(); c.arc(0, -44, 15, 0, PI2); c.clip();
      c.fillStyle = "rgba(255,255,255,0.22)"; c.fillRect(-9, -60, 5, 32); c.fillRect(3, -60, 5, 32); c.restore();
      aeyes(c, 0, -45, 3.4); grr(c, 0, -39, 3.6); nocheek(c, 0, -40.5, 7, 2);
    },
    siegetower: function (c, col) {
      box(c, -0.36, -0.36, 0.36, 0.36, 4, 62, col);
      for (var z = 12; z < 62; z += 8) { line(c, iso(-0.36, 0.36, z), iso(0.36, 0.36, z), "rgba(50,30,15,0.5)", 0.7); line(c, iso(0.36, 0.36, z), iso(0.36, -0.36, z), "rgba(50,30,15,0.5)", 0.7); }
      line(c, iso(-0.15, 0.36, 4), iso(-0.15, 0.36, 58), "#c48a52", 1.4); line(c, iso(0.15, 0.36, 4), iso(0.15, 0.36, 58), "#c48a52", 1.4);
      for (z = 8; z < 58; z += 6) line(c, iso(-0.15, 0.36, z), iso(0.15, 0.36, z), "#c48a52", 1.1);
      cren(c, -0.3, -0.3, 0.3, -0.3, 62, 0.05, 5, shx(col, 1.15)); cren(c, -0.3, -0.3, -0.3, 0.3, 62, 0.05, 5, shx(col, 1.15));
      cren(c, -0.3, 0.3, 0.3, 0.3, 62, 0.05, 5, shx(col, 1.15)); cren(c, 0.3, -0.3, 0.3, 0.3, 62, 0.05, 5, shx(col, 1.15));
      var wn = iso(0.36, 0, 44); quadR(c, 0.36, -0.2, 0.2, 38, 50, "#2a1a10", OUT); aeyes(c, wn[0] + 1, wn[1] - 1, 2.4, 1);
      var w1 = iso(-0.2, 0.36, 4), w2 = iso(0.36, -0.2, 4), w3 = iso(0.25, 0.36, 4);
      ell(c, w1[0], w1[1], 5, 5.5, "#4a3020", OUT); ell(c, w3[0], w3[1], 5, 5.5, "#4a3020", OUT); ell(c, w2[0], w2[1], 5, 5.5, "#3a2418", OUT);
      var f = iso(0, 0, 67); flag(c, f[0], f[1], 16, "#d9534f", true);
    },
    healer: function (c, col) {
      ball(c, 0, -9, 9, col); aeyes(c, 0, -10, 3); grr(c, 0, -5, 3); nocheek(c, 0, -6.5, 5.5, 1.6);
      c.save(); c.translate(1, -19); c.rotate(-0.35); ell(c, 0, 0, 10, 4, "#2e9a5a", "#1e6a3c", 0.9); line(c, [-9, 0], [9, 0], "#8fe0a8", 0.9); c.restore();
      c.fillStyle = "#ffffff"; c.fillRect(6, -9, 7, 6); c.strokeStyle = OUT; c.lineWidth = 0.7; c.strokeRect(6, -9, 7, 6);
      c.fillStyle = "#2fbf5f"; c.fillRect(8.8, -8.2, 1.4, 4.4); c.fillRect(7.3, -6.7, 4.4, 1.4);
      star(c, -9, -18, 2.2, "#c8ffd8");
    },
    tank: function (c, col) {
      box(c, -0.5, -0.32, 0.5, 0.32, 2, 9, "#3b4048");
      var wl = [-0.35, -0.12, 0.12, 0.35];
      for (var i = 0; i < 4; i++) { var p = iso(wl[i], 0.32, 5.5); ell(c, p[0], p[1], 3.2, 3.6, "#2a2e34", "#555b63", 0.8); }
      box(c, -0.44, -0.27, 0.44, 0.27, 9, 18, col);
      cyl(c, -0.32, -0.16, 0.07, 18, 34, "#444a52"); ell(c, iso(-0.32, -0.16, 0)[0], iso(-0.32, -0.16, 0)[1] - 34, 4, 2, "#2a2e34");
      ball(c, iso(-0.32, -0.16, 0)[0] - 1, iso(-0.32, -0.16, 0)[1] - 39, 4, "#d3d7dc"); ball(c, iso(-0.32, -0.16, 0)[0] + 4, iso(-0.32, -0.16, 0)[1] - 45, 3, "#e8ebee");
      cyl(c, 0.05, 0, 0.22, 18, 26, shx(col, 1.2));
      var b0 = iso(0.15, 0, 22), b1 = iso(0.7, 0, 22); line(c, b0, b1, "#2c2f36", 4.5); ell(c, b1[0], b1[1], 2.2, 2.6, "#111");
      var e = iso(0.05, 0, 22); aeyes(c, e[0] + 2, e[1] - 1, 2.4, 1);
    },
    bees: function (c, col) {
      var bp = [[-8, -10], [7, -15], [1, -4]];
      for (var i = 0; i < 3; i++) {
        var x = bp[i][0], y = bp[i][1];
        ell(c, x - 2, y - 5, 3.5, 2.4, "rgba(255,255,255,0.8)", "rgba(80,80,120,0.5)", 0.6); ell(c, x + 2, y - 5.5, 3.5, 2.4, "rgba(255,255,255,0.8)", "rgba(80,80,120,0.5)", 0.6);
        ell(c, x, y, 5.5, 4.2, col, "#6b5200", 0.9);
        c.save(); c.beginPath(); c.ellipse(x, y, 5.5, 4.2, 0, 0, PI2); c.clip(); c.fillStyle = "#2b2b2b"; c.fillRect(x - 2.5, y - 5, 1.6, 10); c.fillRect(x + 0.8, y - 5, 1.6, 10); c.restore();
        c.fillStyle = "#222"; c.beginPath(); c.arc(x + 3.3, y - 1, 0.9, 0, PI2); c.fill();
        poly(c, [[x - 5.5, y - 0.8], [x - 8, y], [x - 5.5, y + 0.8]], "#444");
      }
    },
    airship: function (c, col) {
      poly(c, [[-34, -36], [-46, -48], [-40, -34]], shx(col, 0.8), OUT); poly(c, [[-34, -32], [-46, -20], [-40, -34]], shx(col, 0.8), OUT);
      var g = c.createLinearGradient(0, -52, 0, -18); g.addColorStop(0, shx(col, 1.5)); g.addColorStop(0.5, col); g.addColorStop(1, shx(col, 0.65));
      c.beginPath(); c.ellipse(0, -35, 40, 15, 0, 0, PI2); c.fillStyle = g; c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.1; c.stroke();
      c.strokeStyle = "rgba(255,255,255,0.18)"; c.lineWidth = 1;
      for (var k = -24; k <= 24; k += 12) { c.beginPath(); c.ellipse(k, -35, 3, 14, 0, 0, PI2); c.stroke(); }
      aeyes(c, 26, -37, 3.6, 1); grr(c, 27, -31, 3.4);
      line(c, [-10, -21], [-8, -14], "#333", 0.8); line(c, [10, -21], [8, -14], "#333", 0.8);
      c.fillStyle = "#7a4e2a"; c.beginPath(); c.moveTo(-13, -14); c.lineTo(13, -14); c.lineTo(10, -6); c.lineTo(-10, -6); c.closePath(); c.fill(); c.strokeStyle = OUT; c.stroke();
      c.fillStyle = "#ffe9a0"; c.fillRect(-7, -12.5, 3, 3); c.fillRect(-1.5, -12.5, 3, 3); c.fillRect(4, -12.5, 3, 3);
      ell(c, -15, -10, 1.6, 6, "#c7ccd3", OUT, 0.6);
    },
    boss1: function (c, col) {
      ell(c, -12, -3, 9, 5, shx(col, 0.6), OUT); ell(c, 12, -3, 9, 5, shx(col, 0.6), OUT);
      ball(c, -28, -26, 10, shx(col, 0.9)); ball(c, 28, -26, 10, shx(col, 0.9));
      ball(c, 0, -32, 27, col);
      var lp = [[-14, -48, 6], [12, -50, 5], [-20, -24, 5], [18, -18, 6], [3, -12, 5]];
      for (var i = 0; i < lp.length; i++) ell(c, lp[i][0], lp[i][1], lp[i][2], lp[i][2] * 0.8, shx(col, i % 2 ? 0.8 : 1.15), OUT, 0.6);
      c.strokeStyle = "#ffb21f"; c.lineWidth = 2; c.beginPath(); c.moveTo(-18, -12); c.lineTo(-10, -20); c.lineTo(-13, -28); c.moveTo(14, -36); c.lineTo(20, -28); c.lineTo(16, -22); c.stroke();
      c.strokeStyle = "#ffe066"; c.lineWidth = 0.9; c.stroke();
      poly(c, [[-12, -56], [-8, -66], [-4, -57]], "#6e3a20", OUT); poly(c, [[-3, -58], [1, -70], [5, -58]], "#6e3a20", OUT); poly(c, [[6, -57], [10, -66], [13, -55]], "#6e3a20", OUT);
      aeyes(c, 0, -38, 6.5); grr(c, 0, -27, 6); nocheek(c, 0, -30, 13, 3);
    },
    boss2: function (c, col) {
      gear(c, -32, -48, 18, 10, "#b7c0cb"); gear(c, 30, -52, 18, 10, "#b7c0cb");
      c.strokeStyle = col; c.lineWidth = 7; c.beginPath(); c.moveTo(-14, -20); c.quadraticCurveTo(-36, -10, -44, -24); c.stroke();
      poly(c, [[-44, -24], [-50, -30], [-48, -20]], "#e3b23c", OUT);
      ball(c, 0, -28, 22, col); ell(c, 3, -22, 13, 11, shx(col, 1.35));
      for (var i = 0; i < 3; i++) line(c, [-6 + i * 6, -14], [-6 + i * 6, -10], "rgba(60,70,80,0.5)", 1);
      ball(c, 16, -52, 14, col);
      poly(c, [[8, -64], [6, -74], [13, -65]], "#e3b23c", OUT); poly(c, [[20, -65], [24, -75], [25, -63]], "#e3b23c", OUT);
      ell(c, 27, -48, 7, 5, shx(col, 1.3), OUT, 0.8); ell(c, 30, -49, 1, 1, "#333"); ell(c, 26, -49.5, 1, 1, "#333");
      aeyes(c, 15, -55, 4, 1); nocheek(c, 16, -50, 8, 2);
      ball(c, 38, -58, 3, "#e9edf0"); ball(c, 42, -63, 2.2, "#f4f6f8");
    }
  };
  var ADRAW = {
    guard: function (c) {
      line(c, [9, 0], [9, -28], "#7a4e2a", 1.6); poly(c, [[7, -28], [9, -34], [11, -28]], "#e2e8ef", OUT, 0.6);
      ball(c, 0, -9, 8.5, "#3a7bd5"); eyes(c, 0, -9.5, 2.7); smile(c, 0, -5, 2.8);
      c.beginPath(); c.arc(0, -12, 8.6, PI, PI2); c.closePath(); c.fillStyle = "#cfd8e3"; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
      c.fillStyle = "#aeb9c6"; c.fillRect(-9.5, -12.8, 19, 2);
      poly(c, [[-2, -20], [0, -27], [5, -24], [2, -20]], "#e53935", OUT, 0.6);
      ell(c, -8, -6, 4.5, 5.5, "#2f5fb0", OUT, 0.8); star(c, -8, -6, 2.6, "#ffd34d");
    },
    robot: function (c) {
      c.fillStyle = "#4a5260"; c.fillRect(-5, -6, 3.5, 6); c.fillRect(1.5, -6, 3.5, 6);
      box(c, -0.17, -0.13, 0.17, 0.13, 5, 19, "#9fb3c8");
      line(c, iso(-0.17, 0.05, 15), [-14, -9], "#7d8b9c", 2.6); line(c, iso(0.17, -0.05, 15), [13, -10], "#7d8b9c", 2.6);
      ell(c, -14, -8, 2.4, 2.4, "#5d6673"); ell(c, 13, -9, 2.4, 2.4, "#5d6673");
      box(c, -0.13, -0.1, 0.13, 0.1, 20, 29, "#c3d2e0");
      var f = iso(0.13, 0, 25); ell(c, f[0] - 2.5, f[1] - 1, 1.8, 1.8, "#3ff0ff", "#0a6a7a", 0.6); ell(c, f[0] + 2.5, f[1] + 0.5, 1.8, 1.8, "#3ff0ff", "#0a6a7a", 0.6);
      var a = iso(0, 0, 29); line(c, a, [a[0], a[1] - 8], "#3a3f47", 1); ell(c, a[0], a[1] - 9, 1.8, 1.8, "#ff6b6b");
      quadL(c, 0.13, -0.15, 0.15, 12, 15, "#f2c230");
    }
  };
  function drawHero(c) {
    poly(c, [[-6, -22], [6, -22], [12, -3], [0, 0], [-12, -3]], "#c62828", "#7a1515", 1);
    poly(c, [[-6, -22], [-1, -22], [-6, -2], [-12, -3]], "#e53935");
    c.fillStyle = "#3b2b20"; c.fillRect(-4.5, -6, 3.5, 6); c.fillRect(1, -6, 3.5, 6);
    c.beginPath(); c.moveTo(-6.5, -20); c.lineTo(6.5, -20); c.lineTo(8, -6); c.quadraticCurveTo(0, -3, -8, -6); c.closePath();
    c.fillStyle = "#2f6fd6"; c.fill(); c.strokeStyle = "#1a3f80"; c.lineWidth = 1; c.stroke();
    c.fillStyle = "#ffd34d"; c.fillRect(-7.4, -11, 14.8, 2.4); c.fillStyle = "#b8860b"; c.fillRect(-1.4, -11.3, 2.8, 3);
    line(c, [9, -12], [14, -22], "#d5dae0", 2); line(c, [7.5, -11], [11, -9], "#ffd34d", 2);
    ball(c, 0, -28, 8.5, "#ffd7b0");
    c.beginPath(); c.arc(0, -29.5, 8.6, PI * 1.05, PI * 1.95); c.quadraticCurveTo(4, -31, 0, -30); c.quadraticCurveTo(-4, -31, -8.3, -31.5); c.fillStyle = "#6b3e1f"; c.fill();
    eyes(c, 0, -27.5, 2.8); smile(c, 0, -23.5, 2.8); cheeks(c, 0, -24.5, 5, 1.6);
    poly(c, [[-7, -34], [-7, -41], [-3.5, -37.5], [0, -43], [3.5, -37.5], [7, -41], [7, -34]], "#ffd34d", "#a87a10", 1);
    ell(c, 0, -37, 1.6, 1.6, "#e53935"); ell(c, -4.5, -36, 0.9, 0.9, "#3fd0ff"); ell(c, 4.5, -36, 0.9, 0.9, "#3fd0ff");
  }
  var NPCC = ["#e57373", "#64b5f6", "#81c784", "#ffb74d"];
  function drawNpc(c, v) {
    var col = NPCC[v % 4];
    c.fillStyle = "#4a3426"; c.fillRect(-4.5, -6, 3.5, 6); c.fillRect(1, -6, 3.5, 6);
    c.beginPath(); c.moveTo(-6.5, -19); c.lineTo(6.5, -19); c.lineTo(8.5, -5); c.quadraticCurveTo(0, -2, -8.5, -5); c.closePath();
    c.fillStyle = col; c.fill(); c.strokeStyle = sh(col, 0.55); c.lineWidth = 1; c.stroke();
    ball(c, 0, -26, 7.5, "#f6cfa5"); eyes(c, 0, -25.5, 2.5); smile(c, 0, -22, 2.6); cheeks(c, 0, -23, 4.6, 1.4);
    ell(c, 0, -30, 12, 3.4, "#e8c46a", "#a8842a", 0.9);
    c.beginPath(); c.arc(0, -30.5, 6.5, PI, PI2); c.closePath(); c.fillStyle = "#f0d27a"; c.fill(); c.strokeStyle = "#a8842a"; c.stroke();
    c.fillStyle = sh(col, 0.8); c.fillRect(-6.4, -32.5, 12.8, 2);
  }
  function drawLetter(c, ch) {
    glow(c, 0, -24, 24, "#fff2a0", 0.65);
    c.font = "900 30px 'Arial Black', 'Segoe UI', Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    var y = -25;
    c.lineWidth = 5; c.strokeStyle = "#5b2c0c"; c.strokeText(ch, 0, y + 3.5); c.strokeText(ch, 0, y);
    c.fillStyle = "#c0561a"; for (var i = 4; i >= 1; i--) c.fillText(ch, 0, y + i);
    var g = c.createLinearGradient(0, y - 14, 0, y + 12); g.addColorStop(0, "#fffbe6"); g.addColorStop(0.45, "#ffe066"); g.addColorStop(1, "#ffb21f");
    c.fillStyle = g; c.fillText(ch, 0, y);
  }
  function drawChest(c, open) {
    box(c, -0.28, -0.2, 0.28, 0.2, 0, 9, "#a0622d");
    if (!open) {
      box(c, -0.29, -0.21, 0.29, 0.21, 9, 14, "#b8743a");
      quadL(c, 0.21, -0.2, -0.14, 0, 14, "#e0b23a"); quadL(c, 0.21, 0.14, 0.2, 0, 14, "#e0b23a");
      quadL(c, 0.21, -0.05, 0.05, 6, 11, "#ffd34d", OUT);
    } else {
      quadT(c, -0.25, -0.17, 0.25, 0.17, 9, "#2a1a10");
      poly(c, [iso(-0.29, -0.21, 9), iso(0.29, -0.21, 9), iso(0.29, -0.3, 20), iso(-0.29, -0.3, 20)], "#b8743a", OUT);
      var p = iso(0, 0, 10); star(c, p[0] - 4, p[1] - 4, 2.4, "#fff6b0"); star(c, p[0] + 5, p[1] - 6, 1.8, "#fff6b0");
    }
  }
  function drawGate(c) {
    ell(c, 0, 0, 30, 14, "rgba(120,30,40,0.25)");
    box(c, -0.14, -0.55, 0.14, -0.3, 0, 42, STONED); box(c, -0.14, 0.3, 0.14, 0.55, 0, 42, STONED);
    var p0 = iso(0, -0.3, 0), p1 = iso(0, 0.3, 0);
    var g = c.createLinearGradient(0, p0[1] - 36, 0, p1[1]); g.addColorStop(0, "#3b1f4a"); g.addColorStop(1, "#6a2a3a");
    poly(c, [iso(0, -0.3, 0), iso(0, 0.3, 0), iso(0, 0.3, 36), iso(0, -0.3, 36)], g);
    c.strokeStyle = "rgba(255,140,160,0.5)"; c.lineWidth = 1.2; var m = iso(0, 0, 18); c.beginPath(); c.ellipse(m[0], m[1], 7, 11, 0, 0.3, 5.5); c.stroke();
    box(c, -0.17, -0.58, 0.17, 0.58, 42, 49, "#6f757e");
    var f1 = iso(0, -0.45, 49), f2 = iso(0, 0.45, 49);
    flag(c, f1[0], f1[1], 16, "#e53935", true); flag(c, f2[0], f2[1], 16, "#e53935", true);
    quadR(c, 0.14, -0.55, -0.3, 22, 38, "#d32f2f"); quadR(c, 0.14, 0.3, 0.55, 22, 38, "#d32f2f");
  }
  function drawBadge(c, q) {
    c.beginPath(); c.moveTo(-7, -20); c.lineTo(7, -20); c.quadraticCurveTo(9, -20, 9, -18); c.lineTo(9, -8); c.quadraticCurveTo(9, -6, 7, -6); c.lineTo(3, -6); c.lineTo(0, -1); c.lineTo(-3, -6); c.lineTo(-7, -6); c.quadraticCurveTo(-9, -6, -9, -8); c.lineTo(-9, -18); c.quadraticCurveTo(-9, -20, -7, -20); c.closePath();
    c.fillStyle = q ? "#cfe8ff" : "#ffd21f"; c.fill(); c.strokeStyle = q ? "#2c5a8a" : "#7a4a00"; c.lineWidth = 1.4; c.stroke();
    c.font = "900 13px Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = q ? "#1f4f80" : "#6a3a00"; c.fillText(q ? "?" : "!", 0, -12.5);
  }

  // ---------- kho sprite (đối tượng lồng nhau, không ghép chuỗi khóa mỗi frame) ----------
  var SP = { b: {}, bw: {}, bg: {}, br: {}, core: [], coreW: [], node: {}, en: {}, enW: {}, al: {}, hero: null, npc: [], letter: {}, chest: [], gate: null,
    badge: [], proj: {}, part: {}, moat: [], trap: [], misc: {} };

  function spBuilding(type, lv) {
    var t = SP.b[type]; if (!t) t = SP.b[type] = [];
    var s = t[lv]; if (s) return s;
    var def = LH.BUILDINGS[type], size = def ? def.size : 1, fn = BDRAW[type];
    if (!fn) fn = function (c) { slab(c, size); var f = size / 2 - 0.15; box(c, -f, -f, f, f, 2, 20, "#9aa3ad"); };
    s = t[lv] = mkB(size, BTALL[type] || 50, function (c) { fn(c, lv); });
    return s;
  }
  function coreSize(cl) { var d = LH.CORE_LEVELS[cl]; return (d && d.size) || 3; }
  function spCore(cl) {
    var s = SP.core[cl]; if (s) return s;
    var sz = coreSize(cl);
    s = SP.core[cl] = mkB(sz, BTALL["core" + cl] + (sz > 3 ? 10 : 0), function (c) {
      if (sz > 3) coreOuter(c, sz, cl, false);
      BDRAW["core" + cl](c, cl);
      if (sz > 3) coreOuter(c, sz, cl, true);
    });
    return s;
  }
  // bản 1.7: thành lớn lên có sân và vòng tường bao quanh (Đồn: hàng rào gỗ; Lâu đài: tường đá, tháp góc; Pháo đài: tường thép)
  function coreOuter(c, sz, cl, front) {
    var hf = sz / 2 - 0.06, w = hf - 0.16, t = 0.13, i, u, k;
    var st = cl >= 3 ? { wall: "#7f8b99", top: "#a9b4c2", ground: "#66707c", h: 28 } : cl === 2 ? { wall: STONE, top: "#c4c9d0", ground: "#b8b0a0", h: 26 } : { wall: WOOD, top: WOODL, ground: "#c9a877", h: 18 };
    function corner(cu, cv) {
      if (cl === 1) { box(c, cu - 0.24, cv - 0.24, cu + 0.24, cv + 0.24, 2, 34, WOODD); pyramid(c, cu - 0.3, cv - 0.3, cu + 0.3, cv + 0.3, 34, 14, ROOFR); var p1 = iso(cu, cv, 48); pennant(c, p1[0], p1[1], 10, "#ffd34d"); return; }
      if (cl === 2) { cyl(c, cu, cv, 0.36, 2, 46, STONE); cren(c, cu - 0.26, cv - 0.26, cu + 0.26, cv + 0.26, 46, 0.06, 5, STONE); cone(c, cu, cv, 0.4, 50, 26, ROOFB); var p2 = iso(cu, cv, 76); flag(c, p2[0], p2[1], 12, "#e53935", true); return; }
      cyl(c, cu, cv, 0.36, 2, 48, st.wall); cyl(c, cu, cv, 0.4, 48, 54, "#4f5864");
      var p3 = iso(cu, cv, 58); glow(c, p3[0], p3[1], 16, "#7ff3ff", 0.6); ell(c, p3[0], p3[1], 5, 4.5, "#bfffff", OUT, 0.8);
    }
    function wallU(v) { // tường chạy theo u, tại v
      box(c, -w, v - t, w, v + t, 2, st.h, st.wall);
      if (cl === 1) { for (u = -w + 0.1; u <= w; u += 0.26) { var a = iso(u, v + t, st.h); poly(c, [[a[0] - 4, a[1] + 2], [a[0], a[1] - 6], [a[0] + 4, a[1] + 2]], WOODL, OUT, 0.6); } }
      else cren(c, -w + 0.2, v, w - 0.2, v, st.h, 0.07, 6, st.top);
    }
    function wallV(uu) { // tường chạy theo v, tại u
      box(c, uu - t, -w, uu + t, w, 2, st.h, st.wall);
      if (cl === 1) { for (u = -w + 0.1; u <= w; u += 0.26) { var a = iso(uu + t, u, st.h); poly(c, [[a[0] - 4, a[1] + 2], [a[0], a[1] - 6], [a[0] + 4, a[1] + 2]], WOODL, OUT, 0.6); } }
      else cren(c, uu, -w + 0.2, uu, w - 0.2, st.h, 0.07, 6, st.top);
    }
    if (!front) {
      // sân trong và lối đi lát từ cổng vào
      box(c, -hf, -hf, hf, hf, -3, 2, st.ground);
      quadT(c, 1.4, -0.42, w, 0.42, 2.2, cl >= 3 ? "#8a96a4" : cl === 2 ? "#d8d0bf" : "#dcc49a");
      quadT(c, -0.42, 1.4, 0.42, w, 2.2, cl >= 3 ? "#8a96a4" : cl === 2 ? "#d8d0bf" : "#dcc49a");
      // bụi cây, thùng hàng trong sân cho sinh động
      if (cl <= 2) { for (k = 0; k < 4; k++) { var bx = [-w + 0.55, w - 0.55, -w + 0.55, 1.9][k], by = [-w + 0.55, -w + 0.55, w - 0.55, -1.9][k]; var bp = iso(bx, by, 2); ell(c, bp[0], bp[1] - 5, 7, 5.5, "#4caf50", "#2e7d32", 0.8); } }
      wallU(-w); wallV(-w); corner(-w, -w); corner(w, -w); corner(-w, w);
      return;
    }
    // tường trước, cổng chính ở mặt u = +w và mặt v = +w
    wallU(w); wallV(w);
    var gh = Math.round(st.h * 0.72);
    quadR(c, w + t, -0.42, 0.42, 2, gh, cl >= 3 ? "#2a3340" : "#3b2418", OUT); quadR(c, w + t, -0.34, 0.34, gh - 3, gh, GOLD);
    quadL(c, w + t, -0.42, 0.42, 2, gh, cl >= 3 ? "#2a3340" : "#3b2418", OUT); quadL(c, w + t, -0.34, 0.34, gh - 3, gh, GOLD);
    if (cl >= 2) {
      // cờ dài trên tường trước
      for (i = -1; i <= 1; i += 2) { var fl = iso(w + t, i * (w * 0.55), st.h); flag(c, fl[0], fl[1], 16, i < 0 ? "#e53935" : "#ffd34d", true); var fr = iso(i * (w * 0.55), w + t, st.h); flag(c, fr[0], fr[1], 16, i < 0 ? "#3f7fd6" : "#e53935", true); }
    }
    if (cl >= 3) for (u = -w + 0.3; u < w - 0.3; u += 0.5) { quadR(c, w + t, u, u + 0.25, 10, 14, "#f2c230"); quadL(c, w + t, u, u + 0.25, 10, 14, "#f2c230"); }
    corner(w, w);
  }
  function spNode(kind, ok, v) {
    var t = SP.node[kind]; if (!t) t = SP.node[kind] = [[], []];
    var k = ok ? 1 : 0, vv = kind === "tree" && ok ? v % 3 : 0;
    var s = t[k][vv]; if (s) return s;
    var fn = NDRAW[kind] || NDRAW.rock;
    s = t[k][vv] = makeSprite(60, 66, 30, 52, function (c) { fn(c, ok, vv); });
    return s;
  }
  function spEnemy(type) {
    var s = SP.en[type]; if (s) return s;
    var def = LH.ENEMIES[type], col = def && def.color ? def.color : "#c0504d", bx = EBOX[type] || [36, 40, 34];
    var fn = EDRAW[type] || function (c, cc) { ball(c, 0, -10, 10, cc); aeyes(c, 0, -11, 3); grr(c, 0, -6, 3); };
    var s0 = makeSprite(bx[0], bx[1], bx[0] / 2, bx[2], function (c) { fn(c, col); });
    s = SP.en[type] = outlined(s0, "#1b0610", "#ff2a2a");
    return s;
  }
  // viền kiểu nhãn dán: viền tối sát hình, ngoài cùng viền đỏ, để địch nổi trên mọi nền đất (bản 1.6)
  function outlined(s0, dark, rim) {
    var d = tintOf(s0, dark, 1), w = tintOf(s0, rim, 1), P = 4;
    return makeSprite(s0.w + P * 2, s0.h + P * 2, s0.ax + P, s0.ay + P, function (c) {
      var k, a;
      for (k = 0; k < 16; k++) { a = k / 16 * PI2; c.drawImage(w.cv, w.sx, w.sy, w.sw, w.sh, -w.ax + Math.cos(a) * 3.2, -w.ay + Math.sin(a) * 3.2, w.w, w.h); }
      for (k = 0; k < 12; k++) { a = k / 12 * PI2; c.drawImage(d.cv, d.sx, d.sy, d.sw, d.sh, -d.ax + Math.cos(a) * 1.8, -d.ay + Math.sin(a) * 1.8, d.w, d.h); }
      c.drawImage(s0.cv, s0.sx, s0.sy, s0.sw, s0.sh, -s0.ax, -s0.ay, s0.w, s0.h);
    });
  }
  function spEnemyW(type) { var s = SP.enW[type]; if (!s) s = SP.enW[type] = tintOf(spEnemy(type), "#ffffff", 0.85); return s; }
  function spAlly(type) {
    var s = SP.al[type]; if (s) return s;
    var fn = ADRAW[type] || ADRAW.guard;
    s = SP.al[type] = makeSprite(34, 44, 17, 38, fn);
    return s;
  }
  function spHero() { if (!SP.hero) SP.hero = makeSprite(40, 56, 20, 50, drawHero); return SP.hero; }
  function spNpc(v) { var s = SP.npc[v]; if (!s) s = SP.npc[v] = makeSprite(34, 48, 17, 44, function (c) { drawNpc(c, v); }); return s; }
  function spLetter(ch) { var s = SP.letter[ch]; if (!s) s = SP.letter[ch] = makeSprite(52, 56, 26, 50, function (c) { drawLetter(c, ch); }); return s; }
  function spChest(o) { var k = o ? 1 : 0, s = SP.chest[k]; if (!s) s = SP.chest[k] = makeSprite(40, 40, 20, 28, function (c) { drawChest(c, o); }); return s; }
  function spGate() { if (!SP.gate) SP.gate = makeSprite(80, 92, 40, 66, drawGate); return SP.gate; }
  function spBadge(q) { var k = q ? 1 : 0, s = SP.badge[k]; if (!s) s = SP.badge[k] = makeSprite(22, 24, 11, 22, function (c) { drawBadge(c, q); }); return s; }
  function spTint(store, base, key, col, a) { var s = store[key]; if (!s) s = store[key] = tintOf(base, col, a); return s; }

  function spMoat(mask) {
    var s = SP.moat[mask]; if (s) return s;
    s = SP.moat[mask] = makeSprite(70, 40, 35, 18, function (c) {
      var N = iso(-0.5, -0.5, 0), E = iso(0.5, -0.5, 0), S = iso(0.5, 0.5, 0), Wp = iso(-0.5, 0.5, 0);
      poly(c, [N, E, S, Wp], "#6f7680");
      var g = c.createLinearGradient(-30, -14, 30, 14); g.addColorStop(0, "#5cc6f0"); g.addColorStop(1, "#2f7fc8");
      var e = 0.4, n0 = mask & 1 ? -0.5 : -e, n1 = mask & 2 ? -0.5 : -e, n2 = mask & 4 ? 0.5 : e, n3 = mask & 8 ? 0.5 : e;
      poly(c, [iso(n0, n1, -2), iso(n2, n1, -2), iso(n2, n3, -2), iso(n0, n3, -2)], g);
      line(c, iso(n0 + 0.15, 0, -2), iso(n0 + 0.35, -0.1, -2), "rgba(255,255,255,0.6)", 1.2);
      line(c, iso(0.05, n3 - 0.2, -2), iso(0.25, n3 - 0.3, -2), "rgba(255,255,255,0.45)", 1);
      c.strokeStyle = "rgba(255,255,255,0.35)"; c.lineWidth = 1;
      if (!(mask & 1)) line(c, iso(-e, -e, 0), iso(-e, e, 0), "#9aa1a9", 1.6);
      if (!(mask & 2)) line(c, iso(-e, -e, 0), iso(e, -e, 0), "#9aa1a9", 1.6);
    });
    return s;
  }
  function spTrap(on) {
    var k = on ? 1 : 0, s = SP.trap[k]; if (s) return s;
    s = SP.trap[k] = makeSprite(66, 40, 33, 18, function (c) {
      quadT(c, -0.38, -0.38, 0.38, 0.38, 1, "#8d6a44", OUT);
      for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
        var p = iso(i * 0.22, j * 0.22, 1);
        if (on) { poly(c, [[p[0] - 3, p[1]], [p[0], p[1] - 9], [p[0] + 3, p[1]]], "#c7ccd3", "#555b63", 0.7); line(c, [p[0] - 1, p[1] - 1], [p[0], p[1] - 7], "#ffffff", 0.6); }
        else ell(c, p[0], p[1], 2.4, 1.3, "#3a2a1c");
      }
    });
    return s;
  }
  function spMisc(name) {
    var s = SP.misc[name]; if (s) return s;
    var f = MISC[name];
    s = SP.misc[name] = makeSprite(f[0], f[1], f[2], f[3], f[4]);
    return s;
  }
  function softDot(c, r, c0, a0, c1) {
    var g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, rgba(c0, a0)); g.addColorStop(0.55, rgba(c1 || c0, a0 * 0.55)); g.addColorStop(1, rgba(c1 || c0, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, PI2); c.fill();
  }
  var MISC = {
    shadow: [48, 24, 24, 12, function (c) { c.scale(1, 0.5); var g = c.createRadialGradient(0, 0, 0, 0, 0, 23); g.addColorStop(0, "rgba(0,0,0,0.34)"); g.addColorStop(0.6, "rgba(0,0,0,0.22)"); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 23, 0, PI2); c.fill(); }],
    ringA: [52, 28, 26, 14, function (c) { ell(c, 0, 0, 22, 11, "rgba(80,220,255,0.18)", "#3fd0ff", 3); ell(c, 0, 0, 22, 11, null, "#ffffff", 1.2); }],
    ringP: [52, 28, 26, 14, function (c) { ell(c, 0, 0, 22, 11, "rgba(255,90,220,0.2)", "#ff4fd8", 3.2); ell(c, 0, 0, 22, 11, null, "#ffffff", 1.3); }],
    ringHero: [56, 30, 28, 15, function (c) { ell(c, 0, 0, 20, 10, "rgba(255,215,80,0.22)", "#ffd34d", 2.6); ell(c, 0, 0, 20, 10, null, "rgba(255,255,255,0.8)", 1); }],
    puff: [32, 32, 16, 16, function (c) { softDot(c, 15, "#ffffff", 0.9, "#d8d8d8"); }],
    dark: [32, 32, 16, 16, function (c) { softDot(c, 15, "#5a5a60", 0.85, "#3a3a40"); }],
    dust: [32, 32, 16, 16, function (c) { softDot(c, 15, "#f1dcb0", 0.9, "#c9a877"); }],
    fire: [32, 32, 16, 16, function (c) { var g = c.createRadialGradient(0, 0, 0, 0, 0, 15); g.addColorStop(0, "rgba(255,250,200,1)"); g.addColorStop(0.35, "rgba(255,200,60,0.95)"); g.addColorStop(0.7, "rgba(255,100,20,0.6)"); g.addColorStop(1, "rgba(220,40,10,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 15, 0, PI2); c.fill(); }],
    spark: [16, 16, 8, 8, function (c) { softDot(c, 7, "#ffffff", 1, "#ffe066"); }],
    star: [20, 20, 10, 10, function (c) { star(c, 0, 0, 8.5, "#ffd34d"); star(c, 0, 0, 4.5, "#fff8d0"); }],
    plus: [20, 20, 10, 10, function (c) { c.fillStyle = "#ffffff"; c.fillRect(-3.5, -8, 7, 16); c.fillRect(-8, -3.5, 16, 7); c.fillStyle = "#2fbf5f"; c.fillRect(-2, -6.5, 4, 13); c.fillRect(-6.5, -2, 13, 4); }],
    flash: [64, 64, 32, 32, function (c) { softDot(c, 31, "#fff6d0", 1, "#ffb040"); }],
    sparkle: [14, 14, 7, 7, function (c) { poly(c, [[0, -6], [1.2, -1.2], [6, 0], [1.2, 1.2], [0, 6], [-1.2, 1.2], [-6, 0], [-1.2, -1.2]], "rgba(255,255,255,0.95)"); }],
    ripple: [30, 12, 15, 6, function (c) { c.strokeStyle = "rgba(255,255,255,0.8)"; c.lineWidth = 1.4; c.beginPath(); c.ellipse(-3, 0, 8, 2.6, 0, PI * 1.1, PI * 1.9); c.stroke(); c.beginPath(); c.ellipse(6, 2, 6, 2, 0, PI * 1.1, PI * 1.9); c.stroke(); }],
    lavaGlow: [70, 40, 35, 20, function (c) { c.scale(1, 0.55); var g = c.createRadialGradient(0, 0, 0, 0, 0, 34); g.addColorStop(0, "rgba(255,240,120,0.9)"); g.addColorStop(0.5, "rgba(255,150,40,0.45)"); g.addColorStop(1, "rgba(255,80,20,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 34, 0, PI2); c.fill(); }],
    arrow: [22, 8, 11, 4, function (c) { line(c, [-9, 0], [6, 0], "#7a4e2a", 1.6); poly(c, [[5, -2.6], [10, 0], [5, 2.6]], "#c7ccd3", OUT, 0.5); poly(c, [[-10, -2.4], [-6, 0], [-10, 2.4], [-8, 0]], "#e53935"); }],
    bolt: [30, 10, 15, 5, function (c) { line(c, [-13, 0], [8, 0], "#5a3a1f", 2.4); poly(c, [[7, -3.5], [14, 0], [7, 3.5]], "#e2e8ef", OUT, 0.6); poly(c, [[-14, -3], [-9, 0], [-14, 3], [-11, 0]], "#3f7fd6"); }],
    stone: [14, 14, 7, 7, function (c) { ball(c, 0, 0, 5, "#9aa1a9"); }],
    ball: [14, 14, 7, 7, function (c) { ball(c, 0, 0, 4.6, "#2c2f36"); c.fillStyle = "rgba(255,255,255,0.6)"; c.fillRect(-2.2, -2.4, 1.4, 1.4); }],
    fireball: [24, 24, 12, 12, function (c) { softDot(c, 11, "#ffb040", 1, "#ff5a1f"); ell(c, 0, 0, 3.6, 3.6, "#fff4b0"); }],
    rocket: [26, 12, 13, 6, function (c) { poly(c, [[-12, 0], [-8, -4], [-8, 4]], "#ffb040"); c.fillStyle = "#e8eef4"; c.fillRect(-8, -2.6, 14, 5.2); c.strokeStyle = OUT; c.lineWidth = 0.6; c.strokeRect(-8, -2.6, 14, 5.2); poly(c, [[6, -2.6], [11, 0], [6, 2.6]], "#ff3b2f", OUT, 0.6); poly(c, [[-8, -2.6], [-11, -5], [-5, -2.6]], "#ff3b2f"); poly(c, [[-8, 2.6], [-11, 5], [-5, 2.6]], "#ff3b2f"); }],
    orb: [16, 16, 8, 8, function (c) { softDot(c, 7, "#ffffff", 1, "#c080ff"); }],
    bomb: [16, 16, 8, 10, function (c) { ball(c, 0, 0, 5, "#2b2b33"); star(c, 3, -6, 2.4, "#ffcc33"); }],
    tunnel: [40, 22, 20, 14, function (c) { ell(c, 0, 0, 14, 6, "#7a5c48", OUT); ell(c, -2, -2, 9, 3, "#9a7a5e"); boulder(c, 9, 2, 2.4, "#8a6a52"); boulder(c, -10, 3, 2, "#8a6a52"); }],
    arrowGold: [44, 34, 22, 17, function (c) { poly(c, [[-15, -7], [3, -7], [3, -15], [19, 0], [3, 15], [3, 7], [-15, 7]], "#ffd21f", "#ffffff", 3); poly(c, [[-15, -7], [3, -7], [3, -15], [19, 0], [3, 15], [3, 7], [-15, 7]], null, "#7a4a00", 1.2); }],
    arrowGuide: [62, 48, 31, 24, function (c) { var p = [[-21, -10], [4, -10], [4, -21], [27, 0], [4, 21], [4, 10], [-21, 10]]; poly(c, p, "#ff2bd6", "#ffffff", 5); poly(c, p, null, "#4a0a3e", 1.6); }],
    arrowRed: [44, 34, 22, 17, function (c) { poly(c, [[-15, -7], [3, -7], [3, -15], [19, 0], [3, 15], [3, 7], [-15, 7]], "#ff3b30", "#ffffff", 3); poly(c, [[-15, -7], [3, -7], [3, -15], [19, 0], [3, 15], [3, 7], [-15, 7]], null, "#6a0a0a", 1.2); }],
    downRed: [24, 30, 12, 28, function (c) { poly(c, [[-6, -26], [6, -26], [6, -14], [11, -14], [0, -2], [-11, -14], [-6, -14]], "#ff3b30", "#ffffff", 2.4); }]
  };

  // ======================================================================
  // Bảng màu địa hình & chunk
  // ======================================================================
  var PALDEF = [null,
    { top: "#7fcf5b", side: "#a8794b", band: "#5daa41" },   // grass
    { top: "#5aa548", side: "#94683f", band: "#428a36" },   // forest
    { top: "#a9cc5e", side: "#b0844f", band: "#88ab45" },   // hill
    { top: "#9ea4ad", side: "#80868f", band: null },        // mountain
    { top: "#86d9e8", side: "#5fb6c8", band: null },        // shallow
    { top: "#459fe3", side: "#2f7bbd", band: null },        // river
    { top: "#2f76cc", side: "#235aa0", band: null },        // sea
    { top: "#f3de9e", side: "#d8bb74", band: null },        // beach
    { top: "#ebc66c", side: "#cfa452", band: null },        // desert
    { top: "#77706d", side: "#5a5452", band: null },        // ash
    { top: "#ff7a26", side: "#8f3418", band: null }         // lava
  ];
  var PAL = [];
  (function () {
    for (var i = 0; i < TI.length; i++) {
      var d = PALDEF[i] || { top: "#888888", side: "#666666", band: null };
      PAL[i] = { tops: [sh(d.top, 0.94), sh(d.top, 0.98), sh(d.top, 1.0), sh(d.top, 1.04)], topHex: d.top,
        sl: sh(d.side, 1.0), sr: sh(d.side, 0.78), bl: d.band ? sh(d.band, 0.92) : null, br: d.band ? sh(d.band, 0.72) : null,
        edgeL: sh(d.side, 0.6) };
    }
  })();
  function isWater(t) { return t === 5 || t === 6 || t === 7; }

  var TOPPAD = 125, BOTPAD = 34;
  var CW = CHN * 64, CHT = CHN * 32 + TOPPAD + BOTPAD;
  var chunks = [], ncx = 0, ncy = 0, nodeMask = null, curFirst = false;
  var poolHi = [], poolLo = [], cntHi = 0, cntLo = 0, HI_CAP = 24, LO_CAP = 72;
  var mmCv = null, mmCtx = null, mmImg = null, mmDirty = true;
  var mmS = 1, mmOX = 0, mmOY = 0;
  var bById = {};

  function setMap(map) {
    curMap = map;
    for (var i = 0; i < chunks.length; i++) releaseChunk(chunks[i]);
    chunks = [];
    ncx = Math.ceil(map.w / CHN); ncy = Math.ceil(map.h / CHN);
    for (var cy = 0; cy < ncy; cy++) for (var cx = 0; cx < ncx; cx++) {
      var x0 = cx * CHN, y0 = cy * CHN;
      chunks.push({ cx: cx, cy: cy, x0: x0, y0: y0, wx0: (x0 - y0 - CHN) * HW, wy0: (x0 + y0) * HH - TOPPAD, hi: null, lo: null, hiOk: false, loOk: false, used: 0, spots: null, lava: null });
    }
    nodeMask = new Uint8Array(map.w * map.h);
    var nodes = map.nodes || EMPTY;
    for (i = 0; i < nodes.length; i++) { var n = nodes[i]; if (n.x >= 0 && n.y >= 0 && n.x < map.w && n.y < map.h) nodeMask[(n.y | 0) * map.w + (n.x | 0)] = 1; }
    camB.x0 = -map.h * HW; camB.x1 = map.w * HW; camB.y0 = -MAXH * HZ; camB.y1 = (map.w + map.h) * HH;
    mmCv = document.createElement("canvas"); mmCv.width = map.w; mmCv.height = map.h; mmCtx = mmCv.getContext("2d"); mmImg = null; mmDirty = true;
    terrEdges = null; curFirst = true;
    var S = LH.state, hero = S && S.hero;
    if (hero && typeof hero.x === "number") R.centerOn(hero.x, hero.y);
    else if (map.base) R.centerOn(map.base.x + 1.5, map.base.y + 1.5);
    else R.centerOn(map.w / 2, map.h / 2);
    following = true;
  }
  function releaseChunk(ch) {
    if (ch.hi) { poolHi.push(ch.hi); ch.hi = null; cntHi--; }
    if (ch.lo) { poolLo.push(ch.lo); ch.lo = null; cntLo--; }
    ch.hiOk = ch.loOk = false;
  }
  function invalidateChunk(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= ncx || cy >= ncy) return;
    var ch = chunks[cy * ncx + cx]; ch.hiOk = ch.loOk = false; ch.spots = null;
  }
  function tH(map, x, y) { // độ cao ô, −2 nếu ngoài map / void (mép sa bàn dày)
    if (x < 0 || y < 0 || x >= map.w || y >= map.h) return -2;
    var t = map.terrain[y * map.w + x]; if (!t) return -2;
    return TI[t].h;
  }
  function tT(map, x, y) { if (x < 0 || y < 0 || x >= map.w || y >= map.h) return 0; return map.terrain[y * map.w + x]; }
  function hAt(x, y) { // độ cao địa hình dưới điểm thực (ô)
    var m = curMap; if (!m) return 0;
    var xi = Math.floor(x), yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= m.w || yi >= m.h) return 0;
    return TI[m.terrain[yi * m.w + xi]].h;
  }

  function computeSpots(ch) {
    var m = curMap, sp = [], lv = [];
    for (var ly = 0; ly < CHN; ly++) for (var lx = 0; lx < CHN; lx++) {
      var x = ch.x0 + lx, y = ch.y0 + ly; if (x >= m.w || y >= m.h) continue;
      var t = m.terrain[y * m.w + x], cx = (x - y) * HW, cy = (x + y) * HH + HH - TI[t].h * HZ;
      if (isWater(t)) { var r = hsh(x, y, 7); if (r < 0.34) sp.push(cx + (hsh(x, y, 8) - 0.5) * 24, cy + (hsh(x, y, 9) - 0.5) * 10, r * 40, r < 0.17 ? 1 : 0); }
      else if (t === 11) lv.push(cx, cy, hsh(x, y, 3) * 20);
    }
    ch.spots = sp; ch.lava = lv;
  }

  function buildChunk(ch, hi) {
    var res = hi ? 1 : 0.5, cv;
    if (hi) { cv = ch.hi; if (!cv) { cv = poolHi.pop() || mkCanvas(CW, CHT); ch.hi = cv; cntHi++; } }
    else { cv = ch.lo; if (!cv) { cv = poolLo.pop() || mkCanvas(CW / 2, Math.ceil(CHT / 2)); ch.lo = cv; cntLo++; } }
    var c = cv.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(res, 0, 0, res, -ch.wx0 * res, -ch.wy0 * res);
    c.lineJoin = "round"; c.lineCap = "round";
    var m = curMap, lwT = Math.max(1, 1 / res);
    for (var d = 0; d <= 2 * (CHN - 1); d++) {
      var ly0 = Math.max(0, d - CHN + 1), ly1 = Math.min(CHN - 1, d);
      for (var ly = ly0; ly <= ly1; ly++) {
        var x = ch.x0 + d - ly, y = ch.y0 + ly;
        if (x < m.w && y < m.h) drawTile(c, m, x, y, lwT);
      }
    }
    if (hi) ch.hiOk = true; else ch.loOk = true;
    R.stats.built++;
  }
  function mkCanvas(w, h) { var cv = document.createElement("canvas"); cv.width = w; cv.height = h; return cv; }

  function drawTile(c, m, x, y, lwT) {
    var t = m.terrain[y * m.w + x]; if (!t) return;
    var h = TI[t].h, P = PAL[t], z = h * HZ, bx = (x - y) * HW, by = (x + y) * HH;
    var hl = tH(m, x, y + 1), hr = tH(m, x + 1, y), zb, k;
    if (hl < h) { // mặt trái (hướng +y)
      zb = hl * HZ;
      c.fillStyle = hl === -2 ? P.edgeL : P.sl;
      c.beginPath(); c.moveTo(bx - HW, by + HH - z); c.lineTo(bx, by + TH - z); c.lineTo(bx, by + TH - zb); c.lineTo(bx - HW, by + HH - zb); c.closePath(); c.fill();
      if (P.bl && z - zb > 5) { c.fillStyle = P.bl; c.beginPath(); c.moveTo(bx - HW, by + HH - z); c.lineTo(bx, by + TH - z); c.lineTo(bx, by + TH - z + 4); c.lineTo(bx - HW, by + HH - z + 4); c.closePath(); c.fill(); }
      if (hl === -2 && z - zb > 12) { c.fillStyle = "rgba(0,0,0,0.12)"; c.beginPath(); c.moveTo(bx - HW, by + HH - zb - 8); c.lineTo(bx, by + TH - zb - 8); c.lineTo(bx, by + TH - zb); c.lineTo(bx - HW, by + HH - zb); c.closePath(); c.fill(); }
    }
    if (hr < h) { // mặt phải (hướng +x)
      zb = hr * HZ;
      c.fillStyle = P.sr;
      c.beginPath(); c.moveTo(bx, by + TH - z); c.lineTo(bx + HW, by + HH - z); c.lineTo(bx + HW, by + HH - zb); c.lineTo(bx, by + TH - zb); c.closePath(); c.fill();
      if (P.br && z - zb > 5) { c.fillStyle = P.br; c.beginPath(); c.moveTo(bx, by + TH - z); c.lineTo(bx + HW, by + HH - z); c.lineTo(bx + HW, by + HH - z + 4); c.lineTo(bx, by + TH - z + 4); c.closePath(); c.fill(); }
      if (hr === -2 && z - zb > 12) { c.fillStyle = "rgba(0,0,0,0.16)"; c.beginPath(); c.moveTo(bx, by + TH - zb - 8); c.lineTo(bx + HW, by + HH - zb - 8); c.lineTo(bx + HW, by + HH - zb); c.lineTo(bx, by + TH - zb); c.closePath(); c.fill(); }
    }
    // mặt trên
    var r0 = hsh(x, y, 1), col = P.tops[(r0 * 4) | 0], ty = by - z;
    c.fillStyle = col; c.strokeStyle = col; c.lineWidth = lwT;
    c.beginPath(); c.moveTo(bx, ty); c.lineTo(bx + HW, ty + HH); c.lineTo(bx, ty + TH); c.lineTo(bx - HW, ty + HH); c.closePath(); c.fill(); c.stroke();
    // viền sáng ở cạnh sau khi ô sau thấp hơn; lưới rất mờ
    var hb1 = tH(m, x - 1, y), hb2 = tH(m, x, y - 1);
    c.lineWidth = 1.2;
    if (hb1 < h) { c.strokeStyle = "rgba(255,255,255,0.45)"; c.beginPath(); c.moveTo(bx - HW + 1, ty + HH); c.lineTo(bx, ty + 0.6); c.stroke(); }
    else if (!isWater(t)) { c.strokeStyle = "rgba(0,0,0,0.05)"; c.beginPath(); c.moveTo(bx - HW, ty + HH); c.lineTo(bx, ty); c.stroke(); }
    if (hb2 < h) { c.strokeStyle = "rgba(255,255,255,0.45)"; c.beginPath(); c.moveTo(bx, ty + 0.6); c.lineTo(bx + HW - 1, ty + HH); c.stroke(); }
    else if (!isWater(t)) { c.strokeStyle = "rgba(0,0,0,0.05)"; c.beginPath(); c.moveTo(bx, ty); c.lineTo(bx + HW, ty + HH); c.stroke(); }
    // trang trí
    var cx = bx, cy = ty + HH, r1 = hsh(x, y, 2), r2 = hsh(x, y, 3), r3 = hsh(x, y, 4);
    switch (t) {
      case 1: case 3: // cỏ, đồi
        c.strokeStyle = t === 1 ? "rgba(40,110,30,0.55)" : "rgba(90,110,30,0.55)"; c.lineWidth = 1;
        for (k = 0; k < 3; k++) {
          var gx = cx + (hsh(x, y, 10 + k) - 0.5) * 34, gy = cy + (hsh(x, y, 20 + k) - 0.5) * 14;
          c.beginPath(); c.moveTo(gx - 2, gy - 2.5); c.lineTo(gx, gy); c.lineTo(gx + 2, gy - 3); c.stroke();
        }
        if (t === 1 && r1 < 0.14) { var fc = r2 < 0.33 ? "#ffffff" : r2 < 0.66 ? "#ffe14d" : "#ff8fc0"; for (k = 0; k < 3; k++) { c.fillStyle = fc; c.beginPath(); c.arc(cx + (hsh(x, y, 30 + k) - 0.5) * 26, cy + (hsh(x, y, 40 + k) - 0.5) * 10, 1.5, 0, PI2); c.fill(); } }
        if (t === 3 && r1 < 0.2) { c.fillStyle = "#b9b2a0"; c.beginPath(); c.ellipse(cx + (r2 - 0.5) * 24, cy + (r3 - 0.5) * 10, 3, 1.8, 0, 0, PI2); c.fill(); }
        break;
      case 2: // rừng: cây trang trí nhỏ (bỏ qua ô có node)
        if (!nodeMask[y * m.w + x]) {
          var n = r1 < 0.5 ? 2 : 1;
          var p1x = cx + (r2 - 0.5) * 20, p1y = cy + (r3 - 0.5) * 6 - 4, p2x = cx + (hsh(x, y, 5) - 0.5) * 24, p2y = cy + 5;
          treeShape(c, p1x, p1y, 0.62 + r2 * 0.15, (r3 * 3) | 0);
          if (n === 2) treeShape(c, p2x, p2y, 0.55 + r3 * 0.12, (r2 * 3) | 0);
        } else { c.fillStyle = "rgba(30,80,30,0.35)"; c.beginPath(); c.ellipse(cx, cy, 14, 6, 0, 0, PI2); c.fill(); }
        break;
      case 4: // núi: khối đá nhọn, đỉnh tuyết
        var ph = 22 + r1 * 22, ax = cx + (r2 - 0.5) * 8, ay = cy - ph, lx = cx - HW * 0.85, rx = cx + HW * 0.85, fy = cy + HH * 0.8;
        c.fillStyle = "#737a85"; c.beginPath(); c.moveTo(lx, cy); c.lineTo(ax, ay); c.lineTo(rx, cy); c.lineTo(cx, fy); c.closePath(); c.fill();
        c.fillStyle = "#959ca6"; c.beginPath(); c.moveTo(lx, cy); c.lineTo(ax, ay); c.lineTo(cx + (ax - cx) * 0.3, fy); c.lineTo(cx, fy); c.closePath(); c.fill();
        c.fillStyle = "#5c626c"; c.beginPath(); c.moveTo(ax, ay); c.lineTo(rx, cy); c.lineTo(cx, fy); c.lineTo(cx + (ax - cx) * 0.3, fy); c.closePath(); c.fill();
        var sk = 0.36;
        c.fillStyle = "#ffffff"; c.beginPath(); c.moveTo(ax, ay);
        c.lineTo(ax + (rx - ax) * sk, ay + (cy - ay) * sk); c.lineTo(ax + (rx - ax) * sk * 0.55, ay + (cy - ay) * sk * 0.75);
        c.lineTo(ax + (cx + (ax - cx) * 0.3 - ax) * sk * 0.9, ay + (fy - ay) * sk * 0.95);
        c.lineTo(ax + (lx - ax) * sk * 0.6, ay + (cy - ay) * sk * 0.7); c.lineTo(ax + (lx - ax) * sk, ay + (cy - ay) * sk); c.closePath(); c.fill();
        c.strokeStyle = "rgba(40,40,50,0.45)"; c.lineWidth = 0.9; c.beginPath(); c.moveTo(lx, cy); c.lineTo(ax, ay); c.lineTo(rx, cy); c.stroke();
        break;
      case 5: case 6: case 7: // nước: sóng nhẹ, bọt mép bờ
        c.strokeStyle = t === 5 ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.22)"; c.lineWidth = 1.1;
        c.beginPath(); c.ellipse(cx + (r1 - 0.5) * 20, cy + (r2 - 0.5) * 8, 6, 1.8, 0, PI * 1.1, PI * 1.9); c.stroke();
        if (t === 5 && r3 < 0.4) { c.fillStyle = "rgba(200,170,120,0.55)"; c.beginPath(); c.ellipse(cx + (r3 - 0.2) * 40, cy + (r1 - 0.5) * 8, 2.6, 1.4, 0, 0, PI2); c.fill(); }
        c.strokeStyle = "rgba(255,255,255,0.6)"; c.lineWidth = 2;
        if (hb1 >= 1 || (hb1 >= 0 && !isWater(tT(m, x - 1, y)) && tT(m, x - 1, y))) { c.beginPath(); c.moveTo(bx - HW + 4, ty + HH); c.lineTo(bx, ty + 2); c.stroke(); }
        if (hb2 >= 1 || (hb2 >= 0 && !isWater(tT(m, x, y - 1)) && tT(m, x, y - 1))) { c.beginPath(); c.moveTo(bx, ty + 2); c.lineTo(bx + HW - 4, ty + HH); c.stroke(); }
        break;
      case 8: // bãi cát
        c.fillStyle = "rgba(190,150,80,0.5)";
        for (k = 0; k < 3; k++) { c.beginPath(); c.arc(cx + (hsh(x, y, 50 + k) - 0.5) * 34, cy + (hsh(x, y, 60 + k) - 0.5) * 12, 0.9, 0, PI2); c.fill(); }
        if (r1 < 0.08) { c.fillStyle = "#ffb6a0"; c.beginPath(); c.arc(cx + (r2 - 0.5) * 20, cy, 2, PI, PI2); c.fill(); }
        break;
      case 9: // sa mạc
        c.fillStyle = "rgba(170,120,50,0.45)";
        for (k = 0; k < 3; k++) { c.beginPath(); c.arc(cx + (hsh(x, y, 50 + k) - 0.5) * 34, cy + (hsh(x, y, 60 + k) - 0.5) * 12, 1, 0, PI2); c.fill(); }
        if (r1 < 0.05) { var kx = cx + (r2 - 0.5) * 18; c.fillStyle = "#4f9a45"; c.fillRect(kx - 2, cy - 12, 4, 12); c.fillRect(kx - 6, cy - 9, 3, 5); c.fillRect(kx + 3, cy - 10, 3, 4); c.fillRect(kx - 6, cy - 6, 4, 2); c.fillRect(kx + 2, cy - 7, 4, 2); }
        break;
      case 10: // tro
        c.fillStyle = "rgba(30,25,25,0.45)";
        for (k = 0; k < 4; k++) { c.beginPath(); c.arc(cx + (hsh(x, y, 50 + k) - 0.5) * 34, cy + (hsh(x, y, 60 + k) - 0.5) * 12, 1.1, 0, PI2); c.fill(); }
        if (r1 < 0.1) { c.fillStyle = "#ff9a3c"; c.beginPath(); c.arc(cx + (r2 - 0.5) * 22, cy + (r3 - 0.5) * 8, 1.2, 0, PI2); c.fill(); }
        break;
      case 11: // dung nham
        c.fillStyle = "rgba(120,30,10,0.55)";
        c.beginPath(); c.ellipse(cx + (r1 - 0.5) * 18, cy + (r2 - 0.5) * 6, 7, 3, 0, 0, PI2); c.fill();
        c.strokeStyle = "#ffe066"; c.lineWidth = 1.4;
        c.beginPath(); c.moveTo(cx - 14, cy + (r3 - 0.5) * 6); c.lineTo(cx - 3, cy - 2); c.lineTo(cx + 5, cy + 3); c.lineTo(cx + 14, cy - 1); c.stroke();
        break;
    }
  }

  // ======================================================================
  // Pool hiệu ứng
  // ======================================================================
  var NP = 900, parts = [], pHead = 0;
  for (var _p = 0; _p < NP; _p++) parts.push({ a: false, k: 0, x: 0, y: 0, vx: 0, vy: 0, g: 0, life: 0, max: 1, s: 1, gs: 0, rot: 0, vr: 0, col: "#fff", fade: true });
  var NR = 48, rings = [];
  for (_p = 0; _p < NR; _p++) rings.push({ a: false, x: 0, y: 0, r0: 0, r1: 1, life: 0, max: 1, col: "#fff", lw: 2 });
  var NN = 64, nums = [], nHead = 0;
  for (_p = 0; _p < NN; _p++) nums.push({ a: false, x: 0, y: 0, life: 0, max: 1, txt: "", col: "#fff", big: false });
  var NF = 24, flyers = [];
  for (_p = 0; _p < NF; _p++) flyers.push({ a: false, ch: "A", sx: 0, sy: 0, t: 0, dur: 0.7 });
  var KP = { puff: 0, fire: 1, spark: 2, star: 3, confetti: 4, debris: 5, plus: 6, dust: 7, dark: 8, flash: 9, sparkle: 10 };
  var KSPR = ["puff", "fire", "spark", "star", null, null, "plus", "dust", "dark", "flash", "sparkle"];
  var CONF = ["#ff5a5f", "#ffd21f", "#3fd0ff", "#7ed957", "#c77dff", "#ff9f43", "#ffffff"];

  function part(k, x, y, vx, vy, g, life, s, gs, col) {
    var p = null;
    for (var i = 0; i < NP; i++) { var q = parts[(pHead + i) % NP]; if (!q.a) { p = q; pHead = (pHead + i + 1) % NP; break; } }
    if (!p) { p = parts[pHead]; pHead = (pHead + 1) % NP; }
    p.a = true; p.k = k; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.g = g; p.life = life; p.max = life; p.s = s; p.gs = gs || 0;
    p.rot = Math.random() * PI2; p.vr = (Math.random() - 0.5) * 10; p.col = col || "#fff"; p.fade = true;
    return p;
  }
  function ring(x, y, r0, r1, life, col, lw) {
    for (var i = 0; i < NR; i++) {
      var q = rings[i]; if (q.a) continue;
      q.a = true; q.x = x; q.y = y; q.r0 = r0; q.r1 = r1; q.life = life; q.max = life; q.col = col; q.lw = lw || 2; return q;
    }
    return null;
  }
  function floatText(x, y, txt, col, big) {
    var q = nums[nHead]; nHead = (nHead + 1) % NN;
    q.a = true; q.x = x; q.y = y; q.life = 0.9; q.max = 0.9; q.txt = txt; q.col = col || "#ffffff"; q.big = !!big;
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  // tọa độ thực (ô) → px thế giới (gồm độ cao địa hình)
  var _wx = 0, _wy = 0;
  function toW(x, y) { _wx = (x - y) * HW; _wy = (x + y) * HH - hAt(x, y) * HZ; }

  R.fx = function (kind, x, y, opts) {
    opts = opts || {};
    if (typeof x !== "number" || typeof y !== "number") return;
    toW(x, y);
    var wx = _wx, wy = _wy - (opts.z || 0), i, a, sp, r = opts.r || 1;
    switch (kind) {
      case "hit":
        for (i = 0; i < 5; i++) { a = rnd(0, PI2); sp = rnd(40, 110); part(KP.spark, wx, wy - 12, Math.cos(a) * sp, Math.sin(a) * sp * 0.6 - 30, 120, rnd(0.2, 0.35), rnd(5, 8), -10); }
        ring(wx, wy - 10, 0.1, 0.35, 0.22, "#ffffff", 2);
        break;
      case "explode":
        part(KP.flash, wx, wy - 10, 0, 0, 0, 0.22, 40 * r, 120 * r);
        ring(wx, wy, 0.2, 1.1 * r + 0.3, 0.45, "#ffb040", 4);
        ring(wx, wy, 0.1, 0.8 * r + 0.2, 0.35, "#fff2a0", 2);
        for (i = 0; i < 10; i++) { a = rnd(0, PI2); sp = rnd(20, 70) * r; part(KP.fire, wx + Math.cos(a) * 6, wy - 8 + Math.sin(a) * 3, Math.cos(a) * sp, Math.sin(a) * sp * 0.5 - 20, -20, rnd(0.3, 0.55), rnd(14, 22) * Math.sqrt(r), -16); }
        for (i = 0; i < 8; i++) { a = rnd(0, PI2); sp = rnd(10, 40) * r; part(KP.dark, wx + Math.cos(a) * 8, wy - 10, Math.cos(a) * sp, Math.sin(a) * sp * 0.4 - 25, -15, rnd(0.7, 1.2), rnd(12, 18) * Math.sqrt(r), 18); }
        for (i = 0; i < 7; i++) { a = rnd(0, PI2); sp = rnd(60, 140); var d = part(KP.debris, wx, wy - 10, Math.cos(a) * sp, -rnd(80, 170), 420, rnd(0.6, 0.9), rnd(2.5, 4.5), 0, i % 2 ? "#7a5a3a" : "#8d949c"); d.fade = false; }
        break;
      case "burn":
        for (i = 0; i < 3; i++) part(KP.fire, wx + rnd(-8, 8) * r, wy - rnd(4, 16), rnd(-8, 8), rnd(-50, -30), -10, rnd(0.35, 0.6), rnd(8, 13), -10);
        if (Math.random() < 0.4) part(KP.dark, wx + rnd(-6, 6), wy - 18, rnd(-5, 5), -30, -5, 0.9, 8, 14);
        break;
      case "spark":
        for (i = 0; i < 6; i++) { a = rnd(0, PI2); sp = rnd(60, 150); part(KP.spark, wx, wy - 10, Math.cos(a) * sp, Math.sin(a) * sp * 0.6 - 40, 200, rnd(0.25, 0.45), rnd(4, 7), -6); }
        break;
      case "confetti":
        var n = opts.n || 34;
        for (i = 0; i < n; i++) { a = rnd(0, PI2); sp = rnd(60, 200); var q = part(KP.confetti, wx, wy - 24, Math.cos(a) * sp * 0.8, -rnd(140, 300), 380, rnd(1.1, 1.8), rnd(3, 5.5), 0, CONF[i % CONF.length]); q.fade = false; }
        for (i = 0; i < 6; i++) part(KP.star, wx + rnd(-30, 30), wy - rnd(20, 60), rnd(-20, 20), rnd(-60, -20), 0, rnd(0.6, 1), rnd(9, 14), -4);
        break;
      case "pickup":
        ring(wx, wy - 4, 0.1, 0.7, 0.35, "#ffe066", 3);
        for (i = 0; i < 6; i++) { a = i / 6 * PI2; part(KP.star, wx + Math.cos(a) * 6, wy - 16 + Math.sin(a) * 4, Math.cos(a) * 60, Math.sin(a) * 35 - 40, 60, 0.5, 9, -8); }
        break;
      case "build":
        for (i = 0; i < 12; i++) { a = i / 12 * PI2; sp = rnd(30, 60) * r; part(KP.dust, wx + Math.cos(a) * 18 * r, wy + Math.sin(a) * 9 * r, Math.cos(a) * sp, Math.sin(a) * sp * 0.5 - 10, -10, rnd(0.6, 0.9), rnd(12, 18), 16); }
        for (i = 0; i < 6; i++) part(KP.star, wx + rnd(-20, 20) * r, wy - rnd(10, 40), rnd(-15, 15), rnd(-80, -40), 30, rnd(0.6, 0.9), rnd(9, 13), -6);
        ring(wx, wy, 0.3 * r, 1.2 * r, 0.5, "#fff4c0", 2.5);
        break;
      case "heal":
        for (i = 0; i < 4; i++) part(KP.plus, wx + rnd(-12, 12), wy - rnd(10, 24), rnd(-6, 6), rnd(-45, -30), 0, rnd(0.7, 1), rnd(8, 12), 0);
        break;
      case "shout":
        r = opts.r || (LH.RULES && LH.RULES.shout ? LH.RULES.shout.radius : 3);
        ring(wx, wy, 0.2, r, 0.5, "#ffffff", 4); ring(wx, wy, 0.1, r * 0.7, 0.6, "#7fd8ff", 3);
        for (i = 0; i < 8; i++) { a = i / 8 * PI2; part(KP.puff, wx + Math.cos(a) * 10, wy + Math.sin(a) * 5, Math.cos(a) * 90, Math.sin(a) * 45, 0, 0.4, 10, 10); }
        break;
      case "levelup":
        ring(wx, wy, 0.2, 1.5 * r, 0.6, "#ffd34d", 4); ring(wx, wy - 20, 0.1, 1.0 * r, 0.5, "#ffffff", 2);
        for (i = 0; i < 12; i++) part(KP.star, wx + rnd(-20, 20) * r, wy - rnd(0, 20), rnd(-25, 25), rnd(-130, -60), 40, rnd(0.8, 1.2), rnd(10, 15), -5);
        for (i = 0; i < 6; i++) part(KP.sparkle, wx + rnd(-24, 24) * r, wy - rnd(10, 50), 0, -20, 0, rnd(0.5, 0.9), rnd(10, 14), 0);
        break;
      case "poof":
        for (i = 0; i < 8; i++) { a = i / 8 * PI2; part(KP.puff, wx + Math.cos(a) * 6, wy - 10 + Math.sin(a) * 4, Math.cos(a) * 45, Math.sin(a) * 25 - 15, -10, rnd(0.4, 0.6), rnd(10, 14), 14); }
        for (i = 0; i < 3; i++) part(KP.star, wx + rnd(-8, 8), wy - 14, rnd(-30, 30), rnd(-80, -50), 120, 0.6, 9, -6);
        break;
      case "smoke":
        part(KP.dark, wx + rnd(-8, 8), wy - rnd(10, 22), rnd(-6, 6), rnd(-30, -18), -4, rnd(0.9, 1.3), rnd(9, 13), 14);
        break;
      case "ember":
        part(KP.spark, wx + rnd(-10, 10), wy - 2, rnd(-10, 10), rnd(-60, -30), 20, rnd(0.6, 1), rnd(4, 6), -3);
        break;
      case "trail":
        part(opts.fire ? KP.fire : KP.puff, wx, wy, rnd(-5, 5), rnd(-5, 5), -10, 0.35, opts.s || 7, 10);
        break;
    }
  };
  // ---------- Màn nâng thành (bản 1.7): tụ sáng → nổ → thành mới mọc lên → cột sáng, pháo hoa, lãnh thổ nở ----------
  var cfx = null, CFX_LEN = 3.6, CFX_BOOM = 0.75;
  function startCoreFx(d) {
    cfx = { t: 0, x: d.x, y: d.y, size: d.size || 3, size0: d.size0 || 3, terr0: d.terr0 || 9, terr1: d.terr1 || 12, lv: d.level, boom: false, fw: 0, zoom0: R.cam.zoom };
    following = false; R.centerOn(d.x, d.y);
  }
  R.coreFxActive = function () { return !!cfx; };
  function easeBack(p) { var s = 1.9; p -= 1; return p * p * ((s + 1) * p + s) + 1; }
  function coreRise() { // hệ số co giãn khi vẽ lõi
    if (!cfx) return null;
    if (cfx.t < CFX_BOOM) { var j = Math.sin(cfx.t * 60) * cfx.t * 2.2; return { sx: 1, sy: 1, dx: j, glow: cfx.t / CFX_BOOM }; }
    var p = clamp((cfx.t - CFX_BOOM) / 0.75, 0, 1);
    return { sx: 0.8 + 0.2 * easeBack(p), sy: 0.25 + 0.75 * easeBack(p), dx: 0, glow: 1 - p };
  }
  function updateCoreFx(dt) {
    if (!cfx) return;
    var t0 = cfx.t; cfx.t += dt;
    toW(cfx.x, cfx.y); var wx = _wx, wy = _wy, i, a, sp, half = cfx.size / 2, k;
    if (cfx.t < CFX_BOOM) {
      // tụ sáng: tia sáng bay vào thành, rung nhẹ
      if (Math.random() < 0.9) { a = rnd(0, PI2); var r0 = rnd(90, 150); part(KP.sparkle, wx + Math.cos(a) * r0, wy - 30 + Math.sin(a) * r0 * 0.5, -Math.cos(a) * r0 * 1.4, -Math.sin(a) * r0 * 0.7, 0, 0.6, rnd(10, 15), -6); }
      R.shake(1.5 + cfx.t * 3, 0.1);
      R.cam.zoom += (cfx.zoom0 * 1.12 - R.cam.zoom) * Math.min(1, dt * 3);
    } else if (!cfx.boom) {
      cfx.boom = true; cfx.flash = 1;
      R.shake(10, 0.8);
      ring(wx, wy, 0.3, half + 1.5, 0.7, "#ffffff", 6); ring(wx, wy, 0.2, half + 3.5, 1.0, "#ffd34d", 5); ring(wx, wy, 0.1, half + 6, 1.3, "#ff9f43", 4);
      // bụi tung quanh chân tường mới
      for (k = 0; k < 40; k++) {
        var e = (k / 40) * 4, side = Math.floor(e), f = e - side, uu = side === 0 ? -half + f * 2 * half : side === 1 ? half : side === 2 ? half - f * 2 * half : -half;
        var vv = side === 0 ? -half : side === 1 ? -half + f * 2 * half : side === 2 ? half : half - f * 2 * half;
        toW(cfx.x + uu, cfx.y + vv); a = Math.atan2(_wy - wy, _wx - wx);
        part(KP.dust, _wx, _wy, Math.cos(a) * rnd(40, 90), Math.sin(a) * rnd(20, 45) - 20, -12, rnd(0.8, 1.3), rnd(16, 26), 22);
      }
      for (k = 0; k < 16; k++) { a = rnd(0, PI2); sp = rnd(80, 200); var db = part(KP.debris, wx, wy - 20, Math.cos(a) * sp, -rnd(150, 300), 420, rnd(0.8, 1.2), rnd(3, 5), 0, k % 2 ? "#aab0b8" : "#ffd34d"); db.fade = false; }
      for (k = 0; k < 24; k++) part(KP.star, wx + rnd(-60, 60), wy - rnd(10, 80), rnd(-40, 40), rnd(-200, -90), 60, rnd(1, 1.6), rnd(12, 18), -4);
    }
    // pháo hoa nhiều đợt trên trời
    var FW = [1.0, 1.3, 1.6, 1.9, 2.25, 2.6];
    while (cfx.fw < FW.length && cfx.t >= FW[cfx.fw]) {
      var fx = wx + rnd(-150, 150), fy = wy - rnd(70, 135), col = CONF[cfx.fw % CONF.length];
      part(KP.flash, fx, fy, 0, 0, 0, 0.3, 50, 160);
      ring(fx, fy, 0.1, 1.6, 0.5, col, 4);
      for (i = 0; i < 30; i++) { a = i / 30 * PI2; sp = rnd(110, 180); var q = part(KP.confetti, fx, fy, Math.cos(a) * sp, Math.sin(a) * sp, 120, rnd(1.0, 1.5), rnd(6, 9), 0, i % 3 ? col : "#ffffff"); q.fade = true; }
      for (i = 0; i < 12; i++) { a = i / 12 * PI2; part(KP.sparkle, fx, fy, Math.cos(a) * 120, Math.sin(a) * 120, 60, rnd(0.8, 1.1), rnd(18, 24), -8); }
      for (i = 0; i < 6; i++) { a = rnd(0, PI2); part(KP.star, fx, fy, Math.cos(a) * 60, Math.sin(a) * 60, 40, 1.0, 20, -6); }
      cfx.fw++;
    }
    if (cfx.flash > 0) cfx.flash = Math.max(0, cfx.flash - dt * 1.8);
    if (cfx.t > CFX_BOOM) R.cam.zoom += (cfx.zoom0 - R.cam.zoom) * Math.min(1, dt * 2);
    if (cfx.t >= CFX_LEN) { R.cam.zoom = cfx.zoom0; cfx = null; following = true; }
  }
  function drawCoreFx() { // vẽ trong toạ độ thế giới: cột sáng, vòng lãnh thổ nở
    if (!cfx || cfx.t < CFX_BOOM) return;
    toW(cfx.x, cfx.y); var wx = _wx, wy = _wy, u = cfx.t - CFX_BOOM, al = Math.max(0, 1 - u / 2.4);
    if (al > 0) {
      var bw = 24 + cfx.size * 14, g = ctx.createLinearGradient(0, wy - 520, 0, wy);
      g.addColorStop(0, "rgba(255,240,170,0)"); g.addColorStop(0.6, "rgba(255,226,120," + (0.55 * al).toFixed(3) + ")"); g.addColorStop(1, "rgba(255,255,230," + (0.85 * al).toFixed(3) + ")");
      ctx.fillStyle = g; ctx.fillRect(wx - bw / 2, wy - 520, bw, 520);
      ctx.fillStyle = "rgba(255,255,255," + (0.6 * al).toFixed(3) + ")"; ctx.fillRect(wx - bw / 6, wy - 520, bw / 3, 520);
    }
    var p = clamp(u / 1.3, 0, 1), rr = cfx.terr0 + (cfx.terr1 - cfx.terr0) * (1 - (1 - p) * (1 - p)), la = u < 2.3 ? 1 : Math.max(0, 1 - (u - 2.3) / 0.6);
    if (la > 0) {
      ctx.save(); ctx.globalAlpha = la; if (ctx.setLineDash) ctx.setLineDash([14, 10]); ctx.lineDashOffset = -time * 40;
      ctx.lineWidth = 5; ctx.strokeStyle = "#ffd34d"; ctx.beginPath(); ctx.ellipse(wx, wy, rr * 45.25, rr * 22.63, 0, 0, PI2); ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = "#ffffff"; ctx.stroke(); ctx.restore();
    }
  }
  function drawCoreFlash() { // màn hình lóe trắng lúc nổ
    if (!cfx || !(cfx.flash > 0)) return;
    setScreen(); ctx.globalAlpha = Math.min(0.85, cfx.flash); ctx.fillStyle = "#fffbe6"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }
  R.shake = function (px, t) { if (px >= shakeAmp * (shakeT / (shakeDur || 1))) { shakeAmp = px; shakeT = t; shakeDur = t; } };

  // ======================================================================
  // Bus
  // ======================================================================
  function bldCenter(type, x, y) { var s = type === "core" ? ((LH.state && LH.state.core && LH.state.core.size) || 3) : (LH.BUILDINGS[type] ? LH.BUILDINGS[type].size : 1); _bcx = x + s / 2; _bcy = y + s / 2; return s; }
  var _bcx = 0, _bcy = 0;
  function findEnemy(id) { var S = LH.state, a = S && S.enemies; if (!a) return null; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function findBuilding(id) { var S = LH.state, a = S && S.buildings; if (!a) return null; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function tc(v) { return v % 1 === 0 ? v + 0.5 : v; } // tọa độ ô nguyên → tâm ô
  if (LH.bus) {
    LH.bus.on("hit", function (d) {
      if (!d) return;
      var e = d.id != null ? findEnemy(d.id) : null, x = d.x, y = d.y;
      if (e) { e.hitFlash = 0.15; if (typeof x !== "number") { x = e.x; y = e.y; } }
      if (typeof x !== "number") return;
      R.fx("hit", x, y, { z: e && e.fly ? 34 : 0 });
      if (d.dmg && R.cam.zoom >= 0.55) { toW(x, y); floatText(_wx + rnd(-6, 6), _wy - (e && e.fly ? 64 : 30), "" + Math.round(d.dmg), d.dmg >= 40 ? "#ffd21f" : "#ffffff", d.dmg >= 40); }
    });
    LH.bus.on("explode", function (d) { if (!d) return; R.fx("explode", d.x, d.y, { r: d.r || 1 }); R.shake(3 + Math.min(4, (d.r || 1) * 1.5), 0.22); });
    LH.bus.on("build", function (d) { if (!d) return; var s = bldCenter(d.type, d.x, d.y); R.fx("build", _bcx, _bcy, { r: Math.max(0.8, s * 0.6) }); });
    LH.bus.on("destroyed", function (d) { if (!d) return; var s = bldCenter(d.type, d.x, d.y); R.fx("explode", _bcx, _bcy, { r: 1 + s * 0.4 }); R.shake(6, 0.35); });
    LH.bus.on("letter", function (d) {
      if (!d || typeof d.x !== "number") return;
      var x = tc(d.x), y = tc(d.y); R.fx("pickup", x, y);
      if (!ctx) return;
      toW(x, y); var sx = (_wx - R.cam.x) * R.cam.zoom + W / 2, sy = (_wy - 24 - R.cam.y) * R.cam.zoom + H / 2;
      for (var i = 0; i < NF; i++) { var f = flyers[i]; if (!f.a) { f.a = true; f.ch = d.ch || "?"; f.sx = sx; f.sy = sy; f.t = 0; f.dur = 0.75; break; } }
    });
    LH.bus.on("spell", function () {
      var h = LH.state && LH.state.hero; if (!h) return;
      R.fx("confetti", h.x, h.y, { n: 46 }); R.fx("levelup", h.x, h.y, { r: 0.8 });
    });
    LH.bus.on("coreHit", function () { R.shake(3, 0.2); });
    LH.bus.on("shout", function (d) { var h = LH.state && LH.state.hero; var x = d && typeof d.x === "number" ? d.x : h && h.x, y = d && typeof d.y === "number" ? d.y : h && h.y; R.fx("shout", x, y); R.shake(2, 0.15); });
    LH.bus.on("coreUp", function (d) { if (d) startCoreFx(d); });
    LH.bus.on("upgrade", function (d) { if (d && d.core) return; var b = d && findBuilding(d.id); if (!b) return; var s = bldCenter(b.type, b.x, b.y); R.fx("levelup", _bcx, _bcy, { r: Math.max(0.8, s * 0.6) }); });
    LH.bus.on("enemyDie", function (d) { if (d && typeof d.x === "number") R.fx("poof", d.x, d.y); });
    LH.bus.on("harvest", function (d) {
      if (!d || typeof d.x !== "number") return; var x = tc(d.x), y = tc(d.y);
      R.fx("pickup", x, y); toW(x, y);
      var rc = LH.RES && LH.RES[d.res] ? LH.RES[d.res].color : "#ffffff";
      floatText(_wx, _wy - 36, "+" + (d.n || 1), rc, true);
    });
    LH.bus.on("chest", function (d) { if (d && typeof d.x === "number") R.fx("confetti", tc(d.x), tc(d.y), { n: 24 }); });
    LH.bus.on("repair", function (d) { var b = d && findBuilding(d.id); if (!b) return; bldCenter(b.type, b.x, b.y); R.fx("heal", _bcx, _bcy); });
    LH.bus.on("terrainChanged", function (d) {
      if (!curMap) return;
      if (!d || typeof d.x !== "number") { for (var i = 0; i < chunks.length; i++) { chunks[i].hiOk = chunks[i].loOk = false; chunks[i].spots = null; } mmDirty = true; return; }
      var x = d.x | 0, y = d.y | 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0) continue;
        invalidateChunk(Math.floor(xx / CHN), Math.floor(yy / CHN));
      }
      mmDirty = true; terrEdges = null;
    });
  }

  // ======================================================================
  // Camera & API tọa độ
  // ======================================================================
  R.init = function (cv) {
    canvas = cv; ctx = cv.getContext("2d");
    R.resize();
    if (!R._rs) { R._rs = true; window.addEventListener("resize", function () { R.resize(); }); }
  };
  R.resize = function () {
    if (!canvas) return;
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = canvas.clientWidth || window.innerWidth; H = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr));
  };
  function clampCam() {
    var c = R.cam;
    c.zoom = clamp(c.zoom, ZMIN, ZMAX);
    c.x = clamp(c.x, camB.x0, camB.x1); c.y = clamp(c.y, camB.y0, camB.y1);
  }
  R.centerOn = function (x, y) { var c = R.cam; c.x = (x - y) * HW; c.y = (x + y) * HH - hAt(x, y) * HZ; clampCam(); };
  R.follow = function (on) { following = !!on; };
  // UI che mép phải (bảng từ vựng): camera đặt anh hùng giữa phần còn thấy, mũi tên mép tránh vùng che
  R.insetR = 0;
  // bản 1.5: UI che mép trên (thanh chữ ghim) và mép dưới (khung hướng dẫn); R.placeZone: đang chọn chỗ xây thì vẽ vòng lãnh thổ
  R.insetT = 0; R.insetB = 0; R.placeZone = false; R.lookAhead = true;
  R.isFollowing = function () { return following; };
  R.pan = function (dx, dy) { var c = R.cam; c.x -= dx / c.zoom; c.y -= dy / c.zoom; following = false; clampCam(); };
  R.zoomAt = function (f, sx, sy) {
    var c = R.cam, z0 = c.zoom, z1 = clamp(z0 * f, ZMIN, ZMAX);
    if (z1 === z0) return;
    if (following || typeof sx !== "number") { c.zoom = z1; clampCam(); return; }
    var wx = (sx - W / 2) / z0 + c.x, wy = (sy - H / 2) / z0 + c.y;
    c.zoom = z1; c.x = wx - (sx - W / 2) / z1; c.y = wy - (sy - H / 2) / z1; clampCam();
  };
  R.tileToScreen = function (x, y) { toW(x, y); var c = R.cam; return { x: (_wx - c.x) * c.zoom + W / 2, y: (_wy - c.y) * c.zoom + H / 2 }; };
  R.worldToScreen = function (wx, wy) { var c = R.cam; return { x: (wx - c.x) * c.zoom + W / 2, y: (wy - c.y) * c.zoom + H / 2 }; };
  function s2w(sx, sy) { var c = R.cam; _wx = (sx - W / 2) / c.zoom + c.x; _wy = (sy - H / 2) / c.zoom + c.y; }
  R.screenToTile = function (sx, sy, h) { // ô thực trên mặt phẳng độ cao h (mặc định 1 = đồng cỏ)
    s2w(sx, sy); var wy = _wy + (h == null ? 1 : h) * HZ, a = _wx / HW, b = wy / HH;
    return { x: (a + b) / 2, y: (b - a) / 2 };
  };
  R.tileAtScreen = function (sx, sy) { // ô có mặt trên chứa điểm chạm (xét độ cao), ưu tiên ô vẽ sau (gần mắt)
    var m = curMap || (LH.state && LH.state.map); if (!m) return null;
    s2w(sx, sy);
    var best = -1, bx = 0, by = 0, h;
    for (h = 0; h <= MAXH; h++) {
      var wy = _wy + h * HZ, a = _wx / HW, b = wy / HH, fx = (a + b) / 2, fy = (b - a) / 2, xi = Math.floor(fx), yi = Math.floor(fy);
      if (xi < 0 || yi < 0 || xi >= m.w || yi >= m.h) continue;
      var t = m.terrain[yi * m.w + xi]; if (!t || TI[t].h !== h) continue;
      if (xi + yi > best) { best = xi + yi; bx = xi; by = yi; }
    }
    if (best >= 0) return { x: bx, y: by };
    var p = R.screenToTile(sx, sy, 1), px = Math.floor(p.x), py = Math.floor(p.y);
    if (px < 0 || py < 0 || px >= m.w || py >= m.h || !m.terrain[py * m.w + px]) return null;
    return { x: px, y: py };
  };

  function updateCamera(dt, S) {
    var c = R.cam, h = S.hero;
    if (following && h && typeof h.x === "number") {
      var hx = (h.x - h.y) * HW, hy = (h.x + h.y) * HH - hAt(h.x, h.y) * HZ, ox = 0, oy = 0;
      // bản 1.5: nhìn trước về phía đích hướng dẫn (tối đa ~1/3 phần màn còn thấy) để đích không nằm sau khung
      var gt = S.guide && S.guide.target;
      if (gt && R.lookAhead) {
        var gx = (gt.x - gt.y) * HW, gy = (gt.x + gt.y) * HH - hAt(Math.floor(gt.x), Math.floor(gt.y)) * HZ;
        var mx = 0.34 * (W - R.insetR) / c.zoom, my = 0.32 * Math.max(60, H - R.insetT - R.insetB) / c.zoom;
        ox = clamp((gx - hx) * 0.7, -mx, mx); oy = clamp((gy - hy) * 0.7, -my, my);
      }
      var tx = hx + ox + (R.insetR / 2) / c.zoom, ty = hy + oy + ((R.insetB - R.insetT) / 2) / c.zoom, k = Math.min(1, dt * 5);
      c.x += (tx - c.x) * k; c.y += (ty - c.y) * k;
    }
    clampCam();
    if (shakeT > 0) {
      shakeT -= dt; var a = shakeAmp * Math.max(0, shakeT / (shakeDur || 1));
      shX = (Math.random() * 2 - 1) * a; shY = (Math.random() * 2 - 1) * a;
    } else { shX = shY = 0; shakeAmp = 0; }
    bk = c.zoom * dpr;
    be = (W / 2 + shX) * dpr - c.x * bk; bf = (H / 2 + shY) * dpr - c.y * bk;
    var hw = W / 2 / c.zoom, hh = H / 2 / c.zoom;
    vx0 = c.x - hw; vx1 = c.x + hw; vy0 = c.y - hh; vy1 = c.y + hh;
  }
  function setWorld() { ctx.setTransform(bk, 0, 0, bk, be, bf); }
  function setScreen() { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  function inView(x, y, m) { return x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m * 1.6; }

  // ======================================================================
  // Vẽ sprite tại px thế giới
  // ======================================================================
  function ds(s, x, y) { ctx.drawImage(s.cv, s.sx, s.sy, s.sw, s.sh, x - s.ax, y - s.ay, s.w, s.h); }
  function dsK(s, x, y, k) { ctx.drawImage(s.cv, s.sx, s.sy, s.sw, s.sh, x - s.ax * k, y - s.ay * k, s.w * k, s.h * k); }
  function dsFlip(s, x, y) {
    ctx.setTransform(-bk, 0, 0, bk, be + 2 * bk * x, bf);
    ctx.drawImage(s.cv, s.sx, s.sy, s.sw, s.sh, x - s.ax, y - s.ay, s.w, s.h);
    ctx.setTransform(bk, 0, 0, bk, be, bf);
  }
  function dsRot(s, x, y, ang, k) {
    var cs = Math.cos(ang) * bk * k, sn = Math.sin(ang) * bk * k;
    ctx.setTransform(cs, sn, -sn, cs, be + bk * x, bf + bk * y);
    ctx.drawImage(s.cv, s.sx, s.sy, s.sw, s.sh, -s.ax, -s.ay, s.w, s.h);
    ctx.setTransform(bk, 0, 0, bk, be, bf);
  }

  // ======================================================================
  // Lớp 1: chunk nền + hiệu ứng nước/dung nham
  // ======================================================================
  function drawChunks() {
    var useLo = R.cam.zoom * dpr <= 0.65, budget = curFirst ? 99 : 2, i, ch, nDrawn = 0;
    curFirst = false;
    var needed = 0;
    for (i = 0; i < chunks.length; i++) {
      ch = chunks[i];
      if (ch.wx0 > vx1 || ch.wx0 + CW < vx0 || ch.wy0 > vy1 || ch.wy0 + CHT < vy0) continue;
      ch.used = frame; needed++;
      if (!ch.spots) computeSpots(ch);
      var cv = null, sc = 1;
      if (!useLo) {
        if (!ch.hiOk && budget > 0) { ensureCap(true); buildChunk(ch, true); budget--; }
        if (ch.hiOk) cv = ch.hi;
        else if (ch.loOk) { cv = ch.lo; sc = 0.5; }
      } else {
        if (!ch.loOk && budget > 0) { ensureCap(false); buildChunk(ch, false); budget -= 0.7; }
        if (ch.loOk) { cv = ch.lo; sc = 0.5; } else if (ch.hiOk) cv = ch.hi;
      }
      if (cv) { ctx.drawImage(cv, 0, 0, cv.width, cv.height, ch.wx0, ch.wy0, CW, CHT); nDrawn++; }
    }
    R.stats.chunks = nDrawn; R.stats.hi = cntHi; R.stats.lo = cntLo;
  }
  function ensureCap(hi) {
    var cnt = hi ? cntHi : cntLo, cap = hi ? HI_CAP : LO_CAP;
    if (cnt < cap) return;
    var old = null;
    for (var i = 0; i < chunks.length; i++) {
      var ch = chunks[i], has = hi ? ch.hi : ch.lo;
      if (!has || ch.used === frame) continue;
      if (!old || ch.used < old.used) old = ch;
    }
    if (!old) return;
    if (hi) { poolHi.push(old.hi); old.hi = null; old.hiOk = false; cntHi--; }
    else { poolLo.push(old.lo); old.lo = null; old.loOk = false; cntLo--; }
  }
  var emberT = 0;
  function drawAnimTerrain(dt) {
    var z = R.cam.zoom, i, j, ch, sp, a;
    var spk = spMisc("sparkle"), rip = spMisc("ripple"), lg = spMisc("lavaGlow");
    emberT -= dt;
    var doEmber = emberT <= 0; if (doEmber) emberT = 0.18;
    for (i = 0; i < chunks.length; i++) {
      ch = chunks[i]; if (ch.used !== frame || !ch.spots) continue;
      if (z >= 0.55) {
        sp = ch.spots;
        for (j = 0; j < sp.length; j += 4) {
          var x = sp[j], y = sp[j + 1]; if (x < vx0 - 20 || x > vx1 + 20 || y < vy0 - 20 || y > vy1 + 20) continue;
          if (sp[j + 3]) { a = Math.sin(time * 1.9 + sp[j + 2]); if (a > 0.35) { ctx.globalAlpha = (a - 0.35) * 1.4; ds(spk, x, y); } }
          else { a = 0.5 + 0.5 * Math.sin(time * 0.8 + sp[j + 2]); ctx.globalAlpha = 0.18 + a * 0.4; ds(rip, x + Math.sin(time * 0.5 + sp[j + 2]) * 5, y); }
        }
      }
      sp = ch.lava;
      for (j = 0; j < sp.length; j += 3) {
        var lx = sp[j], ly = sp[j + 1]; if (lx < vx0 - 40 || lx > vx1 + 40 || ly < vy0 - 30 || ly > vy1 + 30) continue;
        ctx.globalAlpha = 0.35 + 0.3 * Math.sin(time * 2.6 + sp[j + 2]); ds(lg, lx, ly);
        if (doEmber && Math.random() < 0.08) { var tx = (lx / HW + (ly + HZ) / HH) / 2, ty = ((ly + HZ) / HH - lx / HW) / 2; R.fx("ember", tx, ty); }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- vùng xây / bóng đặt công trình ----------
  var terrEdges = null, terrKey = "";
  function territoryEdges(S) {
    var m = curMap, b = m.base, cl = LH.CORE_LEVELS[S.coreLevel || 0] || LH.CORE_LEVELS[0], r = cl.territory;
    var key = b.x + "," + b.y + "," + r;
    if (terrEdges && terrKey === key) return terrEdges;
    terrKey = key;
    var cx = b.x + 1.5, cy = b.y + 1.5, out = [], x, y;
    function inside(x, y) { if (x < 0 || y < 0 || x >= m.w || y >= m.h || !m.terrain[y * m.w + x]) return false; var dx = x + 0.5 - cx, dy = y + 0.5 - cy; return dx * dx + dy * dy <= r * r; }
    for (y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      if (!inside(x, y)) continue;
      var z = TI[m.terrain[y * m.w + x]].h * HZ, bx = (x - y) * HW, by = (x + y) * HH - z;
      if (!inside(x - 1, y)) out.push(bx, by, bx - HW, by + HH);
      if (!inside(x, y - 1)) out.push(bx, by, bx + HW, by + HH);
      if (!inside(x + 1, y)) out.push(bx + HW, by + HH, bx, by + TH);
      if (!inside(x, y + 1)) out.push(bx - HW, by + HH, bx, by + TH);
    }
    terrEdges = out; return out;
  }
  function diamondPath(x, y) {
    var m = curMap, z = TI[tT(m, x, y)].h * HZ, bx = (x - y) * HW, by = (x + y) * HH - z;
    ctx.moveTo(bx, by); ctx.lineTo(bx + HW, by + HH); ctx.lineTo(bx, by + TH); ctx.lineTo(bx - HW, by + HH); ctx.closePath();
  }
  function drawGhostZone(S) {
    var g = R.ghost; if (!curMap.base) return;
    var e = territoryEdges(S), i;
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.85)";
    if (ctx.setLineDash) ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -time * 20;
    ctx.beginPath();
    for (i = 0; i < e.length; i += 4) { ctx.moveTo(e[i], e[i + 1]); ctx.lineTo(e[i + 2], e[i + 3]); }
    ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash(EMPTY);
    ctx.lineWidth = 6; ctx.strokeStyle = "rgba(255,220,80,0.25)"; ctx.stroke();
    if (!g) return;
    var def = LH.BUILDINGS[g.type], s = g.type === "core" ? 3 : def ? def.size : 1;
    ctx.beginPath();
    for (var yy = 0; yy < s; yy++) for (var xx = 0; xx < s; xx++) diamondPath(g.x + xx, g.y + yy);
    ctx.fillStyle = g.ok ? "rgba(80,230,120,0.45)" : "rgba(255,70,70,0.45)"; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = g.ok ? "#c8ffd8" : "#ffd0d0"; ctx.stroke();
  }
  function drawGhost(S) {
    var g = R.ghost; if (!g) return;
    var def = LH.BUILDINGS[g.type], s = g.type === "core" ? 3 : def ? def.size : 1;
    var base = g.type === "core" ? spCore(Math.min(3, (S.coreLevel || 0) + 1)) : spBuilding(g.type, 1);
    var key = g.type === "core" ? "core" : g.type;
    var sp = g.ok ? spTint(SP.bg, base, key, "#4cff88", 0.45) : spTint(SP.br, base, key, "#ff4040", 0.5);
    var mh = 0; for (var yy = 0; yy < s; yy++) for (var xx = 0; xx < s; xx++) { var hh = TI[tT(curMap, g.x + xx, g.y + yy)].h; if (hh > mh) mh = hh; }
    var cx = g.x + s / 2, cy = g.y + s / 2, wx = (cx - cy) * HW, wy = (cx + cy) * HH - mh * HZ;
    ctx.globalAlpha = 0.72 + 0.12 * Math.sin(time * 6); ds(sp, wx, wy); ctx.globalAlpha = 1;
  }

  // ======================================================================
  // Thu thập thực thể (pool đối tượng vẽ)
  // ======================================================================
  var items = [], nItems = 0, fitems = [], nF = 0;
  function itm(list, n) { var o = list[n]; if (!o) { o = list[n] = { k: 0, o: null, d: 0, x: 0, y: 0, top: 0, ss: 0 }; } return o; }
  function addI(k, o, d, x, y, ss) { var it = itm(items, nItems++); it.k = k; it.o = o; it.d = d; it.x = x; it.y = y; it.ss = ss; it.top = 0; return it; }
  function addF(k, o, d, x, y, ss) { var it = itm(fitems, nF++); it.k = k; it.o = o; it.d = d; it.x = x; it.y = y; it.ss = ss; it.top = 0; return it; }
  function byDepth(a, b) { return a.d - b.d; }
  var sortBuf = [];
  function sortList(list, n) {
    // sắp chèn trên mảng tạm (n nhỏ–vừa), không cấp phát mới
    sortBuf.length = n;
    for (var i = 0; i < n; i++) sortBuf[i] = list[i];
    sortBuf.sort(byDepth);
    return sortBuf;
  }

  var pinSet = {}, pinWord = null;
  function updatePin(S) {
    if (S.pinned === pinWord) return;
    pinWord = S.pinned; pinSet = {};
    if (pinWord) for (var i = 0; i < pinWord.length; i++) pinSet[pinWord.charAt(i)] = true;
  }

  var fxT = 0;
  function gather(S, dt) {
    var m = curMap, i, o, x, y, h, wx, wy;
    nItems = 0; nF = 0;
    fxT -= dt; var doFx = fxT <= 0; if (doFx) fxT = 0.14;
    var nodes = m.nodes || EMPTY;
    for (i = 0; i < nodes.length; i++) {
      o = nodes[i]; x = o.x + 0.5; y = o.y + 0.5; h = hAt(x, y); wx = (x - y) * HW; wy = (x + y) * HH - h * HZ;
      if (!inView(wx, wy, 80)) continue;
      addI(1, o, x + y, wx, wy, o.ready === false ? 0 : o.kind === "tree" ? 0.8 : o.kind === "fish" || o.kind === "oilw" ? 0 : 0.7);
    }
    var lets = m.letters || EMPTY;
    for (i = 0; i < lets.length; i++) {
      o = lets[i]; if (o.taken) continue; x = tc(o.x); y = tc(o.y); h = hAt(x, y); wx = (x - y) * HW; wy = (x + y) * HH - h * HZ;
      if (!inView(wx, wy, 60)) continue;
      addI(2, o, x + y, wx, wy, 0);
    }
    var chs = m.chests || EMPTY;
    for (i = 0; i < chs.length; i++) {
      o = chs[i]; x = o.x + 0.5; y = o.y + 0.5; h = hAt(x, y); wx = (x - y) * HW; wy = (x + y) * HH - h * HZ;
      if (inView(wx, wy, 50)) addI(3, o, x + y, wx, wy, 0.6);
    }
    var npcs = m.npcs || EMPTY;
    for (i = 0; i < npcs.length; i++) {
      o = npcs[i]; x = tc(o.x); y = tc(o.y); h = hAt(x, y); wx = (x - y) * HW; wy = (x + y) * HH - h * HZ;
      if (inView(wx, wy, 60)) addI(4, o, x + y, wx, wy, 0.55);
    }
    var gates = m.gates || EMPTY;
    for (i = 0; i < gates.length; i++) {
      o = gates[i]; x = tc(o.x); y = tc(o.y); h = hAt(x, y); wx = (x - y) * HW; wy = (x + y) * HH - h * HZ;
      if (inView(wx, wy, 90)) addI(9, o, x + y, wx, wy, 1.2);
    }
    var bs = S.buildings || EMPTY;
    for (i = 0; i < bs.length; i++) {
      o = bs[i]; bById[o.id] = o; o._rf = frame;
      if (o.type === "moat" || o.type === "trap") continue;
      var s = o.size || (o.type === "core" ? 3 : LH.BUILDINGS[o.type] ? LH.BUILDINGS[o.type].size : 1);
      x = o.x + s / 2; y = o.y + s / 2;
      var mh = 0; for (var yy = 0; yy < s; yy++) for (var xx = 0; xx < s; xx++) { var th = TI[tT(m, o.x + xx, o.y + yy)].h; if (th > mh) mh = th; }
      wx = (x - y) * HW; wy = (x + y) * HH - mh * HZ;
      if (!inView(wx, wy, 60 + s * 50)) continue;
      addI(5, o, x + y, wx, wy, 0);
      if (doFx) {
        if (o.burning > 0) R.fx("burn", x + rnd(-0.3, 0.3) * s, y + rnd(-0.3, 0.3) * s, { r: s * 0.6 });
        else if (o.maxHp > 0 && o.hp / o.maxHp < 0.4 && Math.random() < 0.45) R.fx("smoke", x, y);
        if (S.repair && S.repair.id === o.id && Math.random() < 0.6) R.fx("spark", x, y, { z: 10 });
      }
    }
    var es = S.enemies || EMPTY;
    for (i = 0; i < es.length; i++) {
      o = es[i]; if (o.state === "dead") continue;
      x = o.x; y = o.y; h = hAt(x, y); wx = (x - y) * HW; wy = (x + y) * HH - h * HZ;
      if (o.hitFlash > 0) { o.hitFlash -= dt; if (o.hitFlash < 0) o.hitFlash = 0; }
      if (o._rlx === undefined) { o._rlx = wx; o._rfc = 1; }
      var dxs = wx - o._rlx; if (dxs > 0.2) o._rfc = 1; else if (dxs < -0.2) o._rfc = -1; o._rlx = wx;
      if (!inView(wx, wy, 120)) continue;
      var def = LH.ENEMIES[o.type], big = def && def.boss ? 2.4 : o.type === "airship" ? 2.2 : o.type === "siegetower" || o.type === "tank" || o.type === "ram" || o.type === "slinger" ? 1.4 : 0.75;
      if (o.fly) addF(6, o, x + y, wx, wy, big * 0.8);
      else addI(6, o, x + y, wx, wy, o.state === "tunnel" ? 0 : big);
      if (doFx && o.burnT > 0 && Math.random() < 0.7) R.fx("burn", x, y, { r: 0.4, z: o.fly ? 34 : 0 });
    }
    var al = S.allies || EMPTY;
    for (i = 0; i < al.length; i++) {
      o = al[i]; if (o.hp <= 0) continue; x = o.x; y = o.y; h = hAt(x, y); wx = (x - y) * HW; wy = (x + y) * HH - h * HZ;
      if (o._rlx === undefined) { o._rlx = wx; o._rfc = 1; }
      dxs = wx - o._rlx; if (dxs > 0.2) o._rfc = 1; else if (dxs < -0.2) o._rfc = -1; o._rlx = wx;
      if (inView(wx, wy, 60)) addI(7, o, x + y, wx, wy, 0.6);
    }
    var hero = S.hero;
    if (hero && typeof hero.x === "number") {
      x = hero.x; y = hero.y; h = hAt(x, y); wx = (x - y) * HW; wy = (x + y) * HH - h * HZ;
      addI(8, hero, x + y + 0.01, wx, wy, 0.75);
    }
    R.stats.ents = nItems + nF;
  }

  function drawShadows() {
    var sd = spMisc("shadow"), i, it;
    for (i = 0; i < nItems; i++) { it = items[i]; if (it.ss > 0) dsK(sd, it.x, it.y + 1, it.ss); }
    ctx.globalAlpha = 0.6;
    for (i = 0; i < nF; i++) { it = fitems[i]; dsK(sd, it.x, it.y + 1, it.ss); }
    ctx.globalAlpha = 1;
    // vòng sáng dưới chữ, vòng vàng dưới anh hùng
    var ra = spMisc("ringA"), rp = spMisc("ringP"), rh = spMisc("ringHero");
    for (i = 0; i < nItems; i++) {
      it = items[i];
      if (it.k === 2) { var pk = 0.85 + 0.15 * Math.sin(time * 4 + it.o.id); ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 4 + it.o.id); dsK(pinSet[it.o.ch] ? rp : ra, it.x, it.y, pk); }
      else if (it.k === 8) { ctx.globalAlpha = 0.85; dsK(rh, it.x, it.y, 1 + 0.06 * Math.sin(time * 5)); }
    }
    ctx.globalAlpha = 1;
  }

  function drawItem(it, S) {
    var o = it.o, s, t;
    switch (it.k) {
      case 1:
        s = spNode(o.kind, o.ready !== false, o.id | 0);
        if (o.ready === false && o.kind !== "tree") ctx.globalAlpha = 0.85;
        ds(s, it.x, it.y); ctx.globalAlpha = 1; it.top = it.y - 40;
        break;
      case 2:
        s = spLetter(o.ch);
        var bob = -4 - Math.abs(Math.sin(time * 3 + o.id * 0.7)) * 6;
        ds(s, it.x, it.y + bob); it.top = it.y - 50;
        break;
      case 3: ds(spChest(o.opened), it.x, it.y); break;
      case 4:
        ds(spNpc(Math.abs(o.id | 0) % 4), it.x, it.y);
        if (o.state === "new" || o.state === "active") ds(spBadge(o.state === "active"), it.x, it.y - 44 - Math.abs(Math.sin(time * 3.5)) * 4);
        break;
      case 5:
        if (o.type === "core") s = spCore(clamp(S.coreLevel || 0, 0, 3));
        else s = spBuilding(o.type, clamp(o.level || 1, 1, 3));
        var cr = o.type === "core" ? coreRise() : null;
        if (cr) { // thành mới mọc lên (bản 1.7)
          ctx.setTransform(bk * cr.sx, 0, 0, bk * cr.sy, be + bk * (it.x + cr.dx) * (1 - cr.sx) + bk * cr.dx * cr.sx, bf + bk * it.y * (1 - cr.sy));
          ds(s, it.x, it.y);
          if (cr.glow > 0) { ctx.globalAlpha = Math.min(1, cr.glow * 0.9); ds(spTint(SP.bw, s, "core" + (S.coreLevel || 0), "#ffffff", 0.8), it.x, it.y); ctx.globalAlpha = 1; }
          ctx.setTransform(bk, 0, 0, bk, be, bf);
        } else ds(s, it.x, it.y);
        it.top = it.y - s.ay + 14;
        if (o.flash > 0) {
          var key = o.type === "core" ? "core" + (S.coreLevel || 0) : o.type + (o.level || 1);
          ctx.globalAlpha = Math.min(1, o.flash * 6); ds(spTint(SP.bw, s, key, "#ffffff", 0.8), it.x, it.y); ctx.globalAlpha = 1;
        }
        break;
      case 6: drawEnemy(it, o, 0); break;
      case 7:
        s = spAlly(o.type);
        var ab = -Math.abs(Math.sin(time * 9 + o.id)) * 2;
        if (o._rfc < 0) dsFlip(s, it.x, it.y + ab); else ds(s, it.x, it.y + ab);
        it.top = it.y - 36;
        break;
      case 8:
        s = spHero();
        var moving = o.path && o.path.length > 0, hb = moving ? -Math.abs(Math.sin(time * 11)) * 3 : o.action ? -Math.abs(Math.sin(time * 14)) * 2 : Math.sin(time * 2.5) * 0.8;
        if (o.face < 0) dsFlip(s, it.x, it.y + hb); else ds(s, it.x, it.y + hb);
        break;
      case 9:
        ds(spGate(), it.x, it.y);
        if (S.phase === "warning" || S.phase === "siege") {
          if (Math.sin(time * 8) > -0.2) ds(spMisc("downRed"), it.x, it.y - 72 - Math.abs(Math.sin(time * 4)) * 8);
        }
        break;
    }
  }
  function drawEnemy(it, o, lift) {
    var s, x = it.x, y = it.y;
    if (o.state === "tunnel") { s = spMisc("tunnel"); ds(s, x + Math.sin(time * 20 + o.id) * 1, y); it.top = y - 14; return; }
    s = spEnemy(o.type);
    // vòng đỏ dưới chân: thấy ngay đâu là địch (bản 1.6)
    var rr = (EBOX[o.type] ? EBOX[o.type][0] : 36) * 0.4, pu = 1 + 0.08 * Math.sin(time * 6 + o.id);
    ctx.beginPath(); ctx.ellipse(x, y + 1, rr * pu, rr * 0.5 * pu, 0, 0, PI2);
    ctx.fillStyle = "rgba(255,30,30,0.3)"; ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = "rgba(255,35,35,0.95)"; ctx.stroke();
    var bob = o.fly ? -34 - Math.sin(time * 3 + o.id) * 4 : -Math.abs(Math.sin(time * 8 + o.id * 1.3)) * 2.2;
    if (o.type === "bees") bob += Math.sin(time * 17 + o.id) * 1.5;
    var flip = o._rfc < 0;
    if (flip) dsFlip(s, x, y + bob); else ds(s, x, y + bob);
    if (o.hitFlash > 0) {
      ctx.globalAlpha = Math.min(1, o.hitFlash / 0.1);
      var w = spEnemyW(o.type); if (flip) dsFlip(w, x, y + bob); else ds(w, x, y + bob);
      ctx.globalAlpha = 1;
    }
    it.top = y + bob - s.ay + 2;
  }

  // ======================================================================
  // Lớp 4: đạn, hạt, thanh máu, số nổi
  // ======================================================================
  var PKIND = { arrow: "arrow", bolt: "bolt", stone: "stone", rock: "stone", fire: "fireball", breath: "fireball", flame: "fireball", cannon: "ball", shell: "ball", rocket: "rocket", bomb: "bomb" };
  function drawProjectiles(S) {
    var ps = S.projectiles || EMPTY, i, p, x, y;
    for (i = 0; i < ps.length; i++) {
      p = ps[i]; if (typeof p.x !== "number") continue;
      x = p.x; y = p.y; toW(x, y);
      var wx = _wx, wy = _wy;
      if (!inView(wx, wy, 200)) continue;
      var u = p.dur > 0 ? clamp(p.t / p.dur, 0, 1) : 0, A = p.dur > 0 ? Math.max(26, p.dur * 46) : 30;
      var lift = (p.z || 0) + 14 + (p.arc ? Math.sin(PI * u) * A : 0);
      if (p.kind === "laser") { drawLaser(p, wx, wy - lift, S); continue; }
      var name = PKIND[p.kind] || "orb", s = spMisc(name);
      var vx = p.vx, vy = p.vy;
      if (typeof vx !== "number" || (vx === 0 && vy === 0)) { vx = (p.tx || x) - x; vy = (p.ty || y) - y; }
      var svx = (vx - vy) * HW, svy = (vx + vy) * HH;
      if (p.arc && p.dur > 0) { var sp = Math.sqrt(svx * svx + svy * svy) || 1, dl = Math.cos(PI * u) * PI / p.dur * A; svy -= dl * (sp / Math.max(sp, 1)); }
      ctx.globalAlpha = 0.25; dsK(spMisc("shadow"), wx, wy + 1, 0.22); ctx.globalAlpha = 1;
      if (name === "arrow" || name === "bolt" || name === "rocket") dsRot(s, wx, wy - lift, Math.atan2(svy, svx), 1);
      else ds(s, wx, wy - lift);
      if ((name === "rocket" || name === "fireball") && (frame & 1)) {
        var q = part(name === "rocket" ? KP.puff : KP.fire, wx + rnd(-2, 2), wy - lift + rnd(-2, 2), rnd(-5, 5), rnd(-5, 5), -10, 0.35, name === "rocket" ? 7 : 10, 10);
        if (q) q.fade = true;
      }
    }
  }
  function drawLaser(p, x1, y1, S) {
    var b = p.fromId != null ? bById[p.fromId] : null, x0, y0;
    if (b && b._rf === frame) { var s = b.size || 1, cx = b.x + s / 2, cy = b.y + s / 2; toW(cx, cy); x0 = _wx; y0 = _wy - 50 - (b.level || 1) * 2; }
    else { x0 = x1; y0 = y1 - 40; }
    var tx = x1, ty = y1;
    if (p.targetId != null) { var e = findEnemy(p.targetId); if (e) { toW(e.x, e.y); tx = _wx; ty = _wy - (e.fly ? 44 : 12); } }
    var fl = 0.7 + 0.3 * Math.sin(time * 40 + p.id);
    ctx.lineCap = "round";
    ctx.globalAlpha = 0.35 * fl; ctx.strokeStyle = "#58f0e0"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.globalAlpha = 0.95; ctx.strokeStyle = "#e8ffff"; ctx.lineWidth = 2; ctx.stroke();
    ctx.globalAlpha = 1;
    dsK(spMisc("spark"), tx, ty, 1.6 * fl);
  }
  function drawParts(dt) {
    var i, p, n = 0;
    for (i = 0; i < NP; i++) {
      p = parts[i]; if (!p.a) continue;
      p.life -= dt; if (p.life <= 0) { p.a = false; continue; }
      n++;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.s += p.gs * dt; if (p.s < 0.5) p.s = 0.5;
      p.rot += p.vr * dt;
      var a = p.fade ? Math.min(1, p.life / p.max * 1.6) : Math.min(1, p.life / 0.25);
      if (p.x < vx0 - 60 || p.x > vx1 + 60 || p.y < vy0 - 60 || p.y > vy1 + 60) continue;
      ctx.globalAlpha = a;
      if (p.k === KP.confetti) { var cw = p.s * Math.abs(Math.cos(p.rot)) + 0.6; ctx.fillStyle = p.col; ctx.fillRect(p.x - cw / 2, p.y - p.s * 0.35, cw, p.s * 0.7); }
      else if (p.k === KP.debris) { ctx.fillStyle = p.col; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
      else { var s = spMisc(KSPR[p.k]), k = p.s / s.w * 2; if (p.k === KP.star || p.k === KP.sparkle) k = p.s / 10; dsK(s, p.x, p.y, k); }
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < NR; i++) {
      var r = rings[i]; if (!r.a) continue;
      r.life -= dt; if (r.life <= 0) { r.a = false; continue; }
      var u = 1 - r.life / r.max, rr = r.r0 + (r.r1 - r.r0) * (1 - (1 - u) * (1 - u));
      ctx.globalAlpha = Math.min(1, r.life / r.max * 1.5);
      ctx.strokeStyle = r.col; ctx.lineWidth = r.lw * (1 - u * 0.5);
      ctx.beginPath(); ctx.ellipse(r.x, r.y, rr * 45.25, rr * 22.63, 0, 0, PI2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    R.stats.parts = n;
  }
  function hpBar(x, y, frac, w, enemy) {
    var k = Math.max(1, 0.75 / R.cam.zoom), bw = w * k, bh = 4 * k;
    ctx.fillStyle = "rgba(20,20,30,0.75)"; ctx.fillRect(x - bw / 2 - 1, y - 1, bw + 2, bh + 2);
    ctx.fillStyle = frac > 0.5 ? (enemy ? "#ff6b5a" : "#5fe07a") : frac > 0.25 ? "#ffc23d" : "#ff3b30";
    ctx.fillRect(x - bw / 2, y, bw * clamp(frac, 0, 1), bh);
  }
  function drawBars(S) {
    var i, it, o, f;
    for (i = 0; i < nItems; i++) {
      it = items[i]; o = it.o;
      if (it.k === 5) { if (o.maxHp > 0 && o.hp < o.maxHp) hpBar(it.x, it.top - 8, o.hp / o.maxHp, (o.size || 1) >= 3 ? 46 : 28, false); }
      else if (it.k === 6 || it.k === 7) { if (o.maxHp > 0 && o.hp < o.maxHp) { var bw = LH.ENEMIES[o.type] && LH.ENEMIES[o.type].boss ? 48 : 22; hpBar(it.x, it.top - 6, o.hp / o.maxHp, bw, it.k === 6); } }
    }
    for (i = 0; i < nF; i++) { it = fitems[i]; o = it.o; if (o.maxHp > 0 && o.hp < o.maxHp) hpBar(it.x, it.top - 6, o.hp / o.maxHp, LH.ENEMIES[o.type] && LH.ENEMIES[o.type].boss ? 48 : 24, true); }
  }
  function drawNums(dt) {
    var any = false, i, q;
    for (i = 0; i < NN; i++) if (nums[i].a) { any = true; break; }
    if (!any) return;
    setScreen();
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    var c = R.cam, curBig = -1;
    for (i = 0; i < NN; i++) {
      q = nums[i]; if (!q.a) continue;
      q.life -= dt; if (q.life <= 0) { q.a = false; continue; }
      q.y -= 38 * dt;
      var sx = (q.x - c.x) * c.zoom + W / 2 + shX, sy = (q.y - c.y) * c.zoom + H / 2 + shY;
      if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40) continue;
      var b = q.big ? 1 : 0; if (b !== curBig) { ctx.font = b ? "900 17px Arial, sans-serif" : "800 13px Arial, sans-serif"; curBig = b; }
      var u = 1 - q.life / q.max;
      ctx.globalAlpha = Math.min(1, q.life / q.max * 2.2);
      var pop = u < 0.15 ? 1 + (0.15 - u) * 3 : 1;
      ctx.setTransform(dpr * pop, 0, 0, dpr * pop, sx * dpr, sy * dpr);
      ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(30,20,20,0.9)"; ctx.strokeText(q.txt, 0, 0);
      ctx.fillStyle = q.col; ctx.fillText(q.txt, 0, 0);
    }
    ctx.globalAlpha = 1;
  }

  // ======================================================================
  // Lớp màn hình: hoàng hôn, mũi tên mép, chữ bay về túi
  // ======================================================================
  function edgeArrow(sx, sy, spr, label) {
    var vw = W - R.insetR, vh = Math.max(80, H - R.insetT - R.insetB), cx = vw / 2, cy = R.insetT + vh / 2, dx = sx - cx, dy = sy - cy;
    var m = 34, kx = Math.abs(dx) > 0.01 ? (vw / 2 - m) / Math.abs(dx) : 1e9, ky = Math.abs(dy) > 0.01 ? (vh / 2 - m) / Math.abs(dy) : 1e9;
    var k = Math.min(kx, ky), ax = cx + dx * k, ay = cy + dy * k, ang = Math.atan2(dy, dx);
    var pulse = 1 + 0.08 * Math.sin(time * 6);
    var cs = Math.cos(ang) * dpr * pulse, sn = Math.sin(ang) * dpr * pulse;
    ctx.setTransform(cs, sn, -sn, cs, ax * dpr, ay * dpr);
    ctx.drawImage(spr.cv, spr.sx, spr.sy, spr.sw, spr.sh, -spr.ax, -spr.ay, spr.w, spr.h);
    if (label) {
      var lx = ax - Math.cos(ang) * 30, ly = ay - Math.sin(ang) * 30;
      ctx.setTransform(dpr * 0.7, 0, 0, dpr * 0.7, lx * dpr, ly * dpr);
      ctx.drawImage(label.cv, label.sx, label.sy, label.sw, label.sh, -label.ax, -label.ay + 24, label.w, label.h);
    }
  }
  var arrowT = 0, arrowL = null;
  function drawOverlay(S, dt) {
    setScreen();
    var tgt = (S.phase === "warning" || S.phase === "siege" || S.phase === "break") ? 1 : 0;
    dusk += (tgt - dusk) * Math.min(1, dt * 1.2);
    if (dusk > 0.01) { ctx.globalAlpha = 0.24 * dusk; ctx.fillStyle = "#ff6a2a"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    var c = R.cam, i;
    // mũi tên tới chữ gần anh hùng nhất của từ đang ghim
    arrowT -= dt;
    if (arrowT <= 0) {
      arrowT = 0.25; arrowL = null;
      var h = S.hero, lets = curMap.letters || EMPTY;
      if (pinWord && h && !(S.guide && S.guide.target)) {
        var bd = 1e9;
        for (i = 0; i < lets.length; i++) { var L = lets[i]; if (L.taken || !pinSet[L.ch]) continue; var dx = tc(L.x) - h.x, dy = tc(L.y) - h.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; arrowL = L; } }
      }
    }
    if (arrowL && !arrowL.taken) {
      var lx = tc(arrowL.x), ly = tc(arrowL.y); toW(lx, ly);
      var sx = (_wx - c.x) * c.zoom + W / 2, sy = (_wy - 20 - c.y) * c.zoom + H / 2;
      if (sx < 10 || sx > W - 10 - R.insetR || sy < 10 + R.insetT || sy > H - 10 - R.insetB) edgeArrow(sx, sy, spMisc("arrowGuide"), spLetter(arrowL.ch));
    }
    // hướng dẫn màn 1: mũi tên tới đích của bước hiện tại (tổng đạo diễn thêm)
    var gt = S.guide && S.guide.target;
    if (gt) {
      // Màu hồng tím (#ff2bd6) viền trắng: không trùng màu cỏ, nước, đá, chữ vàng, địch đỏ.
      toW(gt.x, gt.y);
      var gsx = (_wx - c.x) * c.zoom + W / 2, gsy = (_wy - c.y) * c.zoom + H / 2;
      var gx0 = gsx, gy0 = (_wy - 26 - c.y) * c.zoom + H / 2, zk = Math.max(0.75, c.zoom);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      // vệt chấm chạy từ anh hùng tới đích
      var hh = S.hero;
      if (hh) {
        toW(hh.x, hh.y);
        var hx = (_wx - c.x) * c.zoom + W / 2, hy = (_wy - c.y) * c.zoom + H / 2, ddx = gsx - hx, ddy = gsy - hy, dd = Math.sqrt(ddx * ddx + ddy * ddy);
        if (dd > 70) {
          var ux = ddx / dd, uy = ddy / dd;
          ctx.save(); ctx.setLineDash([0.1, 16]); ctx.lineDashOffset = -time * 36;
          ctx.beginPath(); ctx.moveTo(hx + ux * 26, hy + uy * 26); ctx.lineTo(gsx - ux * 30 * zk, gsy - uy * 30 * zk);
          ctx.lineWidth = 11; ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.stroke();
          ctx.lineWidth = 6.5; ctx.strokeStyle = "#ff2bd6"; ctx.stroke();
          ctx.restore();
        }
      }
      if (gx0 < 10 || gx0 > W - 10 - R.insetR || gy0 < 10 + R.insetT || gsy > H - 6 - R.insetB) { setScreen(); edgeArrow(gx0, gy0, spMisc("arrowGuide"), null); }
      else {
        // vòng sáng nhấp nháy dưới chân đích
        var pr = (1 + 0.14 * Math.sin(time * 6)) * 34 * zk;
        ctx.save(); ctx.translate(gsx, gsy); ctx.scale(1, 0.5);
        ctx.beginPath(); ctx.arc(0, 0, pr, 0, PI * 2);
        ctx.fillStyle = "rgba(255,43,214,.22)"; ctx.fill();
        ctx.lineWidth = 7; ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.stroke();
        ctx.lineWidth = 4; ctx.strokeStyle = "#ff2bd6"; ctx.stroke();
        ctx.restore();
        // mũi tên to, nhún lên xuống
        var bob = Math.sin(time * 5) * 7, ty0 = gy0 - 40 * zk + bob, up = ty0 - 26 < 60;
        if (up) ty0 = gy0 + 56 * zk - bob;   // đích sát thanh trên: vẽ mũi tên chỉ lên, đặt bên dưới
        var dir = up ? -1 : 1;
        ctx.beginPath(); ctx.moveTo(gx0, ty0 + 24 * dir); ctx.lineTo(gx0 - 20, ty0); ctx.lineTo(gx0 - 8, ty0); ctx.lineTo(gx0 - 8, ty0 - 24 * dir);
        ctx.lineTo(gx0 + 8, ty0 - 24 * dir); ctx.lineTo(gx0 + 8, ty0); ctx.lineTo(gx0 + 20, ty0); ctx.closePath();
        ctx.lineWidth = 9; ctx.strokeStyle = "#ffffff"; ctx.stroke();
        ctx.fillStyle = "#ff2bd6"; ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = "#4a0a3e"; ctx.stroke();
        setScreen();
      }
      ctx.lineCap = "butt"; ctx.lineJoin = "miter";
    }
    // mũi tên đỏ chỉ cổng địch khi công thành
    if ((S.phase === "siege" || S.phase === "warning") && Math.sin(time * 7) > -0.3) {
      var gs = curMap.gates || EMPTY;
      for (i = 0; i < gs.length; i++) {
        toW(tc(gs[i].x), tc(gs[i].y));
        var gx = (_wx - c.x) * c.zoom + W / 2, gy = (_wy - 30 - c.y) * c.zoom + H / 2;
        if (gx < 0 || gx > W || gy < 0 || gy > H) edgeArrow(gx, gy, spMisc("arrowRed"), null);
      }
    }
    // chữ bay về túi
    var px = R.pocket.x, py = R.pocket.y;
    for (i = 0; i < NF; i++) {
      var f = flyers[i]; if (!f.a) continue;
      f.t += dt; var u = f.t / f.dur; if (u >= 1) { f.a = false; continue; }
      var e = u * u * (3 - 2 * u), fx = f.sx + (px - f.sx) * e, fy = f.sy + (py - f.sy) * e - Math.sin(u * PI) * 80;
      var s = spLetter(f.ch), k = (1 - u) * Math.max(0.8, c.zoom) + u * 0.6 + Math.sin(u * PI) * 0.4;
      ctx.setTransform(dpr * k, 0, 0, dpr * k, fx * dpr, fy * dpr);
      ctx.drawImage(s.cv, s.sx, s.sy, s.sw, s.sh, -s.ax, -s.ay + 25, s.w, s.h);
    }
    setScreen();
  }

  // ======================================================================
  // Vòng vẽ chính
  // ======================================================================
  R.draw = function (dt) {
    if (!ctx) return;
    dt = dt || 0; if (dt > 0.1) dt = 0.1; if (dt < 0) dt = 0;
    time += dt; frame++;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = BG; ctx.fillRect(0, 0, canvas.width, canvas.height);
    var S = LH.state;
    if (!S || !S.map || !S.map.terrain) return;
    if (S.map !== curMap) setMap(S.map);
    updatePin(S);
    updateCamera(dt, S);
    ctx.imageSmoothingEnabled = true;
    setWorld();
    // (1) nền, hào, bẫy, vùng xây
    drawChunks();
    drawAnimTerrain(dt);
    gather(S, dt);
    drawFlatBuildings(S);
    if (R.ghost || R.placeZone) drawGhostZone(S);
    // (2) bóng
    drawShadows();
    // (3) thực thể mặt đất theo x + y
    var arr = sortList(items, nItems), i;
    for (i = 0; i < nItems; i++) drawItem(arr[i], S);
    if (R.ghost) drawGhost(S);
    // (4) lính bay, đạn, hạt, thanh máu, số nổi
    if (nF) { arr = sortList(fitems, nF); for (i = 0; i < nF; i++) drawEnemy(arr[i], arr[i].o, 0); }
    drawProjectiles(S);
    updateCoreFx(dt);
    drawCoreFx();
    drawParts(dt);
    drawBars(S);
    sortBuf.length = 0;
    drawNums(dt);
    drawOverlay(S, dt);
    drawCoreFlash();
  };
  function drawFlatBuildings(S) {
    var bs = S.buildings || EMPTY, m = curMap, occ = S.occ;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i]; if (b.type !== "moat" && b.type !== "trap") continue;
      var x = b.x + 0.5, y = b.y + 0.5, wx = (x - y) * HW, wy = (x + y) * HH - hAt(x, y) * HZ;
      if (!inView(wx, wy, 50)) continue;
      if (b.type === "moat") {
        var mask = 0;
        if (occ) {
          if (isMoat(occ, m, b.x - 1, b.y)) mask |= 1; if (isMoat(occ, m, b.x, b.y - 1)) mask |= 2;
          if (isMoat(occ, m, b.x + 1, b.y)) mask |= 4; if (isMoat(occ, m, b.x, b.y + 1)) mask |= 8;
        }
        ds(spMoat(mask), wx, wy);
      } else {
        var on = !(b.rearmT > 0) && b.trapUses !== 0;
        ds(spTrap(on), wx, wy);
      }
    }
  }
  function isMoat(occ, m, x, y) {
    if (x < 0 || y < 0 || x >= m.w || y >= m.h) return false;
    var id = occ[y * m.w + x]; if (id < 0) return false;
    var b = bById[id]; return !!(b && b.type === "moat");
  }

  // ======================================================================
  // Bản đồ nhỏ (định hướng isometric như màn chính)
  // ======================================================================
  function rebuildMinimap() {
    var m = curMap; if (!mmCtx) return;
    if (!mmImg) mmImg = mmCtx.createImageData(m.w, m.h);
    var d = mmImg.data, rgb = [];
    for (var t = 0; t < TI.length; t++) rgb[t] = hex2((PALDEF[t] && PALDEF[t].top) || "#000000");
    for (var i = 0; i < m.w * m.h; i++) {
      var tt = m.terrain[i], o = i * 4;
      if (!tt) { d[o + 3] = 0; continue; }
      var c = rgb[tt], f = 0.9 + TI[tt].h * 0.05;
      d[o] = Math.min(255, c[0] * f); d[o + 1] = Math.min(255, c[1] * f); d[o + 2] = Math.min(255, c[2] * f); d[o + 3] = 255;
    }
    mmCtx.putImageData(mmImg, 0, 0);
    mmDirty = false;
  }
  var MMC = { prod: "#c98b4a", station: "#e07040", defense: "#cfd6de", engine: "#4fa3ff" };
  R.drawMinimap = function (c2, w, h) {
    var S = LH.state; if (!S || !S.map) return;
    if (S.map !== curMap) setMap(S.map);
    if (mmDirty) rebuildMinimap();
    var m = curMap, span = m.w + m.h, s = Math.min(w / (span * HW), h / (span * HH)) * 0.96;
    mmS = s; mmOX = w / 2 - s * (m.w - m.h) * HW / 2; mmOY = h / 2 - s * span * HH / 2;
    c2.save();
    c2.fillStyle = "rgba(16,26,40,0.85)"; c2.fillRect(0, 0, w, h);
    c2.save(); c2.transform(s * HW, s * HH, -s * HW, s * HH, mmOX, mmOY);
    c2.imageSmoothingEnabled = false; c2.drawImage(mmCv, 0, 0); c2.restore();
    c2.imageSmoothingEnabled = true;
    function P(x, y) { _wx = mmOX + s * (x - y) * HW; _wy = mmOY + s * (x + y) * HH; }
    var i, o, bs = S.buildings || EMPTY, ds2 = Math.max(2, s * 64);
    for (i = 0; i < bs.length; i++) {
      o = bs[i]; var sz = o.size || 1; P(o.x + sz / 2, o.y + sz / 2);
      if (o.type === "core") { c2.fillStyle = "#ffffff"; c2.fillRect(_wx - 3, _wy - 3, 6, 6); c2.strokeStyle = "#ffd34d"; c2.lineWidth = 1.5; c2.strokeRect(_wx - 3, _wy - 3, 6, 6); continue; }
      var def = LH.BUILDINGS[o.type]; c2.fillStyle = (def && MMC[def.cat]) || "#cccccc";
      var q = Math.max(2, ds2 * sz * 0.5); c2.fillRect(_wx - q / 2, _wy - q / 2, q, q);
    }
    if (pinWord) {
      var lets = m.letters || EMPTY; c2.fillStyle = "#ff8af0";
      for (i = 0; i < lets.length; i++) { o = lets[i]; if (o.taken || !pinSet[o.ch]) continue; P(tc(o.x), tc(o.y)); c2.fillRect(_wx - 1, _wy - 1, 2, 2); }
    }
    var gs = m.gates || EMPTY; c2.strokeStyle = "#ff3b30"; c2.lineWidth = 2;
    for (i = 0; i < gs.length; i++) { P(tc(gs[i].x), tc(gs[i].y)); c2.beginPath(); c2.moveTo(_wx - 3, _wy - 3); c2.lineTo(_wx + 3, _wy + 3); c2.moveTo(_wx + 3, _wy - 3); c2.lineTo(_wx - 3, _wy + 3); c2.stroke(); }
    var es = S.enemies || EMPTY; c2.fillStyle = "#ff3b30";
    for (i = 0; i < es.length; i++) { o = es[i]; if (o.state === "dead") continue; P(o.x, o.y); var es2 = LH.ENEMIES[o.type] && LH.ENEMIES[o.type].boss ? 5 : 2.5; c2.fillRect(_wx - es2 / 2, _wy - es2 / 2, es2, es2); }
    var hr = S.hero;
    if (hr) { P(hr.x, hr.y); c2.fillStyle = "#1a1a1a"; c2.beginPath(); c2.arc(_wx, _wy, 3.6, 0, PI2); c2.fill(); c2.fillStyle = "#ffd21f"; c2.beginPath(); c2.arc(_wx, _wy, 2.6, 0, PI2); c2.fill(); }
    var cm = R.cam, hw = W / 2 / cm.zoom, hh = H / 2 / cm.zoom;
    c2.strokeStyle = "rgba(255,255,255,0.9)"; c2.lineWidth = 1.2;
    c2.strokeRect(mmOX + s * (cm.x - hw), mmOY + s * (cm.y - hh), s * hw * 2, s * hh * 2);
    c2.restore();
  };
  R.minimapToTile = function (mx, my) {
    var a = (mx - mmOX) / (mmS * HW), b = (my - mmOY) / (mmS * HH), m = curMap;
    var x = (a + b) / 2, y = (b - a) / 2;
    if (m) { x = clamp(x, 0, m.w - 0.01); y = clamp(y, 0, m.h - 0.01); }
    return { x: x, y: y };
  };

  // tiện ích thêm cho ui / gỡ lỗi
  R.invalidate = function () { if (!curMap) return; for (var i = 0; i < chunks.length; i++) { chunks[i].hiOk = chunks[i].loOk = false; chunks[i].spots = null; } mmDirty = true; terrEdges = null; };
  R.reset = function () { curMap = null; };
  R.spriteCount = function () { return pages.length; };
})();

// YÊU CẦU CHO MODULE KHÁC:
// - world.js: Building.size nên có sẵn (render tự suy từ LH.BUILDINGS nếu thiếu; lõi có type "core", size 3, x,y = map.base).
//   Lõi vẽ theo state.coreLevel (0..3). Lãnh thổ xây render vẽ = các ô có tâm (x+0,5, y+0,5) cách tâm lõi (base.x+1,5, base.y+1,5)
//   ≤ CORE_LEVELS[coreLevel].territory (khoảng cách Euclid) – world.canPlace nên dùng đúng quy tắc này để khung khớp.
// - world.js: hero.face = 1 | −1 (−1 = quay trái trên màn), hero.path.length > 0 khi đang đi (render nhún bước), hero.action khác null khi đang khai thác.
// - world.js: node.ready = false khi đã khai thác (render vẽ gốc cây / đá vụn). Vị trí node, chữ, rương, NPC, cổng là số nguyên theo ô
//   (render cộng 0,5 để ra tâm ô); vị trí hero, lính, đồng minh, đạn là số thực (đã là tâm). Sự kiện "build"/"destroyed" gửi x,y = ô trên-trái.
// - world.js: emit "terrainChanged {x,y}" khi đổi địa hình một ô (không có x,y = vẽ lại cả map). NPC.state "new" hiện "!" vàng, "active" hiện "?".
// - siege.js: Proj { kind ∈ arrow|bolt|stone|fire|cannon|rocket|laser (địch: rock|bomb|breath), x, y, vx, vy (ô/giây), t, dur, arc, z (px nâng thêm, tùy chọn),
//   fromId (id công trình bắn – laser vẽ tia từ đỉnh tháp), targetId }. Đạn cung (arc) render tự nâng parabol theo t/dur.
// - siege.js: Enemy.fly = true khi đang bay (boss2 hạ cánh thì đặt false), state "tunnel" khi thợ đào chui đất, Building.flash > 0 (giây) khi trúng đòn,
//   Building.burning > 0 khi cháy. Render tự đặt e.hitFlash khi nghe "hit {id}"; emit "hit" kèm id, dmg, x, y (tọa độ thực).
// - ui.js: gọi LH.render.init(canvas) một lần, LH.render.draw(dt) mỗi frame (main), đặt LH.render.ghost = { type, x, y, ok } khi đặt công trình
//   (null khi xong), đặt LH.render.pocket = { x, y } (px CSS) = vị trí túi chữ để chữ nhặt bay về. render.pan() tự tắt follow; nút "Về thành"/di chuyển
//   anh hùng nên gọi render.follow(true).
