// Módulo Viajes: cada viaje con su plan (vuelos, alojamiento, coche, documentos, cosas que hacer y pendientes), con la Tabla PABE común.
// Nada delicado aquí: localizadores, números de pasaporte, ESTA, cuentas y contraseñas van a NordPass (casilla «Va en NordPass»).
import { collection, tags, files, on } from '../store.js';
import { createTable } from '../tabla.js';
import { plainClick } from '../ui.js';
import { verArchivo, esPdf, esImg } from '../visor.js';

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
// En Chrome/PWA de Android: Google Play abre la app instalada con «market://launch». En el ordenador: la web.
const enApp = () => /PABEApp/.test(navigator.userAgent) || !!window.PabeApp;
const npUrl = () => enApp() ? `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;launchFlags=0x10000000;package=${NP_PKG};S.browser_fallback_url=${encodeURIComponent('market://details?id=' + NP_PKG)};end` : esAndroid() ? 'market://launch?id=' + NP_PKG : NP_WEB;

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
    const prox = viajes().filter(x => x.ida && day(x.vuelta || x.ida) >= hoyD()).sort((a, b) => a.ida.localeCompare(b.ida))[0];
    h.innerHTML = `<div class="fin-title"><h1>Viajes</h1><p class="via-sub">Cada viaje con sus vuelos, alojamiento, coche, documentos y cosas que hacer. Lo delicado, a NordPass.</p></div>
      <div class="fin-kpis">${prox ? `<div class="fin-k"><span>Próximo · ${esc(prox.nombre)}</span><b>${esc(cuenta(prox))}</b></div>` : ''}<div class="fin-k"><span>Viajes</span><b>${viajes().length}</b></div></div>`;
    return;
  }
  const its = items(v.id), pend = its.filter(esPend).length, np = its.filter(i => i.nordpass), npFalta = np.filter(i => !i.ennp).length;
  const tab = (id, t, n) => `<button class="vi-tab" data-vmodo="${id}" aria-pressed="${modo === id}">${t}${n ? ` <em>${n}</em>` : ''}</button>`;
  const web = /^https:\/\//.test(v.web || '') ? `<a class="vi-chip" href="${esc(v.web)}" target="_blank" rel="noopener">🌐 Web compartida</a>` : '';
  h.innerHTML = `<div class="vi-hero"><a class="via-back" href="#viajes">← Viajes</a>
      <div class="vi-hero-top"><h1>${esc(v.nombre || 'Viaje')}</h1>${cuenta(v) ? `<span class="vi-cuenta">${esc(cuenta(v))}</span>` : ''}</div>
      <p class="vi-hero-sub">${[v.destino, fechas(v)].filter(Boolean).map(esc).join(' · ')}</p>
      <div class="vi-hero-acts">${web}<button class="vi-chip" data-vedit>✏️ Editar viaje</button>${its.length ? '' : '<button class="vi-chip" data-vbasica>+ Lista básica</button>'}</div></div>
    <nav class="vi-tabs">${tab('iti', 'Plan')}${tab('pend', 'Pendientes', pend)}${tab('np', 'NordPass', npFalta)}${tab('tabla', 'Tabla')}</nav>`;
}
/* ---------- vista sencilla del viaje: itinerario por días, pendientes y NordPass ---------- */
let modo = (() => { try { return localStorage.getItem('via-modo') || 'iti'; } catch { return 'iti'; } })();
const ICON = { vuelo: '✈️', alojamiento: '🏨', coche: '🚗', transporte: '🚌', cita: '⭐', documento: '📄', actividad: '🎯', comida: '🍽️', pendiente: '✅', otro: '•' };
const esPend = i => ['porhacer', 'reservar'].includes(first(i, 'estado'));
const vivo = i => first(i, 'estado') !== 'cancelado';
const fmtDia = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const mapa = l => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(l);
const ordenHora = (a, b) => ((a.fecha || '') + (a.hora || '99')).localeCompare((b.fecha || '') + (b.hora || '99'));
const fmtCorto = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric' });
const fmtMes = new Intl.DateTimeFormat('es-ES', { month: 'short' });
const corto = d => fmtCorto.format(day(d)).replace('.', '').replace(/^./, c => c.toUpperCase());
const HITO = ['vuelo', 'transporte', 'alojamiento', 'cita', 'coche'];
const hhmm = i => i.hora ? i.hora.slice(0, 5) : '';
const npLink = i => `<a class="vi-mini vi-npa" href="${esc(npUrl())}" ${/^(market|intent):/.test(npUrl()) ? '' : 'target="_blank" '}rel="noopener" data-copy="${esc(i.nombre || '')}">🔑 NordPass</a>`;
function npChip(i) {
  if (!i.nordpass) return '';
  return `<button class="vi-np ${i.ennp ? 'ok' : 'falta'}" data-vnp="${esc(i.id)}">${i.ennp ? '✓ Ya está en NordPass' : '○ Falta guardar · tocar al guardarlo'}</button>`;
}
function card(i, opts = {}) {
  const t = first(i, 'tipo') || 'otro', st = first(i, 'estado'), files = i.archivos || [];
  const pend = esPend(i), np = modo === 'np';
  const acts = [
    ...files.map((f, k) => `<button class="vi-mini vi-pdf" data-vfile="${k}">📄 ${esc(f.n.replace(/\.pdf$/i, ''))}</button>`),
    /^https?:\/\//.test(i.enlace || '') ? `<a class="vi-mini" href="${esc(i.enlace)}" target="_blank" rel="noopener">🔗 Enlace</a>` : '',
    i.nordpass ? npLink(i) : '',
    opts.check || pend ? `<button class="vi-mini vi-hecho" data-vdone>${st === 'hecho' ? '↺ Desmarcar' : '✓ Hecho'}</button>` : '',
  ].join('');
  return `<article class="vi-card t-${esc(t)}${st === 'hecho' ? ' hecho' : ''}" id="vi-${esc(i.id)}" data-vit="${esc(i.id)}">
    <div class="vi-rail"><b>${esc(hhmm(i))}</b><span class="vi-dot">${ICON[t] || '•'}</span></div>
    <div class="vi-body">
      <div class="vi-t">${esc(i.nombre || 'Sin nombre')}${pend ? ` <span class="vi-tag">${esc(tagName('iestado', st))}</span>` : ''}</div>
      ${i.lugar ? `<a class="vi-l" href="${esc(mapa(i.lugar))}" target="_blank" rel="noopener">📍 ${esc(i.lugar)}</a>` : ''}
      ${i.nota ? `<p class="vi-n">${esc(i.nota)}</p>` : ''}
      ${np ? `<div class="vi-acts">${npChip(i)}</div>` : ''}
      ${acts ? `<div class="vi-acts">${acts}</div>` : ''}
    </div></article>`;
}
function resumen(v, its, conFecha, dias) {
  const hoy = new Date().toLocaleDateString('sv-SE'), ahora = hoy + (new Date().toTimeString().slice(0, 5));
  const hitos = conFecha.filter(i => HITO.includes(first(i, 'tipo')));
  const prox = hitos.find(i => (i.fecha.slice(0, 10) + (hhmm(i) || '23:59')) >= ahora);
  const pend = its.filter(esPend).length, npF = its.filter(i => i.nordpass && !i.ennp).length;
  const n = t => its.filter(i => first(i, 'tipo') === t).length;
  const pdfs = its.reduce((a, i) => a + (i.archivos || []).length, 0);
  let h = `<section class="vi-res">`;
  if (prox) h += `<button class="vi-next" data-vgo="vi-${esc(prox.id)}"><span>Lo próximo</span><b>${ICON[first(prox, 'tipo')] || '•'} ${esc(prox.nombre)}</b><i>${esc(corto(prox.fecha))}${hhmm(prox) ? ' · ' + esc(hhmm(prox)) : ''}</i></button>`;
  h += `<div class="vi-stats">
    <div><b>${dias.length}</b><span>días</span></div>
    <div><b>${n('vuelo') + n('transporte')}</b><span>trayectos</span></div>
    <div><b>${n('alojamiento')}</b><span>alojamientos</span></div>
    <div><b>${pdfs}</b><span>billetes y PDF</span></div>
    <button data-vmodo="pend" class="${pend ? 'warn' : ''}"><b>${pend}</b><span>pendientes</span></button>
    <button data-vmodo="np" class="${npF ? 'warn' : ''}"><b>${npF}</b><span>a NordPass</span></button></div>`;
  if (hitos.length) h += `<h3>Hitos del viaje</h3><ol class="vi-hitos">${hitos.map(i => `<li><button data-vgo="vi-${esc(i.id)}" class="t-${esc(first(i, 'tipo'))}${i === prox ? ' prox' : ''}${(i.fecha.slice(0, 10) + (hhmm(i) || '23:59')) < ahora ? ' pasado' : ''}"><span class="vi-hd">${esc(corto(i.fecha))}<small>${esc(hhmm(i))}</small></span><span class="vi-hi">${ICON[first(i, 'tipo')] || '•'}</span><span class="vi-hn">${esc(i.nombre)}</span>${esPend(i) ? '<span class="vi-tag">falta</span>' : ''}${(i.archivos || []).length ? '<span class="vi-hp">📄</span>' : ''}</button></li>`).join('')}</ol>`;
  h += `<div class="vi-days">${dias.map(d => `<button data-vgo="dia-${d}" class="${d === hoy ? 'hoy' : ''}"><small>${esc(fmtCorto.format(day(d)).split(' ')[0].replace('.', ''))}</small><b>${day(d).getDate()}</b></button>`).join('')}</div>`;
  return h + `</section>`;
}
function iti() {
  const box = $('#viaIti', root), v = col.index.get(cur); if (!v) return;
  const its = items(cur).filter(vivo);
  let h = '';
  if (modo === 'iti') {
    const conFecha = its.filter(i => i.fecha && first(i, 'estado') !== 'idea').sort(ordenHora);
    const set = new Set(conFecha.map(i => i.fecha.slice(0, 10)));
    if (v.ida && v.vuelta) for (let d = day(v.ida), fin = day(v.vuelta), n = 0; d <= fin && n < 120; d.setDate(d.getDate() + 1), n++) set.add(d.toLocaleDateString('sv-SE')); // por día de calendario (sin saltos por cambio de hora)
    const dias = [...set].sort();
    const hoy = new Date().toLocaleDateString('sv-SE');
    if (its.length) h += resumen(v, its, conFecha, dias);
    h += dias.map((d, k) => {
      const del = conFecha.filter(i => i.fecha.slice(0, 10) === d), dd = day(d);
      return `<section class="vi-dia${d === hoy ? ' hoy' : ''}${d < hoy ? ' pasado' : ''}" id="dia-${d}"><h2><span class="vi-cal"><small>${esc(fmtMes.format(dd).replace('.', ''))}</small><b>${dd.getDate()}</b></span><span>${esc(fmtDia.format(dd).split(',')[0].replace(/^./, c => c.toUpperCase()))}<small>Día ${k + 1}${d === hoy ? ' · hoy' : ''}</small></span></h2>${del.length ? del.map(i => card(i)).join('') : '<p class="vi-libre">Sin planes todavía</p>'}</section>`;
    }).join('');
    const sin = its.filter(i => !i.fecha && first(i, 'estado') !== 'idea');
    if (sin.length) h += `<section class="vi-dia" id="dia-docs"><h2><span class="vi-cal doc"><b>📎</b></span><span>Documentos y otros<small>Sin fecha</small></span></h2>${sin.map(i => card(i)).join('')}</section>`;
    const ideas = its.filter(i => first(i, 'estado') === 'idea');
    if (ideas.length) h += `<section class="vi-dia"><h2><span class="vi-cal doc"><b>💡</b></span><span>Ideas</span></h2>${ideas.map(i => card(i)).join('')}</section>`;
    if (!its.length) h += `<p class="vi-vacio">Este viaje está vacío. Pulsa «+ Añadir» o «+ Lista básica».</p>`;
  } else if (modo === 'pend') {
    const p = its.filter(esPend).sort(ordenHora);
    h += p.length ? `<section class="vi-dia"><h2 class="vi-h2s">Por hacer o reservar (${p.length})</h2>${p.map(i => card(i, { check: true })).join('')}</section>` : `<p class="vi-vacio">Nada pendiente. 🎉</p>`;
    const hechos = its.filter(i => first(i, 'estado') === 'hecho');
    if (hechos.length) h += `<section class="vi-dia"><h2 class="vi-h2s">Hecho (${hechos.length})</h2>${hechos.map(i => card(i, { check: true })).join('')}</section>`;
  } else if (modo === 'np') {
    const np = its.filter(i => i.nordpass), falta = np.filter(i => !i.ennp), ok = np.filter(i => i.ennp);
    h += `<p class="vi-ayuda">Aquí solo lo delicado (pasaportes, ESTA, datos de USCIS, título de familia numerosa, seguro). Los billetes y reservas no hace falta: ya están en el Plan con su PDF. Cuando guardes algo en NordPass, toca «Falta guardar» y se pone en verde.</p>`;
    if (falta.length) h += `<section class="vi-dia"><h2 class="vi-h2s">Falta guardar (${falta.length})</h2>${falta.map(i => card(i)).join('')}</section>`;
    if (ok.length) h += `<section class="vi-dia"><h2 class="vi-h2s">Ya en NordPass (${ok.length})</h2>${ok.map(i => card(i)).join('')}</section>`;
    if (!np.length) h += `<p class="vi-vacio">Nada de este viaje va a NordPass.</p>`;
  }
  box.innerHTML = h + `<button class="vi-add" data-vadd>+ Añadir al viaje</button>`;
}
function itiClick(e) {
  const t = e.target;
  const m = t.closest('[data-vmodo]'); if (m) { modo = m.dataset.vmodo; try { localStorage.setItem('via-modo', modo); } catch {} render(); $('.fin.via', root)?.scrollTo?.(0, 0); return; }
  if (t.closest('[data-vadd]')) return newItem();
  const go = t.closest('[data-vgo]'); if (go) { const el = document.getElementById(go.dataset.vgo); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('vi-flash'); setTimeout(() => el.classList.remove('vi-flash'), 1400); } return; }
  const c = t.closest('[data-vit]'); if (!c) return;
  const r = col.index.get(c.dataset.vit); if (!r) return;
  const cp = t.closest('a[data-copy]'); if (cp) { navigator.clipboard?.writeText(cp.dataset.copy).catch(() => {}); flash('Copiado «' + cp.dataset.copy + '»: pégalo en la búsqueda de NordPass'); return; }
  if (t.closest('a')) return; // mapa, enlace: se abren solos
  const f = t.closest('[data-vfile]'); if (f) return openFile(r, (r.archivos || [])[+f.dataset.vfile]);
  if (t.closest('[data-vnp]')) { r.ennp = !r.ennp; save(r); flash(r.ennp ? 'Marcado como guardado en NordPass' : 'Marcado como pendiente de guardar'); return; }
  if (t.closest('[data-vdone]')) { r.estado = [first(r, 'estado') === 'hecho' ? 'porhacer' : 'hecho']; save(r); return; }
  tI.open?.(r.id); // tocar la tarjeta: editar
}

function render() {
  if (!root) return;
  const v = cur && col.index.get(cur); if (cur && (!v || v.deleted)) cur = null;
  header();
  const tabla = cur && modo === 'tabla';
  $('#viaLista', root).hidden = !!cur; $('#viaPlan', root).hidden = !cur;
  $('#viaPlan', root).classList.toggle('via-solo-ficha', !!cur && !tabla); // la ficha de edición sigue funcionando sobre el itinerario
  $('#viaIti', root).hidden = !cur || tabla;
  $('.fin.via', root).classList.toggle('via-iti', !!cur && !tabla); // en la vista sencilla se desplaza toda la página (cabecera incluida)
  (cur ? tI : tV)?.render();
  if (cur && !tabla) iti();
}
function abrir(id) { cur = id; render(); if (location.hash !== '#viajes/' + id) history.replaceState(null, '', '#viajes/' + id); }
function lista() { cur = null; render(); if (location.hash !== '#viajes') history.replaceState(null, '', '#viajes'); }
function listaBasica(id) {
  for (const [nombre, t, e, np] of BASICA) col.put({ id: gid(), kind: 'item', viaje: id, nombre, tipo: [t], estado: [e], nordpass: np, created: Date.now(), valores: {} }, {});
  flash('Lista básica añadida: borra o cambia lo que no haga falta');
}

export async function mount(el) {
  root = el;
  el.innerHTML = `<div class="fin via"><header class="fin-head via-head"></header><div class="tb-host" id="viaLista"></div><div class="vi" id="viaIti" hidden></div><div class="tb-host" id="viaPlan" hidden></div></div>`;
  await col.init(); await tags.init(); seedTags();
  tV = buildViajes($('#viaLista', el)); tI = buildItems($('#viaPlan', el));
  el.addEventListener('click', e => { if (cur) itiClick(e); });
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-vedit],[data-vbasica],.via-back'); if (!b) return;
    if (b.classList.contains('via-back')) { if (!plainClick(e)) return; e.preventDefault(); return lista(); }
    if ('vbasica' in b.dataset && cur) return listaBasica(cur);
    if ('vedit' in b.dataset && cur) { const id = cur; lista(); tV.open?.(id); }
  });
  on('change', d => { if (d.col === 'viajes') render(); });
  on('remote', d => { if (d.col === 'viajes') render(); });
  on('cfg', d => { if (d.col === 'viajes') render(); });
  on('tags', () => render());
  render();
}
export function enter() { render(); if (cur && location.hash.startsWith('#viajes') && location.hash !== '#viajes/' + cur) history.replaceState(null, '', '#viajes/' + cur); }
// #viajes · #viajes/<id del viaje> (se puede abrir en otra pestaña)
export function route(sub) { if (!sub || sub === 'nuevo') { if (sub === 'nuevo') return newItem(); return lista(); } if (col.index.get(sub)) abrir(sub); }
export function leave() {}
// «+»: dentro de un viaje, algo nuevo en su plan; en la lista, un viaje nuevo
export function newItem() {
  if (cur) { const r = { id: gid(), kind: 'item', viaje: cur, nombre: '', estado: ['porhacer'], created: Date.now(), valores: {} }; col.put(r, {}); render(); tI.open?.(r.id); return; }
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
