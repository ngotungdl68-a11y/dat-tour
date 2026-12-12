/* NESTAR ERP — lõi dữ liệu và tính toán (dùng chung cho ERP demo và web bán hàng).
   Số liệu, đơn giá, tỷ lệ là MINH HỌA theo tài liệu thiết kế, chưa phải chính sách chính thức. */
(function (W) {
  'use strict';
  const KEY = 'nestar-erp-v1', WEBQ = 'nestar-web-bookings';

  // ---------- Ngày tháng (chuỗi YYYY-MM-DD, tính theo UTC để không lệch múi giờ) ----------
  const D = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const S = t => new Date(t).toISOString().slice(0, 10);
  const addDays = (s, n) => S(D(s) + n * 864e5);
  const diff = (a, b) => Math.round((D(b) - D(a)) / 864e5);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const ym = s => s.slice(0, 7);
  const daysInMonth = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
  const monthStart = m => m + '-01', monthEnd = m => m + '-' + String(daysInMonth(m)).padStart(2, '0');
  const addMonths = (s, n) => { const [y, m, d] = s.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); const dim = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); return S(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d, dim))); };
  const dow = s => new Date(D(s)).getUTCDay();
  const fmtD = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
  const fmtM = m => m.slice(5, 7) + '/' + m.slice(0, 4);
  const money = n => Math.round(Number(n) || 0).toLocaleString('vi-VN');
  const vnd = n => money(n) + ' ₫';
  const tr = n => (Math.round((Number(n) || 0) / 1e5) / 10).toLocaleString('vi-VN') + ' tr';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Giá bán ----------
  const TYPE_MULT = { 'Studio': 1, '1PN': 1.25, '2PN': 1.7, '3PN': 2.2, 'Villa': 4.5 };
  const COEF = { 'Studio': 1, '1PN': 1.3, '2PN': 2, '3PN': 2.5, 'Villa': 4 };
  const PEAK = [['12-24', '12-31'], ['01-01', '01-01'], ['04-28', '05-04'], ['06-01', '08-31'], ['09-01', '09-02']];
  const isPeak = s => PEAK.some(([a, b]) => s.slice(5) >= a && s.slice(5) <= b);
  const isWeekend = s => { const w = dow(s); return w === 5 || w === 6; }; // đêm thứ 6, thứ 7
  function nightPrice(db, unit, date, group) {
    const g = db.priceGroups.find(x => x.id === group) || db.priceGroups[0];
    const base = (isPeak(date) ? g.high : g.low)[isWeekend(date) ? 1 : 0];
    return Math.round(base * (TYPE_MULT[unit.type] || 1) / 10000) * 10000;
  }
  function floorPrice(db, unit, date) { return Math.round(nightPrice(db, unit, date, 'dt') * 0.9 / 10000) * 10000; }
  function quoteStay(db, unit, from, to, group) {
    const nights = []; for (let d = from; d < to; d = addDays(d, 1)) nights.push({ d, p: nightPrice(db, unit, d, group) });
    return { nights, total: nights.reduce((s, n) => s + n.p, 0) };
  }
  const ticketPrice = (db, prod, group) => (db.ticketProducts.find(p => p.id === prod) || {}).prices?.[group] || 0;

  // ---------- Phân bổ giá vốn hợp đồng thuê theo ngày ----------
  // Chia theo kỳ thuê: mỗi kỳ = từ ngày bắt đầu đến trước ngày đó của tháng sau; giá kỳ chia đều cho số ngày,
  // ngày cuối kỳ nhận phần làm tròn để tổng khớp hợp đồng. Kỳ cuối lẻ ngày thì tính theo tỷ lệ.
  function allocate(c) {
    const days = []; let p = c.start;
    while (p <= c.end) {
      const next = addMonths(p, 1), pEnd = addDays(next, -1), len = diff(p, next);
      const last = pEnd > c.end ? c.end : pEnd, n = diff(p, last) + 1;
      const amount = Math.round(c.monthly * n / len), daily = Math.round(amount / n);
      for (let i = 0; i < n; i++) days.push({ d: addDays(p, i), v: i === n - 1 ? amount - daily * (n - 1) : daily });
      p = next;
    }
    return days;
  }
  const contractValue = c => allocate(c).reduce((s, x) => s + x.v, 0);
  function allocByMonth(c) {
    const m = {}; for (const x of allocate(c)) { const k = ym(x.d); (m[k] = m[k] || { days: 0, v: 0 }); m[k].days++; m[k].v += x.v; }
    return Object.entries(m).map(([k, o]) => ({ m: k, days: o.days, v: o.v, perDay: o.v / o.days }));
  }
  const allocUpTo = (c, d) => { let v = 0, n = 0; for (const x of allocate(c)) if (x.d <= d) { v += x.v; n++; } return { v, n }; };
  const allocInMonth = (c, m) => allocate(c).filter(x => ym(x.d) === m).reduce((s, x) => s + x.v, 0);

  // ---------- Booking ----------
  const bkTotal = b => b.items.reduce((s, i) => s + i.amount, 0) + (b.surcharge || 0);
  const bkPaid = b => (b.payments || []).reduce((s, p) => s + p.amount, 0);
  const ACTIVE = ['Giữ chỗ', 'Chờ thanh toán', 'Xác nhận', 'Đang sử dụng', 'Hoàn thành'];
  const isActive = b => ACTIVE.includes(b.status);
  function overlap(db, unitId, from, to, exceptId) {
    return db.bookings.find(b => b.id !== exceptId && isActive(b) && b.items.some(i => i.kind === 'room' && i.unit === unitId && i.from < to && from < i.to));
  }
  // Doanh thu phòng theo đêm trong tháng m (đêm thuộc tháng của ngày ở)
  function roomNights(db, filter) {
    const out = [];
    for (const b of db.bookings) if (isActive(b)) for (const i of b.items) if (i.kind === 'room' && (!filter.unit || i.unit === filter.unit))
      i.nights.forEach(n => { if (!filter.m || ym(n.d) === filter.m) out.push({ b, i, d: n.d, p: n.p }); });
    return out;
  }
  // Tồn vé: nhận - đã bán (gán theo lô hạn gần trước)
  function ticketStock(db) {
    const sold = {}; for (const b of db.bookings) if (isActive(b)) for (const i of b.items) if (i.kind === 'ticket') sold[i.lot] = (sold[i.lot] || 0) + i.qty;
    return db.ticketLots.map(l => ({ ...l, sold: sold[l.id] || 0, avail: l.received - (sold[l.id] || 0) }));
  }
  function pickLot(db, product, qty, date) {
    return ticketStock(db).filter(l => l.product === product && l.avail >= qty && l.expiry >= (date || today())).sort((a, b) => a.expiry.localeCompare(b.expiry))[0];
  }

  // ---------- Dịch vụ vận hành ----------
  const svcKey = (job, unit) => job.type === 'Dọn phòng' ? 'Dọn ' + unit.type : job.type;
  const teamCost = (db, job) => { if (job.source !== 'team') return 0; const t = db.teams.find(x => x.id === job.team); const u = db.units.find(x => x.id === job.unit); return t?.prices?.[svcKey(job, u)] || 0; };
  const ownerFee = (db, job) => { const u = db.units.find(x => x.id === job.unit); if (!u || u.mode !== 'Nhận vận hành') return 0; return db.ownerPrices[svcKey(job, u)] || 0; };
  const DONE = ['Hoàn thành', 'Nghiệm thu'];



  // ---------- Hoa hồng bán hàng ----------
  // Mức, cách tính, điều kiện đều lấy từ dữ liệu (cài đặt được); dưới đây chỉ là mặc định ban đầu.
  const LEAD = { 'tu-tim': 'Khách lẻ do nhân viên tự tìm, chốt', 'phan-giao': 'Khách lẻ công ty phân giao', ctv: 'Cộng tác viên, đại lý', buon: 'Bán buôn, đối tác' };
  const CMETHOD = { unit: 'Theo căn', night: 'Theo đêm phòng', booking: 'Theo booking', ticket: 'Theo số vé', pctRevenue: '% doanh thu', pctProfit: '% lợi nhuận gộp' };
  const CPRODUCT = { '*': 'Mọi sản phẩm', room: 'Phòng', ticket: 'Vé du thuyền', other: 'Dịch vụ khác' };
  const COMM_DEFAULT = [
    { id: 'CS-01', name: 'Bán buôn, đối tác: không hưởng', lead: 'buon', product: '*', staff: '*', method: 'unit', rate: 0, from: '2026-01-01', to: '', active: true },
    { id: 'CS-02', name: 'Bán cho CTV, đại lý: không hưởng', lead: 'ctv', product: '*', staff: '*', method: 'unit', rate: 0, from: '2026-01-01', to: '', active: true },
    { id: 'CS-03', name: 'Nhân viên tự tìm, chốt khách lẻ: 50.000đ/căn', lead: 'tu-tim', product: 'room', staff: '*', method: 'unit', rate: 50000, from: '2026-01-01', to: '', active: true },
    { id: 'CS-04', name: 'Khách công ty phân giao (cài đặt riêng)', lead: 'phan-giao', product: '*', staff: '*', method: 'unit', rate: 0, from: '2026-01-01', to: '', active: true }];
  const COMM_SET_DEFAULT = { requirePaid: true, requireUsed: true, cancelKeep: false, startMonth: '' };
  // startMonth: chỉ tính hoa hồng cho sản phẩm sử dụng từ tháng này (mặc định tháng bắt đầu dùng phần mềm), tránh truy thu booking cũ
  const commSettings = db => { const o = { ...COMM_SET_DEFAULT, ...(db.commissionSettings || {}) }; if (!o.startMonth) o.startMonth = ym(db.seededAt || today()); return o; };
  const policiesOf = db => (db.commissionPolicies && db.commissionPolicies.length ? db.commissionPolicies : COMM_DEFAULT);
  const leadOf = (db, b) => b.lead || (b.group === 'ctv' ? 'ctv' : b.group === 'dt' ? 'buon' : b.seller ? 'tu-tim' : 'phan-giao');
  const itemKind = i => i.kind === 'room' ? 'room' : i.kind === 'ticket' ? 'ticket' : 'other';
  const itemEnd = i => i.kind === 'room' ? i.to : (i.date || i.to || i.from);
  function policyFor(db, b, i) {
    const d = b.createdAt || itemEnd(i), lead = leadOf(db, b), k = itemKind(i), ut = i.unit ? (db.units.find(u => u.id === i.unit) || {}).type : '';
    const c = policiesOf(db).filter(p => p.active !== false && (!p.from || p.from <= d) && (!p.to || p.to >= d) && (p.lead === '*' || p.lead === lead) && (p.product === '*' || p.product === k) && (!p.staff || p.staff === '*' || p.staff === b.seller) && (!p.unitType || p.unitType === '*' || p.unitType === ut));
    const sc = p => (p.staff && p.staff !== '*' ? 8 : 0) + (p.product !== '*' ? 4 : 0) + (p.unitType && p.unitType !== '*' ? 2 : 0) + (p.lead !== '*' ? 1 : 0);
    return c.sort((a, b2) => sc(b2) - sc(a) || String(b2.from || '').localeCompare(String(a.from || '')))[0] || null;
  }
  // Doanh thu, giá vốn trực tiếp của từng sản phẩm trong booking (phần thuộc công ty), dùng cho % lợi nhuận và báo cáo lợi nhuận booking.
  function itemProfit(db, b, i) {
    if (i.kind === 'ticket') { const lot = db.ticketLots.find(l => l.id === i.lot); const cost = (lot ? lot.cost : 0) * (i.qty || 0); return { revenue: i.amount, cost, profit: i.amount - cost }; }
    if (i.kind === 'room') {
      const u = db.units.find(x => x.id === i.unit) || {}, n = (i.nights || []).length || diff(i.from, i.to);
      if (u.mode === 'Công ty thuê') { let cost = 0; for (const nt of (i.nights && i.nights.length ? i.nights : [{ d: i.from }])) { const m = ym(nt.d); cost += db.contracts.filter(c => c.unit === i.unit).reduce((t, c) => t + allocInMonth(c, m), 0) / daysInMonth(m) * (i.nights && i.nights.length ? 1 : n); } cost = Math.round(cost); return { revenue: i.amount, cost, profit: i.amount - cost }; }
      const oc = db.ownerContracts.find(c => c.unit === i.unit); const fee = Math.round(i.amount * (oc ? oc.rate : 0)); return { revenue: fee, cost: 0, profit: fee, gross: i.amount };
    }
    return { revenue: i.amount || 0, cost: 0, profit: i.amount || 0 };
  }
  // Hoa hồng tính theo chính sách cho từng sản phẩm của booking (chưa xét điều kiện hưởng).
  function commCalc(db, b) {
    const out = []; if (!b.seller) return out; let bookingDone = false;
    b.items.forEach((i, k) => {
      const p = policyFor(db, b, i), n = i.kind === 'room' ? ((i.nights || []).length || diff(i.from, i.to)) : 0;
      let base = 0; if (p) { const r = +p.rate || 0;
        base = p.method === 'unit' ? (i.kind === 'room' ? r : 0) : p.method === 'night' ? r * n : p.method === 'ticket' ? (i.kind === 'ticket' ? r * (i.qty || 0) : 0) : p.method === 'booking' ? (bookingDone ? 0 : (bookingDone = true, r)) : p.method === 'pctRevenue' ? i.amount * r / 100 : p.method === 'pctProfit' ? Math.max(0, itemProfit(db, b, i).profit) * r / 100 : 0; }
      out.push({ k, key: b.id + '#' + k + '#' + b.seller, staff: b.seller, kind: itemKind(i), unit: i.unit || '', product: i.product || '', nights: n, qty: i.qty || 0, policy: p ? p.id : '', policyName: p ? p.name : 'Không có chính sách phù hợp', method: p ? p.method : '', rate: p ? +p.rate || 0 : 0, amount: Math.round(base), end: itemEnd(i) });
    });
    if (b.commOverride != null && b.commOverride !== '' && out.length) { // mức hoa hồng giám đốc duyệt riêng cho booking: chia theo giá trị sản phẩm
      const tot = +b.commOverride || 0, sum = b.items.reduce((t, i) => t + (i.amount || 0), 0) || 1; let left = tot;
      out.forEach((o, j) => { o.amount = j === out.length - 1 ? left : Math.round(tot * (b.items[o.k].amount || 0) / sum); left -= o.amount; o.policy = 'RIENG'; o.policyName = 'Mức duyệt riêng cho booking'; });
    }
    return out;
  }
  function commEligible(db, b, line) {
    const S = commSettings(db), paid = bkPaid(b), tot = bkTotal(b);
    if (['Hủy', 'Hoàn tiền'].includes(b.status)) return !!S.cancelKeep && b.status === 'Hủy' && paid > 0;
    if (!['Xác nhận', 'Đang sử dụng', 'Hoàn thành'].includes(b.status)) return false;
    if (S.requirePaid && paid < tot) return false;
    if (S.requireUsed && line.end > today()) return false;
    return true;
  }
  const commEntries = db => db.commissions || [];
  const locked = (db, m) => (payrollOf(db, m) || {}).status === 'Đã chốt';
  const nextOpen = (db, m) => { let x = m; for (let i = 0; i < 36 && locked(db, x); i++) x = ym(addMonths(x + '-01', 1)); return x; };
  // Đối chiếu: so hoa hồng đủ điều kiện với sổ hoa hồng, sinh bút toán ghi nhận / điều chỉnh. Không sửa bút toán cũ.
  function commReconcile(db, by) {
    const exp = {}, meta = {}, skip = new Set(), S = commSettings(db);
    for (const b of db.bookings) for (const l of commCalc(db, b)) { if (ym(l.end) < S.startMonth) { skip.add(l.key); continue; } const ok = commEligible(db, b, l); exp[l.key] = ok ? l.amount : 0; meta[l.key] = { b, l }; }
    const rec = {}, blocked = new Set(), last = {};
    for (const e of commEntries(db)) { if (e.status === 'Từ chối') { blocked.add(e.key); continue; } rec[e.key] = (rec[e.key] || 0) + e.amount; last[e.key] = e; }
    const add = [], ids = commEntries(db).map(e => +String(e.id).replace(/\D/g, '') || 0); let n = ids.length ? Math.max(...ids) : 0;
    for (const key of new Set([...Object.keys(exp), ...Object.keys(rec)])) {
      if (skip.has(key)) continue;
      const want = blocked.has(key) ? 0 : (exp[key] || 0), d = want - (rec[key] || 0); if (!d) continue;
      const mt = meta[key], src = mt ? mt.l : last[key], b = mt ? mt.b : db.bookings.find(x => x.id === key.split('#')[0]);
      const m0 = d > 0 && mt ? ym(mt.l.end) : ym(today());
      add.push({ id: 'HH-' + String(++n).padStart(5, '0'), key, booking: key.split('#')[0], item: +key.split('#')[1], staff: key.split('#')[2], kind: src.kind, unit: src.unit || '', product: src.product || '', policy: src.policy || '', amount: d, month: nextOpen(db, d > 0 ? m0 : (last[key] ? (ym(today()) > last[key].month ? ym(today()) : last[key].month) : m0)),
        type: rec[key] ? 'Điều chỉnh' : 'Ghi nhận', status: d < 0 ? 'Đã duyệt' : 'Chờ duyệt', reason: d < 0 ? (b && ['Hủy', 'Hoàn tiền'].includes(b.status) ? 'Booking hủy / hoàn tiền' : 'Booking thay đổi') + ', tự giảm' : (rec[key] ? 'Booking thay đổi, tăng thêm' : 'Đủ điều kiện hưởng'),
        createdAt: new Date().toISOString(), createdBy: by || 'Hệ thống', approvedBy: d < 0 ? 'Hệ thống' : '', approvedAt: d < 0 ? new Date().toISOString() : '' });
    }
    return add;
  }
  // Hoa hồng đã duyệt của một nhân viên trong kỳ lương, tách phòng / vé / dịch vụ khác.
  function commOf(db, staffId, m) {
    const o = { room: 0, ticket: 0, other: 0, total: 0, list: [] };
    for (const e of commEntries(db)) if (e.status === 'Đã duyệt' && e.staff === staffId && e.month === m) { o[e.kind in o ? e.kind : 'other'] += e.amount; o.total += e.amount; o.list.push(e); }
    return o;
  }
  const commApproved = (db, m, f) => commEntries(db).filter(e => e.status === 'Đã duyệt' && e.month === m && (!f || f(e))).reduce((t, e) => t + e.amount, 0);

  // ---------- Tiền lương, bảo hiểm, thuế TNCN ----------
  // Mọi tỷ lệ, mức trần, giảm trừ, biểu thuế lấy từ dữ liệu (cài đặt được), các giá trị dưới đây chỉ là mặc định ban đầu.
  const PAY_DEFAULT = { stdDays: 26, personal: 15500000, dependent: 6200000, brackets: [[10000000, 5], [30000000, 10], [60000000, 20], [100000000, 30], [0, 35]], payDay: 5, insDueMonths: 1 };
  const RATES_DEFAULT = [
    { id: 'BH-2026-01', from: '2026-01-01', to: '2026-06-30', capBase: 46800000, capUnemp: 106200000, company: { bhxh: 17.5, bhyt: 3, bhtn: 1, other: 0 }, employee: { bhxh: 8, bhyt: 1.5, bhtn: 1 }, note: 'Lương cơ sở 2,34 triệu; trần BHTN = 20 × lương tối thiểu vùng I 5,31 triệu' },
    { id: 'BH-2026-07', from: '2026-07-01', to: '', capBase: 50600000, capUnemp: 106200000, company: { bhxh: 17.5, bhyt: 3, bhtn: 1, other: 0 }, employee: { bhxh: 8, bhyt: 1.5, bhtn: 1 }, note: 'Lương cơ sở 2,53 triệu (NĐ 161/2026); trần BHTN theo vùng I' }];
  const paySettings = db => ({ ...PAY_DEFAULT, ...(db.payrollSettings || {}) });
  const ratesOf = db => (db.insuranceRates && db.insuranceRates.length ? db.insuranceRates : RATES_DEFAULT);
  function rateFor(db, m) {
    const d = m + '-01', rs = ratesOf(db);
    return rs.filter(r => r.from <= d && (!r.to || r.to >= d)).sort((a, b) => b.from.localeCompare(a.from))[0] || rs.slice().sort((a, b) => b.from.localeCompare(a.from))[0];
  }
  function pitTax(taxable, S) {
    if (taxable <= 0) return 0; let t = 0, prev = 0;
    for (const [lim, rate] of S.brackets) { const top = +lim > 0 ? +lim : Infinity; if (taxable > prev) t += (Math.min(taxable, top) - prev) * rate / 100; prev = top; if (taxable <= top) break; }
    return Math.round(t);
  }
  const insActive = (s, m) => s.insStatus === 'Tham gia' && (!s.insFrom || s.insFrom <= monthEnd(m)) && (!s.insTo || s.insTo >= m + '-01');
  const staffActive = (s, m) => (!s.joinDate || s.joinDate <= monthEnd(m)) && (!s.leaveDate || s.leaveDate >= m + '-01') && s.active !== false;
  const payrollOf = (db, m) => (db.payrolls || []).find(p => p.m === m);
  const hasProfile = s => s.baseSalary != null;
  const num0 = v => (v === '' || v == null || isNaN(+v)) ? 0 : +v;
  // Tính một dòng bảng lương. Kỳ đã chốt trả về số đã lưu, không tính lại theo hồ sơ mới.
  function payLine(db, s, m, P) {
    if (P && P.status === 'Đã chốt' && P.snapshot && P.snapshot[s.id]) return P.snapshot[s.id];
    const S = paySettings(db), R = rateFor(db, m), L = (P && P.lines && P.lines[s.id]) || {};
    const std = +S.stdDays || 26, days = L.days != null && L.days !== '' ? +L.days : std;
    const base = hasProfile(s) ? num0(s.baseSalary) : num0(s.salary);
    const actual = Math.round(base * days / std);
    const meal = L.meal != null && L.meal !== '' ? +L.meal : num0(s.allowMeal), travel = L.travel != null && L.travel !== '' ? +L.travel : num0(s.allowTravel), phone = L.phone != null && L.phone !== '' ? +L.phone : num0(s.allowPhone);
    const CA = commOf(db, s.id, m), commManual = num0(L.commission), allow = meal + travel + phone, commission = commManual + CA.total, kpi = num0(L.kpi), bonus = num0(L.bonus), ot = num0(L.ot);
    const gross = actual + allow + commission + kpi + bonus + ot;
    const on = insActive(s, m), sal = num0(s.insSalary);
    const ib = on ? Math.min(sal, num0(R.capBase) || sal) : 0, iu = on ? Math.min(sal, num0(R.capUnemp) || sal) : 0;
    const E = R.employee || {}, C = R.company || {}, pc = (b, r) => Math.round(b * num0(r) / 100);
    const eBhxh = pc(ib, E.bhxh), eBhyt = pc(ib, E.bhyt), eBhtn = pc(iu, E.bhtn), cBhxh = pc(ib, C.bhxh), cBhyt = pc(ib, C.bhyt), cBhtn = pc(iu, C.bhtn), cOther = pc(ib, C.other);
    const eIns = eBhxh + eBhyt + eBhtn, cIns = cBhxh + cBhyt + cBhtn + cOther;
    const taxFree = num0(L.taxFree), deps = num0(s.dependents);
    const taxable = Math.max(0, gross - taxFree - eIns - num0(S.personal) - deps * num0(S.dependent));
    const tax = L.pitManual != null && L.pitManual !== '' ? +L.pitManual : pitTax(taxable, S);
    const deduct = num0(L.deduct), net = gross - eIns - tax - deduct, otherCost = num0(L.otherCost);
    return { staff: s.id, name: s.name, dept: s.dept, days, std, base, actual, meal, travel, phone, allow, commission, commManual, commRoom: CA.room, commTicket: CA.ticket, commOther: CA.other, commAuto: CA.total, kpi, bonus, ot, gross,
      insOn: on, insBase: ib, insBaseU: iu, eBhxh, eBhyt, eBhtn, eIns, cBhxh, cBhyt, cBhtn, cOther, cIns, taxFree, deps, taxable, tax, deduct, net, otherCost,
      cost: gross + cIns + otherCost, rateId: R.id, note: L.note || '' };
  }
  function payrollLines(db, m) { const P = payrollOf(db, m); const ids = P && P.status === 'Đã chốt' && P.snapshot ? Object.keys(P.snapshot) : null;
    return (ids ? ids.map(id => db.staff.find(s => s.id === id) || { id, name: P.snapshot[id].name, dept: P.snapshot[id].dept }) : db.staff.filter(s => staffActive(s, m) || commOf(db, s.id, m).total)).map(s => payLine(db, s, m, P)); }
  // Chi phí nhân sự công ty chịu của một nhân viên trong tháng (lương + phụ cấp + hoa hồng + thưởng + làm thêm + BH công ty + chi phí khác).
  // Có bảng lương → lấy bảng lương; chưa có bảng lương nhưng đã có hồ sơ → tạm tính theo hồ sơ; chưa có hồ sơ → chi phí tháng cũ.
  function staffLine(db, s, m) { // dòng lương dùng cho chi phí; null nếu không phát sinh
    const P = payrollOf(db, m);
    if (P && P.status === 'Đã chốt' && P.snapshot) return P.snapshot[s.id] || null;
    const ca = commOf(db, s.id, m).total;
    if (!staffActive(s, m) && !ca) return null;
    if (P || hasProfile(s)) return payLine(db, s, m, P || null);
    return { cost: num0(staffActive(s, m) ? s.salary : 0) + ca, commAuto: ca, legacy: true, dept: s.dept };
  }
  // Tổng chi phí nhân sự công ty chịu (lương, phụ cấp, hoa hồng, thưởng, làm thêm, BH công ty, chi phí khác)
  const staffCost = (db, s, m) => { const l = staffLine(db, s, m); return l ? l.cost : 0; };
  // Phần chi phí cố định để phân bổ theo bộ phận / khối lượng việc: không gồm hoa hồng gắn booking (đã tính thẳng vào booking, căn)
  const staffFixed = (db, s, m) => { const l = staffLine(db, s, m); return l ? l.cost - (l.commAuto || 0) : 0; };
  const insDue = (db, m) => { const S = paySettings(db); return monthEnd(ym(addMonths(m + '-01', +S.insDueMonths || 1))); };
  const payDue = (db, m) => { const S = paySettings(db); return addMonths(m + '-01', 1).slice(0, 8) + String(Math.min(28, +S.payDay || 5)).padStart(2, '0'); };

  // Phân bổ lương nội bộ cuối tháng. Đơn giá chuẩn = lương bộ phận / định mức lượt (quy đổi hệ số) mỗi tháng.
  // Phần lương không phân bổ hết là chi phí nhàn rỗi / việc chung, không gán vào căn. Tổng luôn khớp lương thực tế.
  // method 'luot': mỗi lượt hệ số 1; 'heso': dọn phòng theo hệ số loại căn (Studio 1,0 … Villa 4,0).
  function payrollAlloc(db, m, method) {
    const res = [];
    for (const [dept, types] of [['Dọn phòng', ['Dọn phòng']], ['Check-in/out', ['Check-in', 'Check-out']]]) {
      const salary = db.staff.filter(s => s.dept === dept).reduce((t, x) => t + staffFixed(db, x, m), 0);
      const cap = (db.capacity || {})[dept] || 650;
      const jobs = db.jobs.filter(j => j.source === 'internal' && DONE.includes(j.status) && ym(j.date) === m && types.includes(j.type));
      const w = j => method === 'heso' && dept === 'Dọn phòng' ? (COEF[db.units.find(u => u.id === j.unit)?.type] || 1) : 1;
      const totalW = jobs.reduce((s, j) => s + w(j), 0);
      const rate = totalW > cap ? salary / totalW : salary / cap;
      const per = jobs.map(j => ({ j, v: Math.round(rate * w(j)) }));
      const allocated = per.reduce((s, x) => s + x.v, 0);
      res.push({ dept, salary, cap, count: jobs.length, totalW, rate, per, allocated, idle: salary - allocated });
    }
    return res;
  }
  const laborForUnit = (alloc, unitId) => alloc.reduce((s, a) => s + a.per.filter(x => x.j.unit === unitId).reduce((t, x) => t + x.v, 0), 0);

  // ---------- Kho ----------
  function stock(db) {
    const st = {}; for (const it of db.items) st[it.id] = 0;
    for (const r of db.stockIn) st[r.item] += r.qty;
    for (const r of db.issues) for (const [it, q] of r.lines) st[it] -= q;
    return st;
  }
  const issueValue = (db, r, owner) => r.lines.reduce((s, [it, q]) => { const x = db.items.find(i => i.id === it); return s + q * (owner ? x.ownerPrice : x.cost); }, 0);
  const laundryValue = (db, r, owner) => r.lines.reduce((s, [it, q]) => { const x = db.laundryPrices.find(i => i.id === it); return s + q * (owner ? x.owner : x.cost); }, 0);
  const utilAmount = r => Math.round((r.eEnd - r.eStart) * r.ePrice + (r.wEnd - r.wStart) * r.wPrice + (r.net || 0));

  // ---------- Báo cáo căn ----------
  function unitPL(db, unitId, m, alloc) {
    const u = db.units.find(x => x.id === unitId);
    const nights = roomNights(db, { unit: unitId, m });
    const revenue = nights.reduce((s, n) => s + n.p, 0);
    const jobs = db.jobs.filter(j => j.unit === unitId && ym(j.date) === m && DONE.includes(j.status));
    const outsource = jobs.reduce((s, j) => s + teamCost(db, j), 0);
    const ownerSvc = jobs.reduce((s, j) => s + ownerFee(db, j), 0);
    const labor = laborForUnit(alloc || payrollAlloc(db, m, 'heso'), unitId);
    const iss = db.issues.filter(r => r.unit === unitId && ym(r.date) === m);
    const supCost = iss.reduce((s, r) => s + issueValue(db, r, false), 0), supOwner = iss.reduce((s, r) => s + issueValue(db, r, true), 0);
    const lau = db.laundry.filter(r => r.unit === unitId && ym(r.date) === m);
    const lauCost = lau.reduce((s, r) => s + laundryValue(db, r, false), 0), lauOwner = lau.reduce((s, r) => s + laundryValue(db, r, true), 0);
    const util = db.utilities.filter(r => r.unit === unitId && r.m === m).reduce((s, r) => s + utilAmount(r), 0);
    const rent = db.contracts.filter(c => c.unit === unitId).reduce((s, c) => s + allocInMonth(c, m), 0);
    const ids = new Set(nights.map(n => n.b.id));
    const commission = [...ids].reduce((s, id) => { const b = db.bookings.find(x => x.id === id); const roomAmt = b.items.filter(i => i.kind === 'room').reduce((t, i) => t + i.amount, 0) || 1; const inM = nights.filter(n => n.b.id === id).reduce((t, n) => t + n.p, 0); return s + (b.commission || 0) * inM / roomAmt; }, 0);
    const occ = nights.length, dim = daysInMonth(m);
    const staffComm = commApproved(db, m, e => e.kind === 'room' && e.unit === unitId); // hoa hồng nhân viên gắn booking của căn, kỳ lương m
    const oc = db.ownerContracts.find(c => c.unit === unitId);
    const r = { u, revenue, outsource, ownerSvc, labor, supCost, supOwner, lauCost, lauOwner, util, rent, commission, staffComm, occ, dim, jobs, oc };
    if (u.mode === 'Công ty thuê') {
      r.cost = rent + labor + outsource + lauCost + util + supCost + commission + staffComm;
      r.profit = revenue - r.cost;
    } else {
      r.fee = oc ? (oc.basis === 'Lợi nhuận' ? Math.max(0, revenue - ownerSvc - supOwner - lauOwner - util) : revenue) * oc.rate : 0;
      r.ownerCosts = ownerSvc + supOwner + lauOwner + util;
      r.ownerShare = revenue - r.fee - r.ownerCosts;
      r.contribution = r.fee + (ownerSvc - outsource - labor) + (supOwner - supCost) + (lauOwner - lauCost) - staffComm; // hoa hồng là chi phí công ty, không trừ vào phần chủ nhà
      r.profit = r.contribution;
    }
    return r;
  }

  // ---------- Dữ liệu mẫu ----------
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function seed() {
    const R = rng(20261210), pick = a => a[Math.floor(R() * a.length)];
    const R2 = rng(777); // riêng cho dữ liệu hoa hồng mẫu, không làm đổi các số mẫu khác
    const db = { v: 1, seededAt: today(), log: [] };
    db.priceGroups = [
      { id: 'le', name: 'Khách lẻ', low: [700000, 900000], high: [1300000, 1500000] },
      { id: 'ctv', name: 'CTV / đại lý', low: [600000, 750000], high: [1100000, 1300000] },
      { id: 'dt', name: 'Đối tác chiến lược', low: [550000, 700000], high: [1000000, 1200000] }];
    db.units = [
      { id: 'ALC-01', building: 'Alacarte Hạ Long', type: 'Studio', guests: 2, mode: 'Công ty thuê', owner: '', status: 'Hoạt động', staff: 'NV05', invest: 49e6, recoveredOpening: 0 },
      { id: 'ALC-02', building: 'Alacarte Hạ Long', type: '1PN', guests: 3, mode: 'Công ty thuê', owner: '', status: 'Hoạt động', staff: 'NV05', invest: 56e6, recoveredOpening: 0 },
      { id: 'ALC-03', building: 'Alacarte Hạ Long', type: '2PN', guests: 4, mode: 'Công ty thuê', owner: '', status: 'Hoạt động', staff: 'NV06', invest: 63e6, recoveredOpening: 0 },
      { id: 'ALC-04', building: 'Alacarte Hạ Long', type: '2PN', guests: 4, mode: 'Công ty thuê', owner: '', status: 'Hoạt động', staff: 'NV06', invest: 90e6, recoveredOpening: 38e6 },
      { id: 'VL-01', building: 'Villa Bãi Cháy', type: 'Villa', guests: 12, mode: 'Công ty thuê', owner: '', status: 'Hoạt động', staff: 'NV05', invest: 420e6, recoveredOpening: 95e6 },
      { id: 'ALC-05', building: 'Alacarte Hạ Long', type: 'Studio', guests: 2, mode: 'Nhận vận hành', owner: 'CN01', status: 'Hoạt động', staff: 'NV06' },
      { id: 'ALC-06', building: 'Alacarte Hạ Long', type: '1PN', guests: 3, mode: 'Nhận vận hành', owner: 'CN02', status: 'Hoạt động', staff: 'NV05' },
      { id: 'ALC-0208', building: 'Alacarte Hạ Long', type: '2PN', guests: 4, mode: 'Nhận vận hành', owner: 'CN03', status: 'Hoạt động', staff: 'NV06' },
      { id: 'GL-1503', building: 'Green Bay Tower', type: '3PN', guests: 6, mode: 'Nhận vận hành', owner: 'CN03', status: 'Bảo trì', staff: 'NV05' }];
    db.owners = [
      { id: 'CN01', name: 'Chủ nhà A (mẫu)', phone: '09xx xxx 101', bank: 'VCB ••• 101' },
      { id: 'CN02', name: 'Chủ nhà B (mẫu)', phone: '09xx xxx 102', bank: 'TCB ••• 102' },
      { id: 'CN03', name: 'Chủ nhà C (mẫu)', phone: '09xx xxx 103', bank: 'MB ••• 103' }];
    db.contracts = [
      { id: 'HD-ALC01', unit: 'ALC-01', start: '2026-09-01', end: '2027-02-28', monthly: 7e6, deposit: 7e6, cycle: 'Toàn bộ' },
      { id: 'HD-ALC02', unit: 'ALC-02', start: '2026-09-15', end: '2027-03-14', monthly: 8e6, deposit: 8e6, cycle: 'Quý' },
      { id: 'HD-ALC03', unit: 'ALC-03', start: '2026-10-23', end: '2027-04-22', monthly: 9e6, deposit: 9e6, cycle: 'Tháng' },
      { id: 'HD-ALC04', unit: 'ALC-04', start: '2026-06-01', end: '2027-01-31', monthly: 10e6, deposit: 10e6, cycle: 'Tháng' },
      { id: 'HD-VL01', unit: 'VL-01', start: '2026-07-01', end: '2027-06-30', monthly: 30e6, deposit: 30e6, cycle: 'Quý' }];
    db.ownerContracts = [
      { id: 'UT-ALC05', unit: 'ALC-05', owner: 'CN01', basis: 'Doanh thu', rate: 0.2, start: '2026-01-06', end: '2027-01-05' },
      { id: 'UT-ALC06', unit: 'ALC-06', owner: 'CN02', basis: 'Doanh thu', rate: 0.2, start: '2026-03-01', end: '2027-02-28' },
      { id: 'UT-0208', unit: 'ALC-0208', owner: 'CN03', basis: 'Doanh thu', rate: 0.2, start: '2026-08-01', end: '2027-07-31' },
      { id: 'UT-GL1503', unit: 'GL-1503', owner: 'CN03', basis: 'Lợi nhuận', rate: 0.3, start: '2026-11-01', end: '2027-10-31' }];
    db.staff = [
      { id: 'NV01', name: 'NV01 (mẫu)', dept: 'Dọn phòng', salary: 7.5e6 }, { id: 'NV02', name: 'NV02 (mẫu)', dept: 'Dọn phòng', salary: 8.5e6 },
      { id: 'NV03', name: 'NV03 (mẫu)', dept: 'Dọn phòng', salary: 7.5e6 }, { id: 'NV04', name: 'NV04 (mẫu)', dept: 'Dọn phòng', salary: 9.5e6 },
      { id: 'NV05', name: 'NV05 (mẫu)', dept: 'Check-in/out', salary: 8e6 }, { id: 'NV06', name: 'NV06 (mẫu)', dept: 'Check-in/out', salary: 8e6 },
      { id: 'NV07', name: 'NV07 (mẫu)', dept: 'Kho', salary: 7e6 }, { id: 'NV08', name: 'NV08 (mẫu)', dept: 'Kế toán', salary: 10e6 }];
    db.staff.push({ id: 'NV09', name: 'NV09 (mẫu)', dept: 'Sale', salary: 9e6 }, { id: 'NV10', name: 'NV10 (mẫu)', dept: 'Sale', salary: 8.5e6 });
    db.staff.forEach((s, k) => Object.assign(s, { baseSalary: Math.round(s.salary * 0.8 / 1e5) * 1e5, allowMeal: 730000, allowTravel: 300000, allowPhone: k > 5 ? 300000 : 0, insSalary: Math.round(s.salary * 0.6 / 1e5) * 1e5, insStatus: k === 3 ? 'Không tham gia' : 'Tham gia', insFrom: '2026-06-01', insTo: '', dependents: k % 3 === 0 ? 1 : 0, joinDate: '2026-06-01', bank: '', taxCode: '' }));
    db.insuranceRates = RATES_DEFAULT.map(r => JSON.parse(JSON.stringify(r)));
    db.payrollSettings = JSON.parse(JSON.stringify(PAY_DEFAULT));
    const P = (ci, co, s, a, b, c, v) => ({ 'Check-in': ci, 'Check-out': co, 'Dọn Studio': s, 'Dọn 1PN': a, 'Dọn 2PN': b, 'Dọn 3PN': c, 'Dọn Villa': v });
    db.teams = [
      { id: 'A', name: 'Đội A', kind: 'Dọn phòng, check-in/out', contact: '09xx xxx 201', prices: P(30000, 30000, 80000, 100000, 150000, 200000, 400000) },
      { id: 'B', name: 'Đội B', kind: 'Dọn phòng, check-in/out', contact: '09xx xxx 202', prices: P(35000, 35000, 90000, 110000, 160000, 220000, 420000) },
      { id: 'C', name: 'Đội C', kind: 'Dọn phòng, check-in/out', contact: '09xx xxx 203', prices: P(35000, 35000, 90000, 110000, 160000, 220000, 420000) },
      { id: 'GL', name: 'Giặt là Hoàng Gia (mẫu)', kind: 'Giặt là', contact: '09xx xxx 204', prices: {} }];
    db.capacity = { 'Dọn phòng': 650, 'Check-in/out': 850 };
    db.ownerPrices = P(40000, 40000, 120000, 150000, 200000, 280000, 550000);
    db.items = [
      { id: 'nuoc', name: 'Nước', unit: 'chai', pack: 'thùng 24 chai', cost: 3000, ownerPrice: 5000, min: 120 },
      { id: 'cafe', name: 'Cà phê', unit: 'gói', pack: 'hộp 50 gói', cost: 2500, ownerPrice: 4000, min: 100 },
      { id: 'dg', name: 'Dầu gội', unit: 'chai', pack: 'thùng 100 chai', cost: 1500, ownerPrice: 3000, min: 100 },
      { id: 'st', name: 'Sữa tắm', unit: 'chai', pack: 'thùng 100 chai', cost: 1500, ownerPrice: 3000, min: 100 },
      { id: 'bc', name: 'Bàn chải', unit: 'chiếc', pack: 'hộp 100 chiếc', cost: 2500, ownerPrice: 4000, min: 100 },
      { id: 'kdr', name: 'Kem đánh răng', unit: 'tuýp', pack: 'hộp 100 tuýp', cost: 1000, ownerPrice: 2000, min: 100 },
      { id: 'dc', name: 'Dao cạo', unit: 'chiếc', pack: 'hộp 50 chiếc', cost: 2000, ownerPrice: 4000, min: 50 },
      { id: 'gvs', name: 'Giấy vệ sinh', unit: 'cuộn', pack: 'bịch 10 cuộn', cost: 4000, ownerPrice: 6000, min: 60 }];
    db.kits = { 'Studio': { nuoc: 2, cafe: 2, dg: 2, st: 2, bc: 2, kdr: 2, dc: 1, gvs: 1 } };
    db.kits['1PN'] = { nuoc: 3, cafe: 3, dg: 3, st: 3, bc: 3, kdr: 3, dc: 1, gvs: 2 };
    db.kits['2PN'] = { nuoc: 4, cafe: 4, dg: 4, st: 4, bc: 4, kdr: 4, dc: 2, gvs: 2 };
    db.kits['3PN'] = { nuoc: 6, cafe: 6, dg: 6, st: 6, bc: 6, kdr: 6, dc: 3, gvs: 3 };
    db.kits['Villa'] = { nuoc: 12, cafe: 12, dg: 12, st: 12, bc: 12, kdr: 12, dc: 6, gvs: 6 };
    db.laundryPrices = [
      { id: 'ga', name: 'Ga giường', cost: 20000, owner: 25000 }, { id: 'vc', name: 'Vỏ chăn', cost: 25000, owner: 30000 },
      { id: 'vg', name: 'Vỏ gối', cost: 5000, owner: 7000 }, { id: 'kt', name: 'Khăn tắm', cost: 8000, owner: 10000 },
      { id: 'km', name: 'Khăn mặt', cost: 4000, owner: 5000 }, { id: 'tc', name: 'Thảm chân', cost: 5000, owner: 7000 }];
    const LK = { 'Studio': 1, '1PN': 1, '2PN': 2, '3PN': 3, 'Villa': 6 };
    db.ticketProducts = [
      { id: 'DOL', name: 'Dolphin Cruise — tour ngày', supplier: 'Dolphin (mẫu)', prices: { le: 1200000, ctv: 1150000, dt: 1120000 } },
      { id: 'DOL-N', name: 'Dolphin Cruise — 2 ngày 1 đêm', supplier: 'Dolphin (mẫu)', prices: { le: 3200000, ctv: 3000000, dt: 2900000 } }];
    db.ticketContracts = [{ id: 'DOL-2026-001', supplier: 'Dolphin (mẫu)', product: 'DOL', qty: 500, price: 1100000,
      parts: [{ n: 1, due: 220e6, paid: 220e6, received: 200, date: '2026-08-15' }, { n: 2, due: 165e6, paid: 165e6, received: 100, date: '2026-10-01' }, { n: 3, due: 165e6, paid: 0, received: 0, date: '2027-01-15' }] }];
    db.ticketLots = [
      { id: 'L01', product: 'DOL', contract: 'DOL-2026-001', received: 200, cost: 1100000, expiry: '2026-12-31' },
      { id: 'L02', product: 'DOL', contract: 'DOL-2026-001', received: 100, cost: 1100000, expiry: '2027-06-30' },
      { id: 'L03', product: 'DOL-N', contract: 'Mua lẻ', received: 40, cost: 2700000, expiry: '2027-03-31' }];
    db.customers = [
      { id: 'KH001', name: 'Khách lẻ (mẫu)', group: 'le', phone: '', note: '' },
      { id: 'CTV01', name: 'CTV Hương (mẫu)', group: 'ctv', phone: '09xx xxx 301', limit: 20e6 },
      { id: 'CTV02', name: 'Đại lý Biển Xanh (mẫu)', group: 'ctv', phone: '09xx xxx 302', limit: 50e6 },
      { id: 'DT01', name: 'Đối tác Sao Mai Travel (mẫu)', group: 'dt', phone: '09xx xxx 303', limit: 100e6 },
      { id: 'OTA', name: 'Kênh OTA (mẫu)', group: 'le', phone: '', commission: 0.15 }];
    db.bookings = []; db.jobs = []; db.issues = []; db.laundry = []; db.stockIn = []; db.utilities = []; db.ledger = []; db.statements = [];

    // Booking 01/09 → 20/01
    let bn = 1, jn = 1;
    const T = today();
    const sellable = db.units.filter(u => u.status !== 'Bảo trì');
    for (const u of sellable) {
      let d = addDays('2026-09-01', Math.floor(R() * 3));
      while (d < '2027-01-20') {
        const n = u.type === 'Villa' ? 1 + Math.floor(R() * 2) : 1 + Math.floor(R() * 3), to = addDays(d, n);
        const cu = pick(['KH001', 'KH001', 'KH001', 'CTV01', 'CTV02', 'DT01', 'OTA']), c = db.customers.find(x => x.id === cu);
        const q = quoteStay(db, u, d, to, c.group);
        const items = [{ kind: 'room', unit: u.id, from: d, to, nights: q.nights, amount: q.total }];
        if (R() < 0.3 && d >= '2026-09-15') { const qty = 2 + Math.floor(R() * 3), lot = pickLot(db, 'DOL', qty, to); if (lot) items.push({ kind: 'ticket', product: 'DOL', date: to, qty, price: db.ticketProducts[0].prices[c.group], amount: qty * db.ticketProducts[0].prices[c.group], lot: lot.id }); }
        const b = { id: 'BK-' + String(bn++).padStart(6, '0'), customer: cu, guest: 'Khách ' + (100 + bn), group: c.group, source: cu === 'OTA' ? 'OTA' : c.group === 'le' ? 'Trực tiếp' : 'CTV/đối tác', items, payments: [], createdAt: addDays(d, -7), commission: 0 };
        const total = bkTotal(b);
        if (c.commission) b.commission = Math.round(q.total * c.commission);
        b.status = to <= T ? 'Hoàn thành' : d <= T ? 'Đang sử dụng' : R() < 0.75 ? 'Xác nhận' : 'Giữ chỗ';
        if (to <= T) { const owe = R() < 0.06 ? Math.round(total * 0.3 / 1e5) * 1e5 : 0; b.payments.push({ date: addDays(d, -5), amount: Math.round(total * 0.3), method: 'Chuyển khoản', note: 'Cọc' }); if (total - Math.round(total * 0.3) - owe > 0) b.payments.push({ date: to, amount: total - Math.round(total * 0.3) - owe, method: pick(['Tiền mặt', 'Chuyển khoản']), note: 'Thanh toán' }); }
        else if (b.status !== 'Giữ chỗ') b.payments.push({ date: addDays(b.createdAt, 1), amount: Math.round(total * 0.3 / 1e4) * 1e4, method: 'Chuyển khoản', note: 'Cọc' });
        { const x = R2(); if (c.group === 'le' && x < 0.55) { b.seller = x < 0.3 ? 'NV09' : 'NV10'; b.finder = b.seller; b.lead = x < 0.4 ? 'tu-tim' : 'phan-giao'; } else if (c.group !== 'le' && x < 0.5) b.seller = 'NV09'; }
        db.bookings.push(b);
        // Phiếu việc
        const st = dd => dd < T ? 'Nghiệm thu' : dd === T ? pick(['Hoàn thành', 'Đang làm', 'Chờ']) : 'Chờ';
        const internal = R() < 0.5;
        const assign = (type) => internal ? { source: 'internal', staff: type === 'Dọn phòng' ? pick([['NV01', 'NV02'], ['NV03', 'NV04'], ['NV01'], ['NV04']]) : [pick(['NV05', 'NV06'])] } : { source: 'team', team: pick(['A', 'A', 'B', 'C']) };
        db.jobs.push({ id: 'PV-' + String(jn++).padStart(5, '0'), unit: u.id, booking: b.id, type: 'Check-in', date: d, time: '14:00', status: st(d), ...assign('Check-in') });
        db.jobs.push({ id: 'PV-' + String(jn++).padStart(5, '0'), unit: u.id, booking: b.id, type: 'Check-out', date: to, time: '12:00', status: st(to), ...assign('Check-out') });
        db.jobs.push({ id: 'PV-' + String(jn++).padStart(5, '0'), unit: u.id, booking: b.id, type: 'Dọn phòng', date: to, time: '12:30', status: st(to), ...assign('Dọn phòng') });
        if (d <= T) db.issues.push({ id: 'XK-' + b.id.slice(3), date: d, unit: u.id, by: pick(['NV05', 'NV06', 'NV07']), lines: Object.entries(db.kits[u.type]) });
        if (to <= T) { const k = LK[u.type]; db.laundry.push({ id: 'GL-' + b.id.slice(3), date: to, back: addDays(to, 1), unit: u.id, team: 'GL', lines: [['ga', 2 * k], ['vc', k], ['vg', 2 * k], ['kt', 2 * k], ['km', 2 * k], ['tc', 1]], missing: 0 }); }
        d = addDays(to, Math.floor(R() * 3));
      }
    }
    // Nhập kho: đủ cho số đã cấp + tồn; 4 vật tư cố ý dưới định mức
    const used = {}; for (const r of db.issues) for (const [it, q] of r.lines) used[it] = (used[it] || 0) + q;
    const low = { dc: 30, gvs: 40, bc: 60, kdr: 70 };
    for (const it of db.items) db.stockIn.push({ id: 'NK-' + it.id, date: '2026-08-25', item: it.id, qty: used[it.id] + (low[it.id] ?? it.min * 2), price: it.cost, supplier: 'NCC Vật tư Quảng Ninh (mẫu)' });
    // Điện nước
    for (const u of db.units) { let e = 12000 + Math.floor(R() * 800), w = 330 + Math.floor(R() * 40);
      for (const m of ['2026-09', '2026-10', '2026-11']) { const de = 150 + Math.floor(R() * 150) * (u.type === 'Villa' ? 3 : 1), dw = 8 + Math.floor(R() * 10); db.utilities.push({ id: 'DN-' + u.id + '-' + m, unit: u.id, m, eStart: e, eEnd: e + de, ePrice: 3000, wStart: w, wEnd: w + dw, wPrice: 15000, net: 250000, due: addDays(addMonths(m + '-05', 1), 0), paid: true }); e += de; w += dw; } }
    db.utilities.push({ id: 'DN-ALC-0208-2026-12', unit: 'ALC-0208', m: '2026-12', eStart: 12500, eEnd: 12750, ePrice: 3000, wStart: 350, wEnd: 365, wPrice: 15000, net: 0, due: '2027-01-05', paid: false });
    // Sổ thu chi (khoản chi tiêu biểu)
    let ln = 1; const L = (date, type, amount, party, cat, note, ref) => db.ledger.push({ id: (type === 'thu' ? 'PT-' : 'PC-') + String(ln++).padStart(4, '0'), date, type, amount, party, cat, note, ref, method: 'Chuyển khoản' });
    L('2026-09-01', 'chi', 42e6, 'Chủ căn ALC-01', 'Tiền thuê', 'Trả trước toàn bộ hợp đồng ALC-01', 'HD-ALC01');
    L('2026-09-01', 'chi', 7e6, 'Chủ căn ALC-01', 'Đặt cọc', 'Cọc ALC-01', 'HD-ALC01');
    L('2026-09-15', 'chi', 24e6, 'Chủ căn ALC-02', 'Tiền thuê', 'Quý 1 ALC-02', 'HD-ALC02'); L('2026-12-15', 'chi', 24e6, 'Chủ căn ALC-02', 'Tiền thuê', 'Quý 2 ALC-02', 'HD-ALC02');
    for (const m of ['2026-10-23', '2026-11-23']) L(m, 'chi', 9e6, 'Chủ căn ALC-03', 'Tiền thuê', 'Tháng ALC-03', 'HD-ALC03');
    for (let i = 0; i < 7; i++) L(addMonths('2026-06-01', i), 'chi', 10e6, 'Chủ căn ALC-04', 'Tiền thuê', 'Tháng ALC-04', 'HD-ALC04');
    L('2026-07-01', 'chi', 90e6, 'Chủ villa VL-01', 'Tiền thuê', 'Quý 1 VL-01', 'HD-VL01'); L('2026-10-01', 'chi', 90e6, 'Chủ villa VL-01', 'Tiền thuê', 'Quý 2 VL-01', 'HD-VL01');
    L('2026-08-15', 'chi', 220e6, 'Dolphin (mẫu)', 'Vé du thuyền', 'Đợt 1 DOL-2026-001', 'DOL-2026-001'); L('2026-10-01', 'chi', 165e6, 'Dolphin (mẫu)', 'Vé du thuyền', 'Đợt 2 DOL-2026-001', 'DOL-2026-001');
    for (const m of ['2026-10-05', '2026-11-05', '2026-12-05']) L(m, 'chi', db.staff.reduce((s, x) => s + x.salary, 0), 'Nhân viên', 'Lương', 'Lương tháng ' + fmtM(addMonths(m, -1).slice(0, 7)), '');
    for (const t of ['A', 'B', 'C']) for (const m of ['2026-10-05', '2026-11-05', '2026-12-05']) {
      const pm = ym(addMonths(m, -1)); const due = db.jobs.filter(j => j.team === t && ym(j.date) === pm && DONE.includes(j.status)).reduce((s, j) => s + teamCost(db, j), 0);
      if (due) L(m, 'chi', due, db.teams.find(x => x.id === t).name, 'Thuê ngoài', 'Đối soát tháng ' + fmtM(pm), 'team:' + t); }
    for (const m of ['2026-10-05', '2026-11-05', '2026-12-05']) { const pm = ym(addMonths(m, -1)); const due = db.laundry.filter(r => ym(r.date) === pm).reduce((s, r) => s + laundryValue(db, r, false), 0); L(m, 'chi', Math.round(due * 0.7), 'Giặt là Hoàng Gia (mẫu)', 'Giặt là', 'Thanh toán đợt tháng ' + fmtM(pm), 'team:GL'); }
    for (const r of db.stockIn) L(r.date, 'chi', r.qty * r.price, r.supplier, 'Vật tư', 'Nhập ' + db.items.find(i => i.id === r.item).name, r.id);
    db.ledger.push({ id: 'PC-CN03-12', date: '2026-12-08', type: 'chi', amount: 5e6, party: 'Chủ nhà C (mẫu)', cat: 'Trả chủ nhà', note: 'Tạm ứng quyền lợi ALC-0208 tháng 12/2026', ref: 'owner:ALC-0208:2026-12', method: 'Chuyển khoản' });
    // Đối soát chủ nhà tháng trước
    for (const oc of db.ownerContracts.filter(c => c.unit !== 'GL-1503')) {
      const r = unitPL(db, oc.unit, '2026-11');
      db.statements.push({ id: 'DS-' + oc.unit + '-2026-11', unit: oc.unit, owner: oc.owner, m: '2026-11', status: 'Đã khóa', share: Math.round(r.ownerShare) });
      db.ledger.push({ id: 'PC-' + oc.unit + '-11', date: '2026-12-03', type: 'chi', amount: Math.round(r.ownerShare), party: db.owners.find(o => o.id === oc.owner).name, cat: 'Trả chủ nhà', note: 'Quyết toán tháng 11/2026 ' + oc.unit, ref: 'owner:' + oc.unit + ':2026-11', method: 'Chuyển khoản' });
    }
    // Bảng lương mẫu: tháng trước đã chốt, tháng này đang nháp
    { const pm = ym(addMonths(T, -1)), cm = ym(T);
      const P1 = { id: 'PL-' + pm, m: pm, status: 'Nháp', lines: { NV07: { commission: 0, kpi: 500000 }, NV08: { kpi: 1000000 } }, history: [{ at: pm + '-28T10:00:00Z', user: 'Hệ thống', action: 'Tạo bảng lương mẫu' }] };
      db.payrolls = [P1];
      P1.snapshot = Object.fromEntries(db.staff.map(s => [s.id, payLine(db, s, pm, P1)])); P1.status = 'Đã chốt'; P1.history.push({ at: pm + '-30T10:00:00Z', user: 'Hệ thống', action: 'Chốt bảng lương mẫu' });
      db.payrolls.push({ id: 'PL-' + cm, m: cm, status: 'Nháp', lines: {}, history: [{ at: new Date().toISOString(), user: 'Hệ thống', action: 'Tạo bảng lương mẫu' }] });
      const payDay = addMonths(pm + '-01', 1).slice(0, 8) + '05';
      db.ledger = db.ledger.filter(l => !(l.cat === 'Lương' && l.note === 'Lương tháng ' + fmtM(pm)));
      if (payDay <= T) { for (const s of db.staff) { const l = P1.snapshot[s.id]; if (l.net > 0) db.ledger.push({ id: 'PC-L-' + pm + '-' + s.id, date: payDay, type: 'chi', amount: l.net, party: s.name, cat: 'Lương', note: 'Lương tháng ' + fmtM(pm), ref: 'pay:' + pm + ':' + s.id, method: 'Chuyển khoản', account: 'Ngân hàng' }); }
        const insT = Object.values(P1.snapshot).reduce((t, l) => t + l.eIns + l.cIns, 0); db.ledger.push({ id: 'PC-BH-' + pm, date: payDay, type: 'chi', amount: insT, party: 'BHXH tỉnh Quảng Ninh (mẫu)', cat: 'Bảo hiểm', note: 'BHXH, BHYT, BHTN tháng ' + fmtM(pm), ref: 'ins:' + pm, method: 'Chuyển khoản', account: 'Ngân hàng', doc: 'UNC mẫu' }); } }
    db.log.push({ at: new Date().toISOString(), role: 'Hệ thống', action: 'Khởi tạo dữ liệu mẫu', detail: db.bookings.length + ' booking, ' + db.jobs.length + ' phiếu việc' });
    return db;
  }

  // ---------- Lưu trữ ----------
  function load() {
    let db = null;
    try { db = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {}
    if (!db || db.v !== 1) { db = seed(); save(db); }
    return db;
  }
  function save(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch (_) { return false; } }
  function reset() { const db = seed(); save(db); return db; }
  // Đơn từ web bán hàng nằm trong hàng chờ, ERP nhận vào khi mở
  function webQueue() { try { return JSON.parse(localStorage.getItem(WEBQ) || '[]'); } catch (_) { return []; } }
  function pushWeb(o) { try { const q = webQueue(); q.push(o); localStorage.setItem(WEBQ, JSON.stringify(q)); return true; } catch (_) { return false; } }
  function clearWeb() { try { localStorage.removeItem(WEBQ); } catch (_) {} }

  // Hệ thống thật: chạy tại erp.vinhtravel.vn (hoặc trang đặt cờ NESTAR_API)
  const API = !!W.NESTAR_API || (typeof location !== 'undefined' && /^erp\./.test(location.hostname));
  W.NESTAR = { API, D, S, addDays, diff, today, ym, daysInMonth, monthStart, monthEnd, addMonths, dow, fmtD, fmtM, money, vnd, tr, esc,
    TYPE_MULT, COEF, isPeak, isWeekend, nightPrice, floorPrice, quoteStay, ticketPrice,
    allocate, contractValue, allocByMonth, allocUpTo, allocInMonth,
    bkTotal, bkPaid, isActive, ACTIVE, overlap, roomNights, ticketStock, pickLot,
    svcKey, teamCost, ownerFee, DONE, payrollAlloc, PAY_DEFAULT, RATES_DEFAULT, paySettings, ratesOf, rateFor, pitTax, insActive, staffActive, payrollOf, payLine, payrollLines, staffCost, staffFixed, staffLine, insDue, LEAD, CMETHOD, CPRODUCT, COMM_DEFAULT, COMM_SET_DEFAULT, commSettings, policiesOf, leadOf, itemKind, policyFor, itemProfit, commCalc, commEligible, commReconcile, commOf, commApproved, nextOpen, payDue, laborForUnit, stock, issueValue, laundryValue, utilAmount, unitPL,
    seed, load, save, reset, webQueue, pushWeb, clearWeb };
})(window);
