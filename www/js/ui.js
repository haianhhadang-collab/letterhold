// Letterhold – Thành Chữ · ui.js
// Giao diện: màn chính, HUD, các bảng, điều khiển trên canvas. Script thường, gắn LH.ui.
// Chạy trên Chrome 83: không dùng ?. ?? class field .at() replaceAll.
(function () {
"use strict";
var LH = window.LH = window.LH || {};
var ui = LH.ui = LH.ui || {};

// ---------- Hằng số hiển thị ----------
var LCOL = ["#ef5350", "#ffa726", "#fbc02d", "#66bb6a", "#42a5f5", "#ab47bc", "#ec407a", "#26a69a"];
var CAT_NAMES = { prod: "Sản xuất", station: "Trạm chế", defense: "Phòng thủ", engine: "Khí cụ" };
var CAT_ICON = { prod: "⛏", station: "🏭", defense: "🏛", engine: "🏹" };
var CAT_ORDER = ["prod", "station", "defense", "engine"];
var STATION_NAMES = { core: "Bàn thợ cả", oven: "Lò nung", forge: "Lò rèn", workshop: "Xưởng cơ khí" };
var STATION_ORDER = ["core", "oven", "forge", "workshop"];
var SHAPE_NAMES = { square: "Vuông", circle: "Tròn", parallelogram: "Bình hành", free: "Tự do" };
var SHAPE_ICON = { square: "⬛", circle: "⚪", parallelogram: "▰", free: "✦" };
var ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
var CHAIN_TYPES = { fence: 1, wall: 1, moat: 1, trap: 1 };

// ---------- Biến trạng thái giao diện ----------
var inited = false, mode = "menu", screen = "main";
var layers = {}, hud = {};
var panel = null, placing = null;
var pauseReasons = {};
var lastOpts = null, resultShown = false, resultTimer = 0;
var acc = 0, fast = 0, dirty = true;
var exMode = false, ex = { give: [], want: null };
var sp = null; // trạng thái trò ghép chữ
var cache = {};

// ---------- Tiện ích ----------
function $(id) { return document.getElementById(id); }
function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
function S() { return LH.state || null; }
function ensureProfile() {
  if (!LH.profile) LH.profile = LH.store ? LH.store.get("profile", null) || {} : {};
  var p = LH.profile;
  p.words = p.words || {}; p.stars = p.stars || {}; p.unlocked = p.unlocked || 1;
  p.wordbook = p.wordbook || {}; p.endlessBest = p.endlessBest || 0; p.settings = p.settings || {};
  var s = p.settings;
  if (s.music == null) s.music = 0.6;
  if (s.sfx == null) s.sfx = 0.8;
  if (s.voice == null) s.voice = true;
  return p;
}
function P() { return ensureProfile(); }
function saveProfile() { if (LH.store) LH.store.set("profile", P()); }
function wcall(name) { var w = LH.world; if (w && typeof w[name] === "function") return w[name].apply(w, Array.prototype.slice.call(arguments, 1)); return undefined; }
function rcall(name) { var r = LH.render; if (r && typeof r[name] === "function") return r[name].apply(r, Array.prototype.slice.call(arguments, 1)); return undefined; }
function acall(name) { var a = LH.audio; if (a && typeof a[name] === "function") return a[name].apply(a, Array.prototype.slice.call(arguments, 1)); return undefined; }
function scall(name) { var a = LH.siege; if (a && typeof a[name] === "function") return a[name].apply(a, Array.prototype.slice.call(arguments, 1)); return undefined; }
function emit(n, d) { if (LH.bus) LH.bus.emit(n, d); }
function say(t) { if (P().settings.voice !== false) acall("say", t); }
function click() { emit("click"); }
function on(node, fn) { node.addEventListener("click", function (e) { e.stopPropagation(); click(); fn(e); }); return node; }
function btn(content, cls, fn) {
  var b = el("button", "btn " + (cls || ""));
  if (typeof content === "string") b.textContent = content; else if (content) b.appendChild(content);
  if (fn) on(b, fn);
  return b;
}
function setText(n, t) { if (n._t !== t) { n._t = t; n.textContent = t; } }
function setW(n, pct) { pct = Math.round(LH.clamp(pct, 0, 100) * 2) / 2; if (n._w !== pct) { n._w = pct; n.style.width = pct + "%"; } }
function setShow(n, on_) { on_ = !!on_; if (n._s !== on_) { n._s = on_; if (on_) n.classList.remove("hide"); else n.classList.add("hide"); } }
function setCls(n, c, on_) { on_ = !!on_; var k = "_c" + c; if (n[k] !== on_) { n[k] = on_; if (on_) n.classList.add(c); else n.classList.remove(c); } }
function inv() { var s = S(); return (s && s.inv) || {}; }
function invN(k) { return inv()[k] || 0; }
function iconOf(k) { var r = LH.RES[k] || LH.MAT[k]; return r ? r.icon : "❔"; }
function nameOf(k) { var r = LH.RES[k] || LH.MAT[k]; return r ? r.name : k; }
function wInfo(w) { return LH.WORDS[w] || { vi: "", icon: "❔", kind: "element" }; }
function bIcon(type) {
  if (type === "core") return "🏰";
  var d = LH.BUILDINGS[type]; if (!d) return "❔";
  var w = LH.WORDS[d.word]; return w ? w.icon : (CAT_ICON[d.cat] || "❔");
}
function bName(type) { if (type === "core") return "Lõi thành"; var d = LH.BUILDINGS[type]; return d ? d.name : type; }
function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function toastMsg(t, k) { ui.toast(t, k); }
function lettersCount() { var l = inv().letters || {}, n = 0; for (var k in l) n += l[k] || 0; return n; }
function wordKnown(w) {
  var s = S(); if (s && s.done && s.done[w]) return true;
  return !!P().words[w];
}
function levelIndex() {
  if (lastOpts && lastOpts.mode === "campaign" && lastOpts.levelIndex != null) return lastOpts.levelIndex;
  var s = S(); return s && s.level ? LH.LEVELS.indexOf(s.level) : -1;
}
function costChips(cost, haveFn) {
  var d = el("div", "costs"), any = false;
  for (var k in cost) {
    any = true;
    var c = el("span", "cc");
    var need = cost[k], have = haveFn ? haveFn(k) : invN(k);
    if (have < need) c.classList.add("short");
    c.appendChild(el("span", "ci", iconOf(k)));
    c.appendChild(el("span", "cn", String(need)));
    c.title = nameOf(k);
    d.appendChild(c);
  }
  if (!any) d.appendChild(el("span", "cc free", "Miễn phí"));
  return d;
}
function shortOf(cost) { var m = {}, any = false; for (var k in cost) { if (invN(k) < cost[k]) { m[k] = cost[k] - invN(k); any = true; } } return any ? m : null; }
function recipeFor(k) { for (var i = 0; i < LH.RECIPES.length; i++) if (LH.RECIPES[i].out === k) return LH.RECIPES[i]; return null; }
function canQuick(cost) {
  var s = S(); if (!s) return false;
  var cp = {}; for (var k0 in s.inv) if (typeof s.inv[k0] === "number") cp[k0] = s.inv[k0];
  function need(k, n, depth) {
    var have = cp[k] || 0;
    if (have >= n) { cp[k] = have - n; return true; }
    var short = n - have; cp[k] = 0;
    var r = recipeFor(k); if (!r || depth > 3) return false;
    for (var i = 0; i < r.need.length; i++) if (!wordKnown(r.need[i])) return false;
    var times = Math.ceil(short / (r.n || 1));
    for (var ik in r.in) if (!need(ik, r.in[ik] * times, depth + 1)) return false;
    cp[k] = times * (r.n || 1) - short; return true;
  }
  for (var k in cost) if (!need(k, cost[k], 0)) return false;
  return true;
}
function okResult(r) { return !(r === false || (r && typeof r === "object" && r.ok === false)); }
function reasonOf(r) { return r && typeof r === "object" && r.reason ? r.reason : ""; }

// ---------- Toast ----------
var bannerUntil = 0;
ui.toast = function (text, kind) {
  if (!layers.toast || !text) return;
  if (Date.now() < bannerUntil && kind !== "bad") return;
  // bỏ dòng trùng đang hiện; khi đang mở bảng chỉ giữ 1 dòng để không che bảng
  for (var i = 0; i < layers.toast.childNodes.length; i++) if (layers.toast.childNodes[i].textContent === text) return;
  var t = el("div", "toast " + (kind || ""), text);
  // đang mở bảng: thông báo lên sát mép trên (đè tiêu đề bảng) để không che nội dung (bản 1.5)
  setCls(layers.toast, "inpanel", !!panel);
  layers.toast.appendChild(t);
  var max = layers.modal && layers.modal.childNodes.length ? 1 : 2;
  while (layers.toast.childNodes.length > max) layers.toast.removeChild(layers.toast.firstChild);
  setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2600);
};

// ---------- Tạm dừng ----------
function setPause(reason, on_) {
  if (on_) pauseReasons[reason] = 1; else delete pauseReasons[reason];
  var any = false; for (var k in pauseReasons) { any = true; break; }
  if (S()) S().paused = any;
}
function clearPause() { pauseReasons = {}; if (S()) S().paused = false; }

// ---------- Hệ thống bảng ----------
function openPanel(kind, o) {
  closePanel(true);
  var bd = el("div", "backdrop");
  var pn = el("div", "panel pop " + (o.cls || ""));
  var hd = el("div", "phead");
  var tt = el("div", "ptitle", o.title || "");
  hd.appendChild(tt);
  if (o.closable !== false) hd.appendChild(btn("✕", "xbtn red", function () { closePanel(); }));
  var bodyE = el("div", "pbody");
  pn.appendChild(hd); pn.appendChild(bodyE);
  if (o.foot) { var ft = el("div", "pfoot"); o.foot(ft); pn.appendChild(ft); }
  bd.appendChild(pn); layers.modal.appendChild(bd);
  if (o.closable !== false && o.dismiss !== false) {
    bd.addEventListener("click", function (e) { if (e.target === bd) { click(); closePanel(); } });
  }
  panel = { kind: kind, bd: bd, pn: pn, body: bodyE, title: tt, render: o.render, sig: o.sig, sigV: null, onClose: o.onClose, live: o.live, closable: o.closable !== false };
  renderPanel();
  return panel;
}
function renderPanel() {
  if (!panel || !panel.render) return;
  var b = panel.body, st = b.scrollTop;
  clear(b);
  panel.render(b);
  b.scrollTop = st;
  if (panel.sig) panel.sigV = panel.sig();
  panel.gk = guidePanelKey();
  applyPanelGuide();
}
// Hướng dẫn trong bảng (bản 1.5): dòng 👉 ở đầu bảng + nút cần bấm nhấp nháy
var GUIDE_PANELS = { craft: 1, build: 1, building: 1, words: 1 };
function guidePanelKey() { var s = S(), g = s && s.guide; return g ? g.step + "|" + g.text : ""; }
function applyPanelGuide() {
  var s = S(), g = s && s.guide; if (!panel || !g) return;
  var k = panel.kind, sel = null;
  if (k === "craft" && g.recipe) sel = "craft:" + g.recipe;
  else if (k === "build" && g.build) sel = "build:" + g.build;
  else if (k === "building" && g.core) sel = "core";
  else if (k === "building" && g.evolve && g.bld) sel = "evolve:" + g.bld;
  else if (k === "words" && g.word && !exMode) sel = "word:" + g.word;
  if (!sel) return;
  var t = panel.body.querySelector('[data-g="' + sel + '"]');
  if (t) t.classList.add("guide-pulse");
  // bản 1.6: bấm đúng nút được dẫn trong bảng Chế, bảng thành thì bảng tự đóng, bé quay lại bản đồ xem bước tiếp
  if (t && (k === "craft" || k === "building")) {
    var pk = panel; t.addEventListener("click", function () { setTimeout(function () { if (panel === pk) closePanel(); }, 650); });
  }
  if (g.ph) panel.body.insertBefore(el("div", "gstrip", "👉 " + g.ph), panel.body.firstChild);
  if (t && panel.gScroll !== sel) { panel.gScroll = sel; try { t.scrollIntoView({ block: "nearest" }); } catch (e) { } }
}
function closePanel(silent) {
  if (!panel) return;
  var p = panel; panel = null;
  if (p.bd.parentNode) p.bd.parentNode.removeChild(p.bd);
  if (p.onClose) p.onClose(silent);
}
function panelLive() {
  if (!panel) return;
  if (panel.sig) { var v = panel.sig(); if (v !== panel.sigV) { renderPanel(); return; } }
  if (GUIDE_PANELS[panel.kind] && panel.gk !== guidePanelKey()) { renderPanel(); return; }
  if (panel.live) panel.live();
}

// ---------- Màn chính & các màn con ----------
function logoNode() {
  var d = el("div", "logo");
  var row = el("div", "logo-row");
  var w = "LETTERHOLD";
  for (var i = 0; i < w.length; i++) {
    var b = el("span", "lb", w.charAt(i));
    b.style.background = LCOL[i % LCOL.length];
    b.style.borderBottomColor = "rgba(0,0,0,.28)";
    b.style.transform = "rotate(" + ((i % 2 ? 3 : -3) + (i % 3 - 1)) + "deg) translateY(" + (i % 2 ? 2 : -2) + "px)";
    row.appendChild(b);
  }
  d.appendChild(row);
  d.appendChild(el("div", "logo-sub", "Thành Chữ"));
  return d;
}
function showMenu(scr) {
  mode = "menu"; screen = scr || "main";
  closePanel(true); stopPlacing();
  layers.hud.classList.add("hide");
  layers.menu.classList.remove("hide");
  if (S() && !pauseReasons.menu) { pauseReasons.menu = 1; S().paused = true; }
  var m = layers.menu; clear(m);
  var fn = { main: scrMain, campaign: scrCampaign, endless: scrEndless, words: scrWords, options: scrOptions, how: scrHow }[screen] || scrMain;
  fn(m);
  if (screen === "main") acall("music", "menu");
}
function shead(title, backTo) {
  var h = el("div", "shead");
  h.appendChild(btn("‹ Về", "", function () { showMenu(backTo || "main"); }));
  h.appendChild(el("div", "stitle", title));
  return h;
}
function scrMain(m) {
  var wrap = el("div", "menu-main");
  var left = el("div", "m-left"); left.appendChild(logoNode());
  left.appendChild(el("div", "m-tag", "Nhặt chữ · Ghép từ · Xây thành · Giữ thành"));
  var right = el("div", "m-right");
  if (wcall("hasSave")) {
    var si = wcall("saveInfo");
    var cont = btn("▶ Chơi tiếp" + (si ? " · " + si.name : ""), "go big", function () {
      layers.menu.classList.add("hide");
      var r = wcall("load");
      if (r === false) { toastMsg("Không đọc được bản lưu.", "bad"); showMenu("main"); return; }
      pauseReasons = {}; resultShown = false; lastOpts = null; showHUD();
    });
    right.appendChild(cont);
    if (si && si.at) right.appendChild(el("div", "m-saved", "Đã lưu lúc " + fmtClock(si.at) + (si.wave ? " · đợt " + si.wave : "")));
  }
  var tdone = !!P().tutorialDone;
  var tb = btn("🎓 Tập xây thành" + (tdone ? " ✓" : ""), "big" + (tdone ? "" : " go tut-new"), function () { startGame({ mode: "tutorial", tutorial: true }); });
  tb.title = "Hướng dẫn từng bước đến khi xây xong Lâu đài, không có quân địch";
  right.appendChild(tb);
  right.appendChild(btn("🗺 Chiến dịch", "big", function () { showMenu("campaign"); }));
  right.appendChild(btn("♾ Vô tận", "big blue", function () { showMenu("endless"); }));
  var row = el("div", "m-small");
  row.appendChild(btn("📖 Sổ từ", "", function () { showMenu("words"); }));
  row.appendChild(btn("⚙ Tùy chọn", "", function () { showMenu("options"); }));
  row.appendChild(btn("❓ Cách chơi", "", function () { showMenu("how"); }));
  right.appendChild(row);
  var row3 = el("div", "m-small");
  var sb = btn(soundIcon() + " Âm thanh", "", function () { toggleMute(); sb.textContent = soundIcon() + " Âm thanh"; });
  row3.appendChild(sb);
  if (canExitApp()) row3.appendChild(btn("🚪 Thoát game", "red", function () { saveProfile(); window.AndroidApp.exit(); }));
  right.appendChild(row3);
  wrap.appendChild(left); wrap.appendChild(right); m.appendChild(wrap);
}
function scrCampaign(m) {
  m.appendChild(shead("Chiến dịch"));
  var grid = el("div", "lvgrid");
  var p = P();
  for (var i = 0; i < LH.LEVELS.length; i++) (function (i) {
    var L = LH.LEVELS[i], locked = L.id > p.unlocked, st = p.stars[L.id] || 0;
    var c = el("button", "lvcard" + (locked ? " locked" : ""));
    c.appendChild(el("div", "lvnum", locked ? "🔒" : String(L.id)));
    c.appendChild(el("div", "lvname", L.name));
    c.appendChild(el("div", "lvsize", L.map.w + "×" + L.map.h + " · " + (SHAPE_NAMES[L.map.shape] || "")));
    var stars = el("div", "lvstars");
    for (var k = 0; k < 3; k++) stars.appendChild(el("span", k < st ? "on" : "", "★"));
    c.appendChild(stars);
    if (locked) c.disabled = true;
    else on(c, function () { startGame({ mode: "campaign", levelIndex: i }); });
    grid.appendChild(c);
  })(i);
  var sc = el("div", "sbody"); sc.appendChild(grid); m.appendChild(sc);
}
function scrEndless(m) {
  m.appendChild(shead("Vô tận"));
  var sc = el("div", "sbody");
  var E = LH.ENDLESS, selS = 0, selH = 0;
  sc.appendChild(el("div", "note", "Giữ thành qua càng nhiều đợt càng tốt. Kỷ lục: " + P().endlessBest + " đợt."));
  sc.appendChild(el("div", "lbl2", "Cỡ bản đồ"));
  var r1 = el("div", "chips"), r2 = el("div", "chips");
  var bs = [], bh = [];
  E.sizes.forEach(function (z, i) {
    var b = btn(z[0] + "×" + z[1], "chip", function () { selS = i; sync(); });
    bs.push(b); r1.appendChild(b);
  });
  E.shapes.forEach(function (sh, i) {
    var b = btn((SHAPE_ICON[sh] || "") + " " + (SHAPE_NAMES[sh] || sh), "chip", function () { selH = i; sync(); });
    bh.push(b); r2.appendChild(b);
  });
  function sync() {
    bs.forEach(function (b, i) { b.classList.toggle("sel", i === selS); });
    bh.forEach(function (b, i) { b.classList.toggle("sel", i === selH); });
  }
  sc.appendChild(r1); sc.appendChild(el("div", "lbl2", "Hình bản đồ")); sc.appendChild(r2);
  sc.appendChild(btn("▶ Chơi!", "go big", function () {
    var z = E.sizes[selS];
    startGame({ mode: "endless", endless: { w: z[0], h: z[1], shape: E.shapes[selH], seed: 1 + Math.floor(Math.random() * 999999999) } });
  }));
  sync(); m.appendChild(sc);
}
function scrWords(m) {
  m.appendChild(shead("Sổ từ của bé"));
  var sc = el("div", "sbody"), p = P(), names = Object.keys(LH.WORDS), got = 0;
  names.forEach(function (w) { if (p.words[w]) got++; });
  sc.appendChild(el("div", "note", "Đã học " + got + "/" + names.length + " từ. Chạm vào từ để nghe."));
  var grid = el("div", "wgrid");
  names.forEach(function (w) {
    var k = LH.WORDS[w], has = !!p.words[w];
    var c = el("button", "wtile" + (has ? " got" : ""));
    c.appendChild(el("div", "wti", has ? k.icon : "❔"));
    c.appendChild(el("div", "wtw", has ? w : w.replace(/./g, "? ").trim()));
    c.appendChild(el("div", "wtv", has ? k.vi : (k.kind === "blueprint" ? "Bản vẽ" : "Nguyên tố")));
    if (has) { var n = p.wordbook[w]; if (n) c.appendChild(el("div", "wtn", "×" + n)); on(c, function () { say(w); }); } else c.disabled = true;
    grid.appendChild(c);
  });
  sc.appendChild(grid); m.appendChild(sc);
}
// ---------- Âm thanh: bật/tắt nhanh ----------
function applySound() {
  var st = P().settings, m = !!st.muted;
  acall("setVolume", { music: m ? 0 : st.music, sfx: m ? 0 : st.sfx, voice: (m || st.voice === false) ? 0 : 1 });
}
function soundIcon() { return P().settings.muted ? "🔇" : "🔊"; }
function toggleMute() {
  var st = P().settings; st.muted = !st.muted; saveProfile(); applySound();
  if (!st.muted) emit("click");
  ui.toast(st.muted ? "Đã tắt âm thanh" : "Đã bật âm thanh", "info");
  refreshSoundBtns();
}
function refreshSoundBtns() {
  var list = document.querySelectorAll(".snd-btn");
  for (var i = 0; i < list.length; i++) list[i].textContent = soundIcon();
}
ui.toggleMute = toggleMute; ui.applySound = applySound;
function fmtClock(ms) { if (!ms) return ""; var d = new Date(ms), h = d.getHours(), m = d.getMinutes(); return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m; }
function saveNow(quiet) {
  var r = wcall("save");
  if (r && r.ok) { if (!quiet) ui.toast("💾 Đã lưu game lúc " + fmtClock(r.at), "good"); return true; }
  if (!quiet) ui.toast("Không lưu được (màn đã kết thúc?)", "bad");
  return false;
}
function canExitApp() { return !!(window.AndroidApp && typeof window.AndroidApp.exit === "function"); }

function buildOptions(box, onChange) {
  var s = P().settings;
  function slider(label, key) {
    var row = el("div", "orow");
    row.appendChild(el("div", "olab", label));
    var r = document.createElement("input"); r.type = "range"; r.min = 0; r.max = 100; r.value = Math.round(s[key] * 100);
    r.className = "slider";
    r.addEventListener("input", function () {
      s[key] = r.value / 100; applySound(); val.textContent = r.value + "%";
    });
    r.addEventListener("change", function () { saveProfile(); if (key === "sfx") emit("click"); });
    var val = el("div", "oval", r.value + "%");
    row.appendChild(r); row.appendChild(val); box.appendChild(row);
  }
  slider("🎵 Nhạc nền", "music"); slider("🔔 Hiệu ứng", "sfx");
  var row = el("div", "orow");
  row.appendChild(el("div", "olab", "🔊 Giọng đọc"));
  var t = btn(s.voice !== false ? "BẬT" : "TẮT", s.voice !== false ? "go chip" : "chip", function () {
    s.voice = !(s.voice !== false); saveProfile(); applySound(); t.textContent = s.voice ? "BẬT" : "TẮT"; t.className = "btn " + (s.voice ? "go chip" : "chip");
    if (s.voice) acall("say", "HELLO");
  });
  row.appendChild(t); box.appendChild(row);
  var row2 = el("div", "orow");
  row2.appendChild(el("div", "olab", "🔇 Tắt hết âm thanh"));
  var t2 = btn(s.muted ? "ĐANG TẮT" : "KHÔNG", s.muted ? "red chip" : "chip", function () {
    toggleMute(); t2.textContent = P().settings.muted ? "ĐANG TẮT" : "KHÔNG"; t2.className = "btn " + (P().settings.muted ? "red chip" : "chip");
  });
  row2.appendChild(t2); box.appendChild(row2);
}
function scrOptions(m) {
  m.appendChild(shead("Tùy chọn"));
  var sc = el("div", "sbody narrow"); buildOptions(sc); m.appendChild(sc);
}
var HOW = [
  ["🔤", "Đi nhặt chữ cái rơi trên bản đồ. Chạm vào ô để anh hùng đi tới."],
  ["📖", "Gom đủ chữ rồi mở Sổ từ, bấm Ghép và chạm các chữ theo đúng thứ tự."],
  ["🌲", "Chặt cây, đào đá để có nguyên liệu. Từ vừa học mở thêm công trình mới."],
  ["🏗", "Bấm Xây, chọn công trình rồi chạm ô để đặt. Hết giờ dựng thành là địch tới!"],
  ["🗼", "Tháp, lính và bẫy tự bảo vệ thành. Nhớ xem bảng Tình báo để biết địch sắp tới."],
  ["⭐", "Giữ lõi thành còn nhiều máu để được 3 sao. Hô xung phong (Space) giúp làm chậm địch."]
];
function howList(box) {
  HOW.forEach(function (h) {
    var r = el("div", "hrow"); r.appendChild(el("div", "hico", h[0])); r.appendChild(el("div", "htxt", h[1])); box.appendChild(r);
  });
}
function scrHow(m) { m.appendChild(shead("Cách chơi")); var sc = el("div", "sbody narrow"); howList(sc); m.appendChild(sc); }

// ---------- Vào màn ----------
function startGame(opts) {
  lastOpts = opts; resultShown = false; clearTimeout(resultTimer); pauseReasons = {};
  closePanel(true); stopPlacing();
  wcall("newGame", opts);
  showHUD();
  if (S()) S().paused = false;
  introCard(opts);
}
function showHUD() {
  mode = "game"; delete pauseReasons.menu;
  layers.menu.classList.add("hide");
  layers.hud.classList.remove("hide");
  var s = S(); if (s) { s.paused = false; var any = false; for (var k in pauseReasons) { any = true; break; } s.paused = any; }
  if (s && s.hero) { rcall("follow", true); rcall("centerOn", s.hero.x, s.hero.y); }
  acall("music", s && s.phase === "siege" ? "siege" : "build");
  cache = {}; dirty = true; resizeMini(); updateHud(s);
}
ui.showHUD = showHUD;
ui.showMenu = showMenu;
ui.inGame = function () { return mode === "game"; };
ui.startGame = startGame;
function toMenu() {
  var s = S();
  var saved = false;
  if (s && mode === "game" && s.phase !== "won" && s.phase !== "lost") saved = saveNow(true);
  closePanel(true); stopPlacing(); acall("resumeAll"); showMenu("main");
  if (saved) ui.toast("💾 Đã lưu. Bấm Chơi tiếp để chơi tiếp màn này.", "good");
}
function introCard(opts) {
  var s = S(); if (!s) return;
  var camp = opts && opts.mode === "campaign", tut = s.mode === "tutorial";
  var title = tut ? "🎓 Tập xây thành" : camp && s.level ? "Màn " + s.level.id + ": " + s.level.name : "Chế độ Vô tận";
  setPause("intro", true);
  openPanel("intro", {
    title: title, cls: "narrow", closable: false,
    onClose: function () { setPause("intro", false); },
    render: function (b) {
      var m = s.map || {};
      if (tut) {
        b.appendChild(el("div", "note", "Không có quân địch, không tính giờ. Khung hướng dẫn ở đáy màn và mũi tên hồng sẽ chỉ từng việc: nhặt chữ, ghép từ, chặt cây, đập đá, nâng Trại lên Đồn, nung gạch, rồi xây Lâu đài."));
        b.appendChild(el("div", "note", "🎁 Làng tặng sẵn 2 thép và 2 thủy tinh để làm cổng thành và mái vòm."));
        b.appendChild(el("div", "lbl2", "9 từ sẽ học (theo thứ tự xây)"));
        var ch = el("div", "chips");
        (s.levelWords.required || []).forEach(function (w) { ch.appendChild(btn(wInfo(w).icon + " " + w, "chip", function () { say(w); })); });
        b.appendChild(ch);
        return;
      }
      b.appendChild(el("div", "note", "Bản đồ " + (m.w || "?") + "×" + (m.h || "?") + " · " + (SHAPE_NAMES[m.shape] || "")));
      var lw = s.levelWords || {};
      if (camp || (lw.required && lw.required.length)) {
        b.appendChild(el("div", "lbl2", "Từ cần tìm"));
        (lw.required || (s.level && s.level.words) || []).forEach(function (w) { b.appendChild(introWord(w)); });
      } else {
        b.appendChild(el("div", "note", "Giữ thành qua càng nhiều đợt càng tốt. Dựng thành trong " + LH.fmtTime(s.buildLeft || 300) + "!"));
      }
      if (lw.review && lw.review.length) {
        b.appendChild(el("div", "lbl2", "Thẻ ôn tập (ghép lại để được thưởng gấp đôi)"));
        lw.review.forEach(function (w) { b.appendChild(introWord(w)); });
      }
    },
    foot: function (f) { f.appendChild(btn(tut ? "Bắt đầu tập!" : "Bắt đầu!", "go big", function () { closePanel(); })); }
  });
}
function introWord(w) {
  var k = wInfo(w), r = el("div", "irow");
  r.appendChild(el("span", "iico", k.icon)); r.appendChild(el("span", "iw", w)); r.appendChild(el("span", "iv", k.vi));
  var s = btn("🔊", "round sm", function () { say(w); }); r.appendChild(s);
  return r;
}

// ---------- Khung HUD ----------
function buildDom() {
  root = $("ui");
  root.innerHTML =
    '<div id="menu" class="layer"></div>' +
    '<div id="hudL" class="layer hide">' +
      '<div id="topbar">' +
        '<div class="tb-hp"><span class="ico">🏰</span><div class="bar hp"><i></i><b></b></div></div>' +
        '<div class="timer"></div>' +
        '<div class="tb-grow"><div class="bar grow"><i></i><b></b></div></div>' +
        '<button class="btn go" id="readyBtn"></button>' +
        '<button class="btn round snd-btn" id="sndBtn" title="Bật/tắt âm thanh (M)"></button>' +
        '<button class="btn round" id="pauseBtn" title="Tạm dừng (P)">⏸</button>' +
      '</div>' +
      '<div id="resBar"></div>' +
      '<div id="pinned" class="hide"></div>' +
      '<div id="guide" class="hide"><b class="g-step"></b><span class="g-text"></span><button class="btn round sm g-x" title="Tắt hướng dẫn">✕</button></div>' +
      '<div id="intel" class="hide"></div>' +
      '<div id="vocab" class="hide"></div>' +
      '<div id="bl">' +
        '<div id="miniWrap"><canvas id="mini"></canvas><button class="btn round sm" id="miniToggle">▾</button></div>' +
        '<button class="btn home" id="homeBtn"><span>🏠 Về thành</span><i class="ring"></i></button>' +
      '</div>' +
      '<div id="lettersBar"></div>' +
      '<div id="actions"></div>' +
      '<div id="placeHint" class="hide"></div>' +
      '<div id="placeConfirm" class="hide"></div>' +
    '</div>' +
    '<div id="modal" class="layer"></div>' +
    // bản 1.6: lớp làm tối, chừa lỗ sáng ở đích và chỗ cần bấm
    '<div id="spot" class="layer hide"><canvas id="spotCv"></canvas>' +
      '<div id="spotTip"><span class="st-hand">👆</span><span class="st-t"></span></div></div>' +
    '<div id="toast"></div>' +
    '<div id="rotate"><div><div class="rot-ico">📱↻</div>Xoay ngang máy để chơi nhé!</div></div>';
  layers.menu = $("menu"); layers.hud = $("hudL"); layers.modal = $("modal"); layers.toast = $("toast");
  spot.root = $("spot"); spot.cv = $("spotCv"); spot.tip = $("spotTip"); spot.tipT = spot.tip.querySelector(".st-t");
  var tb = $("topbar");
  hud.hpFill = tb.querySelector(".tb-hp i"); hud.hpTxt = tb.querySelector(".tb-hp b");
  hud.timer = tb.querySelector(".timer");
  hud.growWrap = tb.querySelector(".tb-grow"); hud.growFill = tb.querySelector(".tb-grow i"); hud.growTxt = tb.querySelector(".tb-grow b");
  hud.ready = $("readyBtn"); hud.pause = $("pauseBtn");
  hud.vocab = $("vocab");
  hud.res = $("resBar"); hud.pinned = $("pinned"); hud.intel = $("intel"); hud.letters = $("lettersBar"); hud.actions = $("actions");
  hud.mini = $("mini"); hud.miniWrap = $("miniWrap"); hud.miniToggle = $("miniToggle"); hud.home = $("homeBtn"); hud.homeRing = hud.home.querySelector(".ring");
  hud.hint = $("placeHint"); hud.confirm = $("placeConfirm");
  hud.guide = $("guide"); hud.gStep = hud.guide.querySelector(".g-step"); hud.gText = hud.guide.querySelector(".g-text"); hud.gKey = ""; hud.gBtn = null;
  on(hud.guide.querySelector(".g-x"), function () { wcall("guideOff"); dirty = true; });
  hud.resEls = {}; hud.letEls = {}; hud.readyMode = "";

  on(hud.ready, function () { if (hud.readyMode === "ready") confirmReady(); else if (hud.readyMode === "call") wcall("callWave"); dirty = true; });
  on(hud.pause, function () { openPause(); });
  hud.snd = $("sndBtn"); hud.snd.textContent = soundIcon(); on(hud.snd, function () { toggleMute(); });
  on(hud.home, function () { wcall("heroHome"); });
  on(hud.miniToggle, function () {
    hud.miniWrap.classList.toggle("collapsed");
    hud.miniToggle.textContent = hud.miniWrap.classList.contains("collapsed") ? "▸" : "▾";
  });
  hud.mini.addEventListener("pointerdown", function (e) {
    e.stopPropagation(); e.preventDefault();
    var r = hud.mini.getBoundingClientRect();
    var t = rcall("minimapToTile", (e.clientX - r.left) * (hud.mini.width / r.width), (e.clientY - r.top) * (hud.mini.height / r.height));
    if (t) { click(); wcall("heroGo", Math.floor(t.x), Math.floor(t.y)); rcall("follow", true); }
  });
  hud.mini.addEventListener("touchstart", function (e) { e.stopPropagation(); }, { passive: true });

  // Các nút tròn góc dưới phải
  function abtn(id, icon, label, fn) {
    var b = el("button", "btn round act"); b.id = id;
    b.appendChild(el("span", "ai", icon)); b.appendChild(el("span", "al", label));
    b.appendChild(el("i", "ring")); b.appendChild(el("em", "badge hide"));
    on(b, fn); hud.actions.appendChild(b); return b;
  }
  hud.bWords = abtn("bWords", "📖", "Sổ từ", function () { openWordbook(); });
  hud.bBuild = abtn("bBuild", "🏗", "Xây", function () { var g = S() && S().guide; if (g && g.button === "bBuild" && g.tab) buildTab = g.tab; openBuild(); });
  hud.bCraft = abtn("bCraft", "🔨", "Chế", function () { var g = S() && S().guide; openCraft(g && g.button === "bCraft" && g.tab ? g.tab : null); });
  hud.bInv = abtn("bInv", "🎒", "Kho", function () { openInventory(); });
  hud.bShout = abtn("bShout", "📣", "Hô!", function () { wcall("heroShout"); });
  hud.bBell = abtn("bBell", "🔔", "Chuông", function () { wcall("bell"); });
  hud.bWords.badgeEl = hud.bWords.querySelector(".badge");
  hud.bShout.ringEl = hud.bShout.querySelector(".ring");
  hud.bBell.ringEl = hud.bBell.querySelector(".ring");
  hud.bBell.classList.add("hide");
  on(hud.hint, function () { });
  var pc = hud.confirm;
  pc.appendChild(el("div", "pc-msg"));
  var row = el("div", "pc-row");
  var okB = btn("✓", "round go big", function () { confirmPlace(); }); okB.id = "pcOk";
  var noB = btn("✕", "round red big", function () { stopPlacing(); });
  row.appendChild(okB); row.appendChild(noB); pc.appendChild(row);
  pc.appendChild(el("i", "pc-arrow"));
  hud.pcMsg = pc.firstChild; hud.pcOk = okB;
}
var root;

// ---------- Cập nhật HUD (chỉ ghi DOM khi đổi) ----------
function resizeMini() {
  var w = hud.mini; if (!w) return;
  var vw = window.innerWidth, vh = window.innerHeight;
  var mh = Math.round(LH.clamp(vh * 0.2, 56, 120)), mw = Math.round(mh * 1.4);
  if (w.width !== mw || w.height !== mh) { w.width = mw; w.height = mh; }
  w.style.width = mw + "px"; w.style.height = mh + "px";
}
function drawMini() {
  if (hud.miniWrap.classList.contains("collapsed")) return;
  var c = hud.mini, g = c.getContext("2d");
  g.clearRect(0, 0, c.width, c.height);
  rcall("drawMinimap", g, c.width, c.height);
}
function updateGuide(s) {
  var g = s.guide, key = g ? g.step + "|" + g.text + "|" + g.button : "";
  if (key === hud.gKey) return;
  hud.gKey = key;
  setShow(hud.guide, !!g);
  if (hud.gBtn) { hud.gBtn.classList.remove("guide-pulse"); hud.gBtn = null; }
  if (!g) return;
  hud.gStep.textContent = "Bước " + g.step + "/" + g.total;
  hud.gText.textContent = g.text;
  var map = { bWords: hud.bWords, bBuild: hud.bBuild, bCraft: hud.bCraft, bShout: hud.bShout, ready: hud.ready, home: hud.home };
  var b = g.button ? map[g.button] : null;
  if (b) { b.classList.add("guide-pulse"); hud.gBtn = b; }
}
function updateHud(s) {
  if (!s) return;
  updateGuide(s);
  var core = s.core, hp = core ? core.hp : 0, mhp = core ? core.maxHp : 1, ph = s.phase;
  setW(hud.hpFill, 100 * hp / (mhp || 1)); setText(hud.hpTxt, Math.ceil(hp) + "/" + Math.ceil(mhp));
  setCls(hud.hpFill.parentNode, "low", hp / (mhp || 1) < 0.35);
  var wc = s.waveCount, wtxt = isFinite(wc) && wc ? s.wave + "/" + wc : String(s.wave);
  var t = "";
  if (s.mode === "tutorial" && ph === "build") t = "🎓 Tập xây · " + ((LH.CORE_LEVELS[s.coreLevel] || {}).name || "") + (s.guide ? " · Bước " + s.guide.step + "/" + s.guide.total : "");
  else if (ph === "build") t = "🔨 Dựng thành " + LH.fmtTime(s.buildLeft);
  else if (ph === "warning") t = "⚠ Địch tới sau " + LH.fmtTime(s.warnLeft);
  else if (ph === "siege") t = "⚔ Đợt " + wtxt;
  else if (ph === "break") t = "☕ Nghỉ " + LH.fmtTime(s.breakLeft) + " · Đợt " + wtxt;
  else if (ph === "won") t = "🎉 Thắng!"; else if (ph === "lost") t = "Thua rồi";
  setText(hud.timer, t); setCls(hud.timer, "alert", ph === "warning");
  var st = s.stats || {}, th = st.threshold || (s.level && s.level.threshold) || 0, mpt = st.mpt || 0;
  setShow(hud.growWrap, th > 0 && isFinite(th) && mode === "game");
  if (th > 0 && isFinite(th)) { setW(hud.growFill, 100 * mpt / th); setText(hud.growTxt, "Phát triển " + Math.round(mpt) + "/" + th); setCls(hud.growFill.parentNode, "full", mpt >= th); }
  // nút Sẵn sàng / Gọi đợt
  var m = "", lab = "";
  if (s.mode === "tutorial") { m = ""; }
  // màn 1: chưa xây đủ 3 tháp theo hướng dẫn thì giấu nút Sẵn sàng, bé khỏi bấm nhầm (bản 1.5)
  else if (ph === "build" && s.mode === "campaign" && s.levelIndex === 0 && s.guide && s.guide.step < 7) { m = ""; }
  else if (ph === "build") { m = "ready"; var bn =Math.min(3, Math.floor((s.buildLeft || 0) / 30) * ((LH.RULES && LH.RULES.readyBonusPer30s) || 1)); lab = "Sẵn sàng!" + (bn > 0 ? " +" + bn + " chữ" : ""); }
  else if (ph === "break") { m = "call"; lab = "Gọi đợt ngay (+1 chữ)"; }
  hud.readyMode = m; setShow(hud.ready, !!m); setText(hud.ready, lab);
  setShow(hud.bBell, ph === "siege" || ph === "break");
  // tài nguyên
  var iv = s.inv || {}, key;
  var keys = []; for (key in LH.RES) keys.push(key); for (key in LH.MAT) keys.push(key);
  keys.forEach(function (k) {
    var v = iv[k] || 0, e = hud.resEls[k];
    if (!e && v > 0) {
      e = el("div", "rchip"); e.appendChild(el("span", "ci", iconOf(k))); e._n = el("span", "cn", "0"); e.appendChild(e._n); e.title = nameOf(k);
      on(e, function () { ui.toast(iconOf(k) + " " + nameOf(k) + ": " + invN(k), "info"); }); // chạm để biết tên (bản 1.5)
      hud.resEls[k] = e; hud.res.appendChild(e);
    }
    if (e) { setShow(e, v > 0); setText(e._n, String(v)); }
  });
  // túi chữ
  var lt = iv.letters || {};
  ALPHA.forEach(function (ch) {
    var v = lt[ch] || 0, e = hud.letEls[ch];
    if (!e && v > 0) {
      e = el("button", "lchip"); e.appendChild(el("b", "", ch)); e._n = el("i", "", "1");
      e.appendChild(e._n); (function (c) { on(e, function () { say(c); }); })(ch);
      e.style.background = LCOL[ch.charCodeAt(0) % LCOL.length];
      hud.letEls[ch] = e; hud.letters.appendChild(e);
    }
    if (e) { setShow(e, v > 0); setText(e._n, v > 1 ? "×" + v : ""); }
  });
  // từ ghim
  var pin = s.pinned, pinOk = false;
  if (pin) {
    var wi = wcall("wordInfo", pin);
    if (wi) {
      pinOk = true;
      var sig = pin + (wi.have || []).join("");
      if (hud.pinned._sig !== sig) {
        hud.pinned._sig = sig; clear(hud.pinned);
        hud.pinned.appendChild(el("span", "pin-ico", wi.icon || wInfo(pin).icon));
        for (var i = 0; i < pin.length; i++) {
          var have = wi.have ? wi.have[i] : false, c = el("span", "pl " + (have ? "on" : "off"), have ? pin.charAt(i) : "_");
          if (have) c.style.background = LCOL[i % LCOL.length];
          hud.pinned.appendChild(c);
        }
      }
    }
  }
  if (!pinOk) hud.pinned._sig = "";
  setShow(hud.pinned, pinOk);
  // chấm đỏ Sổ từ
  var wl = wcall("wordList") || [], rd = 0;
  for (var j = 0; j < wl.length; j++) if (wl[j].state === "ready") rd++;
  setShow(hud.bWords.badgeEl, rd > 0); setText(hud.bWords.badgeEl, String(rd));
  updateIntel(s);
  updateVocab(s, wl);
  updateInsets();
  if ((ph === "won" || ph === "lost") && !resultShown && mode === "game") scheduleResult();
  hud.pause.disabled = (ph === "won" || ph === "lost");
}
// Dải chữ lớn khi nâng thành (bản 1.7)
// bản 1.8: dải chữ lớn khi khí cụ hóa đời mới
function showEvoBanner(d) {
  if (mode !== "game" || !root || !d) return;
  var old = root.querySelector(".corebn"); if (old) old.parentNode.removeChild(old);
  if (layers.toast) clear(layers.toast); bannerUntil = Date.now() + 2600;
  var b = el("div", "corebn");
  b.appendChild(el("div", "cb-rays"));
  b.appendChild(el("div", "cb-t", bIcon(d.to) + " " + String(d.name || "").toUpperCase() + "!"));
  b.appendChild(el("div", "cb-s", bName(d.from) + " đã hóa thành " + d.name + ", bắn xa và mạnh hơn!"));
  root.appendChild(b);
  setTimeout(function () { b.classList.add("out"); }, 2400);
  setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 3000);
}
function showCoreBanner(d) {
  if (mode !== "game" || !root) return;
  var old = root.querySelector(".corebn"); if (old) old.parentNode.removeChild(old);
  if (layers.toast) clear(layers.toast); bannerUntil = Date.now() + 2800; // thông báo nhỏ không đè lên dải chữ
  var b = el("div", "corebn");
  b.appendChild(el("div", "cb-rays"));
  b.appendChild(el("div", "cb-t", "🏰 " + String(d.name || "").toUpperCase() + "!"));
  b.appendChild(el("div", "cb-s", d.grew ? "Thành lớn hơn, có tường vây mới, lãnh thổ rộng ra!" : "Thành mạnh hơn, lãnh thổ rộng ra!"));
  root.appendChild(b);
  setTimeout(function () { b.classList.add("out"); }, 2600);
  setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 3200);
}
// Hỏi lại trước khi gọi địch sớm (bản 1.5): bấm nhầm một lần là mất trọn thời gian xây
function confirmReady() {
  var s = S(); if (!s) return;
  var g = s.guide;
  if ((s.buildLeft || 0) < 60 || s.endlessBuild || (g && g.button === "ready")) { wcall("ready"); dirty = true; return; }
  var guns = s.buildings.filter(function (b) { var d = LH.BUILDINGS[b.type]; return d && d.gun; }).length;
  setPause("ready", true);
  openPanel("ready", {
    title: "⚔ Gọi quân địch tới ngay?", cls: "narrow",
    onClose: function () { setPause("ready", false); },
    render: function (b) {
      b.appendChild(el("div", "tut-done", "Em còn " + LH.fmtTime(s.buildLeft) + " để xây thành."));
      b.appendChild(el("div", "note" + (guns ? "" : " warn"), guns ? "Thành đang có " + guns + " công trình bắn địch." : "⚠ Thành chưa có tháp canh nào! Địch tới sẽ phá thành."));
      b.appendChild(el("div", "note", "Nếu gọi bây giờ, địch tới sau 30 giây và em được thưởng vài chữ."));
    },
    foot: function (f) {
      var row = el("div", "frow");
      row.appendChild(btn("🔨 Xây tiếp", "go big", function () { closePanel(); }));
      row.appendChild(btn("⚔ Gọi địch", "big red", function () { closePanel(); wcall("ready"); dirty = true; }));
      f.appendChild(row);
    }
  });
}
// Ghép từ này có lấy mất chữ của từ đang ghim theo hướng dẫn không (bản 1.5)
function stealsFrom(w) {
  var s = S(); if (!s || !s.guide || !s.pinned || s.pinned === w) return null;
  var pw = s.pinned, pi = wcall("wordInfo", pw); if (!pi || pi.state === "learned") return null;
  var L = inv().letters || {}, need = {}, inW = {}, i, lost = [];
  for (i = 0; i < pw.length; i++) need[pw[i]] = (need[pw[i]] || 0) + 1;
  for (i = 0; i < w.length; i++) inW[w[i]] = (inW[w[i]] || 0) + 1;
  for (var c in need) {
    if (!inW[c]) continue;
    var have = L[c] || 0, before = Math.min(have, need[c]), after = Math.min(Math.max(0, have - inW[c]), need[c]);
    if (after < before) lost.push(c);
  }
  return lost.length ? { word: pw, letters: lost } : null;
}
function stealToast(st) { ui.toast("Khoan đã! Chữ " + st.letters.join(", ") + " đang để ghép " + st.word + ". Ghép " + st.word + " trước nhé!", "bad"); }
function ringDeg(node, ratio) {
  var d = Math.round(LH.clamp(ratio, 0, 1) * 60) * 6;
  if (node._d !== d) { node._d = d; node.style.background = d > 0 ? "conic-gradient(rgba(40,24,10,.7) " + d + "deg, rgba(0,0,0,0) 0)" : "none"; }
}
function updateRings() {
  var s = S(); if (!s) return;
  var R = LH.RULES, h = s.hero || {};
  ringDeg(hud.bShout.ringEl, (h.shoutCd || 0) / R.shout.cooldown);
  ringDeg(hud.homeRing, (h.homeCd || 0) / R.homeCooldown);
  setText(hud.home.firstChild, (h.homeCd || 0) > 0.05 ? "🏠 " + Math.ceil(h.homeCd) + "s" : "🏠 Về thành");
  ringDeg(hud.bBell.ringEl, s.bell ? (s.bell.cd || 0) / R.bellCooldown : 0);
}
// Bảng từ vựng nổi bên phải bản đồ (bản 1.3): hình, nghĩa, dùng để làm gì, chữ ở đâu
function vocabTap(w) {
  var s = S(); if (!s) return;
  var wi = wcall("wordInfo", w); if (!wi) return;
  say(w);
  if (wi.state === "ready") { var st = stealsFrom(w); if (st) { stealToast(st); return; } openSpell(w); return; }
  if (wi.state === "missing") {
    if (s.guide) { ui.toast(w + " = " + (wi.vi || wInfo(w).vi) + (wInfo(w).hint ? " · chữ ở " + wInfo(w).hint : ""), "info"); return; }
    if (s.pinned !== w) wcall("pin", w);
    var miss = 0; for (var i = 0; i < wi.have.length; i++) if (!wi.have[i]) miss++;
    ui.toast("📌 Đã ghim " + w + ": còn thiếu " + miss + " chữ, đi tìm nhé!", "info");
  }
  dirty = true;
}
function vocabRow(w) {
  var info = wInfo(w.word), steal = w.state === "ready" ? stealsFrom(w.word) : null;
  var r = el("div", "vrow st-" + (steal ? "wait" : w.state) + (w.pinned ? " pin" : ""));
  r.appendChild(el("div", "vico", w.icon || info.icon));
  var mid = el("div", "vmid"), tl = el("div", "vtl");
  for (var i = 0; i < w.word.length; i++) {
    var h = w.have ? w.have[i] : false, t = el("span", "vt " + (h ? "on" : "off"), h ? w.word.charAt(i) : "_");
    if (h && w.state !== "learned") t.style.background = LCOL[i % LCOL.length];
    tl.appendChild(t);
  }
  if (w.pinned) tl.appendChild(el("span", "vpin", "📌"));
  mid.appendChild(tl);
  var l2 = el("div", "vl2"); l2.appendChild(el("b", "", w.vi || info.vi));
  if (info.use) l2.appendChild(document.createTextNode(" · " + info.use));
  mid.appendChild(l2);
  var tip;
  if (steal) tip = "⏳ Để sau: ghép " + steal.word + " trước";
  else if (w.state === "ready") tip = "✋ Đủ chữ! Chạm để ghép";
  else if (w.state === "learned") tip = "✓ Đã học";
  else if (info.kind === "element" && info.hint) tip = "🔍 Chữ ở: " + info.hint;
  else tip = "🔍 Chữ rải rác, trong rương, NPC";
  mid.appendChild(el("div", "vl3", tip));
  r.appendChild(mid);
  on(r, function () { vocabTap(w.word); });
  return r;
}
function updateVocab(s, wl) {
  var v = hud.vocab, show = mode === "game" && s.phase !== "warning" && s.phase !== "won" && s.phase !== "lost" && wl.length > 0;
  setShow(v, show);
  if (!show) { v._sig = ""; setInset(0); return; }
  var hide = !!P().settings.vocabHide;
  var sig = (hide ? "H" : "S") + "|" + s.pinned + (s.guide ? JSON.stringify(s.inv.letters) : ""), i;
  for (i = 0; i < wl.length; i++) sig += "|" + wl[i].word + wl[i].state + (wl[i].have || []).join("");
  if (v._sig === sig) return;
  v._sig = sig; clear(v);
  setCls(v, "collapsed", hide);
  var head = el("button", "vhead");
  head.appendChild(el("span", "vtt", "📋 Từ vựng"));
  var nd = 0; for (i = 0; i < wl.length; i++) if (wl[i].state !== "learned") nd++;
  head.appendChild(el("i", "vcnt", nd ? "còn " + nd + " từ" : "xong ✓"));
  head.appendChild(el("b", "vtog", hide ? "▸" : "▾"));
  on(head, function () { var st = P().settings; st.vocabHide = !st.vocabHide; saveProfile(); v._sig = ""; dirty = true; });
  v.appendChild(head);
  if (hide) { setInset(0); return; }
  var list = el("div", "vlist");
  // đủ chữ lên trước; từ đã học gom một dòng ở cuối cho gọn
  var order = wl.filter(function (w) { return w.state === "ready" && !stealsFrom(w.word); }).concat(wl.filter(function (w) { return w.state === "ready" && stealsFrom(w.word); })).concat(wl.filter(function (w) { return w.state === "missing"; }));
  order.forEach(function (w) { list.appendChild(vocabRow(w)); });
  var dn = wl.filter(function (w) { return w.state === "learned"; });
  if (dn.length) {
    var d = el("div", "vdone");
    d.appendChild(el("span", "", "✓ Đã học: "));
    dn.forEach(function (w) { var b = el("button", "vdw", (w.icon || wInfo(w.word).icon) + " " + w.word); on(b, function () { say(w.word); ui.toast(w.word + " = " + (w.vi || wInfo(w.word).vi), "info"); }); d.appendChild(b); });
    list.appendChild(d);
  }
  v.appendChild(list);
  setInset(v.offsetWidth + 12);
}
// ---------- Làm tối màn hình, chừa lỗ sáng ở đích và chỗ cần bấm (bản 1.6) ----------
// Chỉ bật khi có hướng dẫn (Tập xây thành, màn 1) và đang ở pha xây. Lớp này không chặn chạm.
var spot = { key: "", on: false };
var BTN_TIP = { bWords: "Đủ chữ rồi! Bấm Sổ từ để ghép", bCraft: "Bấm Chế", bBuild: "Bấm Xây", home: "Bấm Về thành để về căn cứ", ready: "Bấm Sẵn sàng" };
var BTN_EL = { bWords: "bWords", bCraft: "bCraft", bBuild: "bBuild", home: "homeBtn", ready: "readyBtn" };
function spotOn(s) { return !!s && !s.guideOff && s.phase === "build" && (s.mode === "tutorial" || (s.mode === "campaign" && s.levelIndex === 0)); }
function rOf(node, pad) {
  if (!node) return null; var r = node.getBoundingClientRect(); if (!r.width || !r.height) return null;
  pad = pad == null ? 6 : pad;
  return { x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2, rad: Math.min(16, (r.height + pad * 2) / 2) };
}
function cOf(x, y, r) { return { x: x - r, y: y - r, w: r * 2, h: r * 2, rad: r }; }
function visPt(p, m) {
  var R = LH.render; m = m || 0;
  return p.x > m && p.x < window.innerWidth - ((R && R.insetR) || 0) - m && p.y > ((R && R.insetT) || 0) + m && p.y < window.innerHeight - ((R && R.insetB) || 0) - m;
}
// ô gợi ý để đặt công trình: trong lãnh thổ, cách thành khoảng 3 ô, đang thấy trên màn hình
function placeSuggest() {
  var s = S(), p = placing; if (!s || !p) return null;
  if (p.sugg) { var c0 = wcall("canPlace", p.type, p.sugg.x, p.sugg.y); if (c0 && c0.ok) return p.sugg; }
  var c = s.core, sz = p.def ? p.def.size || 1 : 1, best = null, bd = 1e9;
  // công trình bắn địch: gợi ý phía cổng địch; trạm chế, nhà: gợi ý phía sau thành
  var gates = (s.map && s.map.gates) || [], guard = !!(p.def && (p.def.gun || p.def.cat === "defense"));
  function gateD(x, y) { var m = 1e9; for (var i = 0; i < gates.length; i++) m = Math.min(m, LH.dist(x, y, gates[i].x, gates[i].y)); return gates.length ? m : 0; }
  var g0 = gateD(c.x + c.size / 2, c.y + c.size / 2);
  for (var dy = -7; dy <= 7; dy++) for (var dx = -7; dx <= 7; dx++) {
    var x = Math.floor(c.x + c.size / 2) + dx, y = Math.floor(c.y + c.size / 2) + dy, cp = wcall("canPlace", p.type, x, y);
    if (!cp || !cp.ok) continue;
    var sc = rcall("tileToScreen", x + sz / 2, y + sz / 2); if (!sc || !visPt(sc, 60)) continue;
    var r = Math.sqrt(dx * dx + dy * dy), gd = gateD(x + sz / 2, y + sz / 2) - g0;
    var d = Math.abs(r - (guard ? 2.6 : 3.4)) + (guard ? 0.35 * gd : -0.12 * gd);
    // bản 1.8: tránh ô nằm khuất sau thành (thành lên Lâu đài 7×7 sẽ che mất khí cụ)
    var ccx = c.x + c.size / 2, ccy = c.y + c.size / 2;
    if (x + y + sz < ccx + ccy && Math.abs((x - y) - (ccx - ccy)) < 6.5) d += 4;
    if (d < bd) { bd = d; best = { x: x, y: y }; }
  }
  p.sugg = best; return best;
}
function spotSpec() {
  var s = S(); if (mode !== "game" || !spotOn(s)) return null;
  if (LH.render && LH.render.coreFxActive && LH.render.coreFxActive()) return null; // đang mừng nâng thành
  if (bannerUntil > Date.now() - 400) return null; // bản 1.8: đang hiện dải chữ mừng (nâng thành, hóa khí cụ) thì chưa làm tối
  var g = s.guide; if (!g) return null;
  var i;
  if (panel) {
    if (panel.kind === "spell") {
      if (!sp) return null;
      if (sp.done) { var cb = panel.pn.querySelector(".sp-msg .btn"); return cb ? { holes: [rOf(cb)], tip: "Bấm Tiếp tục", dim: 0.55 } : null; }
      var want = sp.word.charAt(sp.next), idx = -1;
      for (i = 0; i < sp.letters.length; i++) if (!sp.used[i] && sp.letters[i] === want) { idx = i; break; }
      if (idx < 0 || !sp.tiles[idx]) return null;
      return { holes: [rOf(sp.slots.length ? sp.slots[0].parentNode : null, 4), rOf(sp.tiles[idx], 5)], tip: "Chạm chữ " + want, dim: 0.5 };
    }
    if (!GUIDE_PANELS[panel.kind]) return null;
    var t = panel.body.querySelector(".guide-pulse"); if (!t) return null;
    return { holes: [rOf(t)], tip: "Bấm " + t.textContent.replace(/\s+/g, " ").trim(), dim: 0.55 };
  }
  if (placing) {
    if (!g.build || placing.type !== g.build) return null;
    if (placing.has && placing.ok && !hud.confirm.classList.contains("hide")) return { holes: [rOf(hud.pcOk, 6)], tip: "Bấm ✓ để xây " + placing.def.name, dim: 0.5 };
    var sg = placeSuggest(); if (!sg) return null;
    var sz = placing.def.size || 1, sc = rcall("tileToScreen", sg.x + sz / 2, sg.y + sz / 2), zr = LH.render.cam.zoom || 1;
    return { holes: [cOf(sc.x, sc.y, 24 + 20 * sz * zr)], tip: placing.has ? "Chỗ đó không xây được. Chạm vào ô sáng này" : "Chạm vào ô sáng để đặt " + placing.def.name, dim: 0.5 };
  }
  if (g.wait) return null;
  if (g.button && BTN_EL[g.button]) {
    var rb = rOf($(BTN_EL[g.button]), 6); if (!rb) return null;
    return { holes: [rb], tip: BTN_TIP[g.button], dim: 0.55 };
  }
  // bản 1.8: bước chạm vào khí cụ: đưa khí cụ ra giữa màn hình một lần (khỏi bị dải chữ phía trên che)
  if (g.bld && g.target && spot.cbld !== g.step + ":" + g.bld) { spot.cbld = g.step + ":" + g.bld; rcall("follow", false); rcall("centerOn", g.target.x, g.target.y); }
  if (g.target) {
    var h = s.hero; if ((h.path && h.path.length) || h.action) return null; // đang đi, đang làm thì thôi làm tối
    var p = rcall("tileToScreen", g.target.x, g.target.y), hp = rcall("tileToScreen", h.x, h.y), z = Math.max(0.8, LH.render.cam.zoom || 1);
    var holes = [cOf(hp.x, hp.y - 18, 32 * z)];
    if (visPt(p, 10)) { holes.push(cOf(p.x, p.y - (g.core || g.home ? 30 : g.bld ? 24 : 16), (g.core || g.home ? 62 : g.bld ? 50 : 42) * z)); return { holes: holes, tip: g.tip || "Chạm vào đây", dim: 0.5 }; }
    return { holes: holes, tip: "Đi theo mũi tên hồng", dim: 0.35 };
  }
  return null;
}
function rrect(c, h) {
  var x = h.x, y = h.y, w = h.w, hh = h.h, r = Math.max(0, Math.min(h.rad, w / 2, hh / 2));
  c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r); c.lineTo(x + w, y + hh - r); c.arcTo(x + w, y + hh, x + w - r, y + hh, r);
  c.lineTo(x + r, y + hh); c.arcTo(x, y + hh, x, y + hh - r, r); c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
}
// vẽ lớp tối bằng canvas (không dùng SVG mask: WebView có lúc không vẽ lại mask)
function drawSpot(hs, dim) {
  var cv = spot.cv, W = window.innerWidth, H = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + "px"; cv.style.height = H + "px"; }
  var c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  c.globalCompositeOperation = "source-over"; c.fillStyle = "rgba(12,6,24," + dim + ")"; c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = "destination-out"; c.fillStyle = "#000";
  hs.forEach(function (h) { rrect(c, h); c.fill(); });
  c.globalCompositeOperation = "source-over";
  var a = 0.55 + 0.45 * Math.abs(Math.sin(Date.now() / 300));
  c.strokeStyle = "rgba(255,213,79," + a.toFixed(2) + ")"; c.lineWidth = 4;
  hs.forEach(function (h) { rrect(c, h); c.stroke(); });
}
function hideSpot() { if (spot.root && spot.on) { spot.on = false; spot.key = ""; spot.root.classList.add("hide"); } }
function updateSpot() {
  if (!spot.root) return;
  var sp0 = null; try { sp0 = spotSpec(); } catch (e) { sp0 = null; }
  var hs = sp0 ? sp0.holes.filter(Boolean) : [];
  if (!hs.length) { hideSpot(); return; }
  if (!spot.on) { spot.on = true; spot.root.classList.remove("hide"); }
  drawSpot(hs, sp0.dim); // vẽ mỗi khung để vòng sáng nhấp nháy
  var key = sp0.tip + "|" + hs.map(function (h) { return Math.round(h.x) + "," + Math.round(h.y) + "," + Math.round(h.w) + "," + Math.round(h.h); }).join(";");
  if (key === spot.key) return;
  spot.key = key;
  setText(spot.tipT, sp0.tip);
  var a = hs[hs.length - 1], W = window.innerWidth, H = window.innerHeight;
  var tw = spot.tip.offsetWidth || 180, th = spot.tip.offsetHeight || 36;
  var x = LH.clamp(a.x + a.w / 2 - tw / 2, 6, W - tw - 6), y = a.y + a.h + 8, up = false;
  if (y + th > H - 4) { y = a.y - th - 8; up = true; }
  if (y < 4) { y = 4; up = false; }
  spot.tip.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
  setText(spot.tip.firstChild, up ? "👇" : "👆");
}
// Phần trên (thanh chữ ghim) và dưới (khung hướng dẫn) bị che: camera và mũi tên mép tránh ra (bản 1.5)
var insetN = 0;
function updateInsets() {
  var R = LH.render; if (!R) return;
  if ((insetN = (insetN + 1) % 8) !== 1) return;
  var H = window.innerHeight, t = 0, b = 0;
  if (mode === "game" && !layers.hud.classList.contains("placing")) {
    if (!hud.guide.classList.contains("hide")) { var r = hud.guide.getBoundingClientRect(); if (r.height) b = Math.max(0, Math.round(H - r.top + 4)); }
    if (!hud.pinned.classList.contains("hide")) { var r2 = hud.pinned.getBoundingClientRect(); if (r2.height) t = Math.round(r2.bottom + 4); }
    else t = 50;
  }
  R.insetT = t; R.insetB = b;
}
function setInset(px) { if (LH.render && LH.render.insetR !== px) LH.render.insetR = px; }
// Bảng Tình báo trước công thành
function updateIntel(s) {
  var show = s.phase === "warning";
  setShow(hud.intel, show);
  if (!show) { hud.intel._sig = ""; return; }
  var intel = scall("intel", s.wave) || [];
  var sig = s.wave + "|" + JSON.stringify(intel);
  if (hud.intel._sig !== sig) {
    hud.intel._sig = sig; clear(hud.intel);
    var h = el("div", "ih"); h.appendChild(el("span", "", "⚠ Tình báo · Đợt " + s.wave)); hud.intel._cd = el("b", "", ""); h.appendChild(hud.intel._cd);
    hud.intel.appendChild(h);
    var um = unlockMap();
    intel.forEach(function (it) {
      var E = LH.ENEMIES[it.type] || { name: it.type, color: "#888" };
      var r = el("div", "ir " + (it.have ? "ok" : "no"));
      var l1 = el("div", "il1"); var dot = el("span", "dot"); dot.style.background = E.color; l1.appendChild(dot);
      l1.appendChild(el("span", "in", E.name)); l1.appendChild(el("span", "ix", "×" + it.n)); l1.appendChild(el("span", "ick", it.have ? "✓" : "✗"));
      r.appendChild(l1);
      var tips = [];
      (it.counters || []).forEach(function (c) { if (um[c]) tips.push(bIcon(c) + " " + bName(c)); });
      r.appendChild(el("div", "il2", it.have ? "Đã có khí cụ khắc chế" : (tips.length ? "Nên xây: " + tips.join(", ") : "Cần học thêm từ để mở khí cụ")));
      hud.intel.appendChild(r);
    });
    if (!intel.length) hud.intel.appendChild(el("div", "il2", "Chuẩn bị phòng thủ nhé!"));
  }
  if (hud.intel._cd) setText(hud.intel._cd, LH.fmtTime(s.warnLeft));
}
function unlockMap() {
  var m = {}, bl = wcall("buildList");
  if (bl) bl.forEach(function (e) { m[e.type] = !!e.unlocked; });
  else for (var t in LH.BUILDINGS) m[t] = !LH.BUILDINGS[t].word || wordKnown(LH.BUILDINGS[t].word);
  return m;
}

// ---------- Tạm dừng ----------
function openPause() {
  if (mode !== "game" || !S()) return;
  if (panel && panel.kind === "pause") return;
  setPause("pause", true);
  acall("pauseAll");
  openPanel("pause", {
    title: "⏸ Tạm dừng", cls: "narrow",
    onClose: function () { setPause("pause", false); acall("resumeAll"); },
    render: function (b) {
      if (panel && panel.sub === "options") { buildOptions(b); b.appendChild(btn("‹ Quay lại", "", function () { panel.sub = null; renderPanel(); })); return; }
      var st0 = S(), over = st0 && (st0.phase === "won" || st0.phase === "lost");
      var col = el("div", "pgrid");
      var bt = btn("▶ Tiếp tục", "go big wide", function () { closePanel(); }); col.appendChild(bt);
      var sv = btn("💾 Lưu game", "blue big", function () { if (saveNow()) { renderPanel(); } });
      if (over) sv.disabled = true;
      col.appendChild(sv);
      col.appendChild(btn((P().settings.muted ? "🔇 Âm thanh: TẮT" : "🔊 Âm thanh: BẬT"), "big", function () { toggleMute(); renderPanel(); }));
      col.appendChild(btn("↻ Chơi lại", "big", function () { if (lastOpts) startGame(lastOpts); else if (S() && S().level) startGame({ mode: "campaign", levelIndex: levelIndex() }); }));
      col.appendChild(btn("⚙ Tùy chọn", "big", function () { panel.sub = "options"; renderPanel(); }));
      var st = S(); if (st && (st.mode === "tutorial" || (st.mode === "campaign" && st.levelIndex === 0)) && st.guideOff) col.appendChild(btn("🧭 Bật lại hướng dẫn", "big blue wide", function () { wcall("guideOn"); closePanel(); }));
      col.appendChild(btn("🚪 Lưu và thoát ra màn chính", "big red wide", function () { toMenu(); }));
      col.appendChild(el("div", "note center wide", (st0 && st0.savedAt ? "Lưu gần nhất lúc " + fmtClock(st0.savedAt) + ". " : "") + "Game tự lưu khi ghép từ, hết đợt, nâng cấp và khi thoát."));
      b.appendChild(col);
    }
  });
}

// ---------- Sổ từ trong màn ----------
function wlist() { return wcall("wordList") || []; }
function exSig() { return exMode ? ex.give.join("") + ":" + ex.want : ""; }
function sigWords() {
  var l = wlist(), s = S(), a = [s && s.pinned, exSig(), s && s.phase];
  for (var i = 0; i < l.length; i++) a.push(l[i].word + l[i].state + (l[i].have || []).join(""));
  if (exMode) a.push(JSON.stringify(inv().letters || {}));
  return a.join("|");
}
function openWordbook() {
  exMode = false; ex = { give: [], want: null };
  openPanel("words", { title: "📖 Sổ từ", cls: "wide", render: renderWords, sig: sigWords });
}
function letterSpans(word, have) {
  var d = el("div", "wletters");
  for (var i = 0; i < word.length; i++) {
    var h = have ? have[i] : false, c = el("span", "wl " + (h ? "on" : "off"), h ? word.charAt(i) : "?");
    d.appendChild(c);
  }
  return d;
}
function wordRow(w) {
  var info = w, name = info.word;
  var r = el("div", "wrow st-" + info.state);
  r.appendChild(el("div", "wico", info.icon || wInfo(name).icon));
  var mid = el("div", "wmid");
  mid.appendChild(letterSpans(name, info.have));
  var meaning = el("div", "wvi", (info.vi || wInfo(name).vi) + (wInfo(name).use ? " · " + wInfo(name).use : ""));
  mid.appendChild(meaning);
  var hint = "";
  if (info.state === "missing") hint = wInfo(name).hint ? "Tìm ở: " + wInfo(name).hint : "Tìm chữ rải rác, rương, NPC, Giếng chữ";
  else if (info.state === "ready") hint = stealsFrom(name) ? "Để sau: ghép " + S().pinned + " trước kẻo hết chữ." : "Đủ chữ rồi! Bấm Ghép.";
  else hint = "Đã học ✓";
  mid.appendChild(el("div", "whint", hint));
  r.appendChild(mid);
  var side = el("div", "wside");
  var s = S();
  var pb = btn("📌", "round sm" + (s && s.pinned === name ? " sel" : ""), function () { wcall("pin", name); dirty = true; renderPanel(); });
  pb.title = "Ghim từ này"; side.appendChild(pb);
  if (info.state === "ready") {
    var st0 = stealsFrom(name);
    var gb = btn(st0 ? "Để sau" : "Ghép", st0 ? "" : "go", function () { var st = stealsFrom(name); if (st) { stealToast(st); return; } openSpell(name); });
    gb.setAttribute("data-g", "word:" + name); side.appendChild(gb);
  }
  else if (info.state === "learned") side.appendChild(btn("🔊", "round sm", function () { say(name); }));
  r.appendChild(side);
  return r;
}
function renderWords(body) {
  if (exMode) { renderExchange(body); return; }
  var l = wlist(), s = S(), lw = (s && s.levelWords) || {};
  var top = el("div", "wtop");
  top.appendChild(el("div", "note", "Chạm 📌 để ghim từ: mũi tên sẽ chỉ chỗ có chữ."));
  top.appendChild(btn("🔄 Bàn đổi chữ", "blue", function () { exMode = true; ex = { give: [], want: null }; renderPanel(); }));
  body.appendChild(top);
  function inL(arr, w) { return arr && arr.indexOf(w) >= 0; }
  var groups = [["Từ cần tìm", function (w) { return inL(lw.required, w); }], ["Từ thêm", function (w) { return !inL(lw.required, w) && inL(lw.bonus, w); }],
    ["Thẻ ôn tập", function (w) { return !inL(lw.required, w) && !inL(lw.bonus, w) && inL(lw.review, w); }]];
  var used = {};
  groups.forEach(function (g) {
    var items = l.filter(function (w) { return !used[w.word] && g[1](w.word); });
    if (!items.length) return;
    body.appendChild(el("div", "lbl2", g[0]));
    items.forEach(function (w) { used[w.word] = 1; body.appendChild(wordRow(w)); });
  });
  var rest = l.filter(function (w) { return !used[w.word]; });
  if (rest.length) { body.appendChild(el("div", "lbl2", "Từ khác")); rest.forEach(function (w) { body.appendChild(wordRow(w)); }); }
  if (!l.length) body.appendChild(el("div", "note", "Chưa có từ nào."));
}
function renderExchange(body) {
  var rate = (LH.RULES && LH.RULES.exchangeRate) || 3, lt = inv().letters || {};
  body.appendChild(btn("‹ Quay lại Sổ từ", "", function () { exMode = false; renderPanel(); }));
  body.appendChild(el("div", "note", "Đổi " + rate + " chữ thừa lấy 1 chữ em đang cần."));
  body.appendChild(el("div", "lbl2", "1. Chọn " + rate + " chữ để đổi"));
  var slots = el("div", "exslots");
  for (var i = 0; i < rate; i++) {
    var ch = ex.give[i], sl = el("div", "tile slot" + (ch ? " full" : ""), ch || "");
    if (ch) (function (i) { on(sl, function () { ex.give.splice(i, 1); renderPanel(); }); })(i);
    slots.appendChild(sl);
  }
  body.appendChild(slots);
  var bag = el("div", "chips"), any = false;
  ALPHA.forEach(function (c) {
    var left = (lt[c] || 0) - ex.give.filter(function (g) { return g === c; }).length;
    if (left <= 0) return; any = true;
    var b = btn(el("span", "", c + (left > 1 ? " ×" + left : "")), "chip", function () { if (ex.give.length < rate) { ex.give.push(c); renderPanel(); } });
    bag.appendChild(b);
  });
  if (!any) bag.appendChild(el("div", "note", "Túi chữ đang trống."));
  body.appendChild(bag);
  body.appendChild(el("div", "lbl2", "2. Chọn chữ em muốn có"));
  var need = {}, s = S(), lw = (s && s.levelWords) || {};
  wlist().forEach(function (w) { if (w.state !== "learned" && w.have) for (var i = 0; i < w.word.length; i++) if (!w.have[i]) need[w.word.charAt(i)] = 1; });
  var gridW = el("div", "chips");
  ALPHA.forEach(function (c) {
    var b = btn(c, "chip" + (ex.want === c ? " sel" : "") + (need[c] ? " need" : ""), function () { ex.want = c; renderPanel(); });
    gridW.appendChild(b);
  });
  body.appendChild(gridW);
  var go = btn("Đổi!", "go big", function () {
    if (ex.give.length === rate && ex.want) { wcall("exchange", ex.give.slice(), ex.want); ex = { give: [], want: null }; dirty = true; renderPanel(); }
  });
  go.disabled = !(ex.give.length === rate && ex.want);
  body.appendChild(go);
}

// ---------- Trò ghép chữ ----------
function openSpell(word) {
  var r = wcall("spellStart", word);
  var letters = r && r.letters ? r.letters.slice() : shuffle(word.split(""));
  sp = { word: word, letters: letters, next: 0, used: [], wrong: 0, done: false, busy: false, tiles: [], slots: [] };
  setPause("spell", true);
  openPanel("spell", {
    title: "Ghép chữ", cls: "spellp", dismiss: false,
    onClose: function () { setPause("spell", false); sp = null; },
    render: renderSpell
  });
}
function renderSpell(b) {
  var info = wcall("wordInfo", sp.word) || {}, K = wInfo(sp.word);
  var head = el("div", "sp-head");
  head.appendChild(el("div", "sp-ico", info.icon || K.icon));
  var tx = el("div", "sp-tx"); tx.appendChild(el("div", "sp-vi", info.vi || K.vi)); tx.appendChild(el("div", "note", "Chạm các chữ theo đúng thứ tự"));
  head.appendChild(tx);
  head.appendChild(btn("🔊", "round blue", function () { say(sp.word); }));
  b.appendChild(head);
  var slots = el("div", "sp-slots"); sp.slots = [];
  for (var i = 0; i < sp.word.length; i++) { var s = el("div", "tile slot", ""); sp.slots.push(s); slots.appendChild(s); }
  for (var k = 0; k < sp.next; k++) { sp.slots[k].textContent = sp.word.charAt(k); sp.slots[k].classList.add("full"); }
  b.appendChild(slots);
  var pool = el("div", "sp-pool"); sp.tiles = [];
  sp.letters.forEach(function (ch, idx) {
    var t = el("button", "tile pick", ch);
    t.style.background = LCOL[(ch.charCodeAt(0)) % LCOL.length];
    if (sp.used[idx]) t.classList.add("gone");
    on(t, function () { spellTap(idx, t); });
    sp.tiles.push(t); pool.appendChild(t);
  });
  b.appendChild(pool);
  sp.msg = el("div", "sp-msg"); b.appendChild(sp.msg);
  if (sp.done) spellDoneUi();
}
function spellTap(idx, tile) {
  if (!sp || sp.done || sp.used[idx]) return;
  // chữ đang bay mà bé chạm tiếp: giữ lại lần chạm, bay xong làm luôn (bản 1.5)
  if (sp.busy) { if (!sp.queue) sp.queue = []; if (sp.queue.length < 6) sp.queue.push({ idx: idx, tile: tile }); return; }
  var ch = sp.letters[idx], want = sp.word.charAt(sp.next);
  if (ch !== want) {
    sp.wrong++; emit("error", null); emit("spellWrong", { word: sp.word });
    tile.classList.remove("shake"); void tile.offsetWidth; tile.classList.add("shake");
    if (sp.wrong >= 2) hintNext();
    return;
  }
  sp.wrong = 0; sp.busy = true; sp.used[idx] = true;
  var slot = sp.slots[sp.next], cur = sp, n = sp.next;
  clearHint();
  flyTo(tile, slot, ch, function () {
    if (sp !== cur) return;
    slot.textContent = ch; slot.classList.add("full", "bump"); cur.next = n + 1; cur.busy = false;
    acall("sfx", "pickup");
    if (cur.next >= cur.word.length) { cur.queue = []; spellFinish(); return; }
    if (cur.queue && cur.queue.length) { var q = cur.queue.shift(); spellTap(q.idx, q.tile); }
  });
  tile.classList.add("gone");
}
function hintNext() {
  clearHint();
  var want = sp.word.charAt(sp.next);
  for (var i = 0; i < sp.letters.length; i++) if (!sp.used[i] && sp.letters[i] === want) { sp.tiles[i].classList.add("hint"); break; }
}
function clearHint() { if (sp) sp.tiles.forEach(function (t) { t.classList.remove("hint"); }); }
function flyTo(tile, slot, ch, done) {
  var a = tile.getBoundingClientRect(), b = slot.getBoundingClientRect();
  var f = el("div", "tile fly", ch);
  f.style.left = a.left + "px"; f.style.top = a.top + "px"; f.style.width = a.width + "px"; f.style.height = a.height + "px";
  f.style.background = tile.style.background;
  layers.modal.appendChild(f); void f.offsetWidth;
  f.style.transform = "translate(" + (b.left - a.left) + "px," + (b.top - a.top) + "px)";
  setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); done(); }, 290);
}
function spellFinish() {
  sp.done = true;
  if (typeof (LH.world && LH.world.spellCommit) === "function") wcall("spellCommit", sp.word); else say(sp.word);
  dirty = true; spellDoneUi();
}
function spellDoneUi() {
  var s = sp; if (!s || !s.msg) return;
  clear(s.msg);
  s.msg.appendChild(el("div", "sp-win", "Tuyệt vời! " + s.word + " = " + (wInfo(s.word).vi || "")));
  s.msg.appendChild(btn("Tiếp tục", "go big", function () { closePanel(); }));
  confetti(panel ? panel.pn : layers.modal, 36);
}
function confetti(host, n) {
  var box = el("div", "confetti");
  for (var i = 0; i < n; i++) {
    var p = el("i", "cf");
    p.style.left = Math.round(Math.random() * 100) + "%";
    p.style.background = LCOL[i % LCOL.length];
    p.style.animationDelay = (Math.random() * 0.4).toFixed(2) + "s";
    p.style.animationDuration = (1.1 + Math.random() * 0.9).toFixed(2) + "s";
    p.style.setProperty("--dx", Math.round((Math.random() - 0.5) * 160) + "px");
    p.style.setProperty("--rot", Math.round(Math.random() * 720) + "deg");
    box.appendChild(p);
  }
  host.appendChild(box);
  setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 2400);
}

// ---------- Bảng Xây ----------
var buildTab = "prod";
function buildListSafe() {
  var l = wcall("buildList");
  if (l) return l;
  var out = [];
  for (var t in LH.BUILDINGS) {
    var d = LH.BUILDINGS[t], un = !d.word || wordKnown(d.word);
    out.push({ type: t, def: d, unlocked: un, can: un && !shortOf(d.cost), reason: "" });
  }
  return out;
}
function sigBuild() { return buildTab + "|" + JSON.stringify(inv()) + "|" + (S() ? S().coreLevel : "") + "|" + (S() ? Object.keys(S().done || {}).join() : ""); }
function openBuild() {
  openPanel("build", { title: "🏗 Xây dựng", cls: "wide", render: renderBuild, sig: sigBuild });
}
function renderBuild(body) {
  var list = buildListSafe();
  var tabs = el("div", "tabs");
  CAT_ORDER.forEach(function (c) {
    var t = btn(CAT_ICON[c] + " " + CAT_NAMES[c], "tab" + (buildTab === c ? " sel" : ""), function () { buildTab = c; renderPanel(); });
    tabs.appendChild(t);
  });
  body.appendChild(tabs);
  var grid = el("div", "cards");
  var items = list.filter(function (e) { return e.def.cat === buildTab; });
  items.sort(function (a, b) { return (b.unlocked ? 1 : 0) - (a.unlocked ? 1 : 0); });
  items.forEach(function (e) {
    var d = e.def, card = el("div", "card" + (e.unlocked ? "" : " locked"));
    card.appendChild(el("div", "cico", bIcon(e.type)));
    var mid = el("div", "cmid");
    mid.appendChild(el("div", "cname", d.name));
    mid.appendChild(costChips(d.cost));
    var sh = shortOf(d.cost);
    if (!e.unlocked) {
      var need = (d.needWords || []).concat(d.word ? [d.word] : []).filter(function (w) { return !wordKnown(w); });
      mid.appendChild(el("div", "clock", "🔒 Cần ghép: " + (need.join(", ") || d.word)));
    } else if (e.reason && !sh) mid.appendChild(el("div", "creason", e.reason));
    else if (sh) mid.appendChild(el("div", "creason", "Thiếu nguyên liệu"));
    card.appendChild(mid);
    var side = el("div", "cside");
    if (e.unlocked) {
      var b1 = btn("Xây", "go", function () { startPlacing(e.type, false); });
      b1.disabled = !(e.can && !sh);
      side.appendChild(b1);
      var qk = sh && (e.quick !== undefined ? e.quick : canQuick(d.cost));
      if (qk) { var b2 = btn("⚡ Xây nhanh", "blue", function () { startPlacing(e.type, true); }); b2.setAttribute("data-g", "build:" + e.type); side.appendChild(b2); }
      else b1.setAttribute("data-g", "build:" + e.type);
    } else {
      var w0 = d.word;
      side.appendChild(btn("Tìm chữ", "", function () { if (w0) wcall("pin", w0); openWordbook(); }));
    }
    card.appendChild(side); grid.appendChild(card);
  });
  body.appendChild(grid);
}

// ---------- Chế độ đặt công trình ----------
function startPlacing(type, quick) {
  closePanel(true); stopPlacing();
  var d = LH.BUILDINGS[type];
  placing = { type: type, def: d, quick: !!quick, x: 0, y: 0, ok: false, has: false, reason: "" };
  hud.hint.classList.remove("hide"); layers.hud.classList.add("placing");
  // bản 1.5: đưa màn hình về thành và vẽ sẵn vòng lãnh thổ, bé đang ở xa cũng biết chạm vào đâu
  var s = S();
  if (s && s.core) { rcall("follow", false); rcall("centerOn", s.core.x + s.core.size / 2, s.core.y + s.core.size / 2); }
  if (LH.render) LH.render.placeZone = true;
  clear(hud.hint);
  hud.hint.appendChild(el("span", "", bIcon(type) + " " + d.name + (quick ? " (xây nhanh)" : "") + ": chạm ô cỏ trong vòng nét đứt"));
  hud.hint.appendChild(btn("✕ Hủy", "red sm", function () { stopPlacing(); }));
}
function stopPlacing() {
  var was = !!placing;
  placing = null;
  if (LH.render) { LH.render.ghost = null; LH.render.placeZone = false; if (was) LH.render.follow(true); }
  if (hud.hint) hud.hint.classList.add("hide");
  if (layers.hud) layers.hud.classList.remove("placing");
  if (hud.confirm) hud.confirm.classList.add("hide");
}
function placeTap(tx, ty) {
  var p = placing, sz = p.def ? p.def.size || 1 : 1, sg = p.sugg;
  // bản 1.8: công trình 2×2: chạm vào bất kỳ ô nào của ô sáng gợi ý là đặt đúng chỗ gợi ý;
  // chạm chỗ khác mà ô chạm làm góc không được thì thử lấy ô chạm làm góc khác
  if (sg && tx >= sg.x && tx < sg.x + sz && ty >= sg.y && ty < sg.y + sz) { tx = sg.x; ty = sg.y; }
  else if (sz > 1) {
    var c0 = wcall("canPlace", p.type, tx, ty);
    if (c0 && !c0.ok) {
      var alt = [[tx - sz + 1, ty - sz + 1], [tx - sz + 1, ty], [tx, ty - sz + 1]];
      for (var ai = 0; ai < alt.length; ai++) { var ca = wcall("canPlace", p.type, alt[ai][0], alt[ai][1]); if (ca && ca.ok) { tx = alt[ai][0]; ty = alt[ai][1]; break; } }
    }
  }
  var cp = wcall("canPlace", p.type, tx, ty);
  p.x = tx; p.y = ty; p.has = true;
  p.ok = cp === undefined ? true : (cp && typeof cp === "object" ? !!cp.ok : !!cp);
  p.reason = p.ok ? "" : (reasonOf(cp) || "Không đặt được ở đây");
  if (LH.render) LH.render.ghost = { type: p.type, x: tx, y: ty, ok: p.ok };
  setText(hud.pcMsg, p.reason); setShow(hud.pcMsg, !p.ok);
  hud.pcOk.disabled = !p.ok;
  hud.confirm.classList.remove("hide"); hud.confirm._px = null; positionConfirm();
}
function positionConfirm() {
  var p = placing; if (!p || !p.has) return;
  var sz = p.def ? p.def.size || 1 : 1;
  var sc = rcall("tileToScreen", p.x + sz / 2, p.y + sz / 2);
  if (!sc) sc = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  var cam = LH.render && LH.render.cam, k = cam ? cam.x + "," + cam.y + "," + cam.zoom : "";
  var key = Math.round(sc.x) + "," + Math.round(sc.y) + "," + k;
  if (hud.confirm._px === key) return; hud.confirm._px = key;
  var w = 140, h = 100, x = LH.clamp(sc.x - w / 2, 4, window.innerWidth - w - 4);
  var below = sc.y - 40 - h < 50;
  var y = below ? sc.y + 34 : sc.y - 40 - h;
  y = LH.clamp(y, 50, window.innerHeight - h - 4);
  hud.confirm.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
  hud.confirm.classList.toggle("below", below);
}
function confirmPlace() {
  var p = placing; if (!p || !p.has || !p.ok) return;
  var r = p.quick ? wcall("quickBuild", p.type, p.x, p.y) : wcall("place", p.type, p.x, p.y);
  if (!okResult(r)) { toastMsg(reasonOf(r) || "Chưa xây được.", "bad"); return; }
  dirty = true;
  if (CHAIN_TYPES[p.type]) { p.has = false; if (LH.render) LH.render.ghost = null; hud.confirm.classList.add("hide"); }
  else stopPlacing();
}

// ---------- Bảng Chế ----------
var craftTab = "core";
function stationBuilt(st) {
  if (st === "core") return true;
  var s = S(); if (!s) return false;
  for (var i = 0; i < s.buildings.length; i++) if (s.buildings[i].type === st) return true;
  return false;
}
function recipesSafe() {
  var l = wcall("recipes"); if (l) return l;
  return LH.RECIPES.map(function (r) { var ok = true; for (var k in r.in) if (invN(k) < r.in[k]) ok = false; return { recipe: r, can: ok, reason: "" }; });
}
function recId(r) { return typeof r === "string" ? r : r.id; }
function recObj(r) { if (typeof r === "string") { for (var i = 0; i < LH.RECIPES.length; i++) if (LH.RECIPES[i].id === r) return LH.RECIPES[i]; return null; } return r; }
function sigCraft() {
  var s = S(), q = [];
  STATION_ORDER.forEach(function (st) { var a = s && s.craft && s.craft[st] || []; q.push(st + a.map(function (x) { return recId(x.recipe); }).join("+")); });
  return craftTab + "|" + JSON.stringify(inv()) + "|" + q.join(",") + "|" + STATION_ORDER.map(stationBuilt).join("") + "|" + (S() ? Object.keys(S().done || {}).join() : "");
}
function openCraft(tab) {
  if (tab) craftTab = tab;
  openPanel("craft", { title: "🔨 Chế tạo", cls: "wide", render: renderCraft, sig: sigCraft, live: liveCraft });
}
function renderCraft(body) {
  var tabs = el("div", "tabs");
  STATION_ORDER.forEach(function (st) {
    tabs.appendChild(btn(STATION_NAMES[st], "tab" + (craftTab === st ? " sel" : "") + (stationBuilt(st) ? "" : " dim"), function () { craftTab = st; renderPanel(); }));
  });
  body.appendChild(tabs);
  var built = stationBuilt(craftTab);
  if (!built) body.appendChild(el("div", "note warn", "Chưa xây " + STATION_NAMES[craftTab] + ". Mở bảng Xây để xây trạm này."));
  var list = recipesSafe().filter(function (e) { return e.recipe.station === craftTab; });
  var grid = el("div", "cards");
  list.forEach(function (e) {
    var r = e.recipe, out = LH.MAT[r.out] || { name: r.out, icon: "❔" };
    var card = el("div", "card" + (built ? "" : " locked"));
    card.appendChild(el("div", "cico", out.icon));
    var mid = el("div", "cmid");
    mid.appendChild(el("div", "cname", out.name + (r.n > 1 ? " ×" + r.n : "")));
    var line = el("div", "rline"); line.appendChild(costChips(r.in)); line.appendChild(el("span", "arrow", "→")); line.appendChild(el("span", "ci big", out.icon));
    mid.appendChild(line);
    var miss = (r.need || []).filter(function (w) { return !wordKnown(w); });
    if (miss.length) mid.appendChild(el("div", "clock", "🔒 Cần ghép: " + miss.join(", ")));
    else if (!e.can && e.reason) mid.appendChild(el("div", "creason", e.reason));
    card.appendChild(mid);
    var side = el("div", "cside");
    var qLen = (S() && S().craft && S().craft[craftTab] || []).length, qMax = LH.CRAFT_QUEUE_MAX || 5;
    [1, 5].forEach(function (n) {
      var b = btn("×" + n, "go sm", function () {
        var res = wcall("craft", r.id, n); dirty = true;
        if (res && res.ok) toastMsg("🔨 Thợ bắt đầu làm " + (res.n || n) + " " + out.name + ". Xem tiến độ ở đầu bảng.", "good");
      });
      b.disabled = !(built && e.can && !miss.length) || qLen >= qMax;
      if (n === 1) b.setAttribute("data-g", "craft:" + r.id);
      side.appendChild(b);
    });
    card.appendChild(side); grid.appendChild(card);
  });
  // hàng chờ: đặt ở đầu bảng để bé thấy ngay thợ đã nhận việc (bản 1.5)
  var q = (S() && S().craft && S().craft[craftTab]) || [];
  panel.bars = [];
  if (q.length) {
    var qb = el("div", "qbox");
    qb.appendChild(el("div", "lbl2", "⏳ Thợ đang làm (" + q.length + "/" + (LH.CRAFT_QUEUE_MAX || 5) + ")"));
    q.forEach(function (it, i) {
      var r = recObj(it.recipe) || {}, o = LH.MAT[r.out] || { name: r.out, icon: "❔" };
      var row = el("div", "qrow"); row.appendChild(el("span", "ci big", o.icon)); row.appendChild(el("span", "qn", o.name));
      var pr = el("div", "prog"), fill = el("i"); pr.appendChild(fill); row.appendChild(pr);
      panel.bars.push({ el: fill, i: i, r: r, t: it.total }); qb.appendChild(row);
    });
    body.appendChild(qb);
  }
  body.appendChild(grid);
  liveCraft();
}
function liveCraft() {
  if (!panel || !panel.bars) return;
  var q = (S() && S().craft && S().craft[craftTab]) || [];
  panel.bars.forEach(function (b) { var it = q[b.i]; if (it) setW(b.el, 100 * (1 - it.left / (it.total || b.r.time || 3))); });
}

// ---------- Kho ----------
function openInventory() {
  openPanel("inv", {
    title: "🎒 Kho", cls: "wide",
    sig: function () { return JSON.stringify(inv()); },
    render: function (body) {
      function sec(title, src, filterFn) {
        var any = false, g = el("div", "igrid");
        for (var k in src) {
          if (filterFn && !filterFn(src[k])) continue;
          var v = invN(k), c = el("div", "itile" + (v ? "" : " zero"));
          c.appendChild(el("div", "ii", src[k].icon)); c.appendChild(el("div", "in", src[k].name)); c.appendChild(el("div", "iv2", String(v)));
          g.appendChild(c); any = true;
        }
        if (any) { body.appendChild(el("div", "lbl2", title)); body.appendChild(g); }
      }
      sec("Tài nguyên", LH.RES);
      sec("Nguyên liệu", LH.MAT, function (m) { return !m.part; });
      sec("Bộ phận", LH.MAT, function (m) { return !!m.part; });
      body.appendChild(el("div", "lbl2", "Chữ cái (" + lettersCount() + ")"));
      var lt = inv().letters || {}, bag = el("div", "chips"), any = false;
      ALPHA.forEach(function (c) { if (lt[c] > 0) { any = true; bag.appendChild(btn(c + " ×" + lt[c], "chip", function () { say(c); })); } });
      if (!any) bag.appendChild(el("div", "note", "Chưa có chữ nào. Đi nhặt chữ nhé!"));
      body.appendChild(bag);
    }
  });
}

// ---------- Bảng Công trình ----------
function upgradeCost(b) {
  var o = wcall("upgradeCost", b.id); if (o && typeof o === "object") return o;
  var def = LH.BUILDINGS[b.type]; if (!def) return null;
  var nl = (b.level || 1) + 1, mul = LH.UPGRADE.costMul[nl - 1], c = {};
  for (var k in def.cost) c[k] = Math.ceil(def.cost[k] * mul);
  if (nl === 3) { if (wordKnown("MACHINE")) c.powder = (c.powder || 0) + 2; else c.block = (c.block || 0) + 4; }
  return c;
}
function repairCost(b) {
  var o = wcall("repairCost", b.id); if (o && typeof o === "object") return o;
  var def = b.type === "core" ? null : LH.BUILDINGS[b.type]; var c = {};
  if (def) for (var k in def.cost) c[k] = Math.ceil(def.cost[k] * LH.REPAIR.costFrac);
  else c.block = 4;
  return c;
}
function sigBuilding(id) {
  return function () {
    var s = S(), b = findBuilding(id);
    return (b ? b.type + ":" + Math.round(b.hp) + ":" + b.level : "x") + "|" + JSON.stringify(inv()) + "|" + (s ? s.coreLevel + ":" + (s.pendingEvo || "") : "");
  };
}
function findBuilding(id) { var s = S(); if (!s) return null; for (var i = 0; i < s.buildings.length; i++) if (s.buildings[i].id === id) return s.buildings[i]; return null; }
function openBuildingPanel(b) {
  var id = b.id, demolishArm = false;
  openPanel("building", {
    title: bIcon(b.type) + " " + bName(b.type), cls: "narrow",
    sig: sigBuilding(id),
    render: function (body) {
      var s = S(), bb = findBuilding(id);
      if (!bb) { closePanel(); return; }
      var core = bb.type === "core", def = core ? null : LH.BUILDINGS[bb.type];
      var lvName = core ? (LH.CORE_LEVELS[s.coreLevel] || {}).name : "Cấp " + (bb.level || 1);
      panel.title.textContent = bIcon(bb.type) + " " + bName(bb.type) + (core ? ": " + lvName : " · " + lvName);
      if (bb.maxHp > 0) {
        var hp = el("div", "bar hp big"), fi = el("i"), tx = el("b", "", Math.ceil(bb.hp) + "/" + Math.ceil(bb.maxHp));
        fi.style.width = Math.round(100 * bb.hp / bb.maxHp) + "%"; hp.appendChild(fi); hp.appendChild(tx);
        var hr = el("div", "brow"); hr.appendChild(el("span", "ci", "❤")); hr.appendChild(hp); body.appendChild(hr);
      }
      if (def && def.gun) body.appendChild(el("div", "note", "Tầm bắn " + (def.gun.range + (LH.UPGRADE.rangeAdd[(bb.level || 1) - 1] || 0)) + " ô · Sát thương " + Math.round(def.gun.dmg * LH.UPGRADE.dmgMul[(bb.level || 1) - 1])));
      var col = el("div", "vcol");
      if (core) {
        var cl = s.coreLevel, nx = LH.CORE_LEVELS[cl + 1];
        if (nx) {
          var box = el("div", "act-box");
          box.appendChild(el("div", "lbl3", "Nâng lõi lên " + nx.name));
          box.appendChild(costChips(nx.cost));
          var miss = nx.word && !wordKnown(nx.word);
          if (miss) box.appendChild(el("div", "clock", "🔒 Cần ghép: " + nx.word));
          var ci = wcall("coreInfo") || {};
          if (s.pendingCore) box.appendChild(el("div", "note", "⏳ Thợ đang chế nguyên liệu, đủ là thành tự nâng."));
          else if (!miss && shortOf(nx.cost) && ci.quick) {
            var qb = btn("⚡ Nâng nhanh", "go", function () { var r = wcall("quickCore"); if (!okResult(r)) toastMsg(reasonOf(r) || "Chưa nâng được.", "bad"); dirty = true; });
            qb.setAttribute("data-g", "core"); box.appendChild(qb);
          } else {
            var ub = btn("⬆ Nâng lõi", "go", function () { var r = wcall("upgradeCore"); if (!okResult(r)) toastMsg(reasonOf(r) || "Chưa nâng được.", "bad"); dirty = true; });
            ub.disabled = !!(miss || shortOf(nx.cost)); ub.setAttribute("data-g", "core");
            box.appendChild(ub);
          }
          col.appendChild(box);
        } else col.appendChild(el("div", "note", "Lõi đã ở cấp cao nhất!"));
        col.appendChild(repairRow(bb));
        col.appendChild(btn("🛠 Sửa tất cả", "blue", function () { wcall("repairAll"); dirty = true; }));
      } else {
        // bản 1.8: hóa khí cụ cổ thành khí cụ hiện đại (Tháp canh → Súng phòng không, Máy bắn đá → Giàn tên lửa)
        var ei = LH.EVOLVE && LH.EVOLVE[bb.type] ? wcall("evolveInfo", id) : null;
        if (ei) {
          var box3 = el("div", "act-box evo");
          box3.appendChild(el("div", "lbl3", "Hóa thành " + bIcon(ei.to) + " " + ei.name)); box3.appendChild(costChips(ei.cost));
          if (!wordKnown(ei.word)) box3.appendChild(el("div", "clock", "🔒 Cần ghép: " + ei.word));
          else if (s.coreLevel < ei.core) box3.appendChild(el("div", "clock", "🔒 Cần nâng lõi thành " + LH.CORE_LEVELS[ei.core].name));
          if (ei.pending) box3.appendChild(el("div", "note", "⏳ Thợ đang chế nguyên liệu, đủ là khí cụ tự hóa."));
          else {
            var evq = !ei.can && ei.quick;
            var eb = btn(evq ? "⚡ Hóa nhanh" : "✨ Hóa", "go", function () { var r = wcall(evq ? "quickEvolve" : "evolve", id); if (!okResult(r)) toastMsg(reasonOf(r) || "Chưa hóa được.", "bad"); dirty = true; });
            eb.disabled = !ei.can && !evq; eb.setAttribute("data-g", "evolve:" + id); box3.appendChild(eb);
          }
          col.appendChild(box3);
        }
        if (def && def.cat === "engine" && (bb.level || 1) < 3) {
          var nl = (bb.level || 1) + 1, uc = upgradeCost(bb), cap = LH.CORE_LEVELS[s.coreLevel].upgCap;
          var need = def.mech && nl === 3 ? 4 : nl, box2 = el("div", "act-box");
          box2.appendChild(el("div", "lbl3", "Nâng lên cấp " + nl)); box2.appendChild(costChips(uc));
          var capBad = cap < need;
          if (capBad) box2.appendChild(el("div", "clock", "🔒 Cần nâng lõi thành " + LH.CORE_LEVELS[Math.min(3, need - 1)].name));
          var ub2 = btn("⬆ Nâng cấp", "go", function () { var r = wcall("upgrade", id); if (!okResult(r)) toastMsg(reasonOf(r) || "Chưa nâng được.", "bad"); dirty = true; });
          ub2.disabled = !!(capBad || shortOf(uc)); box2.appendChild(ub2); col.appendChild(box2);
        }
        if (bb.maxHp > 0) col.appendChild(repairRow(bb));
        if (STATIONS_OPEN[bb.type]) col.appendChild(btn("🔨 Mở bảng Chế", "blue", function () { openCraft(bb.type); }));
        {
          var db = btn(demolishArm ? "Chắc chứ? Chạm lần nữa (hoàn 50%)" : "🗑 Phá bỏ", "red", function () {
            if (!demolishArm) { demolishArm = true; db.textContent = "Chắc chứ? Chạm lần nữa (hoàn 50%)"; return; }
            wcall("demolish", id); dirty = true; closePanel();
          });
          col.appendChild(db);
        }
      }
      body.appendChild(col);
    }
  });
}
var STATIONS_OPEN = { oven: 1, forge: 1, workshop: 1 };
function repairRow(b) {
  var box = el("div", "act-box"), c = repairCost(b);
  box.appendChild(el("div", "lbl3", "Sửa chữa (+25% máu)")); box.appendChild(costChips(c));
  var rb = btn("🔧 Sửa", "go", function () { wcall("repair", b.id); dirty = true; });
  rb.disabled = b.hp >= b.maxHp || !!shortOf(c); box.appendChild(rb);
  return box;
}

// ---------- NPC ----------
function openNpc(id) {
  var s = S(); if (!s) return;
  openPanel("npc", {
    title: "💬 Dân làng", cls: "narrow",
    sig: function () { var i = wcall("npcInfo", id) || {}; return JSON.stringify(i) + JSON.stringify(inv()); },
    render: function (body) {
      var info = wcall("npcInfo", id) || {}, n = null;
      if (s.map && s.map.npcs) s.map.npcs.forEach(function (x) { if (x.id === id) n = x; });
      n = n || {};
      var q = info.quest || n.quest || {}, st = info.state || n.state || "new";
      panel.title.textContent = "💬 " + (info.name || n.name || "Dân làng");
      var talk = el("div", "npc-talk"); talk.appendChild(el("div", "npc-face", "👴"));
      talk.appendChild(el("div", "npc-say", info.text || q.text || info.say || "Chào cháu!"));
      body.appendChild(talk);
      var word = info.word || q.word;
      if (q.type === "quiz" && st === "active") {
        if (word) {
          var wr = el("div", "npc-word"); wr.appendChild(el("span", "wbig", word));
          wr.appendChild(btn("🔊", "round blue", function () { say(word); })); body.appendChild(wr);
        }
        var ch = info.choices || q.choices || [], col = el("div", "vcol");
        ch.forEach(function (c, i) {
          var txt = typeof c === "string" ? c : (c.text || c.vi || ""), ic = typeof c === "object" && c ? c.icon : "";
          col.appendChild(btn((ic ? ic + " " : "") + txt, "big", function () { wcall("npcAnswer", id, i); dirty = true; closePanel(); }));
        });
        body.appendChild(col);
        return;
      }
      if (st === "done") { body.appendChild(el("div", "note", "Nhiệm vụ này đã xong. Cảm ơn cháu!")); return; }
      var row = el("div", "hrow2");
      if (st === "new") row.appendChild(btn("✋ Nhận", "go big", function () { wcall("npcAccept", id); dirty = true; if (q.type !== "quiz") closePanel(); }));
      else if (st === "active") {
        var give = btn("🎁 Trao", "go big", function () { var r = wcall("npcTurnIn", id); if (okResult(r)) closePanel(); dirty = true; });
        row.appendChild(give);
      }
      row.appendChild(btn("Để sau", "big", function () { closePanel(); }));
      body.appendChild(row);
    }
  });
}

// ---------- Kết quả ----------
function scheduleResult() {
  resultShown = true; clearTimeout(resultTimer);
  resultTimer = setTimeout(showResult, 900);
}
function showResult() {
  var s = S(); if (!s || mode !== "game") return;
  stopPlacing();
  var r = s.result || { win: s.phase === "won", stars: 0, coreFrac: 0, wordsLearned: [] };
  var win = !!r.win || s.phase === "won";
  setPause("result", true);
  if (s.mode === "tutorial") { showTutorialDone(s, r); return; }
  openPanel("result", {
    title: win ? "🎉 Chiến thắng!" : "Thành bị phá rồi", cls: "narrow", closable: false,
    onClose: function () { setPause("result", false); },
    render: function (b) {
      var camp = s.mode === "campaign" || (lastOpts && lastOpts.mode === "campaign");
      if (camp) {
        var st = el("div", "rstars");
        for (var i = 0; i < 3; i++) { var x = el("span", "rs" + (i < (r.stars || 0) ? " on" : ""), "★"); x.style.animationDelay = (0.2 + i * 0.35) + "s"; st.appendChild(x); }
        b.appendChild(st);
      } else b.appendChild(el("div", "rbig", "Giữ được " + Math.max(0, (s.wave || 1) - (win ? 0 : 1)) + " đợt"));
      var fr = r.coreFrac != null ? r.coreFrac : (s.core ? s.core.hp / s.core.maxHp : 0);
      var hp = el("div", "bar hp big"), fi = el("i"); fi.style.width = Math.round(fr * 100) + "%"; hp.appendChild(fi); hp.appendChild(el("b", "", "Máu lõi còn " + Math.round(fr * 100) + "%"));
      b.appendChild(hp);
      var wl = r.wordsLearned || [];
      if (wl.length) {
        b.appendChild(el("div", "lbl2", "Từ đã học trong màn"));
        var ch = el("div", "chips");
        wl.forEach(function (w) { var n = typeof w === "string" ? w : w.word; ch.appendChild(btn(wInfo(n).icon + " " + n, "chip", function () { say(n); })); });
        b.appendChild(ch);
      }
      if (!win) b.appendChild(el("div", "note hintline", loseHint(s)));
      if (win) setTimeout(function () { if (panel && panel.kind === "result") confetti(panel.pn, 40); }, 300);
    },
    foot: function (f) {
      var idx = levelIndex(), camp = s.mode === "campaign" || (lastOpts && lastOpts.mode === "campaign"), row = el("div", "frow");
      if (win && camp && idx >= 0 && idx + 1 < LH.LEVELS.length) row.appendChild(btn("Màn sau ▶", "go big", function () { startGame({ mode: "campaign", levelIndex: idx + 1 }); }));
      row.appendChild(btn("↻ Chơi lại", "big", function () { if (lastOpts) startGame(lastOpts); else if (idx >= 0) startGame({ mode: "campaign", levelIndex: idx }); }));
      row.appendChild(btn("🏠 Màn chính", "big red", function () { closePanel(true); resultShown = true; showMenu("main"); }));
      f.appendChild(row);
    }
  });
  acall("music", win ? "win" : "lose");
}
function showTutorialDone(s, r) {
  openPanel("result", {
    title: "🏰 Xây xong Lâu đài và khí cụ!", cls: "narrow", closable: false,
    onClose: function () { setPause("result", false); },
    render: function (b) {
      b.appendChild(el("div", "tut-done", "Giỏi quá! Em đã tự xây thành từ Trại lên Đồn rồi lên Lâu đài, có Súng phòng không và Giàn tên lửa giữ thành."));
      b.appendChild(el("div", "note", "Em đã biết: nhặt chữ ghép từ, chặt cây, đập đá, đào đất sét, làm ván, nung gạch, xây lò, xây tháp canh và máy bắn đá, nâng thành, hóa khí cụ đời mới. Vào Chiến dịch để giữ thành trước quân địch nhé!"));
      var wl = r.wordsLearned || [];
      if (wl.length) {
        b.appendChild(el("div", "lbl2", "Từ đã tập"));
        var ch = el("div", "chips");
        wl.forEach(function (n) { ch.appendChild(btn(wInfo(n).icon + " " + n, "chip", function () { say(n); })); });
        b.appendChild(ch);
      }
      setTimeout(function () { if (panel && panel.kind === "result") confetti(panel.pn, 60); }, 300);
    },
    foot: function (f) {
      var row = el("div", "frow");
      row.appendChild(btn("🗺 Vào Chiến dịch", "go big", function () { closePanel(true); resultShown = true; showMenu("campaign"); }));
      row.appendChild(btn("↻ Tập lại", "big", function () { startGame({ mode: "tutorial", tutorial: true }); }));
      row.appendChild(btn("🏠 Màn chính", "big red", function () { closePanel(true); resultShown = true; showMenu("main"); }));
      f.appendChild(row);
    }
  });
  acall("music", "win");
}
function loseHint(s) {
  var re = s.readyEarly;
  if (re && re.left >= 90 && s.wave <= 1) return "Gợi ý: em đã bấm Sẵn sàng khi còn " + LH.fmtTime(re.left) + " để xây" + (re.towers ? "" : " mà thành chưa có tháp canh") + ". Lần sau hãy xây tháp canh quanh thành rồi mới gọi địch nhé!";
  var um = unlockMap(), intel = scall("intel", s.wave) || [];
  for (var i = 0; i < intel.length; i++) {
    var it = intel[i];
    if (!it.have) for (var j = 0; j < (it.counters || []).length; j++) {
      var c = it.counters[j];
      if (um[c]) return "Gợi ý: " + (LH.ENEMIES[it.type] ? LH.ENEMIES[it.type].name : it.type) + " rất mạnh. Thử xây " + bName(c) + "!";
    }
  }
  var pref = ["flame", "crossbow", "catapult", "tower", "trap", "guardpost", "wall"];
  for (var k = 0; k < pref.length; k++) if (um[pref[k]]) return "Gợi ý: thử xây thêm " + bName(pref[k]) + " và sửa chữa công trình trước khi địch tới.";
  return "Gợi ý: ghép thêm từ mới để mở công trình phòng thủ nhé!";
}

// ---------- Điều khiển trên canvas ----------
var ptr = {}, nPtr = 0, pinchLast = 0, canvas = null;
function tileAt(sx, sy) { var t = rcall("screenToTile", sx, sy); if (!t) t = rcall("tileAtScreen", sx, sy); return t; }
function rectDist(px, py, rx, ry, rw, rh) {
  var dx = Math.max(rx - px, 0, px - (rx + rw)), dy = Math.max(ry - py, 0, py - (ry + rh));
  return Math.sqrt(dx * dx + dy * dy);
}
function buildingNear(px, py) {
  var s = S(), tx = Math.floor(px), ty = Math.floor(py);
  var b = wcall("buildingAt", tx, ty);
  if (b) return b;
  var best = null, bd = 0.36;
  for (var i = 0; i < s.buildings.length; i++) {
    var q = s.buildings[i], sz = q.size || 1;
    if (sz < 2 && q.type !== "core" && LH.BUILDINGS[q.type] && LH.BUILDINGS[q.type].cat === "defense") continue;
    var d = rectDist(px, py, q.x, q.y, sz, sz);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}
function snapTarget(px, py) {
  var s = S(), m = s.map, best = null, bd = 0.36;
  function chk(x, y) { var d = rectDist(px, py, x, y, 1, 1); if (d < bd) { bd = d; best = { x: x, y: y }; } }
  if (!m) return null;
  var i, a;
  a = m.npcs || []; for (i = 0; i < a.length; i++) chk(Math.floor(a[i].x), Math.floor(a[i].y));
  a = m.letters || []; for (i = 0; i < a.length; i++) if (!a[i].taken) chk(a[i].x, a[i].y);
  a = m.chests || []; for (i = 0; i < a.length; i++) if (!a[i].opened) chk(a[i].x, a[i].y);
  a = m.nodes || []; for (i = 0; i < a.length; i++) if (a[i].ready) chk(a[i].x, a[i].y);
  return best;
}
function handleTap(x, y) {
  var s = S(); if (!s || mode !== "game") return;
  var t = tileAt(x, y); if (!t) return;
  if (placing) { placeTap(Math.floor(t.x), Math.floor(t.y)); return; }
  if (s.phase === "siege" || s.phase === "break" || s.phase === "warning") {
    var best = null, bd = 0.8, en = s.enemies || [];
    for (var i = 0; i < en.length; i++) {
      var e = en[i]; if (e.state === "dead") continue;
      var d = LH.dist(t.x, t.y, e.x, e.y); if (d < bd) { bd = d; best = e; }
    }
    if (best) { s.focusId = best.id; toastMsg("🎯 Tập trung bắn!", ""); emit("click"); return; }
  }
  // bản 1.6: chạm gần đích hướng dẫn (chữ, cây… nằm sát thành) thì đi tới đích, không mở bảng thành
  var g = s.guide, gt = g && g.target;
  // bản 1.8: bước hóa khí cụ: chạm vào (hay sát) khí cụ được chỉ là mở bảng của nó
  if (gt && g.bld && LH.dist(t.x, t.y, gt.x, gt.y) < 1.4) { var gb = findBuilding(g.bld); if (gb) { openBuildingPanel(gb); return; } }
  if (gt && !g.core && !g.home && !g.wait && !g.bld && LH.dist(t.x, t.y, gt.x, gt.y) < 1.1) { rcall("follow", true); wcall("heroTap", Math.floor(gt.x), Math.floor(gt.y)); return; }
  var tx = Math.floor(t.x), ty = Math.floor(t.y), sn = snapTarget(t.x, t.y);
  // chạm đúng ô công trình thì mở bảng; chạm ô có chữ hay tài nguyên cạnh công trình thì đi lấy
  var b = wcall("buildingAt", tx, ty) || (sn ? null : buildingNear(t.x, t.y));
  // bản 1.7: thành to ra chắn đường; khi hướng dẫn đang chỉ chỗ khác, chạm vào thành thì đi vòng qua thành chứ không mở bảng
  if (b && b.type === "core" && gt && !g.core && !g.home && !g.wait) { rcall("follow", true); wcall("heroTap", Math.floor(gt.x), Math.floor(gt.y)); return; }
  if (b) { openBuildingPanel(b); return; }
  if (sn) { tx = sn.x; ty = sn.y; }
  rcall("follow", true);
  wcall("heroTap", tx, ty);
}
function pinchDist() {
  var k = Object.keys(ptr); if (k.length < 2) return 0;
  var a = ptr[k[0]], b = ptr[k[1]]; return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
}
function pDown(id, x, y) {
  if (mode !== "game") return;
  ptr[id] = { x: x, y: y, sx: x, sy: y, t: Date.now(), moved: false }; nPtr = Object.keys(ptr).length;
  if (nPtr >= 2) { for (var k in ptr) ptr[k].moved = true; pinchLast = pinchDist(); }
}
function pMove(id, x, y) {
  var p = ptr[id]; if (!p) return;
  var dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
  if (nPtr >= 2) {
    var d = pinchDist(); if (pinchLast > 0 && d > 0) {
      var ks = Object.keys(ptr), a = ptr[ks[0]], b = ptr[ks[1]];
      rcall("zoomAt", d / pinchLast, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    pinchLast = d; return;
  }
  if (!p.moved && Math.abs(x - p.sx) + Math.abs(y - p.sy) > 10) { p.moved = true; dx = x - p.sx; dy = y - p.sy; }
  if (p.moved) { rcall("follow", false); rcall("pan", -dx, -dy); }
}
function pUp(id, x, y) {
  var p = ptr[id]; if (!p) return;
  var tap = !p.moved && nPtr === 1 && Date.now() - p.t < 700;
  delete ptr[id]; nPtr = Object.keys(ptr).length; pinchLast = 0;
  if (tap) handleTap(x, y);
}
function pCancel(id) { delete ptr[id]; nPtr = Object.keys(ptr).length; pinchLast = 0; }
function bindCanvas() {
  canvas = $("game"); if (!canvas) return;
  function pos(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  if (window.PointerEvent) {
    canvas.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (x) { }
      var p = pos(e); pDown("p" + e.pointerId, p.x, p.y);
    });
    canvas.addEventListener("pointermove", function (e) { var p = pos(e); pMove("p" + e.pointerId, p.x, p.y); });
    canvas.addEventListener("pointerup", function (e) { var p = pos(e); pUp("p" + e.pointerId, p.x, p.y); });
    canvas.addEventListener("pointercancel", function (e) { pCancel("p" + e.pointerId); });
  } else {
    var tp = function (e, fn) {
      e.preventDefault();
      for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i], r = canvas.getBoundingClientRect(); fn("t" + t.identifier, t.clientX - r.left, t.clientY - r.top); }
    };
    canvas.addEventListener("touchstart", function (e) { tp(e, pDown); }, { passive: false });
    canvas.addEventListener("touchmove", function (e) { tp(e, pMove); }, { passive: false });
    canvas.addEventListener("touchend", function (e) { tp(e, pUp); }, { passive: false });
    canvas.addEventListener("touchcancel", function (e) { tp(e, function (id) { pCancel(id); }); }, { passive: false });
    canvas.addEventListener("mousedown", function (e) { var p = pos(e); pDown("m", p.x, p.y); });
    window.addEventListener("mousemove", function (e) { var p = pos(e); pMove("m", p.x, p.y); });
    window.addEventListener("mouseup", function (e) { var p = pos(e); pUp("m", p.x, p.y); });
  }
  canvas.addEventListener("wheel", function (e) {
    if (mode !== "game") return;
    e.preventDefault(); var p = pos(e);
    rcall("zoomAt", e.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
  }, { passive: false });
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
}

// ---------- Bàn phím ----------
var keysDown = {};
var DIRS = { ArrowUp: [-1, -1], w: [-1, -1], ArrowDown: [1, 1], s: [1, 1], ArrowRight: [1, -1], d: [1, -1], ArrowLeft: [-1, 1], a: [-1, 1] };
function stepHero() {
  var s = S(); if (!s || !s.hero) return;
  var dx = 0, dy = 0;
  for (var k in keysDown) if (DIRS[k]) { dx += DIRS[k][0]; dy += DIRS[k][1]; }
  dx = LH.clamp(dx, -1, 1); dy = LH.clamp(dy, -1, 1);
  if (!dx && !dy) return;
  var hx = Math.floor(s.hero.x), hy = Math.floor(s.hero.y), tries = [2, 1];
  for (var i = 0; i < tries.length; i++) {
    var tx = hx + dx * tries[i], ty = hy + dy * tries[i];
    var w = wcall("walkable", tx, ty);
    if (w === undefined || w) { wcall("heroGo", tx, ty); rcall("follow", true); return; }
  }
}
function onKey(e) {
  var tg = e.target; if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA")) return;
  var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === "Escape") { e.preventDefault(); if (!window.__back()) { /* màn chính: không làm gì */ } return; }
  if (k === "m") { toggleMute(); return; }
  if (k === "p" && mode === "game" && S()) { if (panel && panel.kind === "pause") closePanel(); else if (!panel) openPause(); return; }
  if (mode !== "game" || !S()) return;
  if (k === " " || e.code === "Space") { e.preventDefault(); if (!panel) wcall("heroShout"); return; }
  if (k === "b") { if (panel && panel.kind === "build") closePanel(); else if (!panel || panel.closable) openBuild(); return; }
  if (DIRS[k]) { e.preventDefault(); if (panel) return; keysDown[k] = 1; stepHero(); }
}
function onKeyUp(e) { var k = e.key.length === 1 ? e.key.toLowerCase() : e.key; delete keysDown[k]; }

// ---------- Back / pause toàn cục ----------
window.__back = function () {
  if (placing) { stopPlacing(); return true; }
  if (panel) {
    if (panel.kind === "pause") { closePanel(); return true; }
    if (panel.kind === "result") { closePanel(true); showMenu("main"); return true; }
    if (panel.closable) { closePanel(); return true; }
    return true;
  }
  if (mode === "game") { openPause(); return true; }
  if (screen !== "main") { showMenu("main"); return true; }
  return false;
};
window.__pause = function () {
  if (mode !== "game" || !S()) return;
  var s = S(); if (s.phase === "won" || s.phase === "lost") return;
  wcall("save");
  if (!panel) openPause();
};

// ---------- Cập nhật mỗi frame ----------
ui.update = function (dt) {
  if (!inited || mode !== "game") { hideSpot(); return; }
  var s = S(); if (!s) return;
  if (placing && placing.has) positionConfirm();
  fast += dt; acc += dt;
  if (fast >= 0.12) { fast = 0; drawMini(); updateRings(); if (panel) liveCraft(); }
  if (acc >= 0.25 || dirty) { acc = 0; dirty = false; updateHud(s); panelLive(); }
  updateSpot();
};
ui.openWordbook = openWordbook; ui.openBuild = openBuild; ui.openCraft = openCraft; ui.openInventory = openInventory;
ui.openPause = openPause; ui.showResult = showResult; ui.openNpc = openNpc; ui.openSpell = openSpell;
ui.closePanel = function () { closePanel(); };
ui.spotInfo = function () { try { return spotSpec(); } catch (e) { return null; } }; // để bot "bé ảo" chạm đúng chỗ sáng khi chơi thử

// ---------- Khởi động ----------
ui.init = function () {
  if (inited) return;
  if (!$("ui")) return;
  inited = true;
  ensureProfile();
  buildDom(); bindCanvas(); resizeMini();
  window.addEventListener("resize", function () { resizeMini(); dirty = true; });
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", function () { keysDown = {}; });
  if (LH.bus) {
    LH.bus.on("toast", function (d) { if (d) ui.toast(d.text, d.kind); });
    LH.bus.on("error", function (d) { if (d && d.text) ui.toast(d.text, "bad"); });
    LH.bus.on("coreUp", function (d) { if (d) setTimeout(function () { showCoreBanner(d); }, 750); });
    LH.bus.on("evolve", function (d) { if (d) setTimeout(function () { showEvoBanner(d); }, 250); });
    LH.bus.on("npc", function (d) { if (d && mode === "game") openNpc(d.id); });
    LH.bus.on("won", function () { if (mode === "game") { dirty = true; if (!resultShown) scheduleResult(); } });
    LH.bus.on("lost", function () { if (mode === "game") { dirty = true; if (!resultShown) scheduleResult(); } });
    ["letter", "spell", "pin", "craft", "build", "upgrade", "repair", "destroyed", "phase", "wave", "chest", "harvest", "quest"].forEach(function (n) {
      LH.bus.on(n, function () { dirty = true; });
    });
    LH.bus.on("phase", function (d) { if (d && d.phase === "warning") dirty = true; });
  }
  showMenu("main");
};
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { ui.init(); });
else ui.init();

// YÊU CẦU CHO MODULE KHÁC:
// - main.js: gọi LH.ui.update(dt) mỗi frame; bỏ qua LH.world.update khi !LH.ui.inGame() (menu đặt state.paused = true nhưng tốt hơn kiểm thêm).
// - world.js: npcInfo(id) nên trả { name, text, state, quest:{type,word}, word, choices:[{text,icon}|string] }.
// - render.js: pan(dx,dy) dịch camera theo px màn hình; ui truyền -(độ kéo của ngón tay). screenToTile/tileToScreen dùng tọa độ px CSS của canvas.
})();
