# PrepHire AI — Design System Specification (`DESIGN.md`)

Tài liệu quy chuẩn giao diện duy nhất (Single Source of Truth) cho toàn bộ frontend `prep-hire-fe`. Mọi màn hình mới hoặc cập nhật đều tuân theo đúng bảng màu, bo góc, chiều cao và thành phần dưới đây để đảm bảo trải nghiệm đồng nhất giữa 3 cổng **Ứng viên**, **Nhà tuyển dụng** và **Quản trị viên**.

---

## 1. Bảng màu (Monochrome Zinc + Emerald Accent)

| Token / Vai trò | Giá trị / Tailwind Class | Cách sử dụng |
|---|---|---|
| Canvas nền trang | `#f8f9fa` / `bg-[#f8f9fa]` | Nền tổng thể của ứng dụng |
| Bề mặt thẻ / Card | `#ffffff` / `bg-white` | Card, Dialog, Drawer, Header |
| Chữ chính (Ink) | `#09090b` / `text-zinc-950` | Tiêu đề, số liệu KPI, nội dung chính |
| Chữ phụ | `#52525b` / `text-zinc-600` | Mô tả, phụ đề |
| Chữ mờ (Muted) | `#71717a` / `text-zinc-500` | Nhãn cột, timestamp, ghi chú |
| Viền chuẩn | `#e4e4e7` / `border-zinc-200` | Viền card, bảng, input, divider |
| Nút chính (Primary) | `#18181b` / `bg-zinc-900` | CTA chính, tab đang chọn |
| Màu thương hiệu / Đạt | `#059669` / `emerald-600` | Điểm nhấn thương hiệu, điểm tốt (`≥ 80`), hoàn thành |
| Cảnh báo / Khá | `#f59e0b` / `amber-500`–`600` | Mức khá (`50–79`), chờ xử lý, lưu ý tập trung |
| Nguy hiểm / Chưa đạt | `#dc2626` / `red-600` | Xóa dữ liệu, lỗi, điểm thấp (`< 50`), vi phạm nghiêm trọng |

**Quy tắc cấm:** Không dùng `rose-*`, `indigo-*`, `slate-*`, `sky-*` cho giao diện chung (chỉ dùng `zinc`, `emerald`, `amber`, `red`).

---

## 2. Bo góc 3 bậc (3-Tier Radii)

- `rounded-2xl` (`16px`): Card, Dialog, Drawer, khung Video phòng phỏng vấn.
- `rounded-xl` (`12px`): Input, Select, Textarea, nút hành động, hộp thông báo bên trong Card.
- `rounded-full`: Badge, Pill trạng thái, Filter chips, Avatar.

---

## 3. Chiều cao chuẩn của Control

- `h-10` (`40px`): Input, Select, Button chính trong form và `PageHeader`.
- `h-9` (`36px`): Thanh lọc / công cụ (`FilterToolbar`, `SearchInput`).
- `h-8` (`32px`): Nút thao tác phụ trong dòng bảng hoặc card nhỏ.

---

## 4. Typography & Bố cục

- **Font duy nhất:** `Be Vietnam Pro`.
- **Số liệu:** luôn gắn `tabular-nums` cho điểm số, tỷ lệ %, bộ đếm thời gian, số lượng phiên.
- **Nhịp trang:** mọi màn hình có `PageHeader` ở trên cùng, khoảng cách giữa các hàng `space-y-5` / `space-y-6`, padding trong card `p-5` hoặc `p-6`.
- **Nhãn tiếng Việt:** luôn đi qua `@/utils/uiLabels` (không hiển thị raw enum, database key, `HTTP 500`, `window.confirm`, hay `console.log` trong production).

---

## 5. Quy tắc dùng Component

- Luôn ưu tiên **shadcn/ui** trong `@/components/ui/` (`Button`, `Input`, `Textarea`, `Select`, `Table`, `Card`, `Badge`, `Dialog`, `Tabs`, `Progress`, `Alert`).
- Luôn ưu tiên thành phần dùng chung trong `@/components/shared/`:
  - `ConfirmDialog` cho mọi xác nhận phá hủy / rời trang (tuyệt đối không dùng `window.confirm` / `window.alert`).
  - `StatusBadge` và `ScoreBadge` cho mọi trạng thái và điểm số (`≥ 80` xanh lá, `50–79` vàng cam, `< 50` đỏ).
  - `SectionHeader`, `FilterToolbar`, `SearchInput`, `JobCard`, `JobDetailDrawer`.
- Ngưỡng điểm **thống nhất 100%** trên toàn app thông qua `getScoreMeta(score)`.

