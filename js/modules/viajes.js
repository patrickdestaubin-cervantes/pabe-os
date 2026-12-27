// Módulo Viajes: cada viaje con su plan (vuelos, alojamiento, coche, documentos, cosas que hacer y pendientes), con la Tabla PABE común.
// Nada delicado aquí: localizadores, números de pasaporte, ESTA, cuentas y contraseñas van a NordPass (casilla «Va en NordPass»).
import { collection, tags, files, on } from '../store.js';
import { createTable } from '../tabla.js';
import { plainClick } from '../ui.js';
import { verArchivo, esPdf, esImg } from '../visor.js';
import { ESYS, seedEsp, cargaCatalogo, espList, espDiaHTML, filtroClick, precio, cuando } from '../espectaculos.js';
import { yearGrid, misMarcas, traeAnio, marcaNombre } from './calendario.js';
import { leaflet, geo, arco, TILE, ATTR } from './viajes-mapa.js';

const col = collection('viajes');
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nrm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const fmtD = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const fmtDY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const day = s => s ? new Date(String(s).slice(0, 10) + 'T12:00') : null;
const hoyD = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; };

/* ---------- sistemas de etiquetas de Viajes ---------- */
const SYS = {
  estado: ['via-estado', 'Estado del viaje', [['idea', 'Idea', '#8B8B94'], ['planificando', 'Planificando', '#0090FF'], ['reservado', 'Reservado', '#3E63DD'], ['encurso', 'En curso', '#F76B15'], ['hecho', 'Hecho', '#46A758']]],
  motivo: ['via-motivo', 'Motivo', [['vacaciones', 'Vacaciones', '#12A594'], ['tramite', 'Trámite', '#8E4EC6'], ['familia', 'Familia', '#D6409F'], ['escapada', 'Escapada', '#E2A400']]],
  quien: ['via-quien', 'Viajeros', [['patrick', 'Patrick', '#3E63DD'], ['berna', 'Berna', '#D6409F']]],
  tipo: ['via-tipo', 'Tipo (Viajes)', [['vuelo', 'Vuelo', '#0090FF'], ['alojamiento', 'Alojamiento', '#8E4EC6'], ['coche', 'Coche', '#F76B15'], ['transporte', 'Transporte', '#5B5BD6'], ['cita', 'Cita / trámite', '#E5484D'], ['documento', 'Documento', '#A18072'], ['actividad', 'Cosa que hacer', '#46A758'], ['comida', 'Comer', '#E2A400'], ['pendiente', 'Pendiente', '#12A594'], ['otro', 'Otro', '#8B8B94']]],
  iestado: ['via-iestado', 'Estado (Viajes)', [['idea', 'Idea', '#8B8B94'], ['porhacer', 'Por hacer', '#E2A400'], ['reservar', 'Por reservar', '#F76B15'], ['reservado', 'Reservado', '#3E63DD'], ['pagado', 'Pagado', '#2B9A66'], ['hecho', 'Hecho', '#46A758'], ['cancelado', 'Cancelado', '#E5484D']]],
};
function seedTags() {
  let ch = false;
  for (const [id, nombre, list] of Object.values(SYS)) {
    const s = tags.system(id, nombre);
    for (const [tid, n, c] of list) if (!s.etiquetas.some(t => t.id === tid || nrm(t.nombre) === nrm(n))) { s.etiquetas.push({ id: tid, nombre: n, color: c }); ch = true; }
  }
  if (ch) tags.save();
}
const PAL = ['#46A758', '#12A594', '#0090FF', '#3E63DD', '#8E4EC6', '#D6409F', '#E5484D', '#F76B15', '#E2A400', '#A18072', '#5B5BD6', '#2B9A66'];
const tagName = (k, id) => tags.get(SYS[k][0], id)?.nombre || '';
const tagId = (k, name) => { if (!name) return null; const sys = SYS[k][0]; let t = tags.list(sys).find(x => nrm(x.nombre) === nrm(name) || x.id === nrm(name)); if (!t) { const used = tags.usedColors(sys); t = tags.add(sys, String(name).trim(), PAL.find(c => !used.has(c.toLowerCase())) || PAL[0]); } return t.id; };
const first = (r, k) => (r[k] || [])[0];
const RESERVAS = ['vuelo', 'alojamiento', 'coche', 'transporte'];
const ABIERTO = ['idea', 'porhacer', 'reservar'];

/* ---------- datos ---------- */
const viajes = () => col.list().filter(r => r.kind === 'viaje');
const items = id => col.list().filter(r => r.kind === 'item' && (!id || r.viaje === id));
const coste = id => items(id).filter(i => first(i, 'estado') !== 'cancelado').reduce((s, i) => s + (+i.importe || 0), 0);
const faltan = v => { const d = day(v.ida); return d ? Math.round((d - hoyD()) / 864e5) : null; };
function fechas(v) {
  if (!v.ida) return 'Sin fechas';
  const a = day(v.ida), b = day(v.vuelta);
  if (!b) return fmtDY.format(a);
  return (a.getFullYear() === b.getFullYear() ? fmtD.format(a) : fmtDY.format(a)) + ' – ' + fmtDY.format(b);
}
function cuenta(v) {
  const f = faltan(v); if (f == null) return '';
  if (f > 1) return `Faltan ${f} días`; if (f === 1) return 'Mañana'; if (f === 0) return 'Hoy';
  const b = day(v.vuelta); if (b && b >= hoyD()) return 'En curso';
  return 'Terminado';
}
// lista básica para un viaje nuevo (se añade con un botón; luego se borra o cambia lo que no haga falta)
const BASICA = [
  ['Vuelo de ida', 'vuelo', 'reservar', true], ['Vuelo de vuelta', 'vuelo', 'reservar', true], ['Alojamiento', 'alojamiento', 'reservar', true],
  ['Alquiler de coche', 'coche', 'idea', true], ['Transporte al aeropuerto', 'transporte', 'porhacer', false],
  ['Pasaportes / DNI de todos (vigentes)', 'documento', 'porhacer', true], ['Visados / ESTA / permisos de entrada', 'documento', 'porhacer', true],
  ['Seguro de viaje / médico', 'documento', 'porhacer', true], ['Tarjetas y dinero (avisar al banco, divisa)', 'pendiente', 'porhacer', false],
  ['Datos móviles en destino (eSIM / roaming)', 'pendiente', 'porhacer', false],
];

// NordPass: en Android (también la tablet en modo ordenador) abre la app; si no está, la web
const NP_WEB = 'https://app.nordpass.com/';
const esAndroid = () => /Android/i.test(navigator.userAgent) || (/Linux/i.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
const NP_PKG = 'com.nordpass.android.app.password.manager';
// Dentro de la app Android de PABE: intent explícito al lanzador de NordPass (la app lo abre con startActivity).
// En Chrome/PWA de Android: «market://launch» forzado al Play Store (no a la tienda de Xiaomi), que abre la app. En el ordenador: la web.
const enApp = () => /PABEApp/.test(navigator.userAgent) || !!window.PabeApp;
const npUrl = () => enApp()
  ? `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;launchFlags=0x10000000;package=${NP_PKG};S.browser_fallback_url=${encodeURIComponent('https://play.google.com/store/apps/details?id=' + NP_PKG)};end`
  : esAndroid() ? `intent://launch?id=${NP_PKG}#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url=${encodeURIComponent('https://play.google.com/store/apps/details?id=' + NP_PKG)};end` : NP_WEB;

/* ---------- interfaz ---------- */
let root, cur = null, tV, tI, flashT;
function flash(t) { const el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(flashT); flashT = setTimeout(() => el.classList.remove('on'), 2600); }
const save = r => col.put(r);
// el archivo va a la columna de archivos donde se soltó (la básica «Archivos» o una propia)
function addFiles(r, p, list) { [...list].forEach(async f => { const ref = await files.add('viajes', f); const cur = (p?.get ? p.get(r) : r.archivos) || []; if (p?.set) p.set(r, [...cur, ref]); else r.archivos = [...cur, ref]; save(r); }); flash('Archivo guardado en Drive · 06 PABE OS/Viajes'); }
async function openFile(r, ref) { if (ref && (esPdf(ref) || esImg(ref))) return verArchivo(ref, files); // PDF y fotos se ven dentro de PABE
  const w = window.open('', '_blank'); const u = await files.url(ref.id).catch(() => null); if (u && w) w.location = u; else { w?.close(); flash('No se pudo abrir'); } }
const tagProp = (id, nombre, key, extra = {}) => ({ id, nombre, tipo: 'tags', basica: true, sistema: SYS[key][0], get: r => r[id] || [], set: (r, v) => { r[id] = v; }, ...extra });
const field = (id, nombre, tipo, extra = {}) => ({ id, nombre, tipo, basica: true, get: r => r[id], set: (r, v) => { r[id] = v; }, ...extra });

function buildViajes(el) {
  return createTable(el, {
    key: 'via-viajes', newLabel: 'Nuevo viaje', newRow: 'Nuevo viaje', empty: 'Aún no hay viajes. Escribe abajo el primero.',
    defaultSort: { id: 'ida', dir: 1 }, defaultHidden: ['creado'], cardProps: ['ida', 'estado', 'destino', 'quien'],
    views: [
      { id: 'prox', nombre: 'Próximos', filter: r => first(r, 'estado') !== 'hecho' && (!(r.vuelta || r.ida) || day(r.vuelta || r.ida) >= hoyD()) },
      { id: 'all', nombre: 'Todos' },
      { id: 'ideas', nombre: 'Ideas', filter: r => first(r, 'estado') === 'idea' },
      { id: 'hechos', nombre: 'Hechos', filter: r => first(r, 'estado') === 'hecho' || (r.vuelta && day(r.vuelta) < hoyD()) },
    ],
    props: () => [
      field('nombre', 'Nombre', 'title', { opens: true }),
      field('destino', 'Destino', 'text'),
      field('ida', 'Ida', 'date'), field('vuelta', 'Vuelta', 'date'),
      tagProp('estado', 'Estado', 'estado', { single: true }),
      tagProp('motivo', 'Motivo', 'motivo'),
      tagProp('quien', 'Viajeros', 'quien'),
      field('presupuesto', 'Presupuesto', 'money'),
      { id: 'coste', nombre: 'Coste apuntado', tipo: 'money', basica: true, readonly: true, get: r => coste(r.id) || '' },
      { id: 'pend', nombre: 'Pendientes', tipo: 'number', basica: true, readonly: true, get: r => items(r.id).filter(i => ABIERTO.includes(first(i, 'estado'))).length },
      { id: 'archivos', nombre: 'Archivos', tipo: 'files', basica: true, get: r => r.archivos || [], set: (r, v) => { r.archivos = v; } },
      field('web', 'Web compartida', 'url'),
      field('nota', 'Nota', 'text'),
      { id: 'creado', nombre: 'Fecha de creación', tipo: 'date', basica: true, readonly: true, get: r => r.created },
    ],
    custom: () => col.cfg?.propsViaje || [], saveCustom: arr => col.setCfg({ ...(col.cfg || {}), propsViaje: arr }),
    rows: viajes, save,
    href: r => '#viajes/' + r.id, open: r => abrir(r.id),
    create: nombre => { const r = { id: gid(), kind: 'viaje', nombre, estado: ['idea'], created: Date.now(), valores: {} }; col.put(r, {}); return col.index.get(r.id); },
    remove: r => { items(r.id).forEach(i => col.remove(i.id)); col.remove(r.id); },
    duplicate: r => { const n = { ...JSON.parse(JSON.stringify(r)), id: gid(), nombre: r.nombre + ' (copia)', created: Date.now() }; col.put(n, {}); items(r.id).forEach(i => col.put({ ...JSON.parse(JSON.stringify(i)), id: gid(), viaje: n.id, created: Date.now() }, {})); },
    rowActions: [{ label: 'Abrir el plan del viaje', run: r => abrir(r.id) }],
    addFiles, openFile,
  });
}

function buildItems(el) {
  const tipoEs = (...t) => r => t.includes(first(r, 'tipo'));
  return createTable(el, {
    key: 'via-items', newLabel: 'Nuevo', newRow: 'Añadir vuelo, hotel, coche, documento, cosa que hacer…', empty: 'Este viaje está vacío. Añade lo primero abajo o pulsa «Lista básica».',
    defaultSort: { id: 'fecha', dir: 1 }, defaultHidden: ['hasta', 'quien', 'creado'], cardProps: ['fecha', 'tipo', 'estado', 'lugar', 'npopen'],
    views: [
      { id: 'all', nombre: 'Todo' },
      { id: 'res', nombre: 'Reservas', filter: tipoEs(...RESERVAS) },
      { id: 'doc', nombre: 'Documentos', filter: tipoEs('documento', 'cita') },
      { id: 'hacer', nombre: 'Qué hacer', filter: tipoEs('actividad', 'comida') },
      { id: 'pend', nombre: 'Pendientes', filter: r => ABIERTO.includes(first(r, 'estado')) },
      { id: 'np', nombre: 'NordPass', filter: r => !!r.nordpass },
    ],
    props: () => [
      field('nombre', 'Nombre', 'title'),
      tagProp('tipo', 'Tipo', 'tipo', { single: true }),
      // la hora entra en la fecha solo para ordenar (la celda muestra el día)
      { id: 'fecha', nombre: 'Fecha', tipo: 'date', basica: true, get: r => r.fecha ? r.fecha + (r.hora ? 'T' + r.hora : '') : '', set: (r, v) => { r.fecha = v ? String(v).slice(0, 10) : ''; } },
      field('hora', 'Hora', 'text'),
      field('llega', 'Hora de llegada', 'text'),
      field('hasta', 'Hasta', 'date'),
      tagProp('estado', 'Estado', 'iestado', { single: true }),
      field('lugar', 'Lugar / dirección', 'text'),
      field('importe', 'Importe', 'money'),
      tagProp('quien', 'Quién', 'quien'),
      field('nordpass', 'Va en NordPass (lo delicado)', 'check'),
      field('ennp', 'Ya guardado en NordPass', 'check'),
      // botón que abre NordPass (app en Android, web en el ordenador) y copia el nombre para buscarlo; los datos siguen solo en NordPass
      { id: 'npopen', nombre: 'Abrir en NordPass', tipo: 'url', basica: true, readonly: true, label: '🔑 Abrir NordPass', copy: r => r.nombre || '', get: r => r.nordpass ? npUrl() : '' },
      field('enlace', 'Enlace', 'url'),
      { id: 'archivos', nombre: 'Archivos', tipo: 'files', basica: true, get: r => r.archivos || [], set: (r, v) => { r.archivos = v; } },
      field('nota', 'Nota', 'text'),
      { id: 'creado', nombre: 'Fecha de creación', tipo: 'date', basica: true, readonly: true, get: r => r.created },
    ],
    custom: () => col.cfg?.propsItem || [], saveCustom: arr => col.setCfg({ ...(col.cfg || {}), propsItem: arr }),
    rows: () => cur ? items(cur) : [], save,
    create: nombre => { const r = { id: gid(), kind: 'item', viaje: cur, nombre, estado: ['porhacer'], created: Date.now(), valores: {} }; col.put(r, {}); return col.index.get(r.id); },
    remove: r => col.remove(r.id),
    duplicate: r => { const n = { ...JSON.parse(JSON.stringify(r)), id: gid(), created: Date.now() }; col.put(n, {}); },
    rowActions: [
      { label: 'Marcar como hecho', run: r => { r.estado = ['hecho']; save(r); } },
      { label: 'Marcar como reservado', run: r => { r.estado = ['reservado']; save(r); } },
      { label: 'Ya está en NordPass', run: r => { r.nordpass = true; r.ennp = true; save(r); } },
    ],
    addFiles, openFile,
  });
}

function header() {
  const h = $('.via-head', root), v = cur && col.index.get(cur);
  if (!v || v.deleted) {
    h.innerHTML = `<div class="vi-hero"><div class="vi-hero-top"><h1>${lmodo === 'esp' ? 'Espectáculos' : 'Viajes'}</h1></div>${lmodo === 'esp' ? '' : '<p class="vi-hero-sub">Cada viaje con su mapa, billetes y planes.</p>'}</div>
      <nav class="vi-tabs vi-tabs2"><button class="vi-tab" data-vlmodo="cards" aria-pressed="${lmodo === 'cards'}">Viajes</button><button class="vi-tab" data-vlmodo="tabla" aria-pressed="${lmodo === 'tabla'}">Tabla</button><button class="vi-tab" data-vlmodo="esp" aria-pressed="${lmodo === 'esp'}">Espectáculos</button></nav>`;
    return;
  }
  const its = items(v.id), pend = its.filter(esPend).length, np = its.filter(i => i.nordpass), npFalta = np.filter(i => !i.ennp).length;
  const tab = (id, t, n) => `<button class="vi-tab" data-vmodo="${id}" aria-pressed="${modo === id}">${t}${n ? ` <em>${n}</em>` : ''}</button>`;
  const web = /^https:\/\//.test(v.web || '') ? `<a class="vi-chip" href="${esc(v.web)}" target="_blank" rel="noopener">🌐 Web compartida</a>` : '';
  h.innerHTML = `<div class="vi-hero"><a class="via-back" href="#viajes">← Viajes</a>
      <div class="vi-hero-top"><h1>${esc(v.nombre || 'Viaje')}</h1>${cuenta(v) ? `<span class="vi-cuenta">${esc(cuenta(v))}</span>` : ''}</div>
      <p class="vi-hero-sub">${[v.destino, fechas(v)].filter(Boolean).map(esc).join(' · ')}</p>
      <div class="vi-hero-acts">${web}${chipOff(v)}<button class="vi-chip" data-vedit>✏️ Editar viaje</button>${its.length ? '' : '<button class="vi-chip" data-vbasica>+ Lista básica</button>'}</div></div>
    <nav class="vi-tabs">${tab('iti', 'Plan')}${tab('pend', 'Pendientes', pend)}${tab('np', 'NordPass', npFalta)}${tab('tabla', 'Tabla')}</nav>`;
}
/* ---------- vista sencilla del viaje: itinerario por días, pendientes y NordPass ---------- */
let modo = (() => { try { return localStorage.getItem('via-modo') || 'iti'; } catch { return 'iti'; } })();
const ICON = { vuelo: '✈️', alojamiento: '🏨', coche: '🚗', transporte: '🚌', cita: '⭐', documento: '📄', actividad: '🎯', comida: '🍽️', pendiente: '✅', otro: '•' };
const esPend = i => ['porhacer', 'reservar'].includes(first(i, 'estado'));
const vivo = i => first(i, 'estado') !== 'cancelado';
/* ---------- sin conexión: los archivos de los viajes que vienen se guardan solos en el aparato ---------- */
const offOk = new Set(); let offTrabajando = false, offOtra = false;
const archivosDe = id => items(id).flatMap(i => i.archivos || []);
function chipOff(v) {
  const fs = archivosDe(v.id); if (!fs.length) return '';
  const ok = fs.filter(f => offOk.has(f.id)).length, todo = ok === fs.length;
  return `<button class="vi-chip vi-off${todo ? ' ok' : ''}" data-voff title="Archivos guardados en este aparato">${todo ? '✓ Sin conexión' : offTrabajando ? '⏳ Guardando' : '📥 Guardar'} ${ok}/${fs.length}</button>`;
}
async function guardarOffline() {
  if (offTrabajando) { offOtra = true; return; }
  offTrabajando = true;
  try {
    const hoy = new Date().toLocaleDateString('sv-SE');
    const fs = viajes().filter(v => !v.vuelta || String(v.vuelta).slice(0, 10) >= hoy).flatMap(v => archivosDe(v.id)).filter(f => !offOk.has(f.id));
    for (const f of fs) { if (await files.cache(f.id)) { offOk.add(f.id); header(); } }
  } finally { offTrabajando = false; header(); if (offOtra) { offOtra = false; guardarOffline(); } }
}
const fmtDia = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const mapa = l => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(l);
const ordenHora = (a, b) => ((a.fecha || '') + (a.hora || '99')).localeCompare((b.fecha || '') + (b.hora || '99'));
const fmtCorto = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric' });
const fmtMes = new Intl.DateTimeFormat('es-ES', { month: 'short' });
const corto = d => fmtCorto.format(day(d)).replace('.', '').replace(/^./, c => c.toUpperCase());
const HITO = ['vuelo', 'transporte', 'alojamiento', 'cita', 'coche'];
// icono de una cosa: si el nombre empieza por un emoji (🛍 Aventura Mall) manda ese; si no, el de su tipo
const icono = i => { const m = String(i.nombre || '').match(/^\p{Extended_Pictographic}\uFE0F?/u); return m ? m[0] : ICON[first(i, 'tipo')] || '•'; };
const sinIcono = i => String(i.nombre || '').replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '');
const esIdea = i => first(i, 'estado') === 'idea';
// vistas del mapa que no son un día: «ideas» (todas) o «ico:🛍» (solo las ideas con ese icono, p. ej. compras)
const NOM_ICO = { '🛍': 'Compras', '🛍️': 'Compras', '🍽': 'Comer en el súper', '🍽️': 'Comer en el súper', '🛒': 'Supermercados', '💊': 'Farmacias', '🏖️': 'Playas' };
const vIdeas = s => s === 'ideas' || String(s || '').startsWith('ico:');
const enVista = (i, s) => esIdea(i) && (s === 'ideas' || icono(i) === String(s).slice(4));
const hhmm = i => i.hora ? i.hora.slice(0, 5) : '';
const esHotel = i => first(i, 'tipo') === 'alojamiento';
// en el plan del día el hotel va al final: su hora es «desde», no una cita
const ordenPlan = (a, b) => ((a.fecha || '').slice(0, 10) + (esHotel(a) ? '98' : a.hora || '99')).localeCompare((b.fecha || '').slice(0, 10) + (esHotel(b) ? '98' : b.hora || '99'));
const npLink = i => `<a class="vi-mini vi-npa" href="${esc(npUrl())}" ${/^(market|intent):/.test(npUrl()) ? '' : 'target="_blank" '}rel="noopener" data-copy="${esc(i.nombre || '')}">🔑 NordPass</a>`;
function npChip(i) {
  if (!i.nordpass) return '';
  return `<button class="vi-np ${i.ennp ? 'ok' : 'falta'}" data-vnp="${esc(i.id)}">${i.ennp ? '✓ Ya está en NordPass' : '○ Falta guardar · tocar al guardarlo'}</button>`;
}
function card(i, opts = {}) {
  const t = first(i, 'tipo') || 'otro', st = first(i, 'estado'), files = i.archivos || [];
  const pend = esPend(i), np = modo === 'np';
  const acts = [
    (i.check || []).length ? `<button class="vi-mini vi-ckb" data-ckopen>☑ Checklist ${ckCuenta(i)}</button>` : '',
    ...files.map((f, k) => `<button class="vi-mini vi-pdf" data-vfile="${k}">📄 ${esc(f.n.replace(/\.pdf$/i, ''))}</button>`),
    /^https?:\/\//.test(i.enlace || '') ? `<a class="vi-mini" href="${esc(i.enlace)}" target="_blank" rel="noopener">🔗 Enlace</a>` : '',
    i.nordpass ? npLink(i) : '',
    opts.check || pend ? `<button class="vi-mini vi-hecho" data-vdone>${st === 'hecho' ? '↺ Desmarcar' : '✓ Hecho'}</button>` : '',
  ].join('');
  if (opts.noche) return `<article class="vi-card vi-noche t-${esc(t)}" data-vit="${esc(i.id)}"><div class="vi-rail"><span class="vi-dot">🌙</span></div><div class="vi-body"><div class="vi-t">Noche en ${esc(i.nombre || '')}</div>${i.lugar ? `<span class="vi-l">📍 ${esc(i.lugar)}</span>` : ''}</div></article>`;
  return `<article class="vi-card t-${esc(t)}${st === 'hecho' ? ' hecho' : ''}${i.id === selItem ? ' sel' : ''}" id="vi-${esc(i.id)}" data-vit="${esc(i.id)}">
    <div class="vi-rail">${t === 'alojamiento' && hhmm(i) ? '<small>desde</small>' : ''}<b>${esc(hhmm(i))}</b><span class="vi-dot">${icono(i)}</span>${i.llega ? `<small>llega</small><b>${esc(String(i.llega).slice(0, 5))}</b>` : ''}</div>
    <div class="vi-body">
      <button class="vi-edi" data-vedi aria-label="Editar">✏️</button>
      <div class="vi-t">${esc(sinIcono(i) || 'Sin nombre')}${pend ? ` <span class="vi-tag">${esc(tagName('iestado', st))}</span>` : ''}</div>
      ${i.lugar ? `<span class="vi-l">📍 ${esc(i.lugar)}${modo === 'iti' && i.geo?.a ? ' <em>ver en el mapa</em>' : ''}</span>` : ''}
      ${i.nota ? `<p class="vi-n">${esc(i.nota)}</p>` : ''}
      ${np ? `<div class="vi-acts">${npChip(i)}</div>` : ''}
      ${acts ? `<div class="vi-acts">${acts}</div>` : ''}
    </div></article>`;
}
/* ---------- checklists: del viaje (arriba del plan) y de cada cosa (p. ej. la cita) ----------
   r.check = [{ t: texto, ok: hecho, g: 'título de grupo' (opcional) }]. Se marcan y se añaden sin entrar en la tabla. */
let ckAbierto = null, ckVerHechos = false;
const ckCuenta = r => { const c = r.check || []; return c.length ? `${c.filter(x => x.ok).length}/${c.length}` : ''; };
function ckLista(r, { soloPend = false } = {}) {
  const c = r.check || []; let h = '', g = null;
  c.forEach((x, k) => {
    if (soloPend && x.ok) return;
    if ((x.g || '') !== (g || '')) { g = x.g || ''; if (g) h += `<h4 class="ck-g">${esc(g)}</h4>`; }
    h += `<label class="ck-row${x.ok ? ' ok' : ''}"><input type="checkbox" data-ck="${esc(r.id)}|${k}" ${x.ok ? 'checked' : ''}><span>${esc(x.t)}</span><button class="ck-del" data-ckdel="${esc(r.id)}|${k}" aria-label="Quitar">×</button></label>`;
  });
  return h;
}
const ckAdd = r => `<form class="ck-add" data-ckadd="${esc(r.id)}"><input name="t" placeholder="+ Añadir (escribe y pulsa Intro)" autocomplete="off" enterkeyhint="done"><button aria-label="Añadir">＋</button></form>`;
function ckViaje(v) {
  const c = v.check || [], pend = c.filter(x => !x.ok).length, hechos = c.length - pend;
  return `<section class="ck-viaje"><div class="ck-h"><b>✅ Por hacer</b><span>${pend ? `${pend} pendiente${pend > 1 ? 's' : ''}` : c.length ? 'Todo hecho 🎉' : ''}</span></div>
    ${ckLista(v, { soloPend: !ckVerHechos })}${ckAdd(v)}${hechos ? `<button class="ck-ver" data-ckver>${ckVerHechos ? 'Ocultar hechas' : `Ver hechas (${hechos})`}</button>` : ''}</section>`;
}
function ckPanel() {
  const viejo = root.querySelector('.ckp'), y = viejo?.querySelector('.ckp-b')?.scrollTop || 0; viejo?.remove();
  const r = ckAbierto && col.index.get(ckAbierto); if (!r) { ckAbierto = null; return; }
  const el = document.createElement('div'); el.className = 'ckp';
  const t = first(r, 'tipo') || 'otro';
  el.innerHTML = `<div class="ckp-in"><header><button class="vm-x" data-ckclose aria-label="Cerrar">✕</button><span class="vi-dot t-${esc(t)}">${ICON[t] || '•'}</span><div><b>${esc(r.nombre || '')}</b><small>${esc([r.fecha ? corto(r.fecha) : '', hhmm(r)].filter(Boolean).join(' · '))}${ckCuenta(r) ? ' · ☑ ' + ckCuenta(r) : ''}</small></div></header>
    <div class="ckp-b">${ckLista(r)}${ckAdd(r)}${r.nota ? `<p class="vi-n ckp-nota">${esc(r.nota)}</p>` : ''}
    <div class="vi-acts" data-vit="${esc(r.id)}">${(r.archivos || []).map((f, k) => `<button class="vi-mini vi-pdf" data-vfile="${k}">📄 ${esc(f.n.replace(/\.pdf$/i, ''))}</button>`).join('')}${/^https?:\/\//.test(r.enlace || '') ? `<a class="vi-mini" href="${esc(r.enlace)}" target="_blank" rel="noopener">🔗 Documento original</a>` : ''}<button class="vi-mini" data-vedi>✏️ Editar</button></div></div></div>`;
  root.appendChild(el); if (viejo) el.querySelector('.ckp-b').scrollTop = y;
}
function abrirCk(id) { ckAbierto = id; history.pushState({ ck: 1 }, ''); ckPanel(); }
addEventListener('popstate', () => { if (ckAbierto) { ckAbierto = null; root?.querySelector('.ckp')?.remove(); } });
function ckCambio(e) {
  const cb = e.target.closest('[data-ck]'); if (!cb) return;
  const [id, k] = cb.dataset.ck.split('|'), r = col.index.get(id); if (!r?.check?.[+k]) return;
  r.check = r.check.map((x, j) => j === +k ? { ...x, ok: cb.checked } : x); save(r);
}
function ckEnviar(e) {
  const f = e.target.closest('[data-ckadd]'); if (!f) return; e.preventDefault();
  const t = f.t.value.trim(), r = col.index.get(f.dataset.ckadd); if (!t || !r) return;
  const c = r.check || [], g = c.length ? c[c.length - 1].g : undefined;
  r.check = [...c, { t, ok: false, ...(g ? { g } : {}) }]; save(r);
  setTimeout(() => root.querySelector(`[data-ckadd="${CSS.escape(r.id)}"] input`)?.focus(), 150);
}
/* ---------- plan del viaje alrededor del mapa ---------- */
let turno = 0, foco = false, selDia = null, selItem = null, mapa_ = null, capa = null, encuadre = '', mapaListo = null, buscando = new Set();
const hoyS = () => new Date().toLocaleDateString('sv-SE');
const enDia = (i, d) => { const f = (i.fecha || '').slice(0, 10); if (f === d) return true; return first(i, 'tipo') === 'alojamiento' && f && i.hasta && f < d && d < String(i.hasta).slice(0, 10); };
function diasDe(v, its) {
  const set = new Set(its.filter(i => i.fecha && first(i, 'estado') !== 'idea').map(i => i.fecha.slice(0, 10)));
  if (v.ida && v.vuelta) for (let d = day(v.ida), fin = day(v.vuelta), n = 0; d <= fin && n < 120; d.setDate(d.getDate() + 1), n++) set.add(d.toLocaleDateString('sv-SE')); // por día de calendario
  return [...set].sort();
}
function proximo(its) {
  const ahora = hoyS() + new Date().toTimeString().slice(0, 5);
  return its.filter(i => i.fecha && HITO.includes(first(i, 'tipo')) && first(i, 'estado') !== 'idea').sort(ordenHora).find(i => (i.fecha.slice(0, 10) + (hhmm(i) || '23:59')) >= ahora);
}
function tarjetaMapa(r) {
  const t = first(r, 'tipo') || 'otro', g = r.geo, dest = g?.b || g?.a;
  const ir = dest ? `https://www.google.com/maps/dir/?api=1&destination=${dest[0]},${dest[1]}` : '';
  return `<button class="vm-x" data-vmx aria-label="Cerrar">✕</button>
    <div class="vm-ct"><span class="vi-dot t-${esc(t)}">${icono(r)}</span><div><b>${esc(sinIcono(r))}</b><small>${esc([r.fecha ? corto(r.fecha) : '', hhmm(r)].filter(Boolean).join(' · '))}${r.hasta && t === 'alojamiento' ? ` → ${esc(corto(r.hasta))}` : ''}</small></div></div>
    ${r.lugar ? `<p class="vm-l">📍 ${esc(r.lugar)}</p>` : ''}
    <div class="vi-acts" data-vit="${esc(r.id)}">${(r.archivos || []).map((f, k) => `<button class="vi-mini vi-pdf" data-vfile="${k}">📄 ${esc(f.n.replace(/\.pdf$/i, ''))}</button>`).join('')}${(r.check || []).length ? `<button class="vi-mini vi-ckb" data-ckopen>☑ Checklist ${ckCuenta(r)}</button>` : ''}${ir ? `<a class="vi-mini" href="${esc(ir)}" target="_blank" rel="noopener">🧭 Cómo llegar</a>` : ''}<button class="vi-mini" data-vedi>✏️ Editar</button></div>`;
}
// ¿hay puntos lejos entre sí? (si todo está en España y EE. UU., el núcleo es donde hay más cosas)
function distintos(ps) { const m = ps.reduce((a, p) => [a[0] + p[0] / ps.length, a[1] + p[1] / ps.length], [0, 0]); const cerca = ps.filter(p => Math.abs(p[0] - m[0]) < 8 && Math.abs(p[1] - m[1]) < 8); if (cerca.length !== ps.length) { const lon = ps.map(p => p[1]).sort((a, b) => a - b), med = lon[Math.floor(lon.length / 2)]; for (let k = ps.length - 1; k >= 0; k--) if (Math.abs(ps[k][1] - med) > 15) ps.splice(k, 1); } return ps.length >= 1; }
async function pintaMapa(v, its) {
  const box = $('#viaMapa', root); if (!box) return;
  const L = await (mapaListo || (mapaListo = leaflet()));
  if (!mapa_ || !box.contains(mapa_.getContainer())) {
    mapa_ = L.map($('.vm-map', box), { zoomControl: false, attributionControl: true, worldCopyJump: true, tap: true });
    L.tileLayer(TILE, { attribution: ATTR, maxZoom: 19, crossOrigin: true, referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(mapa_);
    capa = L.layerGroup().addTo(mapa_); encuadre = ''; 
  }
  mapa_.invalidateSize({ animate: false });
  if (!mapa_.getSize().y) { encuadre = ''; return; } // mapa oculto: se pinta al volver a verlo
  capa.clearLayers();
  turno++;
  const todo = selDia === 'todo', pts = [], nucleo = [], usados = new Map();
  const desv = ll => { const k = ll.map(x => x.toFixed(3)).join(','), n = usados.get(k) || 0; usados.set(k, n + 1); return n; }; // varias cosas en el mismo sitio: se ponen en fila
  const ideas = vIdeas(selDia);
  const lista = its.filter(i => i.lugar && (ideas ? enVista(i, selDia) : todo ? true : enDia(i, selDia)) && (todo || ideas || !esIdea(i)));
  const pin = (ll, i, label, extra = '') => {
    const t = first(i, 'tipo') || 'otro', idea = first(i, 'estado') === 'idea';
    const n = desv(ll), dx = n ? (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 40 : 0;
    const m = L.marker(ll, { icon: L.divIcon({ className: `vm-pin t-${t}${idea ? (ideas ? ' nom' : ' idea') : ''}${i.id === selItem ? ' sel' : ''}${extra}`, html: `<b>${icono(i)}</b>${label ? `<i>${esc(label)}</i>` : ''}`, iconSize: [36, 36], iconAnchor: [18 - dx, 18] }), riseOnHover: true, zIndexOffset: i.id === selItem ? 1000 : idea ? -100 : 0 });
    m.on('click', () => selecciona(i.id, false)); capa.addLayer(m); pts.push(ll);
  };
  for (const i of lista) {
    if (!i.geo || i.geo.q !== String(i.lugar).trim()) { if (!buscando.has(i.id)) { buscando.add(i.id); geo(i, save).finally(() => buscando.delete(i.id)); } continue; }
    const g = i.geo, t = first(i, 'tipo'); if (!g.a) continue;
    if (g.b) {
      const vuelo = t === 'vuelo', linea = vuelo ? arco(g.a, g.b) : [g.a, g.b];
      capa.addLayer(L.polyline(linea, { color: vuelo ? '#0d74ce' : '#12a594', weight: 3, opacity: .9, dashArray: vuelo ? '2 8' : null, lineCap: 'round' }));
      const cods = (String(i.lugar).match(/\(([A-Z]{3})\)/g) || []).map(x => x.slice(1, 4));
      pin(g.a, i, hhmm(i) || cods[0] || '');
      const llega = i.llega ? String(i.llega).slice(0, 5) : cods[1] || '';
      const n2 = desv(g.b), dx2 = n2 ? (n2 % 2 ? 1 : -1) * Math.ceil(n2 / 2) * 40 : 0;
      const fin = L.marker(g.b, { icon: L.divIcon({ className: `vm-pin fin t-${t}`, html: `<b>${vuelo ? '🛬' : '🏁'}</b>${llega ? `<i>${esc(llega)}</i>` : ''}`, iconSize: [30, 30], iconAnchor: [15 - dx2, 15] }) });
      fin.on('click', () => selecciona(i.id, false)); capa.addLayer(fin); pts.push(g.b);
      if (vuelo) pts.push(...linea.filter((_, k) => k % 12 === 0));
    } else { const nom = sinIcono(i); pin(g.a, i, ideas ? (nom.length > 18 ? nom.slice(0, 17) + '…' : nom) : t === 'alojamiento' ? '' : hhmm(i)); if (first(i, 'estado') !== 'idea') nucleo.push(g.a); }
  }
  // «Todo»: se encuadra el destino (hoteles, citas…); los vuelos y trayectos se ven al alejar o al tocar su día
  const enc = todo && nucleo.length >= 2 && distintos(nucleo) ? nucleo : pts;
  const clave = selDia + '|' + enc.map(p => p.join(',')).join(';');
  if (clave !== encuadre) {
    encuadre = clave;
    if (enc.length === 1) mapa_.setView(enc[0], 14, { animate: false });
    else if (enc.length) mapa_.fitBounds(L.latLngBounds(enc), { paddingTopLeft: [56, 48], paddingBottomRight: [72, 48], maxZoom: 15, animate: false });
    else if (buscando.size) encuadre = ''; // aún se están buscando sitios: se encuadra cuando lleguen
    else if (v.destino) { const yo = ++turno; geo({ lugar: v.destino }).then(g0 => { if (yo === turno && g0?.a) mapa_.setView(g0.a, 9, { animate: false }); }); }
    else mapa_.setView([30, -30], 2, { animate: false });
  }
  const r = selItem && col.index.get(selItem), card = $('.vm-card', box);
  card.hidden = !r; if (r) card.innerHTML = tarjetaMapa(r);
  if (r && foco && r.geo?.a) { // centrar lo elegido en el hueco que deja la ficha de abajo
    foco = false;
    const ch = card.offsetHeight + 20, g = r.geo;
    if (g.b) mapa_.fitBounds(L.latLngBounds(g.b && first(r, 'tipo') === 'vuelo' ? arco(g.a, g.b) : [g.a, g.b]), { paddingTopLeft: [60, 40], paddingBottomRight: [60, ch], maxZoom: 13, animate: false });
    else { const z = Math.max(mapa_.getZoom(), 14), H = mapa_.getSize().y, off = H / 2 - (20 + (H - ch)) / 2; mapa_.setView(mapa_.unproject(mapa_.project(L.latLng(g.a), z).add([0, off]), z), z, { animate: false }); }
  }
  $('.vm-vacio', box).hidden = pts.length > 0 || buscando.size > 0;
}
// mapa a pantalla completa; se cierra con el mismo botón o con «atrás»
function pantalla(si) {
  const mb = $('#viaMapa', root); if (!mb || mb.classList.contains('full') === si) return;
  mb.classList.toggle('full', si); $('.vm-fs', mb).textContent = si ? '✕' : '⛶';
  if (si) { history.pushState({ viaMapa: 1 }, ''); addEventListener('popstate', () => pantalla(false), { once: true }); }
  else if (history.state?.viaMapa) history.back();
  encuadre = ''; setTimeout(() => { mapa_?.invalidateSize({ animate: false }); iti(); }, 60);
}
function selecciona(id, volar = true) {
  selItem = id; foco = true; const r = col.index.get(id);
  if (r && selDia !== 'todo' && !(vIdeas(selDia) && enVista(r, selDia)) && !enDia(r, selDia)) selDia = r.fecha ? r.fecha.slice(0, 10) : 'todo';
  iti();
  if (volar) $('#viaMapa', root)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

}
function iti() {
  const box = $('#viaIti', root), v = col.index.get(cur); if (!v) return;
  const its = items(cur).filter(vivo);
  const top = $('#viaTop', box), lst = $('#viaLst', box), mb = $('#viaMapa', box);
  let h = '';
  mb.hidden = modo !== 'iti';
  if (modo === 'iti') {
    const dias = diasDe(v, its), hoy = hoyS();
    const conLugar = its.filter(i => esIdea(i) && i.lugar), hayIdeas = conLugar.length > 0;
    const icos = [...new Set(conLugar.map(icono))].filter(x => NOM_ICO[x] || conLugar.filter(i => icono(i) === x).length >= 3).filter(x => x !== ICON.actividad);
    if (selDia == null || (selDia !== 'todo' && !(vIdeas(selDia) && conLugar.some(i => enVista(i, selDia))) && !dias.includes(selDia))) selDia = dias.includes(hoy) ? hoy : 'todo';
    const prox = proximo(its);
    top.innerHTML = ckViaje(v) + (prox ? `<button class="vi-next" data-vsel="${esc(prox.id)}"><span>Lo próximo</span><b>${ICON[first(prox, 'tipo')] || '•'} ${esc(prox.nombre)}</b><i>${esc(corto(prox.fecha))}${hhmm(prox) ? ' · ' + esc(hhmm(prox)) : ''}${(prox.archivos || []).length ? ' · 📄 billete' : ''}</i></button>` : '');
    $('.vm-days', mb).innerHTML = `<button data-vdia="todo" class="${selDia === 'todo' ? 'on' : ''}"><b>Todo</b></button>` + icos.map(x => `<button data-vdia="ico:${esc(x)}" class="${selDia === 'ico:' + x ? 'on' : ''}"><b>${esc(x)}${NOM_ICO[x] ? ' ' + NOM_ICO[x] : ''}</b></button>`).join('') + (hayIdeas ? `<button data-vdia="ideas" class="${selDia === 'ideas' ? 'on' : ''}"><b>💡 Ideas</b></button>` : '') + dias.map((d, k) => `<button data-vdia="${d}" class="${d === selDia ? 'on' : ''}${d === hoy ? ' hoy' : ''}"><small>${esc(fmtCorto.format(day(d)).split(' ')[0].replace('.', ''))}</small><b>${day(d).getDate()}</b></button>`).join('');
    const conFecha = its.filter(i => i.fecha && first(i, 'estado') !== 'idea').sort(ordenPlan);
    const verDias = selDia === 'todo' ? dias : vIdeas(selDia) ? [] : [selDia];
    h += verDias.map(d => {
      const del = conFecha.filter(i => enDia(i, d)), dd = day(d), k = dias.indexOf(d);
      return `<section class="vi-dia${d === hoy ? ' hoy' : ''}${d < hoy ? ' pasado' : ''}" id="dia-${d}"><h2><span class="vi-cal"><small>${esc(fmtMes.format(dd).replace('.', ''))}</small><b>${dd.getDate()}</b></span><span>${esc(fmtDia.format(dd).split(',')[0].replace(/^./, c => c.toUpperCase()))}<small>Día ${k + 1}${d === hoy ? ' · hoy' : ''}</small></span></h2>${del.length ? del.map(i => card(i, { noche: i.fecha.slice(0, 10) !== d })).join('') : '<p class="vi-libre">Sin planes todavía</p>'}</section>`;
    }).join('');
    if (selDia === 'todo' || vIdeas(selDia)) {
      const sin = selDia === 'todo' ? its.filter(i => !i.fecha && first(i, 'estado') !== 'idea') : [];
      if (sin.length) h += `<section class="vi-dia"><h2><span class="vi-cal doc"><b>📎</b></span><span>Documentos y otros<small>Sin fecha</small></span></h2>${sin.map(i => card(i)).join('')}</section>`;
      const ideas = its.filter(i => esIdea(i) && (selDia === 'todo' || enVista(i, selDia)));
      if (ideas.length) h += `<section class="vi-dia"><h2><span class="vi-cal doc"><b>💡</b></span><span>Ideas<small>Toca «💡 Ideas» bajo el mapa para verlas con su nombre</small></span></h2>${ideas.map(i => card(i)).join('')}</section>`;
    }
    if (!its.length) h += `<p class="vi-vacio">Este viaje está vacío. Pulsa «+ Añadir» o «+ Lista básica».</p>`;
    pintaMapa(v, its);
  } else if (modo === 'pend') {
    top.innerHTML = '';
    const p = its.filter(esPend).sort(ordenHora);
    h += p.length ? `<section class="vi-dia"><h2 class="vi-h2s">Por hacer o reservar (${p.length})</h2>${p.map(i => card(i, { check: true })).join('')}</section>` : `<p class="vi-vacio">Nada pendiente. 🎉</p>`;
    const hechos = its.filter(i => first(i, 'estado') === 'hecho');
    if (hechos.length) h += `<section class="vi-dia"><h2 class="vi-h2s">Hecho (${hechos.length})</h2>${hechos.map(i => card(i, { check: true })).join('')}</section>`;
  } else if (modo === 'np') {
    top.innerHTML = '';
    const np = its.filter(i => i.nordpass), falta = np.filter(i => !i.ennp), ok = np.filter(i => i.ennp);
    h += `<p class="vi-ayuda">Aquí solo lo delicado (pasaportes, ESTA, datos de USCIS, título de familia numerosa, seguro). Los billetes y reservas no hace falta: ya están en el Plan con su PDF. Cuando guardes algo en NordPass, toca «Falta guardar» y se pone en verde.</p>`;
    if (falta.length) h += `<section class="vi-dia"><h2 class="vi-h2s">Falta guardar (${falta.length})</h2>${falta.map(i => card(i)).join('')}</section>`;
    if (ok.length) h += `<section class="vi-dia"><h2 class="vi-h2s">Ya en NordPass (${ok.length})</h2>${ok.map(i => card(i)).join('')}</section>`;
    if (!np.length) h += `<p class="vi-vacio">Nada de este viaje va a NordPass.</p>`;
  }
  lst.innerHTML = h + `<button class="vi-add" data-vadd>+ Añadir al viaje</button>`;
}
function itiClick(e) {
  const t = e.target;
  const m = t.closest('[data-vmodo]'); if (m) { modo = m.dataset.vmodo; try { localStorage.setItem('via-modo', modo); } catch {} render(); $('.fin.via', root)?.scrollTo?.(0, 0); return; }
  if (t.closest('[data-vadd]')) return newItem();
  if (t.closest('[data-ckclose]')) return history.back();
  if (t.closest('[data-ckver]')) { ckVerHechos = !ckVerHechos; iti(); return; }
  const cd = t.closest('[data-ckdel]'); if (cd) { e.preventDefault(); const [id, k] = cd.dataset.ckdel.split('|'), r = col.index.get(id); if (r?.check) { r.check = r.check.filter((_, j) => j !== +k); save(r); } return; }
  if (t.closest('.ck-row,.ck-add')) return; // marcar y escribir: lo llevan 'change' y 'submit'
  if (t.closest('[data-vfull]')) { pantalla(!$('#viaMapa', root).classList.contains('full')); return; }
  const dd = t.closest('[data-vdia]'); if (dd) { selDia = dd.dataset.vdia; selItem = null; encuadre = ''; iti(); return; }
  if (t.closest('[data-vfit]')) { encuadre = ''; selItem = null; iti(); return; }
  if (t.closest('[data-vmx]')) { selItem = null; encuadre = ''; iti(); return; }
  const sl = t.closest('[data-vsel]'); if (sl) return selecciona(sl.dataset.vsel);
  if (t.closest('.leaflet-container') && !t.closest('.vm-card')) return; // toques sobre el mapa los lleva Leaflet
  const c = t.closest('[data-vit]') || (t.closest('.vm-card') && selItem && { dataset: { vit: selItem } }); if (!c) return;
  const r = col.index.get(c.dataset.vit); if (!r) return;
  const cp = t.closest('a[data-copy]'); if (cp) { navigator.clipboard?.writeText(cp.dataset.copy).catch(() => {}); flash('Copiado «' + cp.dataset.copy + '»: pégalo en la búsqueda de NordPass'); return; }
  if (t.closest('a')) return; // enlaces: se abren solos
  const f = t.closest('[data-vfile]'); if (f) return openFile(r, (r.archivos || [])[+f.dataset.vfile]);
  if (t.closest('[data-vnp]')) { r.ennp = !r.ennp; save(r); flash(r.ennp ? 'Marcado como guardado en NordPass' : 'Marcado como pendiente de guardar'); return; }
  if (t.closest('[data-vdone]')) { r.estado = [first(r, 'estado') === 'hecho' ? 'porhacer' : 'hecho']; save(r); return; }
  if (t.closest('[data-vedi]')) { if (ckAbierto) history.back(); return tI.open?.(r.id); }
  if (t.closest('[data-ckopen]') || ((r.check || []).length && !t.closest('.vm-card,.ckp'))) return abrirCk(r.id); // con checklist: tocar la tarjeta lo abre
  if (modo === 'iti' && r.lugar && !t.closest('.vm-card')) return selecciona(r.id); // tocar la tarjeta: verla en el mapa
  tI.open?.(r.id);
}

let lmodo = (() => { try { return localStorage.getItem('via-lmodo') || 'cards'; } catch { return 'cards'; } })();
const GRAD = ['#0d74ce,#12a594', '#8e4ec6,#e5484d', '#f76b15,#ffc53d', '#12a594,#30a46c', '#3e63dd,#8e4ec6', '#e5484d,#f76b15'];
function tarjetasViajes() {
  const box = $('#viaCards', root), hoy = hoyD();
  const vs = viajes().sort((a, b) => (a.ida || '9999').localeCompare(b.ida || '9999'));
  const pasado = v => (v.vuelta || v.ida) && day(v.vuelta || v.ida) < hoy || first(v, 'estado') === 'hecho';
  const tarjeta = v => {
    const its = items(v.id).filter(vivo), n = t => its.filter(i => first(i, 'tipo') === t).length, pend = its.filter(esPend).length;
    const hash = [...(v.id || '')].reduce((a, c) => a + c.charCodeAt(0), 0), g = GRAD[hash % GRAD.length];
    const datos = [n('vuelo') && `✈️ ${n('vuelo')}`, n('alojamiento') && `🏨 ${n('alojamiento')}`, n('cita') && `⭐ ${n('cita')}`, pend && `⏳ ${pend} pendientes`].filter(Boolean).join(' · ');
    return `<a class="vt" href="#viajes/${esc(v.id)}" data-vopen="${esc(v.id)}" style="--g:linear-gradient(135deg,${g})">
      <div class="vt-cover"><span class="vt-dest">${esc(v.destino || '')}</span>${cuenta(v) && !pasado(v) ? `<span class="vt-cuenta">${esc(cuenta(v))}</span>` : ''}</div>
      <div class="vt-b"><b>${esc(v.nombre || 'Viaje')}</b><small>${esc(fechas(v) || 'Sin fechas')}</small>${datos ? `<span>${esc(datos)}</span>` : ''}</div></a>`;
  };
  const prox = vs.filter(v => !pasado(v)), past = vs.filter(pasado).reverse();
  box.innerHTML = (prox.length ? `<h2 class="vt-h">Próximos</h2><div class="vt-grid">${prox.map(tarjeta).join('')}</div>` : '')
    + (past.length ? `<h2 class="vt-h">Hechos</h2><div class="vt-grid pasados">${past.map(tarjeta).join('')}</div>` : '')
    + `<button class="vi-add" data-vnuevo>+ Nuevo viaje</button>`;
}
function render() {
  if (!root) return;
  const v = cur && col.index.get(cur); if (cur && (!v || v.deleted)) cur = null;
  header();
  const tabla = cur && modo === 'tabla';
  const cards = !cur && lmodo === 'cards', esp = !cur && lmodo === 'esp';
  $('#viaLista', root).hidden = !!cur || esp; $('#viaEsp', root).hidden = !esp; $('#viaPlan', root).hidden = !cur;
  $('#viaLista', root).classList.toggle('via-solo-ficha', cards); // la ficha «Editar viaje» sigue funcionando sobre las tarjetas
  $('#viaCards', root).hidden = !cards; if (cards) tarjetasViajes();
  $('#viaPlan', root).classList.toggle('via-solo-ficha', !!cur && !tabla); // la ficha de edición sigue funcionando sobre el itinerario
  $('#viaIti', root).hidden = !cur || tabla;
  $('.fin.via', root).classList.toggle('via-iti', (!!cur && !tabla) || cards); // en la vista sencilla se desplaza toda la página (cabecera incluida)
  if (esp) { pintaEsp(); return; }
  (cur ? tI : tV)?.render();
  if (cur && !tabla) iti();
  if (ckAbierto) ckPanel();
}
function abrir(id) { if (cur !== id) { selDia = null; selItem = null; encuadre = ''; } cur = id; render(); if (location.hash !== '#viajes/' + id) history.replaceState(null, '', '#viajes/' + id); }
function lista() { cur = null; render(); if (location.hash !== '#viajes') history.replaceState(null, '', '#viajes'); }
function listaBasica(id) {
  for (const [nombre, t, e, np] of BASICA) col.put({ id: gid(), kind: 'item', viaje: id, nombre, tipo: [t], estado: [e], nordpass: np, created: Date.now(), valores: {} }, {});
  flash('Lista básica añadida: borra o cambia lo que no haga falta');
}

/* ---------- espectáculos: año (misma rejilla que el Calendario, solo espectáculos) y Tabla PABE ---------- */
let misOn = (() => { try { return localStorage.getItem('via-mis') !== '0'; } catch { return true; } })(); // «Mis fechas» debajo de los espectáculos: encendido por defecto
let tE, espV = (() => { try { return localStorage.getItem('via-espv') || 'anio'; } catch { return 'anio'; } })(), espY = null;
const nuevoEsp = nombre => { const r = { id: 'esp-' + gid(), kind: 'esp', nombre, ciudad: [], genero: [], created: Date.now(), valores: {} }; col.put(r, {}); return col.index.get(r.id); };
function pintaEsp() {
  if (espY == null) { const h = new Date(); espY = h.getMonth() === 11 ? h.getFullYear() + 1 : h.getFullYear(); } // en diciembre se abre ya el año que viene
  const a = espV === 'anio'; $('#espY', root).textContent = espY; $('.esp-nav', root).hidden = !a;
  root.querySelectorAll('[data-espv]').forEach(b => b.classList.toggle('on', b.dataset.espv === espV));
  $('#espAnio', root).hidden = !a; $('#espTabla', root).classList.toggle('via-solo-ficha', a);
  const y0 = root.querySelector('#espAnio .cal-year')?.scrollTop || 0;
  if (a) { $('#espAnio', root).innerHTML = yearGrid(espY, misOn ? misMarcas(espY) : new Map(), true, { mis: misOn }); $('#espAnio .cal-year', root).scrollTop = y0; }
  if (a && misOn) traeAnio(espY);
  tE.render();
}
function espClick(e) {
  const v = e.target.closest('[data-espv]'); if (v) { espV = v.dataset.espv; try { localStorage.setItem('via-espv', espV); } catch {} render(); return true; }
  const yb = e.target.closest('[data-espy]'); if (yb) { espY += +yb.dataset.espy; render(); return true; }
  if (e.target.closest('#espDay')) { if (e.target.closest('[data-dx]')) $('#espDay', root).remove(); return true; }
  if (e.target.closest('[data-missw]')) { misOn = !misOn; try { localStorage.setItem('via-mis', misOn ? '1' : '0'); } catch {} render(); return true; }
  if (filtroClick(e)) { render(); return true; }
  const d = e.target.closest('[data-yday]'); if (!d) return false;
  const t = fmtDia.format(+d.dataset.yday), h = espDiaHTML(+d.dataset.yday);
  const mis = misOn ? (misMarcas(new Date(+d.dataset.yday).getFullYear()).get(+d.dataset.yday) || []).map(x => `<div class="cal-dit y-${x.t}"><i></i><span><b>${esc(x.n)}</b><small>${marcaNombre(x.t)}</small></span></div>`).join('') : '';
  $('#espDay', root)?.remove();
  root.insertAdjacentHTML('beforeend', `<div class="cal-day" id="espDay"><div class="cal-dbg" data-dx></div><div class="cal-dbox" role="dialog" aria-label="${esc(t)}"><div class="cal-dhd"><b>${esc(t.charAt(0).toUpperCase() + t.slice(1))}</b><button class="ico" data-dx aria-label="Cerrar">×</button></div><div class="cal-dls">${mis}${mis && h ? '<h4 class="esp-h">Espectáculos</h4>' : ''}${h || '<p class="cal-dno">Ningún espectáculo este día.</p>'}</div></div></div>`);
  return true;
}
function buildEsp(el) {
  const g = (...t) => r => t.includes(first(r, 'genero')), tg = (id, nombre) => ({ id, nombre, tipo: 'tags', basica: true, single: true, sistema: ESYS[id][0], get: r => r[id] || [], set: (r, v) => { r[id] = v; } });
  const vig = r => !r.desde || day(r.hasta || r.desde) >= hoyD();
  return createTable(el, {
    key: 'via-esp', newLabel: 'Nuevo espectáculo', newRow: 'Añadir espectáculo', empty: 'Aún no hay espectáculos.',
    defaultSort: { id: 'desde', dir: 1 }, defaultHidden: ['nota', 'creado'], cardProps: ['desde', 'ciudad', 'genero', 'pmin', 'pmax', 'como'], defaultPins: [{ id: 'ciudad' }, { id: 'genero' }],
    views: [{ id: 'prox', nombre: 'Próximos', filter: vig }, { id: 'me', nombre: '♥ Me interesa', filter: r => !!r.interes }, { id: 'mus', nombre: 'Musicales y tributos', filter: r => vig(r) && g('musical', 'tributo')(r) }, { id: 'baile', nombre: 'Baile y flamenco', filter: r => vig(r) && g('ballet', 'flamenco')(r) }, { id: 'cla', nombre: 'Clásica y ópera', filter: r => vig(r) && g('clasica', 'opera')(r) }, { id: 'all', nombre: 'Todos' }],
    props: () => [
      field('nombre', 'Nombre', 'title'), field('desde', 'Desde', 'date'), field('hasta', 'Hasta', 'date'), tg('ciudad', 'Ciudad'), tg('genero', 'Tipo'),
      field('pmin', 'Precio desde', 'money'), field('pmax', 'Precio hasta', 'money'), field('interes', 'Me interesa', 'check'),
      field('como', 'Cómo pagar menos', 'text'), field('recinto', 'Lugar', 'text'), field('hora', 'Hora', 'text'), field('enlace', 'Entradas', 'url'), field('nota', 'Nota', 'text'),
      { id: 'creado', nombre: 'Fecha de creación', tipo: 'date', basica: true, readonly: true, get: r => r.created },
    ],
    custom: () => col.cfg?.propsEsp || [], saveCustom: arr => col.setCfg({ ...(col.cfg || {}), propsEsp: arr }),
    rows: espList, save: r => { if (r.dias?.length && (r.desde !== r.dias[0] || (r.hasta || r.desde) !== r.dias[r.dias.length - 1])) delete r.dias; save(r); }, // si se cambian las fechas a mano, mandan
    create: nuevoEsp, remove: r => col.remove(r.id),
    duplicate: r => { col.put({ ...JSON.parse(JSON.stringify(r)), id: 'esp-' + gid(), nombre: r.nombre + ' (copia)', created: Date.now() }, {}); },
    rowActions: [{ label: '♥ Me interesa', run: r => { r.interes = !r.interes; save(r); } }],
    addFiles, openFile,
  });
}

export async function mount(el) {
  root = el;
  el.innerHTML = `<div class="fin via"><header class="fin-head via-head"></header><div class="vt-wrap" id="viaCards" hidden></div><div class="tb-host" id="viaLista"></div><div class="esp" id="viaEsp" hidden><div class="esp-top"><div class="cal-seg"><button data-espv="anio">Año</button><button data-espv="tabla">Tabla</button></div><div class="esp-nav"><button class="cal-i" data-espy="-1" aria-label="Año anterior">‹</button><b id="espY"></b><button class="cal-i" data-espy="1" aria-label="Año siguiente">›</button></div></div><div class="esp-anio" id="espAnio"></div><div class="tb-host" id="espTabla"></div></div><div class="vi" id="viaIti" hidden><div id="viaTop"></div><div class="vm" id="viaMapa"><div class="vm-in"><div class="vm-map"></div><p class="vm-vacio" hidden>Añade un lugar a las cosas del plan y saldrán aquí.</p><button class="vm-fit" data-vfit aria-label="Ver todo">⤢</button><button class="vm-fs" data-vfull aria-label="Pantalla completa">⛶</button><div class="vm-card" hidden></div></div><div class="vm-days"></div></div><div id="viaLst"></div></div><div class="tb-host" id="viaPlan" hidden></div></div>`;
  await col.init(); await tags.init(); seedTags(); seedEsp(); cargaCatalogo();
  tE = buildEsp($('#espTabla', el)); tV = buildViajes($('#viaLista', el)); tI = buildItems($('#viaPlan', el));
  el.addEventListener('click', e => { if (cur) itiClick(e); });
  el.addEventListener('change', e => { if (cur) ckCambio(e); });
  el.addEventListener('submit', e => { if (cur) ckEnviar(e); });
  el.addEventListener('click', e => {
    if (cur) return;
    const lm = e.target.closest('[data-vlmodo]'); if (lm) { lmodo = lm.dataset.vlmodo; try { localStorage.setItem('via-lmodo', lmodo); } catch {} render(); return; }
    if (lmodo === 'esp' && espClick(e)) return;
    if (e.target.closest('[data-vnuevo]')) return newItem();
    const o = e.target.closest('[data-vopen]'); if (o && plainClick(e)) { e.preventDefault(); abrir(o.dataset.vopen); }
  });
  el.addEventListener('click', e => {
    if (e.target.closest('[data-voff]')) { guardarOffline(); return; }
    const b = e.target.closest('[data-vedit],[data-vbasica],.via-back'); if (!b) return;
    if (b.classList.contains('via-back')) { if (!plainClick(e)) return; e.preventDefault(); return lista(); }
    if ('vbasica' in b.dataset && cur) return listaBasica(cur);
    if ('vedit' in b.dataset && cur) { const id = cur; lista(); tV.open?.(id); }
  });
  on('change', d => { if (d.col === 'viajes') { render(); guardarOffline(); } });
  on('file', () => guardarOffline());
  addEventListener('online', () => guardarOffline());
  guardarOffline();
  on('remote', d => { if (d.col === 'viajes') render(); });
  on('cfg', d => { if (d.col === 'viajes') render(); });
  on('tags', () => render());
  addEventListener('pabe:cal', () => { if (!cur && lmodo === 'esp' && !$('#espDay', root) && root.offsetParent) pintaEsp(); });
  render();
}
export function enter() { render(); if (cur && location.hash.startsWith('#viajes') && location.hash !== '#viajes/' + cur) history.replaceState(null, '', '#viajes/' + cur); }
// #viajes · #viajes/<id del viaje> (se puede abrir en otra pestaña)
export function route(sub) { if (sub === 'espectaculos') { cur = null; lmodo = 'esp'; render(); return; } if (!sub || sub === 'nuevo') { if (sub === 'nuevo') return newItem(); return lista(); } if (col.index.get(sub)) abrir(sub); }
export function leave() {}
// «+»: dentro de un viaje, algo nuevo en su plan; en la lista, un viaje nuevo
export function newItem() {
  if (cur) { const r = { id: gid(), kind: 'item', viaje: cur, nombre: '', estado: ['porhacer'], created: Date.now(), valores: {} }; col.put(r, {}); render(); tI.open?.(r.id); return; }
  if (lmodo === 'esp') { const r = nuevoEsp(''); render(); tE.open?.(r.id); return; }
  const r = { id: gid(), kind: 'viaje', nombre: 'Viaje nuevo', estado: ['idea'], created: Date.now(), valores: {} }; col.put(r, {}); listaBasica(r.id); lista(); tV.open?.(r.id);
}

/* ---------- herramientas para el asistente ---------- */
const descV = v => ({ id: v.id, nombre: v.nombre || '', destino: v.destino || '', ida: v.ida || '', vuelta: v.vuelta || '', estado: tagName('estado', first(v, 'estado')), viajeros: (v.quien || []).map(id => tagName('quien', id)), presupuesto: +v.presupuesto || 0, coste_apuntado: coste(v.id), nota: v.nota || '' });
const descI = i => ({ id: i.id, nombre: i.nombre || '', tipo: tagName('tipo', first(i, 'tipo')), fecha: i.fecha || '', hora: i.hora || '', hasta: i.hasta || '', estado: tagName('iestado', first(i, 'estado')), lugar: i.lugar || '', importe: +i.importe || 0, va_en_nordpass: !!i.nordpass, ya_en_nordpass: !!i.ennp, enlace: i.enlace || '', nota: i.nota || '' });
const findV = q => { if (!q) return cur && col.index.get(cur); const w = nrm(q); return col.index.get(q) || viajes().find(v => nrm(v.nombre).includes(w) || nrm(v.destino).includes(w)); };
const TIPOS = SYS.tipo[2].map(x => x[1]), ESTADOS = SYS.iestado[2].map(x => x[1]);
export const agentDef = {
  nombre: 'Viajes',
  context: () => { const v = cur && col.index.get(cur); return v ? `Viaje abierto: ${v.nombre} (${fechas(v)}), ${items(v.id).length} elementos.` : `Lista de viajes: ${viajes().length}.`; },
  tools: [
    { name: 'listar_viajes', label: 'Mirando tus viajes', description: 'Lista los viajes con fechas, estado, viajeros y coste apuntado.',
      input_schema: { type: 'object', properties: {} }, run: () => ({ viajes: viajes().map(descV) }) },
    { name: 'ver_viaje', label: 'Abriendo el viaje', description: 'Devuelve un viaje y todo su plan (vuelos, alojamiento, coche, documentos, cosas que hacer, pendientes). Sin nombre: el viaje abierto.',
      input_schema: { type: 'object', properties: { viaje: { type: 'string', description: 'Nombre, destino o id' } } },
      run: ({ viaje }) => { const v = findV(viaje); if (!v) return { error: 'No encuentro ese viaje' }; return { viaje: descV(v), plan: items(v.id).map(descI).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)) }; } },
    { name: 'listar_espectaculos', label: 'Mirando los espectáculos', description: 'Lista los espectáculos guardados (musicales, tributos, flamenco, ballet, clásica…) con ciudad, fechas, precios y cómo pagar menos. Se puede limitar a unas fechas.',
      input_schema: { type: 'object', properties: { desde: { type: 'string', description: 'AAAA-MM-DD' }, hasta: { type: 'string', description: 'AAAA-MM-DD' }, texto: { type: 'string', description: 'Nombre, ciudad o tipo' } } },
      run: i => { const nm = (k, r) => tags.get(ESYS[k][0], first(r, k))?.nombre || ''; return { espectaculos: espList().filter(r => (!i.desde || (r.hasta || r.desde || '') >= i.desde) && (!i.hasta || (r.desde || '9') <= i.hasta)).map(r => ({ nombre: r.nombre, ciudad: nm('ciudad', r), tipo: nm('genero', r), fechas: cuando(r), hora: r.hora || '', lugar: r.recinto || '', precio: precio(r), como_pagar_menos: r.como || '', me_interesa: !!r.interes })).filter(x => !i.texto || nrm(x.nombre + ' ' + x.ciudad + ' ' + x.tipo).includes(nrm(i.texto))) }; } },
    { name: 'crear_viaje', label: 'Creando el viaje', description: 'Crea un viaje (y opcionalmente la lista básica de reservas y documentos).',
      input_schema: { type: 'object', properties: { nombre: { type: 'string' }, destino: { type: 'string' }, ida: { type: 'string', description: 'AAAA-MM-DD' }, vuelta: { type: 'string', description: 'AAAA-MM-DD' }, viajeros: { type: 'array', items: { type: 'string' } }, lista_basica: { type: 'boolean' }, nota: { type: 'string' } }, required: ['nombre'] },
      run: i => { const r = { id: gid(), kind: 'viaje', nombre: i.nombre, destino: i.destino || '', ida: i.ida || '', vuelta: i.vuelta || '', estado: ['planificando'], quien: (i.viajeros || []).map(n => tagId('quien', n)), nota: i.nota || '', created: Date.now(), valores: {} }; col.put(r, {}); if (i.lista_basica) listaBasica(r.id); return { ok: true, viaje: descV(r) }; } },
    { name: 'anadir_al_viaje', label: 'Añadiendo al plan', description: `Añade algo al plan de un viaje. Tipos: ${TIPOS.join(', ')}. Estados: ${ESTADOS.join(', ')}. NUNCA guardes aquí localizadores, números de pasaporte, ESTA, números de póliza ni contraseñas: marca va_en_nordpass y di que lo guarde en NordPass.`,
      input_schema: { type: 'object', properties: { viaje: { type: 'string' }, nombre: { type: 'string' }, tipo: { type: 'string' }, fecha: { type: 'string', description: 'AAAA-MM-DD' }, hora: { type: 'string', description: 'HH:MM' }, hasta: { type: 'string' }, estado: { type: 'string' }, lugar: { type: 'string' }, importe: { type: 'number' }, va_en_nordpass: { type: 'boolean' }, enlace: { type: 'string' }, nota: { type: 'string' } }, required: ['nombre'] },
      run: i => { const v = findV(i.viaje); if (!v) return { error: 'No encuentro ese viaje' }; const r = { id: gid(), kind: 'item', viaje: v.id, nombre: i.nombre, tipo: i.tipo ? [tagId('tipo', i.tipo)] : [], fecha: i.fecha || '', hora: i.hora || '', hasta: i.hasta || '', estado: [tagId('iestado', i.estado || 'Por hacer')], lugar: i.lugar || '', importe: i.importe ?? '', nordpass: !!i.va_en_nordpass, enlace: i.enlace || '', nota: i.nota || '', created: Date.now(), valores: {} }; col.put(r, {}); return { ok: true, elemento: descI(r) }; } },
    { name: 'cambiar_elemento_viaje', label: 'Actualizando el plan', description: 'Cambia el estado u otros datos de un elemento del plan (por id).',
      input_schema: { type: 'object', properties: { id: { type: 'string' }, estado: { type: 'string' }, fecha: { type: 'string' }, hora: { type: 'string' }, lugar: { type: 'string' }, importe: { type: 'number' }, ya_en_nordpass: { type: 'boolean' }, nota: { type: 'string' } }, required: ['id'] },
      run: i => { const m = col.index.get(i.id); if (!m || m.kind !== 'item') return { error: 'No existe' }; const r = { ...m }; if (i.estado) r.estado = [tagId('iestado', i.estado)]; for (const k of ['fecha', 'hora', 'lugar', 'importe', 'nota']) if (i[k] !== undefined) r[k] = i[k]; if (i.ya_en_nordpass !== undefined) { r.ennp = i.ya_en_nordpass; if (i.ya_en_nordpass) r.nordpass = true; } col.put(r); return { ok: true, elemento: descI(r) }; } },
  ]
};
