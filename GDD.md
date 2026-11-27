# Letterhold – Thành Chữ · Tài liệu thiết kế (GDD) v0.2

> **Bản v0.2 (27/11/2026), sau phản biện của GPT (codex) và Gemini (agy).** Số liệu chuẩn nằm ở `www/js/data.js`; chỗ nào trong tài liệu này khác `data.js` thì theo `data.js`. Thay đổi chính so với v0.1:
> 1. **Chuỗi mở khóa sửa lại** để khí cụ khắc chế luôn có trước hoặc cùng lúc với loại địch cần khắc chế: màn 1 WOOD, STONE, TOWER (+FENCE); màn 2 FIRE, CLAY, OVEN, GUARD (+TRAP, FISH); màn 3 IRON, COAL, FORGE, CATAPULT (+WALL, GATE); màn 4 WATER, SAND, MOAT, FLAME, FORT; màn 5 CROSSBOW, CASTLE; màn 6 MACHINE; màn 7 OIL, CANNON; màn 8 ROCKET, ROBOT; màn 9 LASER; màn 10 FORTRESS. FIRE chỉ mở lửa chế tạo, không mở Tháp lửa.
> 2. **Từ đã học giữ mãi** (cả nguyên tố lẫn bản vẽ). Mỗi màn có 2 **Thẻ ôn tập**: ghép lại một từ cũ bằng chữ được tặng để nhận thưởng (Gemini §9).
> 3. **Khai thác tay mọi tài nguyên thô không cần từ**; từ chỉ mở chế biến và công trình sản xuất (GPT §2). Có tài nguyên khởi đầu mỗi màn.
> 4. **Ngưỡng màn đổi sang đúng thang MPT** (màn 1: 80 … màn 10: 1.400). Vẫn giữ điều kiện "phát triển đến mức nhất định thì địch tới" theo yêu cầu gốc, nhưng cảnh báo kéo dài 30 giây và có nút "Sẵn sàng!" để bé chủ động.
> 5. **Thắng** chỉ khi đợt cuối đã sinh xong và không còn địch nào (kể cả quân được thả ra).
> 6. **Sửa chữa**: mỗi lúc một công trình, hồi 25% trong 5 giây; nút "Sửa tất cả" xếp hàng. Chuông thành hồi 10%, hồi chiêu 90 giây. Nghỉ giữa đợt 20 giây, có nút "Gọi đợt ngay (+1 chữ)".
> 7. **Lính gác, người máy**: tối đa 2 mỗi trạm, hồi sinh sau 20 giây. Khí cụ thường cấp 3 cần Lâu đài, khí cụ cơ khí cấp 3 cần Pháo đài; giá nâng cấp làm tròn lên.
> 8. **Bay là thuộc tính mục tiêu**, giáp là hệ số riêng; Nỏ bỏ qua 50% giảm sát thương của giáp; mọi đòn địch có chu kỳ.
> 9. **Nhịp và giao diện** (Gemini): dừng cả thế giới khi ghép từ; ghim một từ (giếng chữ ưu tiên, mũi tên chỉ đường); tự hút chữ trong bán kính 1,5 ô; kỹ năng "Hô xung phong" (hồi 12 giây); "Về thành" hồi 15 giây; HUD mỏng, nút tròn ở hai góc dưới; đặt công trình bằng nút ✓/✕ nổi; "Xây nhanh" tự chế các nguyên liệu và bộ phận còn thiếu.
> 10. **Kỹ thuật** (Gemini): nền vẽ sẵn theo khối 16×16, atlas sprite, flow field cho lính, lưới không gian chọn mục tiêu, không dùng `shadowBlur`, giọng đọc làm sẵn thành tệp MP3 (SAPI + ffmpeg), TTS chỉ là phương án phụ.
> 11. **Không theo** góp ý cắt map 90×160, bỏ nhánh cơ khí hiện đại, bỏ tầng bộ phận, vì đó là yêu cầu gốc của người dùng.

Game 2,5D (nhìn chéo isometric) cho trẻ 7–11 tuổi học từ tiếng Anh: đi khắp bản đồ gom chữ cái, ghép thành từ để mở khóa nguyên liệu, bản vẽ, công trình; xây thành rồi giữ thành trước các đợt công thành.
Giả định đã chốt nằm trong `QUYET-DINH.md`. Mọi số liệu là giá trị khởi điểm (giả định), chỉnh khi chơi thử.

---

## 1. Vòng lặp chơi

### 1.1 Vòng lặp một màn
```
Vào màn → [DỰNG THÀNH ≤ 5:00]
   khám phá → nhặt chữ, khai thác tài nguyên → ghép từ (mở khóa) → chế tạo → xây, nâng cấp
   ↓ (hết giờ  HOẶC  Mức phát triển ≥ Ngưỡng màn → cảnh báo 15 giây)
[CÔNG THÀNH: 3–5 đợt]
   thành chủ chỉ huy, sửa thành, vẫn đi gom tài nguyên, xây thêm
   ↓
Thắng (lõi thành còn máu sau đợt cuối) → sao, thưởng → màn sau
Thua (lõi thành hết máu) → chơi lại màn (giữ từ đã học trong Sổ từ)
```
- **Điều kiện vào công thành**: cái nào đến trước thì tính cái đó: (a) đồng hồ Dựng thành về 0; (b) **Mức phát triển** (MPT) đạt **Ngưỡng màn**. Có thêm nút **"Sẵn sàng!"** để vào công thành sớm (đề xuất): còn càng nhiều giờ thì thưởng càng nhiều chữ.
- **Mức phát triển** MPT = Điểm phòng thủ (ĐPT) + Điểm tấn công (ĐTC) (công thức ở mục 5.3). Ngưỡng màn = 1,3 × Sức mạnh đạo quân địch của màn đó (mục 6.3).
- Lúc **cảnh báo 15 giây**, bảng "Tình báo" hiện ra cho biết đạo quân sắp tới gồm những loại lính nào, kèm gợi ý khí cụ khắc chế.

### 1.2 Vòng lặp dài
- 10 màn chiến dịch, sau đó là chế độ **Vô tận** (chọn tùy ý kích thước, hình dạng map; đợt công thành không giới hạn, sau mỗi 3 đợt lại có 90 giây dựng thành).
- **Mang sang màn sau**: bản vẽ (đã có thì giữ mãi, gọi là Thư viện bản vẽ), Sổ từ, sao, kỷ lục.
- **Không mang sang**: tài nguyên, chữ trong túi, công trình, từ nguyên tố (mỗi màn phải tìm lại để tập lại các từ ngắn).
- Sao mỗi màn: 1 sao khi thắng; 2 sao khi lõi còn ≥ 50% máu; 3 sao khi lõi còn ≥ 80% máu và đã ghép đủ mọi từ của màn.

## 2. Hệ thống chữ

### 2.1 Hai loại từ
| Loại | Ví dụ | Hiệu lực | Có giữ qua màn? |
|---|---|---|---|
| **Từ nguyên tố** (3–5 chữ) | WOOD, STONE, FIRE, CLAY, SAND, IRON, COAL, OIL, FISH, WATER | mở cách chế biến và công trình sản xuất | không (tập lại mỗi màn) |
| **Từ bản vẽ** (4–8 chữ) | FENCE, TOWER, TRAP, GUARD, WALL, GATE, MOAT, OVEN, FORGE, FORT, CATAPULT, CROSSBOW, FLAME, CASTLE, MACHINE, CANNON, ROCKET, LASER, ROBOT, FORTRESS | ra bản vẽ công trình hoặc khí cụ | có (Thư viện bản vẽ) |

### 2.2 Ghép từ (hành động học)
- Mở **Sổ từ**. Từ nào đã gom đủ chữ thì sáng lên; bấm vào để mở bảng ghép.
- Bảng ghép trộn lẫn các chữ của từ (có thêm 1–2 chữ nhiễu ở màn sau). Bé chạm từng chữ theo đúng thứ tự. Chạm sai thì chữ rung nhẹ, không bị phạt. Ghép xong, máy đọc to từ, hiện nghĩa tiếng Việt và hình minh họa, các chữ trong túi bị tiêu.
- Từ chưa đủ chữ: hiện dạng `F _ R E`, chữ thiếu có dấu "?" và gợi ý nơi tìm (vùng địa hình, NPC).
- Chữ dùng chung giữa nhiều từ (E có trong FIRE, FENCE, TOWER…): chữ thuộc về túi chung, ghép từ nào thì tiêu chữ của từ đó. Sổ từ đánh dấu những từ đang tranh nhau một chữ hiếm.

### 2.3 Nguồn chữ
| Nguồn | Mô tả | Tỉ lệ |
|---|---|---|
| Chữ rơi trên map | ô chữ phát sáng; chữ của từ nguyên tố đặt gần vùng địa hình của từ đó (chữ của SAND ở sa mạc, FISH ở biển) | ~55% |
| Rương báu | 3–5 chữ, ưu tiên chữ của từ đang thiếu | ~15% |
| Nhiệm vụ NPC | trả cả một từ hoặc 2–4 chữ chỉ định | ~15% |
| Giếng chữ (công trình ở lõi thành) | 40 giây sinh 1 chữ đang cần nhất | không giới hạn |
| Lính địch rơi | trong lúc công thành, 25% rơi 1 chữ | ~10% |
| Bàn đổi chữ | 3 chữ bất kỳ → 1 chữ tự chọn | dự phòng |

- **Bảo đảm không bị kẹt**: khi tạo map, mỗi chữ trong tập từ của màn có tổng số lượng ≥ 1,5 × số lần cần dùng. Giếng chữ và Bàn đổi chữ luôn có từ đầu màn.
- Chữ hiếm (J, Q, X, Z, K, V) không dùng trong từ của màn 1–5.
- Chữ thừa: đổi ở Bàn đổi chữ; cuối màn mỗi chữ thừa +1 điểm.

### 2.4 Bảng từ khóa → mở khóa → nguồn chữ
| Từ | Nghĩa | Mở khóa | Chữ thường nằm ở | Từ màn |
|---|---|---|---|---|
| WOOD | gỗ | Trại tiều phu, chế Ván | rừng | 1 |
| STONE | đá | Mỏ đá, chế Khối đá | đồi núi | 1 |
| FIRE | lửa | Lò lửa trại (thắp sáng, cần cho OVEN/FORGE), Tháp lửa | núi lửa, rải rác | 1 |
| FISH | cá | Bến cá (Lương thực) | biển, sông | 1 |
| CLAY | đất sét | Hố sét | bờ sông | 2 |
| WATER | nước | Giếng nước, đào Hào | sông, biển | 2 |
| SAND | cát | Bãi cát, chế Thủy tinh | sa mạc, bãi biển | 3 |
| IRON | sắt | Mỏ sắt | núi | 3 |
| COAL | than | Mỏ than | núi lửa, núi | 4 |
| OIL | dầu | Giếng dầu | sa mạc | 7 |
| FENCE | hàng rào | Hàng rào gỗ | — (bản vẽ) | 1 |
| TOWER | tháp | Tháp canh | — | 1 |
| TRAP | bẫy | Bẫy gai | — | 1 |
| GUARD | lính gác | Chòi lính | — | 2 |
| OVEN | lò | Lò nung (Gạch, Thủy tinh) | — | 2 |
| WALL | tường | Tường đá | — | 2 |
| GATE | cổng | Cổng thành | — | 3 |
| MOAT | hào | Hào nước | — | 3 |
| FORGE | lò rèn | Lò rèn (Thép) | — | 3 |
| FORT | đồn | Nâng lõi: Trại → Đồn | — | 3 |
| CROSSBOW | nỏ | Nỏ lớn | — | 4 |
| CATAPULT | máy bắn đá | Máy bắn đá | — | 4 |
| FLAME | ngọn lửa | Tháp lửa | — | 5 |
| CASTLE | lâu đài | Nâng lõi: Đồn → Lâu đài | — | 5 |
| MACHINE | máy móc | Xưởng cơ khí (Bánh răng, Thuốc nổ) | — | 6 |
| CANNON | đại bác | Đại bác | — | 7 |
| ROCKET | tên lửa | Giàn tên lửa | — | 8 |
| ROBOT | người máy | Trạm người máy | — | 8 |
| LASER | tia laser | Tháp laser | — | 9 |
| FORTRESS | pháo đài | Nâng lõi: Lâu đài → Pháo đài | — | 10 |

## 3. Cây chế tạo và bản vẽ

### 3.1 Tài nguyên thô và nguyên liệu
```
Gỗ ×2 ─────────────[WOOD]──────────→ Ván
Đá ×2 ─────────────[STONE]─────────→ Khối đá
Đất sét ×2 ───[OVEN + FIRE]────────→ Gạch
Cát ×2 ───────[OVEN + FIRE + SAND]─→ Thủy tinh
Sắt ×1 + Than ×1 ──[FORGE + FIRE]──→ Thép
Thép ×2 ──────────[MACHINE]────────→ Bánh răng
Lưu huỳnh ×1 + Than ×1 ─[MACHINE]──→ Thuốc nổ
Dầu ×2 ───────────[MACHINE + OIL]──→ Nhiên liệu
```
Thời gian chế: 3 giây mỗi món tại công trình. Bé có thể xếp tối đa 5 món vào hàng chờ; chế xong thì món tự vào kho.

### 3.2 Bộ phận (ghép tại Bàn thợ cả ở lõi thành)
| Bộ phận | Công thức | Thời gian |
|---|---|---|
| Bức tường | 4 Gạch + 2 Khối đá | 5 giây |
| Cổng | 4 Ván + 2 Thép | 5 giây |
| Mái vòm | 4 Gạch + 2 Thủy tinh | 6 giây |
| Tháp góc | 6 Khối đá + 2 Ván | 6 giây |
| Khung máy | 2 Bánh răng + 2 Ván | 6 giây |

### 3.3 Cây lâu đài (ví dụ đầy đủ)
```
CASTLE (bản vẽ)
└─ Lâu đài = 4 Bức tường + 1 Cổng + 1 Mái vòm + 4 Tháp góc   (cần lõi đang là Đồn)
   ├─ Bức tường ×4 = (4 Gạch + 2 Khối đá) ×4
   │   ├─ Gạch ×16  ← Đất sét ×32  [OVEN + FIRE]
   │   └─ Khối đá ×8 ← Đá ×16       [STONE]
   ├─ Cổng = 4 Ván + 2 Thép
   │   ├─ Ván ×4  ← Gỗ ×8
   │   └─ Thép ×2 ← Sắt ×2 + Than ×2 [FORGE + FIRE]
   ├─ Mái vòm = 4 Gạch + 2 Thủy tinh
   │   ├─ Gạch ×4 ← Đất sét ×8
   │   └─ Thủy tinh ×2 ← Cát ×4
   └─ Tháp góc ×4 = (6 Khối đá + 2 Ván) ×4
       ├─ Khối đá ×24 ← Đá ×48
       └─ Ván ×8 ← Gỗ ×16
Tổng thô: Đất sét 40 · Đá 64 · Gỗ 24 · Sắt 2 · Than 2 · Cát 4
```

### 3.4 Cây khí cụ (ví dụ: Đại bác)
```
CANNON (bản vẽ)
└─ Đại bác = 1 Khung máy + 4 Thép + 2 Khối đá
   ├─ Khung máy = 2 Bánh răng + 2 Ván;  Bánh răng ×2 ← Thép ×4
   └─ mỗi phát bắn tốn 0 (đạn tính vào giá); nâng cấp tốn Thuốc nổ
Tổng thô: Sắt 8 · Than 8 · Gỗ 4 · Đá 4
```

## 4. Bản đồ và địa hình

### 4.1 Địa hình → tài nguyên
| Địa hình | Đi được? | Tài nguyên (mỗi lần khai thác) | Công dụng | Tái tạo |
|---|---|---|---|---|
| Đồng cỏ | có | — (đất xây) | đặt công trình | — |
| Rừng | có (chậm 30%) | Gỗ +3 | Ván, Hàng rào | cây mọc lại sau 60 giây |
| Đồi núi | đồi: có; núi: không | Đá +3, Sắt +1 (mạch quặng) | Khối đá, Thép | mỏ hồi sau 90 giây |
| Sông suối | nông: có (chậm 50%) | Đất sét +2, Cá +2 | Gạch, Lương thực | vô hạn, mỗi điểm khai thác chờ 20 giây |
| Biển | không (bờ: có) | Cá +3, Cát +2 (bãi) | Lương thực, Thủy tinh | vô hạn, chờ 20 giây |
| Núi lửa | sườn: có; miệng: không | Lưu huỳnh +2, Than +2 | Thuốc nổ, Thép | cứ 120 giây phun một lần, rải 4–6 điểm mới |
| Sa mạc | có | Cát +3, Dầu +2 (giếng) | Thủy tinh, Nhiên liệu | cát vô hạn; giếng dầu hồi sau 90 giây |

- Khai thác tay: anh hùng đứng cạnh điểm tài nguyên 1 giây. Công trình sản xuất (Trại tiều phu, Mỏ đá, Hố sét, Bến cá, Mỏ sắt, Mỏ than, Giếng dầu) tự sinh 1 đơn vị mỗi 6 giây nếu đặt cách đúng địa hình ≤ 3 ô.

### 4.2 Kích thước, hình dạng map
| Map (màn) | Kích thước | Hình | Địa hình chính | Căn cứ | Cổng địch |
|---|---|---|---|---|---|
| 1 Đồng sông Lục | 50×50 | vuông | đồng cỏ, rừng, sông, đồi | giữa | 1 (bắc) |
| 2 Rừng Thông Mây | 50×50 | tròn | rừng, suối, đồi | giữa | 2 |
| 3 Vịnh Gió | 50×90 | bình hành | biển, bãi cát, rừng | gần biển | 2 |
| 4 Cồn Cát Vàng | 60×60 | tròn | sa mạc, ốc đảo, núi | ốc đảo | 3 |
| 5 Lò Than Đỏ | 60×60 | không cố định | núi lửa, đồi, sông dung nham | thung lũng | 3 (boss) |
| 6 Hai Bờ Sóng | 50×90 | không cố định | sông lớn, rừng, đồi | đảo giữa sông | 2 |
| 7 Đồi Sắt | 60×60 | bình hành | núi, đồi, sa mạc | cao nguyên | 3 |
| 8 Đại Lục Xanh | 90×160 | chữ nhật | mọi địa hình | giữa | 3 |
| 9 Quần Đảo Lửa | 90×160 | không cố định | biển, đảo núi lửa, bãi cát | đảo lớn | 4 |
| 10 Vương Quốc Chữ | 90×160 | tròn (elip) | mọi địa hình | giữa | 4 (boss) |

- Map tạo theo hạt giống (seed) cố định cho mỗi màn, nên lần nào chơi màn đó cũng ra cùng một map, chơi lại thấy quen. Chế độ Vô tận dùng seed ngẫu nhiên.
- Hình "không cố định": ghép các blob nhiễu (noise) quanh tâm, bảo đảm mọi vùng đất nối liền với căn cứ.
- Mật độ: chữ ≈ 1 ô trên 45 ô đất; điểm tài nguyên ≈ 1 ô trên 12 ô đất; NPC 3 (map nhỏ) đến 6 (map lớn); rương 4–10.
- Đường tiến quân: từ mỗi cổng địch, lính tìm đường đi về lõi thành (A* hoặc trường hướng flow field). Lối đi bị công trình chặn kín thì lính đập công trình nào gần đường nhất.
- Map lớn: có nút **"Về thành"** (hồi chiêu 30 giây), bản đồ nhỏ góc màn hình, chạm vào bản đồ nhỏ để đi tới đó.

### 4.3 Phác map mẫu (màn 1, 50×50, thu nhỏ 1:2)
```
 ^^^^^^^^^^^^▲▲▲▲▲▲▲▲  ← cổng địch (bắc)
 ^^♣♣♣♣......▲▲⛰⛰▲▲..
 ♣♣♣♣♣♣♣.....▲⛰⛰⛰▲...
 ♣♣♣E♣♣♣.....F▲▲▲....
 ♣♣♣♣♣......~~~......
 .........~~~~.......
 ....R...~~..[■]..I..   [■] lõi thành, ~ sông
 .......~~...........   ♣ rừng ▲ đồi ⛰ núi
 .....~~~..N.....O...   chữ: E F R I O
 ...~~~~.............   N: NPC, R: rương
 ~~~~................
```

## 5. Công trình, khí cụ, điểm

### 5.1 Lõi thành (căn cứ)
| Cấp | Bản vẽ | Máu | ĐPT | Lãnh thổ (bán kính xây) | Mở thêm |
|---|---|---|---|---|---|
| Trại | có sẵn | 400 | 20 | 8 ô | Giếng chữ, Bàn đổi chữ, Bàn thợ cả |
| Đồn | FORT: 30 Khối đá + 10 Ván | 800 | 60 | 12 ô | ô nâng cấp khí cụ cấp 2 |
| Lâu đài | CASTLE (mục 3.3) | 1600 | 150 | 16 ô | cấp 3, Hiệu lệnh +10% |
| Pháo đài | FORTRESS: 2 Khung máy + 4 Bức tường + 20 Thép | 3000 | 300 | 20 ô | khí cụ cơ khí cấp 3 |

### 5.2 Công trình phòng thủ (cho ĐPT) và khí cụ (cho ĐTC)
| Thời kỳ | Tên | Từ | Giá | Máu | Vai trò | Sát thương / kiểu | ĐPT | ĐTC |
|---|---|---|---|---|---|---|---|---|
| Thô sơ | Hàng rào gỗ (1 ô) | FENCE | 2 Ván | 80 | chặn đường | — | 4 | 0 |
| Thô sơ | Bẫy gai | TRAP | 2 Ván + 1 Đá | 1 lần dùng / 5 lượt | sát thương mặt đất | 15, xuyên | 0 | 4 |
| Thô sơ | Tháp canh | TOWER | 6 Ván + 2 Khối đá | 150 | bắn xa, bắn được lính bay | 8/giây, tầm 5, xuyên | 5 | 10 |
| Thô sơ | Chòi lính | GUARD | 6 Ván + 4 Lương thực | 200 | sinh 2 lính chặn đường | 6/giây, cận chiến | 5 | 8 |
| Trung cổ | Tường đá (1 ô) | WALL | 1 Bức tường | 400 | chặn đường | — | 15 | 0 |
| Trung cổ | Cổng thành | GATE | 1 Cổng | 600 | lối ra vào của lính mình | — | 20 | 0 |
| Trung cổ | Hào nước (3 ô) | MOAT | 6 Đá (cần WATER) | — | lính đi chậm 50%, chặn thợ đào | — | 10 | 0 |
| Trung cổ | Nỏ lớn | CROSSBOW | 4 Ván + 2 Thép | 220 | xuyên 3 địch, phá khiên | 20/1,5 giây, tầm 7, xuyên giáp | 6 | 20 |
| Trung cổ | Máy bắn đá | CATAPULT | 8 Ván + 6 Khối đá | 250 | nổ lan bán kính 1,5 ô; không bắn được lính bay | 30/3 giây, tầm 9, nổ | 6 | 25 |
| Trung cổ | Tháp lửa | FLAME | 4 Gạch + 2 Than | 220 | đốt cháy 5 giây, gấp 3 với gỗ | 10/giây, tầm 4, lửa | 6 | 18 |
| Cơ khí | Đại bác | CANNON | mục 3.4 | 400 | nổ lan bán kính 2 ô, phá giáp sắt | 60/2,5 giây, tầm 9, nổ | 10 | 40 |
| Cơ khí | Giàn tên lửa | ROCKET | 1 Khung máy + 4 Thuốc nổ | 350 | chuyên bắn lính bay, tầm xa | 45/2 giây, tầm 12, nổ, ưu tiên lính bay | 8 | 35 |
| Cơ khí | Trạm người máy | ROBOT | 1 Khung máy + 2 Nhiên liệu | 400 | sinh 2 robot chặn đường, máu trâu | 15/giây, cận chiến | 10 | 30 |
| Cơ khí | Tháp laser | LASER | 1 Khung máy + 2 Thủy tinh + 2 Nhiên liệu | 350 | tia nảy sang 3 địch, mạnh với giáp sắt và lính bay | 25/giây, tầm 7, năng lượng | 8 | 45 |

- **Nâng cấp khí cụ** (bấm vào khí cụ): cấp 2 = giá gốc × 0,8 (cần lõi là Đồn), cấp 3 = giá gốc × 1,2 + 2 Thuốc nổ (cần lõi là Lâu đài). Mỗi cấp tăng sát thương ×1,5, tăng tầm +1. Tháp canh cấp 3 thành "Tháp cung đôi".
- **Sửa chữa**: bấm vào công trình bị hư. Hồi 25% máu tốn 25% giá gốc, mất 3 giây.

### 5.3 Công thức điểm
- **ĐPT thành** = Σ ĐPT của lõi và các công trình × (máu hiện tại / máu tối đa).
- **ĐTC thành** = Σ ĐTC của khí cụ × hệ số cấp (cấp 1: 1, cấp 2: 1,5, cấp 3: 2,2).
- **Mức phát triển** MPT = ĐPT + ĐTC.
- Trận đánh **mô phỏng từng đơn vị**: tháp bắn từng tên địch, lính đánh từng công trình. ĐPT và ĐTC không quyết định thắng thua trực tiếp; hai chỉ số này dùng để: (a) bật công thành khi đạt Ngưỡng màn; (b) so với Sức mạnh địch ở bảng Tình báo cho bé dễ hiểu ("Thành 180 ⚔ / Địch 150 ⚔"); (c) tính sao.
- **Hiệu lệnh thành chủ**: khi anh hùng đứng trong bán kính 6 ô quanh lõi, mọi khí cụ bắn nhanh hơn 20% (lõi là Lâu đài trở lên thì 30%). Rời thành đi gom tài nguyên thì mất Hiệu lệnh: đó là cái giá phải trả.

## 6. Quân xâm lược và màn chơi

### 6.1 Kiểu giáp, kiểu sát thương
| Giáp ↓ / Sát thương → | Xuyên (tên, nỏ) | Nổ (đá, đại bác, tên lửa) | Lửa | Năng lượng (laser) | Cận chiến |
|---|---|---|---|---|---|
| Thường | 100% | 100% | 100% | 100% | 100% |
| Khiên | 40% | 130% | 100% | 100% | 80% |
| Gỗ (khí cụ công thành) | 50% | 120% | 300% | 100% | 60% |
| Giáp sắt | 30% | 150% | 40% | 180% | 50% |
| Bay | 100% (chỉ tháp có "bắn bay") | không trúng (trừ tên lửa) | 0% | 150% | không đánh được |

Các khí cụ bắn được lính bay: Tháp canh, Nỏ lớn, Giàn tên lửa, Tháp laser.

### 6.2 Danh sách quân địch (tự đặt tên)
| Lính | Giáp | Máu | Tốc độ (ô/giây) | Tấn công | Đặc tính | Khắc chế | Từ màn |
|---|---|---|---|---|---|---|---|
| Lính Cỏ Gai | thường | 40 | 1,0 | 5 | đông, rẻ | Tháp canh, Bẫy | 1 |
| Kỵ Sói Xám | thường | 60 | 2,2 | 6 | chạy nhanh, lách qua khe | Bẫy, Chòi lính chặn đường | 1 |
| Lính Khiên Mai Rùa | khiên | 120 | 0,8 | 8 | đứng trước che cho đồng đội phía sau | Máy bắn đá, Nỏ lớn | 2 |
| Thợ Đào Chuột Chũi | thường | 70 | 1,0 | 20 với tường | chui ngầm qua tường, trồi lên trong thành | Hào nước chặn đường đào; Chòi lính | 3 |
| Xe Húc Thân Gỗ | gỗ | 400 | 0,6 | 40 với công trình | chỉ đánh công trình | Tháp lửa | 3 |
| Tháp Công Thành Di Động | gỗ | 600 | 0,5 | — | đến sát tường thì thả 4 Lính Cỏ Gai vào trong | Tháp lửa, Máy bắn đá | 5 |
| Máy Ném Đá Địch | gỗ | 250 | 0,7 | 30, tầm 8 | dừng ngoài tầm tháp canh rồi ném vào công trình | Máy bắn đá, Giàn tên lửa (tầm xa hơn) | 4 |
| Bóng Bay Bom | bay | 90 | 1,2 | 50 nổ một lần | bay thẳng vào công trình | Tháp canh, Nỏ, Tên lửa | 4 |
| Thầy Thuốc Lá Xanh | thường | 80 | 0,9 | 0 | cứ 3 giây hồi 10 máu cho địch quanh mình | hạ ưu tiên bằng Nỏ, Đại bác | 6 |
| Xe Tăng Hơi Nước | giáp sắt | 900 | 0,6 | 25, tầm 4 | gần như không xi nhê với tên, lửa | Đại bác, Laser | 7 |
| Bầy Ong Máy | bay | 30 × 6 | 2,0 | 4 | đi cả bầy 6 con | Laser (nảy), Tháp canh cấp 3 | 8 |
| Phi Thuyền Mây Đen | bay, giáp sắt | 1200 | 0,5 | — | thả 4 Lính Khiên vào trong thành | Giàn tên lửa, Laser | 9 |
| **Boss màn 5: Người Khổng Lồ Đá Nham** | giáp sắt | 3000 | 0,4 | 80 với công trình | máu dưới 50% thì gọi thêm 6 Lính Cỏ Gai | Đại bác chưa có → Máy bắn đá + Nỏ cấp 2 | 5 |
| **Boss màn 10: Rồng Bánh Răng** | bay, giáp sắt | 8000 | 0,6 | phun lửa theo vệt 3 ô | 3 giai đoạn; giai đoạn 3 hạ cánh thành mặt đất | Laser, Tên lửa, rồi Đại bác | 10 |

- Lính địch đánh vào công trình chắn đường, lính gác, hoặc lõi thành. Anh hùng không bị tấn công (trẻ em chơi, giảm áp lực); nếu bị địch vây, anh hùng đi chậm 30%.

### 6.3 Sức mạnh đạo quân và 10 màn đầu
- Sức mạnh một lính (SM) = (Máu / 10) + Tấn công, nhân 1,5 nếu là bay, nhân 1,3 nếu có giáp đặc biệt. Sức mạnh đạo quân = Σ SM của các đợt.

| Màn | Map | Từ mới (nguyên tố · bản vẽ) | Đợt | Thành phần chính | SM địch ≈ | Ngưỡng màn |
|---|---|---|---|---|---|---|
| 1 | 50×50 vuông | WOOD STONE FIRE FISH · FENCE TOWER TRAP | 3 | 18 Lính Cỏ, 4 Kỵ Sói | 230 | 300 |
| 2 | 50×50 tròn | CLAY WATER · GUARD OVEN WALL | 3 | 24 Lính Cỏ, 6 Kỵ Sói, 4 Lính Khiên | 400 | 520 |
| 3 | 50×90 bình hành | SAND IRON · GATE MOAT FORGE FORT | 4 | + Thợ Đào ×4, Xe Húc ×2 | 650 | 850 |
| 4 | 60×60 tròn | COAL · CROSSBOW CATAPULT | 4 | + Máy Ném Đá ×2, Bóng Bay ×4 | 900 | 1170 |
| 5 | 60×60 tự do | · FLAME CASTLE | 5 | + Tháp Công Thành ×2, **Boss Đá Nham** | 1400 | 1820 |
| 6 | 50×90 tự do | · MACHINE | 4 | + Thầy Thuốc ×4, Lính Khiên ×12 | 1600 | 2080 |
| 7 | 60×60 bình hành | OIL · CANNON | 4 | + Xe Tăng ×3 | 2000 | 2600 |
| 8 | 90×160 chữ nhật | · ROCKET ROBOT | 5 | + Bầy Ong ×4 bầy | 2500 | 3250 |
| 9 | 90×160 tự do | · LASER | 5 | + Phi Thuyền ×2, Xe Tăng ×4 | 3200 | 4160 |
| 10 | 90×160 elip | · FORTRESS | 6 | mọi loại + **Boss Rồng Bánh Răng** | 4500 | 5850 |

- **Nguyên tắc tăng khó**: mỗi màn thêm ít nhất 1 loại địch mới cần một kiểu khắc chế mới, và mỗi loại mới chỉ xuất hiện sau khi bản vẽ khắc chế nó đã có thể kiếm được trong màn đó hoặc màn trước. SM tăng khoảng 30–60% mỗi màn. Từ màn 8, địch tấn công từ 3–4 hướng cùng lúc.
- **Vô tận**: SM đợt n = 200 × 1,15ⁿ; loại địch rút ngẫu nhiên từ những loại đã mở; cứ 10 đợt có 1 boss.

## 7. Giai đoạn công thành
- Khi công thành bắt đầu, nhạc đổi, bầu trời ngả cam, khung "Thành chủ" hiện lên: máu lõi, ĐPT/ĐTC, đợt hiện tại / tổng số đợt, đếm ngược đến đợt sau (25–40 giây giữa các đợt).
- **Thành chủ làm được**: đi gom tài nguyên và nhặt chữ (kể cả chữ địch rơi); xây thêm, nâng cấp, sửa chữa; ghép từ; dùng **Chuông thành** (hồi chiêu 60 giây): mọi công trình hồi 15% máu và mọi khí cụ bắn nhanh gấp đôi trong 5 giây; ra lệnh **Tập trung bắn** (chạm vào một tên địch, mọi khí cụ trong tầm ưu tiên bắn tên đó).
- **Cái giá khi rời thành**: mất Hiệu lệnh (mục 5.3); công trình ở xa cần sửa thì phải đi tới tận nơi.
- **Thắng**: hết đợt cuối mà lõi còn máu. **Thua**: lõi hết máu. Thua thì hiện gợi ý ("Xe Húc đã phá tường phía Bắc, thử xây Tháp lửa"), rồi chơi lại màn.

## 8. Cân bằng kinh tế

### 8.1 Nguồn
- Nguồn tái tạo: cây mọc lại (60 giây), mỏ hồi (90 giây), nước, cá, cát vô hạn (chờ 20 giây mỗi điểm), núi lửa phun ra điểm mới (120 giây), công trình sản xuất 1 đơn vị / 6 giây.
- Tốc độ khai thác giới hạn bởi thời gian anh hùng đi lại và số công trình sản xuất (tối đa 3 công trình mỗi loại ở cấp Trại, 5 ở cấp Đồn, 8 ở cấp Lâu đài).

### 8.2 Phép tính sơ bộ, màn 5 (60×60, mục tiêu: lên Lâu đài)
| Hạng mục | Cần (thô) | Có trên map lúc bắt đầu | Sinh thêm trong 5 phút dựng thành + 5 phút công thành |
|---|---|---|---|
| Lâu đài (từ Đồn) | Đất sét 40, Đá 64, Gỗ 24, Sắt 2, Than 2, Cát 4 | 30 điểm sét × 2 = 60; 40 điểm đá × 3 = 120; 80 cây × 3 = 240 | 3 Hố sét × 100 = 300 sét; 3 Mỏ đá × 100 = 300 đá |
| Đồn (FORT) | Đá 60, Gỗ 20 | (như trên) | |
| 4 Tháp canh, 2 Máy bắn đá, 2 Tháp lửa | Gỗ 88, Đá 32, Đất sét 16, Than 4 | | 3 Trại tiều phu × 100 = 300 gỗ |
| **Tổng cần** | Gỗ ≈ 132 · Đá ≈ 156 · Đất sét ≈ 56 · Than ≈ 6 | **có sẵn ≫ cần** | |

- Kết luận: tài nguyên có sẵn trên map đã đủ cho mục tiêu của màn, thêm phần tái tạo nên không bao giờ cạn. Thứ giới hạn là **thời gian** và **chữ**, đúng chủ đích (vừa học từ vừa sắp xếp ưu tiên).
- Kiểm tra trong code: hàm `kiemTraKinhTe(man)` cộng tổng tài nguyên có trên map cộng tổng sinh thêm trong 10 phút, so với giá của mục tiêu màn; chạy trong bộ kiểm thử, phải ≥ 2×.

## 9. Trình bày, âm thanh, điều khiển
- **Phong cách**: sa bàn đồ chơi nhìn chéo, khối địa hình xếp tầng có cạnh bên đậm màu (2,5D), bóng đổ mềm, màu tươi; công trình vẽ bằng hình khối, cấp càng cao càng nhiều chi tiết. Chữ cái trên map là khối chữ nổi phát sáng, nhún nhảy.
- **Âm thanh**: nhạc nền dựng thành (vui, nhẹ), nhạc công thành (nhịp trống); tiếng nhặt chữ, ghép từ, xây xong, tháp bắn, nổ, thắng, thua; máy đọc to từng chữ khi nhặt và đọc cả từ khi ghép xong (TTS).
- **Điều khiển**: chạm hoặc nhấp vào ô thì anh hùng đi tới (tự tìm đường); kéo để cuộn bản đồ, chụm hai ngón hoặc lăn chuột để phóng to, thu nhỏ; máy tính dùng thêm WASD hoặc phím mũi tên. Chạm vào tài nguyên hoặc chữ thì anh hùng đi tới và nhặt.
- **Giao diện**: tiếng Việt; từ tiếng Anh in hoa, to, rõ. Thanh trên: đồng hồ hoặc đợt, ĐPT, ĐTC, MPT/Ngưỡng. Bên trái: túi chữ. Bên phải: nút Sổ từ, Xây, Chế tạo, Kho. Dưới cùng: bản đồ nhỏ.
- Màn ngang. Lưu tiến độ bằng localStorage; giữa màn có thể thoát, lần sau chơi tiếp.

## 10. Câu hỏi cần chốt (đã tự chọn phương án, ghi trong QUYET-DINH.md)
1. Phong cách "dạng như logo": chưa có ảnh → tự chọn phong cách sa bàn đồ chơi.
2. Người chơi: trẻ 7–11 học tiếng Anh (theo các game khác của dự án).
3. "Trong khi 2 bên công thành": hiểu là "trong lúc hai bên giao chiến".
4. Anh hùng không bị đánh (giảm áp lực cho trẻ); nếu muốn khó hơn, thêm chế độ "Thử thách" cho anh hùng có máu.
5. Từ nguyên tố phải tìm lại mỗi màn, bản vẽ thì giữ mãi.
6. Trận đánh mô phỏng từng đơn vị; ĐPT/ĐTC là chỉ số hướng dẫn và điều kiện bật công thành.
