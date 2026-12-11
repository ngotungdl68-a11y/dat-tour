/* Vịnh Travel — trang quản trị. Nội dung lưu ở content/site.json, ảnh ở images/, trong kho GitHub.
   Đăng nhập bằng mã truy cập GitHub (fine-grained token, chỉ cấp quyền Contents cho kho này). */
(function () {
'use strict';
const CFG = { owner: 'ngotungdl68-a11y', repo: 'dat-tour', branch: 'main', file: 'content/site.json', site: 'https://vinhtravel.vn/' };
try { Object.assign(CFG, JSON.parse(localStorage.getItem('vt-admin-repo') || '{}')); } catch (_) {}
const $ = id => document.getElementById(id), app = $('app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' ₫';
const RAW = () => `https://raw.githubusercontent.com/${CFG.owner}/${CFG.repo}/${CFG.branch}/`;
const src = p => !p ? '' : /^(https?:|data:)/.test(p) ? p : RAW() + p;
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
let S = { token: '', user: '', C: null, sha: '', saved: '', route: 'dash', lib: null };

// ---------- Thông báo, hộp thoại ----------
function toast(m, bad) { const d = document.createElement('div'); d.textContent = m; if (bad) d.className = 'bad'; $('toast').appendChild(d); setTimeout(() => d.remove(), bad ? 6000 : 3200); }
function dlg(title, body, ok, okLabel = 'Đồng ý', danger) {
  const w = document.createElement('div'); w.className = 'modal';
  w.innerHTML = `<form class="sheet" novalidate><div class="sh"><h3>${esc(title)}</h3><button type="button" class="btn ghost sm" data-x>✕</button></div><div class="sb">${body}</div><div class="sf"><button type="button" class="btn ghost" data-x>Huỷ</button>${ok ? `<button class="btn ${danger ? '' : 'sea'}">${esc(okLabel)}</button>` : ''}</div></form>`;
  document.body.appendChild(w);
  const close = () => w.remove();
  w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-x]')) close(); });
  w.querySelector('form').addEventListener('submit', async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const r = ok && await ok(f, w); if (r !== false) close(); });
  setTimeout(() => (w.querySelector('input,textarea,select') || w.querySelector('.sf .btn:last-child')).focus(), 30);
  return w;
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const m = document.querySelector('.modal:last-of-type'); if (m) m.remove(); } });

// ---------- GitHub ----------
async function gh(method, path, body) {
  const r = await fetch(`https://api.github.com/repos/${CFG.owner}/${CFG.repo}${path ? '/' + path : ''}`, { method, headers: { Authorization: 'Bearer ' + S.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || ('Lỗi ' + r.status)); e.status = r.status; throw e; }
  return j;
}
const b64e = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
const errText = e => e.status === 401 ? 'Mã truy cập không đúng hoặc đã hết hạn.' : e.status === 403 ? 'Mã truy cập không có quyền ghi (cần Contents: Read and write cho kho ' + CFG.repo + ').' : e.status === 404 ? 'Không thấy kho ' + CFG.owner + '/' + CFG.repo + ' hoặc mã không được cấp quyền kho này.' : e.status === 409 ? 'Nội dung vừa được người khác lưu. Tải lại rồi thử lại.' : (e.message === 'Failed to fetch' ? 'Không kết nối được GitHub. Kiểm tra mạng.' : e.message);

async function loadContent() {
  const j = await gh('GET', `contents/${CFG.file}?ref=${CFG.branch}`);
  S.sha = j.sha; S.C = JSON.parse(b64d(j.content)); S.saved = JSON.stringify(S.C);
  ['rooms', 'tickets', 'combos', 'posts', 'steps'].forEach(k => S.C[k] = S.C[k] || []);
  S.C.contact = S.C.contact || {}; S.C.settings = S.C.settings || {}; S.C.sections = S.C.sections || {};
}
const dirty = () => S.C && JSON.stringify(S.C) !== S.saved;
async function save() {
  const err = validate(); if (err) { toast(err, true); return; }
  const btn = $('saveBtn'); if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Đang lưu…'; }
  try {
    const cur = await gh('GET', `contents/${CFG.file}?ref=${CFG.branch}`);
    if (cur.sha !== S.sha) {
      if (btn) { btn.disabled = false; btn.textContent = 'Lưu thay đổi'; }
      return dlg('Nội dung vừa được lưu ở nơi khác', '<p>Có người (hoặc bạn ở máy khác) vừa lưu nội dung sau khi bạn mở trang này. Ghi đè sẽ thay bằng bản bạn đang sửa.</p>', async () => { S.sha = cur.sha; await save(); }, 'Ghi đè bằng bản của tôi', true);
    }
    const text = JSON.stringify(S.C, null, 2) + '\n';
    const r = await gh('PUT', `contents/${CFG.file}`, { message: 'Cập nhật nội dung website (quản trị)', content: b64e(new TextEncoder().encode(text)), sha: S.sha, branch: CFG.branch });
    S.sha = r.content.sha; S.saved = JSON.stringify(S.C);
    toast('Đã lưu. Website cập nhật sau khoảng 1 phút.');
  } catch (e) { toast('Không lưu được: ' + errText(e), true); }
  topState();
}
function validate() {
  const C = S.C;
  for (const r of C.rooms) if (!String(r.name || '').trim()) return 'Có căn chưa đặt tên.';
  const ids = C.tickets.map(t => t.id); if (ids.some(x => !x)) return 'Có vé chưa có mã.'; if (new Set(ids).size !== ids.length) return 'Mã vé bị trùng.';
  for (const p of C.posts) { if (!String(p.title || '').trim()) return 'Có bài viết chưa có tiêu đề.'; if (!p.slug) p.slug = slugify(p.title); }
  const sl = C.posts.map(p => p.slug); if (new Set(sl).size !== sl.length) return 'Đường dẫn (slug) bài viết bị trùng.';
  for (const c of C.combos) { if (!C.rooms.some(r => r.id === c.room)) return `Combo "${c.name}" chọn căn không còn tồn tại.`; if (!C.tickets.some(t => t.id === c.ticket)) return `Combo "${c.name}" chọn vé không còn tồn tại.`; }
  return '';
}
async function upload(file, base) {
  if (!/^image\//.test(file.type)) throw new Error('Chỉ nhận file ảnh.');
  let blob = file, ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  if (!/svg|gif/.test(file.type)) {
    const bmp = await createImageBitmap(file); const max = 1800, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
    blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', .84)); ext = 'jpg';
  }
  if (blob.size > 8e6) throw new Error('Ảnh quá lớn (trên 8 MB).');
  const path = `images/${slugify(base || file.name.replace(/\.[^.]+$/, '')) || 'anh'}-${Date.now().toString(36)}.${ext}`;
  await gh('PUT', 'contents/' + path, { message: 'Tải ảnh ' + path, content: b64e(new Uint8Array(await blob.arrayBuffer())), branch: CFG.branch });
  S.lib = null;
  return path;
}

// ---------- Đọc/ghi theo đường dẫn ----------
const getP = p => p.split('.').reduce((o, k) => o == null ? o : o[k], S.C);
function setP(p, v) { const ks = p.split('.'), last = ks.pop(); const o = ks.reduce((o, k) => o[k], S.C); o[last] = v; topState(); }

// ---------- Đăng nhập ----------
function loginView(msg) {
  app.innerHTML = `<div class="login"><div class="lcard">
    <h1><img src="../assets/logo.svg" alt="Vịnh Travel"></h1><p class="sub">Đăng nhập trang quản trị website</p>
    <form id="lf" novalidate>
      <label class="f">Mã truy cập GitHub<input id="tok" type="password" autocomplete="current-password" placeholder="github_pat_…" required></label>
      <label class="chk"><input type="checkbox" id="rem" checked> Ghi nhớ trên máy này</label>
      <div class="err" id="lerr">${esc(msg || '')}</div>
      <button class="btn" id="lbtn">Đăng nhập</button>
    </form>
    <details class="help"><summary>Cách tạo mã truy cập (làm một lần)</summary><ol>
      <li>Đăng nhập GitHub tài khoản <b>${esc(CFG.owner)}</b>, mở <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">trang tạo mã mới</a>.</li>
      <li>Đặt tên (VD: Quản trị Vịnh Travel), chọn thời hạn (VD: 1 năm).</li>
      <li>Repository access: <b>Only select repositories</b> → chọn <b>${esc(CFG.repo)}</b>.</li>
      <li>Permissions → Repository permissions → <b>Contents: Read and write</b>.</li>
      <li>Bấm <b>Generate token</b>, sao chép mã và dán vào ô trên.</li></ol>
      Không chia sẻ mã cho người khác. Trên máy dùng chung, bỏ chọn "Ghi nhớ" và nhớ Đăng xuất.</details>
    <details class="help"><summary>Kho GitHub</summary><p>${esc(CFG.owner)}/${esc(CFG.repo)} · nhánh ${esc(CFG.branch)}</p></details>
  </div></div>`;
  $('lf').addEventListener('submit', async e => {
    e.preventDefault(); const t = $('tok').value.trim(); if (!t) return $('lerr').textContent = 'Dán mã truy cập GitHub.';
    $('lbtn').disabled = true; $('lbtn').innerHTML = '<span class="spin"></span> Đang kiểm tra…';
    S.token = t;
    try {
      const repo = await gh('GET', '');
      if (repo.permissions && !repo.permissions.push) throw Object.assign(new Error(''), { status: 403 });
      await loadContent();
      try { const u = await fetch('https://api.github.com/user', { headers: { Authorization: 'Bearer ' + t } }).then(r => r.json()); S.user = u.login || ''; } catch (_) {}
      try { ($('rem').checked ? localStorage : sessionStorage).setItem('vt-admin-token', t); } catch (_) {}
      start();
    } catch (err) { S.token = ''; $('lerr').textContent = errText(err); $('lbtn').disabled = false; $('lbtn').textContent = 'Đăng nhập'; }
  });
  setTimeout(() => $('tok').focus(), 50);
}
function logout() {
  const go = () => { try { localStorage.removeItem('vt-admin-token'); sessionStorage.removeItem('vt-admin-token'); } catch (_) {} S = { token: '', user: '', C: null, sha: '', saved: '', route: 'dash', lib: null }; location.hash = ''; loginView('Đã đăng xuất.'); };
  if (dirty()) dlg('Đăng xuất?', '<p>Bạn còn thay đổi chưa lưu. Đăng xuất sẽ bỏ các thay đổi này.</p>', go, 'Bỏ thay đổi và đăng xuất', true); else go();
}

// ---------- Khung ----------
const MENU = [['dash', 'Tổng quan'], ['home', 'Trang chủ'], ['rooms', 'Căn hộ & villa'], ['tickets', 'Vé du thuyền'], ['combos', 'Combo'], ['posts', 'Bài viết'], ['images', 'Thư viện ảnh'], ['contact', 'Liên hệ & thương hiệu'], ['settings', 'Cấu hình']];
function start() {
  app.innerHTML = `<div class="shell"><aside class="side" id="side"><div class="brand"><img src="../assets/logo-ngang-white.svg" alt="${esc(S.C.brand?.name || 'Vịnh Travel')}"><small>Quản trị website</small></div><div class="who">${S.user ? '@' + esc(S.user) : 'Đã đăng nhập'}</div><nav id="nav"></nav>
    <nav style="margin-top:auto;border-top:1px solid #ffffff14"><a href="${esc(CFG.site)}" target="_blank" rel="noopener">Xem website ↗</a><a href="#" id="out">Đăng xuất</a></nav></aside>
    <div class="main"><header class="top"><button class="menu" id="menu" aria-label="Menu">☰</button><h1 id="title"></h1><span id="st"></span><button class="btn" id="saveBtn">Lưu thay đổi</button></header><div class="content" id="view"></div></div></div>`;
  $('out').onclick = e => { e.preventDefault(); logout(); };
  $('menu').onclick = () => $('side').classList.toggle('open');
  $('saveBtn').onclick = save;
  window.onhashchange = route; route();
}
function topState() {
  const d = dirty(); const s = $('st'); if (!s) return;
  s.className = d ? 'dirty' : 'saved'; s.textContent = d ? '● Chưa lưu' : '✓ Đã lưu';
  const b = $('saveBtn'); if (b) { b.disabled = !d; if (!b.querySelector('.spin')) b.textContent = 'Lưu thay đổi'; }
}
window.addEventListener('beforeunload', e => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && S.C) { e.preventDefault(); if (dirty()) save(); } });

function route() {
  const h = (location.hash || '#dash').slice(1).split('/'); S.route = h[0] || 'dash';
  const V = VIEWS[S.route] ? S.route : 'dash';
  $('nav').innerHTML = MENU.map(([k, l]) => { const n = { rooms: S.C.rooms.length, tickets: S.C.tickets.length, combos: S.C.combos.length, posts: S.C.posts.length }[k]; return `<a href="#${k}" class="${k === V ? 'on' : ''}">${l}${n != null ? `<span class="cnt">${n}</span>` : ''}</a>`; }).join('');
  const v = $('view'); v.style.animation = 'none'; v.offsetHeight; v.style.animation = '';
  const r = VIEWS[V](h[1]); $('title').textContent = r.title; v.innerHTML = r.html; r.after && r.after();
  bind(v); topState(); $('side').classList.remove('open'); scrollTo(0, 0);
}

// ---------- Trường nhập ----------
function fld(path, label, type = 'text', o = {}) {
  const v = getP(path), id = 'f_' + path.replace(/\W/g, '_');
  const hint = o.hint ? ` <small>${esc(o.hint)}</small>` : '';
  if (type === 'check') return `<label class="chk ${o.full ? 'full' : ''}"><input type="checkbox" data-b="${path}" data-t="check" ${v ? 'checked' : ''}> ${esc(label)}</label>`;
  if (type === 'textarea') return `<label class="f full" for="${id}">${esc(label)}${hint}<textarea id="${id}" data-b="${path}" rows="${o.rows || 3}">${esc(v)}</textarea></label>`;
  if (type === 'lines') return `<label class="f full" for="${id}">${esc(label)}${hint}<textarea id="${id}" data-b="${path}" data-t="lines" rows="${o.rows || 3}">${esc((v || []).join('\n'))}</textarea></label>`;
  if (type === 'select') return `<label class="f ${o.full ? 'full' : ''}" for="${id}">${esc(label)}${hint}<select id="${id}" data-b="${path}">${o.options.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  if (type === 'img') return `<div class="f ${o.full ? 'full' : ''}"><label class="f" style="margin-bottom:6px">${esc(label)}${hint}</label><div class="imgbox" data-img="${path}" data-base="${esc(o.base || '')}"></div></div>`;
  if (type === 'num') return `<label class="f ${o.full ? 'full' : ''}" for="${id}">${esc(label)}${hint}<input id="${id}" data-b="${path}" data-t="num" inputmode="numeric" value="${esc(v ?? '')}">${o.money ? `<small data-money="${path}">${money(v)}</small>` : ''}</label>`;
  return `<label class="f ${o.full ? 'full' : ''}" for="${id}">${esc(label)}${hint}<input id="${id}" type="${type === 'date' ? 'date' : 'text'}" data-b="${path}" value="${esc(v ?? '')}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}></label>`;
}
function bind(root) {
  root.querySelectorAll('[data-b]').forEach(el => {
    const ev = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      const p = el.dataset.b, t = el.dataset.t;
      const v = t === 'check' ? el.checked : t === 'num' ? (Number(String(el.value).replace(/[^\d]/g, '')) || 0) : t === 'lines' ? el.value.split('\n').map(s => s.trim()).filter(Boolean) : el.value;
      setP(p, v);
      const m = root.querySelector(`[data-money="${p}"]`); if (m) m.textContent = money(v);
      if (el.dataset.onchange) HOOK[el.dataset.onchange]?.(el);
    });
  });
  root.querySelectorAll('[data-img]').forEach(imgBox);
  root.querySelectorAll('[data-rich]').forEach(rich);
}
const HOOK = {};
function imgBox(box) {
  const p = box.dataset.img, draw = () => {
    const v = getP(p);
    box.innerHTML = (v ? `<div class="prev"><img src="${esc(src(v))}" alt=""></div><div class="row"><button type="button" class="btn ghost sm" data-a="pick">Đổi ảnh</button><button type="button" class="btn ghost sm" data-a="lib">Chọn từ thư viện</button><button type="button" class="btn danger sm" data-a="del">Bỏ ảnh</button></div>`
      : `<div class="drop" data-a="pick" tabindex="0" role="button"><b>+ Chọn ảnh</b> hoặc kéo thả vào đây<br><small>Ảnh lớn sẽ tự thu nhỏ còn 1800px</small></div><div class="row"><button type="button" class="btn ghost sm" data-a="lib">Chọn từ thư viện</button></div>`) + '<input type="file" accept="image/*" hidden>';
    const inp = box.querySelector('input[type=file]');
    box.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const a = b.dataset.a; if (a === 'pick') inp.click(); if (a === 'del') { setP(p, ''); draw(); } if (a === 'lib') libPick(path => { setP(p, path); draw(); }); });
    const dz = box.querySelector('.drop'); if (dz) { dz.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } }; dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); if (e.dataTransfer.files[0]) go(e.dataTransfer.files[0]); }; }
    inp.onchange = () => inp.files[0] && go(inp.files[0]);
  };
  const go = async f => { box.innerHTML = '<div class="drop"><span class="spin"></span> Đang tải ảnh lên…</div>'; try { const path = await upload(f, box.dataset.base || getP(p.replace(/\.[^.]+$/, '.name')) || getP(p.replace(/\.[^.]+$/, '.title'))); setP(p, path); toast('Đã tải ảnh. Nhớ bấm Lưu thay đổi.'); } catch (e) { toast('Không tải được ảnh: ' + errText(e), true); } draw(); };
  draw();
}
async function listImages() {
  if (S.lib) return S.lib;
  try { const j = await gh('GET', `contents/images?ref=${CFG.branch}`); S.lib = (Array.isArray(j) ? j : []).filter(f => f.type === 'file' && /\.(jpe?g|png|webp|gif|svg)$/i.test(f.name)).reverse(); } catch (e) { if (e.status === 404) S.lib = []; else throw e; }
  return S.lib;
}
async function libPick(cb) {
  const w = dlg('Thư viện ảnh', '<p class="note"><span class="spin"></span> Đang tải…</p>', null);
  try { const list = await listImages(); w.querySelector('.sb').innerHTML = list.length ? `<div class="lib">${list.map(f => `<button type="button" data-p="${esc(f.path)}" title="${esc(f.name)}"><img src="${esc(src(f.path))}" alt="${esc(f.name)}" loading="lazy"></button>`).join('')}</div>` : '<p class="note">Chưa có ảnh nào. Tải ảnh lên ở bất kỳ ô ảnh nào.</p>';
    w.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { cb(b.dataset.p); w.remove(); }); }
  catch (e) { w.querySelector('.sb').innerHTML = `<p class="note">${esc(errText(e))}</p>`; }
}

// ---------- Trình soạn bài viết ----------
const toEd = h => String(h || '').replace(/(src=")(images\/)/g, '$1' + RAW() + '$2');
const fromEd = h => String(h || '').split(RAW()).join('').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
function rich(box) {
  const p = box.dataset.rich;
  box.innerHTML = `<div class="ed"><div class="tb" role="toolbar" aria-label="Định dạng">
    <button type="button" data-c="bold" title="Đậm"><b>B</b></button><button type="button" data-c="italic" title="Nghiêng"><i>I</i></button><button type="button" data-c="underline" title="Gạch chân"><u>U</u></button><span class="sep"></span>
    <button type="button" data-c="h2">H2</button><button type="button" data-c="h3">H3</button><button type="button" data-c="p" title="Đoạn thường">¶</button><button type="button" data-c="quote" title="Trích dẫn">❝</button><span class="sep"></span>
    <button type="button" data-c="insertUnorderedList" title="Danh sách">• —</button><button type="button" data-c="insertOrderedList" title="Danh sách số">1.</button><button type="button" data-c="justifyCenter" title="Căn giữa">≡</button><span class="sep"></span>
    <button type="button" data-c="link">Link</button><button type="button" data-c="img">+ Ảnh</button><button type="button" data-c="yt">YouTube</button><button type="button" data-c="clear" title="Xoá định dạng">✕ Định dạng</button><span class="sep"></span><button type="button" data-c="src" title="Sửa HTML">&lt;/&gt;</button>
  </div><div class="area" contenteditable="true" aria-label="Nội dung bài viết"></div><textarea class="src" hidden aria-label="Mã HTML"></textarea><input type="file" accept="image/*" hidden></div>`;
  const area = box.querySelector('.area'), ta = box.querySelector('.src'), file = box.querySelector('input[type=file]');
  area.innerHTML = toEd(getP(p));
  let range = null;
  const keep = () => { const s = getSelection(); if (s.rangeCount && area.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange(); };
  const restore = () => { area.focus(); if (range) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); } };
  const sync = () => setP(p, fromEd(area.innerHTML));
  area.addEventListener('input', sync); area.addEventListener('keyup', keep); area.addEventListener('mouseup', keep); area.addEventListener('blur', keep);
  area.addEventListener('paste', e => { const h = e.clipboardData.getData('text/html'); if (h) { e.preventDefault(); const d = new DOMParser().parseFromString(h, 'text/html'); d.querySelectorAll('script,style,meta,link').forEach(x => x.remove()); d.body.querySelectorAll('*').forEach(x => { [...x.attributes].forEach(a => { if (!['href', 'src', 'alt'].includes(a.name)) x.removeAttribute(a.name); }); }); document.execCommand('insertHTML', false, d.body.innerHTML); sync(); } });
  ta.addEventListener('input', () => setP(p, fromEd(ta.value)));
  const ins = html => { restore(); document.execCommand('insertHTML', false, html); sync(); };
  box.querySelectorAll('[data-c]').forEach(b => {
    b.addEventListener('mousedown', e => e.preventDefault());
    b.onclick = () => {
      const c = b.dataset.c;
      if (c === 'src') { const on = ta.hidden; if (on) { ta.value = fromEd(area.innerHTML); } else { area.innerHTML = toEd(ta.value); sync(); } ta.hidden = !on; area.hidden = on; b.classList.toggle('on', on); return; }
      if (!ta.hidden) return toast('Đang ở chế độ HTML. Bấm </> để quay lại.');
      restore();
      if (['bold', 'italic', 'underline', 'insertUnorderedList', 'insertOrderedList', 'justifyCenter'].includes(c)) document.execCommand(c);
      else if (c === 'h2' || c === 'h3' || c === 'p') document.execCommand('formatBlock', false, c.toUpperCase());
      else if (c === 'quote') document.execCommand('formatBlock', false, 'BLOCKQUOTE');
      else if (c === 'clear') { document.execCommand('removeFormat'); document.execCommand('formatBlock', false, 'P'); }
      else if (c === 'link') { keep(); return dlg('Chèn liên kết', `<label class="f">Địa chỉ<input name="u" placeholder="https://…" required></label>`, f => { const u = f.u.trim(); if (!/^(https?:|mailto:|tel:|\/|#|[\w-]+\.html)/.test(u)) { toast('Địa chỉ phải bắt đầu bằng https://', true); return false; } restore(); document.execCommand('createLink', false, u); sync(); }, 'Chèn'); }
      else if (c === 'img') { keep(); return file.click(); }
      else if (c === 'yt') { keep(); return dlg('Chèn video YouTube', `<label class="f">Link video<input name="u" placeholder="https://www.youtube.com/watch?v=…" required></label>`, f => { const m = f.u.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/); if (!m) { toast('Link YouTube chưa đúng.', true); return false; } ins(`<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${m[1]}" allowfullscreen></iframe></div><p><br></p>`); }, 'Chèn'); }
      sync();
    };
  });
  file.onchange = async () => { const f = file.files[0]; if (!f) return; toast('Đang tải ảnh lên…'); try { const path = await upload(f, getP(p.replace(/\.body$/, '.title'))); ins(`<img src="${RAW() + path}" alt="">`); toast('Đã chèn ảnh.'); } catch (e) { toast('Không tải được ảnh: ' + errText(e), true); } file.value = ''; };
}

// ---------- Danh sách ----------
const TYPES = [['Studio', 'Studio'], ['1PN', '1 phòng ngủ'], ['2PN', '2 phòng ngủ'], ['3PN', '3 phòng ngủ'], ['Villa', 'Villa']];
const LISTS = {
  rooms: { title: 'Căn hộ & villa', one: 'căn', name: x => x.name, img: x => x.image, sub: x => `${x.type} · ${x.guests} khách`, price: x => money(x.price) + ' / đêm',
    make: () => ({ id: 'r' + Date.now().toString(36), type: 'Studio', name: 'Căn mới', guests: 2, feats: [], image: '', price: 700000, priceWeekend: 900000, pricePeak: 1300000, unit: '', hidden: true }),
    form: b => [`<div class="card"><h2>Thông tin</h2><div class="grid">${fld(b + '.name', 'Tên hiển thị', 'text', { full: 1 })}${fld(b + '.type', 'Loại căn', 'select', { options: TYPES })}${fld(b + '.guests', 'Số khách tối đa', 'num')}${fld(b + '.feats', 'Tiện ích nổi bật', 'lines', { hint: 'mỗi dòng một ý, nên 3 dòng' })}${fld(b + '.unit', 'Mã căn trong ERP', 'text', { hint: 'để đơn đặt chuyển đúng căn, VD ALC-01' })}</div></div>
      <div class="card"><h2>Giá mỗi đêm (khách lẻ)</h2><div class="grid">${fld(b + '.price', 'Ngày thường, thấp điểm', 'num', { money: 1 })}${fld(b + '.priceWeekend', 'Đêm thứ 6, thứ 7', 'num', { money: 1 })}${fld(b + '.pricePeak', 'Cao điểm (lễ, hè)', 'num', { money: 1, hint: 'mùa cao điểm đặt ở Cấu hình' })}</div></div>`,
      `<div class="card"><h2>Ảnh</h2>${fld(b + '.image', '', 'img')}</div><div class="card">${fld(b + '.hidden', 'Ẩn khỏi website', 'check')}</div>`] },
  tickets: { title: 'Vé du thuyền', one: 'vé', name: x => x.name, img: x => x.image, sub: x => 'Mã ' + x.id, price: x => money(x.price),
    make: () => ({ id: 'T' + Date.now().toString(36).toUpperCase().slice(-4), name: 'Tàu mới', itinerary: [], price: 1000000, image: '', hidden: true }),
    form: b => [`<div class="card"><h2>Thông tin</h2><div class="grid">${fld(b + '.name', 'Tên vé / hành trình', 'text', { full: 1 })}${fld(b + '.id', 'Mã vé', 'text', { hint: 'không trùng, VD DOL; khớp mã trong ERP' })}${fld(b + '.price', 'Giá người lớn', 'num', { money: 1 })}${fld(b + '.itinerary', 'Điểm nổi bật hành trình', 'lines', { hint: 'mỗi dòng một ý' })}</div></div>`,
      `<div class="card"><h2>Ảnh</h2>${fld(b + '.image', '', 'img', { hint: 'để trống = thẻ vé không ảnh' })}</div><div class="card">${fld(b + '.hidden', 'Ẩn khỏi website', 'check')}</div>`] },
  combos: { title: 'Combo', one: 'combo', name: x => x.name, img: x => x.image, sub: x => `${(S.C.rooms.find(r => r.id === x.room) || {}).name || '?'} · ${x.nights} đêm + ${x.qty} vé`, price: x => x.price > 0 ? money(x.price) : 'Tự tính',
    make: () => ({ id: 'c' + Date.now().toString(36), name: 'Combo mới', room: S.C.rooms[0]?.id || '', nights: 1, ticket: S.C.tickets[0]?.id || '', qty: 2, price: 0, image: '', hidden: true }),
    form: b => [`<div class="card"><h2>Thông tin</h2><div class="grid">${fld(b + '.name', 'Tên combo', 'text', { full: 1 })}${fld(b + '.room', 'Căn', 'select', { options: S.C.rooms.map(r => [r.id, r.name]) })}${fld(b + '.nights', 'Số đêm', 'num')}${fld(b + '.ticket', 'Vé tàu', 'select', { options: S.C.tickets.map(t => [t.id, t.name]) })}${fld(b + '.qty', 'Số vé', 'num')}${fld(b + '.price', 'Giá trọn gói', 'num', { money: 1, hint: '0 = tự tính theo giá phòng + vé' })}</div></div>`,
      `<div class="card"><h2>Ảnh</h2>${fld(b + '.image', '', 'img', { hint: 'tuỳ chọn' })}</div><div class="card">${fld(b + '.hidden', 'Ẩn khỏi website', 'check')}</div>`] },
  posts: { title: 'Bài viết', one: 'bài viết', name: x => x.title, img: x => x.cover, sub: x => (x.date || '').split('-').reverse().join('/'), price: () => '',
    make: () => ({ slug: '', title: 'Bài viết mới', date: today(), cover: '', excerpt: '', body: '<p></p>', hidden: true }),
    form: b => [`<div class="card"><div class="grid">${fld(b + '.title', 'Tiêu đề', 'text', { full: 1 })}${fld(b + '.slug', 'Đường dẫn (slug)', 'text', { hint: 'để trống sẽ tự tạo từ tiêu đề', ph: 'kinh-nghiem-…' })}${fld(b + '.date', 'Ngày đăng', 'date')}${fld(b + '.excerpt', 'Mô tả ngắn', 'textarea', { hint: 'hiện ở thẻ bài viết, 1–2 câu', rows: 2 })}</div></div>
      <div class="card"><h2>Nội dung</h2><div data-rich="${b}.body"></div></div>`,
      `<div class="card"><h2>Ảnh bìa</h2>${fld(b + '.cover', '', 'img')}</div><div class="card">${fld(b + '.hidden', 'Ẩn khỏi website (bản nháp)', 'check')}<p class="note" id="postLink"></p></div>`] }
};
function listView(k, sub) {
  const L = LISTS[k], arr = S.C[k];
  if (sub != null && sub !== '') {
    const i = +sub; const x = arr[i]; if (!x) { location.hash = k; return { title: L.title, html: '' }; }
    const [left, right] = L.form(`${k}.${i}`);
    return { title: (L.name(x) || 'Sửa ' + L.one), html: `<p style="margin:0 0 14px"><a href="#${k}">← ${esc(L.title)}</a></p><div class="two"><div>${left}</div><div style="position:sticky;top:76px">${right}<button class="btn sea" style="width:100%" onclick="location.hash='${k}'">Xong, về danh sách</button><p class="note" style="margin-top:10px">Thay đổi được giữ tạm. Bấm <b>Lưu thay đổi</b> ở góc trên để đưa lên website.</p></div></div>`,
      after: () => { if (k === 'posts') { const t = document.querySelector(`[data-b="posts.${i}.title"]`), s = document.querySelector(`[data-b="posts.${i}.slug"]`); const pl = () => { const sl = x.slug || slugify(t.value); $('postLink').innerHTML = `Địa chỉ: <a href="${esc(CFG.site)}bai-viet.html?p=${encodeURIComponent(sl)}" target="_blank" rel="noopener">bai-viet.html?p=${esc(sl)}</a>`; }; let touched = !!x.slug; t.addEventListener('input', () => { if (!touched) { x.slug = slugify(t.value); s.value = x.slug; topState(); } pl(); }); s.addEventListener('input', () => { touched = true; pl(); }); pl(); }
        document.querySelectorAll(`[data-b="${k}.${i}.name"],[data-b="${k}.${i}.title"]`).forEach(el => el.addEventListener('input', () => $('title').textContent = el.value)); } };
  }
  const rows = arr.map((x, i) => `<tr><td>${L.img(x) ? `<img class="thumb" src="${esc(src(L.img(x)))}" alt="" loading="lazy">` : '<span class="thumb"></span>'}</td><td><a href="#${k}/${i}" style="font-weight:600;text-decoration:none">${esc(L.name(x))}</a><br><span class="note">${esc(L.sub(x))}</span></td><td class="n">${esc(L.price(x))}</td><td>${x.hidden ? '<span class="b off">Đang ẩn</span>' : '<span class="b on">Hiển thị</span>'}</td>
    <td><div class="acts"><a class="btn ghost sm" href="#${k}/${i}">Sửa</a><button class="btn ghost sm" data-l="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Lên">↑</button><button class="btn ghost sm" data-l="down" data-i="${i}" ${i === arr.length - 1 ? 'disabled' : ''} aria-label="Xuống">↓</button><button class="btn ghost sm" data-l="vis" data-i="${i}">${x.hidden ? 'Hiện' : 'Ẩn'}</button><button class="btn danger sm" data-l="del" data-i="${i}">Xoá</button></div></td></tr>`).join('');
  return { title: L.title, html: `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap"><p class="note" style="margin:0">Thứ tự trong danh sách là thứ tự hiện trên website. Mục mới tạo ở trạng thái ẩn cho tới khi bạn bỏ chọn "Ẩn".</p><button class="btn sea" data-l="add">+ Thêm ${esc(L.one)}</button></div>
    ${arr.length ? `<div class="tw"><table><thead><tr><th style="width:90px">Ảnh</th><th>Tên</th><th class="n" style="text-align:right">Giá</th><th>Trạng thái</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="card note">Chưa có ${esc(L.one)} nào.</div>`}`,
    after: () => $('view').querySelectorAll('[data-l]').forEach(b => b.onclick = () => {
      const i = +b.dataset.i, a = b.dataset.l;
      if (a === 'add') { arr.push(L.make()); topState(); location.hash = k + '/' + (arr.length - 1); return; }
      if (a === 'up' || a === 'down') { const j = a === 'up' ? i - 1 : i + 1; [arr[i], arr[j]] = [arr[j], arr[i]]; }
      if (a === 'vis') arr[i].hidden = !arr[i].hidden;
      if (a === 'del') { const used = k === 'rooms' ? S.C.combos.filter(c => c.room === arr[i].id) : k === 'tickets' ? S.C.combos.filter(c => c.ticket === arr[i].id) : [];
        return dlg('Xoá ' + L.one + '?', `<p>Xoá <b>${esc(L.name(arr[i]))}</b>?${used.length ? ` Đang được dùng trong ${used.length} combo — hãy sửa các combo đó.` : ''} Bạn vẫn có thể huỷ bằng cách không bấm Lưu và tải lại trang.</p>`, () => { arr.splice(i, 1); topState(); route(); }, 'Xoá', true); }
      topState(); route();
    }) };
}

// ---------- Màn hình ----------
const VIEWS = {
  dash: () => {
    const C = S.C, c = C.contact, missing = ['hotline', 'email', 'address'].filter(k => !c[k]);
    return { title: 'Tổng quan', html: `<div class="kpis">${[['rooms', 'Căn hộ & villa'], ['tickets', 'Vé du thuyền'], ['combos', 'Combo'], ['posts', 'Bài viết']].map(([k, l]) => `<a class="kpi" href="#${k}"><small>${l}</small><b>${C[k].filter(x => !x.hidden).length}</b><small>${C[k].filter(x => x.hidden).length} đang ẩn</small></a>`).join('')}</div>
      ${missing.length ? `<div class="card" style="border-left:4px solid var(--coral)"><b>Còn thiếu thông tin liên hệ:</b> ${missing.map(k => ({ hotline: 'hotline', email: 'email', address: 'địa chỉ' })[k]).join(', ')}. <a href="#contact">Cập nhật ngay</a></div>` : ''}
      ${!C.settings.orderEndpoint ? `<div class="card" style="border-left:4px solid var(--coral)"><b>Form đặt chưa nối nơi nhận đơn.</b> Dán địa chỉ Google Apps Script ở <a href="#settings">Cấu hình</a> để nhận yêu cầu đặt của khách.</div>` : ''}
      <div class="two"><div class="card"><h2>Lần lưu gần đây</h2><div id="hist" class="note"><span class="spin"></span> Đang tải…</div></div>
      <div class="card"><h2>Cách dùng</h2><ol style="padding-left:18px;margin:0" class="note"><li>Chọn mục bên trái, sửa chữ, giá, ảnh.</li><li>Ảnh tải lên ngay khi chọn.</li><li>Bấm <b>Lưu thay đổi</b> (hoặc Ctrl+S).</li><li>Website cập nhật sau khoảng 1 phút. Tải lại trang web để xem.</li></ol><p><a class="btn ghost" href="${esc(CFG.site)}" target="_blank" rel="noopener">Mở website ↗</a></p></div></div>`,
      after: async () => { try { const cs = await gh('GET', `commits?path=${encodeURIComponent(CFG.file)}&sha=${CFG.branch}&per_page=6`); $('hist').innerHTML = cs.length ? `<div class="tw"><table><tbody>${cs.map(x => `<tr><td>${esc(new Date(x.commit.author.date).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }))}</td><td>${esc(x.commit.message.split('\n')[0])}</td><td class="note">${esc(x.author?.login || x.commit.author.name)}</td></tr>`).join('')}</tbody></table></div>` : 'Chưa có lần lưu nào.'; } catch (e) { $('hist').textContent = errText(e); } } };
  },
  home: () => ({ title: 'Trang chủ', html: `<div class="two"><div>
      <div class="card"><h2>Banner đầu trang</h2><div class="grid">${fld('hero.title', 'Tiêu đề lớn', 'text', { full: 1 })}${fld('hero.text', 'Đoạn giới thiệu', 'textarea', { rows: 3 })}${fld('hero.ctaPrimary', 'Nút chính')}${fld('hero.ctaSecondary', 'Nút phụ')}</div></div>
      <div class="card"><h2>Tiêu đề các mục</h2><div class="grid">${[['rooms', 'Căn hộ'], ['ship', 'Vé tàu'], ['combo', 'Combo'], ['posts', 'Cẩm nang'], ['book', 'Form đặt']].map(([k, l]) => fld(`sections.${k}Title`, 'Mục ' + l + ' — tiêu đề', 'text', { full: 1 }) + fld(`sections.${k}Text`, 'Mục ' + l + ' — mô tả', 'textarea', { rows: 2 })).join('')}</div></div>
      <div class="card"><h2>Các bước đặt</h2><div id="steps"></div><button class="btn ghost sm" id="addStep">+ Thêm bước</button></div>
    </div><div style="position:sticky;top:76px"><div class="card"><h2>Ảnh banner</h2>${fld('hero.image', '', 'img', { base: 'banner', hint: 'để trống = dùng tranh vịnh có hiệu ứng sóng, tàu' })}<p class="note">Ảnh ngang, rộng tối thiểu 1600px. Chữ hiện bên trái ảnh nên chọn ảnh có khoảng trống bên trái.</p></div></div></div>`,
    after: () => { const draw = () => { $('steps').innerHTML = S.C.steps.map((s, i) => `<div class="grid" style="margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid var(--line)">${fld(`steps.${i}.title`, 'Bước ' + (i + 1))}${fld(`steps.${i}.text`, 'Mô tả', 'textarea', { rows: 2 })}<div><button class="btn danger sm" data-rs="${i}">Xoá bước</button></div></div>`).join(''); bind($('steps')); $('steps').querySelectorAll('[data-rs]').forEach(b => b.onclick = () => { S.C.steps.splice(+b.dataset.rs, 1); topState(); draw(); }); };
      draw(); $('addStep').onclick = () => { S.C.steps.push({ title: 'Bước mới', text: '' }); topState(); draw(); }; } }),
  rooms: s => listView('rooms', s), tickets: s => listView('tickets', s), combos: s => listView('combos', s), posts: s => listView('posts', s),
  images: () => ({ title: 'Thư viện ảnh', html: `<div class="card"><div class="drop" id="bulk" tabindex="0" role="button"><b>+ Tải nhiều ảnh</b> hoặc kéo thả vào đây</div><input type="file" id="bulkIn" accept="image/*" multiple hidden><p class="note">Ảnh dùng chung cho mọi mục. Bấm vào ảnh để sao chép đường dẫn.</p></div><div class="card"><div id="libv" class="note"><span class="spin"></span> Đang tải…</div></div>`,
    after: async () => {
      const draw = async () => { try { const l = await listImages(); $('libv').innerHTML = l.length ? `<div class="lib">${l.map(f => `<button type="button" data-p="${esc(f.path)}" title="${esc(f.name)}"><img src="${esc(src(f.path))}" alt="${esc(f.name)}" loading="lazy"></button>`).join('')}</div>` : 'Chưa có ảnh.'; $('libv').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { navigator.clipboard?.writeText(b.dataset.p).then(() => toast('Đã chép: ' + b.dataset.p), () => toast(b.dataset.p)); }); } catch (e) { $('libv').textContent = errText(e); } };
      const up = async files => { for (const f of files) { toast('Đang tải ' + f.name + '…'); try { await upload(f); } catch (e) { toast(f.name + ': ' + errText(e), true); } } toast('Đã tải xong.'); draw(); };
      $('bulk').onclick = () => $('bulkIn').click(); $('bulk').onkeydown = e => { if (e.key === 'Enter') $('bulkIn').click(); }; $('bulkIn').onchange = () => up([...$('bulkIn').files]);
      $('bulk').ondragover = e => { e.preventDefault(); $('bulk').classList.add('over'); }; $('bulk').ondragleave = () => $('bulk').classList.remove('over'); $('bulk').ondrop = e => { e.preventDefault(); $('bulk').classList.remove('over'); up([...e.dataTransfer.files]); };
      draw(); } }),
  contact: () => ({ title: 'Liên hệ & thương hiệu', html: `<div class="card"><h2>Thương hiệu</h2><div class="grid">${fld('brand.name', 'Tên thương hiệu')}${fld('brand.company', 'Tên công ty')}${fld('brand.about', 'Giới thiệu ngắn (chân trang)', 'textarea', { rows: 2 })}</div></div>
    <div class="card"><h2>Liên hệ</h2><div class="grid">${fld('contact.hotline', 'Hotline', 'text', { ph: '0901 234 567' })}${fld('contact.zalo', 'Zalo', 'text')}${fld('contact.email', 'Email', 'text', { ph: 'lienhe@vinhtravel.vn' })}${fld('contact.facebook', 'Facebook (link https://…)', 'text')}${fld('contact.address', 'Địa chỉ', 'textarea', { rows: 2 })}</div></div>` }),
  settings: () => ({ title: 'Cấu hình', html: `<div class="card"><h2>Giá & mùa</h2><div class="grid">${fld('settings.peak', 'Mùa cao điểm', 'textarea', { rows: 5, hint: 'mỗi dòng một khoảng ngày/tháng, VD 24/12-01/01' })}</div><p class="note">Đêm thứ 6, thứ 7 dùng giá cuối tuần; ngày trong mùa cao điểm dùng giá cao điểm của từng căn.</p></div>
    <div class="card"><h2>Nhận đơn đặt</h2><div class="grid">${fld('settings.orderEndpoint', 'Địa chỉ nhận đơn (Google Apps Script hoặc Formspree)', 'text', { full: 1, ph: 'https://script.google.com/macros/s/…/exec' })}</div><p class="note">Hướng dẫn tạo ở README của kho, mục "Bước 1".</p></div>
    <div class="card"><h2>Sao lưu</h2><p class="note">GitHub lưu lịch sử mọi lần lưu. Bạn cũng có thể tải bản sao nội dung về máy.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="bk">Tải bản sao lưu (JSON)</button><label class="btn ghost">Khôi phục từ file<input type="file" id="rs" accept=".json" hidden></label><a class="btn ghost" href="https://github.com/${esc(CFG.owner)}/${esc(CFG.repo)}/commits/${esc(CFG.branch)}/${esc(CFG.file)}" target="_blank" rel="noopener">Lịch sử trên GitHub ↗</a></div></div>
    <div class="card"><h2>Kho GitHub</h2><p class="note">${esc(CFG.owner)}/${esc(CFG.repo)} · nhánh ${esc(CFG.branch)} · ${esc(CFG.file)}</p></div>`,
    after: () => {
      $('bk').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S.C, null, 2)], { type: 'application/json' })); a.download = 'vinhtravel-noi-dung-' + today() + '.json'; a.click(); };
      $('rs').onchange = () => { const f = $('rs').files[0]; if (!f) return; f.text().then(t => { try { const d = JSON.parse(t); if (!d.hero || !d.rooms) throw 0; dlg('Khôi phục nội dung?', '<p>Nội dung đang sửa sẽ được thay bằng file này. Bấm Lưu thay đổi sau đó để đưa lên website.</p>', () => { S.C = d; topState(); route(); toast('Đã nạp file. Kiểm tra rồi bấm Lưu.'); }, 'Khôi phục', true); } catch (_) { toast('File không đúng định dạng.', true); } }); };
    } })
};

// ---------- Khởi động ----------
(async () => {
  let t = ''; try { t = sessionStorage.getItem('vt-admin-token') || localStorage.getItem('vt-admin-token') || ''; } catch (_) {}
  if (!t) return loginView();
  app.innerHTML = '<div class="login"><div class="lcard"><span class="spin"></span> Đang mở trang quản trị…</div></div>';
  S.token = t;
  try { await loadContent(); try { const u = await fetch('https://api.github.com/user', { headers: { Authorization: 'Bearer ' + t } }).then(r => r.json()); S.user = u.login || ''; } catch (_) {} start(); }
  catch (e) { S.token = ''; loginView(errText(e)); }
})();
})();
