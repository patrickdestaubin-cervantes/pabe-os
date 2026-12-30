// Empresa · Buzón: todos los mensajes de Berna y de Patrick en un panel a la derecha, y la marca roja en cada movimiento que tiene uno.
// Solo lee lo que ya hay en caja_peticiones, facturas_marcas y remesas_marcas. Lo «visto» es de cada persona y va con sus preferencias.
import { esc, ACCIONES, fechaHora } from './cajaweb.js';
import { euros2 as euros, fechaLarga } from './emp-formato.js';
import { uiPrefs } from '../store.js';

const DESDE = '2026-12-30'; // lo contestado antes de que existiera el buzón no se marca en rojo
const HECHO = { la_tengo: 'La tengo', confirmar: 'Remesa confirmada', si: 'Sí', no: 'No', comentario: 'Comentario' };
const deClaude = t => /^\s*\[[^\]]*claude/i.test(t || ''); // las escribe Claude a petición de Patrick y la nube las firma con su nombre
const esAviso = p => !/^abre_/.test(p.accion); // «Abrió Holded» y «Abrió Santander» no son mensajes
const pend = m => m.estado === 'pendiente';

let vistos = null, V = { abierto: false, filtro: '', linea: null, fuera: null };
const leeVistos = () => vistos ||= new Set(uiPrefs.get('caja-vistos')?.ids || []);
export const olvida = () => { vistos = null; };
// En rojo: lo que ha escrito la otra persona y aún no se ha visto, y lo propio que sigue sin contestar (confirmar una remesa no espera respuesta)
const rojo = (m, yo) => !deClaude(m.texto) && !leeVistos().has(m.id) && (m.autor === yo ? pend(m) && m.accion !== 'confirmar' : pend(m) || m.created_at >= DESDE);
export const enRojo = (ms, yo) => ms.some(m => rojo(m, yo));

export function mensajes(E, yo) {
  const L = [
    ...(E?.pet || []).filter(esAviso).map(p => ({ p, donde: p.concepto || p.ref, det: [p.caja === 'constructora' ? 'Constructora' : 'Estudio', p.importe != null && euros(+p.importe), p.fecha && fechaLarga(p.fecha)], hace: ACCIONES[p.accion] })),
    ...(E?.fm || []).map(p => ({ p, f: 1, donde: p.proveedor, det: ['Factura pendiente', p.n && 'nº ' + p.n], hace: HECHO[p.accion] })),
    // los Sí y No propios de una remesa son decisiones, no mensajes; los de la otra persona sí interesan
    ...(E?.rm || []).filter(p => p.autor !== yo || !/^(si|no)$/.test(p.accion)).map(p => ({ p, r: 1, donde: 'Remesa del ' + fechaLarga(p.remesa_id), det: [p.pago_id && 'pago ' + p.pago_id], hace: HECHO[p.accion] })),
  ];
  return L.map(x => ({ ...x, id: x.p.id, claude: deClaude(x.p.texto), rojo: rojo(x.p, yo) })).sort((a, b) => String(b.p.created_at).localeCompare(String(a.p.created_at)));
}

const ICO = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 3h12v8H7.5L4.5 14v-3H2z" stroke-linejoin="round"/></svg>';
// La marca de un movimiento: roja si hay algo por ver; gris si solo tiene mensajes ya atendidos
export function chip(ps, yo) {
  const ms = ps.filter(p => esAviso(p) && !deClaude(p.texto)); if (!ms.length) return '';
  const r = ms.filter(m => rojo(m, yo)), t = r.length ? `${r.length} ${r.length === 1 ? 'mensaje por ver' : 'mensajes por ver'}` : `${ms.length} ${ms.length === 1 ? 'mensaje' : 'mensajes'}`;
  return ` <button type="button" class="bz-chip${r.length ? ' bz-rojo' : ''}" data-bz="${esc(ms.map(m => m.id).join(' '))}" title="${t}" aria-label="${t}: abrir en el buzón">${ICO}${r.length || ms.length}</button>`;
}

const FILTROS = [['ver', 'Por ver', m => m.rojo], ['dos', 'Berna y Patrick', m => !m.claude], ['berna', 'Berna', m => m.p.autor === 'Berna' && !m.claude], ['patrick', 'Patrick', m => m.p.autor === 'Patrick' && !m.claude], ['claude', 'Claude', m => m.claude]];
function item(m) {
  const { p } = m, est = p.estado && p.estado !== 'pendiente' ? p.estado[0].toUpperCase() + p.estado.slice(1) : 'Pendiente';
  return `<li class="bz-it${m.rojo ? ' bz-nuevo' : ''}"><div class="bz-cab"><b>${esc(m.claude ? 'Claude, por encargo de ' + p.autor : p.autor)}</b><span>${esc(fechaHora(p.created_at))}</span><span class="fchip fchip-${pend(p) ? 'falta' : p.estado === 'rechazada' ? 'gris' : 'ok'}">${esc(est)}</span></div>
  <div class="bz-que">${p.accion === 'comentario' ? '' : `<b>${esc(m.hace || p.accion)}</b>`}${p.texto ? `<span>${esc(m.claude ? p.texto.replace(/^\s*\[[^\]]*\]\s*/, '') : p.texto)}</span>` : ''}</div>
  <div class="bz-donde">${esc(m.donde)}<small>${esc(m.det.filter(Boolean).join(' · '))}</small></div>
  ${p.respuesta ? `<div class="ped-resp">${esc(p.respuesta)}</div>` : ''}
  <div class="acts"><button type="button" class="pb" data-b="ir" data-id="${p.id}">${m.f ? 'Ver factura' : m.r ? 'Ver remesa' : 'Ver movimiento'}</button>${m.rojo ? `<button type="button" class="pb" data-b="visto" data-id="${p.id}">Marcar como visto</button>` : ''}</div>${V.fuera === p.id ? '<small role="status">Este movimiento ya no está en la caja de los próximos 3 meses.</small>' : ''}</li>`;
}

let caja = null, pintado = '';
export function pinta(host, { E, yo, ver, go, oculto }) {
  const el = caja?.parentElement === host ? caja : (caja = host.appendChild(Object.assign(document.createElement('aside'), { className: 'cw bz' })), pintado = '', caja);
  el.ver = ver; el.go = go; el.hidden = !!oculto; host.classList.toggle('bz-on', V.abierto && !oculto); if (oculto) return;
  if (!el.lista) { el.lista = true; el.setAttribute('aria-label', 'Buzón de mensajes'); el.addEventListener('click', clic); el.addEventListener('keydown', e => { if (e.key === 'Escape' && V.abierto) { cierra(); el.querySelector('.bz-tab')?.focus(); } }); }
  const L = el.L = mensajes(E, yo), n = L.filter(m => m.rojo).length, f = FILTROS.find(x => x[0] === (V.filtro || (n ? 'ver' : 'dos'))), S = V.linea ? L.filter(m => V.linea.includes(m.id)) : L.filter(f[2]);
  const h = !V.abierto ? `<button type="button" class="bz-tab${n ? ' bz-hay' : ''}" data-b="abre" aria-expanded="false" aria-label="Mensajes${n ? `: ${n} por ver` : ''}">${ICO}<span>Mensajes</span>${n ? `<b>${n}</b>` : ''}</button>`
    : `<div class="bz-panel"><header><h2>Mensajes</h2>${!V.linea && n > 1 ? '<button type="button" class="pb" data-b="todos">Marcar todo como visto</button>' : ''}<button type="button" class="pb bz-x" data-b="cierra" aria-label="Cerrar el buzón">✕</button></header>
    ${V.linea ? `<div class="bz-linea"><span>Solo los de este movimiento</span><button type="button" class="pb" data-b="f" data-f="">Ver todos</button></div>` : `<div class="bz-f" role="group" aria-label="Qué mensajes">${FILTROS.map(([k, t, q]) => `<button type="button" class="pb" data-b="f" data-f="${k}" aria-pressed="${k === f[0]}">${t} (${L.filter(q).length})</button>`).join('')}</div>`}
    <ul class="bz-lista">${S.map(item).join('') || `<li class="empty">${f[0] === 'ver' ? 'No hay mensajes por ver.' : 'No hay mensajes.'}</li>`}</ul></div>`;
  if (h === pintado) return;
  const y = el.querySelector('.bz-lista')?.scrollTop || 0, act = el.contains(document.activeElement) ? JSON.stringify({ ...document.activeElement.dataset }) : '';
  el.innerHTML = h; pintado = h;
  const l = el.querySelector('.bz-lista'); if (l) l.scrollTop = V.arriba ? 0 : y; V.arriba = false;
  if (act) ([...el.querySelectorAll('button')].find(b => JSON.stringify({ ...b.dataset }) === act) || el.querySelector('[data-b="cierra"]'))?.focus({ preventScroll: true });
}
const cierra = () => { V = { ...V, abierto: false, linea: null }; caja.go(); };
export function sinLinea(id) { V = { ...V, abierto: true, fuera: id }; caja.go(); }
export function abre(ids) { V = { ...V, abierto: true, linea: ids?.length ? ids : null, arriba: true }; caja?.go(); }
const guarda = (ids, L) => { const hay = new Set(L.map(m => m.id)); vistos = new Set([...leeVistos(), ...ids].filter(i => hay.has(i))); uiPrefs.set('caja-vistos', { ids: [...vistos] }); };
function clic(e) {
  const b = e.target.closest('[data-b]'); if (!b) return; const { b: a, id, f } = b.dataset, L = caja.L;
  V.fuera = null;
  if (a === 'abre') return abre();
  if (a === 'cierra') return cierra();
  if (a === 'f') V = { ...V, filtro: f, linea: null, arriba: true };
  else if (a === 'visto') guarda([id], L);
  else if (a === 'todos') guarda(L.filter(m => m.rojo).map(m => m.id), L);
  else if (a === 'ir') { const m = L.find(x => x.id === id); if (innerWidth < 1100) V = { ...V, abierto: false }; return caja.ver(m); }
  caja.go();
}
