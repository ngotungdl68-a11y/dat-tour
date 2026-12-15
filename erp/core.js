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
  const inRanges = (d, R) => (R || []).some(r => d.slice(5) >= r[0] && d.slice(5) <= (r[1] || r[0]));
  const dayKind = (db, d) => { const C = ((db.salesSettings || {}).calendar) || {}; return inRanges(d, C.holidays) ? 'holiday' : isPeak(d) ? 'high' : inRanges(d, C.mid) ? 'mid' : 'low'; };
  function nightPrice(db, unit, date, group, raw) { // raw: dùng đúng nhóm giá đã lưu (giá sàn giữ nguyên như trước)
    const pg = raw ? (group === 'dt' ? 'dt' : plGroupOfBk(group)) : plGroupOfBk(group), PL = db.priceLists && plCanList(db, unit, date, pg); if (PL) return plNightCan(db, PL, unit, date).p; // bảng giá phiên bản đang áp dụng; thiếu giá = 0 (chặn bán)
    const g = db.priceGroups.find(x => x.id === (raw ? group : VIP(group))) || db.priceGroups[0], k = dayKind(db, date), we = isWeekend(date) ? 1 : 0;
    const base = k === 'holiday' ? (+g.holiday || g.high[1]) : k === 'mid' ? (g.mid ? g.mid[we] : Math.round((g.low[we] + g.high[we]) / 2)) : (k === 'high' ? g.high : g.low)[we]; // ngày lễ ưu tiên hơn cuối tuần
    return Math.round(base * (TYPE_MULT[unit.type] || 1) / 10000) * 10000;
  }
  function floorPrice(db, unit, date) { return Math.round(nightPrice(db, unit, date, 'dt', true) * 0.9 / 10000) * 10000; }
  // Giá niêm yết của một kỳ ở (bảng giá nhóm “ny” đang áp dụng): chỉ để hiển thị và tính chiết khấu, không dùng để bán
  // Giá niêm yết của kỳ ở: lấy đúng bảng “Giá niêm yết” cùng bộ (cùng phiên bản) với bảng giá bán srcId; không lấy bảng khác, không suy ra từ Lẻ/VIP/Đối tác
  const plNyOf = (db, srcId) => { const L = db.priceLists || [], s = L.find(x => x.id === srcId); if (!s) return null; if (s.group === 'ny') return s; const root = s.derivedFrom || s.id; return L.find(x => x.group === 'ny' && x.status !== 'Ngừng' && !x.archived && (x.id === root || x.derivedFrom === root)) || null; };
  function quoteList(db, unit, from, to, srcId) { const PL = srcId ? plNyOf(db, srcId) : null; if (!PL) return null; const ns = plStayCan(db, PL, unit, from, to);
    return { nights: ns.map(n => ({ d: n.d, p: n.missing ? 0 : +n.p || 0 })), total: ns.reduce((t, n) => t + (n.missing ? 0 : +n.p || 0), 0), src: { id: PL.id, name: PL.name, ver: PL.updatedAt || PL.from }, missing: (ns.find(n => n.missing) || {}).missing || '' }; }
  function quoteStay(db, unit, from, to, group) {
    const PL = db.priceLists && plCanList(db, unit, from, plGroupOfBk(group));
    if (PL) { const ns = plStayCan(db, PL, unit, from, to), miss = ns.find(n => n.missing); return { nights: ns.map(n => ({ d: n.d, p: n.p, pk: n.pk, kind: n.kind })), total: ns.reduce((s, n) => s + n.p, 0), src: { id: PL.id, name: PL.name, group: PL.group, ver: PL.updatedAt || PL.from }, missing: miss ? miss.missing : '' }; }
    const nights = []; for (let d = from; d < to; d = addDays(d, 1)) nights.push({ d, p: nightPrice(db, unit, d, group) });
    return { nights, total: nights.reduce((s, n) => s + n.p, 0) };
  }
  // Hai bảng giá theo câu lệnh Menu & Bảo toàn: Giá lẻ (le) và Giá VIP (ctv) dùng chung cho CTV và Đại lý – Công ty du lịch. Nhóm 'dt' cũ dùng giá VIP cho đơn mới; giá đã chốt của đơn cũ không tính lại.
  const VIP = g => g === 'dt' ? 'ctv' : g === 'dtp' ? 'dt' : g;
  const ticketPrice = (db, prod, group) => (db.ticketProducts.find(p => p.id === prod) || {}).prices?.[VIP(group)] || 0;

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
  // Kỳ trả trước của hợp đồng thuê: dùng đúng ô “Kỳ thanh toán” (cycle) của hợp đồng — không suy ra từ thời hạn hợp đồng
  const LEASE_CYCLES = [['Tháng', 'Trả trước 1 tháng (trả hằng tháng)', 1], ['Quý', 'Trả trước 3 tháng', 3], ['6 tháng', 'Trả trước 6 tháng', 6], ['Năm', 'Trả trước 12 tháng', 12], ['Toàn bộ', 'Trả toàn bộ thời hạn hợp đồng', 'all'], ['Nhiều đợt', 'Nhiều đợt theo điều khoản hợp đồng', null]];
  const leaseStep = c => { const r = LEASE_CYCLES.find(x => x[0] === (c && c.cycle)); return r ? r[2] : null; };
  const leaseCycleLbl = c => { const r = LEASE_CYCLES.find(x => x[0] === (c && c.cycle)); return r ? r[1] : (c && c.cycle ? c.cycle : 'Chưa khai báo'); };
  // Thời hạn: số tháng tròn + ngày lẻ, đếm theo lịch từ ngày bắt đầu
  function leaseTerm(c) { if (!c || !c.start || !c.end || c.end < c.start) return { months: 0, days: 0, txt: '—' }; let m = 0; while (addMonths(c.start, m + 1) <= addDays(c.end, 1)) m++; const days = diff(addMonths(c.start, m), addDays(c.end, 1));
    return { months: m, days, txt: (m ? m + ' tháng' : '') + (days ? (m ? ' ' : '') + days + ' ngày' : '') || '0 ngày' }; }
  // Tiền cần chuẩn bị ban đầu = tiền cọc + tiền thuê trả trước kỳ đầu + chi phí setup ban đầu + khoản chi ban đầu khác (theo hợp đồng)
  // Tiền thuê kỳ đầu lấy theo lịch phân bổ ngày của hợp đồng (tháng đủ = đúng giá thuê tháng; tháng lẻ tính theo ngày) nên khớp số tiền phải trả và vẫn phân bổ dần vào giá vốn các tháng
  function leaseInit(c, setup) { const st = leaseStep(c), dep = +(c && c.deposit) || 0, other = +(c && c.initOther) || 0, su = setup == null || setup === '' ? null : +setup || 0;
    let prepay = null, from = c && c.start, to = null;
    if (c && c.start && c.end && c.end >= c.start && st) { to = st === 'all' ? c.end : (() => { const e = addDays(addMonths(c.start, st), -1); return e < c.end ? e : c.end; })(); prepay = allocate(c).filter(x => x.d <= to).reduce((t, x) => t + x.v, 0); }
    const total = dep + (prepay || 0) + (su || 0) + other;
    return { deposit: dep, prepay, prepayFrom: from, prepayTo: to, step: st, setup: su, other, total, missing: [prepay == null ? 'kỳ trả trước' : '', su == null ? 'chi phí setup' : ''].filter(Boolean) }; }
  const allocInMonth = (c, m) => allocate(c).filter(x => ym(x.d) === m).reduce((s, x) => s + x.v, 0);

  // ---------- Booking ----------
  const bkTotal = b => b.items.reduce((s, i) => s + i.amount, 0) + (b.surcharge || 0) + surTotal(b);
  // Thanh toán của booking chia 3 loại, quản lý độc lập: room = tiền phòng / cọc giữ phòng, asset = cọc đảm bảo tài sản, claim = thu đền bù, phụ thu
  const ptype = p => p.type || 'room';
  const paidOf = (b, t) => (b.payments || []).filter(p => ptype(p) === t).reduce((s, p) => s + p.amount, 0);
  const bkPaid = b => paidOf(b, 'room');
  const ACTIVE = ['Giữ chỗ', 'Chờ thanh toán', 'Xác nhận', 'Đang sử dụng', 'Hoàn thành'];
  const isActive = b => ACTIVE.includes(b.status);
  // Giữ chỗ hết hạn tự giải phóng quỹ (không chiếm phòng, vé, sức chứa)
  const holdExpired = (b, now) => b.status === 'Giữ chỗ' && b.holdUntil && b.holdUntil < (now || new Date().toISOString());
  const occupies = b => isActive(b) && !holdExpired(b);
  function overlap(db, unitId, from, to, exceptId) {
    return db.bookings.find(b => b.id !== exceptId && occupies(b) && b.items.some(i => i.kind === 'room' && i.unit === unitId && i.from < to && from < i.to));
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
    const sold = {}; for (const b of db.bookings) if (occupies(b)) for (const i of b.items) if (i.kind === 'ticket') sold[i.lot] = (sold[i.lot] || 0) + i.qty;
    // V5-16.6: vé đã hủy chỉ trả lại quỹ khi nhà tàu xác nhận (quota 'return'); bảo lưu / tiêu hao / mất quyền vẫn trừ quỹ. Hủy cũ (chưa có quota) giữ cách tính cũ.
    for (const b of db.bookings) for (const c of (b.cancels || [])) if (c.quota && c.quota !== 'return') for (const i of c.items || []) if (i.kind === 'ticket' && i.lot) sold[i.lot] = (sold[i.lot] || 0) + (+i.qty || 0);
    return db.ticketLots.map(l => ({ ...l, sold: sold[l.id] || 0, avail: l.received - (sold[l.id] || 0) }));
  }
  // Gói quỹ vé của lô: theo hợp đồng Voucher / Commit; lô không có hợp đồng = Mua lẻ
  // Danh mục dùng chung Gói (quỹ vé) & Chuyến du thuyền: một nguồn tên gọi cho quản lý, hợp đồng, Tạo Booking, báo cáo. Mã (k) cố định, tên (n) giám đốc đổi được.
  const CRUISE_DEF = { pkgs: [{ k: 'Voucher', n: 'Voucher', sys: 1 }, { k: 'Commit', n: 'Commit', sys: 1 }, { k: 'Mua lẻ', n: 'Mua lẻ (không hợp đồng)', sys: 1 }], trips: [{ k: 'daily', n: 'Chuyến ngày (Daily)', sys: 1 }, { k: 'dinner', n: 'Chuyến tối (Dinner)', sys: 1 }, { k: 'khac', n: 'Chuyến khác', sys: 1 }] };
  const cruiseCat = db => { const c = ((db && db.salesSettings) || {}).cruise || {}, fix = (L, D) => { const out = (L && L.length ? L : D).map(x => ({ ...x })); for (const d of D) if (!out.some(x => x.k === d.k)) out.push({ ...d }); return out.map(x => ({ ...x, sys: D.some(d => d.k === x.k) ? 1 : undefined })); };
    return { pkgs: fix(c.pkgs, CRUISE_DEF.pkgs), trips: fix(c.trips, CRUISE_DEF.trips) }; };
  const pkgOfContract = (db, c) => { const P = cruiseCat(db).pkgs.filter(p => p.k !== 'Mua lẻ'), k = String((c && c.kind) || 'Voucher'); return (P.find(p => p.k === k) || P.find(p => k.toLowerCase().startsWith(p.k.toLowerCase())) || P[0]).k; };
  const pkgName = (db, k) => (cruiseCat(db).pkgs.find(p => p.k === k) || { n: k || '' }).n;
  const tripName = (db, k) => (cruiseCat(db).trips.find(p => p.k === k) || { n: k || '' }).n;
  const lotKind = (db, l) => { const c = (db.ticketContracts || []).find(x => x.id === l.contract); return c ? pkgOfContract(db, c) : 'Mua lẻ'; };
  function pickLot(db, product, qty, date, kind) {
    return ticketStock(db).filter(l => l.product === product && l.avail >= qty && l.expiry >= (date || today()) && (!kind || lotKind(db, l) === kind)).sort((a, b) => a.expiry.localeCompare(b.expiry))[0];
  }

  // ---------- Danh mục dịch vụ (khách sạn, vé vui chơi, Onsen, đưa đón, ăn uống…) & combo ----------
  const SVC_GROUPS = ['Khách sạn', 'Vé vui chơi, Onsen', 'Vé thăm vịnh', 'Vé vào cảng', 'Đưa đón', 'Ăn uống', 'Dịch vụ khác'];
  const SERVICE_DEFAULT = [
    { id: 'SV-ONSEN', name: 'Onsen Yoko (mẫu)', group: 'Vé vui chơi, Onsen', supplier: 'Yoko Onsen (mẫu)', unit: 'vé', cond: 'Dùng trong ngày đã đặt', kids: 'Trẻ dưới 1m miễn phí', cancel: 'Không hoàn sau khi phát vé', tax: 8, capacity: 0, needPartner: false, slots: '', types: [{ t: 'Người lớn', list: 550000, le: 500000, ctv: 470000, dt: 450000, cost: 400000 }, { t: 'Trẻ em', list: 350000, le: 300000, ctv: 280000, dt: 270000, cost: 230000 }], active: true },
    { id: 'SV-SUNW', name: 'Sun World Hạ Long — vé cổng (mẫu)', group: 'Vé vui chơi, Onsen', supplier: 'Sun World (mẫu)', unit: 'vé', cond: '', kids: 'Theo chiều cao', cancel: 'Không hoàn', tax: 8, capacity: 0, needPartner: false, slots: '', types: [{ t: 'Người lớn', list: 350000, le: 330000, ctv: 310000, dt: 300000, cost: 280000 }, { t: 'Trẻ em', list: 250000, le: 230000, ctv: 220000, dt: 210000, cost: 190000 }], active: true },
    { id: 'SV-HOTEL', name: 'Khách sạn đối tác 4* (mẫu)', group: 'Khách sạn', supplier: 'KS đối tác (mẫu)', unit: 'phòng/đêm', cond: 'Lấy phòng theo yêu cầu, chờ khách sạn xác nhận', kids: '', cancel: 'Theo khách sạn', tax: 8, capacity: 0, needPartner: true, slots: '', types: [{ t: 'Deluxe', list: 1500000, le: 1350000, ctv: 1250000, dt: 1200000, cost: 1100000 }, { t: 'Suite', list: 2500000, le: 2300000, ctv: 2150000, dt: 2050000, cost: 1900000 }], active: true },
    { id: 'SV-XE', name: 'Đưa đón sân bay Vân Đồn (mẫu)', group: 'Đưa đón', supplier: 'Nhà xe (mẫu)', unit: 'chuyến', cond: '', kids: '', cancel: 'Hủy trước 24h', tax: 8, capacity: 0, needPartner: true, slots: '', types: [{ t: 'Xe 7 chỗ', list: 900000, le: 850000, ctv: 800000, dt: 780000, cost: 650000 }], active: true },
    { id: 'SV-BBQ', name: 'Set BBQ tại căn (mẫu)', group: 'Ăn uống', supplier: 'Bếp đối tác (mẫu)', unit: 'suất', cond: 'Đặt trước 1 ngày', kids: '', cancel: '', tax: 8, capacity: 0, needPartner: false, slots: '', types: [{ t: 'Suất', list: 300000, le: 280000, ctv: 260000, dt: 250000, cost: 180000 }], active: true }];
  // Phân loại hạch toán dòng dịch vụ (V5 12.1–12.2): mặc định vé vịnh / vé cảng chờ kế toán xác minh, không tự coi là thu hộ
  const ECON = { resale: 'Công ty kinh doanh (mua – bán lại)', pass: 'Thu hộ (đã xác minh)', fee: 'Phí công ty được hưởng', review: 'Chờ kế toán xác minh' };
  const econDefault = s => (s && s.econ) || (s && (s.cat === 'thuho' || (!s.cat && ['Vé thăm vịnh', 'Vé vào cảng'].includes(s.group))) ? 'pass' : 'resale'); // chủ doanh nghiệp xác nhận 14/12: vé cảng, vé vịnh là khoản thu hộ
  const econOfItem = i => (i && i.econ) || 'resale'; // phân loại đã ghi trên dòng Booking (dịch vụ hoặc vé); dòng cũ chưa ghi = công ty kinh doanh
  const itemEconSplit = items => { const o = { svc: 0, pass: 0, review: 0 }; for (const i of items) { if (['Hủy', 'Hoàn tiền'].includes(i.status)) continue; const v = +i.amount || 0, e = econOfItem(i); if (e === 'pass') o.pass += v; else { o.svc += v; if (e === 'review') o.review += v; } } return o; };
  const servicesOf = db => (db.services && db.services.length ? db.services : SERVICE_DEFAULT);
  const svcById = (db, id) => servicesOf(db).find(s => s.id === id) || null;
  const svcPrice = (s, type, group) => { group = VIP(group); const t = (s.types || []).find(x => x.t === type) || (s.types || [])[0] || {}; return { list: +t.list || +t[group] || 0, sale: +t[group] || +t.le || 0, cost: +t.cost || 0 }; };
  const COMBO_DEFAULT = [{ id: 'CB-01', name: 'Combo Studio 2 đêm + du thuyền + Onsen (mẫu)', components: [{ kind: 'room', type: 'Studio', nights: 2 }, { kind: 'ticket', product: 'DOL', qty: 2, day: 1 }, { kind: 'service', product: 'SV-ONSEN', type: 'Người lớn', qty: 2, day: 2 }], price: 4800000, active: true }];
  const combosOf = db => (db.combos && db.combos.length ? db.combos : COMBO_DEFAULT);
  // ===== DANH MỤC SẢN PHẨM CHUẨN (dùng chung: Booking, bảng giá, quỹ / tồn, đối tác, báo cáo) =====
  // Mã nhóm ổn định; dữ liệu cũ giữ nguyên, được ánh xạ qua svcCat / unitPCat (không gộp, không đổi tên dữ liệu cũ)
  // Mã nhóm chuẩn dùng chung danh mục, bộ lọc, bảng giá, Booking, báo cáo. Vé cảng / vé thăm vịnh = khoản thu hộ (không phải doanh thu bán hàng)
  const PCATS = [['can', 'Căn hộ'], ['villa', 'Villa'], ['hs', 'Homestay'], ['ks', 'Khách sạn'], ['dt', 'Vé du thuyền'], ['vc', 'Vé vui chơi'], ['onsen', 'Onsen'], ['combo', 'Combo'], ['khac', 'Dịch vụ khác'], ['thuho', 'Khoản thu hộ']];
  const SVC_CAT_CODES = ['ks', 'vc', 'onsen', 'khac', 'thuho']; // nhóm của một dịch vụ trong danh mục (lưu ở trường cat)
  const pcatName = k => k === 'thuho' ? 'Khoản thu hộ (vé cảng, vé vịnh)' : (PCATS.find(x => x[0] === k) || [k, k || ''])[1];
  // Nhóm cũ "Vé vui chơi, Onsen" gộp chung → tách theo tên có chữ Onsen (người quản lý đổi được ở từng dịch vụ); vé vịnh / cảng là khoản thu hộ, không phải sản phẩm kinh doanh
  // Dịch vụ: dùng mã cat đã lưu. Chỉ bản ghi cũ chưa có cat mới suy theo nhóm/tên (inferred = true để báo cáo đối chiếu)
  const svcCatInfo = s => { if (!s) return { cat: 'khac', inferred: true }; if (SVC_CAT_CODES.includes(s.cat)) return { cat: s.cat, inferred: false };
    return { cat: s.group === 'Khách sạn' ? 'ks' : ['Vé thăm vịnh', 'Vé vào cảng'].includes(s.group) ? 'thuho' : s.group === 'Vé vui chơi, Onsen' ? (/onsen|osen/i.test(s.name + ' ' + s.id) ? 'onsen' : 'vc') : 'khac', inferred: true }; };
  const svcCat = s => svcCatInfo(s).cat;
  // Căn: dùng trường cat của hồ sơ căn (Căn hộ / Villa / Homestay). Chỉ căn cũ chưa có cat mới suy theo loại căn / tên dự án
  const UNIT_CAT = { 'Căn hộ': 'can', 'Villa': 'villa', 'Homestay': 'hs' };
  const unitCatInfo = u => { if (!u) return { cat: 'can', inferred: true }; if (UNIT_CAT[u.cat]) return { cat: UNIT_CAT[u.cat], inferred: false };
    return { cat: /villa/i.test(u.type || '') ? 'villa' : /homestay/i.test((u.type || '') + ' ' + (u.building || '')) ? 'hs' : 'can', inferred: true }; };
  const unitPCat = u => unitCatInfo(u).cat;
  // Sản phẩm vé: vé du thuyền là sản phẩm bán; sản phẩm vé gắn cat “thuho” hoặc dòng đã ghi econ “pass” là khoản thu hộ
  const itemPCat = (db, i) => i.combo ? 'combo' : i.kind === 'room' ? unitPCat(db.units.find(u => u.id === i.unit)) : econOfItem(i) === 'pass' ? 'thuho' : i.kind === 'ticket' ? (((db.ticketProducts || []).find(p => p.id === i.product) || {}).cat === 'thuho' ? 'thuho' : 'dt') : i.kind === 'service' ? svcCat(svcById(db, i.product)) : 'khac';

  // ===== BẢNG GIÁ PHIÊN BẢN: cơ chế chung (nhóm giá, trạng thái, hiệu lực, lịch sử); phần cài đặt riêng theo từng nhóm sản phẩm =====
  const PL_GROUPS = [['le', 'Giá lẻ'], ['vip', 'Giá VIP (CTV & đại lý)'], ['dt', 'Đối tác chiến lược (nội bộ, tính giá sàn)'], ['ny', 'Giá niêm yết (tham khảo trước chiết khấu, không dùng để bán)']];
  const PL_GROUPS_OLD = [['ad', 'Giá quảng cáo cũ (đã bỏ, không dùng để bán)']]; // dữ liệu cũ vẫn giữ để xem, lưu trữ
  const PL_STATUS = ['Nháp', 'Áp dụng', 'Ngừng'];
  // nhóm giá dùng cho Booking: trực tiếp = Lẻ; CTV / đại lý = VIP, hoặc Đối tác khi hồ sơ CTV / đại lý cấu hình “Giá Đối tác” (mã 'dtp')
  const plGroupOfBk = g => g === 'le' ? 'le' : g === 'dtp' ? 'dt' : 'vip';
  const priceListsOf = db => db.priceLists || [];
  // Khoảng ngày: "yyyy-mm-dd → yyyy-mm-dd" (một lần) hoặc "mm-dd → mm-dd" (lặp hằng năm, được đi qua năm mới, VD 12-20 → 01-05)
  const plRanges = txt => String(txt || '').split(/[\n;]+/).map(x => x.trim()).filter(Boolean).map(x => { const m = x.split(/\s*(?:→|->|đến|den)\s*/); return [m[0].trim(), (m[1] || m[0]).trim()]; });
  const plRangeOk = txt => plRanges(txt).every(([a, b]) => (/^\d{4}-\d{2}-\d{2}$/.test(a) && /^\d{4}-\d{2}-\d{2}$/.test(b)) || (/^\d{2}-\d{2}$/.test(a) && /^\d{2}-\d{2}$/.test(b)));
  const plInRange = (d, txt) => plRanges(txt).some(([a, b]) => { if (/^\d{4}-/.test(a)) return d >= a && d <= b; const m = d.slice(5); return a <= b ? (m >= a && m <= b) : (m >= a || m <= b); });
  const plValid = (l, d) => l.status === 'Áp dụng' && !!l.from && d >= l.from && (!l.to || d <= l.to);
  const plActive = (db, cat, group, d, pred) => priceListsOf(db).filter(l => l.cat === cat && l.group === group && plValid(l, d) && (!pred || pred(l))).sort((a, b) => String(b.from).localeCompare(String(a.from)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0] || null;
  // Loại căn & view theo dự án: mỗi dự án tự khai báo; tên đồng nghĩa chỉ khi người quản lý cấu hình
  const projCfg = (db, b) => ((((db.salesSettings || {}).projects) || {})[b]) || null;
  const projSyn = (db, b, kind, v) => { const c = projCfg(db, b), m = (c && c.syn && c.syn[kind]) || {}; return m[v] || v; };
  const unitRType = (db, u) => projSyn(db, u.building, 'type', u.rtype || u.type || '');
  const unitPView = (db, u) => projSyn(db, u.building, 'view', u.pview || '');
  const plSeason = (l, d) => (l.seasons || []).find(s => plInRange(d, s.ranges)) || null;
  // ===== Âm lịch Việt Nam (thuật toán Hồ Ngọc Đức, múi giờ +7) =====
  const LUN_TZ = 7, INT = Math.floor;
  const jdFromDate = (dd, mm, yy) => { const a = INT((14 - mm) / 12), y = yy + 4800 - a, m = mm + 12 * a - 3; let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045; if (jd < 2299161) jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083; return jd; };
  const jdToDate = jd => { let a, b, c; if (jd > 2299160) { a = jd + 32044; b = INT((4 * a + 3) / 146097); c = a - INT((b * 146097) / 4); } else { b = 0; c = jd + 32082; } const d = INT((4 * c + 3) / 1461), e = c - INT((1461 * d) / 4), m = INT((5 * e + 2) / 153); return [e - INT((153 * m + 2) / 5) + 1, m + 3 - 12 * INT(m / 10), b * 100 + d - 4800 + INT(m / 10)]; };
  const newMoon = k => { const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = Math.PI / 180; let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3; Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3, Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3, F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M); C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr); C1 -= 0.0004 * Math.sin(dr * 3 * Mpr); C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M)); C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr)); C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    const deltat = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3 : -0.000278 + 0.000265 * T + 0.000262 * T2; return Jd1 + C1 - deltat; };
  const getNewMoonDay = k => INT(newMoon(k) + 0.5 + LUN_TZ / 24);
  const sunLong = jdn => { const T = (jdn - 2451545.5 - LUN_TZ / 24) / 36525, T2 = T * T, dr = Math.PI / 180, M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2, L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M); DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M); let L = (L0 + DL) * dr; L = L - Math.PI * 2 * INT(L / (Math.PI * 2)); return INT(L / Math.PI * 6); };
  const lunarMonth11 = yy => { const off = jdFromDate(31, 12, yy) - 2415021, k = INT(off / 29.530588853); let nm = getNewMoonDay(k); if (sunLong(nm) >= 9) nm = getNewMoonDay(k - 1); return nm; };
  const leapOffset = a11 => { const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5); let last, i = 1, arc = sunLong(getNewMoonDay(k + i)); do { last = arc; i++; arc = sunLong(getNewMoonDay(k + i)); } while (arc !== last && i < 14); return i - 1; };
  // Dương → âm: [ngày, tháng, năm âm, nhuận]
  function solar2lunar(dd, mm, yy) { const dayNumber = jdFromDate(dd, mm, yy), k = INT((dayNumber - 2415021.076998695) / 29.530588853); let monthStart = getNewMoonDay(k + 1); if (monthStart > dayNumber) monthStart = getNewMoonDay(k);
    let a11 = lunarMonth11(yy), b11 = a11, lunarYear; if (a11 >= monthStart) { lunarYear = yy; a11 = lunarMonth11(yy - 1); } else { lunarYear = yy + 1; b11 = lunarMonth11(yy + 1); }
    const lunarDay = dayNumber - monthStart + 1, diff = INT((monthStart - a11) / 29); let lunarLeap = 0, lunarMonth = diff + 11;
    if (b11 - a11 > 365) { const leapMonthDiff = leapOffset(a11); if (diff >= leapMonthDiff) { lunarMonth = diff + 10; if (diff === leapMonthDiff) lunarLeap = 1; } }
    if (lunarMonth > 12) lunarMonth -= 12; if (lunarMonth >= 11 && diff < 4) lunarYear -= 1; return [lunarDay, lunarMonth, lunarYear, lunarLeap]; }
  // Âm → dương (tháng thường, không nhuận): [ngày, tháng, năm] hoặc null nếu ngày âm không có trong năm đó
  function lunar2solar(ld, lm, ly, leap = 0) { let a11, b11; if (lm < 11) { a11 = lunarMonth11(ly - 1); b11 = lunarMonth11(ly); } else { a11 = lunarMonth11(ly); b11 = lunarMonth11(ly + 1); }
    const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853); let off = lm - 11; if (off < 0) off += 12;
    if (b11 - a11 > 365) { const leapOff = leapOffset(a11); let leapMonth = leapOff - 2; if (leapMonth < 0) leapMonth += 12; if (leap && lm !== leapMonth) return null; if (leap || off >= leapOff) off += 1; } else if (leap) return null;
    const monthStart = getNewMoonDay(k + off), next = getNewMoonDay(k + off + 1); if (ld < 1 || ld > next - monthStart) return null; return jdToDate(monthStart + ld - 1); }
  const pad2 = n => String(n).padStart(2, '0');
  const lunISO = (ld, lm, ly) => { const r = lunar2solar(ld, lm, ly); return r ? r[2] + '-' + pad2(r[1]) + '-' + pad2(r[0]) : null; };

  // Ngày lễ âm lịch: lfrom / lto = "MM-DD" hoặc "MM-cuoi" (ngày cuối tháng âm); ovr = { năm: "yyyy-mm-dd → yyyy-mm-dd" } nhập tay cho từng năm
  const lunParse = t => { const m = String(t || '').match(/^(\d{1,2})-(\d{1,2}|cuoi)$/); if (!m) return null; const mo = +m[1], dy = m[2] === 'cuoi' ? 'cuoi' : +m[2]; if (mo < 1 || mo > 12 || (dy !== 'cuoi' && (dy < 1 || dy > 30))) return null; return [dy, mo]; };
  const lunDay = (dy, mo, y) => dy === 'cuoi' ? (lunISO(30, mo, y) || lunISO(29, mo, y)) : lunISO(dy, mo, y);
  const lunCross = h => { const a = lunParse(h.lfrom), b = lunParse(h.lto); if (!a || !b) return false; const av = a[1] * 100 + (a[0] === 'cuoi' ? 31 : a[0]), bv = b[1] * 100 + (b[0] === 'cuoi' ? 31 : b[0]); return av > bv; };
  // Lần áp dụng của ngày lễ âm cho năm âm L (năm của ngày kết thúc): { start, end, ok, src, err }
  function holLunarOcc(h, L) { const ov = (h.ovr || {})[L]; if (ov) { const [a, b] = plRanges(ov)[0] || []; if (/^\d{4}-\d{2}-\d{2}$/.test(a || '') && /^\d{4}-\d{2}-\d{2}$/.test(b || '') && a <= b) return { start: a, end: b, ok: true, src: 'nhập tay' }; return { ok: false, err: 'ngày dương nhập tay cho năm ' + L + ' sai dạng hoặc ngày bắt đầu sau ngày kết thúc' }; }
    const a = lunParse(h.lfrom), b = lunParse(h.lto); if (!a || !b) return { ok: false, err: 'ngày âm sai dạng (nhập ngày/tháng âm, VD 10/3)' };
    const st = lunDay(a[0], a[1], lunCross(h) ? L - 1 : L), en = lunDay(b[0], b[1], L);
    if (!st) return { ok: false, err: 'năm âm ' + (lunCross(h) ? L - 1 : L) + ' không có ngày ' + a[0] + '/' + a[1] + ' âm' }; if (!en) return { ok: false, err: 'năm âm ' + L + ' không có ngày ' + b[0] + '/' + b[1] + ' âm' };
    if (st > en) return { ok: false, err: 'ngày bắt đầu sau ngày kết thúc' }; return { start: st, end: en, ok: true, src: 'quy đổi âm lịch' }; }
  const holHit = (h, d) => { if (h.cal !== 'lun') return plInRange(d, h.ranges); const Y = +d.slice(0, 4); for (const L of [Y, Y + 1]) { const o = holLunarOcc(h, L); if (o.ok && d >= o.start && d <= o.end) return true; } return false; };
  // Dữ liệu liên quan tới một mã căn (Booking, hợp đồng, bảng giá, phiếu việc, điện nước, tài sản…): quét mọi bộ dữ liệu, trừ nhật ký và cảnh báo tự sinh
  const UNIT_REF_SKIP = new Set(['units', 'log', 'securityLogs', 'history', 'alertStates', 'riskAlerts', 'version', 'seqs', 'seededAt']);
  const UNIT_REF_NAME = { commissions: 'Hoa hồng', commIncome: 'Hoa hồng được hưởng', invoices: 'Hóa đơn', riskAlerts: 'Cảnh báo', approvals: 'Phê duyệt', budgets: 'Ngân sách', recurringCosts: 'Chi phí định kỳ', shiftHandovers: 'Giao ca', bookings: 'Booking', contracts: 'Hợp đồng thuê', ownerContracts: 'Hợp đồng nhận vận hành', priceLists: 'Bảng giá', jobs: 'Phiếu công việc', issues: 'Phiếu xuất vật tư', laundry: 'Phiếu giặt', utilities: 'Điện nước', unitAssets: 'Tài sản trong căn', statements: 'Bảng kê chủ nhà', tools: 'CCDC, tài sản', ledger: 'Thu chi', claims: 'Bồi thường', guestRegs: 'Khai báo tạm trú', inspections: 'Kiểm tra căn', assetMoves: 'Điều chuyển tài sản', depositSettings: 'Cài đặt cọc', capacity: 'Cài đặt sức chứa' };
  function unitRefs(db, id) { const hit = v => { if (v === id) return true; if (Array.isArray(v)) return v.some(hit); if (v && typeof v === 'object') { for (const k in v) if (k === id || hit(v[k])) return true; } return false; };
    const out = []; for (const k of Object.keys(db || {})) { if (UNIT_REF_SKIP.has(k)) continue; const v = db[k];
      if (Array.isArray(v)) { const ids = v.filter(hit).map(x => (x && x.id) || '?'); if (ids.length) out.push({ k, name: UNIT_REF_NAME[k] || k, n: ids.length, ids: ids.slice(0, 6) }); }
      else if (v && typeof v === 'object' && hit(v)) out.push({ k, name: UNIT_REF_NAME[k] || k, n: 1, ids: [] }); }
    return out; }
  const unitArchived = u => !!(u && (u.archived || u.status === 'Ngừng kinh doanh'));
  const plHoliday = (l, d) => (l.holidays || []).find(h => holHit(h, d)) || null;
  // Các năm âm cần kiểm tra cho một bảng giá: từ năm bắt đầu đến năm kết thúc (+1 vì khoảng đi qua năm mới)
  const holYears = l => { const y0 = +(String(l.from || '').slice(0, 4)) || new Date().getFullYear(), y1 = +(String(l.to || '').slice(0, 4)) || y0 + 1; const out = []; for (let y = y0; y <= Math.min(y1 + 1, y0 + 5); y++) out.push(y); return out; };
  // Rà ngày lễ: tên là ngày lễ đã biết mà khai báo lệch (chỉ đánh dấu, không tự sửa)
  const HOL_KNOWN = [[/tết nguyên đán|nguyen dan|tết âm|tet am/i, 'lun'], [/giỗ tổ|gio to|hùng vương|hung vuong/i, 'lun'], [/trung thu|rằm tháng|ram thang|vu lan/i, 'lun'], [/30\/4|giải phóng|giai phong/i, 'sol', '04-30'], [/1\/5|quốc tế lao động|lao dong/i, 'sol', '05-01'], [/2\/9|quốc khánh|quoc khanh/i, 'sol', '09-02'], [/dương lịch|duong lich|năm mới|1\/1/i, 'sol', '01-01'], [/giáng sinh|noel|24\/12|25\/12/i, 'sol', '12-24']];
  function holIssues(l) { const out = []; for (const h of l.holidays || []) { const nm = String(h.name || '');
      for (const [re, cal, md] of HOL_KNOWN) { if (!re.test(nm)) continue;
        if (cal === 'lun' && h.cal !== 'lun') { out.push({ name: nm, msg: '“' + nm + '” là ngày lễ âm lịch nhưng đang khai báo theo dương lịch (' + (h.ranges || '') + ').' }); break; }
        if (cal === 'sol' && h.cal !== 'lun' && md) { const R = plRanges(h.ranges), hit = R.some(([a, b]) => { const A = a.length > 5 ? a.slice(5) : a, B = b.length > 5 ? b.slice(5) : b; return A <= B ? md >= A && md <= B : md >= A || md <= B; }); if (!hit) { out.push({ name: nm, msg: '“' + nm + '” không chứa ngày ' + md.split('-').reverse().join('/') + ' (đang khai báo ' + (h.ranges || '') + ').' }); break; } } }
      if (h.cal === 'lun') for (const L of holYears(l)) { const o = holLunarOcc(h, L); if (!o.ok) out.push({ name: nm, msg: '“' + nm + '” năm ' + L + ': ' + o.err + '.' }); } }
    return out; }
  // Chọn dòng giá cho một căn: dòng theo MÃ CĂN ưu tiên nhất, rồi theo TÒA, rồi dòng chung theo loại căn; view trùng đúng ưu tiên hơn “tất cả view”;
  // trong cùng mức, dòng đúng mùa hơn dòng mọi ngày. Không lấy giá căn / loại khác.
  const plRowScore = (r, u, rt, vw) => { const tw = String((u && u.tower) || '').trim();
    if (r.unit) { if (!u || r.unit !== u.id) return -1; return 300 + ((r.view || '') === (vw || '') && r.view ? 1 : 0); }
    if (r.rtype !== rt) return -1; if (r.view && r.view !== (vw || '')) return -1;
    if (r.tower) { if (r.tower !== tw) return -1; return 200 + (r.view ? 1 : 0); }
    return 100 + (r.view ? 1 : 0); };
  const plPick = (L, u, rt, vw, ss) => { let best = null, bs = -1; for (const r of L) { const sc0 = plRowScore(r, u, rt, vw); if (sc0 < 0) continue; const se = r.season || ''; if (se && se !== (ss || '')) continue; const sc = sc0 * 10 + (se ? 1 : 0); if (sc > bs) { bs = sc; best = r; } } return best; };
  const plRowCan = (l, rt, vw, ss, u) => plPick(l.rows || [], u, rt, vw, ss);
  // Bảng giá theo từng căn (unitId) được ưu tiên cho đúng căn đó và không bao giờ áp cho căn khác; không có thì dùng bảng chung theo loại căn
  const plCanList = (db, u, d, group) => plActive(db, unitPCat(u), group, d, l => (!l.partner || l.partner === u.building) && l.unitId === u.id) || plActive(db, unitPCat(u), group, d, l => (!l.partner || l.partner === u.building) && !l.unitId);
  function plNightCan(db, l, u, d) {
    const ss = plSeason(l, d), hol = plHoliday(l, d), rt = unitRType(db, u), vw = unitPView(db, u), r = plRowCan(l, rt, vw, ss ? ss.name : '', u), w = dow(d);
    const lbl = u.id + ' · ' + rt + (vw ? ' · ' + vw : '') + (ss ? ' · ' + ss.name : '');
    if (!r) return { d, p: 0, missing: 'Bảng giá ' + l.name + ' chưa có dòng ' + lbl };
    if (hol) return +r.hol ? { d, p: +r.hol, kind: hol.name || 'Ngày lễ' } : { d, p: 0, missing: 'Thiếu giá ngày lễ (' + (hol.name || d) + ') cho ' + lbl };
    const p = w === 5 && +r.fri ? +r.fri : w === 6 && +r.sat ? +r.sat : w === 0 && +r.sun ? +r.sun : +r.wd; // T6, T7, CN để trống = dùng giá ngày thường
    return p > 0 ? { d, p, kind: w === 5 && +r.fri ? 'T6' : w === 6 && +r.sat ? 'T7' : w === 0 && +r.sun ? 'CN' : 'Ngày thường' } : { d, p: 0, missing: 'Thiếu giá ngày thường cho ' + lbl };
  }
  // Gói 2 đêm (T5–T6, T6–T7 hoặc T7–CN) = tổng giá 2 đêm; không chồng lấn; đêm không ghép cặp dùng giá lẻ; có ngày lễ trong cặp thì không áp gói
  function plStayCan(db, l, u, from, to) {
    const N = []; for (let d = from; d < to; d = addDays(d, 1)) N.push(l.to && d > l.to ? { d, p: 0, missing: 'Ngoài thời gian hiệu lực của bảng giá ' + l.name } : plNightCan(db, l, u, d));
    const rt = unitRType(db, u), vw = unitPView(db, u);
    for (let i = 0; i < N.length - 1; i++) { const a = N[i], b = N[i + 1], wa = dow(a.d), wb = dow(b.d), pair = wa === 4 && wb === 5 ? 'T5-T6' : wa === 5 && wb === 6 ? 'T6-T7' : wa === 6 && wb === 0 ? 'T7-CN' : ''; // gói chỉ áp khi bảng có giá cho đúng cặp; không có thì xét cặp kế tiếp
      if (!pair || plHoliday(l, a.d) || plHoliday(l, b.d) || (l.to && b.d > l.to)) continue; const ss = plSeason(l, a.d); if (ss && plSeason(l, b.d) !== ss) continue;
      // gói đúng mùa được ưu tiên; gói để trống mùa = mọi mùa (giống dòng giá theo đêm)
      const PA = (l.packs || []).filter(x => x.pair === pair), sn = ss ? ss.name : '', pick = arr => plPick(arr.map(x => ({ ...x, season: '' })), u, rt, vw, '');
      let pk = pick(PA.filter(x => (x.season || '') === sn)); if ((!pk || !(+pk.price > 0)) && sn) pk = pick(PA.filter(x => !(x.season || ''))); if (!pk || !(+pk.price > 0)) continue;
      const h = Math.round(+pk.price / 2 / 1000) * 1000; Object.assign(a, { p: h, pk: pair, missing: '', kind: 'Gói ' + pair }); Object.assign(b, { p: +pk.price - h, pk: pair, missing: '', kind: 'Gói ' + pair }); i++; }
    return N;
  }
  // Vé (du thuyền, vé vui chơi, Onsen): giá theo sản phẩm × nhóm tuổi / loại vé × nhóm giá × ngày hiệu lực
  const plTicketList = (db, cat, product, group, d) => plActive(db, cat, group, d, l => (l.rows || []).some(r => r.product === product));
  const plBands = l => (l && l.bands && l.bands.length ? l.bands : []);
  const plTicketPrice = (l, product, band) => { const r = (l.rows || []).find(x => x.product === product && x.band === band); return r ? +r.price || 0 : 0; };
  // Giá một dòng vé: bảng giá phiên bản đang áp dụng (theo nhóm tuổi) nếu có; không có thì giá cơ bản trên sản phẩm cùng nhóm khách. Không lấy giá nhóm khác.
  function ticketLinePrice(db, i, group) { const L = plTicketList(db, 'dt', i.product, plGroupOfBk(group), i.date || today());
    if (L) { const b = plBands(L).find(x => x.k === i.band); return { price: b ? plTicketPrice(L, i.product, i.band) : 0, src: { id: L.id, name: L.name, group: L.group, ver: L.updatedAt || L.from }, band: b ? b.label : '', missing: !b ? 'Bảng giá ' + L.name + ' không có nhóm khách này' : !(plTicketPrice(L, i.product, i.band) > 0) ? 'Bảng giá ' + L.name + ' chưa có giá ' + b.label : '' }; }
    const tp = (db.ticketProducts || []).find(x => x.id === i.product) || {}, p = i.ptype === 'Trẻ em' && (tp.childPrices || {})[VIP(group)] ? +tp.childPrices[VIP(group)] : ticketPrice(db, i.product, group); return { price: p, src: null, missing: p > 0 ? '' : 'Sản phẩm chưa có giá ' + (group === 'le' ? 'lẻ' : 'VIP') }; }
  // Vé vui chơi / Onsen: bảng giá phiên bản (sản phẩm × loại vé) nếu có
  function svcListPrice(db, s, type, group, d) { const cat = svcCat(s); if (!['vc', 'onsen', 'khac'].includes(cat)) return null; const L = plActive(db, cat, plGroupOfBk(group), d || today(), l => (l.rows || []).some(r => r.product === s.id)); if (!L) return null;
    const r = (L.rows || []).find(x => x.product === s.id && x.band === type); return { price: r ? +r.price || 0 : 0, src: { id: L.id, name: L.name, group: L.group, ver: L.updatedAt || L.from }, missing: r && +r.price > 0 ? '' : 'Bảng giá ' + L.name + ' chưa có giá ' + type }; }
  // Kích hoạt: chỉ khi đủ điều kiện (ngày bắt đầu có năm, tuổi người lớn đã khai báo…)
  function plCheck(db, l) { const E = [];
    if (!l.from || !/^\d{4}-\d{2}-\d{2}$/.test(l.from)) E.push('Chưa có ngày bắt đầu hiệu lực (có năm).'); if (l.to && l.from && l.to < l.from) E.push('Ngày kết thúc trước ngày bắt đầu.');
    for (const s of (l.seasons || []).concat((l.holidays || []).filter(h => h.cal !== 'lun'))) if (!plRangeOk(s.ranges)) E.push('Khoảng ngày “' + (s.name || '') + '” sai dạng.');
    for (const h of (l.holidays || []).filter(h => h.cal === 'lun')) for (const L of holYears(l)) { const o = holLunarOcc(h, L); if (!o.ok) { E.push('Ngày lễ “' + (h.name || '') + '” năm ' + L + ': ' + o.err + ' — nhập ngày dương cụ thể cho năm ' + L + '.'); break; } }
    if (['dt', 'vc', 'onsen', 'khac'].includes(l.cat)) { const B = plBands(l); if (!B.length) E.push('Chưa khai báo nhóm tuổi / loại khách.'); if (l.cat === 'dt' && B.some(b => b.adult && !(+b.from > 0))) E.push('Chưa khai báo tuổi bắt đầu tính người lớn.'); if (l.cat === 'dt' && !l.ageRule) E.push('Chưa chọn cách tính tuổi.'); if (!(l.rows || []).some(r => +r.price > 0)) E.push('Chưa nhập giá.'); }
    if (['can', 'villa', 'hs'].includes(l.cat) && !(l.rows || []).some(r => +r.wd > 0)) E.push('Chưa nhập giá căn.');
    return E; }

  // Sức chứa dịch vụ theo ngày / khung giờ; 0 = không giới hạn (lấy theo yêu cầu, chờ nhà cung cấp xác nhận)
  const svcUsed = (db, product, date, time, exceptId) => db.bookings.filter(b => b.id !== exceptId && occupies(b)).reduce((t, b) => t + b.items.filter(i => i.kind === 'service' && i.product === product && (i.date || i.from) === date && (!time || !i.time || i.time === time)).reduce((x, i) => x + (+i.qty || 0) * (+i.rooms || 1), 0), 0);
  // Quỹ phòng khách sạn theo hạng / ngày: dòng bán trong quỹ mang mã quỹ (allot); đêm d tính khi from <= d < to
  const allotHit = (i, a, d) => i.kind === 'service' && i.allot === a.id && (i.from || i.date) <= d && d < (i.to || addDays(i.from || i.date, 1));
  const allotUsed = (db, a, d, except) => (db.bookings || []).filter(b => b.id !== except && occupies(b)).reduce((t, b) => t + b.items.filter(i => allotHit(i, a, d) && !['Hủy', 'Hoàn tiền'].includes(i.status)).reduce((x, i) => x + (+i.rooms || 1), 0), 0)
    + (db.bookings || []).filter(b => b.id !== except).reduce((t, b) => t + (b.cancels || []).filter(c => c.quota && c.quota !== 'return').reduce((x, c) => x + (c.items || []).filter(i => allotHit(i, a, d)).reduce((y, i) => y + (+i.rooms || 1), 0), 0), 0); // phòng quỹ đã hủy: chỉ trả quỹ khi khách sạn xác nhận
  function capacityIssue(db, b) { // kiểm tra tại máy chủ khi lưu: vượt quỹ vé, sức chứa dịch vụ, quỹ khách sạn
    if (!occupies(b)) return null;
    for (const i of b.items) if (i.kind === 'service' && i.allot && !['Hủy', 'Hoàn tiền'].includes(i.status)) { const a = (db.allotments || []).find(x => x.id === i.allot); if (!a) return 'Không có quỹ khách sạn ' + i.allot + '.'; for (let d = i.from || i.date; d < (i.to || addDays(i.from || i.date, 1)); d = addDays(d, 1)) { if (d < a.from || d > a.to || a.status !== 'Hiệu lực') return 'Đêm ' + d + ' ngoài thời gian quỹ ' + a.id + '.'; const own = b.items.filter(j => j.allot === a.id && !['Hủy', 'Hoàn tiền'].includes(j.status) && (j.from || j.date) <= d && d < (j.to || addDays(j.from || j.date, 1))).reduce((x, j) => x + (+j.rooms || 1), 0); if (allotUsed(db, a, d, b.id) + own > +a.rooms) return 'Quỹ khách sạn ' + a.id + ' đêm ' + d + ' đã hết (' + a.rooms + ' phòng).'; } }
    for (const i of b.items) { if (i.kind === 'service') { const s = svcById(db, i.product); if (s && +s.capacity > 0) { const used = svcUsed(db, i.product, i.date || i.from, i.time, b.id) + (+i.qty || 0) * (+i.rooms || 1); if (used > +s.capacity) return 'Dịch vụ ' + s.name + ' ngày ' + (i.date || i.from) + ' hết quỹ (sức chứa ' + s.capacity + ').'; } }
      if (i.kind === 'ticket' && i.lot) { const l = db.ticketLots.find(x => x.id === i.lot); if (l) { const sold = db.bookings.filter(x => x.id !== b.id && occupies(x)).reduce((t, x) => t + x.items.filter(j => j.kind === 'ticket' && j.lot === i.lot).reduce((a, j) => a + j.qty, 0), 0); if (sold + i.qty > l.received) return 'Lô voucher ' + i.lot + ' không đủ vé (còn ' + Math.max(0, l.received - sold) + ').'; } } }
    return null;
  }
  // ---------- Chính sách thanh toán theo từng dòng dịch vụ ----------
  const PAY_MODES = ['Thu đủ 100%', 'Đặt trước số tiền', 'Tỷ lệ %', 'Công nợ được duyệt'];
  const PAY_DUE = ['Trước khi xác nhận', 'Trước check-in', 'Khi check-in', 'Khi check-out', 'Ngày giờ thỏa thuận'];
  const PAYPOL_DEFAULT = [{ id: 'TT-PHONG', name: 'Căn hộ: đặt trước số tiền thỏa thuận', kind: 'room', group: '*', product: '*', supplier: '*', cust: '*', mode: 'Đặt trước số tiền', amount: 500000, pct: 0, due: 'Khi check-in' },
    { id: 'TT-VE', name: 'Vé du thuyền: thu đủ trước khi xác nhận', kind: 'ticket', group: '*', product: '*', supplier: '*', cust: '*', mode: 'Thu đủ 100%', amount: 0, pct: 100, due: 'Trước khi xác nhận' },
    { id: 'TT-DV', name: 'Khách sạn, vé vui chơi, dịch vụ: thu đủ trước khi xác nhận', kind: 'service', group: '*', product: '*', supplier: '*', cust: '*', mode: 'Thu đủ 100%', amount: 0, pct: 100, due: 'Trước khi xác nhận' }];
  const payPoliciesOf = db => { const L = ((db.salesSettings || {}).payPolicies); return L && L.length ? L : PAYPOL_DEFAULT; };
  function payPolicyFor(db, b, i) { // chính sách cụ thể nhất; trùng mức ưu tiên mà khác nhau thì không tự áp dụng
    const g = i.kind === 'service' ? (svcById(db, i.product) || {}).group : '', sup = i.kind === 'service' ? (svcById(db, i.product) || {}).supplier : i.kind === 'ticket' ? ((db.ticketProducts.find(p => p.id === i.product) || {}).supplier) : '';
    const c = payPoliciesOf(db).filter(p => p.active !== false && (p.kind === '*' || p.kind === i.kind) && (!p.group || p.group === '*' || p.group === g) && (!p.product || p.product === '*' || p.product === i.product || p.product === i.unit) && (!p.supplier || p.supplier === '*' || p.supplier === sup) && (!p.cust || p.cust === '*' || p.cust === b.group || p.cust === b.customer));
    const sc = p => (p.product && p.product !== '*' ? 8 : 0) + (p.supplier && p.supplier !== '*' ? 4 : 0) + (p.cust && p.cust !== '*' ? 2 : 0) + (p.group && p.group !== '*' ? 1 : 0) + (p.kind !== '*' ? 0.5 : 0);
    c.sort((a, x) => sc(x) - sc(a)); if (!c.length) return { mode: 'Thu đủ 100%', amount: 0, pct: 100, due: 'Trước khi xác nhận', policy: '', note: 'Không có chính sách: mặc định thu đủ' };
    if (c[1] && sc(c[1]) === sc(c[0]) && (c[1].mode !== c[0].mode || +c[1].amount !== +c[0].amount)) return { mode: '', conflict: c[0].id + ' / ' + c[1].id, policy: '', note: 'Chính sách mâu thuẫn — chọn tay' };
    return { mode: c[0].mode, amount: +c[0].amount || 0, pct: +c[0].pct || 0, due: c[0].due, policy: c[0].id };
  }
  const lineRequired = i => { const p = i.pay || {}, a = +i.amount || 0; return p.mode === 'Thu đủ 100%' ? a : p.mode === 'Đặt trước số tiền' ? Math.min(a, +p.amount || 0) : p.mode === 'Tỷ lệ %' ? Math.round(a * (+p.pct || 0) / 100) : p.mode === 'Công nợ được duyệt' ? (p.approvedBy ? 0 : a) : a; };
  const lineKey = (i, k) => String(i.uid != null ? i.uid : k);
  // Phân bổ tiền thu cho từng dòng: phần chỉ định trước, phần chưa chỉ định đề xuất ưu tiên dòng phải thu đủ 100% rồi đến tiền đặt trước phòng
  function lineAlloc(b) {
    const paid = {}, items = b.items.map((i, k) => [lineKey(i, k), i]); for (const [k] of items) paid[k] = 0; let pool = 0;
    const base = b.allocBase; let pi = 0; // booking cũ đã chuyển đổi: các lần thu trước khi chuyển dùng bảng phân bổ đã duyệt
    if (base) { for (const [k, v] of Object.entries(base.map || {})) if (paid[k] != null) paid[k] += +v || 0; else pool += +v || 0; pool += +base.unalloc || 0; }
    for (const p of b.payments || []) { if (ptype(p) !== 'room') continue; if (base && pi++ < base.n) continue; let left = p.amount; for (const a of p.alloc || []) if (paid[String(a.uid)] != null) { paid[String(a.uid)] += +a.amount; left -= +a.amount; } pool += left; }
    const order = items.slice().sort(([, x], [, y]) => ((x.pay || {}).mode === 'Thu đủ 100%' ? 0 : 1) - ((y.pay || {}).mode === 'Thu đủ 100%' ? 0 : 1));
    for (const pass of ['req', 'all']) for (const [k, i] of order) { if (pool <= 0) break; const need = (pass === 'req' ? lineRequired(i) : +i.amount || 0) - paid[k]; if (need > 0) { const x = Math.min(need, pool); paid[k] += x; pool -= x; } }
    return { paid, unalloc: pool };
  }
  const LINE_ST = ['Nháp', 'Giữ chỗ', 'Chờ đối tác', 'Chờ thanh toán', 'Xác nhận', 'Đã sử dụng', 'Hủy', 'Hoàn tiền'];
  const lineStatus = (b, i) => (i.status && ['Hủy', 'Hoàn tiền'].includes(b.status) && !['Hủy', 'Hoàn tiền'].includes(i.status)) ? b.status : (i.status && b.status === 'Hoàn thành' && ['Nháp', 'Giữ chỗ', 'Chờ thanh toán', 'Chờ đối tác', 'Xác nhận'].includes(i.status)) ? 'Đã sử dụng' : i.status || ({ 'Báo giá': 'Nháp', 'Giữ chỗ': 'Giữ chỗ', 'Chờ thanh toán': 'Chờ thanh toán', 'Xác nhận': 'Xác nhận', 'Đang sử dụng': 'Xác nhận', 'Hoàn thành': 'Đã sử dụng', 'Hủy': 'Hủy', 'Hoàn tiền': 'Hoàn tiền' }[b.status] || 'Nháp');
  function rollupStatus(b) { // trạng thái booking cha tổng hợp từ các dòng
    const st = b.items.map(i => lineStatus(b, i)).filter(s => !['Hủy', 'Hoàn tiền'].includes(s));
    if (!st.length) return b.status === 'Hoàn tiền' ? 'Hoàn tiền' : 'Hủy';
    if (st.every(s => s === 'Đã sử dụng')) return 'Hoàn thành';
    if (st.some(s => s === 'Xác nhận' || s === 'Đã sử dụng')) return b.status === 'Đang sử dụng' ? 'Đang sử dụng' : 'Xác nhận';
    if (st.some(s => s === 'Chờ thanh toán')) return 'Chờ thanh toán';
    if (st.some(s => s === 'Giữ chỗ' || s === 'Chờ đối tác')) return 'Giữ chỗ';
    return 'Báo giá';
  }
  // Phân bổ giảm giá / giá trọn gói xuống các dòng theo tỷ trọng giá bán; tổng sau phân bổ bằng đúng giá chốt
  function allocDiscount(lines, discount) {
    const gross = lines.reduce((t, l) => t + (+l.gross || 0), 0); let left = Math.round(discount || 0);
    lines.forEach((l, k) => { const d = k === lines.length - 1 ? left : Math.round((discount || 0) * (+l.gross || 0) / (gross || 1)); left -= d; l.discount = d; l.amount = (+l.gross || 0) - d;
      if (l.kind === 'room' && l.nights) { const g = l.nights.reduce((t, n) => t + (+n.p0 || +n.p), 0); let rem = l.amount; l.nights.forEach((n, j) => { if (n.p0 == null) n.p0 = n.p; const v = j === l.nights.length - 1 ? rem : Math.round(l.amount * n.p0 / (g || 1)); rem -= v; n.p = v; }); } });
    return lines;
  }

  // ---------- Dịch vụ vận hành ----------
  const svcKey = (job, unit) => job.type === 'Dọn phòng' ? 'Dọn ' + unit.type : job.type;
  const teamCost = (db, job) => { if (job.source !== 'team') return 0; const t = db.teams.find(x => x.id === job.team); const u = db.units.find(x => x.id === job.unit); return t?.prices?.[svcKey(job, u)] || 0; };
  const ownerFee = (db, job) => { const u = db.units.find(x => x.id === job.unit); if (!u || u.mode !== 'Nhận vận hành') return 0; return db.ownerPrices[svcKey(job, u)] || 0; };
  const DONE = ['Hoàn thành', 'Nghiệm thu'];




  // ---------- Tiền cọc, hủy booking, tài sản, bồi thường ----------
  const PTYPE = { room: 'Tiền phòng / cọc giữ phòng', asset: 'Cọc đảm bảo tài sản', claim: 'Thu đền bù, phụ thu' };
  const DEP_DEFAULT = { roomPct: 30, asset: { Studio: 1000000, '1PN': 1000000, '2PN': 1500000, '3PN': 2000000, Villa: 3000000 } };
  const depSettings = db => { const d = db.depositSettings || {}; return { roomPct: d.roomPct != null ? +d.roomPct : DEP_DEFAULT.roomPct, asset: { ...DEP_DEFAULT.asset, ...(d.asset || {}) } }; };
  // Cọc tài sản theo căn: mức riêng của căn > chính sách chủ nhà (căn nhận vận hành) > mức theo loại căn; booking có thể điều chỉnh riêng (b.assetDepReq)
  const unitAssetDep = (db, uid) => { const D = db.depositSettings || {}, u = (db.units || []).find(x => x.id === uid) || {}, U = D.unit || {}, O = D.owner || {};
    if (U[uid] != null && U[uid] !== '') return +U[uid]; if (u.owner && u.mode !== 'Công ty thuê' && O[u.owner] != null && O[u.owner] !== '') return +O[u.owner]; return +(depSettings(db).asset[u.type] || 0); };
  const assetDepReq = (db, b) => b.assetDepReq != null ? +b.assetDepReq : b.items.filter(i => i.kind === 'room' && !['Hủy', 'Hoàn tiền'].includes(i.status)).reduce((t, i) => t + unitAssetDep(db, i.unit), 0);
  const roomDepReq = (db, b) => b.roomDepReq != null ? +b.roomDepReq : Math.round(bkTotal(b) * depSettings(db).roomPct / 100 / 1000) * 1000;
  const assetDeducted = b => (b.assetDeductions || []).reduce((t, x) => t + x.amount, 0);
  const assetCollected = b => (b.payments || []).filter(p => ptype(p) === 'asset' && p.amount > 0).reduce((t, p) => t + p.amount, 0);
  const assetRefunded = b => -(b.payments || []).filter(p => ptype(p) === 'asset' && p.amount < 0).reduce((t, p) => t + p.amount, 0);
  const assetHeld = b => paidOf(b, 'asset') - assetDeducted(b);
  const cancelsOf = b => b.cancels || [];
  // V5-16.4: tiền đã hoàn thực tế theo từng lần hủy (phiếu hoàn gắn cancelRef); còn phải hoàn = thống nhất hoàn − đã hoàn
  const cxRefunded = (b, c) => -(b.payments || []).filter(p => p.cancelRef === c.id && +p.amount < 0).reduce((t, p) => t + (+p.amount || 0), 0);
  const cxRefundLeft = (b, c) => c.handling === 'Hoàn tiền cho khách' ? Math.max(0, (+c.refundDue || 0) - cxRefunded(b, c)) : 0;
  const cxSupGot = (db, b, c) => (db.ledger || []).filter(l => l.type === 'thu' && l.ref === 'cx:' + b.id + ':' + c.id && !['Hủy'].includes(l.status)).reduce((t, l) => t + (+l.amount || 0), 0);
  const cancelSum = (b, k) => cancelsOf(b).reduce((t, c) => t + (+c[k] || 0), 0);
  const legacyCancel = b => ['Hủy', 'Hoàn tiền'].includes(b.status) && !cancelsOf(b).length;
  // Nghĩa vụ tiền phòng của khách: giá trị còn hiệu lực + tiền cọc bị mất + phí hủy phải thu − bồi thường công ty trả khách
  const roomOwed = b => legacyCancel(b) ? bkPaid(b) : (isActive(b) ? bkTotal(b) : 0) + cancelSum(b, 'forfeited') + cancelSum(b, 'extraDue') - cancelSum(b, 'compensation');
  const roomBalance = b => bkPaid(b) - roomOwed(b); // > 0: công ty đang giữ tiền của khách (phải hoàn / bảo lưu); < 0: khách còn nợ
  const CANCEL_REASONS = ['Khách hàng chủ động hủy', 'Khách không đến nhận phòng', 'Thời tiết, bão gió, lệnh cấm biển', 'Nhà tàu hủy chuyến / ngừng hoạt động', 'Công ty hủy', 'Chủ nhà hủy', 'Nhà cung cấp hủy', 'Hai bên thỏa thuận hủy', 'Nguyên nhân khác'];
  const CUSTOMER_FAULT = ['Khách hàng chủ động hủy', 'Khách không đến nhận phòng'];
  const CANCEL_DEFAULT = [
    { id: 'HUY-01', name: 'Phòng: mốc 15 / 7 ngày (minh họa)', product: 'room', group: '*', unitType: '*', unit: '*', from: '2026-01-01', to: '', rules: [{ days: 15, lose: 0 }, { days: 7, lose: 50 }, { days: 0, lose: 100 }], noShow: 100, feeType: 'none', fee: 0, active: true },
    { id: 'HUY-02', name: 'Vé du thuyền (minh họa)', product: 'ticket', group: '*', unitType: '*', unit: '*', from: '2026-01-01', to: '', rules: [{ days: 3, lose: 0 }, { days: 0, lose: 100 }], noShow: 100, feeType: 'none', fee: 0, active: true },
    { id: 'HUY-03', name: 'Combo phòng + tàu (minh họa)', product: 'combo', group: '*', unitType: '*', unit: '*', from: '2026-01-01', to: '', rules: [{ days: 15, lose: 0 }, { days: 7, lose: 50 }, { days: 0, lose: 100 }], noShow: 100, feeType: 'none', fee: 0, active: true }];
  const cancelPoliciesOf = db => (db.cancelPolicies && db.cancelPolicies.length ? db.cancelPolicies : CANCEL_DEFAULT);
  const itemStart = i => i.kind === 'room' ? i.from : (i.date || i.from);
  function cancelPolicyFor(db, b) {
    const hasR = b.items.some(i => i.kind === 'room'), hasT = b.items.some(i => i.kind === 'ticket'), prod = hasR && hasT ? 'combo' : hasR ? 'room' : 'ticket';
    const start = b.items.map(itemStart).sort()[0] || today(), r0 = b.items.find(i => i.kind === 'room'), u = r0 ? db.units.find(x => x.id === r0.unit) || {} : {};
    const c = cancelPoliciesOf(db).filter(p => p.active !== false && (!p.from || p.from <= start) && (!p.to || p.to >= start) && (p.product === '*' || p.product === prod || (prod === 'combo' && p.product === 'room')) && (!p.group || p.group === '*' || p.group === b.group) && (!p.unitType || p.unitType === '*' || p.unitType === u.type) && (!p.unit || p.unit === '*' || p.unit === u.id));
    const sc = p => (p.unit && p.unit !== '*' ? 8 : 0) + (p.unitType && p.unitType !== '*' ? 4 : 0) + (p.product === prod ? 2 : 0) + (p.group && p.group !== '*' ? 1 : 0);
    const p = c.sort((a, x) => sc(x) - sc(a))[0]; return p ? JSON.parse(JSON.stringify(p)) : null;
  }
  // Tính hủy: idx = vị trí các sản phẩm hủy (mặc định tất cả). Khách có lỗi mới áp chính sách mất cọc / phí hủy.
  function cancelCalc(db, b, o = {}) {
    const all = b.items.map((_, k) => k), idx = (o.items && o.items.length ? o.items : all).filter(k => b.items[k]), full = idx.length === b.items.length;
    const V = idx.reduce((t, k) => t + (b.items[k].amount || 0), 0) + (full ? (b.surcharge || 0) + surTotal(b) : surLines(b).filter(l => idx.some(k => String(b.items[k].uid != null ? b.items[k].uid : k) === String(l.ref))).reduce((t, l) => t + (+l.amount || 0), 0)), Rt = bkTotal(b) - V;
    const P = bkPaid(b) - cancelSum(b, 'forfeited') - cancelSum(b, 'extraDue') + cancelSum(b, 'compensation'); // tiền phòng khách còn giữ trong booking
    const A = Rt + V > 0 ? Math.max(0, P) * V / (Rt + V) : Math.max(0, P);
    const pol = b.cancelPolicy || cancelPolicyFor(db, b), at = o.at || today(), start = idx.map(k => itemStart(b.items[k])).sort()[0] || at, days = diff(at, start);
    const fault = CUSTOMER_FAULT.includes(o.reason || CUSTOMER_FAULT[0]), noShow = o.reason === 'Khách không đến nhận phòng';
    let lose = 0; if (pol && fault) { if (noShow) lose = +pol.noShow || 0; else { const r = (pol.rules || []).slice().sort((x, y) => y.days - x.days).find(x => days >= x.days); lose = r ? +r.lose : 100; } }
    const fee = pol && fault ? (pol.feeType === 'fixed' ? +pol.fee || 0 : pol.feeType === 'pct' ? V * (+pol.fee || 0) / 100 : 0) : 0;
    const penalty = Math.round(A * lose / 100 + fee), forfeited = Math.min(Math.round(A), penalty), extraDue = penalty - forfeited;
    const refundDue = Math.max(0, Math.round(P - Rt - forfeited));
    return { idx, full, V, Rt, P, A: Math.round(A), pol, days, lose, fee: Math.round(fee), penalty, forfeited, extraDue, refundDue, fault };
  }
  // ---- Tài sản ----
  const ASSET_GROUPS = ['Thiết bị điện tử, điện lạnh', 'Chăn ga và đồ vải', 'Đồ dùng nhà bếp', 'Thiết bị và đồ dùng khác', 'Vật tư tiêu hao'];
  const MOVE_TYPES = { 'Bàn giao ban đầu': { use: 1 }, 'Cấp thêm': { use: 1 }, 'Mua bổ sung': { use: 1 }, 'Thay thế': { use: 1, rep: 1 }, 'Hỏng': { use: -1, dmg: 1 }, 'Sửa xong': { use: 1, dmg: -1 }, 'Mất': { use: -1, lost: 1 }, 'Thanh lý': { dmg: -1 }, 'Kiểm kê điều chỉnh': { use: 1 } };
  const ASSET_DEFAULT = [
    ['TS-001', 'Khăn mặt', 'Chăn ga và đồ vải', 25000, 50000], ['TS-002', 'Khăn tắm', 'Chăn ga và đồ vải', 80000, 150000], ['TS-003', 'Vỏ gối', 'Chăn ga và đồ vải', 60000, 100000], ['TS-004', 'Ga giường', 'Chăn ga và đồ vải', 250000, 400000],
    ['TS-005', 'Cốc uống nước', 'Đồ dùng nhà bếp', 20000, 50000], ['TS-006', 'Bát ăn cơm', 'Đồ dùng nhà bếp', 15000, 30000], ['TS-007', 'Đĩa', 'Đồ dùng nhà bếp', 30000, 60000], ['TS-008', 'Móc quần áo', 'Thiết bị và đồ dùng khác', 10000, 20000],
    ['TS-009', 'Thẻ thang máy', 'Thiết bị và đồ dùng khác', 200000, 300000], ['TS-010', 'Thẻ phòng', 'Thiết bị và đồ dùng khác', 100000, 200000], ['TS-011', 'Điều khiển tivi', 'Thiết bị và đồ dùng khác', 150000, 250000], ['TS-012', 'Điều khiển điều hòa', 'Thiết bị và đồ dùng khác', 150000, 250000],
    ['TS-013', 'Ấm siêu tốc', 'Thiết bị điện tử, điện lạnh', 250000, 400000], ['TS-014', 'Máy sấy tóc', 'Thiết bị điện tử, điện lạnh', 300000, 500000]]
    .map(([id, name, group, cost, lostPrice]) => ({ id, name, group, unit: 'Chiếc', cost, lostPrice, damagePrice: Math.round(lostPrice * 0.5 / 1000) * 1000, repairMode: 'Theo chi phí sửa chữa thực tế', from: '2026-01-01', active: true, note: 'Giá minh họa, cần giám đốc thiết lập' }));
  const TEMPLATE_DEFAULT = { Studio: { 'TS-001': 2, 'TS-002': 2, 'TS-003': 2, 'TS-004': 1, 'TS-005': 2, 'TS-008': 6, 'TS-009': 1, 'TS-010': 1, 'TS-011': 1, 'TS-012': 1, 'TS-013': 1, 'TS-014': 1 } };
  TEMPLATE_DEFAULT['1PN'] = { ...TEMPLATE_DEFAULT.Studio, 'TS-006': 4, 'TS-007': 4, 'TS-005': 4 };
  TEMPLATE_DEFAULT['2PN'] = { ...TEMPLATE_DEFAULT['1PN'], 'TS-001': 4, 'TS-002': 4, 'TS-003': 4, 'TS-004': 2, 'TS-012': 2, 'TS-010': 2, 'TS-008': 10 };
  TEMPLATE_DEFAULT['3PN'] = { ...TEMPLATE_DEFAULT['2PN'], 'TS-001': 6, 'TS-002': 6, 'TS-003': 6, 'TS-004': 3, 'TS-012': 3, 'TS-010': 3, 'TS-006': 6, 'TS-007': 6, 'TS-005': 6 };
  TEMPLATE_DEFAULT.Villa = { ...TEMPLATE_DEFAULT['3PN'], 'TS-001': 10, 'TS-002': 10, 'TS-003': 10, 'TS-004': 5, 'TS-012': 5, 'TS-006': 10, 'TS-007': 10, 'TS-005': 10, 'TS-008': 20 };
  // Danh mục phụ thu & dịch vụ phát sinh (giá minh họa; công ty tự sửa, không lập trình cứng)
  const SUR_GROUPS = ['Lưu trú', 'Du thuyền'];
  const SUR_UNITS = { 'khách': ['persons'], 'khách/đêm': ['persons', 'nights'], 'Booking': ['qty'], 'Lần': ['qty'], 'giờ': ['hours'], 'người': ['persons'], 'người/giờ': ['persons', 'hours'], 'người/ngày': ['persons', 'nights'], 'người/đêm': ['persons', 'nights'], 'Người/đêm': ['persons', 'nights'], 'trẻ em': ['children'], 'trẻ em/đêm': ['children', 'nights'], 'đệm': ['qty'], 'đệm/đêm': ['qty', 'nights'], 'căn': ['qty'], 'căn/đêm': ['qty', 'nights'], 'phòng': ['qty'], 'giường': ['qty'], 'giường/đêm': ['qty', 'nights'], 'bộ': ['qty'], 'chiếc': ['qty'], 'suất': ['qty'], 'vé': ['qty'], 'lượt': ['qty'], 'chuyến': ['qty'], 'kg': ['qty'], 'Kg': ['qty'], 'Món': ['qty'], 'gói dịch vụ': ['qty'], 'Đơn vị tùy chỉnh': ['qty'] };
  const SUR_FIELDS = { qty: 'Số lượng', persons: 'Số người', children: 'Số trẻ em', hours: 'Số giờ', nights: 'Số đêm / ngày' };
  const SUR_BENEFIT = ['Công ty', 'Chủ nhà', 'Chia theo hợp đồng', 'Thu hộ nhà cung cấp'];
  const SUR_BEARER = ['Công ty', 'Chủ nhà', 'Nhà cung cấp', 'Không phát sinh chi phí riêng'];
  const SURCHARGE_DEFAULT = [['PT-01', 'Check-in sớm', 200000, 'Lần', 'Trước 12:00, tùy phòng trống'], ['PT-02', 'Check-out muộn', 200000, 'Lần', 'Sau 12:00, tối đa 16:00'], ['PT-03', 'Khách ở thêm người', 150000, 'Người/đêm', 'Quá số khách tiêu chuẩn'], ['PT-04', 'Vệ sinh phát sinh ngoài tiêu chuẩn', 300000, 'Lần', 'Bẩn bất thường'], ['PT-05', 'Dọn phòng bổ sung', 150000, 'Lần', 'Theo yêu cầu'], ['PT-06', 'Giặt là bổ sung', 50000, 'Kg', 'Theo yêu cầu'], ['PT-07', 'Vật tư có tính phí', 0, 'Món', 'Theo giá niêm yết'], ['PT-08', 'Dịch vụ khác', 0, 'Lần', ''],
    ['PT-09', 'Phụ thu quá giờ', 100000, 'giờ', 'Theo giờ thực tế sau giờ tiêu chuẩn'], ['PT-10', 'Phụ thu trẻ em', 100000, 'trẻ em/đêm', 'Theo chính sách trẻ em của căn'], ['PT-11', 'Kê thêm giường', 300000, 'giường/đêm', ''], ['PT-12', 'Thêm đệm', 150000, 'chiếc', ''], ['PT-13', 'Thêm chăn, ga, gối', 100000, 'bộ', ''], ['PT-14', 'Suất ăn sáng bổ sung', 150000, 'suất', ''], ['PT-15', 'Sử dụng bếp BBQ', 300000, 'Lần', ''], ['PT-16', 'Phụ thu thú cưng', 200000, 'Lần', ''], ['PT-17', 'Phụ thu ngày lễ', 300000, 'căn/đêm', 'Ngày lễ, Tết'],
    ['PT-21', 'Vé vào cổng', 50000, 'vé', '', 'Du thuyền'], ['PT-22', 'Vé tham quan vịnh chưa gồm trong giá', 290000, 'vé', '', 'Du thuyền'], ['PT-23', 'Phụ thu trẻ em đi kèm vé chính', 150000, 'trẻ em', 'Theo độ tuổi, chiều cao của nhà cung cấp', 'Du thuyền'], ['PT-24', 'Phụ thu cuối tuần, ngày lễ', 100000, 'người', '', 'Du thuyền'], ['PT-25', 'Chèo Kayak', 100000, 'người', '', 'Du thuyền'], ['PT-26', 'Thuyền nan', 100000, 'người', '', 'Du thuyền'], ['PT-27', 'Xe đưa đón', 300000, 'chuyến', '', 'Du thuyền'], ['PT-28', 'Nâng hạng dịch vụ', 500000, 'người', '', 'Du thuyền'], ['PT-29', 'Suất ăn, đồ uống bổ sung', 150000, 'suất', '', 'Du thuyền']]
    .map(([id, name, price, unit, cond, group]) => ({ id, name, price, unit, cond, group: group || 'Lưu trú', from: '2026-01-01', to: '', active: true }));
  const surNorm = s => ({ group: 'Lưu trú', scope: '', cost: 0, season: 'Tất cả', commission: false, beneficiary: 'Công ty', bearer: 'Không phát sinh chi phí riêng', supplier: '', ...s, prices: { le: +s.price || 0, ctv: +s.price || 0, dl: +s.price || 0, owner: 0, ...(s.prices || {}) } });
  const surFactor = l => (SUR_UNITS[l.unit] || ['qty']).reduce((t, k) => t * (l[k] != null && l[k] !== '' ? +l[k] : 1), 1);
  const surCalc = l => Math.max(0, Math.round(surFactor(l) * (+l.price || 0)) - (+l.discount || 0));
  const surCostOf = l => Math.round(surFactor(l) * (+l.cost || 0));
  const surOk = l => (l.status || 'Hiệu lực') === 'Hiệu lực';
  const surLines = b => (b.surcharges || []).filter(surOk);
  const surTotal = b => surLines(b).reduce((t, l) => t + (+l.amount || 0), 0);
  // Phụ thu thuộc căn: theo sản phẩm được gắn (uid của dòng phòng), không gắn thì căn đầu tiên của booking; kỳ = tháng phát sinh
  function surFor(db, m, pick) {
    const out = [];
    for (const b of db.bookings) { if (!isActive(b)) continue; for (const l of surLines(b)) { if (ym(l.date || b.createdAt || today()) !== m) continue; const it = b.items.find(i => l.ref != null && l.ref !== '' && String(i.uid) === String(l.ref)) || (l.ref === 'ticket' ? b.items.find(i => i.kind === 'ticket') : null) || b.items.find(i => i.kind === 'room') || b.items[0]; if (pick(it, b, l)) out.push({ b, l, it }); } }
    return out;
  }
  function surUnit(db, unitId, m) { // phân loại theo bên hưởng / bên chịu chi phí
    const r = { co: 0, owner: 0, share: 0, cost: 0, costOwner: 0, passThru: 0 };
    for (const { l } of surFor(db, m, it => it && it.kind === 'room' && it.unit === unitId)) {
      const a = +l.amount || 0, c = surCostOf(l);
      if (l.beneficiary === 'Chủ nhà') r.owner += a; else if (l.beneficiary === 'Chia theo hợp đồng') r.share += a; else if (l.beneficiary === 'Thu hộ nhà cung cấp') r.passThru += a; else r.co += a;
      if (l.beneficiary !== 'Thu hộ nhà cung cấp') { if (l.bearer === 'Chủ nhà') r.costOwner += c; else if (l.bearer === 'Công ty' || l.bearer === 'Nhà cung cấp') r.cost += c; }
    }
    return r;
  }
  const surTickets = (db, m) => surFor(db, m, it => it && it.kind === 'ticket').reduce((t, { l }) => { if (l.beneficiary !== 'Thu hộ nhà cung cấp') { t.rev += +l.amount || 0; t.cost += surCostOf(l); } return t; }, { rev: 0, cost: 0 });
  // ===== Phụ thu lưu trú mở rộng: loại, phạm vi ưu tiên, cách tính, tự tính theo đêm / theo khách (không cố định đơn giá trong mã nguồn) =====
  const SUR_KINDS = ['Theo thời gian', 'Theo số khách', 'Nhận / trả phòng', 'Dịch vụ'];
  const SUR_TIME_RULES = ['Cuối tuần', 'Ngày lễ', 'Tết Dương lịch', 'Tết Nguyên đán', 'Mùa cao điểm', 'Sự kiện', 'Lưu trú ngắn ngày'];
  // [mã, tên, độ ưu tiên]: phạm vi càng hẹp càng ưu tiên; chính sách riêng của căn / hợp đồng nguồn cung thắng mặc định
  const SUR_SCOPES = [['all', 'Toàn hệ thống', 0], ['product', 'Sản phẩm (vé du thuyền, dịch vụ)', 95], ['cgroup', 'Đối tượng khách', 20], ['channel', 'Kênh bán hàng', 30], ['project', 'Dự án', 40], ['utype', 'Loại căn hộ', 50], ['hotel', 'Khách sạn', 60], ['roomtype', 'Hạng phòng khách sạn', 70], ['supplier', 'Nhà cung cấp', 80], ['contract', 'Hợp đồng nguồn cung', 90], ['unit', 'Mã căn hộ', 100], ['villa', 'Villa', 100]];
  const SUR_METHODS = ['Số tiền theo đơn vị tính', '% giá phòng'];
  const SUR_PCT_BASE = ['Giá phòng từng đêm', 'Tổng tiền phòng của dòng'];
  // Khoản chuẩn theo yêu cầu nghiệp vụ: chỉ tên + đơn vị + quy tắc, KHÔNG có đơn giá (giám đốc nhập)
  const SUR_STD = [
    ['Theo thời gian', 'Cuối tuần', 'căn/đêm', { timeRule: 'Cuối tuần' }], ['Theo thời gian', 'Ngày lễ', 'căn/đêm', { timeRule: 'Ngày lễ' }], ['Theo thời gian', 'Tết Dương lịch', 'căn/đêm', { timeRule: 'Tết Dương lịch' }], ['Theo thời gian', 'Tết Nguyên đán', 'căn/đêm', { timeRule: 'Tết Nguyên đán' }], ['Theo thời gian', 'Mùa cao điểm', 'căn/đêm', { timeRule: 'Mùa cao điểm' }], ['Theo thời gian', 'Ngày có sự kiện đặc biệt', 'căn/đêm', { timeRule: 'Sự kiện' }], ['Theo thời gian', 'Lưu trú ngắn ngày', 'căn/đêm', { timeRule: 'Lưu trú ngắn ngày', minNights: 2 }],
    ['Theo số khách', 'Thêm người lớn', 'người/đêm', { guestRole: 'adult' }], ['Theo số khách', 'Thêm trẻ em', 'trẻ em/đêm', { guestRole: 'child' }], ['Theo số khách', 'Kê thêm giường', 'giường/đêm'], ['Theo số khách', 'Thêm đệm', 'bộ'], ['Theo số khách', 'Thêm chăn, ga, gối', 'bộ'], ['Theo số khách', 'Thêm suất ăn sáng', 'suất'],
    ['Nhận / trả phòng', 'Nhận phòng sớm', 'giờ', { ciRole: 'early' }], ['Nhận / trả phòng', 'Trả phòng muộn', 'giờ', { ciRole: 'late' }], ['Nhận / trả phòng', 'Lưu trú quá giờ', 'giờ'], ['Nhận / trả phòng', 'Gia hạn thêm đêm', 'căn/đêm'],
    ...['Dọn phòng phát sinh', 'Thay chăn ga', 'Thú cưng', 'Gửi xe', 'Sử dụng bếp', 'BBQ', 'Than nướng', 'Karaoke', 'Làm nóng bể bơi', 'Điện nước vượt định mức', 'Tổ chức tiệc', 'Dọn vệ sinh sau tiệc', 'Hỗ trợ ngoài giờ', 'Đưa đón khách', 'Các dịch vụ khác'].map(n => ['Dịch vụ', n, 'Lần'])];
  const nrm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
  const surKindOf = s => s.kind || (/cuoi tuan|ngay le|\btet\b|cao diem|su kien|ngan ngay/.test(nrm(s.name)) ? 'Theo thời gian' : /check-?in som|nhan (phong )?som|check-?out muon|tra (phong )?muon|qua gio|gia han/.test(nrm(s.name)) ? 'Nhận / trả phòng' : /them nguoi|o them|tre em|giuong|dem\b|chan|ga goi|an sang|nguoi lon/.test(nrm(s.name)) ? 'Theo số khách' : 'Dịch vụ');
  // Chỉ tự tính khi giám đốc đã bật rõ quy tắc trên khoản (không đoán theo tên để không tự đổi giá Booking đang bán)
  const surGuestRole = s => s.guestRole || '';
  const surTimeRuleOf = s => s.timeRule || (/tet nguyen dan|am lich/.test(nrm(s.name)) ? 'Tết Nguyên đán' : /tet duong|nam moi/.test(nrm(s.name)) ? 'Tết Dương lịch' : /cuoi tuan/.test(nrm(s.name)) && !/le/.test(nrm(s.name)) ? 'Cuối tuần' : /ngay le/.test(nrm(s.name)) && !/cuoi tuan/.test(nrm(s.name)) ? 'Ngày lễ' : /cao diem/.test(nrm(s.name)) ? 'Mùa cao điểm' : /su kien/.test(nrm(s.name)) ? 'Sự kiện' : /ngan ngay/.test(nrm(s.name)) ? 'Lưu trú ngắn ngày' : '');
  // Tên tương đương của khoản chuẩn trong danh mục cũ → không thêm trùng
  const SUR_ALIAS = { 'them nguoi lon': ['khach o them nguoi', 'them nguoi', 'o them nguoi'], 'them tre em': ['tre em'], 'nhan phong som': ['check-in som', 'checkin som'], 'tra phong muon': ['check-out muon', 'checkout muon'], 'luu tru qua gio': ['qua gio'], 'them suat an sang': ['suat an sang bo sung', 'an sang bo sung'], 'thu cung': [], 'ngay le': [], 'don phong phat sinh': ['don phong bo sung', 've sinh phat sinh ngoai tieu chuan'], 'bbq': ['su dung bep bbq'], 'dua don khach': ['xe dua don'], 'cac dich vu khac': ['dich vu khac'], 'them chan, ga, goi': [], 'them dem': [], 'ke them giuong': [] };
  const surBareName = n => nrm(n).replace(/^phu thu\s+/, '').trim();
  const surCiRole = s => s.ciRole || (/nhan (phong )?som|check-?in som/.test(nrm(s.name)) ? 'early' : /tra (phong )?muon|check-?out muon/.test(nrm(s.name)) ? 'late' : '');
  const surStdMissing = db => { const L = surchargesOf(db).map(s => surBareName(s.name)); return SUR_STD.filter(([, n]) => { const b = nrm(n), al = SUR_ALIAS[b] || []; return !L.some(a => a === b || al.includes(a)); }); };
  const surFam = s => s.base || s.id;
  // Booking mới chỉ lưu Nguồn Booking (đã gộp kênh tiếp nhận): suy ra kênh bán hàng để khớp phụ thu theo kênh. Booking cũ dùng kênh đã ghi.
  const SRC_CH = { NK01: 'Facebook', NK02: 'Facebook', NK03: 'TikTok', NK04: 'Zalo công ty', NK13: 'Zalo công ty', NK05: 'Điện thoại công ty', NK14: 'Điện thoại công ty' };
  const chOfSrc = src => SRC_CH[src] || '';
  const scopeRank = t => (SUR_SCOPES.find(x => x[0] === t) || [0, 0, 0])[2];
  const surScopeType = s => s.scopeType || (s.scope ? 'codes' : 'all');
  const surScopeVals = s => (Array.isArray(s.scopeVals) ? s.scopeVals : String(s.scopeVals || s.scope || '').split(',')).map(x => String(x).trim()).filter(Boolean);
  // Ngữ cảnh của một dòng Booking để so phạm vi áp dụng
  function surCtx(db, it, b) {
    b = b || {}; const c = { cgroup: b.group || '', channel: b.channel || chOfSrc(b.src) };
    if (it && it.kind === 'room') { const u = db.units.find(x => x.id === it.unit) || {}; const d0 = it.from || today(); const k = (db.contracts || []).concat(db.ownerContracts || []).find(x => x.unit === u.id && (!x.start || x.start <= d0) && (!x.end || x.end >= d0));
      Object.assign(c, { unit: u.id, villa: /villa/i.test(u.type || '') ? u.id : '', project: u.building || '', utype: u.type || '', contract: k ? k.id : '', supplier: u.owner || '' }); }
    else if (it && it.kind === 'service') { const s = svcById(db, it.product) || {}; Object.assign(c, { hotel: s.group === 'Khách sạn' ? s.id : '', roomtype: s.group === 'Khách sạn' ? s.id + '|' + (it.type || '') : '', supplier: s.supplierId || s.supplier || '', product: s.id }); }
    else if (it && it.kind === 'ticket') { const p = (db.ticketProducts || []).find(x => x.id === it.product) || {}; Object.assign(c, { supplier: p.supplier || '', product: p.id }); }
    return c;
  }
  const surScopeHit = (s, c) => { const t = surScopeType(s), v = surScopeVals(s); if (t === 'all' || !v.length) return true; if (t === 'codes') return v.some(x => x === c.unit || x === c.product); return v.includes(String(c[t] || '')); };
  const surRank = s => { const t = surScopeType(s); return t === 'codes' ? 100 : scopeRank(t); };
  const surDateOk = (s, d) => s.active !== false && (!s.from || d >= s.from) && (!s.to || d <= s.to);
  // Chọn đúng một mức áp dụng trong cùng khoản (khoản gốc + các mức riêng theo phạm vi): phạm vi hẹp nhất thắng
  function surResolve(db, fam, c, d) { const L = surchargesOf(db).map(surNorm).filter(s => surFam(s) === fam && surDateOk(s, d) && surScopeHit(s, c)); return L.sort((a, b) => surRank(b) - surRank(a) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0] || null; }
  const surFamilies = (db, pred) => [...new Set(surchargesOf(db).map(surNorm).filter(pred).map(surFam))];
  const surParseRanges = t => String(t || '').split(/[\n;]+/).map(x => x.trim()).filter(Boolean).map(x => { const m = x.split(/\s*(?:→|->|:|đến|den)\s*/); return [m[0], m[1] || m[0]]; }).filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r[0]));
  const surTimeHit = (db, s, d, nightsN) => { const r = s.timeRule, R = surParseRanges(s.ranges), inR = R.some(([a, b]) => d >= a && d <= b);
    if (r === 'Cuối tuần') return isWeekend(d); if (r === 'Ngày lễ') return inRanges(d, (((db.salesSettings || {}).calendar) || {}).holidays) || inR; if (r === 'Tết Dương lịch') return R.length ? inR : d.slice(5) === '01-01';
    if (r === 'Tết Nguyên đán' || r === 'Sự kiện') return inR; if (r === 'Mùa cao điểm') return dayKind(db, d) === 'high' || inR; if (r === 'Lưu trú ngắn ngày') return nightsN < (+s.minNights || 2); return false; };
  // Phụ thu của bảng giá (fromList / onePrice): một giá chung cho mọi nhóm khách; các giá cũ khác nhau → 0 (chờ chọn giá chung, không tự chọn)
  const surOneCore = s => { const p = s.prices || {}; if (s.onePrice) return +s.price || +p.le || 0; const u = [...new Set(['le', 'ctv', 'dl'].map(k => +p[k] || 0).filter(v => v > 0))]; return u.length === 1 ? u[0] : u.length ? null : +s.price || 0; };
  const surPrice = (s, group) => { const p = s.prices || {}; if (s.fromList || s.onePrice) { const o = surOneCore(s); return o == null ? 0 : o; } return group === 'ctv' ? +p.ctv || +s.price || 0 : group === 'dt' || group === 'dtp' ? +p.dl || +s.price || 0 : +p.le || +s.price || 0; };
  const surPerNight = (s, group, nightPrice) => s.method === '% giá phòng' ? Math.round((+s.pct || 0) * nightPrice / 100 / 1000) * 1000 : surPrice(s, group);
  // Phụ thu tự tính cho một dòng căn: theo từng đêm (thời gian) và theo số khách vượt tiêu chuẩn
  function surAutoStay(db, it, b, pol) {
    if (!it || it.kind !== 'room') return []; const group = (b || {}).group || 'le', c = surCtx(db, it, b), N = (it.nights || it._nights || []), out = [];
    // 1) theo thời gian: mỗi đêm lấy khoản cao nhất trong nhóm không cộng dồn, cộng thêm các khoản được phép cộng dồn
    const fams = surFamilies(db, s => surKindOf(s) === 'Theo thời gian'), acc = {};
    for (const n of N) { const hits = []; for (const f of fams) { const s = surResolve(db, f, c, n.d); if (!s || s.inclInRoom || !surTimeHit(db, s, n.d, N.length)) continue; const a = surPerNight(s, group, +n.p || 0); if (a > 0) hits.push({ s, a }); }
      const solo = hits.filter(h => !h.s.stack).sort((x, y) => y.a - x.a || (+y.s.priority || 0) - (+x.s.priority || 0))[0]; for (const h of (solo ? [solo] : []).concat(hits.filter(h => h.s.stack))) { const o = acc[h.s.id] || (acc[h.s.id] = { s: h.s, nights: [] }); o.nights.push({ d: n.d, a: h.a }); } }
    for (const { s, nights } of Object.values(acc)) { const amt = nights.reduce((t, x) => t + x.a, 0), costN = s.method === '% giá phòng' ? 0 : +s.cost || 0;
      out.push({ auto: 'time', code: s.id, fam: surFam(s), name: s.name, kind: 'Theo thời gian', group: 'Lưu trú', unit: 'Lần', qty: 1, price: amt, cost: costN * nights.length, amount: amt, nightsDetail: nights, beneficiary: s.beneficiary, bearer: s.bearer, supplier: s.supplier || '', commission: !!s.commission, date: nights[0].d, catalogPrice: amt }); }
    // 2) theo số khách: vượt tiêu chuẩn nhưng trong sức chứa (vượt tối đa bị chặn ở bước kiểm tra)
    const nN = N.length, xa = Math.max(0, (+it.adults || 0) - (+pol.stdAdults || 0)), xc = Math.max(0, (+it.children || 0) - (+pol.stdChildren || 0));
    for (const [role, cnt, fld] of [['adult', xa, 'persons'], ['child', xc, 'children']]) { if (!cnt || !nN) continue;
      const fam = surFamilies(db, s => surKindOf(s) === 'Theo số khách' && surGuestRole(s) === role)[0], s = fam ? surResolve(db, fam, c, N[0].d) : null;
      const own = role === 'adult' ? +pol.extraAdult || 0 : +pol.extraChild || 0, price = own || (s ? surPerNight(s, group, +N[0].p || 0) : 0);
      out.push({ auto: 'guest', code: s ? s.id : '', fam: fam || '', name: (role === 'adult' ? 'Thêm người lớn' : 'Thêm trẻ em') + (s ? '' : ''), kind: 'Theo số khách', group: 'Lưu trú', unit: role === 'adult' ? 'người/đêm' : 'trẻ em/đêm', [fld]: cnt, nights: nN, price, cost: s && !own ? +s.cost || 0 : 0, amount: cnt * nN * price, beneficiary: s ? s.beneficiary : 'Công ty', bearer: s ? s.bearer : 'Không phát sinh chi phí riêng', supplier: s ? s.supplier || '' : '', date: N[0].d, catalogPrice: price, policySrc: own ? 'Chính sách riêng của căn' : s ? 'Danh mục ' + s.id : 'Chưa đặt giá', missing: !price }); }
    return out;
  }
  // Phụ thu inbound theo khách trên vé du thuyền: chỉ khi khoản phụ thu bật “inbound”, theo quốc tịch khách và cài đặt áp dụng trẻ em
  const natNorm = x => String(x || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  function surAutoTicket(db, it, b) { if (!it || it.kind !== 'ticket' || !(+it.qty > 0)) return []; const d = it.date || today(), group = (b || {}).group || 'le', tp = (db.ticketProducts || []).find(x => x.id === it.product) || {}, out = [];
    const L = surchargesOf(db).map(surNorm).filter(s => s.inbound && surDateOk(s, d) && (surScopeType(s) !== 'product' || !surScopeVals(s).length || surScopeVals(s).some(v => v === it.product || v === tp.ship || v === tp.name)));
    for (const s of L) { const adult = it.adult != null ? !!it.adult : it.ptype !== 'Trẻ em', nat = (b || {}).nat, ex = String(s.natExempt || '').split(',').map(natNorm).filter(Boolean);
      let miss = ''; if (!adult && !s.applyChildren) miss = 'Chưa cài đặt phụ thu inbound có tính cho trẻ em hay không'; else if (!adult && s.applyChildren === 'Không') continue; if (!miss && !String(nat || '').trim()) miss = 'Chưa chọn quốc tịch khách'; if (!miss && ex.includes(natNorm(nat))) continue;
      const price = surPrice(s, group), cnt = +it.qty; if (!miss && !(price > 0)) miss = 'Chưa đặt giá phụ thu';
      out.push({ auto: 'inbound', code: s.id, fam: surFam(s), name: s.name, kind: s.kind || 'Dịch vụ', group: s.group, unit: 'khách', persons: cnt, qty: 1, price, cost: +s.cost || 0, amount: miss ? 0 : cnt * price, beneficiary: s.beneficiary, bearer: s.bearer, supplier: s.supplier || '', date: d, catalogPrice: price, policySrc: 'Danh mục ' + s.id + (it.ptype ? ' · ' + it.ptype : ''), missing: miss }); }
    return out; }
  const unitPolicy = u => ({ stdAdults: 2, stdChildren: 0, maxGuests: (u && u.guests) || 2, checkIn: '14:00', checkOut: '12:00', freeMin: 30, hourPrice: 100000, rounding: 'Làm tròn lên giờ', halfDayHours: 4, halfDayPct: 50, fullDayHours: 8, extraAdult: 0, kids: '', ...((u && u.policy) || {}) });
  // Giá kỳ vọng của một khoản phụ thu tự tính / nhận sớm – trả muộn / theo % để đối chiếu khi ghi (máy chủ dùng lại)
  function surExpectedPrice(db, n, b) { const it = (b.items || []).find((i, k) => String(i.uid != null ? i.uid : k) === String(n.ref)); if (!it) return null; const u = db.units.find(x => x.id === it.unit);
    if (n.auto === 'inbound') { const m = surAutoTicket(db, it, b).find(a => (a.code || '') === (n.code || '')); return m && !m.missing ? m.price : null; }
    if (n.auto) { const m = surAutoStay(db, it, b, unitPolicy(u)).find(a => a.auto === n.auto && (a.code || '') === (n.code || '') && a.name === n.name); return m ? m.price : null; }
    if (n.el && it.kind === 'room') { const fam = surFamilies(db, s => surCiRole(s) === n.el.kind)[0], s = fam ? surResolve(db, fam, surCtx(db, it, b), n.el.kind === 'early' ? it.from : it.to) : null; const pol = { ...unitPolicy(u), ...(s && s.unit === 'giờ' && surPrice(s, b.group) ? { hourPrice: surPrice(s, b.group) } : {}) }; return surEarlyLate(db, b, it, n.el.kind, n.el.time, pol).amount; }
    const s = n.code ? surchargesOf(db).map(surNorm).find(x => x.id === n.code) : null; if (s && s.method === '% giá phòng' && it.kind === 'room') { const ns = it.nights || [], base = s.pctBase === 'Tổng tiền phòng của dòng' ? ns.reduce((t, x) => t + (+x.p || 0), 0) : +(ns[0] || {}).p || 0; return Math.round(base * (+s.pct || 0) / 100 / 1000) * 1000; } return null; }
  // Nhận sớm / trả muộn: số giờ so với giờ chuẩn của căn, tiền theo quy tắc quá giờ (miễn phí, làm tròn, nửa ngày, cả ngày) và xung đột lịch
  function surEarlyLate(db, b, it, kind, time, pol) {
    const toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
    const std = kind === 'early' ? pol.checkIn : pol.checkOut, diff = kind === 'early' ? toMin(std) - toMin(time) : toMin(time) - toMin(std), mins = Math.max(0, diff - (+pol.freeMin || 0));
    const hours = mins <= 0 ? 0 : /phút/.test(pol.rounding || '') ? Math.round(mins / 60 * 100) / 100 : /nửa giờ/.test(pol.rounding || '') ? Math.ceil(mins / 30) / 2 : Math.ceil(mins / 60), night = ((it.nights || [])[kind === 'early' ? 0 : (it.nights || []).length - 1] || {}).p || 0;
    let amt = 0, rule = ''; if (hours > 0) { if (+pol.fullDayHours && hours >= +pol.fullDayHours) { amt = night; rule = 'từ ' + pol.fullDayHours + ' giờ = 1 đêm'; } else if (+pol.halfDayHours && hours >= +pol.halfDayHours) { amt = Math.round(night * (+pol.halfDayPct || 0) / 100); rule = 'từ ' + pol.halfDayHours + ' giờ = ' + pol.halfDayPct + '% giá đêm'; } else { amt = Math.round(hours * (+pol.hourPrice || 0)); rule = hours + ' giờ × ' + (+pol.hourPrice || 0); } }
    const d = kind === 'early' ? it.from : it.to, warn = [];
    for (const x of db.bookings) { if (x.id === b.id || !isActive(x)) continue; for (const j of x.items) if (j.kind === 'room' && j.unit === it.unit && (kind === 'early' ? j.to === d : j.from === d)) warn.push((kind === 'early' ? 'Booking trước ' : 'Booking sau ') + x.id + (kind === 'early' ? ' trả căn ' : ' nhận căn ') + 'cùng ngày ' + d + ' — ảnh hưởng thời gian dọn & bàn giao.'); }
    for (const j of (db.jobs || [])) if (j.unit === it.unit && j.date === d && /dọn/i.test(j.type || '') && !DONE.includes(j.status)) warn.push('Việc ' + (j.type || 'dọn') + ' ' + (j.id || '') + ' ngày ' + d + ' chưa hoàn thành.');
    return { hours, mins, amount: amt, rule, warn, std };
  }
  const assetsOf = db => (db.assets && db.assets.length ? db.assets : ASSET_DEFAULT);
  const surchargesOf = db => (db.surchargeItems && db.surchargeItems.length ? db.surchargeItems : SURCHARGE_DEFAULT);
  const templatesOf = db => ({ ...TEMPLATE_DEFAULT, ...(db.assetTemplates || {}) });
  const assetById = (db, id) => assetsOf(db).find(a => a.id === id) || { id, name: id, lostPrice: 0, damagePrice: 0 };
  // Giá đền bù hiệu lực: giá riêng của căn (nếu có) → giá danh mục
  const lostPriceOf = (db, unit, asset) => { const ua = (db.unitAssets || []).find(x => x.unit === unit && x.asset === asset); return ua && ua.lostPrice != null && ua.lostPrice !== '' ? +ua.lostPrice : +assetById(db, asset).lostPrice || 0; };
  const damagePriceOf = (db, unit, asset) => { const ua = (db.unitAssets || []).find(x => x.unit === unit && x.asset === asset); return ua && ua.damagePrice != null && ua.damagePrice !== '' ? +ua.damagePrice : +assetById(db, asset).damagePrice || 0; };
  // Số lượng tài sản của căn tính từ chứng từ, không sửa trực tiếp
  function unitAssetState(db, unit) {
    return (db.unitAssets || []).filter(x => x.unit === unit).map(ua => {
      const o = { ...ua, a: assetById(db, ua.asset), initial: +ua.initialQty || 0, inUse: +ua.initialQty || 0, damaged: 0, lost: 0, replaced: 0, added: 0, moves: [] };
      for (const mv of (db.assetMoves || []).filter(x => x.unit === unit && x.asset === ua.asset)) { const t = MOVE_TYPES[mv.type] || {}, q = +mv.qty || 0; o.inUse += (t.use || 0) * q; o.damaged += (t.dmg || 0) * q; o.lost += (t.lost || 0) * q; o.replaced += (t.rep || 0) * q; if (['Cấp thêm', 'Mua bổ sung', 'Thay thế'].includes(mv.type)) o.added += q; o.moves.push(mv); }
      o.current = o.inUse + o.damaged; return o;
    });
  }
  // Phiếu bồi thường: chỉ phiếu đã duyệt mới là nghĩa vụ của khách; đang tranh chấp / miễn thì không ghi nhận thu nhập
  const claimTotal = c => (c.lines || []).reduce((t, l) => t + (+l.amount || 0), 0) + (c.surcharges || []).reduce((t, l) => t + (+l.amount || 0), 0);
  const claimOk = c => c.status === 'Đã duyệt';
  const claimDeducted = (db, c) => { const b = db.bookings.find(x => x.id === c.booking); return b ? (b.assetDeductions || []).filter(d => d.claim === c.id).reduce((t, d) => t + d.amount, 0) : 0; };
  const claimCollected = (db, c) => { const b = db.bookings.find(x => x.id === c.booking); return b ? (b.payments || []).filter(p => ptype(p) === 'claim' && p.claim === c.id).reduce((t, p) => t + p.amount, 0) : 0; };
  const claimDue = (db, c) => claimOk(c) ? claimTotal(c) - claimDeducted(db, c) - claimCollected(db, c) : 0;
  // Tỷ lệ tiền cọc khách hủy thuộc chủ nhà: theo hợp đồng; chưa đặt thì như doanh thu lưu trú (phần sau phí quản lý)
  const cancelOwnerPct = oc => !oc ? 0 : oc.cancelOwnerPct != null && oc.cancelOwnerPct !== '' ? +oc.cancelOwnerPct : Math.round((1 - (+oc.rate || 0)) * 100);
  // Phần lãi lỗ phát sinh từ hủy, bồi thường, phụ thu, sửa chữa — theo căn, theo tháng (không phải dòng tiền)
  function extrasForUnit(db, unitId, m) {
    const oc = db.ownerContracts.find(c => c.unit === unitId), ownPct = cancelOwnerPct(oc) / 100;
    const r = { cancelIncome: 0, cancelOwner: 0, cancelCost: 0, claimCo: 0, claimOwner: 0, surcharge: 0, repairCo: 0, repairOwner: 0 };
    for (const b of db.bookings) for (const c of cancelsOf(b)) if (ym(c.at) === m) {
      const its = c.items || [], tot = its.reduce((t, i) => t + (i.amount || 0), 0) || 1, mine = its.filter(i => i.kind === 'room' && i.unit === unitId).reduce((t, i) => t + (i.amount || 0), 0);
      if (!mine) continue; const sh = mine / tot, inc = ((+c.forfeited || 0) + (+c.extraDue || 0)) * sh;
      r.cancelIncome += inc; r.cancelOwner += inc * ownPct; r.cancelCost += ((+c.supplierCost || 0) + (+c.compensation || 0)) * sh;
    }
    for (const c of (db.claims || [])) if (c.unit === unitId && claimOk(c) && ym(c.date) === m) {
      for (const l of c.lines || []) { if (l.to === 'Chủ nhà') r.claimOwner += +l.amount || 0; else r.claimCo += +l.amount || 0; }
      for (const l of c.surcharges || []) r.surcharge += +l.amount || 0;
    }
    for (const mv of (db.assetMoves || [])) if (mv.unit === unitId && ym(mv.date) === m && +mv.cost > 0) { if (mv.bearer === 'Chủ nhà') r.repairOwner += +mv.cost; else r.repairCo += +mv.cost; }
    for (const k in r) r[k] = Math.round(r[k]);
    return r;
  }
  // Phần hủy thuộc vé du thuyền (không gắn căn)
  function cancelTickets(db, m) { let inc = 0, cost = 0; for (const b of db.bookings) for (const c of cancelsOf(b)) if (ym(c.at) === m) { const its = c.items || [], tot = its.reduce((t, i) => t + (i.amount || 0), 0) || 1, t = its.filter(i => i.kind !== 'room').reduce((x, i) => x + (i.amount || 0), 0); if (!t) continue; inc += ((+c.forfeited || 0) + (+c.extraDue || 0)) * t / tot; cost += ((+c.supplierCost || 0) + (+c.compensation || 0)) * t / tot; } return { inc: Math.round(inc), cost: Math.round(cost) }; }

  // ---------- Hoa hồng bán hàng ----------
  // Mức, cách tính, điều kiện đều lấy từ dữ liệu (cài đặt được); dưới đây chỉ là mặc định ban đầu.
  const LEAD = { 'tu-tim': 'Khách lẻ do nhân viên tự tìm, chốt', 'phan-giao': 'Khách bán lẻ', ctv: 'CTV, đại lý đang hợp tác', buon: 'Bán buôn, đối tác', 'phat-trien': 'Nhân viên phát triển đối tác mới', 'khach-cu': 'Khách cũ quay lại', khac: 'Khác' };
  const CHANNEL = ['Nhóm Zalo', 'Zalo công ty', 'Điện thoại công ty', 'Facebook', 'TikTok', 'Cổng CTV', 'Khác']; // kênh dùng cho Booking mới
  const CHANNEL_OLD = ['Zalo cá nhân', 'Điện thoại', 'Điện thoại nhân viên', 'Facebook Messenger', 'Tin nhắn TikTok', 'Trực tiếp', 'Website']; // ngừng dùng, giữ để xem / báo cáo dữ liệu cũ
  const CMETHOD = { unit: 'Theo căn (phòng khách sạn)', night: 'Theo đêm phòng', booking: 'Theo booking', ticket: 'Theo số vé', pctRevenue: '% doanh thu ròng', pctProfit: '% lợi nhuận gộp (trước hoa hồng)' };
  const CROLE = { pool: 'Quỹ chung chia theo tỷ lệ', closer: 'Người chốt khách', finder: 'Người giới thiệu / tìm khách', admin: 'Sale Admin xử lý đơn', partner: 'Phát triển / phụ trách đối tác' };
  const CGROUP = { '*': 'Mọi nhóm khách', le: 'Khách bán lẻ', ctv: 'Khách CTV giới thiệu', dt: 'Khách công ty đối tác' };
  const CPRODUCT = { '*': 'Mọi sản phẩm', room: 'Phòng, căn hộ', villa: 'Villa', hotel: 'Khách sạn', ticket: 'Vé du thuyền', combo: 'Combo', other: 'Dịch vụ khác' };
  const COMM_DEFAULT = [
    { id: 'CS-01', name: 'Đơn đối tác, bán buôn: quỹ chung (chưa đặt mức — giám đốc cấu hình)', lead: 'buon', product: '*', staff: '*', method: 'unit', rate: 0, from: '2026-01-01', to: '', active: true },
    { id: 'CS-02', name: 'Đơn CTV, đại lý: quỹ chung (chưa đặt mức — giám đốc cấu hình)', lead: 'ctv', product: '*', staff: '*', method: 'unit', rate: 0, from: '2026-01-01', to: '', active: true },
    { id: 'CS-05', name: 'Sale Admin xử lý đơn CTV, đại lý (chưa đặt mức — giám đốc cấu hình)', role: 'admin', lead: '*', group: '*', product: '*', staff: '*', method: 'booking', rate: 0, from: '2026-01-01', to: '', active: true },
    { id: 'CS-03', name: 'Nhân viên tự tìm, chốt khách lẻ: 50.000đ/căn', lead: 'tu-tim', product: 'room', staff: '*', method: 'unit', rate: 50000, from: '2026-01-01', to: '', active: true },
    { id: 'CS-04', name: 'Khách công ty phân giao (cài đặt riêng)', lead: 'phan-giao', product: '*', staff: '*', method: 'unit', rate: 0, from: '2026-01-01', to: '', active: true }];
  const COMM_SET_DEFAULT = { requirePaid: true, requireUsed: true, cancelKeep: false, startMonth: '' };
  // startMonth: chỉ tính hoa hồng cho sản phẩm sử dụng từ tháng này (mặc định tháng bắt đầu dùng phần mềm), tránh truy thu booking cũ
  const commSettings = db => { const o = { ...COMM_SET_DEFAULT, ...(db.commissionSettings || {}) }; if (!o.startMonth) o.startMonth = ym(db.seededAt || today()); return o; };
  const policiesOf = db => (db.commissionPolicies && db.commissionPolicies.length ? db.commissionPolicies : COMM_DEFAULT);
  const leadOf = (db, b) => b.lead || (b.group === 'ctv' ? 'ctv' : b.group === 'dt' ? 'buon' : b.seller ? 'tu-tim' : 'phan-giao');
  const itemKind = i => i.kind === 'room' ? 'room' : i.kind === 'ticket' ? 'ticket' : 'other'; // nhóm hiển thị bảng lương
  const prodKind = (db, i) => i.combo ? 'combo' : i.kind === 'room' ? ((db.units.find(u => u.id === i.unit) || {}).type === 'Villa' ? 'villa' : 'room') : i.kind === 'ticket' ? 'ticket' : ((svcById(db, i.product) || {}).group === 'Khách sạn' ? 'hotel' : 'other');
  const prodMatch = (p, k) => p === '*' || p === k || (p === 'room' && k === 'villa') || (p === 'other' && k === 'hotel');
  const itemEnd = i => i.kind === 'room' ? i.to : (i.date || i.to || i.from);
  // Chọn chính sách cụ thể nhất cho một dòng dịch vụ và một vai trò ('pool' = quỹ chung chia theo tỷ lệ; vai trò khác = khoản riêng cho vai trò đó)
  function policyFor(db, b, i, role = 'pool', staffId) {
    const d = b.createdAt || itemEnd(i), lead = leadOf(db, b), k = prodKind(db, i), ut = i.unit ? (db.units.find(u => u.id === i.unit) || {}).type : '', sf = (db.staff || []).find(s => s.id === staffId) || {};
    const c = policiesOf(db).filter(p => p.active !== false && (p.role || 'pool') === role && (!p.from || p.from <= d) && (!p.to || p.to >= d) && (p.lead === '*' || !p.lead || p.lead === lead) && prodMatch(p.product || '*', k) && (!p.group || p.group === '*' || p.group === b.group) && (!p.staff || p.staff === '*' || p.staff === (role === 'pool' ? b.seller : staffId)) && (!p.dept || p.dept === '*' || p.dept === sf.dept || (sf.roles || []).includes(p.dept)) && (!p.unitType || p.unitType === '*' || p.unitType === ut));
    const sc = p => (p.staff && p.staff !== '*' ? 16 : 0) + (p.dept && p.dept !== '*' ? 8 : 0) + (p.product && p.product !== '*' ? 4 : 0) + (p.unitType && p.unitType !== '*' ? 2 : 0) + (p.lead && p.lead !== '*' ? 1 : 0) + (p.group && p.group !== '*' ? 1 : 0);
    return c.sort((a, b2) => sc(b2) - sc(a) || String(b2.from || '').localeCompare(String(a.from || '')))[0] || null;
  }
  const isDirector = sf => !!sf && (sf.noCommission || /giám đốc/i.test(sf.position || '') || sf.dept === 'Ban giám đốc' || sf.dept === 'Giám đốc');
  // Hồ sơ hưởng hoa hồng của nhân viên: công tắc, nhóm khách, sản phẩm, vai trò, thời gian hiệu lực. Chưa khai báo = được hưởng mọi nhóm, mọi sản phẩm, các vai trò chốt / giới thiệu / Sale Admin.
  const COMM_PROFILE_DEFAULT = { on: true, groups: [], products: [], roles: ['closer', 'finder', 'admin'], from: '', to: '', allowDouble: false };
  const commProfile = sf => ({ ...COMM_PROFILE_DEFAULT, ...((sf && sf.comm) || {}) });
  function commAllowed(db, b, i, staffId, role) {
    const sf = (db.staff || []).find(s => s.id === staffId); if (!sf) return 'Không có hồ sơ nhân viên'; if (isDirector(sf)) return 'Giám đốc không hưởng hoa hồng';
    const P = commProfile(sf), d = b.createdAt || itemEnd(i); if (!P.on) return 'Nhân viên không được hưởng hoa hồng';
    if (P.from && d < P.from || P.to && d > P.to) return 'Ngoài thời gian hiệu lực chính sách nhân viên';
    if (P.groups.length && !P.groups.includes(b.group)) return 'Nhân viên không hưởng nhóm khách này';
    if (P.products.length && !P.products.some(p => prodMatch(p, prodKind(db, i)))) return 'Nhân viên không hưởng sản phẩm này';
    if (!P.roles.includes(role)) return 'Vai trò không được cấu hình hưởng';
    return '';
  }
  const DEFAULT_SPLIT = { closer: 100 };
  const roleHolders = (db, b) => ({ closer: b.seller || '', finder: b.finder || '', admin: b.saleAdmin || '', partner: ((db.customers || []).find(c => c.id === b.customer) || {}).manager || '' });
  // Doanh thu, giá vốn trực tiếp của từng sản phẩm trong booking (phần thuộc công ty), dùng cho % lợi nhuận và báo cáo lợi nhuận booking.
  function itemProfit(db, b, i) {
    if (i.kind === 'ticket' && econOfItem(i) !== 'pass') { const lot = db.ticketLots.find(l => l.id === i.lot); const cost = (lot ? lot.cost : 0) * (i.qty || 0); return { revenue: i.amount, cost, profit: i.amount - cost }; }
    if (i.kind === 'room') {
      const u = db.units.find(x => x.id === i.unit) || {}, n = (i.nights || []).length || diff(i.from, i.to);
      if (u.mode === 'Công ty thuê') { let cost = 0; for (const nt of (i.nights && i.nights.length ? i.nights : [{ d: i.from }])) { const m = ym(nt.d); cost += db.contracts.filter(c => c.unit === i.unit).reduce((t, c) => t + allocInMonth(c, m), 0) / daysInMonth(m) * (i.nights && i.nights.length ? 1 : n); } cost = Math.round(cost); return { revenue: i.amount, cost, profit: i.amount - cost }; }
      const oc = db.ownerContracts.find(c => c.unit === i.unit); const fee = Math.round(i.amount * (oc ? oc.rate : 0)); return { revenue: fee, cost: 0, profit: fee, gross: i.amount };
    }
    if (econOfItem(i) === 'pass') return { revenue: 0, cost: 0, profit: 0, passThru: +i.amount || 0 }; // thu hộ: không phải doanh thu, không giá vốn
    const cost = Math.round(+i.costTotal || 0); return { revenue: i.amount || 0, cost, profit: (i.amount || 0) - cost };
  }
  // Hoa hồng tính theo chính sách cho từng dòng dịch vụ của booking, nhiều người theo vai trò (chưa xét điều kiện hưởng). Khóa bút toán: booking#dòng#nhân viên.
  function commBase(db, b, i, p, done) {
    const r = +p.rate || 0, n = i.kind === 'room' ? ((i.nights || []).length || diff(i.from, i.to)) : 0, pr = itemProfit(db, b, i).profit; let v = 0;
    if (p.method === 'unit') v = i.kind === 'room' ? r : i.kind === 'service' && i.rooms ? r * i.rooms : 0;
    else if (p.method === 'night') v = i.kind === 'room' ? r * n : i.kind === 'service' && i.rooms ? r * i.rooms * (i.qty || 1) : 0;
    else if (p.method === 'ticket') v = i.kind === 'ticket' || (i.kind === 'service' && !i.rooms) ? r * (i.qty || 0) : 0;
    else if (p.method === 'booking') { if (!done.has(p.id)) { done.add(p.id); v = r; } }
    else if (p.method === 'pctRevenue') v = (econOfItem(i) === 'pass' ? 0 : +i.amount || 0) * r / 100; // không tính hoa hồng % trên tiền thu hộ
    else if (p.method === 'pctProfit') v = Math.max(0, pr) * r / 100;
    if (+p.minProfit && pr < +p.minProfit) v = 0;
    if (+p.cap && v > +p.cap) v = +p.cap;
    return Math.round(v);
  }
  function commCalc(db, b) {
    const out = [], H = roleHolders(db, b), done = new Set(), cd = new Set();
    b.items.forEach((i, k) => {
      if (['Hủy', 'Hoàn tiền'].includes(i.status)) return;
      const kk = i.uid != null ? i.uid : k, per = {}; // per[staff] = [{src, role, amount, policy}]
      const add = (sid, src, roles, amount, p, note) => { if (!sid || !amount) return; (per[sid] = per[sid] || []).push({ src, roles, amount, policy: p.id, policyName: p.name, method: p.method, rate: +p.rate || 0, note }); };
      const pool = policyFor(db, b, i, 'pool');
      if (pool) { const base = commBase(db, b, i, pool, done); const split = pool.split && Object.keys(pool.split).length ? pool.split : DEFAULT_SPLIT;
        const present = Object.entries(split).filter(([role, pct]) => +pct > 0 && H[role]); const tot = present.reduce((t, [, pct]) => t + +pct, 0);
        const shares = {}; for (const [role, pct] of present) { const sid = H[role]; (shares[sid] = shares[sid] || { pct: 0, roles: [] }); shares[sid].pct += +pct / (tot || 1) * 100; shares[sid].roles.push(role); }
        for (const [sid, sh] of Object.entries(shares)) { const okRoles = sh.roles.filter(role => !commAllowed(db, b, i, sid, role)); if (!okRoles.length) continue; const pct = sh.roles.length === okRoles.length ? sh.pct : sh.pct * okRoles.length / sh.roles.length; add(sid, 'pool', okRoles, Math.round(base * pct / 100), pool, Math.round(pct) + '% quỹ'); } }
      for (const role of ['closer', 'finder', 'admin', 'partner']) { const sid = H[role]; if (!sid) continue; const p = policyFor(db, b, i, role, sid); if (!p || commAllowed(db, b, i, sid, role)) continue; const key = p.method === 'booking' ? p.id + ':' + sid : ''; if (key && cd.has(key)) continue; if (key) cd.add(key); const v = commBase(db, b, i, { ...p, method: p.method === 'booking' ? 'unitBk' : p.method }, done); add(sid, role, [role], p.method === 'booking' ? Math.round(+p.rate || 0) : v, p, CROLE[role]); }
      for (const [sid, list] of Object.entries(per)) { const P = commProfile((db.staff || []).find(s => s.id === sid)); const pick = P.allowDouble ? list : [list.slice().sort((a, x) => x.amount - a.amount)[0]]; // một người kiêm nhiều vai trò: mặc định chỉ hưởng khoản cao nhất
        const amount = pick.reduce((t, x) => t + x.amount, 0); if (!amount) continue;
        out.push({ k, ik: kk, key: b.id + '#' + kk + '#' + sid, staff: sid, roles: [...new Set(pick.flatMap(x => x.roles))], kind: itemKind(i), pkind: prodKind(db, i), group: b.group, unit: i.unit || '', product: i.product || '', nights: i.kind === 'room' ? (i.nights || []).length : 0, qty: i.qty || 0, policy: pick.map(x => x.policy).join('+'), policyName: pick.map(x => x.policyName + (x.note ? ' (' + x.note + ')' : '')).join(' + '), method: pick[0].method, rate: pick[0].rate, amount, end: itemEnd(i), skipped: list.length > pick.length ? list.length - pick.length : 0 }); }
    });
    if (b.commOverride != null && b.commOverride !== '' && b.seller) { // mức giám đốc duyệt riêng cho người chốt: chia theo giá trị dòng
      const sf = (db.staff || []).find(s => s.id === b.seller); const mine = out.filter(o => o.staff === b.seller), act = b.items.map((i, k) => [i, k]).filter(([i]) => !['Hủy', 'Hoàn tiền'].includes(i.status));
      for (const o of mine) out.splice(out.indexOf(o), 1);
      if (!isDirector(sf)) { const tot = +b.commOverride || 0, sum = act.reduce((t, [i]) => t + (i.amount || 0), 0) || 1; let left = tot;
        act.forEach(([i, k], j) => { const kk = i.uid != null ? i.uid : k, v = j === act.length - 1 ? left : Math.round(tot * (i.amount || 0) / sum); left -= v; out.push({ k, ik: kk, key: b.id + '#' + kk + '#' + b.seller, staff: b.seller, roles: ['closer'], kind: itemKind(i), pkind: prodKind(db, i), group: b.group, unit: i.unit || '', product: i.product || '', policy: 'RIENG', policyName: 'Mức duyệt riêng cho booking', method: '', rate: 0, amount: v, end: itemEnd(i) }); }); }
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
      add.push({ id: 'HH-' + String(++n).padStart(5, '0'), key, booking: key.split('#')[0], item: +key.split('#')[1], staff: key.split('#')[2], kind: src.kind, pkind: src.pkind || '', group: src.group || (b && b.group) || '', roles: src.roles || [], unit: src.unit || '', product: src.product || '', policy: src.policy || '', policyName: src.policyName || '', amount: d, month: nextOpen(db, d > 0 ? m0 : (last[key] ? (ym(today()) > last[key].month ? ym(today()) : last[key].month) : m0)),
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
  // Phụ cấp kiêm nhiệm: hồ sơ kiêm nhiệm có hiệu lực trong tháng (đã giám đốc/kế toán lập), cộng vào phụ cấp bảng lương nháp
  const concActive = (r, m) => { const a = m + '-01', z = m + '-31'; return r.status !== 'Hủy' && r.from && r.from <= z && (!r.to || r.to >= a); };
  const concAllow = (db, sid, m) => (db.staffRoles || []).filter(r => r.staff === sid && concActive(r, m)).reduce((t, r) => t + num0(r.allowance), 0);
  function payLine(db, s, m, P) {
    if (P && P.status === 'Đã chốt' && P.snapshot && P.snapshot[s.id]) return P.snapshot[s.id];
    const S = paySettings(db), R = rateFor(db, m), L = (P && P.lines && P.lines[s.id]) || {};
    const std = +S.stdDays || 26, days = L.days != null && L.days !== '' ? +L.days : std;
    const base = hasProfile(s) ? num0(s.baseSalary) : num0(s.salary);
    const actual = Math.round(base * days / std);
    const meal = L.meal != null && L.meal !== '' ? +L.meal : num0(s.allowMeal), travel = L.travel != null && L.travel !== '' ? +L.travel : num0(s.allowTravel), phone = L.phone != null && L.phone !== '' ? +L.phone : num0(s.allowPhone);
    const CA = commOf(db, s.id, m), commManual = num0(L.commission), conc = concAllow(db, s.id, m), allow = meal + travel + phone + conc, commission = commManual + CA.total, kpi = num0(L.kpi), bonus = num0(L.bonus), ot = num0(L.ot);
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
    return { staff: s.id, name: s.name, dept: s.dept, days, std, base, actual, meal, travel, phone, conc, allow, commission, commManual, commRoom: CA.room, commTicket: CA.ticket, commOther: CA.other, commAuto: CA.total, kpi, bonus, ot, gross,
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
  // Chi phí hoạt động ghi qua sổ thu chi (không có phân hệ riêng): có liên kết mã căn → chi phí căn; không → chi phí chung công ty
  const OPEX_CATS = ['Chi phí chung', 'Internet', 'Phí tòa nhà', 'Marketing', 'Bảo trì', 'Chi phí khác', 'Lãi vay', 'Phí ngân hàng', 'Mất cọc đối tác'];
  const opexOf = (db, m, f) => db.ledger.filter(l => l.type === 'chi' && OPEX_CATS.includes(l.cat) && (l.period || ym(l.date)) === m && lOk(l) && (!f || f(l))).reduce((t, l) => t + l.amount, 0); // kỳ phát sinh chi phí tách khỏi ngày chi tiền
  // ---------- Kho vật tư, công cụ dụng cụ, phân bổ ----------
  const IGROUPS = { A: 'Vật tư tiêu hao cho khách lưu trú', B: 'Vật tư tiêu hao nội bộ', C: 'Công cụ dụng cụ dùng nhiều lần', D: 'Trang thiết bị, tài sản dài hạn', E: 'Hàng cung ứng thu phí chủ nhà' };
  const DEPTS_ALL = ['Dọn phòng', 'Check-in/out', 'Kinh doanh', 'Marketing', 'Văn phòng', 'Kế toán', 'Quản lý', 'Kho', 'Bộ phận khác'];
  const COST_METHODS = ['Ghi chi phí khi xuất kho', 'Phân bổ theo thời gian', 'Ghi chi phí một lần khi đưa vào sử dụng'];
  const itemNorm = it => { if (!it) return null; const m = String(it.pack || '').match(/^(\S+)\s+(\d+)/); return { groups: ['A', 'E'], costMethod: 'Ghi chi phí khi xuất kho', allocMonths: 0, active: true, ...it, inUnit: it.inUnit || (m ? m[1] : it.unit), ratio: +it.ratio || (m ? +m[2] : 1) || 1 }; };
  const itemOf = (db, id) => itemNorm(db.items.find(i => i.id === id)) || { id, name: id, unit: '', cost: 0, ownerPrice: 0, groups: [], ratio: 1 };
  const receiptLines = r => r.lines ? r.lines : [{ item: r.item, qty: r.qty, price: r.price, amount: r.qty * r.price, legacy: true }];
  const receiptOk = r => r.status !== 'Chờ duyệt' && r.status !== 'Hủy';
  const receiptTotal = r => receiptLines(r).reduce((t, l) => t + (+l.amount || 0), 0) + (+r.freight || 0) + (+r.vat || 0) + (+r.vatNon || 0);
  const lineUnitCost = (r, l) => { if (l.legacy) return +l.price || 0; const sum = receiptLines(r).reduce((t, x) => t + (+x.amount || 0), 0) || 1; return ((+l.amount || 0) + ((+r.freight || 0) + (+r.vatNon || 0)) * (+l.amount || 0) / sum) / (+l.qty || 1); };
  const outCost = (db, it, l) => l[2] != null ? +l[2] : +(db.items.find(i => i.id === it) || {}).cost || 0;
  function stockAt(db, upTo) { // tồn kho số lượng, giá trị theo bình quân gia quyền (giá vốn xuất lưu tại thời điểm xuất)
    const st = {}; for (const it of db.items) st[it.id] = { qty: 0, value: 0, last: +it.cost || 0 };
    for (const r of db.stockIn) if (receiptOk(r) && (!upTo || r.date <= upTo)) for (const l of receiptLines(r)) { const o = st[l.item] || (st[l.item] = { qty: 0, value: 0, last: 0 }); const uc = lineUnitCost(r, l); o.qty += +l.qty || 0; o.value += uc * (+l.qty || 0); o.last = uc; }
    for (const r of db.issues) if (!upTo || r.date <= upTo) for (const l of r.lines) { const o = st[l[0]] || (st[l[0]] = { qty: 0, value: 0, last: 0 }); o.qty -= +l[1] || 0; o.value -= (+l[1] || 0) * outCost(db, l[0], l); }
    for (const k0 of db.stocktakes || []) if (k0.status === 'Đã duyệt' && (!upTo || k0.date <= upTo)) for (const l of k0.lines || []) if (l.item && +l.diff) { const o = st[l.item] || (st[l.item] = { qty: 0, value: 0, last: 0 }); o.qty += +l.diff; o.value += (+l.diff) * (+l.cost || 0); }
    for (const k in st) { const o = st[k]; o.avg = o.qty > 0 ? o.value / o.qty : o.last; o.value = Math.round(o.value); }
    return st;
  }
  function stock(db) { const s = stockAt(db), out = {}; for (const k in s) out[k] = s[k].qty; return out; }
  const avgCost = (db, id) => Math.round((stockAt(db)[id] || {}).avg || +(db.items.find(i => i.id === id) || {}).cost || 0);
  const GUEST_KINDS = [undefined, '', 'Khách lưu trú', 'Cung ứng chủ nhà'];
  const issueValue = (db, r, owner) => owner && r.noCharge ? 0 : r.lines.reduce((s, l) => { const x = db.items.find(i => i.id === l[0]) || {}; return s + (+l[1] || 0) * (owner ? +x.ownerPrice || 0 : outCost(db, l[0], l)); }, 0);
  const KIT_BASIS = { booking: 'Theo lượt booking', guest: 'Theo khách', night: 'Theo đêm', guestNight: 'Theo khách × đêm' };
  const kitQty = (db, type, item, guests, nights) => { const q = +((db.kits || {})[type] || {})[item] || 0, b = (db.kitBasis || {})[item] || 'booking'; return Math.ceil(q * (b === 'guest' ? guests : b === 'night' ? nights : b === 'guestNight' ? guests * nights : 1)); };
  // Vật tư xuất nội bộ: dùng riêng cho căn → căn; dùng chung nhiều căn → phân bổ; bộ phận / chung công ty → chi phí quản lý
  function suppliesAlloc(db, m) {
    const out = { byUnit: {}, dept: {}, company: 0, total: 0, units: 0 };
    const add = (u, v) => { out.byUnit[u] = (out.byUnit[u] || 0) + v; out.units += v; };
    for (const r of db.issues) if (r.kind === 'Nội bộ' && ym(r.date) === m) {
      const v = Math.round(issueValue(db, r, false)); out.total += v;
      if (r.alloc === 'Căn cụ thể' && r.unit) add(r.unit, v);
      else if (r.alloc === 'Phân bổ cho nhiều căn') {
        let w = {};
        if (r.method === 'Tỷ lệ tùy chỉnh') w = { ...(r.shares || {}) };
        else if (r.method === 'Theo hệ số loại căn') for (const u of db.units.filter(x => x.status !== 'Ngừng kinh doanh')) w[u.id] = COEF[u.type] || 1;
        else for (const j of db.jobs) if (ym(j.date) === m && DONE.includes(j.status)) w[j.unit] = (w[j.unit] || 0) + 1;
        const tot = Object.values(w).reduce((t, x) => t + +x, 0);
        if (!tot) { out.company += v; continue; }
        const keys = Object.keys(w); let left = v; keys.forEach((u, k) => { const x = k === keys.length - 1 ? left : Math.round(v * w[u] / tot); left -= x; add(u, x); });
      } else if (r.alloc === 'Bộ phận' && r.dept) out.dept[r.dept] = (out.dept[r.dept] || 0) + v;
      else out.company += v;
    }
    out.adj = Math.round(stockAdjOf(db, m)); out.company += out.adj; out.total += out.adj;
    return out;
  }
  // ---------- Công cụ dụng cụ & tài sản: lịch phân bổ / khấu hao ----------
  // Đường thẳng trên giá trị còn lại: mỗi tháng = giá trị chưa phân bổ / số tháng còn lại. Hỗ trợ:
  //  - kế thừa số đã phân bổ khi nhập lịch sử (openingAlloc, openingMonths), không phân bổ lại từ đầu;
  //  - tháng đầu tròn tháng / theo số ngày sử dụng / bắt đầu từ tháng sau;
  //  - tách một phần số lượng (điều chuyển hoặc mất một phần): phần tách mang theo số đã phân bổ tương ứng;
  //  - kết thúc (mất, hỏng không sửa được, thanh lý, bàn giao chủ nhà): giá trị còn lại tính hết vào tháng đó (tổn thất).
  // Tài sản chủ nhà có sẵn, mua hộ chủ nhà, bán cho chủ nhà: không phân bổ vào chi phí công ty.
  const TOOL_OWNER = ['Công ty', 'Chủ nhà có sẵn', 'Mua hộ chủ nhà', 'Bán cho chủ nhà'];
  const TOOL_END = ['Hỏng', 'Mất', 'Thanh lý', 'Bàn giao chủ nhà', 'Đã bán chủ nhà'];
  const FIRST_MONTH = ['Tròn tháng', 'Theo số ngày sử dụng', 'Bắt đầu từ tháng sau'];
  const toolNoAlloc = t => ['Chủ nhà có sẵn', 'Mua hộ chủ nhà', 'Bán cho chủ nhà'].includes(t.ownerType);
  const nextYm = x => ym(addMonths(x + '-01', 1));
  const _ts = new Map();
  function toolSched(t) { // { 'yyyy-mm': { cost, loss } } đến tháng kết thúc hoặc hết lịch
    const key = JSON.stringify([t.value, t.useDate, t.buyDate, t.method, t.allocMonths, t.firstMonth, t.openingAlloc, t.openingMonths, t.status, t.endDate, t.splits, t.ownerType]);
    const c = _ts.get(t.id); if (c && c.key === key) return c.v;
    const out = {}; let V = +t.value || 0;
    if (V > 0 && !toolNoAlloc(t)) {
      const ud = t.useDate || t.buyDate || today(); let x = ym(ud);
      const fm = t.firstMonth || 'Tròn tháng'; if (fm === 'Bắt đầu từ tháng sau') x = nextYm(x);
      let R = Math.max(0, V - (+t.openingAlloc || 0)), left = t.method === 'Một lần' ? 1 : Math.max(0, (+t.allocMonths || 1) - (+t.openingMonths || 0)), first = true;
      const end = TOOL_END.includes(t.status) && t.endDate ? ym(t.endDate) : null, splits = (t.splits || []).slice().sort((a, b) => a.date.localeCompare(b.date));
      for (let k = 0; k < 600 && (R > 0.5 || splits.length); k++, x = nextYm(x)) {
        while (splits.length && ym(splits[0].date) <= x) { const sp = splits.shift(), v = Math.min(V, +sp.value || 0), carried = V ? (V - R) * v / V : 0; R -= v - carried; V -= v; if (R < 0) R = 0; }
        let cost = 0, loss = 0;
        if (end && x === end) { const normal = left > 0 ? Math.min(R, left <= 1 ? R : R / left) : 0; cost = R; loss = R - normal; R = 0; }
        else if (end && x > end) break;
        else if (left > 0 && R > 0) { let f = 1; if (first && fm === 'Theo số ngày sử dụng' && t.method !== 'Một lần') { const d = +ud.slice(8, 10), dim = daysInMonth(x); f = (dim - d + 1) / dim; }
          cost = left <= f || left <= 1 && f === 1 ? R : R / left * f; left -= f; R -= cost; }
        first = false; if (cost || loss) out[x] = { cost, loss, rem: R };
        if (!end && R <= 0.5 && !splits.length) break;
      }
      // làm tròn theo lũy kế để tổng khớp nguyên giá
      let cum = 0, cr = 0; for (const m of Object.keys(out).sort()) { cum += out[m].cost; const r = Math.round(cum); out[m].cost = r - cr; cr = r; out[m].loss = Math.round(out[m].loss); }
    }
    _ts.set(t.id, { key, v: out }); return out;
  }
  const toolCost = (t, m) => (toolSched(t)[m] || {}).cost || 0;
  const toolLoss = (t, m) => (toolSched(t)[m] || {}).loss || 0;
  const toolAllocated = (t, m) => { const S = toolSched(t); let s = +t.openingAlloc || 0; for (const k in S) if (k <= m) s += S[k].cost; for (const sp of t.splits || []) if (ym(sp.date) <= m) s -= +sp.carried || 0; return Math.max(0, Math.min(s, +t.value || 0)); }; // phần đã phân bổ của phần tách đi chuyển sang mã con
  const toolValueAt = (t, m) => (+t.value || 0) - (t.splits || []).filter(sp => ym(sp.date) <= m).reduce((a, sp) => a + (+sp.value || 0), 0);
  const toolRemain = (t, m) => { if (toolNoAlloc(t)) return 0; const S = toolSched(t), ks = Object.keys(S).filter(k => k <= m).sort(); if (!ks.length) return Math.max(0, toolValueAt(t, m) - (+t.openingAlloc || 0)); const v = S[ks[ks.length - 1]].rem; return TOOL_END.includes(t.status) && t.endDate && ym(t.endDate) <= m ? 0 : Math.max(0, Math.round(v)); };
  // Nơi sử dụng tại cuối tháng m (theo lịch sử điều chuyển); chi phí phân bổ tính cho đối tượng đang giữ
  function toolHolder(t, m) {
    const mv = (t.moves || []).filter(x => x.to && x.date <= monthEnd(m)).sort((a, b) => a.date.localeCompare(b.date)), last = mv[mv.length - 1];
    if (last) return last.to; if (t.origin) return t.origin; return { unit: t.unit || '', dept: t.dept || '' };
  }
  const toolAt = (t, m) => { const h = toolHolder(t, m); return { ...t, unit: h.unit || '', dept: h.dept || '' }; };
  const toolsCost = (db, m, f) => (db.tools || []).reduce((s, t) => { const v = toolCost(t, m); return v && (!f || f(toolAt(t, m))) ? s + v : s; }, 0);
  const toolsLoss = (db, m, f) => (db.tools || []).reduce((s, t) => { const v = toolLoss(t, m); return v && (!f || f(toolAt(t, m))) ? s + v : s; }, 0);
  // Thu nhập từ tài sản trong tháng tại căn: lãi bán cho chủ nhà, tiền thanh lý bán lại; khoản chủ nhà bồi thường
  function toolGain(db, m, f) { let s = 0; for (const t of db.tools || []) for (const e of t.moves || []) if (ym(e.date) === m && (+e.price || 0) && (!f || f(toolAt(t, m)))) s += (+e.price || 0) - (e.type === 'Bán cho chủ nhà' ? (+e.cost || 0) : 0); return s; }
  // Kiểm kê kho: chênh lệch đã duyệt điều chỉnh tồn (giá vốn tại thời điểm duyệt); thiếu là chi phí hao hụt, thừa giảm chi phí
  const stockAdjOf = (db, m) => (db.stocktakes || []).filter(k => k.status === 'Đã duyệt' && ym(k.date) === m).reduce((t, k) => t + (k.lines || []).filter(l => l.item).reduce((a, l) => a - (+l.diff || 0) * (+l.cost || 0), 0), 0);
  const laundryValue = (db, r, owner) => r.lines.reduce((s, [it, q]) => { const x = db.laundryPrices.find(i => i.id === it); return s + q * (owner ? x.owner : x.cost); }, 0);
  const utilAmount = r => Math.round((r.eEnd - r.eStart) * r.ePrice + (r.wEnd - r.wStart) * r.wPrice + (r.net || 0));

  // ---------- Vốn góp, quyền sở hữu, quyền hưởng thêm lợi nhuận, tiền gửi ----------
  const CAP_TX = ['Góp vốn bằng tiền', 'Góp vốn bằng tài sản', 'Vay thành viên', 'Trả nợ gốc vay thành viên', 'Tạm ứng cho thành viên', 'Hoàn vốn theo hồ sơ', 'Cấn trừ lợi nhuận để góp vốn'];
  const CAP_IN = ['Góp vốn bằng tiền', 'Góp vốn bằng tài sản', 'Cấn trừ lợi nhuận để góp vốn'];
  const OWN_EV = ['Góp mới', 'Tăng vốn', 'Giảm vốn', 'Chuyển nhượng', 'Tặng cho', 'Mua lại', 'Thừa kế', 'Điều chỉnh khác'];
  const capContrib = (db, mid, upTo) => (db.capitalTx || []).filter(x => (!mid || x.member === mid) && x.status !== 'Hủy' && (!upTo || x.date <= upTo)).reduce((t, x) => t + (CAP_IN.includes(x.type) ? +x.amount || 0 : x.type === 'Hoàn vốn theo hồ sơ' ? -(+x.amount || 0) : 0), 0);
  const memberLoan = (db, mid, upTo) => (db.capitalTx || []).filter(x => x.member === mid && x.status !== 'Hủy' && (!upTo || x.date <= upTo)).reduce((t, x) => t + (x.type === 'Vay thành viên' ? +x.amount : x.type === 'Trả nợ gốc vay thành viên' ? -x.amount : 0), 0);
  // Sổ sở hữu theo ngày hiệu lực: mỗi biến động đã xác lập mang bảng tỷ lệ sau thay đổi (shares)
  function ownershipAt(db, date) {
    const ev = (db.ownershipEvents || []).filter(e => e.status === 'Đã xác lập' && e.effDate <= date).sort((a, b) => (a.effDate + a.id).localeCompare(b.effDate + b.id));
    return ev.length ? { ...ev[ev.length - 1].shares } : {};
  }
  // Quyền lợi kinh tế: lợi nhuận cơ bản theo tỷ lệ, điều chỉnh theo các thỏa thuận hưởng thêm (không đổi sở hữu)
  const RIGHT_BASIS = ['Điểm phần trăm trên tổng lợi nhuận được duyệt chia', 'Phần trăm trên quyền lợi cơ bản của bên nhường', 'Số tiền cố định'];
  function rightsActive(db, date, recoveryPct) {
    return (db.profitRights || []).filter(r => r.status === 'Hiệu lực' && r.nature === 'Cho hưởng thêm lợi nhuận' && r.effDate <= date && (!r.endDate || r.endDate >= date) && (!r.afterRecovery || (recoveryPct != null && recoveryPct >= (+r.recoveryPct || 100)))).sort((a, b) => (+a.order || 0) - (+b.order || 0) || a.id.localeCompare(b.id));
  }
  function econSplit(total, shares, rights) { // trả { rows: {mid: {own, base, given, received, econ}}, warn: [] }
    const rows = {}, warn = [], applied = []; let sumPct = 0;
    for (const [m, p] of Object.entries(shares)) { sumPct += +p; rows[m] = { own: +p, base: Math.round(total * p / 100), given: 0, received: 0 }; }
    if (Math.abs(sumPct - 100) > 0.001 && Object.keys(shares).length) warn.push('Tổng tỷ lệ sở hữu ' + sumPct + '% khác 100%.');
    for (const r0 of rights) { const r = { ...r0 }; // không sửa bản ghi gốc
      const g = rows[r.giver] || (rows[r.giver] = { own: 0, base: 0, given: 0, received: 0 }), rc = rows[r.receiver] || (rows[r.receiver] = { own: 0, base: 0, given: 0, received: 0 });
      let amt = r.basis === RIGHT_BASIS[0] ? total * (+r.value || 0) / 100 : r.basis === RIGHT_BASIS[1] ? g.base * (+r.value || 0) / 100 : +r.value || 0;
      if (+r.cap > 0) amt = Math.min(amt, +r.cap); amt = Math.round(amt);
      const avail = g.base - g.given + g.received; if (amt > avail) { warn.push('Thỏa thuận ' + r.id + ': phần của bên nhường không đủ (' + avail + ' < ' + amt + '); chỉ tính ' + Math.max(0, avail) + '.'); amt = Math.max(0, avail); }
      g.given += amt; rc.received += amt; r._amt = amt; applied.push(r);
    }
    for (const k in rows) rows[k].econ = rows[k].base - rows[k].given + rows[k].received;
    const sum = Object.values(rows).reduce((t, x) => t + x.econ, 0); if (Object.keys(rows).length && Math.abs(sum - total) > Object.keys(rows).length) warn.push('Tổng quyền lợi sau điều chỉnh lệch nguồn chia.');
    return { rows, warn, applied };
  }
  // Lãi tiền gửi: doanh thu tài chính ghi nhận theo kỳ (bút toán dồn tích hoặc phần chưa dồn tích khi nhận lãi)
  const finRevenue = (db, m) => (db.interestTx || []).filter(x => x.status !== 'Hủy' && ym(x.date) === m).reduce((t, x) => t + (+x.revenue || 0), 0);
  const interestReceivable = (db, depId, upTo) => (db.interestTx || []).filter(x => x.status !== 'Hủy' && (!depId || x.deposit === depId) && (!upTo || x.date <= upTo)).reduce((t, x) => t + (x.kind === 'Ghi nhận lãi dồn tích' ? +x.amount : -((+x.amount || 0) - (+x.revenue || 0))), 0);
  const depositBalance = (db, d, upTo) => d.status === 'Đã tất toán' && d.closeDate && (!upTo || d.closeDate <= upTo) ? 0 : (+d.principal || 0) + (db.interestTx || []).filter(x => x.deposit === d.id && x.kind === 'Lãi nhập gốc' && x.status !== 'Hủy' && (!upTo || x.date <= upTo)).reduce((t, x) => t + (+x.amount || 0), 0);
  const expectedInterest = d => Math.round((+d.principal || 0) * (+d.rate || 0) / 100 * (+d.term || 0) / 12);

  // ---------- Báo cáo căn ----------
  function unitPL(db, unitId, m, alloc) {
    const u = db.units.find(x => x.id === unitId);
    const nights = roomNights(db, { unit: unitId, m });
    const surchargeRev = db.bookings.filter(b => isActive(b) && +b.surcharge > 0).reduce((t, b) => { const r0 = b.items.find(i => i.kind === 'room'); return t + (r0 && r0.unit === unitId && ym(r0.from) === m ? +b.surcharge : 0); }, 0);
    const SU = surUnit(db, unitId, m), revenue = nights.reduce((s, n) => s + n.p, 0) + surchargeRev + SU.share + (u.mode === 'Công ty thuê' ? SU.co : 0);
    const opexDirect = opexOf(db, m, l => l.ref === unitId);
    const jobs = db.jobs.filter(j => j.unit === unitId && ym(j.date) === m && DONE.includes(j.status));
    const outsource = jobs.reduce((s, j) => s + teamCost(db, j), 0);
    const ownerSvc = jobs.reduce((s, j) => s + ownerFee(db, j), 0);
    const labor = laborForUnit(alloc || payrollAlloc(db, m, 'heso'), unitId);
    const iss = db.issues.filter(r => r.unit === unitId && ym(r.date) === m && GUEST_KINDS.includes(r.kind));
    const intCost = (suppliesAlloc(db, m).byUnit[unitId] || 0), toolCo = toolsCost(db, m, t => t.unit === unitId && t.bearer !== 'Chủ nhà'), toolOwner = toolsCost(db, m, t => t.unit === unitId && t.bearer === 'Chủ nhà'), toolGainU = toolGain(db, m, t => t.unit === unitId), toolLossU = toolsLoss(db, m, t => t.unit === unitId);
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
    const X = extrasForUnit(db, unitId, m);
    const r = { u, revenue, surchargeRev, outsource, ownerSvc, labor, supCost, supOwner, lauCost, lauOwner, util, rent, commission, staffComm, occ, dim, jobs, oc, ...X, intCost, toolCo, toolOwner, toolGainU, toolLossU, opexDirect, SU };
    r.surchargeRev = surchargeRev + SU.share + (u.mode === 'Công ty thuê' ? SU.co : 0); r.surLines = SU.co + SU.owner + SU.share;
    r.otherCo = X.cancelIncome - X.cancelOwner + X.claimCo + X.surcharge + toolGainU; // thu từ hủy, bồi thường, phụ thu thuộc công ty
    if (u.mode === 'Công ty thuê') {
      r.cost = rent + labor + outsource + lauCost + util + supCost + commission + staffComm;
      r.cost += X.cancelCost + X.repairCo + intCost + toolCo + toolOwner + opexDirect + SU.cost + SU.costOwner; // tài sản trong căn công ty thuê: sửa chữa, mua thay do công ty chịu trừ khi ghi rõ chủ nhà chịu
      r.profit = revenue - r.cost + r.otherCo;
    } else {
      r.fee = oc ? (oc.basis === 'Lợi nhuận' ? Math.max(0, revenue - ownerSvc - supOwner - lauOwner - util) : revenue) * oc.rate : 0;
      r.ownerCosts = ownerSvc + supOwner + lauOwner + util + SU.costOwner;
      r.ownerExtra = X.cancelOwner + X.claimOwner - X.repairOwner - toolOwner + SU.owner; // tiền cọc mất, đền bù thuộc chủ nhà − sửa chữa chủ nhà chịu
      r.ownerShare = revenue - r.fee - r.ownerCosts + r.ownerExtra;
      r.contribution = r.fee + (ownerSvc - outsource - labor) + (supOwner - supCost) + (lauOwner - lauCost) - staffComm + r.otherCo - X.cancelCost - X.repairCo - intCost - toolCo - opexDirect + SU.co - SU.cost; // hoa hồng là chi phí công ty, không trừ vào phần chủ nhà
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
    // Tài sản mẫu trong từng căn theo mẫu loại căn
    db.unitAssets = []; for (const u of db.units) for (const [asset, qty] of Object.entries(TEMPLATE_DEFAULT[u.type] || TEMPLATE_DEFAULT.Studio)) db.unitAssets.push({ id: 'UA-' + u.id + '-' + asset, unit: u.id, asset, initialQty: qty, owner: u.mode === 'Công ty thuê' ? 'Công ty' : 'Chủ nhà', handoverDate: '2026-06-01' });
    db.assetMoves = []; db.claims = [];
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


  // ================= CẢNH BÁO & NHẮC VIỆC: tính từ dữ liệu gốc, dùng chung cho máy chủ và trình duyệt =================
  // Giờ Việt Nam dạng 'YYYY-MM-DDTHH:MM' để máy chủ (múi giờ bất kỳ) và trình duyệt tính giống nhau
  const vnNow = ms => new Date((ms == null ? Date.now() : ms) + 7 * 3600e3).toISOString().slice(0, 16);
  const vnOf = iso => { const t = Date.parse(iso || ''); return isNaN(t) ? '' : vnNow(t); };
  const d10 = (x, dflt) => /^\d{4}-\d{2}-\d{2}/.test(String(x || '')) ? String(x).slice(0, 10) : dflt;
  const tAdd = (t, min) => new Date(Date.parse(t + ':00Z') + min * 60e3).toISOString().slice(0, 16);
  const tMin = (a, b) => Math.round((Date.parse(b + ':00Z') - Date.parse(a + ':00Z')) / 60e3); // phút từ a đến b
  const atT = (d, hm) => d + 'T' + String(hm || '00:00').slice(0, 5);
  const ALERT_GROUPS = [['lt', 'Khai báo lưu trú', 'idcard'], ['gt', 'CCCD & giấy tờ tùy thân', 'doccard'], ['dp', 'Dọn phòng & kiểm tra chất lượng', 'spark'], ['cio', 'Check-in & Check-out', 'key'], ['sc', 'Sự cố căn hộ & Villa', 'wrench'], ['bk', 'Booking & xác nhận dịch vụ', 'cal'], ['tt', 'Tiền cọc, thanh toán & công nợ', 'wallet'], ['hd', 'Hợp đồng & lịch thanh toán', 'contract'], ['qv', 'Quỹ căn, phòng KS, Voucher & Commit', 'ship'], ['kho', 'Kho, vật tư & tài sản', 'box'], ['tc', 'Tài chính – Kế toán', 'coins'], ['ns', 'Nhân sự & tiền lương', 'users'], ['mkt', 'Marketing & báo cáo', 'mega'], ['sl', 'Sai lệch dữ liệu hệ thống', 'db']];
  const ALERT_ROLES = { lt: 'gd vh', gt: 'gd vh', dp: 'gd vh', cio: 'gd vh', sc: 'gd vh', bk: 'gd kt sale', tt: 'gd kt sale', hd: 'gd kt', qv: 'gd kt sale', kho: 'gd kt vh', tc: 'gd kt', ns: 'gd kt', mkt: 'gd kt sale', sl: 'gd kt' };
  const ALERT_DEPT = { lt: 'Vận hành', gt: 'Vận hành', dp: 'Vận hành', cio: 'Vận hành', sc: 'Vận hành', bk: 'Kinh doanh', tt: 'Kế toán', hd: 'Kế toán', qv: 'Kinh doanh', kho: 'Kho', tc: 'Kế toán', ns: 'Nhân sự', mkt: 'Marketing', sl: 'Quản trị' };
  const ALERT_ST = ['Chưa xử lý', 'Đang xử lý', 'Chờ xác nhận', 'Đã hoàn thành'];
  const ALERT_DEFAULT = { collectDays: 1, docCheckHours: 3, declareRemindMin: 30, escalateMin: 30, cleanCheckHours: 3, cleanUrgentHours: 1, cleanMgrMin: 30, lateCheckoutMin: 30, holdWarnHours: 2, payDueDays: 3, contractDays: [90, 60, 30, 15, 7, 3, 1], leadCareHours: 24, remindMin: 30, legalHoursVN: '', legalHoursForeign: '', docForChildren: false, stockMinPct: 100 };
  const alertCfg = db => { const o = { ...ALERT_DEFAULT, ...((db.opsSettings || {}).alerts || {}) }; if (typeof o.contractDays === 'string') o.contractDays = o.contractDays.split(/[,; ]+/).map(Number).filter(x => x > 0); if (!Array.isArray(o.contractDays) || !o.contractDays.length) o.contractDays = ALERT_DEFAULT.contractDays; return o; };
  // Dòng tiền booking: một công thức duy nhất (màn hình Booking dùng lại hàm này)
  const isDepositPay = p => p.kind ? p.kind === 'coc' : /cọc/i.test(p.note || '') && !/tài sản/i.test(p.note || '');
  function bkMoney(b) {
    const P = (b.payments || []).filter(p => (p.type || 'room') === 'room' && p.status !== 'Chờ xác nhận'), dep = P.filter(isDepositPay).reduce((t, p) => t + (+p.amount || 0), 0), paid = P.filter(p => !isDepositPay(p)).reduce((t, p) => t + (+p.amount || 0), 0);
    const total = isActive(b) || b.status === 'Báo giá' ? bkTotal(b) : Math.max(0, dep + paid), room = b.items.filter(i => i.kind === 'room' && !['Hủy', 'Hoàn tiền'].includes(i.status)).reduce((t, i) => t + (+i.amount || 0), 0), rec = dep + paid;
    return { total, room, dep, paid, rec, due: Math.max(0, total - rec), excess: Math.max(0, rec - total) };
  }
  const bkEnd = b => b.items.map(i => i.kind === 'room' ? i.to : (i.to || i.date || i.from)).filter(Boolean).sort().pop() || b.createdAt;
  const bkDueDate = (db, b) => { const c = (db.customers || []).find(x => x.id === (b.payer || b.customer)) || {}; return addDays(c.payCycle === 'Theo từng booking' || !c.payCycle ? (b.items.map(itemStart).filter(Boolean).sort()[0] || d10(b.createdAt, T)) : bkEnd(b), +c.payDays || 0); };
  // Tiền thuê căn: đã trả, kỳ tiếp theo (màn hình Hợp đồng dùng lại)
  const rentPaid = (db, c) => db.ledger.filter(l => l.ref === c.id && l.cat === 'Tiền thuê' && lOk(l)).reduce((s, l) => s + l.amount, 0);
  function rentNext(db, c, T) {
    const step = c.cycle === 'Quý' ? 3 : c.cycle === 'Tháng' ? 1 : c.cycle === '6 tháng' ? 6 : c.cycle === 'Năm' ? 12 : 0; if (!step) return null; const paid = rentPaid(db, c), A = allocate(c);
    for (let d = c.start; d <= c.end; d = addMonths(d, step)) { const end = addDays(addMonths(d, step), -1), due = A.filter(x => x.d <= end).reduce((t, x) => t + x.v, 0); if (paid < due && d >= addDays(T, -5)) return { date: d, amount: Math.min(due - paid, A.filter(x => x.d >= d && x.d <= end).reduce((t, x) => t + x.v, 0)), to: end < c.end ? end : c.end }; }
    return null;
  }
  // Hợp đồng Voucher / Commit: đã dùng, đang giữ, còn lại (màn hình Vé dùng lại)
  function tkcStat(db, c, T) {
    const lots = db.ticketLots.filter(l => l.contract === c.id).map(l => l.id), stock = ticketStock(db).filter(l => lots.includes(l.id)); let held = 0;
    for (const b of db.bookings) if (['Giữ chỗ', 'Chờ thanh toán', 'Báo giá'].includes(b.status) && occupies(b)) for (const i of b.items) if (i.kind === 'ticket' && lots.includes(i.lot)) held += +i.qty || 0;
    const used = Math.max(0, stock.reduce((t, l) => t + (l.sold || 0), 0) - held), rec = stock.reduce((t, l) => t + (l.received || 0), 0), exp = stock.filter(l => l.expiry < T).reduce((t, l) => t + Math.max(0, l.avail), 0);
    const dl = c.deadline || (c.parts || []).map(p => p.date).sort().pop() || '', commit = +c.minQty || 0, left = Math.max(0, (+c.qty || rec) - used - held), days = dl ? diff(T, dl) : null, short = Math.max(0, commit - used - held);
    return { used, held, left, expired: exp, rec, deadline: dl, days, commit, short, needPerDay: short && days > 0 ? Math.ceil(short / days) : short, depRisk: short > 0 && commit ? Math.round((+c.deposit || 0) * short / commit) : 0 };
  }
  // Số dư từng tài khoản tiền (màn hình Thu chi dùng cùng quy tắc)
  function accBalances(db) {
    const H = { method: '', cutoff: '', opening: {}, ...(db.history || {}) }, carry = H.method === 'Số dư chuyển tiếp' && H.cutoff, bal = {}, accOf = p => p.account || (p.method === 'Tiền mặt' ? 'Quỹ tiền mặt' : 'Ngân hàng');
    for (const a of ['Ngân hàng', 'Quỹ tiền mặt', ...(Array.isArray(db.accounts) ? db.accounts : []).filter(a => a.active !== false).map(a => a.name)]) bal[a] = 0;
    for (const [a, v] of Object.entries(H.opening || {})) bal[a] = (bal[a] || 0) + (+v || 0);
    const R = []; for (const b of db.bookings) for (const p of b.payments || []) if (!p.transfer) R.push({ date: p.date, type: p.amount >= 0 ? 'thu' : 'chi', amount: Math.abs(+p.amount || 0), method: p.method, account: accOf(p) });
    for (const l of db.ledger.concat(R)) { if (!lOk(l) || l.noCash) continue; if (carry && l.date <= H.cutoff) continue; const a = accOf(l); bal[a] = (bal[a] || 0) + (l.type === 'thu' ? 1 : -1) * l.amount; }
    return bal;
  }
  // Mức độ ưu tiên: chấm điểm theo rủi ro pháp lý, khách hàng, thời gian còn lại, vận hành, tài chính, thời gian quá hạn
  function alertScore(a, now) {
    const w = a.w || {}, left = a.due ? tMin(now, a.due) : null; let s = 30 * (w.legal || 0) + 25 * (w.guest || 0) + 15 * (w.ops || 0);
    const m = +a.money || 0; s += m >= 100e6 ? 25 : m >= 30e6 ? 18 : m >= 5e6 ? 10 : m > 0 ? 4 : 0;
    if (left != null) s += left < 0 ? 30 + Math.min(20, Math.round(-left / 60)) : left <= 60 ? 25 : left <= 180 ? 18 : left <= 24 * 60 ? 10 : left <= 3 * 24 * 60 ? 5 : 0;
    return Math.round(s);
  }
  function alertLevel(a, now) {
    if (a.status === 'Đã hoàn thành') return 'done';
    const left = a.due ? tMin(now, a.due) : null, w = a.w || {}, hot = (w.legal || w.guest) ? 180 : 60, sc = alertScore(a, now);
    const m = +a.money || 0, bigRisk = left != null && ((m >= 100e6 && left <= 3 * 24 * 60) || (m >= 30e6 && left <= 24 * 60)); // thiệt hại tài chính lớn sắp xảy ra
    if ((left != null && left < 0) || (left != null && left <= hot) || sc >= 75 || a.escalatedAt || bigRisk) return 'khan';
    if ((a.due && a.due.slice(0, 10) <= now.slice(0, 10)) || sc >= 50) return 'nay';
    return 'sap';
  }
  const staffOf = (db, id) => (db.staff || []).find(s => s.id === id);
  const sName = (db, id) => (staffOf(db, id) || {}).name || id;
  function managerOf(db, staffIds, grp) { // trưởng bộ phận theo cơ cấu tổ chức; không có thì giám đốc
    const dept = (staffOf(db, (staffIds || [])[0]) || {}).dept || ''; const o = (db.orgUnits || []).find(x => x.status !== 'Giải thể' && x.manager && x.deptKey && x.deptKey === dept);
    return o && !(staffIds || []).includes(o.manager) ? o.manager : '';
  }
  function alertsCompute(db, now) {
    now = now || vnNow(); const T = now.slice(0, 10), C = alertCfg(db), out = [], seen = new Set(), SS = db.salesSettings || {}, OP = db.opsSettings || {}, ciT = OP.checkinTime || '14:00', coT = OP.checkoutTime || '12:00', DONE_ = ['Hoàn thành', 'Nghiệm thu'];
    const add = a => { if (seen.has(a.key)) return; seen.add(a.key); a.roles = a.roles || ALERT_ROLES[a.grp]; a.dept = a.dept || ALERT_DEPT[a.grp]; a.staff = (a.staff || []).filter(Boolean); a.mgr = managerOf(db, a.staff, a.grp); out.push(a); };
    const jobsOf = (bid, unit, type) => (db.jobs || []).filter(j => j.booking === bid && j.unit === unit && j.type === type && j.status !== 'Hủy');
    const jobStaff = j => !j ? [] : j.source === 'internal' ? [].concat(j.staff || []) : [];
    const jobWho = j => !j ? '' : j.source === 'internal' ? [].concat(j.staff || []).map(x => sName(db, x)).join(' + ') : j.source === 'team' ? 'Đội thuê ngoài ' + (((db.teams || []).find(t => t.id === j.team) || {}).name || j.team) : 'Chưa phân công';
    const unitStaff = u => { const x = (db.units || []).find(y => y.id === u); return x && x.staff ? [x.staff] : []; };
    const BK = (db.bookings || []).filter(occupies), badL = [], bad = (e, o) => badL.push(((o && (o.id || (o.b && o.b.id))) || '?') + ': ' + String(e && e.message || e).slice(0, 80));
    // ---------- Lưu trú, giấy tờ, check-in / out, dọn phòng ----------
    const roomLines = []; for (const b of BK) b.items.forEach(i => { if (i.kind === 'room' && !['Hủy', 'Hoàn tiền'].includes(i.status)) roomLines.push({ b, i, ci: atT(i.from, ciT), co: atT(i.to, coT) }); });
    const nextArrival = (unit, from, exceptB) => roomLines.filter(x => x.i.unit === unit && x.b.id !== exceptB && x.i.from >= from && x.i.from <= addDays(from, 1)).sort((p, q) => p.i.from < q.i.from ? -1 : 1)[0];
    for (const { b, i, ci, co } of roomLines) { try {
      if (i.to < addDays(T, -1) || i.from > addDays(T, Math.max(1, C.collectDays))) continue;
      const g = (+i.adults || 0) + (+i.children || 0) || +b.pax || 0, needDoc = C.docForChildren ? g : (+i.adults || g), cij = jobsOf(b.id, i.unit, 'Check-in')[0], coj = jobsOf(b.id, i.unit, 'Check-out')[0];
      const checkedIn = (cij && DONE_.includes(cij.status)) || ['Đang sử dụng', 'Hoàn thành'].includes(b.status), checkedOut = (coj && DONE_.includes(coj.status)) || b.status === 'Hoàn thành';
      const regs = (db.guestRegs || []).filter(r => r.booking === b.id && (!r.unit || r.unit === i.unit)), declared = regs.filter(r => ['Đã khai báo', 'Đã trả phòng'].includes(r.status)), withDoc = regs.filter(r => r.docNo || r.purgedAt || r.status !== 'Chưa khai báo');
      const ciAt = (cij && cij.doneAt ? vnOf(cij.doneAt) : '') || ci, staffLT = unitStaff(i.unit).concat(jobStaff(cij)), ref = { b: b.id, u: i.unit }, gNote = g ? '' : ' (booking chưa ghi số khách)';
      const info = { 'Tổng số khách': g || 'chưa ghi', 'Hồ sơ đã có': regs.length, 'Hồ sơ đủ giấy tờ': withDoc.length, 'Hồ sơ còn thiếu': Math.max(0, Math.max(g, 1) - withDoc.length), 'Đã khai báo': declared.length + '/' + Math.max(g, regs.length, 1), 'Thời hạn theo quy định': C.legalHoursVN || C.legalHoursForeign ? 'Khách VN ' + (C.legalHoursVN || '—') + ' giờ · nước ngoài ' + (C.legalHoursForeign || '—') + ' giờ sau khi nhận căn (theo cấu hình)' : 'Chưa cấu hình — đối chiếu quy định hiện hành', 'Người phụ trách': staffLT.map(x => sName(db, x)).join(', ') || 'Vận hành' };
      const legalDue = C.legalHoursVN ? tAdd(ciAt, +C.legalHoursVN * 60) : '';
      const regAct = ['ct-reg', b.id, 'Khai báo'];
      if (checkedIn && !checkedOut && now < co) {
        if (declared.length < Math.max(g, 1)) add({ key: 'lt:' + b.id + ':' + i.unit, grp: 'lt', title: declared.length && g > declared.length && regs.length >= declared.length ? 'Khách phát sinh thêm chưa khai báo lưu trú' : 'Khách đang ở chưa khai báo lưu trú', ref, detail: i.unit + ' · ' + b.id + ' · ' + (g || '?') + ' khách, đã khai báo ' + declared.length + gNote, due: legalDue && legalDue < tAdd(ciAt, C.declareRemindMin) ? legalDue : tAdd(ciAt, C.declareRemindMin), escMin: C.declareRemindMin, w: { legal: 1, guest: 1 }, staff: staffLT, act: regAct, info, stage: declared.length ? 'them' : '' });
        else if (declared.some(r => !r.declaredVia)) add({ key: 'lt-kq:' + b.id + ':' + i.unit, grp: 'lt', title: 'Khai báo lưu trú chưa ghi nhận kết quả', ref, detail: i.unit + ' · ' + b.id + ' · ' + declared.filter(r => !r.declaredVia).length + ' hồ sơ thiếu mã / hình thức khai báo', due: tAdd(ciAt, C.declareRemindMin * 2), w: { legal: 1 }, staff: staffLT, act: ['m90-go', 'luu-tru|', 'Mở hồ sơ'], info });
        if (withDoc.length < Math.max(needDoc, 1)) add({ key: 'gt:' + b.id + ':' + i.unit, grp: 'gt', title: 'Khách đã nhận căn nhưng thiếu giấy tờ tùy thân', ref, detail: i.unit + ' · ' + b.id + ' · thiếu giấy tờ ' + Math.max(1, needDoc - withDoc.length) + ' khách', due: ciAt, w: { legal: 1, guest: 1 }, staff: staffLT, act: ['ct-reg', b.id, 'Bổ sung'], info });
        if (g && regs.length > g) add({ key: 'gt-sl:' + b.id + ':' + i.unit, grp: 'gt', title: 'Số hồ sơ khách nhiều hơn số khách trên booking', ref, detail: i.unit + ' · ' + b.id + ' · ' + regs.length + ' hồ sơ / ' + g + ' khách — cập nhật số khách thực tế', due: tAdd(ciAt, 60), w: { legal: 1 }, staff: staffLT, act: ['b2-open', b.id, 'Mở booking'], info });
      }
      if (!checkedIn && i.from >= T && i.from <= addDays(T, C.collectDays) && withDoc.length < Math.max(needDoc, 1)) add({ key: 'gt-truoc:' + b.id + ':' + i.unit, grp: 'gt', title: 'Khách sắp nhận căn chưa gửi đủ giấy tờ', ref, detail: i.unit + ' · ' + b.id + ' · ' + (g || '?') + ' khách, đã có ' + withDoc.length + ' hồ sơ' + gNote, due: tAdd(ci, -C.docCheckHours * 60), w: { legal: 1, guest: 1 }, staff: unitStaff(i.unit).concat(b.saleAdmin ? [b.saleAdmin] : []), act: ['ct-reg', b.id, 'Kiểm tra'], info, stage: now >= tAdd(ci, -C.docCheckHours * 60) ? '3h' : '1d' });
      // Check-in quá giờ (khách chưa đến) và trả căn muộn
      if (!checkedIn && cij && now > tAdd(ci, 120) && i.from <= T && now < co) add({ key: 'cio-in:' + b.id + ':' + i.unit, grp: 'cio', title: 'Quá giờ nhận căn chưa check-in', ref, detail: i.unit + ' · ' + b.id + ' · liên hệ khách, xử lý không đến nếu cần', due: tAdd(ci, 120), w: { guest: 1 }, staff: jobStaff(cij), act: ['ct-in', b.id, 'Check-in'] });
      const nx = nextArrival(i.unit, i.to, b.id);
      if (checkedIn && !checkedOut && i.to <= T && now > tAdd(co, C.lateCheckoutMin)) add({ key: 'cio-out:' + b.id + ':' + i.unit, grp: 'cio', title: nx ? 'Khách quá giờ trả căn, ảnh hưởng booking tiếp theo' : 'Khách quá giờ trả căn', ref, detail: i.unit + ' · ' + b.id + (nx ? ' · khách sau ' + nx.b.id + ' nhận lúc ' + nx.ci.slice(11) : ''), due: tAdd(co, C.lateCheckoutMin), w: { guest: nx ? 1 : 0, ops: 1 }, staff: jobStaff(coj).concat(unitStaff(i.unit)), act: ['ct-out', b.id, 'Check-out'] });
      // Dọn phòng sau trả căn
      if (i.to >= addDays(T, -1) && i.to <= addDays(T, 1)) {
        const cl = jobsOf(b.id, i.unit, 'Dọn phòng')[0], insp = (db.inspections || []).filter(x => x.unit === i.unit && x.date >= i.to).sort((p, q) => p.date < q.date ? 1 : -1)[0];
        const stage = !cl || cl.source === 'none' ? 'Chờ dọn' : cl.status === 'Chờ' ? 'Đã phân công' : cl.status === 'Đang làm' ? 'Đang dọn' : cl.status === 'Nghiệm thu' || (cl.status === 'Hoàn thành' && insp && !(insp.fails || []).length && insp.status !== 'Không đạt – cần xử lý') ? 'Sẵn sàng đón khách' : 'Chờ kiểm tra';
        const cinfo = { 'Tiến độ': ['Chờ dọn', 'Đã phân công', 'Đang dọn', 'Chờ kiểm tra', 'Sẵn sàng đón khách'].map(s => s === stage ? '[' + s + ']' : s).join(' → '), 'Người dọn': jobWho(cl), 'Khách tiếp theo': nx ? nx.b.id + ' · nhận ' + nx.ci.replace('T', ' ') : 'Không có trong 24 giờ', 'Chi phí dọn': cl && cl.source === 'team' ? 'Tính cho căn ' + i.unit + ' theo bảng giá đội' : cl && cl.source === 'internal' ? 'Nhân sự nội bộ (phân bổ lương theo căn)' : '—' };
        const cst = jobStaff(cl).length ? jobStaff(cl) : unitStaff(i.unit), cact = ['m90-go', 'dieu-phoi|', stage === 'Chờ dọn' ? 'Phân công' : 'Xem lịch dọn'];
        if (stage !== 'Sẵn sàng đón khách' && nx && now >= tAdd(nx.ci, -24 * 60)) add({ key: 'dp-san:' + i.unit + ':' + nx.b.id, grp: 'dp', title: 'Căn chưa sẵn sàng, khách sắp đến', ref: { b: nx.b.id, u: i.unit }, detail: i.unit + ' · ' + stage + ' · nhận căn ' + nx.ci.slice(11) + (nx.i.from > T ? ' ngày ' + fmtD(nx.i.from) : ''), due: tAdd(nx.ci, -C.cleanUrgentHours * 60), escMin: C.cleanMgrMin, w: { guest: 1, ops: 1 }, staff: cst, act: cact, info: cinfo, stage: now >= tAdd(nx.ci, -C.cleanUrgentHours * 60) ? '1h' : now >= tAdd(nx.ci, -C.cleanCheckHours * 60) ? '3h' : '' });
        else if (stage === 'Chờ dọn' && checkedOut) add({ key: 'dp-pc:' + b.id + ':' + i.unit, grp: 'dp', title: 'Khách đã trả căn, chờ phân công dọn', ref, detail: i.unit + ' · chưa phân công', due: tAdd((coj && coj.doneAt ? vnOf(coj.doneAt) : '') || co, 30), w: { ops: 1 }, staff: cst, act: cact, info: cinfo });
        else if (stage === 'Chờ kiểm tra' && cl && cl.status === 'Hoàn thành') add({ key: 'dp-kt:' + b.id + ':' + i.unit, grp: 'dp', title: 'Căn đã dọn, chưa kiểm tra chất lượng', ref, detail: i.unit + ' · ' + jobWho(cl), due: atT(cl.date || i.to, '18:00'), w: { ops: 1 }, staff: unitStaff(i.unit), act: ['rg-new', 'kiemtra', 'Kiểm tra', { unit: i.unit, booking: b.id }], info: cinfo });
      }
    } catch (e) { bad(e, b); }}
    // Tổng hợp lịch dọn ngày mai chưa phân công
    { const tm = addDays(T, 1), un = (db.jobs || []).filter(j => j.type === 'Dọn phòng' && j.date === tm && j.source === 'none' && j.status !== 'Hủy'); if (un.length && now >= atT(addDays(tm, -C.collectDays), '08:00')) add({ key: 'dp-mai:' + tm, grp: 'dp', title: 'Lịch dọn ngày mai chưa phân công', ref: {}, detail: un.length + ' căn: ' + un.map(j => j.unit).slice(0, 6).join(', ') + (un.length > 6 ? '…' : ''), due: atT(T, '17:00'), w: { ops: 1 }, staff: [], act: ['m90-go', 'dieu-phoi|', 'Phân công'] }); }
    for (const x of (db.inspections || []).filter(x => x.status === 'Không đạt – cần xử lý')) add({ key: 'dp-cl:' + x.id, grp: 'dp', title: 'Căn không đạt kiểm tra chất lượng', ref: { u: x.unit, doc: x.id }, detail: x.unit + ' · ' + (x.fails || []).slice(0, 3).join(', '), due: atT(addDays(x.date, 1), '12:00'), w: { ops: 1, guest: 1 }, staff: unitStaff(x.unit), act: ['rg-edit', 'kiemtra|' + x.id, 'Xử lý'] });
    // ---------- Sự cố căn hộ & Villa ----------
    for (const u of (db.units || [])) { try {
      if (unitLocks(u).length) { const nx = roomLines.find(x => x.i.unit === u.id && x.i.to > T && x.i.from <= addDays(T, 2) && lockOn(u, x.i.from, x.i.to)); if (nx) add({ key: 'sc-bt:' + u.id + ':' + nx.b.id, grp: 'sc', title: 'Căn đang bảo trì nhưng có khách sắp đến', ref: { u: u.id, b: nx.b.id }, detail: u.id + ' · ' + nx.b.id + ' nhận ' + fmtD(nx.i.from), due: tAdd(nx.ci, -24 * 60), w: { guest: 1, ops: 1 }, staff: [u.staff], act: ['b2-open', nx.b.id, 'Đổi căn'] }); }
      const dmg = unitAssetState(db, u.id).filter(o => o.damaged > 0); if (dmg.length) add({ key: 'sc-hh:' + u.id, grp: 'sc', title: 'Căn có thiết bị, đồ dùng hư hỏng chưa xử lý', ref: { u: u.id }, detail: u.id + ' · ' + dmg.map(o => (o.a || {}).name || o.asset).slice(0, 3).join(', '), due: atT(addDays(T, 1), '12:00'), w: { ops: 1, guest: roomLines.some(x => x.i.unit === u.id && x.i.from >= T && x.i.from <= addDays(T, 1)) ? 1 : 0 }, staff: [u.staff], act: ['m90-go', 'kho|sc', 'Xử lý'] });
    } catch (e) { bad(e, u); }}
    for (const j of (db.jobs || []).filter(j => /Khắc phục|Sửa|Bảo trì|Sự cố/i.test(j.type) && !DONE_.includes(j.status) && j.status !== 'Hủy' && (j.date || T) <= T)) add({ key: 'sc-job:' + j.id, grp: 'sc', title: 'Việc khắc phục sự cố chưa hoàn thành', ref: { u: j.unit, doc: j.id }, detail: j.unit + ' · ' + j.type + (j.note ? ' · ' + String(j.note).slice(0, 60) : ''), due: atT(j.date || T, '18:00'), w: { ops: 1 }, staff: jobStaff(j).length ? jobStaff(j) : unitStaff(j.unit), act: ['m90-go', 'dieu-phoi|', 'Mở việc'] });
    // ---------- Booking & xác nhận dịch vụ ----------
    for (const b of (db.bookings || [])) { try {
      const ref = { b: b.id, u: (b.items.find(i => i.kind === 'room') || {}).unit || '' }, sale = [b.saleAdmin, b.seller].filter(Boolean), m = bkMoney(b), start = b.items.map(itemStart).filter(Boolean).sort()[0] || '';
      if (['Giữ chỗ', 'Chờ thanh toán'].includes(b.status) && b.holdUntil && !holdExpired(b, new Date(Date.parse(now + ':00Z') - 7 * 3600e3).toISOString())) { const hu = vnOf(b.holdUntil); if (tMin(now, hu) <= (+SS.holdWarnHours || C.holdWarnHours) * 60) add({ key: 'bk-giu:' + b.id, grp: 'bk', title: 'Booking giữ căn sắp hết hạn', ref, detail: b.id + ' · ' + (b.guest || '') + ' · cọc ' + money(m.dep) + 'đ', due: hu, w: { ops: 1 }, money: m.total, staff: sale, act: ['b2-open', b.id, 'Xem booking'] }); }
      if (b.status === 'Hủy' && m.excess > 0 && !(b.payments || []).some(p => p.amount < 0 || p.transfer)) add({ key: 'bk-hoan:' + b.id, grp: 'bk', title: 'Booking hủy chưa xử lý hoàn tiền', ref, detail: b.id + ' · khách đã trả ' + money(m.rec) + 'đ', due: atT(addDays(d10(b.cancelledAt || b.createdAt, T), 3), '17:00'), w: { guest: 1 }, money: m.excess, roles: 'gd kt', staff: sale, act: ['b2-open', b.id, 'Xử lý hủy'] });
      if (!occupies(b)) continue;
      b.items.forEach((i, k) => { const d = itemStart(i) || '';
        if (i.status === 'Chờ đối tác' && d && d >= T && d <= addDays(T, 3)) add({ key: 'bk-xn:' + b.id + ':' + lineKey(i, k), grp: 'bk', title: i.kind === 'ticket' ? 'Vé du thuyền chưa được hãng tàu xác nhận' : 'Dịch vụ chưa được nhà cung cấp xác nhận', ref, detail: (i.product || i.unit || '') + ' · ' + (i.qty || i.rooms || 1) + ' · sử dụng ' + fmtD(d), due: atT(addDays(d, -1), '17:00'), w: { guest: 1, ops: 1 }, staff: sale, act: ['b2-open', b.id, 'Xem booking'] });
        if (d >= T) { try { const p = itemProfit(db, b, i); if (p && p.profit < 0) add({ key: 'bk-lo:' + b.id + ':' + lineKey(i, k), grp: 'bk', title: 'Booking có nguy cơ lỗ', ref, detail: b.id + ' · lỗ dự kiến ' + money(-p.profit) + 'đ', due: atT(d, '00:00'), w: {}, money: -p.profit, roles: 'gd kt', staff: sale, act: ['b2-open', b.id, 'Xem booking'] }); } catch (_) {} }
      });
      for (const i of b.items) if (i.kind === 'room' && !['Hủy', 'Hoàn tiền'].includes(i.status)) { const o = overlap(db, i.unit, i.from, i.to, b.id); if (o) { const pr = [b.id, o.id].sort(); add({ key: 'bk-trung:' + pr.join(':') + ':' + i.unit, grp: 'bk', title: 'Nguy cơ bán trùng căn', ref: { b: pr.join(', '), u: i.unit }, detail: i.unit + ' · ' + pr.join(' và ') + ' chồng lịch', due: atT(i.from < o.items[0].from ? i.from : T, '00:00'), w: { guest: 1, ops: 1 }, staff: sale, act: ['b2-open', b.id, 'Xem booking'] }); } }
      const cap = capacityIssue(db, b); if (cap) add({ key: 'bk-quy:' + b.id, grp: 'bk', title: 'Quỹ phòng hoặc vé không đủ đáp ứng booking', ref, detail: b.id + ' · ' + cap, due: atT(start || T, '00:00'), w: { guest: 1 }, staff: sale, act: ['b2-open', b.id, 'Xem booking'] });
      // Tiền cọc, thanh toán, công nợ: một cảnh báo cho mỗi booking, cập nhật theo số đã thu
      const req = roomDepReq(db, b);
      if (['Giữ chỗ', 'Chờ thanh toán', 'Xác nhận'].includes(b.status) && start > T && req > 0 && m.rec < req) add({ key: 'tt-coc:' + b.id, grp: 'tt', title: 'Booking chưa thu đủ tiền cọc', ref, detail: b.id + ' · đã thu ' + money(m.rec) + ' / cọc yêu cầu ' + money(req) + 'đ', due: b.holdUntil ? vnOf(b.holdUntil) : atT(addDays(d10(b.createdAt, T), 1), '18:00'), w: {}, money: req - m.rec, staff: sale, act: ['b2-open', b.id, 'Thu cọc'] });
      else if (m.due > 0 && b.status !== 'Giữ chỗ') { const dd = bkDueDate(db, b); if (dd <= addDays(T, C.payDueDays)) add({ key: 'tt-no:' + b.id, grp: 'tt', title: dd < T ? 'Booking quá hạn thanh toán' : 'Booking đến hạn thanh toán', ref, detail: b.id + ' · còn phải thu ' + money(m.due) + 'đ / ' + money(m.total) + 'đ', due: atT(dd, '23:59'), w: {}, money: m.due, staff: sale, act: ['b2-open', b.id, 'Xem công nợ'], info: { 'Tổng giá trị': money(m.total) + 'đ', 'Đặt cọc giữ căn': money(m.dep) + 'đ', 'Đã thanh toán': money(m.paid) + 'đ', 'Còn phải thu': money(m.due) + 'đ', 'Hạn thanh toán': fmtD(dd) } }); }
    } catch (e) { bad(e, b); }}
    // ---------- Hợp đồng & lịch thanh toán ----------
    const maxD = Math.max(...C.contractDays), mile = days => C.contractDays.filter(x => days <= x).sort((a, b) => a - b)[0];
    for (const c of (db.contracts || [])) { try {
      const days = c.end ? diff(T, c.end) : null; if (days != null && days >= 0 && days <= maxD) add({ key: 'hd-het:' + c.id, grp: 'hd', title: 'Hợp đồng thuê căn sắp hết hạn', ref: { u: c.unit, doc: c.id }, detail: c.unit + ' · ' + c.id + ' · hết hạn ' + fmtD(c.end) + ' (còn ' + days + ' ngày)', due: atT(c.end, '00:00'), w: { ops: 1 }, money: (+c.monthly || 0) * 3, staff: [], act: ['m90-go', 'hop-dong|', 'Xem hợp đồng'], stage: 'm' + mile(days) });
      const n = rentNext(db, c, T); if (n && n.date <= addDays(T, 7)) { const pend = db.ledger.find(l => l.ref === c.id && l.cat === 'Tiền thuê' && ['Chờ duyệt', 'Chờ thanh toán'].includes(l.status));
        add({ key: 'hd-thue:' + c.id + ':' + n.date, grp: 'hd', title: n.date < T ? 'Quá hạn thanh toán tiền thuê căn' : 'Sắp đến kỳ thanh toán tiền thuê căn', ref: { u: c.unit, doc: c.id }, detail: c.unit + ' · ' + money(n.amount) + 'đ · kỳ ' + fmtD(n.date) + (pend ? ' · đã lập ' + pend.id + (pend.status === 'Chờ duyệt' ? ' chờ duyệt' : ' đã duyệt, chờ thanh toán') : ''), due: atT(n.date, '17:00'), w: { ops: 1 }, money: n.amount, staff: [], act: pend ? ['m90-go', 'phe-duyet|', 'Phê duyệt'] : ['m90-go', 'hop-dong|', 'Xem hợp đồng'], phase: pend ? 'Chờ xác nhận' : '', info: { 'Quy trình': 'Lập đề nghị chi (Thu chi) → giám đốc duyệt → kế toán thanh toán → cảnh báo tự đóng khi khoản thanh toán đủ', 'Đề nghị chi': pend ? pend.id + ' · ' + pend.status.toLowerCase() : 'Chưa lập' } }); }
    } catch (e) { bad(e, c); }}
    for (const c of (db.ownerContracts || [])) { const days = c.end ? diff(T, c.end) : null; if (days != null && days >= 0 && days <= maxD) add({ key: 'hd-cn:' + c.id, grp: 'hd', title: 'Hợp đồng nhận vận hành của chủ nhà sắp hết hạn', ref: { u: c.unit, doc: c.id }, detail: c.unit + ' · ' + c.id + ' · hết hạn ' + fmtD(c.end) + ' (còn ' + days + ' ngày)', due: atT(c.end, '00:00'), w: { ops: 1 }, staff: [], act: ['m90-go', 'hop-dong|', 'Xem hợp đồng'], stage: 'm' + mile(days) }); }
    for (const c of (db.ticketContracts || [])) for (const p of (c.parts || [])) if ((+p.due || 0) > (+p.paid || 0) && p.date && p.date <= addDays(T, 7)) add({ key: 'hd-ve:' + c.id + ':' + p.n, grp: 'hd', title: 'Đến kỳ thanh toán hợp đồng vé', ref: { doc: c.id }, detail: c.id + ' · đợt ' + p.n + ' · ' + money((+p.due || 0) - (+p.paid || 0)) + 'đ', due: atT(p.date, '17:00'), w: {}, money: (+p.due || 0) - (+p.paid || 0), staff: [], act: ['m90-go', 've|', 'Xem hợp đồng'] });
    // ---------- Quỹ căn, phòng khách sạn, Voucher & Commit ----------
    for (const c of (db.ticketContracts || [])) { if (c.status && c.status !== 'Hiệu lực') continue; try { const s = tkcStat(db, c, T); const info = { 'Cam kết': s.commit || '—', 'Đã sử dụng': s.used, 'Đang giữ': s.held, 'Còn lại': s.left, 'Hạn': s.deadline ? fmtD(s.deadline) : '—', 'Số ngày còn lại': s.days ?? '—', 'Cần bán mỗi ngày': s.needPerDay || 0, 'Tiền cọc có nguy cơ mất (theo tỷ lệ thiếu)': money(s.depRisk) + 'đ' };
      if (c.kind === 'Commit' && s.short > 0 && s.deadline && s.days <= maxD) add({ key: 'qv-commit:' + c.id, grp: 'qv', title: 'Commit có nguy cơ không hoàn thành cam kết', ref: { doc: c.id }, detail: c.id + ' · còn thiếu ' + s.short + ' · cần ' + s.needPerDay + '/ngày', due: atT(s.deadline, '00:00'), w: {}, money: s.depRisk, staff: [], act: ['m90-go', 've|', 'Xem quỹ vé'], info, stage: 'm' + mile(Math.max(0, s.days)) });
      else if (s.deadline && s.days >= 0 && s.days <= 30 && s.left > 0) add({ key: 'qv-han:' + c.id, grp: 'qv', title: 'Voucher sắp hết hạn còn chưa dùng', ref: { doc: c.id }, detail: c.id + ' · còn ' + s.left + ' · hạn ' + fmtD(s.deadline), due: atT(s.deadline, '00:00'), w: {}, money: s.left * (+c.price || 0), staff: [], act: ['m90-go', 've|', 'Xem quỹ vé'], info, stage: 'm' + mile(s.days) });
      if (s.expired > 0) add({ key: 'qv-hethan:' + c.id, grp: 'qv', title: 'Có vé đã hết hạn chưa sử dụng', ref: { doc: c.id }, detail: c.id + ' · ' + s.expired + ' vé', due: atT(T, '17:00'), w: {}, money: s.expired * (+c.price || 0), staff: [], act: ['m90-go', 've|', 'Xem quỹ vé'], info }); } catch (e) { bad(e, c); }}
    { const byP = {}; for (const l of ticketStock(db)) if (l.expiry >= T) byP[l.product] = (byP[l.product] || 0) + Math.max(0, l.avail); for (const [p, v] of Object.entries(byP)) if (v < 10) add({ key: 'qv-ve:' + p, grp: 'qv', title: 'Quỹ vé sắp hết', ref: { doc: p }, detail: p + ' · còn ' + v + ' vé', due: atT(addDays(T, 2), '17:00'), w: { ops: 1 }, staff: [], act: ['m90-go', 've|', 'Xem quỹ vé'] }); }
    for (const a of (db.allotments || []).filter(a => a.status === 'Hiệu lực')) { const rel = addDays(T, +a.releaseDays || 0); if (rel >= a.from && rel <= a.to) { const left = a.rooms - allotUsed(db, a, rel); if (left > 0) add({ key: 'qv-tra:' + a.id + ':' + rel, grp: 'qv', title: 'Quỹ phòng khách sạn đến hạn trả quỹ', ref: { doc: a.id }, detail: a.id + ' · ' + a.roomType + ' đêm ' + fmtD(rel) + ' còn ' + left + ' phòng', due: atT(T, '17:00'), w: {}, money: left * (+a.cost || 0), staff: [], act: ['m90-go', 'qks|', 'Xem quỹ'] }); }
      const days = diff(T, a.to); if (/Commit/.test(a.kind || '') && days >= 0 && days <= 30) add({ key: 'qv-ks:' + a.id, grp: 'qv', title: 'Commit phòng khách sạn sắp hết hạn', ref: { doc: a.id }, detail: a.id + ' · hết ' + fmtD(a.to), due: atT(a.to, '00:00'), w: {}, money: +a.deposit || 0, staff: [], act: ['m90-go', 'qks|', 'Xem quỹ'], stage: 'm' + mile(days) }); }
    for (const d of (db.partnerDeposits || []).filter(d => d.status === 'Đang giữ' && d.due)) if (d.due <= addDays(T, 7)) add({ key: 'qv-coc:' + d.id, grp: 'qv', title: d.due < T ? 'Tiền cọc đối tác quá hạn, có nguy cơ mất' : 'Tiền cọc đối tác đến hạn thu hồi', ref: { doc: d.id }, detail: d.id + ' · ' + (d.partnerName || '') + ' · ' + money(d.amount) + 'đ', due: atT(d.due, '17:00'), w: {}, money: +d.amount || 0, roles: 'gd kt', staff: [], act: ['m90-go', 'coc-dt|', 'Xem cọc'] });
    // ---------- Kho, vật tư & tài sản ----------
    { const S = stock(db); for (const it of (db.items || [])) if (+it.min > 0 && (S[it.id] || 0) < +it.min * (C.stockMinPct / 100)) add({ key: 'kho-min:' + it.id, grp: 'kho', title: 'Vật tư dưới định mức', ref: { doc: it.id }, detail: it.name + ' · còn ' + (S[it.id] || 0) + ' / định mức ' + it.min + ' ' + (it.unit || ''), due: atT(addDays(T, 2), '17:00'), w: { ops: 1 }, staff: [], act: ['m90-go', 'kho|tk', 'Xem tồn kho'] }); }
    for (const t of (db.tools || []).filter(t => /hỏng|sửa/i.test(t.status || ''))) add({ key: 'kho-cc:' + t.id, grp: 'kho', title: 'Tài sản, công cụ hư hỏng chưa xử lý', ref: { doc: t.id }, detail: t.id + ' · ' + (t.name || ''), due: atT(addDays(T, 3), '17:00'), w: { ops: 1 }, staff: [], act: ['m90-go', 'kho|cc', 'Xem tài sản'] });
    // ---------- Tài chính – Kế toán ----------
    for (const v of (db.invoices || []).filter(v => v.status === 'Yêu cầu xuất')) add({ key: 'tc-hd:' + v.id, grp: 'tc', title: 'Yêu cầu xuất hóa đơn chưa xử lý', ref: { doc: v.id, b: v.booking || '' }, detail: v.id + ' · ' + v.partner + ' · ' + money(v.total) + 'đ', due: atT(addDays(d10(v.createdAt || v.date, T), 2), '17:00'), w: { legal: 0.5 }, money: v.total, staff: [], act: ['rg-edit', 'hoadon|' + v.id, 'Xuất hóa đơn'] });
    for (const x of (db.commIncome || []).filter(x => ['Dự kiến', 'Đã xác nhận'].includes(x.status) && x.due && x.due <= addDays(T, 3))) add({ key: 'tc-hhthu:' + x.id, grp: 'tc', title: 'Hoa hồng công ty được hưởng chưa nhận', ref: { doc: x.id }, detail: x.id + ' · ' + money(x.amount) + 'đ', due: atT(x.due, '17:00'), w: {}, money: +x.amount || 0, staff: [], act: ['m90-go', 'hh-thu|', 'Xem hoa hồng'] });
    { const bal = accBalances(db); for (const [a, v] of Object.entries(bal)) if (v < 0) add({ key: 'sl-quy:' + a, grp: 'sl', title: 'Số dư quỹ âm', ref: { doc: a }, detail: a + ' · ' + money(v) + 'đ — kiểm tra chứng từ thu chi', due: atT(T, '17:00'), w: { ops: 1 }, money: -v, staff: [], act: ['m90-go', 'thu-chi|', 'Xem thu chi'] }); }
    // ---------- Nhân sự & tiền lương ----------
    for (const c of (db.laborContracts || []).filter(c => c.status === 'Hiệu lực' && c.to)) { const days = diff(T, c.to); if (days >= -7 && days <= 30) add({ key: 'ns-hd:' + c.id, grp: 'ns', title: c.kind === 'Thử việc' ? 'Sắp hết hạn thử việc' : 'Hợp đồng lao động sắp hết hạn', ref: { doc: c.id }, detail: (c.staffName || c.staff) + ' · hết hạn ' + fmtD(c.to), due: atT(addDays(c.to, -3), '17:00'), w: { legal: 0.5 }, staff: [], act: ['rg-edit', 'hdld|' + c.id, 'Xem hợp đồng'], stage: 'm' + mile(Math.max(0, days)) }); }
    for (const c of (db.laborContracts || []).filter(c => c.status === 'Hiệu lực' && c.kind === 'Phụ lục thay đổi chế độ' && +c.salary > 0)) { const s = staffOf(db, c.staff); if (s && c.from <= T && +(s.baseSalary ?? s.salary) !== +c.salary) add({ key: 'ns-luong:' + c.id, grp: 'ns', title: 'Thay đổi chế độ chưa cập nhật vào hồ sơ lương', ref: { doc: c.id }, detail: s.name + ' · phụ lục ' + money(c.salary) + 'đ, hồ sơ ' + money(s.baseSalary ?? s.salary) + 'đ', due: atT(addDays(c.from, 3), '17:00'), w: {}, staff: [], act: ['m90-go', 'nhan-su|', 'Cập nhật'] }); }
    { const pm = ym(addMonths(T.slice(0, 8) + '01', -1)), pd = payDue(db, pm); if (pd && T >= addDays(pd, -3)) { const P = payrollOf(db, pm); if (!P || P.status === 'Nháp') add({ key: 'ns-bl:' + pm, grp: 'ns', title: 'Đến kỳ tính và chốt bảng lương', ref: { doc: 'PL-' + pm }, detail: 'Kỳ ' + fmtM(pm) + (P ? ' · đang nháp' : ' · chưa lập') + ' · hạn trả ' + fmtD(pd), due: atT(pd, '17:00'), w: {}, roles: 'gd kt', staff: [], act: ['m90-go', 'nhan-su|', 'Bảng lương'] }); } }
    { const y = addDays(T, -1), A = (db.attendance || []).filter(a => ym(a.date) === ym(y)); if (A.length && dow(y) !== 0) { const miss = (db.staff || []).filter(s => staffActive(s, ym(y)) && !A.some(a => a.staff === s.id && a.date === y)); if (miss.length) add({ key: 'ns-cc:' + y, grp: 'ns', title: 'Thiếu chấm công', ref: {}, detail: fmtD(y) + ' · ' + miss.length + ' nhân sự chưa chấm', due: atT(T, '12:00'), w: {}, staff: [], act: ['m90-go', 'cham-cong|', 'Chấm công'] }); } }
    // ---------- Marketing ----------
    for (const l of (db.leads || []).filter(l => l.status === 'Mới')) { const opened = String(l.createdAt ? vnOf(l.createdAt) : atT(l.date || T, '08:00')); if (now >= tAdd(opened, C.leadCareHours * 60 * 0.5)) add({ key: 'mkt-ld:' + l.id, grp: 'mkt', title: 'Khách tiềm năng chưa được chăm sóc', ref: { doc: l.id }, detail: l.id + ' · ' + l.name + (l.owner ? '' : ' · chưa giao người chăm sóc'), due: tAdd(opened, C.leadCareHours * 60), w: { guest: 0.5 }, staff: [l.owner], act: ['rg-edit', 'lead|' + l.id, 'Chăm sóc'] }); }
    for (const c of (db.mktCampaigns || []).filter(c => +c.budget > 0)) { const spent = (db.mktCosts || []).filter(x => x.campaign === c.id).reduce((t, x) => t + (+x.amount || 0), 0); if (spent > +c.budget) add({ key: 'mkt-ns:' + c.id, grp: 'mkt', title: 'Chi phí quảng cáo vượt ngân sách', ref: { doc: c.id }, detail: c.name + ' · đã chi ' + money(spent) + ' / ' + money(c.budget) + 'đ', due: atT(T, '17:00'), w: {}, money: spent - c.budget, roles: 'gd kt', staff: [], act: ['m90-go', 'mkt|cd', 'Xem chiến dịch'] }); }
    { const L = (db.bookings || []).filter(b => isActive(b) && String(b.createdAt || '').slice(0, 7) === ym(T) && !b.source && !b.mktLead && !b.lead); if (L.length) add({ key: 'mkt-nguon:' + ym(T), grp: 'mkt', title: 'Booking thiếu nguồn khách', ref: {}, detail: L.length + ' booking tháng này: ' + L.slice(0, 5).map(b => b.id).join(', '), due: atT(T, '17:00'), w: {}, staff: [], act: ['m90-go', 'booking|', 'Xem booking'] }); }
    // ---------- Phê duyệt: quá hạn duyệt; đã duyệt nhưng chưa thanh toán đúng hạn (thông báo phê duyệt mới nằm ở chuông) ----------
    { const AG = { chi: 'tc', gia: 'bk', no: 'tt', huy: 'bk', hd: 'hd', mua: 'kho', hhtra: 'tc', hhthu: 'tc', ns: 'ns', tc: 'tc', dc: 'sl' };
      for (const r of (db.approvals || []).filter(r => ['Chờ duyệt', 'Yêu cầu bổ sung'].includes(r.status) && r.due && r.due < now)) add({ key: 'pd-qh:' + r.id, grp: AG[r.grp] || 'tc', title: 'Yêu cầu phê duyệt quá hạn', ref: { doc: r.id, b: (r.ref || {}).b || '', u: (r.ref || {}).u || '' }, detail: r.id + ' · ' + r.title + ' · ' + money(r.amount) + 'đ', due: r.due, w: { ops: 1, guest: (r.w || {}).guest || 0 }, money: r.kind === 'chi' ? r.amount : 0, roles: r.roles, staff: [r.staff].filter(Boolean), act: ['pd-open', r.id, 'Xem phê duyệt'] });
      for (const l of (db.ledger || []).filter(l => l.status === 'Chờ thanh toán' && l.date && l.date < T)) add({ key: 'tc-chotra:' + l.id, grp: 'tc', title: 'Khoản chi đã duyệt nhưng chưa thanh toán đúng hạn', ref: { doc: l.id }, detail: l.id + ' · ' + l.cat + ' · ' + (l.party || '') + ' · ' + money(l.amount) + 'đ · hạn ' + fmtD(l.date), due: atT(l.date, '17:00'), w: { ops: 1 }, money: l.amount, roles: 'gd kt', staff: [], act: ['pd-paid', l.id, 'Xác nhận đã chi'] }); }
    // ---------- Sai lệch dữ liệu ----------
    { const ph = {}; for (const c of (db.customers || [])) { const p = String(c.phone || '').replace(/\D/g, ''); if (p.length >= 8) (ph[p] = ph[p] || []).push(c.id); } for (const [p, ids] of Object.entries(ph)) if (ids.length > 1) add({ key: 'sl-kh:' + p, grp: 'sl', title: 'Khách hàng trùng số điện thoại', ref: { doc: ids.join(', ') }, detail: ids.join(', '), due: atT(addDays(T, 3), '17:00'), w: {}, staff: [], act: ['m90-go', 'khach-ctv|', 'Xem khách hàng'] }); }
    { const g = {}; for (const l of (db.ledger || []).filter(l => l.status !== 'Hủy' && l.cat !== 'Chuyển tiền nội bộ')) { const k = [l.type, l.date, l.amount, l.cat, String(l.party || '').toLowerCase()].join('|'); (g[k] = g[k] || []).push(l.id); } for (const ids of Object.values(g)) if (ids.length > 1) add({ key: 'sl-trung:' + ids.sort().join(':'), grp: 'sl', title: 'Giao dịch có dấu hiệu ghi nhận hai lần', ref: { doc: ids.join(', ') }, detail: ids.join(', ') + ' cùng ngày, số tiền, khoản mục, đối tượng', due: atT(addDays(T, 2), '17:00'), w: {}, roles: 'gd kt', staff: [], act: ['m90-go', 'thu-chi|', 'Kiểm tra'] }); }
    for (const b of (db.bookings || [])) { const P = (b.payments || []).filter(p => p.ref); const s = {}; for (const p of P) { const k = p.ref + '|' + p.amount; if (s[k]) add({ key: 'sl-tt:' + b.id + ':' + p.ref, grp: 'sl', title: 'Thanh toán booking có thể bị ghi hai lần', ref: { b: b.id }, detail: b.id + ' · mã giao dịch ' + p.ref + ' · ' + money(p.amount) + 'đ', due: atT(addDays(T, 1), '17:00'), w: {}, money: +p.amount || 0, roles: 'gd kt', staff: [], act: ['b2-open', b.id, 'Kiểm tra'] }); s[k] = 1; } }
    if (badL.length) add({ key: 'sl-loi', grp: 'sl', title: 'Có bản ghi thiếu dữ liệu, không tính được cảnh báo', ref: {}, detail: badL.slice(0, 5).join(' · '), due: atT(addDays(T, 1), '17:00'), w: {}, roles: 'gd kt', staff: [], act: ['m90-go', 'nhat-ky|', 'Kiểm tra'] });
    for (const a of out) { a.score = alertScore(a, now); a.level = alertLevel(a, now); }
    return out;
  }
  // Đồng bộ trạng thái: một cảnh báo đang mở cho mỗi khóa; tự đóng khi hết điều kiện, mở đợt mới khi tái diễn, chuyển cấp khi quá hạn
  const ALERT_KEEP = ['grp', 'title', 'ref', 'detail', 'due', 'roles', 'dept', 'staff', 'mgr', 'act', 'info', 'money', 'w', 'stage', 'escMin'];
  const stab = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, y) => (o[y] = x[y], o), {}) : x); // so sánh không phụ thuộc thứ tự trường (jsonb sắp lại khóa)
  function alertSync(db, now, extra) {
    now = now || vnNow(); const A = alertsCompute(db, now).concat(extra || []), S = db.alertStates || [], C = alertCfg(db), open = {}, last = {}, out = [];
    for (const s of S) { if (s.status !== 'Đã hoàn thành') open[s.key] = s; else if (!last[s.key] || s.closedAt > last[s.key].closedAt) last[s.key] = s; }
    let n = S.reduce((m, s) => Math.max(m, +String(s.id).replace(/\D/g, '') || 0), 0); const keys = new Set();
    for (const a of A) { keys.add(a.key); const pick = {}; for (const k of ALERT_KEEP) if (a[k] !== undefined) pick[k] = a[k];
      let s = open[a.key];
      if (!s) { const pv = last[a.key]; s = { id: 'CB-' + String(++n).padStart(6, '0'), key: a.key, status: 'Chưa xử lý', openedAt: now, round: pv ? (pv.round || 1) + 1 : 1, prev: pv ? pv.id : '', reads: {}, hist: [{ at: now, by: 'Hệ thống', what: pv ? 'Vấn đề tái diễn, mở đợt cảnh báo mới (đợt trước ' + pv.id + ')' : 'Phát sinh cảnh báo' }], ...pick };
        if (a.dueAfterMin != null && !a.due) s.due = tAdd(now, a.dueAfterMin); if (a.phase) { s.status = a.phase; s.hist.push({ at: now, by: 'Hệ thống', what: 'Đã có nghiệp vụ xử lý, chờ xác nhận' }); }
        { const esc = a.escMin != null ? a.escMin : C.escalateMin; if (s.due && tMin(s.due, now) >= esc && s.status !== 'Chờ xác nhận') { s.escalatedAt = now; s.hist.push({ at: now, by: 'Hệ thống', what: 'Phát sinh khi đã quá hạn, chuyển ngay lên ' + (s.mgr ? 'trưởng bộ phận ' + sName(db, s.mgr) : 'giám đốc') }); } }
        s.level = alertLevel(s, now); s.score = alertScore(s, now); out.push(s); continue; }
      const x = { ...s, ...pick, hist: (s.hist || []).slice(), reads: { ...(s.reads || {}) } }; let ch = stab(ALERT_KEEP.map(k => s[k])) !== stab(ALERT_KEEP.map(k => x[k]));
      if (a.stage !== undefined && (s.stage || '') !== (a.stage || '') && a.stage) { x.reads = {}; x.hist.push({ at: now, by: 'Hệ thống', what: 'Nhắc lại theo mốc: ' + a.stage.replace(/^m/, 'còn ≤ ') + (a.stage[0] === 'm' ? ' ngày' : '') }); ch = true; }
      if (a.phase && s.status !== a.phase && s.status !== 'Đã hoàn thành') { x.status = a.phase; x.hist.push({ at: now, by: 'Hệ thống', what: 'Đã có nghiệp vụ xử lý, chuyển sang ' + a.phase }); ch = true; }
      if (!a.phase && s.status === 'Chờ xác nhận' && s.autoPhase) { x.status = 'Đang xử lý'; delete x.autoPhase; ch = true; }
      if (a.phase) x.autoPhase = 1;
      const esc = a.escMin != null ? a.escMin : C.escalateMin;
      if (!s.escalatedAt && x.due && tMin(x.due, now) >= esc && x.status !== 'Chờ xác nhận') { x.escalatedAt = now; x.reads = {}; x.hist.push({ at: now, by: 'Hệ thống', what: 'Quá hạn ' + esc + ' phút chưa xử lý, chuyển lên ' + (x.mgr ? 'trưởng bộ phận ' + sName(db, x.mgr) : 'giám đốc') }); ch = true; }
      const lv = alertLevel(x, now); if (lv !== s.level) { x.level = lv; ch = true; } x.score = alertScore(x, now);
      if (ch) out.push(x); }
    for (const s of Object.values(open)) if (!keys.has(s.key)) out.push({ ...s, status: 'Đã hoàn thành', level: 'done', closedAt: now, closedBy: 'Hệ thống', onTime: !s.due || now <= s.due, hist: (s.hist || []).concat([{ at: now, by: 'Hệ thống', what: 'Điều kiện cảnh báo đã được giải quyết trên nghiệp vụ gốc, tự động đóng' }]) });
    return out;
  }
  // Thao tác của người dùng: đã đọc, đang xử lý, chờ xác nhận, ghi chú, giao người; không xóa, không tự đóng thay hệ thống
  function alertAct(s, act, by, uid, now, o = {}) {
    now = now || vnNow(); const x = { ...s, reads: { ...(s.reads || {}) }, hist: (s.hist || []).slice() };
    if (act === 'read') { x.reads[uid] = now; return x; }
    if (s.status === 'Đã hoàn thành') return null;
    if (act === 'start') { x.status = 'Đang xử lý'; x.startedAt = x.startedAt || now; x.hist.push({ at: now, by, what: 'Nhận xử lý' }); }
    else if (act === 'wait') { x.status = 'Chờ xác nhận'; x.hist.push({ at: now, by, what: 'Báo đã xử lý, chờ hệ thống xác nhận trên nghiệp vụ gốc' + (o.note ? ': ' + String(o.note).slice(0, 300) : '') }); }
    else if (act === 'note') { if (!o.note) return null; x.hist.push({ at: now, by, what: 'Ghi chú: ' + String(o.note).slice(0, 500) }); }
    else if (act === 'assign') { x.staff = [String(o.staff || '')].filter(Boolean); x.hist.push({ at: now, by, what: 'Giao cho ' + (o.staffName || o.staff || '—') }); }
    else return null;
    x.reads[uid] = now; return x;
  }


  // ================= PHÊ DUYỆT: yêu cầu lấy từ nghiệp vụ gốc, hồ sơ phê duyệt dùng chung =================
  // Phiếu thu chi được tính vào quỹ, chi phí khi đã chi thật (không tính phiếu hủy, chờ duyệt, chờ thanh toán)
  const LPEND = ['Hủy', 'Chờ duyệt', 'Chờ thanh toán'];
  const lOk = l => !LPEND.includes(l.status);
  const APV_GROUPS = [['chi', 'Chi tiền & thanh toán', 'wallet'], ['gia', 'Giá bán & chiết khấu', 'percent'], ['no', 'Công nợ', 'coins'], ['huy', 'Hủy, hoàn tiền & bồi thường', 'receipt'], ['hd', 'Hợp đồng & đầu tư', 'contract'], ['mua', 'Mua hàng, vật tư & tài sản', 'box'], ['hhtra', 'Hoa hồng công ty phải trả', 'users'], ['hhthu', 'Hoa hồng công ty được hưởng', 'trend'], ['ns', 'Nhân sự & tiền lương', 'idcard'], ['tc', 'Tài chính & lợi nhuận', 'bank'], ['dc', 'Điều chỉnh dữ liệu & ngoại lệ', 'db']];
  // Loại đề nghị đã có nghiệp vụ gốc: người duyệt mặc định theo quy tắc hiện hành (chưa đặt hạn mức mới)
  const APV_TYPES = { ledger: ['chi', 'Phiếu chi vượt hạn mức', 'gd'], buy: ['mua', 'Đề nghị mua hàng', 'gd kt'], price: ['gia', 'Bán dưới giá sale / giá tối thiểu', 'gd'], debt: ['no', 'Bán công nợ', 'gd kt'], sur: ['gia', 'Phụ thu ngoài bảng giá', 'gd'], claim: ['huy', 'Bồi thường, thiệt hại tài sản', 'gd'], cxl: ['huy', 'Hủy / hoàn tiền phát sinh tổn thất', 'gd'], comm: ['hhtra', 'Hoa hồng nhân sự', 'gd'], cinc: ['hhthu', 'Xác nhận hoa hồng được hưởng', 'gd kt'], tool: ['mua', 'Công cụ, tài sản', 'gd kt'], stockin: ['mua', 'Phiếu nhập kho', 'gd kt'], stocktake: ['mua', 'Hao hụt, chênh lệch kiểm kê', 'gd kt'], div: ['tc', 'Phân chia lợi nhuận', 'gd'] };
  const APV_LATER = ['Tuyển dụng, điều chỉnh lương, thay đổi vị trí, kiêm nhiệm', 'Gia hạn thanh toán, xử lý công nợ khó thu hồi, điều chỉnh công nợ', 'Duyệt ký hợp đồng thuê / nhận vận hành / nguồn phòng mới, gia hạn, chấm dứt trước hạn', 'Hủy booking, hoàn tiền, miễn phí hủy theo chính sách phải duyệt', 'Thanh lý tài sản', 'Mở lại kỳ đã khóa sổ, điều chỉnh chứng từ / booking đã đối soát', 'Ngân sách và chi phí vượt ngân sách', 'Bổ sung vốn, thu hồi vốn, điều chỉnh phân bổ giá vốn', 'Thưởng, KPI, bảng lương (đang duyệt tại phân hệ Nhân sự)'];
  const apvRule = (db, type) => ({ l1: {}, l2: {}, dueHours: '', escHours: '', sub: {}, ...(((db.approvalSettings || {}).rules || {})[type] || {}) });
  function approvalSources(db, now) {
    now = now || vnNow(); const T = now.slice(0, 10), out = [], cust = id => (db.customers || []).find(c => c.id === id) || {};
    const add = o => { const t = APV_TYPES[o.type]; out.push({ grp: t[0], roles: t[2], ...o }); };
    const reqAt = x => vnOf(x) || (d10(x, '') ? d10(x, '') + 'T08:00' : now), dueOf = (r, d, h) => { const a = tAdd(r, (+h || 24) * 60); return d && atT(d, '17:00') < a ? atT(d, '17:00') : a; };
    for (const l of (db.ledger || []).filter(l => l.status === 'Chờ duyệt')) { const rq = reqAt(l.enteredAt || l.date), c = l.cat === 'Tiền thuê' && (db.contracts || []).find(x => x.id === l.ref);
      const cmp = c ? { 'Giá trị hợp đồng': contractValue(c), 'Đã thanh toán': rentPaid(db, c), 'Còn phải trả': Math.max(0, contractValue(c) - rentPaid(db, c)), 'Đề nghị lần này': l.amount, 'Còn lại sau thanh toán': Math.max(0, contractValue(c) - rentPaid(db, c) - l.amount) } : { 'Đề nghị lần này': l.amount };
      add({ type: 'ledger', key: 'ledger:' + l.id, src: { coll: 'ledger', id: l.id }, grp: ['Vốn góp', 'Chia lợi nhuận', 'Hoàn vốn'].includes(l.cat) ? 'tc' : 'chi', title: (l.cat === 'Tiền thuê' ? 'Thanh toán tiền thuê ' : l.cat + ' · ') + (l.party || ''), reason: l.note || '', amount: +l.amount || 0, kind: 'chi', by: l.by || l.enteredBy || '', at: rq, ref: { doc: l.id, u: c ? c.unit : '', b: /^BK-/.test(l.ref || '') ? l.ref : '', c: c ? c.id : (l.ref || '') }, docs: [l.doc].filter(Boolean), due: dueOf(rq, l.date >= rq.slice(0, 10) ? l.date : '', apvRule(db, 'ledger').dueHours), cmp, impact: c ? 'Chậm trả tiền thuê, có thể vi phạm hợp đồng với chủ nhà' : 'Khoản chi chưa được thực hiện', w: { ops: 1 } }); }
    for (const p of (db.purchaseReqs || []).filter(p => p.status === 'Chờ duyệt')) { const rq = reqAt(p.createdAt), lim = +((db.approvalSettings || {}).purchaseLimit ?? 5000000);
      add({ type: 'buy', key: 'buy:' + p.id, src: { coll: 'purchaseReqs', id: p.id }, title: 'Mua ' + p.item + ' × ' + p.qty, reason: p.reason || '', amount: +p.total || 0, kind: 'chi', by: p.createdBy || '', at: rq, ref: { doc: p.id, u: p.forUnit || '' }, due: dueOf(rq, p.neededBy ? addDays(p.neededBy, -1) : '', apvRule(db, 'buy').dueHours), roles: +p.total > lim ? 'gd' : 'gd kt', cmp: { 'Thành tiền đề nghị': +p.total || 0, 'Hạn mức kế toán được duyệt': lim, 'Cần trước ngày': p.neededBy || '' }, impact: 'Chưa có vật tư phục vụ vận hành', w: { ops: 1 } }); }
    for (const b of (db.bookings || []).filter(b => isActive(b) || b.status === 'Báo giá')) b.items.forEach((i, k) => { const d = itemStart(i) || T, rq = reqAt(b.createdAt), lk = lineKey(i, k), guest = d <= addDays(T, 1) ? 1 : 0;
      if (i.priceApproval === 'Chờ duyệt') { let p = null; try { p = itemProfit(db, b, i); } catch (_) {} const sale = +i.saleTotal || +i.listTotal || (i.nights || []).reduce((t, n) => t + (+(n.sale ?? n.list ?? n.p) || 0), 0) || (+i.price || 0) * (+i.qty || 1) || +i.amount || 0;
        add({ type: 'price', key: 'price:' + b.id + ':' + lk, src: { coll: 'bookings', id: b.id, line: lk }, title: 'Bán dưới giá · ' + b.id + ' · ' + (i.unit || i.product || ''), reason: i.priceReason || '', amount: +i.amount || 0, kind: 'gia', by: b.createdBy || '', at: rq, ref: { b: b.id, u: i.unit || '' }, due: dueOf(rq, addDays(d, -1), apvRule(db, 'price').dueHours), cmp: { 'Giá bán theo bảng': sale, 'Giá đề nghị': +i.amount || 0, 'Chênh lệch': (+i.amount || 0) - sale, ...(p ? { 'Giá vốn': p.cost, 'Lợi nhuận sau điều chỉnh': p.profit } : {}) }, impact: 'Booking giữ ở trạng thái giữ chỗ, chưa xác nhận được cho khách', w: { guest } }); }
      if ((i.pay || {}).mode === 'Công nợ được duyệt' && !i.pay.approvedBy && !i.pay.rejectedBy && isActive(b)) { const c = cust(b.payer || b.customer);
        add({ type: 'debt', key: 'debt:' + b.id + ':' + lk, src: { coll: 'bookings', id: b.id, line: lk }, title: 'Bán công nợ · ' + b.id + ' · ' + (c.name || ''), reason: i.pay.note || '', amount: +i.amount || 0, kind: 'no', by: b.createdBy || '', at: rq, ref: { b: b.id, u: i.unit || '' }, due: dueOf(rq, addDays(d, -1), apvRule(db, 'debt').dueHours), cmp: { 'Hạn mức công nợ': +c.limit || 0, 'Giá trị dòng đề nghị': +i.amount || 0 }, impact: 'Khách / đối tác phải thanh toán trước khi sử dụng dịch vụ', w: { guest } }); } });
    for (const b of (db.bookings || [])) for (const s of (b.surcharges || []).filter(x => x.status === 'Chờ duyệt')) add({ type: 'sur', key: 'sur:' + b.id + ':' + (s.id || s.name), src: { coll: 'bookings', id: b.id }, title: 'Phụ thu ngoài bảng giá · ' + b.id + ' · ' + s.name, reason: s.note || s.reason || '', amount: +s.amount || 0, kind: 'gia', by: s.by || '', at: reqAt(s.date), ref: { b: b.id }, due: dueOf(reqAt(s.date), '', apvRule(db, 'sur').dueHours), cmp: { 'Số tiền phụ thu': +s.amount || 0 }, impact: 'Chưa thu được phụ thu của khách', w: {} });
    for (const b of (db.bookings || [])) for (const c of (b.cancels || []).filter(c => c.apv === 'Chờ duyệt')) { const rq = reqAt(c.at), loss = Math.max(0, (+c.supplierCost || 0) + (+c.compensation || 0) - (+c.forfeited || 0) - (+c.extraDue || 0));
      add({ type: 'cxl', key: 'cxl:' + b.id + ':' + c.id, src: { coll: 'bookings', id: b.id, cx: c.id }, title: 'Hủy có tổn thất · ' + b.id + ' · ' + (c.reason || ''), reason: (c.note || '') + (c.refundDue ? ' · hoàn khách ' + c.refundDue : ''), amount: loss, kind: 'chi', by: c.by || '', at: rq, ref: { b: b.id }, due: dueOf(rq, c.refundBy ? addDays(c.refundBy, -1) : '', apvRule(db, 'cxl').dueHours) }); }
    for (const c of (db.claims || []).filter(c => c.status === 'Chờ duyệt')) add({ type: 'claim', key: 'claim:' + c.id, src: { coll: 'claims', id: c.id }, title: 'Bồi thường / thiệt hại tài sản · ' + c.id, reason: c.reason || '', amount: (() => { try { return claimTotal(c); } catch (_) { return 0; } })(), kind: 'boi', by: c.checker || '', at: reqAt(c.date), ref: { b: c.booking || '', u: c.unit || '', doc: c.id }, docs: (c.photos || []).length ? [(c.photos || []).length + ' ảnh biên bản'] : [], due: dueOf(reqAt(c.date), '', apvRule(db, 'claim').dueHours), cmp: {}, impact: 'Chưa khấu trừ / thu bồi thường của khách', w: { guest: 0.5 } });
    { const cp = (db.commissions || []).filter(e => e.status === 'Chờ duyệt'), bm = {}; for (const e of cp) (bm[e.month || ym(T)] = bm[e.month || ym(T)] || []).push(e);
      for (const [m, L] of Object.entries(bm)) add({ type: 'comm', key: 'comm:' + m, src: { coll: 'commissions', month: m }, title: 'Hoa hồng nhân sự kỳ ' + fmtM(m), reason: L.length + ' bút toán theo chính sách hoa hồng đã ban hành', amount: L.reduce((t, e) => t + (+e.amount || 0), 0), kind: 'chi', by: 'Hệ thống', at: atT(m + '-01', '08:00') > now ? now : atT(T, '08:00'), ref: { doc: 'HH-' + m }, due: atT(addDays(payDue(db, m), -3), '17:00'), cmp: { 'Số bút toán': L.length }, impact: 'Hoa hồng chưa vào bảng lương', w: {} }); }
    for (const x of (db.commIncome || []).filter(x => x.status === 'Dự kiến')) add({ type: 'cinc', key: 'cinc:' + x.id, src: { coll: 'commIncome', id: x.id }, title: 'Xác nhận hoa hồng được hưởng · ' + (x.partnerName || x.partner || ''), reason: x.basis || x.note || '', amount: +x.amount || 0, kind: 'thu', by: x.createdBy || '', at: reqAt(x.createdAt), ref: { doc: x.id, b: x.booking || '' }, docs: [x.doc].filter(Boolean), due: dueOf(reqAt(x.createdAt), '', apvRule(db, 'cinc').dueHours || 72), cmp: { 'Số tiền được hưởng': +x.amount || 0, 'Căn cứ': x.basis || '' }, impact: 'Chưa ghi nhận doanh thu hoa hồng', w: {} });
    for (const t of (db.tools || []).filter(t => t.status === 'Chờ duyệt')) add({ type: 'tool', key: 'tool:' + t.id, src: { coll: 'tools', id: t.id }, title: 'Công cụ, tài sản · ' + (t.name || t.id), reason: t.note || '', amount: +t.value || +t.cost || 0, kind: 'ts', by: t.createdBy || t.by || '', at: reqAt(t.createdAt || t.buyDate), ref: { doc: t.id }, due: dueOf(reqAt(t.createdAt || t.buyDate), '', apvRule(db, 'tool').dueHours), cmp: {}, impact: 'Chưa phân bổ chi phí công cụ, tài sản', w: {} });
    for (const r of (db.stockIn || []).filter(r => r.status === 'Chờ duyệt')) add({ type: 'stockin', key: 'stockin:' + r.id, src: { coll: 'stockIn', id: r.id }, title: 'Phiếu nhập kho · ' + r.id + ' · ' + (r.supplier || ''), reason: r.note || '', amount: (() => { try { return receiptTotal(r); } catch (_) { return 0; } })(), kind: 'ts', by: r.by || '', at: reqAt(r.createdAt || r.date), ref: { doc: r.id }, docs: [r.invoice ? 'Hóa đơn ' + r.invoice : ''].filter(Boolean), due: dueOf(reqAt(r.createdAt || r.date), '', apvRule(db, 'stockin').dueHours), cmp: {}, impact: 'Hàng chưa vào tồn kho', w: { ops: 1 } });
    for (const k of (db.stocktakes || []).filter(k => k.status === 'Chờ duyệt')) add({ type: 'stocktake', key: 'stocktake:' + k.id, src: { coll: 'stocktakes', id: k.id }, title: 'Chênh lệch kiểm kê · ' + k.id, reason: k.note || '', amount: 0, kind: 'ts', by: k.by || '', at: reqAt(k.createdAt || k.date), ref: { doc: k.id }, due: dueOf(reqAt(k.createdAt || k.date), '', apvRule(db, 'stocktake').dueHours), cmp: {}, impact: 'Tồn kho chưa điều chỉnh theo thực tế', w: {} });
    for (const d of (db.dividends || []).filter(d => ['Đề xuất', 'Chờ duyệt'].includes(d.status))) add({ type: 'div', key: 'div:' + d.id, src: { coll: 'dividends', id: d.id }, title: 'Phân chia lợi nhuận · ' + (d.period || d.id), reason: d.note || '', amount: +d.amount || +d.total || 0, kind: 'chi', by: d.by || '', at: reqAt(d.createdAt || d.date), ref: { doc: d.id }, due: dueOf(reqAt(d.createdAt || d.date), d.payDate, apvRule(db, 'div').dueHours || 72), cmp: {}, impact: 'Chưa chi trả lợi nhuận cho thành viên', w: {} });
    return out;
  }
  // Kết quả tại nghiệp vụ gốc khi không còn chờ duyệt: đã duyệt / từ chối / hủy, và trạng thái thực hiện sau duyệt
  function apvOutcome(db, r) { const s = r.src || {}, L = db[s.coll] || [];
    if (s.coll === 'commissions') { const E = L.filter(e => (e.month || '') === s.month); return E.some(e => e.status === 'Đã duyệt') ? ['Đã duyệt', (E.find(e => e.approvedBy) || {}).approvedBy || ''] : E.some(e => e.status === 'Từ chối') ? ['Từ chối', ''] : ['Hủy', '']; }
    const x = L.find(y => y.id === s.id); if (!x) return ['Hủy', ''];
    if (s.coll === 'bookings' && s.cx) { const c = (x.cancels || []).find(y => y.id === s.cx); return !c ? ['Hủy', ''] : c.apv === 'Đã duyệt' ? ['Đã duyệt', c.apvBy || ''] : c.apv === 'Từ chối' ? ['Từ chối', c.apvBy || '', c.apvReason || ''] : ['Hủy', '']; }
    if (s.coll === 'bookings') { const i = x.items.find((it, k) => lineKey(it, k) === s.line); if (!i) return ['Hủy', ''];
      if (r.type === 'price') return i.priceApproval === 'Đã duyệt' ? ['Đã duyệt', i.priceApprovedBy || ''] : i.priceApproval === 'Từ chối' ? ['Từ chối', i.priceRejectedBy || '', i.priceRejectReason || ''] : ['Hủy', ''];
      if (r.type === 'debt') return (i.pay || {}).approvedBy ? ['Đã duyệt', i.pay.approvedBy] : (i.pay || {}).rejectedBy ? ['Từ chối', i.pay.rejectedBy, i.pay.rejectReason || ''] : ['Hủy', ''];
      if (r.type === 'sur') return ['Đã duyệt', ''];
    }
    if (['Hủy', 'Từ chối'].includes(x.status)) return ['Từ chối', x.rejectedBy || '', x.rejectReason || ''];
    return ['Đã duyệt', x.approvedBy || ''];
  }
  function apvExec(db, r) { const s = r.src || {}, x = (db[s.coll] || []).find(y => y.id === s.id);
    if (s.coll === 'ledger') return !x ? '' : x.status === 'Chờ thanh toán' ? 'Chờ thanh toán' : lOk(x) ? 'Đã thanh toán' : '';
    if (s.coll === 'purchaseReqs') return !x ? '' : x.status === 'Đã duyệt' ? 'Chờ mua, nhập kho' : x.status === 'Đã nhập kho' ? 'Đã nhập kho' : '';
    if (s.coll === 'dividends') return !x ? '' : ['Trả đủ'].includes(x.status) ? 'Đã chi trả' : 'Chờ chi trả';
    if (s.coll === 'commIncome') return !x ? '' : x.status === 'Đã nhận' ? 'Đã nhận tiền' : 'Chờ nhận tiền';
    return 'Hoàn thành'; }
  function apvLevel(r, now) { if (!['Chờ duyệt', 'Yêu cầu bổ sung'].includes(r.status)) return r.status === 'Đã duyệt' ? 'done' : 'x';
    const left = r.due ? tMin(now, r.due) : null, w = r.w || {}, m = +r.amount || 0;
    if ((left != null && left <= 120) || w.guest >= 1 || (r.kind === 'chi' && m >= 30e6 && left != null && left <= 24 * 60)) return 'khan';
    if (left != null && r.due.slice(0, 10) <= now.slice(0, 10)) return 'nay';
    return 'thuong'; }
  const APV_KEEP = ['grp', 'type', 'title', 'reason', 'amount', 'kind', 'by', 'ref', 'docs', 'cmp', 'impact', 'w', 'src'];
  function approvalSync(db, now) {
    now = now || vnNow(); const S = db.approvals || [], A = approvalSources(db, now), out = [], open = {}, lastBy = {}, seen = new Set();
    for (const r of S) { const k = r.skey; if (['Chờ duyệt', 'Yêu cầu bổ sung'].includes(r.status)) open[k + ':L' + r.lv] = r; (lastBy[k] = lastBy[k] || []).push(r); }
    let n = S.reduce((m, r) => Math.max(m, +String(r.id).replace(/\D/g, '') || 0), 0);
    const mk = (a, lv, round, prev, note) => { const R = apvRule(db, a.type), lvRule = lv === 2 ? R.l2 : R.l1, roles = (lvRule && lvRule.role) || (lv === 2 ? 'gd' : a.roles);
      const r = { id: 'PD-' + String(++n).padStart(6, '0'), skey: a.key, lv, levels: R.l2 && +R.l2.min > 0 && a.amount >= +R.l2.min ? 2 : 1, round, prev: prev || '', status: 'Chờ duyệt', exec: '', requestedAt: a.at, createdAt: now, due: lv === 2 ? tAdd(now, (+R.dueHours || 24) * 60) : a.due, roles, staff: (lvRule && lvRule.staff) || '', reads: {}, amount0: a.amount, hist: [{ at: now, by: a.by || 'Hệ thống', what: note || (lv === 2 ? 'Cấp 1 đã duyệt, chuyển cấp 2' : 'Gửi đề nghị phê duyệt') + ' · ' + money(a.amount) + 'đ' }] };
      for (const k of APV_KEEP) if (a[k] !== undefined) r[k] = a[k]; r.lvl = apvLevel(r, now); return r; };
    for (const a of A) { seen.add(a.key); const H = (lastBy[a.key] || []).slice().sort((p, q) => p.createdAt < q.createdAt ? -1 : 1), round = H.length ? Math.max(...H.map(h => h.round || 1)) : 1;
      const o2 = open[a.key + ':L2'], o1 = open[a.key + ':L1'], cur = o2 || o1;
      if (cur) { const x = { ...cur, hist: cur.hist.slice() }; let ch = false; for (const k of APV_KEEP) if (stab(cur[k]) !== stab(a[k])) { if (k === 'amount') x.hist.push({ at: now, by: 'Hệ thống', what: 'Số tiền thay đổi ' + money(cur.amount) + ' → ' + money(a.amount) + 'đ' }); x[k] = a[k]; ch = true; }
        const lv = apvLevel(x, now); if (lv !== cur.lvl) { x.lvl = lv; ch = true; } if (ch) out.push(x); continue; }
      const curRound = H.filter(h => (h.round || 1) === round), l1ok = curRound.find(h => h.lv === 1 && h.status === 'Đã duyệt' && h.recOnly), finished = curRound.some(h => ['Đã duyệt', 'Từ chối', 'Hủy'].includes(h.status) && !h.recOnly);
      if (l1ok && !finished && l1ok.levels === 2) { out.push(mk(a, 2, round, l1ok.id)); continue; }
      const prev = H.length ? H[H.length - 1] : null; out.push(mk(a, 1, prev ? round + 1 : 1, prev ? prev.id : '', prev ? 'Nghiệp vụ gửi duyệt lại (lần ' + (round + 1) + ')' : '')); }
    for (const r of Object.values(open)) if (!seen.has(r.skey)) { const [st0, by, why] = apvOutcome(db, r); const x = { ...r, status: st0, decidedAt: now, decidedBy: by || 'tại phân hệ gốc', lvl: st0 === 'Đã duyệt' ? 'done' : 'x', reads: {}, hist: r.hist.concat([{ at: now, by: by || 'Hệ thống', what: st0 === 'Đã duyệt' ? 'Phê duyệt' : st0 === 'Từ chối' ? 'Từ chối' + (why ? ': ' + why : '') : 'Nghiệp vụ gốc đã thay đổi hoặc hủy, đề nghị không còn hiệu lực' }]) }; x.exec = st0 === 'Đã duyệt' ? apvExec(db, x) : ''; out.push(x); }
    for (const r of S) if (r.status === 'Đã duyệt' && !r.recOnly) { const e = apvExec(db, r); if (e && e !== r.exec) out.push({ ...r, exec: e, hist: (r.hist || []).concat([{ at: now, by: 'Hệ thống', what: 'Trạng thái thực hiện: ' + e }]) }); }
    return out;
  }
  // Thao tác chỉ trên hồ sơ (không đổi nghiệp vụ gốc): đọc, yêu cầu bổ sung, gửi lại, ghi chú, duyệt cấp 1 khi còn cấp 2
  function approvalAct(r, act, by, uid, now, o = {}) { now = now || vnNow(); const x = { ...r, reads: { ...(r.reads || {}) }, hist: (r.hist || []).slice() };
    if (act === 'read') { x.reads[uid] = now; return x; }
    if (!['Chờ duyệt', 'Yêu cầu bổ sung'].includes(r.status)) return null;
    if (act === 'more') { if (!o.note) return null; x.status = 'Yêu cầu bổ sung'; x.hist.push({ at: now, by, what: 'Yêu cầu bổ sung: ' + String(o.note).slice(0, 500) }); x.reads = {}; }
    else if (act === 'resubmit') { if (r.status !== 'Yêu cầu bổ sung') return null; x.status = 'Chờ duyệt'; x.hist.push({ at: now, by, what: 'Đã bổ sung, gửi lại' + (o.note ? ': ' + String(o.note).slice(0, 500) : '') }); x.reads = {}; }
    else if (act === 'note') { if (!o.note) return null; x.hist.push({ at: now, by, what: 'Ghi chú: ' + String(o.note).slice(0, 500) }); }
    else if (act === 'l1ok') { if (r.lv !== 1 || r.levels !== 2) return null; x.status = 'Đã duyệt'; x.recOnly = 1; x.decidedAt = now; x.decidedBy = by; x.lvl = 'done'; x.hist.push({ at: now, by, what: 'Duyệt cấp 1' + (o.self ? ' (tự duyệt, lý do: ' + o.self + ')' : '') }); }
    else return null;
    x.reads[uid] = now; return x; }

  // ---------- Sơ đồ vận hành căn hộ & Villa: lịch khóa bán, trạng thái căn theo ngày ----------
  // Lịch khóa bán lưu trong hồ sơ căn: u.locks = [{ id, from, to (ngày cuối còn khóa, '' = chưa định), reason, staff, progress, status: 'Đang khóa' | 'Đã mở', by, at, openedBy, openedAt }]
  // Căn đang để trạng thái 'Bảo trì' (cách cũ) được coi là khóa không thời hạn cho tới khi mở lại.
  function unitLocks(u) { const L = ((u && u.locks) || []).filter(l => l && l.status !== 'Đã mở'); if (u && u.status === 'Bảo trì') L.push({ id: 'BT', from: '', to: '', reason: u.note || 'Bảo trì', legacy: 1, status: 'Đang khóa' }); return L; }
  const lockOn = (u, from, to) => unitLocks(u).find(l => (!l.from || l.from < to) && (!l.to || from <= l.to)) || null; // booking [from, to) chạm đêm bị khóa
  const lockAt = (u, d) => lockOn(u, d, addDays(d, 1));
  // Hợp đồng khai thác (thuê / nhận vận hành): chỉ cảnh báo, không chặn
  function contractIssue(db, u, from, to) {
    const L = ((u && u.mode === 'Công ty thuê' ? db.contracts : db.ownerContracts) || []).filter(c => c.unit === u.id); if (!L.length || !from || !to) return '';
    return L.some(c => (!c.start || c.start <= from) && (!c.end || c.end >= addDays(to, -1))) ? '' : 'Ngày ở nằm ngoài thời hạn hợp đồng ' + (u.mode === 'Công ty thuê' ? 'thuê căn' : 'nhận vận hành');
  }
  // Tiền hiển thị trên ô căn: booking 1 căn không dịch vụ khác → 4 dòng của booking; nhiều dòng → chỉ dùng phân bổ đã xác nhận khi thu, chưa phân bổ → thanh toán chung
  function unitMoney(b, i) {
    const act = b.items.filter(x => !['Hủy', 'Hoàn tiền'].includes(x.status)), m = bkMoney(b);
    if (act.length <= 1) return { mode: 'bk', ...m };
    const k = b.items.indexOf(i), key = lineKey(i, k < 0 ? 0 : k); let dep = 0, paid = 0, has = false;
    const base = b.allocBase; if (base && base.map && base.map[key] != null) { paid += +base.map[key] || 0; has = true; }
    for (const p of (b.payments || []).filter(p => (p.type || 'room') === 'room' && p.status !== 'Chờ xác nhận')) for (const a of p.alloc || []) if (String(a.uid) === key) { has = true; if (isDepositPay(p)) dep += +a.amount || 0; else paid += +a.amount || 0; }
    if (!has) return { mode: 'chung', bk: b.id, ...m };
    const total = +i.amount || 0; return { mode: 'line', total, dep, paid, due: Math.max(0, total - dep - paid), bkm: m };
  }
  // Trạng thái một căn trong một ngày: luôn đúng một ô / căn / ngày
  // Tình trạng thanh toán hiển thị trên ô căn: tổng hợp từ booking và chứng từ thu, không phải trường dữ liệu riêng
  function roomPayState(db, b, i, m) {
    if (!m) return null; const rooms = b.items.filter(x => x.kind === 'room' && !['Hủy', 'Hoàn tiền'].includes(x.status)), credit = x => (x.pay || {}).mode === 'Công nợ được duyệt' && !!(x.pay || {}).approvedBy;
    const line = m.mode === 'line', total = m.total, rec = (m.dep || 0) + (m.paid || 0), isCredit = line ? credit(i) : rooms.length > 0 && rooms.every(credit);
    const req = line ? (i.pay ? lineRequired(i) : Math.round(total * depSettings(db).roomPct / 100 / 1000) * 1000) : (b.items.some(x => x.pay) ? b.items.filter(x => !['Hủy', 'Hoàn tiền'].includes(x.status)).reduce((t, x) => t + lineRequired(x), 0) : roomDepReq(db, b));
    let k, label; if (total > 0 && m.due <= 0) { k = 'full'; label = 'Đã thanh toán 100% phí căn'; } else if (isCredit) { k = 'cn'; label = 'Đã xác nhận – Công nợ'; } else if (m.mode === 'chung') { k = 'chung'; label = 'Thanh toán chung Booking ' + b.id; } else if (rec > 0 && rec >= req) { k = 'coc'; label = 'Đã đặt cọc giữ căn'; } else if (req > 0) { k = 'thieu'; label = 'Đã xác nhận – chưa đủ cọc'; } else { k = 'xn'; label = 'Đã xác nhận'; }
    // cnt: nhóm thống kê; thanh toán chung xét điều kiện cọc theo cả Booking đoàn (không nhân bản tiền sang từng căn)
    const cnt = k !== 'chung' ? k : rec > 0 && rec >= req ? 'coc' : 'thieu';
    return { k, label, req, rec, due: m.due, chung: m.mode === 'chung', cnt };
  }
  const assetDepState = (db, b) => { const req = assetDepReq(db, b), got = assetCollected(b), ded = assetDeducted(b), ref = assetRefunded(b), held = assetHeld(b); return { req, got, short: Math.max(0, req - got), ded, ref, held }; };
  function unitDay(db, u, d, now) {
    now = now || vnNow(); const T = now.slice(0, 10), OP = db.opsSettings || {}, ciT = OP.checkinTime || '14:00', coT = OP.checkoutTime || '12:00', DN = ['Hoàn thành', 'Nghiệm thu'];
    const jobs = (b, type) => (db.jobs || []).filter(j => j.booking === b.id && j.unit === u.id && j.type === type && j.status !== 'Hủy');
    const L = []; for (const b of db.bookings || []) { if (!(occupies(b) || b.status === 'Hoàn thành')) continue; b.items.forEach(i => { if (i.kind === 'room' && i.unit === u.id && !['Hủy', 'Hoàn tiền'].includes(i.status)) L.push({ b, i }); }); }
    const ln = x => { if (!x) return null; const cij = jobs(x.b, 'Check-in')[0], coj = jobs(x.b, 'Check-out')[0];
      const ci = !!(cij && DN.includes(cij.status)) || ['Đang sử dụng', 'Hoàn thành'].includes(x.b.status), co = !!(coj && DN.includes(coj.status)) || x.b.status === 'Hoàn thành';
      const hm = j => { const t = j && j.doneAt ? vnOf(j.doneAt) : ''; return t ? t.slice(11) : ''; };
      return { ...x, ci, co, ciAt: ci ? hm(cij) : '', coAt: co ? hm(coj) : '', ciPlan: (cij && cij.time) || ciT, coPlan: (coj && coj.time) || coT, money: unitMoney(x.b, x.i) }; };
    const hold = x => ['Giữ chỗ', 'Chờ thanh toán'].includes(x.b.status);
    let cur = ln(L.find(x => x.i.from <= d && d < x.i.to)); if (cur && cur.co && !hold(cur) && d >= T) cur = null; // đã trả sớm: đêm còn lại trống
    const out = ln(L.filter(x => x.i.to === d || (d === T && x.i.to < T && x.i.to >= addDays(T, -3))).sort((p, q) => p.i.to < q.i.to ? 1 : -1)[0]);
    const outIn = out && !hold(out) && out.ci && !out.co && d <= T ? out : null; // khách cần trả hôm nay (hoặc trả muộn) vẫn đang ở
    const lock = lockAt(u, d), res = { unit: u, d, lock, cur, out: out && out.i.to === d ? out : outIn, warn: [] };
    let st = 'trong', who = null;
    if (lock) st = 'khoa';
    else if (outIn) { st = 'o'; who = outIn; }
    else if (cur) { who = cur; st = hold(cur) ? 'giu' : cur.ci ? 'o' : 'dat'; }
    res.st = st; res.who = who; res.past = d < T; res.pay = who && st !== 'giu' ? roomPayState(db, who.b, who.i, who.money) : null; res.asset = who ? assetDepState(db, who.b) : null;
    res.next = cur && who !== cur ? cur : null; // khách đến trong ngày đổi khách
    res.turn = !!(res.out && (res.next || (cur && cur.i.from === d)) && res.out !== cur);
    if (res.turn && !res.next && cur && cur.i.from === d) res.next = cur;
    if (lock && cur) res.warn.push('Trùng lịch khóa với ' + cur.b.id);
    // Dọn phòng: hiện trạng (hôm nay) tách với kế hoạch (ngày tương lai)
    // Vệ sinh: lấy từ việc dọn phòng và kiểm tra chất lượng; không có dữ liệu thì ghi "Chưa xác nhận", không mặc định là sẵn sàng
    const inspOk = x => x && !(x.fails || []).length && x.status !== 'Không đạt – cần xử lý';
    const cleanOf = x => { if (!x.co) return x.ci ? ['cho', 'Chờ khách trả căn'] : ['chua', 'Chưa dọn']; const cl = jobs(x.b, 'Dọn phòng')[0], insp = (db.inspections || []).filter(y => y.unit === u.id && y.date >= x.i.to).sort((p, q) => p.date < q.date ? 1 : -1)[0], recent = x.i.to >= addDays(T, -2);
      if (!cl) return recent ? ['chua', 'Chưa dọn'] : inspOk(insp) ? ['san', 'Sẵn sàng'] : ['nd', 'Chưa xác nhận vệ sinh'];
      if (cl.status === 'Chờ') return ['chua', 'Chưa dọn']; if (cl.status === 'Đang làm') return ['dang', 'Đang dọn'];
      if (cl.status === 'Nghiệm thu' || (cl.status === 'Hoàn thành' && inspOk(insp))) return ['san', 'Sẵn sàng']; return recent ? ['ktra', 'Chờ kiểm tra'] : ['sach', 'Đã dọn']; };
    if (d === T && st === 'o' && !outIn) res.clean = { k: 'cho', label: 'Chờ khách trả căn' };
    else if (d === T && st !== 'khoa') {
      const last = L.map(ln).filter(x => !hold(x) && x.i.from < T && (x.i.to <= T || x.co)).sort((p, q) => p.i.to < q.i.to ? 1 : -1)[0];
      let c; if (last) c = cleanOf(last); else { const ins = (db.inspections || []).filter(y => y.unit === u.id && y.date <= T).sort((p, q) => p.date < q.date ? 1 : -1)[0]; c = inspOk(ins) ? ['san', 'Sẵn sàng'] : ['nd', 'Chưa xác nhận vệ sinh']; }
      const man = (db.jobs || []).filter(j => j.unit === u.id && j.type === 'Dọn phòng' && !j.booking && j.date <= T && ['Chờ', 'Đang làm'].includes(j.status));
      if (man.some(j => j.status === 'Đang làm')) c = ['dang', 'Đang dọn']; else if (man.length && ['sach', 'san', 'nd'].includes(c[0])) c = ['chua', 'Chưa dọn'];
      res.clean = { k: c[0], label: c[1] };
    } else if (d > T && res.out && st !== 'khoa') res.clean = { k: 'plan', label: 'Dự kiến dọn sau ' + res.out.coPlan };
    // Khai báo lưu trú, giấy tờ (chỉ khi có dữ liệu hồ sơ lưu trú theo quyền)
    const regOf = x => { if (!db.guestRegs) return null; const g = (+x.i.adults || 0) + (+x.i.children || 0) || +x.b.pax || 0, regs = db.guestRegs.filter(r => r.booking === x.b.id && (!r.unit || r.unit === u.id));
      const dec = regs.filter(r => ['Đã khai báo', 'Đã trả phòng'].includes(r.status)).length, doc = regs.filter(r => r.docNo || r.purgedAt || r.status !== 'Chưa khai báo').length, need = Math.max((+x.i.adults || g), 1);
      return { g, dec, doc, need, known: g > 0, k: dec < Math.max(g, 1) ? 'chua' : doc < need ? 'thieu' : 'ok' }; };
    if (who) { const r = regOf(who); if (r) { res.reg = r; res.docOk = r.doc >= r.need; } }
    if (res.next && res.next !== who) { const r = regOf(res.next); if (r) res.nextDocOk = r.doc >= r.need; }
    // Cảnh báo trên ô
    const arr = st === 'dat' && who.i.from === d ? who : res.next;
    if (arr && d >= T && d <= addDays(T, 1)) { if (res.clean && !['san', 'sach'].includes(res.clean.k)) res.warn.push('Khách sắp đến, căn chưa sẵn sàng'); const r = regOf(arr); if (r && r.doc < r.need) res.warn.push('Khách sắp đến chưa đủ giấy tờ'); }
    if (outIn && (outIn.i.to < T || (d === T && now.slice(11) > outIn.coPlan))) res.warn.push('Quá giờ trả căn');
    if (st === 'o' && res.reg && res.reg.k === 'chua') res.warn.push('Khách đang ở chưa khai báo lưu trú');
    if (st === 'giu' && who.b.holdUntil) { const h = vnOf(who.b.holdUntil); if (h && h <= tAdd(now, 120)) res.warn.push('Giữ chỗ sắp hết hạn ' + h.slice(11) + ' ' + fmtD(h.slice(0, 10)).slice(0, 5)); }
    if (st === 'dat' && who.i.from < T) res.warn.push('Quá ngày nhận căn chưa check-in');
    const ct = who && contractIssue(db, u, who.i.from, who.i.to); if (ct) res.warn.push(ct);
    if (st === 'trong') res.quote = (db.bookings || []).find(b => b.status === 'Báo giá' && b.items.some(i => i.kind === 'room' && i.unit === u.id && i.from <= d && d < i.to)) || null;
    return res;
  }

  // Phụ thu & bồi thường: điều chỉnh giá trong hạn mức theo vai trò (công ty tự cấu hình; chưa cấu hình = giữ quy tắc giám đốc duyệt)
  const PS_REASONS = ['Khách không đủ khả năng thanh toán', 'Hỗ trợ khách hàng', 'Khách hàng thân thiết', 'CTV hoặc đại lý VIP', 'Đồ dùng đã cũ hoặc hao mòn', 'Hỗ trợ do lỗi của công ty', 'Thỏa thuận với khách hàng', 'Lý do khác'];
  function psWithin(lim, role, list, actual) {
    list = +list || 0; actual = +actual || 0; if (role === 'gd' || actual === list) return true; if (actual > list) return false;
    const L = (lim || {})[role]; if (!L || (!(+L.amt > 0) && !(+L.pct > 0))) return false; const d = list - actual, pct = list ? d * 100 / list : 100;
    return (!(+L.amt > 0) || d <= +L.amt) && (!(+L.pct > 0) || pct <= +L.pct);
  }

  // Hệ thống thật: chạy tại erp.vinhtravel.vn (hoặc trang đặt cờ NESTAR_API)
  const API = !!W.NESTAR_API || (typeof location !== 'undefined' && /^erp\./.test(location.hostname));
  W.NESTAR = { API, D, S, addDays, diff, today, ym, daysInMonth, monthStart, monthEnd, addMonths, dow, fmtD, fmtM, money, vnd, tr, esc,
    TYPE_MULT, PEAK, COEF, isPeak, isWeekend, nightPrice, floorPrice, quoteStay, ticketPrice,
    allocate, contractValue, allocByMonth, allocUpTo, allocInMonth,
    concActive, concAllow, PCATS, SVC_CAT_CODES, pcatName, svcCat, svcCatInfo, unitPCat, unitCatInfo, UNIT_CAT, itemPCat, surOneCore, surPrice, surPerNight, PL_GROUPS, PL_GROUPS_OLD, quoteList, plNyOf, PL_STATUS, ticketLinePrice, svcListPrice, plGroupOfBk, priceListsOf, plRanges, plRangeOk, plInRange, plActive, projCfg, unitRType, unitPView, unitRefs, unitArchived, LEASE_CYCLES, leaseStep, leaseCycleLbl, leaseTerm, leaseInit, plSeason, plHoliday, holLunarOcc, holIssues, holYears, lunISO, solar2lunar, lunar2solar, plNightCan, plStayCan, plCanList, plTicketList, plBands, plTicketPrice, plCheck, lotKind, cruiseCat, pkgOfContract, pkgName, tripName, CRUISE_DEF, unitAssetDep, roomPayState, assetDepState, cxRefunded, cxRefundLeft, cxSupGot, bkTotal, bkPaid, holdExpired, occupies, dayKind, SVC_GROUPS, SERVICE_DEFAULT, ECON, econDefault, econOfItem, itemEconSplit, servicesOf, svcById, svcPrice, COMBO_DEFAULT, combosOf, svcUsed, capacityIssue, PAY_MODES, PAY_DUE, PAYPOL_DEFAULT, payPoliciesOf, payPolicyFor, lineRequired, lineKey, lineAlloc, LINE_ST, lineStatus, rollupStatus, allocDiscount, CAP_TX, CAP_IN, OWN_EV, capContrib, memberLoan, ownershipAt, RIGHT_BASIS, rightsActive, econSplit, finRevenue, interestReceivable, depositBalance, expectedInterest, SUR_GROUPS, SUR_UNITS, SUR_FIELDS, SUR_BENEFIT, SUR_BEARER, surNorm, surFactor, surCalc, surCostOf, surOk, surLines, surTotal, surFor, surUnit, surTickets, paidOf, ptype, PTYPE, DEP_DEFAULT, depSettings, assetDepReq, roomDepReq, assetDeducted, assetCollected, assetRefunded, assetHeld, cancelsOf, cancelSum, legacyCancel, roomOwed, roomBalance, CANCEL_REASONS, CUSTOMER_FAULT, CANCEL_DEFAULT, cancelPoliciesOf, cancelPolicyFor, cancelCalc, itemStart,
    ASSET_GROUPS, MOVE_TYPES, ASSET_DEFAULT, TEMPLATE_DEFAULT, SURCHARGE_DEFAULT, surAutoTicket, natNorm, plValid, surBareName, SUR_KINDS, SUR_TIME_RULES, SUR_SCOPES, SUR_METHODS, SUR_PCT_BASE, SUR_STD, surKindOf, surGuestRole, surTimeRuleOf, surCiRole, surStdMissing, surFam, surScopeType, surScopeVals, surCtx, surScopeHit, surResolve, surFamilies, surTimeHit, surAutoStay, surEarlyLate, surParseRanges, unitPolicy, surExpectedPrice, assetsOf, surchargesOf, templatesOf, assetById, lostPriceOf, damagePriceOf, unitAssetState, claimTotal, claimOk, claimDeducted, claimCollected, claimDue, extrasForUnit, cancelTickets, cancelOwnerPct, isActive, ACTIVE, overlap, roomNights, ticketStock, pickLot,
    LPEND, lOk, APV_GROUPS, APV_TYPES, APV_LATER, apvRule, approvalSources, apvOutcome, apvExec, apvLevel, approvalSync, approvalAct,
    PS_REASONS, psWithin, unitLocks, lockOn, lockAt, contractIssue, unitMoney, unitDay,
    vnNow, vnOf, tAdd, tMin, ALERT_GROUPS, ALERT_ROLES, ALERT_DEPT, ALERT_ST, ALERT_DEFAULT, alertCfg, isDepositPay, bkMoney, bkDueDate, rentPaid, rentNext, tkcStat, accBalances, alertScore, alertLevel, alertsCompute, alertSync, alertAct,
    allotUsed, VIP, CHANNEL, CHANNEL_OLD, CROLE, CGROUP, prodKind, commProfile, commAllowed, roleHolders, isDirector, COMM_PROFILE_DEFAULT,
    svcKey, teamCost, ownerFee, DONE, OPEX_CATS, opexOf, IGROUPS, DEPTS_ALL, COST_METHODS, itemNorm, itemOf, receiptLines, receiptOk, receiptTotal, lineUnitCost, stockAt, avgCost, GUEST_KINDS, KIT_BASIS, kitQty, suppliesAlloc, toolCost, toolAllocated, toolsCost, toolSched, toolLoss, toolsLoss, toolRemain, toolValueAt, toolHolder, toolAt, toolGain, toolNoAlloc, TOOL_OWNER, TOOL_END, FIRST_MONTH, stockAdjOf, payrollAlloc, PAY_DEFAULT, RATES_DEFAULT, paySettings, ratesOf, rateFor, pitTax, insActive, staffActive, payrollOf, payLine, payrollLines, staffCost, staffFixed, staffLine, insDue, LEAD, CMETHOD, CPRODUCT, COMM_DEFAULT, COMM_SET_DEFAULT, commSettings, policiesOf, leadOf, itemKind, policyFor, itemProfit, commCalc, commEligible, commReconcile, commOf, commApproved, nextOpen, payDue, laborForUnit, stock, issueValue, laundryValue, utilAmount, unitPL,
    seed, load, save, reset, webQueue, pushWeb, clearWeb };
})(window);
