// Espectáculos: viven en la colección «viajes» (kind 'esp'). Los usan el módulo Viajes (tabla y año) y la vista Año del Calendario (interruptor).
import { collection, tags } from './store.js';
import CATALOGO from './esp-catalogo.js';
export const col = collection('viajes');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ESYS = {
  ciudad: ['esp-ciudad', 'Ciudad (Espectáculos)', [['donosti', 'Donosti', '#0090FF'], ['bilbao', 'Bilbao', '#E5484D'], ['madrid', 'Madrid', '#8E4EC6'], ['barcelona', 'Barcelona', '#E2A400']]],
  genero: ['esp-genero', 'Tipo (Espectáculos)', [['musical', 'Musical', '#D6409F'], ['tributo', 'Tributo', '#F76B15'], ['flamenco', 'Flamenco', '#CA244D'], ['ballet', 'Ballet y danza', '#8E4EC6'], ['clasica', 'Clásica', '#3E63DD'], ['opera', 'Ópera', '#5B5BD6'], ['concierto', 'Concierto', '#12A594'], ['humor', 'Teatro y humor', '#A18072']]],
};
export function seedEsp() {
  let ch = false;
  for (const [id, nombre, list] of Object.values(ESYS)) { const s = tags.system(id, nombre); for (const [tid, n, c] of list) if (!s.etiquetas.some(t => t.id === tid)) { s.etiquetas.push({ id: tid, nombre: n, color: c }); ch = true; } }
  if (ch) tags.save();
}
// La cartelera viene con la app (updated = 1, no se sube a la nube); al editar o borrar una fila, esa sí se guarda y gana en todos los aparatos
export function cargaCatalogo() {
  const ids = new Set(CATALOGO.map(r => r.id));
  for (const r of CATALOGO) { const l = col.index.get(r.id); if (!l || l.updated === 1) col.index.set(r.id, { kind: 'esp', valores: {}, created: 1798329600000, ...JSON.parse(JSON.stringify(r)), updated: 1 }); }
  for (const m of [...col.index.values()]) if (m.kind === 'esp' && m.updated === 1 && !ids.has(m.id)) col.index.delete(m.id);
}
const pd = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const D = s => pd(s).getTime();
const mas1 = t => { const d = new Date(t); d.setDate(d.getDate() + 1); return d.getTime(); };
export const espList = () => col.list().filter(r => r.kind === 'esp');
const hasta = r => r.hasta || r.desde;
export const larga = r => !!r.desde && !(r.dias || []).length && Math.round((D(hasta(r)) - D(r.desde)) / 864e5) > 16; // semanas en cartel: no se marca día a día
const dias = r => { if (!r.desde) return []; if ((r.dias || []).length) return r.dias.map(D); const o = []; for (let t = D(r.desde), f = D(hasta(r)); t <= f; t = mas1(t)) o.push(t); return o; };
const n = x => (+x).toLocaleString('es-ES', { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 });
const hay = x => x !== '' && x != null;
export const precio = r => !hay(r.pmin) ? (hay(r.pmax) ? 'Hasta ' + n(r.pmax) + ' €' : 'Sin precio') : !hay(r.pmax) ? 'Desde ' + n(r.pmin) + ' €' : +r.pmin === +r.pmax ? n(r.pmin) + ' €' : n(r.pmin) + '–' + n(r.pmax) + ' €';
const nom = (k, r) => tags.get(ESYS[k][0], (r[k] || [])[0])?.nombre || '';

/* filtro (el mismo en Calendario y en Viajes, de cada aparato) */
let f = { c: [], g: [], me: false };
try { f = { ...f, ...JSON.parse(localStorage.getItem('pabe:esp:f') || '{}') }; } catch (e) {}
const pasa = r => (!f.c.length || f.c.includes((r.ciudad || [])[0])) && (!f.g.length || f.g.includes((r.genero || [])[0])) && (!f.me || r.interes);
export const espFiltrados = () => espList().filter(pasa);
export function filtroHTML() {
  const b = (k, id, t, on) => `<button class="esp-f" data-espf="${k}:${esc(id)}" aria-pressed="${on}">${esc(t)}</button>`;
  const l = k => tags.list(ESYS[k][0]);
  return `<div class="esp-fs"><div>${l('ciudad').map(t => b('c', t.id, t.nombre, f.c.includes(t.id))).join('')}${b('me', '1', '♥ Me interesa', f.me)}</div><div>${l('genero').map(t => b('g', t.id, t.nombre, f.g.includes(t.id))).join('')}</div></div>`;
}
export function filtroClick(e) {
  const b = e.target.closest('[data-espf]'); if (!b) return false;
  const [k, id] = b.dataset.espf.split(':');
  if (k === 'me') f.me = !f.me; else f[k] = f[k].includes(id) ? f[k].filter(x => x !== id) : [...f[k], id];
  try { localStorage.setItem('pabe:esp:f', JSON.stringify(f)); } catch (_) {}
  return true;
}
// día → espectáculos con fecha concreta (las temporadas largas van aparte)
export function espMarks(y) {
  const M = new Map(); for (const r of espFiltrados()) if (!larga(r)) for (const t of dias(r)) if (new Date(t).getFullYear() === y) { if (!M.has(t)) M.set(t, []); M.get(t).push(r); }
  return M;
}
export const espDia = d => espFiltrados().filter(r => dias(r).includes(d)).sort((a, b) => larga(a) - larga(b) || (a.hora || '').localeCompare(b.hora || ''));
const fS = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
export function cuando(r) {
  if (!r.desde) return 'Sin fecha'; const a = fS.format(D(r.desde)), b = fS.format(D(hasta(r)));
  if ((r.dias || []).length > 1) return r.dias.map(x => fS.format(D(x))).join(', ');
  return a === b ? a : a + ' – ' + b;
}
const url = r => /^https?:\/\//.test(r.enlace || '') ? r.enlace : '';
const fila = r => { const u = url(r), t = u ? 'a' : 'div'; return `<${t} class="cal-dit y-esp"${u ? ` href="${esc(u)}" target="_blank" rel="noopener"` : ''}><i></i><span><b>${r.interes ? '♥ ' : ''}${esc(r.nombre)} · ${esc(precio(r))}</b><small>${esc([nom('ciudad', r), r.recinto, larga(r) ? 'en cartel ' + cuando(r) + ', mira qué días hay función' : r.hora].filter(Boolean).join(' · '))}</small>${r.como ? `<small>${esc(r.como)}</small>` : ''}</span></${t}>`; };
export const espDiaHTML = d => espDia(d).map(fila).join('');
const fW = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
// M: tus fechas (festivos, vacaciones, cumpleaños, viajes…): se dice con qué coincide cada espectáculo
export function espLista(y, today, M = new Map()) {
  const junto = r => larga(r) ? '' : [...new Set(dias(r).flatMap(d => (M.get(d) || []).map(x => x.n)))].join(', ');
  const l = espFiltrados().filter(r => r.desde && D(hasta(r)) >= new Date(y, 0, 1).getTime() && D(r.desde) < new Date(y + 1, 0, 1).getTime()).sort((a, b) => a.desde.localeCompare(b.desde));
  const it = r => `<button class="cal-yi y-esp${D(hasta(r)) < today ? ' past' : ''}" data-yday="${Math.max(D(r.desde), new Date(y, 0, 1).getTime())}"><i></i><span>${hasta(r) !== r.desde ? fS.format(D(r.desde)) + ' – ' + fS.format(D(hasta(r))) : fW.format(D(r.desde)).replace(',', '')}</span><b>${r.interes ? '♥ ' : ''}${esc(r.nombre)}<small>${esc([nom('ciudad', r), precio(r)].filter(Boolean).join(' · '))}</small>${junto(r) ? `<small class="esp-j">Coincide con: ${esc(junto(r))}</small>` : ''}</b></button>`;
  const cortas = l.filter(r => !larga(r)), largas = l.filter(larga);
  return `<h3>Espectáculos</h3>${cortas.map(it).join('') || '<p class="cal-dno">Nada con este filtro.</p>'}${largas.length ? `<h3>En cartel varias semanas</h3>${largas.map(it).join('')}` : ''}`;
}
