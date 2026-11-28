# Sổ quyết định – Letterhold

Ghi mọi quyết định và giả định của tổng đạo diễn (Claude) để người dùng đọc lại, không cần hỏi giữa chừng.

## Giả định (chỗ prompt còn bỏ ngỏ)
| # | Ngày | Nội dung | Lý do |
|---|---|---|---|
| G1 | 27/11/2026 | Người chơi: trẻ 7–11 tuổi học từ tiếng Anh; giao diện tiếng Việt, từ tiếng Anh in hoa, máy đọc to | Mọi game khác trong dự án `game học tập` đều cho trẻ học tiếng Anh |
| G2 | 27/11/2026 | Nền tảng: bản web + APK Android, màn ngang | Giống các game cũ; bản đồ nhìn chéo cần màn rộng |
| G3 | 27/11/2026 | Phong cách "dạng như logo": không có ảnh logo nên tự chọn phong cách sa bàn đồ chơi 2,5D (khối địa hình xếp tầng, màu tươi, bóng mềm), hình vẽ bằng code | Thiếu tư liệu; vẽ bằng code nên APK nhẹ, chạy offline |
| G4 | 27/11/2026 | Tên game: **Letterhold – Thành Chữ**; thư mục `letterhold/`; gói Android `vn.edu.letterhold` | Tên tự đặt, không trùng game có sẵn |
| G5 | 27/11/2026 | "Trong khi 2 bên công thành" = trong lúc hai bên giao chiến | Cách hiểu hợp ngữ cảnh nhất |
| G6 | 27/11/2026 | Sản phẩm cuối: GDD + game web + APK; 10 màn chiến dịch trên đủ 4 cỡ map (50×50, 50×90, 60×60, 90×160) và 4 hình (vuông/chữ nhật, tròn, bình hành, không cố định) + chế độ Vô tận | Mặc định ghi trong prompt tổng đạo diễn |

## Phân công
| Việc | Giao cho | Người soát | Vì sao |
|---|---|---|---|
| GDD | Claude (Opus, tổng đạo diễn) | GPT (codex) soát cân bằng; Gemini (agy) soát khả năng làm và độ vui | Thiết kế hệ thống cần một tay giữ mạch; hai mô hình khác nhìn lỗi mà người viết không thấy |
| Hợp đồng code, `data.js`, `world.js`, `main.js` | Claude (tổng đạo diễn) | subagent Claude + GPT | Lõi luật chơi gắn chặt với GDD |
| `mapgen.js` (sinh bản đồ) | GPT qua codex | Claude | Thuật toán độc lập, kiểm được bằng script node |
| `render.js` (vẽ isometric) | subagent Claude | Claude | Khối lượng lớn, tách riêng được |
| `siege.js` (công thành) | subagent Claude | GPT | Khối lượng lớn, tách riêng được |
| `ui.js` (giao diện, điều khiển) | subagent Claude | Claude | Khối lượng lớn, tách riêng được |
| `audio.js` (nhạc, hiệu ứng tiếng) | Gemini qua agy | Claude | Việc độc lập, nhỏ, hợp để thử nguồn lực thứ ba |

## Quyết định thiết kế
- D1 (27/11, sửa ở v0.2): Mọi từ đã ghép (nguyên tố lẫn bản vẽ) giữ mãi; mỗi màn có 2 Thẻ ôn tập để ghép lại từ cũ lấy thưởng. (Bản v0.1 bắt tìm lại từ nguyên tố mỗi màn; GPT và Gemini chỉ ra màn sau sẽ quá nặng, nên đổi.)
- D2 (27/11): Trận đánh mô phỏng từng đơn vị; ĐPT/ĐTC dùng làm chỉ số hướng dẫn, điều kiện bật công thành, tính sao.
- D3 (27/11): Anh hùng không bị đánh (giảm áp lực cho trẻ); bị địch vây thì đi chậm.
- D4 (27/11): Ghép từ là một trò chơi nhỏ (chạm chữ theo đúng thứ tự); chạm sai không bị phạt.
- D5 (27/11): Cân bằng theo bot chơi tự động (`tools/test-play.js`, anh hùng đi 60% tốc độ, có lúc đứng nghỉ): lõi Trại 700 máu (đề xuất của subagent siege); màn 5–10 có tài nguyên khởi đầu lớn hơn; đợt đầu màn 6, màn 8 nhẹ đi; sức mạnh địch tăng đều 273 → 424 → 896 → 1154 → 1664 → 1860 → 2146 → 2440 → 3264 → 5760. Bot thắng 9–10/10 màn mỗi lượt chạy.
- D6 (27/11): Chống giằng co: lính đánh xa đứng ngoài tầm mọi tháp quá 25 giây mà không bị trúng đòn thì tiến sát vào tầm 3 (lỗi bot tìm ra: Máy Ném Đá Địch tầm 8 ném mãi, người chơi sửa mãi, đợt không bao giờ hết).
- D7 (27/11): Nút "Sẵn sàng!" thưởng tối đa 3 chữ (trước đây 10 chữ ở đầu màn, bé bấm ngay là đủ chữ mà không cần đi tìm).
- D8 (27/11): Thay emoji mới (🪵 🪨 🪤 🧱 🟫 🟧 🟡) bằng emoji cũ có sẵn trên Android 8 và Windows (🌲 ⛰ ⚠ 🏛 🏺 📦 ⚗ 🔲 ☄).
- D9 (27/11): Giọng đọc làm sẵn 56 tệp MP3 bằng giọng Microsoft Zira (SAPI) + ffmpeg; TTS của máy chỉ là dự phòng.
- D11 (28/11): Màu mũi tên hướng dẫn là hồng tím #ff2bd6 viền trắng: bản đồ đã có xanh lá (cỏ), xanh dương (nước), xám (đá), vàng (chữ), đỏ (địch, cổng), nâu (công trình), nên hồng tím là màu duy nhất không trùng. Bảng từ vựng dùng emoji làm hình (đã có sẵn, chạy offline, không tăng cỡ APK).
- D16 (28/11, bản 1.8):
  - (a) Khí cụ hiện đại có được bằng cách **hóa** khí cụ cổ ngay tại chỗ, không xây mới. Lý do: bé thấy rõ tháp canh "lớn lên" thành súng phòng không, đúng ý "khí cụ nâng cấp lên đời máy hiện đại". Giữ nguyên cấp đã nâng để không phí công.
  - (b) Súng phòng không mở bằng từ RADAR (ra-đa): một danh từ quen với trẻ, gợi đúng chức năng. Chọn RADAR thay vì từ chỉ súng.
  - (c) Hóa khí cụ cần lõi Lâu đài, để mạch Trại → Đồn → Lâu đài vẫn là xương sống. Giá hóa dùng thép (phần tập tặng thêm 4 thép, cả thảy 6) cùng khối đá hoặc gạch bé làm được.
  - (d) Phần tập tăng tài nguyên khởi đầu (gỗ 64, đá 130, sét 36) để 4 khí cụ thêm vào không bắt bé chặt cây quá lâu.
  - (e) Không ghi đè bản cũ: APK đặt tên theo số bản; bản web cũ để ở /v1.7/ và lưu game bằng khóa riêng.
- D15 (28/11, bản 1.7):
  - (a) Kích thước thành dùng số lẻ 3 → 5 → 7 để tâm thành không đổi (`base + 1.5`): mũi tên, camera, công thành vẫn nhắm đúng chỗ.
  - (b) Dành sẵn vùng 7×7 cho thành ngay từ đầu, không cho xây vào. Cách này chắc hơn việc dời hay phá công trình của bé lúc thành nở ra. Bản đồ vốn đã để đất quanh căn cứ (bán kính 6) xây được.
  - (c) Pháo đài giữ 7×7 để thành không quá to so với màn hình điện thoại.
  - (d) Màn nâng thành chỉ dùng hạt, vòng và dải chữ tự vẽ, không thêm tệp ảnh hay âm thanh, nên APK gần như không to thêm.
- D14 (28/11, bản 1.6):
  - (a) Lớp làm tối chỉ bật ở Tập xây thành và màn 1, trong pha xây. Lớp này không chặn chạm, để bé không bao giờ bị kẹt vì lỡ chạm chỗ khác, và tự tắt khi nhân vật đang đi, để bé thấy đường.
  - (b) Chọn canvas thay SVG mask: mask không vẽ lại sau khi ẩn rồi hiện lại (thấy trên Chrome), mà WebView Android cũng là Chrome.
  - (c) Ô gợi ý đặt công trình: công trình bắn địch đặt phía cổng, cách thành khoảng 2–3 ô. Lượt thử đầu gợi ý đặt phía sau thành thì thua màn 1 dù đã có 3 tháp.
  - (d) Quân địch có chung "dấu hiệu phe địch": viền đỏ ngoài, vòng đỏ dưới chân, mắt đỏ. Màu thân rực nhưng tránh xanh lá, xanh dương, vàng chữ và hồng tím #ff2bd6 của mũi tên hướng dẫn. Tất cả là hình tự vẽ, không lấy từ game nào.
- D13 (28/11, bản 1.5, sau lượt chơi thử vai bé 10 tuổi): (a) Màn 1 giấu nút Sẵn sàng tới khi đủ 3 tháp; các màn khác hỏi lại nếu còn trên 1 phút, không giấu, vì bé lớn hơn vẫn cần gọi địch sớm để lấy thưởng. (b) Khi có hướng dẫn, chặn ghép từ lấy mất chữ của từ đang ghim thay vì để bé ghép rồi phải đi tìm lại; không có hướng dẫn thì để bé tự chọn. (c) Gạch dùng 🔶 thay 🔲: theo D8 không dùng 🧱 (Android 8 không có), 🔶 là emoji cũ, màu cam gần màu gạch nung và khác hẳn Khối đá ⬜. (d) Camera nhìn trước tối đa khoảng 1/3 phần màn còn thấy về phía đích, đủ để thấy đích mà nhân vật vẫn nằm trong màn.
- D12 (28/11): Phần "Tập xây thành" dạy 9 từ theo mạch xây (WOOD, STONE, FORT, CLAY, FIRE, OVEN, WALL, GATE, CASTLE), tặng sẵn 2 thép và 2 thủy tinh để bỏ 4 từ phụ (IRON, COAL, FORGE, SAND): đủ chuỗi gạch → tường → cổng → lâu đài mà bé không phải chơi quá lâu (bot đi 60% tốc độ xong trong 4 phút). Không có địch, không tính giờ. Từ học khi tập không ghi vào hồ sơ để Chiến dịch không bị dễ đi. Thêm "Nâng nhanh" cho lõi vì Lâu đài cần tới 52 khối đá, 22 ván, 20 gạch: bấm chế từng món thì quá dài với trẻ.
- D10 (27/11): Repo công khai `haianhhadang-collab/letterhold`, Pages bằng GitHub Actions (bỏ thư mục `www/dev`), bản phát hành v1.0 kèm APK build trên máy (ký khóa debug).
