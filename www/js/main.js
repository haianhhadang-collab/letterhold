// Letterhold – Thành Chữ · main.js (tổng đạo diễn viết): khởi động và vòng lặp chính.
"use strict";
(function () {
  var canvas = document.getElementById("game");
  var last = 0, saveT = 0, started = false;

  function boot() {
    if (LH.audio && LH.audio.init) LH.audio.init();
    if (LH.ui && LH.ui.applySound) LH.ui.applySound(); else if (LH.audio && LH.audio.setVolume) LH.audio.setVolume(LH.profile.settings);
    if (LH.render && LH.render.init) LH.render.init(canvas);
    if (LH.ui && LH.ui.init) LH.ui.init();
    window.addEventListener("resize", function () { if (LH.render && LH.render.resize) LH.render.resize(); });
    // lưu khi app ẩn / đóng (chỉ ghi ở mốc sự kiện, không ghi theo chu kỳ)
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { safeSave(); if (LH.audio && LH.audio.pauseAll) LH.audio.pauseAll(); }
      else if (LH.audio && LH.audio.resumeAll) LH.audio.resumeAll();
    });
    window.addEventListener("pagehide", safeSave);
    // các mốc lưu
    ["spell", "wave", "upgrade"].forEach(function (ev) { LH.bus.on(ev, function () { saveT = 0.5; }); });
    LH.bus.on("phase", function (d) { if (d && d.phase === "break") saveT = 0.5; });
    // camera theo anh hùng khi vào màn
    LH.bus.on("phase", function (d) {
      if (d && d.phase === "build" && LH.state && LH.state.t < 0.1 && LH.render && LH.render.centerOn) LH.render.centerOn(LH.state.hero.x, LH.state.hero.y);
    });
    started = true;
    requestAnimationFrame(loop);
  }

  function safeSave() { try { if (LH.state && !LH.state.result && LH.world.save) LH.world.save(); } catch (e) { console.error(e); } }

  function loop(ts) {
    var dt = last ? (ts - last) / 1000 : 0.016;
    last = ts;
    if (dt > 0.05) dt = 0.05;
    try {
      var inGame = !(LH.ui && typeof LH.ui.inGame === "function") || LH.ui.inGame();
      if (LH.state && inGame && LH.world && LH.world.update) LH.world.update(dt);
      if (saveT > 0) { saveT -= dt; if (saveT <= 0) safeSave(); }
      if (LH.render && LH.render.draw) LH.render.draw(dt);
      if (LH.ui && LH.ui.update) LH.ui.update(dt);
    } catch (e) {
      console.error(e);
    }
    requestAnimationFrame(loop);
  }

  // Hỗ trợ kiểm thử tự động: LH.dev.fast(n) tua nhanh n giây mô phỏng
  LH.dev = {
    fast: function (sec, step) { step = step || 0.05; var n = Math.ceil(sec / step); for (var i = 0; i < n; i++) { if (LH.state) LH.world.update(step); } return LH.state ? { phase: LH.state.phase, wave: LH.state.wave, core: Math.round(LH.state.core.hp) } : null; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
