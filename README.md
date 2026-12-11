# Vịnh Travel — web bán hàng + NESTAR ERP (bản demo)

Dựng theo tài liệu "NESTAR ERP — Bản thiết kế phần mềm" của Công ty TNHH NESTAR Việt Nam.

```
index.html               ← web bán hàng công khai (phòng, villa, vé du thuyền, combo, cẩm nang, form đặt)
bai-viet.html            ← trang chi tiết bài viết (bai-viet.html?p=duong-dan)
content/site.json        ← TOÀN BỘ nội dung web (sửa qua trang quản trị)
images/                  ← ảnh tải lên từ trang quản trị
assets/site.css, site.js ← giao diện + hiệu ứng dùng chung
admin/                   ← trang quản trị: vinhtravel.vn/admin
config.js                ← nơi dán địa chỉ nhận đơn (Google Apps Script hoặc Formspree)
google-apps-script.gs    ← mã dán vào Google Sheet để nhận đơn
erp/index.html           ← NESTAR ERP bản demo (vào tại /erp/)
erp/app.js, erp/style.css← giao diện ERP
erp/core.js              ← dữ liệu mẫu + công thức tính (dùng chung cho web và ERP)
```

## NESTAR ERP chạy thật — erp.vinhtravel.vn (VPS Vietnix)

`server/` là máy chủ API (Node.js + PostgreSQL): đăng nhập từng người, phân quyền theo vai trò **và phạm vi dữ liệu** (chủ nhà chỉ thấy căn của mình, CTV chỉ thấy quỹ phòng/giá CTV/booking của mình), lưu từng bản ghi, chống bán trùng phòng phía máy chủ, báo xung đột khi hai người sửa cùng lúc, nhật ký trước/sau, nhận đơn từ website, sao lưu CSDL mỗi đêm.

**Cài đặt lần đầu** (Ubuntu 24.04, đăng nhập root):
```
bash <(curl -fsSL https://vinhtravel.vn/server/setup.sh)
```
DNS: thêm bản ghi `A  erp  →  IP của VPS`. Nếu lúc cài DNS chưa nhận, sau đó chạy lại phần HTTPS:
```
bash <(curl -fsSL https://vinhtravel.vn/server/setup.sh) ssl
```
**Cập nhật** khi có bản mới trên GitHub: `nestar-update`. **Xem lỗi**: `journalctl -u nestar-erp -n 100`. **Sao lưu**: `/var/backups/nestar/` (giữ 14 ngày).

**Nhận đơn website vào ERP**: vào vinhtravel.vn/admin → Cấu hình → Địa chỉ nhận đơn: `https://erp.vinhtravel.vn/api/web-order`.

Cùng một giao diện `erp/`: mở ở vinhtravel.vn/erp là bản demo (dữ liệu trên trình duyệt); mở ở erp.vinhtravel.vn là hệ thống thật.

## Trang quản trị — vinhtravel.vn/admin

Sửa chữ trang chủ, ảnh banner, căn hộ/villa (giá thường, cuối tuần, cao điểm), vé tàu, combo, bài viết (trình soạn có ảnh, link, YouTube), liên hệ, mùa cao điểm, địa chỉ nhận đơn. Bấm **Lưu thay đổi** → website cập nhật sau khoảng 1 phút. Mọi lần lưu đều có lịch sử trên GitHub, có thể khôi phục.

**Đăng nhập** bằng mã truy cập GitHub (tạo một lần cho mỗi người/máy):
1. Đăng nhập GitHub, mở https://github.com/settings/personal-access-tokens/new
2. Đặt tên, chọn thời hạn. Repository access: **Only select repositories** → `dat-tour`.
3. Repository permissions → **Contents: Read and write**. Bấm **Generate token**, sao chép mã.
4. Vào vinhtravel.vn/admin, dán mã, Đăng nhập.

Không chia sẻ mã. Khi mất máy hoặc nghỉ việc: xoá mã tại github.com/settings/personal-access-tokens.

## NESTAR ERP bản demo có gì

Chạy hoàn toàn trên trình duyệt, dữ liệu mẫu lấy theo tài liệu (số liệu minh họa). Đổi **Vai trò** ở góc trên để xem đúng góc nhìn: Giám đốc, Kế toán, Quản lý vận hành, Sale, Chủ nhà, CTV.

| Nhóm | Màn hình |
|---|---|
| Kinh doanh | Dashboard giám đốc, lịch phòng, booking (phòng + vé + phụ thu, chống bán trùng, giá sàn cần duyệt), bảng giá theo nhóm/mùa/cuối tuần, vé du thuyền theo hợp đồng – đợt – lô |
| Nguồn căn & vốn | Danh mục căn, hợp đồng thuê và **phân bổ giá vốn theo ngày** (28/29/30/31 ngày, năm nhuận, hợp đồng giữa tháng, qua năm), thu hồi vốn |
| Vận hành | Điều phối check-in/out, dọn phòng (nội bộ hoặc đội thuê ngoài), phân bổ lương cuối tháng theo lượt hoặc hệ số, đối soát đội thuê ngoài, kho – cấp phát theo bộ vật tư, giặt là, điện nước |
| Đối tác & tài chính | Cổng chủ nhà, đối soát chủ nhà theo quy trình 7 bước, khách hàng/CTV, cổng CTV, thu chi, công nợ, báo cáo hiệu quả từng căn và từng bộ phận |
| Hệ thống | Phân quyền, nhật ký thao tác, sao lưu/khôi phục JSON, đặt lại dữ liệu mẫu |

**Giới hạn của bản demo:** dữ liệu lưu trong trình duyệt (mỗi máy một bản riêng), chưa có đăng nhập thật. Bản chính thức cần máy chủ + cơ sở dữ liệu (ví dụ Supabase/Firebase), xác thực, phân quyền phía máy chủ, sao lưu tự động. Cần thống nhất với kế toán: phân bổ lương, giá xuất kho, ghi nhận doanh thu ủy thác.

Đơn gửi từ web bán hàng trên **cùng trình duyệt** sẽ hiện trong ERP (Bán hàng & booking, trạng thái "Báo giá"), để minh họa luồng dữ liệu. Đơn thật của khách được gửi về Google Sheet (bước 1).

## Bước 1 — Nhận đơn về Google Sheet

1. Vào https://sheets.new tạo Google Sheet mới.
2. **Tiện ích mở rộng → Apps Script**, xoá mã có sẵn, dán toàn bộ `google-apps-script.gs`, **Lưu**.
3. **Triển khai → Tùy chọn triển khai mới → Ứng dụng web**; Thực thi: **Tôi**; Quyền truy cập: **Bất kỳ ai** → Triển khai, cấp quyền.
4. Sao chép **URL ứng dụng web** (`https://script.google.com/macros/s/…/exec`), dán vào `config.js` ở `endpoint: "..."`.

## Bước 2 — GitHub Pages

Repo đã bật Pages từ nhánh `main`. Mỗi lần sửa file, trang tự cập nhật sau khoảng 1 phút.

## Bước 3 — Gắn tên miền riêng

Tại nhà cung cấp tên miền, thêm bản ghi DNS:

| Loại  | Tên | Giá trị |
|-------|-----|---------|
| A     | @   | 185.199.108.153 |
| A     | @   | 185.199.109.153 |
| A     | @   | 185.199.110.153 |
| A     | @   | 185.199.111.153 |
| CNAME | www | TEN-GITHUB.github.io |

Trên GitHub: **Settings → Pages → Custom domain** → nhập tên miền → Save → khi DNS nhận, tích **Enforce HTTPS**. Không cần mua hosting.

## Tuỳ chỉnh nhanh

- Căn, hợp đồng, nhân sự, giá mẫu: `erp/core.js`, hàm `seed()`. Sau khi sửa, vào ERP → Nhật ký & dữ liệu → **Đặt lại dữ liệu mẫu**.
- Bảng giá phòng: sửa ngay trong ERP (Bảng giá) hoặc `priceGroups` trong `erp/core.js`.
- Thông tin liên hệ chân trang web: tìm `(cập nhật số)` trong `index.html`.
