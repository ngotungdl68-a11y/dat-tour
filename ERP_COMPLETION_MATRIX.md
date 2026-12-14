# NESTAR ERP – Ma trận hoàn thiện theo lệnh V5 (14/12/2026)

Nguồn: NESTAR_ERP_Lenh_hoan_thien_lien_thong_va_nghiem_thu_V5.docx (kế thừa MASTER 17, 4 câu lệnh Booking đoàn / nguồn khách, Quản lý phòng – phụ thu).
Trạng thái: **Đạt** (có test) · **Một phần** · **Chưa làm** · **Blocker** (thiếu quyền / dữ liệu / quyết định).
Môi trường: cụm 1 đã gộp vào `main` theo yêu cầu chủ doanh nghiệp ngày 14/12/2026 (bỏ bước staging). Nhánh `v5-staging` giữ để đối chiếu.

## Quyết định của chủ doanh nghiệp (14/12/2026)
| Câu hỏi | Quyết định |
|---|---|
| Vé vịnh / vé cảng | Theo V5: gộp vào tab Du thuyền, bỏ 2 tab riêng (thay quyết định lúc 06:03) |
| Tên nhóm khách | Khách bán lẻ (Lẻ) · Khách CTV giới thiệu (VIP) · Khách công ty đối tác (VIP) |
| Thu hộ khi chưa có cấu hình kế toán | Chờ kế toán xác minh – vẫn tính trong tiền dịch vụ, không tự loại khỏi doanh thu |
| Triển khai | Ban đầu chọn staging; 07:27 chủ doanh nghiệp quyết định bỏ staging, đưa thẳng lên production |

## Cụm 1 – Form Tạo Booking (mục 05, 12.3–12.5, 13, 14, 15)
| ID | Yêu cầu | Route / file | Trạng thái | Test / bằng chứng | Ghi chú / blocker |
|---|---|---|---|---|---|
| V5-15.3a | 8 nhóm sản phẩm đúng thứ tự, tự xuống hàng | cartForm · app.js | Đạt | tv5 T18 | Danh mục nhóm dịch vụ "Vé thăm vịnh", "Vé vào cảng" giữ lại |
| V5-13.2 | Du thuyền: vé NL / TE +/- độc lập; vé vịnh, vé cảng, phụ thu đi kèm tự đề xuất | veForm / veBuild | Đạt | tv5 T18, T21 | Cần giám đốc cấu hình vé đi kèm cho từng sản phẩm tàu |
| V5-14.3 | Tự động / Chỉnh tay; đổi số khách không ghi đè dòng chỉnh tay; Đồng bộ lại | veSync | Đạt | tv5 T21 | |
| V5-13.3 | Bỏ tích vé bắt buộc / số vé lệch số khách phải có lý do; lưu lý do trên dòng | veBuild | Đạt | tv5 | Lý do lưu: addonSkip (dòng tàu), adjReason (dòng con) |
| V5-13.3b | Mua lẻ vé vịnh / cảng, không vé tàu, không trừ quỹ tàu | veForm (veLe) | Đạt | tv5 T19 | Dòng dịch vụ, không gắn lô vé tàu |
| V5-14.3b | Một lần thêm = một nhóm có ID; bấm đúp không sinh trùng; bỏ vé tàu bỏ luôn dòng con | cartAdd / data-cl rm | Đạt | tv5 T23 | |
| V5-13.4 | Cấu hình tuyến / cảng / vé đi kèm (bắt buộc, tùy chọn, đã gồm giá) | Danh mục dịch vụ › Du thuyền: vé đi kèm | Đạt | UI + server 403 cho sale | Chưa có ngày hiệu lực / phiên bản cấu hình (chỉ snapshot vào dòng Booking) |
| V5-12.1/12.2 | Phân loại hạch toán dòng dịch vụ (resale / pass / fee / review), snapshot vào dòng | core.ECON, svcForm | Đạt | tv5api: kế toán đổi được, sale bị ép về cấu hình | Kế toán phải xác nhận phân loại từng vé |
| V5-12.5 | Tổng: Tổng Booking · Dịch vụ (chờ KT xác minh) · Thu hộ · Thu lần này · Còn phải thu · Cọc tài sản | cartTotHtml | Đạt | tv5 (2.770.000 / thu hộ 250.000) | Nhãn "chờ KT" chỉ hiện cho giám đốc / kế toán |
| V5-15.5 | Thanh dưới ngoài vùng cuộn: Đóng · Lưu nháp · Block tạm giữ · Xác nhận Booking; Đóng cảnh báo khi giỏ chưa lưu | mFoot | Đạt | tv5b | |
| V5-12.3 | Lọc liên hoàn Khu vực → Dự án/tòa → Loại → căn trống toàn khoảng; đổi cấp trên reset cấp dưới; giữ giỏ | unitPickV5 | Đạt | tv5b T13 | Khu vực chỉ hiện khi căn đã khai báo "Khu vực" (trường mới ở form căn) |
| V5-15.6 | Mobile 360/390 không cuộn ngang, thanh dưới gọn | style.css | Đạt | tv5shot ảnh 1536/1366/390/360 | |
| V5-05 | Tên 3 nhóm khách; trạng thái "Đã thanh toán 100% phí căn" | core / app | Đạt | tblk | |
| V5-14.6 | Kênh tiếp nhận, nhân sự, ghi chú… thu gọn | cartForm | Đạt (đợt trước) | tpay | |

## Cụm 2 – Phần 16: Hủy / đổi ngày / hoàn tiền (tái sử dụng chức năng hủy hiện có)
| ID | Yêu cầu | Nơi sửa | Trạng thái | Test |
|---|---|---|---|---|
| P16-0 | Một cơ chế hủy duy nhất: mở rộng cancelForm (“Hủy dịch vụ”, “Hủy dịch vụ căn”), không tạo hệ thống mới | app.js cancelForm | Đạt | tcx, tdep.js, trecon.js |
| P16-2 | 6 phương án: theo chính sách / hoàn toàn bộ / hoàn một phần / không hoàn / chuyển ngày / bảo lưu; chọn từng dòng, hủy một phần số lượng | cancelForm, cxSplit, cxMove | Đạt | tcx |
| P16-3 | Đối soát NCC: giá vốn tự lấy, đã trả NCC, NCC chấp nhận (số tiền / %), không thu hồi, NCC phải hoàn, giảm công nợ phải trả, hạn, hình thức, chứng từ; ghi nhận NCC đã hoàn bằng phiếu thu riêng | ev.sup, cxSupForm | Đạt | tcx |
| P16-4 | Hoàn khách nhiều lần, chặn vượt số còn phải hoàn, hạn hoàn, hoàn trước khi NCC hoàn | payForm2 + cancelRef | Đạt | tcx |
| P16-5 | Dòng đi kèm (vé vịnh, cảng, phụ thu) tự chọn theo chuyến, số hoàn riêng từng dòng | cancelForm | Đạt | tcx |
| P16-6 | Quỹ Voucher/Commit, quỹ phòng đối tác chỉ trả lại khi NCC xác nhận (có chứng từ); hủy cũ giữ cách tính cũ | core ticketStock / allotUsed | Đạt | tcx |
| P16-7 | Kết quả hủy (phí công ty hưởng − không thu hồi − bồi thường); tổn thất do người không phải GĐ lập → trung tâm Phê duyệt; máy chủ ép “Chờ duyệt” và chặn tự duyệt | core approvalSources cxl, server | Đạt | tcx, tcxapi |
| P16-8 | Hàng loạt do thời tiết: lọc ngày / hãng tàu / tàu / xác nhận, xử lý lần lượt, bỏ qua được, không tự chi hoàn | cxBatch, cxNext | Đạt | tcx |
| P16-4b | Căn vận hành hộ: phần hủy chia chủ nhà | core extrasForUnit (có sẵn) | Giữ nguyên | trecon |
| P16-10 | Cảnh báo quá hạn hoàn khách / NCC chưa hoàn | — | Chưa làm | Hiện theo dõi ở tab Hủy & hoàn tiền |

## Cụm 3 – V6 (bộ lọc, menu theo bộ phận, Timeline, Vé tàu & Du thuyền)
| ID | Yêu cầu V6 | Trạng thái | Test / ghi chú |
|---|---|---|---|
| V6-03/12.3/15.3 | Bỏ ô Khu vực; Dự án/Tòa → Loại căn → Tìm mã căn → căn trống toàn khoảng; đổi dự án làm mới loại, giữ giỏ | Đạt | tv5b (T01, T13). Trường “Khu vực” trong hồ sơ căn giữ lại, không dùng để lọc |
| V6-03/20 | Đổi nhãn tab “Vé tàu & Du thuyền” (sơ đồ + Tạo Booking) | Đạt | tv5 |
| V6-20 | Quỹ chỉ Voucher / Commit; khả dụng = hạn mức − đã trừ − giữ nội bộ − xác nhận chưa trừ | Đạt sẵn | Form hợp đồng vé chỉ có Voucher/Commit; tkcStat left = qty − used − held (xác nhận đã trừ ngay khi Booking xác nhận nên “xác nhận chưa trừ” = 0) |
| V6-17 | 7 tiêu đề phân khu không bấm + “Dành cho Chủ nhà / Cổng chủ nhà” dưới nhóm 10; mô tả nhóm theo V6; Thu gọn ẩn mô tả, Đầy đủ hiện; mở nhóm mới tự thu nhóm trước; ẩn phân khu không có menu | Đạt | tm6 (T36). Thay quyết định 13/12 “Thu gọn vẫn hiện mô tả” theo V6 |
| V6-18 | Chủ nhà chỉ thấy Cổng chủ nhà; màn hình mặc định: GĐ Dashboard, Sale/Quản gia Quản lý phòng, KT Thu chi, Chủ nhà Cổng chủ nhà | Đạt | tm6. Không cấp quyền mới cho Quản gia vào cổng chủ nhà |
| V6-18 | Vai trò “Quản lý nguồn cung”, “Cổ đông” riêng, ô “Xem dưới góc nhìn” | Blocker | Hệ thống chưa có vai trò Quản lý nguồn cung; cổ đông đang là “Thành viên góp vốn”. Cần chủ doanh nghiệp xác nhận ma trận quyền trước khi tạo |
| V6-19 | Timeline Tuần/Tháng dải liên tục [nhận, trả), nhãn Đang ở / Đã cọc / TT 100% / Block / Đã xác nhận / Bảo trì, không lặp tiền từng ngày, ghim cột mã căn & tiêu đề ngày, bấm ô trống tạo Booking | Đạt | tsd_*, ảnh tuần. Giờ nhận/trả và khoảng chuẩn bị cùng ngày chưa vẽ riêng (dải tính theo đêm) |
| V6-19 | Thống kê theo tập căn đã lọc, kinh doanh tách vận hành, Ngoại lệ, đối chiếu tổng | Đạt (cụm trước) | tblk, trc |
| V6-03 | Bộ lọc nhanh 4 ô luôn hiện, bộ lọc mở rộng thu gọn mặc định | Một phần | Bộ lọc hiện có đủ ô (không có Khu vực) nhưng chưa tách nhanh/mở rộng |
| V6-20.1 | Sale Admin tự gợi ý là người tạo; thông tin bổ sung thu gọn | Đạt | |
| V6-T39 | Chủ nhà A không xem được B qua API/URL/export | Giữ như cũ | Máy chủ đã lọc theo vai trò chủ nhà; chưa chạy lại test riêng đợt này |

## Cụm 4 – Tối ưu Tạo Booking (yêu cầu 14/12 10:21)
| Yêu cầu | Trạng thái | Ghi chú |
|---|---|---|
| “Chi tiết Booking”, bỏ “Giỏ trống”, bấm căn là thêm, chọn nhiều căn, bấm lại để bỏ | Đạt | tbk6 |
| Dự án → Loại căn · hướng nhìn → ngày → căn phù hợp; không Khu vực, không ô tìm mã; chỉ loại dự án đang có | Đạt | Hướng nhìn lấy từ trường mới “Hướng nhìn” của hồ sơ căn (trống thì không hiện); không tạo dữ liệu giả |
| Ưu tiên trống đã dọn → trống chưa dọn → Block (người giữ, hạn, không chọn được) ; chống bán trùng | Đạt | tbk6 |
| Giá tự lấy, hiện đơn giá/đêm và tổng trên thẻ; thiếu giá cảnh báo, không bán giá 0 | Đạt một phần | Bảng giá hiện tại tính theo nhóm giá Lẻ/VIP, ngày thường/cuối tuần/mùa/lễ và hệ số loại căn; chưa có giá riêng theo dự án và hướng nhìn → cần chủ doanh nghiệp duyệt bảng giá trước khi đổi công thức |
| Thông tin khách: Đi lẻ/đoàn, tên/đại diện, ĐT, tên đoàn, nguồn khách, Sale Admin; kênh tiếp nhận và trường ít dùng thu gọn | Đạt | Người lớn / trẻ em nhập theo từng căn ở cột trái |
| Thanh toán: tổng phí, đã nhận trước, cọc/thanh toán lần này, còn phải thu khi nhận căn, cọc tài sản khi nhận căn & hoàn sau Check-out | Đạt | Tiền chỉ ghi khi có phiếu thu |
| Mở từ sơ đồ / Timeline tự điền và tự thêm căn | Đạt | tpre |

## Chưa làm trong cụm này (để cụm sau)
| ID | Yêu cầu | Trạng thái | Ghi chú |
|---|---|---|---|
| V5-12.7 | Sổ thu hộ, loại thu hộ khỏi P&L / hóa đơn công ty, đối soát đơn vị thụ hưởng | Chưa làm | Cần kế toán chốt phân loại trước |
| V5-14.5 | Phân bổ một khoản chuyển tiền theo dòng dịch vụ / thu hộ / cọc tài sản | Một phần | Cọc Booking + cọc tài sản đã tách; chưa tách thu hộ |
| V5-04 | Bảng quỹ Voucher/Commit đủ cột (giữ nội bộ, đã xác nhận chưa dùng…) | Một phần | Có Đã dùng / giữ / còn |
| V5-13.4b | Cấu hình theo ngày hiệu lực, nhiều tuyến / cảng / tàu, cảnh báo trùng quy tắc | Chưa làm | |
| V5-14.7 | Đối soát chủ nhà theo mẫu V4 | Chưa rà soát | |
| V5-07/08/10 | Liên thông 10 phân hệ, T01–T32 đầy đủ | Đang làm theo cụm | |

## Kiểm thử đã chạy (cụm 1)
- tv5 (17/17), tv5b (10/10), tv5shot (4 kích thước), tv5api (quyền máy chủ), tpay, tsrc, tbk, tps, tsd_*, tblk, tm17, tw2 (mọi màn hình × vai trò, 0 lỗi).
- Test cũ báo lệch chỉ do đổi chữ theo yêu cầu (tsrc/tgrp: nhãn ô căn; tblk: "đang ở vẫn hiện thanh toán"; tcart: bộ chọn #bkq cũ).

## Rollback
- Staging dùng CSDL riêng `nestar_staging`, không ảnh hưởng dữ liệu thật.
- Production: đã gộp vào `main`; triển khai bằng `nestar-update`. Quay lại: `git revert` commit gộp + `nestar-update`; dữ liệu mới chỉ thêm trường (area, addons, econ…) nên bản cũ vẫn đọc được.

## Tối giản bộ lọc Quản lý phòng, căn & vé (14/12)
| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Bỏ Hiển thị, Sắp xếp, Khu vực, nhóm Nhóm/Chi tiết | Xong | Mặc định theo dự án/tòa, thứ tự mã căn |
| Bộ lọc nhanh 4 ô + Xóa lọc | Xong | Villa: Kiểu villa thay Loại căn |
| Danh mục loại căn chuẩn Studio/1PN/2PN/3PN × View biển/phố | Xong (sơ đồ, Tạo Booking, hồ sơ căn, danh sách nguồn cung) | Bảng giá vẫn tính theo loại căn, chưa tách theo view — chờ chủ doanh nghiệp duyệt |
| Bộ lọc nâng cao thu gọn | Xong | Hình thức, vệ sinh, khai báo, phụ trách (+ số phòng ngủ, bể bơi cho villa) |
| Bấm ô thống kê để lọc; Tổng bỏ lọc trạng thái, giữ dự án/loại/ngày | Xong | Ô thống kê tính theo phạm vi, không về 0 khi lọc trạng thái |
| Tạo Booking: bỏ tìm mã thủ công | Xong | |
| Vé tàu: chỉ Voucher / Commit | Đã đúng từ trước | |
