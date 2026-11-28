// Letterhold – Thành Chữ · data.js
// NGUỒN CHUẨN về số liệu. GDD.md mô tả ý; số trong tệp này mới là số game dùng.
// Bản v0.2: đã sửa theo phản biện GPT (chuỗi mở khóa, khắc chế, thang MPT, sửa chữa, quân triệu hồi) và Gemini (nhịp, HUD, ôn từ).
"use strict";

// ---------- Tài nguyên thô (khai thác tay KHÔNG cần từ; từ chỉ mở chế biến và công trình sản xuất) ----------
LH.RES = {
  wood:   { name: "Gỗ",        color: "#9b6a3c", icon: "🌲" },
  stone:  { name: "Đá",        color: "#9aa3ad", icon: "⛰" },
  iron:   { name: "Quặng sắt", color: "#7d8796", icon: "⛓" },
  clay:   { name: "Đất sét",   color: "#c47a4f", icon: "🏺" },
  food:   { name: "Lương thực",color: "#e8b04a", icon: "🐟" },
  sand:   { name: "Cát",       color: "#e9d18a", icon: "⏳" },
  coal:   { name: "Than",      color: "#3b3b44", icon: "⚫" },
  sulfur: { name: "Lưu huỳnh", color: "#e3d33c", icon: "⚗" },
  oil:    { name: "Dầu",       color: "#2a2633", icon: "🛢" }
};

// ---------- Nguyên liệu chế biến & bộ phận ----------
LH.MAT = {
  plank:  { name: "Ván",        icon: "📦" },
  block:  { name: "Khối đá",    icon: "⬜" },
  brick:  { name: "Gạch",       icon: "🔶" },
  glass:  { name: "Thủy tinh",  icon: "🔷" },
  steel:  { name: "Thép",       icon: "🔩" },
  gear:   { name: "Bánh răng",  icon: "⚙" },
  powder: { name: "Thuốc nổ",   icon: "💥" },
  fuel:   { name: "Nhiên liệu", icon: "⛽" },
  // bộ phận (ghép ở Bàn thợ cả trong lõi thành)
  wallpart: { name: "Bức tường", icon: "🏛", part: true },
  gatepart: { name: "Cổng",      icon: "🚪", part: true },
  dome:     { name: "Mái vòm",   icon: "🕌", part: true },
  corner:   { name: "Tháp góc",  icon: "🗼", part: true },
  frame:    { name: "Khung máy", icon: "🛠", part: true }
};

// ---------- Nút tài nguyên trên map ----------
// kind → tài nguyên, lượng mỗi lần khai thác, thời gian hồi (giây), địa hình đặt node
LH.NODE = {
  tree:   { res: "wood",   yield: 3, regrow: 60,  on: ["forest"],                    name: "Cây" },
  rock:   { res: "stone",  yield: 3, regrow: 90,  on: ["hill", "grass"],             name: "Tảng đá" },
  ironv:  { res: "iron",   yield: 2, regrow: 90,  on: ["hill"], nearMountain: true,  name: "Mạch sắt" },
  clayp:  { res: "clay",   yield: 2, regrow: 20,  on: ["grass", "beach"], nearWater: true, name: "Bãi sét" },
  fish:   { res: "food",   yield: 2, regrow: 20,  on: ["shallow", "beach"],          name: "Chỗ cá" },
  berry:  { res: "food",   yield: 2, regrow: 45,  on: ["forest", "grass"],           name: "Bụi quả" },
  dune:   { res: "sand",   yield: 3, regrow: 20,  on: ["desert", "beach"],           name: "Đụn cát" },
  coalv:  { res: "coal",   yield: 2, regrow: 90,  on: ["ash", "hill"],               name: "Vỉa than" },
  sulf:   { res: "sulfur", yield: 2, regrow: 120, on: ["ash"],                       name: "Mỏ lưu huỳnh" },
  oilw:   { res: "oil",    yield: 2, regrow: 90,  on: ["desert"],                    name: "Giếng dầu tự nhiên" }
};

// ---------- Từ ----------
// kind: "element" (từ nguyên tố) | "blueprint" (bản vẽ). Cả hai loại, ghép được một lần là GIỮ MÃI (hồ sơ người chơi).
// Mỗi màn chọn 2 từ đã học làm "Thẻ ôn tập" (review): ghép lại từ chữ được tặng → thưởng gấp đôi tài nguyên khởi đầu của loại đó.
LH.WORDS = {
  WOOD:     { kind: "element",   vi: "gỗ",          icon: "🌲", hint: "rừng", use: "Chặt cây lấy gỗ, làm ván" },
  STONE:    { kind: "element",   vi: "đá",          icon: "⛰", hint: "đồi núi", use: "Đập đá, làm khối đá" },
  FIRE:     { kind: "element",   vi: "lửa",         icon: "🔥", hint: "núi lửa, rải rác", use: "Đốt lò nung gạch, thủy tinh" },
  CLAY:     { kind: "element",   vi: "đất sét",     icon: "🏺", hint: "bờ sông", use: "Đào đất sét làm gạch" },
  FISH:     { kind: "element",   vi: "con cá",      icon: "🐟", hint: "sông, biển", use: "Câu cá lấy lương thực" },
  IRON:     { kind: "element",   vi: "sắt",         icon: "⛓", hint: "chân núi", use: "Đào quặng sắt làm thép" },
  COAL:     { kind: "element",   vi: "than",        icon: "⚫", hint: "núi lửa, đồi", use: "Đào than để luyện thép" },
  WATER:    { kind: "element",   vi: "nước",        icon: "💧", hint: "sông, biển", use: "Mở hào nước chặn địch" },
  SAND:     { kind: "element",   vi: "cát",         icon: "⏳", hint: "sa mạc, bãi biển", use: "Lấy cát làm thủy tinh" },
  OIL:      { kind: "element",   vi: "dầu",         icon: "🛢", hint: "sa mạc", use: "Lấy dầu làm nhiên liệu" },
  TOWER:    { kind: "blueprint", vi: "tòa tháp",    icon: "🗼", use: "Xây tháp canh bắn tên" },
  FENCE:    { kind: "blueprint", vi: "hàng rào",    icon: "🚧", use: "Dựng hàng rào chặn đường" },
  TRAP:     { kind: "blueprint", vi: "cái bẫy",     icon: "⚠", use: "Đặt bẫy gai làm địch đau" },
  GUARD:    { kind: "blueprint", vi: "lính gác",    icon: "💂", use: "Xây chòi lính ra đánh địch" },
  OVEN:     { kind: "blueprint", vi: "cái lò",      icon: "🏭", use: "Xây lò nung gạch" },
  WALL:     { kind: "blueprint", vi: "bức tường",   icon: "🏛", use: "Xây tường đá chắn địch" },
  GATE:     { kind: "blueprint", vi: "cổng",        icon: "🚪", use: "Xây cổng thành" },
  FORGE:    { kind: "blueprint", vi: "lò rèn",      icon: "⚒", use: "Xây lò rèn làm thép" },
  CATAPULT: { kind: "blueprint", vi: "máy bắn đá",  icon: "☄", use: "Xây máy bắn đá ném xa" },
  MOAT:     { kind: "blueprint", vi: "hào nước",    icon: "🌊", use: "Đào hào nước làm địch chậm" },
  FLAME:    { kind: "blueprint", vi: "ngọn lửa",    icon: "🔥", use: "Xây tháp lửa đốt địch" },
  FORT:     { kind: "blueprint", vi: "đồn lũy",     icon: "🏯", use: "Nâng thành lên Đồn" },
  CROSSBOW: { kind: "blueprint", vi: "cái nỏ",      icon: "🏹", use: "Xây nỏ lớn bắn mạnh" },
  CASTLE:   { kind: "blueprint", vi: "lâu đài",     icon: "🏰", use: "Nâng thành lên Lâu đài" },
  MACHINE:  { kind: "blueprint", vi: "máy móc",     icon: "⚙", use: "Xây xưởng cơ khí" },
  CANNON:   { kind: "blueprint", vi: "đại bác",     icon: "💣", use: "Xây đại bác" },
  ROCKET:   { kind: "blueprint", vi: "tên lửa",     icon: "🚀", use: "Nâng máy bắn đá thành giàn tên lửa" },
  RADAR:    { kind: "blueprint", vi: "ra-đa",       icon: "📡", use: "Nâng tháp canh thành súng phòng không" },
  ROBOT:    { kind: "blueprint", vi: "người máy",   icon: "🤖", use: "Xây trạm người máy" },
  LASER:    { kind: "blueprint", vi: "tia laser",   icon: "🔦", use: "Xây tháp laser" },
  FORTRESS: { kind: "blueprint", vi: "pháo đài",    icon: "🛡", use: "Nâng thành lên Pháo đài" }
};

// ---------- Công thức chế biến ----------
// station: "core" (Bàn thợ cả, có sẵn ở lõi) | "oven" | "forge" | "workshop"; need: các từ phải có
LH.RECIPES = [
  { id: "plank",    out: "plank",    n: 1, in: { wood: 2 },               station: "core",     need: ["WOOD"],           time: 2 },
  { id: "block",    out: "block",    n: 1, in: { stone: 2 },              station: "core",     need: ["STONE"],          time: 2 },
  { id: "brick",    out: "brick",    n: 1, in: { clay: 2 },               station: "oven",     need: ["CLAY", "FIRE"],   time: 3 },
  { id: "glass",    out: "glass",    n: 1, in: { sand: 2 },               station: "oven",     need: ["SAND", "FIRE"],   time: 3 },
  { id: "steel",    out: "steel",    n: 1, in: { iron: 1, coal: 1 },      station: "forge",    need: ["IRON", "COAL"],   time: 3 },
  { id: "gear",     out: "gear",     n: 1, in: { steel: 2 },              station: "workshop", need: [],                 time: 3 },
  { id: "powder",   out: "powder",   n: 1, in: { sulfur: 1, coal: 1 },    station: "workshop", need: [],                 time: 3 },
  { id: "fuel",     out: "fuel",     n: 1, in: { oil: 2 },                station: "workshop", need: ["OIL"],            time: 3 },
  // bộ phận
  { id: "wallpart", out: "wallpart", n: 1, in: { brick: 4, block: 2 },    station: "core",     need: ["WALL"],           time: 4 },
  { id: "gatepart", out: "gatepart", n: 1, in: { plank: 4, steel: 2 },    station: "core",     need: ["GATE"],           time: 4 },
  { id: "dome",     out: "dome",     n: 1, in: { brick: 4, glass: 2 },    station: "core",     need: ["CASTLE"],         time: 5 },
  { id: "corner",   out: "corner",   n: 1, in: { block: 6, plank: 2 },    station: "core",     need: ["CASTLE"],         time: 5 },
  { id: "frame",    out: "frame",    n: 1, in: { gear: 2, plank: 2 },     station: "core",     need: ["MACHINE"],        time: 5 }
];
LH.CRAFT_QUEUE_MAX = 5;

// ---------- Lõi thành ----------
// Lõi chiếm 3×3 ô. Cấp lõi KHÔNG mang qua màn; màn mới bắt đầu ở cấp = (cấp lõi cao nhất đã có bản vẽ) − 1, tối thiểu Trại.
LH.CORE_LEVELS = [
  { key: "camp",     name: "Trại",      word: null,       cost: {},                                        size: 3, hp: 700,  dp: 20,  territory: 9,  prodCap: 3, upgCap: 1, command: 0.20 },
  { key: "fort",     name: "Đồn",       word: "FORT",     cost: { block: 20, plank: 10 },                  size: 5, hp: 900,  dp: 60,  territory: 12, prodCap: 5, upgCap: 2, command: 0.20 },
  { key: "castle",   name: "Lâu đài",   word: "CASTLE",   cost: { wallpart: 4, gatepart: 1, dome: 1, corner: 4 }, size: 7, hp: 1700, dp: 150, territory: 16, prodCap: 8, upgCap: 3, command: 0.30 },
  { key: "fortress", name: "Pháo đài",  word: "FORTRESS", cost: { frame: 2, wallpart: 4, steel: 20 },      size: 7, hp: 3000, dp: 300, territory: 20, prodCap: 10, upgCap: 4, command: 0.30 }
];
// upgCap: cấp khí cụ cao nhất cho phép. Khí cụ thường cấp 3 cần Lâu đài (upgCap 3); khí cụ cơ khí cấp 3 cần Pháo đài (upgCap 4 → cho phép mech cấp 3).

// ---------- Công trình ----------
// cat: "prod" sản xuất | "station" trạm chế | "defense" phòng thủ | "engine" khí cụ
// size: cạnh ô vuông chiếm chỗ. prod.near: kind node (hoặc địa hình "t:xxx") phải có trong bán kính 3 ô.
// Khí cụ: range (ô), dmg (mỗi phát), rate (giây/phát), dtype, air (bắn được lính bay), ground (bắn được lính mặt đất)
//         splash (bán kính nổ), burn {dps, dur}, chain (số mục tiêu nảy), pierceN (xuyên N địch thẳng hàng), armorPen (bỏ qua % giảm sát thương của giáp)
LH.BUILDINGS = {
  // --- sản xuất (1 đơn vị / interval giây; giới hạn số lượng theo prodCap của lõi) ---
  lumber:  { name: "Trại tiều phu", cat: "prod", word: "WOOD",  size: 2, cost: { wood: 6 },               hp: 120, dp: 2, prod: { res: "wood",  near: ["tree"],          interval: 5 } },
  quarry:  { name: "Mỏ đá",         cat: "prod", word: "STONE", size: 2, cost: { wood: 6, stone: 2 },     hp: 150, dp: 2, prod: { res: "stone", near: ["rock"],          interval: 5 } },
  claypit: { name: "Hố sét",        cat: "prod", word: "CLAY",  size: 2, cost: { plank: 3 },              hp: 120, dp: 2, prod: { res: "clay",  near: ["clayp"],         interval: 5 } },
  fishery: { name: "Bến cá",        cat: "prod", word: "FISH",  size: 2, cost: { plank: 3 },              hp: 120, dp: 2, prod: { res: "food",  near: ["fish", "berry"], interval: 5 } },
  ironmine:{ name: "Mỏ sắt",        cat: "prod", word: "IRON",  size: 2, cost: { plank: 4, block: 2 },    hp: 160, dp: 2, prod: { res: "iron",  near: ["ironv"],         interval: 6 } },
  coalmine:{ name: "Mỏ than",       cat: "prod", word: "COAL",  size: 2, cost: { plank: 4, block: 2 },    hp: 160, dp: 2, prod: { res: "coal",  near: ["coalv"],         interval: 6 } },
  sandpit: { name: "Bãi cát",       cat: "prod", word: "SAND",  size: 2, cost: { plank: 3 },              hp: 120, dp: 2, prod: { res: "sand",  near: ["dune"],          interval: 5 } },
  oilrig:  { name: "Giếng dầu",     cat: "prod", word: "OIL",   size: 2, cost: { steel: 3, plank: 2 },    hp: 200, dp: 2, prod: { res: "oil",   near: ["oilw"],          interval: 6 } },
  // --- trạm chế ---
  oven:    { name: "Lò nung",       cat: "station", word: "OVEN",    size: 2, cost: { stone: 8, wood: 4 },          hp: 200, dp: 4 },
  forge:   { name: "Lò rèn",        cat: "station", word: "FORGE",   size: 2, cost: { brick: 4, block: 4 },         hp: 250, dp: 4 },
  workshop:{ name: "Xưởng cơ khí",  cat: "station", word: "MACHINE", size: 2, cost: { steel: 4, brick: 4, plank: 4 }, hp: 300, dp: 6 },
  // --- phòng thủ ---
  fence:   { name: "Hàng rào gỗ",   cat: "defense", word: "FENCE", size: 1, cost: { plank: 1 },     hp: 80,  dp: 3,  blocks: true },
  wall:    { name: "Tường đá",      cat: "defense", word: "WALL",  size: 1, cost: { wallpart: 1 },  hp: 450, dp: 15, blocks: true },
  gate:    { name: "Cổng thành",    cat: "defense", word: "GATE",  size: 1, cost: { gatepart: 1 },  hp: 650, dp: 20, blocks: true, friendlyPass: true },
  moat:    { name: "Hào nước",      cat: "defense", word: "MOAT",  size: 1, cost: { stone: 3 },     hp: 0,   dp: 4,  slow: 0.5, stopsSapper: true, needWords: ["WATER"], indestructible: true },
  trap:    { name: "Bẫy gai",       cat: "defense", word: "TRAP",  size: 1, cost: { plank: 2, stone: 1 }, hp: 0, dp: 0, ap: 4, trap: { dmg: 25, dtype: "crush", uses: 6, rearm: 25 }, indestructible: true },
  // --- khí cụ ---
  tower:   { name: "Tháp canh",     cat: "engine", word: "TOWER",    size: 1, cost: { plank: 5, block: 2 },             hp: 160, dp: 5,  ap: 10, era: 1,
             gun: { range: 5, dmg: 9,  rate: 1.0, dtype: "pierce", air: true,  ground: true } },
  guardpost:{ name: "Chòi lính",    cat: "engine", word: "GUARD",    size: 1, cost: { plank: 5, food: 6 },              hp: 200, dp: 5,  ap: 8,  era: 1,
             spawn: { unit: "guard", max: 2, respawn: 20, leash: 4 } },
  catapult:{ name: "Máy bắn đá",    cat: "engine", word: "CATAPULT", size: 1, cost: { plank: 6, block: 4 },             hp: 250, dp: 6,  ap: 25, era: 2,
             gun: { range: 9, dmg: 32, rate: 3.0, dtype: "blast",  air: false, ground: true, splash: 1.5, minRange: 2 } },
  flame:   { name: "Tháp lửa",      cat: "engine", word: "FLAME",    size: 1, cost: { brick: 4, coal: 2 },              hp: 220, dp: 6,  ap: 18, era: 2,
             gun: { range: 4, dmg: 4,  rate: 0.5, dtype: "fire",   air: false, ground: true, burn: { dps: 8, dur: 4 } } },
  crossbow:{ name: "Nỏ lớn",        cat: "engine", word: "CROSSBOW", size: 1, cost: { plank: 4, steel: 2 },             hp: 220, dp: 6,  ap: 20, era: 2,
             gun: { range: 7, dmg: 24, rate: 1.5, dtype: "pierce", air: true,  ground: true, pierceN: 3, armorPen: 0.5 } },
  cannon:  { name: "Đại bác",       cat: "engine", word: "CANNON",   size: 1, cost: { frame: 1, steel: 4, block: 2 },   hp: 400, dp: 10, ap: 40, era: 3, mech: true,
             gun: { range: 9, dmg: 65, rate: 2.5, dtype: "blast",  air: false, ground: true, splash: 2, minRange: 2 } },
  rocket:  { name: "Giàn tên lửa",  cat: "engine", word: "ROCKET",   size: 1, cost: { frame: 1, powder: 4 },            hp: 350, dp: 8,  ap: 35, era: 3, mech: true,
             gun: { range: 12, dmg: 48, rate: 2.0, dtype: "blast", air: true,  ground: true, splash: 1, preferAir: true } },
  // bản 1.8: súng phòng không (tháp canh có ra-đa), bắn nhanh, ưu tiên lính bay
  flak:    { name: "Súng phòng không", cat: "engine", word: "RADAR", needWords: ["TOWER"], size: 1, cost: { steel: 4, block: 4 }, hp: 320, dp: 8, ap: 32, era: 3, mech: true,
             gun: { range: 10, dmg: 20, rate: 0.35, dtype: "pierce", air: true, ground: true, preferAir: true, armorPen: 0.3 } },
  robotbay:{ name: "Trạm người máy",cat: "engine", word: "ROBOT",    size: 1, cost: { frame: 1, fuel: 2 },              hp: 400, dp: 10, ap: 30, era: 3, mech: true,
             spawn: { unit: "robot", max: 2, respawn: 20, leash: 5 } },
  laser:   { name: "Tháp laser",    cat: "engine", word: "LASER",    size: 1, cost: { frame: 1, glass: 2, fuel: 2 },    hp: 350, dp: 8,  ap: 45, era: 3, mech: true,
             gun: { range: 7, dmg: 14, rate: 0.5, dtype: "energy", air: true,  ground: true, chain: 3 } }
};
// Nâng cấp khí cụ (bấm vào khí cụ): cấp 2 = ceil(giá × 0,8), cấp 3 = ceil(giá × 1,2) + 2 powder (nếu đã có MACHINE) hoặc + 4 block.
// Mỗi cấp: dmg ×1,5; range +1; máu ×1,3. Điều kiện cấp: lõi.upgCap ≥ cấp (khí cụ mech cấp 3 cần upgCap 4).
LH.UPGRADE = { costMul: [1, 0.8, 1.2], dmgMul: [1, 1.5, 2.25], rangeAdd: [0, 1, 2], hpMul: [1, 1.3, 1.69], apMul: [1, 1.5, 2.2] };
// Hóa khí cụ (bản 1.8): khí cụ cổ đổi hẳn thành khí cụ hiện đại ngay tại chỗ, giữ nguyên cấp.
// Cần từ của khí cụ mới (RADAR, ROCKET) và lõi từ Lâu đài trở lên (core = chỉ số CORE_LEVELS).
LH.EVOLVE = {
  tower:    { to: "flak",   cost: { steel: 2, block: 3 }, core: 2 },
  catapult: { to: "rocket", cost: { steel: 2, brick: 3 }, core: 2 }
};
// Sửa chữa: mỗi lúc chỉ sửa 1 công trình; hồi 25% máu trong 5 giây, giá = ceil(25% giá gốc). Phá bỏ: hoàn 50%.
LH.REPAIR = { frac: 0.25, time: 5, costFrac: 0.25 };

// ---------- Quân mình được triệu hồi ----------
LH.ALLIES = {
  guard: { name: "Lính gác", hp: 90,  speed: 1.4, dmg: 7,  rate: 1.0, dtype: "melee", range: 0.9 },
  robot: { name: "Người máy",hp: 260, speed: 1.2, dmg: 16, rate: 1.0, dtype: "melee", range: 1.0 }
};

// ---------- Giáp × kiểu sát thương ----------
// "bay" là THUỘC TÍNH MỤC TIÊU (ai bắn được) chứ không phải giáp. Giáp chỉ quyết định hệ số.
// armorPen p: hệ số thực = 1 − (1 − hệ số) × (1 − p) khi hệ số < 1.
LH.ARMOR = {
  normal: { pierce: 1.0, blast: 1.0, fire: 1.0, energy: 1.0, melee: 1.0, crush: 1.0 },
  shield: { pierce: 0.4, blast: 1.3, fire: 1.0, energy: 1.0, melee: 0.8, crush: 1.2 },
  wood:   { pierce: 0.5, blast: 1.2, fire: 3.0, energy: 1.0, melee: 0.6, crush: 0.8 },
  iron:   { pierce: 0.3, blast: 1.5, fire: 0.4, energy: 1.8, melee: 0.5, crush: 0.5 }
};
LH.AIR_BONUS = { energy: 1.5 }; // laser mạnh hơn với lính bay

// ---------- Quân xâm lược (tên tự đặt) ----------
// atk: sát thương mỗi đòn; rate: giây/đòn; range: tầm đánh (ô, 0.9 = cận chiến); target: "any" | "building" (chỉ đánh công trình)
// fly: bay (chỉ khí cụ air:true bắn được; bay thẳng tới mục tiêu, bỏ qua tường)
LH.ENEMIES = {
  grunt:   { name: "Lính Cỏ Gai",        armor: "normal", hp: 40,  speed: 1.0, atk: 5,  rate: 1.0, range: 0.9, target: "any", color: "#e53935", drop: 0.25, sm: 9 },
  wolf:    { name: "Kỵ Sói Tím",         armor: "normal", hp: 60,  speed: 2.2, atk: 6,  rate: 0.8, range: 0.9, target: "any", color: "#7e3fd0", drop: 0.25, sm: 14 },
  shield:  { name: "Lính Khiên Mai Rùa", armor: "shield", hp: 120, speed: 0.8, atk: 8,  rate: 1.2, range: 0.9, target: "any", color: "#ff6d00", drop: 0.3, sm: 24 },
  ram:     { name: "Xe Húc Thân Gỗ",     armor: "wood",   hp: 420, speed: 0.6, atk: 45, rate: 2.0, range: 0.9, target: "building", color: "#b71c1c", drop: 0.5, sm: 60 },
  sapper:  { name: "Thợ Đào Chuột Chũi", armor: "normal", hp: 70,  speed: 1.0, atk: 22, rate: 1.5, range: 0.9, target: "building", tunnel: true, color: "#ff8f00", drop: 0.3, sm: 20 },
  slinger: { name: "Máy Ném Đá Địch",    armor: "wood",   hp: 260, speed: 0.7, atk: 30, rate: 3.0, range: 8,   target: "building", siegeRanged: true, color: "#d84315", drop: 0.5, sm: 50 },
  balloon: { name: "Bóng Bay Bom",       armor: "normal", hp: 90,  speed: 1.2, atk: 55, rate: 0,   range: 0.6, target: "building", fly: true, kamikaze: true, color: "#ff1744", drop: 0.3, sm: 30 },
  siegetower:{ name: "Tháp Công Thành Di Động", armor: "wood", hp: 600, speed: 0.5, atk: 0, rate: 0, range: 0.9, target: "building", carrier: { unit: "grunt", n: 4, at: "wall" }, color: "#8e1f1f", drop: 0.6, sm: 70 },
  healer:  { name: "Thầy Thuốc Lá Xanh", armor: "normal", hp: 80,  speed: 0.9, atk: 0,  rate: 0,   range: 0,   target: "any", heal: { amt: 10, every: 3, radius: 2.5 }, color: "#ff9100", drop: 0.4, sm: 30 },
  tank:    { name: "Xe Tăng Hơi Nước",   armor: "iron",   hp: 900, speed: 0.6, atk: 25, rate: 1.5, range: 4,   target: "any", color: "#5e1f8a", drop: 0.6, sm: 110 },
  bees:    { name: "Bầy Ong Máy",        armor: "normal", hp: 30,  speed: 2.0, atk: 4,  rate: 0.8, range: 0.8, target: "any", fly: true, swarm: 6, color: "#ffd600", drop: 0.1, sm: 8 },
  airship: { name: "Phi Thuyền Mây Đen", armor: "iron",   hp: 1200,speed: 0.5, atk: 0,  rate: 0,   range: 0.9, target: "building", fly: true, carrier: { unit: "shield", n: 4, at: "inside" }, color: "#4a148c", drop: 0.8, sm: 150 },
  boss1:   { name: "Người Khổng Lồ Đá Nham", armor: "iron", hp: 3000, speed: 0.4, atk: 80, rate: 2.0, range: 1.2, target: "building", boss: true, summon: { unit: "grunt", n: 6, atHp: 0.5 }, color: "#ff3d00", drop: 1, sm: 400 },
  boss2:   { name: "Rồng Bánh Răng",     armor: "iron",   hp: 8000, speed: 0.6, atk: 35, rate: 1.0, range: 3,  target: "any", boss: true, fly: true, phases: [1.0, 0.66, 0.33], landAt: 0.33, breath: { len: 3, dps: 30 }, color: "#6a1b9a", drop: 1, sm: 900 }
};

// ---------- Màn chơi ----------
// map.shape: "square" | "rect" | "circle" | "parallelogram" | "free"
// map.mix: tỉ trọng địa hình mong muốn (mapgen cố gắng gần đúng); must: node bắt buộc có trong bán kính 18 ô quanh căn cứ (≥ số lượng)
// words: từ MỚI của màn (bắt buộc ghép để có đủ công cụ khắc chế); bonus: từ thêm (không bắt buộc)
// threshold: Ngưỡng màn tính bằng MPT (đạt thì sau 15 giây cảnh báo công thành bắt đầu sớm)
// waves: mỗi đợt là danh sách nhóm {u: loại, n: số lượng, g: chỉ số cổng (−1 = chia đều các cổng)}; sinh cách nhau 0,9 giây
LH.LEVELS = [
  { id: 1, name: "Đồng Sông Lục", map: { w: 50, h: 50, shape: "square", seed: 1101, gates: 1, mix: { grass: 45, forest: 25, hill: 12, mountain: 5, river: 8, shallow: 5 }, must: { tree: 10, rock: 8, berry: 4 } },
    words: ["WOOD", "STONE", "TOWER"], bonus: ["FENCE"], start: { wood: 10, stone: 4 }, buildTime: 300, threshold: 80, breakTime: 20,
    waves: [ [{ u: "grunt", n: 5, g: 0 }], [{ u: "grunt", n: 7, g: 0 }, { u: "wolf", n: 2, g: 0 }], [{ u: "grunt", n: 9, g: 0 }, { u: "wolf", n: 4, g: 0 }] ] },
  { id: 2, name: "Rừng Thông Mây", map: { w: 50, h: 50, shape: "circle", seed: 2202, gates: 2, mix: { grass: 35, forest: 35, hill: 12, mountain: 5, river: 7, shallow: 6 }, must: { tree: 10, rock: 8, clayp: 6, berry: 4, fish: 3 } },
    words: ["FIRE", "CLAY", "OVEN", "GUARD"], bonus: ["TRAP", "FISH"], start: { wood: 12, stone: 6, food: 6 }, buildTime: 300, threshold: 150, breakTime: 20,
    waves: [ [{ u: "grunt", n: 8, g: -1 }], [{ u: "grunt", n: 8, g: -1 }, { u: "wolf", n: 4, g: -1 }], [{ u: "grunt", n: 8, g: -1 }, { u: "shield", n: 4, g: -1 }, { u: "wolf", n: 4, g: -1 }] ] },
  { id: 3, name: "Vịnh Gió", map: { w: 50, h: 90, shape: "parallelogram", seed: 3303, gates: 2, mix: { grass: 30, forest: 20, hill: 14, mountain: 8, sea: 14, beach: 8, shallow: 6 }, must: { tree: 10, rock: 8, clayp: 5, ironv: 4, coalv: 4, fish: 3 } },
    words: ["IRON", "COAL", "FORGE", "CATAPULT"], bonus: ["WALL", "GATE"], start: { wood: 14, stone: 8, food: 6 }, buildTime: 300, threshold: 240, breakTime: 20,
    waves: [ [{ u: "grunt", n: 10, g: -1 }, { u: "shield", n: 2, g: -1 }], [{ u: "shield", n: 6, g: -1 }, { u: "wolf", n: 4, g: -1 }], [{ u: "grunt", n: 10, g: -1 }, { u: "ram", n: 2, g: -1 }], [{ u: "shield", n: 6, g: -1 }, { u: "ram", n: 2, g: -1 }, { u: "wolf", n: 6, g: -1 }] ] },
  { id: 4, name: "Cồn Cát Vàng", map: { w: 60, h: 60, shape: "circle", seed: 4404, gates: 3, mix: { desert: 40, grass: 15, forest: 10, hill: 12, mountain: 8, shallow: 5, river: 5, beach: 5 }, must: { tree: 8, rock: 8, clayp: 5, dune: 5, ironv: 3, coalv: 3 } },
    words: ["WATER", "SAND", "MOAT", "FLAME", "FORT"], bonus: [], start: { wood: 16, stone: 10, food: 8 }, buildTime: 300, threshold: 340, breakTime: 20,
    waves: [ [{ u: "grunt", n: 12, g: -1 }, { u: "sapper", n: 3, g: -1 }], [{ u: "shield", n: 6, g: -1 }, { u: "ram", n: 2, g: -1 }], [{ u: "slinger", n: 2, g: -1 }, { u: "grunt", n: 10, g: -1 }, { u: "sapper", n: 3, g: -1 }], [{ u: "ram", n: 3, g: -1 }, { u: "shield", n: 8, g: -1 }, { u: "slinger", n: 2, g: -1 }] ] },
  { id: 5, name: "Lò Than Đỏ", map: { w: 60, h: 60, shape: "free", seed: 5505, gates: 3, mix: { ash: 25, grass: 20, forest: 15, hill: 12, mountain: 8, lava: 6, beach: 6, shallow: 8 }, must: { tree: 10, rock: 10, clayp: 6, dune: 4, ironv: 4, coalv: 5, sulf: 3 } },
    words: ["CROSSBOW", "CASTLE"], bonus: [], start: { wood: 40, stone: 30, food: 10, clay: 10 }, buildTime: 300, threshold: 480, breakTime: 20,
    waves: [ [{ u: "grunt", n: 12, g: -1 }, { u: "balloon", n: 3, g: -1 }], [{ u: "shield", n: 8, g: -1 }, { u: "sapper", n: 4, g: -1 }], [{ u: "siegetower", n: 2, g: -1 }, { u: "ram", n: 2, g: -1 }], [{ u: "balloon", n: 5, g: -1 }, { u: "slinger", n: 3, g: -1 }, { u: "shield", n: 6, g: -1 }], [{ u: "boss1", n: 1, g: 0 }, { u: "grunt", n: 10, g: -1 }] ] },
  { id: 6, name: "Hai Bờ Sóng", map: { w: 50, h: 90, shape: "free", seed: 6606, gates: 2, mix: { grass: 30, forest: 22, hill: 12, mountain: 6, river: 14, shallow: 8, beach: 4, ash: 4 }, must: { tree: 10, rock: 10, clayp: 6, dune: 4, ironv: 5, coalv: 5, sulf: 3 } },
    words: ["MACHINE"], bonus: ["FISH"], start: { wood: 50, stone: 40, food: 12, clay: 16, iron: 8, coal: 8 }, buildTime: 300, threshold: 600, breakTime: 20,
    waves: [ [{ u: "shield", n: 8, g: -1 }, { u: "healer", n: 1, g: -1 }, { u: "wolf", n: 4, g: -1 }], [{ u: "ram", n: 4, g: -1 }, { u: "healer", n: 3, g: -1 }, { u: "grunt", n: 14, g: -1 }], [{ u: "balloon", n: 8, g: -1 }, { u: "sapper", n: 6, g: -1 }, { u: "slinger", n: 2, g: -1 }], [{ u: "siegetower", n: 3, g: -1 }, { u: "shield", n: 14, g: -1 }, { u: "healer", n: 4, g: -1 }] ] },
  { id: 7, name: "Đồi Sắt", map: { w: 60, h: 60, shape: "parallelogram", seed: 7707, gates: 3, mix: { hill: 25, mountain: 12, desert: 20, grass: 18, forest: 12, shallow: 6, ash: 7 }, must: { tree: 10, rock: 10, clayp: 5, dune: 5, ironv: 6, coalv: 6, sulf: 3, oilw: 4 } },
    words: ["OIL", "CANNON"], bonus: [], start: { wood: 60, stone: 50, food: 12, clay: 20, iron: 12, coal: 12, sand: 6 }, buildTime: 300, threshold: 760, breakTime: 20,
    waves: [ [{ u: "tank", n: 1, g: -1 }, { u: "shield", n: 8, g: -1 }], [{ u: "slinger", n: 3, g: -1 }, { u: "ram", n: 3, g: -1 }, { u: "healer", n: 3, g: -1 }, { u: "tank", n: 1, g: -1 }], [{ u: "tank", n: 2, g: -1 }, { u: "balloon", n: 8, g: -1 }, { u: "shield", n: 6, g: -1 }], [{ u: "tank", n: 3, g: -1 }, { u: "siegetower", n: 2, g: -1 }, { u: "shield", n: 10, g: -1 }] ] },
  { id: 8, name: "Đại Lục Xanh", map: { w: 90, h: 160, shape: "rect", seed: 8808, gates: 3, mix: { grass: 26, forest: 20, hill: 12, mountain: 8, river: 6, shallow: 5, desert: 10, sea: 6, beach: 4, ash: 3 }, must: { tree: 12, rock: 12, clayp: 6, dune: 6, ironv: 6, coalv: 6, sulf: 4, oilw: 4 } },
    words: ["ROCKET", "ROBOT", "RADAR"], bonus: ["FISH"], start: { wood: 80, stone: 60, food: 14, clay: 24, iron: 16, coal: 16, sand: 8, sulfur: 6 }, buildTime: 300, threshold: 950, breakTime: 20,
    waves: [ [{ u: "bees", n: 2, g: -1 }, { u: "grunt", n: 10, g: -1 }], [{ u: "tank", n: 2, g: -1 }, { u: "healer", n: 3, g: -1 }, { u: "shield", n: 10, g: -1 }], [{ u: "bees", n: 4, g: -1 }, { u: "balloon", n: 6, g: -1 }], [{ u: "slinger", n: 3, g: -1 }, { u: "ram", n: 3, g: -1 }, { u: "sapper", n: 4, g: -1 }], [{ u: "tank", n: 3, g: -1 }, { u: "bees", n: 4, g: -1 }, { u: "siegetower", n: 2, g: -1 }] ] },
  { id: 9, name: "Quần Đảo Lửa", map: { w: 90, h: 160, shape: "free", seed: 9909, gates: 4, mix: { sea: 22, beach: 10, grass: 18, forest: 15, ash: 12, lava: 5, hill: 10, mountain: 6, shallow: 2 }, must: { tree: 12, rock: 12, clayp: 6, dune: 6, ironv: 6, coalv: 6, sulf: 5, oilw: 3 } },
    words: ["LASER"], bonus: [], start: { wood: 90, stone: 70, food: 14, clay: 26, iron: 18, coal: 18, sand: 10, sulfur: 8, oil: 4 }, buildTime: 300, threshold: 1150, breakTime: 20,
    waves: [ [{ u: "airship", n: 1, g: -1 }, { u: "bees", n: 3, g: -1 }], [{ u: "tank", n: 3, g: -1 }, { u: "healer", n: 4, g: -1 }, { u: "shield", n: 10, g: -1 }], [{ u: "airship", n: 2, g: -1 }, { u: "balloon", n: 8, g: -1 }], [{ u: "tank", n: 4, g: -1 }, { u: "slinger", n: 4, g: -1 }, { u: "sapper", n: 6, g: -1 }], [{ u: "airship", n: 2, g: -1 }, { u: "tank", n: 4, g: -1 }, { u: "bees", n: 5, g: -1 }] ] },
  { id: 10, name: "Vương Quốc Chữ", map: { w: 90, h: 160, shape: "circle", seed: 10010, gates: 4, mix: { grass: 24, forest: 18, hill: 12, mountain: 8, river: 6, shallow: 4, desert: 10, sea: 6, beach: 4, ash: 6, lava: 2 }, must: { tree: 14, rock: 14, clayp: 8, dune: 6, ironv: 8, coalv: 8, sulf: 5, oilw: 4 } },
    words: ["FORTRESS"], bonus: [], start: { wood: 100, stone: 80, food: 16, clay: 30, iron: 20, coal: 20, sand: 12, sulfur: 10, oil: 6 }, buildTime: 300, threshold: 1400, breakTime: 20,
    waves: [ [{ u: "tank", n: 3, g: -1 }, { u: "bees", n: 4, g: -1 }, { u: "shield", n: 12, g: -1 }], [{ u: "airship", n: 2, g: -1 }, { u: "siegetower", n: 2, g: -1 }, { u: "healer", n: 4, g: -1 }], [{ u: "tank", n: 5, g: -1 }, { u: "slinger", n: 4, g: -1 }, { u: "balloon", n: 8, g: -1 }], [{ u: "airship", n: 3, g: -1 }, { u: "bees", n: 6, g: -1 }, { u: "ram", n: 4, g: -1 }], [{ u: "tank", n: 6, g: -1 }, { u: "sapper", n: 8, g: -1 }, { u: "healer", n: 6, g: -1 }], [{ u: "boss2", n: 1, g: 0 }, { u: "tank", n: 3, g: -1 }, { u: "bees", n: 4, g: -1 }] ] }
];

// Chế độ Vô tận: map tùy chọn; SM đợt n = 120 × 1.15^n; loại địch rút từ những loại đã mở ở chiến dịch (mặc định mở hết);
// mỗi 3 đợt có 90 giây dựng thành; mỗi 10 đợt có 1 boss (boss1, boss2 luân phiên).
// ---------- Tập xây thành (phần hướng dẫn riêng, bản 1.4) ----------
// Không có quân địch, không giới hạn giờ. Dẫn từng bước từ nhặt chữ đầu tiên tới khi lõi thành lên Lâu đài.
// 13 từ theo đúng mạch xây: gỗ, đá → Đồn → tháp canh, máy bắn đá → đất sét, lửa, lò nung → gạch → tường, cổng → lâu đài
// → ra-đa (tháp canh hóa súng phòng không), tên lửa (máy bắn đá hóa giàn tên lửa). Bản 1.8: khí cụ là bắt buộc.
// Tặng sẵn thép và thủy tinh (thợ rèn, thợ thổi thủy tinh trong làng gửi) để bỏ bớt 4 từ phụ (IRON, COAL, FORGE, SAND).
// Từ học trong phần này chỉ dùng trong phần này, không ghi vào hồ sơ: vào Chiến dịch bé vẫn học lại từ đầu.
LH.TUTORIAL = {
  id: 0, name: "Tập xây thành", tutorial: true,
  map: { w: 50, h: 50, shape: "square", seed: 7707, gates: 1, mix: { grass: 40, forest: 22, hill: 14, mountain: 5, river: 9, shallow: 6, beach: 4 }, must: { tree: 14, rock: 14, clayp: 8, berry: 3 } },
  words: ["WOOD", "STONE", "FORT", "TOWER", "CATAPULT", "CLAY", "FIRE", "OVEN", "WALL", "GATE", "CASTLE", "RADAR", "ROCKET"], bonus: [],
  start: { wood: 64, stone: 130, clay: 36, glass: 2, steel: 6, food: 10 },
  buildTime: Infinity, threshold: Infinity, breakTime: 20, waves: [],
  craftSpeed: 0.25   // Xây nhanh, Nâng nhanh chế nhanh gấp 4 (bé đỡ phải chờ)
};

LH.ENDLESS = { sizes: [[50, 50], [50, 90], [60, 60], [90, 160]], shapes: ["square", "circle", "parallelogram", "free"],
  baseSM: 120, growth: 1.15, buildEvery: 3, buildTime: 90, bossEvery: 10, firstBuild: 300,
  words: ["WOOD", "STONE", "TOWER", "FENCE", "FIRE", "CLAY", "OVEN", "GUARD", "TRAP", "IRON", "COAL", "FORGE", "CATAPULT", "WALL", "WATER", "SAND", "MOAT", "FLAME", "FORT", "CROSSBOW", "CASTLE"],
  start: { wood: 20, stone: 12, food: 8 } };

// ---------- Nhịp chung ----------
LH.RULES = {
  heroSpeed: 5.5,          // ô/giây trên đồng cỏ
  harvestTime: 0.8,        // giây đứng khai thác
  warningTime: 30,         // cảnh báo trước khi công thành (đạt Ngưỡng màn hoặc hết giờ)
  spawnGap: 0.9,           // giây giữa hai lính trong cùng đợt
  wellEvery: 20,           // Giếng chữ: 20 giây sinh 1 chữ còn thiếu của từ BẮT BUỘC (ưu tiên), rồi tới từ thêm
  exchangeRate: 3,         // Bàn đổi chữ: 3 chữ → 1 chữ tự chọn
  commandRadius: 6,        // Hiệu lệnh thành chủ: anh hùng trong bán kính này quanh lõi
  bellCooldown: 90, bellHeal: 0.10, bellHaste: 2, bellDur: 5,
  homeCooldown: 15,        // nút Về thành
  noBuildNearGate: 4,      // không xây trong bán kính này quanh cổng địch
  enemyDropChance: 1,      // nhân với drop của từng loại
  heroSlowWhenSurrounded: 0.7,
  readyBonusPer30s: 1,     // bấm "Sẵn sàng!" sớm: mỗi 30 giây còn lại thưởng 1 chữ (chữ của từ bonus còn thiếu, hoặc chữ ngẫu nhiên)
  stars: [0, 0.5, 0.8],    // máu lõi còn lại tối thiểu cho 1, 2, 3 sao (thắng là có 1 sao)
  letterDensity: 45,       // 1 chữ / 45 ô đất (tối thiểu: 1,5 × số chữ cần cho mọi từ của màn)
  nodeDensity: 12,         // 1 node / 12 ô đất
  keyRadius: 18,           // node "must" và bộ chữ của từ bắt buộc nằm trong bán kính này quanh căn cứ
  pickupRadius: 1.5,       // anh hùng đi ngang là tự hút chữ, rương mở khi chạm
  shout: { cooldown: 12, radius: 3, slow: 0.5, slowDur: 3, dmg: 15, dtype: "crush", haste: 1.5, hasteDur: 3 }, // kỹ năng "Hô xung phong" của anh hùng
  callEarlyBonus: 1,       // bấm "Gọi đợt ngay" trong lúc nghỉ giữa đợt: +1 chữ
  reviewCards: 2,          // số Thẻ ôn tập mỗi màn
  pauseOnSpell: true       // mở bảng ghép từ thì dừng cả thế giới
};

// MPT = ĐPT + ĐTC. ĐPT = Σ dp × (hp / maxHp); ĐTC = Σ ap × apMul[cấp]. Ngưỡng ghi ở LH.LEVELS[i].threshold.

// ---------- NPC & nhiệm vụ ----------
LH.NPC_NAMES = ["Bác Thợ Rèn Tôn", "Cô Ngư Dân Mai", "Ông Lão Cát Vàng", "Chị Hái Quả Lan", "Anh Thợ Mỏ Khoa", "Bé Chăn Dê Su", "Bà Đồ Chữ Nguyệt", "Chú Lái Đò Bình"];
// type: "bring" (mang tài nguyên), "quiz" (chọn nghĩa đúng của một từ đã gặp), "spell" (ghép một từ đã học từ chữ cho sẵn)
// reward: "word" (cả bộ chữ của một từ bắt buộc còn thiếu) | "letters" (n chữ đang cần)
LH.QUESTS = [
  { type: "bring", res: "wood",  n: 10, reward: "letters", rn: 3, text: "Cháu mang giúp bác {n} {res} nhé, bác cho mấy chữ cái quý." },
  { type: "bring", res: "stone", n: 8,  reward: "letters", rn: 3, text: "Ta cần {n} {res} để sửa nhà. Đổi lại ta tặng chữ." },
  { type: "bring", res: "food",  n: 6,  reward: "letters", rn: 2, text: "Bụng đói quá! Mang cho ta {n} {res} được không?" },
  { type: "quiz",                       reward: "letters", rn: 2, text: "Đố cháu: từ {word} nghĩa là gì?" },
  { type: "spell",                      reward: "word",          text: "Ghép lại từ {word} cho ta xem, ta tặng cháu cả một bộ chữ!" }
];
