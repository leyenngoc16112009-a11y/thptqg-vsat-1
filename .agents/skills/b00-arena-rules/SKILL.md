---
name: "b00-arena-rules"
description: >
  Design constitution and logic-protection rules for THPTQG × VSAT B00 Arena.
  Overrides the legacy Clinical aesthetic with the Playful Neo-Brutalist Study Notebook system.
---

# THPTQG × VSAT B00 Arena — Quy Tắc Thiết Kế & Bảo Vệ Logic

## 1. Phong Cách Thiết Kế Chính Thức: Playful Neo-Brutalist Study Notebook
*(Ghi đè hoàn toàn phong cách Clinical cũ)*

### A. Bảng Màu Riêng Biệt của B00 Arena
- **Light Mode (Mặc định — Warm Ivory Paper):**
  - Nền trang: `#FCF9F2` | Nền thẻ: `#FFFFFF` | Nền phụ: `#F3EEE2`
  - Màu mực (viền, chữ chính, đường kẻ): `#1B2430`
  - Primary CTA: **Xanh lá rừng `#2F6F4E`** (hover `#24583D`, chữ trắng, tách biệt rõ với `#427092` của IMAT Arena)
  - Highlight bút dạ quang: **Vàng bơ `#FDE46B`** (chỉ quét nửa dưới từ khóa tiêu đề `.mark-yellow`, badge bước `1`, và nhãn tab đang chọn)
- **Màu bóng đổ Sticker & Nhãn phụ theo 3 môn B00 (Zero Blur):**
  - `Toán học`: bóng `#BDDDFB` · nhãn chữ `#335C81`
  - `Hóa học`: bóng `#FFD5B8` · nhãn chữ `#8A4B2A`
  - `Sinh học`: bóng `#B8F0A8` · nhãn chữ `#3F6A44`
- **Dark Mode (Night Notebook — dịu mắt, không neon):**
  - Nền trang: `#171B22` | Nền thẻ: `#212731` | Mực viền: `#0E1116` (đường phụ `#3E4A5E`) | Chữ chính: `#F1EFE9` | Highlight vàng trầm `#E5C54A` (chữ tối `#171B22`).

### B. Hình Học, Viền, Bóng Đổ & Hiệu Ứng Nhấn
- Thẻ chính (`.nb-card`): `border: 2.5px solid #1B2430; border-radius: 22px; box-shadow: 6px 6px 0 0 var(--card-shadow);` (tuyệt đối không dùng blur shadow hay gradient tím/neon).
- Thẻ phụ / Split-Pane iPad (`.nb-card-sm`): `border: 2px solid #1B2430; border-radius: 18px; box-shadow: 3px 3px 0 0 var(--card-shadow);`.
- Nút bấm & Badge (`.nb-btn`, `.nb-badge`): `border: 2.5px solid #1B2430; border-radius: 14px;` có hiệu ứng nhấn lún vật lý `transform: translate(2px, 2px)` khi `:active`.
- **Vùng đọc dài (`.nb-reading-zone`):** Note 5 tầng, hồ sơ Phá Án B00, Thư viện Drive đọc PDF, lời giải chi tiết và Bảng công thức giữ nền giấy sạch, viền nhẹ và `max-width: 740px` để đọc lâu không mỏi mắt.
- **Hộp Bẫy đề thi (`.nb-trap-box`):** Viền đứt nét đỏ thẫm `2px dashed #E11D48` kèm biểu tượng duy nhất `⚠️ Bẫy đề thi:`.

### C. Typography Chuẩn Tiếng Việt
- Tiêu đề & Nút bấm: `'Be Vietnam Pro'` (weight `700–800`, `letter-spacing: -0.02em`).
- Nội dung đọc & Đề bài: `'Be Vietnam Pro'` (`15.5px`, `line-height: 1.65`).
- Eyebrow chuyên mục (`.nb-eyebrow`): `11.5px–12px`, `letter-spacing: 0.08em`, `font-weight: 700`, in hoa.
- Công thức Toán–Hóa–Sinh & con số: `'JetBrains Mono'` kết hợp KaTeX.

### D. Điều Hướng & Mascot
- **Header:** Nền `#FCF9F2`, kẻ ngang `2px solid #1B2430`. Trái: **`B00`** + mascot SVG xanh lá rừng `#2F6F4E` 2 mắt trắng. Phải: Sticker Focus Timer (`45:00`) + 2 nút vuông bo góc viền mực **`📐 Tra công thức`** và **`⚙️ Cài đặt`**.
- **Bottom Tab Bar (5 tab, viền trên `2px solid #1B2430`):** `Hôm nay` · `Học` · `Đấu trường` · `Phá án` · `Tiến độ`, icon nét mực dày tô màu pastel, tab đang chọn quét highlight vàng `#FDE46B` sau nhãn.

## 2. Quy Tắc Bảo Vệ Logic (Bắt Buộc)
- Giữ nguyên bộ xử lý Gemini API (xoay vòng nhiều key, `b00_ai_cache_v1`), khóa cấu hình bền vững `b00_persistent_config_v1`, đồng bộ `B00_AppSync`, `Error_Log`, `listDriveFiles`, `getCalendarEvents`, Event Delegation ở Khởi động não và KaTeX renderer.
- Tuyệt đối không gọi `localStorage.clear()` và không hardcode đường dẫn `github.io`.
- Lịch Google Calendar chỉ hiển thị Upcoming Events thực từ `getCalendarEvents`, không tự sinh lịch học ảo.
- Nút `📐 Tra công thức` mở Slide-over Drawer không làm rời trang, không dừng đồng hồ hay mất đáp án đang chọn (tự khóa khi làm bài ở Chế độ Thi thử và tự mở lại ngay sau khi nộp).
