/* NESTAR ERP — giao diện. Hai chế độ:
   - Bản demo (vinhtravel.vn/erp): dữ liệu mẫu trên trình duyệt, đổi vai trò tự do.
   - Hệ thống thật (erp.vinhtravel.vn): đăng nhập, dữ liệu dùng chung trên máy chủ, đồng bộ từng thay đổi. */
(function () {
'use strict';
const N = window.NESTAR, $ = id => document.getElementById(id);
const { esc, vnd, money, tr, fmtD, fmtM, ym, today, addDays, diff } = N;
const API = N.API;
let db = API ? null : N.load();
let me = null, meta = {}, version = 0, base = null, syncing = Promise.resolve(), stale = false;
const T = today();
const st = { role: 'gd', who: '', month: ym(T), route: '', sel: {}, filter: {} };
try { Object.assign(st, JSON.parse(localStorage.getItem('nestar-erp-ui') || '{}'), { route: '' }); } catch (_) {}
if (!st.month) st.month = ym(T);

// ---------- Vai trò và menu ----------
const ROLES = { gd: 'Giám đốc', kt: 'Kế toán', vh: 'Quản lý vận hành', sale: 'Sale / Admin booking', cn: 'Chủ nhà', ctv: 'CTV / đại lý', tv: 'Thành viên góp vốn' };
const MENU = [
  ['Kinh doanh', [['tong-quan', 'Dashboard giám đốc', 'gd kt'], ['lich-phong', 'Lịch phòng', 'gd vh sale'], ['booking', 'Bán hàng & booking', 'gd sale kt'], ['hoa-hong', 'Hoa hồng bán hàng', 'gd kt'], ['tien-coc', 'Tiền cọc, hủy & bồi thường', 'gd kt'], ['phu-thu', 'Danh mục phụ thu & dịch vụ', 'gd kt sale vh'], ['bang-gia', 'Bảng giá', 'gd sale'], ['ve', 'Vé du thuyền & voucher', 'gd sale kt']]],
  ['Nguồn căn & vốn', [['can-ho', 'Căn hộ, villa, homestay', 'gd vh sale'], ['hop-dong', 'Hợp đồng & phân bổ giá vốn', 'gd kt'], ['thu-hoi-von', 'Thu hồi vốn', 'gd kt']]],
  ['Vận hành', [['dieu-phoi', 'Điều phối công việc', 'gd vh'], ['tai-san', 'Tài sản & đồ dùng căn hộ', 'gd vh kt'], ['nhan-su', 'Nhân sự & phân bổ lương', 'gd vh kt'], ['doi-ngoai', 'Đội thuê ngoài', 'gd vh kt'], ['kho', 'Kho vật tư, CCDC & phân bổ', 'gd vh kt'], ['giat-la', 'Giặt là', 'gd vh kt'], ['dien-nuoc', 'Điện, nước, internet', 'gd vh kt']]],
  ['Đối tác & tài chính', [['chu-nha', 'Cổng chủ nhà', 'gd kt cn'], ['doi-soat', 'Đối soát chủ nhà', 'gd kt'], ['khach-ctv', 'Khách hàng, CTV, đại lý', 'gd sale kt'], ['cong-ctv', 'Cổng CTV', 'gd sale ctv'], ['thu-chi', 'Thu chi', 'gd kt'], ['von-gop', 'Vốn góp, sở hữu & chia lợi nhuận', 'gd kt'], ['cong-tv', 'Cổng thành viên góp vốn', 'gd kt tv'], ['cong-no', 'Công nợ', 'gd kt'], ['bao-cao', 'Báo cáo hiệu quả & cảnh báo rủi ro', 'gd kt']]],
  ['Hệ thống', [['lich-su', 'Nhập liệu lịch sử & số dư ban đầu', 'gd kt'], ['phan-quyen', 'Phân quyền', 'gd'], ['nhat-ky', 'Nhật ký & dữ liệu', 'gd kt']]]];
const ALL = MENU.flatMap(g => g[1]);
const allowed = r => ALL.filter(x => x[2].split(' ').includes(st.role)).map(x => x[0]).includes(r);
const seeCost = () => ['gd', 'kt'].includes(st.role);

// ---------- Tiện ích ----------
const U = id => db.units.find(u => u.id === id) || {};
const owner = id => db.owners.find(o => o.id === id) || {};
const cust = id => db.customers.find(c => c.id === id) || {};
const team = id => db.teams.find(t => t.id === id) || {};
const GROUP = { le: 'Khách lẻ', ctv: 'CTV / đại lý', dt: 'Đối tác chiến lược' };
const opt = (v, l, sel) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(l)}</option>`;
const badge = (s) => { const c = { 'Hoàn thành': 'ok', 'Nghiệm thu': 'ok', 'Xác nhận': '', 'Đang sử dụng': '', 'Đang làm': '', 'Giữ chỗ': 'warn', 'Chờ thanh toán': 'warn', 'Báo giá': 'warn', 'Chờ': 'mute', 'Hủy': 'bad', 'Hoàn tiền': 'bad', 'Đã khóa': 'ok', 'Đã chuyển tiền': 'ok' }[s]; return `<span class="b ${c ?? ''}">${esc(s)}</span>`; };
const meter = (p, ok) => `<div class="meter" title="${Math.round(p * 100)}%"><i class="${ok ? 'ok' : ''}" style="width:${Math.max(0, Math.min(100, p * 100))}%"></i></div>`;
const kpi = (l, v, sub, hero) => `<div class="kpi${hero ? ' hero' : ''}"><small>${esc(l)}</small><b>${v}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
function table(cols, rows, o = {}) {
  if (!rows.length) return `<div class="empty">${esc(o.empty || 'Chưa có dữ liệu.')}</div>`;
  const th = cols.map(c => `<th class="${c.n ? 'n' : ''}">${esc(c.h)}</th>`).join('');
  const tb = rows.map(r => `<tr${r._click ? ` class="click" data-act="${r._click}" data-id="${esc(r._id)}" tabindex="0"` : ''}>${cols.map((c, i) => `<td class="${c.n ? 'n' : ''}" data-l="${esc(c.h)}">${r[i] ?? ''}</td>`).join('')}</tr>`).join('');
  const tf = o.foot ? `<tfoot><tr>${o.foot.map((f, i) => `<td class="${cols[i].n ? 'n' : ''}" data-l="${esc(cols[i].h)}">${f ?? ''}</td>`).join('')}</tr></tfoot>` : '';
  return `<div class="scroll tw"><table class="${o.stack === false ? '' : 'stack'}"><thead><tr>${th}</tr></thead><tbody>${tb}</tbody>${tf}</table></div>`;
}
const sec = (h, hint, body, actions) => `<section class="sec"><div class="bar"><div class="sp"><h2>${esc(h)}</h2>${hint ? `<p class="hint mute" style="margin:2px 0 0;font-size:13px">${hint}</p>` : ''}</div>${actions || ''}</div>${body}</section>`;
function toast(m, long) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), long ? 6000 : 2600); }
function log(action, detail) { db.log.unshift({ at: new Date().toISOString(), role: API ? me.name : ROLES[st.role], action, detail }); if (!API && db.log.length > 400) db.log.length = 400; }
function commit(msg) {
  if (API) { if (msg) toast(msg); render(); syncing = syncing.then(sync); return; }
  if (!N.save(db)) toast('Không lưu được: bộ nhớ trình duyệt đầy hoặc bị chặn.'); else if (msg) toast(msg); render();
}

// ---------- Đồng bộ với máy chủ (hệ thống thật) ----------
const COLLS = ['priceGroups', 'units', 'owners', 'contracts', 'ownerContracts', 'staff', 'teams', 'items', 'laundryPrices', 'ticketProducts', 'ticketContracts', 'ticketLots', 'customers', 'bookings', 'jobs', 'issues', 'laundry', 'stockIn', 'utilities', 'ledger', 'statements', 'payrolls', 'insuranceRates', 'commissionPolicies', 'commissions', 'assets', 'unitAssets', 'assetMoves', 'surchargeItems', 'cancelPolicies', 'claims', 'tools', 'riskAlerts', 'dividends', 'stocktakes', 'members', 'capitalAgreements', 'capitalTx', 'ownershipEvents', 'profitRights', 'bankDeposits', 'interestTx', 'memberReports', 'importBatches', 'docDrafts'];
const CFGK = ['kits', 'ownerPrices', 'capacity', 'seededAt', 'payrollSettings', 'commissionSettings', 'depositSettings', 'assetTemplates', 'kitBasis', 'riskSettings', 'cashSettings', 'checkAcks', 'accounts', 'history', 'distPolicy'];
async function api(method, path, body) {
  const r = await fetch(path, { method, credentials: 'same-origin', headers: { 'x-nestar': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  let j = {}; try { j = await r.json(); } catch (_) {}
  if (r.status === 401 && path !== '/api/login' && path !== '/api/password') { loginView(me ? j.error : ''); throw Object.assign(new Error(j.error || 'Hết phiên đăng nhập'), { silent: true }); }
  if (!r.ok) throw new Error(j.error || 'Lỗi ' + r.status);
  return j;
}
function snapshot() { base = { log: db.log.length }; for (const c of COLLS) base[c] = new Map((db[c] || []).map(x => [String(x.id), JSON.stringify(x)])); for (const k of CFGK) base['$' + k] = JSON.stringify(db[k]); }
function diffPatch() {
  const colls = {};
  for (const c of COLLS) {
    const up = [], del = [], seen = new Set();
    for (const x of db[c] || []) { const id = String(x.id), s = JSON.stringify(x), b = base[c].get(id); seen.add(id); if (b === undefined) up.push({ item: x, v: null }); else if (b !== s) up.push({ item: x, v: meta[c]?.[id] ?? null }); }
    for (const id of base[c].keys()) if (!seen.has(id)) del.push({ id, v: meta[c]?.[id] });
    if (up.length || del.length) colls[c] = { upsert: up, del };
  }
  const config = {}; for (const k of CFGK) if (JSON.stringify(db[k]) !== base['$' + k]) config[k] = db[k];
  return { colls, config, log: db.log.slice(0, Math.max(0, db.log.length - base.log)) };
}
async function sync() {
  const p = diffPatch(); if (!Object.keys(p.colls).length && !Object.keys(p.config).length && !p.log.length) return;
  try {
    const r = await api('POST', '/api/patch', p);
    if (Object.keys(r.remap || {}).length) { let s = JSON.stringify(db); for (const [a, b] of Object.entries(r.remap)) s = s.split(JSON.stringify(a)).join(JSON.stringify(b)); db = JSON.parse(s); toast('Mã mới: ' + Object.values(r.remap).join(', ') + ' (người khác vừa dùng mã cũ).'); }
    for (const [c, m] of Object.entries(r.seqs || {})) Object.assign(meta[c] = meta[c] || {}, m);
    version = r.version; snapshot(); if (Object.keys(r.remap || {}).length) render();
  } catch (e) { if (!e.silent) toast('Chưa lưu được: ' + e.message + ' Đã tải lại dữ liệu mới nhất.', true); await reload(); }
}
function clearCache() { Object.keys(_pl).forEach(k => delete _pl[k]); Object.keys(_al).forEach(k => delete _al[k]); }
async function reload() { const r = await api('GET', '/api/state'); db = r.db; meta = r.meta || {}; version = r.version; me = r.me; snapshot(); clearCache(); stale = false; if ($('modal').hidden) render(); }
setInterval(async () => { if (!API || !me || document.hidden) return; try { const r = await api('GET', '/api/version'); if (r.version > version) { await syncing; if ($('modal').hidden) await reload(); else stale = true; } } catch (_) {} }, 20000);
const nextId = (pre, list, w = 4) => pre + String(list.reduce((m, x) => Math.max(m, parseInt(String(x.id).replace(/\D/g, '').slice(-w)) || 0), 0) + 1).padStart(w, '0');
const months = (n) => { const out = []; for (let i = n - 1; i >= 0; i--) out.push(ym(N.addMonths(st.month + '-01', -i))); return out; };

// ---------- Số liệu tổng hợp ----------
const _pl = {};
function pl(unitId, m) { const k = unitId + m + db.log.length; if (!_pl[k]) _pl[k] = N.unitPL(db, unitId, m, alloc(m)); return _pl[k]; }
const _al = {};
function alloc(m) { const k = m + db.log.length; return _al[k] || (_al[k] = N.payrollAlloc(db, m, 'heso')); }
function ticketsIn(m) {
  let rev = 0, cost = 0, qty = 0;
  for (const b of db.bookings) if (N.isActive(b)) for (const i of b.items) if (i.kind === 'ticket' && ym(i.date) === m) { rev += i.amount; qty += i.qty; cost += i.qty * (db.ticketLots.find(l => l.id === i.lot)?.cost || 0); }
  const sx = N.surTickets(db, m); rev += sx.rev; cost += sx.cost; // phụ thu gắn vé du thuyền
  return { rev, cost, qty, surRev: sx.rev };
}
function summary(m) {
  let sales = 0, revenue = 0, profit = 0;
  for (const u of db.units) { const r = pl(u.id, m); sales += r.revenue; if (u.mode === 'Công ty thuê') { revenue += r.revenue; profit += r.profit; } else { revenue += r.fee + r.ownerSvc + r.supOwner + r.lauOwner + ((r.SU || {}).co || 0); profit += r.contribution; } }
  const t = ticketsIn(m); t.comm = N.commApproved(db, m, e => e.kind === 'ticket'); const tcx = N.cancelTickets(db, m); t.cancel = tcx.inc - tcx.cost; profit += t.cancel; sales += t.rev; revenue += t.rev; profit += t.rev - t.cost - t.comm;
  const otherComm = N.commApproved(db, m, e => e.kind !== 'ticket' && e.kind !== 'room');
  const a = alloc(m); const idle = a.reduce((s, x) => s + x.idle, 0); const overhead = db.staff.filter(s => !['Dọn phòng', 'Check-in/out'].includes(s.dept)).reduce((t, x) => t + N.staffFixed(db, x, m), 0);
  const SA = N.suppliesAlloc(db, m), supOver = Object.values(SA.dept).reduce((t, x) => t + x, 0) + SA.company, toolOver = N.toolsCost(db, m, x => !x.unit);
  const opexCo = N.opexOf(db, m, l => !db.units.some(u => u.id === l.ref));
  profit -= idle + overhead + otherComm + supOver + toolOver + opexCo;
  const finRev = N.finRevenue(db, m); profit += finRev; // lãi tiền gửi: doanh thu tài chính
  return { sales, revenue, profit, cost: revenue - profit, idle, overhead, otherComm, supOver, toolOver, opexCo, finRev, tickets: t };
}
function recovered(u) {
  let v = u.recoveredOpening || 0; const out = [];
  for (let m = '2026-09'; m <= ym(T); m = ym(N.addMonths(m + '-01', 1))) { const r = pl(u.id, m); const cf = r.revenue - (r.cost - r.rent); out.push(cf); v += cf; }
  return { v, monthly: out };
}
const rentPaid = c => db.ledger.filter(l => l.ref === c.id && l.cat === 'Tiền thuê').reduce((s, l) => s + l.amount, 0);
const RCAT = { room: ['Thu khách', 'Hoàn tiền khách'], asset: ['Thu cọc tài sản', 'Hoàn cọc tài sản'], claim: ['Thu đền bù, phụ thu', 'Hoàn đền bù'] };
function receipts() { const out = []; for (const b of db.bookings) (b.payments || []).forEach((p, k) => { if (p.transfer) return; const t = N.ptype(p); out.push({ id: (p.amount >= 0 ? 'PT-' : 'PC-') + b.id.slice(3) + '-' + (k + 1), date: p.date, type: p.amount >= 0 ? 'thu' : 'chi', amount: Math.abs(p.amount), party: b.guest || cust(b.customer).name, cat: RCAT[t][p.amount >= 0 ? 0 : 1], note: (p.note || '') + ' · ' + b.id, method: p.method, account: accOf(p), doc: p.doc, ref: b.id }); }); return out; }
function payables() {
  const rows = [];
  for (const t of db.teams) {
    const due = t.id === 'GL' ? db.laundry.reduce((s, r) => s + N.laundryValue(db, r, false), 0) : db.jobs.filter(j => j.team === t.id && N.DONE.includes(j.status)).reduce((s, j) => s + N.teamCost(db, j), 0);
    const paid = db.ledger.filter(l => l.ref === 'team:' + t.id).reduce((s, l) => s + l.amount, 0);
    rows.push({ kind: 'Đội thuê ngoài', party: t.name, due, paid, left: due - paid });
  }
  for (const c of db.ticketContracts) { const due = c.parts.reduce((s, p) => s + p.due, 0), paid = c.parts.reduce((s, p) => s + p.paid, 0); rows.push({ kind: 'Hợp đồng vé', party: c.supplier + ' · ' + c.id, due, paid, left: due - paid }); }
  for (const c of db.contracts) { const due = N.allocUpTo(c, T).v, paid = rentPaid(c); rows.push({ kind: 'Tiền thuê căn (đã phát sinh)', party: c.unit + ' · ' + c.id, due, paid, left: Math.max(0, due - paid) }); }
  for (const oc of db.ownerContracts) { const m = st.month; const r = pl(oc.unit, m); const paid = db.ledger.filter(l => l.ref === 'owner:' + oc.unit + ':' + m).reduce((s, l) => s + l.amount, 0); rows.push({ kind: 'Chủ nhà (kỳ ' + fmtM(m) + ')', party: owner(oc.owner).name + ' · ' + oc.unit, due: Math.max(0, Math.round(r.ownerShare)), paid, left: Math.max(0, Math.round(r.ownerShare)) - paid }); }
  for (const t of (db.tools || []).filter(t => t.unpaid && t.status !== 'Chờ duyệt')) { const pd = toolPaid(t), left = (+t.value || 0) - pd; if (left > 0) rows.push({ kind: 'Nhà cung cấp CCDC, tài sản', party: t.id + ' · ' + (t.supplier || t.name), due: +t.value, paid: pd, left }); }
  for (const r of db.stockIn.filter(N.receiptOk)) { const left = receiptTotal2(r) - rcPaid(r); if (left > 0) rows.push({ kind: 'Nhà cung cấp vật tư', party: r.id + ' · ' + (r.supplier || ''), due: receiptTotal2(r), paid: rcPaid(r), left }); }
  for (const b of db.bookings.filter(b => N.cancelsOf(b).length && N.roomBalance(b) > 0 && !N.isActive(b))) rows.push({ kind: N.cancelsOf(b).some(c => c.handling === 'Bảo lưu tiền cọc') ? 'Tiền cọc bảo lưu của khách' : 'Hoàn tiền khách hủy', party: b.id + ' · ' + (b.guest || ''), due: N.roomBalance(b), paid: 0, left: N.roomBalance(b) });
  for (const b of db.bookings.filter(b => N.assetHeld(b) > 0 && (b.checkouts || []).length)) rows.push({ kind: 'Cọc tài sản chờ hoàn (đã check-out)', party: b.id + ' · ' + (b.guest || ''), due: N.assetHeld(b), paid: 0, left: N.assetHeld(b) });
  for (const c of (db.claims || []).filter(c => N.claimOk(c))) { const ow = (c.lines || []).filter(l => l.to === 'Chủ nhà').reduce((t, l) => t + l.amount, 0); if (ow && U(c.unit).mode === 'Công ty thuê') rows.push({ kind: 'Đền bù thu hộ chủ căn thuê', party: c.id + ' · ' + c.unit, due: ow, paid: 0, left: ow }); }
  // Lương, bảo hiểm: theo từng bảng lương đã duyệt/chốt đến kỳ đang xem; tháng chưa lập bảng lương dùng cách tính cũ
  for (const P of (db.payrolls || []).filter(p => p.m <= st.month && p.status !== 'Nháp').sort((a, b) => a.m.localeCompare(b.m))) {
    const rs = payRows(P.m), net = rs.reduce((s, r) => s + r.net, 0), pd = rs.reduce((s, r) => s + r.adv + r.paid, 0), ins = rs.reduce((s, r) => s + r.eIns + r.cIns, 0), ip = insPaidOf(P.m);
    if (net - pd !== 0 || P.m === st.month) rows.push({ kind: 'Lương thực lĩnh', party: 'Bảng lương ' + fmtM(P.m), due: net, paid: pd, left: net - pd });
    if (ins - ip !== 0 || P.m === st.month) rows.push({ kind: 'Bảo hiểm (Cty + NV)', party: 'BHXH, BHYT, BHTN ' + fmtM(P.m) + ' · hạn ' + fmtD(N.insDue(db, P.m)), due: ins, paid: ip, left: ins - ip });
  }
  if (!N.payrollOf(db, st.month)) { const sal = db.staff.filter(s => N.staffActive(s, st.month)).reduce((s, x) => s + (x.baseSalary == null ? (x.salary || 0) : N.payLine(db, x, st.month, null).net), 0), salPaid = db.ledger.filter(l => l.cat === 'Lương' && !String(l.ref || '').startsWith('pay:') && String(l.note || '').includes(fmtM(st.month))).reduce((s, l) => s + l.amount, 0);
    rows.push({ kind: 'Lương (chưa lập bảng lương)', party: 'Lương tháng ' + fmtM(st.month) + ' (tạm tính)', due: sal, paid: salPaid, left: sal - salPaid }); }
  return rows;
}
const receivables = () => db.bookings.filter(b => (N.isActive(b) || N.cancelsOf(b).length) && N.roomBalance(b) < 0).map(b => ({ b, left: -N.roomBalance(b), first: N.isActive(b) ? b.items.map(i => i.from || i.date).sort()[0] : N.cancelsOf(b).slice(-1)[0].at }));
function alerts() {
  const a = [], d60 = addDays(T, 60), d30 = addDays(T, 30);
  for (const c of db.contracts) if (c.end >= T && c.end <= d60) a.push(['warn', 'Hợp đồng thuê ' + c.unit + ' hết hạn ' + fmtD(c.end), diff(T, c.end) + ' ngày', 'hop-dong']);
  for (const c of db.ownerContracts) if (c.end >= T && c.end <= d30) a.push(['warn', 'Hợp đồng chủ nhà ' + c.unit + ' hết hạn ' + fmtD(c.end), diff(T, c.end) + ' ngày', 'chu-nha']);
  for (const l of N.ticketStock(db)) if (l.avail > 0 && l.expiry <= d30) a.push(['bad', l.avail + ' voucher lô ' + l.id + ' hết hạn ' + fmtD(l.expiry), 'ưu tiên bán', 've']);
  const stk = N.stock(db); for (const it of db.items) if (stk[it.id] < it.min) a.push(['warn', it.name + ' dưới định mức: còn ' + stk[it.id] + '/' + it.min + ' ' + it.unit, 'đặt hàng', 'kho']);
  const rec = receivables().filter(r => r.first <= addDays(T, 3) && r.first >= addDays(T, -30)); if (rec.length) a.push(['warn', rec.length + ' booking còn nợ, nhận phòng trong 3 ngày tới hoặc đã qua', vnd(rec.reduce((s, r) => s + r.left, 0)), 'cong-no']);
  const late = db.jobs.filter(j => j.date < T && !N.DONE.includes(j.status) && j.status !== 'Hủy'); if (late.length) a.push(['bad', late.length + ' việc quá hạn chưa hoàn thành', 'điều phối', 'dieu-phoi']);
  const un = db.jobs.filter(j => j.date >= T && j.date <= addDays(T, 1) && j.source === 'none' && j.status !== 'Hủy'); if (un.length) a.push(['warn', un.length + ' việc hôm nay/mai chưa giao người', 'giao việc', 'dieu-phoi']);
  const loss = db.units.filter(u => pl(u.id, st.month).profit < 0); if (loss.length) a.push(['bad', loss.length + ' căn lỗ trong kỳ ' + fmtM(st.month) + ': ' + loss.map(u => u.id).join(', '), 'xem báo cáo', 'bao-cao']);
  if (PAYR()) { const rf = db.bookings.filter(b => N.cancelsOf(b).length && !N.isActive(b) && N.roomBalance(b) > 0 && !N.cancelsOf(b).some(c => c.handling === 'Bảo lưu tiền cọc')); if (rf.length) a.push(['bad', rf.length + ' khách hủy chưa được hoàn tiền', vnd(rf.reduce((t, b) => t + N.roomBalance(b), 0)), 'tien-coc']);
    const ah = db.bookings.filter(b => N.assetHeld(b) > 0 && (b.checkouts || []).length); if (ah.length) a.push(['warn', ah.length + ' khách đã trả phòng, chưa hoàn cọc tài sản', vnd(ah.reduce((t, b) => t + N.assetHeld(b), 0)), 'tien-coc']);
    const cd = (db.claims || []).filter(c => N.claimDue(db, c) > 0); if (cd.length) a.push(['warn', cd.length + ' phiếu bồi thường khách còn nợ', vnd(cd.reduce((t, c) => t + N.claimDue(db, c), 0)), 'tien-coc']); }
  if (PAYR()) { const pr = db.stockIn.filter(r => r.status === 'Chờ duyệt'); if (pr.length) a.push(['warn', pr.length + ' phiếu nhập kho chờ duyệt', 'duyệt', 'kho']); }
  if (st.role === 'gd') { const pc = (db.claims || []).filter(c => c.status === 'Chờ duyệt'); if (pc.length) a.push(['warn', pc.length + ' phiếu bồi thường chờ duyệt', 'duyệt', 'tien-coc']); }
  if (st.role === 'gd') { const pe = (db.commissions || []).filter(e => e.status === 'Chờ duyệt'); if (pe.length) a.push(['warn', pe.length + ' khoản hoa hồng chờ duyệt', vnd(pe.reduce((t, e) => t + e.amount, 0)), 'hoa-hong']); }
  if (PAYR()) for (const P of (db.payrolls || []).filter(p => p.status !== 'Nháp')) {
    const rs = N.payrollLines(db, P.m), ins = rs.reduce((s, r) => s + r.eIns + r.cIns, 0), left = ins - insPaidOf(P.m), due = N.insDue(db, P.m);
    if (left > 0 && due <= addDays(T, 7)) a.push([due < T ? 'bad' : 'warn', 'Bảo hiểm tháng ' + fmtM(P.m) + (due < T ? ' quá hạn nộp từ ' : ' đến hạn nộp ') + fmtD(due), vnd(left), 'nhan-su']);
    const sl = payRows(P.m).reduce((s, r) => s + Math.max(0, r.left), 0), pd = N.payDue(db, P.m);
    if (sl > 0 && pd <= addDays(T, 3)) a.push([pd < T ? 'bad' : 'warn', 'Lương tháng ' + fmtM(P.m) + ' còn phải trả, hạn ' + fmtD(pd), vnd(sl), 'nhan-su']);
  }
  if (PAYR()) { const pm = ym(N.addMonths(st.month + '-01', -1)); const P = N.payrollOf(db, pm); if (!P || P.status === 'Nháp') if (pm >= ym(db.seededAt || T) || P) a.push(['warn', 'Bảng lương tháng ' + fmtM(pm) + (P ? ' chưa duyệt, chốt' : ' chưa lập'), 'lập bảng lương', 'nhan-su']); }
  for (const r of db.utilities) if (!r.paid && r.due <= addDays(T, 3)) a.push(['warn', 'Điện nước ' + r.unit + ' đến hạn ' + fmtD(r.due), vnd(N.utilAmount(r)), 'dien-nuoc']);
  return a;
}

// ---------- Modal ----------
let onOk = null;
function modal(title, body, ok, okLabel = 'Lưu') {
  $('sheet').oninput = null; $('mTitle').textContent = title; $('mBody').innerHTML = body; $('mErr').textContent = ''; onOk = ok;
  $('mOk').hidden = !ok; $('mOk').textContent = okLabel; $('modal').hidden = false; $('modal').dataset.lock = ''; $('sheet').querySelectorAll('[data-act=close]').forEach(b => b.hidden = false);
  setTimeout(() => ($('mBody').querySelector('input,select,textarea') || $('mOk')).focus(), 30);
}
function closeModal() { $('modal').hidden = true; onOk = null; if (stale) reload().catch(() => {}); }
$('sheet').addEventListener('submit', async e => { e.preventDefault(); if (!onOk) return closeModal(); const f = Object.fromEntries(new FormData($('sheet'))); $('sheet').querySelectorAll('input[type=checkbox]').forEach(c => f[c.name] = c.checked); const ok = $('mOk'); ok.disabled = true; let r; try { r = await onOk(f); } finally { ok.disabled = false; } if (typeof r === 'string') $('mErr').textContent = r; else { $('modal').dataset.lock = ''; closeModal(); } });
$('modal').addEventListener('click', e => { if (e.target.id === 'modal' && !$('modal').dataset.lock) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modal').hidden && !$('modal').dataset.lock) closeModal(); if (e.key === 'Enter' && e.target.matches('tr.click')) e.target.click(); });
const field = (name, label, type = 'text', val = '', o = {}) => type === 'select' ? `<label class="${o.full ? 'full' : ''}">${esc(label)}<select name="${name}" ${o.req ? 'required' : ''}>${o.options}</select></label>`
  : type === 'textarea' ? `<label class="full">${esc(label)}<textarea name="${name}">${esc(val)}</textarea></label>`
  : type === 'checkbox' ? `<label class="chk ${o.full ? 'full' : ''}"><input type="checkbox" name="${name}" ${val ? 'checked' : ''}> ${esc(label)}</label>`
  : `<label class="${o.full ? 'full' : ''}">${esc(label)}<input name="${name}" type="${type}" value="${esc(val)}" ${o.min != null ? `min="${o.min}"` : ''} ${o.step ? `step="${o.step}"` : ''} ${o.req ? 'required' : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}></label>`;
const num = v => Number(String(v || '').replace(/[^\d.-]/g, '')) || 0;

// ================= VIEWS =================
const V = {};

V['tong-quan'] = () => {
  const m = st.month, s = summary(m), prev = summary(ym(N.addMonths(m + '-01', -1)));
  const pct = (a, b) => b ? ((a - b) / Math.abs(b) * 100).toFixed(0) + '% so với tháng trước' : '';
  const inv = db.units.reduce((t, u) => t + (u.invest || 0), 0), rec = db.units.filter(u => u.invest).reduce((t, u) => t + Math.min(u.invest, recovered(u).v), 0);
  const rv = receivables().filter(r => r.first <= T).reduce((t, r) => t + r.left, 0), py = payables().reduce((t, r) => t + Math.max(0, r.left), 0);
  const occ = db.units.filter(u => db.bookings.some(b => N.isActive(b) && b.items.some(i => i.kind === 'room' && i.unit === u.id && i.from <= T && T < i.to))).length;
  const jm = db.jobs.filter(j => ym(j.date) === m && N.DONE.includes(j.status));
  const tk = N.ticketStock(db), stk = N.stock(db);
  const ms = months(4).map(x => ({ m: x, ...summary(x) })), max = Math.max(...ms.map(x => Math.max(x.revenue, x.cost)), 1);
  return `<div class="kpis">
    ${kpi('Doanh thu thuộc công ty ' + fmtM(m), tr(s.revenue), pct(s.revenue, prev.revenue), true)}
    ${kpi('Lợi nhuận quản trị', `<span class="${s.profit < 0 ? 'neg' : ''}">${tr(s.profit)}</span>`, 'sau lương nhàn rỗi và bộ máy ' + tr(s.idle + s.overhead), true)}
    ${kpi('Doanh số bán (gồm phần chủ nhà)', tr(s.sales), 'tiền phòng ủy thác không phải doanh thu công ty')}
    ${kpi('Vốn đầu tư / chưa thu hồi', tr(inv) + ' / ' + tr(inv - rec), Math.round(rec / inv * 100) + '% đã thu hồi')}
    ${kpi('Phải thu / phải trả', tr(rv) + ' / ' + tr(py), 'phải thu: khách đã/đang sử dụng; phải trả gồm cam kết vé')}
    ${kpi('Căn công ty thuê / nhận vận hành', db.units.filter(u => u.mode === 'Công ty thuê').length + ' / ' + db.units.filter(u => u.mode !== 'Công ty thuê').length, '')}
    ${kpi('Căn có khách / trống hôm nay', occ + ' / ' + (db.units.length - occ), '')}
    ${kpi('Nhân viên / đội thuê ngoài', db.staff.length + ' người / ' + db.teams.length + ' đội', '')}
    ${kpi('Dọn phòng / check-in-out', jm.filter(j => j.type === 'Dọn phòng').length + ' / ' + jm.filter(j => j.type !== 'Dọn phòng').length + ' lượt', 'đã hoàn thành trong kỳ')}
    ${kpi('Voucher khả dụng', tk.reduce((t, l) => t + Math.max(0, l.avail), 0) + ' vé', '')}
    ${kpi('Tồn voucher / vật tư', tr(tk.reduce((t, l) => t + Math.max(0, l.avail) * l.cost, 0)) + ' / ' + tr(db.items.reduce((t, i) => t + stk[i.id] * i.cost, 0)), 'theo giá vốn')}
  </div>
  <div class="grid2" style="margin-top:16px">
    <div class="card"><h2 style="font-size:17px">Doanh thu và chi phí 4 tháng</h2>
      <div class="legend"><span><i style="background:var(--sea)"></i>Doanh thu</span><span><i style="background:var(--coral)"></i>Chi phí</span></div>
      <div class="chart" style="--n:4">${ms.map(x => `<div class="col"><i style="height:${x.revenue / max * 100}%" title="Doanh thu ${tr(x.revenue)}"></i><i class="c" style="height:${Math.max(0, x.cost) / max * 100}%" title="Chi phí ${tr(x.cost)}"></i></div>`).join('')}</div>
      <div class="chart-x" style="--n:4">${ms.map(x => `<div><b style="color:var(--ink)">${fmtM(x.m)}</b><br>${tr(x.revenue)} / ${tr(x.cost)}</div>`).join('')}</div></div>
    <div class="card"><h2 style="font-size:17px;margin-bottom:10px">Cảnh báo</h2><div class="alerts">${alerts().map(([c, t, x, r]) => `<a class="alert ${c}" href="#${r}"><span style="flex:1">${esc(t)}</span><b class="mute" style="font-size:12px">${esc(x)}</b></a>`).join('') || '<div class="empty">Không có cảnh báo.</div>'}</div></div>
  </div>
  ${sec('Hiệu quả từng căn — ' + fmtM(m), 'Căn công ty: lợi nhuận sau tiền thuê phân bổ theo ngày (kể cả ngày trống). Căn nhận vận hành: phần đóng góp của công ty.', table(
    [{ h: 'Căn' }, { h: 'Hình thức' }, { h: 'Công suất', n: 1 }, { h: 'Doanh thu phòng', n: 1 }, { h: 'Lợi nhuận / đóng góp', n: 1 }],
    db.units.map(u => { const r = pl(u.id, m); return [esc(u.id) + ' <span class="mute">' + esc(u.type) + '</span>', esc(u.mode), r.occ + '/' + r.dim, money(r.revenue), `<span class="${r.profit < 0 ? 'neg' : 'pos'}">${money(r.profit)}</span>`]; })))}`;
};

function cellState(b) { return { 'Hoàn thành': 's-done', 'Đang sử dụng': 's-use', 'Xác nhận': 's-sold', 'Giữ chỗ': 's-hold', 'Chờ thanh toán': 's-hold', 'Báo giá': 's-quote' }[b.status] || 's-sold'; }
function calendar(masked) {
  const m = st.month, dim = N.daysInMonth(m), days = Array.from({ length: dim }, (_, i) => m + '-' + String(i + 1).padStart(2, '0'));
  const wd = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const rows = db.units.map(u => {
    const cells = days.map(d => {
      if (u.status === 'Bảo trì') return `<td><button type="button" class="s-mt" title="${u.id} bảo trì" disabled>BT</button></td>`;
      const hit = db.bookings.find(b => (N.isActive(b) || b.status === 'Báo giá') && b.items.some(i => i.kind === 'room' && i.unit === u.id && i.from <= d && d < i.to));
      if (hit) { const it = hit.items.find(i => i.kind === 'room' && i.unit === u.id); const start = it.from === d;
        return masked ? `<td><button type="button" class="s-sold" title="Đã bán" disabled>●</button></td>`
          : `<td><button type="button" class="${cellState(hit)}" data-act="bk-open" data-id="${hit.id}" title="${esc(hit.id + ' · ' + (hit.guest || '') + ' · ' + hit.status)}">${start ? esc((hit.guest || '').split(' ').pop()) : ''}</button></td>`; }
      const p = N.nightPrice(db, u, d, masked ? 'ctv' : 'le');
      return `<td><button type="button" data-act="cal-new" data-u="${u.id}" data-d="${d}" title="${u.id} ${fmtD(d)} trống · ${vnd(p)}">${Math.round(p / 1e5) / 10}</button></td>`;
    }).join('');
    return `<tr><th class="u">${esc(u.id)}<br><span class="mute" style="font-weight:400;font-size:11px">${esc(u.type)} · ${u.mode === 'Công ty thuê' ? 'Cty' : 'Ủy thác'}</span></th>${cells}</tr>`;
  }).join('');
  return `<div class="legend"><span><i style="background:var(--card);box-shadow:inset 0 0 0 1px var(--line)"></i>Trống (số = giá ${masked ? 'CTV' : 'lẻ'}, triệu/đêm)</span>${masked ? '<span><i style="background:#0b5563"></i>Đã bán</span>' : '<span><i style="background:#f0b45a"></i>Giữ chỗ</span><span><i style="background:#0b5563"></i>Xác nhận</span><span><i style="background:#2c8f86"></i>Đang ở</span><span><i style="background:#8aa9ad"></i>Hoàn thành</span><span><i style="background:#ffd9cf"></i>Báo giá</span>'}<span><i style="background:repeating-linear-gradient(45deg,#c9d2d4 0 4px,#e3e8e9 4px 8px)"></i>Bảo trì</span></div>
  <div class="scroll"><table class="cal"><thead><tr><th class="u">Căn</th>${days.map(d => `<th class="${d === T ? 'today' : N.isWeekend(d) ? 'we' : ''}">${+d.slice(8)}<br>${wd[N.dow(d)]}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
V['lich-phong'] = () => `<div class="bar"><p class="sp mute" style="margin:0">Bấm ô trống để tạo booking hoặc giữ phòng; bấm ô đã bán để xem booking. Đổi tháng ở ô "Kỳ báo cáo".</p><button class="btn" data-act="bk-new">+ Tạo booking</button></div>${calendar(false)}`;

V['booking'] = () => {
  const f = st.filter.bk || { q: '', s: '' };
  const list = db.bookings.filter(b => (!f.s || b.status === f.s) && (!f.q || (b.id + ' ' + (b.guest || '') + ' ' + cust(b.customer).name + ' ' + b.items.map(i => i.unit || i.product).join(' ')).toLowerCase().includes(f.q.toLowerCase())))
    .sort((a, b) => (b.items[0].from || b.items[0].date).localeCompare(a.items[0].from || a.items[0].date)).slice(0, 150);
  return `<div class="bar"><label class="f"><span>Tìm mã, khách, căn</span><input id="bkq" value="${esc(f.q)}" placeholder="VD: BK-000128, ALC-01"></label>
    <label class="f"><span>Trạng thái</span><select id="bks">${opt('', 'Tất cả', f.s)}${['Báo giá', 'Giữ chỗ', 'Chờ thanh toán', 'Xác nhận', 'Đang sử dụng', 'Hoàn thành', 'Hủy', 'Hoàn tiền'].map(s => opt(s, s, f.s)).join('')}</select></label>
    <span class="sp"></span><button class="btn" data-act="bk-new">+ Tạo booking</button></div>
  <p class="mute" style="font-size:13px;margin:0 0 8px">Hiển thị ${list.length} booking gần nhất. Một booking có thể gồm phòng, vé du thuyền và phụ thu; giá được chốt tại thời điểm xác nhận.</p>
  ${table([{ h: 'Mã' }, { h: 'Khách' }, { h: 'Sản phẩm' }, { h: 'Ngày' }, { h: 'Tổng', n: 1 }, { h: 'Đã thu', n: 1 }, { h: 'Còn thu', n: 1 }, { h: 'Trạng thái' }],
    list.map(b => { const t = N.bkTotal(b), p = N.bkPaid(b); const r = b.items.find(i => i.kind === 'room');
      return Object.assign([esc(b.id), esc(b.guest || cust(b.customer).name) + `<br><span class="mute" style="font-size:12px">${esc(GROUP[b.group] || '')} · ${esc(b.source || '')}${b.seller ? ' · NV ' + esc(staffName(b.seller)) : ''}</span>`,
        b.items.map(i => i.kind === 'room' ? esc(i.unit) + ' · ' + i.nights.length + ' đêm' : esc(db.ticketProducts.find(p => p.id === i.product)?.name.split(' — ')[0]) + ' × ' + i.qty).join('<br>'),
        r ? fmtD(r.from) + ' → ' + fmtD(r.to) : fmtD(b.items[0].date), money(t), money(p), `<span class="${t - p > 0 ? 'neg' : ''}">${money(t - p)}</span>`, badge(b.status)], { _click: 'bk-open', _id: b.id }); }), { empty: 'Không có booking phù hợp.' })}`;
};

function bookingForm(pre = {}) {
  const sellable = db.units.filter(u => u.status !== 'Bảo trì');
  const ctv = st.role === 'ctv';
  const c0 = ctv ? st.who : (pre.customer || 'KH001');
  const from = pre.from || T, to = pre.to || addDays(from, 1);
  const body = `<div class="fg">
    ${ctv ? `<input type="hidden" name="customer" value="${esc(c0)}">` : field('customer', 'Khách hàng / kênh', 'select', '', { options: db.customers.map(c => opt(c.id, c.name + ' · ' + GROUP[c.group], c0)).join('') })}
    ${field('guest', 'Tên khách lưu trú', 'text', pre.guest || '', { req: 1 })}
    ${field('phone', 'Điện thoại', 'tel', pre.phone || '')}
    ${ctv ? '' : field('group', 'Nhóm giá', 'select', '', { options: Object.entries(GROUP).map(([k, v]) => opt(k, v, cust(c0).group)).join('') })}
    ${field('unit', 'Căn', 'select', '', { options: opt('', '— Không đặt phòng —', '') + sellable.map(u => opt(u.id, u.id + ' · ' + u.type + ' · ' + u.building, pre.unit)).join('') })}
    ${ctv ? '' : ['unit2', 'unit3'].map((n, k) => field(n, 'Căn thêm ' + (k + 1) + ' (cùng ngày)', 'select', '', { options: opt('', '— Không —', '') + sellable.map(u => opt(u.id, u.id + ' · ' + u.type, '')).join('') })).join('')}
    ${field('from', 'Nhận phòng', 'date', from)}${field('to', 'Trả phòng', 'date', to)}
    ${field('tprod', 'Vé du thuyền', 'select', '', { options: opt('', '— Không —', '') + db.ticketProducts.map(p => opt(p.id, p.name, pre.tprod)).join('') })}
    ${field('tqty', 'Số vé', 'number', pre.tqty || 2, { min: 1 })}${field('tdate', 'Ngày đi tàu', 'date', pre.tdate || to)}
    ${ctv ? '' : field('seller', 'Nhân viên chốt booking', 'select', '', { options: staffOpts(pre.seller) })}${ctv ? '' : field('finder', 'Nhân viên tìm kiếm khách', 'select', '', { options: staffOpts(pre.finder, '— Như người chốt —') })}
    ${ctv ? '' : field('lead', 'Nguồn khách hàng', 'select', '', { options: Object.entries(LEADS).map(([k, v]) => opt(k, v, pre.lead || defLead(cust(c0).group, true))).join(''), full: 1 })}
    ${ctv ? '' : field('manual', 'Giá phòng/đêm chỉnh tay (để trống = theo bảng giá)', 'number', '', { min: 0, step: 10000 })}
    ${field('adults', 'Số người lớn', 'number', pre.adults || 2, { min: 1 })}${field('children', 'Số trẻ em', 'number', pre.children || 0, { min: 0 })}
    ${ctv ? '' : field('approved', 'Giám đốc đã duyệt bán dưới giá sàn', 'checkbox', false, { full: 1 })}
    ${ctv ? '' : field('roomDepReq', 'Cọc giữ phòng yêu cầu (trống = ' + N.depSettings(db).roomPct + '% giá trị)', 'number', '', { min: 0, step: 10000 })}${ctv ? '' : field('assetDepReq', 'Cọc đảm bảo tài sản yêu cầu (trống = theo loại căn)', 'number', '', { min: 0, step: 100000 })}
    ${field('deposit', 'Thu cọc giữ phòng ngay', 'number', 0, { min: 0, step: 10000 })}${ctv ? '' : field('adeposit', 'Thu cọc tài sản ngay', 'number', 0, { min: 0, step: 100000 })}${field('account', 'Tài khoản / quỹ nhận tiền', 'select', '', { options: accList().map(x => opt(x, x)).join('') })}${ctv ? '' : field('doc', 'Số chứng từ thu', 'text', '')}
    ${ctv ? `<input type="hidden" name="status" value="Giữ chỗ">` : field('status', 'Trạng thái', 'select', '', { options: ['Báo giá', 'Giữ chỗ', 'Chờ thanh toán', 'Xác nhận'].map(x => opt(x, x, pre.status || 'Xác nhận')).join('') })}
    ${field('note', 'Ghi chú', 'textarea', pre.note || '')}</div>${ctv ? '' : '<h3 style="font-size:14px;margin:12px 0 4px">Phụ thu &amp; dịch vụ bổ sung</h3><div id="bkSur"></div><button type="button" class="btn ghost sm" id="bkSurAdd">+ Thêm phụ thu</button>'}<div class="quote" id="bkQuote">…</div>`;
  st._surN = 0;
  modal(ctv ? 'Gửi yêu cầu giữ phòng' : 'Tạo booking', body, f => saveBooking(f), ctv ? 'Gửi yêu cầu' : 'Tạo booking');
  const upd = e => { const sh = $('sheet'); if (e && e.target && ['customer', 'group'].includes(e.target.name) && sh.lead) { const g = e.target.name === 'customer' ? cust(e.target.value).group : e.target.value; sh.lead.value = defLead(g, true); if (e.target.name === 'customer' && sh.group) sh.group.value = cust(e.target.value).group; }
    const f = Object.fromEntries(new FormData(sh)); const q = quoteForm(f); $('bkQuote').innerHTML = q.html; const sg = $('surSuggest'); if (sg) sg.onclick = () => addSur({ code: 'PT-03', persons: q.extra, nights: q.rooms[0] ? q.rooms[0].nights.length : 1, ref: '0' }); };
  const curItems = () => { const q = quoteForm(Object.fromEntries(new FormData($('sheet')))); return [...q.rooms, q.tick].filter(Boolean).map((i, k) => ({ ...i, uid: k })); }, curGroup = () => { const f = Object.fromEntries(new FormData($('sheet'))); return f.group || cust(f.customer).group || 'le'; };
  const addSur = pre => { const box = $('bkSur'), tmp = document.createElement('div'); tmp.innerHTML = surRow(st._surN, curItems(), curGroup(), pre || {}); box.appendChild(tmp.firstElementChild); st._surN++; upd(); };
  if ($('bkSurAdd')) { $('bkSurAdd').onclick = () => addSur(); surWire('bkSur', curItems, curGroup); }
  $('sheet').oninput = upd; upd();
}
function quoteForm(f) {
  const g = f.group || cust(f.customer).group || 'le', lines = [], warn = [];
  let total = 0, room = null, tick = null; const rooms = [];
  for (const uid of [...new Set([f.unit, f.unit2, f.unit3].filter(Boolean))]) {
    const u = U(uid);
    if (!f.from || !f.to || f.to <= f.from) warn.push('Ngày trả phòng phải sau ngày nhận phòng.');
    else {
      const q = N.quoteStay(db, u, f.from, f.to, g);
      if (num(f.manual)) q.nights.forEach(n => n.p = num(f.manual)), q.total = q.nights.reduce((s, n) => s + n.p, 0);
      const below = q.nights.filter(n => n.p < N.floorPrice(db, u, n.d));
      if (below.length) warn.push(`Giá dưới giá sàn ${below.length} đêm (sàn ${vnd(N.floorPrice(db, u, below[0].d))}) — cần giám đốc duyệt.`);
      const ov = N.overlap(db, u.id, f.from, f.to); if (ov) warn.push(`Trùng lịch với ${ov.id} (${ov.status}) — không thể bán trùng.`);
      room = { kind: 'room', unit: u.id, from: f.from, to: f.to, nights: q.nights, amount: q.total, below: below.length, ov }; rooms.push(room);
      total += q.total; lines.push(`${u.id}: ${q.nights.length} đêm · ${q.nights.map(n => money(n.p)).join(' + ')} = <b style="font-size:inherit">${vnd(q.total)}</b>`);
    }
  }
  if (f.tprod) {
    const qty = Math.max(1, num(f.tqty)), price = N.ticketPrice(db, f.tprod, g), lot = N.pickLot(db, f.tprod, qty, f.tdate);
    if (!lot) warn.push('Không đủ voucher còn hạn cho ngày đi tàu đã chọn.');
    tick = { kind: 'ticket', product: f.tprod, date: f.tdate, qty, price, amount: qty * price, lot: lot?.id };
    total += tick.amount; lines.push(`${esc(db.ticketProducts.find(p => p.id === f.tprod).name)}: ${qty} × ${money(price)} = <b style="font-size:inherit">${vnd(tick.amount)}</b>${lot ? ` <span class="mute">(lô ${lot.id}, HSD ${fmtD(lot.expiry)})</span>` : ''}`);
  }
  const items0 = [...rooms, tick].filter(Boolean).map((i, k) => ({ ...i, uid: k })), SR = st._surN ? surReadRows(f, st._surN, items0, g) : { lines: [] };
  if (SR.err) warn.push(SR.err); const surL = SR.lines || []; for (const l of surL) { lines.push(`Phụ thu ${esc(l.name)}: ${(N.SUR_UNITS[l.unit] || ['qty']).map(k => l[k]).join(' × ')} ${esc(l.unit)} × ${money(l.price)} = <b style="font-size:inherit">${vnd(l.amount)}</b>${l.status === 'Chờ duyệt' ? ' <span class="b warn">chờ giám đốc duyệt, chưa tính vào tổng</span>' : ''}`); if (l.status !== 'Chờ duyệt') total += l.amount; }
  let extra = 0; if (rooms.length) { const pol = unitPol(U(rooms[0].unit)), gu = num(f.adults || 0) + num(f.children || 0), max = rooms.reduce((t, r) => t + unitPol(U(r.unit)).maxGuests, 0), std = rooms.reduce((t, r) => t + unitPol(U(r.unit)).stdAdults, 0);
    if (gu > max) warn.push(`Số khách ${gu} vượt sức chứa tối đa ${max}: không xác nhận được booking (chỉ lưu báo giá).`);
    else if (num(f.adults || 0) > std) { extra = num(f.adults) - std; if (!surL.some(l => l.code === 'PT-03')) lines.push(`<span class="neg">Vượt ${extra} người lớn so với tiêu chuẩn ${std}.</span> <button type="button" class="btn sm ghost" id="surSuggest">Thêm phụ thu quá người</button>`); }
    if (num(f.children || 0) > rooms.reduce((t, r) => t + unitPol(U(r.unit)).stdChildren, 0) && pol.kids) lines.push('<span class="mute">Chính sách trẻ em: ' + esc(pol.kids) + '</span>'); }
  room = rooms[0] || null;
  let commHtml = '';
  if (rooms.length || tick) { const tb = { id: '_new', group: g, items: [...rooms, tick].filter(Boolean), roomDepReq: String(f.roomDepReq || '').trim() !== '' ? num(f.roomDepReq) : undefined, assetDepReq: String(f.assetDepReq || '').trim() !== '' ? num(f.assetDepReq) : undefined, surcharges: (SR.lines || []).filter(l => l.status === 'Hiệu lực') }; const pol = N.cancelPolicyFor(db, tb);
    commHtml += `<br>Cọc giữ phòng yêu cầu ${vnd(N.roomDepReq(db, tb))}${st.role !== 'ctv' ? ' · cọc tài sản ' + vnd(N.assetDepReq(db, tb)) : ''} · chính sách hủy: ${esc(pol ? pol.name : 'chưa có')}`; }
  if (st.role !== 'ctv' && (rooms.length || tick)) { const tb = { id: '_new', seller: f.seller, lead: f.lead, group: g, createdAt: T, items: [...rooms, tick].filter(Boolean) }; const cl = N.commCalc(db, tb);
    commHtml += f.seller ? `<br>Hoa hồng dự kiến cho ${esc(staffName(f.seller))}: <b style="font-size:inherit">${vnd(cl.reduce((t, l) => t + l.amount, 0))}</b> <span class="mute">(${[...new Set(cl.map(l => l.policyName))].map(esc).join('; ')})</span>` : '<br><span class="mute">Chưa chọn nhân viên chốt booking: không phát sinh hoa hồng.</span>'; }
  const html = `${lines.join('<br>') || '<span class="mute">Chọn căn hoặc vé để báo giá.</span>'}<br>Nhóm giá: ${esc(GROUP[g])} · Tổng: <b>${vnd(total)}</b>${num(f.deposit) ? ` · Còn thu ${vnd(total - num(f.deposit))}` : ''}${commHtml}${warn.length ? `<div class="neg" style="margin-top:6px">${warn.map(esc).join('<br>')}</div>` : ''}`;
  return { html, room, rooms, tick, total, g, warn, surL, extra, surErr: SR.err, overCap: warn.some(w => w.includes('vượt sức chứa')) };
}
function saveBooking(f) {
  if (!f.guest.trim()) return 'Nhập tên khách.';
  const q = quoteForm(f);
  if (!q.room && !q.tick) return 'Chọn ít nhất một căn hoặc vé.';
  if (f.unit && (!f.from || f.to <= f.from)) return 'Ngày trả phòng phải sau ngày nhận phòng.';
  for (const r of q.rooms) if (r.ov) return `Căn ${r.unit} đã có booking ${r.ov.id} trong khoảng ngày này.`;
  if (q.tick && !q.tick.lot) return 'Không đủ voucher còn hạn.';
  if (q.rooms.some(r => r.below) && !f.approved) return 'Giá dưới giá sàn: cần tích "Giám đốc đã duyệt".';
  if (q.surErr) return q.surErr;
  if (q.overCap && f.status !== 'Báo giá') return 'Số khách vượt sức chứa tối đa của căn: chỉ lưu được ở trạng thái Báo giá.';
  const items = [...q.rooms, q.tick].filter(Boolean).map(i => { const o = { ...i }; delete o.below; delete o.ov; return o; });
  const c = cust(f.customer);
  const b = { id: nextId('BK-', db.bookings, 6), customer: f.customer, guest: f.guest.trim(), phone: f.phone, group: q.g, source: st.role === 'ctv' ? 'Cổng CTV' : c.id === 'OTA' ? 'OTA' : c.group === 'le' ? 'Trực tiếp' : 'CTV/đối tác', items, payments: [], status: f.status, createdAt: T, surcharge: 0, surcharges: q.surL || [], adults: num(f.adults), children: num(f.children), note: f.note, commission: c.commission ? Math.round(q.rooms.reduce((t, r) => t + r.amount, 0) * c.commission) : 0, approvedBelow: !!f.approved };
  if (st.role !== 'ctv' && f.seller) { b.seller = f.seller; b.finder = f.finder || f.seller; b.lead = f.lead || defLead(q.g, true); } else if (st.role !== 'ctv') b.lead = f.lead === 'tu-tim' ? 'phan-giao' : (f.lead || undefined);
  b.items.forEach((i, k) => i.uid = k);
  if (String(f.roomDepReq || '').trim() !== '') b.roomDepReq = num(f.roomDepReq); if (String(f.assetDepReq || '').trim() !== '') b.assetDepReq = num(f.assetDepReq);
  b.cancelPolicy = N.cancelPolicyFor(db, b) || undefined;
  if (num(f.deposit) > 0) b.payments.push(newPay('room', num(f.deposit), f, 'Cọc giữ phòng'));
  if (num(f.adeposit) > 0) b.payments.push(newPay('asset', num(f.adeposit), f, 'Cọc đảm bảo tài sản'));
  db.bookings.push(b);
  for (const r of q.rooms) for (const [type, date, time] of [['Check-in', r.from, '14:00'], ['Check-out', r.to, '12:00'], ['Dọn phòng', r.to, '12:30']]) db.jobs.push({ id: nextId('PV-', db.jobs, 5), unit: r.unit, booking: b.id, type, date, time, status: 'Chờ', source: 'none' });
  log('Tạo booking', b.id + ' · ' + b.guest + ' · ' + vnd(N.bkTotal(b)));
  commit('Đã tạo ' + b.id + (q.rooms.length ? ' và lịch check-in/out, dọn phòng' : ''));
}
function bookingDetail(id) {
  const b = db.bookings.find(x => x.id === id); if (!b) return;
  const t = N.bkTotal(b), p = N.bkPaid(b);
  const mine = st.role !== 'ctv' || b.customer === st.who;
  if (!mine) return toast('Booking này không thuộc tài khoản của bạn.');
  const body = `<div class="kv"><span>Khách</span><b>${esc(b.guest)} ${b.phone ? '· ' + esc(b.phone) : ''}</b><span>Kênh / nhóm giá</span><span>${esc(cust(b.customer).name)} · ${esc(GROUP[b.group])}</span><span>Trạng thái</span><span>${badge(b.status)}</span></div>
    <h3 style="font-size:15px;margin:14px 0 6px">Sản phẩm</h3>
    ${table([{ h: 'Sản phẩm' }, { h: 'Chi tiết' }, { h: 'Thành tiền', n: 1 }], b.items.map(i => i.kind === 'room' ? [esc(i.unit) + ' · ' + esc(U(i.unit).type), fmtD(i.from) + ' → ' + fmtD(i.to) + ' · ' + i.nights.length + ' đêm', money(i.amount)] : [esc(db.ticketProducts.find(x => x.id === i.product)?.name), i.qty + ' vé · ' + fmtD(i.date) + (seeCost() ? ' · lô ' + i.lot : ''), money(i.amount)]).concat(b.surcharge ? [['Phụ thu (ghi tổng, dữ liệu cũ)', '', money(b.surcharge)]] : []).concat(N.surTotal(b) ? [['Phụ thu & dịch vụ bổ sung', (b.surcharges || []).filter(N.surOk).length + ' khoản (chi tiết bên dưới)', money(N.surTotal(b))]] : []), { foot: ['Tổng', '', money(t)], stack: false })}
    ${surSection(b)}
    ${st.role === 'ctv' ? `<p style="margin:8px 0 0">Đã thu ${vnd(p)} · còn thu <b class="${t - p > 0 ? 'neg' : ''}">${vnd(t - p)}</b></p>` : depSummary(b)}
    <h3 style="font-size:15px;margin:14px 0 6px">Chứng từ thu, hoàn tiền</h3>
    ${table([{ h: 'Ngày' }, { h: 'Loại' }, { h: 'Nội dung' }, { h: 'Tài khoản / quỹ' }, { h: 'Người thu' }, { h: 'Chứng từ' }, { h: 'Số tiền', n: 1 }], (b.payments || []).map(x => [fmtD(x.date), esc({ room: 'Tiền phòng', asset: 'Cọc tài sản', claim: 'Đền bù, phụ thu' }[N.ptype(x)]), esc(x.note || '') + (x.transfer ? ' <span class="b mute">chuyển cọc</span>' : ''), esc(x.transfer ? '—' : accOf(x)), esc(x.by || ''), esc(x.doc || ''), `<span class="${x.amount < 0 ? 'neg' : ''}">${money(x.amount)}</span>`]), { empty: 'Chưa thu tiền.', stack: false })}
    ${(b.checkins || []).length || (b.checkouts || []).length ? '<p class="mute" style="font-size:12px">' + (b.checkins || []).map(c => 'Check-in ' + esc(c.unit) + ' ' + new Date(c.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) + ' · ' + esc(c.by) + (c.pre.length ? ' · ' + c.pre.length + ' hư hỏng/thiếu sẵn' : '')).concat((b.checkouts || []).map(c => 'Check-out ' + esc(c.unit) + ' ' + new Date(c.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) + ' · ' + esc(c.by) + (c.claim ? ' · phiếu ' + esc(c.claim) : ' · tài sản đầy đủ'))).join('<br>') + '</p>' + (b.checkins || []).map(c => thumbs(c.photos)).join('') : ''}
    ${st.role === 'ctv' ? '' : `<div class="bar" style="flex-wrap:wrap;margin-top:10px">${N.isActive(b) || b.status === 'Báo giá' ? `<button class="btn ghost" data-act="bk-cancel" data-id="${esc(b.id)}">Hủy booking</button><button class="btn ghost" data-act="bk-move" data-id="${esc(b.id)}">Đổi ngày / đổi căn</button>` : ''}<button class="btn ghost" data-act="bk-pay" data-id="${esc(b.id)}">Thu tiền</button>${PAYR() ? `<button class="btn ghost" data-act="bk-refund" data-id="${esc(b.id)}">Hoàn tiền</button>` : ''}${PAYR() && !N.isActive(b) && N.roomBalance(b) > 0 ? `<button class="btn ghost" data-act="bk-transfer" data-id="${esc(b.id)}">Chuyển cọc sang booking khác</button>` : ''}</div>`}
    ${st.role === 'ctv' ? '' : bkCommSection(b)}
    ${st.role === 'ctv' ? '' : `<div class="fg" style="margin-top:14px">${field('status', 'Đổi trạng thái', 'select', '', { options: ['Báo giá', 'Giữ chỗ', 'Chờ thanh toán', 'Xác nhận', 'Đang sử dụng', 'Hoàn thành'].concat(['Hủy', 'Hoàn tiền'].includes(b.status) ? [b.status] : []).map(x => opt(x, x, b.status)).join('') })}</div>
    <p class="mute" style="font-size:12px;margin:8px 0 0">Số tiền đã thu tổng hợp từ chứng từ, không sửa trực tiếp; điều chỉnh bằng phiếu thu / hoàn mới. Hủy booking dùng nút "Hủy booking" để áp chính sách hủy.</p>`}`;
  modal(b.id, body, st.role === 'ctv' ? null : f => {
    if (PAYR() && 'cSeller' in f) { const nv = { seller: f.cSeller || undefined, finder: f.cSeller ? (f.cFinder || f.cSeller) : undefined, lead: f.cLead, commOverride: String(f.cOver).trim() === '' ? undefined : num(f.cOver), commNote: f.cNote.trim() || undefined };
      if (nv.commOverride != null && nv.commOverride < 0) return 'Mức hoa hồng không được âm.'; if (nv.commOverride != null && !nv.commNote) return 'Ghi lý do khi duyệt mức hoa hồng riêng.';
      const ch = ['seller', 'finder', 'lead', 'commOverride', 'commNote'].filter(k => (b[k] ?? '') !== (nv[k] ?? '')); if (ch.length) { b.commHistory = (b.commHistory || []).concat([{ at: new Date().toISOString(), user: who(), from: Object.fromEntries(ch.map(k => [k, b[k] ?? ''])), to: Object.fromEntries(ch.map(k => [k, nv[k] ?? ''])) }]); for (const k of ch) { if (nv[k] === undefined) delete b[k]; else b[k] = nv[k]; } log('Sửa hoa hồng booking', b.id + ' · ' + ch.join(', ')); } }
    if (f.status !== b.status) {
      if (['Giữ chỗ', 'Chờ thanh toán', 'Xác nhận', 'Đang sử dụng'].includes(f.status) && ['Báo giá', 'Hủy', 'Hoàn tiền'].includes(b.status)) { for (const r of b.items.filter(i => i.kind === 'room')) { const ov = N.overlap(db, r.unit, r.from, r.to, b.id); if (ov) return 'Không thể kích hoạt: trùng lịch ' + r.unit + ' với ' + ov.id + '.'; } }
      log('Đổi trạng thái', b.id + ': ' + b.status + ' → ' + f.status); b.status = f.status;
      if (N.isActive(b) && !b.cancelPolicy) { b.items.forEach((i, k) => { if (i.uid == null) i.uid = k; }); const pol = N.cancelPolicyFor(db, b); if (pol) b.cancelPolicy = pol; }
      if (['Hủy', 'Hoàn tiền'].includes(f.status)) db.jobs.filter(j => j.booking === b.id && !N.DONE.includes(j.status)).forEach(j => j.status = 'Hủy');
      if (['Giữ chỗ', 'Chờ thanh toán', 'Xác nhận'].includes(f.status) && !db.jobs.some(j => j.booking === b.id && j.status !== 'Hủy')) { for (const r of b.items.filter(i => i.kind === 'room')) for (const [type, date, time] of [['Check-in', r.from, '14:00'], ['Check-out', r.to, '12:00'], ['Dọn phòng', r.to, '12:30']]) db.jobs.push({ id: nextId('PV-', db.jobs, 5), unit: r.unit, booking: b.id, type, date, time, status: 'Chờ', source: 'none' }); }
    }
    commit('Đã cập nhật ' + b.id);
  });
}

V['bang-gia'] = () => {
  const ro = !['gd', 'sale'].includes(st.role);
  const inp = (g, k, i) => `<input type="number" step="10000" min="0" data-pg="${g.id}" data-k="${k}" data-i="${i}" value="${g[k][i]}" ${ro ? 'disabled' : ''} style="min-width:110px">`;
  return `${table([{ h: 'Nhóm giá' }, { h: 'Thấp điểm · ngày thường', n: 1 }, { h: 'Thấp điểm · T6, T7', n: 1 }, { h: 'Cao điểm · ngày thường', n: 1 }, { h: 'Cao điểm · T6, T7', n: 1 }],
      db.priceGroups.map(g => [esc(g.name), inp(g, 'low', 0), inp(g, 'low', 1), inp(g, 'high', 0), inp(g, 'high', 1)]))}
    <div class="bar" style="margin-top:10px"><p class="sp mute" style="margin:0;font-size:13px">Giá trên là giá Studio/đêm. Loại căn khác nhân hệ số: ${Object.entries(N.TYPE_MULT).map(([k, v]) => k + ' ×' + v).join(', ')}. Giá sàn = 90% giá đối tác chiến lược; bán dưới sàn phải được giám đốc duyệt. Cao điểm: 24/12–01/01, 28/04–04/05, 01/06–31/08, 01–02/09.</p>${ro ? '' : '<button class="btn" data-act="pg-save">Lưu bảng giá</button>'}</div>
    ${sec('Giá vé du thuyền', '', table([{ h: 'Sản phẩm' }, { h: 'Khách lẻ', n: 1 }, { h: 'CTV / đại lý', n: 1 }, { h: 'Đối tác chiến lược', n: 1 }], db.ticketProducts.map(p => [esc(p.name), money(p.prices.le), money(p.prices.ctv), money(p.prices.dt)])))}
    ${sec('Giá thực tế theo căn tuần này', 'Bảng giá đã nhân hệ số loại căn, ngày cuối tuần và mùa.', table([{ h: 'Căn' }, ...Array.from({ length: 7 }, (_, i) => ({ h: fmtD(addDays(T, i)).slice(0, 5), n: 1 }))], db.units.map(u => [esc(u.id) + ' <span class="mute">' + u.type + '</span>', ...Array.from({ length: 7 }, (_, i) => money(N.nightPrice(db, u, addDays(T, i), 'le')))])))}`;
};

V['ve'] = () => {
  const lots = N.ticketStock(db);
  const sold = {}; for (const b of db.bookings) if (N.isActive(b)) for (const i of b.items) if (i.kind === 'ticket') { sold[i.lot] = sold[i.lot] || { rev: 0 }; sold[i.lot].rev += i.amount; }
  const c = db.ticketContracts[0];
  const cs = db.ticketContracts.map(c => { const due = c.parts.reduce((s, p) => s + p.due, 0), paid = c.parts.reduce((s, p) => s + p.paid, 0), rec = c.parts.reduce((s, p) => s + p.received, 0); return { c, due, paid, rec, recVal: rec * c.price, pre: Math.max(0, paid - rec * c.price) }; });
  const x = cs[0];
  return `<div class="kpis">${kpi('Hợp đồng ' + c.id, c.qty + ' vé × ' + money(c.price), vnd(x.due), true)}${kpi('Đã thanh toán', Math.round(x.paid / x.due * 100) + '%', vnd(x.paid) + ' · còn cam kết ' + vnd(x.due - x.paid))}${kpi('Đã nhận vé', Math.round(x.rec / c.qty * 100) + '%', x.rec + ' vé · chưa nhận ' + (c.qty - x.rec))}${kpi('Giá trị vé đã nhận', tr(x.recVal), 'ứng trước chưa nhận vé ' + tr(x.pre))}${kpi('Voucher khả dụng', lots.reduce((s, l) => s + Math.max(0, l.avail), 0) + ' vé', 'quỹ vé ≠ sức chứa chuyến tàu')}</div>
  ${sec('Các đợt thanh toán và nhận vé', 'Phiếu thanh toán và phiếu nhập vé độc lập: có thể trả 100% mà chưa nhận đủ vé.', table([{ h: 'Đợt' }, { h: 'Hạn' }, { h: 'Phải trả', n: 1 }, { h: 'Đã trả', n: 1 }, { h: 'Vé thực nhận', n: 1 }, { h: '' }],
    c.parts.map((p, k) => [p.n, fmtD(p.date), money(p.due), money(p.paid), p.received, seeCost() ? `${p.paid < p.due ? `<button class="btn sm" data-act="tk-pay" data-id="${k}">Thanh toán</button> ` : ''}<button class="btn sm ghost" data-act="tk-recv" data-id="${k}">Nhận vé</button>` : '']),
    { foot: ['Tổng', '', money(x.due), money(x.paid), x.rec, ''] }))}
  ${sec('Lô voucher', 'Mỗi vé truy xuất về hợp đồng/lô, không ghi đè giá vốn cũ. Bán ưu tiên lô hạn gần.', table([{ h: 'Lô' }, { h: 'Sản phẩm' }, { h: 'Nguồn' }, { h: 'Đã nhận', n: 1 }, { h: 'Đã bán', n: 1 }, { h: 'Khả dụng', n: 1 }, ...(seeCost() ? [{ h: 'Giá vốn/vé', n: 1 }, { h: 'Doanh thu', n: 1 }, { h: 'Lãi gộp', n: 1 }, { h: 'Giá trị tồn', n: 1 }] : []), { h: 'Hạn dùng' }],
    lots.map(l => { const rev = sold[l.id]?.rev || 0; const exp = l.expiry < T ? 'bad' : l.expiry <= addDays(T, 30) ? 'warn' : 'ok';
      return [esc(l.id), esc(db.ticketProducts.find(p => p.id === l.product)?.name), esc(l.contract), l.received, l.sold, `<b>${l.avail}</b>`, ...(seeCost() ? [money(l.cost), money(rev), money(rev - l.sold * l.cost), money(Math.max(0, l.avail) * l.cost)] : []), `<span class="b ${exp}">${fmtD(l.expiry)}</span>`]; })))}`;
};

V['can-ho'] = () => `<div class="bar"><p class="sp mute" style="margin:0">Mỗi căn có một mã duy nhất; lưu nhiều hợp đồng nối tiếp và giữ lịch sử khi đổi hình thức kinh doanh.</p>${['gd', 'vh'].includes(st.role) ? '<button class="btn" data-act="unit-new">+ Thêm căn</button>' : ''}</div>
  ${table([{ h: 'Mã căn' }, { h: 'Tòa / khu' }, { h: 'Loại' }, { h: 'Khách TC', n: 1 }, { h: 'Hình thức' }, { h: 'Chủ nhà' }, { h: 'Hợp đồng' }, { h: 'Phụ trách' }, { h: 'Trạng thái' }],
    db.units.map(u => { const c = db.contracts.find(x => x.unit === u.id) || db.ownerContracts.find(x => x.unit === u.id);
      return Object.assign([`<b>${esc(u.id)}</b>`, esc(u.building), esc(u.type), u.guests, esc(u.mode), esc(owner(u.owner).name || '—'), c ? esc(c.id) + '<br><span class="mute" style="font-size:12px">' + fmtD(c.start) + ' → ' + fmtD(c.end) + '</span>' : '—', esc(u.staff), badge(u.status === 'Hoạt động' ? 'Hoàn thành' : 'Giữ chỗ').replace('Hoàn thành', 'Hoạt động').replace('Giữ chỗ', esc(u.status))], ['gd', 'vh'].includes(st.role) ? { _click: 'unit-edit', _id: u.id } : {}); }))}
  ${sec('So sánh hình thức kinh doanh', '', table([{ h: 'Nội dung' }, { h: 'Công ty thuê' }, { h: 'Nhận vận hành' }, { h: 'Phòng đối tác' }], [['Tiền thuê', 'Có', 'Theo hợp đồng', 'Theo cam kết'], ['Phân bổ theo ngày', 'Có', 'Nếu có tiền thuê', 'Nếu ôm quỹ'], ['Chia doanh thu', 'Không', 'Có', 'Theo hợp đồng'], ['Phí vận hành', 'Không thu nội bộ', 'Có', 'Theo thỏa thuận'], ['Cổng chủ nhà', 'Tùy chọn', 'Có', 'Tùy chọn']]))}`;
function unitForm(id) {
  const u = id ? U(id) : { id: '', building: 'Alacarte Hạ Long', type: 'Studio', guests: 2, mode: 'Công ty thuê', owner: '', status: 'Hoạt động', staff: 'NV05', invest: 0 };
  modal(id ? 'Sửa căn ' + id : 'Thêm căn', `${id && ['gd', 'vh', 'kt'].includes(st.role) ? `<div class="bar" style="margin-top:0"><span class="sp"></span><button class="btn ghost" data-act="ts-unit" data-id="${esc(id)}">Tài sản & đồ dùng của căn</button></div>` : ''}<div class="fg">${field('id', 'Mã căn (duy nhất)', 'text', u.id, { req: 1 })}${field('building', 'Tòa / khu', 'text', u.building)}
    ${field('type', 'Loại căn', 'select', '', { options: Object.keys(N.TYPE_MULT).map(k => opt(k, k, u.type)).join('') })}${field('guests', 'Số khách tiêu chuẩn', 'number', u.guests, { min: 1 })}
    ${field('mode', 'Hình thức', 'select', '', { options: ['Công ty thuê', 'Nhận vận hành', 'Phòng đối tác'].map(k => opt(k, k, u.mode)).join('') })}
    ${field('owner', 'Chủ nhà', 'select', '', { options: opt('', '—', u.owner) + db.owners.map(o => opt(o.id, o.name, u.owner)).join('') })}
    ${field('status', 'Trạng thái', 'select', '', { options: ['Hoạt động', 'Bảo trì', 'Ngừng kinh doanh'].map(k => opt(k, k, u.status)).join('') })}
    ${field('staff', 'Người phụ trách', 'select', '', { options: db.staff.map(s => opt(s.id, s.name + ' · ' + s.dept, u.staff)).join('') })}
    ${field('invest', 'Vốn đầu tư (VNĐ)', 'number', u.invest || 0, { min: 0, step: 1e6 })}${field('setupCost', 'Chi phí setup ban đầu (trống = chưa cập nhật)', 'number', u.setupCost ?? '', { min: 0, step: 1e6 })}</div>`, f => {
    const idn = f.id.trim().toUpperCase(); if (!idn) return 'Nhập mã căn.';
    if (idn !== id && db.units.some(x => x.id === idn)) return 'Mã căn đã tồn tại.';
    if (f.mode === 'Nhận vận hành' && !f.owner) return 'Căn nhận vận hành cần chọn chủ nhà.';
    const o = { ...u, id: idn, building: f.building, type: f.type, guests: num(f.guests), mode: f.mode, owner: f.owner, status: f.status, staff: f.staff, invest: num(f.invest), setupCost: String(f.setupCost).trim() === '' ? undefined : num(f.setupCost) };
    if (id) { if (id !== idn) return 'Không đổi mã căn đã có giao dịch; tạo căn mới nếu cần.'; Object.assign(U(id), o); log('Sửa căn', idn); } else { db.units.push(o); log('Thêm căn', idn); }
    commit('Đã lưu căn ' + idn);
  });
}

V['hop-dong'] = () => {
  const sel = db.contracts.find(c => c.id === st.sel.hd) || db.contracts[0];
  const yearEnd = T.slice(0, 4) + '-12-31';
  const rows = db.contracts.map(c => { const val = N.contractValue(c), paid = rentPaid(c), a = N.allocUpTo(c, T), total = N.allocate(c).length;
    return Object.assign([`<b>${esc(c.id)}</b>`, esc(c.unit), fmtD(c.start) + ' → ' + fmtD(c.end), money(c.monthly), money(val), money(paid), money(val - paid), money(a.v) + `<br><span class="mute" style="font-size:12px">${a.n}/${total} ngày</span>`, money(val - a.v), money(c.deposit)], { _click: 'hd-sel', _id: c.id }); });
  const sched = N.allocByMonth(sel), ye = N.allocUpTo(sel, yearEnd), all = N.allocate(sel).length, val = N.contractValue(sel), paid = rentPaid(sel);
  return `<div class="bar"><p class="sp mute" style="margin:0">Giá thuê phân bổ theo số ngày thực tế (28/29/30/31 ngày, năm nhuận); ngày trống vẫn phát sinh tiền thuê. Bấm một hợp đồng để xem lịch phân bổ.</p>${st.role === 'gd' || st.role === 'kt' ? '<button class="btn" data-act="hd-new">+ Hợp đồng thuê</button>' : ''}</div>
  ${table([{ h: 'Hợp đồng' }, { h: 'Căn' }, { h: 'Thời hạn' }, { h: 'Giá/tháng', n: 1 }, { h: 'Giá trị HĐ', n: 1 }, { h: 'Đã thanh toán', n: 1 }, { h: 'Còn phải trả', n: 1 }, { h: 'Đã phân bổ', n: 1 }, { h: 'Chưa phân bổ', n: 1 }, { h: 'Cọc', n: 1 }], rows)}
  <div class="grid2" style="margin-top:20px">
    <div>${sec('Lịch phân bổ ' + sel.id, 'Kỳ thuê bắt đầu ' + fmtD(sel.start) + '; phần làm tròn dồn vào ngày cuối kỳ để tổng khớp hợp đồng.', table([{ h: 'Tháng' }, { h: 'Ngày', n: 1 }, { h: 'Giá vốn tháng', n: 1 }, { h: 'Giá vốn/ngày ≈', n: 1 }], sched.map(s => [fmtM(s.m), s.days, money(s.v), money(s.perDay)]), { foot: ['Tổng', all, money(val), '—'] }), (PAYR() ? `<button class="btn sm ghost" data-act="ct-assets" data-id="${sel.id}">Tài sản khi thanh lý hợp đồng</button> ` : '') + `<button class="btn sm ghost" data-act="hd-pay" data-id="${sel.id}">Ghi trả tiền thuê</button>`)}</div>
    <div>${sec('Tại ' + fmtD(yearEnd), 'Giá trị chưa phân bổ không đồng nghĩa vốn chưa thu hồi.', `<div class="card kv">
      <span>Giá trị hợp đồng</span><b>${vnd(val)}</b><span>Đã thanh toán</span><b>${vnd(paid)}</b><span>Còn phải trả</span><b>${vnd(val - paid)}</b>
      <span>Đã phân bổ đến ${fmtD(yearEnd)} (${ye.n} ngày)</span><b>${vnd(ye.v)}</b><span>Chưa phân bổ, chuyển năm sau (${all - ye.n} ngày)</span><b>${vnd(val - ye.v)}</b>
      <span>Trả trước chưa phân bổ</span><b>${vnd(Math.max(0, paid - ye.v))}</b><span>Cọc có khả năng thu hồi</span><b>${vnd(sel.deposit)}</b>
      <span>Vốn đã thu hồi (dòng tiền căn)</span><b>${vnd(recovered(U(sel.unit)).v)}</b></div>`)}</div></div>
  ${sec('Hợp đồng nhận vận hành (ủy thác)', 'Tách doanh thu lưu trú ủy thác khỏi doanh thu thuộc công ty.', table([{ h: 'Hợp đồng' }, { h: 'Căn' }, { h: 'Chủ nhà' }, { h: 'Cách tính phí' }, { h: 'Thời hạn' }, { h: 'Bên chịu chi phí vận hành' }], db.ownerContracts.map(c => [esc(c.id), esc(c.unit), esc(owner(c.owner).name), Math.round(c.rate * 100) + '% ' + esc(c.basis.toLowerCase()), fmtD(c.start) + ' → ' + fmtD(c.end), 'Chủ nhà (dọn, check-in/out, giặt là, điện nước, vật tư)'])))}`;
};
function contractForm() {
  modal('Thêm hợp đồng thuê', `<div class="fg">${field('unit', 'Căn', 'select', '', { options: db.units.filter(u => u.mode === 'Công ty thuê').map(u => opt(u.id, u.id)).join('') })}${field('start', 'Bắt đầu', 'date', T)}${field('end', 'Kết thúc', 'date', addDays(N.addMonths(T, 6), -1))}${field('monthly', 'Giá thuê/tháng', 'number', 7e6, { step: 1e5 })}${field('deposit', 'Đặt cọc', 'number', 7e6, { step: 1e5 })}${field('cycle', 'Kỳ thanh toán', 'select', '', { options: ['Tháng', 'Quý', 'Toàn bộ', 'Nhiều đợt'].map(x => opt(x, x)).join('') })}</div><div class="quote" id="hdq"></div>`, f => {
    if (!f.end || f.end < f.start) return 'Ngày kết thúc phải sau ngày bắt đầu.';
    const c = { id: 'HD-' + f.unit.replace(/\W/g, '') + '-' + f.start.slice(2, 7).replace('-', ''), unit: f.unit, start: f.start, end: f.end, monthly: num(f.monthly), deposit: num(f.deposit), cycle: f.cycle };
    if (db.contracts.some(x => x.unit === c.unit && x.start <= c.end && c.start <= x.end)) return 'Căn đã có hợp đồng trùng thời gian; hợp đồng nối tiếp phải bắt đầu sau ngày kết thúc cũ.';
    db.contracts.push(c); st.sel.hd = c.id; log('Thêm hợp đồng thuê', c.id + ' · ' + vnd(N.contractValue(c))); commit('Đã thêm ' + c.id);
  });
  const upd = () => { const f = Object.fromEntries(new FormData($('sheet'))); if (f.end >= f.start && num(f.monthly)) { const c = { start: f.start, end: f.end, monthly: num(f.monthly) }; $('hdq').innerHTML = 'Giá trị hợp đồng: <b>' + vnd(N.contractValue(c)) + '</b> · ' + N.allocate(c).length + ' ngày'; } };
  $('sheet').oninput = upd; upd();
}

V['thu-hoi-von'] = () => {
  const rows = db.units.filter(u => u.invest).map(u => { const r = recovered(u), last = r.monthly.slice(-4, -1), avg = last.reduce((s, x) => s + x, 0) / (last.length || 1), left = u.invest - r.v;
    return { u, r, left, avg, eta: left <= 0 ? 'Đã hoàn vốn' : avg > 0 ? Math.ceil(left / avg) + ' tháng' : 'Chưa xác định' }; });
  const inv = rows.reduce((s, x) => s + x.u.invest, 0), rec = rows.reduce((s, x) => s + Math.min(x.u.invest, x.r.v), 0);
  return `<div class="kpis">${kpi('Vốn đầu tư', tr(inv), 'tiền thuê trả trước, cọc, setup', true)}${kpi('Đã thu hồi', tr(rec), Math.round(rec / inv * 100) + '%')}${kpi('Chưa thu hồi', tr(inv - rec), '')}</div>
  ${sec('Thu hồi vốn theo căn', 'Dòng tiền thu hồi = doanh thu − chi phí vận hành liên quan (không trừ tiền thuê đã trả trước, không dùng toàn bộ doanh thu). Ước tính theo trung bình 3 tháng gần nhất đã kết thúc.', table([{ h: 'Căn' }, { h: 'Vốn đầu tư', n: 1 }, { h: 'Đã thu hồi', n: 1 }, { h: 'Tiến độ' }, { h: 'Còn lại', n: 1 }, { h: 'Dòng tiền TB/tháng', n: 1 }, { h: 'Dự kiến hoàn vốn' }],
    rows.map(x => [esc(x.u.id) + ' <span class="mute">' + x.u.type + '</span>', money(x.u.invest), money(x.r.v), meter(x.r.v / x.u.invest, x.r.v >= x.u.invest), `<span class="${x.left > 0 ? '' : 'pos'}">${money(Math.max(0, x.left))}</span>`, money(x.avg), esc(x.eta)])))}`;
};

const ASSIGN = [['none', '— Chưa giao —'], ['internal:NV01,NV02', 'Nội bộ: NV01 + NV02'], ['internal:NV03,NV04', 'Nội bộ: NV03 + NV04'], ['internal:NV01', 'Nội bộ: NV01'], ['internal:NV04', 'Nội bộ: NV04'], ['internal:NV05', 'Nội bộ: NV05'], ['internal:NV06', 'Nội bộ: NV06'], ['team:A', 'Đội A (thuê ngoài)'], ['team:B', 'Đội B (thuê ngoài)'], ['team:C', 'Đội C (thuê ngoài)']];
const asgKey = j => j.source === 'internal' ? 'internal:' + j.staff.join(',') : j.source === 'team' ? 'team:' + j.team : 'none';
const asgLabel = j => j.source === 'internal' ? j.staff.join(' + ') : j.source === 'team' ? team(j.team).name : '—';
const FLOW = ['Chờ', 'Đang làm', 'Hoàn thành', 'Nghiệm thu'];
V['dieu-phoi'] = () => {
  const d = st.filter.dpDate || T;
  const jobs = db.jobs.filter(j => j.date === d && j.status !== 'Hủy').sort((a, b) => a.time.localeCompare(b.time));
  const cnt = s => jobs.filter(j => j.status === s).length;
  return `<div class="bar"><label class="f"><span>Ngày</span><input type="date" id="dpDate" value="${d}"></label><button class="btn ghost" data-act="dp-shift" data-id="-1">← Hôm trước</button><button class="btn ghost" data-act="dp-shift" data-id="1">Hôm sau →</button><span class="sp"></span><button class="btn" data-act="job-new">+ Phiếu công việc</button></div>
  <div class="kpis">${kpi('Tổng việc ' + fmtD(d), jobs.length, '', true)}${kpi('Chưa giao', jobs.filter(j => j.source === 'none').length, '')}${kpi('Chờ / đang làm', cnt('Chờ') + ' / ' + cnt('Đang làm'), '')}${kpi('Hoàn thành / nghiệm thu', cnt('Hoàn thành') + ' / ' + cnt('Nghiệm thu'), '')}</div>
  ${sec('Phiếu công việc', 'Booking xác nhận tự tạo lịch check-in/out và dọn phòng. Nhiều người cùng dọn một căn vẫn chỉ tính một lượt dịch vụ và một khoản thu chủ nhà. Nhân viên lương tháng không có giá công theo lượt.', table([{ h: 'Giờ' }, { h: 'Căn' }, { h: 'Công việc' }, { h: 'Booking' }, { h: 'Giao cho' }, { h: 'Chi thuê ngoài', n: 1 }, { h: 'Thu chủ nhà', n: 1 }, { h: 'Trạng thái' }, { h: '' }],
    jobs.map(j => { const i = FLOW.indexOf(j.status); return [j.time, `<b>${esc(j.unit)}</b> <span class="mute">${esc(U(j.unit).type)}</span>`, esc(j.type), esc(j.booking || '—'),
      `<select data-asg="${j.id}" aria-label="Giao việc ${j.id}" ${N.DONE.includes(j.status) ? 'disabled' : ''} style="min-width:170px">${ASSIGN.map(([k, l]) => opt(k, l, asgKey(j))).join('')}</select>`,
      j.source === 'team' ? money(N.teamCost(db, j)) : '<span class="mute">lương</span>', N.ownerFee(db, j) ? money(N.ownerFee(db, j)) : '<span class="mute">—</span>', badge(j.status),
      (j.booking && j.date >= addDays(T, -7) && j.type === 'Check-in' && !(bookingForJob(j) || {}).checkins?.some(c => c.unit === j.unit) ? `<button class="btn sm" data-act="ci-open" data-id="${j.id}">Bàn giao tài sản</button> ` : '') + (j.booking && j.date >= addDays(T, -7) && j.type === 'Check-out' && !(bookingForJob(j) || {}).checkouts?.some(c => c.unit === j.unit) ? `<button class="btn sm" data-act="co-open" data-id="${j.id}">Kiểm tra tài sản & hoàn cọc</button> ` : '') + (i < 3 ? `<button class="btn sm" data-act="job-next" data-id="${j.id}" ${j.source === 'none' ? 'disabled title="Giao việc trước"' : ''}>${FLOW[i + 1]}</button>` : '')] }), { empty: 'Không có công việc trong ngày này.' }))}`;
};
function jobForm() {
  modal('Phiếu công việc mới', `<div class="fg">${field('unit', 'Căn', 'select', '', { options: db.units.map(u => opt(u.id, u.id + ' · ' + u.type)).join('') })}${field('type', 'Loại công việc', 'select', '', { options: ['Check-in', 'Check-out', 'Dọn phòng', 'Tổng vệ sinh', 'Bảo trì', 'Cấp vật tư', 'Phát sinh khác'].map(x => opt(x, x)).join('') })}${field('date', 'Ngày', 'date', st.filter.dpDate || T)}${field('time', 'Giờ', 'time', '10:00')}${field('asg', 'Giao cho', 'select', '', { options: ASSIGN.map(([k, l]) => opt(k, l)).join('') })}${field('booking', 'Mã booking (nếu có)', 'text', '')}${field('note', 'Ghi chú', 'textarea', '')}</div>`, f => {
    const j = { id: nextId('PV-', db.jobs, 5), unit: f.unit, booking: f.booking.trim(), type: f.type, date: f.date, time: f.time, status: 'Chờ', note: f.note, ...parseAsg(f.asg) };
    db.jobs.push(j); log('Tạo phiếu việc', j.id + ' · ' + j.unit + ' · ' + j.type); st.filter.dpDate = f.date; commit('Đã tạo ' + j.id);
  });
}
const parseAsg = k => k.startsWith('internal:') ? { source: 'internal', staff: k.slice(9).split(','), team: undefined } : k.startsWith('team:') ? { source: 'team', team: k.slice(5), staff: undefined } : { source: 'none', staff: undefined, team: undefined };

// ================= TIỀN CỌC, HỦY BOOKING, TÀI SẢN, BỒI THƯỜNG =================
const accOf = p => p.account || (p.method === 'Tiền mặt' ? 'Quỹ tiền mặt' : 'Ngân hàng');
const accFields = (pre = '') => field(pre + 'account', 'Tài khoản / quỹ', 'select', '', { options: accList().map(x => opt(x, x)).join('') }) + field(pre + 'doc', 'Số chứng từ', 'text', '');
const newPay = (type, amount, f, note, extra = {}) => ({ date: f.pdate || T, amount, type, method: (f.account || f.paccount) === 'Quỹ tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản', account: f.account || f.paccount || 'Ngân hàng', doc: (f.doc || f.pdoc || '').trim(), by: who() || ROLES[st.role], note, ...extra });
const DB_ST = { 'Chờ duyệt': 'warn', 'Đã duyệt': 'ok', 'Tranh chấp': 'bad', 'Miễn': 'mute' };
const itemByKey = (b, k) => b.items.find((i, x) => String(i.uid != null ? i.uid : x) === String(k));
let photoBuf = [];
function photoInput(label = 'Ảnh hiện trạng (tối đa 6)') { photoBuf = []; return `<label class="full">${esc(label)}<input type="file" accept="image/*" capture="environment" multiple data-photos></label><div id="photoPrev" class="thumbs"></div>`; }
async function shrink(file) { const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); const k = Math.min(1, 640 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); return c.toDataURL('image/jpeg', 0.6); }
document.addEventListener('change', async e => { if (!e.target.matches || !e.target.matches('[data-photos]')) return; for (const f of [...e.target.files].slice(0, 6 - photoBuf.length)) { try { photoBuf.push(await shrink(f)); } catch (_) {} } const p = $('photoPrev'); if (p) p.innerHTML = photoBuf.map(src => `<img src="${src}" alt="">`).join(''); });
const thumbs = a => (a || []).length ? `<div class="thumbs">${a.map(src => `<a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="Ảnh hiện trạng"></a>`).join('')}</div>` : '';
function printDoc(title, html) {
  const w = window.open('', '_blank'); if (!w) return toast('Trình duyệt chặn cửa sổ in. Cho phép cửa sổ bật lên rồi thử lại.', true);
  w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:14px/1.5 system-ui,sans-serif;margin:28px;color:#111}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:18px 0 6px}table{border-collapse:collapse;width:100%;margin:8px 0}td,th{border:1px solid #bbb;padding:5px 8px;text-align:left}td.n,th.n{text-align:right}.m{color:#555;font-size:12px}img{max-width:180px;margin:4px}@media print{button{display:none}}</style></head><body>${html}<p class="m">In lúc ${new Date().toLocaleString('vi-VN')} · Công ty TNHH NESTAR Việt Nam · Vịnh Travel</p><button onclick="print()">In / lưu PDF</button></body></html>`);
  w.document.close(); setTimeout(() => { try { w.print(); } catch (_) {} }, 300);
}
const priceRows = unit => N.assetsOf(db).filter(a => a.active !== false && a.group !== 'Vật tư tiêu hao' && (!unit || (db.unitAssets || []).some(x => x.unit === unit && x.asset === a.id)));
function printPriceList(unit) {
  const rows = priceRows(unit);
  printDoc('Bảng giá đền bù' + (unit ? ' ' + unit : ''), `<h1>Bảng giá đền bù tài sản, đồ dùng${unit ? ' — căn ' + esc(unit) : ''}</h1><p class="m">Áp dụng khi khách làm mất hoặc hư hỏng. Đồ hư hỏng có thể sửa chữa tính theo chi phí sửa chữa thực tế. Vật tư tiêu hao cung cấp miễn phí theo tiêu chuẩn phòng không tính đền bù.</p>
    <table><tr><th>Đồ dùng</th><th>Đơn vị</th><th class="n">Đền khi mất (đ)</th><th class="n">Đền khi hỏng, tham khảo (đ)</th></tr>${rows.map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.unit || 'Chiếc')}</td><td class="n">${money(unit ? N.lostPriceOf(db, unit, a.id) : a.lostPrice)}</td><td class="n">${money(unit ? N.damagePriceOf(db, unit, a.id) : a.damagePrice)}</td></tr>`).join('')}</table>`);
}
const priceText = unit => 'Bảng giá đền bù tài sản' + (unit ? ' căn ' + unit : '') + ' (Vịnh Travel):\n' + priceRows(unit).map(a => '- ' + a.name + ': ' + money(unit ? N.lostPriceOf(db, unit, a.id) : a.lostPrice) + 'đ/' + (a.unit || 'chiếc')).join('\n');

// ---------- Booking: tiền cọc, hủy, đổi căn ----------
function depSummary(b) {
  const rq = N.roomDepReq(db, b), rp = N.bkPaid(b), aq = N.assetDepReq(db, b), bal = N.roomBalance(b);
  return `<h3 style="font-size:15px;margin:14px 0 6px">Tiền cọc</h3>
  <div class="kv"><span>Cọc giữ phòng yêu cầu / đã thu</span><span>${money(rq)} / <b>${money(rp)}</b>${rp < rq && N.isActive(b) ? ' <span class="b warn">thiếu ' + money(rq - rp) + '</span>' : ''}</span>
  <span>Tiền phòng còn phải thu</span><b class="${bal < 0 ? 'neg' : ''}">${money(Math.max(0, -bal))}</b>
  ${bal > 0 && !N.isActive(b) ? `<span>Tiền khách còn giữ trong booking</span><b class="neg">${money(bal)}</b>` : ''}
  <span>Cọc tài sản yêu cầu / đã thu</span><span>${money(aq)} / <b>${money(N.assetCollected(b))}</b></span>
  <span>Cọc tài sản đã khấu trừ / đã hoàn / đang giữ</span><span>${money(N.assetDeducted(b))} / ${money(N.assetRefunded(b))} / <b>${money(N.assetHeld(b))}</b></span>
  <span>Chính sách hủy áp dụng</span><span>${esc((b.cancelPolicy || {}).name || 'Chưa lưu (dùng chính sách hiện hành)')}</span></div>
  ${N.cancelsOf(b).map(c => `<p class="note" style="margin:8px 0 0">Hủy ${c.full ? 'toàn bộ' : 'một phần'} ngày ${fmtD(c.at)} · ${esc(c.reason)} · giá trị hủy ${vnd(c.V)} · khách mất ${vnd(c.forfeited)}${c.extraDue ? ' · phí hủy phải thu ' + vnd(c.extraDue) : ''}${c.compensation ? ' · công ty bồi thường ' + vnd(c.compensation) : ''} · ${esc(c.handling)}${c.target ? ' ' + esc(c.target) : ''} · ${esc(c.by || '')}</p>`).join('')}`;
}
function cancelForm(id) {
  const b = db.bookings.find(x => x.id === id); if (!b || !N.isActive(b) && b.status !== 'Báo giá') return toast('Booking này không còn hiệu lực để hủy.');
  const gd = st.role === 'gd', multi = b.items.length > 1, before = commExpected(b);
  const body = `<div class="fg">${field('reason', 'Nguyên nhân hủy', 'select', '', { options: N.CANCEL_REASONS.map(x => opt(x, x)).join(''), full: 1 })}
    ${multi ? '<div class="full"><b style="font-size:13px">Sản phẩm hủy</b>' + b.items.map((i, k) => field('it' + k, itemLabel(b, i.uid != null ? i.uid : k).replace(/<[^>]+>/g, '') + ' · ' + money(i.amount), 'checkbox', true, { full: 1 })).join('') + '</div>' : ''}
    ${field('supplierCost', 'Chi phí hủy dịch vụ nhà cung cấp thu', 'number', 0, { min: 0, step: 1000 })}${field('compensation', 'Công ty bồi thường cho khách', 'number', 0, { min: 0, step: 1000 })}
    ${field('handling', 'Xử lý tiền khách còn giữ', 'select', '', { options: ['Hoàn tiền cho khách', 'Bảo lưu tiền cọc', 'Chuyển sang booking khác'].map(x => opt(x, x)).join('') })}${field('target', 'Mã booking nhận tiền chuyển (nếu chuyển)', 'text', '')}
    ${field('waive', 'Không truy thu phí hủy vượt tiền cọc', 'checkbox', false)}${gd ? field('override', 'Thỏa thuận riêng: số tiền khách mất (trống = theo chính sách)', 'number', '', { min: 0, step: 1000 }) : ''}
    ${field('note', 'Ghi chú, căn cứ', 'textarea', '')}</div><div class="quote" id="cxQuote"></div>`;
  const calc = f => { const items = multi ? b.items.map((_, k) => k).filter(k => f['it' + k] === 'on' || f['it' + k] === true) : null; const c = N.cancelCalc(db, b, { reason: f.reason, items: items || undefined, at: T });
    const sup = num(f.supplierCost), comp = num(f.compensation); let forf = c.forfeited, extra = c.extraDue; if (gd && String(f.override || '').trim() !== '') { forf = Math.min(c.A, num(f.override)); extra = Math.max(0, num(f.override) - forf); }
    if (f.waive === 'on' || f.waive === true) extra = 0; const refund = Math.max(0, Math.round(c.P - c.Rt - forf + comp)); return { ...c, forf, extra, sup, comp, refund, empty: items && !items.length }; };
  modal('Hủy booking ' + b.id, body, f => {
    const c = calc(f); if (c.empty) return 'Chọn ít nhất một sản phẩm để hủy.';
    if (f.handling === 'Chuyển sang booking khác') { const t = db.bookings.find(x => x.id === f.target.trim().toUpperCase()); if (!t || t.id === b.id || !N.isActive(t)) return 'Mã booking nhận tiền không hợp lệ hoặc không còn hiệu lực.'; if (!PAYR()) return 'Chỉ giám đốc, kế toán được chuyển cọc.'; }
    b.items.forEach((i, k) => { if (i.uid == null) i.uid = k; });
    const removed = c.idx.map(k => b.items[k]), ev = { id: 'HUY-' + b.id.slice(3) + '-' + (N.cancelsOf(b).length + 1), at: T, by: who() || ROLES[st.role], reason: f.reason, full: c.full, items: JSON.parse(JSON.stringify(removed)), V: Math.round(c.V), paid: Math.round(c.P), policy: c.pol ? c.pol.name : '', days: c.days, lose: c.lose, forfeited: c.forf, extraDue: c.extra, supplierCost: c.sup, compensation: c.comp, refundDue: c.refund, handling: f.handling, target: f.handling === 'Chuyển sang booking khác' ? f.target.trim().toUpperCase() : '', override: gd && String(f.override || '').trim() !== '', note: f.note.trim(), commBefore: before };
    b.cancels = N.cancelsOf(b).concat([ev]);
    if (c.full) { b.status = 'Hủy'; db.jobs.filter(j => j.booking === b.id && !N.DONE.includes(j.status)).forEach(j => j.status = 'Hủy'); }
    else { const units = removed.filter(i => i.kind === 'room').map(i => i.unit); b.items = b.items.filter((_, k) => !c.idx.includes(k)); db.jobs.filter(j => j.booking === b.id && units.includes(j.unit) && !N.DONE.includes(j.status)).forEach(j => j.status = 'Hủy'); }
    if (ev.target && c.refund > 0) { const t = db.bookings.find(x => x.id === ev.target); const p = { date: T, type: 'room', amount: -c.refund, transfer: t.id, by: who(), note: 'Chuyển cọc sang ' + t.id }; b.payments.push(p); t.payments = t.payments || []; t.payments.push({ ...p, amount: c.refund, transfer: b.id, note: 'Nhận cọc chuyển từ ' + b.id }); }
    log('Hủy booking', b.id + (c.full ? ' toàn bộ' : ' một phần') + ' · mất ' + vnd(c.forf) + ' · hoàn ' + vnd(c.refund) + ' · ' + f.reason); commit('Đã hủy ' + b.id + (c.refund > 0 && f.handling === 'Hoàn tiền cho khách' ? '. Khoản phải hoàn ' + vnd(c.refund) + ' chờ kế toán chi.' : ''));
  }, 'Xác nhận hủy');
  const upd = () => { const c = calc(Object.fromEntries(new FormData($('sheet')))); const after = c.full ? 0 : N.commCalc(db, { ...b, items: b.items.filter((_, k) => !c.idx.includes(k)) }).reduce((t, l) => t + l.amount, 0);
    $('cxQuote').innerHTML = `Giá trị hủy <b>${vnd(c.V)}</b> · khách đã trả ${vnd(Math.max(0, c.P))} (phần của sản phẩm hủy ${vnd(c.A)}) · còn hiệu lực ${vnd(c.Rt)}<br>Chính sách: ${esc(c.pol ? c.pol.name : 'không có')} · hủy trước ${c.days} ngày${c.fault ? ` · mất ${c.lose}% tiền cọc${c.fee ? ' + phí hủy ' + vnd(c.fee) : ''}` : ' · lỗi không thuộc khách: không phạt'}<br>
      Khách bị mất <b>${vnd(c.forf)}</b>${c.extra ? ` · phải trả thêm <b class="neg">${vnd(c.extra)}</b>` : ''} · phải hoàn / giữ cho khách <b>${vnd(c.refund)}</b><br>Chi phí nhà cung cấp ${vnd(c.sup)} · bồi thường khách ${vnd(c.comp)} · <b>lãi / lỗ từ hủy ${vnd(c.forf + c.extra - c.sup - c.comp)}</b><br>Hoa hồng nhân viên: ${vnd(before)} → ${vnd(after)} (tự điều chỉnh khi đối chiếu)`; };
  $('sheet').oninput = upd; upd();
}
function moveForm(id) {
  const b = db.bookings.find(x => x.id === id), rooms = b.items.map((i, k) => [i, k]).filter(([i]) => i.kind === 'room'); if (!rooms.length) return toast('Booking không có phòng.');
  const [r0] = rooms[0];
  modal('Đổi ngày / đổi căn ' + b.id, `<div class="fg">${rooms.length > 1 ? field('k', 'Căn cần đổi', 'select', '', { options: rooms.map(([i, k]) => opt(String(k), i.unit + ' · ' + fmtD(i.from) + '→' + fmtD(i.to))).join('') }) : `<input type="hidden" name="k" value="${rooms[0][1]}">`}
    ${field('unit', 'Căn mới', 'select', '', { options: db.units.filter(u => u.status !== 'Bảo trì').map(u => opt(u.id, u.id + ' · ' + u.type, r0.unit)).join('') })}${field('from', 'Nhận phòng mới', 'date', r0.from)}${field('to', 'Trả phòng mới', 'date', r0.to)}
    ${field('price', 'Giá', 'select', '', { options: opt('keep', 'Giữ nguyên giá đã chốt') + opt('requote', 'Tính lại theo bảng giá') })}${field('note', 'Lý do', 'text', '')}</div><div class="quote" id="mvQuote"></div>`, f => {
    const k = +f.k, it = b.items[k], u = U(f.unit); if (!f.from || f.to <= f.from) return 'Ngày trả phòng phải sau ngày nhận phòng.';
    const ov = N.overlap(db, u.id, f.from, f.to, b.id); if (ov) return 'Trùng lịch với ' + ov.id + '.';
    const q = N.quoteStay(db, u, f.from, f.to, b.group); let nights = q.nights, amount = q.total;
    if (f.price === 'keep') { const per = Math.round(it.amount / nights.length); nights = nights.map((n, x) => ({ ...n, p: x === nights.length - 1 ? it.amount - per * (nights.length - 1) : per })); amount = it.amount; }
    b.items.forEach((i, x) => { if (i.uid == null) i.uid = x; });
    const old = { unit: it.unit, from: it.from, to: it.to, amount: it.amount };
    db.jobs.filter(j => j.booking === b.id && j.unit === it.unit && !N.DONE.includes(j.status)).forEach(j => j.status = 'Hủy');
    Object.assign(it, { unit: u.id, from: f.from, to: f.to, nights, amount });
    for (const [type, date, time] of [['Check-in', f.from, '14:00'], ['Check-out', f.to, '12:00'], ['Dọn phòng', f.to, '12:30']]) db.jobs.push({ id: nextId('PV-', db.jobs, 5), unit: u.id, booking: b.id, type, date, time, status: 'Chờ', source: 'none' });
    b.changes = (b.changes || []).concat([{ at: new Date().toISOString(), by: who(), from: old, to: { unit: u.id, from: f.from, to: f.to, amount }, note: f.note }]);
    log('Đổi ngày / đổi căn', b.id + ': ' + old.unit + ' ' + fmtD(old.from) + ' → ' + u.id + ' ' + fmtD(f.from) + ' · ' + vnd(old.amount) + ' → ' + vnd(amount)); commit('Đã đổi ' + b.id + '. Hoa hồng không tính lại hai lần.');
  }, 'Đổi');
  const upd = () => { const f = Object.fromEntries(new FormData($('sheet'))), it = b.items[+f.k], u = U(f.unit); if (!f.from || f.to <= f.from) { $('mvQuote').textContent = 'Chọn ngày hợp lệ.'; return; } const ov = N.overlap(db, u.id, f.from, f.to, b.id), q = N.quoteStay(db, u, f.from, f.to, b.group); $('mvQuote').innerHTML = (ov ? `<span class="neg">Trùng lịch với ${esc(ov.id)}</span><br>` : '') + `Giá cũ ${vnd(it.amount)} · giá theo bảng ${vnd(q.total)} (${q.nights.length} đêm) · ${f.price === 'keep' ? 'giữ giá cũ' : 'chênh lệch ' + vnd(q.total - it.amount)}`; };
  $('sheet').oninput = upd; upd();
}
function payForm2(id, type0, amount0, extra) { // thu / hoàn tiền khách theo loại
  const b = db.bookings.find(x => x.id === id), mgr = PAYR();
  modal((amount0 < 0 ? 'Hoàn tiền ' : 'Thu tiền ') + b.id, `<div class="fg">${field('ptype', 'Loại tiền', 'select', '', { options: Object.entries(N.PTYPE).map(([k, v]) => opt(k, v, type0 || 'room')).join('') })}${field('amt', mgr ? 'Số tiền (âm = hoàn tiền)' : 'Số tiền thu', 'number', amount0 || '', { step: 1000 })}${field('pdate', 'Ngày', 'date', T)}${accFields()}${field('pnote', 'Nội dung', 'text', amount0 < 0 ? 'Hoàn tiền' : '')}</div>`, f => {
    const v = num(f.amt); if (!v) return 'Nhập số tiền.'; if (v < 0 && !mgr) return 'Chỉ giám đốc, kế toán được hoàn tiền.';
    if (f.ptype === 'asset' && v < 0 && -v > N.assetHeld(b)) return 'Số hoàn lớn hơn cọc tài sản đang giữ (' + vnd(N.assetHeld(b)) + ').';
    if (f.ptype === 'room' && v < 0 && -v > Math.max(0, N.roomBalance(b))) return 'Số hoàn lớn hơn tiền khách đang giữ trong booking (' + vnd(Math.max(0, N.roomBalance(b))) + ').';
    if (!f.pnote.trim()) return 'Nhập nội dung chứng từ.';
    b.payments.push(newPay(f.ptype, v, f, f.pnote.trim(), extra || {})); log(v < 0 ? 'Hoàn tiền' : 'Thu tiền', b.id + ' · ' + N.PTYPE[f.ptype] + ' · ' + vnd(v)); commit('Đã ghi ' + (v < 0 ? 'phiếu chi hoàn ' : 'phiếu thu ') + vnd(Math.abs(v)));
  });
}

// ---------- Check-in, check-out ----------
function ownerOfLine(unitId, ua) { const u = U(unitId), oc = db.ownerContracts.find(c => c.unit === unitId); return ua && ua.owner === 'Chủ nhà' && u.mode !== 'Công ty thuê' && (oc ? (oc.claimTo || 'Chủ nhà') : 'Chủ nhà') === 'Chủ nhà' ? 'Chủ nhà' : 'Công ty'; }
function bookingForJob(j) { return db.bookings.find(x => x.id === j.booking) || null; }
function checkinForm(jobId) {
  const j = db.jobs.find(x => x.id === jobId), b = bookingForJob(j), rows = N.unitAssetState(db, j.unit);
  if (!b) return toast('Phiếu việc chưa gắn booking.');
  const req = N.assetDepReq(db, b), held = N.assetHeld(b);
  modal('Check-in ' + j.unit + ' · ' + b.id, `<div class="kv"><span>Khách</span><b>${esc(b.guest)} ${b.phone ? '· ' + esc(b.phone) : ''}</b><span>Cọc tài sản yêu cầu / đang giữ</span><span>${money(req)} / <b>${money(held)}</b></span></div>
    ${rows.length ? table([{ h: 'Tài sản' }, { h: 'Đang dùng', n: 1 }, { h: 'Hỏng sẵn', n: 1 }, { h: 'Thiếu phát hiện khi giao', n: 1 }, { h: 'Hỏng phát hiện khi giao', n: 1 }], rows.map(r => [esc(r.a.name), r.inUse, r.damaged || '', `<input type="number" min="0" name="miss_${esc(r.asset)}" value="0" style="width:70px">`, `<input type="number" min="0" name="dmg_${esc(r.asset)}" value="0" style="width:70px">`]), { stack: false }) : '<p class="note">Căn chưa có danh sách tài sản. Vào Tài sản & đồ dùng → Tài sản từng căn để lập.</p>'}
    <div class="fg">${field('collect', 'Thu cọc tài sản ngay', 'number', Math.max(0, req - held), { min: 0, step: 1000 })}${accFields()}${field('notice', 'Đã gửi / in bảng giá đền bù cho khách', 'checkbox', true)}${field('confirm', 'Khách xác nhận nhận bàn giao', 'checkbox', true)}${photoInput()}${field('note', 'Ghi chú hiện trạng', 'textarea', '')}</div>
    <div class="bar"><button class="btn ghost" data-act="price-print" data-id="${esc(j.unit)}">In bảng giá đền bù</button><button class="btn ghost" data-act="price-copy" data-id="${esc(j.unit)}">Sao chép để gửi Zalo</button></div>`, f => {
    const v = num(f.collect), pre = [];
    for (const r of rows) { const m = num(f['miss_' + r.asset]), d = num(f['dmg_' + r.asset]); if (m > r.inUse || d > r.inUse - m) return 'Số lượng thiếu / hỏng của ' + r.a.name + ' vượt số đang dùng.'; if (m) pre.push({ asset: r.asset, kind: 'Mất', qty: m }); if (d) pre.push({ asset: r.asset, kind: 'Hỏng', qty: d }); }
    for (const p of pre) db.assetMoves = (db.assetMoves || []).concat([{ id: nextId('CT-', db.assetMoves || [], 6), date: T, unit: j.unit, asset: p.asset, type: p.kind, qty: p.qty, cost: 0, booking: b.id, note: 'Phát hiện trước khi giao khách ' + b.id + ' (không tính cho khách)', user: who() }]);
    if (v > 0) b.payments.push(newPay('asset', v, f, 'Cọc đảm bảo tài sản khi check-in'));
    if (f.notice === 'on' || f.notice === true) b.priceNotice = { at: new Date().toISOString(), by: who(), unit: j.unit, prices: Object.fromEntries(rows.map(r => [r.asset, N.lostPriceOf(db, j.unit, r.asset)])) };
    b.checkins = (b.checkins || []).concat([{ at: new Date().toISOString(), by: who() || ROLES[st.role], unit: j.unit, pre, photos: photoBuf.slice(), confirmed: f.confirm === 'on' || f.confirm === true, note: f.note.trim() }]);
    if (!N.DONE.includes(j.status)) j.status = 'Hoàn thành';
    log('Check-in bàn giao', b.id + ' · ' + j.unit + (v ? ' · cọc ' + vnd(v) : '') + (pre.length ? ' · ghi nhận ' + pre.length + ' hư hỏng/thiếu sẵn' : '')); commit('Đã bàn giao ' + j.unit);
  }, 'Xác nhận bàn giao');
}
function checkoutForm(jobId) {
  const j = db.jobs.find(x => x.id === jobId), b = bookingForJob(j); if (!b) return toast('Phiếu việc chưa gắn booking.');
  const rows = N.unitAssetState(db, j.unit), held = N.assetHeld(b), mgr = PAYR(), notice = (b.priceNotice && b.priceNotice.unit === j.unit) ? b.priceNotice.prices : {};
  const pre = {}; for (const c of b.checkins || []) if (c.unit === j.unit) for (const p of c.pre || []) pre[p.asset] = (pre[p.asset] || 0) + p.qty;
  const std = (a, kind) => kind === 'Mất' ? (notice[a] != null ? notice[a] : N.lostPriceOf(db, j.unit, a)) : kind === 'Hỏng' ? N.damagePriceOf(db, j.unit, a) : 0;
  const sur = N.surchargesOf(db).filter(s => s.active !== false);
  modal('Kiểm tra tài sản & hoàn cọc · ' + j.unit + ' · ' + b.id, `<div class="kv"><span>Khách</span><b>${esc(b.guest)}</b><span>Tiền cọc tài sản còn giữ</span><b>${money(held)}</b></div>
    ${table([{ h: 'Đồ dùng' }, { h: 'Đang dùng', n: 1 }, { h: 'Tình trạng' }, { h: 'SL', n: 1 }, { h: 'Đơn giá', n: 1 }], rows.map(r => [esc(r.a.name) + (pre[r.asset] ? `<br><span class="mute" style="font-size:11px">${pre[r.asset]} thiếu/hỏng trước khi nhận phòng — không tính cho khách</span>` : ''), r.inUse,
      `<select name="k_${esc(r.asset)}"><option value="">Đầy đủ</option><option>Mất</option><option>Hỏng</option><option value="Sửa chữa">Cần sửa chữa</option></select>`, `<input type="number" min="0" name="q_${esc(r.asset)}" value="0" style="width:64px">`, `<input type="number" min="0" step="1000" name="p_${esc(r.asset)}" placeholder="theo bảng giá" style="width:110px" ${mgr ? '' : 'title="Đổi giá cần quản lý duyệt"'}>`]), { stack: false, empty: 'Căn chưa có danh sách tài sản.' })}
    <h3 style="font-size:14px;margin:10px 0 4px">Phụ thu được phép khấu trừ</h3>${table([{ h: 'Khoản' }, { h: 'Đơn giá', n: 1 }, { h: 'SL', n: 1 }], sur.map(s => [esc(s.name) + ' <span class="mute" style="font-size:11px">' + esc(s.unit) + '</span>', `<input type="number" min="0" step="1000" name="sp_${esc(s.id)}" value="${s.price}" style="width:100px">`, `<input type="number" min="0" name="sq_${esc(s.id)}" value="0" style="width:60px">`]), { stack: false })}
    ${(() => { const p = unitPol(U(j.unit)), r0 = b.items.find(i => i.kind === 'room' && i.unit === j.unit), np = r0 && r0.nights.length ? r0.nights[r0.nights.length - 1].p : 0, nxt = db.bookings.find(x => x.id !== b.id && N.isActive(x) && x.items.some(i => i.kind === 'room' && i.unit === j.unit && i.from === (r0 ? r0.to : ''))); return `<h3 style="font-size:14px;margin:10px 0 4px">Trả phòng muộn</h3><div class="fg">${field('actualOut', 'Giờ trả phòng thực tế (tiêu chuẩn ' + p.checkOut + ', miễn phí ' + p.freeMin + ' phút)', 'time', p.checkOut)}<p class="mute" id="lateQ" style="font-size:12px;margin:0" data-np="${np}">${nxt ? '<b class="neg">Có booking ' + esc(nxt.id) + ' nhận phòng cùng ngày — kiểm tra trước khi cho trả muộn.</b> ' : ''}Hệ thống đề xuất số giờ; nhân viên xác nhận trước khi ghi nhận vào dòng "Phụ thu quá giờ".</p></div>`; })()}
    ${(() => { const L = (b.surcharges || []).filter(N.surOk); return L.length || N.roomBalance(b) < 0 ? `<p class="mute" style="font-size:12px">Booking: tiền phòng + phụ thu đã ghi ${vnd(N.bkTotal(b))} · khách đã trả ${vnd(N.bkPaid(b))} · còn phải trả <b class="${N.roomBalance(b) < 0 ? 'neg' : ''}">${vnd(Math.max(0, -N.roomBalance(b)))}</b> (thu riêng, không lấy từ cọc tài sản). Phụ thu đã ghi trên booking: ${L.map(l => esc(l.name) + ' ' + money(l.amount)).join(', ') || 'không'} — không nhập lại ở bảng dưới.</p>` : ''; })()}
    <div class="fg">${photoInput()}${field('reason', 'Nguyên nhân, ghi chú', 'textarea', '')}${field('guestOk', 'Khách đồng ý với phiếu đền bù', 'checkbox', true)}${mgr ? field('settle', 'Khấu trừ cọc và hoàn phần còn lại ngay', 'checkbox', true) + accFields() : ''}</div><div class="quote" id="coQuote"></div>`, f => {
    const r0 = calcCo(f); if (r0.err) return r0.err;
    let claim = null;
    if (r0.lines.length || r0.surs.length) {
      const all = db.claims || []; claim = { id: nextId('DB-', all, 5), booking: b.id, unit: j.unit, date: T, guest: b.guest, phone: b.phone || '', lines: r0.lines, surcharges: r0.surs, photos: photoBuf.slice(), checker: who() || ROLES[st.role], reason: f.reason.trim(), guestConfirm: f.guestOk === 'on' || f.guestOk === true, status: r0.needApprove ? 'Chờ duyệt' : 'Đã duyệt', history: [{ at: new Date().toISOString(), user: who(), action: 'Lập phiếu' + (r0.needApprove ? ', gửi duyệt' : '') }] };
      if (claim.status === 'Đã duyệt' && !claim.guestConfirm) { claim.status = 'Tranh chấp'; claim.history[0].action += ', khách chưa đồng ý'; }
      db.claims = all.concat([claim]);
      for (const l of r0.lines) db.assetMoves = (db.assetMoves || []).concat([{ id: nextId('CT-', db.assetMoves || [], 6), date: T, unit: j.unit, asset: l.asset, type: l.kind === 'Mất' ? 'Mất' : 'Hỏng', qty: l.qty, cost: 0, booking: b.id, claim: claim.id, note: 'Khách ' + b.id + ' ' + l.kind.toLowerCase(), user: who() }]);
    }
    const total = claim && N.claimOk(claim) ? N.claimTotal(claim) : 0;
    if (mgr && (f.settle === 'on' || f.settle === true)) settleDeposit(b, claim, f);
    b.checkouts = (b.checkouts || []).concat([{ at: new Date().toISOString(), by: who() || ROLES[st.role], unit: j.unit, claim: claim ? claim.id : '', note: f.reason.trim() }]);
    if (!N.DONE.includes(j.status)) j.status = 'Hoàn thành';
    log('Check-out kiểm tra tài sản', b.id + ' · ' + j.unit + (claim ? ' · phiếu ' + claim.id + ' ' + vnd(N.claimTotal(claim)) + ' (' + claim.status + ')' : ' · đầy đủ'));
    commit(claim ? 'Đã lập phiếu ' + claim.id + (claim.status !== 'Đã duyệt' ? ' — ' + claim.status.toLowerCase() : '') : 'Tài sản đầy đủ' + (mgr ? '' : '. Kế toán hoàn cọc ' + vnd(held)));
  }, 'Xác nhận');
  const lateUpd = () => { const sh = $('sheet'); if (!sh || !sh.actualOut) return; const np = +($('lateQ').dataset.np || 0), sg = lateSuggest(U(j.unit), sh.actualOut.value, np), k = sur.find(s => s.id === 'PT-09') ? 'PT-09' : 'PT-02'; if (sh['sq_' + k] && document.activeElement === sh.actualOut) { sh['sq_' + k].value = sg.amount ? 1 : 0; sh['sp_' + k].value = sg.amount; } const q = $('lateQ'); q.lastChild && q.lastChild.nodeType === 3; q.dataset.sg = sg.rule; const span = q.querySelector('.sg') || q.appendChild(document.createElement('b')); span.className = 'sg'; span.textContent = ' Đề xuất: ' + sg.rule + (sg.amount ? ' = ' + vnd(sg.amount) : ''); };
  $('sheet').addEventListener('input', lateUpd);
  function calcCo(f) {
    const lines = [], surs = []; let needApprove = false;
    for (const r of rows) { const kind = f['k_' + r.asset], q = num(f['q_' + r.asset]); if (!kind || !q) continue; if (q > r.inUse) return { err: 'Số lượng ' + r.a.name + ' vượt số đang dùng (' + r.inUse + ').' };
      const s = std(r.asset, kind), pIn = String(f['p_' + r.asset] || '').trim(), price = pIn === '' ? s : num(pIn); if (kind === 'Sửa chữa' && pIn === '') return { err: 'Nhập chi phí sửa chữa thực tế cho ' + r.a.name + '.' };
      const ua = (db.unitAssets || []).find(x => x.unit === j.unit && x.asset === r.asset), isPre = false;
      if (kind !== 'Sửa chữa' && price !== s) needApprove = true; if (pre[r.asset]) needApprove = true;
      lines.push({ asset: r.asset, name: r.a.name, kind, qty: q, std: kind === 'Sửa chữa' ? price : s, price, amount: q * price, owner: ua ? ua.owner || 'Công ty' : 'Công ty', to: ownerOfLine(j.unit, ua), pre: !!pre[r.asset] || isPre }); }
    for (const s of sur) { const q = num(f['sq_' + s.id]), p = num(f['sp_' + s.id]); if (q && p) { surs.push({ item: s.id, name: s.name, qty: q, price: p, std: s.price, amount: q * p }); const lateOk = ['PT-09', 'PT-02'].includes(s.id) && f.actualOut && p === lateSuggest(U(j.unit), f.actualOut, +($('lateQ') ? $('lateQ').dataset.np : 0) || 0).amount; if (p !== +s.price && +s.price && !lateOk) needApprove = true; } }
    if (needApprove && mgr && st.role === 'gd') needApprove = false;
    const tot = lines.reduce((t, l) => t + l.amount, 0) + surs.reduce((t, l) => t + l.amount, 0), ded = needApprove ? 0 : Math.min(held, tot);
    return { lines, surs, tot, ded, refund: needApprove ? 0 : held - ded, extra: needApprove ? 0 : tot - ded, needApprove };
  }
  const upd = () => { const r = calcCo(Object.fromEntries(new FormData($('sheet')))); $('coQuote').innerHTML = r.err ? `<span class="neg">${esc(r.err)}</span>` : `Tổng đền bù tài sản ${vnd(r.lines.reduce((t, l) => t + l.amount, 0))} · phụ thu ${vnd(r.surs.reduce((t, l) => t + l.amount, 0))} · <b>khách phải chịu ${vnd(r.tot)}</b><br>${r.needApprove ? '<span class="b warn">Đổi giá so với bảng giá hoặc tài sản hỏng sẵn: gửi quản lý duyệt, chưa khấu trừ cọc</span>' : `Khấu trừ cọc <b>${vnd(r.ded)}</b> · <b>tiền cọc phải hoàn lại khách ${vnd(r.refund)}</b> · khách phải thanh toán thêm <b class="${r.extra ? 'neg' : ''}">${vnd(r.extra)}</b>`}`; };
  $('sheet').oninput = upd; upd();
}
function settleDeposit(b, claim, f) { // khấu trừ cọc theo phiếu đã duyệt, hoàn phần còn lại
  let held = N.assetHeld(b);
  const claims = (claim ? [claim] : []).concat((db.claims || []).filter(c => c.booking === b.id && c !== claim)).filter(c => N.claimOk(c));
  for (const c of claims) { const due = N.claimDue(db, c), d = Math.min(held, due); if (d > 0) { b.assetDeductions = (b.assetDeductions || []).concat([{ claim: c.id, amount: d, date: T, by: who() }]); held -= d; } }
  const pending = (db.claims || []).some(c => c.booking === b.id && ['Chờ duyệt', 'Tranh chấp'].includes(c.status));
  if (held > 0 && !pending) b.payments.push(newPay('asset', -held, f, 'Hoàn cọc tài sản'));
  return { held, pending };
}

// ---------- Màn hình Tài sản & đồ dùng ----------
V['tai-san'] = () => {
  const tabs = [['dm', 'Danh mục & giá đền bù'], ['ph', 'Bảng giá phụ thu'], ['can', 'Tài sản từng căn'], ['mh', 'Mất, hỏng, mua bổ sung & sửa chữa']];
  const tab = st.filter.ts || 'dm';
  return `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="ts-tab" data-id="${k}">${l}</button>`).join('')}</div>` + ({ dm: tsCatalog, ph: tsSurcharge, can: tsUnit, mh: tsIssues })[tab]();
};
function tsCatalog() {
  const gd = st.role === 'gd', g = st.filter.tsg || '', list = N.assetsOf(db).filter(a => !g || a.group === g), stored = (db.assets || []).length > 0;
  return `${!stored ? '<p class="note">Đang dùng bảng giá minh họa trong tài liệu. Giám đốc bấm vào một dòng để đặt giá chính thức, hoặc nhập từ file CSV (Excel → Lưu thành CSV).</p>' : ''}
  <div class="bar"><label class="f"><span>Nhóm</span><select id="tsg">${opt('', 'Tất cả', g)}${N.ASSET_GROUPS.map(x => opt(x, x, g)).join('')}</select></label><span class="sp"></span>${gd ? '<button class="btn ghost" data-act="as-new">+ Tài sản</button><label class="btn ghost" style="display:inline-flex;align-items:center">Nhập CSV<input type="file" id="assetCsv" accept=".csv,text/csv" hidden></label>' : ''}<button class="btn ghost" data-act="as-xlsx">Xuất Excel</button><button class="btn ghost" data-act="price-print" data-id="">In bảng giá</button></div>
  ${table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Nhóm' }, { h: 'ĐVT' }, ...(seeCost() ? [{ h: 'Giá nhập', n: 1 }] : []), { h: 'Đền khi mất', n: 1 }, { h: 'Đền khi hỏng (tham khảo)', n: 1 }, { h: 'Sửa chữa' }, { h: 'Áp dụng từ' }, { h: 'Trạng thái' }],
    list.map(a => Object.assign([esc(a.id), esc(a.name), esc(a.group), esc(a.unit || ''), ...(seeCost() ? [money(a.cost || 0)] : []), `<b>${money(a.lostPrice || 0)}</b>`, money(a.damagePrice || 0), esc(a.repairMode || ''), fmtD(a.from || ''), a.active === false ? '<span class="b mute">Ngừng</span>' : a.group === 'Vật tư tiêu hao' ? '<span class="b mute">Tiêu hao, không đền</span>' : '<span class="b ok">Đang dùng</span>'], gd ? { _click: 'as-edit', _id: a.id } : {})))}
  <p class="mute" style="font-size:12px">Nhân viên check-out chỉ chọn tài sản và số lượng; đổi mức đền bù cần quản lý duyệt. Phiếu đã xác nhận giữ nguyên giá tại thời điểm lập, không đổi khi sửa bảng giá. Vật tư tiêu hao cung cấp miễn phí không tính đền bù.</p>`;
}
function assetForm(id) {
  const list = N.assetsOf(db), a = id ? { ...list.find(x => x.id === id) } : { id: nextId('TS-', list, 3), name: '', group: N.ASSET_GROUPS[0], unit: 'Chiếc', cost: 0, lostPrice: 0, damagePrice: 0, repairMode: 'Theo chi phí sửa chữa thực tế', from: T, active: true, note: '' };
  modal(id ? 'Sửa ' + id : 'Thêm tài sản, đồ dùng', `<div class="fg">${field('name', 'Tên tài sản', 'text', a.name, { req: 1 })}${field('group', 'Nhóm', 'select', '', { options: N.ASSET_GROUPS.map(x => opt(x, x, a.group)).join('') })}${field('unit', 'Đơn vị tính', 'text', a.unit)}${field('cost', 'Giá mua / giá nhập', 'number', a.cost, { min: 0, step: 1000 })}${field('lostPrice', 'Giá đền khi mất', 'number', a.lostPrice, { min: 0, step: 1000 })}${field('damagePrice', 'Giá đền tham khảo khi hỏng', 'number', a.damagePrice, { min: 0, step: 1000 })}${field('repairMode', 'Cách tính sửa chữa', 'select', '', { options: ['Theo chi phí sửa chữa thực tế', 'Theo giá đền khi hỏng', 'Thỏa thuận với khách'].map(x => opt(x, x, a.repairMode)).join('') })}${field('from', 'Áp dụng mức giá từ ngày', 'date', a.from)}${field('active', 'Đang sử dụng', 'checkbox', a.active !== false)}${field('note', 'Ghi chú', 'textarea', a.note || '')}</div>
    ${(a.history || []).length ? '<p class="mute" style="font-size:12px">Lịch sử giá: ' + a.history.slice(-6).map(h => fmtD(h.at.slice(0, 10)) + ' ' + esc(h.user) + ': ' + money(h.from) + ' → ' + money(h.to)).join(' · ') + '</p>' : ''}`, f => {
    if (!f.name.trim()) return 'Nhập tên.'; const arr = (db.assets && db.assets.length) ? db.assets : JSON.parse(JSON.stringify(N.ASSET_DEFAULT));
    const k = arr.findIndex(x => x.id === a.id), old = k >= 0 ? arr[k] : null, n = { ...(old || {}), id: a.id, name: f.name.trim(), group: f.group, unit: f.unit.trim() || 'Chiếc', cost: num(f.cost), lostPrice: num(f.lostPrice), damagePrice: num(f.damagePrice), repairMode: f.repairMode, from: f.from || T, active: !!f.active, note: f.note };
    if (old && (+old.lostPrice !== n.lostPrice || +old.damagePrice !== n.damagePrice)) n.history = (old.history || []).concat([{ at: new Date().toISOString(), user: who(), from: +old.lostPrice, to: n.lostPrice, dmgFrom: +old.damagePrice, dmgTo: n.damagePrice }]);
    if (k >= 0) arr[k] = n; else arr.push(n); db.assets = arr; log('Sửa giá đền bù', n.id + ' · ' + n.name + ' · mất ' + vnd(n.lostPrice)); commit('Đã lưu ' + n.id);
  });
}
function tsSurcharge() {
  const gd = st.role === 'gd', list = N.surchargesOf(db);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Phụ thu dịch vụ tách riêng với bồi thường tài sản. Chỉ khấu trừ vào cọc các khoản khách có nghĩa vụ trả theo chính sách, thỏa thuận.</p>${gd ? '<button class="btn ghost" data-act="sc-new">+ Khoản phụ thu</button>' : ''}</div>
  ${table([{ h: 'Mã' }, { h: 'Dịch vụ' }, { h: 'Đơn giá', n: 1 }, { h: 'ĐVT' }, { h: 'Điều kiện áp dụng' }, { h: 'Hiệu lực' }, { h: '' }], list.map(s => Object.assign([esc(s.id), esc(s.name), money(s.price), esc(s.unit), esc(s.cond || ''), fmtD(s.from || '') + ' → ' + (s.to ? fmtD(s.to) : 'nay'), s.active === false ? '<span class="b mute">Ngừng</span>' : '<span class="b ok">Đang dùng</span>'], gd ? { _click: 'sc-edit', _id: s.id } : {})))}`;
}
function tsUnit() {
  const uid = st.filter.tsu && U(st.filter.tsu).id ? st.filter.tsu : db.units[0]?.id; if (!uid) return '<div class="empty">Chưa có căn.</div>';
  const u = U(uid), rows = N.unitAssetState(db, uid), can = ['gd', 'vh', 'kt'].includes(st.role), moves = (db.assetMoves || []).filter(m => m.unit === uid).slice().reverse();
  const val = rows.reduce((t, r) => t + r.current * (+r.a.cost || 0), 0);
  return `<div class="bar"><label class="f"><span>Căn</span><select id="tsu">${db.units.map(x => opt(x.id, x.id + ' · ' + x.type + ' · ' + x.mode, uid)).join('')}</select></label><span class="sp"></span>
    ${can ? `<button class="btn ghost" data-act="ua-tpl" data-id="${esc(uid)}">Sao chép mẫu ${esc(u.type)}</button><button class="btn ghost" data-act="ua-add" data-id="${esc(uid)}">+ Tài sản vào căn</button><button class="btn" data-act="am-new" data-id="${esc(uid)}">+ Chứng từ tài sản</button><button class="btn ghost" data-act="ua-save-tpl" data-id="${esc(uid)}">Lưu làm mẫu ${esc(u.type)}</button>` : ''}<button class="btn ghost" data-act="price-print" data-id="${esc(uid)}">In bảng giá căn</button></div>
  <div class="kpis">${kpi('Số mã tài sản', rows.length, esc(u.mode), true)}${kpi('Đang hỏng', rows.reduce((t, r) => t + r.damaged, 0), 'chờ sửa / thanh lý')}${kpi('Đã mất (lũy kế)', rows.reduce((t, r) => t + r.lost, 0), '')}${seeCost() ? kpi('Giá trị hiện có', tr(val), 'theo giá nhập') : ''}</div>
  ${table([{ h: 'Tài sản' }, { h: 'Nhóm' }, { h: 'Chủ sở hữu' }, { h: 'Bàn giao ban đầu', n: 1 }, { h: 'Hiện có', n: 1 }, { h: 'Đang dùng', n: 1 }, { h: 'Hỏng', n: 1 }, { h: 'Mất', n: 1 }, { h: 'Đã thay thế', n: 1 }, { h: 'Giá đền', n: 1 }, { h: 'Ngày cấp' }],
    rows.map(r => [esc(r.a.name), esc(r.a.group || ''), esc(r.owner || 'Công ty'), r.initial, r.current, `<b>${r.inUse}</b>`, r.damaged ? `<span class="neg">${r.damaged}</span>` : 0, r.lost || 0, r.replaced || 0, money(N.lostPriceOf(db, uid, r.asset)) + (r.lostPrice != null && r.lostPrice !== '' ? ' <span class="mute" style="font-size:11px">giá riêng</span>' : ''), fmtD(r.handoverDate || '')]), { empty: 'Chưa có tài sản. Bấm "Sao chép mẫu" để lập nhanh theo loại căn.' })}
  ${sec('Lịch sử chứng từ tài sản ' + uid, 'Mọi thay đổi số lượng đều có chứng từ; không sửa trực tiếp số lượng hiện có.', table([{ h: 'Số' }, { h: 'Ngày' }, { h: 'Loại' }, { h: 'Tài sản' }, { h: 'SL', n: 1 }, { h: 'Chi phí', n: 1 }, { h: 'Bên chịu' }, { h: 'Liên kết' }, { h: 'Ghi chú' }, { h: 'Người lập' }], moves.slice(0, 100).map(m => [esc(m.id), fmtD(m.date), esc(m.type), esc(N.assetById(db, m.asset).name), m.qty, m.cost ? money(m.cost) : '', esc(m.bearer || ''), esc([m.booking, m.claim].filter(Boolean).join(' · ')), esc(m.note || ''), esc(m.user || '')]), { empty: 'Chưa có chứng từ.' }))}`;
}
function unitAssetForm(uid) {
  const have = new Set((db.unitAssets || []).filter(x => x.unit === uid).map(x => x.asset)), gd = st.role === 'gd', u = U(uid);
  modal('Thêm tài sản vào ' + uid, `<div class="fg">${field('asset', 'Tài sản', 'select', '', { options: N.assetsOf(db).filter(a => !have.has(a.id) && a.active !== false).map(a => opt(a.id, a.name + ' · ' + a.group)).join('') })}${field('qty', 'Số lượng bàn giao ban đầu', 'number', 1, { min: 0 })}${field('owner', 'Chủ sở hữu', 'select', '', { options: ['Công ty', 'Chủ nhà'].map(x => opt(x, x, u.mode === 'Công ty thuê' ? 'Công ty' : 'Chủ nhà')).join('') })}${field('date', 'Ngày cấp', 'date', T)}${gd ? field('lostPrice', 'Giá đền riêng của căn khi mất (trống = theo danh mục)', 'number', '', { min: 0, step: 1000 }) + field('damagePrice', 'Giá đền riêng khi hỏng (trống = theo danh mục)', 'number', '', { min: 0, step: 1000 }) : ''}</div>`, f => {
    if (!f.asset) return 'Không còn tài sản nào để thêm.'; const ua = { id: 'UA-' + uid + '-' + f.asset, unit: uid, asset: f.asset, initialQty: num(f.qty), owner: f.owner, handoverDate: f.date };
    if (gd && String(f.lostPrice || '').trim() !== '') ua.lostPrice = num(f.lostPrice); if (gd && String(f.damagePrice || '').trim() !== '') ua.damagePrice = num(f.damagePrice);
    db.unitAssets = (db.unitAssets || []).concat([ua]); log('Thêm tài sản vào căn', uid + ' · ' + N.assetById(db, f.asset).name + ' × ' + ua.initialQty); commit('Đã thêm vào ' + uid);
  });
}
function assetMoveForm(uid) {
  const rows = N.unitAssetState(db, uid), u = U(uid), oc = db.ownerContracts.find(c => c.unit === uid);
  if (!rows.length) return toast('Căn chưa có tài sản.');
  modal('Chứng từ tài sản ' + uid, `<div class="fg">${field('type', 'Loại chứng từ', 'select', '', { options: Object.keys(N.MOVE_TYPES).filter(x => x !== 'Bàn giao ban đầu').map(x => opt(x, x)).join('') })}${field('asset', 'Tài sản', 'select', '', { options: rows.map(r => opt(r.asset, r.a.name + ' · đang dùng ' + r.inUse + ', hỏng ' + r.damaged)).join('') })}${field('qty', 'Số lượng', 'number', 1, { min: 1 })}${field('date', 'Ngày', 'date', T)}
    ${field('cost', 'Chi phí thực tế (mua, sửa)', 'number', 0, { min: 0, step: 1000 })}${field('bearer', 'Bên chịu chi phí', 'select', '', { options: ['Công ty', 'Chủ nhà'].map(x => opt(x, x, u.mode !== 'Công ty thuê' && oc && oc.repairBy === 'Chủ nhà' ? 'Chủ nhà' : 'Công ty')).join('') })}${field('claim', 'Phiếu bồi thường liên quan (nếu có)', 'select', '', { options: opt('', '— Không —') + (db.claims || []).filter(c => c.unit === uid).map(c => opt(c.id, c.id + ' · ' + c.booking)).join('') })}${field('paid', 'Đã chi tiền ngay (tạo phiếu chi)', 'checkbox', true)}${accFields()}${field('note', 'Ghi chú', 'text', '')}</div>
    <p class="mute" style="font-size:12px">Chủ nhà chịu: công ty ứng tiền, khoản này trừ vào đối soát chủ nhà. Phiếu chi chỉ là dòng tiền; chi phí tính vào lãi lỗ căn theo chứng từ này, không tính hai lần.</p>`, f => {
    const r = rows.find(x => x.asset === f.asset), q = num(f.qty), t = N.MOVE_TYPES[f.type] || {};
    if (q <= 0) return 'Số lượng phải lớn hơn 0.'; if ((t.use || 0) < 0 && q > r.inUse) return 'Vượt số đang dùng (' + r.inUse + ').'; if ((t.dmg || 0) < 0 && q > r.damaged) return 'Vượt số đang hỏng (' + r.damaged + ').';
    const mv = { id: nextId('CT-', db.assetMoves || [], 6), date: f.date || T, unit: uid, asset: f.asset, type: f.type, qty: q, cost: num(f.cost), bearer: num(f.cost) ? f.bearer : '', claim: f.claim || '', note: f.note.trim(), user: who() };
    db.assetMoves = (db.assetMoves || []).concat([mv]);
    if (mv.cost && (f.paid === 'on' || f.paid === true)) db.ledger.push({ id: nextId('PC-', db.ledger.filter(x => String(x.id).startsWith('PC-'))), date: mv.date, type: 'chi', amount: mv.cost, party: 'Mua sắm / sửa chữa ' + uid, cat: 'Tài sản, sửa chữa', note: f.type + ' ' + r.a.name + ' × ' + q + (mv.bearer === 'Chủ nhà' ? ' (chủ nhà chịu, trừ đối soát)' : ''), ref: 'am:' + mv.id, method: f.account === 'Quỹ tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản', account: f.account, doc: f.doc.trim() });
    log('Chứng từ tài sản', mv.id + ' · ' + uid + ' · ' + f.type + ' ' + r.a.name + ' × ' + q + (mv.cost ? ' · ' + vnd(mv.cost) : '')); commit('Đã lưu ' + mv.id);
  });
}
function tsIssues() {
  const all = db.units.flatMap(u => N.unitAssetState(db, u.id).filter(r => r.damaged || r.lost).map(r => ({ u, r })));
  const claims = (db.claims || []).map(c => { const mv = (db.assetMoves || []).filter(m => m.claim === c.id && +m.cost > 0), comp = N.claimOk(c) ? (c.lines || []).reduce((t, l) => t + l.amount, 0) : 0, cost = mv.reduce((t, m) => t + +m.cost, 0), loss = (c.lines || []).reduce((t, l) => t + l.qty * (+N.assetById(db, l.asset).cost || 0), 0); return { c, comp, cost, loss, bear: [...new Set(mv.map(m => m.bearer))].join(', '), to: [...new Set((c.lines || []).map(l => l.to))].join(', ') }; });
  return `${sec('Tài sản đang hỏng / đã mất', '', table([{ h: 'Căn' }, { h: 'Tài sản' }, { h: 'Chủ sở hữu' }, { h: 'Đang hỏng', n: 1 }, { h: 'Mất lũy kế', n: 1 }, { h: 'Đang dùng', n: 1 }, { h: 'Bàn giao ban đầu', n: 1 }, { h: 'Cần bổ sung', n: 1 }], all.map(({ u, r }) => Object.assign([esc(u.id), esc(r.a.name), esc(r.owner || ''), r.damaged, r.lost, r.inUse, r.initial, Math.max(0, r.initial - r.inUse)], { _click: 'ts-unit', _id: u.id })), { empty: 'Không có tài sản hỏng hoặc mất.' }))}
  ${seeCost() ? sec('Tiền đền bù so với chi phí sửa chữa, mua thay', 'Không mặc định toàn bộ tiền đền bù là lợi nhuận: so sánh với chi phí thực tế và giá trị tài sản bị tổn thất.', table([{ h: 'Phiếu' }, { h: 'Căn' }, { h: 'Trạng thái' }, { h: 'Đền bù từ khách', n: 1 }, { h: 'Chi phí sửa / mua thay', n: 1 }, { h: 'Giá trị tổn thất (giá nhập)', n: 1 }, { h: 'Chênh lệch thu − chi', n: 1 }, { h: 'Bên hưởng đền bù' }, { h: 'Bên chịu chi phí' }], claims.map(x => [esc(x.c.id), esc(x.c.unit), `<span class="b ${DB_ST[x.c.status]}">${esc(x.c.status)}</span>`, money(x.comp), money(x.cost), money(x.loss), `<b class="${x.comp - x.cost < 0 ? 'neg' : ''}">${money(x.comp - x.cost)}</b>${!x.cost && x.comp ? '<br><span class="mute" style="font-size:11px">chưa mua thay / sửa</span>' : ''}`, esc(x.to), esc(x.bear || '—')]), { empty: 'Chưa có phiếu bồi thường.' })) : ''}`;
}

// ---------- Màn hình Tiền cọc, hủy & bồi thường ----------
V['tien-coc'] = () => {
  const tabs = [['coc', 'Tiền cọc đang giữ'], ['huy', 'Hủy & hoàn tiền'], ['bt', 'Phiếu bồi thường'], ['cs', 'Chính sách hủy & mức cọc'], ['bc', 'Báo cáo']];
  const tab = st.filter.tc2 || 'coc';
  return `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="tc-tab" data-id="${k}">${l}</button>`).join('')}</div>` + ({ coc: tcDeposits, huy: tcCancels, bt: tcClaims, cs: tcPolicies, bc: tcReport })[tab]();
};
const firstUse = b => b.items.map(N.itemStart).sort()[0] || '';
function tcDeposits() {
  const fut = db.bookings.filter(b => N.isActive(b) && firstUse(b) > T && N.bkPaid(b) > 0), reserved = db.bookings.filter(b => !N.isActive(b) && N.cancelsOf(b).some(c => c.handling === 'Bảo lưu tiền cọc') && N.roomBalance(b) > 0);
  const asset = db.bookings.filter(b => N.assetHeld(b) > 0), roomAll = db.bookings.reduce((t, b) => t + (b.payments || []).filter(p => N.ptype(p) === 'room' && p.amount > 0 && !p.transfer).reduce((x, p) => x + p.amount, 0), 0);
  const out = b => (b.checkouts || []).length > 0;
  return `<div class="kpis">${kpi('Tiền phòng, cọc giữ phòng đã thu', tr(roomAll), 'lũy kế', true)}${kpi('Cọc giữ phòng đang quản lý', tr(fut.reduce((t, b) => t + N.bkPaid(b), 0) + reserved.reduce((t, b) => t + N.roomBalance(b), 0)), fut.length + ' booking chưa sử dụng · ' + reserved.length + ' bảo lưu')}${kpi('Cọc tài sản đang giữ', tr(asset.reduce((t, b) => t + N.assetHeld(b), 0)), asset.length + ' booking')}${kpi('Cọc tài sản chờ hoàn (đã check-out)', tr(asset.filter(out).reduce((t, b) => t + N.assetHeld(b), 0)), asset.filter(out).length + ' booking')}</div>
  <p class="mute" style="font-size:13px">Tiền cọc là nghĩa vụ với khách, không phải doanh thu. Doanh thu phòng ghi nhận theo đêm sử dụng; tiền cọc bị mất ghi nhận khi hủy; khấu trừ cọc để đền bù không tạo thêm tiền thu lần hai.</p>
  ${sec('Cọc đảm bảo tài sản đang giữ', '', table([{ h: 'Booking' }, { h: 'Khách' }, { h: 'Căn' }, { h: 'Trả phòng' }, { h: 'Đã thu', n: 1 }, { h: 'Đã khấu trừ', n: 1 }, { h: 'Đã hoàn', n: 1 }, { h: 'Đang giữ', n: 1 }, { h: 'Tình trạng' }, { h: '' }],
    asset.map(b => { const r = b.items.find(i => i.kind === 'room'), pend = (db.claims || []).some(c => c.booking === b.id && ['Chờ duyệt', 'Tranh chấp'].includes(c.status)); return [`<a href="#" data-act="bk-open" data-id="${esc(b.id)}">${esc(b.id)}</a>`, esc(b.guest), esc(r ? r.unit : ''), r ? fmtD(r.to) : '', money(N.assetCollected(b)), money(N.assetDeducted(b)), money(N.assetRefunded(b)), `<b>${money(N.assetHeld(b))}</b>`, out(b) ? (pend ? '<span class="b warn">Chờ duyệt phiếu bồi thường</span>' : '<span class="b bad">Đã check-out, chờ hoàn</span>') : '<span class="b mute">Đang lưu trú / chưa đến</span>', PAYR() && out(b) && !pend ? `<button class="btn sm" data-act="dep-settle" data-id="${esc(b.id)}">Khấu trừ & hoàn cọc</button>` : '']; }), { empty: 'Không giữ cọc tài sản nào.' }))}
  ${sec('Cọc giữ phòng của booking chưa sử dụng', '', table([{ h: 'Booking' }, { h: 'Khách' }, { h: 'Ngày sử dụng' }, { h: 'Tổng', n: 1 }, { h: 'Cọc yêu cầu', n: 1 }, { h: 'Đã thu', n: 1 }, { h: 'Còn phải thu', n: 1 }], fut.sort((a, b) => firstUse(a).localeCompare(firstUse(b))).slice(0, 150).map(b => Object.assign([esc(b.id), esc(b.guest), fmtD(firstUse(b)), money(N.bkTotal(b)), money(N.roomDepReq(db, b)), money(N.bkPaid(b)), money(Math.max(0, -N.roomBalance(b)))], { _click: 'bk-open', _id: b.id })), { empty: 'Không có.' }))}`;
}
function tcCancels() {
  const list = db.bookings.filter(b => N.cancelsOf(b).length).flatMap(b => N.cancelsOf(b).map(c => ({ b, c }))).sort((x, y) => y.c.at.localeCompare(x.c.at));
  const refundable = db.bookings.filter(b => N.cancelsOf(b).length && N.roomBalance(b) > 0 && !N.cancelsOf(b).some(c => c.handling === 'Bảo lưu tiền cọc') && (!N.isActive(b) || N.roomBalance(b) > 0 && N.cancelsOf(b).length));
  const refunded = db.bookings.reduce((t, b) => t + (N.cancelsOf(b).length ? -(b.payments || []).filter(p => N.ptype(p) === 'room' && p.amount < 0 && !p.transfer).reduce((x, p) => x + p.amount, 0) : 0), 0);
  return `<div class="kpis">${kpi('Booking hủy', list.length, list.filter(x => !x.c.full).length + ' hủy một phần', true)}${kpi('Tiền cọc khách bị mất', tr(list.reduce((t, x) => t + x.c.forfeited + x.c.extraDue, 0)), 'gồm phí hủy phải thu')}${kpi('Cần hoàn khách', tr(refundable.reduce((t, b) => t + N.roomBalance(b), 0)), refundable.length + ' khách chưa được hoàn')}${kpi('Đã hoàn khách', tr(refunded), '')}${kpi('Lãi / lỗ từ hủy', tr(list.reduce((t, x) => t + x.c.forfeited + x.c.extraDue - x.c.supplierCost - x.c.compensation, 0)), 'sau chi phí NCC, bồi thường')}</div>
  ${refundable.length ? sec('Khách chưa được hoàn tiền', '', table([{ h: 'Booking' }, { h: 'Khách' }, { h: 'Điện thoại' }, { h: 'Phải hoàn', n: 1 }, { h: '' }], refundable.map(b => [`<a href="#" data-act="bk-open" data-id="${esc(b.id)}">${esc(b.id)}</a>`, esc(b.guest), esc(b.phone || ''), `<b class="neg">${money(N.roomBalance(b))}</b>`, PAYR() ? `<button class="btn sm" data-act="refund-room" data-id="${esc(b.id)}">Hoàn tiền</button>` : ''])), '') : ''}
  ${sec('Danh sách hủy', 'Booking hủy và lịch sử thanh toán không bị xoá.', table([{ h: 'Ngày' }, { h: 'Booking' }, { h: 'Khách' }, { h: 'Nguyên nhân' }, { h: 'Phạm vi' }, { h: 'Giá trị hủy', n: 1 }, { h: 'Đã trả', n: 1 }, { h: 'Khách mất', n: 1 }, { h: 'Phí phải thu', n: 1 }, { h: 'NCC + bồi thường', n: 1 }, { h: 'Xử lý' }, { h: 'Người hủy' }],
    list.map(({ b, c }) => Object.assign([fmtD(c.at), esc(b.id), esc(b.guest), esc(c.reason), c.full ? 'Toàn bộ' : 'Một phần', money(c.V), money(c.paid), money(c.forfeited), money(c.extraDue), money(c.supplierCost + c.compensation), esc(c.handling) + (c.target ? ' ' + esc(c.target) : '') + (c.override ? ' <span class="b warn">thỏa thuận</span>' : ''), esc(c.by || '')], { _click: 'bk-open', _id: b.id })), { empty: 'Chưa có booking hủy.' }))}`;
}
function tcClaims() {
  const list = (db.claims || []).slice().reverse(), gd = st.role === 'gd';
  return `<div class="kpis">${kpi('Tổng đền bù đã duyệt', tr(list.filter(N.claimOk).reduce((t, c) => t + N.claimTotal(c), 0)), list.length + ' phiếu', true)}${kpi('Chờ duyệt', list.filter(c => c.status === 'Chờ duyệt').length, '')}${kpi('Đang tranh chấp', tr(list.filter(c => c.status === 'Tranh chấp').reduce((t, c) => t + N.claimTotal(c), 0)), 'không ghi nhận thu nhập')}${kpi('Khách còn nợ đền bù', tr(list.reduce((t, c) => t + Math.max(0, N.claimDue(db, c)), 0)), '')}</div>
  ${table([{ h: 'Phiếu' }, { h: 'Ngày' }, { h: 'Booking' }, { h: 'Căn' }, { h: 'Khách' }, { h: 'Tổng', n: 1 }, { h: 'Đã khấu trừ', n: 1 }, { h: 'Đã thu thêm', n: 1 }, { h: 'Chưa thu', n: 1 }, { h: 'Trạng thái' }, { h: 'Người kiểm tra' }],
    list.map(c => Object.assign([esc(c.id), fmtD(c.date), esc(c.booking), esc(c.unit), esc(c.guest || ''), money(N.claimTotal(c)), money(N.claimDeducted(db, c)), money(N.claimCollected(db, c)), `<b class="${N.claimDue(db, c) > 0 ? 'neg' : ''}">${money(Math.max(0, N.claimDue(db, c)))}</b>`, `<span class="b ${DB_ST[c.status]}">${esc(c.status)}</span>`, esc(c.checker || '')], { _click: 'db-open', _id: c.id })), { empty: 'Chưa có phiếu bồi thường.' })}`;
}
function claimHtml(c, print) {
  const b = db.bookings.find(x => x.id === c.booking) || {};
  return `${print ? `<h1>Phiếu bồi thường ${esc(c.id)}</h1><p>Booking ${esc(c.booking)} · căn ${esc(c.unit)} · ngày ${fmtD(c.date)} · khách ${esc(c.guest || '')} ${esc(c.phone || '')}</p>` : ''}
    <table class="${print ? '' : 'mini-t'}"><tr><th>Tài sản / khoản</th><th>Hình thức</th><th class="n">SL</th><th class="n">Đơn giá</th><th class="n">Thành tiền</th>${print ? '' : '<th>Bên hưởng</th>'}</tr>${(c.lines || []).map(l => `<tr><td>${esc(l.name)}${l.pre ? ' (đã ghi nhận hỏng/thiếu trước khi nhận phòng)' : ''}</td><td>${esc(l.kind)}</td><td class="n">${l.qty}</td><td class="n">${money(l.price)}${+l.price !== +l.std ? ' <span class="mute">(bảng giá ' + money(l.std) + ')</span>' : ''}</td><td class="n">${money(l.amount)}</td>${print ? '' : `<td>${esc(l.to)}</td>`}</tr>`).join('')}${(c.surcharges || []).map(l => `<tr><td>${esc(l.name)}</td><td>Phụ thu</td><td class="n">${l.qty}</td><td class="n">${money(l.price)}</td><td class="n">${money(l.amount)}</td>${print ? '' : '<td>Công ty</td>'}</tr>`).join('')}<tr><th colspan="4">Tổng khách phải chịu</th><th class="n">${money(N.claimTotal(c))}</th>${print ? '' : '<th></th>'}</tr></table>
    <p>Đã khấu trừ cọc ${vnd(N.claimDeducted(db, c))} · đã thu thêm ${vnd(N.claimCollected(db, c))} · chưa thu ${vnd(Math.max(0, N.claimDue(db, c)))}${b.id ? ' · cọc còn giữ ' + vnd(N.assetHeld(b)) : ''}</p>
    <p class="mute">Trạng thái: ${esc(c.status)} · kiểm tra: ${esc(c.checker || '')} · khách ${c.guestConfirm ? 'đã đồng ý' : 'chưa xác nhận'}${c.approvedBy ? ' · duyệt: ' + esc(c.approvedBy) : ''}${c.reason ? ' · ' + esc(c.reason) : ''}</p>${thumbs(c.photos)}`;
}
function claimOpen(id) {
  const c = (db.claims || []).find(x => x.id === id), gd = st.role === 'gd', mgr = PAYR(), b = db.bookings.find(x => x.id === c.booking);
  modal('Phiếu bồi thường ' + c.id, claimHtml(c) + ((c.history || []).length ? '<p class="mute" style="font-size:12px">Lịch sử: ' + c.history.map(h => new Date(h.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) + ' ' + esc(h.user || '') + ': ' + esc(h.action)).join(' · ') + '</p>' : '') +
    `<div class="bar" style="flex-wrap:wrap"><button class="btn ghost" data-act="db-print" data-id="${esc(c.id)}">In / gửi phiếu</button>${gd && c.status !== 'Đã duyệt' ? `<button class="btn" data-act="db-st" data-id="${esc(c.id)}|Đã duyệt">Duyệt</button>` : ''}${gd && c.status !== 'Tranh chấp' ? `<button class="btn ghost" data-act="db-st" data-id="${esc(c.id)}|Tranh chấp">Đánh dấu tranh chấp</button>` : ''}${gd && c.status !== 'Miễn' ? `<button class="btn ghost" data-act="db-st" data-id="${esc(c.id)}|Miễn">Miễn đền bù</button>` : ''}${mgr && N.claimOk(c) && b && N.claimDue(db, c) > 0 && N.assetHeld(b) > 0 ? `<button class="btn" data-act="dep-settle" data-id="${esc(b.id)}">Khấu trừ cọc</button>` : ''}${N.claimDue(db, c) > 0 ? `<button class="btn ghost" data-act="db-collect" data-id="${esc(c.id)}">Thu thêm từ khách</button>` : ''}</div>`, null);
}
function tcPolicies() {
  const gd = st.role === 'gd', D = N.depSettings(db), ps = N.cancelPoliciesOf(db), stored = (db.cancelPolicies || []).length > 0;
  return `${!stored ? '<p class="note">Đang dùng chính sách hủy minh họa. Giám đốc bấm vào dòng để đặt chính sách chính thức. Booking giữ chính sách đã lưu khi tạo, không tự đổi theo chính sách mới.</p>' : ''}
  ${sec('Chính sách hủy booking', 'Khi nhiều chính sách cùng khớp, chọn chính sách cụ thể nhất (căn → loại căn → sản phẩm → nhóm khách) theo ngày sử dụng.', table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Sản phẩm' }, { h: 'Nhóm khách' }, { h: 'Loại căn / căn' }, { h: 'Mốc hủy' }, { h: 'Không đến', n: 1 }, { h: 'Phí hủy' }, { h: 'Áp dụng' }],
    ps.map(p => Object.assign([esc(p.id), esc(p.name), esc({ room: 'Phòng', ticket: 'Vé du thuyền', combo: 'Combo', '*': 'Mọi sản phẩm' }[p.product] || p.product), esc(p.group === '*' || !p.group ? 'Mọi nhóm' : GROUP[p.group]), esc((p.unit && p.unit !== '*' ? p.unit : p.unitType && p.unitType !== '*' ? p.unitType : 'Mọi căn')), (p.rules || []).slice().sort((a, b) => b.days - a.days).map(r => 'từ ' + r.days + ' ngày: mất ' + r.lose + '%').join('<br>'), p.noShow + '%', p.feeType === 'fixed' ? money(p.fee) : p.feeType === 'pct' ? p.fee + '% giá trị' : '—', fmtD(p.from || '') + ' → ' + (p.to ? fmtD(p.to) : 'nay') + (p.active === false ? ' <span class="b mute">Tắt</span>' : '')], gd ? { _click: 'cp-edit', _id: p.id } : {}))))}
  ${gd ? '<div class="bar"><span class="sp"></span><button class="btn ghost" data-act="cp-new">+ Chính sách hủy</button></div>' : ''}
  ${sec('Mức tiền cọc mặc định', 'Áp dụng khi tạo booking; có thể nhập mức riêng cho từng booking.', table([{ h: 'Khoản' }, { h: 'Mức' }], [['Cọc giữ phòng', D.roomPct + '% giá trị booking'], ...Object.entries(D.asset).map(([k, v]) => ['Cọc đảm bảo tài sản ' + k, money(v) + ' đ / căn'])]), gd ? '<button class="btn ghost" data-act="dep-set">Sửa mức cọc</button>' : '')}`;
}
function cancelPolicyForm(id) {
  const list = N.cancelPoliciesOf(db), p = id ? JSON.parse(JSON.stringify(list.find(x => x.id === id))) : { id: nextId('HUY-', list, 2), name: '', product: 'room', group: '*', unitType: '*', unit: '*', from: T, to: '', rules: [{ days: 15, lose: 0 }, { days: 7, lose: 50 }, { days: 0, lose: 100 }], noShow: 100, feeType: 'none', fee: 0, active: true };
  modal(id ? 'Sửa ' + id : 'Chính sách hủy mới', `<div class="fg">${field('name', 'Tên chính sách', 'text', p.name, { req: 1, full: 1 })}${field('product', 'Sản phẩm', 'select', '', { options: [['room', 'Phòng'], ['ticket', 'Vé du thuyền'], ['combo', 'Combo phòng + tàu'], ['*', 'Mọi sản phẩm']].map(([k, v]) => opt(k, v, p.product)).join('') })}${field('group', 'Nhóm khách', 'select', '', { options: opt('*', 'Mọi nhóm', p.group) + Object.entries(GROUP).map(([k, v]) => opt(k, v, p.group)).join('') })}${field('unitType', 'Loại căn', 'select', '', { options: ['*', 'Studio', '1PN', '2PN', '3PN', 'Villa'].map(x => opt(x, x === '*' ? 'Mọi loại' : x, p.unitType || '*')).join('') })}${field('unit', 'Căn cụ thể', 'select', '', { options: opt('*', 'Mọi căn', p.unit || '*') + db.units.map(u => opt(u.id, u.id, p.unit)).join('') })}
    ${field('rules', 'Mốc hủy: mỗi dòng "số ngày trước nhận phòng : % tiền cọc bị mất"', 'textarea', p.rules.slice().sort((a, b) => b.days - a.days).map(r => r.days + ' : ' + r.lose).join('\n'))}${field('noShow', '% mất cọc khi không đến nhận phòng', 'number', p.noShow, { min: 0 })}${field('feeType', 'Phí hủy thêm', 'select', '', { options: [['none', 'Không'], ['fixed', 'Số tiền cố định'], ['pct', '% giá trị booking']].map(([k, v]) => opt(k, v, p.feeType)).join('') })}${field('fee', 'Mức phí hủy', 'number', p.fee, { min: 0, step: 'any' })}${field('from', 'Thời điểm kinh doanh: từ ngày', 'date', p.from)}${field('to', 'đến ngày (trống = nay)', 'date', p.to)}${field('active', 'Đang áp dụng', 'checkbox', p.active !== false)}</div>`, f => {
    const rules = f.rules.split('\n').map(x => x.trim()).filter(Boolean).map(x => x.split(':').map(y => num(y))); if (!f.name.trim()) return 'Nhập tên.'; if (!rules.length || rules.some(r => r.length !== 2 || r[1] < 0 || r[1] > 100)) return 'Mốc hủy không hợp lệ.';
    const arr = (db.cancelPolicies && db.cancelPolicies.length) ? db.cancelPolicies : JSON.parse(JSON.stringify(N.CANCEL_DEFAULT));
    const n = { id: p.id, name: f.name.trim(), product: f.product, group: f.group, unitType: f.unitType, unit: f.unit, from: f.from, to: f.to, rules: rules.map(([days, lose]) => ({ days, lose })), noShow: Math.min(100, num(f.noShow)), feeType: f.feeType, fee: +f.fee || 0, active: !!f.active };
    const k = arr.findIndex(x => x.id === n.id); if (k >= 0) arr[k] = n; else arr.push(n); db.cancelPolicies = arr; log('Sửa chính sách hủy', n.id + ' · ' + n.name); commit('Đã lưu ' + n.id);
  });
}
function depSetForm() {
  const D = N.depSettings(db);
  modal('Mức tiền cọc mặc định', `<div class="fg">${field('roomPct', 'Cọc giữ phòng (% giá trị booking)', 'number', D.roomPct, { min: 0 })}${Object.entries(D.asset).map(([k, v]) => field('a_' + k, 'Cọc tài sản ' + k, 'number', v, { min: 0, step: 100000 })).join('')}</div>`, f => {
    db.depositSettings = { roomPct: num(f.roomPct), asset: Object.fromEntries(Object.keys(D.asset).map(k => [k, num(f['a_' + k])])) }; log('Sửa mức cọc', JSON.stringify(db.depositSettings)); commit('Đã lưu mức cọc');
  });
}
function tcReport() {
  const p = st.filter.dp || 'm', y = st.filter.dy || st.month.slice(0, 4), q = +(st.filter.dq || Math.ceil(+st.month.slice(5) / 3)), uf = st.filter.du || '', of = st.filter.do || '';
  const ms = monthsOf(p, y, q), inP = d => ms.includes(ym(d || '')), okU = id => (!uf || id === uf) && (!of || U(id).owner === of);
  const cx = db.bookings.flatMap(b => N.cancelsOf(b).filter(c => inP(c.at) && (c.items || []).some(i => i.kind !== 'room' || okU(i.unit))).map(c => ({ b, c })));
  const cl = (db.claims || []).filter(c => inP(c.date) && okU(c.unit)), mv = (db.assetMoves || []).filter(m => inP(m.date) && okU(m.unit));
  const sumL = (f) => cl.filter(N.claimOk).reduce((t, c) => t + (c.lines || []).filter(f).reduce((x, l) => x + l.amount, 0), 0);
  const refunds = db.bookings.reduce((t, b) => t + -(b.payments || []).filter(x => N.ptype(x) === 'room' && x.amount < 0 && !x.transfer && inP(x.date) && N.cancelsOf(b).length).reduce((s, x) => s + x.amount, 0), 0);
  const assetRef = db.bookings.reduce((t, b) => t + -(b.payments || []).filter(x => N.ptype(x) === 'asset' && x.amount < 0 && inP(x.date)).reduce((s, x) => s + x.amount, 0), 0);
  const R = [['Tổng tiền cọc giữ phòng đã thu trong kỳ', db.bookings.reduce((t, b) => t + (b.payments || []).filter(x => N.ptype(x) === 'room' && x.amount > 0 && !x.transfer && inP(x.date)).reduce((s, x) => s + x.amount, 0), 0)],
    ['Cọc tài sản đã thu trong kỳ', db.bookings.reduce((t, b) => t + (b.payments || []).filter(x => N.ptype(x) === 'asset' && x.amount > 0 && inP(x.date)).reduce((s, x) => s + x.amount, 0), 0)], ['Cọc tài sản đã hoàn trong kỳ', assetRef],
    ['Booking bị hủy (số lượng)', cx.length], ['Tổng tiền cọc khách bị mất', cx.reduce((t, x) => t + x.c.forfeited + x.c.extraDue, 0)], ['Tổng tiền cần hoàn khách (phát sinh trong kỳ)', cx.reduce((t, x) => t + x.c.refundDue, 0)], ['Tổng tiền đã hoàn khách hủy', refunds],
    ['Chi phí NCC + bồi thường khách do hủy', cx.reduce((t, x) => t + x.c.supplierCost + x.c.compensation, 0)], ['Lãi / lỗ từ booking hủy', cx.reduce((t, x) => t + x.c.forfeited + x.c.extraDue - x.c.supplierCost - x.c.compensation, 0)],
    ['Tổng tiền đền bù tài sản (đã duyệt)', sumL(() => true)], ['Đền bù thuộc công ty', sumL(l => l.to !== 'Chủ nhà')], ['Đền bù thuộc chủ nhà', sumL(l => l.to === 'Chủ nhà')], ['Phụ thu khấu trừ / thu thêm', cl.filter(N.claimOk).reduce((t, c) => t + (c.surcharges || []).reduce((x, l) => x + l.amount, 0), 0)],
    ['Đền bù đang tranh chấp (chưa ghi nhận)', cl.filter(c => c.status === 'Tranh chấp').reduce((t, c) => t + N.claimTotal(c), 0)], ['Tổng chi phí sửa chữa', mv.filter(m => m.type === 'Sửa xong').reduce((t, m) => t + +m.cost, 0)], ['Tổng chi phí mua bổ sung, thay thế', mv.filter(m => ['Mua bổ sung', 'Thay thế', 'Cấp thêm'].includes(m.type)).reduce((t, m) => t + +m.cost, 0)],
    ['Công nợ bồi thường chưa thu hồi (toàn bộ)', (db.claims || []).filter(c => okU(c.unit)).reduce((t, c) => t + Math.max(0, N.claimDue(db, c)), 0)],
    ['Tài sản mất trong kỳ (số lượng)', mv.filter(m => m.type === 'Mất').reduce((t, m) => t + m.qty, 0)], ['Tài sản hỏng trong kỳ (số lượng)', mv.filter(m => m.type === 'Hỏng').reduce((t, m) => t + m.qty, 0)]];
  st._tcr = { title: p === 'm' ? fmtM(ms[0]) : p === 'q' ? 'Quý ' + q + '/' + y : 'Năm ' + y, rows: R };
  const years = []; for (let i = +T.slice(0, 4) - 2; i <= +T.slice(0, 4); i++) years.push(String(i));
  return `<div class="bar"><label class="f"><span>Kỳ</span><select id="dp">${opt('m', 'Tháng ' + fmtM(st.month), p)}${opt('q', 'Quý', p)}${opt('y', 'Năm', p)}</select></label>${p !== 'm' ? `<label class="f"><span>Năm</span><select id="dy">${years.map(x => opt(x, x, y)).join('')}</select></label>` : ''}${p === 'q' ? `<label class="f"><span>Quý</span><select id="dq">${[1, 2, 3, 4].map(x => opt(String(x), 'Quý ' + x, String(q))).join('')}</select></label>` : ''}
    <label class="f"><span>Căn</span><select id="du">${opt('', 'Tất cả', uf)}${db.units.map(u => opt(u.id, u.id, uf)).join('')}</select></label><label class="f"><span>Chủ nhà</span><select id="do">${opt('', 'Tất cả', of)}${db.owners.map(o => opt(o.id, o.name, of)).join('')}</select></label><span class="sp"></span><button class="btn ghost" data-act="tcr-xlsx">Xuất Excel</button></div>
  ${table([{ h: 'Chỉ tiêu' }, { h: st._tcr.title, n: 1 }], R.map(([a, v]) => [esc(a), /số lượng/.test(a) ? v : money(v)]), { stack: false })}
  ${sec('Khách còn nợ tiền đền bù', '', table([{ h: 'Phiếu' }, { h: 'Booking' }, { h: 'Khách' }, { h: 'Căn' }, { h: 'Chưa thu', n: 1 }], (db.claims || []).filter(c => N.claimDue(db, c) > 0 && okU(c.unit)).map(c => Object.assign([esc(c.id), esc(c.booking), esc(c.guest || ''), esc(c.unit), money(N.claimDue(db, c))], { _click: 'db-open', _id: c.id })), { empty: 'Không có.' }))}`;
}

// ================= HOA HỒNG BÁN HÀNG =================
const LEADS = N.LEAD;
const staffName = id => (db.staff.find(s => s.id === id) || {}).name || id || '—';
const staffOpts = (sel, none = '— Không —') => opt('', none, sel || '') + db.staff.filter(s => s.active !== false || s.id === sel).sort((a, b) => (a.dept === 'Sale' ? 0 : 1) - (b.dept === 'Sale' ? 0 : 1)).map(s => opt(s.id, s.id + ' · ' + s.name + ' · ' + s.dept, sel)).join('');
const defLead = (group, seller) => group === 'ctv' ? 'ctv' : group === 'dt' ? 'buon' : seller ? 'tu-tim' : 'phan-giao';
const roomCount = b => b.items.filter(i => i.kind === 'room').length;
const nightCount = b => b.items.filter(i => i.kind === 'room').reduce((t, i) => t + (i.nights || []).length, 0);
const HHST = { 'Chờ duyệt': 'warn', 'Đã duyệt': 'ok', 'Từ chối': 'bad' };
const commOfBooking = id => (db.commissions || []).filter(e => e.booking === id);
const sumAmt = (a, f) => a.filter(f || (() => true)).reduce((t, e) => t + e.amount, 0);
function commPaid(e) { // hoa hồng đã duyệt được trả qua bảng lương kỳ e.month chưa
  const P = N.payrollOf(db, e.month); if (!P || P.status === 'Nháp') return false;
  const r = payRows(e.month).find(x => x.staff === e.staff); return !!r && r.left <= 0;
}
const commExpected = b => N.isActive(b) ? N.commCalc(db, b).reduce((t, l) => t + l.amount, 0) : 0;
const itemLabel = (b, k) => { const i = b && (itemByKey(b, k) || (b.cancels || []).flatMap(c => c.items || []).find(x => String(x.uid) === String(k))); return !i ? '—' : i.kind === 'room' ? esc(i.unit) + ' · ' + (i.nights || []).length + ' đêm' : esc((db.ticketProducts.find(p => p.id === i.product) || {}).name || i.product) + ' × ' + i.qty; };
let recBusy = false;
function autoReconcile() {
  if (!PAYR() || recBusy || !$('modal').hidden || !db) return;
  const add = N.commReconcile(db, who()); if (!add.length) return;
  recBusy = true; try { db.commissions = db.commissions || []; db.commissions.push(...add); log('Đối chiếu hoa hồng', add.length + ' bút toán · ' + vnd(add.reduce((t, e) => t + e.amount, 0))); commit(); } finally { recBusy = false; }
}

V['hoa-hong'] = () => {
  setTimeout(autoReconcile, 0);
  const tabs = [['so', 'Sổ hoa hồng'], ['cs', 'Chính sách'], ['bc', 'Doanh số & hoa hồng'], ['ln', 'Lợi nhuận booking']];
  const tab = st.filter.hh || 'so';
  return `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="hh-tab" data-id="${k}">${l}</button>`).join('')}</div>` + ({ so: hhBook, cs: hhPolicies, bc: hhReport, ln: hhProfit })[tab]();
};

function hhBook() {
  const m = st.month, E = db.commissions || [], pend = E.filter(e => e.status === 'Chờ duyệt'), inM = E.filter(e => e.month === m);
  const S = N.commSettings(db), gd = st.role === 'gd';
  const future = db.bookings.filter(b => N.isActive(b) && b.seller).reduce((t, b) => t + N.commCalc(db, b).filter(l => ym(l.end) >= S.startMonth && !N.commEligible(db, b, l)).reduce((x, l) => x + l.amount, 0), 0);
  const appr = sumAmt(inM, e => e.status === 'Đã duyệt'), paid = sumAmt(inM, e => e.status === 'Đã duyệt' && commPaid(e));
  const row = e => { const b = db.bookings.find(x => x.id === e.booking);
    return Object.assign([esc(e.id), `<a href="#" data-act="bk-open" data-id="${esc(e.booking)}">${esc(e.booking)}</a>`, esc(staffName(e.staff)), itemLabel(b, e.item), esc(N.CPRODUCT[e.kind] || e.kind), fmtM(e.month), esc(e.type) + '<br><span class="mute" style="font-size:12px">' + esc(e.reason || '') + '</span>', `<b class="${e.amount < 0 ? 'neg' : ''}">${money(e.amount)}</b>`,
      `<span class="b ${HHST[e.status]}">${esc(e.status)}</span>${e.status === 'Đã duyệt' && commPaid(e) ? ' <span class="b ok">Đã trả</span>' : ''}`,
      e.status === 'Chờ duyệt' && gd ? `<button class="btn" data-act="hh-ok" data-id="${esc(e.id)}">Duyệt</button> <button class="btn ghost" data-act="hh-no" data-id="${esc(e.id)}">Từ chối</button>` : esc(e.approvedBy || '')]); };
  const cols = [{ h: 'Mã' }, { h: 'Booking' }, { h: 'Nhân viên' }, { h: 'Sản phẩm' }, { h: 'Mảng' }, { h: 'Kỳ lương' }, { h: 'Loại' }, { h: 'Số tiền', n: 1 }, { h: 'Trạng thái' }, { h: '' }];
  return `<div class="kpis">${kpi('Hoa hồng dự kiến', tr(future), 'booking chưa đủ điều kiện', true)}${kpi('Chờ duyệt', tr(sumAmt(pend)), pend.length + ' bút toán')}${kpi('Đã duyệt kỳ ' + fmtM(m), tr(appr), 'vào bảng lương ' + fmtM(m))}${kpi('Đã thanh toán / chưa', tr(paid) + ' / ' + tr(appr - paid), 'qua bảng lương')}</div>
  <p class="mute" style="font-size:13px">Điều kiện hưởng: booking ${S.requirePaid ? 'đã thu đủ tiền' : ''}${S.requirePaid && S.requireUsed ? ', ' : ''}${S.requireUsed ? 'khách đã sử dụng xong (trả phòng / đi tàu)' : ''}; hủy, hoàn tiền thì không hưởng${S.cancelKeep ? ' (trừ khi công ty giữ tiền cọc)' : ''}. Tính cho sản phẩm sử dụng từ ${fmtM(S.startMonth)}. Hệ thống tự đối chiếu mỗi khi mở trang: khoản tăng chờ giám đốc duyệt, khoản giảm do hủy / đổi booking tự trừ.</p>
  ${pend.length ? sec('Chờ duyệt', gd ? '' : 'Giám đốc duyệt hoặc từ chối.', table(cols, pend.map(row)), gd ? `<button class="btn" data-act="hh-ok-all">Duyệt tất cả (${pend.length})</button>` : '') : ''}
  ${sec('Sổ hoa hồng kỳ lương ' + fmtM(m), 'Mỗi dòng gắn với booking, sản phẩm (căn / vé), nhân viên bán. Bút toán không sửa, không xoá; thay đổi được ghi bằng bút toán điều chỉnh.', table(cols, inM.slice().reverse().map(row), { empty: 'Chưa có hoa hồng trong kỳ.', foot: ['Tổng', '', '', '', '', '', '', money(sumAmt(inM, e => e.status !== 'Từ chối')), '', ''] }))}`;
}

function hhPolicies() {
  const gd = st.role === 'gd', ps = N.policiesOf(db), S = N.commSettings(db), stored = (db.commissionPolicies || []).length > 0;
  const rateTxt = p => ['pctRevenue', 'pctProfit'].includes(p.method) ? p.rate + '%' : money(p.rate) + ' đ';
  return `${!stored ? '<p class="note">Đang dùng chính sách mặc định. Giám đốc bấm vào một dòng để sửa hoặc thêm chính sách mới.</p>' : ''}
  ${sec('Chính sách hoa hồng', 'Khi nhiều chính sách cùng khớp, hệ thống chọn chính sách cụ thể nhất (theo nhân viên → sản phẩm → loại căn → nguồn khách), áp dụng theo ngày tạo booking.', table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Nguồn khách' }, { h: 'Sản phẩm' }, { h: 'Nhân viên' }, { h: 'Loại căn' }, { h: 'Cách tính' }, { h: 'Mức', n: 1 }, { h: 'Áp dụng' }, { h: '' }],
    ps.map(p => Object.assign([esc(p.id), esc(p.name), esc(p.lead === '*' ? 'Mọi nguồn' : LEADS[p.lead]), esc(N.CPRODUCT[p.product]), esc(!p.staff || p.staff === '*' ? 'Mọi nhân viên' : staffName(p.staff)), esc(!p.unitType || p.unitType === '*' ? 'Mọi loại' : p.unitType), esc(N.CMETHOD[p.method]), rateTxt(p), fmtD(p.from) + ' → ' + (p.to ? fmtD(p.to) : 'nay'), p.active === false ? '<span class="b mute">Tắt</span>' : '<span class="b ok">Đang dùng</span>'], gd ? { _click: 'cs-edit', _id: p.id } : {}))))}
  ${gd ? '<div class="bar"><span class="sp"></span><button class="btn ghost" data-act="cs-new">+ Chính sách mới</button></div>' : ''}
  ${sec('Điều kiện xác nhận hoa hồng', '', table([{ h: 'Điều kiện' }, { h: 'Cài đặt' }], [['Booking phải thu đủ tiền', S.requirePaid ? 'Có' : 'Không'], ['Khách phải sử dụng xong (trả phòng, đi tàu)', S.requireUsed ? 'Có' : 'Không'], ['Booking hủy nhưng công ty giữ tiền cọc vẫn tính', S.cancelKeep ? 'Có' : 'Không'], ['Booking hủy và hoàn toàn bộ tiền', 'Không hưởng'], ['Tính cho sản phẩm sử dụng từ tháng', fmtM(S.startMonth)]]), gd ? '<button class="btn ghost" data-act="cs-set">Sửa điều kiện</button>' : '')}`;
}
function policyForm(id) {
  const ex = id ? N.policiesOf(db).find(p => p.id === id) : null;
  const p = ex ? { ...ex } : { name: '', lead: 'tu-tim', product: 'room', staff: '*', unitType: '*', method: 'unit', rate: 0, from: T, to: '', active: true, note: '' };
  modal(id ? 'Sửa chính sách ' + id : 'Chính sách hoa hồng mới', `<div class="fg">${field('name', 'Tên chính sách', 'text', p.name, { req: 1, full: 1 })}
    ${field('lead', 'Nguồn khách', 'select', '', { options: opt('*', 'Mọi nguồn', p.lead) + Object.entries(LEADS).map(([k, v]) => opt(k, v, p.lead)).join('') })}${field('product', 'Sản phẩm, dịch vụ', 'select', '', { options: Object.entries(N.CPRODUCT).map(([k, v]) => opt(k, v, p.product)).join('') })}
    ${field('staff', 'Nhân viên', 'select', '', { options: opt('*', 'Mọi nhân viên', p.staff || '*') + db.staff.map(s => opt(s.id, s.id + ' · ' + s.name, p.staff)).join('') })}${field('unitType', 'Loại căn', 'select', '', { options: ['*', 'Studio', '1PN', '2PN', '3PN', 'Villa'].map(x => opt(x, x === '*' ? 'Mọi loại' : x, p.unitType || '*')).join('') })}
    ${field('method', 'Cách tính', 'select', '', { options: Object.entries(N.CMETHOD).map(([k, v]) => opt(k, v, p.method)).join('') })}${field('rate', 'Mức (đồng mỗi căn / đêm / booking / vé, hoặc % với cách tính theo %)', 'number', p.rate, { min: 0, step: 'any' })}
    ${field('from', 'Áp dụng từ ngày', 'date', p.from, { req: 1 })}${field('to', 'Đến ngày (trống = đến nay)', 'date', p.to)}${field('active', 'Đang áp dụng', 'checkbox', p.active !== false)}${field('note', 'Ghi chú', 'textarea', p.note || '')}</div>
    <p class="mute" style="font-size:12px">Thay đổi chính sách áp dụng cho các booking đủ điều kiện chưa ghi nhận; hoa hồng đã duyệt không bị sửa, chênh lệch (nếu có) được ghi bằng bút toán điều chỉnh.</p>`, f => {
    if (!f.name.trim()) return 'Nhập tên chính sách.'; if (f.to && f.to < f.from) return 'Ngày kết thúc phải sau ngày bắt đầu.'; if (num(f.rate) < 0) return 'Mức không được âm.';
    if (['pctRevenue', 'pctProfit'].includes(f.method) && +f.rate > 100) return 'Phần trăm không quá 100.';
    const list = (db.commissionPolicies && db.commissionPolicies.length) ? db.commissionPolicies : JSON.parse(JSON.stringify(N.COMM_DEFAULT));
    const np = { id: id || nextId('CS-', list, 2), name: f.name.trim(), lead: f.lead, product: f.product, staff: f.staff, unitType: f.unitType, method: f.method, rate: +f.rate || 0, from: f.from, to: f.to, active: !!f.active, note: f.note };
    const k = list.findIndex(x => x.id === np.id); if (k >= 0) list[k] = np; else list.push(np);
    db.commissionPolicies = list; log('Sửa chính sách hoa hồng', np.id + ' · ' + np.name); commit('Đã lưu ' + np.id);
  });
}
function commSetForm() {
  const S = N.commSettings(db);
  modal('Điều kiện xác nhận hoa hồng', `<div class="fg">${field('requirePaid', 'Booking phải thu đủ tiền', 'checkbox', S.requirePaid, { full: 1 })}${field('requireUsed', 'Khách phải sử dụng xong (trả phòng, đi tàu)', 'checkbox', S.requireUsed, { full: 1 })}${field('cancelKeep', 'Booking hủy nhưng công ty giữ tiền cọc vẫn tính hoa hồng', 'checkbox', S.cancelKeep, { full: 1 })}${field('startMonth', 'Tính hoa hồng cho sản phẩm sử dụng từ tháng', 'month', S.startMonth)}</div><p class="mute" style="font-size:12px">Booking hủy và hoàn toàn bộ tiền luôn không hưởng hoa hồng.</p>`, f => {
    if (!/^\d{4}-\d{2}$/.test(f.startMonth || '')) return 'Chọn tháng bắt đầu.';
    db.commissionSettings = { requirePaid: !!f.requirePaid, requireUsed: !!f.requireUsed, cancelKeep: !!f.cancelKeep, startMonth: f.startMonth }; log('Sửa điều kiện hoa hồng', JSON.stringify(db.commissionSettings)); commit('Đã lưu điều kiện');
  });
}

function hhReport() {
  const p = st.filter.hp || 'm', y = st.filter.hy || st.month.slice(0, 4), q = +(st.filter.hq || Math.ceil(+st.month.slice(5) / 3));
  const ms = monthsOf(p, y, q), inP = d => ms.includes(ym(d || ''));
  const bs = db.bookings.filter(b => N.isActive(b) && inP(b.createdAt)), E = (db.commissions || []).filter(e => ms.includes(e.month) && e.status === 'Đã duyệt');
  const lead = b => N.leadOf(db, b), retail = b => ['tu-tim', 'phan-giao'].includes(lead(b));
  const ids = [...new Set(bs.map(b => b.seller || '').concat(E.map(e => e.staff)))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  const rows = ids.map(sid => { const B = bs.filter(b => (b.seller || '') === sid), EE = E.filter(e => e.staff === sid);
    const r = { sid, name: sid ? staffName(sid) : 'Chưa gán nhân viên bán', n: B.length, sales: B.reduce((t, b) => t + N.bkTotal(b), 0), whole: B.filter(b => !retail(b)).reduce((t, b) => t + roomCount(b), 0), retail: B.filter(retail).reduce((t, b) => t + roomCount(b), 0),
      self: B.filter(b => lead(b) === 'tu-tim').reduce((t, b) => t + N.bkTotal(b), 0), assigned: B.filter(b => lead(b) === 'phan-giao').reduce((t, b) => t + N.bkTotal(b), 0), exp: B.reduce((t, b) => t + commExpected(b), 0), appr: sumAmt(EE), paid: sumAmt(EE, commPaid) };
    r.unpaid = r.appr - r.paid; return r; });
  const K = ['n', 'sales', 'whole', 'retail', 'self', 'assigned', 'exp', 'appr', 'paid', 'unpaid'], tot = Object.fromEntries(K.map(k => [k, rows.reduce((t, r) => t + r[k], 0)]));
  const bySrc = Object.keys(LEADS).map(k => { const B = bs.filter(b => lead(b) === k); return [esc(LEADS[k]), B.length, B.reduce((t, b) => t + roomCount(b), 0), B.reduce((t, b) => t + nightCount(b), 0), money(B.reduce((t, b) => t + N.bkTotal(b), 0)), money(B.reduce((t, b) => t + commExpected(b), 0))]; });
  const title = p === 'm' ? fmtM(ms[0]) : p === 'q' ? 'Quý ' + q + '/' + y : 'Năm ' + y;
  st._hh = { title, rows: rows.map(r => [r.name + (r.sid ? ' (' + r.sid + ')' : ''), ...K.map(k => r[k])]), total: ['Tổng', ...K.map(k => tot[k])] };
  const years = []; for (let i = +T.slice(0, 4) - 2; i <= +T.slice(0, 4) + 1; i++) years.push(String(i));
  return `<div class="bar"><label class="f"><span>Kỳ</span><select id="hp">${opt('m', 'Tháng đang chọn (' + fmtM(st.month) + ')', p)}${opt('q', 'Quý', p)}${opt('y', 'Năm', p)}</select></label>
    ${p !== 'm' ? `<label class="f"><span>Năm</span><select id="hy">${years.map(x => opt(x, x, y)).join('')}</select></label>` : ''}${p === 'q' ? `<label class="f"><span>Quý</span><select id="hq">${[1, 2, 3, 4].map(x => opt(String(x), 'Quý ' + x, String(q))).join('')}</select></label>` : ''}<span class="sp"></span><button class="btn ghost" data-act="hh-xlsx">Xuất Excel</button></div>
  <p class="mute" style="font-size:12px">Doanh số tính theo booking tạo trong kỳ (không gồm báo giá, hủy). Hoa hồng đã duyệt / đã thanh toán tính theo kỳ lương.</p>
  <div class="kpis">${kpi('Doanh số ' + title, tr(tot.sales), tot.n + ' booking', true)}${kpi('Căn bán lẻ / bán buôn', tot.retail + ' / ' + tot.whole, 'bán buôn gồm CTV, đại lý, đối tác')}${kpi('Khách tự tìm / phân giao', tr(tot.self) + ' / ' + tr(tot.assigned), '')}${kpi('Hoa hồng dự kiến / đã duyệt', tr(tot.exp) + ' / ' + tr(tot.appr), 'chưa trả ' + tr(tot.unpaid))}</div>
  ${sec('Theo nhân viên bán', '', table([{ h: 'Nhân viên' }, { h: 'Booking', n: 1 }, { h: 'Doanh số', n: 1 }, { h: 'Căn bán buôn', n: 1 }, { h: 'Căn bán lẻ', n: 1 }, { h: 'DT khách tự tìm', n: 1 }, { h: 'DT khách phân giao', n: 1 }, { h: 'HH dự kiến', n: 1 }, { h: 'HH đã duyệt', n: 1 }, { h: 'Đã thanh toán', n: 1 }, { h: 'Chưa thanh toán', n: 1 }],
    rows.map(r => ['<span style="white-space:nowrap">' + esc(r.name) + '</span>', r.n, money(r.sales), r.whole, r.retail, money(r.self), money(r.assigned), money(r.exp), money(r.appr), money(r.paid), `<span class="${r.unpaid > 0 ? 'neg' : ''}">${money(r.unpaid)}</span>`]),
    { foot: ['Tổng', tot.n, money(tot.sales), tot.whole, tot.retail, money(tot.self), money(tot.assigned), money(tot.exp), money(tot.appr), money(tot.paid), money(tot.unpaid)], empty: 'Không có booking trong kỳ.' }))}
  ${sec('Theo nguồn khách', '', table([{ h: 'Nguồn khách' }, { h: 'Booking', n: 1 }, { h: 'Số căn', n: 1 }, { h: 'Đêm phòng', n: 1 }, { h: 'Doanh số', n: 1 }, { h: 'HH dự kiến', n: 1 }], bySrc))}`;
}

function hhProfit() {
  const m = st.month, inM = b => b.items.some(i => ym(i.kind === 'room' ? i.from : i.date) === m);
  const bs = db.bookings.filter(b => inM(b) && (N.isActive(b) || commOfBooking(b.id).length));
  const rows = bs.map(b => { const ip = b.items.map(i => N.itemProfit(db, b, i)); const rev = ip.reduce((t, x) => t + x.revenue, 0) + (b.surcharge || 0), cost = ip.reduce((t, x) => t + x.cost, 0);
    const rec = commOfBooking(b.id).filter(e => e.status !== 'Từ chối'), comm = rec.length ? sumAmt(rec) : commExpected(b), fee = b.commission || 0;
    return { b, rev, cost, fee, comm, est: !rec.length, profit: rev - cost - fee - comm }; }).sort((a, b) => a.profit - b.profit);
  const s = k => rows.reduce((t, r) => t + r[k], 0);
  return `<p class="mute" style="font-size:13px">Booking có ngày sử dụng trong ${fmtM(m)}. Doanh thu là phần của công ty (căn chủ nhà chỉ tính phí quản lý); giá vốn trực tiếp gồm tiền thuê căn theo đêm và giá vốn vé. Lợi nhuận này trước chi phí vận hành phân bổ (dọn phòng, giặt là, điện nước…) — xem đủ ở Báo cáo hiệu quả.</p>
  <div class="kpis">${kpi('Doanh thu công ty', tr(s('rev')), rows.length + ' booking', true)}${kpi('Giá vốn trực tiếp', tr(s('cost')), '')}${kpi('Hoa hồng NV + phí kênh', tr(s('comm') + s('fee')), '')}${kpi('Lợi nhuận sau hoa hồng', tr(s('profit')), '')}</div>
  ${table([{ h: 'Booking' }, { h: 'Nhân viên bán' }, { h: 'Nguồn khách' }, { h: 'Sản phẩm' }, { h: 'Doanh thu Cty', n: 1 }, { h: 'Giá vốn', n: 1 }, { h: 'Phí kênh', n: 1 }, { h: 'HH nhân viên', n: 1 }, { h: 'Lợi nhuận', n: 1 }],
    rows.slice(0, 250).map(r => Object.assign([esc(r.b.id) + ' ' + badge(r.b.status), esc(r.b.seller ? staffName(r.b.seller) : '—'), esc(LEADS[N.leadOf(db, r.b)]), r.b.items.map((i, k) => itemLabel(r.b, k)).join('<br>'), money(r.rev), money(r.cost), money(r.fee), money(r.comm) + (r.est && r.comm ? '<br><span class="mute" style="font-size:11px">dự kiến</span>' : ''), `<b class="${r.profit < 0 ? 'neg' : 'pos'}">${money(r.profit)}</b>`], { _click: 'bk-open', _id: r.b.id })),
    { foot: ['Tổng', '', '', '', money(s('rev')), money(s('cost')), money(s('fee')), money(s('comm')), money(s('profit'))], empty: 'Không có booking.' })}`;
}

function bkCommSection(b) {
  const cl = N.commCalc(db, b), E = commOfBooking(b.id), mgr = PAYR();
  const appr = sumAmt(E, e => e.status === 'Đã duyệt'), pend = sumAmt(E, e => e.status === 'Chờ duyệt'), exp = commExpected(b), pos = E.filter(e => e.status === 'Đã duyệt' && e.amount > 0);
  const pay = !E.length ? 'Chưa ghi nhận' : !pos.length ? (pend ? 'Chờ duyệt' : '—') : pos.every(commPaid) ? 'Đã thanh toán' : 'Chưa thanh toán (kỳ lương ' + [...new Set(pos.filter(e => !commPaid(e)).map(e => fmtM(e.month)))].join(', ') + ')';
  const rate = l => !l.method ? '—' : ['pctRevenue', 'pctProfit'].includes(l.method) ? l.rate + '%' : money(l.rate);
  return `<h3 style="font-size:15px;margin:14px 0 6px">Hoa hồng bán hàng</h3>
    <div class="kv"><span>Nhân viên chốt</span><b>${esc(b.seller ? staffName(b.seller) : 'Chưa gán')}</b><span>Nhân viên tìm khách</span><span>${esc(b.finder ? staffName(b.finder) : b.seller ? staffName(b.seller) : '—')}</span><span>Nguồn khách</span><span>${esc(LEADS[N.leadOf(db, b)])}</span><span>Số căn / đêm</span><span>${roomCount(b)} căn · ${nightCount(b)} đêm</span>
    <span>Dự kiến / đã duyệt / chờ duyệt</span><span>${money(exp)} / <b>${money(appr)}</b> / ${money(pend)}</span><span>Thanh toán hoa hồng</span><span>${esc(pay)}</span></div>
    ${cl.length ? table([{ h: 'Sản phẩm' }, { h: 'Chính sách' }, { h: 'Cách tính' }, { h: 'Mức', n: 1 }, { h: 'Hoa hồng', n: 1 }, { h: 'Đủ điều kiện' }], cl.map(l => [itemLabel(b, l.k), esc(l.policyName), esc(N.CMETHOD[l.method] || ''), rate(l), money(l.amount), N.commEligible(db, b, l) ? '<span class="b ok">Đủ</span>' : '<span class="b mute">Chưa</span>']), { stack: false }) : ''}
    ${mgr ? `<div class="fg" style="margin-top:10px">${field('cSeller', 'Nhân viên chốt booking', 'select', '', { options: staffOpts(b.seller) })}${field('cFinder', 'Nhân viên tìm khách', 'select', '', { options: staffOpts(b.finder, '— Như người chốt —') })}${field('cLead', 'Nguồn khách hàng', 'select', '', { options: Object.entries(LEADS).map(([k, v]) => opt(k, v, N.leadOf(db, b))).join('') })}${field('cOver', 'Mức hoa hồng duyệt riêng cho booking (trống = theo chính sách)', 'number', b.commOverride ?? '', { min: 0, step: 1000 })}${field('cNote', 'Lý do / ghi chú duyệt', 'text', b.commNote || '', { full: 1 })}</div>`
      : '<p class="mute" style="font-size:12px">Đổi nhân viên bán, nguồn khách hoặc mức hoa hồng: nhờ giám đốc hoặc kế toán thực hiện.</p>'}
    ${(b.commHistory || []).length ? '<p class="mute" style="font-size:12px;margin-top:6px">Lịch sử: ' + b.commHistory.slice(-5).map(h => new Date(h.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) + ' ' + esc(h.user) + ' đổi ' + Object.keys(h.to).map(k => esc(k) + ': ' + esc(String(h.from[k])) + ' → ' + esc(String(h.to[k]))).join(', ')).join(' · ') + '</p>' : ''}`;
}
function payCommModal(staffId) {
  const m = st.month, r = payRows(m).find(x => x.staff === staffId); if (!r) return;
  const list = (db.commissions || []).filter(e => e.staff === staffId && e.month === m && e.status === 'Đã duyệt');
  modal('Hoa hồng ' + r.name + ' · kỳ ' + fmtM(m), `<table class="mini-t"><tr><td>Hoa hồng bán phòng</td><td>${money(r.commRoom || 0)}</td></tr><tr><td>Hoa hồng bán vé du thuyền</td><td>${money(r.commTicket || 0)}</td></tr><tr><td>Hoa hồng dịch vụ khác</td><td>${money(r.commOther || 0)}</td></tr><tr><td>Hoa hồng khác nhập tay (không gắn booking)</td><td>${money(r.commManual != null ? r.commManual : r.commission)}</td></tr><tr><th>Tổng hoa hồng</th><th>${money(r.commission)}</th></tr></table>
    ${table([{ h: 'Bút toán' }, { h: 'Booking' }, { h: 'Sản phẩm' }, { h: 'Loại' }, { h: 'Số tiền', n: 1 }], list.map(e => { const b = db.bookings.find(x => x.id === e.booking); return [esc(e.id), `<a href="#" data-act="bk-open" data-id="${esc(e.booking)}">${esc(e.booking)}</a>` + (b ? '<br><span class="mute" style="font-size:12px">' + esc(b.guest || '') + '</span>' : ''), itemLabel(b, e.item), esc(e.type), money(e.amount)]; }), { empty: 'Không có hoa hồng gắn booking trong kỳ.', stack: false })}`, null);
}

// ================= NHÂN SỰ, TIỀN LƯƠNG, BẢO HIỂM =================
const PAYR = () => ['gd', 'kt'].includes(st.role);
const who = () => API ? (me && (me.name || me.username)) : ROLES[st.role];
const INS_ST = ['Tham gia', 'Không tham gia', 'Tạm dừng'];
const DEPTS = ['Dọn phòng', 'Check-in/out', 'Kho', 'Kế toán', 'Sale', 'Quản lý'];
const PST = { 'Nháp': 'warn', 'Đã duyệt': 'ok', 'Đã chốt': 'mute' };
const ledgerOf = (cat, ref) => db.ledger.filter(l => l.cat === cat && l.ref === ref).reduce((s, l) => s + l.amount, 0);
const advOf = (m, id) => ledgerOf('Tạm ứng lương', 'adv:' + m + ':' + id);
const paidOf = (m, id) => ledgerOf('Lương', 'pay:' + m + ':' + id);
const insPaidOf = m => ledgerOf('Bảo hiểm', 'ins:' + m);
function payRows(m) { return N.payrollLines(db, m).map(l => { const adv = advOf(m, l.staff), paid = paidOf(m, l.staff); return { ...l, adv, paid, left: l.net - adv - paid }; }); }
const monthsOf = (p, y, q) => p === 'm' ? [st.month] : p === 'q' ? [0, 1, 2].map(i => y + '-' + String((q - 1) * 3 + 1 + i).padStart(2, '0')) : Array.from({ length: 12 }, (_, i) => y + '-' + String(i + 1).padStart(2, '0'));
const SUMK = ['actual', 'allow', 'commission', 'kpi', 'bonus', 'ot', 'gross', 'eIns', 'tax', 'deduct', 'net', 'adv', 'paid', 'left', 'cIns', 'otherCost', 'cost'];
const addUp = rows => { const o = {}; for (const k of SUMK) o[k] = rows.reduce((s, r) => s + (r[k] || 0), 0); return o; };
const payHist = (P, action) => { P.history = P.history || []; P.history.unshift({ at: new Date().toISOString(), user: who(), action }); };

V['nhan-su'] = () => {
  const tabsAll = [['ds', 'Hồ sơ nhân sự'], ['bl', 'Bảng lương tháng'], ['bh', 'Bảo hiểm & thanh toán'], ['pb', 'Phân bổ lương'], ['bc', 'Báo cáo'], ['cd', 'Cài đặt tỷ lệ']];
  const tabs = PAYR() ? tabsAll : tabsAll.filter(t => ['ds', 'pb'].includes(t[0]));
  let tab = st.filter.ns || 'ds'; if (!tabs.some(t => t[0] === tab)) tab = 'ds';
  const head = `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="ns-tab" data-id="${k}">${l}</button>`).join('')}</div>`;
  return head + ({ ds: nsStaff, bl: nsPayroll, bh: nsInsurance, pb: nsAlloc, bc: nsReport, cd: nsSettings })[tab]();
};

function nsStaff() {
  const m = st.month, P = PAYR();
  const rows = db.staff.map(s => {
    const prof = s.baseSalary != null, on = N.insActive(s, m), act = N.staffActive(s, m);
    const r = [esc(s.id), esc(s.name), esc(s.dept)];
    if (P) r.push(prof ? money(s.baseSalary) : `<span class="mute" title="Chưa có hồ sơ lương, đang dùng chi phí tháng cũ">${money(s.salary || 0)}*</span>`, money((s.allowMeal || 0) + (s.allowTravel || 0) + (s.allowPhone || 0)), prof ? money(s.insSalary || 0) : '—',
      (on ? '<span class="b ok">Tham gia</span>' : `<span class="b mute">${esc(s.insStatus || 'Chưa khai')}</span>`) + (prof && (+s.baseSalary < 3700000 || on && +s.insSalary < 3700000) ? ' <span class="b bad" title="Thấp hơn lương tối thiểu vùng thấp nhất (3,7 triệu) — kiểm tra lại">Kiểm tra mức lương</span>' : ''), money(N.staffCost(db, s, m)));
    r.push(act ? '<span class="b ok">Đang làm</span>' : '<span class="b mute">Nghỉ</span>');
    return Object.assign(r, P ? { _click: 'staff-edit', _id: s.id } : {});
  });
  const cols = [{ h: 'Mã' }, { h: 'Họ tên' }, { h: 'Bộ phận' }].concat(P ? [{ h: 'Lương cơ bản', n: 1 }, { h: 'Phụ cấp', n: 1 }, { h: 'Lương đóng BH', n: 1 }, { h: 'Bảo hiểm' }, { h: 'Chi phí công ty ' + fmtM(m), n: 1 }] : []).concat([{ h: 'Trạng thái' }]);
  const noProf = db.staff.filter(s => s.baseSalary == null).length;
  return `${P && noProf ? `<p class="note">${noProf} nhân viên chưa có hồ sơ lương (dấu *). Hệ thống tạm dùng "chi phí tháng" đã nhập trước đây cho đến khi bạn mở và lưu hồ sơ lương.</p>` : ''}
  ${table(cols, rows, { foot: P ? ['', db.staff.length + ' người', '', '', '', '', '', money(db.staff.reduce((t, s) => t + N.staffCost(db, s, m), 0)), ''] : null })}
  <div class="bar" style="margin-top:10px"><span class="sp"></span>${P ? '<button class="btn ghost" data-act="staff-new">+ Nhân viên</button>' : ''}</div>`;
}

function nsAlloc() {
  const m = st.month, method = st.filter.pm || 'heso', a = N.payrollAlloc(db, m, method), P = PAYR();
  const byUnit = db.units.map(u => ({ u, v: N.laborForUnit(a, u.id), n: a.reduce((s, x) => s + x.per.filter(p => p.j.unit === u.id).length, 0) })).filter(x => x.n);
  const co = byUnit.filter(x => x.u.mode === 'Công ty thuê').reduce((s, x) => s + x.v, 0), ow = byUnit.filter(x => x.u.mode !== 'Công ty thuê').reduce((s, x) => s + x.v, 0);
  const pr = N.payrollOf(db, m);
  const src = pr ? 'bảng lương ' + fmtM(m) + ' (' + pr.status.toLowerCase() + ')' : 'hồ sơ lương (bảng lương ' + fmtM(m) + ' chưa lập, đang tạm tính)';
  if (!P) return sec('Lượt việc nội bộ ' + fmtM(m), '', table([{ h: 'Bộ phận' }, { h: 'Định mức/tháng', n: 1 }, { h: 'Lượt (quy đổi)', n: 1 }], a.map(x => [esc(x.dept), money(x.cap), x.count + ' (' + (Math.round(x.totalW * 10) / 10) + ')'])));
  return `${sec('Phân bổ chi phí nhân công cuối tháng ' + fmtM(m), 'Chi phí bộ phận = tổng thu nhập + bảo hiểm công ty đóng + chi phí nhân sự khác, lấy từ ' + src + '. Đơn giá chuẩn = chi phí bộ phận ÷ định mức lượt tháng. Phần chưa dùng hết là chi phí nhàn rỗi / việc chung. Tổng phân bổ + nhàn rỗi luôn khớp tổng chi phí; không cộng trùng.',
    `<div class="bar"><label class="f"><span>Cách phân bổ dọn phòng</span><select id="pm">${opt('heso', 'Theo hệ số loại căn (Studio 1,0 · 1PN 1,3 · 2PN 2,0 · 3PN 2,5 · Villa 4,0)', method)}${opt('luot', 'Theo lượt (mỗi lượt như nhau)', method)}</select></label></div>` +
    table([{ h: 'Bộ phận' }, { h: 'Chi phí nhân sự', n: 1 }, { h: 'Định mức/tháng', n: 1 }, { h: 'Lượt (quy đổi)', n: 1 }, { h: 'Đơn giá chuẩn', n: 1 }, { h: 'Đã phân bổ', n: 1 }, { h: 'Nhàn rỗi / việc chung', n: 1 }],
      a.map(x => [esc(x.dept), money(x.salary), money(x.cap), x.count + ' (' + (Math.round(x.totalW * 10) / 10) + ')', money(x.rate), money(x.allocated), money(x.idle)])))}
  <div class="kpis" style="margin-top:12px">${kpi('Phân bổ vào căn công ty', tr(co), 'ghi chi phí, không tạo doanh thu nội bộ')}${kpi('Phân bổ vào căn chủ nhà', tr(ow), 'đối chiếu với phí thu chủ nhà')}${kpi('Nhàn rỗi / việc chung', tr(a.reduce((s, x) => s + x.idle, 0)), '')}</div>
  ${sec('Chi phí nhân công phân bổ theo căn', '', table([{ h: 'Căn' }, { h: 'Hình thức' }, { h: 'Lượt nội bộ', n: 1 }, { h: 'Chi phí phân bổ', n: 1 }], byUnit.map(x => [esc(x.u.id), esc(x.u.mode), x.n, money(x.v)])))}
  ${sec('Phân bổ theo dịch vụ', '', table([{ h: 'Dịch vụ' }, { h: 'Lượt', n: 1 }, { h: 'Chi phí phân bổ', n: 1 }], (() => { const g = {}; for (const x of a) for (const p of x.per) { const k = p.j.type; g[k] = g[k] || [0, 0]; g[k][0]++; g[k][1] += p.v; } return Object.entries(g).map(([k, v]) => [esc(k), v[0], money(v[1])]); })()))}`;
}

function nsPayroll() {
  const m = st.month, P = N.payrollOf(db, m);
  if (!P) return `<div class="empty"><p>Chưa lập bảng lương tháng ${fmtM(m)}.</p><p class="mute">Bảng lương lấy hồ sơ lương hiện tại của nhân viên đang làm trong tháng; bạn nhập ngày công, làm thêm giờ, hoa hồng, thưởng rồi duyệt và chốt.</p><button class="btn" data-act="pr-create">Lập bảng lương ${fmtM(m)}</button></div>`;
  const rows = payRows(m), t = addUp(rows), edit = P.status === 'Nháp', R = N.rateFor(db, m);
  const btns = [];
  if (P.status === 'Nháp') btns.push(st.role === 'gd' ? '<button class="btn" data-act="pr-approve">Duyệt bảng lương</button>' : '<span class="mute">Chờ giám đốc duyệt</span>');
  if (P.status === 'Đã duyệt') { btns.push('<button class="btn ghost" data-act="pr-draft">Trả về nháp</button>', '<button class="btn" data-act="pr-lock">Chốt bảng lương</button>'); }
  if (P.status === 'Đã chốt' && st.role === 'gd') btns.push('<button class="btn ghost" data-act="pr-unlock">Mở chốt</button>');
  btns.push('<button class="btn ghost" data-act="pr-xlsx">Xuất Excel</button>');
  return `<div class="bar"><div class="sp">Bảng lương <b>${esc(P.id)}</b> <span class="b ${PST[P.status]}">${P.status}</span> <span class="mute" style="font-size:12px">· tỷ lệ BH ${esc(R.id)} · ${edit ? 'bấm vào dòng để nhập ngày công, thưởng…' : P.status === 'Đã chốt' ? 'đã chốt: số liệu cố định, không thay đổi khi sửa hồ sơ hoặc tỷ lệ' : 'đã duyệt: trả về nháp để sửa'}</span></div>${btns.join('')}</div>
  <div class="kpis">${kpi('Tổng thu nhập', tr(t.gross), rows.length + ' người', true)}${kpi('Thực lĩnh', tr(t.net), 'sau BH, thuế TNCN, khấu trừ')}${kpi('Còn phải thanh toán', tr(t.left), 'sau tạm ứng và đã trả')}${kpi('Tổng chi phí nhân sự công ty', tr(t.cost), 'gồm BH công ty ' + tr(t.cIns))}</div>
  ${table([{ h: 'Nhân viên' }, { h: 'Công', n: 1 }, { h: 'Lương thực tế', n: 1 }, { h: 'Phụ cấp', n: 1 }, { h: 'Hoa hồng', n: 1 }, { h: 'Thưởng KPI + khác', n: 1 }, { h: 'Làm thêm', n: 1 }, { h: 'Tổng thu nhập', n: 1 }, { h: 'BH NV đóng', n: 1 }, { h: 'Thuế TNCN', n: 1 }, { h: 'Khấu trừ', n: 1 }, { h: 'Thực lĩnh', n: 1 }, { h: 'Tạm ứng', n: 1 }, { h: 'Đã trả', n: 1 }, { h: 'Còn phải trả', n: 1 }, { h: 'BH công ty', n: 1 }, { h: 'Chi phí công ty', n: 1 }],
    rows.map(r => Object.assign(['<b style="white-space:nowrap;font-weight:500">' + esc(r.name) + '</b><br><span class="mute" style="font-size:12px;white-space:nowrap">' + esc(r.staff) + ' · ' + esc(r.dept) + (db.staff.find(x => x.id === r.staff)?.baseSalary == null && P.status !== 'Đã chốt' ? ' · <span class="neg">chưa có hồ sơ lương</span>' : '') + '</span>', r.days + '/' + r.std, money(r.actual), money(r.allow), `<a href="#" data-act="pr-comm" data-id="${esc(r.staff)}" title="Xem booking phát sinh hoa hồng">${money(r.commission)}</a>`, money(r.kpi + r.bonus), money(r.ot), `<b>${money(r.gross)}</b>`, money(r.eIns), money(r.tax), money(r.deduct), `<b>${money(r.net)}</b>`, money(r.adv), money(r.paid), `<b class="${r.left > 0 ? 'neg' : ''}">${money(r.left)}</b>`, money(r.cIns), money(r.cost)], { _click: 'pr-line', _id: r.staff })),
    { foot: ['Tổng', '', money(t.actual), money(t.allow), money(t.commission), money(t.kpi + t.bonus), money(t.ot), money(t.gross), money(t.eIns), money(t.tax), money(t.deduct), money(t.net), money(t.adv), money(t.paid), money(t.left), money(t.cIns), money(t.cost)] })}
  <div class="bar" style="margin-top:10px"><span class="sp mute" style="font-size:12px">Tổng thu nhập = lương thực tế + phụ cấp + hoa hồng + thưởng + làm thêm. Thực lĩnh = tổng thu nhập − BH nhân viên − thuế TNCN − khấu trừ. Còn phải trả = thực lĩnh − tạm ứng − đã trả. Chi phí công ty = tổng thu nhập + BH công ty + chi phí khác.</span>
    ${P.status !== 'Nháp' ? '<button class="btn" data-act="pay-all">Thanh toán lương còn lại</button>' : ''}<button class="btn ghost" data-act="adv-new">+ Tạm ứng lương</button></div>
  ${sec('Lịch sử bảng lương', API ? 'Chi tiết dữ liệu trước/sau từng lần sửa xem ở Nhật ký hệ thống.' : '', table([{ h: 'Thời điểm' }, { h: 'Người làm' }, { h: 'Thao tác' }], (P.history || []).slice(0, 50).map(h => [new Date(h.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }), esc(h.user), esc(h.action)]), { empty: 'Chưa có.' }))}`;
}

function payLineForm(id) {
  const m = st.month, P = N.payrollOf(db, m), s = db.staff.find(x => x.id === id), l = N.payLine(db, s || { id, name: id }, m, P), L = (P.lines || {})[id] || {};
  const pay = `<p class="mute" style="font-size:12px">Thực lĩnh ${vnd(l.net)} · tạm ứng ${vnd(advOf(m, id))} · đã trả ${vnd(paidOf(m, id))}</p>`;
  const detail = `<table class="mini-t"><tr><td>Lương thực tế (${l.days}/${l.std} công × ${vnd(l.base)})</td><td>${money(l.actual)}</td></tr><tr><td>Phụ cấp ăn ${money(l.meal)} · đi lại ${money(l.travel)} · điện thoại ${money(l.phone)}</td><td>${money(l.allow)}</td></tr><tr><td>Hoa hồng phòng ${money(l.commRoom || 0)} · vé ${money(l.commTicket || 0)} · khác ${money(l.commOther || 0)} · nhập tay ${money(l.commManual != null ? l.commManual : l.commission)}</td><td>${money(l.commission)}</td></tr><tr><td>Thưởng KPI · thưởng khác · làm thêm</td><td>${money(l.kpi + l.bonus + l.ot)}</td></tr><tr><th>Tổng thu nhập</th><th>${money(l.gross)}</th></tr>
    <tr><td>BH nhân viên: BHXH ${money(l.eBhxh)} · BHYT ${money(l.eBhyt)} · BHTN ${money(l.eBhtn)} (lương đóng ${money(l.insBase)})</td><td>−${money(l.eIns)}</td></tr><tr><td>Thuế TNCN (thu nhập tính thuế ${money(l.taxable)}, ${l.deps} người phụ thuộc)</td><td>−${money(l.tax)}</td></tr><tr><td>Khấu trừ khác</td><td>−${money(l.deduct)}</td></tr><tr><th>Thực lĩnh</th><th>${money(l.net)}</th></tr>
    <tr><td>BH công ty: BHXH ${money(l.cBhxh)} · BHYT ${money(l.cBhyt)} · BHTN ${money(l.cBhtn)} · khác ${money(l.cOther)}</td><td>${money(l.cIns)}</td></tr><tr><th>Chi phí công ty</th><th>${money(l.cost)}</th></tr></table>`;
  if (P.status !== 'Nháp' || !s) return modal(l.name + ' · ' + fmtM(m), detail + pay + (P.status !== 'Nháp' ? '<div class="bar"><span class="sp"></span><button class="btn" data-act="pay-one" data-id="' + esc(id) + '">Thanh toán lương</button></div>' : ''), null);
  const v = k => L[k] != null ? L[k] : '';
  modal(l.name + ' · bảng lương ' + fmtM(m), `<div class="fg">${field('days', 'Ngày công thực tế (chuẩn ' + l.std + ')', 'number', L.days != null ? L.days : l.std, { min: 0, step: 0.5 })}${field('ot', 'Tiền làm thêm giờ', 'number', v('ot'), { min: 0, step: 1000 })}${field('commission', 'Hoa hồng khác nhập tay (không gắn booking; hoa hồng booking tự cộng: ' + money(l.commAuto || 0) + ')', 'number', v('commission'), { min: 0, step: 1000 })}${field('kpi', 'Thưởng KPI', 'number', v('kpi'), { min: 0, step: 1000 })}${field('bonus', 'Thưởng khác', 'number', v('bonus'), { min: 0, step: 1000 })}
    ${field('meal', 'Phụ cấp ăn tháng này (trống = theo hồ sơ ' + money(s.allowMeal || 0) + ')', 'number', v('meal'), { min: 0, step: 1000 })}${field('travel', 'Phụ cấp đi lại (trống = ' + money(s.allowTravel || 0) + ')', 'number', v('travel'), { min: 0, step: 1000 })}${field('phone', 'Phụ cấp điện thoại (trống = ' + money(s.allowPhone || 0) + ')', 'number', v('phone'), { min: 0, step: 1000 })}
    ${field('taxFree', 'Thu nhập miễn thuế TNCN (ăn ca, phần làm thêm được miễn…)', 'number', v('taxFree'), { min: 0, step: 1000 })}${field('pitManual', 'Thuế TNCN nhập tay (trống = tự tính theo biểu)', 'number', v('pitManual'), { min: 0, step: 1000 })}${field('deduct', 'Khấu trừ hợp lệ khác (bồi thường, công đoàn…)', 'number', v('deduct'), { min: 0, step: 1000 })}${field('otherCost', 'Chi phí nhân sự khác công ty chịu (đồng phục, khám sức khoẻ…)', 'number', v('otherCost'), { min: 0, step: 1000 })}
    ${field('note', 'Ghi chú', 'textarea', L.note || '')}</div>${detail}${pay}`, f => {
    const o = {}; for (const k of ['days', 'ot', 'commission', 'kpi', 'bonus', 'meal', 'travel', 'phone', 'taxFree', 'pitManual', 'deduct', 'otherCost']) { const x = String(f[k]).trim(); if (x !== '') { const n = num(x); if (n < 0) return 'Số tiền không được âm.'; o[k] = n; } }
    if (o.days != null && o.days > 31) return 'Ngày công không hợp lệ.'; if (f.note.trim()) o.note = f.note.trim();
    P.lines = { ...(P.lines || {}), [id]: o }; payHist(P, 'Sửa dòng ' + id + ' (' + l.name + ')'); log('Sửa bảng lương', P.id + ' · ' + id); commit('Đã lưu ' + l.name);
  });
}

function staffForm(id) {
  const s = id ? db.staff.find(x => x.id === id) : { id: nextId('NV', db.staff, 2), name: '', dept: 'Dọn phòng', insStatus: 'Tham gia', joinDate: T, dependents: 0 };
  const g = (k, d = '') => s[k] != null ? s[k] : d;
  const legacy = id && s.baseSalary == null ? `<p class="note">Nhân viên này chưa có hồ sơ lương; chi phí tháng cũ là ${vnd(s.salary || 0)}. Nhập lương cơ bản, phụ cấp, lương đóng BH rồi lưu để chuyển sang tính lương chi tiết. Các tháng đã chốt không bị ảnh hưởng.</p>` : '';
  modal(id ? 'Hồ sơ ' + id : 'Thêm nhân viên', `${legacy}<div class="fg">${field('name', 'Họ tên', 'text', s.name, { req: 1 })}${field('dept', 'Bộ phận', 'select', '', { options: DEPTS.map(x => opt(x, x, s.dept)).join('') })}${field('joinDate', 'Ngày vào làm', 'date', g('joinDate'))}${field('leaveDate', 'Ngày nghỉ việc (nếu có)', 'date', g('leaveDate'))}
    ${field('baseSalary', 'Lương cơ bản / tháng (đủ công)', 'number', g('baseSalary', s.salary || ''), { min: 0, step: 1e5, req: 1 })}${field('allowMeal', 'Phụ cấp ăn uống / tháng', 'number', g('allowMeal', 0), { min: 0, step: 1e4 })}${field('allowTravel', 'Phụ cấp đi lại / tháng', 'number', g('allowTravel', 0), { min: 0, step: 1e4 })}${field('allowPhone', 'Phụ cấp điện thoại / tháng', 'number', g('allowPhone', 0), { min: 0, step: 1e4 })}
    ${field('insSalary', 'Mức lương làm căn cứ đóng bảo hiểm', 'number', g('insSalary', ''), { min: 0, step: 1e5 })}${field('insStatus', 'Trạng thái tham gia bảo hiểm', 'select', '', { options: INS_ST.map(x => opt(x, x, s.insStatus)).join('') })}${field('insFrom', 'Ngày bắt đầu tham gia BH', 'date', g('insFrom'))}${field('insTo', 'Ngày kết thúc tham gia BH', 'date', g('insTo'))}
    ${field('dependents', 'Số người phụ thuộc (giảm trừ thuế)', 'number', g('dependents', 0), { min: 0 })}${field('taxCode', 'Mã số thuế cá nhân', 'text', g('taxCode'))}${field('bank', 'Tài khoản nhận lương (ngân hàng, số TK)', 'text', g('bank'), { full: 1 })}</div>
    <p class="mute" style="font-size:12px">Nhân viên kiêm nhiệm chỉ khai lương một lần ở bộ phận chính. Ngày công, làm thêm, hoa hồng, thưởng nhập trong bảng lương từng tháng.</p>`, f => {
    if (!f.name.trim()) return 'Nhập họ tên.'; const base = num(f.baseSalary); if (base <= 0) return 'Nhập lương cơ bản.';
    if (base < 500000) return 'Lương cơ bản ' + vnd(base) + ' quá thấp, có thể gõ thiếu số 0. Kiểm tra lại (VD: 8000000).';
    if (f.insStatus === 'Tham gia' && num(f.insSalary) > 0 && num(f.insSalary) < 500000) return 'Lương đóng bảo hiểm ' + vnd(num(f.insSalary)) + ' quá thấp, có thể gõ thiếu số 0.';
    if (f.insStatus === 'Tham gia' && num(f.insSalary) <= 0) return 'Nhập mức lương đóng bảo hiểm.';
    if (f.insTo && f.insFrom && f.insTo < f.insFrom) return 'Ngày kết thúc BH phải sau ngày bắt đầu.';
    if (f.leaveDate && f.joinDate && f.leaveDate < f.joinDate) return 'Ngày nghỉ phải sau ngày vào làm.';
    Object.assign(s, { name: f.name.trim(), dept: f.dept, joinDate: f.joinDate, leaveDate: f.leaveDate, active: !f.leaveDate || f.leaveDate >= T, baseSalary: base, allowMeal: num(f.allowMeal), allowTravel: num(f.allowTravel), allowPhone: num(f.allowPhone), insSalary: num(f.insSalary), insStatus: f.insStatus, insFrom: f.insFrom, insTo: f.insTo, dependents: num(f.dependents), taxCode: f.taxCode.trim(), bank: f.bank.trim() });
    if (s.salary == null) s.salary = 0;
    if (!id) db.staff.push(s); log(id ? 'Sửa hồ sơ nhân viên' : 'Thêm nhân viên', s.id + ' · ' + s.name); commit('Đã lưu ' + s.id);
  });
}

function nsInsurance() {
  const m = st.month, P = N.payrollOf(db, m), rows = payRows(m).filter(r => r.insOn), R = N.rateFor(db, m);
  const sumk = k => rows.reduce((s, r) => s + r[k], 0), total = sumk('eIns') + sumk('cIns'), paid = insPaidOf(m), due = N.insDue(db, m);
  const months = (db.payrolls || []).map(p => p.m).sort().reverse().slice(0, 12);
  const hist = months.map(mm => { const rs = N.payrollLines(db, mm); const tt = rs.reduce((s, r) => s + r.eIns + r.cIns, 0), pd = insPaidOf(mm), dd = N.insDue(db, mm); return [fmtM(mm), money(tt), money(pd), `<b class="${tt - pd > 0 ? 'neg' : ''}">${money(tt - pd)}</b>`, fmtD(dd), tt - pd <= 0 ? '<span class="b ok">Đã đóng đủ</span>' : dd < T ? '<span class="b bad">Quá hạn</span>' : diff(T, dd) <= 7 ? '<span class="b warn">Sắp đến hạn</span>' : '<span class="b mute">Chưa đến hạn</span>']; });
  const salPay = db.ledger.filter(l => ['Lương', 'Tạm ứng lương', 'Bảo hiểm'].includes(l.cat) && String(l.ref || '').includes(m)).sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="kpis">${kpi('BH phải đóng ' + fmtM(m), tr(total), rows.length + ' người tham gia', true)}${kpi('Đã đóng', tr(paid), '')}${kpi('Chưa đóng', `<span class="${total - paid > 0 ? 'neg' : ''}">${tr(total - paid)}</span>`, 'hạn ' + fmtD(due))}${kpi('Tỷ lệ áp dụng', esc(R.id), 'Cty ' + (R.company.bhxh + R.company.bhyt + R.company.bhtn + (+R.company.other || 0)) + '% · NV ' + (R.employee.bhxh + R.employee.bhyt + R.employee.bhtn) + '%')}</div>
  ${!P ? `<p class="note">Bảng lương ${fmtM(m)} chưa lập; số bảo hiểm dưới đây đang tạm tính theo hồ sơ.</p>` : ''}
  ${sec('Bảo hiểm tháng ' + fmtM(m), 'Công ty đóng và nhân viên đóng tách riêng; mức đóng = lương đóng BH (tối đa trần) × tỷ lệ của thời kỳ áp dụng.', table([{ h: 'Nhân viên' }, { h: 'Lương đóng', n: 1 }, { h: 'Cty BHXH', n: 1 }, { h: 'Cty BHYT', n: 1 }, { h: 'Cty BHTN', n: 1 }, { h: 'Cty khác', n: 1 }, { h: 'Tổng Cty', n: 1 }, { h: 'NV BHXH', n: 1 }, { h: 'NV BHYT', n: 1 }, { h: 'NV BHTN', n: 1 }, { h: 'Tổng NV', n: 1 }, { h: 'Cộng', n: 1 }],
    rows.map(r => [esc(r.name), money(r.insBase), money(r.cBhxh), money(r.cBhyt), money(r.cBhtn), money(r.cOther), money(r.cIns), money(r.eBhxh), money(r.eBhyt), money(r.eBhtn), money(r.eIns), `<b>${money(r.cIns + r.eIns)}</b>`]),
    { foot: ['Tổng', money(sumk('insBase')), money(sumk('cBhxh')), money(sumk('cBhyt')), money(sumk('cBhtn')), money(sumk('cOther')), money(sumk('cIns')), money(sumk('eBhxh')), money(sumk('eBhyt')), money(sumk('eBhtn')), money(sumk('eIns')), money(total)], empty: 'Không có nhân viên tham gia bảo hiểm trong tháng.' }))}
  <div class="bar"><span class="sp"></span>${P && P.status !== 'Nháp' && total - paid > 0 ? '<button class="btn" data-act="ins-pay">Ghi nộp bảo hiểm ' + fmtM(m) + '</button>' : P && P.status === 'Nháp' ? '<span class="mute">Duyệt bảng lương trước khi ghi nộp bảo hiểm.</span>' : ''}</div>
  ${sec('Theo dõi nộp bảo hiểm các tháng', 'Hạn nộp mặc định là cuối tháng kế tiếp; đổi ở Cài đặt tỷ lệ.', table([{ h: 'Tháng' }, { h: 'Phải đóng', n: 1 }, { h: 'Đã đóng', n: 1 }, { h: 'Còn nợ', n: 1 }, { h: 'Hạn nộp' }, { h: 'Tình trạng' }], hist, { empty: 'Chưa có bảng lương nào.' }))}
  ${sec('Chứng từ thanh toán lương, tạm ứng, bảo hiểm kỳ ' + fmtM(m), 'Các phiếu này nằm trong sổ Thu chi. Chi phí đã ghi nhận theo bảng lương, nên phiếu chi chỉ là dòng tiền, không cộng thêm vào lãi lỗ.', table([{ h: 'Số phiếu' }, { h: 'Ngày' }, { h: 'Hạng mục' }, { h: 'Đối tượng' }, { h: 'Tài khoản / quỹ' }, { h: 'Chứng từ' }, { h: 'Số tiền', n: 1 }], salPay.map(l => [esc(l.id), fmtD(l.date), esc(l.cat), esc(l.party), esc(l.account || l.method || ''), esc(l.doc || ''), money(l.amount)]), { empty: 'Chưa có phiếu.' }))}`;
}

function payForm(title, rows, kind) {
  // rows: [{ id, name, left }]; kind: 'Lương' | 'Tạm ứng lương' | 'Bảo hiểm'
  const m = st.month, many = rows.length > 1, tot = rows.reduce((s, r) => s + Math.max(0, r.left), 0);
  modal(title, `${many ? `<p>${rows.filter(r => r.left > 0).length} người, tổng <b>${vnd(tot)}</b>. Mỗi người một phiếu chi.</p>` : ''}<div class="fg">${many ? '' : field('amt', kind === 'Tạm ứng lương' ? 'Số tiền tạm ứng' : 'Số tiền (còn ' + money(Math.max(0, rows[0].left)) + ')', 'number', kind === 'Tạm ứng lương' ? '' : Math.max(0, rows[0].left), { min: 0, step: 1000, req: 1 })}${field('date', 'Ngày thanh toán', 'date', T)}${field('account', 'Tài khoản ngân hàng / quỹ tiền mặt', 'select', '', { options: ['Ngân hàng', 'Quỹ tiền mặt'].map(x => opt(x, x)).join('') })}${field('accNo', 'Chi tiết tài khoản (ngân hàng, số TK)', 'text', '')}${field('doc', 'Số chứng từ (UNC, phiếu chi…)', 'text', '')}${field('note', 'Ghi chú', 'text', '')}</div>`, f => {
    const out = [];
    for (const r of rows) { const v = many ? Math.max(0, r.left) : num(f.amt); if (!many && v <= 0) return 'Số tiền phải lớn hơn 0.'; if (v <= 0) continue; if (kind !== 'Tạm ứng lương' && !many && v > r.left + 1) return 'Số tiền lớn hơn số còn phải trả (' + vnd(r.left) + ').'; out.push([r, v]); }
    if (!out.length) return 'Không còn khoản nào phải trả.';
    for (const [r, v] of out) {
      const ref = kind === 'Bảo hiểm' ? 'ins:' + m : (kind === 'Lương' ? 'pay:' : 'adv:') + m + ':' + r.id;
      const l = { id: nextId('PC-', db.ledger.filter(x => String(x.id).startsWith('PC-'))), date: f.date, type: 'chi', amount: v, party: r.name, cat: kind, note: (kind === 'Bảo hiểm' ? 'BHXH, BHYT, BHTN tháng ' : kind + ' tháng ') + fmtM(m) + (f.note ? ' · ' + f.note : ''), ref, method: f.account === 'Ngân hàng' ? 'Chuyển khoản' : 'Tiền mặt', account: f.account + (f.accNo ? ' · ' + f.accNo.trim() : ''), doc: f.doc.trim() };
      db.ledger.push(l);
    }
    const P = N.payrollOf(db, m); if (P) payHist(P, 'Ghi ' + kind.toLowerCase() + ': ' + out.length + ' phiếu, ' + vnd(out.reduce((s, x) => s + x[1], 0)));
    log('Ghi ' + kind.toLowerCase(), fmtM(m) + ' · ' + vnd(out.reduce((s, x) => s + x[1], 0))); commit('Đã ghi ' + out.length + ' phiếu chi');
  });
}

function nsReport() {
  const p = st.filter.rp || 'm', g = st.filter.rg || 'staff', y = st.filter.ry || st.month.slice(0, 4), q = +(st.filter.rq || Math.ceil(+st.month.slice(5) / 3));
  const ms = monthsOf(p, y, q), have = ms.filter(mm => N.payrollOf(db, mm)), all = [];
  for (const mm of have) for (const r of payRows(mm)) all.push({ ...r, m: mm });
  const key = r => g === 'staff' ? r.staff : g === 'dept' ? r.dept : g === 'month' ? r.m : 'Toàn công ty';
  const lab = (k, r) => g === 'staff' ? esc(r.name) + ' <span class="mute">' + esc(k) + '</span>' : g === 'month' ? fmtM(k) : esc(k);
  const grp = {}; for (const r of all) (grp[key(r)] = grp[key(r)] || []).push(r);
  const keys = Object.keys(grp).sort(), t = addUp(all);
  st._rep = { title: 'Báo cáo lương ' + (p === 'm' ? fmtM(ms[0]) : p === 'q' ? 'Quý ' + q + '/' + y : 'Năm ' + y), rows: keys.map(k => { const a = addUp(grp[k]); return [g === 'staff' ? grp[k][0].name + ' (' + k + ')' : g === 'month' ? fmtM(k) : k, ...SUMK.map(x => a[x])]; }), total: ['Tổng', ...SUMK.map(x => t[x])] };
  const years = []; for (let i = +T.slice(0, 4) - 2; i <= +T.slice(0, 4); i++) years.push(String(i));
  return `<div class="bar"><label class="f"><span>Kỳ</span><select id="rp">${opt('m', 'Tháng đang chọn (' + fmtM(st.month) + ')', p)}${opt('q', 'Quý', p)}${opt('y', 'Năm', p)}</select></label>
    ${p !== 'm' ? `<label class="f"><span>Năm</span><select id="ry">${years.map(x => opt(x, x, y)).join('')}</select></label>` : ''}${p === 'q' ? `<label class="f"><span>Quý</span><select id="rq">${[1, 2, 3, 4].map(x => opt(String(x), 'Quý ' + x, String(q))).join('')}</select></label>` : ''}
    <label class="f"><span>Nhóm theo</span><select id="rg">${opt('staff', 'Nhân viên', g)}${opt('dept', 'Bộ phận', g)}${opt('month', 'Tháng', g)}${opt('all', 'Toàn công ty', g)}</select></label><span class="sp"></span><button class="btn ghost" data-act="rep-xlsx">Xuất Excel</button></div>
  <p class="mute" style="font-size:12px">Số liệu lấy từ các bảng lương đã lập: ${have.length ? have.map(fmtM).join(', ') : 'chưa có tháng nào trong kỳ'}${ms.length > have.length ? ' · ' + (ms.length - have.length) + ' tháng chưa lập bảng lương không được tính.' : ''}</p>
  <div class="kpis">${kpi('Tổng thu nhập', tr(t.gross), '', true)}${kpi('Hoa hồng + thưởng', tr(t.commission + t.kpi + t.bonus), '')}${kpi('BH công ty', tr(t.cIns), 'NV đóng ' + tr(t.eIns))}${kpi('Tổng chi phí nhân sự', tr(t.cost), 'thực lĩnh ' + tr(t.net))}</div>
  ${table([{ h: g === 'staff' ? 'Nhân viên' : g === 'dept' ? 'Bộ phận' : g === 'month' ? 'Tháng' : '' }, { h: 'Lương thực tế', n: 1 }, { h: 'Phụ cấp', n: 1 }, { h: 'Hoa hồng', n: 1 }, { h: 'Thưởng', n: 1 }, { h: 'Làm thêm', n: 1 }, { h: 'Tổng thu nhập', n: 1 }, { h: 'BH NV', n: 1 }, { h: 'Thuế TNCN', n: 1 }, { h: 'Thực lĩnh', n: 1 }, { h: 'Đã trả + tạm ứng', n: 1 }, { h: 'Còn phải trả', n: 1 }, { h: 'BH công ty', n: 1 }, { h: 'Chi phí công ty', n: 1 }],
    keys.map(k => { const a = addUp(grp[k]); return [lab(k, grp[k][0]), money(a.actual), money(a.allow), money(a.commission), money(a.kpi + a.bonus), money(a.ot), money(a.gross), money(a.eIns), money(a.tax), money(a.net), money(a.paid + a.adv), money(a.left), money(a.cIns), `<b>${money(a.cost)}</b>`]; }),
    { foot: ['Tổng', money(t.actual), money(t.allow), money(t.commission), money(t.kpi + t.bonus), money(t.ot), money(t.gross), money(t.eIns), money(t.tax), money(t.net), money(t.paid + t.adv), money(t.left), money(t.cIns), money(t.cost)], empty: 'Không có dữ liệu bảng lương trong kỳ.' })}`;
}

function nsSettings() {
  const S = N.paySettings(db), rs = N.ratesOf(db).slice().sort((a, b) => b.from.localeCompare(a.from)), stored = (db.insuranceRates || []).length > 0;
  const pct = o => ['bhxh', 'bhyt', 'bhtn', 'other'].filter(k => o[k] != null).map(k => k.toUpperCase().replace('OTHER', 'Khác') + ' ' + o[k] + '%').join(' · ');
  return `${!stored ? '<p class="note">Đang dùng bảng tỷ lệ mặc định theo quy định năm 2026. Bấm vào một dòng để sửa, hoặc thêm thời kỳ mới khi Nhà nước thay đổi tỷ lệ, lương cơ sở, lương tối thiểu vùng.</p>' : ''}
  ${sec('Tỷ lệ bảo hiểm theo thời kỳ', 'Mỗi tháng lương dùng thời kỳ có hiệu lực vào ngày 01 của tháng. Bảng lương đã chốt giữ nguyên tỷ lệ lúc chốt.', table([{ h: 'Mã' }, { h: 'Áp dụng' }, { h: 'Công ty đóng' }, { h: 'Nhân viên đóng' }, { h: 'Trần BHXH, BHYT', n: 1 }, { h: 'Trần BHTN', n: 1 }, { h: 'Ghi chú' }],
    rs.map(r => Object.assign([esc(r.id), fmtD(r.from) + ' → ' + (r.to ? fmtD(r.to) : 'nay'), pct(r.company), pct(r.employee), money(r.capBase), money(r.capUnemp), `<span class="mute" style="font-size:12px">${esc(r.note || '')}</span>`], { _click: 'rate-edit', _id: r.id }))))}
  <div class="bar"><span class="sp"></span><button class="btn ghost" data-act="rate-new">+ Thời kỳ tỷ lệ mới</button></div>
  ${sec('Cài đặt tính lương, thuế TNCN', '', table([{ h: 'Mục' }, { h: 'Giá trị' }], [['Ngày công chuẩn / tháng', S.stdDays], ['Giảm trừ bản thân / tháng', money(S.personal)], ['Giảm trừ mỗi người phụ thuộc / tháng', money(S.dependent)], ['Biểu thuế lũy tiến (thu nhập tính thuế / tháng)', S.brackets.map(([l, r], i) => (i ? 'đến ' : 'đến ') + (+l ? tr(+l) : 'trên') + ': ' + r + '%').join(' · ')], ['Ngày trả lương', 'ngày ' + S.payDay + ' tháng sau'], ['Hạn nộp bảo hiểm', 'cuối tháng thứ ' + S.insDueMonths + ' sau kỳ lương']]))}
  <div class="bar"><span class="sp"></span><button class="btn ghost" data-act="pay-settings">Sửa cài đặt</button></div>`;
}

function rateForm(id) {
  const ex = id ? N.ratesOf(db).find(r => r.id === id) : null;
  const r = ex ? JSON.parse(JSON.stringify(ex)) : { id: '', from: N.monthStart(T), to: '', capBase: 50600000, capUnemp: 106200000, company: { bhxh: 17.5, bhyt: 3, bhtn: 1, other: 0 }, employee: { bhxh: 8, bhyt: 1.5, bhtn: 1 }, note: '' };
  modal(id ? 'Sửa tỷ lệ ' + id : 'Thời kỳ tỷ lệ mới', `<div class="fg">${field('from', 'Áp dụng từ ngày', 'date', r.from, { req: 1 })}${field('to', 'Đến ngày (trống = đến nay)', 'date', r.to)}
    ${field('cbhxh', 'Công ty: BHXH %', 'number', r.company.bhxh, { step: 0.01, min: 0 })}${field('cbhyt', 'Công ty: BHYT %', 'number', r.company.bhyt, { step: 0.01, min: 0 })}${field('cbhtn', 'Công ty: BHTN %', 'number', r.company.bhtn, { step: 0.01, min: 0 })}${field('cother', 'Công ty: khoản khác % (kinh phí công đoàn…)', 'number', r.company.other || 0, { step: 0.01, min: 0 })}
    ${field('ebhxh', 'Nhân viên: BHXH %', 'number', r.employee.bhxh, { step: 0.01, min: 0 })}${field('ebhyt', 'Nhân viên: BHYT %', 'number', r.employee.bhyt, { step: 0.01, min: 0 })}${field('ebhtn', 'Nhân viên: BHTN %', 'number', r.employee.bhtn, { step: 0.01, min: 0 })}
    ${field('capBase', 'Trần lương đóng BHXH, BHYT (20 × lương cơ sở)', 'number', r.capBase, { step: 1e4, min: 0 })}${field('capUnemp', 'Trần lương đóng BHTN (20 × lương tối thiểu vùng)', 'number', r.capUnemp, { step: 1e4, min: 0 })}${field('note', 'Căn cứ / ghi chú', 'textarea', r.note)}</div>`, f => {
    if (!f.from) return 'Nhập ngày áp dụng.'; if (f.to && f.to < f.from) return 'Ngày kết thúc phải sau ngày bắt đầu.';
    const list = (db.insuranceRates && db.insuranceRates.length) ? db.insuranceRates : JSON.parse(JSON.stringify(N.RATES_DEFAULT));
    const nr = { id: id || 'BH-' + f.from.slice(0, 7), from: f.from, to: f.to, capBase: num(f.capBase), capUnemp: num(f.capUnemp), company: { bhxh: +f.cbhxh || 0, bhyt: +f.cbhyt || 0, bhtn: +f.cbhtn || 0, other: +f.cother || 0 }, employee: { bhxh: +f.ebhxh || 0, bhyt: +f.ebhyt || 0, bhtn: +f.ebhtn || 0 }, note: f.note };
    const ov = list.find(x => x.id !== nr.id && x.from <= (nr.to || '9999') && (!x.to || x.to >= nr.from));
    if (ov && !(ov.to === '' && ov.from < nr.from)) return 'Trùng thời gian với ' + ov.id + '. Sửa ngày kết thúc của thời kỳ đó trước.';
    if (ov) ov.to = N.addDays(nr.from, -1); // thời kỳ đang mở tự kết thúc trước ngày áp dụng mới
    if (!id && list.some(x => x.id === nr.id)) nr.id += '-' + (list.length + 1);
    const k = list.findIndex(x => x.id === nr.id); if (k >= 0) list[k] = nr; else list.push(nr);
    db.insuranceRates = list; log('Sửa tỷ lệ bảo hiểm', nr.id + ' từ ' + fmtD(nr.from)); commit('Đã lưu tỷ lệ ' + nr.id);
  });
}

function settingsForm() {
  const S = N.paySettings(db);
  modal('Cài đặt tính lương, thuế TNCN', `<div class="fg">${field('stdDays', 'Ngày công chuẩn / tháng', 'number', S.stdDays, { min: 1, step: 0.5 })}${field('personal', 'Giảm trừ bản thân / tháng', 'number', S.personal, { step: 1e5 })}${field('dependent', 'Giảm trừ mỗi người phụ thuộc / tháng', 'number', S.dependent, { step: 1e5 })}${field('payDay', 'Ngày trả lương (tháng sau)', 'number', S.payDay, { min: 1 })}${field('insDueMonths', 'Hạn nộp BH: cuối tháng thứ mấy sau kỳ lương', 'number', S.insDueMonths, { min: 0 })}
    ${field('brackets', 'Biểu thuế: mỗi dòng "mức trên của bậc : thuế suất %", dòng cuối mức 0 = phần còn lại', 'textarea', S.brackets.map(([l, r]) => l + ' : ' + r).join('\n'))}</div>`, f => {
    const br = f.brackets.split('\n').map(x => x.trim()).filter(Boolean).map(x => x.split(':').map(y => num(y)));
    if (!br.length || br.some(b => b.length !== 2 || b[1] < 0 || b[1] > 100)) return 'Biểu thuế không hợp lệ.';
    for (let i = 1; i < br.length - 1; i++) if (br[i][0] <= br[i - 1][0]) return 'Mức trên các bậc phải tăng dần.';
    if (br[br.length - 1][0] !== 0) br.push([0, br[br.length - 1][1]]);
    db.payrollSettings = { stdDays: +f.stdDays || 26, personal: num(f.personal), dependent: num(f.dependent), brackets: br, payDay: num(f.payDay) || 5, insDueMonths: num(f.insDueMonths) };
    log('Sửa cài đặt lương', 'giảm trừ ' + vnd(db.payrollSettings.personal) + ' / ' + vnd(db.payrollSettings.dependent)); commit('Đã lưu cài đặt');
  });
}

// ---------- Xuất Excel (.xlsx thật, không cần thư viện) ----------
function xlsx(name, sheets) {
  const enc = new TextEncoder(), X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = n => { let s = ''; n++; while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  const sheetXml = rows => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => { const ref = col(j) + (i + 1), b = i === 0 || r._b ? ' s="1"' : ''; return typeof v === 'number' && isFinite(v) ? `<c r="${ref}"${i === 0 ? b : r._b ? ' s="2"' : ' s="3"'}><v>${Math.round(v * 100) / 100}</v></c>` : `<c r="${ref}" t="inlineStr"${b}><is><t xml:space="preserve">${X(v == null ? '' : v)}</t></is></c>`; }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = [['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${X(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]]
    .concat(sheets.map((s, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', sheetXml(s.rows)]));
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const parts = [], cen = []; let off = 0;
  const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const [n, txt] of files) {
    const nb = enc.encode(n), db_ = enc.encode(txt), c = crc(db_);
    const lh = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(db_.length), ...u32(db_.length), ...u16(nb.length), ...u16(0)]);
    parts.push(lh, nb, db_);
    cen.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(db_.length), ...u32(db_.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nb);
    off += lh.length + nb.length + db_.length;
  }
  const cs = cen.reduce((s, b) => s + b.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cs), ...u32(off), ...u16(0)]);
  download(name, new Blob([...parts, ...cen, end]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
const bold = r => Object.assign(r, { _b: 1 });
function payrollXlsx(m) {
  const P = N.payrollOf(db, m), rows = payRows(m), t = addUp(rows);
  const H = ['Mã NV', 'Họ tên', 'Bộ phận', 'Ngày công', 'Công chuẩn', 'Lương cơ bản', 'Lương thực tế', 'PC ăn uống', 'PC đi lại', 'PC điện thoại', 'HH bán phòng', 'HH bán vé', 'HH dịch vụ khác', 'HH nhập tay', 'Tổng hoa hồng', 'Thưởng KPI', 'Thưởng khác', 'Làm thêm giờ', 'Tổng thu nhập', 'Lương đóng BH', 'NV BHXH', 'NV BHYT', 'NV BHTN', 'Tổng BH NV', 'Thu nhập tính thuế', 'Thuế TNCN', 'Khấu trừ khác', 'Thực lĩnh', 'Tạm ứng', 'Đã thanh toán', 'Còn phải thanh toán', 'Cty BHXH', 'Cty BHYT', 'Cty BHTN', 'Cty khác', 'Tổng BH Cty', 'Chi phí khác', 'Tổng chi phí công ty', 'Ghi chú'];
  const body = rows.map(r => [r.staff, r.name, r.dept, r.days, r.std, r.base, r.actual, r.meal, r.travel, r.phone, r.commRoom || 0, r.commTicket || 0, r.commOther || 0, r.commManual != null ? r.commManual : r.commission, r.commission, r.kpi, r.bonus, r.ot, r.gross, r.insBase, r.eBhxh, r.eBhyt, r.eBhtn, r.eIns, r.taxable, r.tax, r.deduct, r.net, r.adv, r.paid, r.left, r.cBhxh, r.cBhyt, r.cBhtn, r.cOther, r.cIns, r.otherCost, r.cost, r.note]);
  const sumRow = bold(['Tổng', '', '', '', '', '', t.actual, '', '', '', '', '', '', '', t.commission, t.kpi, t.bonus, t.ot, t.gross, '', '', '', '', t.eIns, '', t.tax, t.deduct, t.net, t.adv, t.paid, t.left, '', '', '', '', t.cIns, t.otherCost, t.cost, '']);
  const info = [['Bảng lương tháng ' + fmtM(m) + ' — Công ty TNHH NESTAR Việt Nam'], ['Trạng thái', P ? P.status : 'Chưa lập'], ['Tỷ lệ bảo hiểm', N.rateFor(db, m).id], ['Xuất lúc', new Date().toLocaleString('vi-VN')]].concat((P && P.history || []).map(h => [new Date(h.at).toLocaleString('vi-VN'), h.user, h.action]));
  xlsx('bang-luong-' + m + '.xlsx', [{ name: 'Bảng lương ' + m, rows: [H, ...body, sumRow] }, { name: 'Thông tin', rows: [['Mục', 'Giá trị', ''], ...info] }]);
}

V['doi-ngoai'] = () => {
  const m = st.month, pay = payables();
  const svc = Object.keys(db.ownerPrices);
  const cards = db.teams.filter(t => t.id !== 'GL').map(t => {
    const jobs = db.jobs.filter(j => j.team === t.id && ym(j.date) === m && N.DONE.includes(j.status));
    const by = {}; for (const j of jobs) { const k = N.svcKey(j, U(j.unit)); by[k] = by[k] || { n: 0, v: 0 }; by[k].n++; by[k].v += N.teamCost(db, j); }
    const p = pay.find(x => x.party === t.name);
    return `<div class="card"><div class="bar" style="margin-bottom:8px"><h3 class="sp" style="font-size:17px">${esc(t.name)} <span class="mute" style="font-size:13px;font-weight:400">${esc(t.contact)}</span></h3>${seeCost() ? `<button class="btn sm" data-act="team-pay" data-id="${t.id}">Thanh toán</button>` : ''}</div>
      ${table([{ h: 'Đối soát ' + fmtM(m) }, { h: 'Lượt', n: 1 }, { h: 'Thành tiền', n: 1 }], Object.entries(by).map(([k, o]) => [esc(k), o.n, money(o.v)]), { foot: ['Tổng', jobs.length, money(jobs.reduce((s, j) => s + N.teamCost(db, j), 0))], empty: 'Không có lượt nghiệm thu trong kỳ.', stack: false })}
      <div class="kv" style="margin-top:10px"><span>Phát sinh lũy kế</span><b>${vnd(p.due)}</b><span>Đã thanh toán</span><b>${vnd(p.paid)}</b><span class="t">Còn nợ</span><b class="t ${p.left > 0 ? 'neg' : ''}">${vnd(p.left)}</b></div></div>`;
  }).join('');
  return `<p class="mute" style="margin:0 0 14px">Quản lý theo nhà cung cấp: đơn giá, công việc, công nợ. Không quản lý số người, lương hay phân công nội bộ của đội. Nghiệm thu xong mới ghi nhận chi phí.</p>
  <div class="grid2">${cards}</div>
  ${sec('Bảng giá thuê ngoài và thu chủ nhà', 'Giá chủ nhà theo hợp đồng, không đổi khi chuyển nguồn thực hiện (nội bộ hay thuê ngoài).', table([{ h: 'Dịch vụ' }, ...db.teams.filter(t => t.id !== 'GL').map(t => ({ h: t.name, n: 1 })), { h: 'Thu chủ nhà', n: 1 }], svc.map(k => [esc(k), ...db.teams.filter(t => t.id !== 'GL').map(t => money(t.prices[k])), money(db.ownerPrices[k])])))}`;
};

// ================= BÁO CÁO HIỆU QUẢ & CẢNH BÁO RỦI RO ĐẦU TƯ =================
const RISK_DEF = { base: { occMin: 30, rentMax: 50, opexMax: 30, costMax: 90, marginMin: 10, lossMonths: 2, supplyOver: 20, contractDays: 90, laborMax: 25, sellMax: 15, repairMax: 10, equipMax: 10, peerGap: 30, adrGap: 15, cancelMax: 20, wholesaleMax: 60, ticketMargin: 10, ticketSlowDays: 30 },
  peak: { occMin: 55, marginMin: 20 }, low: { occMin: 20, marginMin: 0 },
  weights: { A: 2, B: 2, C: 1, D: 1, E: 1, F: 1, G: 1, H: 1, I: 1, J: 1, K: 1, L: 1, M: 1, N: 1, O: 3, P: 2, Q: 2, R: 3, S: 2, T: 1 }, overrides: {} };
const RISK_LBL = { occMin: 'Công suất tối thiểu (%)', rentMax: 'Tiền thuê tối đa / doanh thu (%)', opexMax: 'Chi phí vận hành tối đa / doanh thu (%)', costMax: 'Tổng chi phí tối đa / doanh thu (%)', marginMin: 'Biên lợi nhuận tối thiểu (%)', lossMonths: 'Số tháng lỗ liên tiếp để cảnh báo', supplyOver: 'Vật tư vượt định mức (%)', contractDays: 'Hợp đồng còn dưới (ngày) mà chưa hoàn vốn', laborMax: 'Chi phí nhân sự tối đa / doanh thu (%)', sellMax: 'Hoa hồng + marketing tối đa / doanh thu (%)', repairMax: 'Sửa chữa, bảo trì tối đa / doanh thu (%)', equipMax: 'Phân bổ trang thiết bị tối đa / doanh thu (%)', peerGap: 'Chi phí cao hơn căn tương đương (%)', adrGap: 'Giá bán thấp hơn căn tương đương (%)', cancelMax: 'Tỷ lệ hủy tối đa 90 ngày (%)', wholesaleMax: 'Tỷ trọng bán buôn tối đa (%)', ticketMargin: 'Biên lãi vé tối thiểu (%)', ticketSlowDays: 'Vé: cảnh báo nếu cần quá (ngày) để bán hết' };
const CAUSE = { A: 'Giá thuê căn cao so với doanh thu', B: 'Công suất bán phòng thấp', C: 'Giá bán bình quân thấp', D: 'Tỷ trọng bán buôn cao nhưng lợi nhuận thấp', E: 'Chi phí dọn phòng, check-in/out cao', F: 'Chi phí giặt là cao bất thường', G: 'Chi phí điện nước vượt mức bình quân', H: 'Vật tư tiêu hao vượt định mức', I: 'Chi phí nhân sự phân bổ cao', J: 'Chi phí marketing và hoa hồng cao', K: 'Chi phí sửa chữa, bảo trì lớn', L: 'Chi phí đầu tư trang thiết bị cao', M: 'Khách hủy booking nhiều', N: 'Công nợ khách chưa thu hồi', O: 'Thời gian khai thác còn lại không đủ thu hồi vốn', P: 'Tổng chi phí vượt ngưỡng so với doanh thu', Q: 'Biên lợi nhuận dưới mục tiêu', R: 'Thua lỗ nhiều tháng liên tiếp', S: 'Hợp đồng sắp hết hạn nhưng chưa thu hồi đủ vốn', T: 'Chi phí vận hành vượt ngưỡng' };
const ADVICE = { A: 'Xem xét đàm phán lại giá thuê khi phù hợp điều khoản hợp đồng.', B: 'Kiểm tra giá bán, kênh phân phối, quảng cáo và năng lực bán hàng.', C: 'Xem xét lại bảng giá và hiệu quả từng nhóm khách.', D: 'Giảm tỷ trọng bán buôn giá thấp, tăng bán lẻ trực tiếp.', E: 'Kiểm tra định mức, năng suất nhân sự và giá thuê ngoài.', F: 'Kiểm tra số lượng đồ giặt, đơn giá giặt là, thất thoát đồ vải.', G: 'Kiểm tra chỉ số điện nước, thiết bị hao điện, rò rỉ nước.', H: 'Kiểm tra cấp phát thực tế và tình trạng thất thoát.', I: 'Xem lại phân công, định mức lượt việc và năng suất nhân sự.', J: 'Rà soát chính sách hoa hồng, kênh bán, ngân sách quảng cáo.', K: 'Kiểm tra nguyên nhân hỏng hóc, bảo hành, nhà cung cấp sửa chữa.', L: 'Xem lại kế hoạch đầu tư trang thiết bị, thời gian phân bổ.', M: 'Xem lại chính sách hủy, cọc và chất lượng tư vấn khách.', N: 'Đôn đốc thu hồi công nợ trước khi khách đến / sau khi trả phòng.', O: 'Đánh giá lại kế hoạch kinh doanh và thời hạn khai thác còn lại.', P: 'Rà soát toàn bộ cơ cấu chi phí của căn.', Q: 'Tăng giá bán hoặc giảm chi phí để đạt biên mục tiêu.', R: 'Lập phương án xử lý: giá, kênh bán, chi phí, đàm phán giá thuê.', S: 'Cân nhắc gia hạn có điều kiện hoặc kế hoạch thu hồi trước khi hết hạn.', T: 'Kiểm tra định mức và chi phí vận hành từng hạng mục.' };
const LV = { 1: ['ok', 'Xanh · hiệu quả'], 2: ['warn', 'Vàng · cần theo dõi'], 3: ['org', 'Cam · nguy cơ'], 4: ['bad', 'Đỏ · nghiêm trọng'], 0: ['mute', 'Chưa đủ dữ liệu'] };
const lvBadge = l => `<span class="b ${LV[l][0]}">${LV[l][1]}</span>`;
const pct = (a, b) => b ? Math.round(a / b * 1000) / 10 : null;
const pctTxt = v => v == null ? '—' : v + '%';
const riskSet = () => { const r = db.riskSettings || {}; return { base: { ...RISK_DEF.base, ...(r.base || {}) }, peak: { ...RISK_DEF.peak, ...(r.peak || {}) }, low: { ...RISK_DEF.low, ...(r.low || {}) }, weights: { ...RISK_DEF.weights, ...(r.weights || {}) }, overrides: r.overrides || {} }; };
const season = m => { let p = 0; const n = N.daysInMonth(m); for (let d = 1; d <= n; d++) if (N.isPeak(m + '-' + String(d).padStart(2, '0'))) p++; return p * 2 >= n ? 'peak' : 'low'; };
const cfgFor = (u, m) => { const R = riskSet(), o = R.overrides; return { ...R.base, ...R[season(m)], ...(o['building:' + u.building] || {}), ...(o['type:' + u.type] || {}), ...(o['unit:' + u.id] || {}) }; };
const nextM = m => ym(N.addMonths(m + '-01', 1)), prevM = m => ym(N.addMonths(m + '-01', -1));
const monthRange = (a, b) => { const o = []; for (let x = a; x <= b && o.length < 120; x = nextM(x)) o.push(x); return o; };
const leaseOf = uid => db.contracts.filter(c => c.unit === uid).sort((a, b) => b.end.localeCompare(a.end))[0];
const _um = {};
function um(uid, m) { // chỉ tiêu một căn trong một tháng
  const k = uid + m + db.log.length; if (_um[k]) return _um[k];
  const u = U(uid), r = pl(uid, m), dim = N.daysInMonth(m), lease = u.mode === 'Công ty thuê', c = leaseOf(uid);
  let avail = dim; if (lease) { avail = 0; for (const x of db.contracts.filter(x => x.unit === uid)) for (let d = 1; d <= dim; d++) { const ds = m + '-' + String(d).padStart(2, '0'); if (ds >= x.start && ds <= x.end) avail++; } }
  if (u.status === 'Ngừng kinh doanh') avail = 0; const maint = u.status === 'Bảo trì' ? avail : 0, sellable = Math.max(0, avail - maint);
  const nights = N.roomNights(db, { unit: uid, m }), bks = new Set(nights.map(n => n.b.id)), whole = nights.filter(n => n.b.group !== 'le').reduce((t, n) => t + n.p, 0), retail = nights.filter(n => n.b.group === 'le').reduce((t, n) => t + n.p, 0);
  const a = alloc(m), lab = { 'Dọn phòng': 0, 'Check-in/out': 0 }; for (const x of a) for (const p of x.per) if (p.j.unit === uid) lab[x.dept] += p.v;
  const jobsT = db.jobs.filter(j => j.unit === uid && ym(j.date) === m && N.DONE.includes(j.status) && j.source === 'team'), outClean = jobsT.filter(j => /Dọn|vệ sinh/.test(j.type)).reduce((t, j) => t + N.teamCost(db, j), 0), outCheck = jobsT.filter(j => /Check/.test(j.type)).reduce((t, j) => t + N.teamCost(db, j), 0);
  const rev = lease ? r.revenue + r.otherCo : (r.fee || 0) + r.ownerSvc + r.supOwner + r.lauOwner + r.otherCo;
  const marketing = N.opexOf(db, m, l => l.ref === uid && l.cat === 'Marketing'), equip = N.toolsCost(db, m, t => t.unit === uid && toolKind(t) === 'TSCĐ') - N.toolsLoss(db, m, t => t.unit === uid && toolKind(t) === 'TSCĐ'), tloss = r.toolLossU || 0;
  const cost = { rent: r.rent, labor: r.labor, clean: lab['Dọn phòng'] + outClean, check: lab['Check-in/out'] + outCheck, outsource: r.outsource, outOther: r.outsource - outClean - outCheck, laundry: r.lauCost, util: r.util, sup: r.supCost, intSup: r.intCost, tools: r.toolCo + r.toolOwner - equip - tloss, equip, loss: tloss, repair: r.repairCo, sell: r.commission + r.staffComm, marketing, other: r.opexDirect - marketing + r.cancelCost };
  const total = lease ? r.cost : rev - r.contribution, profit = lease ? r.profit : r.contribution;
  const kitV = Object.entries((db.kits || {})[u.type] || {}).reduce((t, [it, q]) => t + q * (+N.itemOf(db, it).cost || 0), 0), supExp = kitV * bks.size;
  const utilMissing = lease && m <= ym(T) && avail > 0 && !db.utilities.some(x => x.unit === uid && x.m === m), utilEst = db.utilities.some(x => x.unit === uid && x.m === m && x.estimate);
  const o = { u, m, r, lease, dim, avail, maint, sellable, sold: nights.length, bookings: bks.size, occ: pct(nights.length, sellable), adr: nights.length ? Math.round((r.revenue - r.surchargeRev) / nights.length) : 0, whole, retail, surcharge: r.surchargeRev + r.surcharge, otherInc: r.otherCo - r.surcharge, rev, cost, total, profit, margin: pct(profit, rev), supExp, utilMissing, utilEst, c };
  return (_um[k] = o);
}
const monthsBack = (m, n) => { const o = []; let x = m; for (let i = 0; i < n; i++) { o.unshift(x); x = prevM(x); } return o; };
function peers(u, m) { const g = db.units.filter(x => x.id !== u.id && x.type === u.type && x.mode === u.mode).map(x => um(x.id, m)).filter(x => x.sold); const av = f => g.length ? g.reduce((t, x) => t + f(x), 0) / g.length : null; return { n: g.length, adr: av(x => x.adr), cleanB: av(x => x.bookings ? (x.cost.clean + x.cost.check) / x.bookings : 0), lauB: av(x => x.bookings ? x.cost.laundry / x.bookings : 0), utilD: av(x => x.sellable ? x.cost.util / x.sellable : 0), occ: av(x => x.occ || 0), margin: av(x => x.margin || 0) }; }
const payrollMissing = m => m < ym(T) && !N.payrollOf(db, m) && db.staff.some(s => s.baseSalary == null);
function capital(uid) { // vốn đầu tư, thu hồi vốn của căn
  const u = U(uid), cs = db.contracts.filter(c => c.unit === uid), dep = cs.reduce((t, c) => t + (+c.deposit || 0), 0), rentP = cs.reduce((t, c) => t + rentPaid(c), 0), setup = +u.setupCost || 0, tools = (db.tools || []).filter(t => t.unit === uid).reduce((t, x) => t + (+x.value || 0), 0);
  const start = cs.length ? ym(cs.map(c => c.start).sort()[0]) : (db.seededAt ? ym(db.seededAt) : ym(T)), now = ym(T), ms = monthRange(start, now); let rec = +u.recoveredOpening || 0; const monthly = [];
  for (const m of ms) { const x = um(uid, m), cf = x.rev - (x.total - x.cost.rent - x.cost.tools - x.cost.equip); monthly.push(cf); rec += cf; }
  const cap = dep + rentP + setup + tools, unrec = Math.max(0, cap - rec), last = monthly.slice(-4, -1), avg = last.length ? last.reduce((t, x) => t + x, 0) / last.length : 0;
  const c = cs.sort((a, b) => b.end.localeCompare(a.end))[0], leftDays = c ? Math.max(0, N.diff(T, c.end)) : null, prepaid = cs.reduce((t, x) => t + Math.max(0, rentPaid(x) - N.allocUpTo(x, T).v), 0), toolsLeft = (db.tools || []).filter(t => t.unit === uid).reduce((t, x) => t + (+x.value || 0) - N.toolAllocated(x, now), 0);
  return { dep, rentP, setup, tools, cap, rec: Math.round(rec), unrec, ratio: cap ? Math.min(100, Math.round(rec / cap * 100)) : null, avg, payback: unrec <= 0 ? 0 : avg > 0 ? Math.ceil(unrec / avg) : null, leftDays, leftMonths: leftDays == null ? null : Math.round(leftDays / 30 * 10) / 10, prepaid, toolsLeft, c, profitCum: Math.round(monthly.reduce((t, x) => t + x, 0)) };
}
function causes(uid, m) {
  const x = um(uid, m), u = x.u, cfg = cfgFor(u, m), P = peers(u, m), out = [], R = x.rev, add = (code, val, target, gap) => out.push({ code, title: CAUSE[code], val, target, gap, advice: ADVICE[code] });
  if (!x.lease) return out;
  if (x.cost.rent && (!R || pct(x.cost.rent, R) > cfg.rentMax)) add('A', 'Tiền thuê ' + vnd(x.cost.rent) + ' = ' + pctTxt(pct(x.cost.rent, R)) + ' doanh thu', '≤ ' + cfg.rentMax + '%', R ? Math.round(pct(x.cost.rent, R) - cfg.rentMax) + ' điểm %' : 'không có doanh thu');
  if (x.sellable && (x.occ || 0) < cfg.occMin) add('B', 'Công suất ' + pctTxt(x.occ) + ' (' + x.sold + '/' + x.sellable + ' đêm)', '≥ ' + cfg.occMin + '% (' + (season(m) === 'peak' ? 'cao điểm' : 'thấp điểm') + ')', Math.ceil(cfg.occMin / 100 * x.sellable - x.sold) + ' đêm');
  if (P.adr && x.adr && x.adr < P.adr * (1 - cfg.adrGap / 100)) add('C', 'Giá bình quân ' + vnd(x.adr) + '/đêm', 'căn cùng loại ' + vnd(Math.round(P.adr)), Math.round((1 - x.adr / P.adr) * 100) + '% thấp hơn');
  const ws = pct(x.whole, x.whole + x.retail); if (ws != null && ws > cfg.wholesaleMax && (x.margin ?? 0) < cfg.marginMin) add('D', 'Bán buôn ' + ws + '% doanh thu phòng, biên ' + pctTxt(x.margin), 'bán buôn ≤ ' + cfg.wholesaleMax + '%', Math.round(ws - cfg.wholesaleMax) + ' điểm %');
  const cb = x.bookings ? (x.cost.clean + x.cost.check) / x.bookings : 0; if (P.cleanB && cb > P.cleanB * (1 + cfg.peerGap / 100)) add('E', vnd(Math.round(cb)) + '/lượt booking', 'căn cùng loại ' + vnd(Math.round(P.cleanB)), Math.round((cb / P.cleanB - 1) * 100) + '% cao hơn');
  const lb = x.bookings ? x.cost.laundry / x.bookings : 0; if (P.lauB && lb > P.lauB * (1 + cfg.peerGap / 100)) add('F', vnd(Math.round(lb)) + '/lượt', 'căn cùng loại ' + vnd(Math.round(P.lauB)), Math.round((lb / P.lauB - 1) * 100) + '% cao hơn');
  const ud = x.sellable ? x.cost.util / x.sellable : 0; if (P.utilD && ud > P.utilD * (1 + cfg.peerGap / 100)) add('G', vnd(Math.round(ud)) + '/ngày khai thác', 'căn cùng loại ' + vnd(Math.round(P.utilD)), Math.round((ud / P.utilD - 1) * 100) + '% cao hơn');
  if (x.supExp && x.cost.sup > x.supExp * (1 + cfg.supplyOver / 100)) add('H', 'Vật tư ' + vnd(x.cost.sup), 'định mức ' + vnd(x.supExp) + ' (+' + cfg.supplyOver + '%)', Math.round((x.cost.sup / x.supExp - 1) * 100) + '% vượt định mức');
  if (R && pct(x.cost.labor, R) > cfg.laborMax) add('I', 'Nhân sự phân bổ ' + vnd(x.cost.labor) + ' = ' + pct(x.cost.labor, R) + '%', '≤ ' + cfg.laborMax + '%', Math.round(pct(x.cost.labor, R) - cfg.laborMax) + ' điểm %');
  const sell = x.cost.sell + x.cost.marketing; if (R && pct(sell, R) > cfg.sellMax) add('J', 'Hoa hồng + marketing ' + vnd(sell) + ' = ' + pct(sell, R) + '%', '≤ ' + cfg.sellMax + '%', Math.round(pct(sell, R) - cfg.sellMax) + ' điểm %');
  if (R && pct(x.cost.repair, R) > cfg.repairMax) add('K', 'Sửa chữa ' + vnd(x.cost.repair), '≤ ' + cfg.repairMax + '% doanh thu', Math.round(pct(x.cost.repair, R) - cfg.repairMax) + ' điểm %');
  const eq = x.cost.tools + x.cost.equip; if (R && pct(eq, R) > cfg.equipMax) add('L', 'Phân bổ CCDC, thiết bị ' + vnd(eq), '≤ ' + cfg.equipMax + '% doanh thu', Math.round(pct(eq, R) - cfg.equipMax) + ' điểm %');
  const since = addDays(N.monthEnd(m), -90), bk = db.bookings.filter(b => (b.items.some(i => i.kind === 'room' && i.unit === uid) || (b.cancels || []).some(c => (c.items || []).some(i => i.unit === uid))) && (b.createdAt || '') >= since && (b.createdAt || '') <= N.monthEnd(m)), cx = bk.filter(b => ['Hủy', 'Hoàn tiền'].includes(b.status)).length;
  if (bk.length >= 3 && pct(cx, bk.length) > cfg.cancelMax) add('M', cx + '/' + bk.length + ' booking bị hủy (90 ngày)', '≤ ' + cfg.cancelMax + '%', Math.round(pct(cx, bk.length) - cfg.cancelMax) + ' điểm %');
  const owe = receivables().filter(r => r.first <= T && r.b.items.some(i => i.unit === uid)).reduce((t, r) => t + r.left, 0); if (owe > 0 && m === ym(T)) add('N', 'Khách còn nợ ' + vnd(owe), 'thu đủ khi khách đến / trả phòng', vnd(owe));
  const cap = capital(uid);
  if (cap.unrec > 0 && cap.leftMonths != null && (cap.payback == null || cap.payback > cap.leftMonths)) add('O', 'Cần ' + (cap.payback == null ? 'không xác định (dòng tiền ≤ 0)' : cap.payback + ' tháng') + ' để thu hồi ' + vnd(cap.unrec), 'hợp đồng còn ' + cap.leftMonths + ' tháng', cap.payback == null ? 'không thu hồi được theo xu hướng hiện tại' : Math.round(cap.payback - cap.leftMonths) + ' tháng');
  if (R && pct(x.total, R) > cfg.costMax) add('P', 'Tổng chi phí ' + vnd(x.total) + ' = ' + pct(x.total, R) + '% doanh thu', '≤ ' + cfg.costMax + '%', Math.round(pct(x.total, R) - cfg.costMax) + ' điểm %');
  if (R && (x.margin ?? 0) < cfg.marginMin) add('Q', 'Biên lợi nhuận ' + pctTxt(x.margin) + ' (' + vnd(x.profit) + ')', '≥ ' + cfg.marginMin + '%', Math.round(cfg.marginMin - x.margin) + ' điểm %');
  let streak = 0; for (let k = m; streak < 24; k = prevM(k)) { const y = um(uid, k); if (!y.avail || y.profit >= 0) break; streak++; } if (streak >= cfg.lossMonths) add('R', 'Lỗ ' + streak + ' tháng liên tiếp, tháng này ' + vnd(x.profit), 'không quá ' + (cfg.lossMonths - 1) + ' tháng', streak + ' tháng');
  if (cap.unrec > 0 && cap.leftDays != null && cap.leftDays < cfg.contractDays) add('S', 'Còn ' + cap.leftDays + ' ngày, chưa thu hồi ' + vnd(cap.unrec), '≥ ' + cfg.contractDays + ' ngày hoặc đã hoàn vốn', vnd(cap.unrec));
  const ops = x.total - x.cost.rent; if (R && pct(ops, R) > cfg.opexMax) add('T', 'Chi phí vận hành ' + vnd(ops) + ' = ' + pct(ops, R) + '%', '≤ ' + cfg.opexMax + '%', Math.round(pct(ops, R) - cfg.opexMax) + ' điểm %');
  return out;
}
function riskLevel(uid, m) {
  const x = um(uid, m), cs = causes(uid, m), W = riskSet().weights, score = cs.reduce((t, c) => t + (+W[c.code] || 1), 0), missing = [];
  if (x.utilMissing) missing.push('Điện nước chưa cập nhật'); if (payrollMissing(m)) missing.push('Bảng lương chưa lập'); if (x.lease && x.avail && !x.sold && !x.rev && m <= ym(T)) missing.push('Chưa có doanh thu booking');
  let lv = score === 0 ? 1 : score <= 2 ? 2 : score <= 5 ? 3 : 4; if (x.rev && x.margin != null && x.margin < -20) lv = 4; if (cs.some(c => c.code === 'O') && cs.some(c => c.code === 'S')) lv = 4;
  if (missing.length && lv <= 1) lv = 0; if (x.lease && !x.avail) lv = 0;
  return { lv, score, cs, missing, x };
}
const svgBars = (labels, series, h = 160) => { const all = series.flatMap(s => s.v), mx = Math.max(1, ...all.map(Math.abs)), mn = Math.min(0, ...all), W = Math.max(320, labels.length * 46), bw = Math.max(6, 34 / series.length), y0 = h - 22 - (mn < 0 ? (-mn / (mx - mn)) * (h - 40) : 0), sc = (h - 40) / (mx - mn || 1);
  return `<div class="scroll"><svg viewBox="0 0 ${W} ${h}" style="width:100%;min-width:${Math.min(W, 640)}px;height:${h}px" role="img"><line x1="0" x2="${W}" y1="${y0}" y2="${y0}" stroke="currentColor" opacity=".25"/>${labels.map((l, i) => series.map((s, k) => { const v = s.v[i] || 0, hh = Math.abs(v) * sc; return `<rect x="${i * 46 + 6 + k * bw}" y="${v >= 0 ? y0 - hh : y0}" width="${bw - 2}" height="${Math.max(1, hh)}" fill="${s.c}" opacity="${s.o || 1}"><title>${esc(l)} · ${esc(s.n)}: ${money(Math.round(v))}</title></rect>`; }).join('') + `<text x="${i * 46 + 23}" y="${h - 6}" font-size="10" text-anchor="middle" fill="currentColor" opacity=".7">${esc(l)}</text>`).join('')}</svg></div><p class="mute" style="font-size:12px;margin:2px 0 8px">${series.map(s => `<span style="display:inline-block;width:10px;height:10px;background:${s.c};opacity:${s.o || 1};border-radius:2px;margin:0 4px 0 10px"></span>${esc(s.n)}`).join('')}</p>`; };
const rx = (name, rows) => { st._rx = { name, rows }; return ''; };
const rxBar = () => `<div class="bar" style="margin:6px 0"><span class="sp"></span><button class="btn ghost" data-act="rx-xlsx">Xuất Excel</button><button class="btn ghost" data-act="rx-pdf">Xuất PDF / in</button></div>`;
const leaseUnits = () => db.units.filter(u => u.mode === 'Công ty thuê');

V['bao-cao'] = () => {
  const tabs = [['tq', '1. Tổng quan'], ['can', '2. Từng căn'], ['ss', '3. So sánh'], ['hv', '4. Hòa vốn'], ['cb', '5. Cảnh báo'], ['db', '6. Dự báo'], ['thv', '7. Thu hồi vốn'], ['ky', '8. Trước kỳ thanh toán'], ['ve', '9. Vé du thuyền'], ['cn', '10. Nhận vận hành'], ['dt', '11. Dòng tiền'], ['ct', '12. Toàn công ty'], ['ls', '13. Xử lý cảnh báo'], ['cd', 'Ngưỡng & dữ liệu']];
  const tab = st.filter.rk || 'tq'; st._rx = null;
  const body = ({ tq: rkOverview, can: rkUnit, ss: rkCompare, hv: rkBreakeven, cb: rkAlerts, db: rkForecast, thv: rkPayback, ky: rkPayment, ve: rkTickets, cn: rkManaged, dt: rkCash, ct: rkCompany, ls: rkHistory, cd: rkSettings })[tab]();
  return `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="rk-tab" data-id="${k}">${l}</button>`).join('')}</div>` + (st._rx ? rxBar() : '') + body;
};
function rkOverview() {
  const m = st.month, rows = db.units.map(u => ({ u, ...riskLevel(u.id, m) })), s = summary(m), ms = monthsBack(m, 6);
  const cnt = l => rows.filter(r => r.lv === l).length, prof = ms.map(x => summary(x).profit), revs = ms.map(x => summary(x).revenue);
  rx('Tổng quan ' + m, [['Căn', 'Hình thức', 'Mức rủi ro', 'Doanh thu Cty', 'Lợi nhuận', 'Biên %', 'Công suất %', 'Nguyên nhân'], ...rows.map(r => [r.u.id, r.u.mode, LV[r.lv][1], r.x.rev, r.x.profit, r.x.margin ?? '', r.x.occ ?? '', r.cs.map(c => c.code + ' ' + c.title).join('; ')])]);
  return `<div class="kpis">${kpi('Lợi nhuận quản trị ' + fmtM(m), tr(s.profit), 'doanh thu ' + tr(s.revenue), true)}${kpi('Xanh / vàng', cnt(1) + ' / ' + cnt(2), 'căn hiệu quả / cần theo dõi')}${kpi('Cam / đỏ', `<span class="neg">${cnt(3)} / ${cnt(4)}</span>`, 'nguy cơ / nghiêm trọng')}${kpi('Chưa đủ dữ liệu', cnt(0), 'không kết luận')}</div>
  ${sec('Doanh thu và lợi nhuận 6 tháng', '', svgBars(ms.map(fmtM), [{ n: 'Doanh thu', v: revs, c: 'var(--sea)' }, { n: 'Lợi nhuận', v: prof, c: 'var(--coral)' }]))}
  ${sec('Mức rủi ro từng căn ' + fmtM(m), 'Bấm vào căn để xem chi tiết. Mùa ' + (season(m) === 'peak' ? 'cao điểm' : 'thấp điểm') + ': ngưỡng theo mùa.', table([{ h: 'Căn' }, { h: 'Hình thức' }, { h: 'Mức rủi ro' }, { h: 'Doanh thu Cty', n: 1 }, { h: 'Lợi nhuận', n: 1 }, { h: 'Biên', n: 1 }, { h: 'Công suất', n: 1 }, { h: 'Nguyên nhân chính' }],
    rows.map(r => Object.assign([esc(r.u.id) + ' <span class="mute">' + esc(r.u.type) + '</span>', esc(r.u.mode), lvBadge(r.lv) + (r.missing.length ? '<br><span class="mute" style="font-size:11px">' + esc(r.missing.join(', ')) + '</span>' : ''), money(r.x.rev), `<b class="${r.x.profit < 0 ? 'neg' : 'pos'}">${money(r.x.profit)}</b>`, pctTxt(r.x.margin), r.x.lease ? pctTxt(r.x.occ) : '—', r.cs.slice(0, 3).map(c => '<b>' + c.code + '</b> ' + esc(c.title)).join('<br>') || '<span class="mute">—</span>'], { _click: 'rk-unit', _id: r.u.id }))))}${rx2()}`;
}
const rx2 = () => '';
function unitSel() { const uid = U(st.filter.rku).id ? st.filter.rku : db.units[0].id; return [uid, `<label class="f"><span>Căn</span><select id="rku">${db.units.map(u => opt(u.id, u.id + ' · ' + u.type + ' · ' + u.mode, uid)).join('')}</select></label>`]; }
function periodSel() { const p = st.filter.rkp || 'm'; const ms = p === 'm' ? [st.month] : p === 'q' ? monthsBack(st.month, 3) : p === 'y' ? monthsBack(st.month, 12) : p === 'c' ? null : monthRange(st.filter.rka || st.month, st.filter.rkb || st.month); return [p, ms, `<label class="f"><span>Kỳ</span><select id="rkp">${opt('m', 'Tháng ' + fmtM(st.month), p)}${opt('q', '3 tháng đến ' + fmtM(st.month), p)}${opt('y', '12 tháng đến ' + fmtM(st.month), p)}${opt('c', 'Toàn thời hạn hợp đồng', p)}${opt('x', 'Tùy chọn', p)}</select></label>${p === 'x' ? `<label class="f"><span>Từ tháng</span><input type="month" id="rka" value="${st.filter.rka || st.month}"></label><label class="f"><span>Đến tháng</span><input type="month" id="rkb" value="${st.filter.rkb || st.month}"></label>` : ''}`]; }
function rkUnit() {
  const [uid, us] = unitSel(), [p, ms0, ps] = periodSel(), u = U(uid), c = leaseOf(uid);
  const ms = ms0 || (c ? monthRange(ym(c.start), ym(c.end) < ym(T) ? ym(c.end) : ym(T)) : monthsBack(st.month, 12));
  const xs = ms.map(m => um(uid, m)), S = k => xs.reduce((t, x) => t + (typeof k === 'function' ? k(x) : x[k]), 0), C = k => S(x => x.cost[k] || 0), cap = capital(uid);
  const ov = ms.reduce((t, m) => { const s = summary(m), co = s.idle + s.overhead + s.otherComm + s.supOver + s.toolOver + (s.opexCo || 0), base = db.units.reduce((a, x) => a + Math.max(0, um(x.id, m).rev), 0) + s.tickets.rev; return t + (base ? co * Math.max(0, um(uid, m).rev) / base : 0); }, 0);
  const rev = S('rev'), tot = S('total'), prof = S('profit'), missing = xs.filter(x => x.utilMissing).map(x => fmtM(x.m)), est = xs.some(x => x.utilEst) || ms.some(payrollMissing);
  const R = [['Mã căn / loại', esc(u.id) + ' · ' + esc(u.type) + ' · ' + esc(u.mode)], ['Ngày bắt đầu thuê / hết hạn', c ? fmtD(c.start) + ' → ' + fmtD(c.end) : '—'], ['Thời gian thuê còn lại', cap.leftDays == null ? '—' : cap.leftDays + ' ngày'], ['Giá thuê hàng tháng', c ? money(c.monthly) : '—'], ['Tổng vốn thực tế đã đầu tư', money(cap.cap)], ['Tiền thuê đã thanh toán', money(cap.rentP)], ['Tiền đặt cọc', money(cap.dep)], ['Chi phí setup ban đầu', u.setupCost != null ? money(u.setupCost) : '<span class="mute">Chưa cập nhật</span>'],
    ['Ngày có quyền khai thác', S('avail')], ['Ngày có thể bán', S('sellable')], ['Số đêm đã bán', S('sold')], ['Số lượt booking', S('bookings')], ['Số ngày phòng trống', S('sellable') - S('sold')], ['Ngày bảo trì, khóa phòng', S('maint')], ['Công suất phòng', pctTxt(pct(S('sold'), S('sellable')))], ['Giá bán bình quân / đêm', money(S('sold') ? Math.round(S(x => x.adr * x.sold) / S('sold')) : 0)],
    ['Doanh thu bán buôn', money(S('whole'))], ['Doanh thu bán lẻ', money(S('retail'))], ['Doanh thu phụ thu', money(S('surcharge'))], ['Thu nhập khác (hủy, đền bù)', money(S('otherInc'))], ['<b>Tổng doanh thu thuộc công ty</b>', '<b>' + money(rev) + '</b>'],
    ['Giá vốn thuê căn (cả ngày trống)', money(C('rent'))], ['Lương, bảo hiểm phân bổ', money(C('labor'))], ['Hoa hồng bán hàng, phí kênh', money(C('sell'))], ['Chi phí dọn phòng', money(C('clean'))], ['Chi phí check-in/out', money(C('check'))], ['Thuê ngoài khác', money(C('outOther'))], ['Giặt là', money(C('laundry'))], ['Điện nước', missing.length ? money(C('util')) + ' <span class="b warn">Chưa cập nhật ' + esc(missing.join(', ')) + '</span>' : money(C('util'))], ['Vật tư tiêu hao trực tiếp', money(C('sup'))], ['Vật tư nội bộ phân bổ', money(C('intSup'))], ['Phân bổ công cụ dụng cụ', money(C('tools'))], ['Khấu hao tài sản', money(C('equip'))], ['Tổn thất tài sản (mất, hỏng, thanh lý)', money(C('loss'))], ['Sửa chữa, bảo trì', money(C('repair'))], ['Marketing', money(C('marketing'))], ['Chi phí khác (hủy, chi phí ghi sổ)', money(C('other'))],
    ['<b>Tổng chi phí</b>', '<b>' + money(tot) + '</b>'], ['<b>Lợi nhuận trực tiếp</b>', `<b class="${prof < 0 ? 'neg' : 'pos'}">${money(prof)}</b>`], ['Tỷ suất lợi nhuận', pctTxt(pct(prof, rev))], ['Chi phí chung công ty phân bổ (theo doanh thu)', money(Math.round(ov))], ['<b>Lợi nhuận sau phân bổ chi phí chung</b>', `<b class="${prof - ov < 0 ? 'neg' : ''}">${money(Math.round(prof - ov))}</b>`], ['Vốn đã thu hồi', money(cap.rec)], ['Vốn chưa thu hồi', money(cap.unrec)]];
  rx('Hiệu quả ' + uid, [['Chỉ tiêu', 'Giá trị'], ...R.map(([a, b]) => [String(a).replace(/<[^>]+>/g, ''), String(b).replace(/<[^>]+>/g, '')])]);
  return `<div class="bar">${us}${ps}</div>${est || missing.length ? '<p class="note">Báo cáo tạm tính: còn thiếu hoặc đang dùng số liệu tạm tính (điện nước, bảng lương). Chưa phải lợi nhuận chính thức.</p>' : ''}
  ${table([{ h: 'Chỉ tiêu' }, { h: ms.length > 1 ? fmtM(ms[0]) + ' – ' + fmtM(ms[ms.length - 1]) : fmtM(ms[0]), n: 1 }], R, { stack: false })}
  ${ms.length > 1 ? sec('Diễn biến theo tháng', '', svgBars(ms.map(fmtM), [{ n: 'Doanh thu', v: xs.map(x => x.rev), c: 'var(--sea)' }, { n: 'Chi phí', v: xs.map(x => x.total), c: '#999', o: .6 }, { n: 'Lợi nhuận', v: xs.map(x => x.profit), c: 'var(--coral)' }])) : ''}
  ${sec('Phân tích nguyên nhân ' + fmtM(st.month), '', causeTable(uid, st.month))}${rx2()}`;
}
function causeTable(uid, m) { const r = riskLevel(uid, m); return `<p>${lvBadge(r.lv)} điểm rủi ro ${r.score}${r.missing.length ? ' · <span class="b warn">' + esc(r.missing.join(', ')) + '</span>' : ''}</p>` + table([{ h: 'Mã' }, { h: 'Nguyên nhân' }, { h: 'Số liệu' }, { h: 'Mục tiêu' }, { h: 'Chênh lệch' }, { h: 'Đề xuất xem xét' }, { h: '' }], r.cs.map(c => [`<b>${c.code}</b>`, esc(c.title), esc(c.val), esc(c.target), esc(String(c.gap)), esc(c.advice), PAYR() ? `<button class="btn sm" data-act="ra-new" data-id="${esc(uid + '|' + c.code + '|' + m)}">Giao xử lý</button>` : '']), { empty: 'Không phát hiện nguyên nhân bất thường.' }); }
function rkCompare() {
  const m = st.month, t0 = st.filter.rkt || 'Studio', b0 = st.filter.rkbd || '', types = [...new Set(db.units.map(u => u.type))];
  const us = db.units.filter(u => u.type === t0 && (!b0 || u.building === b0)), rows = us.map(u => { const x = um(u.id, m), c = capital(u.id); return { u, x, c, revPAR: x.sellable ? Math.round(x.rev / x.sellable) : 0, opB: x.bookings ? Math.round((x.total - x.cost.rent) / x.bookings) : 0, opN: x.sold ? Math.round((x.total - x.cost.rent) / x.sold) : 0 }; });
  const av = f => rows.length ? rows.reduce((t, r) => t + (f(r) || 0), 0) / rows.length : 0, flag = (v, a, hi) => a && (hi ? v > a * 1.3 : v < a * 0.7) ? ' <span class="b bad">bất thường</span>' : '';
  rx('So sánh ' + t0, [['Căn', 'Giá thuê', 'Công suất %', 'ADR', 'Doanh thu/đêm khai thác', 'CP vận hành/booking', 'CP vận hành/đêm', 'Vật tư', 'Nhân sự', 'Biên %', 'Thu hồi vốn %', 'Hoàn vốn (tháng)'], ...rows.map(r => [r.u.id, r.c.c ? r.c.c.monthly : '', r.x.occ ?? '', r.x.adr, r.revPAR, r.opB, r.opN, r.x.cost.sup + r.x.cost.intSup, r.x.cost.labor, r.x.margin ?? '', r.c.ratio ?? '', r.c.payback ?? ''])]);
  return `<div class="bar"><label class="f"><span>Loại căn (chỉ so cùng phân khúc)</span><select id="rkt">${types.map(t => opt(t, t, t0)).join('')}</select></label><label class="f"><span>Tòa nhà</span><select id="rkbd">${opt('', 'Tất cả', b0)}${[...new Set(db.units.map(u => u.building))].map(b => opt(b, b, b0)).join('')}</select></label></div>
  <p class="mute" style="font-size:12px">Chỉ so sánh các căn cùng loại. Ô "bất thường": chi phí cao hơn 30% hoặc hiệu quả thấp hơn 30% so với bình quân nhóm.</p>
  ${table([{ h: 'Căn' }, { h: 'Giá thuê', n: 1 }, { h: 'Công suất', n: 1 }, { h: 'Giá BQ', n: 1 }, { h: 'DT / đêm khai thác', n: 1 }, { h: 'CP vận hành / booking', n: 1 }, { h: 'CP vận hành / đêm bán', n: 1 }, { h: 'Vật tư', n: 1 }, { h: 'Nhân sự', n: 1 }, { h: 'Biên', n: 1 }, { h: 'Thu hồi vốn', n: 1 }, { h: 'Hoàn vốn dự kiến' }],
    rows.map(r => Object.assign([esc(r.u.id) + ' <span class="mute">' + esc(r.u.mode) + '</span>', r.c.c ? money(r.c.c.monthly) : '—', pctTxt(r.x.occ) + flag(r.x.occ || 0, av(z => z.x.occ), false), money(r.x.adr) + flag(r.x.adr, av(z => z.x.adr), false), money(r.revPAR) + flag(r.revPAR, av(z => z.revPAR), false), money(r.opB) + flag(r.opB, av(z => z.opB), true), money(r.opN) + flag(r.opN, av(z => z.opN), true), money(r.x.cost.sup + r.x.cost.intSup), money(r.x.cost.labor), pctTxt(r.x.margin), pctTxt(r.c.ratio), r.c.payback == null ? 'Chưa xác định' : r.c.payback ? r.c.payback + ' tháng' : 'Đã hoàn vốn'], { _click: 'rk-unit', _id: r.u.id })), { empty: 'Không có căn.' })}
  <p class="mute" style="font-size:12px">Bình quân nhóm: công suất ${pctTxt(Math.round(av(z => z.x.occ)))} · giá ${money(Math.round(av(z => z.x.adr)))} · biên ${pctTxt(Math.round(av(z => z.x.margin) * 10) / 10)}</p>`;
}
function beOf(uid, m) {
  const x = um(uid, m), c = x.cost, fixed = c.rent + c.util + c.intSup + c.tools + c.equip + (c.loss || 0) + c.repair + c.marketing + c.other, varB = c.clean + c.check + c.outOther + c.laundry + c.sup + c.sell + c.labor - c.clean + 0;
  const varBook = x.bookings ? (c.clean + c.check + c.outOther + c.laundry + c.sup) / x.bookings : 0, varNightC = c.sell, nights = x.sold, P = peers(x.u, m);
  const adr = x.adr || Math.round(P.adr || 0), avgStay = x.bookings ? nights / x.bookings : 2, varN = (nights ? (c.clean + c.check + c.outOther + c.laundry + c.sup + c.sell + (c.labor - c.clean - c.check > 0 ? 0 : 0)) / nights : (varBook / avgStay)) || 0;
  const contrib = adr - varN, be = contrib > 0 ? Math.ceil(fixed / contrib) : null, beOcc = be != null && x.sellable ? pct(be, x.sellable) : null, exp = Math.max(nights, 1);
  return { x, fixed, varBook: Math.round(varBook), varNight: Math.round(nights ? c.sell / nights : 0), varN: Math.round(varN), adr, contrib: Math.round(contrib), be, beOcc, beRev: be != null ? be * adr : null, short: be != null ? Math.max(0, be - nights) : null, minPrice: Math.round(fixed / exp + varN), expPL: Math.round(contrib * nights - fixed), impossible: be == null || be > x.sellable };
}
function rkBreakeven() {
  const m = st.month, rows = leaseUnits().map(u => ({ u, b: beOf(u.id, m) }));
  rx('Hòa vốn ' + m, [['Căn', 'Chi phí cố định', 'CP biến đổi/booking', 'CP biến đổi/đêm', 'Giá BQ', 'LN đóng góp/đêm', 'Đêm cần bán', 'Công suất cần', 'Doanh thu hòa vốn', 'Đã bán', 'Còn thiếu', 'Giá tối thiểu', 'LN dự kiến'], ...rows.map(({ u, b }) => [u.id, b.fixed, b.varBook, b.varN, b.adr, b.contrib, b.be ?? '', b.beOcc ?? '', b.beRev ?? '', b.x.sold, b.short ?? '', b.minPrice, b.expPL])]);
  return `<p class="mute" style="font-size:13px">Chi phí cố định: tiền thuê, điện nước, vật tư nội bộ, CCDC, khấu hao, sửa chữa, marketing, chi phí khác. Chi phí biến đổi: dọn phòng, check-in/out, thuê ngoài, giặt là, vật tư, hoa hồng (theo lượt booking và theo đêm). LN đóng góp/đêm = giá BQ − chi phí biến đổi BQ/đêm; số đêm hòa vốn = chi phí cố định ÷ LN đóng góp/đêm (làm tròn lên).</p>
  ${table([{ h: 'Căn' }, { h: 'CP cố định', n: 1 }, { h: 'CP biến đổi / booking', n: 1 }, { h: 'CP biến đổi / đêm', n: 1 }, { h: 'Giá BQ', n: 1 }, { h: 'LN đóng góp / đêm', n: 1 }, { h: 'Đêm cần bán', n: 1 }, { h: 'Công suất cần', n: 1 }, { h: 'Doanh thu hòa vốn', n: 1 }, { h: 'Đã bán / có thể bán', n: 1 }, { h: 'Còn thiếu', n: 1 }, { h: 'Giá tối thiểu (công suất hiện tại)', n: 1 }, { h: 'LN / lỗ dự kiến', n: 1 }],
    rows.map(({ u, b }) => Object.assign([esc(u.id), money(b.fixed), money(b.varBook), money(b.varN), money(b.adr), `<span class="${b.contrib <= 0 ? 'neg' : ''}">${money(b.contrib)}</span>`, b.be == null ? '<span class="b bad">Không hòa vốn được</span>' : b.be + (b.impossible ? ' <span class="b bad">vượt số đêm khai thác</span>' : ''), pctTxt(b.beOcc), b.beRev == null ? '—' : money(b.beRev), b.x.sold + ' / ' + b.x.sellable, b.short ?? '—', money(b.minPrice), `<b class="${b.expPL < 0 ? 'neg' : 'pos'}">${money(b.expPL)}</b>`], { _click: 'rk-unit', _id: u.id })))}`;
}
function rkAlerts() {
  const m = st.month, list = db.units.flatMap(u => riskLevel(u.id, m).cs.map(c => ({ u, c, lv: riskLevel(u.id, m).lv }))).concat(ticketAlerts().map(a => ({ u: { id: a.obj }, c: a, lv: a.lv }))).concat(cashAlerts().map(a => ({ u: { id: 'Toàn công ty' }, c: a, lv: a.lv }))).concat(managedAlerts(m).map(a => ({ u: { id: a.obj }, c: a, lv: 3 })));
  const recs = db.riskAlerts || [];
  rx('Cảnh báo ' + m, [['Đối tượng', 'Mức', 'Mã', 'Nguyên nhân', 'Số liệu', 'Mục tiêu', 'Chênh lệch', 'Đề xuất'], ...list.map(a => [a.u.id, LV[a.lv][1], a.c.code, a.c.title, a.c.val, a.c.target, a.c.gap, a.c.advice])]);
  return `<p class="mute" style="font-size:13px">Mỗi cảnh báo ghi rõ nguyên nhân, số liệu, mục tiêu và mức chênh lệch. Đề xuất chỉ để giám đốc xem xét, hệ thống không tự thực hiện. Bấm "Giao xử lý" để lập phiếu theo dõi.</p>
  ${table([{ h: 'Đối tượng' }, { h: 'Mức' }, { h: 'Mã' }, { h: 'Nguyên nhân' }, { h: 'Số liệu' }, { h: 'Mục tiêu' }, { h: 'Chênh lệch' }, { h: 'Đề xuất xem xét' }, { h: '' }],
    list.sort((a, b) => b.lv - a.lv).map(a => { const key = a.u.id + '|' + a.c.code + '|' + m, has = recs.find(r => r.key === key); return [esc(a.u.id), lvBadge(a.lv), `<b>${esc(a.c.code)}</b>`, esc(a.c.title), esc(a.c.val), esc(a.c.target), esc(String(a.c.gap)), esc(a.c.advice), has ? `<span class="b mute">${esc(has.id)} · ${esc(has.status)}</span>` : PAYR() ? `<button class="btn sm" data-act="ra-new" data-id="${esc(key)}">Giao xử lý</button>` : '']; }), { empty: 'Không có cảnh báo trong kỳ.' })}`;
}
const SCEN = { 'Thận trọng': { occ: 0.75, price: 0.95, cost: 1.05 }, 'Cơ sở': { occ: 1, price: 1, cost: 1 }, 'Thuận lợi': { occ: 1.15, price: 1.05, cost: 0.98 } };
function fcUnit(uid, m, sc) { // dự báo một tháng: số thực tế / booking đã xác nhận / dự báo
  const cur = ym(T), x = um(uid, m), u = x.u, adj = { occ: (+st.filter.fcOcc || 0) / 100, price: (+st.filter.fcPrice || 0) / 100, cost: (+st.filter.fcCost || 0) / 100 };
  if (m < cur) return { m, kind: 'Thực tế', rev: x.rev, conf: 0, fc: 0, cost: x.total, profit: x.profit, nights: x.sold };
  const hist = monthsBack(prevM(cur), 12).map(k => um(uid, k)).filter(y => y.sellable && y.sold && season(y.m) === season(m)), hOcc = hist.length ? hist.reduce((t, y) => t + y.sold / y.sellable, 0) / hist.length : (season(m) === 'peak' ? 0.6 : 0.35), hAdr = hist.length ? hist.reduce((t, y) => t + y.adr, 0) / hist.length : (x.adr || peers(u, m).adr || 0);
  const lastFull = monthsBack(prevM(cur), 3).map(k => um(uid, k)), varN = lastFull.reduce((t, y) => t + y.sold, 0) ? lastFull.reduce((t, y) => t + y.cost.clean + y.cost.check + y.cost.laundry + y.cost.sup + y.cost.sell + y.cost.outOther, 0) / lastFull.reduce((t, y) => t + y.sold, 0) : 0, fixedO = lastFull.length ? lastFull.reduce((t, y) => t + y.cost.util + y.cost.intSup + y.cost.tools + y.cost.equip + y.cost.repair + y.cost.marketing + y.cost.other + (y.cost.labor - 0) * 0, 0) / lastFull.length : 0;
  const rent = db.contracts.filter(c => c.unit === uid).reduce((t, c) => t + N.allocInMonth(c, m), 0), confN = x.sold, open = Math.max(0, (m === cur ? Math.round(x.sellable * (N.daysInMonth(m) - +T.slice(8) + 1) / N.daysInMonth(m)) : x.sellable) - (m === cur ? N.roomNights(db, { unit: uid, m }).filter(n => n.d >= T).length : confN));
  const addN = Math.round(open * Math.min(1, hOcc * sc.occ * (1 + adj.occ))), price = hAdr * sc.price * (1 + adj.price), fcRev = Math.round(addN * price), confRev = x.lease ? x.rev : x.rev, costF = Math.round((rent + fixedO + varN * (confN + addN) + (x.lease ? x.cost.labor : 0)) * sc.cost * (1 + adj.cost));
  const revC = x.lease ? confRev : confRev, revF = x.lease ? fcRev : Math.round(fcRev * ((x.r.oc && x.r.oc.rate) || 0.2));
  return { m, kind: m === cur ? 'Thực tế + dự báo' : 'Đã xác nhận + dự báo', rev: 0, conf: revC, fc: revF, cost: x.lease ? costF : Math.round((x.total + varN * addN) * sc.cost), profit: revC + revF - (x.lease ? costF : Math.round((x.total + varN * addN) * sc.cost)), nights: confN + addN };
}
function rkForecast() {
  const h = st.filter.fch || '3', uidF = st.filter.fcu || '', cur = ym(T), n = { '1': 1, '2': 2, '3': 3, '6': 6, '12': 12 }[h], lastEnd = db.contracts.map(c => ym(c.end)).sort().slice(-1)[0] || cur;
  const ms = h === 'hd' ? monthRange(cur, lastEnd) : monthRange(cur, ym(N.addMonths(cur + '-01', n - 1))), units = uidF ? [U(uidF)] : leaseUnits();
  const res = Object.fromEntries(Object.entries(SCEN).map(([k, sc]) => [k, ms.map(m => units.reduce((t, u) => { const f = fcUnit(u.id, m, sc); t.conf += f.conf; t.fc += f.fc; t.rev += f.rev; t.cost += f.cost; t.profit += f.profit; return t; }, { m, conf: 0, fc: 0, rev: 0, cost: 0, profit: 0 }))]));
  const tot = k => res[k].reduce((t, r) => ({ conf: t.conf + r.conf, fc: t.fc + r.fc, cost: t.cost + r.cost, profit: t.profit + r.profit }), { conf: 0, fc: 0, cost: 0, profit: 0 });
  rx('Dự báo', [['Tháng', 'Kịch bản', 'Doanh thu đã xác nhận', 'Doanh thu dự báo', 'Chi phí dự kiến', 'Lợi nhuận dự kiến'], ...Object.keys(SCEN).flatMap(k => res[k].map(r => [r.m, k, r.conf, r.fc, r.cost, r.profit]))]);
  return `<div class="bar"><label class="f"><span>Thời gian</span><select id="fch">${[['1', '30 ngày'], ['2', '60 ngày'], ['3', '90 ngày'], ['6', '6 tháng'], ['12', '12 tháng'], ['hd', 'Đến hết hợp đồng']].map(([k, v]) => opt(k, v, h)).join('')}</select></label><label class="f"><span>Căn</span><select id="fcu">${opt('', 'Tất cả căn công ty thuê', uidF)}${db.units.map(u => opt(u.id, u.id, uidF)).join('')}</select></label>
    <label class="f"><span>Điều chỉnh công suất (%)</span><input type="number" id="fcOcc" value="${st.filter.fcOcc || 0}" style="width:90px"></label><label class="f"><span>Giá bán (%)</span><input type="number" id="fcPrice" value="${st.filter.fcPrice || 0}" style="width:90px"></label><label class="f"><span>Chi phí (%)</span><input type="number" id="fcCost" value="${st.filter.fcCost || 0}" style="width:90px"></label></div>
  <p class="note">Doanh thu dự báo không phải doanh thu kế toán chính thức. "Đã xác nhận" là booking đang có; "dự báo" là quỹ phòng còn trống × công suất lịch sử cùng mùa × giá bình quân lịch sử, theo từng kịch bản.</p>
  <div class="kpis">${Object.keys(SCEN).map(k => { const t = tot(k); return kpi(k, `<span class="${t.profit < 0 ? 'neg' : ''}">${tr(t.profit)}</span>`, 'DT ' + tr(t.conf + t.fc) + ' (xác nhận ' + tr(t.conf) + ')', k === 'Cơ sở'); }).join('')}</div>
  ${sec('Lợi nhuận dự kiến theo tháng', '', svgBars(ms.map(fmtM), Object.keys(SCEN).map((k, i) => ({ n: k, v: res[k].map(r => r.profit), c: ['#c58b2b', 'var(--sea)', 'var(--ok)'][i] }))))}
  ${table([{ h: 'Tháng' }, ...Object.keys(SCEN).flatMap(k => [{ h: k + ': DT xác nhận', n: 1 }, { h: 'DT dự báo', n: 1 }, { h: 'LN', n: 1 }])], ms.map((m, i) => [fmtM(m), ...Object.keys(SCEN).flatMap(k => [money(res[k][i].conf), money(res[k][i].fc), `<b class="${res[k][i].profit < 0 ? 'neg' : ''}">${money(res[k][i].profit)}</b>`])]))}
  ${sec('Theo mùa du lịch (căn công ty thuê, 12 tháng gần nhất + dự báo cơ sở đến hết hợp đồng)', 'Không kết luận đầu tư thất bại chỉ vì lỗ mùa thấp điểm, và không đánh giá tốt chỉ vì vài tháng cao điểm có lãi.', seasonTable())}`;
}
function seasonTable() {
  const cur = ym(T); const rows = leaseUnits().map(u => { const c = leaseOf(u.id); if (!c) return null; const ms = monthRange(ym(c.start), ym(c.end)); let pk = 0, lo = 0, cum = 0, pkRev = 0, loRev = 0, yearCost = 0; const last12 = monthsBack(prevM(cur), 12);
    for (const m of ms) { const f = m < cur ? um(u.id, m) : null, v = f ? f.profit : fcUnit(u.id, m, SCEN['Cơ sở']).profit; cum += v; if (season(m) === 'peak') pk += v; else lo += v; }
    for (const m of last12) { const f = um(u.id, m); yearCost += f.total; if (season(m) === 'peak') pkRev += f.rev; else loRev += f.rev; }
    return [esc(u.id), money(pk), `<span class="${lo < 0 ? 'neg' : ''}">${money(lo)}</span>`, `<b class="${cum < 0 ? 'neg' : 'pos'}">${money(cum)}</b>`, money(Math.max(0, yearCost - loRev)), money(pkRev), cum >= 0 ? '<span class="b ok">Đạt toàn hợp đồng</span>' : lo < 0 && pk > 0 ? '<span class="b warn">Cao điểm chưa bù đủ thấp điểm</span>' : '<span class="b bad">Lỗ toàn hợp đồng</span>']; }).filter(Boolean);
  return table([{ h: 'Căn' }, { h: 'LN mùa cao điểm', n: 1 }, { h: 'LN / lỗ mùa thấp điểm', n: 1 }, { h: 'LN lũy kế toàn hợp đồng', n: 1 }, { h: 'DT cao điểm cần đạt để bù cả năm', n: 1 }, { h: 'DT cao điểm 12 tháng qua', n: 1 }, { h: 'Đánh giá' }], rows);
}
function rkPayback() {
  const rows = db.units.map(u => ({ u, c: capital(u.id) })).filter(r => r.c.cap > 0 || r.u.mode === 'Công ty thuê');
  const S = k => rows.reduce((t, r) => t + (r.c[k] || 0), 0);
  rx('Thu hồi vốn', [['Căn', 'Tiền thuê đã trả', 'Đặt cọc', 'Setup', 'CCDC, thiết bị', 'Tổng vốn', 'Dòng tiền thuần thu hồi', 'Vốn chưa thu hồi', 'Tỷ lệ %', 'Hoàn vốn (tháng)', 'HĐ còn (tháng)', 'Giá trị tài sản chưa phân bổ', 'Tiền thuê trả trước chưa dùng'], ...rows.map(r => [r.u.id, r.c.rentP, r.c.dep, r.c.setup, r.c.tools, r.c.cap, r.c.rec, r.c.unrec, r.c.ratio ?? '', r.c.payback ?? '', r.c.leftMonths ?? '', Math.round(r.c.toolsLeft), r.c.prepaid])]);
  return `<div class="kpis">${kpi('Tổng vốn đã bỏ ra', tr(S('cap')), 'thuê đã trả + cọc + setup + CCDC', true)}${kpi('Đã thu hồi', tr(S('rec')), '')}${kpi('Chưa thu hồi', tr(S('unrec')), '')}${kpi('Tài sản chưa phân bổ', tr(Math.round(S('toolsLeft'))), 'tách riêng, không cộng vào vốn chưa thu hồi')}</div>
  <p class="mute" style="font-size:12px">Dòng tiền thuần thu hồi = doanh thu thuộc công ty − chi phí vận hành (không trừ tiền thuê và phân bổ CCDC vì đã tính là vốn bỏ ra). Thời gian hoàn vốn dự kiến theo bình quân 3 tháng gần nhất đã kết thúc. Giá trị tài sản chưa phân bổ và tiền thuê trả trước chưa dùng được theo dõi riêng, không gộp vào vốn chưa thu hồi.</p>
  ${table([{ h: 'Căn' }, { h: 'Thuê đã trả', n: 1 }, { h: 'Đặt cọc', n: 1 }, { h: 'Setup', n: 1 }, { h: 'CCDC, thiết bị', n: 1 }, { h: 'Tổng vốn', n: 1 }, { h: 'Đã thu hồi', n: 1 }, { h: 'Tiến độ' }, { h: 'Chưa thu hồi', n: 1 }, { h: 'Hoàn vốn dự kiến' }, { h: 'HĐ còn lại' }, { h: 'TS chưa phân bổ', n: 1 }, { h: 'Thuê trả trước chưa dùng', n: 1 }, { h: 'Cảnh báo' }],
    rows.map(r => { const late = r.c.unrec > 0 && r.c.leftMonths != null && (r.c.payback == null || r.c.payback > r.c.leftMonths), endSoon = r.c.leftDays != null && r.c.leftDays < 90 && r.c.toolsLeft > 0; return Object.assign([esc(r.u.id), money(r.c.rentP), money(r.c.dep), r.u.setupCost != null ? money(r.c.setup) : '<span class="mute">Chưa cập nhật</span>', money(r.c.tools), money(r.c.cap), money(r.c.rec), meter((r.c.ratio || 0) / 100, (r.c.ratio || 0) >= 100), money(r.c.unrec), r.c.payback == null ? 'Không xác định' : r.c.payback ? r.c.payback + ' tháng' : 'Đã hoàn vốn', r.c.leftMonths == null ? '—' : r.c.leftMonths + ' tháng', money(Math.round(r.c.toolsLeft)), money(r.c.prepaid), [late ? '<span class="b bad">Hoàn vốn dài hơn thời hạn còn lại</span>' : '', endSoon ? '<span class="b warn">Sắp hết hạn, còn tài sản chưa phân bổ</span>' : ''].join(' ') || '<span class="b ok">Ổn</span>'], { _click: 'rk-unit', _id: r.u.id }); }))}`;
}
function nextPay(c) { // kỳ thanh toán tiền thuê tiếp theo theo chu kỳ hợp đồng
  const step = c.cycle === 'Quý' ? 3 : c.cycle === 'Tháng' ? 1 : c.cycle === '6 tháng' ? 6 : c.cycle === 'Năm' ? 12 : 0; if (!step) return null;
  for (let d = c.start; d <= c.end; d = N.addMonths(d, step)) { const end = N.addDays(N.addMonths(d, step), -1), due = N.allocate(c).filter(x => x.d <= end).reduce((t, x) => t + x.v, 0); if (rentPaid(c) < due && d >= N.addDays(T, -5)) return { date: d, amount: Math.min(due - rentPaid(c), N.allocate(c).filter(x => x.d >= d && x.d <= end).reduce((t, x) => t + x.v, 0)), to: end < c.end ? end : c.end }; }
  return null;
}
const cashNow = () => balances();
function rkPayment() {
  const rows = db.contracts.map(c => ({ c, n: nextPay(c), cap: capital(c.unit) })).filter(r => r.n);
  return `<p class="mute" style="font-size:13px">Đánh giá trước mỗi kỳ thanh toán tiền thuê mới. Hệ thống chỉ đưa số liệu và phương án để giám đốc xem xét, không tự hủy hay ngừng thanh toán hợp đồng đang hiệu lực.</p>
  ${rows.map(({ c, n, cap }) => { const last = monthsBack(prevM(ym(T)), 2).map(m => um(c.unit, m)), occ = pct(last.reduce((t, x) => t + x.sold, 0), last.reduce((t, x) => t + x.sellable, 0)), ms = monthRange(ym(n.date), ym(n.to)), f = ms.map(m => fcUnit(c.unit, m, SCEN['Cơ sở'])), fr = f.reduce((t, x) => t + x.conf + x.fc, 0), fc = f.reduce((t, x) => t + x.cost, 0), cash = cashNow(), avail = cashSum(cash) - restricted().total;
    const warn = [fr - fc < 0 ? 'Lợi nhuận dự kiến kỳ tới âm: tiếp tục đầu tư có thể làm tăng mức lỗ' : '', cap.unrec > 0 && cap.payback && cap.leftMonths != null && cap.payback > cap.leftMonths ? 'Thu hồi vốn kéo dài hơn thời hạn còn lại' : '', avail < n.amount ? 'Tiền khả dụng ' + vnd(avail) + ' không đủ cho kỳ thanh toán' : ''].filter(Boolean);
    return sec('Hợp đồng ' + c.id + ' · căn ' + c.unit + ' · kỳ ' + fmtD(n.date) + ' → ' + fmtD(n.to), '', table([{ h: 'Chỉ tiêu' }, { h: 'Giá trị', n: 1 }], [['Số tiền cần thanh toán kỳ tới', '<b>' + money(n.amount) + '</b> (hạn ' + fmtD(n.date) + ')'], ['Lợi nhuận lũy kế từ đầu hợp đồng (dòng tiền thuần)', money(cap.profitCum)], ['Vốn đã thu hồi / chưa thu hồi', money(cap.rec) + ' / ' + money(cap.unrec)], ['Công suất 2 tháng gần nhất', pctTxt(occ)], ['Doanh thu dự kiến kỳ tới (cơ sở)', money(fr)], ['Chi phí dự kiến kỳ tới', money(fc)], ['Lợi nhuận dự kiến', `<b class="${fr - fc < 0 ? 'neg' : 'pos'}">${money(fr - fc)}</b>`], ['Rủi ro thiếu hụt dòng tiền', avail < n.amount ? '<span class="b bad">Có</span>' : '<span class="b ok">Không</span>']], { stack: false }) + (warn.length ? '<p class="note">' + warn.map(esc).join('<br>') + '</p>' : '') + `<div class="bar"><span class="sp"></span><button class="btn ghost" data-act="rk-opt" data-id="${esc(c.id)}">Phân tích phương án tiếp tục / thanh lý</button></div>`); }).join('') || '<div class="empty">Không có kỳ thanh toán tiền thuê sắp tới (hợp đồng trả toàn bộ hoặc đã trả đủ).</div>'}`;
}
function optionForm(cid) {
  const c = db.contracts.find(x => x.id === cid), left = N.allocate(c).filter(x => x.d > T), remRent = left.reduce((t, x) => t + x.v, 0), ms = monthRange(ym(T), ym(c.end)), base = ms.map(m => fcUnit(c.unit, m, SCEN['Cơ sở'])), rev = base.reduce((t, x) => t + x.conf + x.fc, 0), cost = base.reduce((t, x) => t + x.cost, 0), opsCost = cost - ms.reduce((t, m) => t + N.allocInMonth(c, m), 0), prepaid = Math.max(0, rentPaid(c) - N.allocUpTo(c, T).v), futureBk = db.bookings.filter(b => N.isActive(b) && b.items.some(i => i.kind === 'room' && i.unit === c.unit && i.from > T));
  modal('Phương án hợp đồng ' + c.id + ' (căn ' + c.unit + ')', `<p class="mute" style="font-size:13px">Còn ${ms.length} tháng · tiền thuê còn phải chịu ${vnd(remRent)} · tiền thuê đã trả trước chưa dùng ${vnd(prepaid)} · ${futureBk.length} booking tương lai.</p><div class="fg">
    ${field('cut', 'B. Đàm phán giảm giá thuê (%)', 'number', 10, { min: 0, max: 100 })}${field('opt', 'D. Tối ưu chi phí vận hành (%)', 'number', 10, { min: 0 })}${field('price', 'E. Thay đổi giá bán (%)', 'number', 5)}
    ${field('dep', 'G. Tiền cọc có thể mất', 'number', c.deposit || 0, { min: 0, step: 100000 })}${field('noRefund', 'G. Tiền thuê chưa dùng có thể không được hoàn', 'number', prepaid, { min: 0, step: 100000 })}${field('penalty', 'G. Phạt vi phạm / bồi thường phải trả (− nếu được nhận)', 'number', 0, { step: 100000 })}${field('bkCost', 'G. Chi phí xử lý booking đã nhận', 'number', futureBk.reduce((t, b) => t + N.bkTotal(b), 0) * 0.1, { min: 0, step: 100000 })}${field('assetRec', 'G. Giá trị tài sản thu hồi được', 'number', 0, { min: 0, step: 100000 })}${field('assetLoss', 'G. Giá trị tài sản bị tổn thất', 'number', (db.tools || []).filter(t => t.unit === c.unit).reduce((t, x) => t + (+x.value || 0) - N.toolAllocated(x, ym(T)), 0), { min: 0, step: 100000 })}</div><div class="quote" id="optQ"></div>`, null);
  const upd = () => { const f = Object.fromEntries(new FormData($('sheet'))), A = rev - cost, B = A + remRent * num(f.cut) / 100, D = A + opsCost * num(f.opt) / 100, E = rev * (1 + num(f.price) / 100) - cost, F = A, G = -(num(f.dep) + num(f.noRefund) + num(f.penalty) + num(f.bkCost) + num(f.assetLoss) - num(f.assetRec)) + (rev > 0 ? 0 : 0);
    const L = [['A. Tiếp tục hợp đồng', A], ['B. Đàm phán giảm giá thuê', B], ['C. Thay đổi chu kỳ thanh toán', A], ['D. Tối ưu chi phí vận hành', D], ['E. Thay đổi chính sách giá', E], ['F. Không gia hạn khi hết hạn', F], ['G. Thanh lý trước hạn (dừng ngay)', G]], best = L.slice().sort((a, b) => b[1] - a[1])[0];
    $('optQ').innerHTML = table([{ h: 'Phương án' }, { h: 'Kết quả dòng tiền đến hết hợp đồng (ước tính)', n: 1 }], L.map(([a, v]) => [esc(a), `<b class="${v < 0 ? 'neg' : 'pos'}">${money(Math.round(v))}</b>`]), { stack: false }) + `<p class="mute" style="font-size:12px">C (đổi chu kỳ) không đổi tổng lãi lỗ nhưng giảm áp lực dòng tiền. G tính tổn thất khi dừng ngay: mất cọc, tiền thuê không hoàn, phạt, xử lý booking, tài sản tổn thất trừ giá trị thu hồi. Phương án có số cao nhất: <b>${esc(best[0])}</b> — chỉ để tham khảo, không mặc định thanh lý tốt hơn tiếp tục thuê.</p>`; };
  $('sheet').oninput = upd; upd();
}
function ticketAlerts() {
  const S = riskSet().base, out = [], st0 = N.ticketStock(db), cash = cashNow(), avail = cashSum(cash) - restricted().total;
  for (const l of st0) { const sold60 = db.bookings.filter(b => N.isActive(b) && (b.createdAt || '') >= addDays(T, -60)).reduce((t, b) => t + b.items.filter(i => i.kind === 'ticket' && i.lot === l.id).reduce((x, i) => x + i.qty, 0), 0), speed = sold60 / 60, days = Math.max(0, N.diff(T, l.expiry)), unsold = Math.max(0, Math.round(l.avail - speed * days)), price = (db.ticketProducts.find(p => p.id === l.product) || { prices: {} }).prices.le || 0;
    if (l.avail > 0 && days <= 30) out.push({ obj: 'Lô ' + l.id, code: 'V1', title: 'Voucher sắp hết hạn', val: l.avail + ' vé hết hạn ' + fmtD(l.expiry), target: 'bán hết trước hạn', gap: vnd(l.avail * l.cost) + ' có nguy cơ mất', advice: 'Xây dựng phương án bán hàng hoặc đàm phán gia hạn với nhà cung cấp.', lv: 4 });
    if (l.avail > 0 && unsold > 0) out.push({ obj: 'Lô ' + l.id, code: 'V2', title: 'Dự báo không bán hết trước hạn', val: 'tốc độ ' + Math.round(speed * 30) + ' vé/tháng, còn ' + l.avail + ' vé, ' + days + ' ngày', target: 'bán hết', gap: unsold + ' vé (' + vnd(unsold * l.cost) + ')', advice: 'Tăng kênh bán, combo phòng + tàu, giá ưu đãi CTV.', lv: 3 });
    if (l.avail > 0 && speed > 0 && l.avail / speed > S.ticketSlowDays * 3 && days > 30) out.push({ obj: 'Lô ' + l.id, code: 'V3', title: 'Vé bán chậm', val: 'cần ' + Math.round(l.avail / speed) + ' ngày để bán hết', target: '≤ ' + S.ticketSlowDays * 3 + ' ngày', gap: Math.round(l.avail / speed - S.ticketSlowDays * 3) + ' ngày', advice: 'Kiểm tra giá bán, kênh phân phối vé.', lv: 2 });
    if (price && l.cost && pct(price - l.cost, price) < S.ticketMargin) out.push({ obj: 'Lô ' + l.id, code: 'V4', title: 'Giá nhập cao, biên lãi vé thấp', val: 'giá bán ' + vnd(price) + ', giá vốn ' + vnd(l.cost), target: 'biên ≥ ' + S.ticketMargin + '%', gap: pctTxt(pct(price - l.cost, price)), advice: 'Xem lại giá bán hoặc đàm phán giá nhập.', lv: 2 }); }
  for (const c of db.ticketContracts) { const paid = c.parts.reduce((t, p) => t + p.paid, 0), rec = c.parts.reduce((t, p) => t + p.received, 0); if (paid > rec * c.price + 1) out.push({ obj: c.id, code: 'V5', title: 'Đã thanh toán nhưng chưa nhận đủ vé', val: 'đã trả ' + vnd(paid) + ', đã nhận ' + rec + ' vé (' + vnd(rec * c.price) + ')', target: 'nhận đủ vé tương ứng', gap: vnd(paid - rec * c.price), advice: 'Yêu cầu nhà cung cấp giao vé hoặc xác nhận công nợ.', lv: 3 });
    for (const p of c.parts) if (p.due > p.paid && p.date <= addDays(T, 30)) out.push({ obj: c.id, code: 'V6', title: 'Sắp đến hạn thanh toán nhà cung cấp vé', val: 'đợt ' + p.n + ' ' + vnd(p.due - p.paid) + ' hạn ' + fmtD(p.date), target: 'đủ tiền khả dụng', gap: avail < p.due - p.paid ? 'thiếu ' + vnd(p.due - p.paid - avail) : 'đủ', advice: 'Chuẩn bị nguồn thanh toán, cân nhắc nhận vé theo tiến độ bán.', lv: avail < p.due - p.paid ? 4 : 2 }); }
  return out;
}
function rkTickets() {
  const st0 = N.ticketStock(db);
  const rows = st0.map(l => { const rev = db.bookings.filter(N.isActive).reduce((t, b) => t + b.items.filter(i => i.kind === 'ticket' && i.lot === l.id).reduce((x, i) => x + i.amount, 0), 0), sold60 = db.bookings.filter(b => N.isActive(b) && (b.createdAt || '') >= addDays(T, -60)).reduce((t, b) => t + b.items.filter(i => i.kind === 'ticket' && i.lot === l.id).reduce((x, i) => x + i.qty, 0), 0), days = Math.max(0, N.diff(T, l.expiry)); return { l, rev, cost: l.sold * l.cost, profit: rev - l.sold * l.cost, inv: l.avail * l.cost, speed: Math.round(sold60 / 2), unsold: Math.max(0, Math.round(l.avail - sold60 / 60 * days)), days }; });
  const cs = db.ticketContracts.map(c => { const paid = c.parts.reduce((t, p) => t + p.paid, 0), rec = c.parts.reduce((t, p) => t + p.received, 0), lots = rows.filter(r => r.l.contract === c.id), sold = lots.reduce((t, r) => t + r.l.sold, 0), rev = lots.reduce((t, r) => t + r.rev, 0); return { c, total: c.qty * c.price, paid, rec, sold, left: rec - sold, inv: lots.reduce((t, r) => t + r.inv, 0), rev, cost: lots.reduce((t, r) => t + r.cost, 0), unrec: Math.max(0, paid - rev) }; });
  rx('Vé du thuyền', [['Lô', 'Hợp đồng', 'Đã nhận', 'Đã bán', 'Còn tồn', 'Giá trị tồn', 'Hạn', 'Bán/tháng', 'Dự báo không bán hết', 'Doanh thu', 'Giá vốn', 'Lợi nhuận'], ...rows.map(r => [r.l.id, r.l.contract, r.l.received, r.l.sold, r.l.avail, r.inv, r.l.expiry, r.speed, r.unsold, r.rev, r.cost, r.profit])]);
  const al = ticketAlerts();
  return `${sec('Theo hợp đồng mua vé', '', table([{ h: 'Hợp đồng' }, { h: 'Tổng giá trị đầu tư', n: 1 }, { h: 'Đã thanh toán', n: 1 }, { h: 'Đã nhận', n: 1 }, { h: 'Đã bán', n: 1 }, { h: 'Còn tồn', n: 1 }, { h: 'Giá trị tồn', n: 1 }, { h: 'Doanh thu', n: 1 }, { h: 'Giá vốn', n: 1 }, { h: 'Lợi nhuận', n: 1 }, { h: 'Vốn chưa thu hồi', n: 1 }], cs.map(x => [esc(x.c.id) + '<br><span class="mute" style="font-size:12px">' + esc(x.c.supplier) + '</span>', money(x.total), money(x.paid), x.rec, x.sold, x.left, money(x.inv), money(x.rev), money(x.cost), `<b class="${x.rev - x.cost < 0 ? 'neg' : ''}">${money(x.rev - x.cost)}</b>`, money(x.unrec)])))}
  ${sec('Theo lô voucher', '', table([{ h: 'Lô' }, { h: 'Đã nhận', n: 1 }, { h: 'Đã bán', n: 1 }, { h: 'Còn tồn', n: 1 }, { h: 'Giá trị tồn', n: 1 }, { h: 'Hạn sử dụng' }, { h: 'Tốc độ bán / tháng', n: 1 }, { h: 'Dự báo không bán hết', n: 1 }, { h: 'Doanh thu', n: 1 }, { h: 'Lợi nhuận', n: 1 }], rows.map(r => [esc(r.l.id), r.l.received, r.l.sold, r.l.avail, money(r.inv), fmtD(r.l.expiry) + (r.days <= 30 && r.l.avail ? ' <span class="b bad">còn ' + r.days + ' ngày</span>' : ''), r.speed, r.unsold ? `<span class="neg">${r.unsold}</span>` : 0, money(r.rev), money(r.profit)])))}
  ${sec('Cảnh báo vé', 'Hiện chưa có hợp đồng ôm phòng khách sạn trong dữ liệu; khi có sẽ áp dụng cảnh báo phòng không bán được và chi phí cam kết.', table([{ h: 'Đối tượng' }, { h: 'Mức' }, { h: 'Cảnh báo' }, { h: 'Số liệu' }, { h: 'Chênh lệch' }, { h: 'Đề xuất' }], al.map(a => [esc(a.obj), lvBadge(a.lv), esc(a.title), esc(a.val), esc(a.gap), esc(a.advice)]), { empty: 'Không có cảnh báo.' }))}`;
}
function managedAlerts(m) {
  const us = db.units.filter(u => u.mode !== 'Công ty thuê'), rows = us.map(u => um(u.id, m)), rev = rows.reduce((t, x) => t + x.rev, 0), labor = rows.reduce((t, x) => t + x.cost.labor + x.cost.outsource, 0), prof = rows.reduce((t, x) => t + x.profit, 0), out = [];
  if (us.length && rev < labor) out.push({ obj: 'Mảng nhận vận hành', code: 'C1', title: 'Phí quản lý và dịch vụ không đủ bù chi phí nhân sự', val: 'thu ' + vnd(rev) + ', nhân sự + thuê ngoài ' + vnd(labor), target: 'thu ≥ chi phí nhân sự', gap: vnd(labor - rev), advice: 'Xem lại mức phí quản lý, giá dịch vụ thu chủ nhà, năng suất nhân sự.' });
  for (const x of rows) if (x.rev && x.profit < 0) out.push({ obj: x.u.id, code: 'C2', title: 'Căn nhận vận hành công ty bị lỗ', val: 'thu ' + vnd(x.rev) + ', lỗ ' + vnd(x.profit), target: 'đóng góp dương', gap: vnd(-x.profit), advice: 'Kiểm tra giá dịch vụ, chi phí giặt là, vật tư thu chủ nhà.' });
  return out;
}
function rkManaged() {
  const m = st.month, us = db.units.filter(u => u.mode !== 'Công ty thuê'), rows = us.map(u => ({ u, x: um(u.id, m) }));
  rx('Nhận vận hành ' + m, [['Căn', 'Phí quản lý', 'Dịch vụ', 'Giặt là thu', 'Vật tư thu', 'Thu khác', 'Lương phân bổ', 'Thuê ngoài', 'Giá vốn giặt', 'Giá vốn vật tư', 'Chi phí khác', 'LN công ty', 'Chủ nhà được hưởng'], ...rows.map(({ u, x }) => [u.id, x.r.fee, x.r.ownerSvc, x.r.lauOwner, x.r.supOwner, x.r.otherCo, x.r.labor, x.r.outsource, x.r.lauCost, x.r.supCost, x.r.staffComm + x.r.intCost + x.r.toolCo + x.r.opexDirect, x.profit, Math.round(x.r.ownerShare)])]);
  const S = k => rows.reduce((t, r) => t + (k(r) || 0), 0);
  return `<div class="kpis">${kpi('Doanh thu công ty từ nhận vận hành', tr(S(r => r.x.rev)), us.length + ' căn', true)}${kpi('Chi phí công ty', tr(S(r => r.x.total)), '')}${kpi('Lợi nhuận công ty', tr(S(r => r.x.profit)), '')}${kpi('Chủ nhà được hưởng', tr(S(r => r.x.r.ownerShare)), 'không phải tiền công ty')}</div>
  ${table([{ h: 'Căn' }, { h: 'Phí quản lý', n: 1 }, { h: 'Dọn phòng, check-in/out thu chủ', n: 1 }, { h: 'Giặt là thu', n: 1 }, { h: 'Vật tư thu', n: 1 }, { h: 'Thu khác', n: 1 }, { h: 'Lương phân bổ', n: 1 }, { h: 'Thuê ngoài', n: 1 }, { h: 'Giá vốn giặt, vật tư', n: 1 }, { h: 'Chi phí khác', n: 1 }, { h: 'LN công ty', n: 1 }, { h: 'Chủ nhà hưởng', n: 1 }],
    rows.map(({ u, x }) => Object.assign([esc(u.id), money(x.r.fee), money(x.r.ownerSvc), money(x.r.lauOwner), money(x.r.supOwner), money(x.r.otherCo), money(x.r.labor), money(x.r.outsource), money(x.r.lauCost + x.r.supCost), money(x.r.staffComm + x.r.intCost + x.r.toolCo + x.r.opexDirect), `<b class="${x.profit < 0 ? 'neg' : 'pos'}">${money(x.profit)}</b>`, money(Math.round(x.r.ownerShare))], { _click: 'rk-unit', _id: u.id })))}
  ${sec('Cảnh báo', '', table([{ h: 'Đối tượng' }, { h: 'Cảnh báo' }, { h: 'Số liệu' }, { h: 'Chênh lệch' }, { h: 'Đề xuất' }], managedAlerts(m).map(a => [esc(a.obj), esc(a.title), esc(a.val), esc(a.gap), esc(a.advice)]), { empty: 'Không có cảnh báo.' }))}`;
}
function restricted() { // tiền không được tự do sử dụng
  const C = db.cashSettings || {}, futDep = db.bookings.filter(b => N.isActive(b) && b.items.map(N.itemStart).sort()[0] > T).reduce((t, b) => t + N.bkPaid(b), 0), asset = db.bookings.reduce((t, b) => t + Math.max(0, N.assetHeld(b)), 0), reserved = db.bookings.filter(b => !N.isActive(b) && N.roomBalance(b) > 0).reduce((t, b) => t + N.roomBalance(b), 0);
  const ownerDue = db.ownerContracts.reduce((t, oc) => { const m = ym(T), pm = prevM(m); return t + [pm, m].reduce((x, mm) => { const r = pl(oc.unit, mm), paid = db.ledger.filter(l => l.ref === 'owner:' + oc.unit + ':' + mm).reduce((a, l) => a + l.amount, 0); return x + Math.max(0, Math.round(r.ownerShare) - paid); }, 0); }, 0);
  const term = (C.deposits || []).reduce((t, d) => t + (+d.amount || 0), 0) + Math.max(0, balances()[DEP_ACC] || 0);
  return { futDep, asset, reserved, ownerDue, term, total: futDep + asset + reserved + ownerDue };
}
function cashFlowItems(days) {
  const end = addDays(T, days), out = [], add = (k, d, v) => { if (v > 0 && d <= end) out.push({ k, d, v }); }, inn = [];
  for (const c of db.contracts) { const n = nextPay(c); if (n) add('Tiền thuê sắp đến hạn · ' + c.unit, n.date < T ? T : n.date, n.amount); }
  for (const c of db.ticketContracts) for (const p of c.parts) add('Thanh toán vé · ' + c.id + ' đợt ' + p.n, p.date < T ? T : p.date, p.due - p.paid);
  for (const p of payables()) if (/Lương|Bảo hiểm|Nhà cung cấp|Đội thuê ngoài|Hoàn tiền|Cọc tài sản/.test(p.kind) && p.left > 0) add(p.kind + ' · ' + p.party, T, p.left);
  for (const d of (db.dividends || []).filter(x => x.status === 'Đã duyệt')) add('Chia lợi nhuận đã duyệt · ' + d.period, d.payDate || T, (+d.amount || 0) - divPaid(d));
  for (const r of receivables()) if (r.first <= end) inn.push({ k: 'Thu khách · ' + r.b.id, d: r.first < T ? T : r.first, v: r.left });
  for (const d of (db.cashSettings || {}).deposits || []) if (d.maturity && d.maturity <= end && d.maturity >= T) inn.push({ k: 'Tiền gửi đáo hạn · ' + (d.bank || ''), d: d.maturity, v: +d.amount || 0 });
  return { out, inn };
}
function cashAlerts() { const cash = cashNow(), R = restricted(), avail = cashSum(cash) - R.total, out = []; for (const d of [7, 30, 60, 90]) { const f = cashFlowItems(d), net = avail + f.inn.reduce((t, x) => t + x.v, 0) - f.out.reduce((t, x) => t + x.v, 0); if (net < 0) { out.push({ code: 'DT' + d, title: 'Thiếu hụt dòng tiền trong ' + d + ' ngày', val: 'khả dụng ' + vnd(avail) + ', phải chi ' + vnd(f.out.reduce((t, x) => t + x.v, 0)), target: 'số dư dự kiến ≥ 0', gap: vnd(-net), advice: 'Xem xét điều chỉnh kế hoạch đầu tư, thu hồi công nợ và chuẩn bị nguồn thanh toán.', lv: d <= 30 ? 4 : 3 }); break; } } return out; }
function rkCash() {
  const cash = cashNow(), R = restricted(), total = cashSum(cash), avail = total - R.total, C = db.cashSettings || {};
  const hz = [7, 30, 60, 90].map(d => { const f = cashFlowItems(d), i = f.inn.reduce((t, x) => t + x.v, 0), o = f.out.reduce((t, x) => t + x.v, 0); return { d, i, o, net: avail + i - o, f }; });
  rx('Dự báo dòng tiền', [['Khoảng', 'Khả dụng đầu kỳ', 'Dự thu', 'Phải chi', 'Số dư dự kiến'], ...hz.map(h => [h.d + ' ngày', avail, h.i, h.o, h.net])]);
  return `<div class="kpis">${kpi('Tiền mặt + ngân hàng', tr(total), 'tiền mặt ' + tr(cash['Quỹ tiền mặt']) + ' · NH ' + tr(cash['Ngân hàng']), true)}${kpi('Tiền gửi có kỳ hạn', tr(R.term), 'không tính là tiền khả dụng')}${kpi('Tiền bị hạn chế', tr(R.total), 'cọc khách, thu hộ chủ nhà')}${kpi('Tiền khả dụng', `<span class="${avail < 0 ? 'neg' : ''}">${tr(avail)}</span>`, '')}</div>
  ${table([{ h: 'Khoản không được tự do sử dụng' }, { h: 'Số tiền', n: 1 }], [['Tiền cọc giữ phòng của booking chưa sử dụng', money(R.futDep)], ['Tiền cọc đảm bảo tài sản đang giữ', money(R.asset)], ['Tiền khách hủy đang giữ (phải hoàn / bảo lưu)', money(R.reserved)], ['Tiền thu hộ chủ nhà chưa thanh toán (2 kỳ gần nhất)', money(R.ownerDue)]], { stack: false })}
  ${sec('Dự báo dòng tiền', 'Dự thu: công nợ khách theo ngày đến, tiền gửi đáo hạn. Phải chi: tiền thuê, vé, lương, bảo hiểm, nhà cung cấp, hoàn cọc, lợi nhuận đã duyệt chia.', svgBars(hz.map(h => h.d + ' ngày'), [{ n: 'Dự thu', v: hz.map(h => h.i), c: 'var(--ok)' }, { n: 'Phải chi', v: hz.map(h => h.o), c: 'var(--coral)' }, { n: 'Số dư dự kiến', v: hz.map(h => h.net), c: 'var(--sea)' }]) + table([{ h: 'Khoảng' }, { h: 'Khả dụng hiện tại', n: 1 }, { h: 'Dự thu', n: 1 }, { h: 'Phải chi', n: 1 }, { h: 'Số dư dự kiến', n: 1 }], hz.map(h => [h.d + ' ngày', money(avail), money(h.i), money(h.o), `<b class="${h.net < 0 ? 'neg' : 'pos'}">${money(h.net)}</b>${h.net < 0 ? ' <span class="b bad">Thiếu hụt</span>' : ''}`]), { stack: false }))}
  ${sec('Các khoản phải chi trong 30 ngày', '', table([{ h: 'Ngày' }, { h: 'Khoản' }, { h: 'Số tiền', n: 1 }], hz[1].f.out.sort((a, b) => a.d.localeCompare(b.d)).map(x => [fmtD(x.d), esc(x.k), money(x.v)]), { empty: 'Không có.' }))}
  ${sec('Tiền gửi có kỳ hạn', '', table([{ h: 'Ngân hàng' }, { h: 'Số tiền', n: 1 }, { h: 'Đáo hạn' }], (C.deposits || []).map(d => [esc(d.bank || ''), money(d.amount), fmtD(d.maturity || '')]), { empty: 'Chưa khai báo.' }), PAYR() ? '<button class="btn ghost" data-act="cash-set">Khai báo tiền gửi</button>' : '')}`;
}
const divPaid = d => db.ledger.filter(l => l.ref === 'div:' + d.id || String(l.ref || '').startsWith('div:' + d.id + ':')).reduce((t, l) => t + l.amount, 0);
function rkCompany() {
  const m = st.month, y = m.slice(0, 4), ms = monthRange(y + '-01', m), C = db.cashSettings || {}, tax = C.taxRate != null ? +C.taxRate : 20;
  const ds = ym([...db.contracts.map(c => c.start), ...db.ledger.map(l => l.date), ...db.bookings.map(b => b.createdAt || T), T].sort()[0]), pbt = monthRange(ds > y + '-01' ? ds : y + '-01', m).reduce((t, x) => t + summary(x).profit, 0), allPbt = monthRange(ds, m).reduce((t, x) => t + summary(x).profit, 0), pat = Math.round(allPbt * (1 - tax / 100));
  const capIn = N.capContrib(db) + db.ledger.filter(l => l.cat === 'Vốn góp' && l.type === 'thu' && !String(l.ref || '').startsWith('cap:')).reduce((t, l) => t + l.amount, 0), invested = db.units.reduce((t, u) => t + capital(u.id).cap, 0) + db.ticketContracts.reduce((t, c) => t + c.parts.reduce((x, p) => x + p.paid, 0), 0), recovered = db.units.reduce((t, u) => t + capital(u.id).rec, 0);
  const divs = db.dividends || [], approved = divs.reduce((t, d) => t + (+d.amount || 0), 0), paidD = divs.reduce((t, d) => t + divPaid(d), 0), undist = pat - approved;
  const cash = cashNow(), avail = cashSum(cash) - restricted().total;
  rx('Toàn công ty ' + y, [['Chỉ tiêu', 'Giá trị'], ['Lợi nhuận trước thuế ' + y, pbt], ['Lợi nhuận trước thuế lũy kế', allPbt], ['Lợi nhuận sau thuế lũy kế (thuế ' + tax + '%)', pat], ['Vốn thực góp', capIn], ['Vốn đã đầu tư', invested], ['Vốn thu hồi', recovered], ['Lợi nhuận đã duyệt chia', approved], ['Đã thanh toán', paidD], ['Còn phải trả thành viên', approved - paidD], ['Lợi nhuận chưa phân phối', undist]]);
  return `<div class="kpis">${kpi('Lợi nhuận trước thuế ' + y, tr(pbt), 'lũy kế ' + tr(allPbt), true)}${kpi('Lợi nhuận sau thuế lũy kế', tr(pat), 'thuế TNDN ' + tax + '% (cài đặt được)')}${kpi('Lợi nhuận chưa phân phối', tr(undist), '')}${kpi('Vốn thực góp / đã đầu tư', tr(capIn) + ' / ' + tr(invested), 'thu hồi ' + tr(recovered))}</div>
  ${sec('Vốn góp và phân chia lợi nhuận', 'Vốn góp lấy từ sổ góp vốn từng thành viên (và phiếu "Vốn góp" cũ). Chia lợi nhuận không phải chi phí kinh doanh.', table([{ h: 'Kỳ' }, { h: 'Số tiền duyệt chia', n: 1 }, { h: 'Đã thanh toán', n: 1 }, { h: 'Còn phải trả', n: 1 }, { h: 'Ngày duyệt' }, { h: 'Trạng thái' }, { h: '' }], divs.map(d => [esc(d.period), money(d.amount), money(divPaid(d)), money((+d.amount || 0) - divPaid(d)), fmtD((d.approvedAt || '').slice(0, 10)), esc(d.status), PAYR() && (+d.amount || 0) - divPaid(d) > 0 ? `<button class="btn sm" data-act="div-pay" data-id="${esc(d.id)}">Ghi chi trả</button>` : '']), { empty: 'Chưa có đợt chia lợi nhuận.' }), '<button class="btn ghost" data-act="go-vg">Quản lý vốn góp, kỳ chia lợi nhuận →</button>')}
  <p class="mute" style="font-size:12px">Điều kiện chia (cài đặt ở "Ngưỡng & dữ liệu"): giữ lại tiền khả dụng tối thiểu ${vnd(+C.minCash || 0)}; chỉ chia khi lợi nhuận chưa phân phối dương. Tiền khả dụng hiện tại ${vnd(avail)}.</p>
  ${companyClassic()}`;
}
function rkHistory() {
  const recs = (db.riskAlerts || []).slice().reverse(), byM = {}; for (const r of recs) { const k = (r.date || '').slice(0, 7); byM[k] = byM[k] || { n: 0, closed: 0, better: 0 }; byM[k].n++; if (r.status === 'Đã đóng cảnh báo') byM[k].closed++; if (r.status === 'Đã cải thiện') byM[k].better++; }
  rx('Lịch sử cảnh báo', [['Mã', 'Ngày', 'Đối tượng', 'Mức', 'Nguyên nhân', 'Số liệu', 'Người chịu trách nhiệm', 'Phương án', 'Hạn', 'Kết quả', 'Người duyệt', 'Trạng thái'], ...recs.map(r => [r.id, r.date, r.target, LV[r.level][1], r.cause, r.data, r.owner, r.plan, r.due, r.result, r.approver, r.status])]);
  return `${sec('Hiệu quả xử lý theo tháng', '', table([{ h: 'Tháng' }, { h: 'Phát sinh', n: 1 }, { h: 'Đã cải thiện', n: 1 }, { h: 'Đã đóng', n: 1 }], Object.entries(byM).sort().reverse().map(([k, v]) => [fmtM(k), v.n, v.better, v.closed]), { empty: 'Chưa có.', stack: false }))}
  ${table([{ h: 'Mã' }, { h: 'Ngày' }, { h: 'Đối tượng' }, { h: 'Mức' }, { h: 'Nguyên nhân' }, { h: 'Người chịu trách nhiệm' }, { h: 'Hạn xử lý' }, { h: 'Trạng thái' }], recs.map(r => Object.assign([esc(r.id), fmtD(r.date), esc(r.target), lvBadge(r.level), esc(r.cause), esc(r.owner || ''), fmtD(r.due || '') + (r.due && r.due < T && !/đóng|cải thiện/i.test(r.status) ? ' <span class="b bad">quá hạn</span>' : ''), `<span class="b ${/đóng|cải thiện/i.test(r.status) ? 'ok' : r.status === 'Chưa cải thiện' ? 'bad' : 'warn'}">${esc(r.status)}</span>`], { _click: 'ra-open', _id: r.id })), { empty: 'Chưa có phiếu xử lý cảnh báo. Vào tab "Cảnh báo" để giao xử lý.' })}`;
}
const RA_ST = ['Mới phát sinh', 'Đang phân tích', 'Đã giao xử lý', 'Đang xử lý', 'Đã cải thiện', 'Chưa cải thiện', 'Đã đóng cảnh báo'];
function alertForm(key) {
  const [obj, code, m] = key.split('|'), u = U(obj), lv = u.id ? riskLevel(obj, m) : null, c = lv ? lv.cs.find(x => x.code === code) : ticketAlerts().concat(cashAlerts(), managedAlerts(m)).find(x => x.code === code && (x.obj || 'Toàn công ty') === obj) || { title: code, val: '', advice: '' };
  modal('Giao xử lý cảnh báo', `<div class="kv"><span>Đối tượng / kỳ</span><b>${esc(obj)} · ${fmtM(m)}</b><span>Nguyên nhân</span><span>${esc(code)} · ${esc(c.title)}</span><span>Số liệu</span><span>${esc(c.val)} (mục tiêu ${esc(c.target || '')}, chênh ${esc(String(c.gap || ''))})</span></div><div class="fg">${field('owner', 'Người chịu trách nhiệm', 'select', '', { options: db.staff.map(s => opt(s.name, s.name)).join('') + opt(who() || 'Giám đốc', who() || 'Giám đốc') })}${field('due', 'Thời hạn xử lý', 'date', addDays(T, 14))}${field('plan', 'Phương án xử lý', 'textarea', c.advice || '')}</div>`, f => {
    const r = { id: nextId('CB-', db.riskAlerts || [], 5), key, date: T, target: obj, code, level: lv ? lv.lv : (c.lv || 3), cause: code + ' · ' + c.title, data: c.val + (c.gap ? ' · chênh ' + c.gap : ''), owner: f.owner, plan: f.plan.trim(), due: f.due, result: '', approver: '', status: 'Đã giao xử lý', history: [{ at: new Date().toISOString(), user: who(), action: 'Lập phiếu, giao ' + f.owner }] };
    db.riskAlerts = (db.riskAlerts || []).concat([r]); log('Giao xử lý cảnh báo', r.id + ' · ' + obj + ' · ' + code); commit('Đã lập ' + r.id);
  }, 'Giao xử lý');
}
function alertOpen(id) {
  const r = db.riskAlerts.find(x => x.id === id);
  modal('Cảnh báo ' + r.id, `<div class="kv"><span>Đối tượng</span><b>${esc(r.target)}</b><span>Mức</span><span>${lvBadge(r.level)}</span><span>Nguyên nhân</span><span>${esc(r.cause)}</span><span>Số liệu</span><span>${esc(r.data)}</span><span>Người chịu trách nhiệm / hạn</span><span>${esc(r.owner)} / ${fmtD(r.due || '')}</span><span>Người phê duyệt</span><span>${esc(r.approver || '—')}</span></div>
    <div class="fg">${field('status', 'Trạng thái', 'select', '', { options: RA_ST.map(x => opt(x, x, r.status)).join('') })}${field('plan', 'Phương án xử lý', 'textarea', r.plan || '')}${field('result', 'Kết quả thực hiện', 'textarea', r.result || '')}</div>
    <p class="mute" style="font-size:12px">${(r.history || []).map(h => new Date(h.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) + ' ' + esc(h.user || '') + ': ' + esc(h.action)).join('<br>')}</p>`, f => {
    if (f.status === 'Đã đóng cảnh báo' && st.role !== 'gd') return 'Chỉ giám đốc đóng cảnh báo.'; if (['Đã cải thiện', 'Chưa cải thiện', 'Đã đóng cảnh báo'].includes(f.status) && !f.result.trim()) return 'Nhập kết quả thực hiện.';
    const ch = []; if (f.status !== r.status) ch.push(r.status + ' → ' + f.status); if (f.plan !== r.plan) ch.push('sửa phương án'); if (f.result !== r.result) ch.push('cập nhật kết quả');
    Object.assign(r, { status: f.status, plan: f.plan, result: f.result }); if (f.status === 'Đã đóng cảnh báo') r.approver = who(); r.history = (r.history || []).concat([{ at: new Date().toISOString(), user: who(), action: ch.join(', ') || 'xem' }]); log('Xử lý cảnh báo', r.id + ' · ' + ch.join(', ')); commit('Đã lưu ' + r.id);
  });
}
function rkSettings() {
  const R = riskSet(), gd = st.role === 'gd', m = st.month, units = db.units.map(u => { const miss = []; for (const k of monthsBack(m, 3)) { const x = um(u.id, k); if (x.utilMissing) miss.push('Điện nước ' + fmtM(k)); if (x.utilEst) miss.push('Điện nước tạm tính ' + fmtM(k)); } return { u, miss }; });
  const dq = [...monthsBack(m, 3).filter(payrollMissing).map(k => 'Bảng lương ' + fmtM(k) + ' chưa lập (đang dùng chi phí tạm tính)'), ...units.flatMap(x => x.miss.map(t => x.u.id + ': ' + t)), ...(db.jobs.some(j => j.source === 'none' && j.date < T && N.DONE.includes(j.status)) ? ['Có việc hoàn thành chưa giao người: chi phí thuê ngoài / nhân sự chưa đủ'] : []), ...(!db.issues.some(r => ym(r.date) === m) && db.bookings.some(b => N.isActive(b) && b.items.some(i => ym(i.from || i.date || '') === m)) ? ['Chưa có phiếu cấp vật tư tháng ' + fmtM(m)] : [])];
  return `${sec('Chất lượng dữ liệu báo cáo', 'Số liệu chưa nhập hiển thị "Chưa cập nhật", không coi là 0. Báo cáo còn thiếu dữ liệu là báo cáo tạm tính, chưa kết luận lợi nhuận chính thức.', table([{ h: 'Thiếu / tạm tính' }], dq.map(t => [esc(t)]), { empty: 'Dữ liệu đầy đủ cho 3 tháng gần nhất.', stack: false }), PAYR() ? '<button class="btn ghost" data-act="util-est">Lập điện nước tạm tính</button>' : '')}
  ${sec('Ngưỡng cảnh báo', 'Giá trị minh họa, giám đốc thay đổi được. Mùa cao điểm / thấp điểm có ngưỡng riêng (theo lịch cao điểm của bảng giá); có thể đặt ngưỡng riêng theo căn, loại căn, tòa nhà.', table([{ h: 'Ngưỡng' }, { h: 'Chung', n: 1 }, { h: 'Cao điểm', n: 1 }, { h: 'Thấp điểm', n: 1 }], Object.keys(RISK_LBL).map(k => [esc(RISK_LBL[k]), R.base[k], R.peak[k] ?? '—', R.low[k] ?? '—']), { stack: false }), gd ? '<button class="btn ghost" data-act="risk-set">Sửa ngưỡng</button>' : '')}
  ${sec('Ngưỡng riêng & trọng số', '', table([{ h: 'Áp dụng cho' }, { h: 'Ngưỡng riêng' }], Object.entries(R.overrides).map(([k, v]) => [esc(k), esc(Object.entries(v).map(([a, b]) => (RISK_LBL[a] || a) + ' = ' + b).join('; '))]), { empty: 'Chưa có ngưỡng riêng.', stack: false }) + '<p class="mute" style="font-size:12px">Trọng số: ' + Object.entries(R.weights).map(([k, v]) => k + '=' + v).join(' · ') + '. Điểm 0 = xanh; 1–2 = vàng; 3–5 = cam; từ 6, hoặc biên dưới −20%, hoặc vừa sắp hết hạn vừa không kịp hoàn vốn = đỏ.</p>', gd ? '<button class="btn ghost" data-act="risk-ovr">Thêm ngưỡng riêng / trọng số</button>' : '')}
  ${sec('Thông tin bổ sung cho phân tích', 'Chi phí setup ban đầu nhập ở form căn hộ. Chi phí marketing, chi phí chung ghi ở Thu chi với hạng mục Marketing / Chi phí chung (ghi mã căn ở ô liên kết để tính thẳng vào căn).', '')}`;
}
function companyClassic() { return sec('Báo cáo lãi lỗ chi tiết ' + fmtM(st.month), '', baoCaoClassic()); }

// ================= KHO VẬT TƯ – CÔNG CỤ DỤNG CỤ – TÀI SẢN & PHÂN BỔ CHI PHÍ =================
const IG = N.IGROUPS;
const canKho = () => ['gd', 'kt', 'vh'].includes(st.role);
const itemsIn = g => db.items.map(i => N.itemNorm(i)).filter(i => i.active !== false && (!g || g.some(x => i.groups.includes(x))));
const grpTxt = i => (i.groups || []).map(g => `<span class="b mute" title="${esc(IG[g])}">${g}</span>`).join(' ');
const issueKindTxt = r => r.kind || 'Khách lưu trú';
function khStock() {
  const S = N.stockAt(db), g = st.filter.khg || '', list = db.items.map(i => N.itemNorm(i)).filter(i => !g || i.groups.includes(g)), cost = seeCost() || st.role === 'vh';
  const val = list.reduce((t, i) => t + (S[i.id] ? S[i.id].value : 0), 0);
  return `<div class="bar"><label class="f"><span>Nhóm quản lý</span><select id="khg">${opt('', 'Tất cả', g)}${Object.entries(IG).map(([k, v]) => opt(k, k + '. ' + v, g)).join('')}</select></label><span class="sp"></span>${canKho() ? '<button class="btn ghost" data-act="it-new">+ Mã hàng</button><button class="btn ghost" data-act="stock-in">Nhập kho</button><button class="btn" data-act="issue">Cấp phát cho căn</button>' : ''}</div>
  <div class="kpis">${kpi('Số mã hàng', list.length, '', true)}${cost ? kpi('Giá trị tồn kho', tr(val), 'bình quân gia quyền') : ''}${kpi('Dưới định mức', list.filter(i => S[i.id] && S[i.id].qty < (+i.min || 0)).length, 'cần đặt hàng')}${kpi('CCDC đang dùng', (db.tools || []).filter(t => t.status === 'Đang dùng').length, 'theo dõi phân bổ')}</div>
  <p class="mute" style="font-size:12px">Nhóm: ${Object.entries(IG).map(([k, v]) => k + ' = ' + v).join(' · ')}. Một mã có thể thuộc nhiều nhóm (VD nước uống: A, B, E). Hàng nhập chưa dùng là tồn kho, chỉ thành chi phí khi xuất dùng hoặc phân bổ.</p>
  ${table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Nhóm' }, { h: 'Đơn vị nhập → xuất' }, { h: 'Tồn', n: 1 }, { h: 'Định mức', n: 1 }, ...(cost ? [{ h: 'Giá vốn BQ', n: 1 }, { h: 'Giá trị tồn', n: 1 }] : []), { h: 'Giá chủ nhà', n: 1 }, { h: 'Ghi nhận chi phí' }, { h: '' }],
    list.map(i => { const s0 = S[i.id] || { qty: 0, value: 0, avg: i.cost }; return Object.assign([esc(i.id), (i.image ? `<img src="${i.image}" alt="" style="width:28px;height:28px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-right:6px">` : '') + esc(i.name), grpTxt(i), '1 ' + esc(i.inUnit) + ' = ' + i.ratio + ' ' + esc(i.unit), `<b>${s0.qty}</b>`, i.min || 0, ...(cost ? [money(Math.round(s0.avg || 0)), money(s0.value)] : []), money(i.ownerPrice || 0), esc(i.costMethod) + (i.allocMonths ? ' · ' + i.allocMonths + ' tháng' : ''), i.active === false ? '<span class="b mute">Ngừng</span>' : s0.qty < (+i.min || 0) ? '<span class="b warn">Dưới định mức</span>' : '<span class="b ok">Đủ</span>'], canKho() ? { _click: 'it-edit', _id: i.id } : {}); }),
    { foot: cost ? ['', list.length + ' mã', '', '', '', '', '', money(val), '', '', ''] : null })}`;
}
function itemForm(id) {
  const i = id ? N.itemNorm(db.items.find(x => x.id === id)) : { id: nextId('VT-', db.items.filter(x => /^VT-/.test(x.id)), 3), name: '', groups: [], unit: 'cái', inUnit: 'thùng', ratio: 1, cost: 0, ownerPrice: 0, min: 0, costMethod: 'Ghi chi phí khi xuất kho', allocMonths: 0, lostPrice: 0, damagePrice: 0, active: true };
  modal(id ? 'Sửa mã hàng ' + id : 'Mã hàng hóa, tài sản mới', `<div class="fg">${field('name', 'Tên vật tư, hàng hóa', 'text', i.name, { req: 1, full: 1 })}
    <div class="full"><b style="font-size:13px">Nhóm quản lý (chọn ít nhất một; một mã có thể nhiều mục đích)</b>${Object.entries(IG).map(([k, v]) => field('g_' + k, k + '. ' + v, 'checkbox', i.groups.includes(k), { full: 1 })).join('')}</div>
    ${field('inUnit', 'Đơn vị nhập kho', 'text', i.inUnit)}${field('unit', 'Đơn vị xuất kho, cấp phát', 'text', i.unit)}${field('ratio', 'Tỷ lệ quy đổi (1 đơn vị nhập = ? đơn vị xuất)', 'number', i.ratio, { min: 1 })}${field('min', 'Định mức tồn tối thiểu (đơn vị xuất)', 'number', i.min || 0, { min: 0 })}
    ${field('cost', 'Giá nhập tham khảo / đơn vị xuất', 'number', i.cost || 0, { min: 0, step: 100 })}${field('ownerPrice', 'Giá cung ứng chủ nhà / đơn vị xuất', 'number', i.ownerPrice || 0, { min: 0, step: 100 })}
    ${field('costMethod', 'Phương pháp ghi nhận chi phí', 'select', '', { options: N.COST_METHODS.map(x => opt(x, x, i.costMethod)).join('') })}${field('allocMonths', 'Thời gian phân bổ mặc định (tháng, 0 = không)', 'number', i.allocMonths || 0, { min: 0 })}
    ${field('lostPrice', 'Giá đền bù khi mất', 'number', i.lostPrice || 0, { min: 0, step: 1000 })}${field('damagePrice', 'Giá đền bù khi hỏng', 'number', i.damagePrice || 0, { min: 0, step: 1000 })}
    ${field('asset', 'Liên kết danh mục tài sản căn hộ (để cấp vào căn tự cập nhật số lượng)', 'select', '', { options: opt('', '— Không —', i.asset || '') + N.assetsOf(db).map(a => opt(a.id, a.id + ' · ' + a.name, i.asset)).join(''), full: 1 })}
    ${field('active', 'Đang sử dụng', 'checkbox', i.active !== false)}${photoInput('Hình ảnh (1 ảnh)')}</div>${i.image ? '<p class="mute" style="font-size:12px">Đang có ảnh; chọn ảnh mới để thay.</p>' : ''}`, f => {
    const groups = Object.keys(IG).filter(k => f['g_' + k] === true || f['g_' + k] === 'on'); if (!f.name.trim()) return 'Nhập tên.'; if (!groups.length) return 'Bắt buộc chọn nhóm quản lý.';
    const ratio = Math.max(1, num(f.ratio)); const n = { ...(id ? db.items.find(x => x.id === id) : {}), id: i.id, name: f.name.trim(), groups, inUnit: f.inUnit.trim() || f.unit.trim(), unit: f.unit.trim() || 'cái', ratio, pack: (f.inUnit.trim() || f.unit.trim()) + ' ' + ratio + ' ' + (f.unit.trim() || 'cái'), min: num(f.min), cost: num(f.cost), ownerPrice: num(f.ownerPrice), costMethod: f.costMethod, allocMonths: num(f.allocMonths), lostPrice: num(f.lostPrice), damagePrice: num(f.damagePrice), asset: f.asset || undefined, active: !!f.active };
    if (photoBuf[0]) n.image = photoBuf[0];
    const k = db.items.findIndex(x => x.id === n.id); if (k >= 0) db.items[k] = n; else db.items.push(n); log(id ? 'Sửa mã hàng' : 'Thêm mã hàng', n.id + ' · ' + n.name + ' · nhóm ' + groups.join(',')); commit('Đã lưu ' + n.id);
  });
}
const rcPaid = r => db.ledger.filter(l => l.ref === r.id).reduce((t, l) => t + l.amount, 0);
function khIn() {
  const m = st.month, list = db.stockIn.filter(r => ym(r.date) === m || r.status === 'Chờ duyệt' || receiptTotal2(r) - rcPaid(r) > 0).sort((a, b) => b.date.localeCompare(a.date));
  const tot = list.filter(r => ym(r.date) === m && N.receiptOk(r)).reduce((t, r) => t + receiptTotal2(r), 0), owe = db.stockIn.filter(N.receiptOk).reduce((t, r) => t + Math.max(0, receiptTotal2(r) - rcPaid(r)), 0);
  return docSection() + `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Nhập kho làm tăng tồn kho (chưa phải chi phí). Theo dõi riêng giá trị tồn kho, công nợ nhà cung cấp và tiền đã thanh toán.</p>${canKho() ? '<button class="btn" data-act="stock-in">+ Phiếu nhập kho</button>' : ''}</div>
  <div class="kpis">${kpi('Giá trị nhập ' + fmtM(m), tr(tot), '', true)}${kpi('Còn phải trả nhà cung cấp', tr(owe), 'mọi kỳ')}${kpi('Phiếu chờ duyệt', db.stockIn.filter(r => r.status === 'Chờ duyệt').length, '')}</div>
  ${table([{ h: 'Phiếu' }, { h: 'Ngày' }, { h: 'Nhà cung cấp' }, { h: 'Hàng hóa' }, { h: 'Tổng giá trị', n: 1 }, { h: 'Đã trả', n: 1 }, { h: 'Còn nợ', n: 1 }, { h: 'Chứng từ' }, { h: 'Người nhập / duyệt' }, { h: 'Trạng thái' }],
    list.slice(0, 150).map(r => Object.assign([esc(r.id), fmtD(r.date), esc(r.supplier || ''), N.receiptLines(r).map(l => esc(N.itemOf(db, l.item).name) + ' ' + (l.qtyIn ? l.qtyIn + ' ' + esc(N.itemOf(db, l.item).inUnit) : l.qty)).join(', '), money(receiptTotal2(r)), money(rcPaid(r)), `<span class="${receiptTotal2(r) - rcPaid(r) > 0 ? 'neg' : ''}">${money(Math.max(0, receiptTotal2(r) - rcPaid(r)))}</span>`, esc(r.invoice || ''), esc((r.by || '') + (r.approvedBy ? ' / ' + r.approvedBy : '')), r.status === 'Chờ duyệt' ? '<span class="b warn">Chờ duyệt</span>' : '<span class="b ok">Đã nhập</span>'], { _click: 'rc-open', _id: r.id })), { empty: 'Không có phiếu.' })}`;
}
const receiptTotal2 = r => Math.round(N.receiptTotal(r));
function receiptForm() {
  const its = itemsIn(), mgr = PAYR(), row = k => `<tr><td><select name="it${k}">${opt('', '—')}${its.map(i => opt(i.id, i.name + ' (' + i.inUnit + ' ' + i.ratio + ' ' + i.unit + ')')).join('')}</select></td><td><input type="number" min="0" name="q${k}" value="" style="width:80px"></td><td><select name="u${k}"><option value="in">đơn vị nhập</option><option value="out">đơn vị xuất</option></select></td><td><input type="number" min="0" step="100" name="p${k}" style="width:110px"></td></tr>`;
  modal('Phiếu nhập kho', `<div class="fg">${field('date', 'Ngày nhập', 'date', T)}${field('supplier', 'Nhà cung cấp', 'text', '', { req: 1 })}${field('invoice', 'Hóa đơn, chứng từ', 'text', '')}${field('freight', 'Chi phí vận chuyển, mua hàng liên quan', 'number', 0, { min: 0, step: 1000 })}${field('vat', 'Thuế GTGT được khấu trừ (không vào giá vốn)', 'number', 0, { min: 0, step: 100 })}${field('vatNon', 'Thuế GTGT không được khấu trừ (tính vào giá vốn)', 'number', 0, { min: 0, step: 100 })}</div>
    <table class="mini-t"><tr><th>Hàng hóa</th><th>Số lượng</th><th>Theo</th><th>Đơn giá (theo đơn vị đã chọn)</th></tr>${[0, 1, 2, 3, 4, 5].map(row).join('')}</table>
    <div class="fg">${field('paid', 'Số tiền thanh toán ngay', 'number', 0, { min: 0, step: 1000 })}${accFields()}${photoInput('Ảnh hóa đơn, chứng từ')}</div>
    ${mgr ? '' : '<p class="note">Phiếu sẽ chờ giám đốc hoặc kế toán duyệt; hàng vào tồn kho sau khi duyệt.</p>'}<div class="quote" id="rcQuote"></div>`, f => {
    const r = calcRc(f); if (r.err) return r.err; if (!f.supplier.trim()) return 'Nhập nhà cung cấp.'; if (!r.lines.length) return 'Chưa có dòng hàng.';
    const pay = num(f.paid); if (pay > r.total) return 'Số thanh toán lớn hơn tổng phiếu.';
    if (f.invoice.trim() && db.stockIn.some(x => x.status !== 'Hủy' && (x.invoice || '').trim().toLowerCase() === f.invoice.trim().toLowerCase() && (x.supplier || '').trim().toLowerCase() === f.supplier.trim().toLowerCase())) return 'Hóa đơn ' + f.invoice.trim() + ' của nhà cung cấp này đã được nhập (tránh ghi trùng tồn kho, công nợ).';
    const rc = { id: nextId('NK-', db.stockIn.filter(x => /^NK-\d+$/.test(x.id)), 4), date: f.date || T, supplier: f.supplier.trim(), invoice: f.invoice.trim(), freight: num(f.freight), vat: num(f.vat), vatNon: num(f.vatNon), lines: r.lines, by: who() || ROLES[st.role], status: mgr ? 'Đã duyệt' : 'Chờ duyệt', approvedBy: mgr ? who() : '', photos: photoBuf.slice() };
    db.stockIn.push(rc); if (pay > 0) db.ledger.push({ id: nextId('PC-', db.ledger.filter(x => String(x.id).startsWith('PC-'))), date: rc.date, type: 'chi', amount: pay, party: rc.supplier, cat: 'Vật tư', note: 'Thanh toán phiếu nhập ' + rc.id, ref: rc.id, method: f.account === 'Quỹ tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản', account: f.account, doc: f.doc.trim() });
    log('Nhập kho', rc.id + ' · ' + rc.supplier + ' · ' + vnd(r.total) + (mgr ? '' : ' (chờ duyệt)')); commit('Đã lưu ' + rc.id);
  }, 'Lưu phiếu nhập');
  function calcRc(f) { const lines = []; for (const k of [0, 1, 2, 3, 4, 5]) { const it = f['it' + k]; if (!it) continue; const i = N.itemOf(db, it), q = num(f['q' + k]), p = num(f['p' + k]); if (q <= 0) return { err: 'Nhập số lượng cho ' + i.name + '.' }; const inU = f['u' + k] === 'in'; lines.push({ item: it, qtyIn: inU ? q : q / i.ratio, ratio: i.ratio, qty: inU ? q * i.ratio : q, priceIn: inU ? p : p * i.ratio, amount: Math.round(q * p) }); } const total = lines.reduce((t, l) => t + l.amount, 0) + num(f.freight) + num(f.vat) + num(f.vatNon); return { lines, total }; }
  const upd = () => { const r = calcRc(Object.fromEntries(new FormData($('sheet')))); $('rcQuote').innerHTML = r.err ? `<span class="neg">${esc(r.err)}</span>` : `${r.lines.map(l => esc(N.itemOf(db, l.item).name) + ': ' + l.qty + ' ' + esc(N.itemOf(db, l.item).unit) + ' · giá vốn ' + money(Math.round((l.amount + (num($('sheet').freight.value) + num($('sheet').vatNon.value)) * l.amount / (r.lines.reduce((t, x) => t + x.amount, 0) || 1)) / l.qty)) + '/' + esc(N.itemOf(db, l.item).unit)).join('<br>')}<br><b>Tổng giá trị nhập kho ${vnd(r.total)}</b>`; };
  $('sheet').oninput = upd; upd();
}
function receiptOpen(id) {
  const r = db.stockIn.find(x => x.id === id), left = receiptTotal2(r) - rcPaid(r);
  modal('Phiếu nhập ' + r.id, `<div class="kv"><span>Ngày / NCC</span><b>${fmtD(r.date)} · ${esc(r.supplier || '')}</b><span>Hóa đơn</span><span>${esc(r.invoice || '')}</span><span>Người nhập / duyệt</span><span>${esc(r.by || '')} / ${esc(r.approvedBy || '—')}</span></div>
    ${table([{ h: 'Hàng' }, { h: 'SL nhập', n: 1 }, { h: 'Quy đổi', n: 1 }, { h: 'Thành tiền', n: 1 }, { h: 'Giá vốn / đơn vị xuất', n: 1 }], N.receiptLines(r).map(l => [esc(N.itemOf(db, l.item).name), l.qtyIn != null ? l.qtyIn + ' ' + esc(N.itemOf(db, l.item).inUnit) : l.qty, l.qty + ' ' + esc(N.itemOf(db, l.item).unit), money(l.amount), money(Math.round(N.lineUnitCost(r, l)))]), { stack: false, foot: ['Tổng (gồm vận chuyển ' + money(r.freight || 0) + ')', '', '', money(receiptTotal2(r)), ''] })}
    <p>Đã thanh toán ${vnd(rcPaid(r))} · còn nợ <b class="${left > 0 ? 'neg' : ''}">${vnd(Math.max(0, left))}</b></p>${thumbs(r.photos)}
    <div class="bar">${PAYR() && r.status === 'Chờ duyệt' ? `<button class="btn" data-act="rc-approve" data-id="${esc(r.id)}">Duyệt nhập kho</button>` : ''}${PAYR() && N.receiptOk(r) && left > 0 ? `<button class="btn ghost" data-act="rc-pay" data-id="${esc(r.id)}">Thanh toán NCC</button>` : ''}</div>`, null);
}
function khIssue() {
  const m = st.month, iss = db.issues.filter(r => ym(r.date) === m && N.GUEST_KINDS.includes(r.kind));
  const byU = db.units.map(u => { const rs = iss.filter(r => r.unit === u.id); return { u, n: rs.length, cost: rs.reduce((t, r) => t + N.issueValue(db, r, false), 0), own: u.mode === 'Nhận vận hành' ? rs.reduce((t, r) => t + N.issueValue(db, r, true), 0) : 0 }; }).filter(x => x.n);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Cấp theo căn, booking, số khách, số đêm, lượt dọn phòng hoặc lượt bổ sung. Căn công ty thuê ghi giá vốn vào chi phí căn; căn chủ nhà ghi giá vốn và giá cung ứng thu chủ nhà (trừ khi đã gồm trong gói dịch vụ / phí quản lý).</p>${canKho() ? '<button class="btn" data-act="issue">+ Cấp phát cho căn</button>' : ''}</div>
  ${sec('Cấp phát theo căn — ' + fmtM(m), '', table([{ h: 'Căn' }, { h: 'Hình thức' }, { h: 'Lần cấp', n: 1 }, ...(seeCost() || st.role === 'vh' ? [{ h: 'Giá vốn', n: 1 }] : []), { h: 'Thu chủ nhà', n: 1 }], byU.map(x => [esc(x.u.id), esc(x.u.mode), x.n, ...(seeCost() || st.role === 'vh' ? [money(x.cost)] : []), x.own ? money(x.own) : '<span class="mute">—</span>']), { foot: ['Tổng', '', byU.reduce((t, x) => t + x.n, 0), ...(seeCost() || st.role === 'vh' ? [money(byU.reduce((t, x) => t + x.cost, 0))] : []), money(byU.reduce((t, x) => t + x.own, 0))] }))}
  ${sec('Phiếu cấp phát', '', table([{ h: 'Phiếu' }, { h: 'Ngày' }, { h: 'Căn' }, { h: 'Booking' }, { h: 'Căn cứ' }, { h: 'Người cấp' }, { h: 'Chi tiết' }, { h: 'Giá vốn', n: 1 }, { h: 'Thu chủ nhà', n: 1 }], iss.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60).map(r => [esc(r.id), fmtD(r.date), esc(r.unit), esc(r.booking || ''), esc([r.basis, r.guests ? r.guests + ' khách' : '', r.nights ? r.nights + ' đêm' : ''].filter(Boolean).join(' · ')), esc(staffName(r.by)), r.lines.filter(l => l[1]).map(l => esc(N.itemOf(db, l[0]).name) + ' ' + l[1]).join(', '), money(N.issueValue(db, r, false)), r.noCharge ? '<span class="mute">đã gồm phí</span>' : U(r.unit).mode === 'Nhận vận hành' ? money(N.issueValue(db, r, true)) : '—']), { empty: 'Chưa có phiếu trong kỳ.' }))}`;
}
function issueForm(pre = {}) {
  const its = itemsIn(['A', 'E']), u0 = U(pre.unit) .id ? U(pre.unit) : db.units[0];
  const bks = uid => db.bookings.filter(b => N.isActive(b) && b.items.some(i => i.kind === 'room' && i.unit === uid && i.to >= addDays(T, -10) && i.from <= addDays(T, 10)));
  const kit = (u, g, n) => its.map(i => `<label>${esc(i.name)} (${esc(i.unit)})<input type="number" min="0" name="q_${esc(i.id)}" value="${N.kitQty(db, u.type, i.id, g, n)}"></label>`).join('');
  modal('Cấp phát vật tư cho căn', `<div class="fg">${field('unit', 'Căn', 'select', '', { options: db.units.map(u => opt(u.id, u.id + ' · ' + u.type + ' · ' + u.mode, u0.id)).join('') })}<label>Booking<select name="booking" id="isBk">${opt('', '— Không gắn booking —')}${bks(u0.id).map(b => opt(b.id, b.id + ' · ' + b.guest)).join('')}</select></label>
    ${field('date', 'Ngày cấp', 'date', T)}${field('basis', 'Căn cứ cấp', 'select', '', { options: ['Theo booking', 'Lượt dọn phòng', 'Lượt bổ sung vật tư'].map(x => opt(x, x)).join('') })}${field('guests', 'Số khách', 'number', 2, { min: 1 })}${field('nights', 'Số đêm', 'number', 1, { min: 1 })}
    ${field('by', 'Người cấp', 'select', '', { options: db.staff.map(s => opt(s.id, s.name)).join('') })}${u0.mode !== 'Công ty thuê' ? field('noCharge', 'Đã gồm trong gói dịch vụ / phí quản lý — không thu chủ nhà', 'checkbox', false, { full: 1 }) : '<span></span>'}</div>
    <h3 style="font-size:14px;margin:12px 0 6px">Bộ vật tư tiêu chuẩn (đã tính theo định mức; chỉnh theo thực tế)</h3><div class="fg" id="kit">${kit(u0, 2, 1)}</div>`, f => {
    const ls = its.map(i => [i.id, num(f['q_' + i.id])]).filter(l => l[1] > 0); if (!ls.length) return 'Chưa có vật tư nào.';
    const S = N.stockAt(db); const short = ls.find(([it, q]) => (S[it] || {}).qty < q); if (short) return 'Không đủ tồn: ' + N.itemOf(db, short[0]).name + ' còn ' + S[short[0]].qty + '.';
    const r = { id: nextId('XK-', db.issues.filter(x => /^XK-\d{6}$/.test(x.id)), 6), kind: 'Khách lưu trú', date: f.date, unit: f.unit, booking: f.booking || '', basis: f.basis, guests: num(f.guests), nights: num(f.nights), by: f.by, noCharge: f.noCharge === true || f.noCharge === 'on', lines: ls.map(([it, q]) => [it, q, Math.round(S[it].avg || N.itemOf(db, it).cost || 0)]), user: who() };
    db.issues.push(r); log('Cấp phát vật tư', r.id + ' · ' + f.unit + ' · ' + vnd(N.issueValue(db, r, false))); commit('Đã cấp phát cho ' + f.unit);
  });
  const sh = $('sheet');
  const reKit = () => { const u = U(sh.unit.value), b = db.bookings.find(x => x.id === sh.booking.value), r = b && b.items.find(i => i.kind === 'room' && i.unit === u.id); if (r && document.activeElement !== sh.nights) { sh.nights.value = (r.nights || []).length || 1; } $('kit').innerHTML = kit(u, num(sh.guests.value) || 1, sh.basis.value === 'Theo booking' ? num(sh.nights.value) || 1 : 1); };
  sh.unit.onchange = () => { $('isBk').innerHTML = opt('', '— Không gắn booking —') + bks(sh.unit.value).map(b => opt(b.id, b.id + ' · ' + b.guest)).join(''); reKit(); };
  sh.booking.onchange = reKit; sh.guests.onchange = reKit; sh.nights.onchange = reKit; sh.basis.onchange = reKit;
}
function khInternal() {
  const m = st.month, A = N.suppliesAlloc(db, m), list = db.issues.filter(r => r.kind === 'Nội bộ' && ym(r.date) === m).sort((a, b) => b.date.localeCompare(a.date));
  const sum = A.units + Object.values(A.dept).reduce((t, x) => t + x, 0) + A.company;
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Xuất dùng nội bộ theo bộ phận. Dùng riêng cho một căn → tính thẳng vào căn; dùng chung nhiều căn → phân bổ theo lượt phục vụ, hệ số loại căn hoặc tỷ lệ quản lý đặt; văn phòng, quản lý chung → chi phí bộ phận / chung công ty.</p>${canKho() ? '<button class="btn" data-act="int-new">+ Phiếu xuất nội bộ</button>' : ''}</div>
  <div class="kpis">${kpi('Giá vốn xuất nội bộ ' + fmtM(m), tr(A.total), list.length + ' phiếu', true)}${kpi('Phân bổ vào căn', tr(A.units), '')}${kpi('Chi phí bộ phận', tr(Object.values(A.dept).reduce((t, x) => t + x, 0)), '')}${kpi('Chi phí chung công ty', tr(A.company), sum === A.total ? 'khớp tổng giá vốn' : 'LỆCH ' + vnd(sum - A.total))}</div>
  ${sec('Phân bổ vào căn', 'Tổng sau phân bổ luôn khớp tổng giá vốn vật tư đã xuất.', table([{ h: 'Căn' }, { h: 'Chi phí vật tư nội bộ', n: 1 }], Object.entries(A.byUnit).map(([u, v]) => [esc(u), money(v)]), { foot: ['Tổng', money(A.units)], empty: 'Chưa có.' }))}
  ${sec('Chi phí theo bộ phận', '', table([{ h: 'Bộ phận' }, { h: 'Chi phí', n: 1 }], Object.entries(A.dept).map(([d, v]) => [esc(d), money(v)]).concat([['Chung công ty', money(A.company)]]), { stack: false }))}
  ${sec('Phiếu xuất nội bộ', '', table([{ h: 'Phiếu' }, { h: 'Ngày' }, { h: 'Bộ phận' }, { h: 'Người nhận' }, { h: 'Mục đích' }, { h: 'Ghi nhận vào' }, { h: 'Chi tiết' }, { h: 'Giá vốn', n: 1 }], list.map(r => [esc(r.id), fmtD(r.date), esc(r.dept || ''), esc(staffName(r.receiver)), esc(r.purpose || ''), esc(r.alloc + (r.unit ? ' ' + r.unit : '') + (r.method ? ' · ' + r.method : '')), r.lines.map(l => esc(N.itemOf(db, l[0]).name) + ' ' + l[1]).join(', '), money(N.issueValue(db, r, false))]), { empty: 'Chưa có phiếu trong kỳ.' }))}`;
}
function internalForm() {
  const its = itemsIn(['B', 'A']);
  modal('Phiếu xuất kho nội bộ', `<div class="fg">${field('date', 'Ngày xuất', 'date', T)}${field('dept', 'Bộ phận sử dụng', 'select', '', { options: N.DEPTS_ALL.map(x => opt(x, x)).join('') })}${field('receiver', 'Nhân viên nhận', 'select', '', { options: db.staff.map(s => opt(s.id, s.name)).join('') })}${field('purpose', 'Mục đích sử dụng', 'text', '', { req: 1 })}
    ${field('alloc', 'Ghi nhận chi phí vào', 'select', '', { options: ['Căn cụ thể', 'Phân bổ cho nhiều căn', 'Bộ phận', 'Chung công ty'].map(x => opt(x, x)).join('') })}${field('unit', 'Căn (nếu dùng riêng một căn)', 'select', '', { options: db.units.map(u => opt(u.id, u.id)).join('') })}
    ${field('method', 'Cách phân bổ nhiều căn', 'select', '', { options: ['Theo lượt phục vụ', 'Theo hệ số loại căn', 'Tỷ lệ tùy chỉnh'].map(x => opt(x, x)).join('') })}${field('shares', 'Tỷ lệ tùy chỉnh: mỗi dòng "mã căn : %"', 'textarea', db.units.slice(0, 2).map(u => u.id + ' : 50').join('\n'))}</div>
    <h3 style="font-size:14px;margin:12px 0 6px">Vật tư xuất</h3><div class="fg">${its.map(i => field('q_' + i.id, i.name + ' (' + i.unit + ')', 'number', 0, { min: 0 })).join('')}</div>`, f => {
    const ls = its.map(i => [i.id, num(f['q_' + i.id])]).filter(l => l[1] > 0); if (!ls.length) return 'Chưa có vật tư.'; if (!f.purpose.trim()) return 'Nhập mục đích sử dụng.';
    const S = N.stockAt(db); const short = ls.find(([it, q]) => (S[it] || {}).qty < q); if (short) return 'Không đủ tồn: ' + N.itemOf(db, short[0]).name + '.';
    let shares; if (f.alloc === 'Phân bổ cho nhiều căn' && f.method === 'Tỷ lệ tùy chỉnh') { shares = {}; for (const ln of f.shares.split('\n').map(x => x.trim()).filter(Boolean)) { const [u, p] = ln.split(':').map(x => x.trim()); if (!U(u).id) return 'Không có căn ' + u + '.'; shares[u] = num(p); } if (Math.round(Object.values(shares).reduce((t, x) => t + x, 0)) !== 100) return 'Tổng tỷ lệ phải bằng 100%.'; }
    const r = { id: nextId('XN-', db.issues.filter(x => /^XN-\d+$/.test(x.id)), 5), kind: 'Nội bộ', date: f.date, dept: f.dept, receiver: f.receiver, purpose: f.purpose.trim(), alloc: f.alloc, unit: f.alloc === 'Căn cụ thể' ? f.unit : '', method: f.alloc === 'Phân bổ cho nhiều căn' ? f.method : '', shares, by: f.receiver, lines: ls.map(([it, q]) => [it, q, Math.round(S[it].avg || N.itemOf(db, it).cost || 0)]), user: who() };
    db.issues.push(r); log('Xuất kho nội bộ', r.id + ' · ' + f.dept + ' · ' + vnd(N.issueValue(db, r, false))); commit('Đã xuất ' + r.id);
  });
}
// ================= KHO VẬT TƯ – CCDC – TÀI SẢN & PHÂN BỔ (bản hoàn chỉnh) =================
const toolKind = t => t.kind || ((N.itemOf(db, t.item).groups || []).includes('D') && t.item ? 'TSCĐ' : 'CCDC');
const ownerTypeOf = t => t.ownerType || (t.owner === 'Chủ nhà' && t.bearer !== 'Chủ nhà' ? 'Chủ nhà có sẵn' : 'Công ty');
const toolPlace = (t, m) => { const h = N.toolHolder(t, m || ym(T)); return h.unit ? 'Căn ' + h.unit : h.dept || 'Kho'; };
const toolLive = t => !N.TOOL_END.includes(t.status) && t.status !== 'Chờ duyệt';
const toolPaid = t => db.ledger.filter(l => l.ref === 'cc:' + t.id && l.type === 'chi').reduce((a, l) => a + l.amount, 0);
const TMOVES = ['Chuyển căn', 'Cấp cho căn', 'Cấp cho bộ phận', 'Thu hồi về kho', 'Sửa chữa', 'Báo hỏng', 'Báo mất', 'Thanh lý', 'Bàn giao chủ nhà', 'Bán cho chủ nhà'];
const TM_END = { 'Báo mất': 'Mất', 'Thanh lý': 'Thanh lý', 'Bàn giao chủ nhà': 'Bàn giao chủ nhà', 'Bán cho chủ nhà': 'Đã bán chủ nhà' };
const kRange = () => { const p = st.filter.kbp || 'm', y = st.month.slice(0, 4); return p === 'y' ? monthRange(y + '-01', y + '-12') : p === 'q' ? (() => { const q = Math.floor((+st.month.slice(5) - 1) / 3) * 3 + 1, a = y + '-' + String(q).padStart(2, '0'); return monthRange(a, ym(N.addMonths(a + '-01', 2))); })() : [st.month]; };
const kRangeSel = () => `<label class="f"><span>Kỳ</span><select id="kbp">${opt('m', 'Tháng ' + fmtM(st.month), st.filter.kbp || 'm')}${opt('q', 'Quý chứa ' + fmtM(st.month), st.filter.kbp)}${opt('y', 'Năm ' + st.month.slice(0, 4), st.filter.kbp)}</select></label>`;
function ownerAR() { // khoản phải thu chủ nhà từ tài sản: mua hộ, bán cho chủ nhà, chủ nhà bồi thường khi thanh lý hợp đồng
  const out = [];
  for (const t of db.tools || []) {
    const h = N.toolHolder(t, ym(T)), unit = h.unit || t.unit || '';
    if (t.ownerType === 'Mua hộ chủ nhà' && t.status !== 'Chờ duyệt') out.push({ key: 'oar:' + t.id, t, unit, kind: 'Chi hộ mua tài sản', date: t.buyDate || t.useDate, due: +t.value || 0 });
    for (const e of t.moves || []) if (!e.pending && (e.type === 'Bán cho chủ nhà' || e.type === 'Bàn giao chủ nhà') && +e.price > 0) out.push({ key: 'oar:' + t.id + ':' + e.id, t, unit: (e.from || {}).unit || unit, kind: e.type === 'Bán cho chủ nhà' ? 'Bán tài sản cho chủ nhà' : 'Chủ nhà bồi thường tài sản', date: e.date, due: +e.price });
  }
  for (const r of out) { r.paid = db.ledger.filter(l => l.ref === r.key && l.type === 'thu').reduce((a, l) => a + l.amount, 0); r.left = r.due - r.paid; }
  return out;
}
V['kho'] = () => {
  const tabs = [['tq', '1. Tổng quan'], ['tk', '2. Danh mục vật tư'], ['nk', '3. Nhập kho'], ['cp', '4. Cấp phát cho căn'], ['nb', '5. Xuất nội bộ'], ['cc', '6. Công cụ dụng cụ'], ['ts', '7. Trang thiết bị, tài sản'], ['pb', '8. Phân bổ CCDC'], ['kh', '9. Khấu hao tài sản'], ['dc', '10. Điều chuyển, thu hồi'], ['gd', '11. Bảng giá đền bù'], ['sc', '12. Sửa chữa, mất, hỏng, thanh lý'], ['kk', '13. Kiểm kê'], ['bc', '14. Báo cáo']];
  const tab = st.filter.kh || 'tq'; st._rx = null;
  const body = ({ tq: khOverview, tk: khStock, nk: khIn, cp: () => khIssue() + sec('Định mức vật tư theo loại căn', '', khKits()), nb: khInternal, cc: () => khToolList('CCDC'), ts: () => khToolList('TSCĐ'), pb: () => khSchedule('CCDC'), kh: () => khSchedule('TSCĐ'), dc: khMoves, gd: khComp, sc: khIncidents, kk: khStocktake, bc: khReports })[tab]();
  return `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="kh-tab" data-id="${k}">${l}</button>`).join('')}</div>` + (st._rx ? rxBar() : '') + body;
};
function khOverview() {
  const m = st.month, S = N.stockAt(db), cost = seeCost() || st.role === 'vh', tl = db.tools || [];
  const stockV = Object.values(S).reduce((a, o) => a + Math.max(0, o.value), 0), grp = k => tl.filter(t => toolKind(t) === k && ownerTypeOf(t) === 'Công ty' && t.status !== 'Chờ duyệt');
  const cc = grp('CCDC'), ts = grp('TSCĐ'), sum = (L, f) => L.reduce((a, t) => a + f(t), 0);
  const pend = db.stockIn.filter(r => r.status === 'Chờ duyệt').length + tl.filter(t => t.status === 'Chờ duyệt' || (t.moves || []).some(e => e.pending)).length + (db.stocktakes || []).filter(k => k.status === 'Chờ duyệt').length;
  const chk = khCheckList(), open = chk.filter(c => !(db.checkAcks || {})[c.key]).length;
  return `<div class="kpis">${cost ? kpi('Giá trị vật tư tồn kho', tr(stockV), 'bình quân gia quyền', true) : ''}${cost ? kpi('CCDC đang dùng', tr(sum(cc.filter(toolLive), t => N.toolValueAt(t, m))), 'chưa phân bổ ' + tr(sum(cc, t => N.toolRemain(t, m)))) : ''}${cost ? kpi('Tài sản: nguyên giá / còn lại', tr(sum(ts.filter(toolLive), t => N.toolValueAt(t, m))) + ' / ' + tr(sum(ts, t => N.toolRemain(t, m))), '') : ''}${cost ? kpi('Phân bổ, khấu hao ' + fmtM(m), tr(sum(tl, t => N.toolCost(t, m))), 'tổn thất ' + tr(sum(tl, t => N.toolLoss(t, m)))) : ''}${kpi('Chờ duyệt', pend, 'phiếu nhập, CCDC, điều chuyển, kiểm kê')}${kpi('Sai lệch cần xử lý', `<span class="${open ? 'neg' : ''}">${open}</span>`, chk.length + ' phát hiện')}</div>
  ${sec('Đối chiếu logic & cảnh báo sai lệch', 'Kiểm tra tồn kho âm, cấp phát ngoài thời hạn khai thác, tài sản còn phân bổ khi hợp đồng đã kết thúc, hóa đơn nhập trùng, thanh toán vượt, cấp vượt định mức, khấu trừ cọc hai lần… Mỗi sai lệch cần xác nhận đã đọc và quyết định xử lý.', khChecksTable(chk), '')}
  ${pend && PAYR() ? sec('Chờ duyệt', '', table([{ h: 'Chứng từ' }, { h: 'Nội dung' }, { h: '' }], [...db.stockIn.filter(r => r.status === 'Chờ duyệt').map(r => [esc(r.id), 'Phiếu nhập · ' + esc(r.supplier || ''), `<button class="btn sm" data-act="rc-open" data-id="${esc(r.id)}">Xem</button>`]), ...tl.filter(t => t.status === 'Chờ duyệt' || (t.moves || []).some(e => e.pending)).map(t => [esc(t.id), esc(t.name) + ' · ' + (t.status === 'Chờ duyệt' ? 'đề nghị đưa vào sử dụng' : (t.moves || []).filter(e => e.pending).map(e => e.type).join(', ')), `<button class="btn sm" data-act="tool-open" data-id="${esc(t.id)}">Xem, duyệt</button>`]), ...(db.stocktakes || []).filter(k => k.status === 'Chờ duyệt').map(k => [esc(k.id), 'Kiểm kê · ' + esc(k.scope), `<button class="btn sm" data-act="kk-open" data-id="${esc(k.id)}">Xem, duyệt</button>`])], { stack: false })) : ''}`;
}
// ---------- Đối chiếu sai lệch (mục 23) ----------
function khCheckList() {
  const out = [], S = N.stockAt(db), add = (key, lv, group, title, data, src, doc, diff, impact) => out.push({ key, lv, group, title, data, src, doc, diff, impact });
  for (const [k, o] of Object.entries(S)) if (o.qty < 0) add('K1:' + k, 3, 'Quy đổi và tồn kho', 'Tồn kho âm', N.itemOf(db, k).name + ' tồn ' + o.qty, 'Phiếu nhập, xuất, kiểm kê', k, o.qty + ' ' + N.itemOf(db, k).unit, 'Giá vốn xuất sai, giá trị tồn sai');
  const hasLease = (uid, d) => db.contracts.some(c => c.unit === uid && d >= c.start && d <= c.end);
  const k2 = {}; for (const r of db.issues) if (r.unit && U(r.unit).mode === 'Công ty thuê' && N.GUEST_KINDS.includes(r.kind) && !hasLease(r.unit, r.date)) { const k = r.unit + ':' + ym(r.date); (k2[k] = k2[k] || []).push(r); }
  for (const [k, rs] of Object.entries(k2)) add('K2:' + k, 2, 'Cấp phát và Booking', 'Cấp vật tư khi căn không còn quyền khai thác', rs.length + ' phiếu tại ' + rs[0].unit + ' tháng ' + fmtM(ym(rs[0].date)) + ': ' + rs.slice(0, 4).map(r => r.id).join(', ') + (rs.length > 4 ? '…' : ''), 'Hợp đồng thuê căn', rs[0].id, vnd(rs.reduce((t, r) => t + N.issueValue(db, r, false), 0)), 'Chi phí ghi vào căn ngoài thời hạn thuê');
  for (const r of db.issues) if (r.booking && r.unit) { const b = db.bookings.find(x => x.id === r.booking); if (b && !b.items.some(i => i.unit === r.unit)) add('K3:' + r.id, 2, 'Cấp phát và Booking', 'Mã căn không khớp booking', r.id + ': căn ' + r.unit + ', booking ' + b.id + ' gồm ' + b.items.filter(i => i.unit).map(i => i.unit).join(', '), 'Booking', r.id, '', 'Chi phí vật tư ghi sai căn'); }
  for (const r of db.issues) if (r.booking && r.guests && r.unit && N.GUEST_KINDS.includes(r.kind)) { const u = U(r.unit); for (const [it, q] of r.lines) { const n = N.kitQty(db, u.type, it, r.guests, r.nights || 1); if (n > 0 && q > n * 1.5 && q - n >= 2) add('K4:' + r.id + ':' + it, 1, 'Cấp phát và Booking', 'Cấp vượt định mức', r.id + ' · ' + N.itemOf(db, it).name + ' cấp ' + q + ', định mức ' + n, 'Định mức loại căn ' + u.type, r.id, '+' + (q - n), 'Chi phí vật tư cao hơn định mức'); } }
  for (const t of db.tools || []) {
    const h = N.toolHolder(t, ym(T));
    if (!t.useDate && toolLive(t)) add('K5:' + t.id, 2, 'Phân bổ và điều chuyển', 'Thiếu ngày đưa vào sử dụng', t.id + ' · ' + t.name, 'Phiếu CCDC', t.id, '', 'Không tạo được lịch phân bổ');
    if (h.unit && U(h.unit).mode === 'Công ty thuê' && toolLive(t) && N.toolRemain(t, ym(T)) > 0 && !hasLease(h.unit, T) && db.contracts.some(c => c.unit === h.unit)) add('K6:' + t.id, 3, 'Thanh lý và báo cáo', 'Hợp đồng thuê đã kết thúc nhưng tài sản vẫn phân bổ vào căn', t.id + ' · ' + t.name + ' tại ' + h.unit, 'Hợp đồng thuê', t.id, vnd(N.toolRemain(t, ym(T))) + ' chưa phân bổ', 'Đề xuất thu hồi, điều chuyển, xử lý giá trị còn lại');
    if (ownerTypeOf(t) === 'Chủ nhà có sẵn' && t.bearer === 'Công ty' && +t.value > 0 && t.ownerType == null) add('K7:' + t.id, 1, 'Chủ sở hữu và hợp đồng', 'Tài sản chủ nhà có giá trị nhưng chưa xác định loại sở hữu', t.id + ' · ' + t.name, 'Hồ sơ tài sản', t.id, '', 'Không phân bổ vào công ty; kiểm tra lại');
    if (N.toolAllocated(t, '2099-12') > (+t.value || 0) + 1) add('K8:' + t.id, 3, 'Phân bổ và điều chuyển', 'Phân bổ vượt nguyên giá', t.id, 'Lịch phân bổ', t.id, vnd(N.toolAllocated(t, '2099-12') - t.value), 'Chi phí ghi trùng');
    if (!t.item && +t.value > 0 && ownerTypeOf(t) === 'Công ty' && t.status !== 'Chờ duyệt' && !toolPaid(t) && !t.unpaid && !t.opening) add('K9:' + t.id, 1, 'Thu chi và công nợ', 'Tài sản mua trực tiếp chưa có chứng từ chi hoặc công nợ', t.id + ' · ' + vnd(t.value), 'Phiếu chi', t.id, vnd(t.value), 'Vốn đầu tư thiết bị chưa khớp dòng tiền');
  }
  const seen = {}; for (const r of db.stockIn.filter(N.receiptOk)) if (r.invoice) { const k = (r.supplier || '').toLowerCase().trim() + '|' + r.invoice.toLowerCase().trim(); if (seen[k]) add('K10:' + r.id, 3, 'Thu chi và công nợ', 'Hóa đơn nhập trùng', r.id + ' và ' + seen[k] + ' cùng hóa đơn ' + r.invoice, 'Phiếu nhập kho', r.id, '', 'Tồn kho, công nợ, chi phí có thể ghi hai lần'); else seen[k] = r.id; }
  for (const r of db.stockIn.filter(N.receiptOk)) if (rcPaid(r) > receiptTotal2(r) + 1) add('K11:' + r.id, 3, 'Thu chi và công nợ', 'Thanh toán vượt giá trị phiếu nhập', r.id + ' trả ' + vnd(rcPaid(r)) + ' / ' + vnd(receiptTotal2(r)), 'Phiếu chi', r.id, vnd(rcPaid(r) - receiptTotal2(r)), 'Có thể nhập trùng sao kê thanh toán');
  for (const c of db.claims || []) if (N.claimDeducted && N.claimDeducted(db, c) > N.claimTotal(c) + 1) add('K12:' + c.id, 3, 'Tài sản và đền bù', 'Khấu trừ cọc vượt số tiền đền bù', c.id, 'Phiếu bồi thường', c.id, vnd(N.claimDeducted(db, c) - N.claimTotal(c)), 'Khấu trừ cọc hai lần');
  const lk = {}; for (const l of db.ledger.filter(l => l.type === 'chi' && ['Vật tư', 'Công cụ dụng cụ', 'Tài sản, sửa chữa'].includes(l.cat))) { const k = l.date + '|' + l.amount + '|' + (l.party || ''); if (lk[k]) add('K13:' + l.id, 1, 'Thu chi và công nợ', 'Hai phiếu chi cùng ngày, số tiền, đối tượng (cần kiểm tra, chưa kết luận trùng)', lk[k] + ' và ' + l.id + ' · ' + vnd(l.amount), 'Sổ thu chi', l.id, '', 'Nếu trùng: chi phí, dòng tiền ghi hai lần'); else lk[k] = l.id; }
  return out;
}
const CK_DEC = ['Chấp nhận đề xuất', 'Giữ dữ liệu hiện tại có căn cứ', 'Từ chối, yêu cầu sửa', 'Chờ xác minh'];
function khChecksTable(list) {
  const A = db.checkAcks || {};
  return table([{ h: 'Mã' }, { h: 'Mức' }, { h: 'Nhóm' }, { h: 'Sai lệch' }, { h: 'Dữ liệu' }, { h: 'Nguồn đối chiếu' }, { h: 'Chênh lệch' }, { h: 'Ảnh hưởng' }, { h: 'Xử lý' }], list.sort((a, b) => b.lv - a.lv).map(c => { const a = A[c.key]; return [esc(c.key), lvBadge(c.lv === 3 ? 4 : c.lv === 2 ? 3 : 2), esc(c.group), esc(c.title), esc(c.data), esc(c.src), esc(c.diff || ''), esc(c.impact), a ? `<span class="b ${a.decision === 'Từ chối, yêu cầu sửa' || a.decision === 'Chờ xác minh' ? 'warn' : 'ok'}">${esc(a.decision)}</span><br><span class="mute" style="font-size:11px">${esc(a.by)} · ${esc(a.reason)}</span>` : PAYR() ? `<button class="btn sm" data-act="ck-ack" data-id="${esc(c.key)}">Xác nhận</button>` : '<span class="mute">Chờ kế toán</span>']; }), { empty: 'Không phát hiện sai lệch.' });
}
function ckAck(key) {
  const c = khCheckList().find(x => x.key === key) || { key, title: key, data: '' };
  modal('Xử lý sai lệch ' + key, `<p><b>${esc(c.title)}</b><br>${esc(c.data)}</p><p class="mute" style="font-size:12px">Ảnh hưởng: ${esc(c.impact || '')}. Hệ thống không tự sửa hợp đồng hay chứng từ đã ghi; sửa bằng chứng từ điều chỉnh.</p><div class="fg">${field('read', 'Tôi đã đọc và nhận ra sai lệch', 'checkbox', false, { full: 1 })}${field('decision', 'Quyết định', 'select', '', { options: CK_DEC.map(x => opt(x, x)).join('') })}${field('owner', 'Người phụ trách', 'select', '', { options: db.staff.map(s => opt(s.name, s.name)).join('') + opt(who(), who()) })}${field('due', 'Hạn xử lý', 'date', addDays(T, 7))}${field('reason', 'Lý do, tài liệu căn cứ (bắt buộc khi giữ dữ liệu hoặc từ chối)', 'textarea', '')}</div>`, f => {
    if (!(f.read === true || f.read === 'on')) return 'Đánh dấu "Tôi đã đọc và nhận ra sai lệch".'; if (f.decision !== 'Chấp nhận đề xuất' && !f.reason.trim()) return 'Ghi lý do và tài liệu căn cứ.';
    db.checkAcks = { ...(db.checkAcks || {}), [key]: { decision: f.decision, reason: f.reason.trim(), owner: f.owner, due: f.due, by: who(), at: new Date().toISOString(), data: c.data } }; log('Xử lý sai lệch kho', key + ' · ' + f.decision); commit('Đã ghi nhận');
  });
}
// ---------- CCDC & tài sản ----------
function khToolList(kind) {
  const m = st.month, cost = seeCost() || st.role === 'vh', ot = st.filter.kot || '', place = st.filter.kpl || '';
  const list = (db.tools || []).filter(t => toolKind(t) === kind && (!ot || ownerTypeOf(t) === ot) && (!place || toolPlace(t, m) === place)).sort((a, b) => (b.useDate || '').localeCompare(a.useDate || ''));
  const places = [...new Set((db.tools || []).map(t => toolPlace(t, m)))];
  rx((kind === 'CCDC' ? 'CCDC ' : 'Tài sản ') + m, [['Mã', 'Tên', 'SL', 'Nơi dùng', 'Chủ sở hữu', 'Ngày mua', 'Đưa vào dùng', 'Nguyên giá', 'Phương pháp', 'Tháng này', 'Đã phân bổ', 'Còn lại', 'Tình trạng'], ...list.map(t => [t.id, t.name, t.qty, toolPlace(t, m), ownerTypeOf(t), t.buyDate || '', t.useDate || '', N.toolValueAt(t, m), t.method === 'Một lần' ? 'Một lần' : (t.allocMonths || 1) + ' tháng', N.toolCost(t, m), N.toolAllocated(t, m), N.toolRemain(t, m), t.status])]);
  const S = (f) => list.reduce((a, t) => a + f(t), 0);
  return `<div class="bar"><label class="f"><span>Chủ sở hữu</span><select id="kot">${opt('', 'Tất cả', ot)}${N.TOOL_OWNER.map(x => opt(x, x, ot)).join('')}</select></label><label class="f"><span>Nơi dùng</span><select id="kpl">${opt('', 'Tất cả', place)}${places.map(x => opt(x, x, place)).join('')}</select></label><span class="sp"></span>${canKho() ? `<button class="btn" data-act="tool-new" data-id="${kind}">+ ${kind === 'CCDC' ? 'Đưa CCDC vào sử dụng' : 'Thêm tài sản, trang thiết bị'}</button>` : ''}</div>
  <p class="mute" style="font-size:12px">${kind === 'CCDC' ? 'Công cụ dụng cụ dùng nhiều lần: ghi chi phí một lần hoặc phân bổ đều theo số tháng do công ty chọn.' : 'Tivi, tủ lạnh, máy giặt, điều hòa, giường, sofa, nội thất… Kế toán xác định là tài sản cố định hay CCDC; khấu hao đường thẳng.'} Tài sản chủ nhà có sẵn, mua hộ, bán cho chủ nhà không phân bổ vào chi phí công ty. Phân bổ hàng tháng không tạo phiếu chi.</p>
  ${cost ? `<div class="kpis">${kpi('Nguyên giá đang theo dõi', tr(S(t => toolLive(t) ? N.toolValueAt(t, m) : 0)), list.length + ' mã', true)}${kpi((kind === 'CCDC' ? 'Phân bổ ' : 'Khấu hao ') + fmtM(m), tr(S(t => N.toolCost(t, m))), '')}${kpi('Giá trị còn lại', tr(S(t => N.toolRemain(t, m))), '')}${kpi('Mất, hỏng, thanh lý', list.filter(t => N.TOOL_END.includes(t.status)).length, '')}</div>` : ''}
  ${table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'SL', n: 1 }, { h: 'Nơi dùng' }, { h: 'Chủ sở hữu' }, { h: 'Đưa vào dùng' }, ...(cost ? [{ h: 'Nguyên giá', n: 1 }, { h: 'Thời gian' }, { h: 'Tháng này', n: 1 }, { h: 'Đã phân bổ', n: 1 }, { h: 'Còn lại', n: 1 }] : []), { h: 'Tình trạng' }],
    list.map(t => Object.assign([esc(t.id), esc(t.name), t.qty, esc(toolPlace(t, m)), esc(ownerTypeOf(t)), fmtD(t.useDate || ''), ...(cost ? [money(N.toolValueAt(t, m)), N.toolNoAlloc(t) ? '<span class="mute">không phân bổ</span>' : t.method === 'Một lần' ? 'Một lần' : (t.allocMonths || 1) + ' tháng', money(N.toolCost(t, m)), money(N.toolAllocated(t, m)), money(N.toolRemain(t, m))] : []), toolBadge(t)], { _click: 'tool-open', _id: t.id })), { empty: 'Chưa có.' })}`;
}
const toolBadge = t => `<span class="b ${t.status === 'Đang dùng' ? 'ok' : t.status === 'Chờ duyệt' || t.status === 'Hỏng chờ sửa' || t.status === 'Trong kho' ? 'warn' : N.TOOL_END.includes(t.status) ? 'bad' : 'mute'}">${esc(t.status)}</span>${(t.moves || []).some(e => e.pending) ? ' <span class="b warn">có đề nghị</span>' : ''}`;
function toolForm(kind = 'CCDC') {
  const its = itemsIn(kind === 'TSCĐ' ? ['D', 'C'] : ['C', 'D']), S = N.stockAt(db), mgr = PAYR();
  modal(kind === 'CCDC' ? 'Đưa công cụ dụng cụ vào sử dụng' : 'Thêm trang thiết bị, tài sản', `<div class="fg">${field('kind', 'Kế toán phân loại', 'select', '', { options: opt('CCDC', 'Công cụ dụng cụ', kind) + opt('TSCĐ', 'Tài sản cố định, trang thiết bị dài hạn', kind) })}${field('src', 'Nguồn', 'select', '', { options: opt('stock', 'Xuất từ kho') + opt('buy', 'Mua trực tiếp, không qua kho') + opt('hist', 'Nhập lịch sử: tài sản đang dùng (kế thừa số đã phân bổ)') })}${field('item', 'Mã hàng (nếu xuất kho)', 'select', '', { options: opt('', '—') + its.map(i => opt(i.id, i.name + ' · tồn ' + ((S[i.id] || {}).qty || 0))).join('') })}${field('name', 'Tên (mua trực tiếp / lịch sử)', 'text', '')}${field('qty', 'Số lượng', 'number', 1, { min: 1 })}
    ${field('value', 'Nguyên giá (mua trực tiếp; xuất kho tự lấy giá vốn)', 'number', 0, { min: 0, step: 1000 })}${field('buyDate', 'Ngày mua', 'date', T)}${field('useDate', 'Ngày đưa vào sử dụng / bắt đầu phân bổ', 'date', T)}
    ${field('place', 'Nơi sử dụng', 'select', '', { options: db.units.map(u => opt('u:' + u.id, 'Căn ' + u.id)).join('') + N.DEPTS_ALL.map(d => opt('d:' + d, 'Bộ phận ' + d)).join('') })}${field('ownerType', 'Chủ sở hữu', 'select', '', { options: N.TOOL_OWNER.map(x => opt(x, x)).join('') })}${field('bearer', 'Bên chịu chi phí phân bổ (tài sản công ty)', 'select', '', { options: ['Công ty', 'Chủ nhà'].map(x => opt(x, x)).join('') })}${field('salePrice', 'Giá bán cho chủ nhà (nếu bán)', 'number', 0, { min: 0, step: 1000 })}
    ${field('method', 'Ghi nhận chi phí', 'select', '', { options: opt('Phân bổ', kind === 'TSCĐ' ? 'Khấu hao đường thẳng' : 'Phân bổ theo thời gian') + opt('Một lần', 'Ghi chi phí một lần') })}${field('per', 'Thời gian phân bổ', 'number', kind === 'TSCĐ' ? 3 : 12, { min: 1 })}${field('perUnit', 'Đơn vị', 'select', '', { options: opt('m', 'tháng', kind === 'TSCĐ' ? '' : 'm') + opt('y', 'năm', kind === 'TSCĐ' ? 'y' : '') })}${field('firstMonth', 'Tháng đầu khi có ngày lẻ', 'select', '', { options: N.FIRST_MONTH.map(x => opt(x, x)).join('') })}
    ${field('lifeMonths', 'Thời gian sử dụng dự kiến (tháng)', 'number', 24, { min: 1 })}${field('openingAlloc', 'Lịch sử: giá trị đã phân bổ trước ngày bắt đầu', 'number', 0, { min: 0, step: 1000 })}${field('openingMonths', 'Lịch sử: số tháng đã phân bổ', 'number', 0, { min: 0 })}
    ${field('lostPrice', 'Giá đền bù khi mất', 'number', 0, { min: 0, step: 1000 })}${field('damagePrice', 'Giá đền bù khi hỏng', 'number', 0, { min: 0, step: 1000 })}${field('supplier', 'Nhà cung cấp', 'text', '')}${field('invoice', 'Hóa đơn, hồ sơ mua', 'text', '')}${field('warrantyEnd', 'Bảo hành đến', 'date', '')}
    ${field('paid', 'Mua trực tiếp: đã chi tiền (tạo phiếu chi); bỏ chọn = ghi công nợ nhà cung cấp', 'checkbox', true, { full: 1 })}${accFields()}${photoInput('Ảnh, chứng từ')}</div>${mgr ? '' : '<p class="note">Đề nghị sẽ chờ giám đốc hoặc kế toán duyệt; chỉ phân bổ sau khi duyệt.</p>'}`, f => {
    const q = num(f.qty); if (q <= 0) return 'Số lượng phải lớn hơn 0.'; const [pk, pv] = f.place.split(':'); let value = num(f.value), name = f.name.trim(), item = '', issue = null;
    if (f.src === 'stock') { item = f.item; if (!item) return 'Chọn mã hàng.'; const s0 = S[item] || { qty: 0 }; if (s0.qty < q) return 'Không đủ tồn kho (còn ' + s0.qty + ').'; const uc = Math.round(s0.avg || N.itemOf(db, item).cost || 0); value = uc * q; name = N.itemOf(db, item).name;
      issue = { id: nextId('XC-', db.issues.filter(x => /^XC-\d+$/.test(x.id)), 5), kind: 'CCDC', date: f.useDate || T, unit: pk === 'u' ? pv : '', dept: pk === 'd' ? pv : '', by: '', lines: [[item, q, uc]], user: who() }; }
    else { if (!name) return 'Nhập tên.'; if (value <= 0) return 'Nhập nguyên giá.'; }
    const months = num(f.per) * (f.perUnit === 'y' ? 12 : 1); if (f.method !== 'Một lần' && months < 1) return 'Nhập thời gian phân bổ.';
    if (f.src === 'hist' && (num(f.openingAlloc) > value || num(f.openingMonths) > months)) return 'Số đã phân bổ không được vượt nguyên giá / thời gian.';
    if (f.ownerType === 'Bán cho chủ nhà' && num(f.salePrice) <= 0) return 'Nhập giá bán cho chủ nhà.';
    if (pk === 'd' && f.ownerType !== 'Công ty') return 'Tài sản của chủ nhà phải gắn với căn.';
    if (issue) db.issues.push(issue);
    const t = { id: nextId(f.kind === 'TSCĐ' ? 'TB-' : 'CC-', (db.tools || []).filter(x => x.id.startsWith(f.kind === 'TSCĐ' ? 'TB-' : 'CC-')), 5), kind: f.kind, item, name, qty: q, value, buyDate: f.buyDate, useDate: f.useDate || T, unit: pk === 'u' ? pv : '', dept: pk === 'd' ? pv : '', ownerType: f.ownerType, owner: f.ownerType === 'Công ty' ? 'Công ty' : 'Chủ nhà', bearer: f.ownerType === 'Công ty' ? f.bearer : 'Chủ nhà', method: f.method, allocMonths: f.method === 'Một lần' ? 1 : months, firstMonth: f.firstMonth, lifeMonths: num(f.lifeMonths), lostPrice: num(f.lostPrice) || (item ? +N.itemOf(db, item).lostPrice || 0 : 0), damagePrice: num(f.damagePrice) || (item ? +N.itemOf(db, item).damagePrice || 0 : 0), supplier: f.supplier.trim(), invoice: f.invoice.trim(), warrantyEnd: f.warrantyEnd || '', status: mgr ? 'Đang dùng' : 'Chờ duyệt', photos: photoBuf.slice(), issue: issue ? issue.id : '', user: who(), moves: [], repairs: [] };
    if (f.src === 'hist') { t.openingAlloc = num(f.openingAlloc); t.openingMonths = num(f.openingMonths); t.opening = true; }
    if (f.src === 'buy' && !(f.paid === true || f.paid === 'on')) t.unpaid = true;
    if (f.ownerType === 'Bán cho chủ nhà') t.moves.push({ id: 'M1', date: t.useDate, type: 'Bán cho chủ nhà', price: num(f.salePrice), cost: value, user: who(), note: 'Bán khi mua' });
    db.tools = (db.tools || []).concat([t]);
    if (f.src === 'buy' && mgr && (f.paid === true || f.paid === 'on')) db.ledger.push({ id: nextId('PC-', db.ledger.filter(x => String(x.id).startsWith('PC-'))), date: f.buyDate || T, type: 'chi', amount: value, party: f.supplier.trim() || 'Mua CCDC, tài sản', cat: f.ownerType === 'Mua hộ chủ nhà' ? 'Chi hộ chủ nhà' : 'Công cụ dụng cụ', note: name + ' × ' + q + (f.ownerType === 'Mua hộ chủ nhà' ? ' (mua hộ chủ nhà, phải thu lại)' : ''), ref: 'cc:' + t.id, method: f.account === 'Quỹ tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản', account: f.account, doc: f.doc.trim() });
    const asset = item ? N.itemOf(db, item).asset : '';
    if (asset && t.unit && mgr) { if (!(db.unitAssets || []).some(x => x.unit === t.unit && x.asset === asset)) db.unitAssets = (db.unitAssets || []).concat([{ id: 'UA-' + t.unit + '-' + asset, unit: t.unit, asset, initialQty: 0, owner: t.owner, handoverDate: t.useDate }]); db.assetMoves = (db.assetMoves || []).concat([{ id: nextId('CT-', db.assetMoves || [], 6), date: t.useDate, unit: t.unit, asset, type: 'Cấp thêm', qty: q, cost: 0, note: 'Cấp từ kho, ' + t.id, user: who() }]); }
    log(mgr ? 'Đưa CCDC, tài sản vào sử dụng' : 'Đề nghị đưa CCDC vào sử dụng', t.id + ' · ' + name + ' × ' + q + ' · ' + vnd(value) + ' · ' + (t.unit || t.dept) + ' · ' + t.ownerType); commit('Đã lưu ' + t.id);
  });
}
function toolOpen(id) {
  const t = db.tools.find(x => x.id === id), m = st.month, cost = seeCost() || st.role === 'vh', Sx = N.toolSched(t), mgr = PAYR();
  const rows = Object.keys(Sx).sort().map(k => [fmtM(k), money(Sx[k].cost), Sx[k].loss ? money(Sx[k].loss) : '', money(N.toolAllocated(t, k)), money(N.toolRemain(t, k)), esc(toolPlace(t, k))]);
  const pend = (t.moves || []).filter(e => e.pending);
  modal(t.id + ' · ' + t.name, `<div class="kv"><span>Phân loại / chủ sở hữu</span><b>${esc(toolKind(t))} · ${esc(ownerTypeOf(t))}${ownerTypeOf(t) === 'Công ty' && t.bearer === 'Chủ nhà' ? ' (chủ nhà chịu phân bổ)' : ''}</b><span>Số lượng / nguyên giá</span><span>${t.qty} · ${vnd(N.toolValueAt(t, m))}${t.splits && t.splits.length ? ' (ban đầu ' + vnd(t.value) + ')' : ''}</span><span>Nơi dùng hiện tại</span><span>${esc(toolPlace(t, ym(T)))}</span><span>Mua / đưa vào dùng</span><span>${fmtD(t.buyDate || '')} / ${fmtD(t.useDate || '')} · ${esc(t.firstMonth || 'Tròn tháng')}</span><span>Phân bổ</span><span>${N.toolNoAlloc(t) ? 'Không phân bổ vào công ty' : t.method === 'Một lần' ? 'Một lần' : t.allocMonths + ' tháng'}${t.openingAlloc ? ' · kế thừa ' + vnd(t.openingAlloc) + ' / ' + t.openingMonths + ' tháng' : ''}</span><span>Nhà cung cấp / hóa đơn / bảo hành</span><span>${esc(t.supplier || '')} ${esc(t.invoice || '')} ${t.warrantyEnd ? '· BH đến ' + fmtD(t.warrantyEnd) : ''}</span><span>Đền bù mất / hỏng</span><span>${money(t.lostPrice || 0)} / ${money(t.damagePrice || 0)}</span><span>Tình trạng</span><span>${toolBadge(t)}${t.endDate ? ' từ ' + fmtD(t.endDate) : ''}</span>${t.parent ? `<span>Tách từ</span><span>${esc(t.parent)}</span>` : ''}</div>
    ${cost && rows.length ? sec('Lịch phân bổ / khấu hao', 'Giá trị còn lại sau mỗi tháng; điều chuyển không khởi tạo lại lịch.', table([{ h: 'Tháng' }, { h: 'Phân bổ', n: 1 }, { h: 'Trong đó tổn thất', n: 1 }, { h: 'Lũy kế', n: 1 }, { h: 'Còn lại', n: 1 }, { h: 'Đối tượng chịu' }], rows, { stack: false })) : ''}
    ${sec('Lịch sử điều chuyển, sửa chữa, sự cố', '', table([{ h: 'Ngày' }, { h: 'Nghiệp vụ' }, { h: 'SL', n: 1 }, { h: 'Đến' }, { h: 'Số tiền', n: 1 }, { h: 'Ghi chú' }, { h: 'Người lập' }, { h: '' }], (t.moves || []).concat((t.repairs || []).map(r => ({ ...r, type: 'Sửa chữa', price: r.cost }))).sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(e => [fmtD(e.date), esc(e.type) + (e.pending ? ' <span class="b warn">chờ duyệt</span>' : ''), e.qty || '', esc(e.to ? (e.to.unit ? 'Căn ' + e.to.unit : e.to.dept || 'Kho') : ''), e.price ? money(e.price) : '', esc(e.note || ''), esc(e.user || ''), e.pending && mgr ? `<button class="btn sm" data-act="tm-approve" data-id="${esc(t.id + '|' + e.id)}">Duyệt</button> <button class="btn sm ghost" data-act="tm-reject" data-id="${esc(t.id + '|' + e.id)}">Từ chối</button>` : '']), { empty: 'Chưa có.', stack: false }))}${thumbs(t.photos)}
    <div class="bar">${t.status === 'Chờ duyệt' && mgr ? `<button class="btn" data-act="tool-approve" data-id="${esc(t.id)}">Duyệt đưa vào sử dụng</button>` : ''}${toolLive(t) && canKho() && !pend.length ? `<button class="btn ghost" data-act="tool-move" data-id="${esc(t.id)}">Điều chuyển, sửa chữa, báo mất / hỏng, thanh lý</button>` : ''}</div>`, null);
}
function toolMoveForm(id) {
  const t = db.tools.find(x => x.id === id), mgr = PAYR(), h = N.toolHolder(t, ym(T));
  modal('Chứng từ tài sản ' + t.id, `<div class="fg">${field('type', 'Nghiệp vụ', 'select', '', { options: TMOVES.map(x => opt(x, x)).join('') })}${field('date', 'Ngày', 'date', T)}${field('qty', 'Số lượng (≤ ' + t.qty + '; nhỏ hơn thì tách phần còn lại)', 'number', t.qty, { min: 1, max: t.qty })}
    ${field('to', 'Đến (điều chuyển, cấp)', 'select', '', { options: db.units.filter(u => u.id !== h.unit).map(u => opt('u:' + u.id, 'Căn ' + u.id)).join('') + N.DEPTS_ALL.map(d => opt('d:' + d, 'Bộ phận ' + d)).join('') })}
    ${field('price', 'Số tiền: chi phí sửa chữa / tiền thanh lý thu về / giá bán chủ nhà / chủ nhà bồi thường', 'number', 0, { min: 0, step: 1000 })}${field('repairable', 'Báo hỏng: còn sửa được (tiếp tục phân bổ)', 'checkbox', true)}
    ${field('claim', 'Phiếu bồi thường của khách liên quan', 'select', '', { options: opt('', '— Không —') + (db.claims || []).filter(c => !h.unit || c.unit === h.unit).map(c => opt(c.id, c.id + ' · ' + c.booking)).join('') })}${field('paid', 'Sửa chữa / thanh lý: đã chi, đã thu tiền (tạo phiếu)', 'checkbox', true)}${accFields()}${field('note', 'Ghi chú, lý do', 'text', '', { full: 1 })}</div>
    <p class="mute" style="font-size:12px">Giá trị ban đầu, số đã phân bổ, giá trị còn lại được giữ nguyên khi điều chuyển; từ tháng điều chuyển, chi phí phân bổ tính cho nơi nhận. Mất, thanh lý, bàn giao, bán: giá trị chưa phân bổ ghi tổn thất trong tháng. Giá đền bù của khách độc lập với giá trị còn lại.</p>${mgr ? '' : '<p class="note">Đề nghị sẽ chờ giám đốc hoặc kế toán duyệt.</p>'}`, f => {
    const q = num(f.qty); if (q < 1 || q > t.qty) return 'Số lượng không hợp lệ.'; if (f.date < (t.useDate || '')) return 'Ngày trước ngày đưa vào sử dụng.';
    if (['Chuyển căn', 'Cấp cho căn'].includes(f.type) && !f.to.startsWith('u:')) return 'Chọn căn nhận.'; if (f.type === 'Cấp cho bộ phận' && !f.to.startsWith('d:')) return 'Chọn bộ phận nhận.';
    if (f.type === 'Sửa chữa' && num(f.price) <= 0) return 'Nhập chi phí sửa chữa.'; if (f.type === 'Bán cho chủ nhà' && num(f.price) <= 0) return 'Nhập giá bán.';
    const [pk, pv] = f.to.split(':'), e = { id: 'M' + ((t.moves || []).length + (t.repairs || []).length + 1) + '-' + Date.now().toString(36).slice(-4), date: f.date || T, type: f.type, qty: q, price: num(f.price), note: f.note.trim(), user: who(), from: h, claim: f.claim || '', repairable: f.repairable === true || f.repairable === 'on', paidNow: f.paid === true || f.paid === 'on', account: f.account, doc: f.doc.trim() };
    if (['Chuyển căn', 'Cấp cho căn', 'Cấp cho bộ phận'].includes(f.type)) e.to = { unit: pk === 'u' ? pv : '', dept: pk === 'd' ? pv : '' }; if (f.type === 'Thu hồi về kho') e.to = { unit: '', dept: 'Kho' };
    if (!mgr) { e.pending = true; t.moves = (t.moves || []).concat([e]); log('Đề nghị chứng từ tài sản', t.id + ' · ' + f.type); return commit('Đã gửi đề nghị, chờ duyệt'); }
    applyToolMove(t, e); commit(t.id + ': ' + f.type);
  });
}
function applyToolMove(t, e) { // ghi nhận hiệu lực một chứng từ tài sản (đã duyệt)
  delete e.pending; let tgt = t;
  if (e.type !== 'Sửa chữa' && e.qty && e.qty < t.qty) { // tách phần số lượng bị ảnh hưởng, mang theo số đã phân bổ tương ứng
    const m = ym(e.date), pm = ym(N.addMonths(m + '-01', -1)), V = N.toolValueAt(t, pm), v = Math.round(V * e.qty / t.qty), alloc = N.toolAllocated(t, pm), carried = V ? Math.round(alloc * v / V) : 0;
    const st0 = N.toolSched(t); let usedM = +t.openingMonths || 0; for (const k in st0) if (k <= pm) usedM++;
    const child = { ...JSON.parse(JSON.stringify(t)), id: nextId(t.id.slice(0, 3), db.tools.filter(x => x.id.startsWith(t.id.slice(0, 3))), 5), qty: e.qty, value: v, openingAlloc: carried, openingMonths: Math.min(+t.allocMonths || 1, usedM), useDate: m + '-01', firstMonth: 'Tròn tháng', splits: [], moves: [], repairs: [], origin: N.toolHolder(t, pm), parent: t.id, opening: true, issue: '', status: 'Đang dùng', endDate: '' };
    t.splits = (t.splits || []).concat([{ date: m + '-01', qty: e.qty, value: v, carried, child: child.id }]); t.qty -= e.qty; db.tools.push(child); tgt = child;
    t.moves = (t.moves || []).filter(x => x.id !== e.id).concat([{ ...e, type: 'Tách ' + e.qty + ' sang ' + child.id + ' (' + e.type + ')', to: undefined, price: 0 }]);
  } else t.moves = (t.moves || []).filter(x => x.id !== e.id);
  if (!tgt.origin) tgt.origin = { unit: tgt.unit || '', dept: tgt.dept || '' };
  const unitOf = (tgt.origin && N.toolHolder(tgt, ym(e.date)).unit) || '';
  if (e.type === 'Sửa chữa') { tgt.repairs = (tgt.repairs || []).concat([{ id: e.id, date: e.date, cost: e.price, note: e.note, user: e.user }]); if (tgt.status === 'Hỏng chờ sửa') tgt.status = 'Đang dùng';
    if (e.paidNow && e.price) db.ledger.push({ id: nextId('PC-', db.ledger.filter(x => String(x.id).startsWith('PC-'))), date: e.date, type: 'chi', amount: e.price, party: 'Sửa chữa ' + tgt.name, cat: 'Bảo trì', note: 'Sửa chữa ' + tgt.id + (e.note ? ' · ' + e.note : ''), ref: unitOf || '', method: e.account === 'Quỹ tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản', account: e.account, doc: e.doc || '' });
  } else {
    tgt.moves = (tgt.moves || []).concat([e]);
    if (e.type === 'Báo hỏng') { if (e.repairable) tgt.status = 'Hỏng chờ sửa'; else { tgt.status = 'Hỏng'; tgt.endDate = e.date; } }
    if (TM_END[e.type]) { tgt.status = TM_END[e.type]; tgt.endDate = e.date; }
    if (e.type === 'Thu hồi về kho') tgt.status = 'Trong kho'; if (e.to && e.type !== 'Thu hồi về kho' && tgt.status === 'Trong kho') tgt.status = 'Đang dùng';
    if (e.type === 'Thanh lý' && e.price && e.paidNow) db.ledger.push({ id: nextId('PT-', db.ledger.filter(x => String(x.id).startsWith('PT-'))), date: e.date, type: 'thu', amount: e.price, party: 'Thanh lý ' + tgt.name, cat: 'Thanh lý tài sản', note: tgt.id, ref: 'cc:' + tgt.id, method: e.account === 'Quỹ tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản', account: e.account, doc: e.doc || '' });
  }
  tgt.history = (tgt.history || []).concat([{ at: new Date().toISOString(), user: who(), action: e.type }]);
  log('Chứng từ tài sản', tgt.id + ' · ' + e.type + (e.qty ? ' × ' + e.qty : '') + (e.price ? ' · ' + vnd(e.price) : ''));
}
function khSchedule(kind) {
  const ms = monthRange(st.filter.kpa || st.month.slice(0, 4) + '-01', ym(N.addMonths((st.filter.kpa || st.month.slice(0, 4) + '-01') + '-01', 11))), list = (db.tools || []).filter(t => toolKind(t) === kind && !N.toolNoAlloc(t) && t.status !== 'Chờ duyệt');
  const by = {}; for (const t of list) for (const m of ms) { const p = toolPlace(t, m); by[p] = by[p] || {}; by[p][m] = (by[p][m] || 0) + N.toolCost(t, m); }
  rx((kind === 'CCDC' ? 'Lịch phân bổ CCDC ' : 'Lịch khấu hao ') + ms[0], [['Mã', 'Tên', 'Nguyên giá', ...ms, 'Còn lại cuối kỳ'], ...list.map(t => [t.id, t.name, N.toolValueAt(t, ms[11]), ...ms.map(m => N.toolCost(t, m)), N.toolRemain(t, ms[11])])]);
  return `<div class="bar"><label class="f"><span>Từ tháng</span><input type="month" id="kpa" value="${ms[0]}"></label><p class="sp mute" style="margin:0;font-size:12px">${kind === 'CCDC' ? 'Lịch phân bổ' : 'Lịch khấu hao'} 12 tháng, đường thẳng trên giá trị còn lại. Tổng phân bổ không vượt nguyên giá; khi chuyển năm tài chính không khởi tạo lại lịch.</p></div>
  ${sec('Theo nơi chịu chi phí', '', table([{ h: 'Đối tượng' }, ...ms.map(m => ({ h: m.slice(5) + '/' + m.slice(2, 4), n: 1 })), { h: 'Cộng', n: 1 }], Object.entries(by).map(([p, o]) => [esc(p), ...ms.map(m => money(o[m] || 0)), '<b>' + money(ms.reduce((a, m) => a + (o[m] || 0), 0)) + '</b>']), { stack: false }))}
  ${table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Nguyên giá', n: 1 }, ...ms.map(m => ({ h: m.slice(5) + '/' + m.slice(2, 4), n: 1 })), { h: 'Còn lại', n: 1 }], list.map(t => Object.assign([esc(t.id), esc(t.name), money(N.toolValueAt(t, ms[11])), ...ms.map(m => { const v = N.toolCost(t, m), l = N.toolLoss(t, m); return v ? money(v) + (l ? '<br><span class="neg" style="font-size:11px">tổn thất</span>' : '') : '<span class="mute">·</span>'; }), money(N.toolRemain(t, ms[11]))], { _click: 'tool-open', _id: t.id })), { stack: false, empty: 'Chưa có.' })}`;
}
function khMoves() {
  const rows = []; for (const t of db.tools || []) for (const e of t.moves || []) rows.push({ t, e }); rows.sort((a, b) => (b.e.date || '').localeCompare(a.e.date || ''));
  rx('Điều chuyển, thu hồi', [['Ngày', 'Mã', 'Tên', 'Nghiệp vụ', 'SL', 'Từ', 'Đến', 'Ghi chú', 'Người lập', 'Trạng thái'], ...rows.map(({ t, e }) => [e.date, t.id, t.name, e.type, e.qty || '', e.from ? (e.from.unit || e.from.dept || 'Kho') : '', e.to ? (e.to.unit || e.to.dept || 'Kho') : '', e.note || '', e.user || '', e.pending ? 'Chờ duyệt' : 'Đã ghi'])]);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Cấp CCDC cho căn, cấp tài sản cho bộ phận, chuyển giữa các căn, thu hồi về kho, bàn giao chủ nhà, thanh lý, báo mất, báo hỏng. Chọn tài sản trong tab 6 hoặc 7 để lập chứng từ. Khi thanh lý hợp đồng thuê, mở hợp đồng để xử lý tài sản của căn.</p>${PAYR() ? '<button class="btn ghost" data-act="ct-assets">Tài sản khi thanh lý hợp đồng thuê</button>' : ''}</div>
  ${table([{ h: 'Ngày' }, { h: 'Tài sản' }, { h: 'Nghiệp vụ' }, { h: 'SL', n: 1 }, { h: 'Từ' }, { h: 'Đến' }, { h: 'Số tiền', n: 1 }, { h: 'Ghi chú' }, { h: 'Người lập' }], rows.slice(0, 300).map(({ t, e }) => Object.assign([fmtD(e.date), esc(t.id + ' · ' + t.name), esc(e.type) + (e.pending ? ' <span class="b warn">chờ duyệt</span>' : ''), e.qty || '', esc(e.from ? (e.from.unit ? 'Căn ' + e.from.unit : e.from.dept || 'Kho') : ''), esc(e.to ? (e.to.unit ? 'Căn ' + e.to.unit : e.to.dept || 'Kho') : ''), e.price ? money(e.price) : '', esc(e.note || ''), esc(e.user || '')], { _click: 'tool-open', _id: t.id })), { empty: 'Chưa có chứng từ.' })}`;
}
function contractAssets(cid) {
  const c = db.contracts.find(x => x.id === cid) || db.contracts[0], m = ym(T), list = (db.tools || []).filter(t => toolLive(t) && N.toolHolder(t, m).unit === c.unit);
  const acts = ['Giữ nguyên', 'Thu hồi về kho', 'Chuyển căn', 'Thanh lý', 'Bàn giao chủ nhà', 'Báo mất'];
  modal('Tài sản khi thanh lý hợp đồng ' + c.id + ' · căn ' + c.unit, `<div class="fg">${field('cid', 'Hợp đồng', 'select', '', { options: db.contracts.map(x => opt(x.id, x.id + ' · ' + x.unit + ' · hết hạn ' + fmtD(x.end), c.id)).join('') })}${field('date', 'Ngày xử lý', 'date', c.end < T ? T : c.end)}</div>
    <p class="mute" style="font-size:12px">Không mặc định giá trị chưa phân bổ là khoản chủ nhà phải bồi thường. Chỉ nhập số tiền chủ nhà bồi thường khi có thỏa thuận; tài sản không thu hồi được ghi tổn thất khi duyệt.</p>
    ${table([{ h: 'Tài sản' }, { h: 'Chủ sở hữu' }, { h: 'Nguyên giá', n: 1 }, { h: 'Đã phân bổ', n: 1 }, { h: 'Chưa phân bổ', n: 1 }, { h: 'Tình trạng' }, { h: 'Xử lý' }, { h: 'Căn nhận' }, { h: 'Số tiền thu (thanh lý / chủ nhà bồi thường)' }], list.map(t => [esc(t.id + ' · ' + t.name + ' × ' + t.qty), esc(ownerTypeOf(t)), money(N.toolValueAt(t, m)), money(N.toolAllocated(t, m)), money(N.toolRemain(t, m)), esc(t.status), `<select name="a_${esc(t.id)}">${acts.map(a => opt(a, a, ownerTypeOf(t) !== 'Công ty' ? 'Giữ nguyên' : '')).join('')}</select>`, `<select name="u_${esc(t.id)}">${db.units.filter(u => u.id !== c.unit).map(u => opt(u.id, u.id)).join('')}</select>`, `<input type="number" min="0" step="1000" name="p_${esc(t.id)}" value="0" style="width:120px">`]), { stack: false, empty: 'Căn không có CCDC, tài sản đang theo dõi.' })}`, f => {
    if (f.cid !== c.id) { setTimeout(() => contractAssets(f.cid)); return; }
    let n = 0; for (const t of list) { const a = f['a_' + t.id]; if (!a || a === 'Giữ nguyên') continue; const e = { id: 'TL' + Date.now().toString(36) + n, date: f.date || T, type: a, qty: t.qty, price: num(f['p_' + t.id]), note: 'Thanh lý hợp đồng ' + c.id, user: who(), from: N.toolHolder(t, ym(f.date || T)), paidNow: false };
      if (a === 'Chuyển căn') e.to = { unit: f['u_' + t.id], dept: '' }; if (a === 'Thu hồi về kho') e.to = { unit: '', dept: 'Kho' }; applyToolMove(t, e); n++; }
    if (!n) return 'Chưa chọn xử lý tài sản nào.'; commit('Đã xử lý ' + n + ' tài sản của ' + c.unit);
  }, 'Ghi nhận xử lý');
}
function khComp() {
  const its = db.items.map(i => N.itemNorm(i)).filter(i => i.lostPrice || i.damagePrice || i.groups.some(g => 'CD'.includes(g)));
  rx('Bảng giá đền bù', [['Mã', 'Tên', 'Đơn vị', 'Giá đền khi mất', 'Giá đền khi hỏng', 'Nguồn'], ...its.map(i => [i.id, i.name, i.unit, i.lostPrice || 0, i.damagePrice || 0, 'Danh mục vật tư']), ...N.assetsOf(db).map(a => [a.id, a.name, a.unit || '', +a.lostPrice || 0, +a.damagePrice || 0, 'Danh mục tài sản căn hộ'])]);
  return `<p class="mute" style="font-size:13px">Giá đền bù khách phải trả khi làm mất hoặc hỏng; độc lập với giá trị còn lại chưa phân bổ của tài sản. Chỉ giám đốc sửa giá. Khi kiểm tra check-out, phiếu bồi thường tự lấy giá đã áp dụng.</p>
  ${sec('Vật tư, CCDC trong kho', '', table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Đơn vị' }, { h: 'Đền khi mất', n: 1 }, { h: 'Đền khi hỏng', n: 1 }], its.map(i => Object.assign([esc(i.id), esc(i.name), esc(i.unit), money(i.lostPrice || 0), money(i.damagePrice || 0)], st.role === 'gd' ? { _click: 'it-edit', _id: i.id } : {})), { empty: 'Chưa có.' }))}
  ${sec('Danh mục tài sản căn hộ (dùng khi check-in/out)', 'Sửa ở "Tài sản & đồ dùng căn hộ".', table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Đền khi mất', n: 1 }, { h: 'Đền khi hỏng', n: 1 }], N.assetsOf(db).map(a => [esc(a.id), esc(a.name), money(+a.lostPrice || 0), money(+a.damagePrice || 0)]), { empty: 'Chưa có.' }))}`;
}
function khIncidents() {
  const ms = kRange(), inR = d => d && ms.includes(ym(d)), rows = [];
  for (const t of db.tools || []) { for (const e of t.moves || []) if (['Báo hỏng', 'Báo mất', 'Thanh lý', 'Bàn giao chủ nhà', 'Bán cho chủ nhà'].includes(e.type) && inR(e.date)) rows.push({ t, e, loss: N.toolLoss(t, ym(e.date)) }); for (const r of t.repairs || []) if (inR(r.date)) rows.push({ t, e: { ...r, type: 'Sửa chữa', price: r.cost }, loss: 0 }); }
  const ar = ownerAR();
  rx('Sửa chữa, mất, hỏng, thanh lý', [['Ngày', 'Mã', 'Tên', 'Nghiệp vụ', 'SL', 'Số tiền', 'Tổn thất ghi nhận', 'Phiếu bồi thường', 'Ghi chú'], ...rows.map(({ t, e, loss }) => [e.date, t.id, t.name, e.type, e.qty || '', e.price || 0, loss, e.claim || '', e.note || ''])]);
  return `<div class="bar">${kRangeSel()}<p class="sp mute" style="margin:0;font-size:12px">Khách làm mất, hỏng: lập phiếu bồi thường khi check-out (khấu trừ cọc hoặc phải thu thêm), rồi báo mất / hỏng tài sản và liên kết phiếu. Tiền đền bù và giá trị còn lại là hai chỉ tiêu độc lập.</p></div>
  ${table([{ h: 'Ngày' }, { h: 'Tài sản' }, { h: 'Nghiệp vụ' }, { h: 'SL', n: 1 }, { h: 'Số tiền', n: 1 }, { h: 'Tổn thất (giá trị còn lại)', n: 1 }, { h: 'Phiếu bồi thường' }, { h: 'Ghi chú' }], rows.sort((a, b) => b.e.date.localeCompare(a.e.date)).map(({ t, e, loss }) => Object.assign([fmtD(e.date), esc(t.id + ' · ' + t.name), esc(e.type), e.qty || '', e.price ? money(e.price) : '', loss ? `<span class="neg">${money(loss)}</span>` : '', esc(e.claim || ''), esc(e.note || '')], { _click: 'tool-open', _id: t.id })), { empty: 'Không có trong kỳ.' })}
  ${sec('Phải thu chủ nhà từ tài sản', 'Mua hộ chủ nhà, bán tài sản cho chủ nhà, chủ nhà bồi thường khi thanh lý hợp đồng.', table([{ h: 'Ngày' }, { h: 'Căn' }, { h: 'Nội dung' }, { h: 'Phải thu', n: 1 }, { h: 'Đã thu', n: 1 }, { h: 'Còn lại', n: 1 }, { h: '' }], ar.map(r => [fmtD(r.date || ''), esc(r.unit), esc(r.kind + ' · ' + r.t.name), money(r.due), money(r.paid), `<b class="${r.left > 0 ? 'neg' : ''}">${money(r.left)}</b>`, r.left > 0 && PAYR() ? `<button class="btn sm" data-act="oar-pay" data-id="${esc(r.key)}">Ghi thu</button>` : '']), { empty: 'Không có.' }))}`;
}
// ---------- Kiểm kê (mục 13) ----------
const KK_SCOPE = ['Kho tổng', 'Nhóm vật tư', 'Căn hộ', 'Bộ phận', 'Chủ sở hữu tài sản'];
function khStocktake() {
  const list = (db.stocktakes || []).slice().reverse();
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Kiểm kê theo kho tổng, nhóm vật tư, từng căn, bộ phận hoặc chủ sở hữu tài sản. Không sửa trực tiếp số tồn; chênh lệch được điều chỉnh qua phiếu kiểm kê có ảnh, lý do và người duyệt.</p>${canKho() ? '<button class="btn" data-act="kk-new">+ Phiếu kiểm kê</button>' : ''}</div>
  ${table([{ h: 'Phiếu' }, { h: 'Ngày' }, { h: 'Phạm vi' }, { h: 'Số dòng', n: 1 }, { h: 'Chênh lệch', n: 1 }, { h: 'Giá trị điều chỉnh', n: 1 }, { h: 'Người lập / duyệt' }, { h: 'Trạng thái' }], list.map(k => Object.assign([esc(k.id), fmtD(k.date), esc(k.scope + (k.value ? ' · ' + k.value : '')), (k.lines || []).length, (k.lines || []).filter(l => +l.diff).length, k.status === 'Đã duyệt' ? money(-(k.lines || []).reduce((a, l) => a + (l.item ? (+l.diff || 0) * (+l.cost || 0) : 0), 0)) : '—', esc((k.by || '') + (k.approvedBy ? ' / ' + k.approvedBy : '')), `<span class="b ${k.status === 'Đã duyệt' ? 'ok' : k.status === 'Hủy' ? 'mute' : 'warn'}">${esc(k.status)}</span>`], { _click: 'kk-open', _id: k.id })), { empty: 'Chưa có phiếu kiểm kê.' })}`;
}
function kkLines(scope, value) {
  const m = ym(T), S = N.stockAt(db);
  if (scope === 'Kho tổng' || scope === 'Nhóm vật tư') return db.items.map(i => N.itemNorm(i)).filter(i => i.active !== false && (scope === 'Kho tổng' || i.groups.includes(value))).map(i => ({ item: i.id, name: i.name + ' (' + i.unit + ')', sys: (S[i.id] || {}).qty || 0 }));
  return (db.tools || []).filter(t => toolLive(t) && (scope === 'Căn hộ' ? N.toolHolder(t, m).unit === value : scope === 'Bộ phận' ? N.toolHolder(t, m).dept === value : ownerTypeOf(t) === value)).map(t => ({ tool: t.id, name: t.id + ' · ' + t.name + ' · ' + toolPlace(t, m), sys: t.qty }));
}
function kkForm() {
  const sc = st._kkScope || 'Kho tổng', val = st._kkVal || '', opts = sc === 'Nhóm vật tư' ? Object.keys(IG) : sc === 'Căn hộ' ? db.units.map(u => u.id) : sc === 'Bộ phận' ? N.DEPTS_ALL.concat(['Kho']) : sc === 'Chủ sở hữu tài sản' ? N.TOOL_OWNER : [], v = opts.includes(val) ? val : opts[0] || '';
  const L = kkLines(sc, v);
  modal('Phiếu kiểm kê', `<div class="fg"><label>Phạm vi<select id="kkScope">${KK_SCOPE.map(x => opt(x, x, sc)).join('')}</select></label>${opts.length ? `<label>Đối tượng<select id="kkVal">${opts.map(x => opt(x, x, v)).join('')}</select></label>` : '<span></span>'}${field('date', 'Ngày kiểm kê', 'date', T)}${field('by', 'Người kiểm kê', 'text', who())}</div>
    <table class="mini-t"><tr><th>Mã, tên</th><th>Hệ thống</th><th>Thực tế</th><th>Nguyên nhân chênh lệch</th></tr>${L.map((l, k) => `<tr><td>${esc(l.name)}</td><td>${l.sys}</td><td><input type="number" min="0" name="a${k}" value="${l.sys}" style="width:80px"></td><td><input name="r${k}" placeholder="nếu chênh lệch" style="width:180px"></td></tr>`).join('') || '<tr><td colspan="4" class="mute">Không có mã nào trong phạm vi.</td></tr>'}</table>
    <div class="fg">${photoInput('Ảnh biên bản, hiện trạng')}${field('note', 'Ghi chú', 'text', '', { full: 1 })}</div>`, f => {
    if (!L.length) return 'Không có mã nào.'; const lines = L.map((l, k) => ({ ...l, actual: num(f['a' + k]), diff: num(f['a' + k]) - l.sys, reason: (f['r' + k] || '').trim() }));
    const bad = lines.find(l => l.diff && !l.reason); if (bad) return 'Ghi nguyên nhân chênh lệch cho ' + bad.name + '.';
    const k0 = { id: nextId('KK-', db.stocktakes || [], 4), date: f.date || T, scope: sc, value: v, lines, by: f.by || who(), note: f.note.trim(), photos: photoBuf.slice(), status: 'Chờ duyệt', user: who() };
    db.stocktakes = (db.stocktakes || []).concat([k0]); log('Lập phiếu kiểm kê', k0.id + ' · ' + sc + ' ' + v + ' · ' + lines.filter(l => l.diff).length + ' dòng chênh lệch'); commit('Đã lập ' + k0.id + ', chờ duyệt');
  }, 'Lưu phiếu');
  $('kkScope').onchange = e => { st._kkScope = e.target.value; st._kkVal = ''; closeModal(); kkForm(); }; if ($('kkVal')) $('kkVal').onchange = e => { st._kkVal = e.target.value; closeModal(); kkForm(); };
}
function kkOpen(id) {
  const k = db.stocktakes.find(x => x.id === id), S = N.stockAt(db);
  modal('Kiểm kê ' + k.id, `<div class="kv"><span>Ngày / phạm vi</span><b>${fmtD(k.date)} · ${esc(k.scope)} ${esc(k.value || '')}</b><span>Người kiểm kê / duyệt</span><span>${esc(k.by)} / ${esc(k.approvedBy || '—')}</span><span>Trạng thái</span><span>${esc(k.status)}</span></div>
    ${table([{ h: 'Mã, tên' }, { h: 'Hệ thống', n: 1 }, { h: 'Thực tế', n: 1 }, { h: 'Chênh lệch', n: 1 }, { h: 'Giá vốn', n: 1 }, { h: 'Nguyên nhân' }], k.lines.map(l => [esc(l.name), l.sys, l.actual, `<b class="${l.diff < 0 ? 'neg' : l.diff > 0 ? 'pos' : ''}">${l.diff > 0 ? '+' : ''}${l.diff}</b>`, l.item ? money(l.cost != null ? l.cost : Math.round((S[l.item] || {}).avg || 0)) : '', esc(l.reason || '')]), { stack: false })}${thumbs(k.photos)}
    <p class="mute" style="font-size:12px">Khi duyệt: vật tư thiếu ghi chi phí hao hụt (chi phí chung công ty), thừa ghi giảm chi phí, theo giá vốn bình quân tại ngày duyệt. CCDC, tài sản thiếu được ghi báo mất phần thiếu; thừa cần lập hồ sơ nguồn gốc trước khi ghi tăng.</p>
    <div class="bar">${k.status === 'Chờ duyệt' && PAYR() ? `<button class="btn" data-act="kk-approve" data-id="${esc(k.id)}">Duyệt điều chỉnh</button><button class="btn ghost" data-act="kk-cancel" data-id="${esc(k.id)}">Hủy phiếu</button>` : ''}</div>`, null);
}
// ---------- Báo cáo (mục 16, 17) ----------
const KREP = [['nxt', 'Nhập – xuất – tồn kho'], ['vtcan', 'Vật tư tiêu hao từng căn'], ['vtbk', 'Vật tư tiêu hao từng booking'], ['vtnb', 'Vật tư nội bộ, chi phí từng bộ phận'], ['cung', 'Doanh thu, lợi nhuận cung ứng vật tư chủ nhà'], ['cccan', 'Công cụ dụng cụ, tài sản từng căn'], ['pbthang', 'Tổng chi phí phân bổ, khấu hao hàng tháng'], ['conlai', 'Giá trị tài sản còn lại'], ['setup', 'Chi phí đầu tư setup từng căn'], ['von', 'Tổng vốn đã đầu tư trang thiết bị'], ['nam', 'Báo cáo cuối năm tài chính (31/12)']];
function khReports() {
  const r = st.filter.krp || 'nxt', ms = kRange(), a = ms[0], b = ms[ms.length - 1], inR = d => d && ms.includes(ym(d)), unitF = st.filter.kru || '';
  const head = `<div class="bar"><label class="f"><span>Báo cáo</span><select id="krp">${KREP.map(([k, l]) => opt(k, l, r)).join('')}</select></label>${r !== 'nxt' && r !== 'nam' ? kRangeSel() : ''}${['vtcan', 'vtbk', 'cccan'].includes(r) ? `<label class="f"><span>Căn</span><select id="kru">${opt('', 'Tất cả', unitF)}${db.units.map(u => opt(u.id, u.id, unitF)).join('')}</select></label>` : ''}<span class="sp"></span><button class="btn ghost" data-act="go-bc">Lãi lỗ từng căn, toàn công ty →</button></div>`;
  let cols = [], rows = [], name = KREP.find(x => x[0] === r)[1], note = '';
  const guest = db.issues.filter(x => inR(x.date) && N.GUEST_KINDS.includes(x.kind) && (!unitF || x.unit === unitF));
  if (r === 'nxt') return head + khReport();
  if (r === 'vtcan') { cols = ['Căn', 'Hình thức', 'Số phiếu', 'Giá vốn', 'Thu chủ nhà']; rows = db.units.filter(u => !unitF || u.id === unitF).map(u => { const L = guest.filter(x => x.unit === u.id); return [u.id, u.mode, L.length, L.reduce((t, x) => t + N.issueValue(db, x, false), 0), u.mode === 'Công ty thuê' ? 0 : L.reduce((t, x) => t + N.issueValue(db, x, true), 0)]; }).filter(x => x[2]); }
  if (r === 'vtbk') { cols = ['Booking', 'Căn', 'Ngày', 'Vật tư', 'Giá vốn', 'Thu chủ nhà']; rows = guest.filter(x => x.booking).map(x => [x.booking, x.unit, x.date, x.lines.map(l => N.itemOf(db, l[0]).name + ' ' + l[1]).join(', '), N.issueValue(db, x, false), U(x.unit).mode === 'Công ty thuê' ? 0 : N.issueValue(db, x, true)]); note = 'Phiếu cấp không gắn booking không có trong báo cáo này.'; }
  if (r === 'vtnb') { const acc = {}; let company = 0, units = 0, adj = 0; for (const m of ms) { const A = N.suppliesAlloc(db, m); for (const [d, v] of Object.entries(A.dept)) acc[d] = (acc[d] || 0) + v; company += A.company - A.adj; units += A.units; adj += A.adj; } cols = ['Đối tượng', 'Chi phí']; rows = [...Object.entries(acc).map(([d, v]) => ['Bộ phận ' + d, v]), ['Phân bổ vào căn', units], ['Chung công ty', company], ['Hao hụt / thừa kiểm kê', adj]]; }
  if (r === 'cung') { cols = ['Căn', 'Doanh thu cung ứng', 'Giá vốn', 'Lợi nhuận']; rows = db.units.filter(u => u.mode !== 'Công ty thuê').map(u => { const L = guest.filter(x => x.unit === u.id), rv = L.reduce((t, x) => t + N.issueValue(db, x, true), 0), c = L.reduce((t, x) => t + N.issueValue(db, x, false), 0); return [u.id, rv, c, rv - c]; }).filter(x => x[1] || x[2]); }
  if (r === 'cccan') { cols = ['Nơi dùng', 'Mã', 'Tên', 'Loại', 'Chủ sở hữu', 'SL', 'Nguyên giá', 'Đã phân bổ', 'Còn lại', 'Tình trạng']; rows = (db.tools || []).filter(t => toolLive(t) && (!unitF || N.toolHolder(t, b).unit === unitF)).sort((x, y) => toolPlace(x, b).localeCompare(toolPlace(y, b))).map(t => [toolPlace(t, b), t.id, t.name, toolKind(t), ownerTypeOf(t), t.qty, N.toolValueAt(t, b), N.toolAllocated(t, b), N.toolRemain(t, b), t.status]); }
  if (r === 'pbthang') { const y = st.month.slice(0, 4), M = monthRange(y + '-01', y + '-12'); cols = ['Tháng', 'Phân bổ CCDC', 'Khấu hao tài sản', 'Trong đó tổn thất', 'Vật tư nội bộ', 'Tổng']; rows = M.map(m => { const cc = N.toolsCost(db, m, t => toolKind(t) === 'CCDC'), ts = N.toolsCost(db, m, t => toolKind(t) === 'TSCĐ'), l = N.toolsLoss(db, m), nb = N.suppliesAlloc(db, m).total; return [fmtM(m), cc, ts, l, nb, cc + ts + nb]; }); }
  if (r === 'conlai') { const g = {}; for (const t of db.tools || []) if (t.status !== 'Chờ duyệt') { const k = toolKind(t) + ' · ' + ownerTypeOf(t); g[k] = g[k] || [0, 0, 0, 0]; g[k][0] += toolLive(t) ? t.qty : 0; g[k][1] += N.toolValueAt(t, b); g[k][2] += N.toolAllocated(t, b); g[k][3] += N.toolRemain(t, b); } cols = ['Nhóm · chủ sở hữu', 'SL đang dùng', 'Nguyên giá', 'Đã phân bổ, khấu hao', 'Còn lại']; rows = Object.entries(g).map(([k, v]) => [k, ...v]); note = 'Tài sản chủ nhà, mua hộ, bán cho chủ nhà không phân bổ nên giá trị còn lại của công ty bằng 0.'; }
  if (r === 'setup') { cols = ['Căn', 'Chi phí setup khai báo', 'CCDC, tài sản công ty đưa vào căn', 'Đã phân bổ', 'Còn lại']; rows = db.units.map(u => { const L = (db.tools || []).filter(t => ownerTypeOf(t) === 'Công ty' && t.status !== 'Chờ duyệt' && (t.origin ? t.origin.unit : t.unit) === u.id); return [u.id, u.setupCost != null ? u.setupCost : 'Chưa cập nhật', L.reduce((a, t) => a + (+t.value || 0), 0), L.reduce((a, t) => a + N.toolAllocated(t, b), 0), L.reduce((a, t) => a + N.toolRemain(t, b), 0)]; }); }
  if (r === 'von') { const L = (db.tools || []).filter(t => ownerTypeOf(t) === 'Công ty' && t.status !== 'Chờ duyệt' && !t.parent); cols = ['Nhóm', 'Số mã', 'Vốn đầu tư (nguyên giá)', 'Đã trả qua phiếu chi', 'Còn nợ NCC (mua trực tiếp)', 'Xuất từ kho (đã trả qua phiếu nhập)']; rows = ['CCDC', 'TSCĐ'].map(k => { const X = L.filter(t => toolKind(t) === k); return [k, X.length, X.reduce((a, t) => a + (+t.value || 0), 0), X.reduce((a, t) => a + toolPaid(t), 0), X.filter(t => t.unpaid).reduce((a, t) => a + Math.max(0, (+t.value || 0) - toolPaid(t)), 0), X.filter(t => t.item).reduce((a, t) => a + (+t.value || 0), 0)]; }); }
  if (r === 'nam') { const y = st.month.slice(0, 4), e = y + '-12', d = y + '-12-31', S = N.stockAt(db, d), L = (db.tools || []).filter(t => t.status !== 'Chờ duyệt' && (t.useDate || '') <= d), Cm = L.filter(t => toolKind(t) === 'CCDC' && ownerTypeOf(t) === 'Công ty'), Tm = L.filter(t => toolKind(t) === 'TSCĐ' && ownerTypeOf(t) === 'Công ty'), sum = (X, f) => X.reduce((a, t) => a + f(t), 0);
    const ccStock = Object.entries(S).filter(([k]) => (N.itemOf(db, k).groups || []).some(g => 'CD'.includes(g))).reduce((a, [, o]) => a + Math.max(0, o.value), 0), allStock = Object.values(S).reduce((a, o) => a + Math.max(0, o.value), 0), lost = L.filter(t => N.TOOL_END.includes(t.status) && (t.endDate || '').startsWith(y));
    const owe = db.stockIn.filter(r0 => N.receiptOk(r0) && r0.date <= d).reduce((a, r0) => a + Math.max(0, receiptTotal2(r0) - db.ledger.filter(l => l.ref === r0.id && l.date <= d).reduce((s, l) => s + l.amount, 0)), 0) + (db.tools || []).filter(t => t.unpaid && (t.buyDate || '') <= d).reduce((a, t) => a + Math.max(0, t.value - db.ledger.filter(l => l.ref === 'cc:' + t.id && l.type === 'chi' && l.date <= d).reduce((s, l) => s + l.amount, 0)), 0);
    const comp = (db.claims || []).filter(c => N.claimOk(c) && (c.date || '') <= d).reduce((a, c) => a + Math.max(0, N.claimDue ? N.claimDue(db, c) : 0), 0) + ownerAR().filter(x => (x.date || '') <= d).reduce((a, x) => a + Math.max(0, x.left), 0);
    cols = ['Chỉ tiêu tại 31/12/' + y, 'Giá trị']; rows = [['Giá trị vật tư tồn kho (mọi nhóm)', allStock], ['Trong đó CCDC, tài sản chưa cấp phát', ccStock], ['CCDC đang sử dụng (nguyên giá)', sum(Cm.filter(t => !N.TOOL_END.includes(t.status) || (t.endDate || '') > d), t => N.toolValueAt(t, e))], ['CCDC đã phân bổ lũy kế', sum(Cm, t => N.toolAllocated(t, e))], ['CCDC chưa phân bổ (chuyển sang năm sau)', sum(Cm, t => N.toolRemain(t, e))], ['Nguyên giá tài sản', sum(Tm.filter(t => !N.TOOL_END.includes(t.status) || (t.endDate || '') > d), t => N.toolValueAt(t, e))], ['Giá trị đã khấu hao lũy kế', sum(Tm, t => N.toolAllocated(t, e))], ['Giá trị còn lại tài sản (chuyển sang năm sau)', sum(Tm, t => N.toolRemain(t, e))], ['Tài sản mất, hỏng, thanh lý trong năm (số mã)', lost.length], ['Tổn thất tài sản ghi nhận trong năm', monthRange(y + '-01', e).reduce((a, m) => a + N.toolsLoss(db, m), 0)], ['Công nợ nhà cung cấp', owe], ['Công nợ đền bù, phải thu chủ nhà còn lại', comp], ['Tổng giá trị chuyển tiếp sang năm sau', allStock + sum(Cm, t => N.toolRemain(t, e)) + sum(Tm, t => N.toolRemain(t, e))]];
    note = 'Lịch phân bổ tiếp tục sang năm mới từ giá trị còn lại; không khởi tạo lại. Tài sản còn sử dụng vẫn có trong kiểm kê dù đã phân bổ hết.'; }
  rx(name + ' ' + (r === 'nam' ? st.month.slice(0, 4) : a + (b !== a ? '→' + b : '')), [cols, ...rows]);
  const money0 = v => typeof v === 'number' ? money(v) : esc(String(v));
  return head + (note ? `<p class="mute" style="font-size:12px">${esc(note)}</p>` : '') + table(cols.map((h, i) => ({ h, n: rows.some(x => typeof x[i] === 'number') ? 1 : 0 })), rows.map(x => x.map((v, i) => typeof v === 'number' && !/^(SL|Số)/.test(cols[i]) ? money0(v) : esc(String(v)))), { empty: 'Không có dữ liệu trong kỳ.' });
}

// ================= PHỤ THU & DỊCH VỤ PHÁT SINH =================
const surCat = () => N.surchargesOf(db).map(N.surNorm);
const surPriceFor = (s, group) => { const p = s.prices || {}; return group === 'ctv' ? +p.ctv || +s.price || 0 : group === 'dt' ? +p.dl || +s.price || 0 : +p.le || +s.price || 0; };
const surSeasonOk = (s, d) => !s.season || s.season === 'Tất cả' || (s.season === 'Cao điểm' ? N.isPeak(d) : s.season === 'Thấp điểm' ? !N.isPeak(d) : true);
const surValid = (s, d) => s.active !== false && (!s.from || d >= s.from) && (!s.to || d <= s.to) && surSeasonOk(s, d);
const surScopeOk = (s, it) => !s.scope || String(s.scope).split(',').map(x => x.trim()).filter(Boolean).some(x => it && (x === it.unit || x === it.product));
const unitPol = u => ({ stdAdults: 2, stdChildren: 0, maxGuests: u.guests || 2, checkIn: '14:00', checkOut: '12:00', freeMin: 30, hourPrice: 100000, rounding: 'Làm tròn lên giờ', halfDayHours: 4, halfDayPct: 50, fullDayHours: 8, extraAdult: 0, kids: '', ...(u.policy || {}) });
const SUR_ST = { 'Hiệu lực': 'ok', 'Chờ duyệt': 'warn', 'Hủy': 'mute' };
const surLinePaid = (b, l) => (b.payments || []).filter(p => p.line === l.id).reduce((t, p) => t + p.amount, 0);
const surCollected = (b, l) => N.roomBalance(b) >= 0 ? +l.amount || 0 : Math.max(0, surLinePaid(b, l)); // roomBalance ≥ 0: khách đã trả đủ
const surRefOpts = (items, sel) => items.map((i, k) => opt(String(i.uid != null ? i.uid : k), i.kind === 'room' ? 'Căn ' + i.unit : 'Vé ' + ((db.ticketProducts.find(p => p.id === i.product) || {}).name || '').split(' — ')[0], sel)).join('');
// Hàng nhập phụ thu dùng chung cho form booking và form thêm phụ thu
function surRow(k, items, group, pre = {}) {
  const cat = surCat().filter(s => s.active !== false), sel = pre.code || '', s = cat.find(x => x.id === sel);
  const fields = s ? N.SUR_UNITS[s.unit] || ['qty'] : sel === '__custom' ? N.SUR_UNITS[pre.unit] || ['qty'] : ['qty'];
  return `<div class="sur-row" data-k="${k}" style="border:1px solid var(--line);border-radius:10px;padding:8px;margin:6px 0"><div class="fg">
    <label>Phụ thu<select name="s${k}_code" data-surk="${k}">${opt('', '— Chọn —', sel)}${N.SUR_GROUPS.map(g => `<optgroup label="${g}">${cat.filter(x => x.group === g).map(x => opt(x.id, x.name + ' (' + x.unit + ')', sel)).join('')}</optgroup>`).join('')}${opt('__custom', 'Khoản ngoài danh mục…', sel)}</select></label>
    <label>Thuộc sản phẩm<select name="s${k}_ref">${surRefOpts(items, pre.ref)}</select></label>
    <label>Ngày phát sinh<input type="date" name="s${k}_date" value="${esc(pre.date || (items.find(i => String(i.uid) === String(pre.ref)) || items[0] || {}).from || (items[0] || {}).date || T)}"></label>
    ${sel === '__custom' ? `<label>Tên khoản<input name="s${k}_name" value="${esc(pre.name || '')}"></label><label>Đơn vị tính<select name="s${k}_unit" data-surk="${k}">${Object.keys(N.SUR_UNITS).map(u => opt(u, u, pre.unit || 'Lần')).join('')}</select></label>` : ''}
    ${fields.map(fk => `<label>${N.SUR_FIELDS[fk]}<input type="number" min="0" step="${fk === 'hours' ? '0.5' : '1'}" name="s${k}_${fk}" value="${pre[fk] != null ? pre[fk] : 1}"></label>`).join('')}
    <label>Đơn giá bán<input type="number" min="0" step="1000" name="s${k}_price" value="${pre.price != null ? pre.price : s ? surPriceFor(s, group) : 0}"></label>
    ${st.role === 'ctv' ? '' : `<label>Giá vốn / đơn vị<input type="number" min="0" step="1000" name="s${k}_cost" value="${pre.cost != null ? pre.cost : s ? s.cost : 0}"></label><label>Bên được hưởng<select name="s${k}_ben">${N.SUR_BENEFIT.map(x => opt(x, x, pre.beneficiary || (s ? s.beneficiary : 'Công ty'))).join('')}</select></label><label>Bên chịu chi phí<select name="s${k}_bear">${N.SUR_BEARER.map(x => opt(x, x, pre.bearer || (s ? s.bearer : 'Không phát sinh chi phí riêng'))).join('')}</select></label>`}
    <label>Ghi chú / lý do<input name="s${k}_note" value="${esc(pre.note || '')}"></label></div></div>`;
}
function surReadRows(f, n, items, group) { // đọc các dòng phụ thu từ form; trả về { lines, err }
  const cat = surCat(), out = [];
  for (let k = 0; k < n; k++) { const code = f['s' + k + '_code']; if (!code) continue; const s = cat.find(x => x.id === code), custom = code === '__custom';
    const l = { id: 'PS' + Date.now().toString(36) + k, code: custom ? '' : code, name: custom ? String(f['s' + k + '_name'] || '').trim() : s.name, group: custom ? 'Lưu trú' : s.group, unit: custom ? f['s' + k + '_unit'] || 'Lần' : s.unit, ref: f['s' + k + '_ref'], date: f['s' + k + '_date'] || T, price: num(f['s' + k + '_price']), cost: num(f['s' + k + '_cost']), beneficiary: f['s' + k + '_ben'] || (s ? s.beneficiary : 'Công ty'), bearer: f['s' + k + '_bear'] || (s ? s.bearer : 'Không phát sinh chi phí riêng'), note: String(f['s' + k + '_note'] || '').trim(), offList: custom, supplier: s ? s.supplier || '' : '', commission: s ? !!s.commission : false };
    for (const fk of N.SUR_UNITS[l.unit] || ['qty']) l[fk] = num(f['s' + k + '_' + fk]);
    if (custom && !l.name) return { err: 'Nhập tên khoản phụ thu ngoài danh mục.' }; if (custom && !l.note) return { err: 'Ghi lý do phát sinh khoản ngoài danh mục.' };
    if (N.surFactor(l) <= 0) return { err: 'Số lượng phụ thu "' + l.name + '" phải lớn hơn 0.' };
    const it = items.find((i, kk) => String(i.uid != null ? i.uid : kk) === String(l.ref)); if (s && !surScopeOk(s, it)) return { err: '"' + l.name + '" không áp dụng cho sản phẩm đã chọn.' };
    if (s && it && it.kind === 'ticket' && s.group !== 'Du thuyền') return { err: '"' + l.name + '" là phụ thu lưu trú, không gắn vào vé.' };
    if (s && !surValid(s, l.date)) return { err: '"' + l.name + '" không áp dụng vào ngày ' + fmtD(l.date) + ' (thời gian, mùa áp dụng).' };
    l.catalogPrice = s ? surPriceFor(s, group) : null; l.amount = N.surCalc(l);
    const over = custom || (s && l.price !== l.catalogPrice); l.status = over && st.role !== 'gd' ? 'Chờ duyệt' : 'Hiệu lực'; l.createdBy = who() || ROLES[st.role]; l.createdAt = new Date().toISOString(); l.priceVersion = s ? { id: s.id, price: l.catalogPrice, cost: s.cost, at: T } : null;
    l.history = [{ at: l.createdAt, user: l.createdBy, action: 'Tạo' + (l.status === 'Chờ duyệt' ? ', chờ duyệt giá ngoài chính sách' : '') }]; out.push(l); }
  return { lines: out };
}
function surWire(container, items, group, count) { // gắn sự kiện đổi loại phụ thu / đơn vị → vẽ lại dòng
  const box = $(container); if (!box) return;
  box.onchange = e => { const k = e.target.dataset && e.target.dataset.surk; if (k == null) return; const f = Object.fromEntries(new FormData($('sheet'))), pre = { code: f['s' + k + '_code'], ref: f['s' + k + '_ref'], date: f['s' + k + '_date'], unit: f['s' + k + '_unit'], name: f['s' + k + '_name'], note: f['s' + k + '_note'] };
    const row = box.querySelector(`.sur-row[data-k="${k}"]`); const tmp = document.createElement('div'); tmp.innerHTML = surRow(+k, items(), group(), pre); row.replaceWith(tmp.firstElementChild); $('sheet').dispatchEvent(new Event('input')); };
}
function surLineForm(bid, pre = {}) {
  const b = db.bookings.find(x => x.id === bid); st._surN = 1;
  modal('Thêm phụ thu · ' + b.id, `<p class="mute" style="font-size:12px">Phụ thu phát sinh khi xác nhận đặt, check-in, đang lưu trú, check-out hoặc đối soát nhà cung cấp; không cần tạo booking mới. Giá ngoài chính sách cần giám đốc duyệt.</p><div id="surBox">${surRow(0, b.items, b.group, pre)}</div><div class="quote" id="surQ"></div>`, f => {
    const r = surReadRows(f, 1, b.items, b.group); if (r.err) return r.err; if (!r.lines.length) return 'Chọn khoản phụ thu.';
    b.surcharges = (b.surcharges || []).concat(r.lines); log('Thêm phụ thu', b.id + ' · ' + r.lines.map(l => l.name + ' ' + vnd(l.amount) + (l.status === 'Chờ duyệt' ? ' (chờ duyệt)' : '')).join(', ')); commit('Đã thêm phụ thu vào ' + b.id);
  }, 'Thêm');
  const upd = () => { const f = Object.fromEntries(new FormData($('sheet'))), r = surReadRows(f, 1, b.items, b.group); $('surQ').innerHTML = r.err ? `<span class="neg">${esc(r.err)}</span>` : r.lines.map(l => `${esc(l.name)}: ${l.unit} × ${N.surFactor(l)} × ${money(l.price)} = <b>${vnd(l.amount)}</b>${l.status === 'Chờ duyệt' ? ' <span class="b warn">cần duyệt</span>' : ''}`).join('<br>') || ''; };
  $('sheet').oninput = upd; surWire('surBox', () => b.items, () => b.group); upd();
}
function surSection(b) {
  const L = b.surcharges || [];
  if (!L.length && st.role === 'ctv') return '';
  return `<h3 style="font-size:15px;margin:14px 0 6px">Phụ thu & dịch vụ bổ sung</h3>${table([{ h: 'Ngày' }, { h: 'Khoản' }, { h: 'Sản phẩm' }, { h: 'Cách tính' }, { h: 'Thành tiền', n: 1 }, ...(seeCost() ? [{ h: 'Giá vốn', n: 1 }] : []), { h: 'Bên hưởng' }, { h: 'Đã thu riêng', n: 1 }, { h: 'Trạng thái' }, { h: '' }],
    L.map(l => { const it = b.items.find((i, k) => String(i.uid != null ? i.uid : k) === String(l.ref)); return [fmtD(l.date), esc(l.name) + (l.offList ? ' <span class="b mute">ngoài danh mục</span>' : ''), esc(it ? (it.kind === 'room' ? it.unit : 'Vé') : ''), esc((N.SUR_UNITS[l.unit] || ['qty']).map(k => l[k]).join(' × ') + ' ' + l.unit + ' × ' + money(l.price) + (l.discount ? ' − ' + money(l.discount) : '')), money(N.surOk(l) ? l.amount : 0), ...(seeCost() ? [money(N.surCostOf(l))] : []), esc(l.beneficiary), money(surLinePaid(b, l)), `<span class="b ${SUR_ST[l.status || 'Hiệu lực']}">${esc(l.status || 'Hiệu lực')}</span>`,
      st.role === 'ctv' ? '' : [l.status === 'Chờ duyệt' && st.role === 'gd' ? `<button class="btn sm" data-act="sur-approve" data-id="${esc(b.id + '|' + l.id)}">Duyệt</button>` : '', N.surOk(l) && N.isActive(b) ? `<button class="btn sm ghost" data-act="sur-pay" data-id="${esc(b.id + '|' + l.id)}">Thu riêng</button>` : '', N.surOk(l) && canKho() ? `<button class="btn sm ghost" data-act="sur-issue" data-id="${esc(b.id + '|' + l.id)}">Cấp vật tư</button>` : '', l.status !== 'Hủy' && PAYR() ? `<button class="btn sm ghost" data-act="sur-cancel" data-id="${esc(b.id + '|' + l.id)}">Hủy</button>` : ''].join(' ')]; }), { stack: false, empty: 'Chưa có phụ thu.' })}
    ${st.role !== 'ctv' && N.isActive(b) ? `<div class="bar"><span class="sp"></span><button class="btn ghost" data-act="sur-add" data-id="${esc(b.id)}">+ Thêm phụ thu</button></div>` : ''}`;
}
function surCancelForm(bid, lid) {
  const b = db.bookings.find(x => x.id === bid), l = b.surcharges.find(x => x.id === lid), paid = surLinePaid(b, l);
  modal('Hủy phụ thu · ' + l.name, `<p>Thành tiền ${vnd(l.amount)} · đã thu riêng ${vnd(paid)}. Hủy từng khoản không cần hủy cả booking; lịch sử được giữ lại.</p><div class="fg">${field('reason', 'Lý do', 'text', '', { req: 1, full: 1 })}${field('refund', 'Số tiền hoàn khách (đã thu riêng)', 'number', paid, { min: 0, max: paid, step: 1000 })}${field('unrec', 'Chi phí không thu hồi được (nhà cung cấp không hoàn)', 'number', 0, { min: 0, step: 1000 })}${paid ? accFields() : ''}</div>`, f => {
    if (!f.reason.trim()) return 'Nhập lý do.'; const rf = num(f.refund); if (rf > paid) return 'Số hoàn vượt số đã thu riêng.';
    l.status = 'Hủy'; l.cancel = { date: T, reason: f.reason.trim(), refund: rf, unrecovered: num(f.unrec), by: who() }; l.history = (l.history || []).concat([{ at: new Date().toISOString(), user: who(), action: 'Hủy: ' + f.reason.trim() }]);
    if (num(f.unrec)) { l.amount = 0; l.cost = 0; } // chi phí không hoàn ghi riêng
    if (num(f.unrec)) db.ledger.push({ id: nextId('PC-', db.ledger.filter(x => String(x.id).startsWith('PC-'))), date: T, type: 'chi', amount: num(f.unrec), party: l.supplier || 'Nhà cung cấp', cat: 'Chi phí khác', note: 'Chi phí phụ thu không hoàn · ' + b.id + ' · ' + l.name, ref: (b.items.find(i => i.kind === 'room') || {}).unit || '', method: 'Chuyển khoản', account: 'Ngân hàng', doc: '', accrual: true });
    if (rf > 0) b.payments.push(newPay('room', -rf, f, 'Hoàn phụ thu ' + l.name, { line: l.id, refund: true }));
    log('Hủy phụ thu', b.id + ' · ' + l.name + (rf ? ' · hoàn ' + vnd(rf) : '')); commit('Đã hủy phụ thu');
  }, 'Hủy khoản');
}
V['phu-thu'] = () => {
  const tabs = [['dm', 'Danh mục phụ thu & dịch vụ'], ['ps', 'Phụ thu phát sinh'], ['bc', 'Báo cáo phụ thu'], ['cs', 'Chính sách số người, quá giờ']];
  const tab = st.filter.ptt || 'dm'; st._rx = null;
  const body = ({ dm: ptCatalog, ps: ptLines, bc: ptReport, cs: ptPolicy })[tab]();
  return `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="pt-tab" data-id="${k}">${l}</button>`).join('')}</div>` + (st._rx ? rxBar() : '') + body;
};
function ptCatalog() {
  const L = surCat(), g = st.filter.ptg || '';
  rx('Danh mục phụ thu', [['Mã', 'Tên', 'Nhóm', 'Áp dụng', 'Đơn vị', 'Giá vốn', 'Giá lẻ', 'Giá CTV', 'Giá đại lý', 'Giá thu chủ nhà', 'Mùa', 'Từ', 'Đến', 'Hoa hồng', 'Bên hưởng', 'Bên chịu chi phí', 'Điều kiện', 'Trạng thái'], ...L.map(s => [s.id, s.name, s.group, s.scope || 'Tất cả', s.unit, s.cost, s.prices.le, s.prices.ctv, s.prices.dl, s.prices.owner, s.season, s.from || '', s.to || '', s.commission ? 'Có' : 'Không', s.beneficiary, s.bearer, s.cond || '', s.active === false ? 'Ngừng' : 'Đang dùng'])]);
  return `<div class="bar"><label class="f"><span>Nhóm</span><select id="ptg">${opt('', 'Tất cả', g)}${N.SUR_GROUPS.map(x => opt(x, x, g)).join('')}</select></label><p class="sp mute" style="margin:0;font-size:12px">Công ty tự tạo, sửa, ngừng sử dụng. Đơn giá đã áp dụng được lưu theo từng booking; sửa bảng giá không làm đổi khoản đã xác nhận. Không tính phụ thu lần hai nếu dịch vụ đã gồm trong giá chính.</p>${st.role === 'gd' ? '<button class="btn" data-act="sc-new">+ Mã phụ thu</button>' : ''}</div>
  ${table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Nhóm' }, { h: 'Áp dụng' }, { h: 'Đơn vị' }, ...(seeCost() ? [{ h: 'Giá vốn', n: 1 }] : []), { h: 'Lẻ', n: 1 }, { h: 'CTV', n: 1 }, { h: 'Đại lý', n: 1 }, { h: 'Thu chủ nhà', n: 1 }, { h: 'Mùa, thời gian' }, { h: 'Hoa hồng' }, { h: 'Bên hưởng / chịu phí' }, { h: '' }],
    L.filter(s => !g || s.group === g).map(s => Object.assign([esc(s.id), esc(s.name) + (s.cond ? '<br><span class="mute" style="font-size:11px">' + esc(s.cond) + '</span>' : ''), esc(s.group), esc(s.scope || 'Tất cả'), esc(s.unit), ...(seeCost() ? [money(s.cost)] : []), money(s.prices.le), money(s.prices.ctv), money(s.prices.dl), money(s.prices.owner), esc(s.season + (s.from ? ' · từ ' + fmtD(s.from) : '') + (s.to ? ' đến ' + fmtD(s.to) : '')), s.commission ? 'Có' : 'Không', esc(s.beneficiary + ' / ' + s.bearer), s.active === false ? '<span class="b mute">Ngừng</span>' : '<span class="b ok">Đang dùng</span>'], st.role === 'gd' ? { _click: 'sc-edit', _id: s.id } : {})))}`;
}
function surchargeForm(id) {
  const list = surCat(), s = id ? { ...list.find(x => x.id === id) } : N.surNorm({ id: nextId('PT-', list, 2), name: '', price: 0, unit: 'Lần', cond: '', from: T, to: '', active: true });
  modal(id ? 'Sửa phụ thu ' + id : 'Mã phụ thu mới', `<div class="fg">${field('name', 'Tên phụ thu', 'text', s.name, { req: 1, full: 1 })}${field('group', 'Nhóm sản phẩm áp dụng', 'select', '', { options: N.SUR_GROUPS.map(x => opt(x, x, s.group)).join('') })}${field('scope', 'Mã căn / sản phẩm vé áp dụng (cách nhau dấu phẩy; trống = tất cả)', 'text', s.scope || '')}${field('unit', 'Đơn vị tính', 'select', '', { options: Object.keys(N.SUR_UNITS).map(u => opt(u, u, s.unit)).join('') })}
    ${field('cost', 'Giá vốn / chi phí trả nhà cung cấp (mỗi đơn vị)', 'number', s.cost || 0, { min: 0, step: 1000 })}${field('le', 'Giá bán khách lẻ', 'number', s.prices.le, { min: 0, step: 1000 })}${field('ctv', 'Giá bán cộng tác viên', 'number', s.prices.ctv, { min: 0, step: 1000 })}${field('dl', 'Giá bán đại lý', 'number', s.prices.dl, { min: 0, step: 1000 })}${field('owner', 'Giá thu chủ nhà (nếu có)', 'number', s.prices.owner || 0, { min: 0, step: 1000 })}
    ${field('season', 'Mùa áp dụng', 'select', '', { options: ['Tất cả', 'Cao điểm', 'Thấp điểm', 'Ngày lễ'].map(x => opt(x, x, s.season)).join('') })}${field('from', 'Áp dụng từ', 'date', s.from || '')}${field('to', 'Đến (trống = không hạn)', 'date', s.to || '')}${field('cond', 'Điều kiện áp dụng', 'text', s.cond || '')}
    ${field('beneficiary', 'Bên được hưởng', 'select', '', { options: N.SUR_BENEFIT.map(x => opt(x, x, s.beneficiary)).join('') })}${field('bearer', 'Bên chịu chi phí', 'select', '', { options: N.SUR_BEARER.map(x => opt(x, x, s.bearer)).join('') })}${field('supplier', 'Nhà cung cấp (nếu có)', 'text', s.supplier || '')}${field('commission', 'Có tính hoa hồng', 'checkbox', !!s.commission)}${field('note', 'Ghi chú', 'text', s.note || '')}${field('active', 'Đang sử dụng', 'checkbox', s.active !== false)}</div>`, f => {
    if (!f.name.trim()) return 'Nhập tên.'; const arr = (db.surchargeItems && db.surchargeItems.length) ? db.surchargeItems : JSON.parse(JSON.stringify(N.SURCHARGE_DEFAULT));
    const n = { ...(arr.find(x => x.id === s.id) || {}), id: s.id, name: f.name.trim(), group: f.group, scope: f.scope.trim(), unit: f.unit, cost: num(f.cost), price: num(f.le), prices: { le: num(f.le), ctv: num(f.ctv), dl: num(f.dl), owner: num(f.owner) }, season: f.season, from: f.from, to: f.to, cond: f.cond.trim(), beneficiary: f.beneficiary, bearer: f.bearer, supplier: f.supplier.trim(), commission: !!f.commission, note: f.note.trim(), active: !!f.active, updatedAt: T };
    const k = arr.findIndex(x => x.id === n.id); if (k >= 0) arr[k] = n; else arr.push(n); db.surchargeItems = arr; log('Sửa bảng giá phụ thu', n.id + ' · ' + n.name + ' · ' + vnd(n.price) + '/' + n.unit); commit('Đã lưu ' + n.id);
  });
}
function ptAll() { const out = []; for (const b of db.bookings) for (const l of b.surcharges || []) out.push({ b, l, it: b.items.find((i, k) => String(i.uid != null ? i.uid : k) === String(l.ref)) || b.items[0] }); for (const c of db.claims || []) for (const l of c.surcharges || []) out.push({ b: db.bookings.find(x => x.id === c.booking) || { id: c.booking, items: [], payments: [] }, l: { ...l, id: c.id + ':' + l.item, date: c.date, unit: 'Lần', status: N.claimOk(c) ? 'Hiệu lực' : c.status, beneficiary: 'Công ty', fromClaim: c.id, code: l.item, group: 'Lưu trú' }, it: { kind: 'room', unit: c.unit } }); return out; }
function ptLines() {
  const ms = kRange(), list = ptAll().filter(x => ms.includes(ym(x.l.date || ''))).sort((a, b) => (b.l.date || '').localeCompare(a.l.date || ''));
  rx('Phụ thu phát sinh', [['Ngày', 'Booking', 'Khách', 'Sản phẩm', 'Khoản', 'Đơn vị', 'Hệ số', 'Đơn giá', 'Thành tiền', 'Giá vốn', 'Bên hưởng', 'Trạng thái', 'Người tạo', 'Nguồn'], ...list.map(({ b, l, it }) => [l.date, b.id, b.guest || '', it ? (it.unit || 'Vé') : '', l.name, l.unit, l.fromClaim ? l.qty : N.surFactor(l), l.price, l.amount, l.fromClaim ? 0 : N.surCostOf(l), l.beneficiary, l.status || 'Hiệu lực', l.createdBy || '', l.fromClaim ? 'Phiếu check-out ' + l.fromClaim : 'Booking'])]);
  return `<div class="bar">${kRangeSel()}<p class="sp mute" style="margin:0;font-size:12px">Gồm phụ thu ghi trên booking và phụ thu khấu trừ khi kiểm tra trả phòng (phiếu check-out). Hai nguồn độc lập, không ghi trùng.</p></div>
  ${table([{ h: 'Ngày' }, { h: 'Booking' }, { h: 'Sản phẩm' }, { h: 'Khoản' }, { h: 'Thành tiền', n: 1 }, ...(seeCost() ? [{ h: 'Giá vốn', n: 1 }] : []), { h: 'Bên hưởng' }, { h: 'Trạng thái' }, { h: 'Nguồn' }], list.map(({ b, l, it }) => Object.assign([fmtD(l.date || ''), esc(b.id), esc(it ? (it.kind === 'room' ? it.unit : 'Vé') : ''), esc(l.name), money(l.status === 'Hủy' ? 0 : l.amount), ...(seeCost() ? [money(l.fromClaim ? 0 : N.surCostOf(l))] : []), esc(l.beneficiary || ''), `<span class="b ${SUR_ST[l.status] || 'mute'}">${esc(l.status || 'Hiệu lực')}</span>`, esc(l.fromClaim ? 'Check-out ' + l.fromClaim : 'Booking')], b.items.length ? { _click: 'bk-open', _id: b.id } : {})), { empty: 'Không có phụ thu trong kỳ.' })}`;
}
function ptReport() {
  const ms = kRange(), by = st.filter.ptb || 'name', list = ptAll().filter(x => ms.includes(ym(x.l.date || '')) && x.l.status !== 'Chờ duyệt');
  const keyOf = ({ b, l, it }) => by === 'name' ? l.name : by === 'group' ? (l.group || 'Lưu trú') + (/quá giờ|muộn|sớm/i.test(l.name) ? ' · quá giờ' : /người|trẻ em/i.test(l.name) ? ' · quá số người, trẻ em' : '') : by === 'unit' ? (it && it.kind === 'room' ? it.unit + ' · ' + U(it.unit).type : 'Du thuyền') : by === 'booking' ? b.id : by === 'staff' ? (b.seller ? staffName(b.seller) : l.createdBy || 'Không gắn nhân viên') : by === 'owner' ? (it && it.unit && U(it.unit).mode !== 'Công ty thuê' ? owner(U(it.unit).owner).name : 'Căn công ty thuê / vé') : (l.supplier || 'Không có nhà cung cấp');
  const g = {}; for (const x of list) { const k = keyOf(x), o = g[k] || (g[k] = { n: 0, rev: 0, cost: 0, co: 0, coll: 0, refund: 0 }); const a = x.l.status === 'Hủy' ? 0 : +x.l.amount || 0; o.n++; o.rev += a; o.cost += x.l.fromClaim || x.l.status === 'Hủy' ? 0 : N.surCostOf(x.l); o.co += ['Công ty', 'Chia theo hợp đồng'].includes(x.l.beneficiary) ? a : 0; o.coll += x.l.fromClaim ? a : x.b.items.length ? Math.min(a, surCollected(x.b, x.l)) : 0; o.refund += (x.l.cancel || {}).refund || 0; }
  const rows = Object.entries(g).sort((a, b) => b[1].rev - a[1].rev);
  rx('Báo cáo phụ thu', [['Nhóm', 'Số khoản', 'Doanh thu', 'Giá vốn', 'Lợi nhuận', 'Phần công ty', 'Đã thu', 'Chưa thu', 'Đã hoàn'], ...rows.map(([k, o]) => [k, o.n, o.rev, o.cost, o.rev - o.cost, o.co, o.coll, o.rev - o.coll, o.refund])]);
  const T0 = rows.reduce((t, [, o]) => ({ rev: t.rev + o.rev, cost: t.cost + o.cost, coll: t.coll + o.coll, refund: t.refund + o.refund }), { rev: 0, cost: 0, coll: 0, refund: 0 });
  return `<div class="bar">${kRangeSel()}<label class="f"><span>Theo</span><select id="ptb">${[['name', 'Loại dịch vụ'], ['group', 'Nhóm (lưu trú, du thuyền, quá giờ, quá người)'], ['unit', 'Căn hộ / Villa / du thuyền'], ['booking', 'Booking'], ['staff', 'Nhân viên'], ['owner', 'Chủ nhà'], ['supplier', 'Nhà cung cấp']].map(([k, v]) => opt(k, v, by)).join('')}</select></label></div>
  <div class="kpis">${kpi('Doanh thu phụ thu', tr(T0.rev), list.length + ' khoản', true)}${seeCost() ? kpi('Lợi nhuận gộp', tr(T0.rev - T0.cost), 'giá vốn ' + tr(T0.cost)) : ''}${kpi('Đã thu / chưa thu', tr(T0.coll) + ' / ' + tr(T0.rev - T0.coll), '')}${kpi('Đã hoàn', tr(T0.refund), '')}</div>
  <p class="mute" style="font-size:12px">Lợi nhuận gộp phụ thu = doanh thu thuộc công ty − giá vốn, chi phí trực tiếp. Không mặc định toàn bộ phụ thu là doanh thu công ty: phần chủ nhà, thu hộ nhà cung cấp được tách riêng. "Đã thu": booking đã thanh toán đủ hoặc thu riêng cho khoản đó.</p>
  ${table([{ h: 'Nhóm' }, { h: 'Số khoản', n: 1 }, { h: 'Doanh thu', n: 1 }, ...(seeCost() ? [{ h: 'Giá vốn', n: 1 }, { h: 'Lợi nhuận', n: 1 }] : []), { h: 'Phần công ty', n: 1 }, { h: 'Đã thu', n: 1 }, { h: 'Chưa thu', n: 1 }, { h: 'Đã hoàn', n: 1 }], rows.map(([k, o]) => [esc(k), o.n, money(o.rev), ...(seeCost() ? [money(o.cost), money(o.rev - o.cost)] : []), money(o.co), money(o.coll), money(o.rev - o.coll), money(o.refund)]), { empty: 'Không có dữ liệu.' })}`;
}
function ptPolicy() {
  return `<p class="mute" style="font-size:13px">Tiêu chuẩn số người, chính sách trẻ em và phụ thu quá giờ của từng căn. Khi tạo booking, hệ thống đề xuất phụ thu khi số khách vượt tiêu chuẩn và chặn xác nhận khi vượt sức chứa tối đa; khi trả phòng, đề xuất số giờ quá giờ để nhân viên xác nhận.</p>
  ${table([{ h: 'Căn' }, { h: 'Người lớn / trẻ em tiêu chuẩn' }, { h: 'Tối đa', n: 1 }, { h: 'Phụ thu người lớn thêm / đêm', n: 1 }, { h: 'Chính sách trẻ em' }, { h: 'Nhận / trả phòng' }, { h: 'Miễn phí (phút)', n: 1 }, { h: 'Quá giờ' }], db.units.map(u => { const p = unitPol(u); return Object.assign([esc(u.id) + ' <span class="mute">' + esc(u.type) + '</span>', p.stdAdults + ' / ' + p.stdChildren, p.maxGuests, money(p.extraAdult || 0), esc(p.kids || '—'), p.checkIn + ' / ' + p.checkOut, p.freeMin, esc(money(p.hourPrice) + '/giờ · ' + p.rounding + ' · nửa ngày ' + p.halfDayHours + 'h = ' + p.halfDayPct + '% giá phòng · cả ngày từ ' + p.fullDayHours + 'h')], st.role === 'gd' ? { _click: 'pol-edit', _id: u.id } : {}); }))}`;
}
function polForm(uid) {
  const u = U(uid), p = unitPol(u);
  modal('Chính sách số người, quá giờ · ' + uid, `<div class="fg">${field('stdAdults', 'Số người lớn tiêu chuẩn', 'number', p.stdAdults, { min: 0 })}${field('stdChildren', 'Số trẻ em tiêu chuẩn', 'number', p.stdChildren, { min: 0 })}${field('maxGuests', 'Tổng số khách tối đa', 'number', p.maxGuests, { min: 1 })}${field('extraAdult', 'Phụ thu mỗi người lớn thêm / đêm (0 = theo danh mục PT-03)', 'number', p.extraAdult || 0, { min: 0, step: 10000 })}
    ${field('kids', 'Chính sách trẻ em (nhóm tuổi / chiều cao: miễn phí, phụ thu, tính như người lớn)', 'textarea', p.kids || 'Dưới 6 tuổi: miễn phí; 6–11 tuổi: phụ thu PT-10; từ 12 tuổi: như người lớn', { full: 1 })}
    ${field('checkIn', 'Giờ nhận phòng tiêu chuẩn', 'time', p.checkIn)}${field('checkOut', 'Giờ trả phòng tiêu chuẩn', 'time', p.checkOut)}${field('freeMin', 'Thời gian miễn phí (phút)', 'number', p.freeMin, { min: 0 })}${field('hourPrice', 'Đơn giá phụ thu / giờ', 'number', p.hourPrice, { min: 0, step: 10000 })}
    ${field('rounding', 'Quy tắc làm tròn', 'select', '', { options: ['Làm tròn lên giờ', 'Làm tròn nửa giờ', 'Theo phút thực tế'].map(x => opt(x, x, p.rounding)).join('') })}${field('halfDayHours', 'Từ bao nhiêu giờ tính nửa ngày', 'number', p.halfDayHours, { min: 1 })}${field('halfDayPct', 'Nửa ngày = % giá phòng một đêm', 'number', p.halfDayPct, { min: 0, max: 100 })}${field('fullDayHours', 'Từ bao nhiêu giờ tính cả ngày (100% giá đêm)', 'number', p.fullDayHours, { min: 1 })}</div>`, f => {
    U(uid).policy = { stdAdults: num(f.stdAdults), stdChildren: num(f.stdChildren), maxGuests: num(f.maxGuests), extraAdult: num(f.extraAdult), kids: f.kids.trim(), checkIn: f.checkIn, checkOut: f.checkOut, freeMin: num(f.freeMin), hourPrice: num(f.hourPrice), rounding: f.rounding, halfDayHours: num(f.halfDayHours), halfDayPct: num(f.halfDayPct), fullDayHours: num(f.fullDayHours) }; log('Sửa chính sách phụ thu căn', uid); commit('Đã lưu chính sách ' + uid);
  });
}
// Đề xuất phụ thu quá giờ: trả { hours, amount, rule } theo chính sách căn
function lateSuggest(u, actual, nightPrice) {
  const p = unitPol(u), [h0, m0] = p.checkOut.split(':').map(Number), [h1, m1] = String(actual || p.checkOut).split(':').map(Number), mins = (h1 * 60 + m1) - (h0 * 60 + m0) - (+p.freeMin || 0);
  if (mins <= 0) return { hours: 0, amount: 0, rule: 'Trong thời gian miễn phí' };
  const raw = mins / 60, hours = p.rounding === 'Làm tròn nửa giờ' ? Math.ceil(raw * 2) / 2 : p.rounding === 'Theo phút thực tế' ? Math.round(raw * 100) / 100 : Math.ceil(raw);
  if (hours >= p.fullDayHours && nightPrice) return { hours, amount: nightPrice, rule: 'Từ ' + p.fullDayHours + ' giờ: tính cả ngày' };
  if (hours >= p.halfDayHours && nightPrice) return { hours, amount: Math.round(nightPrice * p.halfDayPct / 100), rule: 'Từ ' + p.halfDayHours + ' giờ: tính nửa ngày (' + p.halfDayPct + '%)' };
  return { hours, amount: Math.round(hours * p.hourPrice), rule: hours + ' giờ × ' + money(p.hourPrice) };
}

// ================= TÀI KHOẢN, SỐ DƯ, VỐN GÓP, QUYỀN SỞ HỮU, LÃI TIỀN GỬI, CHIA LỢI NHUẬN =================
const DEP_ACC = 'Tiền gửi có kỳ hạn', TRF = 'Chuyển tiền nội bộ';
const ACC_KINDS = ['Ngân hàng', 'Tiền mặt', 'Tài khoản góp vốn', 'Tài khoản kinh doanh'];
const accList = () => [...new Set(['Ngân hàng', 'Quỹ tiền mặt', ...(Array.isArray(db.accounts) ? db.accounts : []).filter(a => a.active !== false).map(a => a.name)])];
const accKind = n => n === 'Quỹ tiền mặt' ? 'Tiền mặt' : n === DEP_ACC ? DEP_ACC : ((Array.isArray(db.accounts) ? db.accounts : []).find(a => a.name === n) || {}).kind || 'Ngân hàng';
const accMethod = n => accKind(n) === 'Tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản';
const histCfg = () => ({ startDate: '', goLive: '', method: 'Nhập đầy đủ lịch sử', cutoff: '', opening: {}, lockedUntil: '', ...(db.history || {}) });
function balances(upTo) { // số dư từng tài khoản: số dư đầu kỳ + thu − chi (chuyển nội bộ là cặp chi/thu nên tổng công ty không đổi)
  const H = histCfg(), carry = H.method === 'Số dư chuyển tiếp' && H.cutoff, bal = {};
  for (const a of accList()) bal[a] = 0;
  for (const [a, v] of Object.entries(H.opening || {})) bal[a] = (bal[a] || 0) + (+v || 0);
  for (const l of db.ledger.concat(receipts())) { if (l.status === 'Hủy') continue; if (carry && l.date <= H.cutoff) continue; if (upTo && l.date > upTo) continue; const a = accOf(l); bal[a] = (bal[a] || 0) + (l.type === 'thu' ? 1 : -1) * l.amount; }
  return bal;
}
const cashSum = bal => Object.entries(bal).filter(([a]) => accKind(a) !== DEP_ACC).reduce((t, [, v]) => t + v, 0);
const extLedger = l => l.cat !== TRF; // loại chuyển nội bộ khỏi tổng thu chi bên ngoài
const memName = id => ((db.members || []).find(m => m.id === id) || {}).name || id || '—';
const memOpts = (sel, blank) => (blank ? opt('', blank, sel) : '') + (db.members || []).map(m => opt(m.id, m.id + ' · ' + m.name, sel)).join('');
const ledgerPush = (o) => { const id = nextId(o.type === 'thu' ? 'PT-' : 'PC-', db.ledger.filter(x => String(x.id).startsWith(o.type === 'thu' ? 'PT-' : 'PC-'))); db.ledger.push({ id, method: accMethod(o.account || 'Ngân hàng'), account: 'Ngân hàng', doc: '', enteredAt: new Date().toISOString(), enteredBy: who(), ...o }); return id; };
function transferPush(from, to, amount, date, note, extra = {}) { const g = 'TRF' + Date.now().toString(36); ledgerPush({ type: 'chi', date, amount, party: to, cat: TRF, note, account: from, transfer: g, ...extra }); ledgerPush({ type: 'thu', date, amount, party: from, cat: TRF, note, account: to, transfer: g, ...extra }); return g; }
function transferForm() {
  const L = accList().concat(accList().includes(DEP_ACC) ? [] : []);
  modal('Chuyển tiền nội bộ', `<p class="mute" style="font-size:12px">Chuyển từ tài khoản góp vốn sang tài khoản kinh doanh, rút ngân hàng về quỹ, nộp tiền mặt vào ngân hàng… Giảm bên nguồn, tăng bên đích; không đổi tổng tiền công ty, không phải doanh thu hay chi phí.</p><div class="fg">${field('from', 'Từ tài khoản', 'select', '', { options: L.map(x => opt(x, x)).join('') })}${field('to', 'Đến tài khoản', 'select', '', { options: L.map(x => opt(x, x, 'Quỹ tiền mặt')).join('') })}${field('amount', 'Số tiền', 'number', '', { min: 1, step: 1000 })}${field('date', 'Ngày thực tế', 'date', T)}${field('doc', 'Chứng từ, mã giao dịch ngân hàng', 'text', '')}${field('note', 'Nội dung', 'text', '')}</div>`, f => {
    if (f.from === f.to) return 'Hai tài khoản phải khác nhau.'; const v = num(f.amount); if (v <= 0) return 'Nhập số tiền.'; if (lockedDate(f.date)) return 'Kỳ ' + fmtM(ym(f.date)) + ' đã khóa.';
    transferPush(f.from, f.to, v, f.date || T, f.note.trim() || 'Chuyển nội bộ', { doc: f.doc.trim() }); log('Chuyển tiền nội bộ', f.from + ' → ' + f.to + ' · ' + vnd(v)); commit('Đã chuyển ' + vnd(v));
  });
}
function accountsForm() {
  modal('Danh mục quỹ, tài khoản', `<p class="mute" style="font-size:12px">Mỗi dòng: tên tài khoản : loại (${ACC_KINDS.join(' / ')}) : ngân hàng, số tài khoản (chỉ hiện 4 số cuối). "Ngân hàng" và "Quỹ tiền mặt" là tài khoản mặc định; "${DEP_ACC}" tự tạo khi gửi tiền.</p><div class="fg">${field('list', 'Tài khoản', 'textarea', (Array.isArray(db.accounts) ? db.accounts : []).map(a => [a.name, a.kind, a.bank || ''].join(' : ')).join('\n') || 'TK góp vốn VCB : Tài khoản góp vốn : VCB ***1234\nTK kinh doanh TCB : Tài khoản kinh doanh : TCB ***5678', { full: 1 })}</div>`, f => {
    const arr = []; for (const ln of f.list.split('\n').map(x => x.trim()).filter(Boolean)) { const [name, kind, bank] = ln.split(':').map(x => x.trim()); if (!name) continue; if (['Ngân hàng', 'Quỹ tiền mặt', DEP_ACC].includes(name)) return 'Tên ' + name + ' đã là tài khoản mặc định.'; arr.push({ name, kind: ACC_KINDS.includes(kind) ? kind : 'Ngân hàng', bank: (bank || '').replace(/\d(?=\d{4})/g, '*'), active: true }); }
    for (const a of db.accounts || []) if (!arr.some(x => x.name === a.name) && db.ledger.some(l => l.account === a.name)) arr.push({ ...a, active: false });
    db.accounts = arr; log('Sửa danh mục tài khoản', arr.map(a => a.name).join(', ')); commit('Đã lưu tài khoản');
  });
}
const lockedDate = d => { const L = histCfg().lockedUntil; return L && d && ym(d) <= L; };
// ---------- Màn hình vốn góp ----------
V['von-gop'] = () => {
  const tabs = [['tv', 'Thành viên'], ['tt', 'Thỏa thuận góp vốn'], ['gv', 'Lịch sử góp vốn'], ['sh', 'Sở hữu & biến động phần vốn'], ['ql', 'Hưởng thêm lợi nhuận (không chuyển vốn)'], ['tg', 'Tiền gửi & lãi'], ['cs', 'Chính sách thu hồi, chia lợi nhuận'], ['kc', 'Kỳ chia lợi nhuận'], ['kq', 'Kết quả kinh doanh hợp nhất'], ['cb', 'Công bố cho thành viên']];
  const tab = st.filter.vg || 'tv'; st._rx = null;
  const body = ({ tv: vgMembers, tt: vgAgreements, gv: vgContrib, sh: vgOwnership, ql: vgRights, tg: vgDeposits, cs: vgPolicy, kc: vgPeriods, kq: vgResults, cb: vgPublish })[tab]();
  return `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="vg-tab" data-id="${k}">${l}</button>`).join('')}</div>` + (st._rx ? rxBar() : '') + body;
};
function vgMembers() {
  const own = ownershipAt(T), L = db.members || [];
  rx('Thành viên góp vốn', [['Mã', 'Tên', 'Loại', 'Liên hệ', 'Ngày tham gia', 'Vốn cam kết', 'Vốn thực góp', 'Còn thiếu', 'Tỷ lệ sở hữu', 'Tỷ lệ lợi ích kinh tế', 'Trạng thái'], ...L.map(m => { const c = committed(m.id), g = N.capContrib(db, m.id); return [m.id, m.name, m.kind, m.contact || '', m.joinDate || '', c, g, Math.max(0, c - g), own[m.id] || 0, econPct()[m.id] || 0, m.status]; })]);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Công ty TNHH: thành viên / phần vốn góp. Tách tiền thành viên thực góp với phần vốn nhận chuyển nhượng, được tặng. Tỷ lệ sở hữu chỉ đổi qua "Biến động phần vốn" có hồ sơ và giám đốc xác lập.</p>${PAYR() ? '<button class="btn" data-act="mem-new">+ Thành viên</button>' : ''}</div>
  ${table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Loại' }, { h: 'Vốn cam kết', n: 1 }, { h: 'Vốn thực góp', n: 1 }, { h: 'Còn thiếu', n: 1 }, { h: 'Sở hữu', n: 1 }, { h: 'Lợi nhuận cơ bản', n: 1 }, { h: 'Lợi ích kinh tế sau điều chỉnh', n: 1 }, { h: 'Trạng thái' }], L.map(m => { const c = committed(m.id), g = N.capContrib(db, m.id), e = econPct(); return Object.assign([esc(m.id), esc(m.name), esc(m.kind || ''), money(c), money(g), c - g > 0 ? `<span class="neg">${money(c - g)}</span>` : '0', pctS(own[m.id]), pctS(own[m.id]), pctS(e[m.id]), esc(m.status || 'Đang tham gia')], PAYR() ? { _click: 'mem-edit', _id: m.id } : {}); }), { empty: 'Chưa có thành viên. Thêm thành viên, sau đó nhập thỏa thuận và từng lần góp vốn.' })}`;
}
const pctS = v => v == null ? '—' : (Math.round(v * 100) / 100) + '%';
const committed = mid => (db.capitalAgreements || []).filter(a => a.member === mid && a.status !== 'Hủy').reduce((t, a) => t + (+a.committed || 0), 0);
const ownershipAt = d => N.ownershipAt(db, d);
function econPct(date = T) { const sh = ownershipAt(date), r = N.econSplit(1e6, sh, N.rightsActive(db, date, recovery(date).pct)), o = {}; for (const [k, v] of Object.entries(r.rows)) o[k] = v.econ / 1e4; return o; }
function memberForm(id) {
  const m = id ? (db.members || []).find(x => x.id === id) : { id: nextId('TV-', db.members || [], 3), name: '', kind: 'Cá nhân', status: 'Đang tham gia', joinDate: T };
  modal(id ? 'Sửa thành viên ' + id : 'Thành viên mới', `<div class="fg">${field('name', 'Họ tên / tên tổ chức', 'text', m.name, { req: 1 })}${field('kind', 'Loại', 'select', '', { options: ['Cá nhân', 'Tổ chức'].map(x => opt(x, x, m.kind)).join('') })}${field('contact', 'Liên hệ', 'text', m.contact || '')}${field('rep', 'Người đại diện (tổ chức)', 'text', m.rep || '')}${field('bank', 'Tài khoản nhận tiền (ngân hàng, 4 số cuối)', 'text', m.bank || '')}${field('verify', 'Hồ sơ xác minh (số giấy tờ được che, nơi lưu)', 'text', m.verify || '')}${field('joinDate', 'Ngày tham gia', 'date', m.joinDate || T)}${field('status', 'Trạng thái', 'select', '', { options: ['Đang tham gia', 'Tạm ngừng', 'Đã rút'].map(x => opt(x, x, m.status)).join('') })}${field('taxRate', 'Thuế khấu trừ khi chia lợi nhuận (% — theo cấu hình kế toán xác nhận)', 'number', m.taxRate || 0, { min: 0, max: 100, step: 0.1 })}</div>`, f => {
    if (!f.name.trim()) return 'Nhập tên.'; const n = { ...m, name: f.name.trim(), kind: f.kind, contact: f.contact.trim(), rep: f.rep.trim(), bank: f.bank.trim().replace(/\d(?=\d{4})/g, '*'), verify: f.verify.trim(), joinDate: f.joinDate, status: f.status, taxRate: num(f.taxRate) };
    const arr = (db.members || []).filter(x => x.id !== n.id); arr.push(n); db.members = arr.sort((a, b) => a.id.localeCompare(b.id)); log(id ? 'Sửa thành viên góp vốn' : 'Thêm thành viên góp vốn', n.id + ' · ' + n.name); commit('Đã lưu ' + n.id);
  });
}
function vgAgreements() {
  const L = (db.capitalAgreements || []).slice().reverse();
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Thỏa thuận góp vốn: tiến độ từng đợt, quyền, tỷ lệ, nguyên tắc chia lời, chịu lỗ, điều kiện thu hồi vốn. Không tự đổi tỷ lệ sở hữu khi góp thêm hoặc chậm góp nếu chưa có quyết định hợp lệ.</p>${PAYR() ? '<button class="btn" data-act="agr-new">+ Thỏa thuận góp vốn</button>' : ''}</div>
  ${table([{ h: 'Mã' }, { h: 'Thành viên' }, { h: 'Ký / hiệu lực' }, { h: 'Vốn cam kết', n: 1 }, { h: 'Đã góp', n: 1 }, { h: 'Đến hạn chưa góp', n: 1 }, { h: 'Phương thức' }, { h: 'Tỷ lệ theo thỏa thuận' }, { h: 'Hồ sơ' }, { h: 'Trạng thái' }], L.map(a => { const g = N.capContrib(db, a.member), due = (a.schedule || []).filter(s => s.due <= T).reduce((t, s) => t + (+s.amount || 0), 0), late = Math.max(0, due - g); return [esc(a.id), esc(memName(a.member)), fmtD(a.signDate) + ' / ' + fmtD(a.effDate), money(a.committed), money(g), late ? `<span class="neg">${money(late)}</span> <span class="b bad">quá hạn</span>` : '0', esc(a.method || ''), esc(a.terms || ''), esc((a.docs || '') + (a.version ? ' · v' + a.version : '')), esc(a.status || 'Hiệu lực')]; }), { empty: 'Chưa có thỏa thuận.' })}`;
}
function agreementForm() {
  modal('Thỏa thuận góp vốn', `<div class="fg">${field('member', 'Thành viên', 'select', '', { options: memOpts() })}${field('signDate', 'Ngày ký', 'date', T)}${field('effDate', 'Ngày hiệu lực', 'date', T)}${field('committed', 'Số vốn cam kết', 'number', '', { min: 1, step: 1e6 })}${field('method', 'Phương thức góp', 'select', '', { options: ['Tiền mặt / chuyển khoản', 'Tài sản có định giá', 'Kết hợp'].map(x => opt(x, x)).join('') })}
    ${field('schedule', 'Tiến độ góp: mỗi dòng "yyyy-mm-dd : số tiền"', 'textarea', T + ' : 0', { full: 1 })}${field('terms', 'Tỷ lệ sở hữu, nguyên tắc chia lợi nhuận, chịu lỗ, thu hồi vốn, chấm dứt (tóm tắt)', 'textarea', '', { full: 1 })}${field('docs', 'Hồ sơ đính kèm (hợp đồng, phụ lục, nghị quyết — nơi lưu)', 'text', '')}${field('signer', 'Người ký', 'text', '')}</div>`, f => {
    const v = num(f.committed); if (v <= 0) return 'Nhập vốn cam kết.'; if (!f.member) return 'Chọn thành viên.';
    const sch = []; for (const ln of f.schedule.split('\n').map(x => x.trim()).filter(Boolean)) { const [d, a] = ln.split(':').map(x => x.trim()); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return 'Ngày tiến độ không hợp lệ: ' + d; if (num(a)) sch.push({ due: d, amount: num(a) }); }
    if (sch.reduce((t, s) => t + s.amount, 0) > v) return 'Tổng tiến độ vượt vốn cam kết.';
    const a = { id: nextId('TTGV-', db.capitalAgreements || [], 3), member: f.member, signDate: f.signDate, effDate: f.effDate, committed: v, method: f.method, schedule: sch, terms: f.terms.trim(), docs: f.docs.trim(), signer: f.signer.trim(), approver: who(), version: 1, status: 'Hiệu lực', createdAt: new Date().toISOString() };
    db.capitalAgreements = (db.capitalAgreements || []).concat([a]); log('Thỏa thuận góp vốn', a.id + ' · ' + memName(a.member) + ' · ' + vnd(v)); commit('Đã lưu ' + a.id);
  });
}
function vgContrib() {
  const L = (db.capitalTx || []).slice().sort((a, b) => b.date.localeCompare(a.date)), legacy = db.ledger.filter(l => l.cat === 'Vốn góp' && l.type === 'thu' && !String(l.ref || '').startsWith('cap:'));
  rx('Lịch sử góp vốn', [['Mã', 'Ngày', 'Thành viên', 'Nghiệp vụ', 'Số tiền', 'Phương thức', 'Tài khoản', 'Đợt', 'Chứng từ', 'Nguồn', 'Người xác nhận'], ...L.map(x => [x.id, x.date, memName(x.member), x.type, x.amount, x.method || '', x.account || '', x.round || '', x.doc || '', x.source || '', x.by || ''])]);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Tiền góp vốn không phải doanh thu. Góp bằng tài sản không tạo dòng tiền. Vay thành viên, tạm ứng, hoàn vốn được tách riêng. Tiền thanh toán giữa hai cá nhân không qua công ty không ghi vào sổ công ty.</p>${PAYR() ? '<button class="btn" data-act="cap-new">+ Ghi nhận góp vốn / vay / hoàn vốn</button>' : ''}</div>
  <div class="kpis">${kpi('Vốn thực góp lũy kế', tr(N.capContrib(db)), (db.members || []).length + ' thành viên', true)}${kpi('Vốn cam kết', tr((db.members || []).reduce((t, m) => t + committed(m.id), 0)), '')}${kpi('Vay thành viên còn nợ', tr((db.members || []).reduce((t, m) => t + N.memberLoan(db, m.id), 0)), 'không phải vốn góp')}${legacy.length ? kpi('Phiếu "Vốn góp" chưa gắn thành viên', tr(legacy.reduce((t, l) => t + l.amount, 0)), legacy.length + ' phiếu — cần đối soát') : ''}</div>
  ${table([{ h: 'Mã' }, { h: 'Ngày thực tế' }, { h: 'Thành viên' }, { h: 'Nghiệp vụ' }, { h: 'Số tiền', n: 1 }, { h: 'Tài khoản nhận / chi' }, { h: 'Đợt' }, { h: 'Chứng từ' }, { h: 'Nguồn' }, { h: 'Xác nhận' }], L.map(x => [esc(x.id), fmtD(x.date), esc(memName(x.member)), esc(x.type), money(x.amount), esc(x.account || (x.type === 'Góp vốn bằng tài sản' ? 'Tài sản: ' + (x.asset || '') : '')), esc(x.round || ''), esc(x.doc || ''), esc(x.source || ''), esc(x.by || '')]), { empty: 'Chưa có giao dịch.' })}
  ${legacy.length ? sec('Phiếu thu "Vốn góp" cũ chưa gắn thành viên', 'Chọn để gắn thành viên (không tạo thêm tiền).', table([{ h: 'Phiếu' }, { h: 'Ngày' }, { h: 'Đối tượng' }, { h: 'Số tiền', n: 1 }, { h: '' }], legacy.map(l => [esc(l.id), fmtD(l.date), esc(l.party), money(l.amount), PAYR() ? `<button class="btn sm" data-act="cap-link" data-id="${esc(l.id)}">Gắn thành viên</button>` : '']))) : ''}`;
}
function capForm(linkLedger) {
  const L0 = linkLedger ? db.ledger.find(l => l.id === linkLedger) : null;
  modal(L0 ? 'Gắn phiếu ' + L0.id + ' vào thành viên' : 'Giao dịch vốn với thành viên', `<div class="fg">${field('member', 'Thành viên', 'select', '', { options: memOpts() })}${field('type', 'Nghiệp vụ', 'select', '', { options: (L0 ? ['Góp vốn bằng tiền'] : N.CAP_TX).map(x => opt(x, x)).join('') })}${field('date', 'Ngày thực tế', 'date', L0 ? L0.date : T)}${field('amount', 'Số tiền / giá trị tài sản', 'number', L0 ? L0.amount : '', { min: 1, step: 1000 })}
    ${L0 ? '' : field('account', 'Tài khoản nhận / chi', 'select', '', { options: accList().map(x => opt(x, x)).join('') })}${field('round', 'Đợt góp', 'text', '')}${field('asset', 'Tài sản góp (tên, hồ sơ định giá, biên bản bàn giao)', 'text', '')}${field('doc', 'Chứng từ', 'text', L0 ? L0.doc || '' : '')}${field('source', 'Nguồn dữ liệu', 'select', '', { options: ['Chứng từ hiện tại', 'Nhập lịch sử: sao kê', 'Nhập lịch sử: sổ sách', 'Nhập lịch sử: biên bản'].map(x => opt(x, x)).join('') })}${field('note', 'Ghi chú', 'text', '')}</div>`, f => {
    const v = num(f.amount); if (v <= 0) return 'Nhập số tiền.'; if (!f.member) return 'Chọn thành viên.'; if (lockedDate(f.date)) return 'Kỳ ' + fmtM(ym(f.date)) + ' đã khóa.';
    if (f.type === 'Góp vốn bằng tài sản' && !f.asset.trim()) return 'Nhập hồ sơ tài sản góp vốn.';
    if (f.type === 'Hoàn vốn theo hồ sơ' && !f.doc.trim()) return 'Hoàn vốn cần hồ sơ được duyệt (số chứng từ / quyết định).';
    if (f.type === 'Trả nợ gốc vay thành viên' && v > N.memberLoan(db, f.member)) return 'Vượt dư nợ vay của thành viên.';
    const x = { id: nextId('GV-', db.capitalTx || [], 5), member: f.member, type: f.type, date: f.date || T, amount: v, account: L0 ? accOf(L0) : f.type === 'Góp vốn bằng tài sản' || f.type === 'Cấn trừ lợi nhuận để góp vốn' ? '' : f.account, round: f.round.trim(), asset: f.asset.trim(), doc: f.doc.trim(), source: f.source, note: f.note.trim(), by: who(), at: new Date().toISOString(), status: 'Đã xác nhận' };
    const cash = { 'Góp vốn bằng tiền': ['thu', 'Vốn góp'], 'Vay thành viên': ['thu', 'Vay thành viên'], 'Trả nợ gốc vay thành viên': ['chi', 'Trả nợ gốc vay thành viên'], 'Tạm ứng cho thành viên': ['chi', 'Tạm ứng thành viên'], 'Hoàn vốn theo hồ sơ': ['chi', 'Hoàn vốn'] }[f.type];
    if (L0) { L0.ref = 'cap:' + x.id; x.ledger = L0.id; } else if (cash) x.ledger = ledgerPush({ type: cash[0], date: x.date, amount: v, party: memName(f.member), cat: cash[1], note: f.type + (x.round ? ' · ' + x.round : ''), ref: 'cap:' + x.id, account: f.account, doc: x.doc });
    db.capitalTx = (db.capitalTx || []).concat([x]); log('Giao dịch vốn', x.id + ' · ' + memName(x.member) + ' · ' + f.type + ' · ' + vnd(v)); commit('Đã ghi ' + x.id);
  });
}
function vgOwnership() {
  const d = st.filter.vgd || T, sh = ownershipAt(d), ev = (db.ownershipEvents || []).slice().sort((a, b) => (b.effDate + b.id).localeCompare(a.effDate + a.id)), tot = Object.values(sh).reduce((t, x) => t + +x, 0);
  rx('Sở hữu tại ' + d, [['Thành viên', 'Tỷ lệ sở hữu', 'Vốn thực góp', 'Giá trị phần vốn (theo vốn thực góp toàn công ty)'], ...Object.entries(sh).map(([k, v]) => [memName(k), v, N.capContrib(db, k, d), Math.round(N.capContrib(db, null, d) * v / 100)])]);
  return `<div class="bar"><label class="f"><span>Bảng sở hữu tại ngày</span><input type="date" id="vgd" value="${d}"></label><p class="sp mute" style="margin:0;font-size:12px">Tặng 10% phần vốn từ A sang B: giảm A, tăng B; không tăng vốn công ty, không tạo phiếu thu. Chỉ cho hưởng thêm lợi nhuận thì dùng tab "Hưởng thêm lợi nhuận", không đổi sổ sở hữu.</p>${PAYR() ? '<button class="btn" data-act="own-new">+ Biến động phần vốn</button>' : ''}</div>
  ${Object.keys(sh).length && Math.abs(tot - 100) > 0.001 ? `<p class="note">Tổng tỷ lệ sở hữu ${tot}% — phải bằng 100%.</p>` : ''}
  ${table([{ h: 'Thành viên' }, { h: 'Tỷ lệ sở hữu', n: 1 }, { h: 'Tiền thực góp', n: 1 }, { h: 'Giá trị phần vốn', n: 1 }, { h: 'Ghi chú' }], Object.entries(sh).map(([k, v]) => { const g = N.capContrib(db, k, d), val = Math.round(N.capContrib(db, null, d) * v / 100); return [esc(memName(k)), pctS(v), money(g), money(val), g < val ? '<span class="mute">có phần nhận chuyển nhượng / tặng, không phải tiền đã nộp</span>' : '']; }), { empty: 'Chưa có bảng sở hữu tại ngày này.', stack: false })}
  ${sec('Biến động phần vốn', 'Quyền hưởng các kỳ lợi nhuận đã chốt trước ngày thay đổi được giữ nguyên.', table([{ h: 'Mã' }, { h: 'Nghiệp vụ' }, { h: 'Bên chuyển → bên nhận' }, { h: 'Tỷ lệ' }, { h: 'Giá / nguồn thanh toán' }, { h: 'Ngày giao dịch / hiệu lực' }, { h: 'Điều kiện' }, { h: 'Hồ sơ' }, { h: 'Trạng thái' }, { h: '' }], ev.map(e => [esc(e.id), esc(e.type), esc((e.from ? memName(e.from) : '—') + ' → ' + (e.to ? memName(e.to) : '—')), esc(e.pct != null ? e.pct + ' điểm %' : ''), esc((e.price ? vnd(e.price) : '') + (e.payFrom ? ' · ' + e.payFrom : '')), fmtD(e.date) + ' / ' + fmtD(e.effDate), esc(e.cond || ''), esc(e.docs || ''), `<span class="b ${e.status === 'Đã xác lập' ? 'ok' : e.status === 'Hủy' ? 'mute' : 'warn'}">${esc(e.status)}</span>`, e.status === 'Dự kiến' && st.role === 'gd' ? `<button class="btn sm" data-act="own-approve" data-id="${esc(e.id)}">Xác lập</button>` : '']), { empty: 'Chưa có biến động. Lập "Góp mới" để tạo bảng sở hữu ban đầu.' }))}`;
}
function ownForm() {
  const cur = ownershipAt('9999-12-31');
  modal('Biến động phần vốn', `<div class="fg">${field('type', 'Nghiệp vụ', 'select', '', { options: N.OWN_EV.map(x => opt(x, x)).join('') })}${field('from', 'Bên chuyển / giảm', 'select', '', { options: memOpts('', '— Không —') })}${field('to', 'Bên nhận / tăng', 'select', '', { options: memOpts('', '— Không —') })}${field('pct', 'Số điểm phần trăm chuyển', 'number', '', { min: 0, max: 100, step: 0.01 })}
    ${field('shares', 'Hoặc nhập toàn bộ bảng sở hữu sau thay đổi: mỗi dòng "mã thành viên : %"', 'textarea', Object.entries(cur).map(([k, v]) => k + ' : ' + v).join('\n'), { full: 1 })}${field('price', 'Giá chuyển nhượng (nếu có)', 'number', 0, { min: 0, step: 1e6 })}${field('payFrom', 'Nguồn thanh toán (giữa cá nhân không qua công ty…)', 'text', '')}${field('date', 'Ngày giao dịch', 'date', T)}${field('effDate', 'Ngày hiệu lực quyền sở hữu', 'date', T)}${field('cond', 'Điều kiện kèm theo (thời gian chờ, KPI, thu hồi…)', 'text', '')}${field('docs', 'Hồ sơ (hợp đồng, nghị quyết, hồ sơ đăng ký thay đổi)', 'text', '', { req: 1 })}</div>
    <p class="mute" style="font-size:12px">Biến động ở trạng thái "Dự kiến" cho đến khi giám đốc xác lập. Hệ thống không tự thực hiện thay đổi pháp lý và không tạo phiếu thu vốn khi tặng cho / chuyển nhượng.</p>`, f => {
    if (!f.docs.trim()) return 'Nhập hồ sơ.'; let shares;
    const base = ownershipAt(f.effDate || T);
    if (num(f.pct) > 0 && f.from && f.to) { shares = { ...base }; if ((shares[f.from] || 0) < num(f.pct)) return 'Bên chuyển không đủ tỷ lệ (' + (shares[f.from] || 0) + '%).'; shares[f.from] = Math.round(((shares[f.from] || 0) - num(f.pct)) * 1e4) / 1e4; shares[f.to] = Math.round(((shares[f.to] || 0) + num(f.pct)) * 1e4) / 1e4; if (!shares[f.from]) delete shares[f.from]; }
    else { shares = {}; for (const ln of f.shares.split('\n').map(x => x.trim()).filter(Boolean)) { const [k, v] = ln.split(':').map(x => x.trim()); if (!(db.members || []).some(m => m.id === k)) return 'Không có thành viên ' + k + '.'; shares[k] = num(v); } }
    const tot = Object.values(shares).reduce((t, x) => t + x, 0); if (Math.abs(tot - 100) > 0.001) return 'Tổng tỷ lệ sau thay đổi phải bằng 100% (đang ' + tot + '%).';
    const e = { id: nextId('BDV-', db.ownershipEvents || [], 4), type: f.type, from: f.from, to: f.to, pct: num(f.pct) || null, shares, before: base, price: num(f.price), payFrom: f.payFrom.trim(), date: f.date, effDate: f.effDate, cond: f.cond.trim(), docs: f.docs.trim(), status: st.role === 'gd' ? 'Đã xác lập' : 'Dự kiến', by: who(), approvedBy: st.role === 'gd' ? who() : '', at: new Date().toISOString() };
    db.ownershipEvents = (db.ownershipEvents || []).concat([e]); log('Biến động phần vốn', e.id + ' · ' + e.type + ' · ' + e.status); commit('Đã lưu ' + e.id);
  });
}
// ---------- Thỏa thuận hưởng thêm lợi nhuận (38A) ----------
function vgRights() {
  const L = (db.profitRights || []).slice().reverse(), demo = +st.filter.vgx || 500e6, sh = ownershipAt(T), rec = recovery(T).pct, act = N.rightsActive(db, T, rec), sp = N.econSplit(demo, sh, act);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Cho hưởng thêm lợi nhuận <b>không</b> đổi vốn điều lệ, tỷ lệ sở hữu, quyền biểu quyết, quyền với tài sản còn lại hay quyền hoàn vốn. Bảng phân phối pháp lý (theo phần vốn góp, Điều 49, 69 Luật Doanh nghiệp) được tách khỏi bảng điều chuyển quyền lợi kinh tế; cơ chế thanh toán chỉ kích hoạt khi đã được tư vấn pháp lý, kế toán và cấp có thẩm quyền xác nhận.</p>${PAYR() ? '<button class="btn" data-act="right-new">+ Thêm thỏa thuận quyền lợi</button>' : ''}</div>
  ${table([{ h: 'Mã' }, { h: 'Bản chất' }, { h: 'Bên nhường → bên hưởng' }, { h: 'Cơ sở tính' }, { h: 'Giá trị' }, { h: 'Hiệu lực' }, { h: 'Điều kiện' }, { h: 'Thanh toán' }, { h: 'Thứ tự', n: 1 }, { h: 'Trạng thái' }, { h: '' }], L.map(r => [esc(r.id), esc(r.nature), esc(memName(r.giver) + ' → ' + memName(r.receiver)), esc(r.basis), esc(r.basis === N.RIGHT_BASIS[2] ? vnd(r.value) : r.value + (r.basis === N.RIGHT_BASIS[0] ? ' điểm %' : '%')) + (r.cap ? '<br><span class="mute" style="font-size:11px">hạn mức ' + vnd(r.cap) + '</span>' : ''), fmtD(r.effDate) + (r.endDate ? ' → ' + fmtD(r.endDate) : ''), esc([r.afterRecovery ? 'Sau khi thu hồi ' + (r.recoveryPct || 100) + '%' : 'Ngay khi đủ điều kiện', r.kpi, r.exitRule].filter(Boolean).join(' · ')), esc(r.payMech), r.order || 0, `<span class="b ${r.status === 'Hiệu lực' ? 'ok' : r.status === 'Chấm dứt' ? 'mute' : 'warn'}">${esc(r.status)}</span>`, st.role === 'gd' ? (r.status === 'Chờ duyệt' ? `<button class="btn sm" data-act="right-approve" data-id="${esc(r.id)}">Duyệt</button>` : r.status === 'Hiệu lực' ? `<button class="btn sm ghost" data-act="right-end" data-id="${esc(r.id)}">Chấm dứt</button>` : '') : '']), { empty: 'Chưa có thỏa thuận.' })}
  ${sec('Xem trước quyền lợi', 'Bảng minh họa với số lợi nhuận được duyệt chia tùy chọn; các thỏa thuận đang hiệu lực, đúng điều kiện tại hôm nay (tỷ lệ thu hồi hiện tại ' + pctS(rec) + ').', `<div class="bar"><label class="f"><span>Lợi nhuận được duyệt chia (minh họa)</span><input type="number" id="vgx" value="${demo}" step="1000000"></label></div>` + table([{ h: 'Thành viên' }, { h: 'Tỷ lệ sở hữu', n: 1 }, { h: 'Lợi nhuận cơ bản', n: 1 }, { h: 'Nhường đi', n: 1 }, { h: 'Nhận thêm', n: 1 }, { h: 'Quyền lợi cuối cùng', n: 1 }, { h: 'Tỷ lệ lợi ích kinh tế', n: 1 }], Object.entries(sp.rows).map(([k, o]) => [esc(memName(k)), pctS(o.own), money(o.base), o.given ? `<span class="neg">−${money(o.given)}</span>` : '0', o.received ? `<span class="pos">+${money(o.received)}</span>` : '0', '<b>' + money(o.econ) + '</b>', pctS(demo ? o.econ / demo * 100 : 0)]), { stack: false, empty: 'Chưa có bảng sở hữu.' }) + (sp.warn.length ? '<p class="note">' + sp.warn.map(esc).join('<br>') + '</p>' : ''))}`;
}
function rightForm() {
  modal('Thêm thỏa thuận quyền lợi', `<div class="fg">${field('nature', 'Bản chất nghiệp vụ (bắt buộc chọn đúng)', 'select', '', { options: ['Cho hưởng thêm lợi nhuận', 'Thưởng theo kết quả công việc/KPI'].map(x => opt(x, x)).join('') + opt('', 'Tặng / chuyển nhượng phần vốn sở hữu thật → dùng "Biến động phần vốn"', 'none'), full: 1 })}${field('giver', 'Bên nhường quyền lợi', 'select', '', { options: memOpts() })}${field('receiver', 'Bên hưởng', 'select', '', { options: memOpts() })}${field('scope', 'Phạm vi', 'text', 'Toàn công ty')}${field('source', 'Nguồn lợi nhuận được phép chia', 'text', 'Lợi nhuận sau thuế được duyệt chia')}
    ${field('basis', 'Cơ sở tính', 'select', '', { options: N.RIGHT_BASIS.map(x => opt(x, x)).join('') })}${field('value', 'Giá trị (điểm % / % / số tiền)', 'number', 10, { min: 0, step: 0.01 })}${field('cap', 'Hạn mức tối đa mỗi kỳ (0 = không)', 'number', 0, { min: 0, step: 1e6 })}${field('order', 'Thứ tự áp dụng khi có nhiều thỏa thuận', 'number', 1, { min: 1 })}
    ${field('signDate', 'Ngày ký', 'date', T)}${field('effDate', 'Ngày hiệu lực', 'date', T)}${field('endDate', 'Ngày kết thúc (trống = không hạn)', 'date', '')}${field('afterRecovery', 'Chỉ áp dụng sau khi đạt mốc thu hồi vốn được phê duyệt', 'checkbox', false)}${field('recoveryPct', 'Mốc thu hồi (%)', 'number', 100, { min: 0 })}
    ${field('kpi', 'Điều kiện công việc / KPI (nếu có)', 'text', '')}${field('exitRule', 'Quy tắc khi nghỉ việc, rút vốn, chấm dứt hợp tác', 'text', '')}${field('cycle', 'Chu kỳ trả', 'select', '', { options: ['Theo kỳ chia lợi nhuận', 'Hàng quý', 'Hàng năm'].map(x => opt(x, x)).join('') })}${field('payMech', 'Phương thức thanh toán', 'select', '', { options: ['Bên nhường tự trả ngoài công ty', 'Công ty chi hộ theo ủy quyền hợp lệ', 'Công ty chịu (thưởng — chi phí, thuế theo bản chất)'].map(x => opt(x, x)).join('') })}${field('docs', 'Hồ sơ, xác nhận pháp lý / kế toán', 'text', '', { req: 1 })}</div>
    <div class="quote" id="rtQ"></div>`, f => {
    if (!f.nature) return 'Tặng / chuyển nhượng phần vốn thật: dùng chức năng "Biến động phần vốn".'; if (f.giver === f.receiver) return 'Bên nhường và bên hưởng phải khác nhau.'; if (!f.docs.trim()) return 'Nhập hồ sơ.';
    const r = { id: nextId('QL-', db.profitRights || [], 3), nature: f.nature, giver: f.giver, receiver: f.receiver, scope: f.scope.trim(), source: f.source.trim(), basis: f.basis, value: num(f.value), cap: num(f.cap), order: num(f.order), signDate: f.signDate, effDate: f.effDate, endDate: f.endDate, afterRecovery: !!f.afterRecovery, recoveryPct: num(f.recoveryPct), kpi: f.kpi.trim(), exitRule: f.exitRule.trim(), cycle: f.cycle, payMech: f.payMech, docs: f.docs.trim(), status: 'Chờ duyệt', by: who(), history: [{ at: new Date().toISOString(), user: who(), action: 'Lập, trình duyệt' }] };
    const conflict = (db.profitRights || []).filter(x => x.status === 'Hiệu lực' && x.giver === r.giver && x.order === r.order); if (conflict.length) return 'Trùng thứ tự với ' + conflict.map(x => x.id).join(', ') + ' của cùng bên nhường: đặt thứ tự khác.';
    db.profitRights = (db.profitRights || []).concat([r]); log('Thỏa thuận hưởng thêm lợi nhuận', r.id + ' · ' + memName(r.giver) + ' → ' + memName(r.receiver)); commit('Đã trình duyệt ' + r.id + ' (không thay đổi sổ sở hữu)');
  });
  const upd = () => { const f = Object.fromEntries(new FormData($('sheet'))), sh = ownershipAt(f.effDate || T), X = 500e6, sp = N.econSplit(X, sh, [{ id: 'mới', giver: f.giver, receiver: f.receiver, basis: f.basis, value: num(f.value), cap: num(f.cap) }]); $('rtQ').innerHTML = 'Minh họa với 500 triệu lợi nhuận được duyệt chia: ' + Object.entries(sp.rows).map(([k, o]) => esc(memName(k)) + ' ' + pctS(o.own) + ' sở hữu → ' + vnd(o.econ)).join(' · ') + (sp.warn.length ? '<br><span class="neg">' + sp.warn.map(esc).join('<br>') + '</span>' : '') + '<br><span class="mute">Sở hữu, vốn thực góp giữ nguyên.</span>'; };
  $('sheet').oninput = upd; upd();
}
// ---------- Tiền gửi có kỳ hạn & lãi (39) ----------
function vgDeposits() {
  const L = (db.bankDeposits || []).slice().reverse(), I = (db.interestTx || []).slice().reverse();
  const act = L.filter(d => d.status === 'Đang gửi'), soon = act.filter(d => d.maturity && d.maturity <= addDays(T, 15));
  rx('Tiền gửi có kỳ hạn', [['Mã', 'Ngân hàng', 'Sổ', 'Ngày gửi', 'Gốc', 'Kỳ hạn', 'Đáo hạn', 'Lãi suất', 'Trả lãi', 'Số dư', 'Lãi dự kiến', 'Lãi đã ghi nhận', 'Lãi còn phải thu', 'Trạng thái'], ...L.map(d => [d.id, d.bank, d.acc || '', d.openDate, d.principal, d.term, d.maturity, d.rate, d.payMode, N.depositBalance(db, d), N.expectedInterest(d), (db.interestTx || []).filter(x => x.deposit === d.id).reduce((t, x) => t + (+x.revenue || 0), 0), N.interestReceivable(db, d.id), d.status])]);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Gửi, rút gốc là chuyển tiền giữa tài khoản và khoản tiền gửi, không phải doanh thu, chi phí. Tiền gửi có kỳ hạn không tính là tiền khả dụng. Lãi ghi doanh thu tài chính đúng kỳ; nhận lãi đã ghi trước thì chỉ giảm phải thu.</p>${PAYR() ? '<button class="btn" data-act="dep-new">+ Gửi tiền có kỳ hạn</button>' : ''}</div>
  <div class="kpis">${kpi('Đang gửi', tr(act.reduce((t, d) => t + N.depositBalance(db, d), 0)), act.length + ' khoản', true)}${kpi('Lãi dự kiến', tr(act.reduce((t, d) => t + N.expectedInterest(d), 0)), '')}${kpi('Lãi còn phải thu', tr(N.interestReceivable(db)), '')}${kpi('Sắp đáo hạn (15 ngày)', soon.length, soon.map(d => d.id).join(', '))}</div>
  ${table([{ h: 'Mã' }, { h: 'Ngân hàng / sổ' }, { h: 'Ngày gửi → đáo hạn' }, { h: 'Gốc', n: 1 }, { h: 'Lãi suất / trả lãi' }, { h: 'Số dư', n: 1 }, { h: 'Lãi dự kiến', n: 1 }, { h: 'Đã ghi nhận', n: 1 }, { h: 'Còn phải thu', n: 1 }, { h: 'Trạng thái' }, { h: '' }], L.map(d => { const recog = (db.interestTx || []).filter(x => x.deposit === d.id && x.status !== 'Hủy').reduce((t, x) => t + (+x.revenue || 0), 0); return [esc(d.id), esc(d.bank + ' ' + (d.acc || '')), fmtD(d.openDate) + ' → ' + fmtD(d.maturity) + (d.status === 'Đang gửi' && d.maturity <= addDays(T, 15) ? ' <span class="b warn">sắp đáo hạn</span>' : ''), money(d.principal), d.rate + '%/năm · ' + esc(d.payMode) + (d.renew ? ' · tái tục' : ''), money(N.depositBalance(db, d)), money(N.expectedInterest(d)), money(recog), money(N.interestReceivable(db, d.id)), esc(d.status), PAYR() && d.status === 'Đang gửi' ? `<button class="btn sm" data-act="lai-new" data-id="${esc(d.id)}">Lãi</button> <button class="btn sm ghost" data-act="dep-close" data-id="${esc(d.id)}">Tất toán / rút</button>` : '']; }), { empty: 'Chưa có khoản tiền gửi.' })}
  ${sec('Bút toán lãi tiền gửi', '', table([{ h: 'Ngày' }, { h: 'Khoản gửi' }, { h: 'Nghiệp vụ' }, { h: 'Số tiền', n: 1 }, { h: 'Doanh thu tài chính ghi nhận', n: 1 }, { h: 'Chứng từ' }], I.map(x => [fmtD(x.date), esc(x.deposit), esc(x.kind), money(x.amount), money(x.revenue || 0), esc(x.doc || '')]), { empty: 'Chưa có.' }))}`;
}
function depForm() {
  modal('Gửi tiền có kỳ hạn', `<div class="fg">${field('bank', 'Ngân hàng', 'text', '', { req: 1 })}${field('acc', 'Số sổ / tài khoản tiền gửi (4 số cuối)', 'text', '')}${field('from', 'Chuyển từ tài khoản', 'select', '', { options: accList().map(x => opt(x, x)).join('') })}${field('openDate', 'Ngày gửi', 'date', T)}${field('principal', 'Số tiền gốc', 'number', '', { min: 1, step: 1e6 })}${field('term', 'Kỳ hạn (tháng)', 'number', 6, { min: 1 })}${field('rate', 'Lãi suất (%/năm)', 'number', 5, { min: 0, step: 0.01 })}${field('payMode', 'Phương thức trả lãi', 'select', '', { options: ['Cuối kỳ', 'Hàng tháng', 'Nhập gốc'].map(x => opt(x, x)).join('') })}${field('renew', 'Tự động tái tục', 'checkbox', false)}${field('doc', 'Chứng từ, hợp đồng tiền gửi', 'text', '')}${field('hist', 'Nhập lịch sử: tiền đã chuyển trước đây (không tạo bút toán chuyển tiền)', 'checkbox', false, { full: 1 })}</div>`, f => {
    const v = num(f.principal); if (v <= 0) return 'Nhập số tiền gốc.'; if (!f.bank.trim()) return 'Nhập ngân hàng.'; if (lockedDate(f.openDate)) return 'Kỳ đã khóa.';
    const d = { id: nextId('TG-', db.bankDeposits || [], 3), bank: f.bank.trim(), acc: f.acc.trim().replace(/\d(?=\d{4})/g, '*'), openDate: f.openDate, principal: v, term: num(f.term), maturity: N.addMonths(f.openDate, num(f.term)), rate: num(f.rate), payMode: f.payMode, renew: !!f.renew, doc: f.doc.trim(), status: 'Đang gửi', from: f.from, by: who() };
    if (!f.hist) d.transfer = transferPush(f.from, DEP_ACC, v, f.openDate, 'Gửi tiền có kỳ hạn ' + d.id + ' · ' + d.bank, { ref: 'dep:' + d.id, doc: d.doc }); else d.transfer = transferPush(f.from, DEP_ACC, v, f.openDate, 'Nhập lịch sử: tiền gửi ' + d.id, { ref: 'dep:' + d.id, doc: d.doc, hist: true });
    db.bankDeposits = (db.bankDeposits || []).concat([d]); log('Gửi tiền có kỳ hạn', d.id + ' · ' + vnd(v)); commit('Đã ghi ' + d.id);
  });
}
function intForm(id) {
  const d = db.bankDeposits.find(x => x.id === id), recv = N.interestReceivable(db, id);
  modal('Lãi tiền gửi · ' + id, `<p>Lãi dự kiến cả kỳ ${vnd(N.expectedInterest(d))} · lãi đã ghi nhận chưa nhận ${vnd(recv)}.</p><div class="fg">${field('kind', 'Nghiệp vụ', 'select', '', { options: ['Ghi nhận lãi dồn tích', 'Nhận lãi', 'Lãi nhập gốc'].map(x => opt(x, x)).join('') })}${field('date', 'Ngày (kỳ ghi nhận / ngày nhận theo sao kê)', 'date', T)}${field('amount', 'Số tiền lãi', 'number', '', { min: 1, step: 1000 })}${field('account', 'Tài khoản nhận lãi (khi nhận)', 'select', '', { options: accList().map(x => opt(x, x)).join('') })}${field('doc', 'Chứng từ, sao kê', 'text', '')}</div>
    <p class="mute" style="font-size:12px">Nhận lãi: phần đã ghi nhận dồn tích trước đó chỉ giảm phải thu, không ghi doanh thu lần hai. Lãi nhập gốc tăng số dư tiền gửi, không tạo thu tiền mặt.</p>`, f => {
    const v = num(f.amount); if (v <= 0) return 'Nhập số tiền.'; if (lockedDate(f.date)) return 'Kỳ đã khóa.';
    const x = { id: nextId('LTG-', db.interestTx || [], 5), deposit: id, kind: f.kind, date: f.date, amount: v, doc: f.doc.trim(), by: who(), status: 'Đã ghi' };
    x.revenue = f.kind === 'Ghi nhận lãi dồn tích' ? v : Math.max(0, v - Math.max(0, recv));
    if (f.kind === 'Nhận lãi') x.ledger = ledgerPush({ type: 'thu', date: f.date, amount: v, party: d.bank, cat: 'Lãi tiền gửi', note: 'Lãi ' + d.id, ref: 'int:' + x.id, account: f.account, doc: x.doc });
    if (f.kind === 'Lãi nhập gốc') x.ledger = ledgerPush({ type: 'thu', date: f.date, amount: v, party: d.bank, cat: 'Lãi nhập gốc', note: 'Lãi nhập gốc ' + d.id, ref: 'int:' + x.id, account: DEP_ACC, doc: x.doc });
    db.interestTx = (db.interestTx || []).concat([x]); log('Lãi tiền gửi', x.id + ' · ' + f.kind + ' · ' + vnd(v) + ' · doanh thu ' + vnd(x.revenue)); commit('Đã ghi ' + x.id);
  });
}
function depCloseForm(id) {
  const d = db.bankDeposits.find(x => x.id === id), bal = N.depositBalance(db, d), early = T < d.maturity;
  modal((early ? 'Rút trước hạn · ' : 'Tất toán · ') + id, `<p>Số dư gốc (gồm lãi nhập gốc) ${vnd(bal)}${early ? ' · <b class="neg">trước ngày đáo hạn ' + fmtD(d.maturity) + '</b>' : ''}.</p><div class="fg">${field('date', 'Ngày tất toán', 'date', T)}${field('to', 'Chuyển về tài khoản', 'select', '', { options: accList().filter(x => x !== DEP_ACC).map(x => opt(x, x)).join('') })}${field('interest', 'Tiền lãi nhận khi tất toán (theo sao kê)', 'number', 0, { min: 0, step: 1000 })}${field('fee', 'Phí / lãi bị điều chỉnh do rút trước hạn', 'number', 0, { min: 0, step: 1000 })}${field('doc', 'Chứng từ', 'text', '')}</div>`, f => {
    if (lockedDate(f.date)) return 'Kỳ đã khóa.';
    transferPush(DEP_ACC, f.to, bal, f.date, 'Tất toán ' + d.id, { ref: 'dep:' + d.id, doc: f.doc.trim() });
    if (num(f.interest)) { const recv = N.interestReceivable(db, id), x = { id: nextId('LTG-', db.interestTx || [], 5), deposit: id, kind: 'Nhận lãi', date: f.date, amount: num(f.interest), revenue: num(f.interest) - Math.min(num(f.interest), Math.max(0, recv)), doc: f.doc.trim(), by: who(), status: 'Đã ghi' }; x.ledger = ledgerPush({ type: 'thu', date: f.date, amount: x.amount, party: d.bank, cat: 'Lãi tiền gửi', note: 'Lãi tất toán ' + d.id, ref: 'int:' + x.id, account: f.to, doc: x.doc }); db.interestTx = (db.interestTx || []).concat([x]);
      const left = Math.max(0, recv - num(f.interest)); if (left) db.interestTx.push({ id: nextId('LTG-', db.interestTx, 5), deposit: id, kind: 'Điều chỉnh lãi phải thu', date: f.date, amount: left, revenue: -left, doc: 'Lãi dự thu không nhận được (rút trước hạn / chênh lệch)', by: who(), status: 'Đã ghi' }); }
    if (num(f.fee)) ledgerPush({ type: 'chi', date: f.date, amount: num(f.fee), party: d.bank, cat: 'Phí ngân hàng', note: 'Phí rút trước hạn ' + d.id, account: f.to, doc: f.doc.trim() });
    d.status = 'Đã tất toán'; d.closeDate = f.date; d.early = early; log(early ? 'Rút tiền gửi trước hạn' : 'Tất toán tiền gửi', d.id + ' · ' + vnd(bal)); commit('Đã tất toán ' + d.id);
  });
}
// ---------- Chính sách thu hồi vốn & chia lợi nhuận (41, 42, 43) ----------
const POL_MODES = ['Chia ngay khi đủ điều kiện', 'Chỉ chia khi đạt tỷ lệ thu hồi vốn X%', 'Thu hồi đủ vốn theo thỏa thuận trước khi áp dụng tỷ lệ chia chính thức'];
const POL_BASE = ['Vốn thực chi đầu tư đủ điều kiện', 'Vốn thực góp ban đầu', 'Vốn theo thỏa thuận được duyệt'];
const policyAt = d => ((db.distPolicy || {}).versions || []).filter(v => v.effDate <= d).sort((a, b) => a.effDate.localeCompare(b.effDate)).slice(-1)[0] || null;
const dataStart = () => ym([...db.contracts.map(c => c.start), ...db.ledger.map(l => l.date), ...db.bookings.map(b => b.createdAt || T), histCfg().startDate || T, T].filter(Boolean).sort()[0]);
function recovery(d) { // tỷ lệ thu hồi quản trị = dòng tiền thuần thu hồi đủ điều kiện / vốn làm cơ sở
  const P = policyAt(d) || { base: POL_BASE[0] }, m = ym(d);
  const invested = db.units.reduce((t, u) => t + capital(u.id).cap, 0) + db.ticketContracts.reduce((t, c) => t + c.parts.reduce((x, p) => x + p.paid, 0), 0);
  const base = P.base === POL_BASE[1] ? N.capContrib(db, null, d) : P.base === POL_BASE[2] ? +P.baseAmount || 0 : invested;
  const recUnits = db.units.reduce((t, u) => t + capital(u.id).rec, 0), recTk = monthRange(dataStart(), m).reduce((t, x) => { const k = ticketsIn(x); return t + k.rev - k.cost; }, 0), rec = recUnits + recTk;
  return { base, rec, pct: base ? Math.round(rec / base * 1000) / 10 : null, unrec: Math.max(0, base - rec), over: Math.max(0, rec - base), basis: P.base, invested };
}
function vgPolicy() {
  const V0 = ((db.distPolicy || {}).versions || []).slice().reverse(), R = recovery(T), P = policyAt(T);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Các ngưỡng 60%, 80%, 100% chỉ là lựa chọn minh họa. Chính sách lưu theo phiên bản và ngày hiệu lực; đầu tư bổ sung không sửa ngược lịch sử. Công ty đã thu hồi vốn đầu tư (quản trị) không đồng nghĩa thành viên đã nhận lại vốn góp; hoàn vốn pháp lý không tự phát sinh từ chỉ số này.</p>${st.role === 'gd' ? '<button class="btn" data-act="pol-new">+ Phiên bản chính sách</button>' : ''}</div>
  <div class="kpis">${kpi('Tỷ lệ thu hồi quản trị', R.pct == null ? 'Chưa xác định' : pctS(R.pct), esc(R.basis), true)}${kpi('Vốn làm cơ sở', tr(R.base), '')}${kpi('Dòng tiền thuần đã thu hồi', tr(R.rec), 'căn + vé, sau chi phí vận hành')}${kpi(R.over ? 'Vượt mốc' : 'Vốn chưa thu hồi', tr(R.over || R.unrec), '')}</div>
  <p class="mute" style="font-size:12px">Công thức: tỷ lệ thu hồi = dòng tiền thuần thu hồi đủ điều kiện ÷ vốn làm cơ sở × 100%. Loại trừ vốn góp mới, khoản vay, tiền thu hộ, chuyển nội bộ. Vốn đã tính ở mẫu số (tiền thuê, cọc, setup, CCDC) không trừ lại ở tử số. Chính sách hiện hành: ${P ? esc(P.mode + (P.threshold ? ' · ' + P.threshold + '%' : '')) : '<b>chưa thiết lập — kỳ chia sẽ ở trạng thái "Chưa đủ điều kiện" cho đến khi giám đốc thiết lập</b>'}.</p>
  ${table([{ h: 'Hiệu lực từ' }, { h: 'Chính sách' }, { h: 'Ngưỡng', n: 1 }, { h: 'Cơ sở vốn' }, { h: 'Giai đoạn trước mốc' }, { h: 'Sau mốc' }, { h: 'Giữ lại / dự phòng' }, { h: 'Chu kỳ' }, { h: 'Hồ sơ' }], V0.map(v => [fmtD(v.effDate), esc(v.mode), v.threshold || '', esc(v.base + (v.baseAmount ? ' · ' + vnd(v.baseAmount) : '')), esc(v.preRule), esc(v.postRule), esc((v.retainPct || 0) + '% giữ lại · ' + (v.reservePct || 0) + '% dự phòng · làm tròn ' + vnd(v.rounding || 1000)), esc(v.cycle), esc(v.docs || '')]), { empty: 'Chưa có chính sách.' })}`;
}
function policyForm() {
  modal('Phiên bản chính sách thu hồi vốn & chia lợi nhuận', `<div class="fg">${field('effDate', 'Hiệu lực từ', 'date', T)}${field('mode', 'Chính sách', 'select', '', { options: POL_MODES.map(x => opt(x, x)).join('') })}${field('threshold', 'Ngưỡng thu hồi X% (nếu có)', 'number', 100, { min: 0 })}${field('base', 'Cơ sở vốn', 'select', '', { options: POL_BASE.map(x => opt(x, x)).join('') })}${field('baseAmount', 'Số vốn theo thỏa thuận (nếu chọn)', 'number', 0, { min: 0, step: 1e6 })}
    ${field('preRule', 'Trước mốc thu hồi', 'select', '', { options: ['Không chia', 'Ưu tiên phân phối lợi nhuận cho người thực bỏ vốn theo tỷ lệ tiền góp', 'Theo tỷ lệ sở hữu'].map(x => opt(x, x)).join('') })}${field('postRule', 'Sau mốc', 'select', '', { options: ['Theo tỷ lệ sở hữu', 'Theo tỷ lệ lợi nhuận hợp lệ trong thỏa thuận'].map(x => opt(x, x)).join('') })}
    ${field('retainPct', 'Giữ lại tái đầu tư (%)', 'number', 0, { min: 0, max: 100 })}${field('reservePct', 'Quỹ dự phòng (%)', 'number', 0, { min: 0, max: 100 })}${field('rounding', 'Làm tròn đến (đồng)', 'number', 1000, { min: 1 })}${field('cycle', 'Chu kỳ chia', 'select', '', { options: ['Hàng tháng', 'Hàng quý', '6 tháng', 'Hàng năm', 'Kỳ đặc biệt'].map(x => opt(x, x, 'Hàng quý')).join('') })}${field('minCash', 'Tiền khả dụng tối thiểu phải giữ lại', 'number', (db.cashSettings || {}).minCash || 0, { min: 0, step: 1e6 })}${field('docs', 'Quyết định, nghị quyết phê duyệt', 'text', '', { req: 1 })}</div>`, f => {
    if (!f.docs.trim()) return 'Nhập hồ sơ phê duyệt.'; const v = { effDate: f.effDate, mode: f.mode, threshold: f.mode === POL_MODES[0] ? 0 : num(f.threshold), base: f.base, baseAmount: num(f.baseAmount), preRule: f.preRule, postRule: f.postRule, retainPct: num(f.retainPct), reservePct: num(f.reservePct), rounding: Math.max(1, num(f.rounding)), cycle: f.cycle, minCash: num(f.minCash), docs: f.docs.trim(), by: who(), at: new Date().toISOString() };
    db.distPolicy = { versions: ((db.distPolicy || {}).versions || []).concat([v]) }; log('Chính sách chia lợi nhuận', v.effDate + ' · ' + v.mode); commit('Đã lưu chính sách');
  });
}
// ---------- Kỳ chia lợi nhuận (43, 44, 45) ----------
const DIV_ST = ['Dự kiến', 'Chờ đối soát', 'Chờ duyệt', 'Đã duyệt', 'Trả một phần', 'Trả đủ', 'Hoãn', 'Điều chỉnh'];
const taxRateOf = () => (db.cashSettings || {}).taxRate != null ? +db.cashSettings.taxRate : 20;
const monthProfit = m => summary(m).profit; // đã gồm lãi tiền gửi (doanh thu tài chính)
function profitPool(to) { // lợi nhuận sau thuế lũy kế đến kỳ, đã duyệt chia trước đó, chưa phân phối
  const ms = monthRange(dataStart(), ym(to)), pbt = ms.reduce((t, m) => t + monthProfit(m), 0), tax = Math.max(0, Math.round(pbt * taxRateOf() / 100)), pat = pbt - tax;
  const approved = (db.dividends || []).filter(d => ['Đã duyệt', 'Trả một phần', 'Trả đủ'].includes(d.status) && (d.closeDate || d.approvedAt || '').slice(0, 10) <= to).reduce((t, d) => t + (+d.amount || 0), 0);
  return { pbt, tax, pat, approved, undist: pat - approved };
}
const divPaidM = (d, mid) => db.ledger.filter(l => l.ref === 'div:' + d.id + (mid ? ':' + mid : '') || (!mid && String(l.ref || '').startsWith('div:' + d.id + ':'))).reduce((t, l) => t + l.amount, 0);
function divCompute(o) { // o: { amount, closeDate, rightDate } → bảng pháp lý + quyền lợi kinh tế + nghĩa vụ thanh toán
  const P = policyAt(o.closeDate), R = recovery(o.closeDate), sh = ownershipAt(o.rightDate || o.closeDate), warn = [];
  let stage = 'Sau mốc', rule = P ? P.postRule : 'Theo tỷ lệ sở hữu';
  if (!P) warn.push('Chưa thiết lập chính sách chia lợi nhuận.');
  else if (P.mode !== POL_MODES[0] && (R.pct == null || R.pct < (+P.threshold || 100))) { stage = 'Trước mốc'; rule = P.preRule; if (rule === 'Không chia') warn.push('Chưa đạt mốc thu hồi ' + P.threshold + '% (hiện ' + pctS(R.pct) + '): chính sách không chia trước mốc.'); }
  let shares = sh; if (rule.startsWith('Ưu tiên')) { const c = {}; let t = 0; for (const m of db.members || []) { const g = N.capContrib(db, m.id, o.closeDate); if (g > 0) { c[m.id] = g; t += g; } } shares = {}; for (const k in c) shares[k] = Math.round(c[k] / t * 1e6) / 1e4; }
  const legal = N.econSplit(o.amount, sh, []).rows, rights = stage === 'Sau mốc' || !rule.startsWith('Ưu tiên') ? N.rightsActive(db, o.closeDate, R.pct) : [], ec = N.econSplit(o.amount, shares, rights);
  warn.push(...ec.warn);
  const rows = {}; for (const [k, v] of Object.entries(ec.rows)) { const m = (db.members || []).find(x => x.id === k) || {}; rows[k] = { own: (sh[k] || 0), base: v.base, given: v.given, received: v.received, econ: v.econ, companyPays: v.base, outsideIn: 0, outsideOut: 0, taxRate: +m.taxRate || 0 }; }
  for (const r of ec.applied) { const amt = r._amt || 0; if (!amt) continue; if (r.payMech.startsWith('Công ty chi hộ')) { rows[r.giver].companyPays -= amt; rows[r.receiver].companyPays += amt; } else if (r.payMech.startsWith('Bên nhường')) { rows[r.giver].outsideOut += amt; rows[r.receiver].outsideIn += amt; } }
  for (const k in rows) { const x = rows[k]; x.tax = Math.round(Math.max(0, x.companyPays) * x.taxRate / 100); x.net = x.companyPays - x.tax; }
  return { rows, legal, stage, rule, rec: R, policy: P, warn, rights: ec.applied.map(r => ({ id: r.id, giver: r.giver, receiver: r.receiver, amount: r._amt || 0, payMech: r.payMech })) };
}
function vgPeriods() {
  const L = (db.dividends || []).slice().reverse(), pool = profitPool(T), bal = balances(), avail = cashSum(bal) - restricted().total;
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Quy trình: kế toán đối soát, khóa số liệu → hệ thống tính dự kiến → kiểm tra mốc thu hồi, khả năng chi trả → giám đốc duyệt → chứng từ thanh toán → công bố. Chỉ kỳ đã duyệt mới là nghĩa vụ chính thức; không tự chuyển tiền. Chia lợi nhuận không phải chi phí kinh doanh.</p>${PAYR() ? '<button class="btn" data-act="div-new2">+ Lập kỳ chia lợi nhuận</button>' : ''}</div>
  <div class="kpis">${kpi('Lợi nhuận sau thuế lũy kế (tạm tính)', tr(pool.pat), 'thuế tạm tính ' + taxRateOf() + '%', true)}${kpi('Đã duyệt chia', tr(pool.approved), '')}${kpi('Lợi nhuận chưa phân phối', `<span class="${pool.undist < 0 ? 'neg' : ''}">${tr(pool.undist)}</span>`, pool.undist < 0 ? 'còn lỗ lũy kế' : '')}${kpi('Tiền khả dụng (trừ tiền hạn chế)', tr(avail), '')}</div>
  ${table([{ h: 'Mã' }, { h: 'Kỳ' }, { h: 'Ngày chốt / xác định quyền' }, { h: 'Được phép chia', n: 1 }, { h: 'Đề xuất', n: 1 }, { h: 'Đã duyệt', n: 1 }, { h: 'Đã trả', n: 1 }, { h: 'Còn phải trả', n: 1 }, { h: 'Hạn thanh toán' }, { h: 'Trạng thái' }], L.map(d => Object.assign([esc(d.id), esc(d.period || ''), fmtD(d.closeDate || '') + (d.rightDate ? ' / ' + fmtD(d.rightDate) : ''), d.maxAllowed != null ? money(d.maxAllowed) : '—', money(d.proposed || d.amount || 0), ['Đã duyệt', 'Trả một phần', 'Trả đủ'].includes(d.status) ? money(d.amount) : '—', money(divPaidM(d)), money(['Đã duyệt', 'Trả một phần', 'Trả đủ'].includes(d.status) ? (+d.amount || 0) - divPaidM(d) : 0), fmtD(d.payDate || ''), `<span class="b ${d.status === 'Trả đủ' ? 'ok' : ['Đã duyệt', 'Trả một phần'].includes(d.status) ? 'warn' : 'mute'}">${esc(d.status)}</span>`], { _click: 'div-open', _id: d.id })), { empty: 'Chưa có kỳ chia.' })}`;
}
function divForm() {
  const P = policyAt(T);
  modal('Lập kỳ chia lợi nhuận', `<div class="fg">${field('period', 'Tên kỳ', 'text', 'Quý ' + (Math.floor((+st.month.slice(5) - 1) / 3) + 1) + '/' + st.month.slice(0, 4))}${field('cycle', 'Chu kỳ', 'select', '', { options: ['Hàng tháng', 'Hàng quý', '6 tháng', 'Hàng năm', 'Kỳ đặc biệt'].map(x => opt(x, x, P ? P.cycle : 'Hàng quý')).join('') })}${field('from', 'Từ ngày', 'date', st.month.slice(0, 4) + '-01-01')}${field('to', 'Đến ngày', 'date', N.monthEnd(st.month))}${field('closeDate', 'Ngày chốt', 'date', T)}${field('rightDate', 'Ngày xác định người có quyền hưởng', 'date', T)}${field('payDate', 'Hạn thanh toán', 'date', addDays(T, 15))}${field('proposed', 'Số đề xuất chia', 'number', '', { min: 0, step: 1e6 })}${field('obligations', 'Nghĩa vụ đã duyệt chưa phản ánh trong số dư (nếu có)', 'number', 0, { min: 0, step: 1e6 })}${field('note', 'Ghi chú', 'text', '')}</div><div class="quote" id="dvQ"></div>`, f => {
    const c = calc(f); if (c.err) return c.err;
    const d = { id: nextId('CL-', db.dividends || [], 4), period: f.period.trim(), cycle: f.cycle, from: f.from, to: f.to, closeDate: f.closeDate, rightDate: f.rightDate, payDate: f.payDate, proposed: c.prop, amount: c.prop, maxAllowed: c.max, pool: c.pool, cash: c.avail, warn: c.warn, rows: c.r.rows, legal: c.r.legal, stage: c.r.stage, rule: c.r.rule, rights: c.r.rights, policySnap: c.r.policy, recovery: { pct: c.r.rec.pct, base: c.r.rec.base, rec: c.r.rec.rec }, status: c.warn.length ? 'Chờ đối soát' : 'Chờ duyệt', by: who(), at: new Date().toISOString(), note: f.note.trim(), outside: [], history: [{ at: new Date().toISOString(), user: who(), action: 'Lập kỳ, đề xuất ' + vnd(c.prop) }] };
    db.dividends = (db.dividends || []).concat([d]); log('Lập kỳ chia lợi nhuận', d.id + ' · ' + d.period + ' · ' + vnd(d.proposed)); commit('Đã lập ' + d.id + ' (' + d.status + ')');
  }, 'Lập kỳ');
  function calc(f) {
    const pool = profitPool(f.to || T), P = policyAt(f.closeDate || T), bal = balances(f.closeDate), avail = cashSum(bal) - restricted().total - num(f.obligations), keep = P ? (+P.minCash || 0) : 0;
    const max0 = Math.max(0, pool.undist) * (1 - ((P ? +P.retainPct || 0 : 0) + (P ? +P.reservePct || 0 : 0)) / 100), rnd = P ? +P.rounding || 1000 : 1000, max = Math.floor(max0 / rnd) * rnd, prop = Math.floor(num(f.proposed) / rnd) * rnd, warn = [];
    if (pool.undist <= 0) warn.push('Còn lỗ lũy kế / không có lợi nhuận chưa phân phối: không đủ điều kiện chia.');
    if (prop > max) warn.push('Số đề xuất ' + vnd(prop) + ' vượt lợi nhuận được phép chia ' + vnd(max) + '.');
    if (avail - prop < keep) warn.push('Sau khi chia, tiền khả dụng còn ' + vnd(avail - prop) + ' (dưới mức giữ lại ' + vnd(keep) + ') — cân nhắc hoãn hoặc giảm.');
    const r = divCompute({ amount: prop, closeDate: f.closeDate || T, rightDate: f.rightDate }); warn.push(...r.warn);
    if (!Object.keys(r.rows).length) return { err: 'Chưa có bảng sở hữu tại ngày xác định quyền hưởng.', r, warn };
    if (prop <= 0) return { err: 'Nhập số đề xuất chia.', r, warn };
    return { pool, avail, max, prop, r, warn };
  }
  const upd = () => { const f = Object.fromEntries(new FormData($('sheet'))), c = calc({ ...f, proposed: f.proposed || 0 }); $('dvQ').innerHTML = `Lợi nhuận trước thuế lũy kế ${vnd(c.pool ? c.pool.pbt : 0)} · sau thuế ${vnd(c.pool ? c.pool.pat : 0)} · đã duyệt chia ${vnd(c.pool ? c.pool.approved : 0)} · <b>được phép chia tối đa ${vnd(c.max || 0)}</b> · tiền khả dụng ${vnd(c.avail || 0)}<br>Giai đoạn: ${esc(c.r.stage)} · quy tắc: ${esc(c.r.rule)} · thu hồi ${pctS(c.r.rec.pct)}${c.r.rows ? '<br>' + Object.entries(c.r.rows).map(([k, x]) => esc(memName(k)) + ': pháp lý ' + money(x.base) + (x.given ? ' − nhường ' + money(x.given) : '') + (x.received ? ' + nhận ' + money(x.received) : '') + ' = <b>' + money(x.econ) + '</b>').join(' · ') : ''}${(c.warn || []).length ? '<div class="neg">' + c.warn.map(esc).join('<br>') + '</div>' : ''}${c.err ? '<div class="neg">' + esc(c.err) + '</div>' : ''}`; };
  $('sheet').oninput = upd; upd();
}
function divOpen(id) {
  const d = db.dividends.find(x => x.id === id), legacy = !d.rows, appr = ['Đã duyệt', 'Trả một phần', 'Trả đủ'].includes(d.status);
  if (legacy) return modal('Kỳ chia ' + d.id, `<p>${esc(d.period)} · ${vnd(d.amount)} · ${esc(d.status)} · đã trả ${vnd(divPaid(d))}</p><p class="mute">Kỳ lập theo cách cũ (không có bảng chi tiết thành viên).</p>`, null);
  const rows = Object.entries(d.rows);
  modal('Kỳ chia lợi nhuận ' + d.id + ' · ' + d.period, `<div class="kv"><span>Kỳ lợi nhuận</span><b>${fmtD(d.from)} → ${fmtD(d.to)}</b><span>Ngày chốt / xác định quyền / hạn trả</span><span>${fmtD(d.closeDate)} / ${fmtD(d.rightDate)} / ${fmtD(d.payDate)}</span><span>Lợi nhuận chưa phân phối tại ngày chốt</span><span>${vnd(d.pool ? d.pool.undist : 0)} (sau thuế, đã trừ các kỳ đã duyệt)</span><span>Được phép chia / đề xuất / duyệt</span><span>${vnd(d.maxAllowed)} / ${vnd(d.proposed)} / ${appr ? vnd(d.amount) : '—'}</span><span>Giai đoạn, quy tắc</span><span>${esc(d.stage + ' · ' + d.rule)} · thu hồi ${pctS((d.recovery || {}).pct)}</span><span>Trạng thái</span><span>${esc(d.status)}</span></div>
    ${(d.warn || []).length ? '<p class="note">' + d.warn.map(esc).join('<br>') + '</p>' : ''}
    ${sec('Bảng phân phối & quyền lợi kinh tế', 'Bảng pháp lý theo tỷ lệ sở hữu tại ngày xác định quyền; điều chỉnh theo thỏa thuận hưởng thêm đã duyệt. Ảnh chụp dữ liệu, chính sách tại ngày chốt — sửa tỷ lệ về sau không đổi bảng này.', table([{ h: 'Thành viên' }, { h: 'Sở hữu', n: 1 }, { h: 'Pháp lý (theo sở hữu)', n: 1 }, { h: 'Nhường đi', n: 1 }, { h: 'Nhận thêm', n: 1 }, { h: 'Quyền lợi kinh tế', n: 1 }, { h: 'Công ty trả', n: 1 }, { h: 'Thuế khấu trừ', n: 1 }, { h: 'Thực nhận từ công ty', n: 1 }, { h: 'Đã trả', n: 1 }, { h: 'Nhận từ thành viên khác', n: 1 }, { h: '' }], rows.map(([k, x]) => { const pd = divPaidM(d, k), outIn = (d.outside || []).filter(o => o.to === k).reduce((t, o) => t + o.amount, 0); return [esc(memName(k)), pctS(x.own), money(x.base), x.given ? '−' + money(x.given) : '0', x.received ? '+' + money(x.received) : '0', '<b>' + money(x.econ) + '</b>', money(x.companyPays), money(x.tax), money(x.net), money(pd), x.outsideIn ? money(outIn) + ' / ' + money(x.outsideIn) : '', appr && PAYR() && pd < x.net ? `<button class="btn sm" data-act="div-pay2" data-id="${esc(d.id + '|' + k)}">Ghi chi trả</button>` : '']; }), { stack: false }))}
    ${(d.rights || []).length ? sec('Điều chuyển quyền lợi theo thỏa thuận', 'Khoản nhường từ quyền lợi của bên nhường không phải một kỳ chia mới. Bên nhường tự trả ngoài công ty: chỉ theo dõi đối soát, không giảm quỹ công ty.', table([{ h: 'Thỏa thuận' }, { h: 'Bên nhường → bên hưởng' }, { h: 'Số tiền', n: 1 }, { h: 'Cơ chế' }, { h: 'Đã đối soát', n: 1 }, { h: '' }], d.rights.map(r => { const done = (d.outside || []).filter(o => o.right === r.id).reduce((t, o) => t + o.amount, 0); return [esc(r.id), esc(memName(r.giver) + ' → ' + memName(r.receiver)), money(r.amount), esc(r.payMech), r.payMech.startsWith('Bên nhường') ? money(done) : 'Công ty chi hộ', appr && PAYR() && r.payMech.startsWith('Bên nhường') && done < r.amount ? `<button class="btn sm ghost" data-act="div-out" data-id="${esc(d.id + '|' + r.id)}">Ghi nhận đã trả ngoài công ty</button>` : '']; }), { stack: false })) : ''}
    <p class="mute" style="font-size:12px">${(d.history || []).map(h => new Date(h.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) + ' ' + esc(h.user || '') + ': ' + esc(h.action)).join('<br>')}</p>
    <div class="bar">${!appr && d.status !== 'Hoãn' && PAYR() && d.status === 'Chờ đối soát' ? `<button class="btn ghost" data-act="div-st" data-id="${esc(d.id + '|Chờ duyệt')}">Kế toán đã đối soát → trình duyệt</button>` : ''}${!appr && st.role === 'gd' && ['Chờ duyệt', 'Chờ đối soát'].includes(d.status) ? `<button class="btn" data-act="div-approve2" data-id="${esc(d.id)}">Giám đốc duyệt</button><button class="btn ghost" data-act="div-st" data-id="${esc(d.id + '|Hoãn')}">Hoãn</button>` : ''}</div>`, null);
}
// ---------- Kết quả kinh doanh hợp nhất (40) ----------
function vgResults() {
  const y = st.month.slice(0, 4), ms = monthRange(y + '-01', st.month), tax = taxRateOf(), H = histCfg(), off = (H.officialPBT || {})[y];
  const rows = ms.map(m => { const s = summary(m), fin = N.finRevenue(db, m), finExp = N.opexOf(db, m, l => ['Lãi vay', 'Phí ngân hàng'].includes(l.cat)), oper = s.profit - fin + finExp, pbt = s.profit, dist = (db.dividends || []).filter(d => ['Đã duyệt', 'Trả một phần', 'Trả đủ'].includes(d.status) && ym((d.closeDate || d.approvedAt || '').slice(0, 10)) === m).reduce((t, d) => t + (+d.amount || 0), 0); return { m, rev: s.revenue, oper, fin, finExp, pbt, taxE: 0, dist, sur: s.tickets.surRev || 0 }; });
  const pbtY = rows.reduce((t, r) => t + r.pbt, 0), taxY = Math.max(0, Math.round(pbtY * tax / 100)), pool = profitPool(N.monthEnd(st.month));
  rx('KQKD hợp nhất ' + y, [['Tháng', 'Doanh thu quản trị', 'Lợi nhuận hoạt động kinh doanh', 'Doanh thu tài chính (lãi tiền gửi)', 'Chi phí tài chính', 'Lợi nhuận trước thuế', 'Phân phối đã duyệt'], ...rows.map(r => [r.m, r.rev, r.oper, r.fin, r.finExp, r.pbt, r.dist]), ['Năm ' + y, rows.reduce((t, r) => t + r.rev, 0), rows.reduce((t, r) => t + r.oper, 0), rows.reduce((t, r) => t + r.fin, 0), rows.reduce((t, r) => t + r.finExp, 0), pbtY, rows.reduce((t, r) => t + r.dist, 0)]]);
  return `<p class="mute" style="font-size:13px">Tổng hợp doanh thu phòng, vé, combo, phụ thu, phí quản lý, cung ứng dịch vụ thuộc công ty; loại trừ tiền thu hộ, cọc phải hoàn, vốn góp, chuyển nội bộ. Khoản đã phân bổ không tính lại. Đây là báo cáo quản trị; số kế toán chính thức nhập ở dưới để đối chiếu.</p>
  <div class="kpis">${kpi('Lợi nhuận trước thuế ' + y + ' (đến ' + fmtM(st.month) + ')', tr(pbtY), 'gồm lãi tiền gửi ' + tr(rows.reduce((t, r) => t + r.fin, 0)), true)}${kpi('Thuế TNDN tạm tính', tr(taxY), tax + '% (kế toán xác nhận)')}${kpi('Lợi nhuận sau thuế', tr(pbtY - taxY), '')}${kpi('Lợi nhuận chưa phân phối lũy kế', tr(pool.undist), pool.undist < 0 ? 'lỗ lũy kế' : 'sau các kỳ đã duyệt')}</div>
  ${table([{ h: 'Tháng' }, { h: 'Doanh thu quản trị', n: 1 }, { h: 'LN hoạt động kinh doanh', n: 1 }, { h: 'Doanh thu tài chính', n: 1 }, { h: 'Chi phí tài chính', n: 1 }, { h: 'LN trước thuế', n: 1 }, { h: 'Phân phối đã duyệt (không phải chi phí)', n: 1 }], rows.map(r => [fmtM(r.m), money(r.rev), money(r.oper), money(r.fin), money(r.finExp), `<b class="${r.pbt < 0 ? 'neg' : ''}">${money(r.pbt)}</b>`, money(r.dist)]), { stack: false, foot: ['Cộng', money(rows.reduce((t, r) => t + r.rev, 0)), money(rows.reduce((t, r) => t + r.oper, 0)), money(rows.reduce((t, r) => t + r.fin, 0)), money(rows.reduce((t, r) => t + r.finExp, 0)), money(pbtY), money(rows.reduce((t, r) => t + r.dist, 0))] })}
  ${sec('Đối chiếu với số liệu kế toán chính thức', '', `<div class="kv"><span>Lợi nhuận trước thuế kế toán năm ${y}</span><b>${off != null ? vnd(off) : 'Chưa nhập'}</b><span>Chênh lệch quản trị − kế toán</span><b class="${off != null && Math.abs(pbtY - off) > 1000 ? 'neg' : ''}">${off != null ? vnd(pbtY - off) : '—'}</b><span>Giải trình</span><span>${esc(((H.officialNote || {})[y]) || '')}</span></div>${PAYR() ? `<button class="btn sm ghost" data-act="off-pbt" data-id="${y}">Nhập số kế toán chính thức</button>` : ''}`)}`;
}
// ---------- Công bố cho thành viên (46) ----------
function memberSnapshot(m) {
  const pool = profitPool(N.monthEnd(m)), R = recovery(N.monthEnd(m)), ms = monthRange(m.slice(0, 4) + '-01', m), bal = balances(N.monthEnd(m));
  return { m, at: new Date().toISOString(), capital: N.capContrib(db, null, N.monthEnd(m)), invested: R.invested, recoveryPct: R.pct, unrecovered: R.unrec, revenue: ms.reduce((t, x) => t + summary(x).revenue, 0), pbt: ms.reduce((t, x) => t + summary(x).profit, 0), interest: ms.reduce((t, x) => t + N.finRevenue(db, x), 0), pat: pool.pat, undist: pool.undist, available: Math.round(cashSum(bal) - restricted().total), nextDate: (policyAt(T) || {}).cycle || 'Chưa thiết lập', reason: '' };
}
function vgPublish() {
  const L = (db.memberReports || []).slice().reverse();
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Thành viên chỉ thấy số liệu tổng hợp đã được công bố. Không thấy lương, khách hàng, số tài khoản đầy đủ, giao dịch riêng của thành viên khác.</p>${PAYR() ? '<button class="btn" data-act="pub-new">Công bố số liệu kỳ ' + fmtM(st.month) + '</button>' : ''}</div>
  ${table([{ h: 'Kỳ' }, { h: 'Công bố lúc' }, { h: 'Vốn thực góp', n: 1 }, { h: 'Thu hồi', n: 1 }, { h: 'Doanh thu năm', n: 1 }, { h: 'LN trước thuế năm', n: 1 }, { h: 'Lãi ngân hàng', n: 1 }, { h: 'Chưa phân phối', n: 1 }, { h: 'Ghi chú cho thành viên' }], L.map(r => [fmtM(r.m), new Date(r.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }), money(r.capital), pctS(r.recoveryPct), money(r.revenue), money(r.pbt), money(r.interest), money(r.undist), esc(r.reason || '')]), { empty: 'Chưa công bố.' })}`;
}
V['cong-tv'] = () => {
  const mid = st.role === 'tv' ? st.who : (st.filter.tvm || ((db.members || [])[0] || {}).id);
  if (!mid) return '<div class="empty">Chưa có thành viên góp vốn.</div>';
  const m = (db.members || []).find(x => x.id === mid) || { id: mid, name: mid }, sh = ownershipAt(T), e = econPct(), rep = (db.memberReports || []).slice(-1)[0];
  const divs = (db.dividends || []).filter(d => d.rows && d.rows[mid]), txs = (db.capitalTx || []).filter(x => x.member === mid), evs = (db.ownershipEvents || []).filter(x => x.status === 'Đã xác lập' && (x.from === mid || x.to === mid || (x.shares || {})[mid] != null));
  const rights = (db.profitRights || []).filter(r => r.status === 'Hiệu lực' && (r.giver === mid || r.receiver === mid));
  const lbl = d => { const appr = ['Đã duyệt', 'Trả một phần', 'Trả đủ'].includes(d.status), x = d.rows[mid], pd = divPaidM(d, mid); const oi = (d.outside || []).filter(o => o.to === mid).reduce((t, o) => t + o.amount, 0), due = x.net + (x.outsideIn || 0), got = pd + oi; return !appr ? (d.status === 'Hoãn' ? 'Chưa đủ điều kiện' : d.status === 'Dự kiến' ? 'Chưa đến kỳ chia' : 'Chờ phê duyệt') : got <= 0 ? 'Đã duyệt chưa trả' : got < due ? 'Đã trả một phần' : 'Đã trả đủ'; };
  return `<div class="bar">${st.role === 'tv' ? `<p class="sp" style="margin:0"><b>${esc(m.name)}</b> — chỉ xem thông tin của mình và số liệu tổng hợp đã công bố.</p>` : `<label class="f"><span>Xem như thành viên</span><select id="tvm">${memOpts(mid)}</select></label><p class="sp mute" style="margin:0;font-size:12px">Đây là màn hình thành viên nhìn thấy khi đăng nhập (vai trò "Thành viên góp vốn").</p>`}</div>
  <div class="kpis">${kpi('Vốn cam kết / thực góp', tr(committed(mid)) + ' / ' + tr(N.capContrib(db, mid)), 'còn thiếu ' + tr(Math.max(0, committed(mid) - N.capContrib(db, mid))), true)}${kpi('Tỷ lệ sở hữu pháp lý', pctS(sh[mid]), 'giá trị phần vốn ' + tr(Math.round(N.capContrib(db) * (sh[mid] || 0) / 100)))}${kpi('Tỷ lệ hưởng lợi nhuận cơ bản', pctS(sh[mid]), 'theo phần vốn góp')}${kpi('Tỷ lệ quyền lợi kinh tế cuối cùng', pctS(e[mid]), rights.length ? 'có thỏa thuận hưởng thêm / nhường (không phải vốn được tặng)' : '')}</div>
  ${rights.length ? sec('Thỏa thuận quyền lợi liên quan', '', table([{ h: 'Mã' }, { h: 'Vai trò của bạn' }, { h: 'Cơ sở tính' }, { h: 'Giá trị' }, { h: 'Hiệu lực' }, { h: 'Bên thanh toán' }], rights.map(r => [esc(r.id), r.giver === mid ? 'Bên nhường' : 'Bên được hưởng thêm', esc(r.basis), esc(r.basis === N.RIGHT_BASIS[2] ? vnd(r.value) : r.value + (r.basis === N.RIGHT_BASIS[0] ? ' điểm %' : '%')), fmtD(r.effDate) + (r.endDate ? ' → ' + fmtD(r.endDate) : ''), r.payMech.startsWith('Bên nhường') ? 'Thành viên nhường trả' : 'Công ty chi hộ']), { stack: false })) : ''}
  ${sec('Lợi nhuận của tôi', '', table([{ h: 'Kỳ' }, { h: 'Theo sở hữu', n: 1 }, { h: 'Hưởng thêm / nhường', n: 1 }, { h: 'Quyền lợi', n: 1 }, { h: 'Khấu trừ', n: 1 }, { h: 'Công ty phải trả', n: 1 }, { h: 'Công ty đã trả', n: 1 }, { h: 'Nhận từ thành viên khác', n: 1 }, { h: 'Còn phải nhận', n: 1 }, { h: 'Trạng thái' }], divs.map(d => { const x = d.rows[mid], pd = divPaidM(d, mid), oi = (d.outside || []).filter(o => o.to === mid).reduce((t, o) => t + o.amount, 0), appr = ['Đã duyệt', 'Trả một phần', 'Trả đủ'].includes(d.status); return [esc(d.period), money(x.base), money(x.received - x.given), '<b>' + money(x.econ) + '</b>' + (appr ? '' : ' <span class="mute">(dự kiến)</span>'), money(x.tax), money(x.net), money(pd), x.outsideIn ? money(oi) + ' / ' + money(x.outsideIn) : '', appr ? money(Math.max(0, x.net - pd) + Math.max(0, x.outsideIn - oi)) : '—', esc(lbl(d))]; }), { stack: false, empty: 'Chưa đến kỳ chia.' }))}
  ${sec('Số liệu công ty đã công bố', rep ? 'Kỳ ' + fmtM(rep.m) : 'Chưa có số liệu công bố.', rep ? table([{ h: 'Chỉ tiêu' }, { h: 'Giá trị', n: 1 }], [['Tổng vốn thực góp', money(rep.capital)], ['Vốn đã đầu tư', money(rep.invested)], ['Tỷ lệ thu hồi vốn', pctS(rep.recoveryPct)], ['Vốn chưa thu hồi', money(rep.unrecovered)], ['Doanh thu năm', money(rep.revenue)], ['Lợi nhuận trước thuế năm', money(rep.pbt)], ['Lãi ngân hàng', money(rep.interest)], ['Lợi nhuận sau thuế lũy kế', money(rep.pat)], ['Lợi nhuận chưa phân phối', money(rep.undist)], ['Số dư khả dụng', money(rep.available)], ['Chu kỳ chia', esc(rep.nextDate)]].concat(rep.reason ? [['Ghi chú', esc(rep.reason)]] : []), { stack: false }) : '')}
  ${sec('Lịch sử góp vốn, thay đổi sở hữu của tôi', '', table([{ h: 'Ngày' }, { h: 'Nghiệp vụ' }, { h: 'Số tiền / tỷ lệ', n: 1 }], txs.map(x => [fmtD(x.date), esc(x.type), money(x.amount)]).concat(evs.map(x => [fmtD(x.effDate), esc(x.type + ' (sở hữu)'), pctS((x.shares || {})[mid] || 0)])), { stack: false, empty: 'Chưa có.' }))}`;
};

// ================= NHẬP LIỆU LỊCH SỬ & SỐ DƯ BAN ĐẦU =================
V['lich-su'] = () => {
  const tabs = [['tq', 'Tổng quan tiến độ'], ['dm', 'Danh mục & hợp đồng'], ['bk', 'Booking phòng, vé, combo'], ['vg', 'Vốn góp & tài khoản'], ['pt', 'Phiếu thu chi & chuyển tiền'], ['cp', 'Chi phí vận hành'], ['lg', 'Lương & hoa hồng'], ['kt', 'Kho & tài sản'], ['ds', 'Công nợ & đối soát'], ['ex', 'Nhập Excel'], ['kk', 'Kiểm tra sai lệch & khóa kỳ'], ['bc', 'Báo cáo từ ngày bắt đầu']];
  const tab = st.filter.ls || 'tq'; st._rx = null;
  const body = ({ tq: lsOverview, dm: lsCatalog, bk: lsBookings, vg: lsCapital, pt: lsVouchers, cp: lsCosts, lg: lsPayroll, kt: lsStock, ds: lsRecon, ex: lsExcel, kk: lsChecks, bc: lsReport })[tab]();
  return `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="ls-tab" data-id="${k}">${l}</button>`).join('')}</div>` + (st._rx ? rxBar() : '') + body;
};
const isHist = x => x && (x.hist || x.src || x.refOld);
function monthStats(m) {
  const bk = db.bookings.filter(b => b.items.some(i => ym(N.itemStart(i)) === m)), lg = db.ledger.filter(l => ym(l.date) === m), leased = db.units.filter(u => u.mode === 'Công ty thuê' && db.contracts.some(c => c.unit === u.id && c.start <= N.monthEnd(m) && c.end >= m + '-01'));
  const utilMiss = leased.filter(u => !db.utilities.some(x => x.unit === u.id && x.m === m)).length, payroll = !!N.payrollOf(db, m), costMiss = db.bookings.filter(b => b.items.some(i => i.kind === 'ticket' && ym(i.date) === m && !i.lot && !i.cost)).length;
  const issues = db.issues.filter(r => ym(r.date) === m).length, unrec = (db.ledger || []).filter(l => ym(l.date) === m && l.recon && l.recon !== 'Đã đối soát').length;
  const score = [bk.length > 0 || !leased.length, lg.length > 0, utilMiss === 0, payroll || m >= ym(T), issues > 0 || !bk.length, costMiss === 0, unrec === 0].filter(Boolean).length;
  return { m, bk: bk.length, lg: lg.length, leased: leased.length, utilMiss, payroll, costMiss, issues, unrec, score, pct: Math.round(score / 7 * 100) };
}
function lsOverview() {
  const H = histCfg(), start = H.startDate ? ym(H.startDate) : dataStart(), ms = monthRange(start, ym(T)).reverse();
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Nhập lại dữ liệu thực tế từ khi công ty bắt đầu góp vốn, đầu tư, kinh doanh. Ngày nghiệp vụ (ngày đặt, ngày ở, ngày thu chi, kỳ chi phí) tách khỏi ngày nhập liệu; ngày nhập và người nhập được ghi tự động. Không tự gửi thông báo, không tạo lệnh chi tiền hay kích hoạt lại công việc đã hoàn thành.</p>${st.role === 'gd' ? '<button class="btn" data-act="ls-set">Thiết lập mốc & phương pháp</button>' : ''}</div>
  <div class="kpis">${kpi('Ngày bắt đầu theo dõi', H.startDate ? fmtD(H.startDate) : 'Chưa thiết lập', 'mặc định: chứng từ sớm nhất ' + fmtM(dataStart()), true)}${kpi('Vận hành chính thức trên phần mềm', H.goLive ? fmtD(H.goLive) : 'Chưa thiết lập', '')}${kpi('Phương pháp', esc(H.method), H.method === 'Số dư chuyển tiếp' ? 'ngày chốt ' + fmtD(H.cutoff) : 'số dư do hệ thống tính từ giao dịch')}${kpi('Khóa kỳ đến', H.lockedUntil ? fmtM(H.lockedUntil) : 'Chưa khóa', '')}</div>
  <p class="mute" style="font-size:12px">Trình tự: (1) sao lưu dữ liệu → (2) mốc bắt đầu, mốc chuyển đổi → (3) danh mục, hợp đồng → (4) booking, nghiệp vụ phát sinh → (5) thu chi, vốn góp, thanh toán → (6) chi phí, lương, kho, tài sản, phân bổ → (7) đối soát số dư, công nợ, báo cáo → (8) duyệt, khóa kỳ, vận hành thường xuyên. Có thể nhập nhiều đợt.</p>
  ${table([{ h: 'Tháng' }, { h: 'Booking', n: 1 }, { h: 'Phiếu thu chi', n: 1 }, { h: 'Điện nước thiếu', n: 1 }, { h: 'Bảng lương' }, { h: 'Phiếu kho', n: 1 }, { h: 'Thiếu giá vốn', n: 1 }, { h: 'Chưa đối soát', n: 1 }, { h: 'Mức hoàn thiện' }], ms.map(monthStats).map(s => [fmtM(s.m) + (H.lockedUntil && s.m <= H.lockedUntil ? ' <span class="b mute">đã khóa</span>' : ''), s.bk, s.lg, s.utilMiss ? `<span class="neg">${s.utilMiss}/${s.leased}</span>` : '0', s.payroll ? '<span class="b ok">Có</span>' : s.m >= ym(T) ? '—' : '<span class="b warn">Chưa lập</span>', s.issues, s.costMiss ? `<span class="neg">${s.costMiss}</span>` : 0, s.unrec || 0, meter(s.pct / 100, s.pct === 100) + ' ' + s.pct + '%']), { stack: false })}`;
}
function lsCatalog() {
  const cnt = [['Căn hộ, villa', db.units.length, 'can-ho'], ['Chủ nhà', db.owners.length, 'chu-nha'], ['Hợp đồng thuê căn', db.contracts.length, 'hop-dong'], ['Hợp đồng nhận vận hành', db.ownerContracts.length, 'doi-soat'], ['Khách hàng, CTV, đại lý', db.customers.length, 'khach-ctv'], ['Nhân viên', db.staff.length, 'nhan-su'], ['Đội dịch vụ', db.teams.length, 'doi-ngoai'], ['Vật tư', db.items.length, 'kho'], ['Hợp đồng mua vé, lô voucher', db.ticketContracts.length + ' / ' + db.ticketLots.length, 've'], ['Thành viên góp vốn', (db.members || []).length, 'von-gop'], ['Quỹ, tài khoản', accList().length, 'thu-chi']];
  return `<p class="mute" style="font-size:13px">Nhập danh mục và hợp đồng trước khi nhập giao dịch. Các màn hình hiện có đều cho chọn ngày trong quá khứ. Hợp đồng thuê cũ: nhập ngày ký, bắt đầu, hết hạn, giá thuê, cọc rồi ghi từng lần trả tiền thực tế (tab Phiếu thu chi, liên kết mã hợp đồng); lịch phân bổ giá vốn tự tính theo thời gian thuê, gồm cả ngày trống. Chính sách giá quá khứ được lưu tại từng booking, không dùng bảng giá hiện tại ghi đè.</p>
  ${table([{ h: 'Danh mục' }, { h: 'Số lượng', n: 1 }, { h: '' }], cnt.map(([a, n, r]) => [esc(a), n, `<button class="btn sm ghost" data-act="go-route" data-id="${r}">Mở</button>`]), { stack: false })}`;
}
// ---------- Booking lịch sử ----------
function lsBookings() {
  const L = db.bookings.filter(b => b.hist).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')), C = histCfg().conflicts || [];
  rx('Booking lịch sử', [['Mã', 'Mã cũ', 'Ngày đặt', 'Khách', 'Sản phẩm', 'Tổng', 'Đã thu', 'Trạng thái', 'Nguồn chứng từ', 'Mức đầy đủ', 'Ngày nhập', 'Người nhập'], ...L.map(b => [b.id, b.refOld || '', b.createdAt, b.guest, b.items.map(i => i.unit || 'Vé').join(', '), N.bkTotal(b), N.bkPaid(b), b.status, b.sourceDoc || '', b.completeness || '', (b.enteredAt || '').slice(0, 10), b.enteredBy || ''])]);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Booking đã hoàn thành: ghi doanh thu, giá vốn, công nợ đúng kỳ ở theo từng đêm; không tạo việc dọn phòng, check-in/out hay thông báo cho khách. Booking đang ở hoặc tương lai: đồng bộ lịch phòng và công việc còn phải làm. Trùng phòng, trùng mã được đưa vào danh sách đối soát, không tự xóa.</p>${['gd', 'kt', 'sale'].includes(st.role) ? '<button class="btn" data-act="hb-new">+ Nhập booking lịch sử</button>' : ''}</div>
  ${C.length ? sec('Xung đột cần đối soát', '', table([{ h: 'Ngày' }, { h: 'Mã cũ' }, { h: 'Xung đột' }, { h: 'Người nhập' }], C.slice().reverse().map(c => [fmtD((c.at || '').slice(0, 10)), esc(c.ref || ''), esc(c.msg), esc(c.by || '')]), { stack: false })) : ''}
  ${table([{ h: 'Mã' }, { h: 'Mã cũ' }, { h: 'Ngày đặt' }, { h: 'Khách' }, { h: 'Sản phẩm' }, { h: 'Tổng', n: 1 }, { h: 'Đã thu', n: 1 }, { h: 'Trạng thái' }, { h: 'Nguồn / mức đầy đủ' }, { h: 'Ngày nhập' }], L.map(b => Object.assign([esc(b.id), esc(b.refOld || ''), fmtD(b.createdAt), esc(b.guest), b.items.map(i => i.kind === 'room' ? esc(i.unit) + ' ' + fmtD(i.from) + '→' + fmtD(i.to) : 'Vé ' + i.qty).join('<br>'), money(N.bkTotal(b)), money(N.bkPaid(b)), badge(b.status), esc((b.sourceDoc || '') + ' · ' + (b.completeness || '')), fmtD((b.enteredAt || '').slice(0, 10)) + '<br><span class="mute" style="font-size:11px">' + esc(b.enteredBy || '') + '</span>'], { _click: 'bk-open', _id: b.id })), { empty: 'Chưa nhập booking lịch sử.' })}`;
}
const parseD = s => { s = String(s || '').trim(); const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; };
function parsePays(txt) { // "ngày : số tiền : tài khoản : loại(phòng/tài sản) : chứng từ" mỗi dòng; số âm = hoàn
  const out = []; for (const ln of String(txt || '').split(/\n|;(?=\s*\d)/).map(x => x.trim()).filter(Boolean)) { const [d, a, acc, kind, doc] = ln.split(':').map(x => (x || '').trim()); const dd = parseD(d); if (!dd) return { err: 'Ngày thu không hợp lệ: ' + d }; const v = num(a); if (!v) return { err: 'Số tiền thu không hợp lệ: ' + ln }; const ac = acc || 'Ngân hàng'; if (!accList().includes(ac)) return { err: 'Không có tài khoản ' + ac }; out.push({ date: dd, amount: v, type: /tài sản|asset/i.test(kind || '') ? 'asset' : 'room', account: ac, method: accMethod(ac), doc: doc || '', by: who(), note: 'Nhập lịch sử', hist: true }); }
  return { pays: out };
}
function histBookingBuild(o) { // o: dữ liệu đã chuẩn hóa → { b, jobs, err, conflict }
  const items = [];
  for (const r of o.rooms) { const u = U(r.unit); if (!u.id) return { err: 'Không có căn ' + r.unit + '.' }; if (!r.from || !r.to || r.to <= r.from) return { err: 'Ngày nhận/trả phòng ' + r.unit + ' không hợp lệ.' };
    const n = N.diff(r.from, r.to); let prices = String(r.prices || '').split(/[;,]/).map(x => num(x)).filter(x => x > 0); if (prices.length === 1 && n > 1 && r.total) prices = []; if (!prices.length && num(r.total)) { const per = Math.floor(num(r.total) / n); prices = Array.from({ length: n }, (_, k) => k === n - 1 ? num(r.total) - per * (n - 1) : per); }
    if (prices.length !== n) return { err: r.unit + ': cần ' + n + ' giá đêm (hoặc tổng tiền phòng), đang có ' + prices.length + '.' };
    const nights = prices.map((p, k) => ({ d: addDays(r.from, k), p })); items.push({ kind: 'room', unit: u.id, from: r.from, to: r.to, nights, amount: prices.reduce((t, x) => t + x, 0) }); }
  if (o.ticket && o.ticket.product) { const t = o.ticket, qty = Math.max(1, num(t.qty)); items.push({ kind: 'ticket', product: t.product, date: t.date, qty, price: num(t.price), amount: qty * num(t.price), lot: t.lot || undefined, cost: t.lot ? undefined : num(t.cost) || undefined, costUnknown: !t.lot && !num(t.cost) }); }
  if (!items.length) return { err: 'Chưa có căn hoặc vé.' };
  items.forEach((i, k) => i.uid = k);
  const b = { id: nextId('BK-', db.bookings, 6), refOld: o.refOld || undefined, customer: o.customer || 'KH001', guest: o.guest, phone: o.phone || '', group: o.group || 'le', source: o.source || 'Nhập lịch sử', items, payments: o.pays || [], status: o.status, createdAt: o.createdAt, surcharge: 0, surcharges: [], note: o.note || '', commission: 0, hist: true, sourceDoc: o.sourceDoc || '', completeness: o.completeness || 'Đầy đủ', reviewer: o.reviewer || '', enteredAt: new Date().toISOString(), enteredBy: who() || ROLES[st.role] };
  if (o.seller) { b.seller = o.seller; b.finder = o.seller; b.lead = o.lead || defLead(b.group, true); }
  if (o.commission !== '' && o.commission != null && !isNaN(+o.commission)) b.commOverride = +o.commission;
  if (o.refOld && db.bookings.some(x => x.refOld === o.refOld)) return { dup: true, err: 'Mã booking cũ ' + o.refOld + ' đã được nhập (bỏ qua để không tạo trùng).' };
  if (N.isActive(b)) for (const r of items.filter(i => i.kind === 'room')) { const ov = N.overlap(db, r.unit, r.from, r.to); if (ov) return { conflict: true, err: 'Trùng đêm phòng ' + r.unit + ' ' + fmtD(r.from) + '→' + fmtD(r.to) + ' với ' + ov.id + ' (' + ov.status + ').' }; }
  const jobs = []; if (N.isActive(b) && b.status !== 'Hoàn thành') for (const r of items.filter(i => i.kind === 'room')) for (const [type, date, time] of [['Check-in', r.from, '14:00'], ['Check-out', r.to, '12:00'], ['Dọn phòng', r.to, '12:30']]) if (date >= T) jobs.push({ id: '', unit: r.unit, booking: b.id, type, date, time, status: 'Chờ', source: 'none' });
  return { b, jobs };
}
function histBookingForm() {
  const units = db.units.map(u => opt(u.id, u.id + ' · ' + u.type)).join('');
  modal('Nhập booking lịch sử', `<div class="fg">${field('refOld', 'Mã booking cũ / mã tham chiếu', 'text', '')}${field('createdAt', 'Ngày khách đặt (thực tế)', 'date', '')}${field('customer', 'Khách hàng / kênh', 'select', '', { options: db.customers.map(c => opt(c.id, c.name)).join('') })}${field('guest', 'Khách lưu trú', 'text', '', { req: 1 })}${field('phone', 'Điện thoại', 'text', '')}${field('group', 'Nhóm giá', 'select', '', { options: Object.entries(GROUP).map(([k, v]) => opt(k, v)).join('') })}${field('seller', 'Nhân viên tìm & chốt', 'select', '', { options: staffOpts('') })}${field('lead', 'Nguồn khách', 'select', '', { options: Object.entries(LEADS).map(([k, v]) => opt(k, v)).join('') })}
    ${[1, 2, 3].map(k => `<label>Căn ${k}<select name="u${k}">${opt('', '—')}${units}</select></label><label>Nhận phòng<input type="date" name="f${k}"></label><label>Trả phòng<input type="date" name="t${k}"></label><label>Giá từng đêm (cách nhau dấu ;) hoặc để trống<input name="p${k}" placeholder="700000;700000;900000"></label><label>Tổng tiền phòng (nếu không có giá từng đêm)<input type="number" name="s${k}" min="0" step="1000"></label>`).join('')}
    ${field('tprod', 'Vé du thuyền', 'select', '', { options: opt('', '— Không —') + db.ticketProducts.map(p => opt(p.id, p.name)).join('') })}${field('tdate', 'Ngày đi tàu', 'date', '')}${field('tqty', 'Số vé', 'number', 0, { min: 0 })}${field('tprice', 'Giá bán / vé', 'number', 0, { min: 0, step: 1000 })}${field('tlot', 'Lô voucher (nếu có)', 'select', '', { options: opt('', '—') + db.ticketLots.map(l => opt(l.id, l.id)).join('') })}${field('tcost', 'Giá vốn / vé thực tế (khi không có lô; trống = chưa xác định)', 'number', '', { min: 0, step: 1000 })}
    ${field('status', 'Trạng thái thực tế', 'select', '', { options: ['Hoàn thành', 'Đang sử dụng', 'Xác nhận', 'Hủy', 'Hoàn tiền'].map(x => opt(x, x)).join('') })}${field('pays', 'Các lần thu / hoàn: mỗi dòng "ngày : số tiền : tài khoản : phòng/tài sản : chứng từ" (số âm = hoàn)', 'textarea', '', { full: 1 })}${field('commission', 'Hoa hồng thực tế theo chính sách lúc bán (trống = tính theo chính sách)', 'number', '', { min: 0, step: 1000 })}
    ${field('sourceDoc', 'Nguồn chứng từ', 'select', '', { options: ['Excel cũ', 'Sổ sách', 'Sao kê ngân hàng', 'Tin nhắn xác nhận', 'Khác'].map(x => opt(x, x)).join('') })}${field('completeness', 'Mức độ đầy đủ dữ liệu', 'select', '', { options: ['Đầy đủ', 'Thiếu chứng từ', 'Thiếu giá vốn', 'Ước tính, cần đối soát'].map(x => opt(x, x)).join('') })}${field('reviewer', 'Người kiểm tra', 'text', '')}${field('note', 'Ghi chú', 'text', '')}</div>`, f => {
    const c = parseD(f.createdAt); if (!c) return 'Nhập ngày khách đặt.'; if (!f.guest.trim()) return 'Nhập tên khách.';
    const P = parsePays(f.pays); if (P.err) return P.err; if (P.pays.some(p => lockedDate(p.date))) return 'Có lần thu thuộc kỳ đã khóa.';
    const rooms = [1, 2, 3].filter(k => f['u' + k]).map(k => ({ unit: f['u' + k], from: f['f' + k], to: f['t' + k], prices: f['p' + k], total: f['s' + k] }));
    const r = histBookingBuild({ refOld: f.refOld.trim(), createdAt: c, customer: f.customer, guest: f.guest.trim(), phone: f.phone, group: f.group, seller: f.seller, lead: f.lead, rooms, ticket: f.tprod && num(f.tqty) ? { product: f.tprod, date: f.tdate, qty: f.tqty, price: f.tprice, lot: f.tlot, cost: f.tcost } : null, status: f.status, pays: P.pays, commission: f.commission, sourceDoc: f.sourceDoc, completeness: f.completeness, reviewer: f.reviewer.trim(), note: f.note.trim() });
    if (r.conflict) { db.history = { ...histCfg(), conflicts: (histCfg().conflicts || []).concat([{ at: new Date().toISOString(), ref: f.refOld.trim() || f.guest.trim(), msg: r.err, by: who() }]) }; commit('Đã đưa vào danh sách đối soát: ' + r.err); return; }
    if (r.err) return r.err;
    db.bookings.push(r.b); for (const j of r.jobs) db.jobs.push({ ...j, id: nextId('PV-', db.jobs, 5) });
    log('Nhập booking lịch sử', r.b.id + ' · ' + (r.b.refOld || '') + ' · ' + vnd(N.bkTotal(r.b)) + ' · ' + r.b.status); commit('Đã nhập ' + r.b.id + (r.jobs.length ? ' và ' + r.jobs.length + ' việc còn phải làm' : ' (không tạo việc vận hành)'));
  }, 'Lưu booking lịch sử');
}
// ---------- Vốn góp, tài khoản, số dư ban đầu ----------
function lsCapital() {
  const H = histCfg(), bal = balances(), carry = H.method === 'Số dư chuyển tiếp';
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">${carry ? 'Phương án số dư chuyển tiếp: nhập số dư tại ngày chốt ' + fmtD(H.cutoff) + '; giao dịch trước ngày chốt không tính vào số dư (đánh dấu lịch sử chưa khôi phục đầy đủ).' : 'Phương án nhập đầy đủ lịch sử: số dư do hệ thống tính từ giao dịch. Nếu lúc bắt đầu chưa có tiền, số dư đầu kỳ bằng 0; nếu đã có số dư thực tế trước mốc, nhập số dư tại mốc kèm chứng từ.'} Số dư thực tế tại ngày chốt chỉ dùng đối chiếu (tab Công nợ & đối soát), không cộng thêm vào số dư hệ thống.</p>${PAYR() ? '<button class="btn ghost" data-act="acc-edit">Quỹ, tài khoản</button><button class="btn ghost" data-act="ls-open">Số dư ban đầu</button><button class="btn ghost" data-act="cap-new">+ Góp vốn</button><button class="btn ghost" data-act="trf-new">Chuyển nội bộ</button>' : ''}</div>
  ${table([{ h: 'Tài khoản' }, { h: 'Loại' }, { h: 'Số dư ban đầu', n: 1 }, { h: 'Số dư hiện tại (hệ thống)', n: 1 }], Object.entries(bal).map(([a, v]) => [esc(a), esc(accKind(a)), money((H.opening || {})[a] || 0), money(v)]), { stack: false, foot: ['Tổng toàn công ty', '', money(Object.values(H.opening || {}).reduce((t, x) => t + +x, 0)), money(Object.values(bal).reduce((t, x) => t + x, 0))] })}
  <p class="mute" style="font-size:12px">Vốn góp từng thành viên, thỏa thuận, sở hữu, tiền gửi và lãi: nhập ở "Vốn góp, sở hữu & chia lợi nhuận" (chọn nguồn dữ liệu "Nhập lịch sử"). Tiền góp vốn không phải doanh thu; chuyển từ tài khoản góp vốn sang tài khoản kinh doanh là chuyển nội bộ.</p>`;
}
function openingForm() {
  const H = histCfg();
  modal('Số dư ban đầu', `<p class="mute" style="font-size:12px">${H.method === 'Số dư chuyển tiếp' ? 'Số dư tại ngày chốt ' + fmtD(H.cutoff) + ' theo từng quỹ, tài khoản (đã đối soát sổ quỹ, sao kê).' : 'Số dư tại ngày bắt đầu theo dõi (thường bằng 0 nếu công ty bắt đầu từ lúc chưa có tiền).'} Công nợ, cọc, tiền thuê trả trước, tồn voucher, vật tư, tài sản nhập ở từng phân hệ với ngày nghiệp vụ.</p><div class="fg">${accList().concat(accList().includes(DEP_ACC) ? [] : [DEP_ACC]).map(a => field('o_' + a, a, 'number', (H.opening || {})[a] || 0, { step: 1000 })).join('')}${field('doc', 'Chứng từ (biên bản kiểm kê quỹ, sao kê)', 'text', H.openingDoc || '', { full: 1 })}</div>`, f => {
    const o = {}; for (const a of accList().concat([DEP_ACC])) if (num(f['o_' + a])) o[a] = num(f['o_' + a]); if (Object.keys(o).length && !f.doc.trim()) return 'Nhập chứng từ số dư.';
    db.history = { ...H, opening: o, openingDoc: f.doc.trim() }; log('Số dư ban đầu', Object.entries(o).map(([a, v]) => a + ' ' + vnd(v)).join(', ') || '0'); commit('Đã lưu số dư ban đầu');
  });
}
// ---------- Phiếu thu chi lịch sử ----------
function lsVouchers() {
  const L = db.ledger.filter(l => l.hist || l.refOld).sort((a, b) => b.date.localeCompare(a.date));
  rx('Phiếu thu chi lịch sử', [['Số phiếu', 'Mã cũ', 'Ngày thực tế', 'Loại', 'Hạng mục', 'Đối tượng', 'Số tiền', 'Tài khoản', 'Kỳ chi phí', 'Liên kết', 'Đối soát', 'Ngày nhập', 'Người nhập'], ...L.map(l => [l.id, l.refOld || '', l.date, l.type, l.cat, l.party, l.amount, accOf(l), l.period || '', l.ref || '', l.recon || '', (l.enteredAt || '').slice(0, 10), l.enteredBy || ''])]);
  return docSection() + `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Dùng độc lập hoặc liên kết booking, hợp đồng, phiếu nhập kho, chủ nhà, đội dịch vụ… Một giao dịch có thể phân bổ cho nhiều đối tượng (tổng không vượt số tiền). Không ghi thẳng "đã thanh toán" lên hợp đồng hay booking mà không có chứng từ. Chỉ có tổng tiền: lập chứng từ tổng hợp, ghi phạm vi thời gian, nguồn chứng minh, trạng thái cần đối soát; không tự bịa ngày, tài khoản.</p>${PAYR() ? '<button class="btn" data-act="hv-new">+ Phiếu thu / chi lịch sử</button>' : ''}</div>
  ${table([{ h: 'Số phiếu' }, { h: 'Mã cũ' }, { h: 'Ngày thực tế' }, { h: 'Loại' }, { h: 'Hạng mục' }, { h: 'Đối tượng' }, { h: 'Số tiền', n: 1 }, { h: 'Tài khoản' }, { h: 'Kỳ chi phí' }, { h: 'Liên kết' }, { h: 'Đối soát' }, { h: 'Nhập lúc' }], L.slice(0, 300).map(l => [esc(l.id), esc(l.refOld || ''), fmtD(l.date), l.type === 'thu' ? '<span class="b ok">Thu</span>' : '<span class="b bad">Chi</span>', esc(l.cat), esc(l.party), money(l.amount), esc(accOf(l)), l.period ? fmtM(l.period) : '', esc(l.ref || ''), l.recon ? `<span class="b ${l.recon === 'Đã đối soát' ? 'ok' : 'warn'}">${esc(l.recon)}</span>` : '', fmtD((l.enteredAt || '').slice(0, 10))]), { empty: 'Chưa có.' })}`;
}
const HV_CATS = ['Tiền thuê', 'Đặt cọc thuê căn', 'Vé du thuyền', 'Trả chủ nhà', 'Lương', 'Bảo hiểm', 'Thuê ngoài', 'Giặt là', 'Vật tư', 'Công cụ dụng cụ', 'Điện nước', 'Internet', 'Phí tòa nhà', 'Marketing', 'Bảo trì', 'Chi phí chung', 'Chi phí khác', 'Lãi vay', 'Phí ngân hàng', 'Hoàn tiền khách', 'Thu khác', 'Thu hồi công nợ', 'Phí quản lý, cung ứng dịch vụ', 'Thu bồi thường', 'Hoàn cọc chủ nhà'];
function histVoucherForm(pre = {}) {
  modal('Phiếu thu / chi lịch sử', `<div class="fg">${field('refOld', 'Mã phiếu cũ / mã giao dịch ngân hàng (chống nhập trùng)', 'text', '')}${field('type', 'Loại', 'select', '', { options: opt('chi', 'Phiếu chi', pre.type) + opt('thu', 'Phiếu thu', pre.type) })}${field('date', 'Ngày thực thu / chi', 'date', '')}${field('amount', 'Số tiền', 'number', '', { min: 1, step: 1000 })}${field('cat', 'Loại thu / chi', 'select', '', { options: HV_CATS.map(x => opt(x, x, pre.cat)).join('') })}${field('party', 'Người nộp / nhận', 'text', '', { req: 1 })}${accFields()}${field('period', 'Kỳ phát sinh chi phí (nếu khác tháng chi tiền)', 'month', '')}
    ${field('allocs', 'Phân bổ cho đối tượng: mỗi dòng "mã : số tiền" (mã booking BK-…, hợp đồng, phiếu nhập NK-…, mã căn, team:…, owner:căn:yyyy-mm). Trống = không phân bổ', 'textarea', '', { full: 1 })}
    ${field('summary', 'Chứng từ tổng hợp (chỉ có tổng tiền nhiều lần)', 'checkbox', false)}${field('range', 'Phạm vi thời gian của chứng từ tổng hợp', 'text', '')}${field('proof', 'Nguồn chứng minh', 'text', '')}${field('approver', 'Người phê duyệt', 'text', '')}${field('note', 'Nội dung', 'text', '', { full: 1 })}</div>`, f => {
    const d = parseD(f.date); if (!d) return 'Nhập ngày thực thu / chi (không dùng ngày nhập liệu).'; const v = num(f.amount); if (v <= 0) return 'Nhập số tiền.'; if (!f.party.trim()) return 'Nhập người nộp / nhận.'; if (lockedDate(d)) return 'Kỳ ' + fmtM(ym(d)) + ' đã khóa.';
    if (f.refOld.trim() && (db.ledger.some(x => x.refOld === f.refOld.trim()) || db.bookings.some(b => (b.payments || []).some(p => p.refOld === f.refOld.trim())))) return 'Mã ' + f.refOld.trim() + ' đã được nhập.';
    const al = []; for (const ln of f.allocs.split('\n').map(x => x.trim()).filter(Boolean)) { const k = ln.lastIndexOf(':'), ref = ln.slice(0, k).trim(), a = num(ln.slice(k + 1)); if (!ref || a <= 0) return 'Dòng phân bổ không hợp lệ: ' + ln; al.push({ ref, a }); }
    const sumA = al.reduce((t, x) => t + x.a, 0); if (sumA > v) return 'Tổng phân bổ ' + vnd(sumA) + ' vượt số tiền giao dịch.'; if (f.summary && !f.range.trim()) return 'Chứng từ tổng hợp cần ghi phạm vi thời gian.';
    for (const x of al) if (/^BK-/.test(x.ref) && !db.bookings.some(b => b.id === x.ref)) return 'Không có booking ' + x.ref + '.';
    const g = 'HV' + Date.now().toString(36), base = { date: d, type: f.type, party: f.party.trim(), cat: f.cat, account: f.account, method: accMethod(f.account), doc: f.doc.trim(), period: f.period || undefined, note: f.note.trim() + (f.summary ? ' · CT tổng hợp ' + f.range.trim() + (f.proof ? ' · ' + f.proof.trim() : '') : ''), hist: true, txGroup: g, recon: f.summary ? 'Chưa đối soát' : 'Đã đối soát', approver: f.approver.trim() };
    const made = []; let first = true;
    for (const x of al) { if (/^BK-/.test(x.ref)) { const b = db.bookings.find(bb => bb.id === x.ref); b.payments.push({ date: d, amount: f.type === 'thu' ? x.a : -x.a, type: 'room', account: f.account, method: accMethod(f.account), doc: f.doc.trim(), by: who(), note: 'Nhập lịch sử' + (f.note ? ' · ' + f.note.trim() : ''), hist: true, txGroup: g, refOld: first ? f.refOld.trim() || undefined : undefined }); made.push(x.ref); }
      else made.push(ledgerPush({ ...base, amount: x.a, ref: x.ref, refOld: first ? f.refOld.trim() || undefined : undefined })); first = false; }
    if (v - sumA > 0) made.push(ledgerPush({ ...base, amount: v - sumA, ref: '', refOld: first ? f.refOld.trim() || undefined : undefined }));
    log('Nhập phiếu lịch sử', made.join(', ') + ' · ' + vnd(v)); commit('Đã ghi ' + made.length + ' chứng từ');
  }, 'Ghi phiếu');
}
function lsCosts() {
  const L = db.ledger.filter(l => l.type === 'chi' && (l.period && l.period !== ym(l.date))).sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Chi phí theo ngày và kỳ tháng, từng căn hoặc bộ phận; tách ngày phát sinh khỏi ngày thanh toán. Hóa đơn điện nước tháng 9 trả tháng 10: chi phí tháng 9, dòng tiền tháng 10 (nhập chỉ số điện nước theo kỳ ở màn hình Điện, nước; phiếu chi chỉ là thanh toán). Máy sấy đã trả tiền không lập thêm phiếu chi khi phân bổ; lương đã có bảng lương không tạo thêm chi phí khi nhập phiếu thanh toán.</p>${PAYR() ? '<button class="btn" data-act="hv-new" data-id="chi">+ Chi phí lịch sử</button><button class="btn ghost" data-act="go-route" data-id="dien-nuoc">Điện, nước theo kỳ</button><button class="btn ghost" data-act="go-route" data-id="doi-ngoai">Đội thuê ngoài</button>' : ''}</div>
  ${sec('Chi phí có kỳ phát sinh khác tháng chi tiền', '', table([{ h: 'Phiếu' }, { h: 'Ngày chi' }, { h: 'Kỳ chi phí' }, { h: 'Hạng mục' }, { h: 'Căn / đối tượng' }, { h: 'Số tiền', n: 1 }], L.map(l => [esc(l.id), fmtD(l.date), fmtM(l.period), esc(l.cat), esc(l.ref || l.party), money(l.amount)]), { empty: 'Chưa có.' }))}`;
}
function lsPayroll() {
  const H = histCfg(), start = H.startDate ? ym(H.startDate) : dataStart(), ms = monthRange(start, ym(T)).reverse();
  return `<p class="mute" style="font-size:13px">Bảng lương tháng theo từng người, phụ cấp, bảo hiểm công ty đóng, hoa hồng và thưởng, tạm ứng, khấu trừ, đã trả, chưa trả: lập ở "Nhân sự & phân bổ lương" cho từng tháng quá khứ (chọn kỳ báo cáo ở góc trên). Phân bổ theo công việc / bộ phận; hoa hồng gắn trực tiếp booking, không phân bổ bình quân lần nữa. Phiếu trả lương nhập ở Phiếu thu chi lịch sử với hạng mục Lương (chỉ là thanh toán, không tạo chi phí lần hai).</p>
  ${table([{ h: 'Tháng' }, { h: 'Bảng lương' }, { h: 'Đã chi lương (phiếu chi)', n: 1 }, { h: '' }], ms.map(m => { const P = N.payrollOf(db, m), paid = db.ledger.filter(l => ['Lương', 'Tạm ứng lương'].includes(l.cat) && ym(l.date) === m).reduce((t, l) => t + l.amount, 0); return [fmtM(m), P ? `<span class="b ${P.status === 'Đã chốt' ? 'ok' : 'warn'}">${esc(P.status)}</span>` : '<span class="b warn">Chưa lập</span>', money(paid), `<button class="btn sm ghost" data-act="go-month" data-id="${m}|nhan-su">Mở tháng</button>`]; }), { stack: false })}`;
}
function lsStock() {
  const hist = (db.tools || []).filter(t => t.opening);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Phiếu nhập, xuất, cấp phát lịch sử: nhập ở "Kho vật tư" với ngày nghiệp vụ trong quá khứ. Công cụ dụng cụ, thiết bị đang dùng tại mốc chuyển đổi: nhập nguyên giá, ngày đưa vào sử dụng, giá trị đã phân bổ, số tháng đã phân bổ — hệ thống tiếp tục phân bổ phần còn lại, không phân bổ lại từ đầu, không ghi lại toàn bộ giá trị mua. Phân biệt tài sản chủ nhà với tài sản công ty.</p>${canKho() ? '<button class="btn" data-act="tool-new" data-id="CCDC">+ CCDC / tài sản đang dùng</button><button class="btn ghost" data-act="go-route" data-id="kho">Mở kho</button>' : ''}</div>
  ${table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Nơi dùng' }, { h: 'Nguyên giá', n: 1 }, { h: 'Đã phân bổ khi nhập', n: 1 }, { h: 'Số tháng đã phân bổ', n: 1 }, { h: 'Còn lại hiện tại', n: 1 }], hist.map(t => Object.assign([esc(t.id), esc(t.name), esc(toolPlace(t)), money(t.value), money(t.openingAlloc || 0), t.openingMonths || 0, money(N.toolRemain(t, ym(T)))], { _click: 'tool-open', _id: t.id })), { empty: 'Chưa nhập tài sản đang dùng.' })}`;
}
// ---------- Đối soát ----------
const RECON_ST = ['Chưa đối soát', 'Đã đối soát', 'Thiếu chứng từ', 'Thiếu giá vốn', 'Đang tranh chấp'];
function lsRecon() {
  const H = histCfg(), R = (H.recon || []).slice().reverse();
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Đối chiếu từng quỹ với sổ quỹ, biên bản kiểm kê; từng tài khoản ngân hàng với sao kê; tồn vé, vật tư với kiểm kê; công nợ với đối tác, chủ nhà. Chênh lệch phải có giải trình và chứng từ điều chỉnh được duyệt; không tự tạo thu chi giả để khớp số dư.</p>${PAYR() ? '<button class="btn" data-act="rc-new2">+ Biên bản đối chiếu số dư</button>' : ''}</div>
  ${table([{ h: 'Ngày' }, { h: 'Tài khoản / đối tượng' }, { h: 'Số dư kỳ vọng (sổ, sao kê)', n: 1 }, { h: 'Số dư hệ thống', n: 1 }, { h: 'Chênh lệch', n: 1 }, { h: 'Trạng thái' }, { h: 'Giải trình' }, { h: 'Người lập' }], R.map(r => { const sys = balances(r.date)[r.account] || 0, d = r.expected - sys; return [fmtD(r.date), esc(r.account), money(r.expected), money(sys), `<b class="${Math.abs(d) > 0 ? 'neg' : 'pos'}">${money(d)}</b>`, `<span class="b ${r.status === 'Đã đối soát' && !d ? 'ok' : 'warn'}">${esc(Math.abs(d) > 0 && r.status === 'Đã đối soát' ? 'Lệch sau đối soát' : r.status)}</span>`, esc(r.note || ''), esc(r.by || '')]; }), { empty: 'Chưa có biên bản đối chiếu.' })}
  ${sec('Công nợ hiện tại', '', `<div class="kv"><span>Phải thu khách</span><b>${vnd(receivables().reduce((t, r) => t + r.left, 0))}</b><span>Phải trả (đội, vé, tiền thuê, chủ nhà, lương, NCC)</span><b>${vnd(payables().reduce((t, p) => t + Math.max(0, p.left), 0))}</b><span>Phải thu chủ nhà từ tài sản</span><b>${vnd(ownerAR().reduce((t, x) => t + Math.max(0, x.left), 0))}</b><span>Tiền cọc đang giữ</span><b>${vnd(restricted().futDep + restricted().asset)}</b></div>`)}`;
}
function reconForm() {
  modal('Biên bản đối chiếu số dư', `<div class="fg">${field('date', 'Ngày chốt', 'date', T)}${field('account', 'Tài khoản / quỹ', 'select', '', { options: accList().concat(accList().includes(DEP_ACC) ? [] : [DEP_ACC]).map(x => opt(x, x)).join('') })}${field('expected', 'Số dư theo sổ quỹ / sao kê', 'number', '', { step: 1000 })}${field('status', 'Trạng thái', 'select', '', { options: RECON_ST.map(x => opt(x, x)).join('') })}${field('note', 'Giải trình chênh lệch, chứng từ điều chỉnh', 'textarea', '', { full: 1 })}</div><div class="quote" id="rcQ"></div>`, f => {
    const sys = balances(f.date)[f.account] || 0, d = num(f.expected) - sys; if (Math.abs(d) > 0 && !f.note.trim()) return 'Có chênh lệch ' + vnd(d) + ': nhập giải trình.';
    const H = histCfg(); db.history = { ...H, recon: (H.recon || []).concat([{ id: 'DC' + Date.now().toString(36), date: f.date, account: f.account, expected: num(f.expected), system: sys, status: f.status, note: f.note.trim(), by: who(), at: new Date().toISOString() }]) }; log('Đối chiếu số dư', f.account + ' ' + f.date + ' · lệch ' + vnd(d)); commit('Đã lưu biên bản');
  });
  const upd = () => { const f = Object.fromEntries(new FormData($('sheet'))), sys = balances(f.date)[f.account] || 0; $('rcQ').innerHTML = 'Số dư hệ thống tại ' + fmtD(f.date) + ': <b>' + vnd(sys) + '</b> · chênh lệch ' + vnd(num(f.expected) - sys) + '. Không cộng số dư đối chiếu vào số dư hệ thống.'; };
  $('sheet').oninput = upd; upd();
}
// ---------- Nhập Excel ----------
const EX_TYPES = {
  phieu: { name: 'Phiếu thu / chi', cols: ['Mã tham chiếu cũ', 'Ngày thực thu chi', 'Loại (thu/chi)', 'Hạng mục', 'Đối tượng', 'Số tiền', 'Tài khoản / quỹ', 'Kỳ chi phí (yyyy-mm)', 'Liên kết (mã căn / hợp đồng)', 'Nội dung', 'Chứng từ'], ex: ['SK-0001', '20/09/2026', 'chi', 'Điện nước', 'EVN', 850000, 'Ngân hàng', '2026-09', 'ALC-01', 'Tiền điện T9', 'UNC 123'] },
  booking: { name: 'Booking (mỗi dòng một căn; nhiều căn cùng mã cũ)', cols: ['Mã booking cũ', 'Ngày đặt', 'Khách', 'Điện thoại', 'Nhóm giá (le/ctv/dt)', 'Căn', 'Nhận phòng', 'Trả phòng', 'Giá từng đêm (;) hoặc trống', 'Tổng tiền phòng', 'Trạng thái', 'Các lần thu (ngày:số tiền:tài khoản; …)', 'Mã nhân viên chốt', 'Ghi chú'], ex: ['OLD-001', '20/09/2026', 'Nguyễn Văn A', '0900000000', 'le', 'ALC-01', '25/09/2026', '27/09/2026', '700000;800000', '', 'Hoàn thành', '20/09/2026:500000:Ngân hàng; 27/09/2026:1000000:Quỹ tiền mặt', '', ''] },
  gopvon: { name: 'Góp vốn, vay thành viên', cols: ['Mã tham chiếu', 'Mã thành viên', 'Ngày', 'Nghiệp vụ', 'Số tiền', 'Tài khoản', 'Đợt', 'Chứng từ'], ex: ['GV-OLD-1', 'TV-001', '01/06/2026', 'Góp vốn bằng tiền', 900000000, 'Ngân hàng', 'Đợt 1', 'Sao kê'] },
  taisan: { name: 'CCDC, tài sản đang dùng', cols: ['Mã tham chiếu', 'Tên', 'Loại (CCDC/TSCĐ)', 'Số lượng', 'Nguyên giá', 'Ngày đưa vào dùng', 'Số tháng phân bổ', 'Đã phân bổ', 'Số tháng đã phân bổ', 'Nơi dùng (mã căn / bộ phận)', 'Chủ sở hữu'], ex: ['TS-OLD-1', 'Máy sấy tóc', 'CCDC', 2, 1200000, '01/05/2026', 12, 600000, 6, 'ALC-01', 'Công ty'] }
};
function lsExcel() {
  const B = (db.importBatches || []).slice().reverse();
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Tải mẫu → điền dữ liệu (ngày dd/mm/yyyy hoặc yyyy-mm-dd, tiền VNĐ) → tải lên (.xlsx hoặc .csv) → xem trước, kiểm tra lỗi → lưu lô nháp → duyệt → đối soát. Chỉ dòng được duyệt mới vào báo cáo chính thức. Tải lại cùng file không tạo thêm giao dịch đã có (nhận diện theo mã tham chiếu).</p></div>
  <div class="fg"><label>Loại dữ liệu<select id="exType">${Object.entries(EX_TYPES).map(([k, v]) => opt(k, v.name, st.filter.exType)).join('')}</select></label><div class="bar" style="align-items:end"><button class="btn ghost" data-act="ex-tpl">Tải mẫu Excel</button>${PAYR() ? '<label class="btn">Tải file lên<input type="file" id="exFile" accept=".xlsx,.xls,.csv" hidden></label>' : ''}</div></div>
  ${sec('Các lô nhập', '', table([{ h: 'Lô' }, { h: 'Loại' }, { h: 'File' }, { h: 'Dòng hợp lệ / lỗi / trùng', n: 1 }, { h: 'Người nhập' }, { h: 'Thời gian' }, { h: 'Trạng thái' }], B.map(b => Object.assign([esc(b.id), esc(EX_TYPES[b.type].name), esc(b.file), b.rows.filter(r => !r.err && !r.dup).length + ' / ' + b.rows.filter(r => r.err && !r.dup).length + ' / ' + b.rows.filter(r => r.dup).length, esc(b.by), new Date(b.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }), `<span class="b ${b.status === 'Đã duyệt' ? 'ok' : b.status === 'Hủy' ? 'mute' : 'warn'}">${esc(b.status)}</span>`], { _click: 'ex-open', _id: b.id })), { empty: 'Chưa có lô nhập.' }))}`;
}
const loadXLSX = () => window.XLSX ? Promise.resolve(window.XLSX) : new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('Không tải được thư viện đọc Excel; lưu file thành CSV rồi tải lên.')); document.head.appendChild(s); });
function csvParse(txt) { const rows = [], sep = (txt.split('\n')[0].match(/;/g) || []).length > (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ','; let row = [], cell = '', q = false; for (let i = 0; i < txt.length; i++) { const ch = txt[i]; if (q) { if (ch === '"' && txt[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; } else if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch; } if (cell || row.length) { row.push(cell); rows.push(row); } return rows.filter(r => r.some(c => String(c).trim())); }
async function exUpload(file) {
  const type = st.filter.exType || 'phieu'; let rows;
  try { if (/\.csv$/i.test(file.name)) rows = csvParse(await file.text()); else { const X = await loadXLSX(), wb = X.read(await file.arrayBuffer(), { type: 'array', cellDates: false }); rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }); } } catch (e) { return toast(e.message || 'Không đọc được file.'); }
  const body = rows.slice(1).filter(r => r.some(c => String(c).trim()));
  const checked = exValidate(type, body);
  st._ex = { type, file: file.name, rows: checked };
  const T0 = EX_TYPES[type];
  modal('Xem trước: ' + file.name, `<p>${checked.filter(r => !r.err && !r.dup).length} dòng hợp lệ · <span class="neg">${checked.filter(r => r.err && !r.dup).length} dòng lỗi</span> · ${checked.filter(r => r.dup).length} dòng đã có (bỏ qua).</p>${table([{ h: 'Dòng', n: 1 }, ...T0.cols.slice(0, 6).map(h => ({ h })), { h: 'Kiểm tra' }], checked.slice(0, 200).map(r => [r.n, ...r.data.slice(0, 6).map(c => esc(String(c))), r.dup ? '<span class="b mute">Đã có</span>' : r.err ? `<span class="neg">${esc(r.err)}</span>` : '<span class="b ok">Hợp lệ</span>' + (r.warn ? ' <span class="b warn">' + esc(r.warn) + '</span>' : '')]), { stack: false })}<p class="mute" style="font-size:12px">Lưu lô nháp chưa ảnh hưởng báo cáo. Giám đốc / kế toán duyệt lô để ghi vào hệ thống.</p>`, () => {
    const b = { id: nextId('LO-', db.importBatches || [], 4), type, file: file.name, at: new Date().toISOString(), by: who(), rows: checked, status: 'Nháp' };
    db.importBatches = (db.importBatches || []).concat([b]); log('Lưu lô nhập Excel nháp', b.id + ' · ' + file.name); commit('Đã lưu lô nháp ' + b.id);
  }, 'Lưu lô nháp');
}
function exKey(type, r) { return type === 'booking' ? 'bk:' + r[0] : type === 'phieu' ? 'pt:' + r[0] : type === 'gopvon' ? 'gv:' + r[0] : 'ts:' + r[0]; }
function exExists(type, ref) { if (!ref) return false; return type === 'phieu' ? db.ledger.some(l => l.refOld === ref) || db.bookings.some(b => (b.payments || []).some(p => p.refOld === ref)) : type === 'booking' ? db.bookings.some(b => b.refOld === ref) : type === 'gopvon' ? (db.capitalTx || []).some(x => x.refOld === ref) : (db.tools || []).some(t => t.refOld === ref); }
function exValidate(type, body) {
  const out = [], seen = {};
  body.forEach((r, k) => { const n = k + 2, o = { n, data: r, key: exKey(type, r) }; let err = '';
    const ref = String(r[0] || '').trim(); if (!ref) err = 'Thiếu mã tham chiếu (chống nhập trùng).';
    if (type === 'phieu') { const d = parseD(r[1]); if (!d) err = err || 'Ngày không hợp lệ.'; if (!['thu', 'chi'].includes(String(r[2]).trim().toLowerCase())) err = err || 'Loại phải là thu hoặc chi.'; if (!(num(r[5]) > 0)) err = err || 'Số tiền phải lớn hơn 0.'; if (!accList().includes(String(r[6] || 'Ngân hàng').trim())) err = err || 'Tài khoản ' + r[6] + ' không tồn tại.'; if (r[7] && !/^\d{4}-\d{2}$/.test(String(r[7]).trim())) err = err || 'Kỳ chi phí phải dạng yyyy-mm.'; if (d && lockedDate(d)) err = err || 'Kỳ đã khóa.'; if (seen[ref]) err = err || 'Mã trùng trong file (dòng ' + seen[ref] + ').'; seen[ref] = seen[ref] || n; }
    if (type === 'gopvon') { if (!(db.members || []).some(m => m.id === String(r[1]).trim())) err = err || 'Không có thành viên ' + r[1] + '.'; if (!parseD(r[2])) err = err || 'Ngày không hợp lệ.'; if (!N.CAP_TX.includes(String(r[3]).trim())) err = err || 'Nghiệp vụ không hợp lệ.'; if (!(num(r[4]) > 0)) err = err || 'Số tiền phải lớn hơn 0.'; if (String(r[3]).includes('tiền') && !accList().includes(String(r[5]).trim())) err = err || 'Tài khoản không tồn tại.'; }
    if (type === 'taisan') { if (!String(r[1]).trim()) err = err || 'Thiếu tên.'; if (!(num(r[4]) > 0)) err = err || 'Nguyên giá phải lớn hơn 0.'; if (!parseD(r[5])) err = err || 'Ngày đưa vào dùng không hợp lệ.'; if (num(r[7]) > num(r[4])) err = err || 'Đã phân bổ vượt nguyên giá.'; if (num(r[8]) > num(r[6])) err = err || 'Số tháng đã phân bổ vượt thời gian phân bổ.'; const pl = String(r[9]).trim(); if (!U(pl).id && !N.DEPTS_ALL.includes(pl)) err = err || 'Nơi dùng ' + pl + ' không có.'; }
    if (type === 'booking') { if (!parseD(r[1])) err = err || 'Ngày đặt không hợp lệ.'; if (!U(String(r[5]).trim()).id) err = err || 'Không có căn ' + r[5] + '.'; if (!parseD(r[6]) || !parseD(r[7]) || parseD(r[7]) <= parseD(r[6])) err = err || 'Ngày nhận/trả phòng không hợp lệ.'; const P = parsePays(String(r[11] || '').replace(/;\s*/g, '\n')); if (P.err) err = err || P.err; }
    o.err = err; o.dup = exExists(type, ref); out.push(o); });
  if (type === 'booking') { // gộp nhiều dòng cùng mã cũ, kiểm tra trùng đêm phòng
    const groups = {}; for (const o of out) if (!o.err && !o.dup) (groups[o.data[0]] = groups[o.data[0]] || []).push(o);
    for (const [ref, os] of Object.entries(groups)) { const r = histBookingBuild(exBookingObj(os.map(o => o.data))); if (r.err && !r.dup) for (const o of os) o.err = r.err; }
  }
  return out;
}
const exBookingObj = rows => { const r0 = rows[0], P = parsePays(String(r0[11] || '').replace(/;\s*/g, '\n')); return { refOld: String(r0[0]).trim(), createdAt: parseD(r0[1]), guest: String(r0[2]).trim() || 'Khách', phone: String(r0[3] || ''), group: ['le', 'ctv', 'dt'].includes(String(r0[4]).trim()) ? String(r0[4]).trim() : 'le', rooms: rows.map(r => ({ unit: String(r[5]).trim(), from: parseD(r[6]), to: parseD(r[7]), prices: r[8], total: r[9] })), status: ['Hoàn thành', 'Đang sử dụng', 'Xác nhận', 'Hủy', 'Hoàn tiền'].includes(String(r0[10]).trim()) ? String(r0[10]).trim() : 'Hoàn thành', pays: P.pays || [], seller: db.staff.some(s => s.id === String(r0[12]).trim()) ? String(r0[12]).trim() : '', note: String(r0[13] || ''), sourceDoc: 'Excel', completeness: 'Đầy đủ' }; };
function exApprove(id) {
  const b = db.importBatches.find(x => x.id === id), made = [], skipped = [];
  const rows = b.rows.filter(r => !r.err);
  if (b.type === 'booking') { const g = {}; for (const r of rows) (g[r.data[0]] = g[r.data[0]] || []).push(r); for (const [ref, rs] of Object.entries(g)) { if (exExists('booking', ref)) { skipped.push(ref); continue; } const x = histBookingBuild(exBookingObj(rs.map(r => r.data))); if (x.err) { skipped.push(ref + ': ' + x.err); continue; } x.b.src = b.id; db.bookings.push(x.b); for (const j of x.jobs) db.jobs.push({ ...j, id: nextId('PV-', db.jobs, 5) }); made.push(x.b.id); } }
  for (const r of rows) { const d = r.data, ref = String(d[0]).trim(); if (b.type === 'booking') break; if (exExists(b.type, ref)) { skipped.push(ref); continue; }
    if (b.type === 'phieu') made.push(ledgerPush({ type: String(d[2]).trim().toLowerCase(), date: parseD(d[1]), cat: String(d[3]).trim() || 'Chi phí khác', party: String(d[4]).trim() || '—', amount: num(d[5]), account: String(d[6] || 'Ngân hàng').trim(), method: accMethod(String(d[6] || 'Ngân hàng').trim()), period: String(d[7] || '').trim() || undefined, ref: String(d[8] || '').trim(), note: String(d[9] || '').trim(), doc: String(d[10] || '').trim(), refOld: ref, hist: true, src: b.id, recon: 'Chưa đối soát' }));
    if (b.type === 'gopvon') { const type = String(d[3]).trim(), x = { id: nextId('GV-', db.capitalTx || [], 5), member: String(d[1]).trim(), type, date: parseD(d[2]), amount: num(d[4]), account: String(d[5] || '').trim(), round: String(d[6] || ''), doc: String(d[7] || ''), source: 'Nhập lịch sử: Excel', refOld: ref, src: b.id, by: who(), at: new Date().toISOString(), status: 'Đã xác nhận' }; const cash = { 'Góp vốn bằng tiền': ['thu', 'Vốn góp'], 'Vay thành viên': ['thu', 'Vay thành viên'], 'Trả nợ gốc vay thành viên': ['chi', 'Trả nợ gốc vay thành viên'], 'Tạm ứng cho thành viên': ['chi', 'Tạm ứng thành viên'], 'Hoàn vốn theo hồ sơ': ['chi', 'Hoàn vốn'] }[type]; if (cash) x.ledger = ledgerPush({ type: cash[0], date: x.date, amount: x.amount, party: memName(x.member), cat: cash[1], note: type, ref: 'cap:' + x.id, account: x.account, doc: x.doc, hist: true, src: b.id }); db.capitalTx = (db.capitalTx || []).concat([x]); made.push(x.id); }
    if (b.type === 'taisan') { const kind = String(d[2]).trim() === 'TSCĐ' ? 'TSCĐ' : 'CCDC', pl = String(d[9]).trim(), t = { id: nextId(kind === 'TSCĐ' ? 'TB-' : 'CC-', (db.tools || []).filter(x => x.id.startsWith(kind === 'TSCĐ' ? 'TB-' : 'CC-')), 5), kind, item: '', name: String(d[1]).trim(), qty: Math.max(1, num(d[3])), value: num(d[4]), useDate: parseD(d[5]), buyDate: parseD(d[5]), allocMonths: Math.max(1, num(d[6])), method: 'Phân bổ', firstMonth: 'Tròn tháng', openingAlloc: num(d[7]), openingMonths: num(d[8]), opening: true, unit: U(pl).id ? pl : '', dept: U(pl).id ? '' : pl, ownerType: N.TOOL_OWNER.includes(String(d[10]).trim()) ? String(d[10]).trim() : 'Công ty', owner: 'Công ty', bearer: 'Công ty', status: 'Đang dùng', refOld: ref, src: b.id, moves: [], repairs: [], user: who() }; db.tools = (db.tools || []).concat([t]); made.push(t.id); } }
  b.status = 'Đã duyệt'; b.approvedBy = who(); b.approvedAt = new Date().toISOString(); b.created = made; b.skipped = skipped;
  log('Duyệt lô nhập Excel', b.id + ' · tạo ' + made.length + (skipped.length ? ' · bỏ qua ' + skipped.length : '')); commit('Đã duyệt ' + b.id + ': tạo ' + made.length + ' bản ghi' + (skipped.length ? ', bỏ qua ' + skipped.length + ' đã có' : ''));
}
// ---------- Kiểm tra sai lệch & khóa kỳ ----------
function lsChecks() {
  const H = histCfg(), out = [], add = (lv, t, d) => out.push({ lv, t, d });
  const refs = {}; for (const l of db.ledger) if (l.refOld) { if (refs[l.refOld]) add(3, 'Mã tham chiếu trùng', l.refOld + ': ' + refs[l.refOld] + ', ' + l.id); refs[l.refOld] = l.id; }
  const brefs = {}; for (const b of db.bookings) if (b.refOld) { if (brefs[b.refOld]) add(3, 'Mã booking cũ trùng', b.refOld + ': ' + brefs[b.refOld] + ', ' + b.id); brefs[b.refOld] = b.id; }
  for (const b of db.bookings.filter(N.isActive)) for (const i of b.items.filter(x => x.kind === 'room')) { const o = db.bookings.find(x => x.id < b.id && N.isActive(x) && x.items.some(j => j.kind === 'room' && j.unit === i.unit && j.from < i.to && i.from < j.to)); if (o) add(3, 'Trùng đêm phòng', i.unit + ' · ' + b.id + ' và ' + o.id); }
  for (const b of db.bookings.filter(b => N.isActive(b))) for (const i of b.items.filter(x => x.kind === 'ticket' && x.costUnknown)) add(2, 'Thiếu giá vốn vé', b.id + ' · ' + fmtD(i.date));
  for (const [k, o] of Object.entries(N.stockAt(db))) if (o.qty < 0) add(3, 'Tồn kho âm', N.itemOf(db, k).name + ' ' + o.qty);
  const lots = {}; for (const b of db.bookings.filter(N.isActive)) for (const i of b.items.filter(x => x.kind === 'ticket' && x.lot)) lots[i.lot] = (lots[i.lot] || 0) + i.qty; for (const [l, q] of Object.entries(lots)) { const L = db.ticketLots.find(x => x.id === l); if (L && q > (L.received != null ? L.received : L.qty || q)) add(3, 'Voucher dùng vượt số đã nhận', l + ': ' + q); }
  for (const l of db.ledger.filter(l => l.recon && l.recon !== 'Đã đối soát')) add(1, 'Chứng từ ' + l.recon.toLowerCase(), l.id + ' · ' + vnd(l.amount));
  for (const b of db.bookings.filter(b => b.hist && b.completeness && b.completeness !== 'Đầy đủ')) add(1, 'Booking lịch sử: ' + b.completeness, b.id);
  for (const r of H.recon || []) { const d = r.expected - (balances(r.date)[r.account] || 0); if (Math.abs(d) > 0) add(2, 'Số dư lệch sổ quỹ / sao kê', r.account + ' ' + fmtD(r.date) + ': ' + vnd(d)); }
  for (const c of H.conflicts || []) add(2, 'Xung đột nhập lịch sử', c.msg);
  return `<div class="bar"><p class="sp mute" style="margin:0;font-size:13px">Kiểm tra mã trùng, trùng đêm phòng, voucher dùng vượt, tồn kho âm, thiếu giá vốn, chứng từ chưa đối soát, số dư lệch. Khóa kỳ khi các sai lệch trọng yếu đã xử lý; kỳ đã khóa chỉ mở lại theo quy trình kế toán và giám đốc duyệt, có nhật ký.</p>${st.role === 'gd' ? '<button class="btn" data-act="ls-lock">Khóa / mở kỳ</button>' : ''}</div>
  <div class="kpis">${kpi('Sai lệch nghiêm trọng', out.filter(x => x.lv === 3).length, '', true)}${kpi('Cần xử lý', out.filter(x => x.lv === 2).length, '')}${kpi('Lưu ý', out.filter(x => x.lv === 1).length, '')}${kpi('Đã khóa đến', H.lockedUntil ? fmtM(H.lockedUntil) : 'Chưa khóa', (H.lockLog || []).length + ' lần khóa / mở')}</div>
  ${table([{ h: 'Mức' }, { h: 'Sai lệch' }, { h: 'Chi tiết' }], out.sort((a, b) => b.lv - a.lv).map(x => [lvBadge(x.lv === 3 ? 4 : x.lv === 2 ? 3 : 2), esc(x.t), esc(x.d)]), { empty: 'Không phát hiện sai lệch.' })}
  ${(H.lockLog || []).length ? sec('Nhật ký khóa / mở kỳ', '', table([{ h: 'Thời gian' }, { h: 'Người' }, { h: 'Nội dung' }], H.lockLog.slice().reverse().map(x => [new Date(x.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }), esc(x.by), esc(x.action)]), { stack: false })) : ''}`;
}
// ---------- Báo cáo giám đốc từ ngày bắt đầu (32) ----------
function lsReport() {
  const H = histCfg(), from = st.filter.lsa || H.startDate || dataStart() + '-01', to = st.filter.lsb || T, before = addDays(from, -1);
  const b0 = balances(before), b1 = balances(to), flows = {}; for (const a of Object.keys({ ...b0, ...b1 })) flows[a] = { tin: 0, tout: 0, rin: 0, rout: 0 };
  for (const l of db.ledger.concat(receipts())) { if (l.status === 'Hủy' || l.date < from || l.date > to) continue; const a = accOf(l), o = flows[a] || (flows[a] = { tin: 0, tout: 0, rin: 0, rout: 0 }); if (l.cat === TRF) { if (l.type === 'thu') o.rin += l.amount; else o.rout += l.amount; } else if (l.type === 'thu') o.tin += l.amount; else o.tout += l.amount; }
  const ms = monthRange(ym(from), ym(to)), S = ms.map(m => ({ m, s: summary(m) })), bks = db.bookings.filter(b => b.items.some(i => N.itemStart(i) >= from && N.itemStart(i) <= to));
  const R = recovery(to), rec = receivables().reduce((t, r) => t + r.left, 0), pay = payables().reduce((t, p) => t + Math.max(0, p.left), 0), restr = restricted();
  rx('Báo cáo từ ' + from + ' đến ' + to, [['Tài khoản', 'Số dư đầu kỳ', 'Thực thu', 'Thực chi', 'Chuyển nội bộ đến', 'Chuyển nội bộ đi', 'Số dư cuối kỳ'], ...Object.entries(flows).map(([a, o]) => [a, b0[a] || 0, o.tin, o.tout, o.rin, o.rout, b1[a] || 0])]);
  const tot = k => Object.values(flows).reduce((t, o) => t + o[k], 0);
  return `<div class="bar"><label class="f"><span>Từ ngày</span><input type="date" id="lsa" value="${from}"></label><label class="f"><span>Đến ngày (ngày chốt)</span><input type="date" id="lsb" value="${to}"></label><p class="sp mute" style="margin:0;font-size:12px">Số dư cuối kỳ = số dư đầu kỳ + thực thu − thực chi + chuyển nội bộ đến − chuyển nội bộ đi. Toàn công ty: chuyển nội bộ triệt tiêu. Không đánh đồng doanh thu, lợi nhuận, tiền thực có và vốn đã thu hồi.</p></div>
  ${table([{ h: 'Tài khoản / quỹ' }, { h: 'Đầu kỳ', n: 1 }, { h: 'Thực thu', n: 1 }, { h: 'Thực chi', n: 1 }, { h: 'Nội bộ đến', n: 1 }, { h: 'Nội bộ đi', n: 1 }, { h: 'Cuối kỳ', n: 1 }], Object.entries(flows).map(([a, o]) => [esc(a), money(b0[a] || 0), money(o.tin), money(o.tout), money(o.rin), money(o.rout), '<b>' + money(b1[a] || 0) + '</b>']), { stack: false, foot: ['Toàn công ty', money(Object.values(b0).reduce((t, x) => t + x, 0)), money(tot('tin')), money(tot('tout')), '(triệt tiêu)', '', money(Object.values(b1).reduce((t, x) => t + x, 0))] })}
  <div class="kpis">${kpi('Tiền giữ hộ, cọc, hạn chế', tr(restr.total), '', true)}${kpi('Tiền khả dụng', tr(cashSum(b1) - restr.total), 'không gồm tiền gửi có kỳ hạn')}${kpi('Vốn thực góp', tr(N.capContrib(db, null, to)), (db.members || []).length + ' thành viên')}${kpi('Vốn đầu tư / đã thu hồi', tr(R.invested) + ' / ' + tr(R.rec), 'chưa thu hồi ' + tr(R.unrec))}</div>
  ${sec('Kết quả kinh doanh theo tháng', 'Bấm tháng để xem báo cáo hiệu quả chi tiết.', table([{ h: 'Tháng' }, { h: 'Doanh số', n: 1 }, { h: 'Doanh thu thuộc công ty', n: 1 }, { h: 'Lợi nhuận quản trị', n: 1 }, { h: 'Lãi tiền gửi', n: 1 }, { h: 'Mức hoàn thiện dữ liệu' }], S.map(({ m, s }) => Object.assign([fmtM(m), money(s.sales), money(s.revenue), `<b class="${s.profit < 0 ? 'neg' : ''}">${money(s.profit)}</b>`, money(s.finRev || 0), monthStats(m).pct + '%'], { _click: 'go-month', _id: m + '|bao-cao' })), { stack: false, foot: ['Lũy kế', money(S.reduce((t, x) => t + x.s.sales, 0)), money(S.reduce((t, x) => t + x.s.revenue, 0)), money(S.reduce((t, x) => t + x.s.profit, 0)), money(S.reduce((t, x) => t + (x.s.finRev || 0), 0)), ''] }))}
  ${sec('Bán phòng, vé trong kỳ', '', `<div class="kv"><span>Số booking</span><b>${bks.length}</b><span>Số đêm bán</span><b>${bks.reduce((t, b) => t + b.items.filter(i => i.kind === 'room').reduce((x, i) => x + i.nights.filter(n => n.d >= from && n.d <= to).length, 0), 0)}</b><span>Số vé</span><b>${bks.reduce((t, b) => t + b.items.filter(i => i.kind === 'ticket').reduce((x, i) => x + i.qty, 0), 0)}</b><span>Phụ thu</span><b>${vnd(bks.reduce((t, b) => t + N.surTotal(b) + (b.surcharge || 0), 0))}</b></div>`)}
  ${sec('Công nợ, cọc tại hôm nay', '', `<div class="kv"><span>Phải thu khách</span><b>${vnd(rec)}</b><span>Phải trả</span><b>${vnd(pay)}</b><span>Cọc khách đang giữ</span><b>${vnd(restr.futDep + restr.asset)}</b><span>Thu hộ chủ nhà chưa trả</span><b>${vnd(restr.ownerDue)}</b></div>`)}`;
}

// ================= ĐỌC CHỨNG TỪ: HÓA ĐƠN XML, WORD, PDF, ẢNH (OCR) =================
const CDN = { pdf: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', pdfWorker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js', zip: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', ocr: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', ocrWorker: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js', ocrCore: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1', ocrLang: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/vie@1.0.0/4.0.0_best_int' };
const _libs = {};
const loadLib = (url, glob) => window[glob] ? Promise.resolve(window[glob]) : (_libs[url] || (_libs[url] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = url; s.onload = () => window[glob] ? res(window[glob]) : rej(new Error('Thư viện không khởi tạo được.')); s.onerror = () => { delete _libs[url]; rej(new Error('Không tải được thư viện đọc chứng từ (cần kết nối mạng).')); }; document.head.appendChild(s); })));
// Số kiểu Việt Nam: 1.200.000 / 1.200.000,5 / 1,200,000 / 12,5
function vnNum(s) { s = String(s || '').trim().replace(/\s/g, ''); if (!s) return NaN; if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return +s.replace(/\./g, '').replace(',', '.'); if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return +s.replace(/,/g, ''); if (/^-?\d+,\d{1,3}$/.test(s)) return +s.replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(s) ? +s : NaN; }
const DOC_CK = { ok: 'Đủ', miss: 'Cần bổ sung' };
// ---------- Hóa đơn điện tử XML (chuẩn TCT: HDon/DLHDon) ----------
function parseInvoiceXml(txt) {
  const x = new DOMParser().parseFromString(txt, 'application/xml'); if (x.getElementsByTagName('parsererror').length) throw new Error('File XML không hợp lệ.');
  const g = (el, tag) => { const n = (el || x).getElementsByTagName(tag)[0]; return n ? n.textContent.trim() : ''; }, all = tag => [...x.getElementsByTagName(tag)];
  const seller = x.getElementsByTagName('NBan')[0], buyer = x.getElementsByTagName('NMua')[0];
  if (!x.getElementsByTagName('HDon').length && !x.getElementsByTagName('DLHDon').length) throw new Error('Không phải hóa đơn điện tử theo chuẩn Tổng cục Thuế (thiếu thẻ HDon).');
  const lines = all('HHDVu').map(h => { const tchat = g(h, 'TChat'), qty = vnNum(g(h, 'SLuong')), price = vnNum(g(h, 'DGia')), amount = vnNum(g(h, 'ThTien')), disc = vnNum(g(h, 'STCKhau')) || 0, rate = g(h, 'TSuat'); return { name: g(h, 'THHDVu'), code: g(h, 'MHHDVu'), unit: g(h, 'DVTinh'), qty: isNaN(qty) ? 1 : qty, price: isNaN(price) ? amount : price, amount: isNaN(amount) ? 0 : amount - (tchat === '3' ? 0 : 0), discount: disc, vatRate: rate, note: tchat === '3' ? 'Chiết khấu thương mại' : tchat === '4' ? 'Ghi chú' : '' }; }).filter(l => l.name && l.note !== 'Ghi chú');
  const sum = (tag) => { const v = vnNum(g(null, tag)); return isNaN(v) ? null : v; };
  const vat = sum('TgTThue'), pre = sum('TgTCThue'), total = sum('TgTTTBSo');
  const date = g(null, 'NLap'), no = g(null, 'SHDon'), series = (g(null, 'KHMSHDon') || '') + (g(null, 'KHHDon') || '');
  return { source: 'Hóa đơn điện tử XML', supplier: g(seller, 'Ten'), taxCode: g(seller, 'MST'), address: g(seller, 'DChi'), buyer: g(buyer, 'Ten'), buyerTax: g(buyer, 'MST'), invoice: [series, no].filter(Boolean).join(' / '), invoiceNo: no, date: /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : parseD(date), lines, preTax: pre, vat, total, payMethod: g(null, 'HTTToan'), confidence: 'Cao (dữ liệu có cấu trúc)' };
}
// ---------- Lấy chữ từ Word, PDF, ảnh ----------
async function docxText(buf) { const Z = await loadLib(CDN.zip, 'JSZip'), z = await Z.loadAsync(buf), f = z.file('word/document.xml'); if (!f) throw new Error('File Word không hợp lệ (chỉ hỗ trợ .docx).'); const xml = new DOMParser().parseFromString(await f.async('string'), 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', out = [];
  const body = xml.getElementsByTagNameNS(W, 'body')[0]; for (const el of body.childNodes) { if (el.localName === 'p') out.push([...el.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('')); else if (el.localName === 'tbl') for (const tr of el.getElementsByTagNameNS(W, 'tr')) out.push([...tr.getElementsByTagNameNS(W, 'tc')].map(tc => [...tc.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join(' ').trim()).join('\t')); }
  return out.join('\n'); }
async function ocrImage(src, progress) { const T0 = await loadLib(CDN.ocr, 'Tesseract'); const w = await T0.createWorker('vie', 1, { workerPath: CDN.ocrWorker, corePath: CDN.ocrCore, langPath: CDN.ocrLang, logger: m => progress && m.status && progress((m.status === 'recognizing text' ? 'Đang nhận dạng chữ' : 'Đang chuẩn bị nhận dạng') + (m.progress ? ' ' + Math.round(m.progress * 100) + '%' : '')) }); try { const r = await w.recognize(src); return r.data.text; } finally { await w.terminate(); } }
async function pdfText(buf, progress) { const P = await loadLib(CDN.pdf, 'pdfjsLib'); P.GlobalWorkerOptions.workerSrc = CDN.pdfWorker; const doc = await P.getDocument({ data: buf }).promise, pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 10); i++) { const pg = await doc.getPage(i), tc = await pg.getTextContent(); const rows = {}; for (const it of tc.items) { const y = Math.round(it.transform[5] / 3) * 3; (rows[y] = rows[y] || []).push([it.transform[4], it.str]); } pages.push(Object.keys(rows).sort((a, b) => b - a).map(y => rows[y].sort((a, b) => a[0] - b[0]).map(r => r[1]).join(' ').replace(/\s+/g, ' ').trim()).join('\n')); }
  let text = pages.join('\n'), ocr = false;
  if (text.replace(/\s/g, '').length < 40) { ocr = true; text = ''; for (let i = 1; i <= Math.min(doc.numPages, 3); i++) { progress && progress('PDF dạng ảnh scan: nhận dạng trang ' + i); const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 2 }), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; text += (await ocrImage(cv, progress)) + '\n'; } }
  return { text, ocr }; }
// ---------- Nhận diện trường từ văn bản ----------
function parseDocText(text, source) {
  const L = text.split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean), full = L.join('\n');
  const find = re => { const m = full.match(re); return m ? m[1].trim() : ''; };
  const dm = full.match(/[Nn]gày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(\d{4})/) || full.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  const date = dm ? dm[3] + '-' + String(dm[2]).padStart(2, '0') + '-' + String(dm[1]).padStart(2, '0') : '';
  const invoiceNo = find(/(?:Số hóa đơn|Số HĐ|Số \(No\.?\)|Số|No\.?)\s*[:：]?\s*([0-9]{3,10})/i);
  const taxCode = find(/(?:Mã số thuế|MST|Tax code)[^0-9]{0,12}([0-9][0-9\- ]{8,15}[0-9])/i).replace(/\s/g, '');
  let supplier = find(/(?:Đơn vị bán(?: hàng)?|Tên người bán|Người bán|Nhà cung cấp|Seller)[^:\n]*[:：]\s*([^\n]+)/i);
  if (!supplier) { const k = L.findIndex(s => /công ty|cửa hàng|doanh nghiệp|hộ kinh doanh/i.test(s)); if (k >= 0) supplier = L[k]; }
  const money = re => { const m = full.match(re); return m ? vnNum(m[1]) : null; };
  const total = money(/(?:Tổng cộng tiền thanh toán|Tổng tiền thanh toán|Tổng cộng|Thành tiền sau thuế|Tổng thanh toán|Total)[^0-9\n]{0,30}([0-9][0-9.,]{2,})/i), vat = money(/(?:Tiền thuế GTGT|Thuế GTGT|VAT)[^0-9\n]{0,30}([0-9][0-9.,]{2,})/i), pre = money(/(?:Cộng tiền hàng|Tiền hàng|Thành tiền trước thuế)[^0-9\n]{0,30}([0-9][0-9.,]{2,})/i);
  const lines = [];
  for (const s of L) { if (/tổng|cộng|thuế|thanh toán|bằng chữ|chiết khấu|mã số|số tài khoản|điện thoại/i.test(s)) continue;
    const toks = s.split(/[\t ]+/), nums = toks.map(t => vnNum(t.replace(/[^\d.,-]/g, '') === t ? t : NaN));
    for (let k = toks.length - 1; k >= 2; k--) { const a = nums[k], p = nums[k - 1], q = nums[k - 2]; if (!(a >= 1000 && p > 0 && q > 0)) continue; if (Math.abs(q * p - a) > Math.max(2, a * 0.01)) continue;
      let head = toks.slice(0, k - 2), unit = ''; if (head.length > 1 && /^[a-zA-ZÀ-ỹ]{1,8}$/.test(head[head.length - 1]) && !/^\d/.test(head[head.length - 1])) unit = head.pop(); if (/^\d{1,3}[.)]?$/.test(head[0] || '')) head = head.slice(1);
      const name = head.join(' ').trim().replace(/^\d{1,3}[\s.)_\-,:]*/, '').trim(); if (name.length >= 2) lines.push({ name, unit, qty: q, price: p, amount: a }); break; } }
  return { source, supplier, taxCode, invoiceNo, invoice: invoiceNo, date, lines, preTax: pre, vat, total, text: full.slice(0, 4000), confidence: lines.length ? 'Trung bình (đọc từ văn bản, cần soát lại)' : 'Thấp: không nhận ra dòng hàng, nhập tay' };
}
async function readDocument(file, progress) {
  const name = file.name.toLowerCase(), buf = await file.arrayBuffer();
  if (/\.xml$/.test(name)) return parseInvoiceXml(new TextDecoder('utf-8').decode(buf));
  if (/\.docx$/.test(name)) { progress && progress('Đang đọc file Word'); return parseDocText(await docxText(buf), 'File Word'); }
  if (/\.pdf$/.test(name)) { progress && progress('Đang đọc PDF'); const r = await pdfText(buf, progress); return { ...parseDocText(r.text, r.ocr ? 'PDF scan (nhận dạng chữ)' : 'PDF'), ocr: r.ocr }; }
  if (/\.(png|jpe?g|webp|bmp)$/.test(name)) { progress && progress('Đang nhận dạng chữ trong ảnh'); const url = URL.createObjectURL(file); try { return { ...parseDocText(await ocrImage(url, progress), 'Ảnh chứng từ (nhận dạng chữ)'), ocr: true }; } finally { URL.revokeObjectURL(url); } }
  if (/\.doc$/.test(name)) throw new Error('File .doc cũ: mở bằng Word và lưu lại thành .docx rồi tải lên.');
  throw new Error('Định dạng chưa hỗ trợ. Hỗ trợ: .xml (hóa đơn điện tử), .docx, .pdf, ảnh .jpg/.png. Excel/CSV dùng mục "Nhập Excel".');
}
// ---------- Ghép mã hàng: chỉ đề xuất khi khớp rõ, không tự suy đoán ----------
const normName = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function matchItem(l) {
  const n = normName(l.name), byCode = l.code && db.items.find(i => normName(i.id) === normName(l.code) || normName(i.code) === normName(l.code)); if (byCode) return { id: byCode.id, how: 'Khớp mã hàng' };
  const exact = db.items.filter(i => normName(i.name) === n); if (exact.length === 1) return { id: exact[0].id, how: 'Khớp tên' };
  const cand = db.items.filter(i => { const a = normName(i.name); return a.length > 2 && (n.includes(a) || a.includes(n)); }); if (cand.length === 1) return { id: cand[0].id, how: 'Gần đúng — cần xác nhận' };
  return { id: '', how: cand.length > 1 ? cand.length + ' mã gần giống — chọn mã' : 'Chưa có mã — chọn hoặc tạo mã mới' };
}
const DOC_ACT = ['Nhập kho (vật tư, CCDC, tài sản)', 'Chi phí trực tiếp của căn', 'Chi phí chung / bộ phận', 'Bỏ qua dòng này'];
function docUpload(file) {
  modal('Đọc chứng từ · ' + file.name, `<p id="docProg" class="mute">Đang đọc…</p>`, null); $('modal').dataset.lock = '1';
  const prog = t => { const p = $('docProg'); if (p) p.textContent = t; };
  readDocument(file, prog).then(r => { $('modal').dataset.lock = ''; docReview({ ...r, file: file.name }); }).catch(e => { $('modal').dataset.lock = ''; prog(''); $('mErr').textContent = e.message || 'Không đọc được chứng từ.'; });
}
function docDup(r) { if (!r.invoiceNo) return null; const k = (r.taxCode || normName(r.supplier)) + '|' + r.invoiceNo; return (db.docDrafts || []).find(d => d.key === k && d.status !== 'Hủy') || db.stockIn.find(x => x.status !== 'Hủy' && String(x.invoice || '').includes(r.invoiceNo) && normName(x.supplier) === normName(r.supplier)) || null; }
function docReview(r, draftId) {
  const its = db.items.map(i => N.itemNorm(i)), dup = draftId ? null : docDup(r), ln = r.lines || [];
  const sumL = ln.reduce((t, l) => t + (+l.amount || 0) - (+l.discount || 0), 0), diff = r.preTax != null ? Math.round(sumL - r.preTax) : null;
  const flags = [!r.supplier && 'Thiếu nhà cung cấp', !r.date && 'Thiếu ngày chứng từ', !r.invoiceNo && 'Thiếu số hóa đơn', !ln.length && 'Không nhận ra dòng hàng — nhập tay ở phiếu', diff && Math.abs(diff) > 1 ? 'Tổng các dòng lệch tiền hàng trên chứng từ ' + vnd(diff) : '', r.ocr && 'Đọc bằng nhận dạng chữ: soát kỹ số liệu'].filter(Boolean);
  modal('Kết quả đọc chứng từ · ' + (r.file || ''), `${dup ? `<p class="note">Chứng từ này có thể đã được nhập: ${esc(dup.id)} (${esc(dup.supplier || '')} · ${esc(dup.invoice || dup.invoiceNo || '')}). Kiểm tra trước khi tạo phiếu để không ghi trùng tồn kho, công nợ, chi phí.</p>` : ''}
    <div class="kv"><span>Nguồn / độ tin cậy</span><b>${esc(r.source)} · ${esc(r.confidence || '')}</b></div>
    <div class="fg">${field('supplier', 'Nhà cung cấp', 'text', r.supplier || '')}${field('taxCode', 'Mã số thuế người bán', 'text', r.taxCode || '')}${field('invoice', 'Ký hiệu / số hóa đơn', 'text', r.invoice || '')}${field('date', 'Ngày chứng từ', 'date', r.date || '')}${field('vat', 'Thuế GTGT được khấu trừ (không vào giá vốn)', 'number', r.vat || 0, { min: 0, step: 1 })}${field('vatNon', 'Thuế GTGT không được khấu trừ (vào giá vốn)', 'number', 0, { min: 0, step: 1 })}${field('freight', 'Chi phí vận chuyển, mua hàng', 'number', 0, { min: 0, step: 1000 })}${field('total', 'Tổng thanh toán trên chứng từ', 'number', r.total || '', { min: 0, step: 1 })}</div>
    <p class="mute" style="font-size:12px">Mỗi dòng chọn cách ghi nhận: nhập kho (ghép mã hàng; CCDC, tài sản nhập kho rồi "đưa vào sử dụng" để tạo lịch phân bổ), chi phí trực tiếp của căn, hoặc chi phí chung. Dòng thiếu mã hàng, căn, kỳ chi phí sẽ bị chặn — hệ thống không tự đoán để ghi sổ.</p>
    <table class="mini-t"><tr><th>Dòng trên chứng từ</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th><th>Ghi nhận</th><th>Mã hàng / căn</th><th>Đơn vị nhập</th></tr>${ln.map((l, k) => { const m = matchItem(l); return `<tr><td><input name="n${k}" value="${esc(l.name)}" style="width:190px"><br><span class="mute" style="font-size:11px">${esc([l.unit, l.code, l.vatRate ? 'VAT ' + l.vatRate : '', l.note].filter(Boolean).join(' · '))}</span></td><td><input type="number" step="any" name="q${k}" value="${l.qty}" style="width:70px"></td><td><input type="number" step="any" name="p${k}" value="${Math.round(l.price * 100) / 100}" style="width:100px"></td><td><input type="number" step="1" name="a${k}" value="${Math.round((+l.amount || 0) - (+l.discount || 0))}" style="width:110px"></td>
      <td><select name="act${k}">${DOC_ACT.map((x, j) => opt(String(j), x, l.note === 'Chiết khấu thương mại' ? '3' : '0')).join('')}</select></td><td><select name="it${k}">${opt('', '— Mã hàng: ' + m.how + ' —', m.id)}${its.map(i => opt(i.id, i.id + ' · ' + i.name, m.id)).join('')}</select><select name="u${k}">${opt('', '— Căn (nếu chi phí căn) —')}${db.units.map(u => opt(u.id, u.id)).join('')}</select></td><td><select name="ut${k}">${opt('in', 'đơn vị nhập (quy đổi)')}${opt('out', 'đơn vị xuất')}</select></td></tr>`; }).join('') || '<tr><td colspan="7" class="mute">Không nhận ra dòng hàng. Bấm "Lưu nháp" rồi lập phiếu nhập tay; nội dung đã đọc được lưu kèm.</td></tr>'}</table>
    <div class="fg">${field('period', 'Kỳ phát sinh chi phí (dòng chi phí)', 'month', r.date ? r.date.slice(0, 7) : ym(T))}${field('paid', 'Đã thanh toán (số tiền)', 'number', 0, { min: 0, step: 1000 })}${accFields()}</div>
    ${flags.length ? '<p class="note">' + flags.map(esc).join('<br>') + '</p>' : ''}${r.text ? `<details><summary class="mute" style="font-size:12px">Văn bản đã đọc được</summary><pre style="white-space:pre-wrap;font-size:11px;max-height:200px;overflow:auto">${esc(r.text)}</pre></details>` : ''}
    <div class="bar"><button type="button" class="btn ghost" id="docSave">Lưu nháp</button></div>`, f => docCommit(r, f, draftId), 'Tạo chứng từ');
  $('docSave').onclick = () => { const f = Object.fromEntries(new FormData($('sheet'))); docSaveDraft(r, f, draftId); };
}
function docEdited(r, f) { return { ...r, supplier: f.supplier.trim(), taxCode: f.taxCode.trim(), invoice: f.invoice.trim(), date: f.date, vat: num(f.vat), total: num(f.total), lines: (r.lines || []).map((l, k) => ({ ...l, name: f['n' + k], qty: num(f['q' + k]), price: num(f['p' + k]), amount: num(f['a' + k]), discount: 0, act: f['act' + k], item: f['it' + k], unitRef: f['u' + k], inUnit: f['ut' + k] })) }; }
function docSaveDraft(r, f, draftId) {
  const e = docEdited(r, f), key = (e.taxCode || normName(e.supplier)) + '|' + (r.invoiceNo || e.invoice);
  if (draftId) { const d = db.docDrafts.find(x => x.id === draftId); Object.assign(d, { data: e, updatedAt: new Date().toISOString() }); } else db.docDrafts = (db.docDrafts || []).concat([{ id: nextId('DCT-', db.docDrafts || [], 4), file: r.file, source: r.source, key, supplier: e.supplier, invoice: e.invoice, invoiceNo: r.invoiceNo || '', date: e.date, total: e.total, data: e, status: 'Nháp', by: who(), at: new Date().toISOString() }]);
  log('Lưu nháp chứng từ đọc tự động', (r.file || '') + ' · ' + e.supplier + ' · ' + e.invoice); closeModal(); commit('Đã lưu nháp chứng từ');
}
function docCommit(r, f, draftId) {
  const e = docEdited(r, f), d = e.date; if (!d) return 'Nhập ngày chứng từ.'; if (!e.supplier) return 'Nhập nhà cung cấp.'; if (lockedDate(d)) return 'Kỳ ' + fmtM(ym(d)) + ' đã khóa.';
  if (!draftId && docDup(r) && !confirm0()) return 'Chứng từ có thể đã được nhập. Lưu nháp để kiểm tra, hoặc sửa số hóa đơn nếu là chứng từ khác.';
  const stock = [], cost = []; for (const l of e.lines) { if (l.act === '3') continue; if (!(l.amount > 0)) return 'Dòng "' + l.name + '" chưa có thành tiền.';
    if (l.act === '0') { if (!l.item) return 'Dòng "' + l.name + '": chọn mã hàng (hoặc tạo mã mới ở Danh mục vật tư).'; const i = N.itemOf(db, l.item), inU = l.inUnit === 'in'; stock.push({ item: l.item, qtyIn: inU ? l.qty : l.qty / i.ratio, ratio: i.ratio, qty: inU ? l.qty * i.ratio : l.qty, priceIn: inU ? l.price : l.price * i.ratio, amount: Math.round(l.amount) }); }
    else { if (l.act === '1' && !l.unitRef) return 'Dòng "' + l.name + '": chọn căn chịu chi phí.'; cost.push(l); } }
  if (!stock.length && !cost.length) return 'Không có dòng nào để ghi nhận.';
  const paid = num(f.paid), sumStock = stock.reduce((t, l) => t + l.amount, 0) + num(f.freight) + num(f.vat) + num(f.vatNon), sumCost = cost.reduce((t, l) => t + Math.round(l.amount), 0);
  if (cost.length && paid < sumCost) return 'Dòng chi phí ghi khi đã thanh toán (sổ thu chi là tiền thực chi): nhập số đã thanh toán ≥ ' + vnd(sumCost) + ', hoặc chuyển dòng sang nhập kho / bỏ qua.';
  if (paid > sumStock + sumCost + 1) return 'Số đã thanh toán vượt giá trị chứng từ.';
  const mgr = PAYR(), made = [], invTxt = e.invoice + (e.taxCode ? ' · MST ' + e.taxCode : '');
  if (stock.length) { if (e.invoice && db.stockIn.some(x => x.status !== 'Hủy' && (x.invoice || '').trim().toLowerCase() === invTxt.trim().toLowerCase() && (x.supplier || '').trim().toLowerCase() === e.supplier.toLowerCase())) return 'Hóa đơn này đã có phiếu nhập kho.';
    const rc = { id: nextId('NK-', db.stockIn.filter(x => /^NK-\d+$/.test(x.id)), 4), date: d, supplier: e.supplier, invoice: invTxt, freight: num(f.freight), vat: num(f.vat), vatNon: num(f.vatNon), lines: stock, by: who() || ROLES[st.role], status: mgr ? 'Đã duyệt' : 'Chờ duyệt', approvedBy: mgr ? who() : '', photos: [], fromDoc: r.file || '', docSource: r.source };
    db.stockIn.push(rc); made.push(rc.id);
    const payS = Math.min(paid - (cost.length ? sumCost : 0), receiptTotal2(rc)); if (payS > 0 && mgr) db.ledger.push({ id: nextId('PC-', db.ledger.filter(x => String(x.id).startsWith('PC-'))), date: d, type: 'chi', amount: payS, party: rc.supplier, cat: 'Vật tư', note: 'Thanh toán phiếu nhập ' + rc.id, ref: rc.id, method: accMethod(f.account), account: f.account, doc: f.doc.trim() }); }
  if (cost.length) { if (!mgr) return 'Dòng chi phí chỉ giám đốc, kế toán ghi phiếu chi.'; for (const l of cost) made.push(ledgerPush({ type: 'chi', date: d, amount: Math.round(l.amount), party: e.supplier, cat: l.act === '1' ? 'Chi phí khác' : 'Chi phí chung', note: l.name + ' · HĐ ' + e.invoice, ref: l.act === '1' ? l.unitRef : '', period: f.period || undefined, account: f.account, doc: f.doc.trim() || e.invoice, fromDoc: r.file || '' })); }
  if (draftId) { const dd = db.docDrafts.find(x => x.id === draftId); dd.status = 'Đã tạo chứng từ'; dd.result = made; dd.data = e; }
  else db.docDrafts = (db.docDrafts || []).concat([{ id: nextId('DCT-', db.docDrafts || [], 4), file: r.file, source: r.source, key: (e.taxCode || normName(e.supplier)) + '|' + (r.invoiceNo || e.invoice), supplier: e.supplier, invoice: e.invoice, invoiceNo: r.invoiceNo || '', date: d, total: e.total, data: { ...e, text: (r.text || '').slice(0, 2000) }, status: 'Đã tạo chứng từ', result: made, by: who(), at: new Date().toISOString() }]);
  log('Tạo chứng từ từ file', (r.file || '') + ' → ' + made.join(', ')); commit('Đã tạo ' + made.join(', ') + (stock.length && !mgr ? ' (phiếu nhập chờ duyệt)' : ''));
}
const confirm0 = () => false;
function docSection() {
  const L = (db.docDrafts || []).slice().reverse().slice(0, 50);
  return sec('Đọc chứng từ tự động', 'Tải hóa đơn điện tử .xml, file Word .docx, PDF hoặc ảnh chụp chứng từ: hệ thống đọc nhà cung cấp, số hóa đơn, ngày, từng dòng hàng, tiền thuế, đề xuất phiếu nhập kho hoặc phiếu chi để bạn soát lại trước khi ghi sổ. Ảnh và PDF scan dùng nhận dạng chữ (cần mạng, chạy ngay trên trình duyệt, không gửi chứng từ ra ngoài).', `<div class="bar">${canKho() || PAYR() ? '<label class="btn">Tải chứng từ lên<input type="file" id="docFile" accept=".xml,.docx,.pdf,.png,.jpg,.jpeg,.webp" hidden></label>' : ''}</div>` + table([{ h: 'Mã' }, { h: 'File' }, { h: 'Nguồn' }, { h: 'Nhà cung cấp' }, { h: 'Số HĐ' }, { h: 'Ngày' }, { h: 'Tổng', n: 1 }, { h: 'Kết quả' }, { h: 'Trạng thái' }], L.map(d => Object.assign([esc(d.id), esc(d.file || ''), esc(d.source || ''), esc(d.supplier || ''), esc(d.invoice || ''), fmtD(d.date || ''), d.total ? money(d.total) : '', esc((d.result || []).join(', ')), `<span class="b ${d.status === 'Đã tạo chứng từ' ? 'ok' : d.status === 'Hủy' ? 'mute' : 'warn'}">${esc(d.status)}</span>`], d.status === 'Nháp' ? { _click: 'doc-open', _id: d.id } : {})), { empty: 'Chưa có chứng từ được đọc.' }));
}

function khKits() {
  const its = itemsIn(['A', 'E']), types = Object.keys(N.TYPE_MULT), kb = db.kitBasis || {}, can = ['gd', 'vh'].includes(st.role);
  return `<p class="mute" style="font-size:13px">Định mức vật tư cho từng loại căn; tính theo lượt booking, theo khách, theo đêm hoặc khách × đêm. Khi cấp phát, nhân viên chọn bộ tiêu chuẩn đã tính sẵn rồi chỉnh số lượng thực tế.</p>
  ${table([{ h: 'Vật tư' }, { h: 'Tính theo' }, ...types.map(t => ({ h: t, n: 1 }))], its.map(i => [esc(i.name) + ' <span class="mute">(' + esc(i.unit) + ')</span>', `<select data-kb="${esc(i.id)}" ${can ? '' : 'disabled'}>${Object.entries(N.KIT_BASIS).map(([k, v]) => opt(k, v, kb[i.id] || 'booking')).join('')}</select>`, ...types.map(t => `<input type="number" min="0" step="0.5" data-kit="${t}|${esc(i.id)}" value="${(db.kits[t] || {})[i.id] || 0}" style="width:70px" ${can ? '' : 'disabled'}>`)]), { stack: false })}
  ${can ? '<div class="bar"><span class="sp"></span><button class="btn" data-act="kit-save">Lưu định mức</button></div>' : ''}`;
}
function khReport() {
  const m = st.month, a = N.monthStart(m), e = N.monthEnd(m), prev = addDays(a, -1), S0 = N.stockAt(db, prev), S1 = N.stockAt(db, e), cost = seeCost() || st.role === 'vh';
  const mv = id => { let qi = 0, vi = 0, qo = 0, vo = 0; for (const r of db.stockIn) if (N.receiptOk(r) && r.date >= a && r.date <= e) for (const l of N.receiptLines(r)) if (l.item === id) { qi += +l.qty; vi += N.lineUnitCost(r, l) * l.qty; } for (const r of db.issues) if (r.date >= a && r.date <= e) for (const l of r.lines) if (l[0] === id) { qo += +l[1]; vo += l[1] * (l[2] != null ? +l[2] : +N.itemOf(db, id).cost || 0); } return { qi, vi: Math.round(vi), qo, vo: Math.round(vo) }; };
  const rows = db.items.map(i => { const o = S0[i.id] || { qty: 0, value: 0 }, c = S1[i.id] || { qty: 0, value: 0 }, x = mv(i.id); return [i, o, x, c]; });
  const outBy = k => db.issues.filter(r => ym(r.date) === m && k(r)).reduce((t, r) => t + N.issueValue(db, r, false), 0);
  const guest = outBy(r => N.GUEST_KINDS.includes(r.kind)), inter = outBy(r => r.kind === 'Nội bộ'), ccdc = outBy(r => r.kind === 'CCDC'), toolsM = N.toolsCost(db, m), owe = db.stockIn.filter(N.receiptOk).reduce((t, r) => t + Math.max(0, receiptTotal2(r) - rcPaid(r)), 0);
  st._kr = { m, rows: rows.map(([i, o, x, c]) => [i.id, i.name, i.unit, o.qty, o.value, x.qi, x.vi, x.qo, x.vo, c.qty, c.value]) };
  return `<div class="bar"><span class="sp"></span><button class="btn ghost" data-act="kr-xlsx">Xuất Excel</button></div>
  ${cost ? `<div class="kpis">${kpi('Vật tư cấp cho khách, chủ nhà', tr(guest), 'vào chi phí căn', true)}${kpi('Vật tư nội bộ', tr(inter), 'phân bổ căn / bộ phận / chung')}${kpi('Xuất kho thành CCDC', tr(ccdc), 'không phải chi phí ngay')}${kpi('Phân bổ CCDC tháng', tr(toolsM), '')}${kpi('Nợ nhà cung cấp', tr(owe), '')}</div>` : ''}
  ${sec('Nhập – xuất – tồn ' + fmtM(m), 'Tồn đầu + nhập − xuất = tồn cuối; giá trị theo bình quân gia quyền.', table([{ h: 'Vật tư' }, { h: 'Tồn đầu', n: 1 }, ...(cost ? [{ h: 'GT đầu', n: 1 }] : []), { h: 'Nhập', n: 1 }, ...(cost ? [{ h: 'GT nhập', n: 1 }] : []), { h: 'Xuất', n: 1 }, ...(cost ? [{ h: 'GT xuất', n: 1 }] : []), { h: 'Tồn cuối', n: 1 }, ...(cost ? [{ h: 'GT cuối', n: 1 }] : [])],
    rows.map(([i, o, x, c]) => [esc(i.name) + ' <span class="mute">(' + esc(i.unit) + ')</span>', o.qty, ...(cost ? [money(o.value)] : []), x.qi, ...(cost ? [money(x.vi)] : []), x.qo, ...(cost ? [money(x.vo)] : []), `<b>${c.qty}</b>`, ...(cost ? [money(c.value)] : [])]),
    { foot: cost ? ['Tổng', '', money(rows.reduce((t, r) => t + r[1].value, 0)), '', money(rows.reduce((t, r) => t + r[2].vi, 0)), '', money(rows.reduce((t, r) => t + r[2].vo, 0)), '', money(rows.reduce((t, r) => t + r[3].value, 0))] : null }))}
  ${cost ? sec('Đối chiếu giá vốn xuất kho tháng', '', table([{ h: 'Phần' }, { h: 'Số tiền', n: 1 }], [['Cấp khách lưu trú, cung ứng chủ nhà (vào chi phí căn)', money(guest)], ['Xuất nội bộ (phân bổ căn / bộ phận / chung công ty)', money(inter)], ['Xuất thành công cụ dụng cụ (phân bổ dần)', money(ccdc)], ['Tổng giá vốn xuất kho', '<b>' + money(guest + inter + ccdc) + '</b>'], ['Tổng giá trị xuất theo bảng nhập – xuất – tồn', money(rows.reduce((t, r) => t + r[2].vo, 0))]], { stack: false })) : ''}`;
}

V['giat-la'] = () => {
  const m = st.month, rs = db.laundry.filter(r => ym(r.date) === m).sort((a, b) => b.date.localeCompare(a.date));
  const cost = rs.reduce((s, r) => s + N.laundryValue(db, r, false), 0), own = rs.filter(r => U(r.unit).mode === 'Nhận vận hành').reduce((s, r) => s + N.laundryValue(db, r, true), 0);
  const p = payables().find(x => x.party === team('GL').name);
  return `<div class="kpis">${kpi('Phiếu giặt ' + fmtM(m), rs.length, '', true)}${seeCost() ? kpi('Chi phí giặt', tr(cost), '') : ''}${kpi('Thu chủ nhà', tr(own), '')}${seeCost() ? kpi('Công nợ đơn vị giặt', tr(p.left), 'phát sinh ' + tr(p.due) + ' · đã trả ' + tr(p.paid)) : ''}</div>
  <div class="bar" style="margin-top:14px"><span class="sp"></span>${seeCost() ? '<button class="btn ghost" data-act="team-pay" data-id="GL">Thanh toán đơn vị giặt</button>' : ''}<button class="btn" data-act="laundry-new">+ Phiếu giặt</button></div>
  ${table([{ h: 'Phiếu' }, { h: 'Gửi / nhận' }, { h: 'Căn' }, { h: 'Số chiếc', n: 1 }, ...(seeCost() ? [{ h: 'Phải trả', n: 1 }] : []), { h: 'Thu chủ nhà', n: 1 }, { h: 'Thiếu/hỏng', n: 1 }], rs.slice(0, 60).map(r => [esc(r.id), fmtD(r.date) + ' → ' + fmtD(r.back), esc(r.unit), r.lines.reduce((s, l) => s + l[1], 0), ...(seeCost() ? [money(N.laundryValue(db, r, false))] : []), U(r.unit).mode === 'Nhận vận hành' ? money(N.laundryValue(db, r, true)) : '<span class="mute">—</span>', r.missing || 0]))}
  ${sec('Bảng giá giặt', '', table([{ h: 'Đồ giặt' }, ...(seeCost() ? [{ h: 'Giá thuê', n: 1 }] : []), { h: 'Giá chủ nhà', n: 1 }], db.laundryPrices.map(x => [esc(x.name), ...(seeCost() ? [money(x.cost)] : []), money(x.owner)])))}`;
};
function laundryForm() {
  modal('Phiếu giặt', `<div class="fg">${field('unit', 'Căn', 'select', '', { options: db.units.map(u => opt(u.id, u.id)).join('') })}${field('date', 'Ngày gửi', 'date', T)}${field('back', 'Ngày nhận', 'date', addDays(T, 1))}${field('missing', 'Thiếu / hỏng (chiếc)', 'number', 0, { min: 0 })}${db.laundryPrices.map(x => field('q_' + x.id, x.name, 'number', 0, { min: 0 })).join('')}</div>`, f => {
    const ls = db.laundryPrices.map(x => [x.id, num(f['q_' + x.id])]).filter(l => l[1] > 0); if (!ls.length) return 'Nhập số lượng đồ giặt.';
    const r = { id: 'GL-' + Date.now().toString().slice(-6), date: f.date, back: f.back, unit: f.unit, team: 'GL', lines: ls, missing: num(f.missing) }; db.laundry.push(r); log('Phiếu giặt', r.id + ' · ' + f.unit); commit('Đã tạo phiếu giặt');
  });
}

V['dien-nuoc'] = () => {
  const m = st.month, rs = db.utilities.filter(r => r.m === m);
  return `<div class="bar"><p class="sp mute" style="margin:0">Chi phí tháng ${fmtM(m)} trả vào tháng sau vẫn thuộc tháng ${fmtM(m)}; dòng tiền thuộc tháng thanh toán. Tạm tính rồi điều chỉnh khi có hóa đơn, không ghi trùng.</p><button class="btn" data-act="util-new">+ Nhập chỉ số</button></div>
  ${table([{ h: 'Căn' }, { h: 'Điện (kWh)', n: 1 }, { h: 'Nước (m³)', n: 1 }, { h: 'Internet/phí khác', n: 1 }, { h: 'Thành tiền', n: 1 }, { h: 'Hạn trả' }, { h: 'Bên chịu' }, { h: 'Trạng thái' }],
    rs.map(r => [esc(r.unit), `${r.eStart} → ${r.eEnd} = <b>${r.eEnd - r.eStart}</b> × ${money(r.ePrice)}`, `${r.wStart} → ${r.wEnd} = <b>${r.wEnd - r.wStart}</b> × ${money(r.wPrice)}`, money(r.net), `<b>${money(N.utilAmount(r))}</b>`, fmtD(r.due), U(r.unit).mode === 'Nhận vận hành' ? 'Chủ nhà (chi hộ)' : 'Công ty', r.paid ? '<span class="b ok">Đã trả</span>' : `<button class="btn sm" data-act="util-pay" data-id="${r.id}">Ghi đã trả</button>`]),
    { empty: 'Chưa nhập chỉ số điện nước cho kỳ này.', foot: ['Tổng', '', '', '', money(rs.reduce((s, r) => s + N.utilAmount(r), 0)), '', '', ''] })}`;
};
function utilForm() {
  modal('Nhập chỉ số điện nước — ' + fmtM(st.month), `<div class="fg">${field('unit', 'Căn', 'select', '', { options: db.units.map(u => opt(u.id, u.id)).join('') })}${field('eStart', 'Điện đầu kỳ', 'number', 12500)}${field('eEnd', 'Điện cuối kỳ', 'number', 12750)}${field('ePrice', 'Đơn giá điện', 'number', 3000)}${field('wStart', 'Nước đầu kỳ', 'number', 350)}${field('wEnd', 'Nước cuối kỳ', 'number', 365)}${field('wPrice', 'Đơn giá nước', 'number', 15000)}${field('net', 'Internet / phí khác', 'number', 0)}${field('due', 'Hạn trả', 'date', N.addMonths(st.month + '-05', 1))}</div>`, f => {
    if (num(f.eEnd) < num(f.eStart) || num(f.wEnd) < num(f.wStart)) return 'Chỉ số cuối kỳ phải lớn hơn đầu kỳ.';
    const id = 'DN-' + f.unit + '-' + st.month; if (db.utilities.some(r => r.id === id)) return 'Căn này đã có chỉ số kỳ ' + fmtM(st.month) + ' (tránh ghi trùng).';
    db.utilities = db.utilities.filter(r => !(r.estimate && r.unit === f.unit && r.m === st.month)); // thay số tạm tính bằng số chính thức
    db.utilities.push({ id, unit: f.unit, m: st.month, eStart: num(f.eStart), eEnd: num(f.eEnd), ePrice: num(f.ePrice), wStart: num(f.wStart), wEnd: num(f.wEnd), wPrice: num(f.wPrice), net: num(f.net), due: f.due, paid: false }); log('Nhập điện nước', id); commit('Đã lưu chỉ số');
  });
}

function ownerLines(unitId, m) {
  const u = U(unitId), out = [];
  for (const j of db.jobs.filter(j => j.unit === unitId && ym(j.date) === m && N.DONE.includes(j.status))) out.push([j.date, j.type === 'Dọn phòng' ? 'Dọn phòng' : j.type, 1, N.ownerFee(db, j)]);
  for (const r of db.issues.filter(r => r.unit === unitId && ym(r.date) === m && N.GUEST_KINDS.includes(r.kind) && !r.noCharge)) for (const [it, q] of r.lines) { const x = db.items.find(i => i.id === it) || { name: it, ownerPrice: 0 }; out.push([r.date, x.name, q, q * x.ownerPrice]); }
  for (const r of db.laundry.filter(r => r.unit === unitId && ym(r.date) === m)) out.push([r.date, 'Giặt là (' + r.lines.reduce((s, l) => s + l[1], 0) + ' chiếc)', 1, N.laundryValue(db, r, true)]);
  for (const r of db.utilities.filter(r => r.unit === unitId && r.m === m)) out.push([N.monthEnd(m), 'Điện nước, internet (chi hộ)', 1, N.utilAmount(r)]);
  for (const { b, l } of N.surFor(db, m, it => it && it.kind === 'room' && it.unit === unitId)) if (l.bearer === 'Chủ nhà' && N.surCostOf(l)) out.push([l.date, 'Chi phí phụ thu ' + l.name + ' (' + b.id + ')', 1, N.surCostOf(l)]);
  return out.sort((a, b) => a[0].localeCompare(b[0]));
}
V['chu-nha'] = () => {
  const oid = st.role === 'cn' ? st.who : (st.filter.cnOwner || db.owners[0].id);
  const units = db.units.filter(u => u.owner === oid && u.mode === 'Nhận vận hành');
  const uid = units.find(u => u.id === st.filter.cnUnit)?.id || units[0]?.id;
  if (!uid) return '<div class="empty">Chủ nhà này chưa có căn nhận vận hành.</div>';
  const m = st.month, r = pl(uid, m), nights = N.roomNights(db, { unit: uid, m });
  const ids = [...new Set(nights.map(n => n.b.id))];
  const collected = ids.reduce((s, id) => { const b = db.bookings.find(x => x.id === id); const tot = N.bkTotal(b) || 1; const inM = nights.filter(n => n.b.id === id).reduce((t, n) => t + n.p, 0); return s + inM * Math.min(1, N.bkPaid(b) / tot); }, 0);
  const paidOwner = db.ledger.filter(l => l.ref === 'owner:' + uid + ':' + m).reduce((s, l) => s + l.amount, 0);
  const lines = ownerLines(uid, m), dim = N.daysInMonth(m);
  const days = Array.from({ length: dim }, (_, i) => m + '-' + String(i + 1).padStart(2, '0'));
  return `<div class="bar">${st.role === 'cn' ? `<p class="sp" style="margin:0"><b>${esc(owner(oid).name)}</b> — chỉ xem căn của mình. Không hiển thị giá nhập, giá thuê ngoài, lương hay lợi nhuận nội bộ.</p>` : `<label class="f"><span>Chủ nhà</span><select id="cnOwner">${db.owners.map(o => opt(o.id, o.name, oid)).join('')}</select></label><p class="sp mute" style="margin:0;font-size:13px">Đây là màn hình chủ nhà nhìn thấy (chọn vai trò "Chủ nhà" để xem đúng góc nhìn).</p>`}
    <label class="f"><span>Căn</span><select id="cnUnit">${units.map(u => opt(u.id, u.id + ' · ' + u.type, uid)).join('')}</select></label></div>
  <div class="kpis">${kpi('Doanh thu lưu trú ' + fmtM(m), vnd(r.revenue), r.oc ? 'Phí quản lý ' + Math.round(r.oc.rate * 100) + '% ' + r.oc.basis.toLowerCase() : '', true)}${kpi('Khách đã trả', vnd(collected), 'khách còn nợ ' + vnd(r.revenue - collected))}${kpi('Chi phí vận hành chủ nhà chịu', vnd(r.ownerCosts), '')}${kpi('Phí quản lý', vnd(r.fee), '')}${kpi('Chủ nhà được hưởng', vnd(r.ownerShare), '', true)}${kpi('Đã trả chủ nhà', vnd(paidOwner), 'quyền lợi còn lại ' + vnd(r.ownerShare - paidOwner))}${kpi('Công suất', r.occ + '/' + dim + ' đêm', Math.round(r.occ / dim * 100) + '%')}</div>
  ${sec('Lịch bán ' + uid, 'Mỗi ô là giá bán thực tế của đêm đó. Ngày thu tiền và ngày thực hiện dịch vụ được tách riêng.', `<div class="scroll"><table class="cal"><tr>${days.map(d => `<th class="${d === T ? 'today' : ''}">${+d.slice(8)}</th>`).join('')}</tr><tr>${days.map(d => { const n = nights.find(x => x.d === d); return `<td><button type="button" class="${n ? cellState(n.b) : ''}" ${n && st.role !== 'cn' ? `data-act="bk-open" data-id="${n.b.id}"` : 'disabled'} title="${fmtD(d)} ${n ? vnd(n.p) : 'trống'}">${n ? Math.round(n.p / 1e5) / 10 : ''}</button></td>`; }).join('')}</tr></table></div>`)}
  ${sec('Dịch vụ và vật tư đã tính cho căn', 'Theo bảng giá chủ nhà trong hợp đồng.', table([{ h: 'Ngày' }, { h: 'Dịch vụ / vật tư' }, { h: 'SL', n: 1 }, { h: 'Phí', n: 1 }], lines.map(l => [fmtD(l[0]), esc(l[1]), l[2], money(l[3])]), { foot: ['Tổng', '', '', money(lines.reduce((s, l) => s + l[3], 0))] }))}
  ${(() => { const rows = N.unitAssetState(db, uid), cl = (db.claims || []).filter(c => c.unit === uid), mv = (db.assetMoves || []).filter(x => x.unit === uid && ['Cấp thêm', 'Mua bổ sung', 'Thay thế', 'Sửa xong', 'Mất', 'Hỏng', 'Thanh lý'].includes(x.type)).slice().reverse().slice(0, 30);
    return sec('Tài sản căn ' + uid, 'Phân biệt tài sản của chủ nhà và của công ty. Kỳ ' + fmtM(m) + ': tiền cọc khách hủy thuộc chủ nhà ' + vnd(r.cancelOwner || 0) + ' · đền bù thuộc chủ nhà ' + vnd(r.claimOwner || 0) + ' · sửa chữa, mua thay chủ nhà chịu ' + vnd(r.repairOwner || 0) + '.', table([{ h: 'Tài sản' }, { h: 'Chủ sở hữu' }, { h: 'Bàn giao', n: 1 }, { h: 'Đang dùng', n: 1 }, { h: 'Hỏng', n: 1 }, { h: 'Mất', n: 1 }, { h: 'Cấp thêm', n: 1 }], rows.map(x => [esc(x.a.name), esc(x.owner || ''), x.initial, x.inUse, x.damaged, x.lost, x.added]), { empty: 'Chưa có danh sách tài sản.' }))
      + (mv.length ? sec('Tài sản cấp thêm, mất, hỏng', '', table([{ h: 'Ngày' }, { h: 'Loại' }, { h: 'Tài sản' }, { h: 'SL', n: 1 }, { h: 'Chi phí', n: 1 }, { h: 'Bên chịu' }], mv.map(x => [fmtD(x.date), esc(x.type), esc(N.assetById(db, x.asset).name), x.qty, x.cost ? money(x.cost) : '', esc(x.bearer || '')]))) : '')
      + (cl.length ? sec('Phiếu bồi thường của khách', '', table([{ h: 'Phiếu' }, { h: 'Ngày' }, { h: 'Khách phải đền', n: 1 }, { h: 'Thuộc chủ nhà', n: 1 }, { h: 'Đã thu (khấu trừ + thu thêm)', n: 1 }, { h: 'Trạng thái' }], cl.map(c => [esc(c.id), fmtD(c.date), money(N.claimTotal(c)), money((c.lines || []).filter(l => l.to === 'Chủ nhà').reduce((t, l) => t + l.amount, 0)), money(N.claimDeducted(db, c) + N.claimCollected(db, c)), `<span class="b ${DB_ST[c.status]}">${esc(c.status)}</span>` + thumbs(c.photos)]))) : ''); })()}
  ${sec('Lịch sử đối soát', '', table([{ h: 'Kỳ' }, { h: 'Căn' }, { h: 'Được hưởng', n: 1 }, { h: 'Trạng thái' }], db.statements.filter(s => s.owner === oid).map(s => [fmtM(s.m), esc(s.unit), money(s.share), badge(s.status)]), { empty: 'Chưa có kỳ đối soát.' }))}`;
};

const SFLOW = ['Đã lập', 'Kế toán đã kiểm tra', 'Đã gửi chủ nhà', 'Chủ nhà xác nhận', 'Đã duyệt', 'Đã chuyển tiền', 'Đã khóa'];
V['doi-soat'] = () => {
  const m = st.month;
  const rows = db.ownerContracts.map(oc => { const r = pl(oc.unit, m), s = db.statements.find(x => x.unit === oc.unit && x.m === m), paid = db.ledger.filter(l => l.ref === 'owner:' + oc.unit + ':' + m).reduce((t, l) => t + l.amount, 0);
    const share = s ? s.share : Math.round(r.ownerShare);
    return Object.assign([esc(oc.unit), esc(owner(oc.owner).name), money(r.revenue), money(r.fee), money(r.ownerCosts), `<b>${money(share)}</b>`, money(paid), money(share - paid), s ? badge(s.status) : '<span class="b mute">Chưa lập</span>'], { _click: 'ds-open', _id: oc.unit }); });
  return `${st.role === 'gd' ? '<div class="bar"><span class="sp"></span><button class="btn ghost" data-act="oc-terms">Điều khoản tiền cọc, đền bù trong hợp đồng vận hành</button></div>' : ''}<p class="mute" style="margin:0 0 12px">Quy trình: ${SFLOW.join(' → ')}. Bảng đối soát lập tự động từ dữ liệu thực tế; phí đã thanh toán riêng không khấu trừ lại. Kỳ đã khóa không sửa được, số dư chuyển kỳ sau.</p>
  ${table([{ h: 'Căn' }, { h: 'Chủ nhà' }, { h: 'Doanh thu lưu trú', n: 1 }, { h: 'Phí quản lý', n: 1 }, { h: 'Chi phí chủ nhà chịu', n: 1 }, { h: 'Được hưởng', n: 1 }, { h: 'Đã trả', n: 1 }, { h: 'Còn lại', n: 1 }, { h: 'Trạng thái' }], rows)}`;
};
function statementOpen(unitId) {
  const m = st.month, r = pl(unitId, m), oc = r.oc; let s = db.statements.find(x => x.unit === unitId && x.m === m);
  const paid = db.ledger.filter(l => l.ref === 'owner:' + unitId + ':' + m).reduce((t, l) => t + l.amount, 0);
  const sum = k => ownerLines(unitId, m).filter(l => k(l[1])).reduce((t, l) => t + l[3], 0);
  const L = [['Doanh thu lưu trú', r.revenue], ['Phí quản lý ' + Math.round(oc.rate * 100) + '% ' + oc.basis.toLowerCase(), -r.fee], ['Dọn phòng', -sum(x => x === 'Dọn phòng')], ['Check-in/out', -sum(x => x.startsWith('Check'))], ['Giặt là', -sum(x => x.startsWith('Giặt'))], ['Vật tư', -sum(x => db.items.some(i => i.name === x))], ['Điện nước (chi hộ)', -sum(x => x.startsWith('Điện'))], ['Tiền cọc khách hủy bị mất (phần chủ nhà ' + N.cancelOwnerPct(oc) + '%)', r.cancelOwner], ['Tiền đền bù tài sản thuộc chủ nhà', r.claimOwner], ['Sửa chữa, mua thay tài sản chủ nhà chịu', -r.repairOwner], ['Phụ thu thuộc chủ nhà (theo booking)', (r.SU || {}).owner || 0], ['Chi phí phụ thu chủ nhà chịu', -((r.SU || {}).costOwner || 0)]].filter(([a, v], k) => k < 7 || v);
  const share = s ? s.share : Math.round(r.ownerShare), i = s ? SFLOW.indexOf(s.status) : -1;
  modal('Đối soát ' + unitId + ' — ' + fmtM(m), `<div class="steps">${SFLOW.map((x, k) => `<span class="${k <= i ? 'on' : ''}">${x}</span>`).join('')}</div>
    ${table([{ h: 'Hạng mục' }, { h: 'Số tiền', n: 1 }], L.map(([a, b]) => [esc(a), money(b)]), { foot: ['Chủ nhà được hưởng', money(share)], stack: false })}
    <div class="kv" style="margin-top:10px"><span>Đã thanh toán chủ nhà trong kỳ</span><b>${vnd(paid)}</b><span class="t">Quyền lợi còn lại</span><b class="t">${vnd(share - paid)}</b></div>
    ${s?.status === 'Đã khóa' ? '<p class="mute">Kỳ đã khóa. Điều chỉnh (nếu có) ghi vào kỳ sau và lưu nhật ký.</p>' : ''}`,
    s?.status === 'Đã khóa' || !seeCost() ? null : () => {
      if (!s) { s = { id: 'DS-' + unitId + '-' + m, unit: unitId, owner: oc.owner, m, status: 'Đã lập', share: Math.round(r.ownerShare) }; db.statements.push(s); log('Lập đối soát', s.id + ' · ' + vnd(s.share)); }
      else { const nx = SFLOW[SFLOW.indexOf(s.status) + 1]; if (nx === 'Đã chuyển tiền' && s.share - paid > 0) db.ledger.push({ id: nextId('PC-', db.ledger), date: T, type: 'chi', amount: s.share - paid, party: owner(oc.owner).name, cat: 'Trả chủ nhà', note: 'Quyết toán ' + fmtM(m) + ' ' + unitId, ref: 'owner:' + unitId + ':' + m, method: 'Chuyển khoản' }); s.status = nx; log('Đối soát', s.id + ' → ' + nx); }
      commit('Đối soát ' + unitId + ': ' + s.status);
    }, s ? 'Chuyển bước: ' + (SFLOW[i + 1] || '') : 'Lập bảng đối soát');
}

V['khach-ctv'] = () => `<div class="bar"><p class="sp mute" style="margin:0">Nhóm khách lẻ, CTV, đại lý, đối tác chiến lược: mã riêng, nhóm giá, doanh số, công nợ. Giấy tờ cá nhân (CCCD/MST) giới hạn quyền xem.</p>${st.role !== 'kt' ? '<button class="btn" data-act="cust-new">+ Khách / CTV</button>' : ''}</div>
  ${table([{ h: 'Mã' }, { h: 'Tên' }, { h: 'Nhóm giá' }, { h: 'Liên hệ' }, { h: 'Booking', n: 1 }, { h: 'Doanh số', n: 1 }, { h: 'Công nợ', n: 1 }, { h: 'Hạn mức', n: 1 }],
    db.customers.map(c => { const bs = db.bookings.filter(b => b.customer === c.id && N.isActive(b)); const sales = bs.reduce((s, b) => s + N.bkTotal(b), 0), debt = bs.reduce((s, b) => s + N.bkTotal(b) - N.bkPaid(b), 0);
      return [esc(c.id), esc(c.name), esc(GROUP[c.group]) + (c.commission ? ' · hoa hồng ' + c.commission * 100 + '%' : ''), esc(c.phone || '—'), bs.length, money(sales), `<span class="${debt > (c.limit || Infinity) ? 'neg' : ''}">${money(debt)}</span>`, c.limit ? money(c.limit) : '—']; }))}`;
function custForm() {
  modal('Thêm khách hàng / CTV', `<div class="fg">${field('name', 'Tên', 'text', '', { req: 1 })}${field('group', 'Nhóm giá', 'select', '', { options: Object.entries(GROUP).map(([k, v]) => opt(k, v)).join('') })}${field('phone', 'Điện thoại', 'tel', '')}${field('limit', 'Hạn mức công nợ', 'number', 0, { step: 1e6 })}</div>`, f => {
    if (!f.name.trim()) return 'Nhập tên.'; const pre = f.group === 'le' ? 'KH' : f.group === 'ctv' ? 'CTV' : 'DT';
    const c = { id: nextId(pre, db.customers.filter(x => x.id.startsWith(pre)), pre === 'KH' ? 3 : 2), name: f.name.trim(), group: f.group, phone: f.phone, limit: num(f.limit) }; db.customers.push(c); log('Thêm khách', c.id); commit('Đã thêm ' + c.id);
  });
}
V['cong-ctv'] = () => {
  const ctvs = db.customers.filter(c => c.group !== 'le');
  const cid = st.role === 'ctv' ? st.who : (st.filter.ctv || ctvs[0].id);
  const bs = db.bookings.filter(b => b.customer === cid).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const act = bs.filter(N.isActive), debt = act.reduce((s, b) => s + N.bkTotal(b) - N.bkPaid(b), 0);
  const c = cust(cid), tk = N.ticketStock(db);
  return `<div class="bar">${st.role === 'ctv' ? `<p class="sp" style="margin:0"><b>${esc(c.name)}</b> — bảng giá ${esc(GROUP[c.group])}. Không hiển thị giá vốn, chi phí, lợi nhuận hay dữ liệu đối tác khác.</p>` : `<label class="f"><span>Xem như CTV</span><select id="ctvSel">${ctvs.map(x => opt(x.id, x.name, cid)).join('')}</select></label><span class="sp"></span>`}<button class="btn coral" data-act="bk-new">Gửi yêu cầu giữ phòng</button></div>
  <div class="kpis">${kpi('Booking của tôi', act.length, '', true)}${kpi('Doanh số', tr(act.reduce((s, b) => s + N.bkTotal(b), 0)), '')}${kpi('Công nợ', vnd(debt), c.limit ? 'hạn mức ' + vnd(c.limit) : '')}${kpi('Voucher còn bán', tk.reduce((s, l) => s + Math.max(0, l.avail), 0) + ' vé', '')}${kpi('Hotline giữ phòng', '09xx xxx 000', 'cập nhật số thật')}</div>
  ${sec('Quỹ phòng ' + fmtM(st.month), 'Ô trống hiển thị giá CTV (triệu/đêm). Bấm ô trống để gửi yêu cầu giữ phòng; admin xác nhận theo chính sách.', calendar(true))}
  ${sec('Bảng giá ' + GROUP[c.group], '', table([{ h: 'Loại căn' }, { h: 'Thấp điểm thường', n: 1 }, { h: 'Thấp điểm T6, T7', n: 1 }, { h: 'Cao điểm thường', n: 1 }, { h: 'Cao điểm T6, T7', n: 1 }], Object.entries(N.TYPE_MULT).map(([k, mu]) => { const g = db.priceGroups.find(x => x.id === c.group); const r = v => money(Math.round(v * mu / 1e4) * 1e4); return [k, r(g.low[0]), r(g.low[1]), r(g.high[0]), r(g.high[1])]; }).concat(db.ticketProducts.map(p => [esc(p.name), money(p.prices[c.group]), '', '', '']))))}
  ${sec('Booking của tôi', '', table([{ h: 'Mã' }, { h: 'Khách' }, { h: 'Sản phẩm' }, { h: 'Tổng', n: 1 }, { h: 'Còn nợ', n: 1 }, { h: 'Trạng thái' }], bs.slice(0, 40).map(b => Object.assign([esc(b.id), esc(b.guest), b.items.map(i => i.kind === 'room' ? esc(i.unit) + ' ' + fmtD(i.from) : 'Vé × ' + i.qty).join(', '), money(N.bkTotal(b)), money(N.bkTotal(b) - N.bkPaid(b)), badge(b.status)], { _click: 'bk-open', _id: b.id }))))}`;
};

V['thu-chi'] = () => {
  const m = st.month, f = st.filter.tc || '';
  const all = db.ledger.concat(receipts()).filter(l => ym(l.date) === m && (!f || (f === 'trf' ? l.cat === TRF : l.type === f && extLedger(l)))).sort((a, b) => b.date.localeCompare(a.date));
  const thu = all.filter(l => l.type === 'thu' && extLedger(l)).reduce((s, l) => s + l.amount, 0), chi = all.filter(l => l.type === 'chi' && extLedger(l)).reduce((s, l) => s + l.amount, 0), bal = balances();
  return `<div class="bar"><label class="f"><span>Loại phiếu</span><select id="tcType">${opt('', 'Tất cả', f)}${opt('thu', 'Phiếu thu', f)}${opt('chi', 'Phiếu chi', f)}${opt('trf', 'Chuyển nội bộ', f)}</select></label><span class="sp"></span>${PAYR() ? '<button class="btn ghost" data-act="acc-edit">Quỹ, tài khoản</button><button class="btn ghost" data-act="trf-new">Chuyển tiền nội bộ</button>' : ''}<button class="btn" data-act="ledger-new">+ Phiếu thu / chi</button></div>
  <div class="kpis">${kpi('Tổng thu ' + fmtM(m), tr(thu), '', true)}${kpi('Tổng chi', tr(chi), '')}${kpi('Chênh lệch dòng tiền', `<span class="${thu - chi < 0 ? 'neg' : ''}">${tr(thu - chi)}</span>`, 'dòng tiền ≠ lợi nhuận')}${Object.entries(bal).filter(([k, v]) => v || accList().includes(k)).map(([k, v]) => kpi('Số dư ' + k, tr(v), accKind(k) === DEP_ACC ? 'không phải tiền khả dụng' : accKind(k))).join('')}</div>
  ${sec('Sổ thu chi', 'Phiếu thu, chi tiền khách (tiền phòng, cọc tài sản, hoàn cọc, đền bù) sinh tự động từ chứng từ booking; chuyển cọc giữa booking không tạo phiếu. Không sửa phiếu đã ghi; điều chỉnh bằng phiếu mới.', table([{ h: 'Số phiếu' }, { h: 'Ngày' }, { h: 'Loại' }, { h: 'Đối tượng' }, { h: 'Hạng mục' }, { h: 'Nội dung' }, { h: 'Tài khoản / quỹ' }, { h: 'Số tiền', n: 1 }],
    all.slice(0, 200).map(l => [esc(l.id), fmtD(l.date), l.cat === TRF ? '<span class="b mute">Chuyển ' + (l.type === 'thu' ? 'đến' : 'đi') + '</span>' : l.type === 'thu' ? '<span class="b ok">Thu</span>' : '<span class="b bad">Chi</span>', esc(l.party), esc(l.cat), esc(l.note), esc(accOf(l)) + (l.doc ? '<br><span class="mute" style="font-size:11px">' + esc(l.doc) + '</span>' : ''), `<span class="${l.type === 'chi' ? 'neg' : 'pos'}">${l.type === 'chi' ? '−' : '+'}${money(l.amount)}</span>`]), { empty: 'Không có phiếu trong kỳ.' }))}`;
};
function ledgerForm() {
  modal('Phiếu thu / chi', `<div class="fg">${field('type', 'Loại', 'select', '', { options: opt('chi', 'Phiếu chi') + opt('thu', 'Phiếu thu') })}${field('date', 'Ngày', 'date', T)}${field('amount', 'Số tiền', 'number', '', { min: 0, step: 1000, req: 1 })}${field('party', 'Đối tượng', 'text', '', { req: 1 })}${field('cat', 'Hạng mục', 'select', '', { options: ['Tiền thuê', 'Lương', 'Tạm ứng lương', 'Bảo hiểm', 'Thuê ngoài', 'Giặt là', 'Vật tư', 'Điện nước', 'Bảo trì', 'Vé du thuyền', 'Trả chủ nhà', 'Phí tòa nhà', 'Internet', 'Marketing', 'Chi phí chung', 'Chi phí khác', 'Lãi vay', 'Phí ngân hàng', 'Thu khác'].map(x => opt(x, x)).join('') })}${accFields()}${field('period', 'Kỳ phát sinh chi phí (trống = tháng của ngày chi)', 'month', '')}${field('refOld', 'Mã tham chiếu cũ / mã giao dịch ngân hàng', 'text', '')}${field('ref', 'Liên kết (mã căn để tính thẳng chi phí vào căn, hợp đồng, lô vé…)', 'text', '')}${field('note', 'Nội dung', 'textarea', '')}</div>`, f => {
    if (num(f.amount) <= 0) return 'Số tiền phải lớn hơn 0.'; if (!f.party.trim()) return 'Nhập đối tượng.';
    if (lockedDate(f.date) || lockedDate((f.period || '') + '-01')) return 'Kỳ đã khóa: lập chứng từ điều chỉnh ở kỳ mở hoặc đề nghị mở kỳ.';
    if (f.refOld.trim() && db.ledger.some(x => x.refOld === f.refOld.trim())) return 'Mã tham chiếu ' + f.refOld.trim() + ' đã được nhập (tránh ghi trùng).';
    const l = { id: nextId(f.type === 'thu' ? 'PT-' : 'PC-', db.ledger.filter(x => x.id.startsWith(f.type === 'thu' ? 'PT-' : 'PC-'))), date: f.date, type: f.type, amount: num(f.amount), party: f.party.trim(), cat: f.cat, note: f.note, ref: f.ref, method: accMethod(f.account), account: f.account, doc: f.doc.trim(), period: f.period || undefined, refOld: f.refOld.trim() || undefined, enteredAt: new Date().toISOString(), enteredBy: who() };
    db.ledger.push(l); log('Ghi phiếu ' + f.type, l.id + ' · ' + vnd(l.amount)); commit('Đã ghi ' + l.id);
  });
}

V['cong-no'] = () => {
  const rec = receivables().sort((a, b) => a.first.localeCompare(b.first)), pay = payables().filter(p => p.left !== 0);
  const due = rec.filter(r => r.first <= T);
  return `<div class="kpis">${kpi('Phải thu khách (đã/đang sử dụng)', tr(due.reduce((s, r) => s + r.left, 0)), due.length + ' booking', true)}${kpi('Còn thu khi khách đến', tr(rec.filter(r => r.first > T).reduce((s, r) => s + r.left, 0)), 'booking tương lai đã cọc/giữ chỗ')}${kpi('Phải trả', tr(pay.reduce((s, p) => s + Math.max(0, p.left), 0)), 'đội ngoài, vé, tiền thuê, chủ nhà, lương')}</div>
  ${sec('Phải thu khách hàng', 'Tiền cọc là tiền nhận trước; doanh thu ghi nhận khi khách sử dụng.', table([{ h: 'Booking' }, { h: 'Khách / kênh' }, { h: 'Ngày sử dụng' }, { h: 'Tổng', n: 1 }, { h: 'Đã thu', n: 1 }, { h: 'Còn nợ', n: 1 }, { h: 'Tình trạng' }],
    rec.slice(0, 120).map(r => Object.assign([esc(r.b.id), esc(r.b.guest) + '<br><span class="mute" style="font-size:12px">' + esc(cust(r.b.customer).name) + '</span>', fmtD(r.first), money(N.bkTotal(r.b)), money(N.bkPaid(r.b)), `<b class="neg">${money(r.left)}</b>`, r.first < T ? '<span class="b bad">Quá hạn</span>' : r.first <= addDays(T, 3) ? '<span class="b warn">Sắp đến</span>' : '<span class="b mute">Chưa đến</span>'], { _click: 'bk-open', _id: r.b.id }))))}
  ${sec('Phải trả', '', table([{ h: 'Loại' }, { h: 'Đối tượng' }, { h: 'Phát sinh / cam kết', n: 1 }, { h: 'Đã trả', n: 1 }, { h: 'Còn phải trả', n: 1 }], pay.map(p => [esc(p.kind), esc(p.party), money(p.due), money(p.paid), `<b class="${p.left > 0 ? 'neg' : 'pos'}">${money(p.left)}</b>`])))}`;
};

function baoCaoClassic() {
  const m = st.month, co = db.units.filter(u => u.mode === 'Công ty thuê'), ow = db.units.filter(u => u.mode !== 'Công ty thuê');
  const P = co.map(u => pl(u.id, m)), O = ow.map(u => pl(u.id, m)), s = summary(m), t = s.tickets, a = alloc(m);
  const sum = (arr, k) => arr.reduce((x, r) => x + (r[k] || 0), 0);
  const jm = db.jobs.filter(j => ym(j.date) === m && N.DONE.includes(j.status));
  return `<div class="bar"><p class="sp mute" style="margin:0">Doanh thu, lợi nhuận, dòng tiền, công nợ và thu hồi vốn được tính độc lập. Tiền thuê tính cả ngày phòng trống.</p><button class="btn ghost" data-act="csv">Xuất CSV</button></div>
  ${sec('Căn công ty thuê — ' + fmtM(m), '', table([{ h: 'Căn' }, { h: 'Doanh thu', n: 1 }, { h: 'Tiền thuê', n: 1 }, { h: 'Lương phân bổ', n: 1 }, { h: 'Thuê ngoài', n: 1 }, { h: 'Giặt là', n: 1 }, { h: 'Điện nước', n: 1 }, { h: 'Vật tư, CCDC', n: 1 }, { h: 'Phí kênh bán', n: 1 }, { h: 'HH nhân viên', n: 1 }, { h: 'Hủy, sửa chữa, NCC', n: 1 }, { h: 'Tổng chi phí', n: 1 }, { h: 'Thu hủy, đền bù, phụ thu', n: 1 }, { h: 'Lợi nhuận', n: 1 }],
    P.map(r => [esc(r.u.id), money(r.revenue), money(r.rent), money(r.labor), money(r.outsource), money(r.lauCost), money(r.util), money(r.supCost + r.intCost + r.toolCo + r.toolOwner), money(r.commission), money(r.staffComm), money(r.cancelCost + r.repairCo), money(r.cost), money(r.otherCo), `<b class="${r.profit < 0 ? 'neg' : 'pos'}">${money(r.profit)}</b>`]),
    { foot: ['Tổng', ...['revenue', 'rent', 'labor', 'outsource', 'lauCost', 'util'].map(k => money(sum(P, k))), money(P.reduce((x, r) => x + r.supCost + r.intCost + r.toolCo + r.toolOwner, 0)), ...['commission', 'staffComm'].map(k => money(sum(P, k))), money(P.reduce((x, r) => x + r.cancelCost + r.repairCo, 0)), ...['cost', 'otherCo', 'profit'].map(k => money(sum(P, k)))] }))}
  ${sec('Căn nhận vận hành — phần đóng góp của công ty', 'Điện nước chi hộ không tính là doanh thu. Đóng góp trước chi phí quản lý, bán hàng chung và thuế.', table([{ h: 'Căn' }, { h: 'Doanh thu lưu trú (của chủ)', n: 1 }, { h: 'Phí quản lý', n: 1 }, { h: 'Thu dịch vụ', n: 1 }, { h: 'Giá vốn dịch vụ', n: 1 }, { h: 'Thu vật tư, giặt', n: 1 }, { h: 'Giá vốn vật tư, giặt, CCDC', n: 1 }, { h: 'HH nhân viên', n: 1 }, { h: 'Hủy, đền bù, phụ thu (Cty, ròng)', n: 1 }, { h: 'Đóng góp', n: 1 }],
    O.map(r => [esc(r.u.id), money(r.revenue), money(r.fee), money(r.ownerSvc), money(r.outsource + r.labor), money(r.supOwner + r.lauOwner), money(r.supCost + r.lauCost + r.intCost + r.toolCo), money(r.staffComm), money(r.otherCo - r.cancelCost - r.repairCo), `<b class="${r.contribution < 0 ? 'neg' : 'pos'}">${money(r.contribution)}</b>`]),
    { foot: ['Tổng', money(sum(O, 'revenue')), money(sum(O, 'fee')), money(sum(O, 'ownerSvc')), money(O.reduce((x, r) => x + r.outsource + r.labor, 0)), money(O.reduce((x, r) => x + r.supOwner + r.lauOwner, 0)), money(O.reduce((x, r) => x + r.supCost + r.lauCost + r.intCost + r.toolCo, 0)), money(sum(O, 'staffComm')), money(O.reduce((x, r) => x + r.otherCo - r.cancelCost - r.repairCo, 0)), money(sum(O, 'contribution'))] }))}
  ${sec('Theo bộ phận', '', table([{ h: 'Bộ phận' }, { h: 'Chỉ tiêu' }, { h: 'Giá trị', n: 1 }], [
    ['Phòng (công ty)', 'Doanh thu / lợi nhuận / công suất', tr(sum(P, 'revenue')) + ' / ' + tr(sum(P, 'profit')) + ' / ' + Math.round(sum(P, 'occ') / (P.length * N.daysInMonth(m) || 1) * 100) + '%'],
    ['Vé du thuyền', 'Đã dùng / doanh thu / lãi gộp sau hoa hồng, hủy', t.qty + ' vé / ' + tr(t.rev) + ' / ' + tr(t.rev - t.cost - t.comm + t.cancel)],
    ['Ủy thác', 'Số căn / phí quản lý / đóng góp', ow.length + ' / ' + tr(sum(O, 'fee')) + ' / ' + tr(sum(O, 'contribution'))],
    ['Dọn phòng, check-in/out', 'Lượt / lương phân bổ / chi thuê ngoài', jm.length + ' / ' + tr(a.reduce((x, y) => x + y.allocated, 0)) + ' / ' + tr(jm.reduce((x, j) => x + N.teamCost(db, j), 0))],
    ['Giặt là', 'Chi phí / thu chủ nhà', tr(sum(P, 'lauCost') + sum(O, 'lauCost')) + ' / ' + tr(sum(O, 'lauOwner'))],
    ['Kho', 'Giá vốn cấp phát khách / thu chủ nhà', tr(sum(P, 'supCost') + sum(O, 'supCost')) + ' / ' + tr(sum(O, 'supOwner'))],
    ['Vật tư nội bộ, CCDC', 'Vào căn / bộ phận + chung / phân bổ CCDC', tr(sum(P, 'intCost') + sum(O, 'intCost')) + ' / ' + tr(s.supOver) + ' / ' + tr(N.toolsCost(db, m))],
    ['Bộ máy', 'Lương nhàn rỗi + bộ phận khác + hoa hồng dịch vụ khác', tr(s.idle + s.overhead + s.otherComm)],
    ['Toàn công ty', 'Lợi nhuận quản trị', tr(s.profit)]]))}
  ${(() => { const P = N.payrollOf(db, m), L = db.staff.map(x => { const l = N.staffLine(db, x, m); return l ? { ...l, dept: l.dept || x.dept } : null; }).filter(Boolean);
    const v = (l, k) => l.legacy ? (k === 'actual' ? l.cost - (l.commAuto || 0) : k === 'commAuto' ? l.commAuto || 0 : 0) : k === 'commManual' ? (l.commManual != null ? l.commManual : (l.commission || 0) - (l.commAuto || 0)) : (l[k] || 0);
    const depts = [...new Set(L.map(l => l.dept))], g = (d, k) => L.filter(l => !d || l.dept === d).reduce((t, l) => t + v(l, k), 0);
    const tot = g(null, 'cost'), fixAlloc = a.reduce((x, y) => x + y.allocated, 0), roomC = N.commApproved(db, m, e => e.kind === 'room'), sumR = fixAlloc + s.idle + s.overhead + roomC + t.comm + s.otherComm;
    return sec('Chi phí lương và hoa hồng theo bộ phận ' + fmtM(m), (P ? 'Theo bảng lương ' + P.status.toLowerCase() + '.' : 'Bảng lương tháng này chưa lập: đang tạm tính theo hồ sơ lương.') + ' Ghi nhận theo kỳ lương; phiếu chi trả lương, nộp bảo hiểm chỉ là dòng tiền nên không cộng thêm.',
      table([{ h: 'Khoản' }, ...depts.map(d => ({ h: d, n: 1 })), { h: 'Tổng', n: 1 }], [['Lương thực tế', 'actual'], ['Phụ cấp', 'allow'], ['Hoa hồng bán phòng', 'commRoom'], ['Hoa hồng bán vé', 'commTicket'], ['Hoa hồng dịch vụ khác', 'commOther'], ['Hoa hồng nhập tay', 'commManual'], ['Thưởng KPI', 'kpi'], ['Thưởng khác', 'bonus'], ['Làm thêm giờ', 'ot'], ['BH công ty đóng', 'cIns'], ['Chi phí nhân sự khác', 'otherCost']].map(([h, k]) => [h, ...depts.map(d => money(g(d, k))), money(g(null, k))]),
        { foot: ['Tổng chi phí nhân sự', ...depts.map(d => money(g(d, 'cost'))), money(tot)] })) +
      sec('Đối chiếu phân bổ chi phí nhân sự', 'Lương cố định, phụ cấp, BH công ty của dọn phòng, check-in/out phân bổ theo khối lượng việc vào căn; bộ phận khác là chi phí quản lý chung; hoa hồng gắn booking tính thẳng vào căn / vé, không chia bình quân.',
        table([{ h: 'Phần' }, { h: 'Số tiền', n: 1 }], [['Lương cố định phân bổ vào căn (theo lượt việc)', money(fixAlloc)], ['Nhàn rỗi / việc chung dọn phòng, check-in/out', money(s.idle)], ['Chi phí quản lý chung (bộ phận khác, gồm hoa hồng nhập tay)', money(s.overhead)], ['Hoa hồng bán phòng, tính thẳng vào căn', money(roomC)], ['Hoa hồng bán vé, tính vào mảng vé', money(t.comm)], ['Hoa hồng dịch vụ khác', money(s.otherComm)], ['Tổng sau phân bổ', '<b>' + money(sumR) + '</b>'], ['Tổng chi phí nhân sự theo bảng lương', money(tot)], ['Chênh lệch', `<b class="${Math.abs(sumR - tot) > 1 ? 'neg' : 'pos'}">${money(sumR - tot)}</b>`]], { stack: false })); })()}`;
};

V['phan-quyen'] = () => `${table([{ h: 'Vai trò' }, { h: 'Quyền chính' }], [['Giám đốc', 'Toàn bộ'], ['Quản lý kinh doanh', 'Sale, booking, giá'], ['Quản lý nguồn phòng', 'Hợp đồng, quỹ, nguồn căn'], ['Quản lý nguồn vé', 'Hợp đồng, tồn vé'], ['Quản lý vận hành', 'Giao việc, dịch vụ, nghiệm thu'], ['Admin booking', 'Giữ và xác nhận'], ['Sale', 'Bán, chăm sóc khách'], ['Kế toán', 'Tài chính, công nợ, đối soát'], ['Kho', 'Nhập xuất, cấp phát'], ['Nhân viên vận hành', 'Công việc được giao'], ['Chủ nhà', 'Căn của mình'], ['CTV/đại lý', 'Giá, quỹ, booking của mình']].map(r => r.map(esc)))}
  ${sec('Màn hình theo vai trò trong bản demo', 'Đổi vai trò ở góc trên để xem đúng góc nhìn. Bản chính thức cần đăng nhập, xác thực và phân quyền theo phạm vi dữ liệu trên máy chủ.', table([{ h: 'Màn hình' }, ...Object.values(ROLES).map(r => ({ h: r }))], ALL.map(([k, l, r]) => [esc(l), ...Object.keys(ROLES).map(x => r.split(' ').includes(x) ? '✓' : '')]), { stack: false }))}`;

V['nhat-ky'] = () => API ? auditView() : `<div class="bar"><p class="sp mute" style="margin:0">Mọi thao tác lưu người thực hiện, thời điểm và nội dung. Dữ liệu demo nằm trên trình duyệt này.</p><button class="btn ghost" data-act="export">Sao lưu (tải JSON)</button><label class="btn ghost" style="display:inline-flex;align-items:center">Khôi phục<input type="file" id="importFile" accept=".json" hidden></label><button class="btn coral" data-act="reset">Đặt lại dữ liệu mẫu</button></div>
  ${table([{ h: 'Thời điểm' }, { h: 'Vai trò' }, { h: 'Thao tác' }, { h: 'Nội dung' }], db.log.slice(0, 200).map(l => [new Date(l.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }), esc(l.role), esc(l.action), esc(l.detail)]))}`;

function auditView() {
  setTimeout(async () => { try { const r = await api('GET', '/api/audit'); const box = $('auditBox'); if (!box) return; const short = o => o ? esc(JSON.stringify(o).slice(0, 160)) + (JSON.stringify(o).length > 160 ? '…' : '') : '';
    box.innerHTML = table([{ h: 'Thời điểm' }, { h: 'Người làm' }, { h: 'Thao tác' }, { h: 'Bản ghi' }, { h: 'Trước' }, { h: 'Sau' }], r.audit.map(a => [new Date(a.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }), esc(a.username) + '<br><span class="mute" style="font-size:12px">' + esc(ROLES[a.role] || a.role) + '</span>', esc(a.action), esc(a.coll) + ' · ' + esc(a.item_id || ''), `<span class="mute" style="font-size:12px">${short(a.before)}</span>`, `<span style="font-size:12px">${short(a.after)}</span>`])); } catch (e) { if ($('auditBox')) $('auditBox').textContent = e.message; } }, 0);
  return `<div class="bar"><p class="sp mute" style="margin:0">Mọi thay đổi trên máy chủ được ghi lại: ai làm, lúc nào, dữ liệu trước và sau. Máy chủ tự sao lưu cơ sở dữ liệu mỗi đêm, giữ 14 ngày.</p>${st.role === 'gd' ? '<a class="btn ghost" href="/api/export">Tải bản sao lưu (JSON)</a><button class="btn coral" data-act="wipe">Xoá dữ liệu mẫu, bắt đầu dùng thật</button>' : ''}</div><div id="auditBox"><div class="empty">Đang tải nhật ký…</div></div>`;
}
let users = null;
V['tai-khoan'] = () => {
  setTimeout(async () => { try { users = (await api('GET', '/api/users')).users; const box = $('userBox2'); if (box) box.innerHTML = table([{ h: 'Tên đăng nhập' }, { h: 'Họ tên' }, { h: 'Vai trò' }, { h: 'Liên kết' }, { h: 'Lần đăng nhập cuối' }, { h: 'Trạng thái' }], users.map(x => Object.assign([`<b>${esc(x.username)}</b>`, esc(x.name), esc(ROLES[x.role]), esc(x.role === 'cn' ? owner(x.link).name || x.link : x.role === 'ctv' ? cust(x.link).name || x.link : '—'), x.last_login ? new Date(x.last_login).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '<span class="mute">Chưa</span>', x.active ? (x.must_change ? '<span class="b warn">Chờ đổi mật khẩu</span>' : '<span class="b ok">Hoạt động</span>') : '<span class="b bad">Đã khoá</span>'], { _click: 'user-edit', _id: x.id }))); } catch (e) { if ($('userBox2')) $('userBox2').textContent = e.message; } }, 0);
  return `<div class="bar"><p class="sp mute" style="margin:0">Mỗi người một tài khoản. Chủ nhà chỉ thấy căn của mình; CTV chỉ thấy quỹ phòng, giá CTV và booking của mình. Mật khẩu tạm phải đổi ở lần đăng nhập đầu.</p><button class="btn" data-act="user-new">+ Tài khoản</button></div><div id="userBox2"><div class="empty">Đang tải…</div></div>`;
};
function userForm(id) {
  const x = id ? users.find(u => u.id === +id) : { username: '', name: '', role: 'sale', link: '', active: true };
  const links = r => r === 'cn' ? db.owners.map(o => [o.id, o.name]) : r === 'ctv' ? db.customers.filter(c => c.group !== 'le').map(c => [c.id, c.name]) : r === 'tv' ? (db.members || []).map(m => [m.id, m.name]) : [];
  modal(id ? 'Sửa tài khoản ' + x.username : 'Tạo tài khoản', `<div class="fg">${id ? '' : field('username', 'Tên đăng nhập (chữ thường, không dấu)', 'text', '', { req: 1, ph: 'vd: ketoan.lan' })}${field('name', 'Họ tên', 'text', x.name, { req: 1 })}
    ${field('role', 'Vai trò', 'select', '', { options: Object.entries(ROLES).map(([k, v]) => opt(k, v, x.role)).join('') })}
    <label id="linkWrap">Liên kết với<select name="link"></select></label>
    ${field('password', id ? 'Đặt lại mật khẩu tạm (để trống = giữ nguyên)' : 'Mật khẩu tạm (tối thiểu 8 ký tự)', 'text', '', { ph: id ? '' : 'người dùng sẽ phải đổi khi đăng nhập' })}
    ${field('active', 'Cho phép đăng nhập', 'checkbox', x.active)}</div><p class="mute" style="font-size:12px">Gửi mật khẩu tạm cho người dùng qua kênh riêng (gặp trực tiếp, Zalo cá nhân). Hệ thống buộc đổi mật khẩu ở lần đăng nhập đầu.</p>`, async f => {
    try { await api('POST', '/api/users', { id: id ? +id : undefined, username: f.username, name: f.name, role: f.role, link: f.link, password: f.password || undefined, active: !!f.active }); toast('Đã lưu tài khoản'); render(); } catch (e) { return e.message; }
  });
  const sel = $('sheet').querySelector('[name=role]'), ls = $('sheet').querySelector('[name=link]');
  const upd = () => { const L = links(sel.value); $('linkWrap').hidden = !L.length; ls.innerHTML = L.map(([k, v]) => opt(k, v, x.link)).join(''); };
  sel.onchange = upd; upd();
}
function passwordForm(force) {
  modal(force ? 'Đặt mật khẩu mới' : 'Đổi mật khẩu', `${force ? '<p>Đây là lần đăng nhập đầu, vui lòng đặt mật khẩu riêng của bạn.</p>' : ''}<div class="fg">${force ? '' : field('old', 'Mật khẩu hiện tại', 'password', '')}${field('password', 'Mật khẩu mới (tối thiểu 8 ký tự)', 'password', '')}${field('again', 'Nhập lại mật khẩu mới', 'password', '')}</div>`, async f => {
    if (f.password.length < 8) return 'Mật khẩu tối thiểu 8 ký tự.';
    if (f.password !== f.again) return 'Hai lần nhập không khớp.';
    try { await api('POST', '/api/password', { old: f.old, password: f.password }); me.must_change = false; toast('Đã đổi mật khẩu'); } catch (e) { return e.message; }
  }, 'Lưu mật khẩu');
  $('sheet').querySelectorAll('[data-act=close]').forEach(b => b.hidden = !!force); $('modal').dataset.lock = force ? '1' : '';
}

// ---------- Render ----------
function render() {
  let r = (location.hash || '').slice(1);
  if (!allowed(r)) r = ALL.find(x => x[2].split(' ').includes(st.role))[0];
  st.route = r;
  $('nav').innerHTML = MENU.map(([g, items]) => { const its = items.filter(x => x[2].split(' ').includes(st.role)); return its.length ? `<h4>${g}</h4>` + its.map(([k, l]) => `<a href="#${k}"${k === r ? ' aria-current="page"' : ''}>${l}</a>`).join('') : ''; }).join('');
  $('title').textContent = ALL.find(x => x[0] === r)[1];
  document.title = $('title').textContent + ' — NESTAR ERP';
  if (PAYR() && ['tong-quan', 'nhan-su', 'bao-cao', 'cong-no'].includes(r)) setTimeout(autoReconcile, 0);
  try { $('main').innerHTML = V[r](); } catch (e) { console.error(e); $('main').innerHTML = '<div class="empty">Không hiển thị được màn hình này: ' + esc(e.message) + '</div>'; }
  try { localStorage.setItem('nestar-erp-ui', JSON.stringify({ role: st.role, who: st.who, month: st.month, filter: st.filter, sel: st.sel })); } catch (_) {}
  $('side').classList.remove('open');
}
function topbar() {
  if (API) {
    $('roleWrap').hidden = true; $('whoWrap').hidden = true; $('month').value = st.month;
    $('userBox').hidden = false; $('userBox').innerHTML = `<span class="f"><span>${esc(ROLES[me.role])}</span><b style="color:var(--ink);font-size:15px">${esc(me.name)}</b></span><button class="btn ghost sm" data-act="pw">Đổi mật khẩu</button><button class="btn ghost sm" data-act="logout">Đăng xuất</button>`;
    return;
  }
  $('role').innerHTML = Object.entries(ROLES).map(([k, v]) => opt(k, v, st.role)).join('');
  $('month').value = st.month;
  const w = st.role === 'cn' ? db.owners.map(o => [o.id, o.name]) : st.role === 'ctv' ? db.customers.filter(c => c.group !== 'le').map(c => [c.id, c.name]) : null;
  $('whoWrap').hidden = !w;
  if (w) { if (!w.some(x => x[0] === st.who)) st.who = w[0][0]; $('whoLbl').textContent = st.role === 'cn' ? 'Chủ nhà' : 'CTV / đại lý'; $('who').innerHTML = w.map(([k, v]) => opt(k, v, st.who)).join(''); }
}
$('role').onchange = e => { st.role = e.target.value; topbar(); location.hash = ''; render(); };
$('who').onchange = e => { st.who = e.target.value; render(); };
$('month').onchange = e => { if (e.target.value) { st.month = e.target.value; render(); } };
$('menuBtn').onclick = () => $('side').classList.toggle('open');
window.addEventListener('hashchange', render);

// ---------- Sự kiện ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act, id = el.dataset.id;
  const A = {
    close: closeModal, 'bk-new': () => bookingForm(), 'bk-open': () => bookingDetail(id),
    'cal-new': () => bookingForm({ unit: el.dataset.u, from: el.dataset.d, to: addDays(el.dataset.d, 1) }),
    'pg-save': () => { document.querySelectorAll('[data-pg]').forEach(i => { const g = db.priceGroups.find(x => x.id === i.dataset.pg); g[i.dataset.k][+i.dataset.i] = num(i.value); }); log('Sửa bảng giá', 'Giá mới áp dụng cho booking tạo sau; booking cũ giữ giá đã chốt'); commit('Đã lưu bảng giá'); },
    'tk-pay': () => { const c = db.ticketContracts[0], p = c.parts[+id]; modal('Thanh toán đợt ' + p.n, `<div class="fg">${field('amt', 'Số tiền', 'number', p.due - p.paid, { step: 1e6 })}</div>`, f => { const v = num(f.amt); if (v <= 0) return 'Số tiền phải lớn hơn 0.'; p.paid += v; db.ledger.push({ id: nextId('PC-', db.ledger), date: T, type: 'chi', amount: v, party: c.supplier, cat: 'Vé du thuyền', note: 'Đợt ' + p.n + ' ' + c.id, ref: c.id, method: 'Chuyển khoản' }); log('Thanh toán vé', c.id + ' đợt ' + p.n + ' · ' + vnd(v)); commit('Đã ghi thanh toán'); }); },
    'tk-recv': () => { const c = db.ticketContracts[0], p = c.parts[+id], left = c.qty - c.parts.reduce((s, x) => s + x.received, 0); modal('Nhận vé đợt ' + p.n, `<div class="fg">${field('qty', 'Số vé thực nhận (còn ' + left + ')', 'number', Math.min(left, 100), { min: 1 })}${field('exp', 'Hạn sử dụng', 'date', N.addMonths(T, 6))}</div>`, f => { const q = num(f.qty); if (q <= 0 || q > left) return 'Số vé không hợp lệ.'; p.received += q; const lot = { id: nextId('L', db.ticketLots, 2), product: c.product, contract: c.id, received: q, cost: c.price, expiry: f.exp }; db.ticketLots.push(lot); log('Nhận vé', c.id + ' · ' + q + ' vé · lô ' + lot.id); commit('Đã nhập lô ' + lot.id); }); },
    'unit-new': () => unitForm(), 'unit-edit': () => unitForm(id), 'hd-sel': () => { st.sel.hd = id; render(); }, 'hd-new': contractForm,
    'hd-pay': () => { const c = db.contracts.find(x => x.id === id); modal('Ghi trả tiền thuê ' + c.unit, `<div class="fg">${field('amt', 'Số tiền', 'number', c.monthly, { step: 1e5 })}${field('date', 'Ngày trả', 'date', T)}</div>`, f => { const v = num(f.amt); if (v <= 0) return 'Số tiền phải lớn hơn 0.'; db.ledger.push({ id: nextId('PC-', db.ledger), date: f.date, type: 'chi', amount: v, party: 'Chủ căn ' + c.unit, cat: 'Tiền thuê', note: 'Tiền thuê ' + c.unit, ref: c.id, method: 'Chuyển khoản' }); log('Trả tiền thuê', c.id + ' · ' + vnd(v)); commit('Đã ghi trả tiền thuê'); }); },
    'dp-shift': () => { st.filter.dpDate = addDays(st.filter.dpDate || T, +id); render(); }, 'job-new': jobForm,
    'job-next': () => { const j = db.jobs.find(x => x.id === id); const nx = FLOW[FLOW.indexOf(j.status) + 1]; if (!nx) return; j.status = nx; if (nx === 'Nghiệm thu') j.checkedBy = ROLES[st.role]; log('Cập nhật việc', j.id + ' → ' + nx); commit(j.unit + ' · ' + j.type + ': ' + nx); },
    'staff-new': () => staffForm(), 'staff-edit': () => staffForm(id),
    'ts-tab': () => { st.filter.ts = id; render(); }, 'tc-tab': () => { st.filter.tc2 = id; render(); }, 'ts-unit': () => { st.filter.ts = 'can'; st.filter.tsu = id; if (!$('modal').hidden) closeModal(); if (location.hash !== '#tai-san') location.hash = 'tai-san'; else render(); },
    'bk-cancel': () => cancelForm(id), 'bk-move': () => moveForm(id), 'bk-pay': () => payForm2(id, 'room', ''), 'bk-refund': () => { const b = db.bookings.find(x => x.id === id); payForm2(id, N.assetHeld(b) > 0 && N.roomBalance(b) <= 0 ? 'asset' : 'room', -Math.max(N.roomBalance(b), N.assetHeld(b), 0)); },
    'refund-room': () => { const b = db.bookings.find(x => x.id === id); payForm2(id, 'room', -Math.max(0, N.roomBalance(b))); },
    'bk-transfer': () => { const b = db.bookings.find(x => x.id === id), bal = N.roomBalance(b); modal('Chuyển cọc ' + b.id, `<p>Tiền khách đang giữ: <b>${vnd(bal)}</b>. Chuyển sang booking khác không tạo phiếu thu, chi mới.</p><div class="fg">${field('target', 'Mã booking nhận', 'text', '', { req: 1 })}${field('amt', 'Số tiền chuyển', 'number', bal, { min: 1, step: 1000 })}</div>`, f => { const t = db.bookings.find(x => x.id === f.target.trim().toUpperCase()), v = num(f.amt); if (!t || t.id === b.id) return 'Mã booking không hợp lệ.'; if (v <= 0 || v > bal) return 'Số tiền không hợp lệ.'; b.payments.push({ date: T, type: 'room', amount: -v, transfer: t.id, by: who(), note: 'Chuyển cọc sang ' + t.id }); t.payments = t.payments || []; t.payments.push({ date: T, type: 'room', amount: v, transfer: b.id, by: who(), note: 'Nhận cọc chuyển từ ' + b.id }); log('Chuyển cọc', b.id + ' → ' + t.id + ' · ' + vnd(v)); commit('Đã chuyển ' + vnd(v) + ' sang ' + t.id); }, 'Chuyển'); },
    'ci-open': () => checkinForm(id), 'co-open': () => checkoutForm(id),
    'price-print': () => printPriceList(id), 'price-copy': () => { const t = priceText(id); try { navigator.clipboard.writeText(t).then(() => toast('Đã sao chép bảng giá, dán vào Zalo để gửi khách.')); } catch (_) { toast(t); } },
    'as-new': () => assetForm(), 'as-edit': () => assetForm(id), 'sc-new': () => surchargeForm(), 'sc-edit': () => surchargeForm(id), 'cp-new': () => cancelPolicyForm(), 'cp-edit': () => cancelPolicyForm(id), 'dep-set': depSetForm,
    'as-xlsx': () => xlsx('bang-gia-den-bu.xlsx', [{ name: 'Giá đền bù', rows: [['Mã', 'Tên', 'Nhóm', 'Đơn vị', 'Giá nhập', 'Giá đền khi mất', 'Giá đền khi hỏng', 'Cách tính sửa chữa', 'Áp dụng từ', 'Trạng thái'], ...N.assetsOf(db).map(a => [a.id, a.name, a.group, a.unit || '', seeCost() ? +a.cost || 0 : '', +a.lostPrice || 0, +a.damagePrice || 0, a.repairMode || '', a.from || '', a.active === false ? 'Ngừng' : 'Đang dùng'])] }]),
    'ua-add': () => unitAssetForm(id), 'am-new': () => assetMoveForm(id),
    'ua-tpl': () => { const u = U(id), tpl = N.templatesOf(db)[u.type] || {}, have = new Set((db.unitAssets || []).filter(x => x.unit === id).map(x => x.asset)), add = Object.entries(tpl).filter(([a]) => !have.has(a)); if (!add.length) return toast('Căn đã có đủ tài sản theo mẫu ' + u.type + '.'); db.unitAssets = (db.unitAssets || []).concat(add.map(([asset, qty]) => ({ id: 'UA-' + id + '-' + asset, unit: id, asset, initialQty: qty, owner: u.mode === 'Công ty thuê' ? 'Công ty' : 'Chủ nhà', handoverDate: T }))); log('Sao chép tài sản mẫu', id + ' · ' + add.length + ' mã theo mẫu ' + u.type); commit('Đã thêm ' + add.length + ' mã tài sản theo mẫu ' + u.type); },
    'ua-save-tpl': () => { const u = U(id), rows = N.unitAssetState(db, id); if (!rows.length) return toast('Căn chưa có tài sản.'); db.assetTemplates = { ...(db.assetTemplates || {}), [u.type]: Object.fromEntries(rows.map(r => [r.asset, r.initial])) }; log('Lưu mẫu tài sản', u.type + ' theo căn ' + id); commit('Đã lưu mẫu ' + u.type); },
    'dep-settle': () => { const b = db.bookings.find(x => x.id === id), held = N.assetHeld(b), cl = (db.claims || []).filter(c => c.booking === b.id && N.claimOk(c)), due = cl.reduce((t, c) => t + Math.max(0, N.claimDue(db, c)), 0), ded = Math.min(held, due), pend = (db.claims || []).some(c => c.booking === b.id && ['Chờ duyệt', 'Tranh chấp'].includes(c.status));
      modal('Khấu trừ & hoàn cọc ' + b.id, `<div class="kv"><span>Cọc tài sản đang giữ</span><b>${vnd(held)}</b><span>Đền bù, phụ thu đã duyệt chưa thu</span><b>${vnd(due)}</b><span>Khấu trừ vào cọc</span><b>${vnd(ded)}</b><span>Hoàn lại khách</span><b>${vnd(pend ? 0 : held - ded)}</b><span>Khách phải trả thêm</span><b class="${due - ded > 0 ? 'neg' : ''}">${vnd(due - ded)}</b></div>${pend ? '<p class="note">Còn phiếu bồi thường chờ duyệt / tranh chấp: chỉ khấu trừ phiếu đã duyệt, chưa hoàn phần còn lại.</p>' : ''}<div class="fg">${accFields()}</div>`, f => { settleDeposit(b, null, f); log('Khấu trừ, hoàn cọc', b.id + ' · khấu trừ ' + vnd(ded) + (pend ? '' : ' · hoàn ' + vnd(held - ded))); commit('Đã xử lý cọc ' + b.id); }, 'Xác nhận'); },
    'db-open': () => claimOpen(id), 'db-print': () => { const c = db.claims.find(x => x.id === id); printDoc('Phiếu bồi thường ' + c.id, claimHtml(c, true)); },
    'db-st': () => { const [cid, stt] = id.split('|'), c = db.claims.find(x => x.id === cid); modal(stt + ' phiếu ' + cid + '?', field('why', 'Ghi chú / lý do' + (stt === 'Miễn' ? ' miễn đền bù' : ''), 'text', ''), f => { if (stt !== 'Đã duyệt' && !f.why.trim()) return 'Nhập lý do.'; c.status = stt; c.approvedBy = who(); c.history = (c.history || []).concat([{ at: new Date().toISOString(), user: who(), action: stt + (f.why.trim() ? ': ' + f.why.trim() : '') }]); log('Xử lý phiếu bồi thường', cid + ' → ' + stt); commit('Phiếu ' + cid + ': ' + stt); }, stt); },
    'db-collect': () => { const c = db.claims.find(x => x.id === id); payForm2(c.booking, 'claim', N.claimDue(db, c), { claim: c.id }); },
    'tcr-xlsx': () => { const r = st._tcr; xlsx('bao-cao-coc-boi-thuong.xlsx', [{ name: 'Báo cáo', rows: [['Chỉ tiêu', r.title], ...r.rows] }, { name: 'Phiếu bồi thường', rows: [['Phiếu', 'Ngày', 'Booking', 'Căn', 'Khách', 'Tổng', 'Đã khấu trừ', 'Đã thu thêm', 'Chưa thu', 'Trạng thái'], ...(db.claims || []).map(c => [c.id, c.date, c.booking, c.unit, c.guest || '', N.claimTotal(c), N.claimDeducted(db, c), N.claimCollected(db, c), Math.max(0, N.claimDue(db, c)), c.status])] }]); },
    'oc-terms': () => modal('Điều khoản tiền cọc, đền bù theo hợp đồng vận hành', table([{ h: 'Căn' }, { h: 'Chủ nhà hưởng % tiền cọc khách hủy bị mất' }, { h: 'Bên hưởng đền bù tài sản của chủ nhà' }, { h: 'Bên chịu sửa chữa, mua thay tài sản chủ nhà' }], db.ownerContracts.map(oc => [esc(oc.unit), `<input type="number" min="0" max="100" name="cp_${esc(oc.unit)}" value="${N.cancelOwnerPct(oc)}" style="width:80px">`, `<select name="ct_${esc(oc.unit)}">${['Chủ nhà', 'Công ty'].map(x => opt(x, x, oc.claimTo || 'Chủ nhà')).join('')}</select>`, `<select name="rb_${esc(oc.unit)}">${['Chủ nhà', 'Công ty'].map(x => opt(x, x, oc.repairBy || 'Chủ nhà')).join('')}</select>`]), { stack: false }) + '<p class="mute" style="font-size:12px">Tiền thuộc chủ nhà đưa vào bảng đối soát, không tính vào doanh thu công ty. Công ty ứng tiền sửa chữa phần chủ nhà chịu sẽ trừ vào đối soát.</p>', f => { for (const oc of db.ownerContracts) { const n = { cancelOwnerPct: Math.min(100, num(f['cp_' + oc.unit])), claimTo: f['ct_' + oc.unit], repairBy: f['rb_' + oc.unit] }; if (Object.keys(n).some(k => (oc[k] ?? '') !== n[k])) { Object.assign(oc, n); log('Sửa điều khoản hợp đồng vận hành', oc.unit + ' · ' + JSON.stringify(n)); } } commit('Đã lưu điều khoản'); }),
    'kh-tab': () => { st.filter.kh = id; render(); }, 'ls-tab': () => { st.filter.ls = id; render(); }, 'doc-open': () => { const d = db.docDrafts.find(x => x.id === id); docReview(d.data, d.id); }, 'go-route': () => { if (!$('modal').hidden) closeModal(); location.hash = id; }, 'go-month': () => { const [m, r] = id.split('|'); st.month = m; if (location.hash === '#' + r) render(); else location.hash = r; },
    'hb-new': histBookingForm, 'hv-new': () => histVoucherForm(id ? { type: id } : {}), 'ls-open': openingForm, 'rc-new2': reconForm,
    'ex-tpl': () => { const k = st.filter.exType || 'phieu', T0 = EX_TYPES[k]; xlsx('Mau-nhap-' + k + '.xlsx', [{ name: 'Mẫu', rows: [T0.cols, T0.ex] }]); },
    'ex-open': () => { const b = db.importBatches.find(x => x.id === id); modal('Lô nhập ' + b.id + ' · ' + b.file, `<p>${esc(EX_TYPES[b.type].name)} · ${esc(b.by)} · ${new Date(b.at).toLocaleString('vi-VN')} · ${esc(b.status)}${b.approvedBy ? ' · duyệt: ' + esc(b.approvedBy) : ''}</p>${b.created ? '<p class="mute" style="font-size:12px">Đã tạo: ' + esc(b.created.join(', ')) + (b.skipped && b.skipped.length ? '<br>Bỏ qua: ' + esc(b.skipped.join('; ')) : '') + '</p>' : ''}${table([{ h: 'Dòng', n: 1 }, { h: 'Mã' }, { h: 'Dữ liệu' }, { h: 'Kiểm tra' }], b.rows.map(r => [r.n, esc(String(r.data[0] || '')), esc(r.data.slice(1, 6).join(' · ')), r.dup ? '<span class="b mute">Đã có</span>' : r.err ? '<span class="neg">' + esc(r.err) + '</span>' : '<span class="b ok">Hợp lệ</span>']), { stack: false })}<div class="bar">${b.status === 'Nháp' && PAYR() ? `<button class="btn" data-act="ex-approve" data-id="${esc(b.id)}">Duyệt, ghi vào hệ thống</button><button class="btn ghost" data-act="ex-cancel" data-id="${esc(b.id)}">Hủy lô nháp</button>` : ''}${b.status === 'Nháp' ? '' : '<span class="mute" style="font-size:12px">Lô đã duyệt không xoá; điều chỉnh bằng chứng từ.</span>'}</div>`, null); },
    'ex-approve': () => { closeModal(); exApprove(id); }, 'ex-cancel': () => { const b = db.importBatches.find(x => x.id === id); b.status = 'Hủy'; log('Hủy lô nhập nháp', b.id); closeModal(); commit('Đã hủy lô nháp'); },
    'ls-set': () => { const H = histCfg(); modal('Mốc & phương pháp chuyển dữ liệu', `<div class="fg">${field('startDate', 'Ngày bắt đầu theo dõi (ngày bắt đầu góp vốn, đầu tư, kinh doanh)', 'date', H.startDate)}${field('goLive', 'Ngày chuyển sang vận hành chính thức trên phần mềm', 'date', H.goLive)}${field('method', 'Phương pháp (không áp dụng chồng lặp cho cùng phạm vi)', 'select', '', { options: ['Nhập đầy đủ lịch sử', 'Số dư chuyển tiếp'].map(x => opt(x, x, H.method)).join('') })}${field('cutoff', 'Ngày chốt số dư (phương án số dư chuyển tiếp)', 'date', H.cutoff)}</div><p class="mute" style="font-size:12px">Nhập đầy đủ lịch sử: số dư tại ngày chuyển đổi do hệ thống tính từ giao dịch. Số dư chuyển tiếp: nhập số dư tại ngày chốt; giao dịch trước ngày chốt không cộng vào số dư (tránh ghi trùng).</p>`, f => { if (f.method === 'Số dư chuyển tiếp' && !f.cutoff) return 'Nhập ngày chốt số dư.'; db.history = { ...H, startDate: f.startDate, goLive: f.goLive, method: f.method, cutoff: f.method === 'Số dư chuyển tiếp' ? f.cutoff : '' }; log('Thiết lập nhập liệu lịch sử', f.method + ' · bắt đầu ' + (f.startDate || '—')); commit('Đã lưu'); }); },
    'ls-lock': () => { const H = histCfg(); modal('Khóa / mở kỳ', `<div class="fg">${field('m', 'Khóa đến hết tháng (trống = mở toàn bộ)', 'month', H.lockedUntil || ym(addDays(N.monthStart(ym(T)), -1)))}${field('reason', 'Lý do (bắt buộc khi mở lại kỳ đã khóa)', 'text', '', { full: 1 })}</div><p class="mute" style="font-size:12px">Kỳ đã khóa không nhận chứng từ mới hoặc sửa; điều chỉnh bằng chứng từ ở kỳ mở hoặc mở lại kỳ theo quy trình kế toán và giám đốc duyệt, có nhật ký và tính lại báo cáo liên quan.</p>`, f => { const opening = H.lockedUntil && (!f.m || f.m < H.lockedUntil); if (opening && !f.reason.trim()) return 'Mở lại kỳ đã khóa cần ghi lý do.'; db.history = { ...H, lockedUntil: f.m || '', lockLog: (H.lockLog || []).concat([{ at: new Date().toISOString(), by: who(), action: (opening ? 'Mở lại kỳ, khóa đến ' : 'Khóa đến ') + (f.m || 'không khóa') + (f.reason ? ' · ' + f.reason.trim() : '') }]) }; log(opening ? 'Mở lại kỳ đã khóa' : 'Khóa kỳ', f.m || 'không khóa'); commit('Đã lưu'); }); }, 'vg-tab': () => { st.filter.vg = id; render(); }, 'go-vg': () => { st.filter.vg = 'kc'; location.hash = 'von-gop'; }, 'acc-edit': accountsForm, 'trf-new': transferForm,
    'mem-new': () => memberForm(), 'mem-edit': () => memberForm(id), 'agr-new': agreementForm, 'cap-new': () => capForm(), 'cap-link': () => capForm(id), 'own-new': ownForm,
    'own-approve': () => { const e = db.ownershipEvents.find(x => x.id === id); e.status = 'Đã xác lập'; e.approvedBy = who(); e.approvedAt = new Date().toISOString(); log('Xác lập biến động phần vốn', e.id); closeModal(); commit('Đã xác lập ' + e.id); },
    'right-new': rightForm, 'right-approve': () => { const r = db.profitRights.find(x => x.id === id); r.status = 'Hiệu lực'; r.approvedBy = who(); r.history = (r.history || []).concat([{ at: new Date().toISOString(), user: who(), action: 'Giám đốc duyệt' }]); log('Duyệt thỏa thuận hưởng thêm lợi nhuận', r.id); commit('Đã duyệt ' + r.id); },
    'right-end': () => { const r = db.profitRights.find(x => x.id === id); modal('Chấm dứt ' + r.id, `<div class="fg">${field('date', 'Ngày chấm dứt', 'date', T)}${field('reason', 'Căn cứ, hồ sơ', 'text', '', { req: 1 })}</div><p class="mute" style="font-size:12px">Chấm dứt quyền hưởng thêm không tước quyền sở hữu thực có; các kỳ đã chốt giữ nguyên.</p>`, f => { if (!f.reason.trim()) return 'Nhập căn cứ.'; r.status = 'Chấm dứt'; r.endDate = f.date; r.history = (r.history || []).concat([{ at: new Date().toISOString(), user: who(), action: 'Chấm dứt: ' + f.reason.trim() }]); log('Chấm dứt thỏa thuận quyền lợi', r.id); commit('Đã chấm dứt ' + r.id); }); },
    'dep-new': depForm, 'lai-new': () => intForm(id), 'dep-close': () => depCloseForm(id), 'pol-new': policyForm, 'div-new2': divForm, 'div-open': () => divOpen(id),
    'div-st': () => { const [did, s2] = id.split('|'), d = db.dividends.find(x => x.id === did); d.status = s2; d.history = (d.history || []).concat([{ at: new Date().toISOString(), user: who(), action: '→ ' + s2 }]); log('Kỳ chia lợi nhuận', did + ' → ' + s2); closeModal(); commit(did + ': ' + s2); },
    'div-approve2': () => { const d = db.dividends.find(x => x.id === id); modal('Duyệt kỳ chia ' + d.id, `<p>Đề xuất ${vnd(d.proposed)} · được phép tối đa ${vnd(d.maxAllowed)}.</p>${(d.warn || []).length ? '<p class="note">' + d.warn.map(esc).join('<br>') + '</p>' : ''}<div class="fg">${field('amount', 'Số tiền duyệt chia', 'number', Math.min(d.proposed, d.maxAllowed), { min: 0, step: 1e6 })}${field('decision', 'Số quyết định / nghị quyết', 'text', '', { req: 1 })}${field('force', 'Vẫn duyệt dù có cảnh báo (giám đốc chịu trách nhiệm)', 'checkbox', false, { full: 1 })}</div>`, f => { const v = num(f.amount); if (v <= 0) return 'Nhập số tiền.'; if (!f.decision.trim()) return 'Nhập số quyết định.'; if (v > d.maxAllowed && !(f.force === true || f.force === 'on')) return 'Vượt lợi nhuận được phép chia.'; if ((d.warn || []).length && !(f.force === true || f.force === 'on')) return 'Có cảnh báo: tích ô "vẫn duyệt" nếu chấp nhận.'; const r = divCompute({ amount: v, closeDate: d.closeDate, rightDate: d.rightDate }); Object.assign(d, { amount: v, rows: r.rows, legal: r.legal, rights: r.rights, stage: r.stage, rule: r.rule, status: 'Đã duyệt', approvedBy: who(), approvedAt: new Date().toISOString(), decision: f.decision.trim() }); d.history = (d.history || []).concat([{ at: d.approvedAt, user: who(), action: 'Duyệt ' + vnd(v) + ' · ' + d.decision }]); log('Duyệt chia lợi nhuận', d.id + ' · ' + vnd(v)); commit('Đã duyệt ' + d.id); }, 'Duyệt'); },
    'div-pay2': () => { const [did, mid] = id.split('|'), d = db.dividends.find(x => x.id === did), x = d.rows[mid], left = x.net - divPaidM(d, mid); modal('Chi trả lợi nhuận · ' + memName(mid), `<div class="fg">${field('amt', 'Số tiền', 'number', left, { min: 1, step: 1000 })}${field('pdate', 'Ngày thực trả', 'date', T)}${accFields()}</div><p class="mute" style="font-size:12px">Giảm tiền và nghĩa vụ phải trả thành viên; không ghi chi phí kinh doanh.</p>`, f => { const v = num(f.amt); if (v <= 0) return 'Nhập số tiền.'; if (v > left) return 'Vượt số còn phải trả ' + vnd(left) + '.'; ledgerPush({ type: 'chi', date: f.pdate || T, amount: v, party: memName(mid), cat: 'Chia lợi nhuận', note: 'Chia lợi nhuận ' + d.period, ref: 'div:' + d.id + ':' + mid, account: f.account, doc: f.doc.trim() }); const all = Object.keys(d.rows).every(k => divPaidM(d, k) >= d.rows[k].net); d.status = all ? 'Trả đủ' : 'Trả một phần'; log('Chi trả lợi nhuận', d.id + ' · ' + memName(mid) + ' · ' + vnd(v)); commit('Đã ghi chi ' + vnd(v)); }); },
    'div-out': () => { const [did, rid] = id.split('|'), d = db.dividends.find(x => x.id === did), r = d.rights.find(x => x.id === rid), done = (d.outside || []).filter(o => o.right === rid).reduce((t, o) => t + o.amount, 0); modal('Ghi nhận thanh toán ngoài công ty', `<p>${esc(memName(r.giver))} trả ${esc(memName(r.receiver))} theo ${esc(r.id)}. Không tạo phiếu chi của công ty.</p><div class="fg">${field('amt', 'Số tiền', 'number', r.amount - done, { min: 1, step: 1000 })}${field('date', 'Ngày', 'date', T)}${field('doc', 'Chứng từ đối soát (xác nhận của hai bên)', 'text', '', { req: 1 })}</div>`, f => { const v = num(f.amt); if (v <= 0 || v > r.amount - done) return 'Số tiền không hợp lệ.'; if (!f.doc.trim()) return 'Nhập chứng từ đối soát.'; d.outside = (d.outside || []).concat([{ right: rid, from: r.giver, to: r.receiver, amount: v, date: f.date, doc: f.doc.trim(), by: who() }]); log('Đối soát thanh toán ngoài công ty', d.id + ' · ' + rid + ' · ' + vnd(v)); commit('Đã ghi nhận'); }); },
    'off-pbt': () => { const H = histCfg(); modal('Lợi nhuận trước thuế kế toán năm ' + id, `<div class="fg">${field('v', 'Số kế toán chính thức', 'number', (H.officialPBT || {})[id] || '', { step: 1000 })}${field('note', 'Giải trình chênh lệch', 'text', (H.officialNote || {})[id] || '')}</div>`, f => { db.history = { ...H, officialPBT: { ...(H.officialPBT || {}), [id]: num(f.v) }, officialNote: { ...(H.officialNote || {}), [id]: f.note.trim() } }; log('Nhập số kế toán chính thức', id + ' · ' + vnd(num(f.v))); commit('Đã lưu'); }); },
    'pub-new': () => { const snap = memberSnapshot(st.month); modal('Công bố số liệu kỳ ' + fmtM(st.month), table([{ h: 'Chỉ tiêu' }, { h: 'Giá trị', n: 1 }], [['Vốn thực góp', money(snap.capital)], ['Vốn đã đầu tư', money(snap.invested)], ['Tỷ lệ thu hồi', pctS(snap.recoveryPct)], ['Doanh thu năm', money(snap.revenue)], ['LN trước thuế năm', money(snap.pbt)], ['Lãi ngân hàng', money(snap.interest)], ['Chưa phân phối', money(snap.undist)], ['Số dư khả dụng', money(snap.available)]], { stack: false }) + `<div class="fg">${field('reason', 'Ghi chú công bố (lý do chưa chia, cần giữ tiền…)', 'text', '', { full: 1 })}</div>`, f => { db.memberReports = (db.memberReports || []).concat([{ id: 'CBTV-' + st.month + '-' + Date.now().toString(36), ...snap, reason: f.reason.trim(), by: who() }]); log('Công bố số liệu cho thành viên', st.month); commit('Đã công bố'); }, 'Công bố'); }, 'pt-tab': () => { st.filter.ptt = id; render(); }, 'pol-edit': () => polForm(id), 'sur-add': () => surLineForm(id),
    'sur-approve': () => { const [bid, lid] = id.split('|'), b = db.bookings.find(x => x.id === bid), l = b.surcharges.find(x => x.id === lid); l.status = 'Hiệu lực'; l.approvedBy = who(); l.history = (l.history || []).concat([{ at: new Date().toISOString(), user: who(), action: 'Giám đốc duyệt giá ' + vnd(l.price) }]); log('Duyệt phụ thu', bid + ' · ' + l.name + ' · ' + vnd(l.amount)); closeModal(); commit('Đã duyệt phụ thu'); },
    'sur-cancel': () => { const [bid, lid] = id.split('|'); surCancelForm(bid, lid); },
    'sur-pay': () => { const [bid, lid] = id.split('|'), b = db.bookings.find(x => x.id === bid), l = b.surcharges.find(x => x.id === lid), left = Math.max(0, l.amount - surLinePaid(b, l)); modal('Thu riêng phụ thu · ' + l.name, `<p class="mute" style="font-size:12px">Phụ thu đã nằm trong tổng booking: thu riêng khoản này sẽ giảm số khách còn phải trả của booking, không thu hai lần.</p><div class="fg">${field('amt', 'Số tiền', 'number', Math.min(left, Math.max(0, -N.roomBalance(b))), { min: 1, step: 1000 })}${field('pdate', 'Ngày thu', 'date', T)}${accFields()}</div>`, f => { const v = num(f.amt); if (v <= 0 || v > left) return 'Số tiền không hợp lệ (còn ' + vnd(left) + ').'; b.payments.push(newPay('room', v, f, 'Thu phụ thu ' + l.name, { line: l.id })); log('Thu phụ thu', bid + ' · ' + l.name + ' · ' + vnd(v)); commit('Đã thu ' + vnd(v)); }); },
    'sur-issue': () => { const [bid] = id.split('|'), b = db.bookings.find(x => x.id === bid), r = b.items.find(i => i.kind === 'room'); closeModal(); issueForm({ unit: r ? r.unit : '', booking: bid }); }, 'it-new': () => itemForm(), 'it-edit': () => itemForm(id), 'rc-open': () => receiptOpen(id), 'int-new': internalForm, 'tool-new': () => toolForm(id || 'CCDC'), 'tool-open': () => toolOpen(id), 'tool-move': () => toolMoveForm(id), 'go-bc': () => { location.hash = 'bao-cao'; },
    'tool-approve': () => { const t = db.tools.find(x => x.id === id); t.status = 'Đang dùng'; t.approvedBy = who(); if (t.issue === '' && t.item) { const S = N.stockAt(db), s0 = S[t.item] || { qty: 0 }; if (s0.qty < t.qty) return toast('Không đủ tồn kho để duyệt.'); const uc = Math.round(s0.avg || 0); t.value = uc * t.qty; const iss = { id: nextId('XC-', db.issues.filter(x => /^XC-\d+$/.test(x.id)), 5), kind: 'CCDC', date: t.useDate, unit: t.unit, dept: t.dept, by: '', lines: [[t.item, t.qty, uc]], user: who() }; db.issues.push(iss); t.issue = iss.id; } log('Duyệt đưa CCDC vào sử dụng', t.id); closeModal(); commit('Đã duyệt ' + t.id); },
    'tm-approve': () => { const [tid, mid] = id.split('|'), t = db.tools.find(x => x.id === tid), e = (t.moves || []).find(x => x.id === mid); if (!e) return; applyToolMove(t, e); closeModal(); commit('Đã duyệt ' + e.type); },
    'tm-reject': () => { const [tid, mid] = id.split('|'), t = db.tools.find(x => x.id === tid), e = (t.moves || []).find(x => x.id === mid); e.pending = false; e.rejected = true; e.type = 'Từ chối: ' + e.type; e.to = undefined; e.price = 0; log('Từ chối chứng từ tài sản', tid + ' · ' + e.type); closeModal(); commit('Đã từ chối'); },
    'ck-ack': () => ckAck(id), 'ct-assets': () => contractAssets(id), 'kk-new': () => { st._kkScope = 'Kho tổng'; st._kkVal = ''; kkForm(); }, 'kk-open': () => kkOpen(id),
    'kk-approve': () => { const k = db.stocktakes.find(x => x.id === id), S = N.stockAt(db); for (const l of k.lines) if (l.item) l.cost = Math.round((S[l.item] || {}).avg || N.itemOf(db, l.item).cost || 0); k.status = 'Đã duyệt'; k.approvedBy = who(); k.approvedAt = new Date().toISOString();
      for (const l of k.lines) if (l.tool && l.diff < 0) { const t = db.tools.find(x => x.id === l.tool); if (t && toolLive(t)) applyToolMove(t, { id: 'KK' + k.id + l.tool, date: k.date, type: 'Báo mất', qty: Math.min(t.qty, -l.diff), price: 0, note: 'Thiếu khi kiểm kê ' + k.id + ': ' + (l.reason || ''), user: who(), from: N.toolHolder(t, ym(k.date)) }); }
      log('Duyệt kiểm kê', k.id + ' · điều chỉnh ' + k.lines.filter(l => l.diff).length + ' dòng'); closeModal(); commit('Đã duyệt ' + k.id); },
    'kk-cancel': () => { const k = db.stocktakes.find(x => x.id === id); k.status = 'Hủy'; log('Hủy phiếu kiểm kê', k.id); closeModal(); commit('Đã hủy'); },
    'oar-pay': () => { const r = ownerAR().find(x => x.key === id); modal('Thu chủ nhà · ' + r.kind, `<div class="fg">${field('amt', 'Số tiền', 'number', r.left, { min: 1, step: 1000 })}${field('date', 'Ngày thu', 'date', T)}${accFields()}</div><p class="mute" style="font-size:12px">Có thể cấn trừ vào kỳ đối soát chủ nhà; ghi phiếu thu khi thực nhận tiền.</p>`, f => { const v = num(f.amt); if (v <= 0 || v > r.left) return 'Số tiền không hợp lệ.'; db.ledger.push({ id: nextId('PT-', db.ledger.filter(x => String(x.id).startsWith('PT-'))), date: f.date || T, type: 'thu', amount: v, party: 'Chủ nhà căn ' + r.unit, cat: 'Thu hồi chi hộ chủ nhà', note: r.kind + ' · ' + r.t.id, ref: r.key, method: f.account === 'Quỹ tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản', account: f.account, doc: f.doc.trim() }); log('Thu chủ nhà từ tài sản', r.key + ' · ' + vnd(v)); commit('Đã ghi thu'); }); },
    'rc-approve': () => { closeModal(); const r = db.stockIn.find(x => x.id === id); r.status = 'Đã duyệt'; r.approvedBy = who(); r.approvedAt = new Date().toISOString(); log('Duyệt nhập kho', r.id + ' · ' + vnd(receiptTotal2(r))); commit('Đã duyệt ' + r.id + ', hàng đã vào tồn kho'); },
    'rc-pay': () => { const r = db.stockIn.find(x => x.id === id), left = receiptTotal2(r) - rcPaid(r); modal('Thanh toán NCC · ' + r.id, `<p>Còn nợ ${vnd(left)}</p><div class="fg">${field('amt', 'Số tiền', 'number', left, { min: 1, step: 1000 })}${field('pdate', 'Ngày', 'date', T)}${accFields()}</div>`, f => { const v = num(f.amt); if (v <= 0 || v > left) return 'Số tiền không hợp lệ.'; db.ledger.push({ id: nextId('PC-', db.ledger.filter(x => String(x.id).startsWith('PC-'))), date: f.pdate || T, type: 'chi', amount: v, party: r.supplier, cat: 'Vật tư', note: 'Thanh toán phiếu nhập ' + r.id, ref: r.id, method: f.account === 'Quỹ tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản', account: f.account, doc: f.doc.trim() }); log('Thanh toán NCC', r.id + ' · ' + vnd(v)); commit('Đã ghi phiếu chi ' + vnd(v)); }); },
    'kit-save': () => { const kits = JSON.parse(JSON.stringify(db.kits || {})), kb = { ...(db.kitBasis || {}) }; document.querySelectorAll('[data-kit]').forEach(i => { const [t, it] = i.dataset.kit.split('|'); kits[t] = kits[t] || {}; kits[t][it] = +i.value || 0; }); document.querySelectorAll('[data-kb]').forEach(i => kb[i.dataset.kb] = i.value); db.kits = kits; db.kitBasis = kb; log('Sửa định mức vật tư', 'theo loại căn'); commit('Đã lưu định mức'); },
    'kr-xlsx': () => { const r = st._kr; xlsx('nhap-xuat-ton-' + r.m + '.xlsx', [{ name: 'Nhập xuất tồn ' + r.m, rows: [['Mã', 'Vật tư', 'ĐVT', 'Tồn đầu', 'GT đầu', 'Nhập', 'GT nhập', 'Xuất', 'GT xuất', 'Tồn cuối', 'GT cuối'], ...r.rows] }, { name: 'CCDC', rows: [['Mã', 'Tên', 'SL', 'Nơi dùng', 'Giá trị', 'Phân bổ (tháng)', 'Tháng ' + r.m, 'Đã phân bổ', 'Còn lại', 'Tình trạng'], ...(db.tools || []).map(t => [t.id, t.name, t.qty, t.unit || t.dept, +t.value, t.method === 'Một lần' ? 'Một lần' : t.allocMonths, N.toolCost(t, r.m), N.toolAllocated(t, r.m), (+t.value || 0) - N.toolAllocated(t, r.m), t.status])] }]); },
    'rk-tab': () => { st.filter.rk = id; render(); }, 'rk-unit': () => { st.filter.rk = 'can'; st.filter.rku = id; if (!$('modal').hidden) closeModal(); if (location.hash !== '#bao-cao') location.hash = 'bao-cao'; else render(); }, 'ra-new': () => alertForm(id), 'ra-open': () => alertOpen(id), 'rk-opt': () => optionForm(id),
    'rx-xlsx': () => { const r = st._rx; if (r) xlsx(r.name.replace(/[^\w\-À-ỹ ]/g, '').trim().replace(/\s+/g, '-') + '.xlsx', [{ name: r.name.slice(0, 31), rows: r.rows }]); }, 'rx-pdf': () => printDoc('Báo cáo hiệu quả', $('main').innerHTML.replace(/<button[\s\S]*?<\/button>/g, '')),
    'risk-set': () => { const R = riskSet(); modal('Ngưỡng cảnh báo', table([{ h: 'Ngưỡng' }, { h: 'Chung' }, { h: 'Cao điểm' }, { h: 'Thấp điểm' }], Object.keys(RISK_LBL).map(k => [esc(RISK_LBL[k]), `<input type="number" step="any" name="b_${k}" value="${R.base[k]}" style="width:80px">`, `<input type="number" step="any" name="p_${k}" value="${R.peak[k] ?? ''}" placeholder="như chung" style="width:80px">`, `<input type="number" step="any" name="l_${k}" value="${R.low[k] ?? ''}" placeholder="như chung" style="width:80px">`]), { stack: false }), f => { const o = { base: {}, peak: {}, low: {}, weights: R.weights, overrides: R.overrides }; for (const k of Object.keys(RISK_LBL)) { o.base[k] = num(f['b_' + k]); if (String(f['p_' + k]).trim() !== '') o.peak[k] = num(f['p_' + k]); if (String(f['l_' + k]).trim() !== '') o.low[k] = num(f['l_' + k]); } db.riskSettings = o; log('Sửa ngưỡng cảnh báo', 'chung, cao điểm, thấp điểm'); commit('Đã lưu ngưỡng'); }); },
    'risk-ovr': () => { const R = riskSet(); modal('Ngưỡng riêng & trọng số', `<div class="fg">${field('scope', 'Áp dụng cho', 'select', '', { options: db.units.map(u => opt('unit:' + u.id, 'Căn ' + u.id)).join('') + [...new Set(db.units.map(u => u.type))].map(t => opt('type:' + t, 'Loại căn ' + t)).join('') + [...new Set(db.units.map(u => u.building))].map(b => opt('building:' + b, 'Tòa ' + b)).join('') })}${field('key', 'Ngưỡng', 'select', '', { options: Object.entries(RISK_LBL).map(([k, v]) => opt(k, v)).join('') })}${field('val', 'Giá trị (trống = xoá ngưỡng riêng)', 'number', '', { step: 'any' })}${field('weights', 'Trọng số nhóm rủi ro (mã=điểm, cách nhau dấu phẩy)', 'textarea', Object.entries(R.weights).map(([k, v]) => k + '=' + v).join(', '))}</div>`, f => { const ov = JSON.parse(JSON.stringify(R.overrides)); ov[f.scope] = ov[f.scope] || {}; if (String(f.val).trim() === '') delete ov[f.scope][f.key]; else ov[f.scope][f.key] = num(f.val); if (!Object.keys(ov[f.scope]).length) delete ov[f.scope]; const w = {}; for (const p of f.weights.split(',')) { const [k, v] = p.split('=').map(x => x.trim()); if (k && v !== undefined) w[k] = num(v); } db.riskSettings = { ...(db.riskSettings || {}), overrides: ov, weights: { ...R.weights, ...w } }; log('Sửa ngưỡng riêng', f.scope + ' ' + f.key); commit('Đã lưu'); }); },
    'cash-set': () => { const C = db.cashSettings || {}; modal('Tiền gửi, thuế, điều kiện chia lợi nhuận', `<div class="fg">${field('deposits', 'Tiền gửi có kỳ hạn: mỗi dòng "ngân hàng : số tiền : ngày đáo hạn yyyy-mm-dd"', 'textarea', (C.deposits || []).map(d => [d.bank, d.amount, d.maturity].join(' : ')).join('\n'))}${field('taxRate', 'Thuế TNDN tạm tính (%)', 'number', C.taxRate ?? 20, { min: 0 })}${field('minCash', 'Tiền khả dụng tối thiểu phải giữ lại khi chia lợi nhuận', 'number', C.minCash ?? 0, { min: 0, step: 1e6 })}</div>`, f => { const deps = f.deposits.split('\n').map(x => x.trim()).filter(Boolean).map(x => { const [bank, amount, maturity] = x.split(':').map(y => y.trim()); return { bank, amount: num(amount), maturity }; }); db.cashSettings = { deposits: deps, taxRate: num(f.taxRate), minCash: num(f.minCash) }; log('Sửa cài đặt dòng tiền', deps.length + ' khoản tiền gửi'); commit('Đã lưu'); }); },
    'div-new': () => { const C = db.cashSettings || {}, cash = cashNow(), avail = cashSum(cash) - restricted().total; modal('Đề xuất chia lợi nhuận', `<p class="mute">Tiền khả dụng ${vnd(avail)} · giữ lại tối thiểu ${vnd(+C.minCash || 0)}.</p><div class="fg">${field('period', 'Kỳ chia', 'text', 'Năm ' + st.month.slice(0, 4))}${field('amount', 'Số tiền', 'number', '', { min: 1, step: 1e6 })}${field('payDate', 'Ngày dự kiến chi trả', 'date', addDays(T, 15))}${field('force', 'Vẫn duyệt dù không đạt điều kiện (giám đốc chịu trách nhiệm)', 'checkbox', false, { full: 1 })}</div>`, f => { const v = num(f.amount); if (v <= 0) return 'Nhập số tiền.'; const warn = []; if (avail - v < (+C.minCash || 0)) warn.push('làm tiền khả dụng còn ' + vnd(avail - v) + ' (dưới mức tối thiểu)'); if (!(f.force === true || f.force === 'on') && warn.length) return 'Cảnh báo: ' + warn.join('; ') + '. Tích ô "vẫn duyệt" nếu chấp nhận.'; const d = { id: nextId('CL-', db.dividends || [], 4), period: f.period, amount: v, payDate: f.payDate, status: 'Đã duyệt', approvedBy: who(), approvedAt: new Date().toISOString(), warn: warn.join('; ') }; db.dividends = (db.dividends || []).concat([d]); log('Duyệt chia lợi nhuận', d.id + ' · ' + vnd(v)); commit('Đã duyệt ' + d.id); }, 'Duyệt'); },
    'div-pay': () => { const d = db.dividends.find(x => x.id === id), left = (+d.amount || 0) - divPaid(d); modal('Chi trả lợi nhuận ' + d.id, `<div class="fg">${field('amt', 'Số tiền', 'number', left, { min: 1, step: 1000 })}${field('party', 'Thành viên nhận', 'text', '')}${accFields()}</div>`, f => { const v = num(f.amt); if (v <= 0 || v > left) return 'Số tiền không hợp lệ.'; db.ledger.push({ id: nextId('PC-', db.ledger.filter(x => String(x.id).startsWith('PC-'))), date: T, type: 'chi', amount: v, party: f.party || 'Thành viên góp vốn', cat: 'Chia lợi nhuận', note: 'Chia lợi nhuận ' + d.period, ref: 'div:' + d.id, method: f.account === 'Quỹ tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản', account: f.account, doc: f.doc.trim() }); if (divPaid(d) >= d.amount) d.status = 'Đã thanh toán'; log('Chi trả lợi nhuận', d.id + ' · ' + vnd(v)); commit('Đã ghi phiếu chi'); }); },
    'util-est': () => modal('Điện nước tạm tính', `<div class="fg">${field('unit', 'Căn', 'select', '', { options: db.units.filter(u => u.mode === 'Công ty thuê').map(u => opt(u.id, u.id)).join('') })}${field('m', 'Tháng', 'month', st.month)}${field('amount', 'Số tiền tạm tính', 'number', '', { min: 0, step: 10000 })}${field('note', 'Ghi chú (căn cứ tạm tính)', 'text', 'Ước theo bình quân 3 tháng')}</div><p class="mute" style="font-size:12px">Khi nhập chỉ số chính thức, số tạm tính tự được thay thế.</p>`, f => { if (db.utilities.some(r => r.unit === f.unit && r.m === f.m && !r.estimate)) return 'Đã có số chính thức.'; const id = 'DN-' + f.unit + '-' + f.m + '-TT'; db.utilities = db.utilities.filter(r => r.id !== id).concat([{ id, unit: f.unit, m: f.m, eStart: 0, eEnd: 0, ePrice: 0, wStart: 0, wEnd: 0, wPrice: 0, net: num(f.amount), estimate: true, note: f.note, due: N.monthEnd(f.m), paid: true }]); log('Điện nước tạm tính', id + ' · ' + vnd(num(f.amount))); commit('Đã lập số tạm tính'); }),
    'ns-tab': () => { st.filter.ns = id; render(); }, 'hh-tab': () => { st.filter.hh = id; render(); }, 'pr-comm': () => payCommModal(id),
    'cs-new': () => policyForm(), 'cs-edit': () => policyForm(id), 'cs-set': commSetForm,
    'hh-ok': () => { const e = db.commissions.find(x => x.id === id); if (!e || e.status !== 'Chờ duyệt') return; const to = N.nextOpen(db, e.month); if (to !== e.month) e.month = to; e.status = 'Đã duyệt'; e.approvedBy = who(); e.approvedAt = new Date().toISOString(); log('Duyệt hoa hồng', e.id + ' · ' + e.booking + ' · ' + vnd(e.amount)); commit('Đã duyệt ' + e.id + ' vào kỳ lương ' + fmtM(e.month)); },
    'hh-no': () => { const e = db.commissions.find(x => x.id === id); modal('Từ chối ' + e.id + '?', '<p>Booking ' + esc(e.booking) + ' · ' + esc(staffName(e.staff)) + ' · ' + vnd(e.amount) + '. Sản phẩm này sẽ không được tính hoa hồng nữa.</p>' + field('why', 'Lý do', 'text', ''), f => { if (!f.why.trim()) return 'Nhập lý do.'; e.status = 'Từ chối'; e.approvedBy = who(); e.approvedAt = new Date().toISOString(); e.reason = (e.reason || '') + ' · Từ chối: ' + f.why.trim(); log('Từ chối hoa hồng', e.id + ' · ' + f.why.trim()); commit('Đã từ chối ' + e.id); }, 'Từ chối'); },
    'hh-ok-all': () => { const pe = db.commissions.filter(e => e.status === 'Chờ duyệt'); modal('Duyệt ' + pe.length + ' khoản hoa hồng?', '<p>Tổng ' + vnd(pe.reduce((t, e) => t + e.amount, 0)) + '. Khoản thuộc kỳ lương đã chốt sẽ chuyển sang kỳ mở kế tiếp.</p>', () => { for (const e of pe) { e.month = N.nextOpen(db, e.month); e.status = 'Đã duyệt'; e.approvedBy = who(); e.approvedAt = new Date().toISOString(); } log('Duyệt hoa hồng', pe.length + ' khoản'); commit('Đã duyệt ' + pe.length + ' khoản'); }, 'Duyệt tất cả'); },
    'hh-xlsx': () => { const r = st._hh; xlsx('doanh-so-hoa-hong.xlsx', [{ name: 'Doanh số', rows: [[r.title], ['Nhân viên', 'Booking', 'Doanh số', 'Căn bán buôn', 'Căn bán lẻ', 'DT khách tự tìm', 'DT khách phân giao', 'HH dự kiến', 'HH đã duyệt', 'Đã thanh toán', 'Chưa thanh toán'], ...r.rows, bold(r.total)] }, { name: 'Sổ hoa hồng', rows: [['Mã', 'Booking', 'Nhân viên', 'Mảng', 'Căn', 'Kỳ lương', 'Loại', 'Lý do', 'Số tiền', 'Trạng thái', 'Người duyệt'], ...(db.commissions || []).map(e => [e.id, e.booking, staffName(e.staff), e.kind, e.unit, e.month, e.type, e.reason, e.amount, e.status, e.approvedBy || ''])] }]); }, 'pr-line': () => payLineForm(id), 'rate-edit': () => rateForm(id), 'rate-new': () => rateForm(), 'pay-settings': settingsForm,
    'pr-create': () => { const m = st.month; if (N.payrollOf(db, m)) return render(); const P = { id: 'PL-' + m, m, status: 'Nháp', lines: {}, history: [] }; payHist(P, 'Lập bảng lương'); db.payrolls = db.payrolls || []; db.payrolls.push(P); log('Lập bảng lương', P.id); commit('Đã lập bảng lương ' + fmtM(m)); },
    'pr-approve': () => { const P = N.payrollOf(db, st.month); const t = addUp(payRows(st.month)); modal('Duyệt bảng lương ' + fmtM(P.m) + '?', `<p>Tổng thu nhập <b>${vnd(t.gross)}</b>, thực lĩnh <b>${vnd(t.net)}</b>, tổng chi phí công ty <b>${vnd(t.cost)}</b>.</p><p class="mute">Sau khi duyệt mới được thanh toán và chốt. Muốn sửa phải trả về nháp.</p>`, () => { P.status = 'Đã duyệt'; P.approvedBy = who(); P.approvedAt = new Date().toISOString(); payHist(P, 'Duyệt bảng lương'); log('Duyệt bảng lương', P.id); commit('Đã duyệt ' + P.id); }, 'Duyệt'); },
    'pr-draft': () => { const P = N.payrollOf(db, st.month); P.status = 'Nháp'; payHist(P, 'Trả về nháp'); log('Trả bảng lương về nháp', P.id); commit('Đã trả về nháp'); },
    'pr-lock': () => { const P = N.payrollOf(db, st.month); modal('Chốt bảng lương ' + fmtM(P.m) + '?', '<p>Số liệu được cố định: sửa hồ sơ lương hay tỷ lệ bảo hiểm sau này không làm thay đổi tháng đã chốt. Báo cáo lãi lỗ, phân bổ, công nợ dùng số đã chốt.</p>', () => { const snap = {}; for (const s of db.staff.filter(x => N.staffActive(x, P.m))) snap[s.id] = N.payLine(db, s, P.m, P); P.snapshot = snap; P.status = 'Đã chốt'; P.lockedBy = who(); P.lockedAt = new Date().toISOString(); payHist(P, 'Chốt bảng lương'); log('Chốt bảng lương', P.id); commit('Đã chốt ' + P.id); }, 'Chốt'); },
    'pr-unlock': () => { const P = N.payrollOf(db, st.month); modal('Mở chốt bảng lương ' + fmtM(P.m) + '?', '<p>Bảng lương trở về nháp và được tính lại theo hồ sơ, tỷ lệ hiện hành. Các phiếu chi đã ghi vẫn giữ nguyên. Thao tác được ghi lịch sử.</p>' + field('why', 'Lý do mở chốt', 'text', ''), f => { if (!f.why.trim()) return 'Nhập lý do.'; P.status = 'Nháp'; delete P.snapshot; payHist(P, 'Mở chốt: ' + f.why.trim()); log('Mở chốt bảng lương', P.id + ' · ' + f.why.trim()); commit('Đã mở chốt ' + P.id); }, 'Mở chốt'); },
    'pr-xlsx': () => payrollXlsx(st.month),
    'rep-xlsx': () => { const r = st._rep; xlsx('bao-cao-luong.xlsx', [{ name: 'Báo cáo', rows: [[r.title], ['Nhóm', 'Lương thực tế', 'Phụ cấp', 'Hoa hồng', 'Thưởng KPI', 'Thưởng khác', 'Làm thêm', 'Tổng thu nhập', 'BH NV', 'Thuế TNCN', 'Khấu trừ', 'Thực lĩnh', 'Tạm ứng', 'Đã trả', 'Còn phải trả', 'BH công ty', 'Chi phí khác', 'Chi phí công ty'], ...r.rows, bold(r.total)] }]); },
    'pay-one': () => { const r = payRows(st.month).find(x => x.staff === id); payForm('Thanh toán lương ' + r.name, [{ id, name: r.name, left: r.left }], 'Lương'); },
    'pay-all': () => { const rs = payRows(st.month).filter(r => r.left > 0); if (!rs.length) return toast('Đã thanh toán đủ lương tháng ' + fmtM(st.month)); payForm('Thanh toán lương còn lại ' + fmtM(st.month), rs.map(r => ({ id: r.staff, name: r.name, left: r.left })), 'Lương'); },
    'adv-new': () => { const rs = payRows(st.month); modal('Tạm ứng lương ' + fmtM(st.month), `<div class="fg">${field('who', 'Nhân viên', 'select', '', { options: rs.map(r => opt(r.staff, r.name + ' · còn ' + money(r.left))).join('') })}</div>`, f => { const r = rs.find(x => x.staff === f.who); setTimeout(() => payForm('Tạm ứng lương ' + r.name, [{ id: r.staff, name: r.name, left: r.left }], 'Tạm ứng lương'), 0); }, 'Tiếp tục'); },
    'ins-pay': () => { const m = st.month, rs = N.payrollLines(db, m), left = rs.reduce((s, r) => s + r.eIns + r.cIns, 0) - insPaidOf(m); payForm('Nộp bảo hiểm tháng ' + fmtM(m), [{ id: '', name: 'Cơ quan BHXH', left }], 'Bảo hiểm'); },
    'team-pay': () => { const t = team(id), p = payables().find(x => x.party === t.name); modal('Thanh toán ' + t.name, `<p>Còn nợ: <b>${vnd(p.left)}</b></p><div class="fg">${field('amt', 'Số tiền', 'number', Math.max(0, p.left), { step: 1000 })}</div>`, f => { const v = num(f.amt); if (v <= 0) return 'Số tiền phải lớn hơn 0.'; db.ledger.push({ id: nextId('PC-', db.ledger), date: T, type: 'chi', amount: v, party: t.name, cat: id === 'GL' ? 'Giặt là' : 'Thuê ngoài', note: 'Thanh toán đối soát', ref: 'team:' + id, method: 'Chuyển khoản' }); log('Trả đội thuê ngoài', t.name + ' · ' + vnd(v)); commit('Đã ghi thanh toán ' + t.name); }); },
    'stock-in': receiptForm, issue: issueForm, 'laundry-new': laundryForm, 'util-new': utilForm,
    'util-pay': () => { const r = db.utilities.find(x => x.id === id); r.paid = true; r.paidAt = T; db.ledger.push({ id: nextId('PC-', db.ledger), date: T, type: 'chi', amount: N.utilAmount(r), party: 'EVN / nước / mạng', cat: 'Điện nước', note: 'Điện nước ' + r.unit + ' kỳ ' + fmtM(r.m), ref: r.id, method: 'Chuyển khoản' }); log('Trả điện nước', r.id); commit('Đã ghi trả điện nước ' + r.unit); },
    'ds-open': () => statementOpen(id), 'cust-new': custForm, 'ledger-new': ledgerForm,
    csv: () => { const m = st.month; const rows = [['Căn', 'Hình thức', 'Doanh thu', 'Lợi nhuận/đóng góp', 'Công suất']].concat(db.units.map(u => { const r = pl(u.id, m); return [u.id, u.mode, Math.round(r.revenue), Math.round(r.profit), r.occ + '/' + r.dim]; })); download('bao-cao-' + m + '.csv', '﻿' + rows.map(r => r.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n'), 'text/csv'); },
    export: () => download('nestar-erp-' + T + '.json', JSON.stringify(db), 'application/json'),
    pw: () => passwordForm(false), 'user-new': () => userForm(), 'user-edit': () => userForm(id),
    logout: async () => { try { await syncing; await api('POST', '/api/logout'); } catch (_) {} location.reload(); },
    wipe: async () => { let pv; try { pv = await api('POST', '/api/wipe', { dry: true }); } catch (e) { return toast(e.message, true); }
      const NAMES = { bookings: 'booking', jobs: 'phiếu việc', staff: 'nhân viên', owners: 'chủ nhà', customers: 'khách / CTV', units: 'căn', contracts: 'hợp đồng thuê', ownerContracts: 'hợp đồng vận hành', ledger: 'phiếu thu chi', issues: 'phiếu cấp vật tư', laundry: 'phiếu giặt', stockIn: 'phiếu nhập kho', utilities: 'kỳ điện nước', statements: 'kỳ đối soát', payrolls: 'bảng lương', unitAssets: 'tài sản trong căn', assetMoves: 'chứng từ tài sản', claims: 'phiếu bồi thường', commissions: 'bút toán hoa hồng', ticketContracts: 'hợp đồng vé', ticketLots: 'lô vé' };
      modal('Xoá dữ liệu mẫu, bắt đầu dùng thật', `<p>Chỉ xoá dữ liệu mẫu chưa ai sửa và các bản ghi ghi chữ "(mẫu)". Dữ liệu bạn đã nhập hoặc đã sửa, danh mục giá, tài khoản, cài đặt được giữ nguyên. Máy chủ vẫn còn bản sao lưu đêm trước.</p>
        ${table([{ h: 'Sẽ xoá' }, { h: 'Số bản ghi', n: 1 }], Object.entries(pv.counts).map(([k, v]) => [esc(NAMES[k] || k), v]), { stack: false, empty: 'Không còn dữ liệu mẫu.' })}
        <p class="mute" style="font-size:13px">Giữ lại: ${pv.kept.bookings} booking · nhân viên: ${esc(pv.kept.staff.join(', ') || 'không')} · căn: ${esc(pv.kept.units.join(', ') || 'không')} · chủ nhà: ${esc(pv.kept.owners.join(', ') || 'không')}</p>` + field('confirm', 'Gõ XOA DU LIEU MAU để xác nhận', 'text', ''), async f => { try { await api('POST', '/api/wipe', { confirm: f.confirm.trim() }); stale = true; toast('Đã xoá dữ liệu mẫu. Bắt đầu nhập dữ liệu thật.', true); } catch (e) { return e.message; } }, 'Xoá dữ liệu mẫu'); },
    reset: () => modal('Đặt lại dữ liệu mẫu?', '<p>Mọi thay đổi bạn đã nhập trên trình duyệt này sẽ mất và không khôi phục được (trừ khi đã sao lưu).</p>', () => { db = N.reset(); commit('Đã đặt lại dữ liệu mẫu'); }, 'Đặt lại')
  };
  if (A[a]) { e.preventDefault(); A[a](); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.asg) { const j = db.jobs.find(x => x.id === t.dataset.asg); Object.assign(j, parseAsg(t.value)); log('Giao việc', j.id + ' → ' + asgLabel(j)); commit('Đã giao ' + j.unit + ' · ' + j.type + ' cho ' + asgLabel(j)); return; }
  const map = { bks: () => { st.filter.bk = { ...(st.filter.bk || {}), s: t.value }; }, dpDate: () => { st.filter.dpDate = t.value; }, pm: () => { st.filter.pm = t.value; }, cnOwner: () => { st.filter.cnOwner = t.value; st.filter.cnUnit = ''; }, cnUnit: () => { st.filter.cnUnit = t.value; }, ctvSel: () => { st.filter.ctv = t.value; }, tcType: () => { st.filter.tc = t.value; }, rp: () => { st.filter.rp = t.value; }, rg: () => { st.filter.rg = t.value; }, ry: () => { st.filter.ry = t.value; }, rq: () => { st.filter.rq = t.value; }, hp: () => { st.filter.hp = t.value; }, hy: () => { st.filter.hy = t.value; }, hq: () => { st.filter.hq = t.value; }, tsg: () => { st.filter.tsg = t.value; }, khg: () => { st.filter.khg = t.value; }, rku: () => { st.filter.rku = t.value; }, lsa: () => { st.filter.lsa = t.value; }, lsb: () => { st.filter.lsb = t.value; }, exType: () => { st.filter.exType = t.value; }, vgd: () => { st.filter.vgd = t.value; }, vgx: () => { st.filter.vgx = t.value; }, tvm: () => { st.filter.tvm = t.value; }, ptg: () => { st.filter.ptg = t.value; }, ptb: () => { st.filter.ptb = t.value; }, kot: () => { st.filter.kot = t.value; }, kpl: () => { st.filter.kpl = t.value; }, kpa: () => { st.filter.kpa = t.value; }, kbp: () => { st.filter.kbp = t.value; }, krp: () => { st.filter.krp = t.value; }, kru: () => { st.filter.kru = t.value; }, rkp: () => { st.filter.rkp = t.value; }, rka: () => { st.filter.rka = t.value; }, rkb: () => { st.filter.rkb = t.value; }, rkt: () => { st.filter.rkt = t.value; }, rkbd: () => { st.filter.rkbd = t.value; }, fch: () => { st.filter.fch = t.value; }, fcu: () => { st.filter.fcu = t.value; }, fcOcc: () => { st.filter.fcOcc = t.value; }, fcPrice: () => { st.filter.fcPrice = t.value; }, fcCost: () => { st.filter.fcCost = t.value; }, tsu: () => { st.filter.tsu = t.value; }, dp: () => { st.filter.dp = t.value; }, dy: () => { st.filter.dy = t.value; }, dq: () => { st.filter.dq = t.value; }, du: () => { st.filter.du = t.value; }, do: () => { st.filter.do = t.value; } };
  if (map[t.id]) { map[t.id](); render(); }
  if (t.id === 'assetCsv' && t.files[0]) { const fr = new FileReader(); fr.onload = () => { const lines = String(fr.result).replace(/^\uFEFF/, '').split(/\r?\n/).filter(x => x.trim()); const sep = (lines[0] || '').includes(';') ? ';' : ','; const arr = (db.assets && db.assets.length) ? db.assets : JSON.parse(JSON.stringify(N.ASSET_DEFAULT)); let n = 0;
    for (const ln of lines) { const c = ln.split(sep).map(x => x.replace(/^"|"$/g, '').trim()); if (!c[1] || /^(mã|ma|id)$/i.test(c[0])) continue; const id = c[0] || nextId('TS-', arr, 3), k = arr.findIndex(a => a.id === id || a.name.toLowerCase() === c[1].toLowerCase()), lp = num(c[5]), dp = c[6] !== undefined && c[6] !== '' ? num(c[6]) : Math.round(lp / 2 / 1000) * 1000;
      const old = k >= 0 ? arr[k] : null, rec = { ...(old || { repairMode: 'Theo chi phí sửa chữa thực tế', active: true }), id: old ? old.id : id, name: c[1], group: N.ASSET_GROUPS.includes(c[2]) ? c[2] : (old ? old.group : 'Thiết bị và đồ dùng khác'), unit: c[3] || 'Chiếc', cost: num(c[4]), lostPrice: lp, damagePrice: dp, from: T };
      if (old && (+old.lostPrice !== lp || +old.damagePrice !== dp)) rec.history = (old.history || []).concat([{ at: new Date().toISOString(), user: who(), from: +old.lostPrice, to: lp }]); if (k >= 0) arr[k] = rec; else arr.push(rec); n++; }
    db.assets = arr; log('Nhập bảng giá đền bù', t.files[0].name + ' · ' + n + ' dòng'); commit('Đã nhập ' + n + ' dòng'); }; fr.readAsText(t.files[0]); }
  if (t.id === 'exFile' && t.files[0]) { exUpload(t.files[0]); t.value = ''; }
  if (t.id === 'docFile' && t.files[0]) { docUpload(t.files[0]); t.value = ''; }
  if (t.id === 'importFile' && t.files[0]) { const fr = new FileReader(); fr.onload = () => { try { const d = JSON.parse(fr.result); if (!d.units || !d.bookings) throw 0; db = d; log('Khôi phục dữ liệu', t.files[0].name); commit('Đã khôi phục dữ liệu'); } catch (_) { toast('File không hợp lệ.'); } }; fr.readAsText(t.files[0]); }
});
let qT; document.addEventListener('input', e => { if (e.target.id === 'bkq') { clearTimeout(qT); const v = e.target.value; qT = setTimeout(() => { st.filter.bk = { ...(st.filter.bk || {}), q: v }; render(); const i = $('bkq'); i.focus(); i.setSelectionRange(v.length, v.length); }, 300); } });
function download(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

// ---------- Nhận đơn từ web bán hàng ----------
const q = API ? [] : N.webQueue();
if (q.length) {
  let n = 0;
  for (const o of q) {
    if (db.bookings.some(b => b.webId === o.id)) continue;
    const items = [];
    if (o.unit) { const u = U(o.unit); if (u.id) { const qs = N.quoteStay(db, u, o.from, o.to, 'le'); items.push({ kind: 'room', unit: u.id, from: o.from, to: o.to, nights: qs.nights, amount: qs.total }); } }
    if (o.product && o.qty) { const lot = N.pickLot(db, o.product, o.qty, o.tdate); items.push({ kind: 'ticket', product: o.product, date: o.tdate, qty: o.qty, price: N.ticketPrice(db, o.product, 'le'), amount: o.qty * N.ticketPrice(db, o.product, 'le'), lot: lot?.id || '' }); }
    if (!items.length) continue;
    const r = items.find(i => i.kind === 'room'), ov = r && N.overlap(db, r.unit, r.from, r.to);
    db.bookings.push({ id: nextId('BK-', db.bookings, 6), webId: o.id, customer: 'KH001', guest: o.name, phone: o.phone, group: 'le', source: 'Website', items, payments: [], status: 'Báo giá', createdAt: (o.at || T).slice(0, 10), note: (o.note || '') + (ov ? ' · CẢNH BÁO: trùng lịch với ' + ov.id : '') + (o.email ? ' · ' + o.email : ''), commission: 0 });
    n++;
  }
  N.clearWeb();
  if (n) { log('Nhận đơn từ website', n + ' đơn ở trạng thái Báo giá'); N.save(db); setTimeout(() => toast('Đã nhận ' + n + ' đơn mới từ website (trạng thái Báo giá).'), 400); }
}

function loginView(msg) {
  me = null; let w = $('login'); if (!w) { w = document.createElement('div'); w.id = 'login'; document.body.appendChild(w); }
  w.innerHTML = `<form class="lcard" id="lf" novalidate><b class="lb"><img src="logo.svg" alt="Vịnh Travel"></b><p class="mute" style="margin:8px 0 18px">NESTAR ERP · Đăng nhập hệ thống quản trị</p>
    <div class="fg" style="grid-template-columns:1fr">${field('username', 'Tên đăng nhập', 'text', '', { req: 1 })}${field('password', 'Mật khẩu', 'password', '', { req: 1 })}</div>
    <div class="err" id="lerr" style="padding:8px 0;min-height:1.5em">${esc(msg || '')}</div><button class="btn" style="width:100%;min-height:46px" id="lbtn">Đăng nhập</button>
    <p class="mute" style="font-size:12px;margin:14px 0 0">Quên mật khẩu: liên hệ giám đốc để đặt lại. <a href="https://vinhtravel.vn/">Về website</a></p></form>`;
  w.hidden = false; w.querySelector('[name=username]').setAttribute('autocomplete', 'username'); w.querySelector('[name=password]').setAttribute('autocomplete', 'current-password');
  $('lf').onsubmit = async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); $('lbtn').disabled = true; $('lbtn').textContent = 'Đang đăng nhập…';
    try { await api('POST', '/api/login', { username: f.username, password: f.password }); w.hidden = true; await boot(); } catch (err) { $('lerr').textContent = err.message; $('lbtn').disabled = false; $('lbtn').textContent = 'Đăng nhập'; } };
  setTimeout(() => w.querySelector('input').focus(), 30);
}
async function boot() {
  if (!API) { topbar(); render(); return; }
  document.querySelector('.demo').innerHTML = 'Hệ thống thật — dữ liệu dùng chung, mọi thay đổi được ghi nhật ký. <a href="https://vinhtravel.vn/">Website vinhtravel.vn</a>';
  if (!MENU[4][1].some(x => x[0] === 'tai-khoan')) { const t = ['tai-khoan', 'Tài khoản người dùng', 'gd']; MENU[4][1].unshift(t); ALL.push(t); }
  try { await reload(); } catch (e) { if (!e.silent) loginView(e.message); return; }
  st.role = me.role; st.who = me.link || '';
  if ($('login')) $('login').hidden = true;
  topbar(); render();
  if (me.must_change) passwordForm(true);
}
boot();
})();
