// Letterhold – Thành Chữ · audio.js
// Tổng hợp nhạc nền, hiệu ứng âm thanh bằng Web Audio API (không dùng tệp nhạc/sfx)
// và đọc tiếng Anh (voice/<text>.mp3 → AndroidTTS → speechSynthesis en-US).
// Script thường gắn vào window.LH, tương thích Chrome 83 (không ?., ??, replaceAll, .at()).
"use strict";
(function () {
  var LH = window.LH = window.LH || {};

  var LOOKAHEAD = 0.1;      // lập lịch trước 0,1 giây
  var SCHEDULE_MS = 25;     // kiểm tra mỗi 25 ms
  var FADE_TIME = 0.6;      // thời gian fade khi chuyển bản nhạc (giây)
  var MUSIC_SCALE = 0.30;   // nhạc nền nhỏ hơn hiệu ứng
  var SFX_SCALE = 0.85;
  var SFX_WINDOW_MS = 100;  // cửa sổ giới hạn đồng thời mỗi hiệu ứng
  var SFX_MAX_IN_WIN = 6;   // tối đa 6 tiếng cùng tên trong 100 ms
  var HIT_BUS_MAX_PER_SEC = 8;

  var ctx = null;
  var masterGain = null;
  var musicBus = null;
  var sfxBus = null;
  var noiseBuffer = null;

  var initialized = false;
  var unlockBound = false;
  var paused = false;

  var vol = { music: 0.6, sfx: 0.8, voice: 1.0 };

  // Trạng thái nhạc nền
  var desiredMusic = null;  // tên bản nhạc muốn phát (kể cả khi AudioContext chưa mở)
  var activeTracks = [];    // tối đa 2 track khi đang crossfade
  var schedTimer = null;
  var lastOneShotName = null;
  var lastOneShotAt = 0;

  // Giới hạn đồng thời hiệu ứng
  var sfxHistory = {};
  var hitBusTimes = [];

  // Giọng đọc (TTS / MP3)
  var voiceCache = {};      // key -> HTMLAudioElement
  var voiceMissing = {};    // key -> true
  var activeVoiceAudio = null;
  var voicePausedByAll = false;
  var sayToken = 0;
  var cachedEnVoice = null;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function nowMs() {
    return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  }

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // ---------- Khởi tạo AudioContext lười & mở khóa ở tương tác đầu ----------

  function getAudioContextCtor() {
    if (typeof window === "undefined") return null;
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function ensureContext() {
    if (ctx) return ctx;
    var AC = getAudioContextCtor();
    if (!AC) return null;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = 1.0;

      // Bộ nén nhẹ giúp không rè khi nhiều tháp bắn cùng lúc
      if (typeof ctx.createDynamicsCompressor === "function") {
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.12;
        masterGain.connect(comp);
        comp.connect(ctx.destination);
      } else {
        masterGain.connect(ctx.destination);
      }

      musicBus = ctx.createGain();
      musicBus.gain.value = vol.music * MUSIC_SCALE;
      musicBus.connect(masterGain);

      sfxBus = ctx.createGain();
      sfxBus.gain.value = vol.sfx * SFX_SCALE;
      sfxBus.connect(masterGain);

      noiseBuffer = createNoiseBuffer(ctx);
    } catch (e) {
      ctx = null;
      masterGain = null;
      musicBus = null;
      sfxBus = null;
      noiseBuffer = null;
    }
    return ctx;
  }

  function createNoiseBuffer(ac) {
    var len = Math.max(1, Math.floor((ac.sampleRate || 44100) * 2));
    var buf = ac.createBuffer(1, len, ac.sampleRate || 44100);
    var data = buf.getChannelData(0);
    // Dùng bộ sinh giả ngẫu nhiên nhẹ để tái lập ổn định
    var s = 0x12345678;
    for (var i = 0; i < len; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      data[i] = (s / 2147483648) - 1;
    }
    return buf;
  }

  function unbindUnlock() {
    if (!unlockBound || typeof window === "undefined") return;
    unlockBound = false;
    try {
      window.removeEventListener("pointerdown", onFirstGesture, true);
      window.removeEventListener("touchstart", onFirstGesture, true);
      window.removeEventListener("keydown", onFirstGesture, true);
    } catch (e) { }
  }

  function onFirstGesture() {
    var ac = ensureContext();
    if (!ac) {
      unbindUnlock();
      return;
    }
    try {
      if (ac.state === "suspended" && typeof ac.resume === "function") {
        var p = ac.resume();
        if (p && typeof p.then === "function") {
          p.then(function () {
            if (!paused && desiredMusic && activeTracks.length === 0) {
              startTrack(desiredMusic);
            }
          }, function () { });
        }
      }
    } catch (e) { }

    if (!paused && desiredMusic && activeTracks.length === 0) {
      startTrack(desiredMusic);
    }
    if (ac.state === "running") {
      unbindUnlock();
    }
  }

  function bindUnlock() {
    if (unlockBound || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    unlockBound = true;
    try {
      window.addEventListener("pointerdown", onFirstGesture, true);
      window.addEventListener("touchstart", onFirstGesture, true);
      window.addEventListener("keydown", onFirstGesture, true);
    } catch (e) {
      unlockBound = false;
    }
  }

  function syncSettingsFromProfile() {
    if (LH.profile && LH.profile.settings) {
      var st = LH.profile.settings, m = !!st.muted;   // tôn trọng nút tắt tiếng (tổng đạo diễn thêm)
      setVolume({ music: m ? 0 : st.music, sfx: m ? 0 : st.sfx, voice: (m || st.voice === false) ? 0 : 1 });
    }
  }

  function init() {
    if (!initialized) {
      initialized = true;
      syncSettingsFromProfile();
      initSpeechVoices();
    }
    bindUnlock();
    // Nếu đang được gọi trong một sự kiện tương tác người dùng, thử mở luôn
    if (ctx && ctx.state === "suspended" && !paused) {
      try { ctx.resume(); } catch (e) { }
    }
  }

  // ---------- Các bộ tổng hợp âm cơ bản ----------

  function safeStop(node, t) {
    try { node.stop(t); } catch (e) { }
  }

  function createNoiseSource(t, dur, offset) {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    var off = typeof offset === "number" ? offset : (Math.random() * 1.2);
    src.start(t, off % 1.5);
    safeStop(src, t + dur);
    return src;
  }

  // Marimba / gỗ vang vui tai cho nhạc Build & SFX
  function synthMarimba(dest, t, freq, dur, vel) {
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(vel * 0.25, t + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(dest);

    var o1 = ctx.createOscillator();
    o1.type = "sine";
    o1.frequency.setValueAtTime(freq, t);
    o1.connect(g);
    o1.start(t);
    safeStop(o1, t + dur + 0.02);

    // Họa âm bậc 4 nhẹ tạo âm sắc thanh gỗ
    var hg = ctx.createGain();
    hg.gain.setValueAtTime(0.0001, t);
    hg.gain.linearRampToValueAtTime(vel * 0.22, t + 0.003);
    hg.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.08, dur * 0.3));
    hg.connect(dest);

    var o2 = ctx.createOscillator();
    o2.type = "triangle";
    o2.frequency.setValueAtTime(freq * 3.98, t);
    o2.connect(hg);
    o2.start(t);
    safeStop(o2, t + Math.min(0.1, dur * 0.35));
  }

  // Tiếng gảy nhẹ (harp / kalimba) cho Menu & Build
  function synthPluck(dest, t, freq, dur, vel) {
    var f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(Math.min(5500, freq * 6), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 1.6), t + dur);

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    var o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(freq, t);
    o.connect(f);
    f.connect(g);
    g.connect(dest);

    o.start(t);
    safeStop(o, t + dur + 0.02);
  }

  // Nền pad êm cho Menu / Lose
  function synthPad(dest, t, freq, dur, vel) {
    var f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(1100, t);

    var g = ctx.createGain();
    var atk = Math.min(0.12, dur * 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + atk);
    g.gain.setValueAtTime(vel * 0.85, t + Math.max(atk + 0.01, dur * 0.72));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    var o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(freq, t);
    o.connect(f);
    f.connect(g);
    g.connect(dest);

    o.start(t);
    safeStop(o, t + dur + 0.03);
  }

  // Bass (soft cho Menu/Build, drive cho Siege/Boss)
  function synthBass(dest, t, freq, dur, vel, drive) {
    var f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(drive ? 620 : 380, t);
    f.frequency.exponentialRampToValueAtTime(drive ? 190 : 180, t + dur);

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    var o = ctx.createOscillator();
    o.type = drive ? "sawtooth" : "triangle";
    o.frequency.setValueAtTime(freq, t);
    o.connect(f);
    f.connect(g);
    g.connect(dest);

    o.start(t);
    safeStop(o, t + dur + 0.02);
  }

  // Kèn đồng (Brass) cho Siege, Boss, Win, Lose
  function synthBrass(dest, t, freq, dur, vel, bright) {
    var f = ctx.createBiquadFilter();
    f.type = "lowpass";
    var peakCut = bright ? Math.min(4200, freq * 5.2) : Math.min(2600, freq * 3.6);
    f.frequency.setValueAtTime(Math.max(220, freq * 1.3), t);
    f.frequency.linearRampToValueAtTime(peakCut, t + Math.min(0.06, dur * 0.25));
    f.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.6), t + dur);
    f.Q.value = bright ? 1.8 : 1.0;

    var g = ctx.createGain();
    var atk = Math.min(0.04, dur * 0.2);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + atk);
    g.gain.setValueAtTime(vel * 0.8, t + Math.max(atk + 0.01, dur * 0.78));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    var o1 = ctx.createOscillator();
    o1.type = "sawtooth";
    o1.frequency.setValueAtTime(freq, t);
    o1.connect(f);

    var o2 = ctx.createOscillator();
    o2.type = "triangle";
    o2.frequency.setValueAtTime(freq * 1.004, t);
    o2.connect(f);

    f.connect(g);
    g.connect(dest);

    o1.start(t);
    o2.start(t);
    safeStop(o1, t + dur + 0.03);
    safeStop(o2, t + dur + 0.03);
  }

  // Bộ gõ tổng hợp cho nhạc nền
  function synthDrum(dest, t, kind, vel) {
    if (kind === "kick" || kind === "taiko") {
      var dur = kind === "taiko" ? 0.34 : 0.20;
      var o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(kind === "taiko" ? 128 : 115, t);
      o.frequency.exponentialRampToValueAtTime(kind === "taiko" ? 46 : 40, t + dur * 0.7);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(g);
      g.connect(dest);
      o.start(t);
      safeStop(o, t + dur + 0.02);

      // Tiếng mặt da dùi trống
      if (noiseBuffer) {
        var ns = createNoiseSource(t, 0.045);
        var nf = ctx.createBiquadFilter();
        nf.type = "bandpass";
        nf.frequency.setValueAtTime(kind === "taiko" ? 500 : 800, t);
        var ng = ctx.createGain();
        ng.gain.setValueAtTime(vel * 0.28, t);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
        ns.connect(nf);
        nf.connect(ng);
        ng.connect(dest);
      }
      return;
    }

    if (kind === "tom") {
      var ot = ctx.createOscillator();
      ot.type = "triangle";
      ot.frequency.setValueAtTime(175, t);
      ot.frequency.exponentialRampToValueAtTime(84, t + 0.18);
      var gt = ctx.createGain();
      gt.gain.setValueAtTime(0.0001, t);
      gt.gain.linearRampToValueAtTime(vel, t + 0.004);
      gt.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      ot.connect(gt);
      gt.connect(dest);
      ot.start(t);
      safeStop(ot, t + 0.24);
      return;
    }

    if (kind === "snare") {
      if (noiseBuffer) {
        var sn = createNoiseSource(t, 0.14);
        var sf = ctx.createBiquadFilter();
        sf.type = "highpass";
        sf.frequency.setValueAtTime(1350, t);
        var sg = ctx.createGain();
        sg.gain.setValueAtTime(vel * 0.72, t);
        sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
        sn.connect(sf);
        sf.connect(sg);
        sg.connect(dest);
      }
      var sb = ctx.createOscillator();
      sb.type = "triangle";
      sb.frequency.setValueAtTime(210, t);
      sb.frequency.exponentialRampToValueAtTime(120, t + 0.07);
      var sbg = ctx.createGain();
      sbg.gain.setValueAtTime(vel * 0.45, t);
      sbg.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      sb.connect(sbg);
      sbg.connect(dest);
      sb.start(t);
      safeStop(sb, t + 0.09);
      return;
    }

    if (kind === "wood") {
      var ow = ctx.createOscillator();
      ow.type = "sine";
      ow.frequency.setValueAtTime(860, t);
      ow.frequency.exponentialRampToValueAtTime(640, t + 0.04);
      var gw = ctx.createGain();
      gw.gain.setValueAtTime(0.0001, t);
      gw.gain.linearRampToValueAtTime(vel, t + 0.002);
      gw.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      ow.connect(gw);
      gw.connect(dest);
      ow.start(t);
      safeStop(ow, t + 0.055);
      return;
    }

    if (kind === "hat" || kind === "shaker") {
      if (!noiseBuffer) return;
      var hd = kind === "shaker" ? 0.055 : 0.04;
      var hn = createNoiseSource(t, hd);
      var hf = ctx.createBiquadFilter();
      hf.type = "highpass";
      hf.frequency.setValueAtTime(kind === "shaker" ? 5200 : 6800, t);
      var hg = ctx.createGain();
      hg.gain.setValueAtTime(vel * 0.35, t);
      hg.gain.exponentialRampToValueAtTime(0.0001, t + hd);
      hn.connect(hf);
      hf.connect(hg);
      hg.connect(dest);
      return;
    }

    if (kind === "cymbal") {
      if (!noiseBuffer) return;
      var cn = createNoiseSource(t, 0.75);
      var cf = ctx.createBiquadFilter();
      cf.type = "highpass";
      cf.frequency.setValueAtTime(4200, t);
      var cg = ctx.createGain();
      cg.gain.setValueAtTime(vel * 0.45, t);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
      cn.connect(cf);
      cf.connect(cg);
      cg.connect(dest);
    }
  }

  // ---------- Định nghĩa các bản nhạc nền (mỗi bản lặp có 2 đoạn A/B) ----------
  // Mỗi bước là 1 nốt móc đơn (1/8 nốt). 0 = nghỉ.

  var TRACKS = {
    // "menu": Êm dịu, 84 BPM, giọng C trưởng, 64 bước (A: 0..31, B: 32..63)
    menu: {
      bpm: 84,
      loop: true,
      len: 64,
      lead: [
        // Đoạn A (C - Am - F - G)
        76, 0, 79, 0, 84, 0, 83, 79,
        81, 0, 76, 0, 72, 0, 76, 0,
        77, 0, 81, 0, 79, 0, 76, 0,
        74, 0, 79, 0, 74, 0, 0, 0,
        // Đoạn B (Em - Am - Dm - G)
        79, 0, 83, 0, 86, 0, 83, 79,
        84, 0, 81, 0, 76, 0, 79, 0,
        77, 0, 74, 0, 81, 0, 79, 77,
        79, 0, 74, 0, 72, 0, 0, 0
      ],
      arp: [
        // Rải hợp âm nhẹ
        60, 64, 67, 71, 67, 64, 60, 67,
        57, 60, 64, 67, 64, 60, 57, 64,
        53, 57, 60, 64, 60, 57, 53, 60,
        55, 59, 62, 67, 62, 59, 55, 62,
        64, 67, 71, 74, 71, 67, 64, 71,
        57, 60, 64, 69, 64, 60, 57, 64,
        62, 65, 69, 72, 69, 65, 62, 69,
        55, 59, 62, 67, 62, 59, 55, 59
      ],
      bass: [
        48, 0, 0, 0, 48, 0, 0, 0,
        45, 0, 0, 0, 45, 0, 0, 0,
        41, 0, 0, 0, 41, 0, 0, 0,
        43, 0, 0, 0, 43, 0, 0, 0,
        52, 0, 0, 0, 52, 0, 0, 0,
        45, 0, 0, 0, 45, 0, 0, 0,
        50, 0, 0, 0, 50, 0, 0, 0,
        43, 0, 0, 0, 43, 0, 47, 0
      ],
      step: function (dest, t, i, sd) {
        var l = this.lead[i];
        var a = this.arp[i];
        var b = this.bass[i];
        if (l) synthPluck(dest, t, midiToFreq(l), sd * 2.4, 0.24);
        if (a) synthPluck(dest, t, midiToFreq(a), sd * 1.4, 0.11);
        if (b) {
          synthBass(dest, t, midiToFreq(b), sd * 3.6, 0.20, false);
          if (i % 8 === 0) synthPad(dest, t, midiToFreq(b + 12), sd * 7.2, 0.08);
        }
      }
    },

    // "build": Vui tươi kiểu sa bàn đồ chơi, 106 BPM, C trưởng, marimba/pluck + bass nhẹ, A/B 64 bước
    build: {
      bpm: 106,
      loop: true,
      len: 64,
      lead: [
        // Đoạn A (C - G - Am - F - C - G - C)
        72, 0, 76, 79, 81, 0, 79, 0,
        74, 0, 79, 76, 74, 0, 71, 0,
        72, 76, 81, 0, 79, 76, 72, 0,
        77, 0, 76, 74, 72, 0, 79, 0,
        // Đoạn B (F - C - Dm - G - Am - F - G - C)
        81, 0, 84, 81, 79, 0, 76, 0,
        77, 79, 81, 0, 79, 0, 74, 0,
        76, 0, 79, 81, 84, 0, 81, 79,
        74, 76, 79, 83, 84, 0, 0, 0
      ],
      harmony: [
        64, 0, 0, 67, 69, 0, 67, 0,
        62, 0, 0, 67, 62, 0, 67, 0,
        64, 0, 69, 0, 67, 0, 64, 0,
        65, 0, 64, 62, 60, 0, 67, 0,
        69, 0, 72, 69, 67, 0, 64, 0,
        65, 0, 69, 0, 67, 0, 62, 0,
        64, 0, 67, 69, 72, 0, 69, 67,
        62, 64, 67, 71, 72, 0, 67, 0
      ],
      bass: [
        48, 0, 55, 0, 48, 0, 52, 0,
        43, 0, 50, 0, 43, 0, 47, 0,
        45, 0, 52, 0, 45, 0, 48, 0,
        41, 0, 43, 0, 48, 0, 55, 0,
        41, 0, 48, 0, 48, 0, 55, 0,
        50, 0, 53, 0, 43, 0, 50, 0,
        45, 0, 52, 0, 41, 0, 48, 0,
        43, 0, 50, 0, 48, 0, 55, 0
      ],
      step: function (dest, t, i, sd) {
        var l = this.lead[i];
        var h = this.harmony[i];
        var b = this.bass[i];
        if (l) synthMarimba(dest, t, midiToFreq(l), sd * 1.9, 0.30);
        if (h) synthPluck(dest, t, midiToFreq(h), sd * 1.3, 0.14);
        if (b) synthBass(dest, t, midiToFreq(b), sd * 1.6, 0.25, false);

        // Nhịp đồ chơi vui nhộn: trống nhẹ + phách gỗ + shaker
        var beat = i % 8;
        if (beat === 0 || beat === 4) {
          synthDrum(dest, t, "kick", 0.22);
        }
        if (beat === 2 || beat === 6) {
          synthDrum(dest, t, "wood", 0.16);
        }
        if (beat === 1 || beat === 3 || beat === 5 || beat === 7) {
          synthDrum(dest, t, "shaker", 0.14);
        }
        if (i === 31 || i === 63) {
          synthDrum(dest, t, "wood", 0.20);
        }
      }
    },

    // "siege": Trống trận dồn dập, 130 BPM, giọng Rê thứ (Dm), A/B 64 bước
    siege: {
      bpm: 130,
      loop: true,
      len: 64,
      lead: [
        // Đoạn A (Dm - Bb - C - Dm)
        62, 0, 65, 0, 69, 0, 69, 65,
        70, 0, 69, 67, 65, 0, 62, 0,
        67, 0, 69, 0, 72, 0, 70, 67,
        69, 0, 65, 64, 62, 0, 0, 0,
        // Đoạn B (Gm - Dm - Bb - A7)
        74, 0, 72, 70, 69, 0, 67, 0,
        69, 70, 74, 0, 72, 70, 69, 0,
        70, 0, 69, 67, 65, 0, 67, 69,
        69, 0, 73, 0, 76, 0, 73, 0
      ],
      bass: [
        // Ostinato dồn dập
        38, 38, 50, 38, 38, 38, 50, 45,
        46, 46, 58, 46, 46, 46, 53, 46,
        48, 48, 60, 48, 48, 48, 55, 48,
        38, 38, 50, 38, 45, 45, 48, 45,
        43, 43, 55, 43, 43, 43, 50, 43,
        38, 38, 50, 38, 38, 38, 45, 38,
        46, 46, 58, 46, 46, 46, 53, 46,
        45, 45, 57, 45, 45, 48, 49, 45
      ],
      step: function (dest, t, i, sd) {
        var l = this.lead[i];
        var b = this.bass[i];
        if (l) synthBrass(dest, t, midiToFreq(l), sd * 1.9, 0.25, false);
        if (b) synthBass(dest, t, midiToFreq(b), sd * 0.9, 0.26, true);

        // Trống trận
        var beat = i % 8;
        if (beat === 0 || beat === 3 || beat === 4) {
          synthDrum(dest, t, "taiko", beat === 0 ? 0.44 : 0.32);
        }
        if (beat === 2 || beat === 6) {
          synthDrum(dest, t, "snare", 0.34);
        }
        if (beat === 5 || beat === 7) {
          synthDrum(dest, t, "tom", 0.24);
        }
        // Dồn trống cuối đoạn A/B
        if (i >= 28 && i <= 31 || i >= 60 && i <= 63) {
          synthDrum(dest, t, "snare", 0.28 + (i % 4) * 0.05);
        }
        if (i % 2 === 1) {
          synthDrum(dest, t, "hat", 0.16);
        }
      }
    },

    // "boss": Căng thẳng tột độ, 144 BPM, Mi Phrygian (E-F-G-A-B-C-D), A/B 64 bước
    boss: {
      bpm: 144,
      loop: true,
      len: 64,
      lead: [
        // Đoạn A (Em - F - Em - B)
        64, 65, 67, 0, 71, 0, 72, 71,
        69, 0, 67, 65, 64, 0, 63, 64,
        64, 67, 71, 0, 76, 0, 72, 71,
        71, 0, 75, 0, 71, 0, 0, 0,
        // Đoạn B (Am - F - Dm/B - B7 leo cao kịch tính)
        76, 0, 77, 76, 74, 0, 72, 0,
        77, 0, 76, 74, 72, 0, 71, 0,
        74, 76, 77, 79, 81, 0, 79, 77,
        75, 0, 79, 75, 76, 0, 71, 0
      ],
      arp: [
        52, 59, 64, 59, 53, 60, 65, 60,
        52, 59, 64, 59, 51, 59, 63, 59,
        52, 59, 64, 59, 53, 60, 65, 60,
        47, 54, 59, 63, 59, 54, 47, 59,
        57, 64, 69, 64, 53, 60, 65, 60,
        50, 57, 62, 57, 47, 54, 59, 54,
        53, 60, 65, 69, 50, 57, 62, 65,
        47, 54, 59, 63, 66, 63, 59, 54
      ],
      bass: [
        40, 40, 52, 40, 41, 41, 53, 41,
        40, 40, 52, 40, 39, 39, 51, 39,
        40, 40, 52, 40, 41, 41, 53, 41,
        35, 35, 47, 35, 35, 42, 47, 42,
        45, 45, 57, 45, 41, 41, 53, 41,
        38, 38, 50, 38, 35, 35, 47, 35,
        41, 41, 53, 41, 38, 38, 50, 38,
        35, 35, 47, 35, 47, 42, 39, 35
      ],
      step: function (dest, t, i, sd) {
        var l = this.lead[i];
        var a = this.arp[i];
        var b = this.bass[i];
        if (l) synthBrass(dest, t, midiToFreq(l), sd * 1.7, 0.28, true);
        if (a) synthPluck(dest, t, midiToFreq(a), sd * 0.85, 0.13);
        if (b) synthBass(dest, t, midiToFreq(b), sd * 0.85, 0.30, true);

        // Bộ gõ dày đặc, dữ dội hơn siege
        var beat = i % 8;
        if (beat === 0 || beat === 2 || beat === 4 || beat === 5) {
          synthDrum(dest, t, "taiko", beat === 0 ? 0.50 : 0.34);
        }
        if (beat === 2 || beat === 6 || (i >= 56 && beat % 2 === 0)) {
          synthDrum(dest, t, "snare", 0.38);
        }
        if (beat === 3 || beat === 7) {
          synthDrum(dest, t, "tom", 0.28);
        }
        if (i === 0 || i === 32) {
          synthDrum(dest, t, "cymbal", 0.36);
        }
        synthDrum(dest, t, "hat", (i % 2 === 0) ? 0.20 : 0.12);
      }
    },

    // "win": Đoạn thắng ~3,6 giây, không lặp
    win: {
      bpm: 124,
      loop: false,
      len: 14,
      step: function (dest, t, i, sd) {
        // Fanfare rộn ràng (C trưởng)
        var melody = [67, 72, 76, 79, 0, 77, 81, 79, 83, 84, 0, 0, 0, 0];
        var bass =   [48, 0,  48, 0,  0, 41, 0,  43, 0,  48, 0, 0, 0, 0];
        var n = melody[i];
        var b = bass[i];
        if (n) {
          var isEnd = (i === 9);
          synthBrass(dest, t, midiToFreq(n), isEnd ? sd * 5.2 : sd * 1.4, isEnd ? 0.34 : 0.28, true);
          synthMarimba(dest, t, midiToFreq(n + 12), isEnd ? sd * 3.5 : sd * 1.2, 0.22);
        }
        if (b) {
          synthBass(dest, t, midiToFreq(b), (i === 9) ? sd * 5.0 : sd * 1.8, 0.28, false);
        }
        if (i === 9) {
          // Hợp âm trưởng sáng + chuông lấp lánh + chũm chọe
          synthBrass(dest, t, midiToFreq(76), sd * 5.0, 0.22, true);
          synthBrass(dest, t, midiToFreq(79), sd * 5.0, 0.22, true);
          synthDrum(dest, t, "taiko", 0.45);
          synthDrum(dest, t, "cymbal", 0.40);
          synthMarimba(dest, t + 0.08, midiToFreq(88), 0.7, 0.18);
          synthMarimba(dest, t + 0.16, midiToFreq(91), 0.8, 0.18);
          synthMarimba(dest, t + 0.24, midiToFreq(96), 1.0, 0.22);
        } else if (i < 9) {
          if (i % 2 === 0) synthDrum(dest, t, "snare", 0.26);
          if (i === 0 || i === 5 || i === 7) synthDrum(dest, t, "taiko", 0.32);
        }
      }
    },

    // "lose": Đoạn thua ~3,6 giây, không lặp
    lose: {
      bpm: 90,
      loop: false,
      len: 10,
      step: function (dest, t, i, sd) {
        // Giai điệu thứ hạ xuống êm, không gắt
        var melody = [69, 0, 67, 0, 65, 64, 62, 0, 0, 0];
        var bass =   [50, 0, 46, 0, 45, 0,  38, 0, 0, 0];
        var n = melody[i];
        var b = bass[i];
        if (n) {
          var isEnd = (i === 6);
          synthBrass(dest, t, midiToFreq(n), isEnd ? sd * 4.0 : sd * 1.9, 0.24, false);
          synthPad(dest, t, midiToFreq(n - 12), isEnd ? sd * 4.2 : sd * 2.0, 0.14);
        }
        if (b) {
          synthBass(dest, t, midiToFreq(b), (i === 6) ? sd * 4.2 : sd * 2.0, 0.26, false);
        }
        if (i === 0 || i === 6) {
          synthDrum(dest, t, "taiko", 0.34);
        }
        if (i === 6) {
          synthPad(dest, t, midiToFreq(65), sd * 3.8, 0.12);
          synthPad(dest, t, midiToFreq(69), sd * 3.8, 0.10);
        }
      }
    }
  };

  // ---------- Bộ lập lịch nhìn trước (setInterval 25 ms, lookahead 0,1 s) ----------

  function disconnectTrackLater(track) {
    setTimeout(function () {
      try { track.gain.disconnect(); } catch (e) { }
    }, 150);
  }

  function scheduleTick() {
    if (!ctx || paused || ctx.state !== "running") return;
    var now = ctx.currentTime;
    var horizon = now + LOOKAHEAD;

    for (var k = activeTracks.length - 1; k >= 0; k--) {
      var tr = activeTracks[k];

      // Gỡ track đã fade xong
      if (tr.fadeEnd !== null && now >= tr.fadeEnd) {
        activeTracks.splice(k, 1);
        disconnectTrackLater(tr);
        continue;
      }

      // Gỡ track 1 lần đã phát hết đuôi âm
      if (tr.doneAt !== null && now >= tr.doneAt) {
        activeTracks.splice(k, 1);
        disconnectTrackLater(tr);
        continue;
      }

      // Chống dồn nốt sau khi tab bị treo lâu
      if (now - tr.nextTime > 0.5) {
        tr.nextTime = now + 0.03;
      }

      var def = tr.def;
      var stepDur = 60 / def.bpm / 2;

      while (tr.nextTime < horizon) {
        if (tr.fadeEnd !== null && tr.nextTime >= tr.fadeEnd) break;
        if (tr.stepIdx >= def.len) {
          if (def.loop) {
            tr.stepIdx = 0;
          } else {
            if (tr.doneAt === null) {
              tr.doneAt = tr.nextTime + 1.5;
            }
            break;
          }
        }
        try {
          def.step(tr.gain, tr.nextTime, tr.stepIdx, stepDur);
        } catch (e) { }
        tr.stepIdx++;
        tr.nextTime += stepDur;
      }
    }

    if (activeTracks.length === 0) {
      stopScheduler();
    }
  }

  function startScheduler() {
    if (schedTimer !== null) return;
    schedTimer = setInterval(scheduleTick, SCHEDULE_MS);
    scheduleTick();
  }

  function stopScheduler() {
    if (schedTimer !== null) {
      clearInterval(schedTimer);
      schedTimer = null;
    }
  }

  function fadeOutTracks(now) {
    for (var i = 0; i < activeTracks.length; i++) {
      var tr = activeTracks[i];
      if (tr.fadeEnd !== null) continue;
      try {
        var cur = tr.gain.gain.value;
        tr.gain.gain.cancelScheduledValues(now);
        tr.gain.gain.setValueAtTime(Math.max(0.0001, cur), now);
        tr.gain.gain.linearRampToValueAtTime(0.0001, now + FADE_TIME);
      } catch (e) { }
      tr.fadeEnd = now + FADE_TIME + 0.04;
    }
  }

  function startTrack(name) {
    if (!ctx || !musicBus) return;
    var now = ctx.currentTime;
    fadeOutTracks(now);

    if (!name || !TRACKS[name]) {
      return;
    }

    var def = TRACKS[name];
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(1.0, now + FADE_TIME);
    g.connect(musicBus);

    activeTracks.push({
      name: name,
      def: def,
      gain: g,
      stepIdx: 0,
      nextTime: now + 0.04,
      fadeEnd: null,
      doneAt: null
    });

    if (!paused) {
      startScheduler();
    }
  }

  function music(name) {
    var target = (name && TRACKS[name]) ? name : null;
    var nowT = nowMs();

    // Tránh khởi động lại bản nhạc lặp đang phát
    if (target && target === desiredMusic) {
      var def = TRACKS[target];
      if (def.loop) {
        for (var i = 0; i < activeTracks.length; i++) {
          if (activeTracks[i].name === target && activeTracks[i].fadeEnd === null) {
            return;
          }
        }
      } else {
        // Tránh lặp đôi khi bus bắn cả "phase: won" lẫn "won"
        if (lastOneShotName === target && (nowT - lastOneShotAt) < 1000) {
          return;
        }
      }
    }

    desiredMusic = target;
    if (target && !TRACKS[target].loop) {
      lastOneShotName = target;
      lastOneShotAt = nowT;
    }

    if (!ctx) {
      // Nếu chưa tạo AudioContext (chưa có cử chỉ người dùng), ghi nhớ desiredMusic để phát khi mở khóa
      init();
      return;
    }

    startTrack(target);
  }

  // ---------- Hiệu ứng âm thanh (SFX) ----------

  function allowSfx(name) {
    var t = nowMs();
    var arr = sfxHistory[name];
    if (!arr) {
      arr = [];
      sfxHistory[name] = arr;
    }
    while (arr.length > 0 && (t - arr[0]) > SFX_WINDOW_MS) {
      arr.shift();
    }
    if (arr.length >= SFX_MAX_IN_WIN) return false;
    arr.push(t);
    return true;
  }

  function jitter(amount) {
    return 1 + (Math.random() * 2 - 1) * amount;
  }

  function playTone(dest, type, f0, f1, t, dur, gainPeak, atk) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== null && f1 !== f0) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    }
    var g = ctx.createGain();
    var a = typeof atk === "number" ? atk : 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    safeStop(o, t + dur + 0.02);
  }

  function playFilteredNoise(dest, filterType, f0, f1, q, t, dur, gainPeak, atk) {
    if (!noiseBuffer) return;
    var src = createNoiseSource(t, dur + 0.02);
    var flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(Math.max(40, f0), t);
    if (f1 !== null && f1 !== f0) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    }
    if (typeof q === "number") flt.Q.value = q;

    var g = ctx.createGain();
    var a = typeof atk === "number" ? atk : 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
  }

  var SFX_SYNTH = {
    pickup: function (dest, t, opts) {
      var combo = (opts && typeof opts.combo === "number") ? clamp(opts.combo, 0, 18) : 0;
      var mul = Math.pow(2, combo / 12);
      var f = 587.33 * mul; // D5 lên từng bán cung theo combo
      playTone(dest, "sine", f, f * 1.02, t, 0.14, 0.34, 0.004);
      playTone(dest, "triangle", f * 1.5, f * 1.52, t + 0.045, 0.16, 0.24, 0.004);
    },

    spell: function (dest, t) {
      // Fanfare ngắn vui tươi khi ghép xong từ
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        var st = t + i * 0.075;
        var dur = (i === notes.length - 1) ? 0.42 : 0.16;
        synthMarimba(dest, st, notes[i], dur, 0.34);
        playTone(dest, "triangle", notes[i] * 2, notes[i] * 2, st, dur * 0.7, 0.10, 0.004);
      }
    },

    build: function (dest, t) {
      // Búa gõ gỗ 2 nhịp chắc nịch
      for (var i = 0; i < 2; i++) {
        var st = t + i * 0.11;
        var p = i === 0 ? 1 : 1.12;
        playTone(dest, "triangle", 260 * p, 95 * p, st, 0.09, 0.38, 0.002);
        playFilteredNoise(dest, "bandpass", 1100 * p, 650 * p, 2.5, st, 0.06, 0.35, 0.002);
        playTone(dest, "sine", 540 * p, 420 * p, st, 0.055, 0.18, 0.002);
      }
    },

    craft: function (dest, t) {
      // Đe sắt / bánh răng + chuông hoàn thành
      playTone(dest, "triangle", 1320, 1280, t, 0.14, 0.24, 0.002);
      playTone(dest, "sine", 1980, 1940, t, 0.12, 0.15, 0.002);
      playFilteredNoise(dest, "highpass", 2800, 1800, 1.0, t, 0.04, 0.16, 0.002);
      synthMarimba(dest, t + 0.09, 880, 0.22, 0.28);
      synthMarimba(dest, t + 0.16, 1174.66, 0.28, 0.30);
    },

    click: function (dest, t) {
      playTone(dest, "sine", 760, 440, t, 0.04, 0.24, 0.002);
      playFilteredNoise(dest, "bandpass", 2200, 1500, 1.5, t, 0.025, 0.10, 0.001);
    },

    error: function (dest, t) {
      // Hai nốt trầm thân thiện (không chói tai)
      playTone(dest, "sawtooth", 240, 210, t, 0.11, 0.16, 0.005);
      playTone(dest, "triangle", 190, 150, t + 0.09, 0.17, 0.22, 0.005);
    },

    coin: function (dest, t) {
      playTone(dest, "sine", 987.77, 987.77, t, 0.10, 0.28, 0.002);
      playTone(dest, "sine", 1318.51, 1318.51, t + 0.065, 0.26, 0.30, 0.002);
      playTone(dest, "triangle", 2637.02, 2637.02, t + 0.065, 0.15, 0.10, 0.002);
    },

    arrow: function (dest, t) {
      var j = jitter(0.05);
      playTone(dest, "triangle", 480 * j, 190 * j, t, 0.075, 0.16, 0.002);
      playFilteredNoise(dest, "bandpass", 3400 * j, 1500 * j, 1.8, t, 0.085, 0.24, 0.003);
    },

    stone: function (dest, t) {
      // Máy bắn đá: tiếng cần gỗ bật + tiếng đá rít trầm
      var j = jitter(0.04);
      playTone(dest, "sawtooth", 170 * j, 70 * j, t, 0.16, 0.24, 0.004);
      playTone(dest, "triangle", 320 * j, 110 * j, t + 0.02, 0.18, 0.22, 0.004);
      playFilteredNoise(dest, "lowpass", 900 * j, 260 * j, 1.4, t + 0.01, 0.22, 0.32, 0.01);
    },

    fire: function (dest, t) {
      var j = jitter(0.05);
      playFilteredNoise(dest, "bandpass", 1400 * j, 480 * j, 1.2, t, 0.24, 0.30, 0.015);
      playFilteredNoise(dest, "highpass", 3200 * j, 2000 * j, 0.8, t + 0.02, 0.16, 0.14, 0.01);
      playTone(dest, "sine", 160 * j, 90 * j, t, 0.16, 0.14, 0.01);
    },

    bolt: function (dest, t) {
      // Nỏ lớn: tiếng dây bật sắc gọn + mũi tên nặng lao vút
      var j = jitter(0.04);
      playTone(dest, "sawtooth", 720 * j, 220 * j, t, 0.065, 0.20, 0.001);
      playTone(dest, "square", 320 * j, 140 * j, t, 0.05, 0.12, 0.001);
      playFilteredNoise(dest, "bandpass", 4200 * j, 1600 * j, 2.2, t + 0.008, 0.09, 0.26, 0.002);
    },

    cannon: function (dest, t) {
      var j = jitter(0.04);
      playTone(dest, "sine", 135 * j, 36 * j, t, 0.36, 0.52, 0.003);
      playTone(dest, "triangle", 95 * j, 30 * j, t, 0.28, 0.32, 0.003);
      playFilteredNoise(dest, "lowpass", 1100 * j, 140 * j, 0.9, t, 0.38, 0.48, 0.003);
    },

    rocket: function (dest, t) {
      var j = jitter(0.04);
      playTone(dest, "sine", 220 * j, 920 * j, t, 0.24, 0.16, 0.01);
      playFilteredNoise(dest, "bandpass", 900 * j, 3400 * j, 2.0, t, 0.30, 0.30, 0.015);
      playTone(dest, "triangle", 140 * j, 75 * j, t, 0.09, 0.24, 0.002);
    },

    laser: function (dest, t) {
      var j = jitter(0.04);
      playTone(dest, "sawtooth", 1680 * j, 340 * j, t, 0.14, 0.20, 0.002);
      playTone(dest, "sine", 2400 * j, 620 * j, t, 0.12, 0.18, 0.002);
    },

    explode: function (dest, t) {
      var j = jitter(0.05);
      playTone(dest, "sine", 110 * j, 28 * j, t, 0.42, 0.50, 0.003);
      playFilteredNoise(dest, "lowpass", 1400 * j, 110 * j, 1.1, t, 0.48, 0.52, 0.004);
      playFilteredNoise(dest, "bandpass", 600 * j, 220 * j, 1.5, t + 0.03, 0.30, 0.24, 0.005);
    },

    hit: function (dest, t) {
      var j = jitter(0.08);
      playTone(dest, "triangle", 210 * j, 85 * j, t, 0.055, 0.22, 0.002);
      playFilteredNoise(dest, "bandpass", 1500 * j, 700 * j, 1.4, t, 0.045, 0.18, 0.001);
    },

    enemyDie: function (dest, t) {
      var j = jitter(0.06);
      playTone(dest, "triangle", 420 * j, 130 * j, t, 0.14, 0.26, 0.003);
      playTone(dest, "sine", 260 * j, 90 * j, t + 0.04, 0.12, 0.20, 0.003);
      playFilteredNoise(dest, "bandpass", 1800 * j, 600 * j, 1.2, t + 0.02, 0.09, 0.16, 0.002);
    },

    coreHit: function (dest, t) {
      // Tiếng đập trầm cảnh báo vào lõi thành
      playTone(dest, "sine", 95, 34, t, 0.42, 0.58, 0.004);
      playTone(dest, "sawtooth", 125, 58, t, 0.30, 0.22, 0.005);
      playFilteredNoise(dest, "lowpass", 420, 120, 1.2, t, 0.32, 0.36, 0.004);
    },

    wave: function (dest, t) {
      // Kèn hiệu gọi đợt công thành
      synthBrass(dest, t, 293.66, 0.34, 0.32, false);        // D4
      synthBrass(dest, t + 0.26, 440.00, 0.62, 0.38, true);  // A4
      synthDrum(dest, t, "taiko", 0.34);
      synthDrum(dest, t + 0.26, "taiko", 0.42);
    },

    won: function (dest, t) {
      // Chùm chuông thắng lợi rực rỡ
      var notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      for (var i = 0; i < notes.length; i++) {
        synthMarimba(dest, t + i * 0.06, notes[i], 0.45, 0.26);
      }
    },

    lost: function (dest, t) {
      // Tiếng thất bại trầm chậm
      playTone(dest, "triangle", 329.63, 311.13, t, 0.24, 0.24, 0.01);
      playTone(dest, "triangle", 293.66, 261.63, t + 0.22, 0.26, 0.24, 0.01);
      playTone(dest, "sine", 220.00, 146.83, t + 0.46, 0.45, 0.28, 0.01);
    },

    shout: function (dest, t) {
      // Hô xung phong: kèn lệnh dâng cao + xung khí thế
      synthBrass(dest, t, 392.00, 0.18, 0.28, true);
      synthBrass(dest, t + 0.12, 523.25, 0.36, 0.34, true);
      playTone(dest, "sine", 240, 620, t, 0.26, 0.20, 0.01);
      playFilteredNoise(dest, "bandpass", 600, 2200, 1.5, t, 0.28, 0.22, 0.02);
    },

    bell: function (dest, t) {
      // Chuông thành ngân vang nhiều họa âm kim loại
      var partials = [
        [523.25, 1.40, 0.32],
        [1046.5, 1.10, 0.20],
        [1244.5, 0.90, 0.14], // quãng 3 thứ đặc trưng chuông đồng
        [1567.98, 0.85, 0.14],
        [2093.0, 0.60, 0.10]
      ];
      for (var i = 0; i < partials.length; i++) {
        var p = partials[i];
        playTone(dest, "sine", p[0], p[0] * 0.998, t, p[1], p[2], 0.002);
      }
      playFilteredNoise(dest, "bandpass", 3600, 2400, 3.0, t, 0.03, 0.18, 0.001);
    },

    chest: function (dest, t) {
      // Mở rương báu: chốt gỗ + hợp âm lấp lánh
      playTone(dest, "triangle", 220, 340, t, 0.08, 0.22, 0.003);
      var arp = [659.25, 783.99, 987.77, 1318.51, 1567.98];
      for (var i = 0; i < arp.length; i++) {
        var st = t + 0.06 + i * 0.055;
        playTone(dest, "sine", arp[i], arp[i], st, 0.28, 0.24, 0.003);
        playTone(dest, "triangle", arp[i] * 2, arp[i] * 2, st, 0.14, 0.08, 0.003);
      }
    },

    levelup: function (dest, t) {
      // Nâng cấp công trình / lõi thành
      var notes = [440, 554.37, 659.25, 880, 1108.73];
      for (var i = 0; i < notes.length; i++) {
        var st = t + i * 0.065;
        var dur = (i === notes.length - 1) ? 0.45 : 0.16;
        synthMarimba(dest, st, notes[i], dur, 0.30);
        if (i === notes.length - 1) {
          synthBrass(dest, st, notes[i] * 0.5, 0.42, 0.22, true);
        }
      }
    }
  };

  function sfx(name, opts) {
    if (!name || !SFX_SYNTH[name]) return;
    if (paused || vol.sfx <= 0) return;

    // Nếu chưa có context, cố gắn unlock (an toàn không lỗi)
    if (!ctx) {
      init();
      return;
    }
    if (ctx.state === "suspended") {
      try { ctx.resume(); } catch (e) { }
    }
    if (ctx.state !== "running" || !sfxBus) return;

    if (!allowSfx(name)) return;

    try {
      SFX_SYNTH[name](sfxBus, ctx.currentTime + 0.005, opts || null);
    } catch (e) { }
  }

  // ---------- Đọc tiếng Anh: voice/<text>.mp3 → AndroidTTS → speechSynthesis ----------

  function pickEnUSVoice() {
    if (typeof window === "undefined" || !window.speechSynthesis || typeof window.speechSynthesis.getVoices !== "function") {
      return null;
    }
    try {
      var list = window.speechSynthesis.getVoices() || [];
      var fallbackEn = null;
      for (var i = 0; i < list.length; i++) {
        var v = list[i];
        var lang = (v && v.lang) ? String(v.lang).toLowerCase() : "";
        if (lang === "en-us" || lang === "en_us") {
          cachedEnVoice = v;
          return v;
        }
        if (!fallbackEn && lang.indexOf("en") === 0) {
          fallbackEn = v;
        }
      }
      cachedEnVoice = fallbackEn;
      return fallbackEn;
    } catch (e) {
      return null;
    }
  }

  function initSpeechVoices() {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    pickEnUSVoice();
    try {
      if (typeof window.speechSynthesis.addEventListener === "function") {
        window.speechSynthesis.addEventListener("voiceschanged", pickEnUSVoice);
      } else {
        window.speechSynthesis.onvoiceschanged = pickEnUSVoice;
      }
    } catch (e) { }
  }

  function cancelSpeech() {
    voicePausedByAll = false;
    if (activeVoiceAudio) {
      try {
        activeVoiceAudio.pause();
        activeVoiceAudio.currentTime = 0;
      } catch (e) { }
      activeVoiceAudio = null;
    }
    if (typeof window !== "undefined") {
      if (window.AndroidTTS && typeof window.AndroidTTS.stop === "function") {
        try { window.AndroidTTS.stop(); } catch (e) { }
      }
      if (window.speechSynthesis && typeof window.speechSynthesis.cancel === "function") {
        try { window.speechSynthesis.cancel(); } catch (e) { }
      }
    }
  }

  function speakFallback(text, token) {
    if (token !== sayToken || paused || vol.voice <= 0) return;
    if (typeof window === "undefined") return;

    // Bước 2: window.AndroidTTS.speak(text)
    if (window.AndroidTTS && typeof window.AndroidTTS.speak === "function") {
      try {
        window.AndroidTTS.speak(text);
        return;
      } catch (e) { }
    }

    // Bước 3: Web Speech API (speechSynthesis) giọng en-US, rate 0.9
    if (window.speechSynthesis && typeof window.SpeechSynthesisUtterance === "function") {
      try {
        window.speechSynthesis.cancel();
        var utter = new window.SpeechSynthesisUtterance(text);
        utter.lang = "en-US";
        utter.rate = 0.9;
        utter.volume = clamp(vol.voice, 0, 1);
        var v = cachedEnVoice || pickEnUSVoice();
        if (v) utter.voice = v;
        window.speechSynthesis.speak(utter);
      } catch (e) { }
    }
  }

  function say(text) {
    if (text === null || text === undefined) return;
    var clean = String(text).trim();
    if (!clean) return;
    if (paused || vol.voice <= 0) return;

    sayToken++;
    var token = sayToken;
    cancelSpeech();

    var key = clean.toLowerCase();

    // Bước 1: Thử phát voice/<text viết thường>.mp3 (có cache, nhớ tệp thiếu)
    if (typeof Audio === "function" && !voiceMissing[key]) {
      var audioEl = voiceCache[key];
      if (!audioEl) {
        try {
          audioEl = new Audio("voice/" + encodeURIComponent(key) + ".mp3");
          audioEl.preload = "auto";
          voiceCache[key] = audioEl;
        } catch (e) {
          voiceMissing[key] = true;
          audioEl = null;
        }
      }

      if (audioEl) {
        var fellBack = false;
        var handleFail = function (markMissing) {
          if (fellBack) return;
          fellBack = true;
          if (markMissing) {
            voiceMissing[key] = true;
            delete voiceCache[key];
          }
          if (activeVoiceAudio === audioEl) activeVoiceAudio = null;
          speakFallback(clean, token);
        };

        audioEl.onerror = function () {
          handleFail(true);
        };
        audioEl.onended = function () {
          if (activeVoiceAudio === audioEl) activeVoiceAudio = null;
        };

        try {
          audioEl.volume = clamp(vol.voice, 0, 1);
          audioEl.currentTime = 0;
          activeVoiceAudio = audioEl;
          var playPromise = audioEl.play();
          if (playPromise && typeof playPromise.then === "function") {
            playPromise.then(function () {
              if (token !== sayToken) {
                try { audioEl.pause(); } catch (e) { }
              }
            }, function (err) {
              var isAutoplayBlock = err && err.name === "NotAllowedError";
              handleFail(!isAutoplayBlock);
            });
          }
          return;
        } catch (e) {
          handleFail(true);
          return;
        }
      }
    }

    // Nếu không có HTMLAudio hoặc đã biết thiếu tệp mp3
    speakFallback(clean, token);
  }

  // ---------- Âm lượng & Tạm dừng / Tiếp tục ----------

  function setVolume(opts) {
    if (!opts || typeof opts !== "object") return;
    if (typeof opts.music === "number" && !isNaN(opts.music)) {
      vol.music = clamp(opts.music, 0, 1);
    }
    if (typeof opts.sfx === "number" && !isNaN(opts.sfx)) {
      vol.sfx = clamp(opts.sfx, 0, 1);
    }
    if (typeof opts.voice === "number" && !isNaN(opts.voice)) {
      vol.voice = clamp(opts.voice, 0, 1);
    } else if (typeof opts.voice === "boolean") {
      vol.voice = opts.voice ? 1 : 0;
    }

    if (ctx && musicBus) {
      try {
        var now = ctx.currentTime;
        musicBus.gain.cancelScheduledValues(now);
        musicBus.gain.setTargetAtTime(vol.music * MUSIC_SCALE, now, 0.03);
      } catch (e) {
        musicBus.gain.value = vol.music * MUSIC_SCALE;
      }
    }
    if (ctx && sfxBus) {
      try {
        var now2 = ctx.currentTime;
        sfxBus.gain.cancelScheduledValues(now2);
        sfxBus.gain.setTargetAtTime(vol.sfx * SFX_SCALE, now2, 0.02);
      } catch (e) {
        sfxBus.gain.value = vol.sfx * SFX_SCALE;
      }
    }
    if (activeVoiceAudio) {
      try { activeVoiceAudio.volume = clamp(vol.voice, 0, 1); } catch (e) { }
      if (vol.voice <= 0) {
        cancelSpeech();
      }
    }
  }

  function pauseAll() {
    paused = true;
    stopScheduler();
    if (ctx && ctx.state === "running" && typeof ctx.suspend === "function") {
      try { ctx.suspend(); } catch (e) { }
    }
    if (activeVoiceAudio && !activeVoiceAudio.paused) {
      try {
        activeVoiceAudio.pause();
        voicePausedByAll = true;
      } catch (e) { }
    }
    if (typeof window !== "undefined" && window.speechSynthesis && typeof window.speechSynthesis.pause === "function") {
      try {
        if (window.speechSynthesis.speaking) window.speechSynthesis.pause();
      } catch (e) { }
    }
  }

  function resumeAll() {
    paused = false;
    if (ctx && ctx.state === "suspended" && typeof ctx.resume === "function") {
      try {
        var p = ctx.resume();
        if (p && typeof p.then === "function") {
          p.then(function () {
            resetTrackClocks();
            if (activeTracks.length > 0) {
              startScheduler();
            } else if (desiredMusic) {
              startTrack(desiredMusic);
            }
          }, function () { });
        }
      } catch (e) { }
    } else if (ctx) {
      resetTrackClocks();
      if (activeTracks.length > 0) {
        startScheduler();
      } else if (desiredMusic) {
        startTrack(desiredMusic);
      }
    }

    if (activeVoiceAudio && voicePausedByAll && vol.voice > 0) {
      voicePausedByAll = false;
      try { activeVoiceAudio.play(); } catch (e) { }
    }
    if (typeof window !== "undefined" && window.speechSynthesis && typeof window.speechSynthesis.resume === "function") {
      try {
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      } catch (e) { }
    }
  }

  function resetTrackClocks() {
    if (!ctx) return;
    var base = ctx.currentTime + 0.04;
    for (var i = 0; i < activeTracks.length; i++) {
      activeTracks[i].nextTime = base;
    }
  }

  // ---------- Kiểm tra đợt boss hiện tại từ LH.state ----------

  function isBossWave(waveOverride) {
    var st = LH.state;
    if (!st) return false;
    var w = (typeof waveOverride === "number") ? waveOverride : (st.wave || 0);

    if (st.mode === "endless") {
      var every = (LH.ENDLESS && LH.ENDLESS.bossEvery) ? LH.ENDLESS.bossEvery : 10;
      return w > 0 && (w % every === 0);
    }

    var lvl = st.level;
    if (!lvl || !lvl.waves || !lvl.waves.length) return false;
    var total = st.waveCount || lvl.waves.length;
    if (w < total) return false;

    var idx = Math.min(w - 1, lvl.waves.length - 1);
    if (idx < 0) return false;
    var groups = lvl.waves[idx];
    if (!groups || !groups.length) return false;

    for (var i = 0; i < groups.length; i++) {
      var u = groups[i] && groups[i].u;
      if (!u) continue;
      if (LH.ENEMIES && LH.ENEMIES[u] && LH.ENEMIES[u].boss) return true;
      if (u === "boss1" || u === "boss2" || String(u).indexOf("boss") === 0) return true;
    }
    return false;
  }

  // ---------- Đăng ký lắng nghe LH.bus ----------

  function allowHitBus() {
    var t = nowMs();
    while (hitBusTimes.length > 0 && (t - hitBusTimes[0]) >= 1000) {
      hitBusTimes.shift();
    }
    if (hitBusTimes.length >= HIT_BUS_MAX_PER_SEC) return false;
    hitBusTimes.push(t);
    return true;
  }

  var SHOOT_KINDS = {
    arrow: true, stone: true, fire: true, bolt: true,
    cannon: true, rocket: true, laser: true
  };

  function bindBus() {
    if (!LH.bus || typeof LH.bus.on !== "function") return;

    LH.bus.on("letter", function (data) {
      sfx("pickup", data ? { combo: data.combo } : null);
      if (data && data.ch) say(data.ch);
    });

    LH.bus.on("spell", function (data) {
      sfx("spell");
      if (data && data.word) say(data.word);
    });

    LH.bus.on("build", function () { sfx("build"); });
    LH.bus.on("craft", function () { sfx("craft"); });

    LH.bus.on("shoot", function (data) {
      var k = (data && data.kind && SHOOT_KINDS[data.kind]) ? data.kind : "arrow";
      sfx(k);
    });

    LH.bus.on("explode", function () { sfx("explode"); });

    LH.bus.on("hit", function () {
      if (allowHitBus()) sfx("hit");
    });

    LH.bus.on("enemyDie", function () { sfx("enemyDie"); });
    LH.bus.on("coreHit", function () { sfx("coreHit"); });

    LH.bus.on("phase", function (data) {
      var ph = data && data.phase;
      if (ph === "build") {
        music("build");
      } else if (ph === "warning" || ph === "siege" || ph === "break") {
        music(isBossWave() ? "boss" : "siege");
      } else if (ph === "won") {
        music("win");
      } else if (ph === "lost") {
        music("lose");
      } else if (ph === "menu") {
        music("menu");
      }
    });

    LH.bus.on("wave", function (data) {
      sfx("wave");
      var w = (data && typeof data.n === "number") ? data.n : undefined;
      if (isBossWave(w)) {
        music("boss");
      }
    });

    LH.bus.on("won", function () { sfx("won"); });
    LH.bus.on("lost", function () { sfx("lost"); });
    LH.bus.on("click", function () { sfx("click"); });
    LH.bus.on("error", function () { sfx("error"); });
    LH.bus.on("shout", function () { sfx("shout"); });
    LH.bus.on("bell", function () { sfx("bell"); });
    LH.bus.on("chest", function () { sfx("chest"); });
    LH.bus.on("upgrade", function () { sfx("levelup"); });
  }

  bindBus();

  // Xuất API công khai
  LH.audio = {
    init: init,
    music: music,
    sfx: sfx,
    say: say,
    setVolume: setVolume,
    pauseAll: pauseAll,
    resumeAll: resumeAll
  };
})();
