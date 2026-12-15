/* NESTAR ERP — máy chủ API (Node.js + PostgreSQL).
   Chạy sau Nginx tại erp.vinhtravel.vn/api. Không phụ thuộc framework; chỉ cần thư viện pg.
   Lệnh: node server.js            chạy máy chủ
         node server.js init       tạo bảng, nạp dữ liệu mẫu nếu trống
         node server.js create-user <tên> <vai trò> "<Họ tên>" [liên kết]   (mật khẩu lấy từ biến NEWPASS) */
'use strict';
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path'), vm = require('vm');

// ---------- Cấu hình ----------
const ENV_FILE = process.env.ENV_FILE || '/opt/nestar/.env';
try { for (const l of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2]; } } catch (_) {}
const PORT = +process.env.PORT || 3100;
const ORIGINS = (process.env.WEB_ORIGINS || 'https://vinhtravel.vn,https://www.vinhtravel.vn').split(',');
const SECURE = process.env.COOKIE_SECURE !== '0';
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8 });

// ---------- Lõi tính toán dùng chung với giao diện ----------
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'erp', 'core.js'), 'utf8'), ctx);
const N = ctx.window.NESTAR;
const plain = x => JSON.parse(JSON.stringify(x));

const ROLES = { gd: 'Giám đốc', kt: 'Kế toán', vh: 'Quản lý vận hành', sale: 'Sale / Admin booking', cn: 'Chủ nhà', ctv: 'CTV / đại lý', tv: 'Thành viên góp vốn' };
const INTERNAL = ['gd', 'kt', 'vh', 'sale'];
const COLLS = ['priceLists', 'priceGroups', 'units', 'owners', 'contracts', 'ownerContracts', 'staff', 'teams', 'items', 'laundryPrices', 'ticketProducts', 'ticketContracts', 'ticketLots', 'customers', 'bookings', 'jobs', 'issues', 'laundry', 'stockIn', 'utilities', 'ledger', 'statements', 'payrolls', 'insuranceRates', 'commissionPolicies', 'commissions', 'assets', 'unitAssets', 'assetMoves', 'surchargeItems', 'cancelPolicies', 'claims', 'tools', 'riskAlerts', 'dividends', 'stocktakes', 'members', 'capitalAgreements', 'capitalTx', 'ownershipEvents', 'profitRights', 'bankDeposits', 'interestTx', 'memberReports', 'importBatches', 'docDrafts', 'services', 'combos', 'suppliers', 'allotments', 'partnerDeposits', 'commIncome', 'invoices', 'guestRegs', 'inspections', 'purchaseReqs', 'orgUnits', 'laborContracts', 'attendance', 'kpis', 'trainings', 'mktChannels', 'mktContents', 'mktCampaigns', 'leads', 'mktCosts', 'alertStates', 'approvals', 'taxObligations', 'bankLines', 'budgets', 'recurringCosts', 'securityLogs', 'shiftHandovers', 'declareAgencies', 'workSites', 'mktIdeas', 'staffRoles', 'roleChanges'];
const CONFIG = ['kits', 'ownerPrices', 'capacity', 'seededAt', 'payrollSettings', 'commissionSettings', 'depositSettings', 'assetTemplates', 'kitBasis', 'riskSettings', 'cashSettings', 'checkAcks', 'accounts', 'history', 'distPolicy', 'salesSettings', 'migration', 'approvalSettings', 'opsSettings', 'docTemplates', 'taxSettings'];
const PAY_ROLES = ['gd', 'kt'];
// Vai trò con: quyền nền theo vai trò chính, giới hạn thêm bộ dữ liệu được ghi
const SUBR = { sa: { base: 'sale', label: 'Sale Admin' }, qg: { base: 'vh', label: 'Quản gia' }, don: { base: 'vh', label: 'Nhân viên dọn phòng', write: ['jobs', 'inspections'], wl: 'công việc vận hành và kiểm tra chất lượng' }, mkt: { base: 'sale', label: 'Marketing', write: ['leads', 'mktChannels', 'mktContents', 'mktCampaigns'], wl: 'lead, kênh, nội dung, chiến dịch marketing' } };
const NEW_WRITE = { suppliers: 'gd kt sale vh', allotments: 'gd kt sale vh', partnerDeposits: 'gd kt', commIncome: 'gd kt', invoices: 'gd kt', guestRegs: 'gd vh', inspections: 'gd vh', purchaseReqs: 'gd kt vh sale', orgUnits: 'gd', laborContracts: 'gd kt', attendance: 'gd kt vh', kpis: 'gd kt', trainings: 'gd kt', mktChannels: 'gd kt sale', mktContents: 'gd kt sale', mktCampaigns: 'gd kt sale', leads: 'gd kt sale', mktCosts: 'gd kt', taxObligations: 'gd kt', bankLines: 'gd kt', budgets: 'gd kt', recurringCosts: 'gd kt', securityLogs: 'gd vh', shiftHandovers: 'gd vh', declareAgencies: 'gd vh', workSites: 'gd kt', mktIdeas: 'gd kt sale', staffRoles: 'gd kt', roleChanges: 'gd kt' };
const CAP_COLLS = ['members', 'capitalAgreements', 'capitalTx', 'ownershipEvents', 'profitRights', 'bankDeposits', 'interestTx', 'memberReports', 'importBatches'];
const CAP_LEDGER = ['Vốn góp', 'Chia lợi nhuận', 'Vay thành viên', 'Trả nợ gốc vay thành viên', 'Tạm ứng thành viên', 'Hoàn vốn', 'Lãi tiền gửi', 'Lãi nhập gốc'];
const PAY_LEDGER = ['Lương', 'Bảo hiểm', 'Tạm ứng lương'];
const STAFF_PRIVATE = ['salary', 'baseSalary', 'allowMeal', 'allowTravel', 'allowPhone', 'insSalary', 'insStatus', 'insFrom', 'insTo', 'dependents', 'bank', 'taxCode'];

// ---------- CSDL ----------
const SCHEMA = `
create sequence if not exists docs_seq;
create table if not exists docs(coll text not null, id text not null, data jsonb not null, seq bigint not null, pos bigint not null, deleted boolean not null default false, updated_at timestamptz not null default now(), updated_by text, primary key(coll, id));
create index if not exists docs_seq_idx on docs(seq);
create table if not exists users(id serial primary key, username text unique not null, name text not null, role text not null, link text, pass text not null, active boolean not null default true, must_change boolean not null default false, created_at timestamptz not null default now(), last_login timestamptz);
alter table users add column if not exists sub text;
create table if not exists sessions(token text primary key, user_id int not null references users(id) on delete cascade, created_at timestamptz not null default now(), expires_at timestamptz not null, ip text, ua text);
create table if not exists audit(id bigserial primary key, at timestamptz not null default now(), user_id int, username text, role text, coll text, item_id text, action text, before jsonb, after jsonb, note text);
create index if not exists audit_at_idx on audit(at desc);
create table if not exists web_orders(id bigserial primary key, at timestamptz not null default now(), ip text, data jsonb, booking_id text);`;
async function migrate() { await pool.query(SCHEMA); }

async function loadAll(client) {
  const { rows } = await (client || pool).query('select coll, id, data, seq from docs where not deleted order by pos');
  const db = { v: 1, log: [] }, meta = {};
  for (const c of COLLS) { db[c] = []; meta[c] = {}; }
  let version = 0;
  for (const r of rows) {
    version = Math.max(version, +r.seq);
    if (r.coll === 'config') db[r.id] = r.data.value;
    else if (r.coll === 'log') db.log.push(r.data);
    else if (db[r.coll]) { db[r.coll].push(r.data); meta[r.coll][r.id] = +r.seq; }
  }
  db.log.sort((a, b) => String(b.at).localeCompare(String(a.at))); db.log = db.log.slice(0, 400);
  for (const k of CONFIG) if (db[k] === undefined) db[k] = k === 'seededAt' ? N.today() : k === 'payrollSettings' ? null : k === 'accounts' ? [] : {};
  if (!db.payrollSettings) delete db.payrollSettings;
  return { db, meta, version };
}
async function maxSeq() { const { rows } = await pool.query('select coalesce(max(seq),0) v from docs'); return +rows[0].v; }
async function putDoc(client, coll, id, data, by) {
  await client.query(`insert into docs(coll,id,data,seq,pos,updated_by) values($1,$2,$3,nextval('docs_seq'),nextval('docs_seq'),$4)
    on conflict(coll,id) do update set data=excluded.data, seq=nextval('docs_seq'), deleted=false, updated_at=now(), updated_by=excluded.updated_by`, [coll, id, JSON.stringify(data), by]);
}
async function seedIfEmpty() {
  const { rows } = await pool.query('select count(*) n from docs'); if (+rows[0].n) return false;
  const s = plain(N.seed()); const c = await pool.connect();
  try {
    await c.query('begin');
    for (const coll of COLLS) for (const it of s[coll] || []) await putDoc(c, coll, String(it.id), it, 'hệ thống');
    for (const k of CONFIG) await putDoc(c, 'config', k, { value: s[k] }, 'hệ thống');
    await c.query('commit');
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  return true;
}

// ---------- Mật khẩu, phiên ----------
const hashPass = p => { const salt = crypto.randomBytes(16); const h = crypto.scryptSync(p, salt, 64, { N: 16384, r: 8, p: 1 }); return 'scrypt$' + salt.toString('hex') + '$' + h.toString('hex'); };
const checkPass = (p, stored) => { try { const [, s, h] = stored.split('$'); const x = crypto.scryptSync(p, Buffer.from(s, 'hex'), 64, { N: 16384, r: 8, p: 1 }); return crypto.timingSafeEqual(x, Buffer.from(h, 'hex')); } catch (_) { return false; } };
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(x => x.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
async function auth(req) {
  const t = cookies(req).nsid; if (!t) return null;
  const { rows } = await pool.query('select u.* from sessions s join users u on u.id=s.user_id where s.token=$1 and s.expires_at>now() and u.active', [sha(t)]);
  return rows[0] || null;
}
const pubUser = u => ({ id: u.id, username: u.username, name: u.name, role: u.role, sub: u.sub || '', link: u.link || '', must_change: u.must_change, active: u.active, last_login: u.last_login });
const fails = new Map();
const limited = (key, max, ms) => { const now = Date.now(); const a = (fails.get(key) || []).filter(t => now - t < ms); fails.set(key, a); return a.length >= max; };
const hit = key => { const a = fails.get(key) || []; a.push(Date.now()); fails.set(key, a); };

// ---------- Phạm vi dữ liệu theo vai trò ----------
// Cảnh báo: chỉ người có quyền theo vai trò mới thấy; dọn phòng chỉ thấy việc giao cho mình; marketing chỉ nhóm marketing
const apvVisible = (r, u) => u.role === 'gd' || String(r.roles || '').split(' ').includes(u.role) || (!!r.staff && r.staff === u.link) || String(r.by || '').trim() === String(u.name).trim() || (r.sub && r.sub === u.link);
const alertVisible = (a, u) => { if (u.role === 'gd') return true; if (!String(a.roles || '').split(' ').includes(u.role)) return false; if (u.sub === 'don') return !!u.link && (a.staff || []).includes(u.link); if (u.sub === 'mkt') return a.grp === 'mkt'; return true; };
function projectDon(db, u) { // Nhân viên dọn phòng: chỉ việc được phân công và thông tin cần để làm việc
  const out = { v: 1, log: [], kits: db.kits, capacity: {}, seededAt: db.seededAt, priceGroups: db.priceGroups, opsSettings: db.opsSettings };
  for (const c of COLLS) out[c] = [];
  out.jobs = db.jobs.filter(j => j.source === 'internal' && [].concat(j.staff || []).includes(u.link)).map(j => ({ id: j.id, unit: j.unit, booking: j.booking, type: j.type, date: j.date, time: j.time, status: j.status, source: j.source, staff: j.staff, note: j.note }));
  const bids = new Set(out.jobs.map(j => j.booking)), uids = new Set(out.jobs.map(j => j.unit));
  out.units = db.units.map(x => ({ id: x.id, building: x.building, type: x.type, status: x.status, mode: x.mode, guests: x.guests, locks: (x.locks || []).map(l => ({ id: l.id, from: l.from, to: l.to, status: l.status, reason: l.reason })) }));
  out.bookings = db.bookings.filter(b => bids.has(b.id)).map(b => ({ id: b.id, status: b.status, group: b.group, customer: '', guest: '', createdAt: b.createdAt, payments: [], items: b.items.filter(i => i.kind === 'room' && uids.has(i.unit)).map(i => ({ kind: 'room', unit: i.unit, from: i.from, to: i.to, nights: [], amount: 0 })) }));
  out.inspections = (db.inspections || []).filter(x => x.inspector === u.link || uids.has(x.unit));
  out.items = db.items.map(i => ({ id: i.id, name: i.name, unit: i.unit, pack: i.pack, min: i.min, cost: 0, ownerPrice: 0 }));
  out.staff = db.staff.filter(x => x.id === u.link).map(x => ({ id: x.id, name: x.name, dept: x.dept }));
  out.trainings = db.trainings || [];
  out.alertStates = (db.alertStates || []).filter(a => alertVisible(a, u));
  return out;
}
function project(db, u) {
  if (u.sub === 'don') return projectDon(db, u);
  if (u.role === 'gd') return db;
  if (PAY_ROLES.includes(u.role)) return { ...db, guestRegs: [], alertStates: (db.alertStates || []).filter(a => alertVisible(a, u)), approvals: (db.approvals || []).filter(r => apvVisible(r, u)) }; // kế toán không xem hồ sơ lưu trú
  if (INTERNAL.includes(u.role)) {
    // Vận hành, sale: không thấy lương, bảo hiểm, bảng lương, khoản chi lương
    return { ...db, staff: db.staff.map(s => { const o = { ...s }; for (const k of STAFF_PRIVATE) delete o[k]; return o; }), payrolls: [], insuranceRates: [], payrollSettings: undefined, commissions: [], laborContracts: [], taxObligations: [], bankLines: [], staffRoles: [], roleChanges: [], taxSettings: undefined, guestRegs: u.role === 'vh' ? db.guestRegs : [], alertStates: (db.alertStates || []).filter(a => alertVisible(a, u)), approvals: (db.approvals || []).filter(r => apvVisible(r, u)),
      ledger: db.ledger.filter(l => !PAY_LEDGER.includes(l.cat) && !CAP_LEDGER.includes(l.cat)), ...Object.fromEntries(CAP_COLLS.map(k => [k, []])), dividends: [], distPolicy: undefined, history: db.history ? { lockedUntil: db.history.lockedUntil, method: db.history.method, cutoff: db.history.cutoff, startDate: db.history.startDate } : undefined };
  }
  const out = { v: 1, log: [], kits: db.kits, ownerPrices: db.ownerPrices, capacity: {}, seededAt: db.seededAt, priceGroups: db.priceGroups.filter(g => g.id !== 'dt'), priceLists: (db.priceLists || []).filter(l => l.status === 'Áp dụng' && ['le', 'vip', 'ny'].includes(l.group)) }; // không gửi giá nội bộ tính giá sàn
  for (const c of COLLS) if (!out[c]) out[c] = [];
  const maskB = (b, keep) => ({ id: b.id, status: b.status, group: b.group, customer: '', guest: '', source: '', createdAt: b.createdAt, payments: [], items: b.items.filter(keep).map(i => ({ ...i })) });
  if (u.role === 'cn') {
    const mine = new Set(db.units.filter(x => x.owner === u.link).map(x => x.id));
    out.units = db.units.filter(x => mine.has(x.id));
    out.owners = db.owners.filter(o => o.id === u.link);
    out.ownerContracts = db.ownerContracts.filter(c => c.owner === u.link);
    out.bookings = db.bookings.filter(b => b.items.some(i => i.kind === 'room' && mine.has(i.unit))).map(b => {
      const m = maskB(b, i => i.kind === 'room' && mine.has(i.unit)); const tot = N.bkTotal(b) || 1, roomAmt = m.items.reduce((s, i) => s + i.amount, 0);
      const paid = Math.min(N.bkPaid(b), tot); m.payments = paid ? [{ date: '', amount: Math.round(paid / tot * roomAmt), method: '', note: 'Đã thu' }] : []; return m; });
    out.jobs = db.jobs.filter(j => mine.has(j.unit)).map(j => ({ id: j.id, unit: j.unit, type: j.type, date: j.date, time: j.time, status: j.status, source: '', booking: '' }));
    out.issues = db.issues.filter(r => mine.has(r.unit)); out.laundry = db.laundry.filter(r => mine.has(r.unit)).map(r => ({ ...r, team: '' }));
    out.utilities = db.utilities.filter(r => mine.has(r.unit));
    out.items = db.items.map(i => ({ ...i, cost: 0 })); out.laundryPrices = db.laundryPrices.map(i => ({ ...i, cost: 0 }));
    out.statements = db.statements.filter(s => s.owner === u.link);
    out.assets = db.assets.map(a => ({ ...a, cost: 0 })); out.unitAssets = db.unitAssets.filter(x => mine.has(x.unit)); out.assetMoves = db.assetMoves.filter(x => mine.has(x.unit)).map(x => ({ ...x, user: '' }));
    out.claims = db.claims.filter(c => mine.has(c.unit)).map(c => ({ ...c, guest: '', phone: '', checker: '' }));
    out.ledger = db.ledger.filter(l => [...mine].some(id => String(l.ref || '').startsWith('owner:' + id + ':'))).map(l => ({ id: l.id, date: l.date, type: l.type, amount: l.amount, ref: l.ref, cat: l.cat, party: '', note: l.note }));
  } else if (u.role === 'tv') { // thành viên góp vốn: chỉ dữ liệu của mình + số liệu tổng hợp đã công bố
    const me = u.link;
    out.members = db.members.filter(m => m.id === me);
    out.capitalAgreements = db.capitalAgreements.filter(a => a.member === me).map(a => ({ ...a, docs: '' }));
    out.capitalTx = db.capitalTx.filter(x => x.member === me).map(x => ({ ...x, account: '', doc: '' }));
    out.ownershipEvents = db.ownershipEvents.filter(e => e.status === 'Đã xác lập').map(e => ({ id: e.id, type: e.from === me || e.to === me ? e.type : 'Thay đổi cơ cấu', effDate: e.effDate, status: e.status, from: e.from === me ? me : '', to: e.to === me ? me : '', shares: { [me]: (e.shares || {})[me] || 0 } }));
    out.profitRights = db.profitRights.filter(r => r.status === 'Hiệu lực' && (r.giver === me || r.receiver === me)).map(r => ({ ...r, docs: '', history: [] }));
    out.dividends = db.dividends.filter(d => d.rows && d.rows[me]).map(d => ({ id: d.id, period: d.period, status: d.status, closeDate: d.closeDate, payDate: d.payDate, rows: { [me]: d.rows[me] }, outside: (d.outside || []).filter(o => o.to === me || o.from === me), amount: 0 }));
    out.ledger = db.ledger.filter(l => String(l.ref || '').startsWith('div:') && String(l.ref).endsWith(':' + me)).map(l => ({ id: l.id, date: l.date, type: l.type, amount: l.amount, ref: l.ref, cat: l.cat, party: '', note: '' }));
    out.memberReports = db.memberReports.slice(-6);
  } else if (u.role === 'ctv') {
    out.units = db.units.map(x => ({ id: x.id, building: x.building, type: x.type, cat: x.cat, guests: x.guests, mode: x.mode, status: x.status, locks: (x.locks || []).map(l => ({ id: l.id, from: l.from, to: l.to, status: l.status, reason: l.reason })) }));
    out.ticketProducts = db.ticketProducts; out.ticketLots = db.ticketLots.map(l => ({ ...l, cost: 0 }));
    out.customers = db.customers.filter(c => c.id === u.link);
    if ((out.customers[0] || {}).priceGroup === 'dt') out.priceLists = (db.priceLists || []).filter(l => l.status === 'Áp dụng' && ['le', 'dt', 'ny'].includes(l.group)); // CTV / đại lý được cấu hình dùng Giá Đối tác
    out.bookings = db.bookings.filter(b => N.isActive(b) || b.customer === u.link).map(b => b.customer === u.link ? b : maskB(b, () => true));
  }
  return out;
}

// ---------- Kiểm tra trùng lịch phía máy chủ ----------
function overlapIn(bookings, b) {
  if (!N.occupies(b)) return null; // giữ chỗ hết hạn không chiếm quỹ
  for (const i of b.items) if (i.kind === 'room') {
    const o = bookings.find(x => x.id !== b.id && N.occupies(x) && x.items.some(j => j.kind === 'room' && j.unit === i.unit && j.from < i.to && i.from < j.to));
    if (o) return { unit: i.unit, other: o.id };
  }
  return null;
}
const nextNum = (ids, pre, w) => pre + String(ids.reduce((m, id) => { const k = id.startsWith(pre) ? parseInt(id.slice(pre.length)) : NaN; return isNaN(k) ? m : Math.max(m, k); }, 0) + 1).padStart(w, '0');
function deepReplace(o, a, b) { if (Array.isArray(o)) return o.map(x => deepReplace(x, a, b)); if (o && typeof o === 'object') { const r = {}; for (const k in o) r[k] = deepReplace(o[k], a, b); return r; } return o === a ? b : o; }

// ---------- Ghi thay đổi ----------
const stable = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(y => [y, x[y]])) : x);
class HttpErr extends Error { constructor(code, msg, extra) { super(msg); this.code = code; this.extra = extra; } }
async function applyPatch(u, p) {
  const c = await pool.connect();
  try {
    await c.query('begin'); await c.query('select pg_advisory_xact_lock(4242)');
    const { db } = await loadAll(c);
    const { rows: seqRows } = await c.query('select coll,id,seq,deleted from docs');
    const cur = {}; for (const r of seqRows) (cur[r.coll] = cur[r.coll] || {})[r.id] = r;
    const colls = p.colls || {}, remap = {};
    const internal = INTERNAL.includes(u.role);
    // Không tự duyệt yêu cầu của mình; giám đốc được ngoại lệ khi nhập lý do (ghi nhật ký)
    const apvSelf = (u2, requester, reason) => { if (!requester || String(requester).trim() !== String(u2.name).trim()) return; if (u2.role !== 'gd') throw new HttpErr(403, 'Không được tự phê duyệt yêu cầu do chính mình lập.'); if (!String(reason || '').trim()) throw new HttpErr(400, 'Giám đốc tự phê duyệt: nhập lý do ngoại lệ.'); };
    // Có cấp 2: chỉ thực hiện duyệt nghiệp vụ khi đang ở cấp cuối
    const apvGate = skey => { const r = (db.approvals || []).find(x => x.skey === skey && ['Chờ duyệt', 'Yêu cầu bổ sung'].includes(x.status)); if (r && r.levels === 2 && r.lv === 1) throw new HttpErr(409, 'Yêu cầu có 2 cấp duyệt: cần duyệt cấp 1 trước.'); if (r && r.status === 'Yêu cầu bổ sung') throw new HttpErr(409, 'Yêu cầu đang chờ người đề nghị bổ sung.'); };
    if (!internal && u.role !== 'ctv') throw new HttpErr(403, 'Tài khoản này chỉ được xem, không được sửa dữ liệu.');
    if (!internal) {
      for (const k of Object.keys(colls)) if (!['bookings', 'jobs'].includes(k) || (colls[k].del || []).length) throw new HttpErr(403, 'CTV chỉ được gửi yêu cầu giữ phòng.');
      if (p.config && Object.keys(p.config).length) throw new HttpErr(403, 'Không có quyền sửa cấu hình.');
    }
    if (!PAY_ROLES.includes(u.role)) {
      for (const k of ['payrolls', 'insuranceRates', 'staff', 'commissions', 'commissionPolicies']) if (colls[k]) throw new HttpErr(403, 'Chỉ giám đốc và kế toán được sửa nhân sự, bảng lương, bảo hiểm, hoa hồng.');
      if (p.config && p.config.payrollSettings) throw new HttpErr(403, 'Không có quyền sửa cài đặt lương.');
      for (const up of colls.ledger?.upsert || []) if (PAY_LEDGER.includes(up?.item?.cat)) throw new HttpErr(403, 'Không có quyền ghi chi lương, bảo hiểm.');
      for (const up of colls.ledger?.upsert || []) if (CAP_LEDGER.includes(up?.item?.cat) || up?.item?.cat === 'Chuyển tiền nội bộ') throw new HttpErr(403, 'Chỉ giám đốc, kế toán ghi vốn góp, chia lợi nhuận, chuyển nội bộ.');
    }
    // Tài sản, giá đền bù, phụ thu, chính sách hủy, mức cọc: chỉ giám đốc thiết lập
    if (u.role !== 'gd' && (colls.assets || colls.surchargeItems || colls.cancelPolicies || (p.config && p.config.depositSettings))) throw new HttpErr(403, 'Chỉ giám đốc được thiết lập giá đền bù, phụ thu, chính sách hủy và mức cọc.');
    if (u.role === 'sale' && (colls.unitAssets || colls.assetMoves || colls.claims || (p.config && p.config.assetTemplates))) throw new HttpErr(403, 'Sale không sửa tài sản, phiếu bồi thường.');
    for (const k of ['assetMoves', 'claims', 'unitAssets']) if ((colls[k]?.del || []).length && !(k === 'unitAssets' && u.role === 'gd')) throw new HttpErr(403, 'Không xoá chứng từ tài sản, phiếu bồi thường.');
    for (const up of colls.assetMoves?.upsert || []) if (db.assetMoves.find(x => x.id === up.item.id)) throw new HttpErr(409, 'Chứng từ tài sản đã lưu không sửa được; lập chứng từ điều chỉnh mới.');
    for (const up of colls.unitAssets?.upsert || []) { const old = db.unitAssets.find(x => x.id === up.item.id); if (old && u.role !== 'gd' && ['initialQty', 'lostPrice', 'damagePrice', 'unit', 'asset'].some(k => stable(old[k] ?? null) !== stable(up.item[k] ?? null))) throw new HttpErr(403, 'Số lượng bàn giao, giá đền bù riêng chỉ giám đốc sửa; số lượng thay đổi phải lập chứng từ.'); if (!old && up.item.lostPrice != null && up.item.lostPrice !== '' && u.role !== 'gd') throw new HttpErr(403, 'Giá đền bù riêng của căn chỉ giám đốc đặt.'); }
    for (const up of colls.claims?.upsert || []) {
      const c = up.item, old = db.claims.find(x => x.id === c.id), changed = (c.lines || []).some(l => +l.price !== +l.std) || (c.lines || []).some(l => l.pre);
      const cList = (c.lines || []).reduce((t, l) => t + (+l.std || 0) * (+l.qty || 0), 0), cAct = (c.lines || []).reduce((t, l) => t + (+l.amount || 0), 0), cIn = !(c.lines || []).some(l => l.pre) && N.psWithin((db.approvalSettings || {}).psLimit, u.role, cList, cAct);
      if (!old) { if (c.status === 'Miễn' && u.role !== 'gd' || c.status === 'Đã duyệt' && changed && u.role !== 'gd' && !cIn || !['Đã duyệt', 'Chờ duyệt', 'Tranh chấp', 'Miễn'].includes(c.status)) throw new HttpErr(403, 'Đổi mức đền bù so với bảng giá hoặc tính tài sản hỏng sẵn cần quản lý phê duyệt.'); continue; }
      if (old.status !== c.status && u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc duyệt, miễn giảm hoặc xử lý tranh chấp phiếu bồi thường.');
      if (old.status === 'Đã duyệt' && u.role !== 'gd' && stable({ l: old.lines, s: old.surcharges }) !== stable({ l: c.lines, s: c.surcharges })) throw new HttpErr(409, 'Phiếu đã duyệt không sửa được.');
      if (old.status === 'Chờ duyệt' && u.role !== 'gd' && (c.lines || []).some((l, k) => +l.price !== +((old.lines || [])[k] || {}).price)) throw new HttpErr(403, 'Không tự sửa mức đền bù.');
    }
    // Tiền khách: chứng từ thu, hoàn, khấu trừ cọc, hủy chỉ được thêm mới; hoàn tiền, khấu trừ cọc chỉ giám đốc, kế toán
    for (const up of colls.bookings?.upsert || []) {
      const nw = up && up.item; if (!nw) continue; const old = db.bookings.find(x => x.id === nw.id) || {};
      for (const k of ['payments', 'assetDeductions', 'cancels']) { const a = old[k] || [], bb = nw[k] || []; if (bb.length < a.length || a.some((x, i) => stable(x) !== stable(bb[i]))) throw new HttpErr(409, 'Chứng từ tiền đã ghi của ' + nw.id + ' không sửa, không xoá được; điều chỉnh bằng chứng từ mới.');
        const add = bb.slice(a.length);
        if (k === 'payments' && add.some(x => x.amount < 0 && !x.transfer) && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán được hoàn tiền.');
        if (k === 'assetDeductions' && add.length && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán được khấu trừ tiền cọc.');
        if (k === 'cancels' && add.some(x => x.override) && u.role !== 'gd') throw new HttpErr(403, 'Xử lý hủy theo thỏa thuận riêng cần giám đốc.');
        if (k === 'payments' && add.some(x => x.transfer) && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán được chuyển cọc.');
      }
      // Phụ thu: chỉ giám đốc được miễn giảm / điều chỉnh khoản đã ghi (lưu trước – sau, lý do ở phía ứng dụng)
      if (u.role !== 'gd') { const oS = new Map((old.surcharges || []).map(x => [x.id, x])); for (const l of nw.surcharges || []) { const o = oS.get(l.id), waived = (+l.discount || 0) > 0 || l.waiver; if (!o ? waived : ((+l.discount || 0) !== (+o.discount || 0) || (+l.price || 0) !== (+o.price || 0) && (l.status || 'Hiệu lực') === 'Hiệu lực' && o.status === 'Hiệu lực')) throw new HttpErr(403, 'Chỉ giám đốc được miễn giảm / điều chỉnh phụ thu ' + (l.name || '') + '.'); } }
      // Block tạm giữ căn: gia hạn theo quyền (kinh doanh 1 lần, tối đa số giờ giữ chỗ cấu hình; còn lại giám đốc)
      const extN = L => (L || []).filter(x => x && x.what === 'Gia hạn').length;
      if (old.id && extN(nw.holdLog) > extN(old.holdLog) && u.role !== 'gd') {
        const maxMs = (+((db.salesSettings || {}).holdHours) || 24) * 3600e3 + 120e3, ext = extN(nw.holdLog);
        if (u.role !== 'sale' || ext > 1 || Date.parse(nw.holdUntil) - Math.max(Date.now(), Date.parse(old.holdUntil) || 0) > maxMs) throw new HttpErr(403, 'Vượt quyền gia hạn Block ' + nw.id + '; cần giám đốc.');
      }
      if (!old.id && nw.status === 'Giữ chỗ' && nw.holdUntil && u.role !== 'gd' && Date.parse(nw.holdUntil) - Date.now() > (+((db.salesSettings || {}).holdHours) || 24) * 3600e3 + 120e3 && nw.holdBy) throw new HttpErr(403, 'Hạn Block vượt thời gian giữ chỗ cho phép; cần giám đốc.');
    }
    // Kho: sale không sửa kho; phiếu nhập đã duyệt, phiếu xuất không sửa, không xoá; duyệt nhập kho, sửa giá trị CCDC chỉ giám đốc, kế toán
    if (u.role === 'sale' && (colls.items || colls.stockIn || colls.issues || colls.tools || colls.stocktakes || colls.docDrafts || (p.config && (p.config.kits || p.config.kitBasis)))) throw new HttpErr(403, 'Sale không sửa kho vật tư.');
    for (const k of ['stockIn', 'issues', 'tools', 'stocktakes', 'docDrafts']) if ((colls[k]?.del || []).length) throw new HttpErr(403, 'Không xoá chứng từ kho; lập chứng từ điều chỉnh.');
    for (const up of colls.issues?.upsert || []) if (db.issues.find(x => x.id === up.item.id)) throw new HttpErr(409, 'Phiếu xuất kho đã lưu không sửa được.');
    for (const up of colls.stockIn?.upsert || []) { const r = up.item, old = db.stockIn.find(x => x.id === r.id);
      if (!old) { if (r.status !== 'Chờ duyệt' && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Phiếu nhập kho cần giám đốc hoặc kế toán duyệt.'); continue; }
      if (old.status !== 'Chờ duyệt' || stable({ ...old, status: 0, approvedBy: 0, approvedAt: 0 }) !== stable({ ...r, status: 0, approvedBy: 0, approvedAt: 0 })) throw new HttpErr(409, 'Phiếu nhập ' + r.id + ' đã duyệt, không sửa được.');
      if (!PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán duyệt phiếu nhập.'); }
    for (const up of colls.tools?.upsert || []) { const t = up.item, old = db.tools.find(x => x.id === t.id); if (PAY_ROLES.includes(u.role)) continue;
      if (!old) { if (t.status !== 'Chờ duyệt') throw new HttpErr(403, 'CCDC, tài sản mới cần giám đốc hoặc kế toán duyệt.'); continue; }
      // vận hành chỉ được gửi đề nghị (thêm chứng từ chờ duyệt); không sửa giá trị, lịch phân bổ, tình trạng
      const om = old.moves || [], nm = t.moves || [];
      if (stable({ ...old, moves: 0, history: 0 }) !== stable({ ...t, moves: 0, history: 0 }) || nm.length < om.length || stable(nm.slice(0, om.length)) !== stable(om) || nm.slice(om.length).some(e => !e.pending)) throw new HttpErr(403, 'Giá trị, phân bổ, tình trạng CCDC chỉ giám đốc, kế toán sửa; vận hành gửi đề nghị chờ duyệt.'); }
    for (const up of colls.stocktakes?.upsert || []) { const k = up.item, old = (db.stocktakes || []).find(x => x.id === k.id);
      if (!old) { if (k.status !== 'Chờ duyệt' && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Phiếu kiểm kê cần duyệt.'); if (k.status === 'Đã duyệt') throw new HttpErr(409, 'Lập phiếu rồi mới duyệt.'); continue; }
      if (old.status !== 'Chờ duyệt') throw new HttpErr(409, 'Phiếu kiểm kê ' + k.id + ' đã xử lý, không sửa được.');
      if (!PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán duyệt kiểm kê.'); }
    if (p.config && p.config.checkAcks && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán xác nhận xử lý sai lệch.');
    if (p.config && p.config.migration && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán chuyển đổi booking cũ.');
    // Danh mục dịch vụ, combo, chính sách thanh toán, lịch giá: giám đốc
    // Kế toán chỉ được đổi phân loại hạch toán (econ*) của dịch vụ; các trường khác do giám đốc
    const ktEconOnly = u.role === 'kt' && colls.services && !colls.combos && !(p.config && p.config.salesSettings) && !(colls.services.del || []).length && (colls.services.upsert || []).every(up => { const old = (db.services || []).find(x => x.id === up.item.id); if (!old) return false; const strip = o2 => { const c2 = { ...o2 }; for (const k of ['econ', 'econNote', 'econBy']) delete c2[k]; return stable(c2); }; return strip(old) === strip(up.item) && ['resale', 'pass', 'fee', 'review'].includes(up.item.econ); });
    if (u.role !== 'gd' && !ktEconOnly && (colls.services || colls.combos || (p.config && p.config.salesSettings))) throw new HttpErr(403, 'Chỉ giám đốc sửa danh mục dịch vụ, combo, chính sách bán (kế toán được xác nhận phân loại hạch toán).');
    if (u.role !== 'gd' && colls.ticketProducts) throw new HttpErr(403, 'Chỉ giám đốc sửa sản phẩm du thuyền và cấu hình vé đi kèm.');
    // Bảng giá phiên bản: chỉ giám đốc tạo, sửa, kích hoạt; bảng giá cơ bản cũ giữ quyền như giao diện hiện tại (giám đốc, kinh doanh)
    if (u.role !== 'gd' && colls.priceLists) throw new HttpErr(403, 'Chỉ giám đốc thiết lập bảng giá.');
    if (!['gd', 'sale'].includes(u.role) && colls.priceGroups) throw new HttpErr(403, 'Không có quyền sửa bảng giá cơ bản.');
    for (const up of colls.priceLists?.upsert || []) { const l = up.item; if (l.status === 'Áp dụng') { const E = N.plCheck(db, l); if (E.length) throw new HttpErr(400, 'Chưa kích hoạt được bảng giá ' + (l.name || l.id) + ': ' + E.join(' ')); } }
    // Bảng giá: lưu trữ chỉ khi đã ngừng; giữ dấu “đã từng áp dụng”; xóa hẳn chỉ bảng nháp chưa từng áp dụng và chưa có Booking tham chiếu
    { const plRef = id => db.bookings.filter(b => (b.items || []).some(i => i && i.priceSrc && i.priceSrc.id === id)).map(b => b.id);
      const everApplied = l => !!(l && (l.status === 'Áp dụng' || l.appliedAt || (l.history || []).some(h => /→ Áp dụng|Áp dụng\)/.test(String(h.action || '')))));
      for (const up of colls.priceLists?.upsert || []) { const l = up.item, old = (db.priceLists || []).find(x => x.id === l.id);
        if (l.archived && l.status !== 'Ngừng') throw new HttpErr(400, 'Bảng giá ' + l.id + ' phải ở trạng thái Ngừng áp dụng trước khi lưu trữ.');
        if (old && up.v != null && old.appliedAt && !l.appliedAt) l.appliedAt = old.appliedAt; // chỉ khi sửa chính bản ghi đó; bản ghi mới trùng mã sẽ được cấp mã khác, không thừa hưởng dấu “đã áp dụng”
        if (l.status === 'Áp dụng' && !l.appliedAt) l.appliedAt = new Date().toISOString(); }
      const delIds = (colls.priceLists?.del || []).map(d => d && typeof d === 'object' ? String(d.id) : String(d));
      for (const id of delIds) { const old = (db.priceLists || []).find(x => x.id === id); if (!old) continue;
        if (old.status !== 'Nháp' || everApplied(old)) throw new HttpErr(409, 'Không xóa được bảng giá ' + id + ': bảng đã từng áp dụng — chỉ được ngừng và lưu trữ.');
        const rf = plRef(id); if (rf.length) throw new HttpErr(409, 'Không xóa được bảng giá ' + id + ': đang được ' + rf.length + ' Booking tham chiếu (' + rf.slice(0, 5).join(', ') + ') — chỉ được lưu trữ.');
        const kids = (db.priceLists || []).filter(x => x.derivedFrom === id && !delIds.includes(x.id)); if (kids.length) throw new HttpErr(409, 'Không xóa được bảng giá ' + id + ': còn bảng nhóm giá đi kèm ' + kids.map(x => x.id).join(', ') + '.'); } }
    if ((colls.services?.del || []).length || (colls.combos?.del || []).length) throw new HttpErr(403, 'Không xoá dịch vụ, combo; chuyển sang ngừng bán.');
    if (colls.approvals) throw new HttpErr(403, 'Hồ sơ phê duyệt do hệ thống quản lý; dùng nút xử lý trên màn hình Phê duyệt.');
    if (colls.alertStates) throw new HttpErr(403, 'Cảnh báo do hệ thống quản lý; dùng nút xử lý trên màn hình Cảnh báo.');
    // Bộ dữ liệu đợt 2–5: quyền ghi theo vai trò; không xoá hồ sơ (chuyển trạng thái)
    if (p.config && p.config.taxSettings && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán sửa thiết lập thuế.');
    for (const up of colls.mktIdeas?.upsert || []) { const old = (db.mktIdeas || []).find(x => x.id === up.item.id), APV = ['Đã duyệt', 'Không duyệt']; if (u.role !== 'gd' && APV.includes(up.item.status) && (!old || old.status !== up.item.status)) throw new HttpErr(403, 'Chỉ giám đốc duyệt kế hoạch, ý tưởng Marketing.'); }
    for (const up of colls.roleChanges?.upsert || []) { const old = (db.roleChanges || []).find(x => x.id === up.item.id), APV = ['Đã duyệt', 'Đang thử nghiệm', 'Đạt – bổ nhiệm', 'Không đạt', 'Từ chối']; if (u.role !== 'gd' && APV.includes(up.item.status) && (!old || old.status !== up.item.status)) throw new HttpErr(403, 'Chỉ giám đốc duyệt thay đổi chức danh, bổ nhiệm.'); }
    for (const up of colls.bankLines?.upsert || []) { const old = (db.bankLines || []).find(x => x.id === up.item.id); if (old && ['account', 'date', 'amount', 'desc'].some(k => stable(old[k] ?? null) !== stable(up.item[k] ?? null))) throw new HttpErr(409, 'Dòng sao kê đã nhập không sửa số liệu; chỉ đối chiếu, giải trình.'); }
    for (const [k, r] of Object.entries(NEW_WRITE)) if (colls[k]) {
      if ((colls[k].del || []).length) throw new HttpErr(403, 'Không xoá hồ sơ; chuyển trạng thái để giữ lịch sử.');
      if (!r.split(' ').includes(u.role)) { const onlyAck = k === 'trainings' && (colls[k].upsert || []).every(up => { const old = (db.trainings || []).find(x => x.id === up.item.id); return old && stable({ ...old, acks: 0 }) === stable({ ...up.item, acks: 0 }); }); if (!onlyAck) throw new HttpErr(403, 'Vai trò này không được sửa mục ' + k + '.'); }
    }
    if (u.sub && SUBR[u.sub] && SUBR[u.sub].write) for (const k of Object.keys(colls)) if (!SUBR[u.sub].write.includes(k) && !(k === 'trainings')) throw new HttpErr(403, SUBR[u.sub].label + ' chỉ cập nhật ' + SUBR[u.sub].wl + '.');
    if (p.config && (p.config.approvalSettings || p.config.opsSettings) && u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc sửa cấu hình quy trình, phê duyệt.');
    if (p.config && p.config.docTemplates && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán sửa mẫu chứng từ.');
    { const lim = +((db.approvalSettings || {}).expenseLimit) || 0;
      for (const up of colls.ledger?.upsert || []) { const l = up.item, old = db.ledger.find(x => x.id === l.id);
        if (!old && lim > 0 && u.role !== 'gd' && l.type === 'chi' && +l.amount > lim && l.cat !== 'Chuyển tiền nội bộ' && !l.mktRef && l.cat !== 'Thanh toán nhà cung cấp' && l.status !== 'Chờ duyệt') throw new HttpErr(403, 'Phiếu chi vượt hạn mức phải chờ giám đốc duyệt.');
        if (old && old.status === 'Chờ duyệt' && l.status !== 'Chờ duyệt' && u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc duyệt phiếu chi vượt hạn mức.');
        if (!old && l.status === 'Chờ thanh toán') throw new HttpErr(400, 'Phiếu chi phải qua phê duyệt trước khi chờ thanh toán.');
        if (old && old.status === 'Chờ duyệt' && ['Chờ thanh toán', '', undefined, null].includes(l.status)) { apvSelf(u, old.by || old.enteredBy, l.selfReason); apvGate('ledger:' + l.id); if (!l.status) throw new HttpErr(400, 'Phê duyệt không đồng nghĩa đã chi: chuyển sang Chờ thanh toán, kế toán xác nhận khi chi thật.'); }
        if (old && old.status === 'Chờ thanh toán') { const key = ['amount', 'party', 'cat', 'ref', 'type'].some(k => stable(old[k] ?? null) !== stable(l[k] ?? null)); if (key && l.status !== 'Chờ duyệt') throw new HttpErr(409, 'Nội dung, số tiền thay đổi sau khi duyệt: phải trình duyệt lại.'); if (!l.status && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ kế toán, giám đốc xác nhận đã thanh toán.'); if (!l.status && !l.paidAt) throw new HttpErr(400, 'Nhập ngày, tài khoản thực chi khi xác nhận thanh toán.'); } } }
    { const pl = +((db.approvalSettings || {}).purchaseLimit ?? 5000000);
      for (const up of colls.purchaseReqs?.upsert || []) { const r = up.item, old = (db.purchaseReqs || []).find(x => x.id === r.id);
        if (!old) { if (r.status !== 'Chờ duyệt') throw new HttpErr(400, 'Đề nghị mua hàng mới phải ở trạng thái chờ duyệt.'); continue; }
        if (old.status !== r.status) { if (!PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán duyệt đề nghị mua hàng.'); if (old.status === 'Chờ duyệt' && r.status === 'Đã duyệt') { apvSelf(u, old.createdBy, r.selfReason); apvGate('buy:' + r.id); } if (old.status === 'Chờ duyệt' && r.status === 'Từ chối' && !r.rejectReason) throw new HttpErr(400, 'Nhập lý do từ chối.'); if (old.status === 'Chờ duyệt' && r.status === 'Đã duyệt' && +r.total > pl && u.role !== 'gd') throw new HttpErr(403, 'Đề nghị vượt hạn mức: giám đốc duyệt.'); }
        else if (old.status !== 'Chờ duyệt' && stable({ ...old, hist: 0 }) !== stable({ ...r, hist: 0 })) throw new HttpErr(409, 'Đề nghị đã xử lý không sửa được.'); } }
    // Duyệt giá, công nợ trên dòng booking: đúng người duyệt, không tự duyệt, đủ cấp
    for (const up of colls.bookings?.upsert || []) { const nb = up.item, ob = db.bookings.find(x => x.id === nb.id); if (!ob) continue;
      (nb.items || []).forEach((i, k) => { const key = N.lineKey(i, k), oi = ob.items.find((x, kk) => N.lineKey(x, kk) === key); if (!oi) return;
        if (oi.priceApproval === 'Chờ duyệt' && ['Đã duyệt', 'Từ chối'].includes(i.priceApproval)) { if (u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc duyệt giá bán dưới giá sale.'); if (i.priceApproval === 'Từ chối' && !i.priceRejectReason) throw new HttpErr(400, 'Nhập lý do từ chối.'); if (i.priceApproval === 'Đã duyệt') { apvSelf(u, ob.createdBy, i.selfReason); apvGate('price:' + ob.id + ':' + key); } }
        const op = oi.pay || {}, np = i.pay || {}; if (op.mode === 'Công nợ được duyệt' && !op.approvedBy && !op.rejectedBy && (np.approvedBy || np.rejectedBy)) { if (!PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán duyệt bán công nợ.'); if (np.rejectedBy && !np.rejectReason) throw new HttpErr(400, 'Nhập lý do từ chối.'); if (np.approvedBy) { apvSelf(u, ob.createdBy, i.selfReason); apvGate('debt:' + ob.id + ':' + key); } } }); }
    // Khóa kỳ: không thêm chứng từ có ngày nghiệp vụ thuộc kỳ đã khóa; chỉ giám đốc khóa / mở kỳ
    const LK = (db.history || {}).lockedUntil, inLock = d => LK && d && String(d).slice(0, 7) <= LK;
    if (p.config && p.config.history && u.role !== 'gd' && stable((p.config.history || {}).lockedUntil ?? '') !== stable((db.history || {}).lockedUntil ?? '')) throw new HttpErr(403, 'Chỉ giám đốc khóa / mở kỳ.');
    if (LK) {
      for (const k of ['ledger', 'capitalTx', 'interestTx', 'stockIn', 'issues']) for (const up of colls[k]?.upsert || []) { const it = up.item, old = (db[k] || []).find(x => x.id === it.id); if (!old && (inLock(it.date) || inLock(it.period ? it.period + '-01' : ''))) throw new HttpErr(403, 'Kỳ ' + String(it.date).slice(0, 7) + ' đã khóa.'); }
      for (const up of colls.bookings?.upsert || []) { const nw = up.item, old = db.bookings.find(x => x.id === nw.id) || {}; if ((nw.payments || []).slice((old.payments || []).length).some(x => inLock(x.date))) throw new HttpErr(403, 'Có chứng từ thu thuộc kỳ đã khóa.'); }
    }
    for (const up of colls.importBatches?.upsert || []) { const old = (db.importBatches || []).find(x => x.id === up.item.id); if (old && old.status !== 'Nháp') throw new HttpErr(409, 'Lô nhập đã xử lý không sửa được.'); }
    // Vốn góp, sở hữu, quyền lợi, tiền gửi, chia lợi nhuận: chỉ giám đốc, kế toán; xác lập sở hữu, duyệt quyền lợi, chính sách, duyệt chia: giám đốc
    if (!PAY_ROLES.includes(u.role) && (CAP_COLLS.some(k => colls[k]) || (p.config && (p.config.accounts || p.config.history || p.config.distPolicy)))) throw new HttpErr(403, 'Chỉ giám đốc, kế toán.');
    if (CAP_COLLS.some(k => (colls[k]?.del || []).length)) throw new HttpErr(403, 'Không xoá hồ sơ vốn, quyền lợi, tiền gửi; lập chứng từ điều chỉnh.');
    if (p.config && p.config.distPolicy && u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc thiết lập chính sách chia lợi nhuận.');
    for (const k of ['capitalTx', 'interestTx', 'memberReports']) for (const up of colls[k]?.upsert || []) if ((db[k] || []).find(x => x.id === up.item.id)) throw new HttpErr(409, 'Chứng từ đã ghi không sửa được; lập chứng từ điều chỉnh.');
    for (const up of colls.ownershipEvents?.upsert || []) { const e = up.item, old = (db.ownershipEvents || []).find(x => x.id === e.id);
      if (old && old.status === 'Đã xác lập') throw new HttpErr(409, 'Biến động phần vốn đã xác lập không sửa; lập biến động điều chỉnh.');
      if (e.status === 'Đã xác lập' && u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc xác lập thay đổi sở hữu.');
      const tot = Object.values(e.shares || {}).reduce((t, x) => t + (+x || 0), 0); if (Math.abs(tot - 100) > 0.001) throw new HttpErr(400, 'Tổng tỷ lệ sở hữu phải bằng 100%.'); }
    for (const up of colls.profitRights?.upsert || []) { const r = up.item, old = (db.profitRights || []).find(x => x.id === r.id);
      if (!old) { if (r.status !== 'Chờ duyệt' && u.role !== 'gd') throw new HttpErr(403, 'Thỏa thuận quyền lợi cần giám đốc duyệt.'); continue; }
      if (old.status === 'Chấm dứt') throw new HttpErr(409, 'Thỏa thuận đã chấm dứt.');
      if (u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc duyệt, chấm dứt thỏa thuận quyền lợi.');
      if (old.status === 'Hiệu lực' && (r.status !== 'Chấm dứt' || stable({ ...old, status: 0, endDate: 0, history: 0 }) !== stable({ ...r, status: 0, endDate: 0, history: 0 }))) throw new HttpErr(409, 'Thỏa thuận đang hiệu lực chỉ được chấm dứt theo hồ sơ.'); }
    // Báo cáo rủi ro: ngưỡng, chia lợi nhuận chỉ giám đốc; tiền gửi, phiếu cảnh báo giám đốc, kế toán
    if (u.role !== 'gd' && p.config && p.config.riskSettings) throw new HttpErr(403, 'Chỉ giám đốc sửa ngưỡng cảnh báo.');
    const APPR = ['Đã duyệt', 'Trả một phần', 'Trả đủ'];
    for (const up of colls.dividends?.upsert || []) { const d = up.item, old = (db.dividends || []).find(x => x.id === d.id);
      if (!old) { if (APPR.includes(d.status) && u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc duyệt chia lợi nhuận.'); continue; }
      if (APPR.includes(old.status)) { // đã duyệt: chỉ cập nhật trạng thái trả, ghi nhận thanh toán ngoài công ty
        if (!APPR.includes(d.status) || stable({ ...old, status: 0, outside: 0, history: 0 }) !== stable({ ...d, status: 0, outside: 0, history: 0 }) || (d.outside || []).length < (old.outside || []).length) throw new HttpErr(409, 'Kỳ chia đã duyệt không sửa; xử lý sai sót bằng chứng từ điều chỉnh.'); continue; }
      if (APPR.includes(d.status) && u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc duyệt chia lợi nhuận.'); }
    if (!PAY_ROLES.includes(u.role) && (colls.riskAlerts || colls.dividends || (p.config && p.config.cashSettings))) throw new HttpErr(403, 'Không có quyền.');
    if ((colls.dividends?.del || []).length || (colls.riskAlerts?.del || []).length) throw new HttpErr(403, 'Không xoá lịch sử cảnh báo, chia lợi nhuận.');
    // Hoa hồng: chính sách, điều kiện chỉ giám đốc sửa
    if (u.role !== 'gd' && (colls.commissionPolicies || (p.config && p.config.commissionSettings))) throw new HttpErr(403, 'Chỉ giám đốc được sửa chính sách hoa hồng.');
    // Hồ sơ hưởng hoa hồng của nhân viên: chỉ giám đốc; giám đốc không được bật hưởng hoa hồng
    for (const up of colls.staff?.upsert || []) { const nw = up.item, old = db.staff.find(x => x.id === nw.id) || {}; if (stable(nw.comm ?? null) !== stable(old.comm ?? null) && u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc sửa hồ sơ hưởng hoa hồng.'); }
    // Hạn mức, công nợ đầu kỳ của đối tác: giám đốc, kế toán
    if (!PAY_ROLES.includes(u.role)) for (const up of colls.customers?.upsert || []) { const nw = up.item, old = db.customers.find(x => x.id === nw.id) || {}; for (const k of ['limit', 'opening', 'openingDue']) if (stable(nw[k] || 0) !== stable(old[k] || 0)) throw new HttpErr(403, 'Hạn mức, công nợ đầu kỳ do giám đốc / kế toán đặt.'); }
    // Booking: nhân viên không tự đổi người bán, nguồn khách, mức hoa hồng sau khi đã tạo
    const SALEF = ['seller', 'finder', 'saleAdmin', 'lead', 'commOverride', 'payer'];
    if (!PAY_ROLES.includes(u.role)) for (const up of colls.bookings?.upsert || []) {
      const nw = up && up.item; if (!nw) continue; const old = db.bookings.find(x => x.id === nw.id);
      if (!old) { if (nw.commOverride != null && nw.commOverride !== '') throw new HttpErr(403, 'Mức hoa hồng riêng cần giám đốc hoặc kế toán duyệt.'); if (u.role === 'ctv' && (nw.seller || nw.lead)) throw new HttpErr(403, 'Không hợp lệ.'); }
      else if (SALEF.some(k => stable(old[k] ?? null) !== stable(nw[k] ?? null))) throw new HttpErr(403, 'Đổi nhân viên bán, nguồn khách hoặc mức hoa hồng cần quản lý (giám đốc, kế toán) thực hiện.');
    }
    // Phụ thu: dòng đã ghi không xoá, không sửa; chỉ hủy (giám đốc, kế toán). Giá ngoài chính sách, khoản ngoài danh mục chỉ giám đốc cho hiệu lực.
    for (const up of colls.bookings?.upsert || []) {
      const nw = up && up.item; if (!nw) continue; const old = db.bookings.find(x => x.id === nw.id) || {}, ol = old.surcharges || [], nl = nw.surcharges || [];
      const cat = N.surchargesOf(db).map(N.surNorm), grpPrice = (s, g) => g === 'ctv' ? +s.prices.ctv || +s.price || 0 : g === 'dt' ? +s.prices.dl || +s.price || 0 : +s.prices.le || +s.price || 0;
      for (const o of ol) { const n = nl.find(x => x.id === o.id); if (!n) throw new HttpErr(409, 'Không xoá phụ thu đã ghi; dùng chức năng Hủy.'); if (stable(o) === stable(n)) continue;
        const s0 = o.status || 'Hiệu lực', s1 = n.status || 'Hiệu lực';
        if (s0 === 'Hủy') throw new HttpErr(409, 'Phụ thu đã hủy không sửa được.');
        if (s1 === 'Hủy') { if (!PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Hủy phụ thu cần giám đốc hoặc kế toán.'); continue; }
        if (s0 === 'Chờ duyệt' && s1 === 'Hiệu lực' && stable({ ...o, status: 0, history: 0, approvedBy: 0 }) === stable({ ...n, status: 0, history: 0, approvedBy: 0 })) { if (u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc duyệt phụ thu ngoài chính sách.'); continue; }
        throw new HttpErr(409, 'Phụ thu đã ghi không sửa; hủy và lập khoản mới.'); }
      for (const n of nl.filter(x => !ol.some(o => o.id === x.id))) {
        if (+n.amount !== N.surCalc(n)) throw new HttpErr(400, 'Thành tiền phụ thu không khớp cách tính.');
        if ((n.status || 'Hiệu lực') === 'Hủy') throw new HttpErr(409, 'Không lập khoản phụ thu ở trạng thái hủy.');
        const s = n.code ? cat.find(x => x.id === n.code) : null; if (n.code && !s) throw new HttpErr(400, 'Mã phụ thu không có trong danh mục.');
        const exp = N.surExpectedPrice(db, n, nw); // phụ thu tự tính / nhận sớm – trả muộn / theo %: máy chủ tính lại để đối chiếu
        const outPolicy = (n.auto || n.el) ? (exp == null || +n.price !== +exp) : exp != null ? +n.price !== +exp : (!s || +n.price !== grpPrice(s, nw.group));
        const lim = (db.approvalSettings || {}).psLimit, inLim = s && N.psWithin(lim, u.role, N.surCalc({ ...n, price: grpPrice(s, nw.group), discount: 0 }), +n.amount); // trong hạn mức miễn giảm do công ty cấu hình
        if ((n.status || 'Hiệu lực') === 'Hiệu lực' && outPolicy && u.role !== 'gd' && !inLim) throw new HttpErr(403, 'Phụ thu ngoài danh mục hoặc khác bảng giá cần giám đốc duyệt.'); }
    }
    // Sổ hoa hồng: bút toán không xoá, không sửa số tiền; chỉ chuyển Chờ duyệt → Đã duyệt / Từ chối; khoản tăng chỉ giám đốc duyệt
    if ((colls.commissions?.del || []).length) throw new HttpErr(403, 'Không xoá bút toán hoa hồng; điều chỉnh bằng bút toán mới.');
    const lockedM = m => (db.payrolls.find(x => x.m === m) || {}).status === 'Đã chốt';
    for (const up of colls.commissions?.upsert || []) {
      const nw = up && up.item; if (!nw || !nw.id) throw new HttpErr(400, 'Bút toán hoa hồng không hợp lệ.');
      const old = db.commissions.find(x => x.id === nw.id);
      if (!old) {
        if (!['Chờ duyệt', 'Đã duyệt'].includes(nw.status) || (nw.status === 'Đã duyệt' && nw.amount > 0 && u.role !== 'gd')) throw new HttpErr(403, 'Khoản hoa hồng tăng phải chờ giám đốc duyệt.');
        if (lockedM(nw.month)) throw new HttpErr(409, 'Kỳ lương ' + nw.month + ' đã chốt.');
        continue;
      }
      for (const k of ['key', 'booking', 'staff', 'amount', 'kind', 'unit', 'createdAt']) if (stable(old[k] ?? null) !== stable(nw[k] ?? null)) throw new HttpErr(409, 'Không sửa nội dung bút toán hoa hồng ' + old.id + '.');
      if (old.status !== nw.status) {
        if (old.status !== 'Chờ duyệt') throw new HttpErr(409, 'Bút toán ' + old.id + ' đã xử lý.');
        if (u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc được duyệt hoa hồng.');
      } else if (old.month !== nw.month || old.status !== 'Chờ duyệt' && stable(old) !== stable(nw)) throw new HttpErr(409, 'Bút toán ' + old.id + ' đã xử lý.');
      if (old.month !== nw.month && !lockedM(old.month)) throw new HttpErr(409, 'Chỉ chuyển kỳ khi kỳ lương cũ đã chốt.');
      if (nw.status === 'Đã duyệt' && lockedM(nw.month)) throw new HttpErr(409, 'Kỳ lương ' + nw.month + ' đã chốt.');
    }
    // Hai người cùng đối chiếu: không cho ghi nhận vượt mức hoa hồng đủ điều kiện tính trên máy chủ
    const newComm = (colls.commissions?.upsert || []).filter(up => !db.commissions.find(x => x.id === up.item.id));
    if (newComm.length) {
      const bk = db.bookings.slice(); for (const up of colls.bookings?.upsert || []) { const k = bk.findIndex(b => b.id === up.item.id); if (k >= 0) bk[k] = up.item; else bk.push(up.item); }
      const view = { ...db, bookings: bk }, exp = {}, rec = {}, blocked = new Set();
      for (const b of bk) for (const l of N.commCalc(view, b)) exp[l.key] = N.commEligible(view, b, l) ? l.amount : 0;
      for (const e of db.commissions) { if (e.status === 'Từ chối') { blocked.add(e.key); continue; } rec[e.key] = (rec[e.key] || 0) + e.amount; }
      for (const up of newComm) { const e = up.item, want = blocked.has(e.key) ? 0 : (exp[e.key] || 0), r1 = (rec[e.key] || 0) + e.amount;
        if (e.amount > 0 ? r1 > want : r1 < want) throw new HttpErr(409, 'Hoa hồng của ' + e.booking + ' vừa được ghi nhận ở máy khác. Đã tải lại dữ liệu mới.'); rec[e.key] = r1; }
    }
    // Bảng lương: chỉ giám đốc duyệt; chốt sau khi duyệt; kỳ đã chốt chỉ giám đốc mở lại, không sửa số liệu khi đang chốt
    for (const up of colls.payrolls?.upsert || []) {
      const nw = up && up.item; if (!nw || !nw.id) throw new HttpErr(400, 'Dữ liệu bảng lương không hợp lệ.'); const old = db.payrolls.find(x => x.id === nw.id);
      const st0 = old ? old.status : 'Nháp', st1 = nw.status;
      if (st0 === 'Đã chốt') {
        if (st1 === 'Đã chốt') throw new HttpErr(409, 'Bảng lương ' + nw.m + ' đã chốt, không sửa được. Giám đốc mở chốt trước.');
        if (u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc được mở chốt bảng lương.');
        if (stable(nw.lines || {}) !== stable(old.lines || {})) throw new HttpErr(409, 'Mở chốt trước rồi mới sửa số liệu.');
      }
      if (st1 === 'Đã duyệt' && st0 !== 'Đã duyệt' && st0 !== 'Đã chốt' && u.role !== 'gd') throw new HttpErr(403, 'Chỉ giám đốc được duyệt bảng lương.');
      if (st1 === 'Đã chốt' && st0 !== 'Đã chốt') { if (st0 !== 'Đã duyệt') throw new HttpErr(409, 'Bảng lương phải được duyệt trước khi chốt.'); if (!nw.snapshot) throw new HttpErr(400, 'Thiếu số liệu chốt.'); }
      if (st0 === 'Đã duyệt' && st1 === 'Đã duyệt' && stable(nw.lines || {}) !== stable(old.lines || {}) && u.role !== 'gd') throw new HttpErr(409, 'Bảng lương đã duyệt; chuyển về nháp để sửa.');
    }
    if ((colls.payrolls?.del || []).length || (colls.insuranceRates?.del || []).length && u.role !== 'gd') throw new HttpErr(403, 'Không xoá bảng lương; chỉ giám đốc xoá bảng tỷ lệ bảo hiểm.');
    // Xung đột và đổi mã khi hai người cùng tạo
    for (const [coll, ch] of Object.entries(colls)) {
      if (!COLLS.includes(coll)) throw new HttpErr(400, 'Danh mục không hợp lệ: ' + coll);
      for (const up of ch.upsert || []) {
        const id = String(up.item.id || ''), row = (cur[coll] || {})[id];
        if (!id) throw new HttpErr(400, 'Thiếu mã bản ghi trong ' + coll);
        if (up.v == null) {
          if (row && !row.deleted) {
            const m = id.match(/^(.*?)(\d+)$/); if (!m) throw new HttpErr(409, 'Mã ' + id + ' đã tồn tại.');
            const all = Object.keys(cur[coll] || {}).concat((ch.upsert || []).map(x => String(x.item.id)));
            const nid = nextNum(all, m[1], m[2].length); remap[id] = nid;
            (cur[coll] = cur[coll] || {})[nid] = { seq: -1 };
          }
        } else if (!row || +row.seq !== +up.v) throw new HttpErr(409, `Bản ghi ${id} vừa được người khác sửa.`, { conflict: coll + ':' + id });
        if (!internal && up.v != null) throw new HttpErr(403, 'CTV không được sửa booking đã có.');
      }
      for (const d of ch.del || []) { const row = (cur[coll] || {})[d.id]; if (row && +row.seq !== +d.v) throw new HttpErr(409, `Bản ghi ${d.id} vừa được người khác sửa.`); }
    }
    let P = { colls, config: p.config || {}, log: p.log || [] };
    for (const [a, b] of Object.entries(remap)) P = deepReplace(P, a, b);
    // CTV: chỉ booking của mình, trạng thái giữ chỗ, giá tính lại theo bảng giá CTV
    // V5-16.7: hủy có tổn thất do người không phải giám đốc lập phải chờ giám đốc duyệt; chỉ giám đốc đổi kết quả duyệt
    if (u.role !== 'gd') for (const up of P.colls.bookings?.upsert || []) { const old = db.bookings.find(x => x.id === up.item.id), oc = new Map(((old || {}).cancels || []).map(c => [c.id, c]));
      for (const c of up.item.cancels || []) { const prev = oc.get(c.id), loss = (+c.supplierCost || 0) + (+c.compensation || 0) - (+c.forfeited || 0) - (+c.extraDue || 0);
        if (!prev) { if (loss > 0) c.apv = 'Chờ duyệt'; else if (c.apv && c.apv !== 'Chờ duyệt') delete c.apv; }
        else if ((prev.apv || '') !== (c.apv || '')) throw new HttpErr(403, 'Chỉ giám đốc duyệt / từ chối hủy có tổn thất (dùng màn hình Phê duyệt).'); } }
    // Phân loại hạch toán dòng dịch vụ: chỉ giám đốc / kế toán được đặt khác cấu hình danh mục; dòng cũ giữ phân loại đã ghi (không hồi tố)
    if (internal && !PAY_ROLES.includes(u.role)) for (const up of P.colls.bookings?.upsert || []) { const old = db.bookings.find(x => x.id === up.item.id), oi = new Map(((old || {}).items || []).map(x => [String(x.uid), x]));
      for (const i of up.item.items || []) if (i.kind === 'service') { const prev = oi.get(String(i.uid)); if (prev && prev.product === i.product) { if ((prev.econ || 'resale') !== (i.econ || 'resale')) i.econ = prev.econ; } else i.econ = N.econDefault(N.svcById(db, i.product)); } }
    if (!internal) {
      const newB = new Set();
      for (const up of P.colls.bookings?.upsert || []) {
        const b = up.item; if (b.customer !== u.link) throw new HttpErr(403, 'Booking phải thuộc tài khoản CTV này.');
        b.status = 'Giữ chỗ'; b.source = 'Cổng CTV'; b.payments = []; b.group = (db.customers.find(x => x.id === u.link) || {}).group || 'ctv'; const ctvPG = (db.customers.find(x => x.id === u.link) || {}).priceGroup === 'dt' ? 'dtp' : b.group;
        for (const i of b.items) {
          if (i.kind === 'room') { const unit = db.units.find(x => x.id === i.unit); if (!unit) throw new HttpErr(400, 'Căn không tồn tại.'); const q = N.quoteStay(db, unit, i.from, i.to, ctvPG); if (q.missing || q.nights.some(n => !(n.p > 0))) throw new HttpErr(400, 'Căn ' + unit.id + ' thiếu giá: ' + (q.missing || 'chưa có bảng giá')); i.nights = plain(q.nights); i.amount = q.total; i.priceSrc = q.src || null; }
          if (i.kind === 'ticket') { const tq = N.ticketLinePrice(db, i, ctvPG); if (tq.missing) throw new HttpErr(400, 'Vé ' + i.product + ': ' + tq.missing); i.price = tq.price; i.priceSrc = tq.src; i.amount = i.qty * i.price; }
          if (i.kind === 'service') { const s = N.svcById(db, i.product); if (!s || s.active === false) throw new HttpErr(400, 'Dịch vụ không tồn tại.'); const pr = N.svcPrice(s, i.type, b.group), lp = N.svcListPrice(db, s, i.type, b.group, i.date || i.from); if (lp && lp.missing) throw new HttpErr(400, 'Dịch vụ ' + s.id + ': ' + lp.missing); i.price = lp ? lp.price : pr.sale; if (lp) i.priceSrc = lp.src; i.cost = pr.cost; i.amount = Math.round(i.price * (+i.qty || 1) * (+i.rooms || 1)); i.costTotal = Math.round(pr.cost * (+i.qty || 1) * (+i.rooms || 1)); i.econ = N.econDefault(s); }
          i.discount = 0; i.status = 'Giữ chỗ'; if (i.pay) i.pay.approvedBy = ''; i.priceApproval = '';
        }
        b.discount = 0; b.combos = []; b.holdUntil = new Date(Date.now() + (+(db.salesSettings || {}).holdHours || 24) * 3600e3).toISOString();
        newB.add(b.id);
      }
      for (const up of P.colls.jobs?.upsert || []) if (!newB.has(up.item.booking) || up.item.status !== 'Chờ') throw new HttpErr(403, 'Không hợp lệ.');
    }
    // Chống bán trùng phòng
    const merged = db.bookings.filter(b => !(P.colls.bookings?.del || []).some(d => d.id === b.id));
    for (const up of P.colls.bookings?.upsert || []) { const k = merged.findIndex(b => b.id === up.item.id); if (k >= 0) merged[k] = up.item; else merged.push(up.item); }
    const qtyKey = b => stable({ on: N.occupies(b), it: (b.items || []).map(i => [i.kind, i.unit, i.from, i.to, i.product, i.date, i.qty, i.rooms, i.lot, i.type, ['Hủy', 'Hoàn tiền'].includes(i.status)]) });
    const unchanged = b => { const old = db.bookings.find(x => x.id === b.id); return old && qtyKey(old) === qtyKey(b); }; // chỉ đổi trạng thái dòng / thanh toán: không kiểm tra lại quỹ cũ
    for (const up of P.colls.bookings?.upsert || []) { if (unchanged(up.item)) continue; const o = overlapIn(merged, up.item); if (o) throw new HttpErr(409, `Căn ${o.unit} đã có booking ${o.other} trùng ngày.`); }
    // Lịch khóa bán / bảo trì: không đặt, giữ, đổi, gia hạn vào thời gian căn đang khóa
    const unitsM = db.units.map(x => ((P.colls.units?.upsert || []).find(up => up.item.id === x.id) || {}).item || x).concat((P.colls.units?.upsert || []).map(up => up.item).filter(x => !db.units.some(y => y.id === x.id)));
    for (const up of P.colls.bookings?.upsert || []) { if (unchanged(up.item) || !N.occupies(up.item)) continue; const old = db.bookings.find(x => x.id === up.item.id), oldK = new Set(((old && N.occupies(old) && old.items) || []).filter(i => i.kind === 'room').map(i => [i.unit, i.from, i.to].join('|')));
      for (const i of up.item.items || []) { if (i.kind !== 'room' || ['Hủy', 'Hoàn tiền'].includes(i.status) || oldK.has([i.unit, i.from, i.to].join('|'))) continue; const l = N.lockOn(unitsM.find(x => x.id === i.unit), i.from, i.to); if (l) throw new HttpErr(409, `Căn ${i.unit} đang khóa bán / bảo trì${l.from ? ' từ ' + N.fmtD(l.from) : ''}${l.to ? ' đến ' + N.fmtD(l.to) : ''}${l.reason ? ' (' + l.reason + ')' : ''}.`); } }
    for (const up of P.colls.units?.upsert || []) { const nu = up.item, old = db.units.find(x => x.id === nu.id) || {}; if (stable(old.locks || []) === stable(nu.locks || []) && old.status === nu.status) continue;
      if (stable(old.locks || []) !== stable(nu.locks || []) && !['gd', 'vh', 'kt'].includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, vận hành, kế toán khóa / mở khóa căn.');
      const oldIds = new Set(N.unitLocks(old).map(l => stable(l)));
      for (const l of N.unitLocks(nu).filter(l => !l.legacy && !oldIds.has(stable(l)))) { const b = merged.find(b => N.occupies(b) && b.items.some(i => i.kind === 'room' && i.unit === nu.id && !['Hủy', 'Hoàn tiền'].includes(i.status) && (!l.from || l.from < i.to) && (!l.to || i.from <= l.to) && !(b.status === 'Hoàn thành'))); if (b) throw new HttpErr(409, `Căn ${nu.id} có booking ${b.id} trong thời gian khóa; đổi căn hoặc đổi ngày booking trước.`); } }
    // Căn: lưu trữ / khôi phục / xóa chỉ giám đốc, vận hành; xóa hẳn chỉ căn chưa có dữ liệu liên quan; Booking mới không dùng căn đã ngừng kinh doanh / lưu trữ
    { const dId = d => d && typeof d === 'object' ? String(d.id) : String(d), uDel = (P.colls.units?.del || []).map(dId);
      for (const up of P.colls.units?.upsert || []) { const nu = up.item, old = db.units.find(x => x.id === nu.id);
        if (old && (!!old.archived !== !!nu.archived) && !['gd', 'vh'].includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, vận hành lưu trữ / khôi phục căn.');
        if (!old && db.units.some(x => String(x.id).trim().toLowerCase() === String(nu.id).trim().toLowerCase())) throw new HttpErr(409, 'Mã căn ' + nu.id + ' đã tồn tại.'); }
      for (const id of uDel) { if (!db.units.some(x => x.id === id)) continue; if (!['gd', 'vh'].includes(u.role)) throw new HttpErr(403, 'Chỉ giám đốc, vận hành xóa căn.');
        const rest = { ...db }; for (const [k, ch] of Object.entries(P.colls)) if (Array.isArray(db[k])) { const dl = new Set((ch.del || []).map(dId)); rest[k] = db[k].filter(x => !dl.has(String(x.id))); }
        const rf = N.unitRefs(rest, id); if (rf.length) throw new HttpErr(409, 'Không xóa được căn ' + id + ': còn dữ liệu liên quan (' + rf.map(r => r.name + ' ' + r.n).join(', ') + ') — chỉ được lưu trữ.'); }
      for (const up of P.colls.bookings?.upsert || []) { if (!N.isActive(up.item)) continue; const old = db.bookings.find(x => x.id === up.item.id), oldK = new Set(((old && old.items) || []).filter(i => i.kind === 'room').map(i => [i.unit, i.from, i.to].join('|')));
        for (const i of up.item.items || []) { if (i.kind !== 'room' || ['Hủy', 'Hoàn tiền'].includes(i.status) || oldK.has([i.unit, i.from, i.to].join('|'))) continue; const un = unitsM.find(x => x.id === i.unit);
          if (un && N.unitArchived(un)) throw new HttpErr(409, 'Căn ' + i.unit + ' đã ngừng kinh doanh / lưu trữ, không nhận Booking mới.'); } } }
    for (const up of P.colls.bookings?.upsert || []) { if (unchanged(up.item)) continue; const e = N.capacityIssue({ ...db, bookings: merged }, up.item); if (e) throw new HttpErr(409, e); } // khóa quỹ vé, sức chứa dịch vụ tại máy chủ
    // Ghi
    const by = u.username, before = {};
    for (const [coll, ch] of Object.entries(P.colls)) {
      for (const up of ch.upsert || []) {
        const id = String(up.item.id); const old = db[coll].find(x => String(x.id) === id);
        await putDoc(c, coll, id, up.item, by);
        await c.query('insert into audit(user_id,username,role,coll,item_id,action,before,after) values($1,$2,$3,$4,$5,$6,$7,$8)', [u.id, u.username, u.role, coll, id, old ? 'Sửa' : 'Thêm', old ? JSON.stringify(old) : null, JSON.stringify(up.item)]);
      }
      for (const d of ch.del || []) {
        const old = db[coll].find(x => String(x.id) === String(d.id));
        await c.query("update docs set deleted=true, seq=nextval('docs_seq'), updated_at=now(), updated_by=$3 where coll=$1 and id=$2", [coll, String(d.id), by]);
        await c.query('insert into audit(user_id,username,role,coll,item_id,action,before) values($1,$2,$3,$4,$5,$6,$7)', [u.id, u.username, u.role, coll, String(d.id), 'Xoá', old ? JSON.stringify(old) : null]);
      }
    }
    if (internal) for (const [k, v] of Object.entries(P.config)) if (CONFIG.includes(k)) { await putDoc(c, 'config', k, { value: v }, by); await c.query('insert into audit(user_id,username,role,coll,item_id,action,before,after) values($1,$2,$3,$4,$5,$6,$7,$8)', [u.id, u.username, u.role, 'config', k, 'Sửa', JSON.stringify(db[k] ?? null), JSON.stringify(v)]); }
    for (const l of P.log.slice(0, 50)) await putDoc(c, 'log', Date.now().toString(36) + crypto.randomBytes(4).toString('hex'), { at: new Date().toISOString(), role: u.name + ' (' + (ROLES[u.role] || u.role) + ')', action: String(l.action || '').slice(0, 200), detail: String(l.detail || '').slice(0, 500) }, by);
    await c.query('commit');
    const seqs = {};
    for (const [coll, ch] of Object.entries(P.colls)) { const ids = (ch.upsert || []).map(x => String(x.item.id)); if (!ids.length) continue; const { rows } = await pool.query('select id, seq from docs where coll=$1 and id = any($2)', [coll, ids]); seqs[coll] = Object.fromEntries(rows.map(r => [r.id, +r.seq])); }
    alertSoon();
    return { ok: true, remap, seqs, version: await maxSeq() };
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
}

// ---------- Cảnh báo & nhắc việc: máy chủ là nơi ghi duy nhất ----------
let alertTimer = null, alertBusy = false, alertAgain = false;
function serverAlerts(db, users, now) { // cảnh báo cần bảng tài khoản (chỉ máy chủ có)
  const T = now.slice(0, 10), out = [];
  for (const x of users) { if (!x.active || !x.link) continue; const s = (db.staff || []).find(y => y.id === x.link); const end = s && (s.leaveDate || s.endDate || (s.active === false ? T : '')); if (end && end <= T) out.push({ key: 'sl-tk:' + x.username, grp: 'sl', title: 'Tài khoản nhân viên đã nghỉ việc chưa khóa', ref: { doc: x.username }, detail: x.username + ' · ' + s.name + ' nghỉ từ ' + N.fmtD(end), due: T + 'T17:00', roles: 'gd', dept: 'Quản trị', staff: [], mgr: '', act: ['m90-go', 'tai-khoan|', 'Khóa tài khoản'], w: { legal: 0.5 }, money: 0 }); }
  for (const a of out) { a.score = N.alertScore(a, now); a.level = N.alertLevel(a, now); }
  return out;
}
async function alertRun() {
  if (alertBusy) { alertAgain = true; return; } alertBusy = true; const c = await pool.connect();
  try { await c.query('begin'); await c.query('select pg_advisory_xact_lock(4242)'); const { db } = await loadAll(c); const now = N.vnNow();
    const { rows: users } = await c.query('select username, role, link, active from users');
    const pa = N.approvalSync(db, now); for (const r of pa) { await putDoc(c, 'approvals', r.id, plain(r), 'Hệ thống'); const k = (db.approvals = db.approvals || []).findIndex(x => x.id === r.id); if (k < 0) db.approvals.push(r); else db.approvals[k] = r; }
    const ch = N.alertSync(db, now, serverAlerts(db, users, now)); for (const s of ch) await putDoc(c, 'alertStates', s.id, plain(s), 'Hệ thống'); await c.query('commit');
  } catch (e) { await c.query('rollback').catch(() => {}); console.error('Cảnh báo:', e.message); } finally { c.release(); alertBusy = false; if (alertAgain) { alertAgain = false; alertSoon(); } }
}
function alertSoon() { clearTimeout(alertTimer); alertTimer = setTimeout(alertRun, 1500); }
async function apvAction(u, b) {
  if (!INTERNAL.includes(u.role)) throw new HttpErr(403, 'Không có quyền.');
  const c = await pool.connect();
  try { await c.query('begin'); await c.query('select pg_advisory_xact_lock(4242)');
    const ids = b.act === 'read' && Array.isArray(b.ids) ? b.ids.slice(0, 100).map(String) : [String(b.id || '')];
    const { rows } = await c.query("select data from docs where coll='approvals' and id = any($1) and not deleted", [ids]); if (!rows.length) throw new HttpErr(404, 'Không có yêu cầu này.');
    const { db } = await loadAll(c);
    for (const { data: r } of rows) { if (!apvVisible(r, u)) { if (b.act === 'read') continue; throw new HttpErr(403, 'Yêu cầu không thuộc phạm vi của bạn.'); }
      const act = String(b.act || ''), R = N.apvRule(db, r.type), lvr = r.lv === 2 ? R.l2 : R.l1, today = N.vnNow().slice(0, 10), sub = R.sub && R.sub.staff && (!R.sub.from || R.sub.from <= today) && (!R.sub.to || R.sub.to >= today) ? R.sub.staff : '';
      const isApprover = u.role === 'gd' || (lvr && lvr.staff ? u.link === lvr.staff : String(r.roles || '').split(' ').includes(u.role)) || (!!sub && u.link === sub);
      const isReq = String(r.by || '').trim() === String(u.name).trim();
      if (['more', 'l1ok'].includes(act) && !isApprover) throw new HttpErr(403, 'Bạn không có thẩm quyền duyệt yêu cầu này.');
      if (act === 'resubmit' && !isReq && !PAY_ROLES.includes(u.role)) throw new HttpErr(403, 'Chỉ người đề nghị gửi lại.');
      if (act === 'l1ok' && isReq) { if (u.role !== 'gd') throw new HttpErr(403, 'Không được tự phê duyệt yêu cầu do chính mình lập.'); if (!String(b.self || '').trim()) throw new HttpErr(400, 'Giám đốc tự phê duyệt: nhập lý do ngoại lệ.'); }
      const x = N.approvalAct(r, act, u.name + ' (' + (ROLES[u.role] || u.role) + ')', String(u.id), N.vnNow(), { note: b.note, self: b.self }); if (!x) throw new HttpErr(409, 'Yêu cầu đã được xử lý hoặc thiếu nội dung (lý do).');
      await putDoc(c, 'approvals', r.id, x, u.username);
      if (act !== 'read') await c.query('insert into audit(user_id,username,role,coll,item_id,action,note) values($1,$2,$3,$4,$5,$6,$7)', [u.id, u.username, u.role, 'approvals', r.id, 'Phê duyệt: ' + act, String(b.note || b.self || '').slice(0, 300)]); }
    await c.query('commit'); alertSoon(); return { ok: true, version: await maxSeq() };
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
}
async function alertAction(u, b) {
  if (!INTERNAL.includes(u.role)) throw new HttpErr(403, 'Không có quyền.');
  if (b.act === 'read' && Array.isArray(b.ids)) { const c = await pool.connect(); // đánh dấu đã đọc nhiều thông báo (không đổi trạng thái xử lý)
    try { await c.query('begin'); await c.query('select pg_advisory_xact_lock(4242)'); const { rows } = await c.query("select data from docs where coll='alertStates' and id = any($1) and not deleted", [b.ids.slice(0, 100).map(String)]);
      for (const r of rows) { if (!alertVisible(r.data, u)) continue; const x = N.alertAct(r.data, 'read', '', String(u.id), N.vnNow()); await putDoc(c, 'alertStates', r.data.id, x, u.username); }
      await c.query('commit'); return { ok: true, version: await maxSeq() }; } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); } }
  const c = await pool.connect();
  try { await c.query('begin'); await c.query('select pg_advisory_xact_lock(4242)');
    const { rows } = await c.query("select data from docs where coll='alertStates' and id=$1 and not deleted", [String(b.id || '')]); if (!rows[0]) throw new HttpErr(404, 'Không có cảnh báo này.');
    const s = rows[0].data; if (!alertVisible(s, u)) throw new HttpErr(403, 'Cảnh báo không thuộc phạm vi của bạn.');
    const act = String(b.act || ''); if (!['read', 'start', 'wait', 'note', 'assign'].includes(act)) throw new HttpErr(400, 'Thao tác không hợp lệ.');
    if (act === 'assign' && !['gd', 'kt'].includes(u.role) && !(u.link && s.mgr === u.link)) throw new HttpErr(403, 'Chỉ giám đốc, kế toán hoặc trưởng bộ phận giao việc.');
    let staffName = ''; if (act === 'assign') { const { db } = await loadAll(c); staffName = ((db.staff || []).find(x => x.id === b.staff) || {}).name || ''; if (!staffName) throw new HttpErr(400, 'Chọn nhân sự.'); }
    const x = N.alertAct(s, act, u.name + ' (' + (ROLES[u.role] || u.role) + ')', String(u.id), N.vnNow(), { note: b.note, staff: b.staff, staffName }); if (!x) throw new HttpErr(409, 'Cảnh báo đã hoàn thành hoặc thiếu nội dung.');
    await putDoc(c, 'alertStates', s.id, x, u.username);
    if (act !== 'read') await c.query('insert into audit(user_id,username,role,coll,item_id,action,note) values($1,$2,$3,$4,$5,$6,$7)', [u.id, u.username, u.role, 'alertStates', s.id, 'Cảnh báo: ' + act, String(b.note || '').slice(0, 300)]);
    await c.query('commit'); return { ok: true, version: await maxSeq() };
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
}

// ---------- Đơn từ website ----------
async function webOrder(o, ip) {
  const s = v => String(v == null ? '' : v).slice(0, 300).trim();
  const name = s(o.name), phone = s(o.phone);
  if (name.length < 2 || !/^[+\d][\d\s.-]{7,16}$/.test(phone)) throw new HttpErr(400, 'Thiếu họ tên hoặc số điện thoại.');
  const c = await pool.connect();
  try {
    await c.query('begin'); await c.query('select pg_advisory_xact_lock(4242)');
    const { db } = await loadAll(c);
    const items = [], ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
    let unit = db.units.find(x => x.id === s(o.unit) && !N.unitArchived(x)) || db.units.find(x => x.type === s(o.unitType) && x.status !== 'Bảo trì' && !N.unitArchived(x) && !(ok(o.from) && ok(o.to) && N.lockOn(x, o.from, o.to)));
    if (unit && ok(o.from) && ok(o.to) && o.to > o.from && N.diff(o.from, o.to) <= 60) { const q = N.quoteStay(db, unit, o.from, o.to, 'le'); items.push({ kind: 'room', unit: unit.id, from: o.from, to: o.to, nights: plain(q.nights), amount: q.total }); }
    const qty = Math.min(60, Math.max(0, parseInt(o.qty) || 0)), prod = db.ticketProducts.find(p => p.id === s(o.product));
    if (prod && qty && ok(o.tdate)) { const lot = N.pickLot(db, prod.id, qty, o.tdate); items.push({ kind: 'ticket', product: prod.id, date: o.tdate, qty, price: prod.prices.le, amount: qty * prod.prices.le, lot: lot ? lot.id : '' }); }
    const room = items.find(i => i.kind === 'room'), ov = room && overlapIn(db.bookings.concat([{ id: '_new', status: 'Xác nhận', items: [room] }]), { id: '_new', status: 'Xác nhận', items: [room] });
    const id = nextNum(db.bookings.map(b => b.id), 'BK-', 6);
    const note = ['Đơn từ website', s(o.note), o.email ? 'Email: ' + s(o.email) : '', o.guests ? s(o.guests) + ' khách' : '', ov ? 'CẢNH BÁO: trùng lịch với ' + ov.other + ' — chọn căn khác' : '', room && N.lockOn(unit, room.from, room.to) ? 'CẢNH BÁO: căn đang khóa bán / bảo trì — chọn căn khác' : '', !items.length ? 'Khách gửi: ' + s(o.unitType || o.productName || o.kind) : ''].filter(Boolean).join(' · ');
    const b = { id, webId: s(o.id), customer: db.customers.some(x => x.id === 'KH001') ? 'KH001' : '', guest: name, phone, group: 'le', source: 'Website', items, payments: [], status: 'Báo giá', createdAt: N.today(), note, commission: 0 };
    await putDoc(c, 'bookings', id, b, 'website');
    await c.query('insert into web_orders(ip,data,booking_id) values($1,$2,$3)', [ip, JSON.stringify(o), id]);
    await c.query("insert into audit(username,role,coll,item_id,action,after) values('website','web','bookings',$1,'Đơn website',$2)", [id, JSON.stringify(b)]);
    await putDoc(c, 'log', Date.now().toString(36) + crypto.randomBytes(4).toString('hex'), { at: new Date().toISOString(), role: 'Website', action: 'Đơn mới từ website', detail: id + ' · ' + name }, 'website');
    await c.query('commit');
    return id;
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
}

// ---------- HTTP ----------
function send(res, code, obj, headers = {}) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }); res.end(b); }
const body = (req, max = 2e6) => new Promise((ok, no) => { let n = 0; const ch = []; req.on('data', d => { n += d.length; if (n > max) { no(new HttpErr(413, 'Dữ liệu quá lớn.')); req.destroy(); } else ch.push(d); }); req.on('end', () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString('utf8')) : {}); } catch (_) { no(new HttpErr(400, 'Dữ liệu không đúng định dạng.')); } }); req.on('error', no); });
const ipOf = req => String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');
const sessCookie = (t, age) => `nsid=${t}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${age}${SECURE ? '; Secure' : ''}`;

const routes = {
  'POST /api/login': async (req, res) => {
    const ip = ipOf(req); if (limited('login:' + ip, 10, 15 * 60e3)) throw new HttpErr(429, 'Sai quá nhiều lần. Thử lại sau 15 phút.');
    const { username, password } = await body(req, 1e4);
    const { rows } = await pool.query('select * from users where lower(username)=lower($1)', [String(username || '').trim()]);
    const u = rows[0];
    if (!u || !u.active || !checkPass(String(password || ''), u.pass)) { hit('login:' + ip); throw new HttpErr(401, 'Sai tên đăng nhập hoặc mật khẩu.'); }
    const t = crypto.randomBytes(32).toString('base64url');
    await pool.query("insert into sessions(token,user_id,expires_at,ip,ua) values($1,$2,now()+interval '30 days',$3,$4)", [sha(t), u.id, ip, String(req.headers['user-agent'] || '').slice(0, 200)]);
    await pool.query('update users set last_login=now() where id=$1', [u.id]);
    await pool.query("delete from sessions where expires_at<now()");
    send(res, 200, { ok: true, me: pubUser(u) }, { 'Set-Cookie': sessCookie(t, 30 * 864e2) });
  },
  'POST /api/logout': async (req, res) => { const t = cookies(req).nsid; if (t) await pool.query('delete from sessions where token=$1', [sha(t)]); send(res, 200, { ok: true }, { 'Set-Cookie': sessCookie('', 0) }); },
  'GET /api/me': async (req, res, u) => send(res, 200, { me: pubUser(u) }),
  'GET /api/version': async (req, res) => send(res, 200, { version: await maxSeq() }),
  'GET /api/state': async (req, res, u) => { const { db, meta, version } = await loadAll(); send(res, 200, { db: project(db, u), meta: INTERNAL.includes(u.role) ? meta : {}, version, me: pubUser(u) }); },
  'POST /api/patch': async (req, res, u) => send(res, 200, await applyPatch(u, await body(req))),
  'POST /api/alerts': async (req, res, u) => send(res, 200, await alertAction(u, await body(req, 1e4))),
  'POST /api/approvals': async (req, res, u) => send(res, 200, await apvAction(u, await body(req, 1e4))),
  'POST /api/password': async (req, res, u) => {
    const { old, password } = await body(req, 1e4);
    if (!u.must_change && !checkPass(String(old || ''), u.pass)) throw new HttpErr(400, 'Mật khẩu hiện tại không đúng.');
    if (String(password || '').length < 8) throw new HttpErr(400, 'Mật khẩu mới tối thiểu 8 ký tự.');
    await pool.query('update users set pass=$1, must_change=false where id=$2', [hashPass(String(password)), u.id]);
    await pool.query('delete from sessions where user_id=$1 and token<>$2', [u.id, sha(cookies(req).nsid)]);
    send(res, 200, { ok: true });
  },
  'GET /api/users': async (req, res, u) => { need(u, ['gd']); const { rows } = await pool.query('select * from users order by id'); send(res, 200, { users: rows.map(pubUser) }); },
  'POST /api/users': async (req, res, u) => {
    need(u, ['gd']); const b = await body(req, 1e4);
    const role = String(b.role || ''); if (!ROLES[role]) throw new HttpErr(400, 'Vai trò không hợp lệ.');
    const sub = String(b.sub || ''); if (sub && (!SUBR[sub] || SUBR[sub].base !== role)) throw new HttpErr(400, 'Vai trò con không khớp vai trò chính.');
    const fields = { sub, name: String(b.name || '').trim().slice(0, 80), role, link: String(b.link || '').slice(0, 40), active: b.active !== false };
    if (!fields.name) throw new HttpErr(400, 'Nhập họ tên.');
    if (['cn', 'ctv', 'tv'].includes(role) && !fields.link) throw new HttpErr(400, 'Chọn chủ nhà / CTV / thành viên liên kết.');
    if (b.id) {
      if (+b.id === u.id && (fields.role !== 'gd' || !fields.active)) throw new HttpErr(400, 'Không thể tự hạ quyền hoặc khoá chính mình.');
      await pool.query('update users set name=$1, role=$2, link=$3, active=$4, sub=$6 where id=$5', [fields.name, fields.role, fields.link, fields.active, +b.id, fields.sub || null]);
      if (b.password) { if (String(b.password).length < 8) throw new HttpErr(400, 'Mật khẩu tối thiểu 8 ký tự.'); await pool.query('update users set pass=$1, must_change=true where id=$2', [hashPass(String(b.password)), +b.id]); await pool.query('delete from sessions where user_id=$1', [+b.id]); }
      if (!fields.active) await pool.query('delete from sessions where user_id=$1', [+b.id]);
    } else {
      const un = String(b.username || '').trim().toLowerCase(); if (!/^[a-z0-9._-]{3,32}$/.test(un)) throw new HttpErr(400, 'Tên đăng nhập 3–32 ký tự: chữ thường không dấu, số, . _ -');
      if (String(b.password || '').length < 8) throw new HttpErr(400, 'Mật khẩu tối thiểu 8 ký tự.');
      try { await pool.query('insert into users(username,name,role,link,pass,active,must_change,sub) values($1,$2,$3,$4,$5,$6,true,$7)', [un, fields.name, fields.role, fields.link, hashPass(String(b.password)), fields.active, fields.sub || null]); }
      catch (e) { if (e.code === '23505') throw new HttpErr(400, 'Tên đăng nhập đã tồn tại.'); throw e; }
    }
    await pool.query('insert into audit(user_id,username,role,coll,item_id,action,after) values($1,$2,$3,$4,$5,$6,$7)', [u.id, u.username, u.role, 'users', String(b.id || b.username), b.id ? 'Sửa tài khoản' : 'Tạo tài khoản', JSON.stringify({ ...fields, username: b.username, password: b.password ? '(đặt lại)' : undefined })]);
    send(res, 200, { ok: true });
  },
  'GET /api/audit': async (req, res, u) => { need(u, ['gd', 'kt']); const { rows } = await pool.query('select id,at,username,role,coll,item_id,action,before,after from audit order by id desc limit 300'); send(res, 200, { audit: rows }); },
  'GET /api/export': async (req, res, u) => { need(u, ['gd']); const { db } = await loadAll(); send(res, 200, db, { 'Content-Disposition': `attachment; filename="nestar-erp-${N.today()}.json"` }); },
  'POST /api/wipe': async (req, res, u) => {
    need(u, ['gd']); const b = await body(req, 1e4); if (!b.dry && b.confirm !== 'XOA DU LIEU MAU') throw new HttpErr(400, 'Gõ đúng XOA DU LIEU MAU để xác nhận.');
    const c = await pool.connect();
    try {
      await c.query('begin'); await c.query('select pg_advisory_xact_lock(4242)');
      // Chỉ xoá dữ liệu mẫu chưa ai sửa (updated_by = 'hệ thống') và bản ghi ghi rõ "(mẫu)". Không xoá danh mục, cài đặt, dữ liệu người dùng đã nhập hoặc đã sửa.
      const CATALOG = ['priceGroups', 'items', 'laundryPrices', 'ticketProducts', 'teams', 'insuranceRates', 'commissionPolicies', 'assets', 'surchargeItems', 'cancelPolicies'];
      const { rows } = await c.query("select coll, id, data, updated_by from docs where not deleted and coll <> 'config'");
      const by = {}; for (const r of rows) (by[r.coll] = by[r.coll] || []).push(r);
      const seedU = r => r.updated_by === 'hệ thống', del = {}, add = (k, id) => (del[k] = del[k] || new Set()).add(id), has = (k, id) => !!(del[k] && del[k].has(String(id)));
      for (const r of by.bookings || []) { const d = r.data; if (seedU(r) || (/^Khách \d+$/.test(d.guest || '') && !d.webId && !['Website', 'Cổng CTV'].includes(d.source))) add('bookings', r.id); }
      const keptB = (by.bookings || []).filter(r => !has('bookings', r.id)).map(r => r.data);
      for (const r of by.jobs || []) if (seedU(r) || (r.data.booking && has('bookings', r.data.booking))) add('jobs', r.id);
      const used = k => new Set(keptB.flatMap(x => k === 'units' ? x.items.map(i => i.unit) : [x.customer]).concat(k === 'units' ? (by.jobs || []).filter(r => !has('jobs', r.id)).map(r => r.data.unit) : []));
      const usedU = used('units'), usedC = used('customers');
      for (const k of ['staff', 'owners', 'customers']) for (const r of by[k] || []) if ((seedU(r) || /\(mẫu\)/.test(r.data.name || '')) && !(k === 'customers' && usedC.has(r.id) && r.id !== 'KH001')) add(k, r.id);
      for (const r of by.units || []) if (seedU(r) && !usedU.has(r.id)) add('units', r.id);
      const usedO = new Set((by.units || []).filter(r => !has('units', r.id)).map(r => r.data.owner).concat((by.ownerContracts || []).filter(r => !has('units', r.data.unit)).map(r => r.data.owner)));
      if (del.owners) for (const id of [...del.owners]) if (usedO.has(id)) del.owners.delete(id);
      for (const k of ['contracts', 'ownerContracts']) for (const r of by[k] || []) if (seedU(r) && has('units', r.data.unit)) add(k, r.id);
      for (const r of by.unitAssets || []) if (has('units', r.data.unit)) add('unitAssets', r.id);
      for (const [k, list] of Object.entries(by)) if (!CATALOG.includes(k) && !['bookings', 'jobs', 'staff', 'owners', 'customers', 'units', 'contracts', 'ownerContracts', 'unitAssets'].includes(k)) for (const r of list) if (seedU(r)) add(k, r.id);
      const counts = Object.fromEntries(Object.entries(del).map(([k, v]) => [k, v.size])), kept = { bookings: keptB.length, staff: (by.staff || []).filter(r => !has('staff', r.id)).map(r => r.data.name), units: (by.units || []).filter(r => !has('units', r.id)).map(r => r.id), owners: (by.owners || []).filter(r => !has('owners', r.id)).map(r => r.data.name) };
      if (b.dry) { await c.query('rollback'); return send(res, 200, { ok: true, counts, kept }); }
      for (const [k, v] of Object.entries(del)) await c.query("update docs set deleted=true, seq=nextval('docs_seq'), updated_at=now(), updated_by=$3 where coll=$1 and id = any($2) and not deleted", [k, [...v], u.username]);
      await putDoc(c, 'customers', 'KH001', { id: 'KH001', name: 'Khách lẻ', group: 'le', phone: '', note: '' }, u.username);
      await c.query("insert into audit(user_id,username,role,coll,action,note) values($1,$2,$3,'*','Xoá dữ liệu mẫu',$4)", [u.id, u.username, u.role, JSON.stringify(counts).slice(0, 900)]);
      await c.query('commit');
      send(res, 200, { ok: true, counts, kept });
    } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
  },
  'POST /api/web-order': async (req, res) => {
    const ip = ipOf(req); if (limited('web:' + ip, 20, 3600e3)) throw new HttpErr(429, 'Gửi quá nhiều lần, vui lòng gọi hotline.');
    hit('web:' + ip); const o = await body(req, 2e4); if (o.website) return send(res, 200, { ok: true });
    const id = await webOrder(o, ip); send(res, 200, { ok: true, id });
  }
};
const PUBLIC = ['POST /api/login', 'POST /api/logout', 'GET /api/version', 'POST /api/web-order'];
function need(u, roles) { if (!roles.includes(u.role)) throw new HttpErr(403, 'Không có quyền.'); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), key = req.method + ' ' + url.pathname;
  const origin = req.headers.origin || '';
  const cors = url.pathname === '/api/web-order' && ORIGINS.includes(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } : {};
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const h = routes[key];
  try {
    if (!h) throw new HttpErr(404, 'Không tìm thấy.');
    if (req.method === 'POST' && url.pathname !== '/api/web-order' && req.headers['x-nestar'] !== '1') throw new HttpErr(403, 'Yêu cầu không hợp lệ.');
    let u = null;
    if (!PUBLIC.includes(key)) { u = await auth(req); if (!u) throw new HttpErr(401, 'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.'); }
    if (cors['Access-Control-Allow-Origin']) for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
    await h(req, res, u);
  } catch (e) {
    const code = e.code && typeof e.code === 'number' ? e.code : 500;
    if (code === 500) console.error(new Date().toISOString(), key, e);
    if (!res.headersSent) send(res, code, { ok: false, error: code === 500 ? 'Lỗi máy chủ, vui lòng thử lại.' : e.message, ...(e.extra || {}) }, cors);
  }
});

// ---------- Khởi động / lệnh ----------
(async () => {
  const cmd = process.argv[2];
  await migrate();
  if (cmd === 'init') { const s = await seedIfEmpty(); console.log(s ? 'Đã tạo bảng và nạp dữ liệu mẫu.' : 'Đã có dữ liệu, giữ nguyên.'); return pool.end(); }
  if (cmd === 'create-user') {
    const [, , , un, role, name, link] = process.argv, pw = process.env.NEWPASS || '';
    if (!un || !ROLES[role] || !name || pw.length < 8) { console.error('Cách dùng: NEWPASS=... node server.js create-user <tên> <gd|kt|vh|sale|cn|ctv> "<Họ tên>" [liên kết]'); process.exit(1); }
    await pool.query('insert into users(username,name,role,link,pass) values($1,$2,$3,$4,$5) on conflict(username) do update set pass=excluded.pass, role=excluded.role, name=excluded.name, active=true', [un.toLowerCase(), name, role, link || '', hashPass(pw)]);
    console.log('Đã tạo / cập nhật tài khoản ' + un); return pool.end();
  }
  if (cmd === 'count-users') { const { rows } = await pool.query('select count(*) n from users'); console.log(rows[0].n); return pool.end(); }
  server.listen(PORT, '127.0.0.1', () => console.log('NESTAR ERP API chạy tại 127.0.0.1:' + PORT));
  setTimeout(alertRun, 3000); setInterval(alertRun, 5 * 60e3); // quét cảnh báo định kỳ 5 phút và ngay sau mỗi thay đổi dữ liệu
})().catch(e => { console.error(e); process.exit(1); });
