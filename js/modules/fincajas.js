// Finanzas · Empresa: la misma aplicación que la web de la caja de empresa (Caja, Facturas, Resultados, Movimientos y Remesas). También dibuja la Caja de Personal.
// Las dos están separadas del todo. El único punto de contacto son las nóminas líquidas de Patrick y Berna: salen de la empresa y entran en Personal.
// Empresa: tablas «caja_empresa» y «caja_peticiones» de la nube de PABE; solo las ven Patrick y Berna. La caja no se cambia desde aquí: se piden cambios.
// Personal: lo que ya trae fincaja.js. El aparato de Patrick deja una copia en la colección «finanzas» para que Berna vea lo mismo.
import { collection, uiPrefs, kv, on } from '../store.js';
import { supa } from '../supa.js';
import { space } from '../space.js';
import { plainClick, irHoy } from '../ui.js';
import { unir, revisarRemesas, aplazar } from '../cajas.js';
import * as FC from './fincaja.js';
import { pintar, esc, eur, ACCIONES, firma, fechaHora } from './cajaweb.js';
import { tieneIban } from './emp-formato.js';
import * as FAC from './emp-facturas.js';
import * as RES from './emp-resultados.js';
import * as MOV from './emp-movimientos.js';
import * as REM from './emp-remesas.js';
import * as BUZ from './emp-buzon.js';
import { panel as reembolsos } from './emp-reembolsos.js';

const col = collection('finanzas');
const COPIA = 'caja-personal';
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const lab = s => { const d = pd(s); return d.getDate() + ' ' + MES[d.getMonth()]; };
const hoyLocal = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

// Secciones de la caja de empresa, como en su web
const SECS = [['caja', 'Caja'], ['facturas', 'Facturas', FAC], ['resultados', 'Resultados', RES], ['movimientos', 'Movimientos', MOV], ['remesas', 'Remesas', REM]];
let sec = 'caja', enPersonal = false; // la Caja de Personal no tiene secciones
const enCaja = () => enPersonal || sec === 'caja';
const modulo = () => SECS.find(x => x[0] === sec)[2];
export const query = () => sec === 'caja' ? '' : new URLSearchParams([['sec', sec], ...(modulo().consulta?.() || [])]).toString();
export function setQuery(qs) { const { sec: s, ...f } = Object.fromEntries(new URLSearchParams(qs)); sec = SECS.some(x => x[0] === s) ? s : 'caja'; modulo()?.filtra?.(f); }

let H = {};
export function setup(h) {
  H = h; const v = () => { if (document.visibilityState === 'visible' && H.visible()) { refresh(); H.personal?.(); } };
  on('ui', d => { if (d.key === 'caja-vistos') { BUZ.olvida(); if (raiz) H.go?.(null); } }); // lo visto en otro dispositivo
  document.addEventListener('visibilitychange', v); setInterval(v, 5 * 60e3);
}
let E = null, errE = '', ultimo = 0, trayendo = false, copia = null, copiando = false;
try { E = JSON.parse(localStorage.getItem('pabe:caja-empresa') || 'null'); } catch (e) {}

/* ---------- datos ---------- */
const CAMPOS = 'id,created_at,caja,ref,fecha,concepto,importe,accion,texto,autor,estado,respuesta';
async function leer() {
  const desde = new Date(Date.now() - 365 * 864e5).toISOString();
  const [cajas, pet, fm, rm] = await Promise.all([supa.rest('/caja_empresa?select=owner,id,data,updated_at,leido_at'), supa.rest(`/caja_peticiones?select=${CAMPOS}&accion=neq.proyecto&created_at=gte.${desde}&order=created_at.desc`), supa.rest(`/facturas_marcas?select=${MARCA_F}&order=created_at.desc`), supa.rest(`/remesas_marcas?select=${MARCA_R}&order=created_at.desc`)]);
  const est = cajas?.find(c => c.id === 'actual'), con = cajas?.find(c => c.id === 'constructora');
  if (!est) throw new Error('vacia');
  return { dueno: est.owner, est: est.data, con: con?.data || null, act: est.updated_at, actCon: con?.updated_at, copia: est.leido_at, pet: pet || [], fm: fm || [], rm: rm || [] };
}
const guardar = () => { try { localStorage.setItem('pabe:caja-empresa', JSON.stringify(E)); } catch (e) {} };
export async function refresh() {
  if (!enPersonal) traeDocs(); // también en Caja: de ahí sale lo que hay que reembolsar
  if (!supa.signedIn || trayendo || Date.now() - ultimo < 60e3) return;
  trayendo = true; ultimo = Date.now(); const antes = JSON.stringify([E, errE]);
  try {
    E = await leer(); guardar();
    // la copia de la web se renueva cada 5 minutos: si se para, se dice a la hora. Cuando las tareas de la empresa escriben aquí directamente
    // (las dos fechas son la misma), lo normal es una vez al día: se dice si pasan más de 30 horas
    errE = Date.now() - new Date(E.copia) > (E.copia === E.act ? 30 : 1) * 36e5 ? `La caja de empresa no se actualiza desde el ${fechaHora(E.copia)}.` : '';
  } catch (e) { errE = e.message === 'vacia' ? 'Aún no hay datos de la caja de empresa.' : 'Sin conexión con la caja de empresa.'; }
  finally { trayendo = false; }
  if (JSON.stringify([E, errE]) !== antes) H.go?.(null);
}
// Facturas, resultados, movimientos y remesas. Son documentos grandes: se guardan en el dispositivo y solo se descarga lo que ha cambiado
const MARCA_F = 'id,created_at,n,proveedor,accion,texto,autor,estado,respuesta', MARCA_R = 'id,created_at,remesa_id,pago_id,accion,texto,autor,estado,respuesta';
const PROY = `/caja_peticiones?select=${CAMPOS}&accion=eq.proyecto&order=created_at.desc`;
let D = { v: {}, d: {}, facturas_marcas: [], remesas_marcas: [], proyectos: [] }, errD = '', ultimoD = 0, trayendoD = false, guardados = false, marcas = 0;
async function traeDocs(ya) {
  if (!supa.signedIn || trayendoD || (!ya && Date.now() - ultimoD < 60e3)) return;
  trayendoD = true; ultimoD = Date.now();
  try {
    if (!guardados) { const c = await kv.get('empresa-docs').catch(() => null); guardados = true; if (c?.d) { D = c; H.go?.(null); } }
    const n = marcas, [idx, fm, rm, pm] = await Promise.all([supa.rest('/empresa_docs?select=owner,tipo,id,updated_at'), supa.rest(`/facturas_marcas?select=${MARCA_F}&order=created_at.desc`), supa.rest(`/remesas_marcas?select=${MARCA_R}&order=created_at.desc`), supa.rest(PROY)]);
    if (!idx?.length) throw new Error('vacia');
    const k = x => x.tipo + '|' + x.id, v = {}, d = {};
    await Promise.all(idx.map(async x => {
      if (D.v[k(x)] === x.updated_at) { v[k(x)] = x.updated_at; d[k(x)] = D.d[k(x)]; return; }
      const [f] = await supa.rest(`/empresa_docs?select=data,updated_at&tipo=eq.${x.tipo}&id=eq.${encodeURIComponent(x.id)}`); if (f) { v[k(x)] = f.updated_at; d[k(x)] = f.data; }
    }));
    // si mientras tanto se ha marcado algo aquí, lo que acaba de llegar no lo trae
    D = { dueno: idx[0].owner, v, d, ...(n === marcas ? { facturas_marcas: fm || [], remesas_marcas: rm || [], proyectos: pm || [] } : { facturas_marcas: D.facturas_marcas, remesas_marcas: D.remesas_marcas, proyectos: D.proyectos || [] }) };
    errD = ''; kv.set('empresa-docs', D).catch(() => {});
  } catch (e) { errD = e.message === 'vacia' ? 'Aún no hay datos de la empresa.' : 'Sin conexión con los datos de la empresa.'; }
  finally { trayendoD = false; }
  H.go?.(null);
}
// lo que se marca aquí sale hacia la web de la empresa en el momento; si no se puede, sale solo en unos minutos
const lleva = () => supa.rest('/rpc/empresa_enviar', { method: 'POST', body: '{}' });
async function marcar(tabla, fila) {
  const [m] = await supa.rest(`/${tabla}?select=${tabla === 'facturas_marcas' ? MARCA_F : MARCA_R}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ owner: D.dueno, ...fila }) });
  const c = tabla === 'facturas_marcas' ? 'fm' : 'rm'; if (E) { E[c] = [m, ...(E[c] || [])]; guardar(); } // también en el buzón
  marcas++; D = { ...D, [tabla]: [m, ...D[tabla]] }; kv.set('empresa-docs', D).catch(() => {});
  lleva().then(() => traeDocs(true)).catch(() => {});
}
// a qué proyecto va un movimiento o una factura: es una petición más, pero no un mensaje, así que no sale en la caja ni en el buzón
async function proyecto(f) {
  const [p] = await supa.rest('/caja_peticiones?select=' + CAMPOS, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ owner: D.dueno, caja: 'actual', accion: 'proyecto', ...f }) });
  marcas++; D = { ...D, proyectos: [p, ...(D.proyectos || [])] }; kv.set('empresa-docs', D).catch(() => {});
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
  const per = personal(), e = E?.dueno && E; if (!per && !e) return null;
  const d = { est: e ? E.est : null, con: e ? E.con : null, per, hoy: hoyLocal() };
  return { d, U: unir(d), per, e };
}
// Caja personal con las nóminas de la empresa: entran el día que las paga la empresa
function personalUnida(X) {
  // una nómina adelantada por la empresa se enseña en la fecha en que se ha calculado
  if (!X.e) return X.per;
  const ev = X.U.dias.flatMap(g => g.movs.filter(m => m.caja === 'personal').map(m => m.src.d ? (m.src.d > m.d ? { ...m.src, d: m.d } : m.src) : { ...m.src, d: m.d, t: m.t, v: m.v, p: m.prev, g: 'Ingresos' }));
  return { ...X.per, ev };
}

// Nóminas cobradas en el año hasta un día, de las previstas en todo el año: las mismas cuentas que Personal > Nóminas (la extraordinaria no se cuenta)
function acumulado(X, d) {
  const A = X.per?.nom?.find(a => String(a.y) === d.slice(0, 4)); if (!A) return '';
  const s = f => A.pagos.reduce((t, p) => t + (f(p) ? +p.v : 0), 0);
  return `Acumulado ${A.y}: ${eur(s(p => p.d <= d))} de ${eur(s(() => true))}`;
}

/* ---------- pantalla: el mismo formato que la web de la caja de empresa ---------- */
const VISTAS = [['estudio', 'Estudio'], ['constructora', 'Constructora']];
const vista = () => enPersonal ? 'personal' : uiPrefs.get('fin-cajas')?.v === 'constructora' ? 'constructora' : 'estudio';
const autor = () => space.isOwner ? 'Patrick' : 'Berna';
let S = { ui: null, abierta: null, anim: false, sello: '', lineas: [], v: '' }, quita = null;
let gestion = false; try { gestion = localStorage.getItem('pabe:caja-gestion') === '1'; } catch (e) {}

// Sugerencias: ideas para ajustar la proyección, sin ruido. Solo se ven si se abren
function sugerencias(X) {
  const { U } = X, a = [], baja = c => `La proyección de ${c.nombre} pasa por ${eur(c.min.v)} el ${lab(c.min.d)}.`;
  if (enPersonal) {
    for (const c of U.cajas) if (c.id === 'personal' && c.neg.length) a.push(baja(c));
    if (X.e) for (const n of U.descuadre) a.push(`Nómina del ${lab(n.d)}: la empresa tiene ${eur(n.emp)} y Personal, ${eur(n.per)}.${n.propia ? '' : ' Aquí se usa lo que paga la empresa.'}`);
    return a;
  }
  for (const c of U.cajas) if (c.id !== 'personal' && c.neg.length) a.push(baja(c));
  if (a.length) {
    const { cambios, faltan } = aplazar(X.d);
    for (const x of cambios) a.push(`${esc(x.t)}, ${eur(-x.v)}: pasar de la remesa del ${lab(x.de)} a la del ${lab(x.a)}.`);
    for (const c of faltan) a.push(`Con lo que se puede aplazar, ${c.nombre} aún pasaría por ${eur(c.v)} el ${lab(c.d)}.`);
  } else if (X.per) for (const r of revisarRemesas(X.d, U)) { const si = r.pruebas.find(p => p.cabe); if (si) a.push(`${esc(r.t)}, ${eur(-r.v)} el ${lab(r.d)}: cabe en la remesa del ${lab(si.a)}.`); }
  return a;
}

// Las vistas, con la forma que espera el dibujo
const dePersonal = (e, i) => ({ caja: 'personal', fecha: e.d, importe: e.v, concepto: e.t, categoria: e.c || 'Trabajo', subcategoria: e.c ? e.s : 'Nómina', proyecto: e.c || 'Trabajo', estado: e.p ? 'previsto' : '', ed: e.c ? i : null });
function datosVista(X, v, list) {
  if (!X) return null;
  if (v === 'estudio') return X.e ? E.est : null;
  if (v === 'constructora') return X.e && E.con ? { ...E.con, movimientos: E.con.movimientos.map(m => ({ ...m, caja: 'constructora' })) } : null;
  if (!X.per) return null;
  const P = personalUnida(X); list.push(...P.ev);
  return { disponible: P.caja, colchon: P.colchon, fecha_txt: P.fuente, unSaldo: true, movimientos: P.ev.map(dePersonal), hoy: [...(P.cuentas || []).map(([t, x]) => [t, eur(x)]), ['Caja disponible', eur(P.caja), 'hoy-disponible']] };
}
const TITULO = { estudio: ['Irusta Finanzas', 'Caja'], constructora: ['Irusta Finanzas', 'Caja'], personal: ['Finanzas personales', 'Caja'] };
const EUR2 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const peticion = p => `<div class="pend-item">${esc(firma(p))} · <b>${esc(ACCIONES[p.accion] || p.accion)}</b>${p.texto ? `: «${esc(p.texto)}»` : ''}<small>${esc([p.ref, p.concepto, p.importe != null && EUR2.format(p.importe) + ' €', p.fecha && p.fecha.split('-').reverse().join('/')].filter(Boolean).join(' · '))}</small>${p.respuesta ? `<small class="pend-resp">${esc(p.respuesta)}</small>` : ''}</div>`;

const sugiere = (X, abierta) => { const a = sugerencias(X); return `<details class="cw-sug"${abierta ? ' open' : ''}><summary>Sugerencias</summary><ul>${a.map(t => `<li>${t}</li>`).join('') || '<li>Ninguna por ahora.</li>'}</ul></details>`; };

/* ---------- Facturas, Resultados, Movimientos y Remesas ---------- */
const navSec = () => `<nav class="seccion-tabs" aria-label="Sección">${SECS.map(([k, t]) => `<a href="#finanzas/empresa${k === 'caja' ? '' : '?sec=' + k}" data-sec-caja="${k}"${k === sec ? ' class="on" aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
const contexto = () => ({
  fac: D.d['facturas|actual'], res: D.d['resultados|actual'], ideas: D.d['resultados|ideas'], mov: D.d['movimientos|actual'], rem: Object.keys(D.d).filter(k => k.startsWith('remesa|')).map(k => ({ id: k.slice(7), data: D.d[k] })),
  enRojo: ms => BUZ.enRojo(ms, autor()), chipMov: id => BUZ.chip((E?.pet || []).filter(p => p.caja === 'actual' && p.ref === id), autor()),
  facM: D.facturas_marcas, remM: D.remesas_marcas, proyM: D.proyectos, marcar, proyecto, recarga: () => traeDocs(true),
  // nuevo: 1 = otra consulta (el botón Atrás vuelve a la anterior) · 2 = ir a la línea de hoy · 3 = más filas por encima, sin que se mueva lo que se está leyendo
  pinta: (foco, nuevo) => { const abajo = raiz.scrollHeight - raiz.scrollTop; if (nuevo === 1 || nuevo === 2) { raiz.scrollTop = 0; llega = true; } H.go?.(null); H.sync?.(nuevo === 1); if (nuevo === 3) raiz.scrollTop = raiz.scrollHeight - abajo; if (foco) raiz.querySelector(foco)?.focus({ preventScroll: true }); },
});
let raiz = null, pintado = '', llega = false; // llega: se acaba de entrar; Movimientos se abre en el día de hoy
export const llegada = () => { llega = true; };
// Al volver a pintar se conserva lo que se estaba usando: foco, lo escrito, lo desplegado y la posición
function conserva(el, html) {
  const act = el.contains(document.activeElement) ? document.activeElement : null, igual = a => JSON.stringify({ ...a.dataset }), y = el.scrollTop, lados = [...el.querySelectorAll('.rwrap,.seccion-tabs')].map(x => x.scrollLeft), abiertos = new Map([...el.querySelectorAll('details[data-d]')].map(d => [d.dataset.d, d.open]));
  const texto = act?.matches('textarea,input') ? [act.value, act.selectionStart, act.selectionEnd] : null;
  el.innerHTML = html;
  el.querySelectorAll('details[data-d]').forEach(d => { if (abiertos.has(d.dataset.d)) d.open = abiertos.get(d.dataset.d); });
  el.querySelectorAll('.rwrap,.seccion-tabs').forEach((x, i) => { x.scrollLeft = lados[i] || 0; });
  const n = act && [...el.querySelectorAll(act.tagName)].find(x => igual(x) === igual(act));
  if (n) { if (texto && !n.disabled) n.value = texto[0]; n.focus({ preventScroll: true }); if (texto) try { n.setSelectionRange(texto[1], texto[2]); } catch (e) {} } // las fechas no tienen selección
  el.scrollTop = y;
}
function pintaSeccion(el) {
  const M = modulo(), C = contexto(), hay = Object.keys(D.d).length, err = errD || errE;
  const h = `<div class="cw" data-seccion="${sec}">${navSec()}<div class="barra"><span class="eres">Eres: ${autor()}</span></div>${err ? `<p class="cw-dato" role="status">${esc(err)}${hay ? ' Se muestra lo último que llegó.' : ''}</p>` : ''}
  <div class="top"><div><h1>Irusta Finanzas</h1><div class="sub">${M.titulo}</div><div class="sub">${esc(hay ? M.sub(C) : errD ? '' : 'Cargando…')}</div></div></div>${hay ? M.html(C) : ''}</div>`;
  if (h !== pintado) { conserva(el, h); pintado = h; }
  if (llega && hay && el.clientHeight) { llega = false; if (sec === 'movimientos' && MOV.enHoy()) irHoy(el, el.querySelector('.mhoy')); }
}
const abreSec = (s, f) => { sec = s; modulo()?.filtra?.(f || {}); raiz.scrollTop = 0; llega = true; H.go?.(null); H.sync?.(true); };

// Buzón: a la derecha, en todas las secciones de Empresa. En Personal no hay mensajes
const buzon = el => BUZ.pinta(el.parentElement, { E, yo: autor(), oculto: enPersonal, go: () => H.go?.(null), ver });
let va = null; // línea a la que se va desde el buzón
function ver({ p, f, r }) {
  if (f || r) { abreSec(f ? 'facturas' : 'remesas'); llega = false; const q = (f ? FAC : REM).ve(p, contexto()); H.go?.(null); return irHoy(raiz, raiz.querySelector(q)); }
  va = p; sec = 'caja'; S = { ...S, ui: null, abierta: null }; const v = p.caja === 'constructora' ? 'constructora' : 'estudio';
  if (vista() !== v) uiPrefs.set('fin-cajas', { v }); H.go?.(null); H.sync?.(true);
  if (va) { va = null; // ya no está en los próximos 3 meses: se busca en Movimientos, que solo tiene los del Estudio
    if (v === 'constructora') return BUZ.sinLinea(p.id);
    const m = (D.d['movimientos|actual']?.movimientos || []).find(x => x.id === p.ref);
    abreSec('movimientos', { q: (m ? m.concepto : String(p.concepto || '').split(' · ')[0]).trim() }); }
}

export function render(el, personales) { pintaCaja(el, personales); buzon(el); }
function pintaCaja(el, personales) {
  raiz = el; enPersonal = !!personales; if (!enCaja()) { quita?.disconnect(); quita = null; S = { ...S, v: '', ui: null, abierta: null }; if (!guardados || Date.now() - ultimoD > 5 * 60e3) traeDocs(); return pintaSeccion(el); }
  pintado = '';
  const X = datos(), v = vista(), list = [], c = datosVista(X, v, list);
  // con datos nuevos una línea puede cambiar de sitio: se cierra lo abierto para no enviar una petición sobre otra
  const sello = [v, E?.act, E?.actCon, X?.per?.gen, hoyLocal()].join('|'); if (sello !== S.sello) S = { ...S, sello, ui: null, abierta: null };
  const caja = v === 'constructora' ? 'constructora' : 'actual', pets = !X?.e || v === 'personal' ? [] : (E.pet || []).filter(p => p.caja === caja), espera = pets.filter(p => p.estado === 'pendiente');
  const o = c && pintar(c, { peticiones: pets, ui: S.ui, gestion, abierta: S.abierta, anim: S.anim, chip: ps => BUZ.chip(ps, autor()), acumulado: d => acumulado(X, d), titulo: v === 'personal' ? 'Categoría' : 'Proyecto' });
  S.anim = false; S.lineas = o?.lineas || []; const g = gestion && v !== 'personal';
  // al volver a pintar se conserva lo que estaba abierto, el foco y la posición
  const y = el.scrollTop, act = document.activeElement, foco = el.contains(act) ? { ta: act.matches('textarea'), linea: act.dataset.linea } : null, rev = S.v === v && el.querySelector('.cw-sug')?.open;
  const reem = S.v === v && el.querySelector('.freem')?.open; const abiertos = S.v === v ? [...el.querySelectorAll('.datos[open]')].map(d => d.closest('[data-key]').dataset.key) : []; S.v = v;
  const [h1, h2] = TITULO[v];
  el.innerHTML = `<div class="cw">${enPersonal ? '' : navSec()}
  <div class="barra">${o && g ? `<div class="pend-top"><button type="button" data-ir="cwPet">Peticiones pendientes: ${espera.length}</button>${o.accesos ? `<button type="button" data-ir="cwEmi">Por emitir: ${o.nEmitir}</button><button type="button" data-ir="cwHoy">Por pagar hoy: ${o.nPagarHoy}</button>` : ''}</div>` : o?.nPendientes ? `<button type="button" class="pend-resumen" data-gestion>${o.nPendientes} ${o.nPendientes === 1 ? 'pendiente' : 'pendientes'}</button>` : ''}
  ${v === 'personal' ? '' : `<span class="eres">Eres: ${autor()}</span><button type="button" role="switch" aria-checked="${gestion}" class="gestion-toggle" data-gestion><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M2 5h12M2 11h12"/><circle cx="6" cy="5" r="1.8" fill="var(--bg)"/><circle cx="10.5" cy="11" r="1.8" fill="var(--bg)"/></svg><span>Modo gestión</span><i class="gestion-track"></i></button>`}${o ? sugiere(X, rev) : ''}</div>
  ${enPersonal ? '' : `<div class="empresa-tabs" role="tablist" aria-label="Caja">${VISTAS.map(([k, t]) => `<button type="button" role="tab" class="empresa-tab empresa-tab-${k}" data-caja="${k}" aria-selected="${v === k}" tabindex="${v === k ? 0 : -1}">${t}</button>`).join('')}</div>`}
  ${v === 'estudio' ? reembolsos(contexto()) : ''}
  <div${enPersonal ? '' : ' role="tabpanel"'}>${errE && !enPersonal ? `<p class="cw-dato" role="status">${esc(errE)}${E ? ' Se muestra lo último que llegó.' : ''}</p>` : ''}
  <div class="top"><div><h1>${h1}</h1><div class="sub">${h2}</div><div class="sub">${o ? esc(o.sub) : trayendo ? 'Cargando…' : 'Aún no hay datos que mostrar.'}</div></div>
  <div class="leg"><span><i class="cw-bajo"></i>bajo el colchón</span><span><i class="cw-rojo"></i>en negativo</span><span>gris = previsto, sin confirmar</span></div></div>
  ${!o ? '' : `<h3 class="fh">Próximos 45 días</h3><div class="fig" data-g="45" role="img" aria-label="Caja prevista a 45 días"></div>
  <h3 class="fh">Próximos 3 meses</h3><div class="fig" data-g="90" role="img" aria-label="Caja prevista a 3 meses"></div>
  <div class="legend"><span style="--c:var(--ink)">Saldo previsto</span><span style="--c:var(--hecho)">Cobro</span><span style="--c:var(--bloq)">Pago</span><span style="--c:var(--pat)">Colchón</span></div>
  <div>${o.tl}</div>
  <h2 class="pjh2">${v === 'personal' ? 'Por categoría' : 'Por proyecto'}</h2><div class="sub">Qué entra y qué sale de cada ${v === 'personal' ? 'categoría' : 'proyecto'}, por fecha</div><div>${o.pj}</div>
  ${g && o.accesos ? `<section id="cwEmi" class="pend"><h2 class="pjh2">Por emitir</h2>${o.emitir || '<div class="empty">No hay facturas por emitir.</div>'}</section><section id="cwHoy" class="pend"><h2 class="pjh2">Por pagar hoy</h2>${o.pagarHoy || '<div class="empty">No hay pagos para hoy.</div>'}</section>` : ''}
  ${g ? `<section id="cwPet" class="pend"><h2 class="pjh2">Peticiones pendientes</h2><div class="sub">Lo que se ha pedido y todavía no está aplicado</div>${espera.map(peticion).join('') || '<div class="empty">No hay peticiones pendientes.</div>'}</section>` : ''}
  ${v !== 'personal' && E?.act ? `<div class="upd">Actualizado: ${fechaHora(v === 'constructora' ? E.actCon : E.act)}</div>` : ''}`}</div></div>`;
  el._list = list; if (reem) el.querySelector('.freem')?.setAttribute('open', '');
  abiertos.forEach(k => el.querySelectorAll(`[data-key="${k}"] .datos`).forEach(d => { d.open = true; }));
  quita?.disconnect(); quita = null;
  if (o) { const [a, b] = el.querySelectorAll('.fig'); quita = new ResizeObserver(() => o.draw(a, b)); quita.observe(b); o.draw(a, b); }
  el.scrollTop = y;
  const ta = S.ui?.mode === 'comentario' && el.querySelector(`[data-key="${S.ui.key}"] textarea`);
  if (ta && (foco?.ta || S.enfoca)) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }
  else if (foco?.linea) el.querySelector(`[role="button"][data-linea="${foco.linea}"]`)?.focus({ preventScroll: true });
  S.enfoca = false;
  if (va && o) { const p0 = va, i = o.lineaDe(va); if (i >= 0) { va = null; const l = el.querySelector(`[data-bz-l="${i}"]`), gr = o.lineas[i].grupo?.d; if (!l && gr) { va = p0; S.abierta = gr; return pintaCaja(el, personales); } irHoy(el, l); l?.classList.add('bz-aqui'); } }
}

/* ---------- acciones ---------- */
const pon = (ui, mas) => { S = { ...S, ui, ...mas }; H.go?.(null); };
// Petición a la caja de empresa. La aplica quien lleva el cashflow; aquí no se cambia ninguna cifra. Quién la firma lo pone la nube.
async function envia(m, accion, texto) {
  const f = { owner: E.dueno, caja: m.caja === 'constructora' ? 'constructora' : 'actual', ref: String(m.ref).trim(), fecha: (m.propia || m.fecha).slice(0, 10), concepto: String(m.concepto || '').slice(0, 1000), importe: m.v, tipo: m.v > 0 ? 'cobro' : 'pago', accion, texto: texto || null };
  const [p] = await supa.rest('/caja_peticiones?select=' + CAMPOS, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(f) });
  E.pet = [p, ...(E.pet || [])]; guardar(); lleva().catch(() => {});
}
const linea = key => S.lineas[+key.slice(1)];
function accion(b, key) {
  const a = b.dataset.act, ac = b.dataset.accion, { ui } = S;
  if (a === 'copiar') { const st = b.parentElement.querySelector('.copy-status'); navigator.clipboard.writeText(b.dataset.copy).then(() => { st.textContent = 'Copiado'; }, () => { st.textContent = 'No se pudo copiar'; }); }
  else if (a === 'abrir') { if (linea(key)?.ref) envia(linea(key), ac).then(() => H.go?.(null)).catch(() => {}); } // el enlace se abre igual; solo se deja constancia
  else if (a === 'menu') pon(ui?.key === key && ui.mode === 'menu' ? null : { key, mode: 'menu' });
  else if (a === 'pedir') pon({ key, mode: 'confirm', accion: ac });
  else if (a === 'comentar') pon({ key, mode: 'comentario' }, { enfoca: true });
  else if (a === 'enviar-comentario') { const texto = b.closest('.pform').querySelector('textarea').value.trim(); if (tieneIban(texto)) pon({ key, mode: 'comentario', texto, iban: true }, { enfoca: true }); else if (texto) pon({ key, mode: 'confirm', accion: 'comentario', texto }); }
  else if (a === 'cancelar') pon(null);
  else if (a === 'no') pon(ui?.accion === 'comentario' ? { key, mode: 'comentario', texto: ui.texto } : null, { enfoca: true });
  else if (a === 'si' && ui?.key === key && ui.mode === 'confirm') {
    const env = { ...ui, mode: 'enviando' }; pon(env);
    envia(linea(key), ui.accion, ui.texto).then(() => { if (S.ui === env) pon(null); else H.go?.(null); }, () => { if (S.ui === env) pon({ ...ui, error: true }); });
  }
}
// al cerrar una línea de dentro de un grupo, el grupo sigue abierto
const alterna = k => { const g = /g/.test(k) ? null : linea(k)?.grupo?.[k[0]] || null, cierra = S.abierta === k || (/g/.test(k) && S.abierta && linea(S.abierta)?.grupo?.[k[0]] === k); pon(null, { anim: !cierra, abierta: cierra ? g : k }); };
const cambia = v => { S = { ...S, ui: null, abierta: null }; uiPrefs.set('fin-cajas', { v }); H.go?.(null); };
export function bind(el) {
  el.addEventListener('click', e => {
    const q = s => e.target.closest(s); let b;
    if ((b = q('[data-sec-caja],[data-emp]'))) { if (!plainClick(e)) return; e.preventDefault(); return b.dataset.secCaja ? abreSec(b.dataset.secCaja) : abreSec('movimientos', Object.fromEntries(new URLSearchParams(b.hash.split('?')[1]))); }
    if ((b = q('[data-bz]'))) return BUZ.abre(b.dataset.bz.split(' '));
    if (!enCaja()) { if ((b = q('button[data-e]'))) modulo().clic(b, contexto()); return; }
    if ((b = q('[data-caja]'))) { e.preventDefault(); return cambia(b.dataset.caja); }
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
  for (const t of ['input', 'change']) el.addEventListener(t, e => { if (!enCaja() && e.target.dataset.t) modulo().escribe?.(e.target, contexto(), t === 'change'); });
  el.addEventListener('input', e => { if (e.target.matches('.pform textarea') && S.ui) S.ui.texto = e.target.value; });
}
