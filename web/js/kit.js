// Shared browser kit for Mineral Editorial calculation studies (zero external dependencies)

export const COL = {
  teal: '#1A6B6D', terra: '#C0553A', ochre: '#B58129', sage: '#4B7957', indigo: '#445B7E',
  tealS: '#D6E7E6', terraS: '#F2DDD6', ochreS: '#F2E7CF', sageS: '#DCE8DE', indigoS: '#DCE2EC',
  ink: '#1F272D', ink2: '#4C5760', muted: '#6C767E', line: '#D3CEC2', line2: '#B8B2A4', slate: '#2A343B',
};

export const fmt = {
  n: (x, d = 0) => (x == null || !isFinite(x)) ? '—' : x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }),
  in: (x, d = 0) => (x == null || !isFinite(x)) ? '—' : x.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }),
  rs: (x) => (x == null || !isFinite(x)) ? '—' : (x < 0 ? '−₹' : '₹') + Math.round(Math.abs(x)).toLocaleString('en-IN'),
  cr: (x, d = 1) => (x == null || !isFinite(x)) ? '—' : (x < 0 ? '−₹' : '₹') + (Math.abs(x) / 1e7).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }) + ' cr',
  usd: (x, d = 0) => (x == null || !isFinite(x)) ? '—' : (x < 0 ? '−$' : '$') + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }),
  eur: (x, d = 0) => (x == null || !isFinite(x)) ? '—' : (x < 0 ? '−€' : '€') + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }),
  pct: (x, d = 0) => (x == null || !isFinite(x)) ? '—' : (x * 100).toFixed(d) + '%',
  min: (x) => {
    if (x == null || !isFinite(x)) return '—';
    const m = Math.round(x);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
  },
};

let tipEl;
export function tip(html, ev) {
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.id = 'tip'; document.body.appendChild(tipEl); }
  if (!html) { tipEl.style.display = 'none'; return; }
  tipEl.innerHTML = html;
  tipEl.style.display = 'block';
  const x = Math.min(ev.clientX + 14, innerWidth - tipEl.offsetWidth - 8);
  const y = Math.min(ev.clientY + 14, innerHeight - tipEl.offsetHeight - 8);
  tipEl.style.left = Math.max(8, x) + 'px';
  tipEl.style.top = Math.max(8, y) + 'px';
}

export function hover(el, html) {
  el.addEventListener('mousemove', (e) => tip(typeof html === 'function' ? html() : html, e));
  el.addEventListener('mouseleave', () => tip(null));
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

export function text(parent, x, y, s, attrs = {}) {
  const t = svg('text', { x, y, ...attrs }, parent);
  t.textContent = s;
  return t;
}

export function scale(d0, d1, r0, r1) {
  const f = (x) => r0 + ((x - d0) / (d1 - d0 || 1)) * (r1 - r0);
  f.inv = (y) => d0 + ((y - r0) / (r1 - r0 || 1)) * (d1 - d0);
  return f;
}

export function nice(max) {
  if (!(max > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(max))), m = max / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

export function ticks(max, n = 5) {
  const t = nice(max / n);
  const out = [];
  for (let v = 0; v <= max + 1e-9; v += t) out.push(v);
  return out;
}

export function clear(el) {
  while (el && el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function renderChrome({ brandMain, brandSub, repo, tabs, active, footerHtml }) {
  const mast = document.querySelector('.mast .in');
  if (mast) {
    const navHtml = tabs.map(([key, href, label]) =>
      `<a href="${href}" ${active === key ? 'class="on"' : ''}>${label}</a>`
    ).join('');
    mast.innerHTML = `<a class="brand" href="index.html">${brandMain} <span>${brandSub}</span></a>` +
      `<nav class="nav">${navHtml}</nav>` +
      `<a class="gh" href="${repo}">Source on GitHub ↗</a>`;
  }
  const f = document.querySelector('footer .in');
  if (f && footerHtml) f.innerHTML = footerHtml;
}

export function hBars(host, rows, { W = 460, left = 165, unit = (x) => fmt.n(x, 1), max } = {}) {
  const rowH = 30, H = rows.length * rowH + 8;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart' });
  const mx = max ?? Math.max(1e-9, ...rows.map((r) => r[1] || 0));
  const x = scale(0, mx * 1.18, left, W - 12);
  rows.forEach(([label, val, col, tipText], i) => {
    const y = 4 + i * rowH;
    text(s, left - 8, y + 18, label, { 'text-anchor': 'end' });
    if (val == null) { text(s, left + 4, y + 18, 'n/a', { class: 'lbl', fill: COL.muted }); return; }
    const b = svg('rect', { x: left, y: y + 5, width: Math.max(2, x(val) - left), height: rowH - 10, rx: 3, fill: col }, s);
    text(s, x(val) + 6, y + 19, unit(val), { class: 'lbl' });
    if (tipText) hover(b, tipText);
  });
  host.appendChild(s);
  return s;
}
