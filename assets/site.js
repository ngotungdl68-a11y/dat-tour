/* Vịnh Travel — hàm dùng chung cho trang chủ và trang bài viết. Nội dung đọc từ content/site.json (sửa trong /admin). */
(function (W) {
  'use strict';
  document.documentElement.classList.add('js');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => Math.round(Number(n) || 0).toLocaleString('vi-VN');
  const vnd = n => money(n) + ' ₫';
  const D = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (s, n) => new Date(D(s) + n * 864e5).toISOString().slice(0, 10);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const fmtD = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
  const dow = s => new Date(D(s)).getUTCDay();
  // Mùa cao điểm: mỗi dòng "dd/mm-dd/mm"; khoảng vắt qua năm mới vẫn đúng (24/12-01/01).
  function peaks(text) {
    return String(text || '').split(/\n|;/).map(l => l.match(/(\d{1,2})\/(\d{1,2})\s*-\s*(\d{1,2})\/(\d{1,2})/)).filter(Boolean)
      .map(m => [m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'), m[4].padStart(2, '0') + '-' + m[3].padStart(2, '0')]);
  }
  const isPeak = (s, P) => { const md = s.slice(5); return P.some(([a, b]) => a <= b ? md >= a && md <= b : md >= a || md <= b); };
  const isWeekend = s => { const w = dow(s); return w === 5 || w === 6; };
  const nightPrice = (room, d, P) => isPeak(d, P) ? (room.pricePeak || room.price) : isWeekend(d) ? (room.priceWeekend || room.price) : room.price;
  function quote(room, from, to, P) { const n = []; for (let d = from; d < to; d = addDays(d, 1)) n.push({ d, p: Number(nightPrice(room, d, P)) || 0 }); return { nights: n, total: n.reduce((s, x) => s + x.p, 0) }; }
  const img = p => !p ? '' : /^(https?:|data:)/.test(p) ? p : (W.VT_BASE || '') + p.replace(/^\/+/, '');

  // Chỉ giữ thẻ an toàn trong bài viết (nội dung do quản trị soạn).
  const OK = { P: 1, BR: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, A: 1, IMG: 1, BLOCKQUOTE: 1, SPAN: 1, DIV: 1, FIGURE: 1, FIGCAPTION: 1, IFRAME: 1, HR: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1 };
  function sanitize(html) {
    const doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html');
    const walk = el => { [...el.children].forEach(c => {
      if (!OK[c.tagName]) { c.replaceWith(...c.childNodes); return walk(el); }
      [...c.attributes].forEach(a => { const n = a.name.toLowerCase(); const keep = (n === 'href' && /^(https?:|mailto:|tel:|#|\/|[\w-]+\.html)/i.test(a.value)) || (n === 'src' && (c.tagName !== 'IFRAME' ? /^(https?:|images\/|\/|data:image\/)/i.test(a.value) : /^https:\/\/www\.youtube(-nocookie)?\.com\/embed\//.test(a.value))) || ['alt', 'title', 'class', 'colspan', 'rowspan'].includes(n) || (n === 'style' && c.tagName !== 'IFRAME' && /^(color|text-align):[^;]{1,40};?$/.test(a.value.trim())) || (c.tagName === 'IFRAME' && ['allowfullscreen', 'allow'].includes(n));
        if (!keep) c.removeAttribute(a.name); });
      if (c.tagName === 'A') { c.setAttribute('rel', 'noopener'); if (/^https?:/.test(c.getAttribute('href') || '')) c.setAttribute('target', '_blank'); }
      if (c.tagName === 'IMG') { c.setAttribute('loading', 'lazy'); const s = c.getAttribute('src'); if (s && !/^(https?:|data:|\/)/.test(s)) c.setAttribute('src', img(s)); }
      if (c.tagName === 'IFRAME' && !c.getAttribute('src')) c.remove();
      walk(c); }); };
    walk(doc.body.firstChild);
    return doc.body.firstChild.innerHTML;
  }

  async function load() {
    try { const r = await fetch((W.VT_BASE || '') + 'content/site.json?v=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw 0; return await r.json(); }
    catch (_) { return null; }
  }

  // Ảnh minh họa khi chưa có ảnh thật
  const SKY = ['#f6c6a3', '#f3d9b0', '#e9cfb9', '#f1c9b4', '#f4d4a8', '#f7cdb8'];
  function roomArt(type, i) {
    const bed = { 'Studio': 1, '1PN': 1, '2PN': 2, '3PN': 3, 'Villa': 4 }[type] || 2;
    const beds = Array.from({ length: bed }, (_, k) => `<rect x="${60 + k * (180 / bed)}" y="118" width="${180 / bed - 14}" height="22" rx="6" fill="#fffaf3"/><rect x="${60 + k * (180 / bed)}" y="110" width="${(180 / bed - 14) * .4}" height="12" rx="4" fill="#f5ead9"/>`).join('');
    return `<svg viewBox="0 0 300 170" aria-hidden="true" preserveAspectRatio="xMidYMid slice"><rect width="300" height="170" fill="${SKY[i % 6]}"/><circle cx="${210 + i * 8}" cy="58" r="22" fill="#ff8f62"/>
    <path d="M0 96c20-40 34-62 52-62s18 30 30 30 16-46 40-46 30 50 44 78z" fill="#79aaa9"/><path d="M150 96c14-30 26-50 42-50s18 22 28 22 14-34 34-34 30 40 46 62z" fill="#4f8c8e"/>
    <rect y="94" width="300" height="76" fill="#2c7680"/><rect x="40" y="100" width="220" height="70" fill="#0d4a54" opacity=".92"/><rect x="40" y="100" width="220" height="6" fill="#f5ead9"/>${beds}
    <rect x="${type === 'Villa' ? 250 : 262}" y="${type === 'Villa' ? 112 : 126}" width="${type === 'Villa' ? 30 : 8}" height="${type === 'Villa' ? 18 : 30}" rx="3" fill="${type === 'Villa' ? '#7fd0d6' : '#e0b98a'}"/></svg>`;
  }
  function coverArt(i) {
    return `<svg viewBox="0 0 400 225" aria-hidden="true" preserveAspectRatio="xMidYMid slice"><rect width="400" height="225" fill="${SKY[(i + 2) % 6]}"/><circle cx="${90 + i * 60 % 240}" cy="70" r="26" fill="#ff8f62"/>
    <path d="M0 150c24-60 40-90 62-90s22 40 36 40 20-64 48-64 36 70 52 114z" fill="#6aa2a3"/><path d="M180 150c18-46 32-72 52-72s22 30 34 30 18-48 42-48 36 56 92 90z" fill="#2f7a80"/>
    <rect y="148" width="400" height="77" fill="#1f6670"/><path d="M40 180h90M200 200h120M260 172h70" stroke="#cfe9e6" stroke-width="3" stroke-linecap="round" opacity=".5"/></svg>`;
  }
  const pic = (src, alt, fallback) => src ? `<img src="${esc(img(src))}" alt="${esc(alt)}" loading="lazy">` : fallback;

  function reveal(root) {
    const els = (root || document).querySelectorAll('.rv:not(.in),.rv-l:not(.in)');
    if (!('IntersectionObserver' in W) || matchMedia('(prefers-reduced-motion:reduce)').matches) { els.forEach(e => e.classList.add('in')); return; }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    els.forEach(e => io.observe(e));
  }
  function nav() {
    const n = document.querySelector('.nav'); if (!n) return;
    const on = () => n.classList.toggle('scrolled', scrollY > 12); on(); addEventListener('scroll', on, { passive: true });
  }
  function footer(C) {
    const c = C.contact || {}, v = x => x ? `<b>${esc(x)}</b>` : '<span style="opacity:.6">(chưa cập nhật)</span>';
    const tel = (c.hotline || '').replace(/[^\d+]/g, '');
    return `<svg class="wave" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0h1200v20c-120 26-240 26-360 8S600 0 480 16 240 46 120 30 0 14 0 14z" fill="currentColor"/></svg>
    <div class="wrap"><div class="g">
      <div><img class="flogo" src="${W.VT_BASE || ''}assets/logo-ngang-white.svg" alt="${esc(C.brand.name)}" width="185" height="56"><p>${esc(C.brand.about)}</p></div>
      <div><h3>Liên hệ</h3><p>Hotline: ${tel ? `<a href="tel:${esc(tel)}"><b>${esc(c.hotline)}</b></a>` : v('')}</p><p>Zalo: ${v(c.zalo)}</p><p>Email: ${c.email ? `<a href="mailto:${esc(c.email)}"><b>${esc(c.email)}</b></a>` : v('')}</p><p>Địa chỉ: ${v(c.address)}</p>${c.facebook && /^https:/.test(c.facebook) ? `<p><a href="${esc(c.facebook)}" target="_blank" rel="noopener">Facebook</a></p>` : ''}</div>
      <div><h3>Khám phá</h3><p><a href="${W.VT_BASE || ''}index.html#phong">Căn hộ, homestay, villa</a></p><p><a href="${W.VT_BASE || ''}index.html#tau">Vé du thuyền</a></p><p><a href="${W.VT_BASE || ''}index.html#combo">Combo phòng + tàu</a></p><p><a href="${W.VT_BASE || ''}index.html#cam-nang">Cẩm nang du lịch</a></p></div>
      <div><h3>Nội bộ</h3><p><a href="${W.VT_BASE || ''}admin/">Quản trị website</a></p><p><a href="https://erp.vinhtravel.vn/">NESTAR ERP (nhân viên đăng nhập)</a></p></div>
    </div><small>© ${today().slice(0, 4)} ${esc(C.brand.company)}. Giá và hình ảnh trên trang có thể thay đổi theo thời điểm.</small></div>`;
  }
  // Ô ngày: hiện chữ ngày gọn, căn giữa đều trên mọi máy (iPhone Safari hay lệch); ô chọn ngày thật nằm trong suốt bên trên.
  const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dLabel = v => v ? WD[dow(v)] + ', ' + fmtD(v) : 'Chọn ngày';
  function enhanceDates(root) {
    (root || document).querySelectorAll('input[type=date]:not([data-dt])').forEach(inp => {
      inp.dataset.dt = '1';
      const box = document.createElement('span'); box.className = 'dt';
      const shown = document.createElement('span'); shown.className = 'dv'; shown.setAttribute('aria-hidden', 'true');
      inp.parentNode.insertBefore(box, inp); box.appendChild(inp); box.appendChild(shown);
      const upd = () => { shown.textContent = dLabel(inp.value); shown.classList.toggle('ph', !inp.value); };
      inp.addEventListener('input', upd); inp.addEventListener('change', upd);
      inp.addEventListener('click', () => { try { inp.showPicker && inp.showPicker(); } catch (_) {} });
      inp._dt = upd; upd();
    });
  }
  const syncDates = () => document.querySelectorAll('input[data-dt]').forEach(i => i._dt && i._dt());
  W.VT = { enhanceDates, syncDates, esc, money, vnd, addDays, today, fmtD, peaks, isPeak, isWeekend, nightPrice, quote, img, sanitize, load, roomArt, coverArt, pic, reveal, nav, footer };
})(window);
