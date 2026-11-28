// Letterhold – Thành Chữ · maica.js: báo sự kiện cho robot Mai Ca khi game chạy trong app "Bạn Robot".
// App robot gắn cầu nối window.MaiCa.suKien(loại, từ). Chạy riêng (web, APK riêng) không có cầu nối thì tệp này không làm gì.
// Loại sự kiện: bat_dau, dung (kèm từ), sai (kèm từ), canh_bao, thang, thua, xong (hết lượt Vô tận),
// nhat (nhặt chữ: robot chỉ đổi mắt), hoat_dong (bé đang xây, khai thác: để Mai Ca khỏi rủ "chơi tiếp nào").
"use strict";
(function () {
  if (!window.LH || !LH.bus) return;

  function maiCa(k, tu) { try { if (window.MaiCa) window.MaiCa.suKien(k, tu || ""); } catch (e) { } }
  function tu(d) { return d && d.word ? String(d.word).toLowerCase() : ""; }

  // sự kiện dày (nhặt chữ, xây, khai thác) chỉ báo thưa thôi
  var lanCuoi = {};
  function thua(k, ms) {
    var bay = Date.now();
    if (lanCuoi[k] && bay - lanCuoi[k] < ms) return;
    lanCuoi[k] = bay;
    maiCa(k);
  }

  // vào màn mới (newGame phát phase "build" khi đồng hồ màn còn ở 0)
  LH.bus.on("phase", function (d) {
    if (d && d.phase === "build" && LH.state && LH.state.t < 0.1) maiCa("bat_dau");
  });
  // ghép xong một từ (cả thẻ ôn tập)
  LH.bus.on("spell", function (d) { maiCa("dung", tu(d)); });
  // chạm sai chữ khi ghép, trả lời sai câu đố của dân làng
  LH.bus.on("spellWrong", function (d) { maiCa("sai", tu(d)); });
  LH.bus.on("quizWrong", function (d) { maiCa("sai", tu(d)); });
  // mỗi đợt công thành
  LH.bus.on("wave", function () { maiCa("canh_bao"); });
  // hết màn
  LH.bus.on("won", function () { maiCa("thang"); });
  LH.bus.on("lost", function () { maiCa(LH.state && LH.state.mode === "endless" ? "xong" : "thua"); });
  // đang chơi
  LH.bus.on("letter", function () { thua("nhat", 1500); });
  ["build", "craft", "upgrade", "repair"].forEach(function (n) { LH.bus.on(n, function () { thua("hoat_dong", 4000); }); });
  LH.bus.on("harvest", function (d) { if (!d || !d.auto) thua("hoat_dong", 4000); });
})();
