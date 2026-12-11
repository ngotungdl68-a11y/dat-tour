/**
 * Nhận yêu cầu đặt tour từ website và ghi vào Google Sheet.
 * Cách dùng: xem README.md, mục "Bước 1".
 *
 * (Tuỳ chọn) Nhận email báo khi có khách đặt: điền email của bạn vào NOTIFY_EMAIL.
 */
const SHEET_NAME = 'Đặt tour';
const NOTIFY_EMAIL = ''; // ví dụ: 'ban@gmail.com'

const HEADERS = ['Gửi lúc', 'Họ tên', 'Điện thoại', 'Email', 'Điểm đến', 'Khởi hành từ',
  'Ngày đi', 'Ngày về', 'Số đêm', 'Người lớn', 'Trẻ em', 'Hạng phòng', 'Ghi chú',
  'Ước tính (VNĐ)', 'Trạng thái'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents || '{}');
    if (!d.name || !d.phone || !d.dest) return json({ ok: false, error: 'missing' });

    const sheet = getSheet();
    const clean = v => String(v == null ? '' : v).replace(/^[=+\-@]/, "'$&").slice(0, 1000);
    sheet.appendRow([
      new Date(), clean(d.name), "'" + clean(d.phone), clean(d.email), clean(d.dest), clean(d.from),
      clean(d.d1), clean(d.d2), Number(d.nights) || 0, Number(d.adults) || 0, Number(d.children) || 0,
      clean(d.room), clean(d.note), Number(d.estimate) || 0, 'Mới'
    ]);

    if (NOTIFY_EMAIL) {
      MailApp.sendEmail(NOTIFY_EMAIL, 'Yêu cầu đặt tour mới: ' + clean(d.dest),
        `Khách: ${clean(d.name)} - ${clean(d.phone)}\nĐiểm đến: ${clean(d.dest)}\n` +
        `Ngày: ${clean(d.d1)} → ${clean(d.d2)}\nKhách: ${d.adults} người lớn, ${d.children} trẻ em\n` +
        `Phòng: ${clean(d.room)}\nGhi chú: ${clean(d.note)}\nƯớc tính: ${Number(d.estimate).toLocaleString('vi-VN')} ₫`);
    }
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return json({ ok: true, message: 'Máy chủ nhận đặt tour đang hoạt động.' });
}

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#0b5563').setFontColor('#ffffff');
  }
  return sh;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
