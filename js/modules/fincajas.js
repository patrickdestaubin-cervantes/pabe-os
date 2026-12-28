// Finanzas · Caja: las dos cajas en una, con las etiquetas «Empresa» y «Personal».
// Empresa: se lee en directo de la web de la caja de empresa. El enlace, con su clave, se pega una vez y queda en los ajustes de Finanzas en la nube (Patrick y Berna); nunca en este repositorio.
// Personal: lo que ya trae fincaja.js. El aparato de Patrick deja una copia en la colección «finanzas» para que Berna vea lo mismo.
import { collection, tags, uiPrefs } from '../store.js';
import { space } from '../space.js';
import { unir, revisarRemesas } from '../cajas.js';
import * as FC from './fincaja.js';
import { pintar, esc, eur, ACCIONES, firma, fechaHora } from './cajaweb.js';

const col = collection('finanzas');
const COPIA = 'caja-personal';
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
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
  return { est: est.data, con: Array.isArray(con.data?.movimientos) ? con.data : null, act: est.updated_at, actCon: con.updated_at, pet: [...(pe.peticiones || []), ...(pc.peticiones || [])], leido: Date.now() };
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

/* ---------- pantalla: el mismo formato que la web de la caja de empresa ---------- */
const VISTAS = [['todas', 'Todas'], ['estudio', 'Empresa · Estudio'], ['constructora', 'Empresa · Constructora'], ['personal', 'Personal']];
const vista = () => { const v = uiPrefs.get('fin-cajas')?.v; return v === 'empresa' ? 'estudio' : VISTAS.some(x => x[0] === v) ? v : 'todas'; };
const chip = (et, t = et) => { const c = tags.list('fin-caja').find(x => x.id === et.toLowerCase())?.color || '#8B8B94'; return `<span class="mchip cw-et" style="--c:${esc(c)}">${esc(t)}</span>`; };
const autor = () => space.isOwner ? 'Patrick' : 'Berna';
let S = { ui: null, abierta: null, anim: false, sello: '', lineas: [], v: '' }, quita = null;
let gestion = false; try { gestion = localStorage.getItem('pabe:caja-gestion') === '1'; } catch (e) {}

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
const conectar = () => `<div class="cj-con"><b>Conecta la caja de empresa</b><p>Pega el enlace completo de la web de la caja de empresa. Solo hay que hacerlo una vez: vale para todos tus aparatos y para Berna.</p><form data-con><input type="url" inputmode="url" placeholder="https://…" aria-label="Enlace de la caja de empresa" required><button>Conectar</button></form><p class="cj-err" role="alert">${esc(errE)}</p></div>`;


// Las cuatro vistas, con la forma que espera el dibujo
const dePersonal = (e, i) => ({ caja: 'personal', fecha: e.d, importe: e.v, concepto: e.t, categoria: e.c || 'Trabajo', subcategoria: e.c ? e.s : 'Nómina', proyecto: e.c || 'Trabajo', estado: e.p ? 'previsto' : '', ed: e.c ? i : null });
function juntas(X, list) {
  const { U } = X, movimientos = [], saldos = {}, suma = a => a.reduce((s, m) => s + m.v, 0);
  for (const g of U.dias) {
    saldos[g.d] = U.cajas.map(c => [c.nombre, g.saldo[c.id]]);
    let ms = g.movs; const emp = ms.filter(m => m.nomina && m.caja !== 'personal'), per = ms.filter(m => m.nomina && m.caja === 'personal');
    if (emp.length && per.length) { // la nómina es un solo movimiento: sale de Empresa y entra en Personal
      ms = ms.filter(m => !m.nomina);
      movimientos.push({ fecha: g.d, importe: suma(emp) + suma(per), concepto: 'Nómina de Patrick y Berna', nominas: emp.map(m => m.t), par: [suma(emp), suma(per)], etq: chip('Empresa') + chip('Personal') });
    }
    for (const m of ms) movimientos.push(m.caja === 'personal' ? { ...dePersonal({ ...m.src, t: m.t, v: m.v, p: m.prev, d: g.d }, list.push(m.src) - 1), proyecto: 'Personal', etq: chip('Personal') }
      : { ...m.src, caja: m.caja, fecha: g.d, etq: chip('Empresa', m.caja === 'constructora' ? 'Empresa · Constructora' : 'Empresa') });
  }
  const total = U.cajas.reduce((s, c) => s + c.saldo, 0), fechas = [X.e && E.est.fecha_txt && 'Empresa: ' + E.est.fecha_txt, X.per?.fuente && 'Personal: ' + X.per.fuente].filter(Boolean).join(' · ');
  return { disponible: total, colchon: 0, fecha_txt: fechas, movimientos, saldos, hoy: [...U.cajas.map(c => [c.etiqueta === c.nombre ? c.nombre : c.etiqueta + ' · ' + c.nombre, eur(c.saldo), c.saldo < 0 ? 'neg' : '']), ['Total', eur(total), 'hoy-disponible']] };
}
function datosVista(X, v, list) {
  if (!X) return null;
  if (v === 'estudio') return X.e ? E.est : null;
  if (v === 'constructora') return X.e && E.con ? { ...E.con, movimientos: E.con.movimientos.map(m => ({ ...m, caja: 'constructora' })) } : null;
  if (v === 'todas') return juntas(X, list);
  if (!X.per) return null;
  const P = personalUnida(X); list.push(...P.ev);
  return { disponible: P.caja, colchon: P.colchon, fecha_txt: P.fuente, unSaldo: true, movimientos: P.ev.map(dePersonal), hoy: [...(P.cuentas || []).map(([t, x]) => [t, eur(x)]), ['Caja disponible', eur(P.caja), 'hoy-disponible']] };
}
const TITULO = { todas: ['Finanzas', 'Caja · Empresa y Personal'], estudio: ['Irusta Finanzas', 'Caja'], constructora: ['Irusta Finanzas', 'Caja'], personal: ['Finanzas personales', 'Caja'] };
const EUR2 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const peticion = p => `<div class="pend-item">${esc(firma(p))} · <b>${esc(ACCIONES[p.accion] || p.accion)}</b>${p.texto ? `: «${esc(p.texto)}»` : ''}<small>${esc([p.ref, p.concepto, p.importe != null && EUR2.format(p.importe) + ' €', p.fecha && p.fecha.split('-').reverse().join('/')].filter(Boolean).join(' · '))}</small>${p.respuesta ? `<small class="pend-resp">${esc(p.respuesta)}</small>` : ''}</div>`;

function revision(X, abierta) {
  const a = avisos(X), mal = a.filter(x => x[0] === 'mal').length, ojo = a.filter(x => x[0] === 'ojo').length, ICO = { mal: '✕', ojo: '!', nota: '·', bien: '✓' };
  const res = mal ? (mal === 1 ? '1 problema' : mal + ' problemas') : 'ninguna caja baja de cero y las nóminas cuadran';
  const txt = !X.per || !X.e ? 'falta una de las cajas' : res + (ojo ? ` · ${ojo} ${ojo === 1 ? 'pago se puede pasar' : 'pagos se pueden pasar'} a una remesa` : '');
  return `<details class="cw-rev${mal ? ' mal' : ''}"${abierta ?? mal > 0 ? ' open' : ''}><summary>Revisión: ${txt}</summary><ul>${a.map(([k, t]) => `<li class="${k}"><i aria-hidden="true">${ICO[k]}</i><span>${t}</span></li>`).join('')}</ul></details>`;
}

export function render(el) {
  const X = datos(), v = vista(), list = [], c = datosVista(X, v, list);
  // con datos nuevos una línea puede cambiar de sitio: se cierra lo abierto para no enviar una petición sobre otra
  const sello = [v, E?.act, E?.actCon, X?.per?.gen, hoyLocal()].join('|'); if (sello !== S.sello) S = { ...S, sello, ui: null, abierta: null };
  const caja = v === 'constructora' ? 'constructora' : 'actual', pets = !X?.e || v === 'personal' ? [] : (E.pet || []).filter(p => v === 'todas' || p.caja === caja), espera = pets.filter(p => p.estado === 'pendiente');
  const o = c && pintar(c, { peticiones: pets, ui: S.ui, gestion, abierta: S.abierta, anim: S.anim, titulo: v === 'personal' ? 'Categoría' : 'Proyecto' });
  S.anim = false; S.lineas = o?.lineas || []; const g = gestion && v !== 'personal';
  // al volver a pintar se conserva lo que estaba abierto, el foco y la posición
  const y = el.scrollTop, act = document.activeElement, foco = el.contains(act) ? { ta: act.matches('textarea'), linea: act.dataset.linea } : null, rev = S.v ? el.querySelector('.cw-rev')?.open : undefined;
  const abiertos = S.v === v ? [...el.querySelectorAll('.datos[open]')].map(d => d.closest('[data-key]').dataset.key) : []; S.v = v;
  const con = acceso() && !/Vuelve/.test(errE) ? '' : conectar(), [h1, h2] = TITULO[v];
  el.innerHTML = `<div class="cw">
  <div class="barra">${o && g ? `<div class="pend-top"><button type="button" data-ir="cwPet">Peticiones pendientes: ${espera.length}</button>${o.accesos ? `<button type="button" data-ir="cwEmi">Por emitir: ${o.nEmitir}</button><button type="button" data-ir="cwHoy">Por pagar hoy: ${o.nPagarHoy}</button>` : ''}</div>` : o?.nPendientes ? `<button type="button" class="pend-resumen" data-gestion>${o.nPendientes} ${o.nPendientes === 1 ? 'pendiente' : 'pendientes'}</button>` : ''}
  ${v === 'personal' ? '' : `<span class="eres">Eres: ${autor()}</span><button type="button" role="switch" aria-checked="${gestion}" class="gestion-toggle" data-gestion><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M2 5h12M2 11h12"/><circle cx="6" cy="5" r="1.8" fill="var(--bg)"/><circle cx="10.5" cy="11" r="1.8" fill="var(--bg)"/></svg><span>Modo gestión</span><i class="gestion-track"></i></button>`}</div>
  <div class="empresa-tabs" role="tablist" aria-label="Caja">${VISTAS.map(([k, t]) => `<button type="button" role="tab" class="empresa-tab empresa-tab-${k}" data-caja="${k}" aria-selected="${v === k}" tabindex="${v === k ? 0 : -1}">${t}</button>`).join('')}</div>
  <div role="tabpanel">${con}${errE && !con ? `<p class="cj-err" role="alert">${esc(errE)}${E ? ' Se muestra lo último que llegó.' : ''}</p>` : ''}
  <div class="top"><div><h1>${h1}</h1><div class="sub">${h2}</div><div class="sub">${o ? esc(o.sub) : trayendo ? 'Cargando…' : 'Aún no hay datos que mostrar.'}</div></div>
  <div class="leg">${v === 'todas' ? '' : '<span><i class="cw-bajo"></i>bajo el colchón</span>'}<span><i class="cw-rojo"></i>en negativo</span><span>gris = previsto, sin confirmar</span></div></div>
  ${!o ? '' : `${revision(X, rev)}
  <h3 class="fh">Próximos 45 días</h3><div class="fig" data-g="45" role="img" aria-label="Caja prevista a 45 días"></div>
  <h3 class="fh">Próximos 3 meses</h3><div class="fig" data-g="90" role="img" aria-label="Caja prevista a 3 meses"></div>
  <div class="legend"><span style="--c:var(--ink)">${v === 'todas' ? 'Saldo previsto de todas las cajas' : 'Saldo previsto'}</span><span style="--c:var(--hecho)">Cobro</span><span style="--c:var(--bloq)">Pago</span>${v === 'todas' ? '' : '<span style="--c:var(--pat)">Colchón</span>'}</div>
  <div>${o.tl}</div>
  <h2 class="pjh2">${v === 'personal' ? 'Por categoría' : 'Por proyecto'}</h2><div class="sub">Qué entra y qué sale de cada ${v === 'personal' ? 'categoría' : 'proyecto'}, por fecha${v === 'todas' ? '. Las nóminas de Patrick y Berna no están: pasan de una caja a otra' : ''}</div><div>${o.pj}</div>
  ${g && o.accesos ? `<section id="cwEmi" class="pend"><h2 class="pjh2">Por emitir</h2>${o.emitir || '<div class="empty">No hay facturas por emitir.</div>'}</section><section id="cwHoy" class="pend"><h2 class="pjh2">Por pagar hoy</h2>${o.pagarHoy || '<div class="empty">No hay pagos para hoy.</div>'}</section>` : ''}
  ${g ? `<section id="cwPet" class="pend"><h2 class="pjh2">Peticiones pendientes</h2><div class="sub">Lo que se ha pedido y todavía no está aplicado</div>${espera.map(peticion).join('') || '<div class="empty">No hay peticiones pendientes.</div>'}</section>` : ''}
  ${v !== 'personal' && E?.act ? `<div class="upd">Actualizado: ${fechaHora(v === 'constructora' ? E.actCon : E.act)}</div>` : ''}`}</div></div>`;
  el._list = list;
  abiertos.forEach(k => el.querySelectorAll(`[data-key="${k}"] .datos`).forEach(d => { d.open = true; }));
  quita?.disconnect(); quita = null;
  if (o) { const [a, b] = el.querySelectorAll('.fig'); quita = new ResizeObserver(() => o.draw(a, b)); quita.observe(b); o.draw(a, b); }
  el.scrollTop = y;
  const ta = S.ui?.mode === 'comentario' && el.querySelector(`[data-key="${S.ui.key}"] textarea`);
  if (ta && (foco?.ta || S.enfoca)) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }
  else if (foco?.linea) el.querySelector(`[role="button"][data-linea="${foco.linea}"]`)?.focus({ preventScroll: true });
  S.enfoca = false;
}

/* ---------- acciones ---------- */
const pon = (ui, mas) => { S = { ...S, ui, ...mas }; H.go?.(null); };
// Petición a la caja de empresa: el mismo buzón de su web. La aplica quien lleva el cashflow; aquí no se cambia ninguna cifra.
async function envia(m, accion, texto) {
  const r = await fetch(api(acceso(), 'caja-peticiones', m.caja === 'constructora' ? '&empresa=constructora' : ''), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ref: String(m.ref).trim(), fecha: m.fecha.slice(0, 10), concepto: String(m.concepto || '').slice(0, 1000), importe: m.v, tipo: m.v > 0 ? 'cobro' : 'pago', accion, texto: texto || null, autor: autor() }) });
  if (!r.ok) throw new Error('red');
  E.pet = [(await r.json()).peticion, ...(E.pet || [])]; guardar();
}
const linea = key => S.lineas[+key.slice(1)];
function accion(b, key) {
  const a = b.dataset.act, ac = b.dataset.accion, { ui } = S;
  if (a === 'copiar') { const st = b.parentElement.querySelector('.copy-status'); navigator.clipboard.writeText(b.dataset.copy).then(() => { st.textContent = 'Copiado'; }, () => { st.textContent = 'No se pudo copiar'; }); }
  else if (a === 'abrir') { if (linea(key)?.ref) envia(linea(key), ac).then(() => H.go?.(null)).catch(() => {}); } // el enlace se abre igual; solo se deja constancia
  else if (a === 'menu') pon(ui?.key === key && ui.mode === 'menu' ? null : { key, mode: 'menu' });
  else if (a === 'pedir') pon({ key, mode: 'confirm', accion: ac });
  else if (a === 'comentar') pon({ key, mode: 'comentario' }, { enfoca: true });
  else if (a === 'enviar-comentario') { const texto = b.closest('.pform').querySelector('textarea').value.trim(); if (texto) pon({ key, mode: 'confirm', accion: 'comentario', texto }); }
  else if (a === 'cancelar') pon(null);
  else if (a === 'no') pon(ui?.accion === 'comentario' ? { key, mode: 'comentario', texto: ui.texto } : null, { enfoca: true });
  else if (a === 'si' && ui?.key === key && ui.mode === 'confirm') {
    const env = { ...ui, mode: 'enviando' }; pon(env);
    envia(linea(key), ui.accion, ui.texto).then(() => { if (S.ui === env) pon(null); else H.go?.(null); }, () => { if (S.ui === env) pon({ ...ui, error: true }); });
  }
}
const alterna = k => pon(null, { anim: S.abierta !== k, abierta: S.abierta === k ? null : k });
const cambia = v => { S = { ...S, ui: null, abierta: null }; uiPrefs.set('fin-cajas', { v }); H.go?.(null); };
export function bind(el) {
  el.addEventListener('click', e => {
    const q = s => e.target.closest(s); let b;
    if ((b = q('[data-caja]'))) return cambia(b.dataset.caja);
    if (q('[data-gestion]')) { gestion = !gestion; try { localStorage.setItem('pabe:caja-gestion', gestion ? '1' : '0'); } catch (x) {} return pon(null, { abierta: null }); }
    if ((b = q('[data-ir]'))) return el.querySelector('#' + b.dataset.ir)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (q('[data-c],[data-ed]')) return; // etiquetas personales: las lleva fincaja.js
    if ((b = q('[data-act]'))) return accion(b, b.closest('[data-key]').dataset.key);
    if (!q('[data-key]') && (b = q('[data-linea]'))) alterna(b.dataset.linea);
  });
  el.addEventListener('keydown', e => {
    const t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t.dataset.linea && t.getAttribute('role') === 'button') { e.preventDefault(); return alterna(t.dataset.linea); }
    if (t.dataset.caja && /^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) {
      e.preventDefault(); const n = VISTAS.length, i = VISTAS.findIndex(x => x[0] === t.dataset.caja), j = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
      cambia(VISTAS[j][0]); el.querySelector(`[data-caja="${VISTAS[j][0]}"]`)?.focus();
    }
  });
  el.addEventListener('input', e => { if (e.target.matches('.pform textarea') && S.ui) S.ui.texto = e.target.value; });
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
