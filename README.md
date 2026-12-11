# Website đặt tour du lịch

Trang web tĩnh (HTML/CSS/JS thuần, không cần cài đặt gì). Khách điền form, dữ liệu được gửi về **Google Sheet** của bạn.

```
index.html               ← trang web
config.js                ← nơi dán địa chỉ nhận dữ liệu
google-apps-script.gs    ← mã dán vào Google Sheet (không đưa lên host cũng được)
README.md                ← hướng dẫn này
```

---

## Bước 1 — Tạo Google Sheet nhận đơn (5 phút)

1. Vào https://sheets.new để tạo một Google Sheet mới, đặt tên ví dụ **"Đơn đặt tour"**.
2. Menu **Tiện ích mở rộng → Apps Script** (Extensions → Apps Script).
3. Xoá hết mã có sẵn, dán toàn bộ nội dung file `google-apps-script.gs` vào, bấm **Lưu**.
   - Muốn nhận email khi có khách đặt: điền email vào dòng `NOTIFY_EMAIL = ''`.
4. Bấm **Triển khai → Tùy chọn triển khai mới** (Deploy → New deployment):
   - Loại: **Ứng dụng web** (Web app)
   - Thực thi dưới dạng: **Tôi** (Me)
   - Người có quyền truy cập: **Bất kỳ ai** (Anyone)
5. Bấm **Triển khai**, cấp quyền cho tài khoản Google của bạn (nếu hiện "Google chưa xác minh ứng dụng" → *Nâng cao* → *Đi tới… (không an toàn)* — đây là script của chính bạn).
6. Sao chép **URL ứng dụng web** (dạng `https://script.google.com/macros/s/…/exec`).
7. Mở file `config.js`, dán URL đó vào `endpoint: "..."`.

> Kiểm tra: dán URL vào trình duyệt, thấy dòng `"ok":true` là được.
> Mỗi lần sửa mã Apps Script phải **Triển khai → Quản lý triển khai → Chỉnh sửa → Phiên bản mới**.

## Bước 2 — Đưa lên GitHub

1. Tạo tài khoản tại https://github.com (nếu chưa có).
2. Bấm **New repository**, đặt tên ví dụ `dat-tour`, chọn **Public**, bấm **Create repository**.
3. Bấm **uploading an existing file**, kéo thả `index.html`, `config.js`, `README.md` vào, bấm **Commit changes**.

Hoặc dùng dòng lệnh:

```bash
git init
git add .
git commit -m "Website đặt tour"
git branch -M main
git remote add origin https://github.com/TEN-CUA-BAN/dat-tour.git
git push -u origin main
```

## Bước 3 — Bật GitHub Pages (miễn phí)

1. Trong repo: **Settings → Pages**.
2. Source: **Deploy from a branch**, Branch: **main**, thư mục **/ (root)** → **Save**.
3. Đợi 1–2 phút, trang chạy tại `https://TEN-CUA-BAN.github.io/dat-tour/`.

## Bước 4 — Gắn tên miền riêng

Ví dụ tên miền của bạn là `dulichabc.vn`.

**Tại nhà cung cấp tên miền** (Mắt Bão, PA Việt Nam, Tenten, iNET, Namecheap…), vào phần quản lý DNS và thêm:

| Loại  | Tên (Host) | Giá trị                  |
|-------|-----------|--------------------------|
| A     | @         | 185.199.108.153          |
| A     | @         | 185.199.109.153          |
| A     | @         | 185.199.110.153          |
| A     | @         | 185.199.111.153          |
| CNAME | www       | TEN-CUA-BAN.github.io    |

**Trên GitHub**: Settings → Pages → **Custom domain** → nhập `dulichabc.vn` → Save. GitHub sẽ tự tạo file `CNAME` trong repo. Khi DNS đã nhận (vài phút đến 24 giờ), tích **Enforce HTTPS**.

> Lưu ý: dùng GitHub Pages thì **không cần mua hosting** — GitHub host miễn phí. Bạn chỉ cần mua tên miền.

### Nếu bạn vẫn dùng hosting riêng (cPanel/DirectAdmin)

Vào **File Manager → public_html**, tải lên `index.html` và `config.js`. Trỏ tên miền về IP của hosting theo hướng dẫn nhà cung cấp. Không cần làm Bước 3–4.

---

## Tuỳ chỉnh

- **Điểm đến và giá**: trong `index.html`, tìm `const DEST=[` — mỗi dòng là `{n:"Tên",p:giá_một_người_lớn_một_đêm}`.
- **Hệ số hạng phòng**: tìm `const ROOM=` (Tiêu chuẩn ×1, Cao cấp ×1.35, Resort ×1.8).
- **Giá trẻ em**: tìm `cnt.ch*0.6` (60% giá người lớn).
- **Nơi khởi hành**: tìm `<select id="from"`.
- **Màu sắc**: đầu file, `--sea` (xanh biển) và `--coral` (cam san hô).

## Dùng Formspree thay Google Sheet (tuỳ chọn)

Đăng ký https://formspree.io, tạo form, dán địa chỉ `https://formspree.io/f/xxxx` vào `config.js`. Đơn sẽ về email của bạn (gói miễn phí: 50 đơn/tháng).
