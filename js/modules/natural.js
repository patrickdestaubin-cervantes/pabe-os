// Módulo «Método Natural»: el registro sintotérmico que llevan Berna y Patrick, una gráfica por ciclo (mes a mes).
// · Gráfica: la vigente se abre como un lienzo (el de Notas, sin puntitos) con la gráfica de fondo. Se escribe a mano
//   (horas, temperaturas, moco…) y «Pasar a limpio» lee lo escrito: las temperaturas por su sitio en la cuadrícula,
//   las horas y el moco con Claude (también las horas escritas en vertical). Lo leído aparece ordenado en la gráfica.
// · Histórico: las gráficas anteriores, agrupadas por año (abren igual, ya a limpio).
// · Normas: las instrucciones del método (interpretación de temperaturas, normas de uso, cérvix, cálculo).
// Solo se puede crear la gráfica del mes siguiente a la última, y nunca de un mes futuro.
// Datos: colección «natural» (compartida con Berna). Cada gráfica: { kind:'grafica', inicio, periodo, dias:{1:{h,t,ot,dis,r,b,e,m,c,o}}, basal, num, notas, nota }.
import { plainClick } from '../ui.js';
import { space } from '../space.js';
import { collection, tags, on } from '../store.js';
import { createTable, pickColor } from '../tabla.js';
import { plantillaMN, MN, colX, colOf, tempY, yTemp, fmtT, BANDAS } from '../mn-plantilla.js';
import { hojaPreview, registerTpl, repaintTpl, hojaItems, editHoja, inkPath, inkFill, inkBox } from './notas.js';
import { agente } from '../agente.js';

const col = collection('natural'), notasCol = collection('notas');
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clone = o => JSON.parse(JSON.stringify(o));
const nrm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const dkey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const mkey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const dOf = k => { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d); };
const addD = (k, n) => { const d = dOf(k); return dkey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
const diff = (a, b) => Math.round((dOf(b) - dOf(a)) / 864e5);
const sigMes = k => { const [y, m] = k.split('-').map(Number); return mkey(new Date(y, m, 1)); };
const finMes = k => { const [y, m] = k.split('-').map(Number); return dkey(new Date(y, m, 0)); };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const fmtMes = k => { const [y, m] = k.split('-').map(Number); return cap(new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))); };
const fmtMesC = k => { const [y, m] = k.split('-').map(Number); return new Intl.DateTimeFormat('es-ES', { month: 'short' }).format(new Date(y, m - 1, 1)).replace('.', '') + ' ' + y; };
const fmtDia = k => k ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).format(dOf(k)).replace('.', '') : '';
const fmtDiaC = k => k ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(dOf(k)).replace('.', '') : '';

/* ====================== datos ====================== */
const graficas = () => col.list().filter(r => r.kind === 'grafica' && r.inicio).sort((a, b) => a.inicio < b.inicio ? -1 : 1);
const vigente = () => graficas().pop();
const normas = () => col.index.get('mn-normas');
const ajustes = () => col.index.get('mn-ajustes');
const save = g => col.put(g, {}).then(() => { if (g.nota) repaintTpl(g.nota); });
const diaDe = (g, n) => (g.dias || {})[n] || (g.dias || {})[String(n)] || null;
// Duración del ciclo: hasta el inicio de la gráfica siguiente (si falta alguna gráfica entre medias, no se calcula)
function lenOf(g) { const l = graficas(), i = l.findIndex(x => x.id === g.id), nx = l[i + 1]; if (!nx) return 0; const d = diff(g.inicio, nx.inicio); return d > 0 && d <= 45 ? d : 0; }
function titulo(g) { if (!g) return 'Gráfica'; const misma = graficas().filter(x => x.periodo === g.periodo); return fmtMes(g.periodo || g.inicio.slice(0, 7)) + (misma.length > 1 ? ' · ' + fmtDiaC(g.inicio) : ''); }
const colHoy = g => g?.inicio ? diff(g.inicio, dkey()) + 1 : 0;
// Último día con algo apuntado
const ultimoDia = g => Math.max(0, ...Object.keys(g.dias || {}).map(Number).filter(n => Object.keys(g.dias[n] || {}).some(k => k !== 'valores')));
// Una gráfica puede empezar hasta ANTES días antes de su mes (p. ej. la de enero, el 31 de diciembre)
const ANTES = 12;
const iniMin = k => addD(k + '-01', -ANTES);
const periodoDe = (v, actual) => actual && (v.slice(0, 7) === actual || (v < actual + '-01' && v >= iniMin(actual))) ? actual : v.slice(0, 7);
// Mes que se puede crear: el siguiente a la última gráfica, si ya ha llegado (o faltan menos de ANTES días)
function mesNuevo() { const v = vigente(), k = v ? sigMes(v.periodo || v.inicio.slice(0, 7)) : mkey(); return iniMin(k) <= dkey() ? k : null; }

/* ---------- regla / seco: un sistema de etiquetas (para la tabla) ---------- */
const SYS_B = 'mn-banda';
function seedTags() { const s = tags.system(SYS_B, 'Regla / seco (Método Natural)'); let ch = false; for (const [id, b] of Object.entries(BANDAS)) if (!s.etiquetas.some(t => t.id === id)) { s.etiquetas.push({ id, nombre: b.n, color: b.c }); ch = true; } if (ch) tags.save(); }

/* ====================== interfaz ====================== */
let root, section = 'grafica', selId = null, tabla = null, flashT, undoInfo = null, busy = false, pvT = null;
function flash(t) { const el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(flashT); flashT = setTimeout(() => el.classList.remove('on'), 4600); }
const sel = () => (selId && col.index.get(selId) && !col.index.get(selId).deleted ? col.index.get(selId) : null) || vigente();

function render() {
  if (!root) return;
  root.querySelectorAll('[data-sec]').forEach(a => a.classList.toggle('on', a.dataset.sec === section));
  $('#mnGraf', root).hidden = section !== 'grafica'; $('#mnHist', root).hidden = section !== 'historico'; $('#mnNorm', root).hidden = section !== 'normas';
  if (section === 'grafica') renderGrafica(); else if (section === 'historico') renderHist(); else renderNormas();
}

/* ---------- la gráfica ---------- */
function svgDe(g, conTinta) {
  const t = plantillaMN(titulo(g), g, { hoy: dkey(), len: lenOf(g) }), Y = 100; // sin la cabecera de la hoja (ya está encima)
  const svg = t.svg.replace(`height="${t.h}" viewBox="0 0 ${t.w} ${t.h}"`, `height="${t.h - Y}" viewBox="0 ${Y} ${t.w} ${t.h - Y}"`);
  return conTinta && g.nota ? svg.replace('</svg>', `<g class="ot-pv" data-pv="${esc(g.nota)}"></g></svg>`) : svg;
}
function renderGrafica() {
  const el = $('#mnGraf', root), g = sel();
  if (!g) { el.innerHTML = `<div class="ot-sheet mn-empty"><h2>Aún no hay gráficas</h2><p class="mut">Crea la primera con el día en que empezó la regla.</p><button class="btn" data-act="nuevo">+ Gráfica de ${esc(fmtMes(mkey()))}</button></div>`; return; }
  const l = graficas(), i = l.findIndex(x => x.id === g.id), prev = l[i - 1], next = l[i + 1], v = vigente(), nuevo = mesNuevo(), len = lenOf(g);
  const nota = g.nota && notasCol.index.get(g.nota), hay = nota && !nota.deleted, ch = colHoy(g), esVig = g.id === v.id;
  el.innerHTML = `<nav class="mn-nav">
      ${prev ? `<a class="ot-year" href="#natural/g/${esc(prev.id)}" data-g="${esc(prev.id)}" title="Gráfica anterior">‹ ${esc(fmtMesC(prev.periodo))}</a>` : ''}
      <span class="ot-year on">${esc(titulo(g))}</span>
      ${next ? `<a class="ot-year" href="#natural/g/${esc(next.id)}" data-g="${esc(next.id)}" title="Gráfica siguiente">${esc(fmtMesC(next.periodo))} ›</a>` : ''}
      ${!esVig ? `<a class="ot-year" href="#natural" data-g="${esc(v.id)}">Vigente</a>` : ''}
      ${nuevo ? `<button class="ot-year ot-yadd" data-act="nuevo" title="Crear la gráfica de ${esc(fmtMes(nuevo))}">+ ${esc(fmtMesC(nuevo))}</button>` : ''}
    </nav>
    <section class="ot-sheet mn-sheet">
      <header class="ot-head"><div><div class="ot-kick">Método Natural · Gráfica sintotérmica${esVig ? ' · <span class="ot-vig">Vigente</span>' : ''}</div><h2>${esc(titulo(g))}</h2></div>
        <div class="ot-meta"><span>Inicio: <b>${esc(fmtDia(g.inicio))}</b></span>${len ? `<span>Ciclo: <b>${len} días</b></span>` : esVig && ch >= 1 ? `<span>Hoy: <b>día ${ch}</b></span>` : ''}
        ${hay ? '<button class="ghost" data-act="leer" title="Lee lo escrito a mano y lo pone ordenado en la gráfica">Pasar a limpio</button>' : ''}</div></header>
      ${g.revisar ? `<p class="mn-warn">⚠ ${esc(g.revisar)}</p>` : ''}
      <div class="mn-st" id="mnSt"${undoInfo?.id === g.id ? '' : ' hidden'}>${undoInfo?.id === g.id ? `<span>${esc(undoInfo.msg)}</span><button class="ghost" data-act="deshacer">Deshacer</button>` : ''}</div>
      <button class="ot-prev mn-prev" data-hoja title="Abrir la hoja para escribir">${svgDe(g, hay)}<span class="btn ot-go">✎ ${hay ? 'Abrir la hoja' : 'Escribir en la hoja'}</span></button>
      <p class="mut ot-tip">Se abre como un lienzo con la gráfica de fondo: apunta la hora, marca la temperatura con una X en su casilla, remarca los días, colorea la franja (rojo regla, verde seco) y escribe el moco. Al volver aquí (o con «Pasar a limpio») PABE lo lee y lo deja ordenado. Las fechas y los días de la semana se ponen solos.</p>
      <details class="mn-datos"><summary>Datos de la gráfica</summary>
        <div class="mn-form">
          <label>Primer día de la regla<input type="date" data-f="inicio" value="${esc(g.inicio)}"></label>
          <label>Nº de gráfica<input data-f="num" value="${esc(g.num || '')}" inputmode="numeric"></label>
          <label>Línea básica (°C)<input data-f="basal" value="${esc(g.basal != null ? fmtT(g.basal) : '')}" inputmode="decimal" placeholder="p. ej. 36,5"></label>
          <label class="mn-wide">Anotaciones / trastornos<textarea data-f="notas" rows="2">${esc(g.notas || '')}</textarea></label>
          ${g.revisar ? `<label class="mn-wide mn-chk"><input type="checkbox" data-f="revisado"> Fechas revisadas: quitar el aviso</label>` : ''}
        </div></details>
      <h3 class="ot-bar">Día a día</h3>
      <div class="tb-host mn-tabla" id="mnTabla"></div>
    </section>`;
  el.querySelectorAll('[data-pv]').forEach(async gp => { try { const h = await hojaPreview(gp.dataset.pv); if (gp.isConnected) gp.innerHTML = h; } catch (e) { console.warn('vista previa', e); } });
  tabla = buildTabla($('#mnTabla', el));
}

/* ---------- histórico: por años, plegado ---------- */
function mini(g, w = 220, h = 58) {
  const ds = Object.entries(g.dias || {}).filter(([, d]) => d && d.t != null && !isNaN(+d.t)).map(([n, d]) => [+n, +d.t]).sort((a, b) => a[0] - b[0]);
  const L = Math.max(28, lenOf(g) || 0, ...ds.map(d => d[0])), lo = 36.0, hi = 37.1, X = n => 6 + (n - 1) / (L - 1) * (w - 12), Y = v => h - 6 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (h - 12);
  const regla = Object.entries(g.dias || {}).filter(([, d]) => d?.b === 'R').map(([n]) => `<rect x="${X(+n) - 2.5}" y="${h - 5}" width="5" height="4" rx="1" fill="#E5484D"/>`).join('');
  const bas = g.basal ? `<line x1="4" x2="${w - 4}" y1="${Y(+g.basal)}" y2="${Y(+g.basal)}" stroke="#d23a3a" stroke-opacity=".7" stroke-width="1.2"/>` : '';
  return `<svg class="mn-mini" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><rect x="0" y="0" width="${w}" height="${h}" rx="8" fill="currentColor" fill-opacity=".04"/>${bas}${ds.length > 1 ? `<polyline fill="none" stroke="#2453c6" stroke-width="1.8" stroke-linejoin="round" points="${ds.map(([n, v]) => X(n) + ',' + Y(v)).join(' ')}"/>` : ''}${ds.map(([n, v]) => `<circle cx="${X(n)}" cy="${Y(v)}" r="2.4" fill="#2453c6"/>`).join('')}${regla}</svg>`;
}
let abiertos = null;
function renderHist() {
  const el = $('#mnHist', root), l = graficas().reverse(), por = {};
  l.forEach(g => { (por[(g.periodo || g.inicio).slice(0, 4)] = por[(g.periodo || g.inicio).slice(0, 4)] || []).push(g); });
  const anios = Object.keys(por).sort().reverse(); if (!abiertos) abiertos = new Set(anios.slice(0, 1));
  const lens = l.map(lenOf).filter(Boolean), med = lens.length ? Math.round(lens.reduce((a, b) => a + b, 0) / lens.length) : 0;
  el.innerHTML = `<div class="mn-hist">
    <div class="mn-kpis"><div><b>${l.length}</b><span>gráficas</span></div>${lens.length ? `<div><b>${Math.min(...lens)}–${Math.max(...lens)}</b><span>días (ciclo más corto y más largo)</span></div><div><b>${med}</b><span>días de media</span></div>` : ''}</div>
    ${anios.map(a => `<details class="mn-year" data-y="${a}"${abiertos.has(a) ? ' open' : ''}><summary><b>${a}</b><span class="mut">${por[a].length} gráfica${por[a].length > 1 ? 's' : ''}</span></summary>
      <div class="mn-cards">${por[a].map(g => { const n = lenOf(g), tt = Object.values(g.dias || {}).filter(d => d?.t != null).length;
        return `<a class="mn-card" href="#natural/g/${esc(g.id)}" data-g="${esc(g.id)}"><div class="mn-ch"><b>${esc(titulo(g))}</b>${g.id === vigente()?.id ? '<span class="ot-vig">Vigente</span>' : ''}</div><div class="mut mn-cs">Inicio ${esc(fmtDiaC(g.inicio))}${n ? ' · ' + n + ' días' : ''}${tt ? ' · ' + tt + ' temperaturas' : ''}</div>${mini(g)}${g.revisar ? '<div class="mn-cw">⚠ Revisar fechas</div>' : ''}</a>`; }).join('')}</div></details>`).join('') || '<p class="mut">Aún no hay gráficas.</p>'}
  </div>`;
  el.querySelectorAll('details.mn-year').forEach(d => d.addEventListener('toggle', () => { d.open ? abiertos.add(d.dataset.y) : abiertos.delete(d.dataset.y); }));
}

/* ---------- normas e instrucciones ---------- */
function ejemplo36() {
  // ejemplo genérico de la regla 3/6: seis temperaturas bajas, línea básica por la más alta, tres altas (la 3.ª, 2 décimas por encima)
  const v = [36.45, 36.3, 36.4, 36.35, 36.2, 36.45, 36.3, 36.6, 36.65, 36.7], w = 600, h = 190, lo = 36.0, hi = 36.9;
  const X = i => 40 + i * 48, Y = t => 20 + (hi - t) / (hi - lo) * (h - 50), bas = 36.45;
  const grid = Array.from({ length: 10 }, (_, k) => { const t = Math.round((hi - k / 10) * 10) / 10; return `<line x1="30" x2="${w - 10}" y1="${Y(t)}" y2="${Y(t)}" stroke="currentColor" stroke-opacity=".12"/><text x="24" y="${Y(t) + 4}" font-size="10" text-anchor="end" fill="currentColor" fill-opacity=".5">${t.toFixed(1).replace('.', ',')}</text>`; }).join('');
  const lab = (i, s, c, dy) => `<text x="${X(i)}" y="${Y(v[i]) + dy}" font-size="12" font-weight="700" text-anchor="middle" fill="${c}">${s}</text>`;
  return `<figure class="mn-ej"><svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:600px;display:block" role="img" aria-label="Ejemplo de la regla 3/6">${grid}
    <line x1="${X(1) - 14}" x2="${X(9) + 14}" y1="${Y(bas)}" y2="${Y(bas)}" stroke="#46A758" stroke-width="2.4"/>
    <polyline fill="none" stroke="#2453c6" stroke-width="2" points="${v.map((t, i) => X(i) + ',' + Y(t)).join(' ')}"/>${v.map((t, i) => `<circle cx="${X(i)}" cy="${Y(t)}" r="4.2" fill="#2453c6"/>`).join('')}
    ${[1, 2, 3, 4, 5, 6].map((i, k) => lab(i, 6 - k, '#a15c2b', 20)).join('')}${[7, 8, 9].map((i, k) => lab(i, k + 1, '#c026d3', -12)).join('')}
    <text x="${X(9) + 18}" y="${Y(36.7) + 4}" font-size="11" fill="#d23a3a" font-weight="600">≥ 0,2 sobre la línea</text></svg>
    <figcaption class="mut">Ejemplo genérico de la regla 3/6: tres temperaturas seguidas por encima de las seis anteriores; la línea básica pasa por la más alta de las seis bajas y la tercera alta queda al menos 2 décimas por encima.</figcaption></figure>`;
}
function renderNormas() {
  const el = $('#mnNorm', root), n = normas();
  const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const body = (n?.secciones || []).map(s => `<details class="mn-norma"${s.abierta ? ' open' : ''}><summary>${esc(s.titulo)}</summary>${[String(s.texto || '').split('\n').reduce((a, ln) => { const t = ln.trim(); if (!t) return a; if (/^[•\-*] /.test(t)) { if (!a.ul) { a.h += '<ul>'; a.ul = true; } a.h += `<li>${md(t.slice(2))}</li>`; } else { if (a.ul) { a.h += '</ul>'; a.ul = false; } a.h += /^#{1,3} /.test(t) ? `<h4>${md(t.replace(/^#+ /, ''))}</h4>` : `<p>${md(t)}</p>`; } return a; }, { h: '', ul: false })].map(a => a.h + (a.ul ? '</ul>' : '')).join('')}${s.id === 'temperatura' ? ejemplo36() : ''}</details>`).join('');
  el.innerHTML = `<div class="ot-sheet mn-normas"><header class="ot-head"><div><div class="ot-kick">Método Natural · Instrucciones</div><h2>Normas e interpretación</h2></div><div class="ot-meta"><span>Para consultar cuando tengáis dudas</span></div></header>
    ${body || '<p class="mut">Aún no hay normas guardadas.</p>'}
    <p class="mut mn-foot">Son vuestras instrucciones del método, tal como os las dieron. Ante cualquier duda sobre cómo interpretar una gráfica, consultadla con vuestra monitora.</p></div>`;
}

/* ---------- tabla día a día (Tabla PABE) ---------- */
function filas(g) {
  if (!g) return [];
  const N = Math.min(MN.NC, Math.max(1, lenOf(g), ultimoDia(g), g.id === vigente()?.id ? Math.min(colHoy(g), MN.NC) : 0));
  return Array.from({ length: N }, (_, k) => { const n = k + 1, d = diaDe(g, n) || {}; return { id: g.id + ':' + n, gid: g.id, n, fecha: addD(g.inicio, k), ...clone(d), valores: clone(d.valores || {}) }; });
}
const numT = v => { if (v == null || v === '') return null; const x = parseFloat(String(v).replace(',', '.')); return isNaN(x) ? null : Math.round(x * 100) / 100; };
function guardarFila(r) {
  const g = col.index.get(r.gid); if (!g) return;
  const d = {}; for (const k of ['h', 'm', 'c', 'o', 'e', 'b']) if (r[k]) d[k] = r[k];
  const t = numT(r.t); if (t != null) d.t = t;
  if (Array.isArray(r.ot) && r.ot.length) d.ot = r.ot; if (r.r) d.r = 1; if (r.dis) d.dis = 1;
  if (r.valores && Object.keys(r.valores).length) d.valores = r.valores;
  g.dias = { ...(g.dias || {}) }; if (Object.keys(d).length) g.dias[r.n] = d; else delete g.dias[r.n];
  save(g); renderPreview();
}
function buildTabla(el) {
  const T = (id, nombre, tipo, extra = {}) => ({ id, nombre, tipo, basica: true, get: r => r[id], set: (r, v) => { r[id] = v; }, ...extra });
  return createTable(el, {
    key: 'mn-dias', newButton: false, defaultSort: { id: 'fecha', dir: 1 }, empty: 'Aún no hay días en esta gráfica.',
    defaultHidden: ['ot', 'dis', 'e', 'c', 'o'],
    props: () => [
      T('n', 'Día del ciclo', 'title', { readonly: true, get: r => 'Día ' + r.n }),
      T('fecha', 'Fecha', 'date', { readonly: true }),
      T('h', 'Hora', 'text', { set: (r, v) => { r.h = String(v || '').trim().replace(/^(\d{1,2})[.,h ](\d{2})$/, '$1:$2'); } }),
      T('t', 'Temperatura', 'number', { get: r => r.t, set: (r, v) => { r.t = numT(v); } }),
      T('ot', 'Otras tomas', 'text', { get: r => (r.ot || []).map(fmtT).join('; '), set: (r, v) => { r.ot = String(v || '').split(/[;\s]+/).map(numT).filter(x => x != null); } }),
      T('dis', 'Descartada (trastorno)', 'check', { get: r => !!r.dis, set: (r, v) => { r.dis = v ? 1 : 0; } }),
      T('r', 'Relaciones', 'check', { get: r => !!r.r, set: (r, v) => { r.r = v ? 1 : 0; } }),
      T('b', 'Regla / seco', 'tags', { sistema: SYS_B, single: true, get: r => r.b ? [r.b] : [], set: (r, v) => { r.b = (v || [])[0] || ''; } }),
      T('m', 'Moco', 'text'), T('e', 'Marca (1, 2, 3, X…)', 'text'), T('c', 'Cérvix', 'text'), T('o', 'Otros', 'text'),
    ],
    custom: () => ajustes()?.props || [],
    saveCustom: arr => col.put({ ...(ajustes() || { id: 'mn-ajustes', kind: 'ajustes', created: Date.now() }), props: arr }, {}),
    rows: () => filas(sel()), save: guardarFila,
  });
}
// Solo la gráfica (sin rehacer la tabla, que puede estar editándose)
function renderPreview() {
  clearTimeout(pvT); pvT = setTimeout(() => {
    const b = root && $('.mn-prev', root), g = sel(); if (!b || !g) return;
    const go = b.querySelector('.ot-go')?.outerHTML || '', nota = g.nota && notasCol.index.get(g.nota), hay = nota && !nota.deleted;
    b.innerHTML = svgDe(g, hay) + go;
    b.querySelectorAll('[data-pv]').forEach(async gp => { try { const h = await hojaPreview(gp.dataset.pv); if (gp.isConnected) gp.innerHTML = h; } catch (e) {} });
  }, 120);
}

/* ---------- crear una gráfica nueva ---------- */
function dialogoNuevo() {
  const k = mesNuevo();
  if (!k) { const v = vigente(); flash('La gráfica de ' + fmtMes(sigMes(v.periodo)) + ' se podrá crear cuando llegue ese mes.'); return; }
  const v = vigente(), min = [iniMin(k), v ? addD(v.inicio, 1) : ''].sort().pop(), max = [finMes(k), dkey()].sort()[0];
  let box = document.getElementById('mnNew'); if (!box) { box = document.createElement('div'); box.id = 'mnNew'; box.className = 'ed-back'; document.body.appendChild(box); }
  box.hidden = false;
  box.innerHTML = `<form class="ed-panel mn-newp"><header><b>Gráfica de ${esc(fmtMes(k))}</b><button type="button" class="gl-close" data-x aria-label="Cerrar">✕</button></header>
    <label>¿Qué día empezó la regla? (día 1 del ciclo)<input type="date" name="ini" required min="${min}" max="${max}" value="${max}"></label>
    <p class="mut">Solo se puede crear la gráfica del mes siguiente a la última. Puede empezar unos días antes de ese mes (por ejemplo, la de enero el 31 de diciembre). Las fechas de cada columna se ponen solas.</p>
    <div class="mn-newb"><button type="button" class="ghost" data-x>Cancelar</button><button class="btn" type="submit">Crear la gráfica</button></div></form>`;
  const close = () => { box.hidden = true; box.innerHTML = ''; };
  box.onclick = e => { if (e.target === box || e.target.closest('[data-x]')) close(); };
  box.querySelector('form').onsubmit = e => { e.preventDefault(); const ini = e.target.ini.value; if (!ini || ini < min || ini > max) return flash('Elige un día entre el ' + fmtDia(min) + ' y el ' + fmtDia(max)); const g = crear(ini); close(); if (g) { selId = g.id; section = 'grafica'; history.replaceState(null, '', '#natural/g/' + g.id); render(); flash('Gráfica de ' + fmtMes(g.periodo) + ' creada. Pulsa «Escribir en la hoja» para empezar.'); } };
  setTimeout(() => box.querySelector('input')?.focus(), 50);
}
function crear(ini) {
  const k = mesNuevo(); if (!k || ini < iniMin(k) || ini > finMes(k)) return null;
  const v = vigente(); if (v && ini <= v.inicio) return null;
  const g = { id: 'mn-' + ini, kind: 'grafica', inicio: ini, periodo: k, dias: { 1: { b: 'R' } }, num: v?.num && /^\d+$/.test(v.num) ? String(+v.num + 1) : '', created: Date.now() };
  col.put(g, {}); return g;
}

/* ---------- abrir la hoja (lienzo de Notas, sin puntitos) ---------- */
async function abrirHoja(g) {
  if (!g) return; await notasCol.init();
  const ya = g.nota && notasCol.index.get(g.nota);
  if (ya && !ya.deleted) { location.hash = '#notas/' + g.nota; return; }
  const area = tags.list('areas').find(x => nrm(x.nombre) === 'metodo natural') || tags.add('areas', 'Método Natural', pickColor('areas'));
  const tab = gid(), shared = space.partners ? space.partners() : [];
  const m = { id: gid(), title: 'Método Natural · ' + titulo(g), titleManual: true, tags: [area.id], tabs: [{ id: tab, name: 'Gráfica' }], created: Date.now(), updated: Date.now(), text: '', files: [], valores: {}, plantilla: 'mn', mnRef: g.id, ...(shared.length ? { shared } : {}) };
  await notasCol.put(m, { tabs: { [tab]: [] }, liso: true });
  g.nota = m.id; await save(g);
  location.hash = '#notas/' + m.id;
}

/* ====================== pasar a limpio: leer lo escrito a mano ====================== */
const ZONAS = ['fecha', 'dsem', 'ciclo', 'hora', 'tval', 'grid', 'rel', 'banda', 'moco', 'cerv', 'otros', 'notas'];
const zonaDe = y => ZONAS.find(z => y >= MN[z][0] - (z === 'grid' ? 6 : 0) && y < MN[z][1] + (z === 'grid' ? 6 : 0)) || null;
const sigOf = a => { let h = 0; for (const i of a) { const k = i.id + ':' + (i.p ? i.p.length : String(i.s || '').length); for (let j = 0; j < k.length; j++) h = (h * 31 + k.charCodeAt(j)) | 0; } return a.length + '-' + h; };
function hsl(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; return [h, s, l];
}
// color del lápiz → código de la franja (rojo regla, naranja manchado, verde seco, gris, azul…)
function codigoColor(c) {
  if (!c || c === 'ink' || !/^#[0-9a-f]{6}$/i.test(c)) return null; const [h, s] = hsl(c);
  if (s < .15) return 'g'; if (h < 15 || h >= 315) return 'R'; if (h < 35) return 'r'; if (h < 65) return 'f'; if (h < 190) return 'S'; return 'a';
}
async function recorte(list, b, k = 4) {
  const w = Math.max(8, Math.ceil((b.x2 - b.x1) * k)), h = Math.max(8, Math.ceil((b.y2 - b.y1) * k));
  const paths = list.map(s => { const c = !s.c || s.c === 'ink' ? '#111' : s.c; return inkFill(s) ? `<path fill="${c}" d="${inkPath(s)}"/>` : `<path fill="none" stroke="${c}" stroke-width="${s.w || 3}" stroke-linecap="round" stroke-linejoin="round" d="${inkPath(s)}"/>`; }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${b.x1} ${b.y1} ${b.x2 - b.x1} ${b.y2 - b.y1}"><rect x="${b.x1}" y="${b.y1}" width="${b.x2 - b.x1}" height="${b.y2 - b.y1}" fill="#fff"/>${paths}</svg>`;
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0);
  return cv.toDataURL('image/png').split(',')[1];
}
const LEER_SYS = 'Lees casillas de una gráfica sintotérmica (método natural) escritas a mano en una tablet, en español. Cada imagen es una casilla de una columna (un día). Pueden estar escritas en vertical (giradas 90°): léelas igualmente. ' +
  'Zona «hora»: es la hora en que se tomó la temperatura; devuélvela como H:MM (p. ej. 6:35, 9:10). Si pone S.R. o SR, devuelve "S.R.". Si es solo una raya, devuelve "—". ' +
  'Zonas «moco», «cervix» y «otros»: devuelve el texto tal cual, corto, con mayúscula inicial (p. ej. "Seco", "Moco transparente", "Sens. húmeda"). Zona «notas»: el texto completo. ' +
  'Si una casilla no se puede leer, no la incluyas. Responde SOLO con JSON, sin explicaciones: {"hora":{"12":"6:35"},"moco":{"12":"Seco"},"cervix":{},"otros":{},"notas":""} (las claves son el número de columna).';
async function leer(g, { auto = false } = {}) {
  if (!g?.nota || busy) return;
  const nota = notasCol.index.get(g.nota); if (!nota || nota.deleted) return;
  const its = await hojaItems(g.nota); if (!its) { if (!auto) flash('No he podido abrir la hoja (¿sin conexión?)'); return; }
  const ink = its.filter(i => i.t === 's' && i.k !== 'mark'), txt = its.filter(i => i.t === 'x' && String(i.s || '').trim());
  const sig = sigOf([...ink, ...txt]); if (auto && sig === g.leido) return;
  if (!ink.length && !txt.length) { if (!auto) flash('Aún no hay nada escrito en la hoja'); return; }
  busy = true; const st = $('#mnSt', root); if (st && !auto) { st.hidden = false; st.innerHTML = '<span>Leyendo la hoja…</span>'; }
  try {
    const O = ink.map(s => { const b = inkBox(s); return { s, b, cx: (b.x1 + b.x2) / 2, cy: (b.y1 + b.y2) / 2, w: b.x2 - b.x1, h: b.y2 - b.y1 }; });
    O.forEach(o => { o.z = zonaDe(o.cy); o.c = colOf(o.cx); });
    const enCol = o => o.c >= 1 && o.c <= MN.NC && o.w < MN.CW * 1.6;
    const dias = clone(g.dias || {}), D = n => (dias[n] = dias[n] || {}), quitar = new Set(), res = { t: 0, h: 0, m: 0, b: 0, r: 0 };
    // 1) temperaturas: la marca (X o punto) de cada columna, por su altura en la cuadrícula
    const gr = O.filter(o => o.z === 'grid' && enCol(o) && o.h < MN.RH * 1.6), grupos = [];
    for (const o of gr.sort((a, b) => a.c - b.c || a.cy - b.cy)) {
      const k = o.s.c || 'ink', gp = grupos.find(x => x.c === o.c && x.k === k && Math.abs(x.cy - o.cy) < MN.RH * .55);
      if (gp) { gp.os.push(o); gp.x1 = Math.min(gp.x1, o.b.x1); gp.x2 = Math.max(gp.x2, o.b.x2); gp.y1 = Math.min(gp.y1, o.b.y1); gp.y2 = Math.max(gp.y2, o.b.y2); gp.cy = (gp.y1 + gp.y2) / 2; }
      else grupos.push({ c: o.c, k, os: [o], x1: o.b.x1, x2: o.b.x2, y1: o.b.y1, y2: o.b.y2, cy: o.cy });
    }
    const porColor = {}; grupos.forEach(x => { (porColor[x.k] = porColor[x.k] || new Set()).add(x.c); });
    const tk = Object.keys(porColor).sort((a, b) => porColor[b].size - porColor[a].size)[0];
    const cols = new Set(grupos.filter(x => x.k === tk).map(x => x.c));
    for (const c of cols) {
      const gs = grupos.filter(x => x.k === tk && x.c === c).sort((a, b) => (b.x2 - b.x1) * (b.y2 - b.y1) - (a.x2 - a.x1) * (a.y2 - a.y1));
      const v = yTemp(gs[0].cy); if (v < MN.TMIN - .05 || v > MN.TMAX + .05) continue;
      gs.forEach(x => x.os.forEach(o => quitar.add(o.s.id))); D(c).t = v; const ot = gs.slice(1).map(x => yTemp(x.cy)).filter(x => x !== v); if (ot.length) D(c).ot = [...new Set(ot)]; else delete D(c).ot; res.t++;
    }
    // línea básica dibujada a mano: una raya larga horizontal en la cuadrícula
    const raya = O.filter(o => o.z === 'grid' && o.w >= MN.CW * 3 && o.h < MN.RH * .8).sort((a, b) => b.w - a.w)[0];
    const basal = raya ? yTemp(raya.cy) : null; if (raya) quitar.add(raya.s.id);
    // 2) franja de regla / secos (por el color) y días remarcados
    for (const o of O.filter(o => o.z === 'banda' && enCol(o))) { const k = codigoColor(o.s.c); if (k) { D(o.c).b = k; res.b++; quitar.add(o.s.id); } }
    for (const c of new Set(O.filter(o => o.z === 'rel' && enCol(o)).map(o => o.c))) { D(c).r = 1; res.r++; }
    O.filter(o => o.z === 'rel' && enCol(o)).forEach(o => quitar.add(o.s.id)); // ya queda la marca limpia: lo pintado a mano se quita (↶ lo recupera)
    // 3) horas, moco, cérvix, otros y anotaciones: tecleado se toma tal cual; a mano lo lee Claude
    const MAP = { hora: 'h', moco: 'm', cerv: 'c', otros: 'o' }, pend = [];
    for (const x of txt) { const z = zonaDe(x.y + 12), c = colOf(x.x + 12); if (MAP[z] && c >= 1 && c <= MN.NC) { D(c)[MAP[z]] = String(x.s).trim(); quitar.add(x.id); res[z === 'hora' ? 'h' : 'm']++; } else if (z === 'notas') { g.notas = [g.notas, String(x.s).trim()].filter(Boolean).join('\n'); quitar.add(x.id); } }
    for (const z of Object.keys(MAP)) {
      const cs = [...new Set(O.filter(o => o.z === z && enCol(o)).map(o => o.c))];
      for (const c of cs) { const list = O.filter(o => o.z === z && o.c === c && enCol(o)); pend.push({ z, c, list, b: { x1: MN.X0 + (c - 1) * MN.CW - 8, x2: MN.X0 + c * MN.CW + 8, y1: MN[z][0] - 4, y2: MN[z][1] + 4 } }); }
    }
    const nl = O.filter(o => o.z === 'notas'); if (nl.length) pend.push({ z: 'notas', c: 0, list: nl, b: { x1: MN.X0 - 10, x2: MN.X1 + 10, y1: MN.notas[0] - 4, y2: MN.notas[1] + 4 } });
    let leidos = null;
    if (pend.length) {
      if (await agente.ensureKey()) {
        try {
          const content = [];
          for (const p of pend.slice(0, 90)) { content.push({ type: 'text', text: p.z === 'notas' ? 'notas:' : `${p.z === 'cerv' ? 'cervix' : p.z} · columna ${p.c}:` }); content.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: await recorte(p.list.map(o => o.s), p.b, p.z === 'notas' ? 1.5 : 4) } }); }
          content.push({ type: 'text', text: 'Lee estas casillas y responde solo con el JSON.' });
          const out = await agente.once({ system: LEER_SYS, content, max_tokens: 2000, tipo: 'Leer gráficas (Método Natural)' });
          leidos = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
        } catch (e) { console.warn('leer hoja', e); if (!auto) flash('No he podido leer la letra (' + (String(e.message || e).startsWith('api-') ? 'Claude: ' + e.message : 'sin conexión') + '). Las temperaturas sí.'); }
      } else if (!auto) flash('Para leer las horas y el moco, pon tu clave de Claude en el asistente (✦ → ⚙). Las temperaturas ya están.');
    }
    if (leidos) {
      for (const p of pend) {
        const zk = p.z === 'cerv' ? 'cervix' : p.z, v = p.z === 'notas' ? leidos.notas : leidos[zk]?.[p.c] ?? leidos[zk]?.[String(p.c)];
        const s = String(v ?? '').trim(); if (!s) continue;
        if (p.z === 'notas') g.notas = [g.notas, s].filter(Boolean).join('\n'); else { D(p.c)[MAP[p.z]] = s; res[p.z === 'hora' ? 'h' : 'm']++; }
        p.list.forEach(o => quitar.add(o.s.id)); // ya está escrito a limpio: se quita lo de a mano (se puede deshacer)
      }
    }
    // guardar los datos y dejar la hoja ordenada
    Object.keys(dias).forEach(n => { if (!Object.keys(dias[n] || {}).length) delete dias[n]; });
    const antes = clone({ dias: g.dias || {}, notas: g.notas || '', basal: g.basal ?? null, leido: g.leido || '' });
    g.dias = dias; if (basal != null && g.basal == null) g.basal = basal;
    let quitados = [];
    if (quitar.size) await editHoja(g.nota, (arr, doc) => { quitados = arr.filter(i => quitar.has(i.id)); const keep = arr.filter(i => !quitar.has(i.id)); arr.length = 0; arr.push(...keep); });
    const rest = [...ink, ...txt].filter(i => !quitar.has(i.id)); g.leido = sigOf(rest);
    await save(g);
    const partes = [res.t && res.t + ' temperatura' + (res.t > 1 ? 's' : ''), res.h && res.h + ' hora' + (res.h > 1 ? 's' : ''), res.m && res.m + ' anotacion' + (res.m > 1 ? 'es' : ''), res.b && 'la franja', res.r && 'los días remarcados'].filter(Boolean);
    const msg = partes.length ? 'A limpio: ' + partes.join(', ') + '.' : 'No he encontrado nada nuevo que ordenar.';
    undoInfo = partes.length ? { id: g.id, msg, antes, quitados, nota: g.nota } : null;
    if (section === 'grafica' && sel()?.id === g.id) { renderGrafica(); } if (!auto || partes.length) flash(msg);
  } finally { busy = false; }
}
async function deshacer() {
  const u = undoInfo, g = u && col.index.get(u.id); if (!g) return; undoInfo = null;
  Object.assign(g, { dias: u.antes.dias, notas: u.antes.notas, leido: u.antes.leido }); if (u.antes.basal == null) delete g.basal; else g.basal = u.antes.basal;
  if (u.quitados.length) await editHoja(u.nota, arr => { const ids = new Set(arr.map(i => i.id)); u.quitados.forEach(i => { if (!ids.has(i.id)) arr.push(i); }); });
  await save(g); renderGrafica(); flash('Deshecho: la hoja vuelve a estar como la escribiste.');
}

/* ---------- datos de la gráfica (formulario) ---------- */
function onForm(e) {
  const f = e.target.closest('[data-f]'); if (!f) return; const g = sel(); if (!g) return; const k = f.dataset.f;
  if (k === 'inicio') { const v = f.value; if (!v) return; const l = graficas(), i = l.findIndex(x => x.id === g.id); if ((l[i - 1] && v <= l[i - 1].inicio) || (l[i + 1] && v >= l[i + 1].inicio)) { flash('Esa fecha choca con la gráfica de al lado'); f.value = g.inicio; return; } g.inicio = v; g.periodo = periodoDe(v, g.periodo); }
  else if (k === 'basal') { const t = numT(f.value); if (t == null) delete g.basal; else g.basal = t; }
  else if (k === 'revisado') { if (f.checked) delete g.revisar; }
  else g[k] = f.value;
  save(g); if (k === 'notas' || k === 'num') renderPreview(); else renderGrafica();
}

/* ====================== montaje y rutas ====================== */
export async function mount(el) {
  root = el;
  el.innerHTML = `<div class="fin mn">
   <header class="fin-head"><div class="fin-title"><h1>Método Natural</h1><nav class="fin-tabs"><a class="fin-tab" data-sec="grafica" href="#natural">Gráfica</a><a class="fin-tab" data-sec="historico" href="#natural/historico">Histórico</a><a class="fin-tab" data-sec="normas" href="#natural/normas">Normas</a></nav></div></header>
   <div class="mn-host" id="mnGraf"></div><div class="mn-host" id="mnHist" hidden></div><div class="mn-host" id="mnNorm" hidden></div></div>`;
  await col.init(); await notasCol.init(); await tags.init(); seedTags();
  registerTpl('mn', meta => { const g = col.index.get(meta.mnRef); return plantillaMN(g ? titulo(g) : meta.title, g || {}, { hoy: dkey(), len: g ? lenOf(g) : 0 }); });
  el.addEventListener('click', e => {
    const s = e.target.closest('[data-sec]'); if (s) { if (!plainClick(e)) return; e.preventDefault(); return route(s.dataset.sec); }
    const g = e.target.closest('[data-g]'); if (g) { if (!plainClick(e)) return; e.preventDefault(); return route('g/' + g.dataset.g); }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'nuevo') return dialogoNuevo();
    if (a === 'leer') return leer(sel());
    if (a === 'deshacer') return deshacer();
    if (e.target.closest('[data-hoja]')) return abrirHoja(sel());
  });
  el.addEventListener('change', onForm);
  let t = null; const later = () => { clearTimeout(t); t = setTimeout(() => { if (!el.closest('.view')?.hidden) section === 'grafica' ? renderPreview() : render(); }, 250); };
  on('change', d => { if (d.col === 'natural') later(); if (d.col === 'notas' && d.id && d.id === sel()?.nota) later(); });
  on('remote', d => { if (d.col === 'natural') { later(); const g = col.index.get(d.id); if (g?.nota) repaintTpl(g.nota); } if (d.col === 'notas' && d.id === sel()?.nota) later(); });
  render();
}
export function enter() { if (section === 'grafica') { renderGrafica(); const g = sel(); if (g?.nota && agente.hasKey()) setTimeout(() => leer(g, { auto: true }), 400); } else render(); }
// #natural · #natural/g/<id> · #natural/historico · #natural/normas · #natural/nuevo
export function route(sub) {
  const [s, id] = String(sub || '').split('/');
  if (s === 'nuevo') { section = 'grafica'; render(); dialogoNuevo(); history.replaceState(null, '', '#natural'); return; }
  if (s === 'g' && id) { selId = id; section = 'grafica'; }
  else if (s === 'historico' || s === 'normas') section = s;
  else { section = 'grafica'; if (!sub) selId = null; }
  render();
  if (section === 'grafica') { const g = sel(); if (g?.nota && agente.hasKey()) setTimeout(() => leer(g, { auto: true }), 400); }
  if (location.hash.startsWith('#natural')) history.replaceState(null, '', '#natural' + (section === 'grafica' ? (selId && selId !== vigente()?.id ? '/g/' + selId : '') : '/' + section));
}
export function newItem() { route('nuevo'); }
export function leave() {}

/* ====================== asistente ====================== */
const plano = g => g && ({ id: g.id, mes: titulo(g), inicio: g.inicio, duracion_ciclo: lenOf(g) || null, linea_basica: g.basal ?? null, numero: g.num || null, anotaciones: g.notas || '', aviso: g.revisar || undefined,
  dias: filas(g).map(r => ({ dia_ciclo: r.n, fecha: r.fecha, hora: r.h || undefined, temperatura: r.t ?? undefined, otras_tomas: r.ot?.length ? r.ot : undefined, descartada: r.dis ? true : undefined, relaciones: r.r ? true : undefined, franja: r.b ? BANDAS[r.b]?.n : undefined, marca: r.e || undefined, moco: r.m || undefined, cervix: r.c || undefined, otros: r.o || undefined })).filter(d => Object.keys(d).length > 2) });
const buscar = q => { if (!q) return sel(); const l = graficas(); return l.find(g => g.id === q) || l.find(g => g.inicio === q) || l.filter(g => g.periodo === q || g.inicio.startsWith(q)).pop() || null; };
export const agentDef = {
  nombre: 'Método Natural',
  context: () => { const v = vigente(); return `Método Natural (registro sintotérmico de Berna y Patrick). ${v ? 'Gráfica vigente: ' + titulo(v) + ', empezó el ' + fmtDia(v.inicio) + (colHoy(v) >= 1 ? ' (hoy es el día ' + colHoy(v) + ' del ciclo)' : '') + '.' : 'Aún no hay gráficas.'} Hay ${graficas().length} gráficas guardadas. Sección abierta: ${section}. No decidas tú si un día es fértil o infértil: cita sus normas (herramienta normas) y, ante dudas, recomienda consultarlo con su monitora.`; },
  tools: [
    { name: 'listar_graficas', label: 'Mirando las gráficas', description: 'Lista las gráficas del Método Natural (una por ciclo): id, mes, inicio, duración del ciclo y nº de temperaturas apuntadas.',
      input_schema: { type: 'object', properties: {} },
      run: () => ({ graficas: graficas().map(g => ({ id: g.id, mes: titulo(g), inicio: g.inicio, duracion_ciclo: lenOf(g) || null, temperaturas: Object.values(g.dias || {}).filter(d => d?.t != null).length })) }) },
    { name: 'ver_grafica', label: 'Leyendo la gráfica', description: 'Datos día a día de una gráfica: fecha, hora de toma, temperatura, franja (regla/seco), relaciones, moco, cérvix, línea básica y anotaciones. Por defecto, la que está abierta o la vigente.',
      input_schema: { type: 'object', properties: { grafica: { type: 'string', description: 'id, fecha de inicio (AAAA-MM-DD) o mes (AAAA-MM)' } } },
      run: ({ grafica } = {}) => { const g = buscar(grafica); return g ? plano(g) : { error: 'No encuentro esa gráfica' }; } },
    { name: 'anotar_dia', label: 'Apuntando en la gráfica', description: 'Apunta o corrige un día de una gráfica (por defecto la vigente). Indica dia_ciclo o fecha. Campos: hora (H:MM), temperatura (número, p. ej. 36.45), relaciones (true/false), franja (R regla, r manchado, S seco, f moco infértil, F moco fértil), moco, cervix, otros, marca (1, 2, 3, X…).',
      input_schema: { type: 'object', properties: { grafica: { type: 'string' }, dia_ciclo: { type: 'number' }, fecha: { type: 'string' }, hora: { type: 'string' }, temperatura: { type: 'number' }, relaciones: { type: 'boolean' }, franja: { type: 'string', enum: ['R', 'r', 'S', 'g', 'f', 'F', 'a', ''] }, moco: { type: 'string' }, cervix: { type: 'string' }, otros: { type: 'string' }, marca: { type: 'string' } } },
      run: i => {
        const g = buscar(i.grafica) || vigente(); if (!g) return { error: 'No hay gráficas' };
        const n = i.dia_ciclo || (i.fecha ? diff(g.inicio, i.fecha) + 1 : colHoy(g)); if (!(n >= 1 && n <= MN.NC)) return { error: 'Ese día no cae en esta gráfica (días 1–40)' };
        const d = { ...(diaDe(g, n) || {}) };
        if (i.hora != null) d.h = i.hora; if (i.temperatura != null) d.t = numT(i.temperatura); if (i.relaciones != null) { if (i.relaciones) d.r = 1; else delete d.r; }
        if (i.franja != null) { if (i.franja) d.b = i.franja; else delete d.b; } if (i.moco != null) d.m = i.moco; if (i.cervix != null) d.c = i.cervix; if (i.otros != null) d.o = i.otros; if (i.marca != null) d.e = i.marca;
        g.dias = { ...(g.dias || {}), [n]: d }; save(g); if (section === 'grafica') render(); return { ok: true, grafica: titulo(g), dia_ciclo: n, fecha: addD(g.inicio, n - 1), dia: d };
      } },
    { name: 'normas', label: 'Consultando las normas', description: 'Devuelve sus normas e instrucciones del método: fases, normas para posponer embarazo, línea básica, regla 3/6 y excepciones, moco, autopalpación del cérvix, cálculo y apuntes.',
      input_schema: { type: 'object', properties: {} },
      run: () => ({ normas: (normas()?.secciones || []).map(s => ({ titulo: s.titulo, texto: s.texto })) }) },
  ],
};
