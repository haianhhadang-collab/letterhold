# Letterhold – Thành Chữ

Game 2,5D (nhìn chéo isometric) cho trẻ 7–11 tuổi học từ tiếng Anh. Bé đi khắp bản đồ gom chữ cái, ghép thành từ để mở khóa nguyên liệu, bản vẽ và công trình (FIRE → lửa cho lò nung, CASTLE → bản vẽ lâu đài…), xây thành, rồi giữ thành trước các đợt công thành khó dần. Tên, nhân vật, hình vẽ, nhạc đều tự làm; hình vẽ bằng code, nhạc và hiệu ứng tổng hợp bằng Web Audio, giọng đọc làm sẵn bằng giọng SAPI có trên Windows.

## Chơi ngay
- Bản web: https://haianhhadang-collab.github.io/letterhold/
- Tải APK: https://github.com/haianhhadang-collab/letterhold/releases/latest
- Mỗi lần đẩy lên `main`, GitHub Actions tự build APK (tab Actions → Artifacts) và cập nhật bản web.

- Thiết kế: `GDD.md` (v0.2). Số liệu chuẩn: `www/js/data.js`. Hợp đồng giữa các module: `CONTRACT.md`. Quyết định và giả định: `QUYET-DINH.md`.

## Hướng dẫn trong màn 1 (bản 1.1)
Màn 1 có khung hướng dẫn 9 bước ở đáy màn: nhặt chữ W O O D → ghép ở Sổ từ → chặt cây → nhặt và ghép STONE → đập đá → nhặt và ghép TOWER → xây 3 tháp canh quanh thành → bấm Sẵn sàng → về thành, Hô xung phong và sửa thành khi công thành. Mỗi bước có mũi tên hồng tím (vòng sáng dưới chân đích, vệt chấm nối từ nhân vật tới đích, từ bản 1.3) chỉ chỗ cần đi (mũi tên ở mép màn khi chỗ đó ngoài màn hình) và nút cần bấm nhấp nháy; bước tự chuyển khi bé làm xong. Nút ✕ tắt hướng dẫn, bật lại trong bảng Tạm dừng. Mã: `computeGuide()` trong `www/js/world.js`, khung `#guide` trong `ui.js`, mũi tên trong `render.js`.

## Tạm dừng, lưu, thoát, âm thanh (bản 1.2)
- **Tạm dừng:** nút ⏸ trên thanh trên (phím P, Esc, nút Back trên Android). Bảng Tạm dừng: Tiếp tục, 💾 Lưu game (báo giờ lưu), 🔊/🔇 Âm thanh, Chơi lại, Tùy chọn, 🚪 Lưu và thoát ra màn chính. Tạm dừng thì thế giới đứng yên và nhạc dừng.
- **Lưu:** ngoài nút Lưu, game tự lưu khi ghép từ, hết đợt, nâng cấp, thoát ra màn chính, ẩn app. Màn chính hiện "▶ Chơi tiếp · tên màn" kèm giờ lưu.
- **Âm thanh:** nút 🔊/🔇 trên thanh trên và ở màn chính (phím M) tắt hết nhạc, hiệu ứng, giọng đọc; nhớ qua các lần mở. Tùy chọn vẫn có thanh âm lượng nhạc, hiệu ứng và công tắc giọng đọc.
- **Thoát game:** bản Android có nút 🚪 Thoát game ở màn chính (cầu nối `AndroidApp.exit()` trong `MainActivity`); bản web không có nút này.

## Bảng từ vựng và mũi tên hồng (bản 1.3)
- **Bảng từ vựng** nổi bên phải bản đồ (mở, thu gọn bằng thanh tiêu đề; nhớ qua các lần mở). Mỗi từ có hình, các ô chữ (ô đã có tô màu, ô còn thiếu để trống), nghĩa tiếng Việt, từ đó dùng để làm gì (trường `use` trong `LH.WORDS`), chữ ở vùng nào. Từ đủ chữ viền xanh nhấp nháy, chạm là mở trò ghép; chạm từ còn thiếu thì đọc to và ghim từ đó; từ đã học gom một dòng cuối bảng. Bảng ẩn khi báo địch tới để nhường chỗ cho bảng Tình báo.
- **Mũi tên hướng dẫn** đổi sang hồng tím viền trắng, to hơn, có vòng sáng dưới chân đích và vệt chấm chạy từ nhân vật tới đích. Khi bảng từ vựng mở, camera đặt nhân vật giữa phần bản đồ còn thấy và mũi tên mép không nằm dưới bảng (`LH.render.insetR`).

## Tập xây thành (bản 1.4)
Phần hướng dẫn riêng, nút **🎓 Tập xây thành** ở đầu màn chính (nhấp nháy khi bé chưa tập, có dấu ✓ khi đã tập xong). Không có quân địch, không tính giờ; khung hướng dẫn và mũi tên hồng dẫn 17 bước cho tới khi lõi thành lên Lâu đài:
1. Nhặt chữ, ghép **WOOD** → 2. chặt cây → 3. làm ván ở Bàn thợ cả → 4. ghép **STONE** → 5. đập đá → 6. ghép **FORT** → 7. chạm vào thành, bấm ⚡ Nâng nhanh: Trại lên Đồn → 8. ghép **CLAY** → 9. đào đất sét → 10. ghép **FIRE** → 11. ghép **OVEN** → 12. xây Lò nung → 13. nung gạch → 14–16. ghép **WALL**, **GATE**, **CASTLE** → 17. Nâng nhanh: Đồn lên Lâu đài.
- Bước lấy tài nguyên tính đúng số còn thiếu cho việc kế tiếp, mũi tên chỉ cây, tảng đá, bãi đất sét gần nhất. Làng tặng sẵn 2 thép và 2 thủy tinh nên không cần IRON, COAL, FORGE, SAND.
- **⚡ Nâng nhanh** (bảng lõi thành, dùng được cả ở Chiến dịch): thợ tự chế ván, khối đá, gạch, tường, cổng, mái vòm, tháp góc còn thiếu từ tài nguyên thô rồi tự nâng lõi (`world.quickCore()`). Trong phần tập, thợ chế nhanh gấp 4.
- Từ học trong phần tập không ghi vào hồ sơ, vào Chiến dịch bé vẫn học các từ đó như cũ. Có lưu, nạp (nút Chơi tiếp) như các màn khác. Xong thì có màn "Xây xong Lâu đài!" với nút Vào Chiến dịch, Tập lại.
- Mai Ca (app robot) khen mỗi khi bé sang bước mới (bước 2–17).
- Mã: `LH.TUTORIAL` trong `data.js`; `computeTutorial()`, `quickCore()`, chế độ `mode: "tutorial"` trong `world.js`; bot kiểm tra `node tools/test-tutorial.js` (chỉ làm theo khung hướng dẫn, phải tới Lâu đài).

## Sửa theo lượt chơi thử vai bé 10 tuổi (bản 1.5)
Chi tiết lượt chơi thử ở `CHOI-THU-2026-11-28.md`.
- **Nút Sẵn sàng:** màn 1 giấu nút này cho tới khi xây đủ 3 tháp canh theo hướng dẫn. Các màn khác bấm Sẵn sàng khi còn trên 1 phút thì có bảng hỏi lại ("Em còn 4:59 để xây thành… Xây tiếp / Gọi địch"), báo luôn nếu thành chưa có tháp. Thua vì gọi địch sớm thì màn thua nói rõ lý do.
- **Đặt công trình:** bấm Xây là màn hình tự về thành và vẽ sẵn vòng nét đứt lãnh thổ, dù nhân vật đang ở xa; câu báo lỗi đổi thành "Xa thành quá! Chọn ô trong vòng nét đứt". Đặt xong camera lại đi theo nhân vật.
- **Giữ chữ cho từ đang cần:** khi có hướng dẫn, từ nào ghép vào sẽ lấy mất chữ của từ đang ghim thì bảng Từ vựng ghi "⏳ Để sau: ghép STONE trước", Sổ từ hiện nút "Để sau"; chạm vào chỉ báo "Khoan đã! Chữ N đang để ghép STONE".
- **Camera nhìn trước** về phía đích hướng dẫn và tránh phần bị che ở trên (thanh chữ ghim) và dưới (khung hướng dẫn) (`LH.render.insetT`, `insetB`). Bot đo: đích ở gần mà bị che giảm từ 20% xuống 4% thời gian.
- **Bước hướng dẫn không còn lùi** ở màn 1: tháp đang chờ thợ chế nguyên liệu được tính, có câu "Thợ đang làm nguyên liệu cho 2 tháp canh, chờ chút nhé!".
- **Xây nhanh liền nhiều lần:** không cho đặt chồng lên ô đang chờ xây ("Thợ đang chuẩn bị xây ở đây"); mỗi công trình chờ giữ riêng phần nguyên liệu của nó; thợ hết việc mà vẫn thiếu thì tự chế bù, không được thì hủy kèm lời báo (trước đây có thể kẹt mãi).
- **Thông báo** khi đang mở bảng thì hiện sát mép trên, không đè nội dung bảng.
- **Hướng dẫn trong bảng:** bảng Chế, Xây, lõi thành, Sổ từ có dòng 👉 nói việc cần làm và nút cần bấm nhấp nháy (×1 ở Ván, Xây ở Lò nung, ⚡ Nâng nhanh…). Câu ở khung hướng dẫn ngắn lại.
- **Biểu tượng Gạch** đổi thành 🔶 (cam như gạch nung) cho khác Khối đá ⬜.
- **Bảng Chế:** hàng "⏳ Thợ đang làm" có thanh tiến độ nằm ở đầu bảng; bấm ×1 có lời báo "Thợ bắt đầu làm 1 Ván".
- **Ghép chữ:** chạm nhanh lúc chữ còn đang bay không bị mất lần chạm nữa.
- **Tập xây thành:** bước chặt cây, đập đá, đào sét chỉ tính lần khai thác sau khi học từ, nên bé luôn được tập đủ ba việc.
- **Cột tài nguyên:** chạm vào ô tài nguyên thì hiện tên và số lượng (ví dụ "🔷 Thủy tinh: 2").

## Làm tối màn hình, dẫn về căn cứ, quân địch mới (bản 1.6)
- **Lớp làm tối** (Tập xây thành và màn 1, chỉ trong pha xây):
  - Cả màn hình tối đi, chỉ chừa lỗ sáng có viền vàng nhấp nháy ở đích hoặc chỗ cần bấm, kèm một câu ngắn có tay 👆 chỉ vào.
  - Ví dụ câu chỉ dẫn: "Đi nhặt chữ O", "Chạm vào cây để chặt gỗ", "Đủ chữ rồi! Bấm Sổ từ để ghép", "Bấm Ghép", "Chạm chữ W", "Bấm Tiếp tục", "Bấm Về thành để về căn cứ", "Bấm Xây", "Chạm vào ô sáng để đặt Lò nung", "Bấm ✓", "Chạm vào thành", "Bấm ⚡ Nâng nhanh".
  - Lớp tối không chặn chạm. Khi nhân vật đang đi hoặc đang làm, lớp tối tự tắt.
  - Lớp này vẽ bằng canvas (`#spotCv`) chứ không dùng SVG mask, vì mask có lúc không vẽ lại.
- **Ghép từ được dẫn trọn:** Sổ từ → Ghép → từng chữ theo thứ tự → Tiếp tục.
- **Xây và nâng thành:**
  - Đứng xa căn cứ thì có bước "Trước hết về căn cứ: bấm Về thành".
  - Khi đặt công trình, game chỉ sẵn một ô sáng. Tháp, công trình phòng thủ được gợi ý phía cổng địch; lò, xưởng được gợi ý phía sau thành.
  - Bấm đúng nút được dẫn trong bảng Chế hay bảng thành thì bảng tự đóng.
- **Chạm gần đích** (chữ, cây nằm sát thành) thì nhân vật đi tới đích, không mở nhầm bảng thành.
- **Quân địch vẽ lại:**
  - Màu rực (đỏ, cam, tím), không trùng màu cỏ, nước, chữ vàng hay mũi tên hồng.
  - Mặt dữ: mắt đỏ, mày xếch, nhe răng.
  - Viền kiểu nhãn dán (viền tối trong, viền đỏ ngoài), vòng đỏ nhấp nháy dưới chân.
  - Kỵ Sói Xám đổi tên thành Kỵ Sói Tím cho khớp màu.

## Khí cụ bắt buộc, hóa khí cụ đời mới (bản 1.8)
- **Khí cụ là bắt buộc trong phần Tập xây thành** (nay 25 bước, 13 từ). Sau khi lên Đồn, bé phải:
  1. ghép TOWER rồi xây Tháp canh;
  2. ghép CATAPULT rồi xây Máy bắn đá.
  Sau khi lên Lâu đài, bé phải:
  3. ghép RADAR rồi hóa Tháp canh thành **Súng phòng không**;
  4. ghép ROCKET rồi hóa Máy bắn đá thành **Giàn tên lửa**.
  Chỉ khi có đủ Lâu đài, Súng phòng không và Giàn tên lửa mới xong phần tập.
- **Hóa khí cụ** (`LH.EVOLVE`): khí cụ cổ đổi hẳn thành khí cụ hiện đại ngay tại chỗ, giữ nguyên cấp.
  - Tháp canh + từ RADAR + lõi Lâu đài → Súng phòng không. Giá: 2 thép, 3 khối đá.
  - Máy bắn đá + từ ROCKET + lõi Lâu đài → Giàn tên lửa. Giá: 2 thép, 3 gạch.
  - Bảng công trình có ô "Hóa thành…" với nút ✨ Hóa, hoặc ⚡ Hóa nhanh nếu thợ tự chế được phần còn thiếu.
  - Hóa xong, giữa màn hình hiện dải chữ lớn, ví dụ "📡 SÚNG PHÒNG KHÔNG!".
- **Khí cụ mới: Súng phòng không** (từ RADAR, ra-đa):
  - Hai nòng chĩa lên trời, có đĩa ra-đa. Tầm 10 ô, bắn nhanh, ưu tiên lính bay, xuyên một phần giáp.
  - Có thể xây thẳng nếu đã có TOWER và RADAR (4 thép, 4 khối đá).
  - Ở Chiến dịch, RADAR là từ của màn 8 (cùng ROCKET, ROBOT).
- **Bước chạm vào khí cụ:** camera đưa khí cụ ra giữa màn hình, lớp làm tối chừa đúng khí cụ; chạm vào khí cụ hay ô sát bên là mở bảng của nó.
- **Gợi ý chỗ xây** tránh các ô nằm khuất sau thành, vì khi thành lên Lâu đài 7×7 sẽ che mất khí cụ.
- **Sửa lỗi đặt công trình 2×2** (Lò nung, mỏ…): chạm vào bất kỳ ô nào trong ô sáng gợi ý là đặt đúng chỗ. Trước đây chạm giữa ô sáng có khi bị báo "không xây được".
- **Phát hành không ghi đè:**
  - APK mới tên `Letterhold-1.8.apk`; `Letterhold.apk` (bản 1.7) vẫn giữ nguyên.
  - Bản web cũ vẫn chơi được ở `/letterhold/v1.7/`.

## Thành lớn dần, màn nâng thành hoành tráng (bản 1.7)
- **Thành mở rộng diện tích:**
  - Lõi thành to dần theo cấp: Trại 3×3 → Đồn 5×5 → Lâu đài 7×7 (Pháo đài giữ 7×7). Tâm thành không đổi (`CORE_LEVELS[i].size`).
  - Thành lớn có sân trong và vòng tường bao: Đồn là hàng rào gỗ có chòi canh mái đỏ; Lâu đài là tường đá răng cưa, 4 tháp tròn mái xanh, cổng viền vàng, cờ; Pháo đài là tường thép có tháp đèn.
- **Đất của thành:**
  - Vùng 7×7 quanh căn cứ được dọn sẵn khi vào màn: đất phẳng, không cây đá; chữ nằm trong vùng này được dời ra ngoài.
  - Không cho xây công trình khác vào vùng này ("Đất dành cho thành lớn lên"), nên thành nở ra không đè lên gì.
  - Bản lưu cũ có công trình nằm trong vùng này thì được hoàn đủ nguyên liệu.
  - Khi thành nở ra, nhân vật, lính địch và lính phe mình đứng trong chỗ mới được đưa ra ngoài.
- **Màn nâng thành (khoảng 3,6 giây):**
  1. Tia sáng bay vào thành, thành rung và trắng dần, camera kéo về và phóng gần.
  2. Tiếng nổ: lóe trắng cả màn hình, 3 vòng sóng, bụi tung quanh chân tường mới, đá và sao bay.
  3. Thành mới mọc vụt lên rồi nảy nhẹ.
  4. Cột ánh vàng, 6 đợt pháo hoa, vòng lãnh thổ nét đứt nở từ cỡ cũ ra cỡ mới.
  5. Giữa màn hình hiện dải chữ lớn "🏰 LÂU ĐÀI!" có tia sáng xoay và dòng "Thành lớn hơn, có tường vây mới, lãnh thổ rộng ra!".
  - Trong lúc này lớp làm tối và các thông báo nhỏ tạm ẩn. Phần tập chờ màn này xong mới hiện màn "Xây xong Lâu đài!".
- **Chạm vào thành** khi hướng dẫn đang chỉ chỗ khác thì nhân vật đi vòng qua thành tới đích, không mở bảng thành.

## Chạy thử
- `node letterhold/serve.js` → http://localhost:5220 (hoặc chọn `letterhold` trong `.claude/launch.json`).
- Trang thử riêng: `/dev/audio-demo.html` (nhạc, hiệu ứng), `/dev/render-preview.html` (vẽ), `/dev/ui-preview.html` (giao diện).

## Kiểm thử bằng node
- `node letterhold/tools/test-mapgen.js` – sinh 10 map chiến dịch + 16 map Vô tận, kiểm liên thông, cổng, tài nguyên bắt buộc, chữ, kinh tế. `--ascii N` in map màn N.
- `node letterhold/tools/test-siege.js` – các ca công thành.
- `node letterhold/tools/test-tutorial.js` – bot làm đúng theo từng câu hướng dẫn của Tập xây thành, báo thời gian từng bước, phải xây xong Lâu đài.
- `node letterhold/tools/test-play.js 1 10 --slow 0.6` – bot chơi tự động từng màn (đi chậm 60%, có lúc đứng nghỉ giống trẻ em) để kiểm cân bằng.

## Bản Android (APK)
- `letterhold/build-apk.ps1` (PowerShell) → `Letterhold.apk` ở thư mục gốc dự án. Script gắn tạm ổ ảo K:/A:/B:/E: vì đường dẫn có dấu tiếng Việt; cần Android SDK (`ANDROID_HOME`) và JDK 17.
- Vỏ `android/` (gói `vn.edu.letterhold`, Android 8 trở lên): WebView chạy `www/` qua `https://appassets.androidplatform.net/`, luôn màn ngang, không xin quyền nào, chạy offline. Thư mục `www/dev/` không đưa vào APK.
- Giọng đọc: tệp `www/voice/*.mp3` (56 tệp, ~176 KB, tạo bằng `tools/make-voice.ps1`); dự phòng `AndroidTTS` rồi `speechSynthesis`.

## Cấu trúc mã (`www/js/`)
| Tệp | Việc | Người viết |
|---|---|---|
| core.js | không gian tên, hằng số địa hình, bus, rng, noise | Claude |
| data.js | mọi số liệu: từ, tài nguyên, công thức, công trình, địch, 10 màn, Vô tận | Claude (sửa theo phản biện GPT, Gemini) |
| mapgen.js | sinh bản đồ theo cỡ và hình | GPT (codex) |
| world.js | luật chơi: anh hùng, chữ, ghép từ, chế, xây, NPC, pha, điểm, lưu | Claude |
| siege.js | công thành: lính, flow field, khí cụ, đạn, boss | subagent Claude |
| render.js | vẽ isometric, atlas, hiệu ứng, bản đồ nhỏ | subagent Claude |
| audio.js | nhạc nền, hiệu ứng, đọc to | Gemini (agy) |
| ui.js, style.css | màn chính, HUD, các bảng, điều khiển | subagent Claude |
| main.js | khởi động, vòng lặp | Claude |
