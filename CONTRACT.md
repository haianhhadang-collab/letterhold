# Hợp đồng code – Letterhold (bắt buộc với mọi module)

Đọc trước: `GDD.md` (ý), `www/js/data.js` (SỐ LIỆU CHUẨN – game dùng số trong tệp này, không dùng số trong GDD nếu khác), `www/js/core.js` (hằng số địa hình, bus, rng, noise, tiện ích).

## 0. Ràng buộc kỹ thuật chung
- JavaScript thuần, **script thường** (không ES module, không bundler), mọi thứ gắn vào `window.LH`. Thứ tự nạp trong `index.html`: `core.js, data.js, mapgen.js, world.js, siege.js, render.js, audio.js, ui.js, main.js`.
- Chạy được trên **Chrome 83** (Android WebView cũ): KHÔNG dùng `?.`, `??`, `??=`, `||=`, class field (`x = 1` trong class), `Array.prototype.at`, `String.replaceAll`, `structuredClone`, top-level await. CSS: không dùng `inset`, `gap` trong flex (grid gap thì được), `aspect-ratio`, `:has()`.
- Canvas 2D thuần. **Không dùng `ctx.shadowBlur`, `ctx.filter`.** Giới hạn `devicePixelRatio` ≤ 1,5. Không cấp phát object mới trong vòng lặp vẽ nếu tránh được (dùng pool cho hạt, đạn, số nổi).
- Văn bản hiển thị: tiếng Việt; từ tiếng Anh IN HOA. Tên lính, NPC, công trình lấy từ `data.js`.
- Không dùng tên, nhân vật, hình ảnh của game có sẵn.
- Mỗi module chỉ sửa tệp của mình. Cần thêm gì ở module khác thì ghi vào cuối tệp của mình mục `// YÊU CẦU CHO MODULE KHÁC:`.

## 1. Tọa độ
- Ô (tile) `x` (0..w−1, sang phải-xuống trên màn), `y` (0..h−1, sang trái-xuống). Vị trí thực thể là số thực theo ô, **tâm ô (x, y) là (x + 0,5, y + 0,5)**.
- Isometric: ô rộng `TW = 64`, cao `TH = 32` px (ở zoom 1). Mỗi bậc độ cao `TERRAIN_INFO[t].h` nâng hình lên `HZ = 10` px.
  `screenX = (x − y) × TW/2`, `screenY = (x + y) × TH/2 − h × HZ` (trước khi trừ camera, nhân zoom).

## 2. Hình dạng state (do `world.js` tạo, mọi module dùng chung `LH.state`)
```js
LH.profile = {            // lưu lâu dài: LH.store "profile"
  words: { WOOD: true, ... },      // từ đã ghép được ít nhất một lần (cả element lẫn blueprint) → giữ mãi
  stars: { 1: 3, 2: 1 },           // sao cao nhất mỗi màn
  unlocked: 1,                     // màn cao nhất được chơi
  wordbook: { WOOD: 3 },           // số lần đã ghép
  endlessBest: 0, settings: { music: 0.6, sfx: 0.8, voice: true }
};
LH.state = {
  mode: "campaign" | "endless", level: LH.LEVELS[i] (hoặc cấu hình endless), seed,
  map: {                            // do LH.mapgen.generate tạo
    w, h, name, shape,
    terrain: Uint8Array(w*h),       // LH.T.*
    nodes: [ { id, kind, x, y, ready: true, regrowAt: 0 } ],   // kind ∈ LH.NODE
    letters: [ { id, ch, x, y, taken: false, key: true } ],    // key: thuộc bộ chữ bảo đảm của từ bắt buộc
    chests: [ { id, x, y, opened: false } ],
    npcs: [ { id, name, x, y, quest: {...}, state: "new"|"active"|"done" } ],
    base: { x, y },                 // ô trên-trái của lõi 3×3
    gates: [ { x, y } ],            // điểm sinh lính địch (trên đất đi được, ở mép map)
    nodeAt: Int32Array(w*h)         // id node ở ô, -1 nếu không có (mapgen tạo, world cập nhật)
  },
  phase: "build" | "warning" | "siege" | "break" | "won" | "lost",
  t: 0,                              // giây đã trôi trong màn
  buildLeft: 300, warnLeft: 0, breakLeft: 0,
  wave: 0, waveCount: n,             // wave = đợt hiện tại (1-based khi đang/đã công thành)
  paused: false,                     // true khi mở bảng ghép từ / menu
  hero: { x, y, path: [], speed, action: null|{kind,target,t}, shoutCd: 0, homeCd: 0, slowed: false, face: 1 },
  inv: { letters: { A: 0, ... Z: 0 }, wood: 0, stone: 0, ..., plank: 0, ..., wallpart: 0, ... },  // tài nguyên thô + nguyên liệu + bộ phận chung một bảng
  levelWords: { required: [..], bonus: [..], review: [..] }, done: { WOOD: true },  // done = đã ghép TRONG màn này (review) – còn profile.words là giữ mãi
  pinned: "TOWER" | null,            // từ đang ghim (giếng chữ ưu tiên, mũi tên chỉ đường)
  buildings: [ Building ],           // xem dưới
  occ: Int32Array(w*h),              // id công trình chiếm ô, -1 nếu trống
  enemies: [ Enemy ], allies: [ Ally ], projectiles: [ Proj ],
  core: Building,                    // tham chiếu tới lõi trong buildings
  coreLevel: 0..3,                   // chỉ số LH.CORE_LEVELS
  craft: { core: [ {recipe, left} ], oven: [], forge: [], workshop: [] },   // hàng chờ chế theo trạm
  repair: null | { id, left },
  bell: { cd: 0, active: 0 },
  stats: { dp, ap, mpt, threshold },
  flowDirty: true,                   // siege tính lại flow field khi true
  log: [ ],                          // vài dòng thông báo gần nhất (ui đọc)
  result: null | { win, stars, coreFrac, wordsLearned: [...] }
};
Building = { id, type /* khóa LH.BUILDINGS hoặc "core" */, x, y, size, hp, maxHp, level: 1..3,
             cd: 0 /* hồi chiêu bắn */, prodT: 0, spawned: [allyId], respawnT: 0, trapUses, rearmT, burning: 0, flash: 0 };
Enemy    = { id, type, x, y, hp, maxHp, speed, slowT, slowMul, burnT, burnDps, cd, state: "walk"|"attack"|"tunnel"|"dead",
             targetId, fly, carrying, phase, hitFlash, gate };
Ally     = { id, type /* guard|robot */, x, y, hp, maxHp, homeId, cd, targetId };
Proj     = { id, kind, x, y, z, tx, ty, vx, vy, t, dur, dmg, dtype, splash, targetId, fromId, arc };
```

## 3. API mỗi module

### mapgen.js → `LH.mapgen` (GPT/codex)
- `generate(spec, seed)` → `map` (đúng hình dạng mục 2). `spec` = `LH.LEVELS[i].map` hoặc `{ w, h, shape, gates, mix, must }` của chế độ Vô tận. Cùng spec + seed → cùng map (dùng `LH.rng`, `LH.noise2`, không dùng `Math.random`).
- `placeLetters(map, words, rng)` – rải chữ: với mỗi chữ cái, tổng số ≥ ceil(1,5 × số lần cần cho mọi từ `required` + `bonus`) + thêm chữ nhiễu theo `RULES.letterDensity`; bộ chữ của từ `required` (đủ 1 bộ) nằm trong `RULES.keyRadius` quanh căn cứ, trên ô đi được và nối được với căn cứ. Gọi bởi world sau khi biết danh sách từ.
- `placeNpcs(map, rng, n)`; `reachable(map, fromX, fromY)` → Uint8Array đánh dấu ô đi tới được.
- `checkEconomy(level)` → `{ ok, need: {...}, have: {...}, ratio }` theo GDD §8.2 (tài nguyên có trên map + sinh thêm 10 phút ≥ 2 × giá mục tiêu màn). Mục tiêu màn = các công trình của từ `words` + 3 tháp canh + lõi theo bản vẽ mới.
- Ràng buộc: mọi ô đất đi được nối liền với căn cứ; cổng địch nằm trên mép, cách căn cứ ≥ 40% đường chéo; quanh căn cứ (bán kính 6) là đất xây được (`build: true`); node `must` có đủ trong `keyRadius`; map 90×160 sinh < 300 ms.

### world.js → `LH.world` (Claude tổng đạo diễn)
- `newGame(opts)` opts `{ mode, levelIndex | endless: { w, h, shape, seed } }` → tạo `LH.state`, gọi mapgen, đặt lõi, tài nguyên khởi đầu.
- `update(dt)` – mọi luật ngoài chiến đấu: anh hùng đi/khai thác/nhặt, hồi node, sản xuất, hàng chờ chế, sửa chữa, giếng chữ, đồng hồ pha, MPT, thắng/thua (gọi `LH.siege.update(dt)` khi phase ∈ siege/break/warning).
- Anh hùng: `heroGo(tx, ty)` (tìm đường A* 8 hướng, công trình chặn trừ cổng thành), `heroTap(tx, ty)` (đi tới rồi tương tác: node → khai thác, chữ/rương → nhặt, NPC → `bus "npc"`), `heroHome()`, `heroShout()`.
- Từ: `wordInfo(word)` → `{ word, vi, icon, kind, state: "learned"|"ready"|"missing", have: [bool...], missing: "F?RE" }`; `wordList()` → mảng wordInfo cho required/bonus/review; `spellStart(word)` → `{ letters: [...] }` (các chữ trộn + chữ nhiễu); `spellCommit(word)` → tiêu chữ, đánh dấu learned, emit `"spell"`; `pin(word)`.
- Đổi chữ: `exchange(giveArr, want)`.
- Chế: `recipes()` → `[{ recipe, can, reason }]`; `craft(recipeId, n)`.
- Xây: `buildList()` → `[{ type, def, unlocked, can, reason, costMissing }]`; `canPlace(type, x, y)` → `{ ok, reason }`; `place(type, x, y)`; `quickBuild(type, x, y)` – tự xếp hàng chế các nguyên liệu/bộ phận còn thiếu rồi xây (nếu đủ thô); `upgrade(id)`; `repair(id)`; `repairAll()`; `demolish(id)`; `upgradeCore()`; `quickCore()` – tự chế phần còn thiếu rồi nâng lõi khi đủ (`state.pendingCore`). Bản 1.5: `quickBuild` giữ nguyên liệu riêng cho từng công trình trong `state.pending` (xử lý theo thứ tự bấm), `canPlace` báo "Thợ đang chuẩn bị xây ở đây" khi chạm ô đang chờ; `ready()` ghi `state.readyEarly = { left, towers }` để màn thua giải thích. `newGame({ tutorial: true })` mở phần Tập xây thành (`state.mode = "tutorial"`, `state.tut = { h: {tài nguyên: số lần khai thác}, c: {công thức: số lần chế} }`; từ đã học nằm trong `state.done`, không ghi hồ sơ).
- Công thành: `ready()` (nút Sẵn sàng), `callWave()` (gọi đợt sớm), `bell()`.
- NPC: `npcInfo(id)`, `npcAccept(id)`, `npcTurnIn(id)`, `npcAnswer(id, choiceIndex)`.
- Chỉ số: `computeStats()`; `damageBuilding(b, amt, dtype)` (siege gọi); `destroyBuilding(b)`; `addLetter(ch, x, y)` (siege gọi khi lính rơi chữ: tạo chữ trên map).
- Lưu: `save()` (chỉ gọi ở mốc sự kiện), `load()`, `hasSave()`.
- Tiện ích dùng chung cho siege/render: `walkable(x, y)`, `buildingAt(x, y)`, `terrainAt(x, y)`.

### siege.js → `LH.siege` (subagent Claude)
- `startWave(n)`, `update(dt)` (sinh lính theo `level.waves`, flow field, di chuyển, tấn công, khí cụ bắn, đạn, sát thương, cháy, làm chậm, lính gác/robot, bẫy, hào, thợ đào, tháp công thành, phi thuyền, boss, rơi chữ), `enemyPower(level)`, `intel(waveIndex)` → `[{ type, n, counters: [buildingType], have: bool }]`.
- Flow field: Dijkstra từ các ô lõi; chi phí ô = 1/walk; ô có công trình `blocks` = 1 + hp/40 (lính sẽ đập); cổng thành của mình tính là chặn với địch. Thợ đào: lớp riêng, bỏ qua công trình, hào = không qua được. Tính lại khi `state.flowDirty`.
- Spatial hash 4×4 ô cho chọn mục tiêu.
- Thắng: đợt cuối đã sinh xong VÀ không còn địch (kể cả quân được thả ra). Thua: lõi hp ≤ 0. Siege đặt `state.phase = "won"|"lost"` và emit.
- Giữa các đợt: phase `"break"` trong `level.breakTime` giây (hoặc tới khi `callWave()`).

### render.js → `LH.render` (subagent Claude)
- `init(canvas)`, `resize()`, `draw(dt)` (đọc `LH.state`, không sửa luật), `cam = { x, y, zoom }`, `screenToTile(sx, sy)` → `{ x, y }` (float), `tileToScreen(x, y)`, `centerOn(x, y)`, `follow(bool)`, `pan(dx, dy)`, `zoomAt(f, sx, sy)`.
- Nền địa hình vẽ sẵn theo **chunk 16×16 ô** ra canvas phụ; vẽ lại chunk khi `LH.bus "terrainChanged"`. Culling theo khung camera.
- Sprite: vẽ procedural một lần vào atlas (canvas phụ) cho cây, đá, node, công trình (theo loại × cấp), lính (theo loại), chữ nổi; vòng lặp chỉ `drawImage`.
- 4 lớp: (1) chunk nền + hào + bẫy + vùng xây hợp lệ khi đang đặt; (2) bóng (elip mờ); (3) thực thể mặt đất sắp theo `x + y`; (4) lính bay, đạn, nổ, thanh máu, số nổi, chữ đang bay về túi.
- Hiệu ứng: `fx(kind, x, y, opts)` – "hit", "explode", "burn", "spark", "confetti", "pickup", "build", "heal", "shout"; rung màn `shake(px, t)`. Hit-flash trắng khi địch trúng đòn.
- Bản đồ nhỏ: `drawMinimap(ctx2, w, h)`; `minimapToTile(mx, my)`.
- Mũi tên ở mép màn chỉ tới chữ gần nhất của từ đang ghim; vòng sáng dưới chữ rơi.
- `ghost = { type, x, y, ok }` – ui đặt khi người chơi đang chọn chỗ xây; render vẽ bóng công trình xanh/đỏ.

### audio.js → `LH.audio` (Gemini/agy)
- `init()` (mở `AudioContext` ở cú chạm đầu), `music(name)` name ∈ "menu" | "build" | "siege" | "boss" | "win" | "lose" | null (nhạc nền tổng hợp bằng Web Audio, lặp, không cần tệp), `sfx(name, opts)`, `say(text)` (đọc tiếng Anh: ưu tiên tệp `voice/<text lowercase>.mp3` nếu có, sau đó `window.AndroidTTS.speak(text)`, sau đó `speechSynthesis` en-US), `setVolume({ music, sfx })`, `pauseAll()/resumeAll()`.
- Tự đăng ký nghe bus: `"letter"` (sfx pickup cao độ tăng theo combo + `say(ch)`), `"spell"` (fanfare + `say(word)`), `"build"`, `"craft"`, `"shoot"` (theo kind: arrow/stone/fire/bolt/cannon/rocket/laser), `"explode"`, `"enemyDie"`, `"coreHit"`, `"phase"` (đổi nhạc), `"wave"` (kèn), `"won"`, `"lost"`, `"click"`, `"error"`, `"shout"`, `"bell"`.

### ui.js → `LH.ui` (subagent Claude)
- Màn chính, chọn màn (sao, khóa), thiết lập Vô tận (cỡ, hình), tùy chọn âm lượng, hướng dẫn ngắn.
- HUD theo Gemini §6: thanh trên mỏng (máu lõi, đồng hồ/đợt, MPT/Ngưỡng, nút Sẵn sàng/Gọi đợt), góc dưới trái (bản đồ nhỏ + Về thành), góc dưới phải nút tròn ≥ 48 px (Sổ từ có chấm đỏ số từ ghép được, Xây, Chế, Hô xung phong, Chuông). Dải từ đang ghim `F _ R E` ở trên.
- Sổ từ + trò ghép chữ (chạm chữ theo thứ tự, sai thì rung, đúng hết thì pháo giấy; `state.paused = true` khi mở).
- Bảng Xây (danh sách theo nhóm, giá, khóa/mở, nút Xây nhanh) → chế độ đặt: chạm ô → bóng công trình + nút ✓/✕ nổi trên ngón tay.
- Bảng Chế (theo trạm), Kho (tài nguyên), bảng Công trình (chạm công trình: nâng cấp, sửa, phá), NPC (hộp thoại 1–2 câu, nút), Tình báo (cảnh báo: loại địch + khí cụ khắc chế có/chưa), Kết quả (sao, từ đã học, nút chơi lại/màn sau).
- Điều khiển: chạm/nhấp ô → `world.heroTap`; kéo → `render.pan`; chụm/lăn chuột → `render.zoomAt`; WASD/mũi tên → di chuyển anh hùng; Space → Hô; Esc/Back → đóng bảng hoặc tạm dừng. Hit-box chạm rộng hơn hình 35%.
- `window.__back()` (Android Back) và `window.__pause()` như Word Fever.

### main.js (Claude tổng đạo diễn)
- Khởi động, vòng lặp `requestAnimationFrame` (dt kẹp ≤ 0,05 s), nối ui ↔ world ↔ render ↔ audio, lưu khi `visibilitychange`/`pagehide`.

## 4. Sự kiện bus (tên → dữ liệu)
`letter {ch, x, y, combo}` · `harvest {res, n, x, y}` · `chest {x, y, letters}` · `spell {word}` · `pin {word}` · `craft {recipe}` · `build {type, x, y, id}` · `upgrade {id, level}` · `repair {id}` · `destroyed {id, type, x, y}` · `coreHit {hp, maxHp}` · `phase {phase}` · `wave {n, total}` · `spawn {id, type}` · `shoot {kind, x, y, tx, ty}` · `explode {x, y, r}` · `hit {id, dmg, x, y}` · `enemyDie {id, type, x, y}` · `won {stars}` · `lost {}` · `toast {text, kind}` · `npc {id}` · `shout {x, y}` · `bell {}` · `terrainChanged {x, y}` · `click {}` · `error {text}` · `quest {id, state}`.

## 5. Kiểm thử
- Mỗi module có hàm tự kiểm nhỏ chạy được bằng node (`node tools/test-<module>.js`) khi có thể (mapgen, world, siege): nạp core.js + data.js với `global.window = global`.
- Không lỗi console khi chạy `serve.js` → http://localhost:5220.
