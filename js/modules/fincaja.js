// Finanzas · Caja y Movimientos: copia exacta de la caja personal (caja-personal.html / web de Lovable).
// Datos: la tarea diaria «Caja personal diaria» deja «PABE caja personal (datos).json» en el Drive personal (junto a la hoja).
// El primer aparato que lo ve más nuevo lo copia a la nube (kvs «ui:finc-caja» y «ui:finc-movs») y llega a todos los demás.
// Así el móvil, la tablet y el ordenador ven siempre lo mismo que la web.
import { uiPrefs, tags, on } from '../store.js';
import { fitPop } from '../ui.js';
import { drive } from '../drive.js';
import { renderAnio as pintaAnio, renderNominas as pintaNominas } from './finanio.js';

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'], MESL = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'], DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const nf = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
const eur = (v, s) => (v < -0.5 ? '−' : (s && v > 0.5 ? '+' : '')) + nf.format(Math.abs(Math.round(v))) + ' €';
const nf2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
const eur2 = v => (v < 0 ? '−' : '') + nf2.format(Math.abs(v)) + ' €';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const lab = d => d.getDate() + ' ' + MES[d.getMonth()];
const norm = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const SC = 'Sin clasificar';
const keyOf = e => e.d + '|' + e.t + '|' + Math.round(e.v * 100);

let H = {}; // hooks de finanzas.js: ensureTag, oldMovs, saveOld, go
export function setup(hooks) { H = hooks; }

/* ---------- datos (con las correcciones de etiqueta hechas en PABE) ---------- */
const ovr = () => uiPrefs.get('fin-ovr')?.map || {};
function fix(e) { const o = ovr()[keyOf(e)]; return o ? { ...e, c: o.c || e.c, s: o.s || e.s, ovr: 1 } : e; }
export const cajaData = () => { const D = uiPrefs.get('finc-caja'); return D?.ev ? { ...D, ev: D.ev.map(fix) } : null; };
// movs llega compacto (S = textos, E = [fecha, texto, importe, categoría, subcategoría, real, fuente, clave, recurrente])
let mCache = { u: -1 };
function movsRaw() { const M = uiPrefs.get('finc-movs'); if (!M) return null; if (M.ev) return M; if (!M.E) return null;
  if (mCache.u !== M.updated) mCache = { u: M.updated, v: { hoy: M.hoy, fin: M.fin, fuente: M.fuente, sal: M.sal, ev: M.E.map(a => ({ d: a[0], t: M.S[a[1]], v: a[2], c: M.S[a[3]], s: M.S[a[4]], r: !!a[5], f: M.S[a[6]], k: M.S[a[7]], q: a[8] })) } };
  return mCache.v; }
export const movsData = () => { const M = movsRaw(); return M ? { ...M, ev: M.ev.map(fix) } : null; };

/* ---------- chips = etiquetas PABE (sistemas «Categoría» y «Subcategoría» de Finanzas) ---------- */
let seeded = '';
function seedTags(evs) {
  const sig = evs.length + ':' + evs.map(e => e.c + e.s).join('').length; if (seeded === sig) return; seeded = sig;
  const seen = new Set();
  for (const e of evs) { if (e.c && e.c !== SC && !seen.has('c' + e.c)) { seen.add('c' + e.c); H.ensureTag?.('cat', e.c); } if (e.s && e.s !== SC && e.s !== e.c && !seen.has('s' + e.s)) { seen.add('s' + e.s); H.ensureTag?.('sub', e.s); } }
}
const color = (sys, name) => { if (name === SC) return '#E2A400'; const t = tags.list(sys).find(x => norm(x.nombre) === norm(name)); return t?.color || '#8B8B94'; };
const chips = e => '<a href="#" class="tb-tag fcj-ch" style="--c:' + color('fin-cat', e.c) + '" data-c="' + esc(e.c) + '">' + esc(e.c) + '</a>' + (e.s && e.s !== e.c ? '<a href="#" class="tb-tag fcj-ch" style="--c:' + color('fin-sub', e.s) + '" data-c="' + esc(e.c) + '" data-s="' + esc(e.s) + '">' + esc(e.s) + '</a>' : '');
const editBtn = (e, i) => '<button class="fcj-ed" data-ed="' + i + '" title="Cambiar categoría" aria-label="Cambiar categoría">✎</button>';

/* ================= CAJA ================= */
export function renderCaja(el) {
  const D = cajaData();
  if (!D) { el.innerHTML = '<div class="fcj"><p class="sub">Aún no han llegado los datos de la caja. Se cargan solos cada mañana desde tu hoja de Finanzas.</p></div>'; return; }
  seedTags(D.ev);
  const hoy = pd(D.hoy), fin = pd(D.fin);
  const days = new Map(); D.ev.forEach(e => { if (!days.has(e.d)) days.set(e.d, []); days.get(e.d).push(e); });
  let bal = D.caja; const series = [{ t: hoy, b: bal, in: 0, out: 0 }], rows = [];
  [...days.keys()].sort().forEach(k => { const es = days.get(k); let i = 0, o = 0; es.forEach(e => { bal += e.v; e.v > 0 ? i += e.v : o += e.v; }); series.push({ t: pd(k), b: bal, in: i, out: o }); rows.push({ k, es, b: bal }); });
  const months = []; for (let m = new Date(hoy.getFullYear(), hoy.getMonth(), 1); m <= fin; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) months.push(m);
  const G = ['Ingresos', 'Gastos fijos', 'Tarjeta de crédito', 'Gasto variable (media)', 'Puntuales'];
  const sum = (g, m) => D.ev.filter(e => e.g === g && (!m || (pd(e.d).getMonth() === m.getMonth() && pd(e.d).getFullYear() === m.getFullYear()))).reduce((a, e) => a + e.v, 0);
  const net = m => G.reduce((a, g) => a + sum(g, m), 0);
  const list = []; // para editar etiquetas
  el.innerHTML = `<div class="fcj">
  <p class="sub">Próximos 3 meses (hasta el ${lab(fin)} ${fin.getFullYear()}) · saldo al cierre de cada día si todo se cobra y se paga en la fecha prevista · dato de ${esc(D.fuente)} · colchón ${eur(D.colchon)}</p>
  <div class="leg"><span><span class="sq" style="border-color:var(--warn)"></span>bajo el colchón</span><span><span class="sq" style="border-color:var(--out)"></span>en negativo</span><span>gris = previsto, sin confirmar</span></div><hr>
  <h2>PRÓXIMOS 45 DÍAS</h2><svg id="fcjC1"></svg><h2>PRÓXIMOS 3 MESES</h2><svg id="fcjC2"></svg>
  <div class="keys"><span><i style="background:var(--ink)"></i>Saldo previsto</span><span><i style="background:var(--in)"></i>Cobro</span><span><i style="background:var(--out)"></i>Pago</span><span><i style="background:var(--warn)"></i>Colchón</span></div>
  <div class="hoy"><div class="dd"><b>Hoy</b><span>${lab(hoy)}</span></div><div>${D.cuentas.map(c => '<div class="row"><span>' + esc(c[0]) + '</span><span>' + eur(c[1]) + '</span></div>').join('')}<div class="row tot"><span>Caja disponible</span></div><div class="sub">dato de ${esc(D.fuente)}</div></div><div class="big">${eur(D.caja)}</div></div>
  <div>${rows.map(r => { const d = pd(r.k), c = r.b < 0 ? 'n' : r.b < D.colchon ? 'w' : '';
    return '<div class="day ' + c + '"><div class="dd"><b>' + lab(d) + '</b><span>' + DIA[d.getDay()] + '</span></div><div>' + r.es.map(e => { list.push(e); return '<div class="it' + (e.p ? ' p' : '') + '"><span>' + esc(e.t) + (e.p ? ' · previsto' : '') + (e.c ? '<span class="ch">' + chips(e) + editBtn(e, list.length - 1) + '</span>' : '') + '</span><span class="am ' + (e.v > 0 ? 'pos' : 'neg') + '">' + eur(e.v, 1) + '</span></div>'; }).join('') + '</div><div class="bal"><small>Caja</small><b>' + eur(r.b) + '</b></div></div>'; }).join('')}</div>
  <h3>Por tipo</h3><p class="sub">Próximos 3 meses, por mes</p>
  <div class="scroll"><table>${'<tr><th>Tipo</th>' + months.map(m => '<th>' + MES[m.getMonth()] + ' ' + String(m.getFullYear()).slice(2) + '</th>').join('') + '<th>Total</th></tr>' + G.map(g => '<tr><td>' + g + '</td>' + months.map(m => '<td class="' + (sum(g, m) < 0 ? 'neg' : sum(g, m) > 0 ? 'pos' : '') + '">' + eur(sum(g, m), 1) + '</td>').join('') + '<td>' + eur(sum(g), 1) + '</td></tr>').join('') + '<tr class="tot"><td>Neto</td>' + months.map(m => '<td class="' + (net(m) < 0 ? 'neg' : 'pos') + '">' + eur(net(m), 1) + '</td>').join('') + '<td class="' + (net() < 0 ? 'neg' : 'pos') + '">' + eur(net(), 1) + '</td></tr>'}</table></div>
  <p class="note">Mismos datos que la web de la caja personal, actualizados cada día desde la hoja Finanzas personales. Toca una etiqueta para ver sus movimientos; ✎ para cambiarla.</p></div>`;
  el._list = list;
  const chart = (svg, endDate) => { const draw = () => { const W = svg.clientWidth, Hh = 270, L = 44, R = 8, T = 10, B = 28; if (!W) return;
    const pts = series.filter(p => p.t <= endDate), t0 = hoy.getTime(), t1 = endDate.getTime();
    const vals = [0, D.colchon, ...pts.map(p => p.b), ...pts.map(p => p.in), ...pts.map(p => p.out)];
    let lo = Math.min(...vals), hi = Math.max(...vals); const st = hi - lo > 15000 ? 5000 : 2000; lo = Math.floor(lo / st) * st; hi = Math.ceil(hi / st) * st;
    const x = t => L + (W - L - R) * (t - t0) / (t1 - t0), y = v => T + (Hh - T - B) * (hi - v) / (hi - lo);
    let g = ''; for (let v = lo; v <= hi; v += st) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--line)"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + (v / 1000) + 'k</text>';
    [1, 15].forEach(dd => { for (let m = new Date(hoy.getFullYear(), hoy.getMonth(), dd); m <= endDate; m = new Date(m.getFullYear(), m.getMonth() + 1, dd)) { if (m < hoy) continue; g += '<text x="' + x(m.getTime()) + '" y="' + (Hh - 8) + '" text-anchor="middle">' + lab(m) + '</text>'; } });
    const bw = Math.max(3, Math.min(9, (W - L - R) / ((t1 - t0) / 864e5) * 0.6));
    pts.forEach(p => { const X = x(p.t.getTime()); if (p.in) g += '<rect x="' + (X - bw / 2) + '" y="' + y(p.in) + '" width="' + bw + '" height="' + (y(0) - y(p.in)) + '" fill="var(--in)" opacity=".85"/>'; if (p.out) g += '<rect x="' + (X - bw / 2) + '" y="' + y(0) + '" width="' + bw + '" height="' + (y(p.out) - y(0)) + '" fill="var(--out)" opacity=".85"/>'; });
    let d = 'M' + x(t0) + ' ' + y(pts[0].b); for (let i = 1; i < pts.length; i++) { const X = x(pts[i].t.getTime()); d += ' H' + X + ' V' + y(pts[i].b); } d += ' H' + x(t1);
    g = '<path d="' + d + ' V' + y(0) + ' H' + x(t0) + 'Z" fill="var(--fill)" opacity=".8"/>' + g;
    g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(D.colchon) + '" y2="' + y(D.colchon) + '" stroke="var(--warn)" stroke-dasharray="5 4" stroke-width="1.5"/>';
    g += '<path d="' + d + '" fill="none" stroke="var(--ink)" stroke-width="2"/>';
    pts.forEach(p => { g += '<circle cx="' + x(p.t.getTime()) + '" cy="' + y(p.b) + '" r="2.6" fill="var(--ink)"/>'; });
    const mn = pts.reduce((a, p) => p.b < a.b ? p : a, pts[0]); if (mn.b < 0) g += '<text x="' + Math.min(x(mn.t.getTime()) + 6, W - 150) + '" y="' + (y(mn.b) + 16 > Hh - B - 4 ? y(mn.b) - 8 : y(mn.b) + 16) + '" style="fill:var(--out);font-size:12px">' + eur(mn.b) + ' · ' + lab(mn.t) + '</text>';
    svg.innerHTML = g; };
    new ResizeObserver(draw).observe(svg); };
  chart(el.querySelector('#fcjC1'), new Date(hoy.getTime() + 45 * 864e5)); chart(el.querySelector('#fcjC2'), fin);
}
export function cajaKpis() {
  const D = cajaData(); if (!D) return '';
  let b = D.caja, mn = { b, d: D.hoy }; [...D.ev].sort((a, c) => a.d.localeCompare(c.d)).forEach(e => { b += e.v; if (b < mn.b) mn = { b, d: e.d }; });
  return `<div class="fin-k"><span>Caja hoy</span><b>${eur(D.caja)}</b></div><div class="fin-k"><span>Mínimo · ${lab(pd(mn.d))}</span><b class="${mn.b < 0 ? 'neg' : ''}">${eur(mn.b)}</b></div><div class="fin-k"><span>Caja el ${lab(pd(D.fin))}</span><b class="${b < 0 ? 'neg' : ''}">${eur(b)}</b></div>`;
}

/* ================= AÑO Y NÓMINAS (mismo código que la web) ================= */
const vacio = t => '<div class="fcj"><p class="sub">' + t + '</p></div>';
let quitaNom = null;
export function renderAnio(el) {
  const D = cajaData(), M = movsData();
  if (!D?.anual || !M) { el.innerHTML = vacio('Aún no han llegado los datos del año. Se cargan solos cada mañana desde tu hoja de Finanzas.'); return; }
  el.innerHTML = '<div class="fcj"><div id="vAnio"></div></div>'; pintaAnio(el, M, D.anual);
}
export function renderNominas(el) {
  const D = cajaData(); quitaNom?.(); quitaNom = null;
  if (!D?.nom) { el.innerHTML = vacio('Aún no han llegado los datos de nóminas. Se cargan solos cada mañana desde tu hoja de Finanzas.'); return; }
  el.innerHTML = '<div class="fcj"><div id="vNom"></div></div>'; quitaNom = pintaNominas(el, D);
}

/* ================= MOVIMIENTOS ================= */
const DEF = { r: 'all', dir: 'all', m: 'list', c: '', s: '', q: '', d1: '', d2: '', h: '' };
let F = { ...DEF };
export function setQuery(qs) { lim = LIM; F = { ...DEF }; new URLSearchParams(qs || '').forEach((v, k) => { if (k in DEF) F[k] = v; }); }
export function query() { const p = new URLSearchParams(); for (const k in DEF) if (F[k] !== DEF[k]) p.set(k, F[k]); return p.toString(); }
const PASO = 400, LIM = 200; let lim = LIM; // con todo el histórico son miles de filas: se pintan por tramos
let mvEl = null; const set = o => { lim = LIM; Object.assign(F, o); H.go?.('movs'); };
export const isTable = () => F.m === 'tabla';

// La hoja trae todo el banco desde el 02/01/2025. De los movimientos que tenía PABE solo valen los anteriores a esa fecha:
// los demás ya están en la hoja y saldrían dos veces.
const oldEv = M => { const first = M.ev.reduce((a, e) => e.r && (!a || e.d < a) ? e.d : a, ''); return (H.oldMovs?.() || []).filter(o => !first || o.d < first); };
function allEv(M) {
  return F.h === '1' ? [...M.ev, ...oldEv(M)] : M.ev;
}
function flags(list, ev) {
  const by = new Map(); list.filter(e => e.q).forEach(e => { const k = (e.r ? 'R' : 'P') + e.k; if (!by.has(k)) by.set(k, []); by.get(k).push(e); });
  const out = new Map(); const add = (m, txt) => { if (!out.has(m)) out.set(m, []); out.get(m).push(txt); };
  const lastReal = ev.filter(e => e.r).reduce((a, e) => e.d > a ? e.d : a, '');
  by.forEach(es => { const cnt = new Map(); es.forEach(e => { const m = e.d.slice(0, 7); cnt.set(m, (cnt.get(m) || 0) + 1); });
    cnt.forEach((n, m) => { if (n > 1) add(m, 'Sale ' + n + ' veces: ' + es[0].t + ' (' + eur(es[0].v) + ')'); });
    const ms = [...cnt.keys()].sort(); if (ms.length < 3) return;
    let [y, mo] = ms[0].split('-').map(Number); const end = ms[ms.length - 1];
    while (true) { const m = y + '-' + String(mo).padStart(2, '0'); if (m > end) break; if (!cnt.has(m)) add(m, 'Falta: ' + es[0].t + ' (' + eur(es[0].v) + ')'); mo++; if (mo > 12) { mo = 1; y++; } }
    if (es[0].r && lastReal) { const lm = lastReal.slice(0, 7), day = Math.max(...es.map(e => +e.d.slice(8))); const prev = new Date(+lm.slice(0, 4), +lm.slice(5) - 2, 1); const pm = prev.getFullYear() + '-' + String(prev.getMonth() + 1).padStart(2, '0');
      if (!cnt.has(lm) && cnt.has(pm) && +lastReal.slice(8) >= Math.min(...es.map(e => +e.d.slice(8))) && day) add(lm, 'Falta (todavía sin cargo): ' + es[0].t + ' (' + eur(es[0].v) + ')'); } });
  return out;
}
const fd = d => { const [y, m, dd] = d.split('-'); return [+dd + ' ' + MES[m - 1], esc(y)]; };
// resultado de los filtros (también lo usa la comparación con la web)
export function filtered() {
  const M = movsData(); if (!M) return null; const ev = allEv(M), q = norm(F.q);
  const L = ev.filter(e => (F.r === 'all' || (F.r === 'real') === e.r) && (F.dir === 'all' || (F.dir === 'in') === (e.v > 0)) && (!F.c || e.c === F.c) && (!F.s || e.s === F.s) && (!q || norm(e.t + ' ' + e.c + ' ' + e.s).includes(q)) && (!F.d1 || e.d >= F.d1) && (!F.d2 || e.d <= F.d2));
  return { M, ev, L };
}
export function renderMovs(el, tableHost) {
  mvEl = el; const R = filtered();
  if (!R) { el.innerHTML = '<div class="fcj"><p class="sub">Aún no han llegado los movimientos. Se cargan solos cada mañana desde tu hoja de Finanzas.</p></div>'; return; }
  const { M, ev, L } = R, HOY = M.hoy; seedTags(M.ev);
  const tree = new Map(); ev.forEach(e => { if (!tree.has(e.c)) tree.set(e.c, new Set()); tree.get(e.c).add(e.s); });
  const cats = [...tree.keys()].sort((a, b) => a === SC ? 1 : b === SC ? -1 : a.localeCompare(b, 'es'));
  const seg = (k, opts) => '<div class="seg" data-k="' + k + '">' + opts.map(([v, t]) => '<button data-v="' + v + '" class="' + (F[k] === v ? 'on' : '') + '">' + t + '</button>').join('') + '</div>';
  const a = []; if (F.c) a.push(['c', F.c + (F.s ? ' · ' + F.s : '')]); if (F.q) a.push(['q', '«' + F.q + '»']); if (F.d1) a.push(['d1', 'desde ' + F.d1]); if (F.d2) a.push(['d2', 'hasta ' + F.d2]);
  const tr = L.filter(e => e.r).reduce((s, e) => s + e.v, 0), tp = L.filter(e => !e.r).reduce((s, e) => s + e.v, 0);
  const SAL = M.sal || {}, salD = Object.keys(SAL).sort(), salUlt = (salD[salD.length - 1] || '').slice(0, 7);
  const salMes = m => m > salUlt ? null : SAL[salD.filter(d => d.slice(0, 7) <= m).pop()] ?? null; // saldo del banco al acabar el mes
  const list = [];
  const row = e => { list.push(e); const [d, y] = fd(e.d); const venc = !e.r && e.d < HOY; return '<div class="mv' + (e.r ? '' : ' p') + '"><div class="dt">' + d + '<span>' + y + '</span></div><div><div class="tt">' + esc(e.t) + (e.r ? '' : '<span class="bdg' + (venc ? ' v' : '') + '">' + (venc ? 'vencido, sin cargo' : 'previsto') + '</span>') + '</div><div class="ch">' + chips(e) + editBtn(e, list.length - 1) + '</div></div><div class="am ' + (e.v > 0 ? 'pos' : 'neg') + '">' + eur(e.v, 1) + '</div></div>'; };
  let body = '';
  if (F.m === 'tabla') body = '';
  else if (!L.length) body = '<p class="empty">No hay movimientos con estos filtros.</p>';
  else if (F.m === 'mes') { const fl = flags(L, ev); const g = new Map(); L.forEach(e => { const m = e.d.slice(0, 7); if (!g.has(m)) g.set(m, { r: 0, p: 0 }); const o = g.get(m); e.r ? o.r += e.v : o.p += e.v; });
    const ms = [...new Set([...g.keys(), ...fl.keys()])].sort().reverse();
    body = ms.map(m => { const o = g.get(m) || { r: 0, p: 0 }, f = fl.get(m) || [], cur = m === HOY.slice(0, 7);
      return '<div class="mes' + (f.length ? ' amb' : '') + '"><div class="h"><b>' + MESL[+m.slice(5) - 1] + ' ' + m.slice(0, 4) + (cur ? ' · este mes' : '') + '</b><span><small>Real</small>' + eur(o.r, 1) + '</span><span><small>Previsto</small>' + eur(o.p, 1) + '</span><span><small>Saldo banco</small>' + (salMes(m) == null ? '' : eur2(salMes(m))) + '</span></div>' + (f.length ? '<ul>' + f.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') + '</div>'; }).join(''); }
  else { const isF = e => e.d > HOY || (e.d === HOY && !e.r); const fut = L.filter(isF).sort((x, y) => y.d.localeCompare(x.d)), past = L.filter(e => !isF(e)).sort((x, y) => y.d.localeCompare(x.d));
    body = fut.map(row).join('') + '<div class="hoyline">Hoy · ' + fd(HOY).join(' ') + '</div>';
    let dia = ''; for (const e of past.slice(0, lim)) { if (e.r && e.d !== dia) { dia = e.d; if (SAL[dia] != null) body += '<div class="fcj-sal"><span>' + fd(dia).join(' ') + '</span><span>saldo del banco <b>' + eur2(SAL[dia]) + '</b></span></div>'; } body += row(e); }
    if (past.length > lim) body += '<button class="fcj-mas">Ver más (' + nf.format(past.length - lim) + ' movimientos anteriores)</button>'; }
  if (F.m === 'tabla') { el.innerHTML = '<div class="fcj"><div class="mv-f">' + seg('m', [['list', 'Lista'], ['mes', 'Por mes'], ['tabla', 'Tabla']]) + '<span class="sub">Tabla editable con todos los movimientos de PABE</span></div></div>'; el._list = []; if (tableHost) tableHost.hidden = false; el.classList.add('fcj-short'); return; }
  el.innerHTML = `<div class="fcj">
  <p class="sub">Todos los movimientos reales del banco y los previstos (de hoy a 12 meses). Hoy: ${fd(HOY).join(' ')} · ${esc(M.fuente)}</p>
  <div class="mv-f">${seg('r', [['all', 'Todos'], ['real', 'Solo real'], ['prev', 'Solo previsto']])}${seg('dir', [['all', 'Cobros y pagos'], ['in', 'Cobros'], ['out', 'Pagos']])}${seg('m', [['list', 'Lista'], ['mes', 'Por mes'], ['tabla', 'Tabla']])}${F.h === '1' || oldEv(M).length ? seg('h', [['', 'Como la web'], ['1', 'Con histórico']]) : ''}</div>
  <div class="mv-f"><select id="fcjTag" aria-label="Etiqueta"><option value="">Todas las etiquetas</option>${cats.map(c => '<optgroup label="' + esc(c) + '"><option value="' + esc(c) + '||">' + esc(c) + ' (todas)</option>' + [...tree.get(c)].filter(s => s !== c || c !== SC).sort((x, y) => String(x).localeCompare(y, 'es')).map(s => '<option value="' + esc(c) + '||' + esc(s) + '">' + esc(s) + '</option>').join('') + '</optgroup>').join('')}</select>
  <input type="search" id="fcjQ" placeholder="Buscar concepto…" aria-label="Buscar" value="${esc(F.q)}"><label>Desde <input type="date" id="fcjD1" value="${esc(F.d1)}"></label><label>Hasta <input type="date" id="fcjD2" value="${esc(F.d2)}"></label></div>
  <div class="act">${a.map(([k, t]) => '<button class="tb-tag fcj-x" data-clear="' + k + '">' + esc(t) + ' ✕</button>').join('')}</div>
  <div class="sum"><div><small>Total real</small><b class="${tr < 0 ? 'neg' : 'pos'}">${eur(tr, 1)}</b></div><div><small>Total previsto</small><b class="${tp < 0 ? 'neg' : 'pos'}">${eur(tp, 1)}</b></div><div><small>Movimientos</small><b>${L.length}</b> <small style="display:inline">(${L.filter(e => e.r).length} reales · ${L.filter(e => !e.r).length} previstos)</small></div></div>
  <div class="fcj-list">${body}</div>
  ${F.m === 'tabla' ? '' : '<p class="note">Pagado o cobrado lo marca solo el banco: si no hay cargo en el extracto, sigue como previsto aunque su fecha haya pasado («vencido, sin cargo»). Los previstos salen de los fijos, las medias y los puntuales de la hoja, de hoy a 12 meses. En ámbar, en «Por mes»: meses en que falta un pago que se repite (aparece en 3 meses o más) o en que sale dos veces. «Tabla» abre la tabla editable de PABE.</p>'}</div>`;
  el._list = list;
  const tg = el.querySelector('#fcjTag'); tg.value = F.c ? F.c + '||' + F.s : '';
  if (tableHost) tableHost.hidden = F.m !== 'tabla';
  el.classList.toggle('fcj-short', F.m === 'tabla');
}

/* ---------- eventos (una vez por contenedor) ---------- */
export function bind(el, kind) {
  let qt;
  el.addEventListener('click', e => {
    const ed = e.target.closest('[data-ed]'); if (ed) { e.preventDefault(); return editTags(ed, el._list?.[+ed.dataset.ed]); }
    const ch = e.target.closest('[data-c]'); if (ch) { e.preventDefault(); lim = LIM; F = { ...F, c: ch.dataset.c, s: ch.dataset.s || '', m: F.m === 'tabla' ? 'list' : F.m }; H.go?.('movs'); el.closest('.cf-host')?.scrollTo?.(0, 0); return; }
    if (kind !== 'movs') return;
    if (e.target.closest('.fcj-mas')) { lim += PASO; const h = el, y = h.scrollTop; H.go?.('movs'); h.scrollTop = y; return; }
    const sb = e.target.closest('.seg button'); if (sb) return set({ [sb.closest('.seg').dataset.k]: sb.dataset.v });
    const cl = e.target.closest('[data-clear]'); if (cl) { const k = cl.dataset.clear; return set(k === 'c' ? { c: '', s: '' } : { [k]: DEF[k] }); }
  });
  if (kind !== 'movs') return;
  el.addEventListener('change', e => {
    if (e.target.id === 'fcjTag') { const [c, s] = e.target.value ? e.target.value.split('||') : ['', '']; set({ c, s: s || '' }); }
    if (e.target.id === 'fcjD1') set({ d1: e.target.value }); if (e.target.id === 'fcjD2') set({ d2: e.target.value });
  });
  el.addEventListener('input', e => { if (e.target.id !== 'fcjQ') return; clearTimeout(qt); const v = e.target.value.trim(); qt = setTimeout(() => { lim = LIM; F.q = v; H.go?.('movs', true); }, 250); });
}

/* ---------- cambiar categoría / subcategoría (se guarda en la nube y la tarea diaria lo pasa a la hoja) ---------- */
function editTags(anchor, ev) {
  if (!ev) return; document.querySelector('.fcj-pop')?.remove();
  const opts = sys => tags.list(sys).map(t => '<option value="' + esc(t.nombre) + '">').join('');
  const pop = document.createElement('div'); pop.className = 'fcj-pop';
  pop.innerHTML = `<b>${esc(ev.t)}</b><label>Categoría<input list="fcjLc" value="${esc(ev.c === SC ? '' : ev.c)}" placeholder="Escribe o elige"></label><datalist id="fcjLc">${opts('fin-cat')}</datalist>
   <label>Subcategoría<input list="fcjLs" value="${esc(ev.s === SC || ev.s === ev.c ? '' : ev.s)}" placeholder="Escribe o elige"></label><datalist id="fcjLs">${opts('fin-sub')}</datalist>
   <div class="fcj-pb"><button data-x>Cancelar</button><button class="on" data-ok>Guardar</button></div>`;
  document.body.appendChild(pop); fitPop(pop, anchor);
  const [ic, is] = pop.querySelectorAll('input');
  const close = () => { pop.remove(); removeEventListener('pointerdown', out, true); };
  const out = e => { if (!pop.contains(e.target)) close(); }; setTimeout(() => addEventListener('pointerdown', out, true));
  pop.querySelector('[data-x]').onclick = close;
  pop.querySelector('[data-ok]').onclick = () => {
    const c = ic.value.trim() || SC, s = is.value.trim() || c;
    if (c !== SC) H.ensureTag?.('cat', c); if (s !== c && s !== SC) H.ensureTag?.('sub', s);
    if (ev.f === 'pabe') H.saveOld?.(ev.id, c, s);
    else { const map = { ...ovr() }; map[keyOf({ ...ev, c: '', s: '' })] = { c, s, t: ev.t, d: ev.d, v: ev.v }; uiPrefs.set('fin-ovr', { map }); }
    close(); H.go?.(null);
  };
  ic.focus();
}
on('ui', d => { if (['finc-caja', 'finc-movs', 'fin-ovr'].includes(d.key)) H.go?.(null); });

/* ---------- traer los datos del Drive (como mucho cada 5 minutos) ---------- */
const FILE = 'PABE caja personal (datos).json'; // solo el propio: uno compartido por otra persona con el mismo nombre no vale
let lastTry = 0, busy = false;
export async function refresh(force) {
  if (busy || (!force && Date.now() - lastTry < 5 * 60e3)) return; lastTry = Date.now(); busy = true;
  try {
    if (!drive.ready && !(await drive.ensure())) return;
    const q = encodeURIComponent(`name='${FILE}' and 'me' in owners and trashed=false`);
    const j = await (await drive.req(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime%20desc`)).json();
    const f = j.files?.[0]; if (!f) return;
    const have = uiPrefs.get('finc-movs')?.gen || '';
    if (have && have >= f.modifiedTime) return;
    const d = await drive.readJSON(f.id); if (!d?.caja || !d?.movs || (have && d.gen <= have)) return;
    uiPrefs.set('finc-caja', { ...d.caja, gen: d.gen }); uiPrefs.set('finc-movs', { ...d.movs, gen: d.gen });
    H.go?.(null);
  } catch (e) { console.warn('caja personal', e); } finally { busy = false; }
}
