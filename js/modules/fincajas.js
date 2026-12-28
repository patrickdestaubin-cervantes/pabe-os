// Finanzas · Caja: las dos cajas en una, con las etiquetas «Empresa» y «Personal».
// Empresa: se lee en directo de la web de la caja de empresa. El enlace, con su clave, se pega una vez y queda en los ajustes de Finanzas en la nube (Patrick y Berna); nunca en este repositorio.
// Personal: lo que ya trae fincaja.js. El aparato de Patrick deja una copia en la colección «finanzas» para que Berna vea lo mismo.
import { collection, tags, uiPrefs } from '../store.js';
import { space } from '../space.js';
import { fitPop } from '../ui.js';
import { unir, revisarRemesas } from '../cajas.js';
import * as FC from './fincaja.js';

const col = collection('finanzas');
const COPIA = 'caja-personal';
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'], DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const nf = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
const eur = (v, s) => (v < -0.5 ? '−' : s && v > 0.5 ? '+' : '') + nf.format(Math.abs(Math.round(v))) + ' €';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const lab = s => { const d = pd(s); return d.getDate() + ' ' + MES[d.getMonth()]; };
const hoyLocal = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

let H = {}; export function setup(h) { H = h; }
let E = null, errE = '', ultimo = 0, trayendo = false, copia = null, copiando = false;
try { E = JSON.parse(localStorage.getItem('pabe:caja-empresa') || 'null'); } catch (e) {}

/* ---------- datos ---------- */
const acceso = () => col.cfg?.cajaEmpresa || null;
const api = (a, ruta, extra = '') => a.base + '/api/public/' + ruta + '?k=' + encodeURIComponent(a.k) + extra;
async function leer(a) {
  const j = async u => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'clave' : 'red'); return r.json(); };
  const [est, con, pe, pc] = await Promise.all([j(api(a, 'caja')), j(api(a, 'caja', '&empresa=constructora')), j(api(a, 'caja-peticiones')), j(api(a, 'caja-peticiones', '&empresa=constructora'))]);
  if (!Array.isArray(est.data?.movimientos)) throw new Error('red');
  return { est: est.data, con: Array.isArray(con.data?.movimientos) ? con.data : null, act: est.updated_at, pet: [...(pe.peticiones || []), ...(pc.peticiones || [])], leido: Date.now() };
}
const guardar = () => { try { localStorage.setItem('pabe:caja-empresa', JSON.stringify(E)); } catch (e) {} };
export async function refresh(force) {
  const a = acceso(); if (!a || trayendo || (!force && Date.now() - ultimo < 5 * 60e3)) return;
  trayendo = true; ultimo = Date.now();
  try { E = await leer(a); errE = ''; guardar(); } catch (e) { errE = e.message === 'clave' ? 'El enlace de la caja de empresa ya no vale. Vuelve a conectarla.' : 'Sin conexión con la caja de empresa.'; }
  finally { trayendo = false; }
  H.go?.(null);
}
// Patrick deja la copia; Berna la lee
function personal() {
  const D = FC.cajaData();
  if (D) {
    if (space.isOwner && D.gen && !copiando && col.index.get(COPIA)?.gen !== D.gen) { copiando = true; const { anual, nom, nom_cmp, ...c } = D; Promise.resolve().then(() => col.put({ id: COPIA, kind: 'copia-caja', gen: D.gen }, c)).finally(() => { copiando = false; }); }
    return D;
  }
  const m = col.index.get(COPIA); if (!m || m.deleted) return null;
  if (copia?.gen !== m.gen && !copiando) { copiando = true; col.load(COPIA).then(d => { if (d?.ev) { copia = { ...d, gen: m.gen }; H.go?.(null); } }).finally(() => { copiando = false; }); }
  return copia;
}
function datos() {
  const per = personal(), e = acceso() && E; if (!per && !e) return null;
  const d = { est: e ? E.est : null, con: e ? E.con : null, per, hoy: hoyLocal() };
  return { d, U: unir(d), per, e };
}
// Caja personal con las nóminas de la empresa: la vista «Personal» y la de «Todas» dicen siempre lo mismo
function personalUnida(X) {
  if (!X.e) return X.per;
  const ev = X.U.dias.flatMap(g => g.movs.filter(m => m.caja === 'personal').map(m => m.src.d ? m.src : { ...m.src, d: m.d, t: m.t, v: m.v, p: m.prev, g: 'Ingresos' }));
  return { ...X.per, ev };
}

/* ---------- pantalla ---------- */
const vista = () => uiPrefs.get('fin-cajas')?.v || 'todas';
const chip = et => { const t = tags.list('fin-caja').find(x => x.id === et.toLowerCase()); return '<span class="tb-tag cj-tag" style="--c:' + esc(t?.color || '#8B8B94') + '">' + esc(t?.nombre || et) + '</span>'; };
const NOM = { estudio: 'Estudio', constructora: 'Constructora', personal: 'Personal' };
const etq = c => c === 'personal' ? 'Personal' : 'Empresa';

function avisos(X) {
  const { U } = X, a = [];
  for (const c of U.cajas) {
    if (c.neg.length) a.push(['mal', `<b>${c.nombre} baja de cero.</b> Primer día: ${lab(c.neg[0].d)} (${eur(c.neg[0].v)}). El peor: ${lab(c.min.d)} (${eur(c.min.v)}).`]);
    else a.push(['bien', `<b>${c.nombre} no baja de cero.</b> Mínimo: ${eur(c.min.v)}, el ${lab(c.min.d)}.`]);
  }
  if (X.per && X.e) {
    for (const n of U.descuadre) a.push(['mal', `<b>La nómina del ${lab(n.d)} no cuadra.</b> Empresa paga ${eur(n.emp)} y Personal espera ${eur(n.per)}.${n.propia ? '' : ' Aquí se usa lo que paga la empresa.'}`]);
    if (!U.descuadre.length && U.nominas.length) a.push(['bien', '<b>Las nóminas cuadran</b> entre la empresa y la personal.']);
  }
  // sin una de las dos cajas no se puede saber si mover una nómina deja la otra en negativo
  if (!X.per) a.push(['ojo', '<b>Falta la caja personal.</b> Hasta que llegue no se pueden revisar las nóminas.']);
  if (!X.e) a.push(['ojo', '<b>Falta la caja de empresa.</b> Solo se revisa la personal.']);
  if (X.e && X.per) for (const r of revisarRemesas(X.d, U)) {
    const si = r.pruebas.find(p => p.cabe), no = r.pruebas[0]?.malas[0];
    a.push([si ? 'ojo' : 'nota', `<b>${esc(r.t)}, ${eur(-r.v)} el ${lab(r.d)}: fuera de remesa.</b> ` + (si ? `Se puede pasar al ${lab(si.a)} sin que ninguna caja baje de cero.` : no ? `No se puede mover: el ${lab(r.pruebas[0].a)} dejaría ${esc(no.nombre)} en ${eur(no.v)}.` : 'No hay otra remesa cercana.')]);
  }
  const v = { mal: 0, ojo: 1, nota: 2, bien: 3 };
  return a.sort((x, y) => v[x[0]] - v[y[0]]);
}
const ICO = { mal: '✕', ojo: '!', nota: '·', bien: '✓' };

function dibuja(svg, U, c) {
  const pinta = () => {
    const W = svg.clientWidth, Hh = 150, L = 44, R = 8, T = 12, B = 22; if (!W) return;
    const t0 = pd(U.hoy).getTime(), fin = U.fin > '9000' ? U.dias[U.dias.length - 1]?.d || U.hoy : U.fin, t1 = Math.max(pd(fin).getTime(), t0 + 864e5);
    const pts = [{ t: t0, v: c.saldo }, ...U.dias.map(g => ({ t: pd(g.d).getTime(), v: g.saldo[c.id] }))];
    const vals = [0, ...pts.map(p => p.v)], ran = Math.max(...vals) - Math.min(...vals) || 1, pot = 10 ** Math.floor(Math.log10(ran / 2)), st = Math.max(500, Math.ceil(ran / 3 / pot) * pot);
    const lo = Math.floor(Math.min(...vals) / st) * st, hi = Math.max(st, Math.ceil(Math.max(...vals) / st) * st);
    const x = t => L + (W - L - R) * (t - t0) / (t1 - t0), y = v => T + (Hh - T - B) * (hi - v) / (hi - lo);
    let g = ''; for (let v = lo; v <= hi; v += st) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${(v / 1000).toLocaleString('es-ES')}k</text>`;
    const h = pd(U.hoy); for (let m = new Date(h.getFullYear(), h.getMonth() + 1, 1); m.getTime() <= t1; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) g += `<text x="${x(m.getTime())}" y="${Hh - 5}" text-anchor="middle">1 ${MES[m.getMonth()]}</text>`;
    let d = `M${x(t0)} ${y(pts[0].v)}`; pts.slice(1).forEach(p => { d += ` H${x(p.t)} V${y(p.v)}`; }); d += ` H${x(t1)}`;
    g += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--ink)"/><path d="${d} V${y(0)} H${x(t0)}Z" fill="var(--fill)" opacity=".7"/><path d="${d}" fill="none" stroke="var(--ink)" stroke-width="2"/>`;
    g += `<circle cx="${x(pd(c.min.d).getTime())}" cy="${y(c.min.v)}" r="4" fill="${c.min.v < 0 ? 'var(--out)' : 'var(--warn)'}"/>`;
    svg.innerHTML = g;
  };
  new ResizeObserver(pinta).observe(svg);
}

function filas(U, ver, list) {
  return U.dias.map(g => {
    let ms = g.movs.filter(m => ver.includes(m.caja)); if (!ms.length) return '';
    const nomE = ms.filter(m => m.nomina && m.caja !== 'personal'), nomP = ms.filter(m => m.nomina && m.caja === 'personal'), par = nomE.length && nomP.length;
    if (par) ms = ms.filter(m => !m.nomina);
    const suma = a => a.reduce((s, m) => s + m.v, 0);
    const ped = m => m.caja !== 'personal' && m.ref ? `<button class="fcj-ed" data-pide="${list.push(m) - 1}" title="Pedir un cambio" aria-label="Pedir un cambio en ${esc(m.t.slice(0, 60))}">✎</button>${pendiente(m) ? '<span class="bdg">petición enviada</span>' : ''}` : '';
    const nomina = par ? `<details class="cj-nom"><summary><span>Nómina de Patrick y Berna</span><span class="cj-par">${chip('Empresa')}<span class="am neg">${eur(suma(nomE), 1)}</span>${chip('Personal')}<span class="am pos">${eur(suma(nomP), 1)}</span></span></summary>${nomE.map(m => `<div class="it"><span>${esc(m.t)}${ped(m)}</span><span class="am neg">${eur(m.v, 1)}</span></div>`).join('')}</details>` : '';
    const its = ms.map(m => `<div class="it${m.prev ? ' p' : ''}"><span>${esc(m.t)}${m.prev ? ' · previsto' : ''}<span class="ch">${chip(etq(m.caja))}${m.caja === 'constructora' ? '<span class="cj-sub">Constructora</span>' : ''}${ped(m)}</span></span><span class="am ${m.v > 0 ? 'pos' : 'neg'}">${eur(m.v, 1)}</span></div>`).join('');
    const cs = U.cajas.filter(c => ver.includes(c.id)), rojo = cs.some(c => g.saldo[c.id] < 0);
    return `<div class="day${rojo ? ' n' : ''}"><div class="dd"><b>${lab(g.d)}</b><span>${DIA[pd(g.d).getDay()]}</span></div><div>${nomina}${its}</div><div class="cj-sal">${cs.map(c => `<div><small>${c.nombre}</small><b class="${g.saldo[c.id] < 0 ? 'neg' : ''}">${eur(g.saldo[c.id])}</b></div>`).join('')}</div></div>`;
  }).join('');
}
const pendiente = m => (E?.pet || []).some(p => p.estado === 'pendiente' && p.ref === m.ref && p.caja === (m.caja === 'constructora' ? 'constructora' : 'actual'));

const conectar = () => `<div class="cj-con"><b>Conecta la caja de empresa</b><p>Pega el enlace completo de la web de la caja de empresa. Solo hay que hacerlo una vez: vale para todos tus aparatos y para Berna.</p><form data-con><input type="url" inputmode="url" placeholder="https://…" aria-label="Enlace de la caja de empresa" required><button>Conectar</button></form><p class="cj-err" role="alert">${esc(errE)}</p></div>`;

export function render(el) {
  const X = datos(), v = vista(), list = [];
  const seg = `<div class="mv-f"><div class="seg" data-k="caja">${[['todas', 'Todas'], ['empresa', 'Empresa'], ['personal', 'Personal']].map(([k, t]) => `<button data-caja="${k}" class="${v === k ? 'on' : ''}" aria-pressed="${v === k}">${t}</button>`).join('')}</div></div>`;
  const con = acceso() && !/clave|Vuelve/.test(errE) ? '' : conectar();
  if (v === 'personal') {
    el.innerHTML = `<div class="fcj cj-top">${seg}</div><div data-per></div>`; const h = el.querySelector('[data-per]');
    if (X?.per) FC.renderCaja(h, personalUnida(X)); else h.innerHTML = '<div class="fcj"><p class="sub">Aún no han llegado los datos de la caja personal.</p></div>';
    el._list = h._list; el._cj = []; return;
  }
  const ver = v === 'empresa' ? ['estudio', 'constructora'] : ['estudio', 'constructora', 'personal'], U = X?.U, cs = (U?.cajas || []).filter(c => ver.includes(c.id));
  const fuente = c => c.id === 'personal' ? X.per.fuente : (c.id === 'estudio' ? E.est : E.con)?.fecha_txt;
  el.innerHTML = `<div class="fcj cj">${seg}${con}${errE && !con ? `<p class="cj-err" role="alert">${esc(errE)}${E ? ' Se muestra lo último que llegó.' : ''}</p>` : ''}${!U || !cs.length ? '<p class="sub">Aún no hay datos que mostrar.</p>' : `
  <div class="cj-cajas">${cs.map(c => `<section><div class="cj-h">${chip(c.etiqueta)}<span>${c.nombre === c.etiqueta ? '' : c.nombre}</span></div><b class="cj-v${c.saldo < 0 ? ' neg' : ''}">${eur(c.saldo)}</b><small>${esc(fuente(c) || '')}</small><svg data-g="${c.id}" role="img" aria-label="Saldo previsto de ${c.nombre}. Mínimo ${eur(c.min.v)} el ${lab(c.min.d)}"></svg></section>`).join('')}</div>
  <h2>REVISIÓN</h2><ul class="cj-rev">${avisos(X).filter(a => v === 'todas' || !/<b>Personal /.test(a[1])).map(([k, t]) => `<li class="${k}"><i aria-hidden="true">${ICO[k]}</i><span>${t}</span></li>`).join('')}</ul>
  <h2>DÍA A DÍA</h2><p class="sub">Saldo de cada caja al cierre del día, si todo se cobra y se paga en su fecha.</p>${filas(U, ver, list)}`}</div>`;
  el._list = []; el._cj = list;
  el.querySelectorAll('svg[data-g]').forEach(s => dibuja(s, U, U.cajas.find(c => c.id === s.dataset.g)));
}
export function kpis() {
  const X = datos(); if (!X) return '';
  return X.U.cajas.map(c => `<div class="fin-k"><span>${c.nombre} · mín. ${lab(c.min.d)}</span><b class="${c.min.v < 0 ? 'neg' : ''}">${eur(c.min.v)}</b></div>`).join('');
}

/* ---------- acciones ---------- */
export function bind(el) {
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-caja]'); if (b) { uiPrefs.set('fin-cajas', { v: b.dataset.caja }); return H.go?.(null); }
    const p = e.target.closest('[data-pide]'); if (p) { e.preventDefault(); pedir(p, el._cj?.[+p.dataset.pide]); }
  });
  el.addEventListener('submit', async e => {
    const f = e.target.closest('[data-con]'); if (!f) return; e.preventDefault();
    const out = f.parentElement.querySelector('.cj-err'), bt = f.querySelector('button'); let a = null;
    try { const u = new URL(f.querySelector('input').value.trim()), k = u.searchParams.get('k'); if (u.protocol === 'https:' && k) a = { base: u.origin, k }; } catch (x) {}
    if (!a) { out.textContent = 'A ese enlace le falta la clave. Cópialo entero desde la barra de direcciones de la caja de empresa.'; return; }
    bt.disabled = true; out.textContent = 'Conectando…';
    try { E = await leer(a); } catch (x) { bt.disabled = false; out.textContent = x.message === 'clave' ? 'La caja de empresa no acepta esa clave. Copia el enlace otra vez.' : 'No se ha podido leer la caja de empresa. Revisa el enlace y la conexión.'; return; }
    errE = ''; ultimo = Date.now(); guardar(); await col.setCfg({ ...(col.cfg || {}), cajaEmpresa: a }); H.go?.(null);
  });
}
// Petición a la caja de empresa: el mismo buzón de su web. La aplica quien lleva el cashflow; aquí no se cambia ninguna cifra.
function pedir(anchor, m) {
  if (!m) return; document.querySelector('.fcj-pop')?.remove();
  const pop = document.createElement('div'); pop.className = 'fcj-pop';
  pop.innerHTML = `<b>${esc(m.t)}</b><span class="sub">${eur(m.v, 1)} · ${lab(m.d)}</span><label>¿Qué hay que cambiar?<textarea rows="3" maxlength="900" placeholder="Por ejemplo: pasar al 29 de enero"></textarea></label><p class="cj-err" role="alert"></p><div class="fcj-pb"><button data-x>Cancelar</button><button class="on" data-ok>Enviar petición</button></div>`;
  document.body.appendChild(pop); fitPop(pop, anchor);
  const ta = pop.querySelector('textarea'), err = pop.querySelector('.cj-err'), ok = pop.querySelector('[data-ok]');
  const close = () => { pop.remove(); removeEventListener('pointerdown', out, true); };
  const out = e => { if (!pop.contains(e.target)) close(); }; setTimeout(() => addEventListener('pointerdown', out, true));
  pop.querySelector('[data-x]').onclick = close;
  ok.onclick = async () => {
    const texto = ta.value.trim(), a = acceso(); if (!texto) { err.textContent = 'Escribe qué hay que cambiar.'; return ta.focus(); }
    ok.disabled = true; err.textContent = '';
    try {
      const r = await fetch(api(a, 'caja-peticiones', m.caja === 'constructora' ? '&empresa=constructora' : ''), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ref: m.ref, accion: 'comentario', autor: space.isOwner ? 'Patrick' : 'Berna', texto, fecha: m.src.fecha, concepto: m.t.slice(0, 1000), importe: m.v, tipo: m.v > 0 ? 'cobro' : 'pago' }) });
      if (!r.ok) throw 0; const j = await r.json(); E.pet = [j.peticion, ...(E.pet || [])]; guardar(); close(); H.go?.(null);
    } catch (x) { ok.disabled = false; err.textContent = 'No se ha enviado. Comprueba la conexión y vuelve a intentarlo.'; }
  };
  ta.focus();
}
