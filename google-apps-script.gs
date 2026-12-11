/**
 * Vịnh Travel — nhận yêu cầu đặt từ website và ghi vào Google Sheet.
 * Cách dùng: xem README.md, mục "Bước 1".
 * (Tuỳ chọn) Nhận email báo khi có yêu cầu mới: điền email vào NOTIFY_EMAIL.
 */
const SHEET_NAME = 'Yêu cầu đặt';
const NOTIFY_EMAIL = ''; // ví dụ: 'ban@gmail.com'

const HEADERS = ['Gửi lúc', 'Họ tên', 'Điện thoại', 'Email', 'Loại đặt', 'Loại căn', 'Căn đề xuất',
  'Nhận phòng', 'Trả phòng', 'Số khách', 'Tàu', 'Số vé', 'Ngày đi tàu', 'Ghi chú', 'Tạm tính (VNĐ)', 'Trạng thái'];
const KIND = { room: 'Phòng', ship: 'Vé tàu', combo: 'Combo phòng + tàu' };

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents || '{}');
    if (!d.name || !d.phone) return json({ ok: false, error: 'missing' });
    const c = v => String(v == null ? '' : v).replace(/^[=+\-@]/, "'$&").slice(0, 1000);
    getSheet().appendRow([new Date(), c(d.name), "'" + c(d.phone), c(d.email), KIND[d.kind] || c(d.kind), c(d.unitType), c(d.unit),
      c(d.from), c(d.to), c(d.guests), c(d.productName), Number(d.qty) || '', c(d.tdate), c(d.note), Number(d.estimate) || 0, 'Mới']);
    if (NOTIFY_EMAIL) MailApp.sendEmail(NOTIFY_EMAIL, 'Vịnh Travel — yêu cầu đặt mới: ' + c(d.name),
      `Khách: ${c(d.name)} - ${c(d.phone)} ${c(d.email)}\nLoại: ${KIND[d.kind] || ''}\nPhòng: ${c(d.unitType)} ${c(d.from)} → ${c(d.to)} (${c(d.guests)} khách)\n` +
      `Tàu: ${c(d.productName)} × ${d.qty || 0} ngày ${c(d.tdate)}\nGhi chú: ${c(d.note)}\nTạm tính: ${Number(d.estimate || 0).toLocaleString('vi-VN')} ₫`);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
function doGet() { return json({ ok: true, message: 'Máy chủ nhận đặt Vịnh Travel đang hoạt động.' }); }
function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME); sh.appendRow(HEADERS); sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#0b4f5a').setFontColor('#ffffff');
  }
  return sh;
}
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
