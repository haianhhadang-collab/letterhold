// Letterhold – Thành Chữ · core.js
// Không gian tên chung, hằng số, tiện ích. Mọi tệp khác nạp SAU tệp này (script thường, không dùng ES module
// để mở thẳng index.html bằng file:// vẫn chạy). Viết theo cú pháp chạy được trên Chrome 83 (WebView cũ):
// KHÔNG dùng ?. ?? (optional chaining / nullish), không dùng class field, không dùng Array.prototype.at, replaceAll.
"use strict";
var LH = window.LH = window.LH || {};

// ---------- Địa hình (giá trị trong map.terrain, Uint8Array) ----------
LH.T = {
  VOID: 0,      // ngoài hình map (không vẽ, không đi)
  GRASS: 1,     // đồng cỏ – đất xây
  FOREST: 2,    // rừng – đi chậm 30%, không xây (trừ khi cây bị chặt hết? không: rừng là nền, cây là node)
  HILL: 3,      // đồi – đi được, xây được
  MOUNTAIN: 4,  // núi – không đi, không xây
  SHALLOW: 5,   // suối nông / chỗ lội – đi chậm 50%, không xây
  RIVER: 6,     // sông sâu – không đi
  SEA: 7,       // biển – không đi
  BEACH: 8,     // bãi cát ven biển – đi được, xây được
  DESERT: 9,    // sa mạc – đi được, xây được
  ASH: 10,      // sườn núi lửa (tro) – đi được, xây được
  LAVA: 11      // miệng núi lửa / dòng dung nham – không đi
};
LH.TERRAIN_INFO = [
  // walk: hệ số tốc độ (0 = không đi được); build: xây được; h: độ cao vẽ (khối 2,5D)
  { id: 0,  key: "void",     name: "",            walk: 0,   build: false, h: 0 },
  { id: 1,  key: "grass",    name: "Đồng cỏ",     walk: 1,   build: true,  h: 1 },
  { id: 2,  key: "forest",   name: "Rừng",        walk: 0.7, build: false, h: 1 },
  { id: 3,  key: "hill",     name: "Đồi",         walk: 0.85,build: true,  h: 2 },
  { id: 4,  key: "mountain", name: "Núi",         walk: 0,   build: false, h: 3 },
  { id: 5,  key: "shallow",  name: "Suối nông",   walk: 0.5, build: false, h: 0 },
  { id: 6,  key: "river",    name: "Sông",        walk: 0,   build: false, h: 0 },
  { id: 7,  key: "sea",      name: "Biển",        walk: 0,   build: false, h: 0 },
  { id: 8,  key: "beach",    name: "Bãi cát",     walk: 1,   build: true,  h: 1 },
  { id: 9,  key: "desert",   name: "Sa mạc",      walk: 0.9, build: true,  h: 1 },
  { id: 10, key: "ash",      name: "Sườn núi lửa",walk: 0.9, build: true,  h: 2 },
  { id: 11, key: "lava",     name: "Dung nham",   walk: 0,   build: false, h: 1 }
];

// ---------- Bus sự kiện ----------
// LH.bus.on(ten, fn) · LH.bus.emit(ten, duLieu). Danh sách sự kiện: xem CONTRACT.md mục 6.
LH.bus = {
  _h: {},
  on: function (name, fn) { (this._h[name] = this._h[name] || []).push(fn); },
  off: function (name, fn) { var a = this._h[name]; if (a) { var i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
  emit: function (name, data) {
    var a = this._h[name]; if (!a) return;
    for (var i = 0; i < a.length; i++) { try { a[i](data); } catch (e) { console.error("bus " + name, e); } }
  }
};

// ---------- Ngẫu nhiên có hạt giống ----------
LH.rng = function (seed) {
  var s = (seed >>> 0) || 1;
  var f = function () { // mulberry32
    s = (s + 0x6D2B79F5) >>> 0;
    var t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.int = function (a, b) { return a + Math.floor(f() * (b - a + 1)); };   // [a, b]
  f.pick = function (arr) { return arr[Math.floor(f() * arr.length)]; };
  f.shuffle = function (arr) { for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(f() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; };
  return f;
};

// Nhiễu giá trị 2D mượt (value noise) có hạt giống, trả về [0,1]
LH.noise2 = function (seed) {
  var r = LH.rng(seed), P = [];
  for (var i = 0; i < 256; i++) P.push(r());
  var perm = []; for (i = 0; i < 256; i++) perm.push(i); r.shuffle(perm);
  function h(x, y) { return P[(perm[(x & 255)] + y) & 255]; }
  function sm(t) { return t * t * (3 - 2 * t); }
  function one(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    var u = sm(xf), v = sm(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  return function (x, y, oct) { // fbm
    oct = oct || 4; var s = 0, amp = 1, fr = 1, n = 0;
    for (var o = 0; o < oct; o++) { s += one(x * fr, y * fr) * amp; n += amp; amp *= 0.5; fr *= 2; }
    return s / n;
  };
};

// ---------- Tiện ích ----------
LH.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
LH.dist = function (ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); };
LH.idx = function (map, x, y) { return y * map.w + x; };
LH.inMap = function (map, x, y) { return x >= 0 && y >= 0 && x < map.w && y < map.h && map.terrain[y * map.w + x] !== 0; };
LH.uid = (function () { var n = 1; return function () { return n++; }; })();
LH.fmtTime = function (sec) { sec = Math.max(0, Math.ceil(sec)); var m = Math.floor(sec / 60), s = sec % 60; return m + ":" + (s < 10 ? "0" : "") + s; };
LH.copy = function (o) { return JSON.parse(JSON.stringify(o)); };

// Hồ sơ lưu lâu dài (localStorage) – bọc try/catch vì WebView / chế độ riêng tư có thể chặn
LH.store = {
  get: function (k, def) { try { var v = localStorage.getItem("letterhold." + k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
  set: function (k, v) { try { localStorage.setItem("letterhold." + k, JSON.stringify(v)); } catch (e) { } }
};
