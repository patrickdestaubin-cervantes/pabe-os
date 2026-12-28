// Módulo «Orden del día»: lo que de verdad importa a Patrick cada día (hábitos y compromisos que no quiere olvidar).
// · Hoy: lista para marcar, escrita con su letra; mantener pulsado y deslizar = cambiar la prioridad.
// · Compromisos: Tabla PABE para editarlos y añadir propiedades.
// · One Thing: su 4-1-1, el GPS y la Someday Letter (filosofía The ONE Thing), editables tecleando o a mano y mostrados con su letra.
// El aviso: número de pendientes en el icono del carril y, si PABE está abierto, un aviso a la hora de cada compromiso.
import { space } from '../space.js';
import { plainClick } from '../ui.js';
import { collection, tags, on, sync } from '../store.js';
import { supa } from '../supa.js';
import { createTable, pickColor } from '../tabla.js';
import { plantilla, TPL_V } from '../ot-plantilla.js';
import { hojaPreview } from './notas.js';
import { cumplesDe, proximoCumple, hayCalendario } from './calendario.js';
import { agente } from '../agente.js';
import { loadHand, paintHands, onHand, hasHand } from '../mano.js';
import { loadHandFont } from '../handfont.js';

const col = collection('dia');
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nrm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const clone = o => JSON.parse(JSON.stringify(o));
// fecha local (no UTC): a las 00:30 en España ya es el día nuevo
const dkey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addDays = (k, n) => { const [y, m, d] = k.split('-').map(Number); return dkey(new Date(y, m - 1, d + n)); };
const dow = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
const fmtDia = k => { const [y, m, d] = k.split('-').map(Number); const s = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(y, m - 1, d)); return s[0].toUpperCase() + s.slice(1); };
const fmtFecha = k => { if (!k) return ''; const [y, m, d] = k.split('-').map(Number); return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d)); };

/* ---------- sistemas de etiquetas ---------- */
const SYS_AMB = 'dia-ambito', SYS_FREC = 'dia-frec';
const AMBITOS = [['familia', 'Familia', '#D6409F'], ['descanso', 'Descanso', '#3E63DD'], ['salud', 'Salud', '#46A758'], ['trabajo', 'Trabajo', '#F76B15'], ['yo', 'Yo', '#8E4EC6']];
const FRECS = [['diario', 'Todos los días', '#0090FF'], ['laborables', 'Lunes a viernes', '#12A594'], ['finde', 'Fines de semana', '#E2A400'], ['solohoy', 'Solo hoy', '#E5484D'], ['semanal', 'Semanales', '#8E4EC6']];
function seedTags() {
  let ch = false;
  for (const [sys, nombre, list] of [[SYS_AMB, 'Ámbito (Orden del día)', AMBITOS], [SYS_FREC, 'Frecuencia (Orden del día)', FRECS]]) {
    const s = tags.system(sys, nombre);
    for (const [id, n, c] of list) if (!s.etiquetas.some(t => t.id === id || nrm(t.nombre) === nrm(n))) { s.etiquetas.push({ id, nombre: n, color: c }); ch = true; }
  }
  if (ch) tags.save();
}
const tagN = (sys, id) => tags.get(sys, id)?.nombre || '';
function ensureTag(sys, name, pal) {
  if (!name) return null; let t = tags.list(sys).find(x => nrm(x.nombre) === nrm(name));
  if (!t) { const used = tags.usedColors(sys); t = tags.add(sys, name.trim(), pal.find(c => !used.has(c.toLowerCase())) || '#8B8B94'); }
  return t.id;
}
const ensureAmb = n => ensureTag(SYS_AMB, n, ['#0D74CE', '#CA244D', '#2B9A66', '#978365', '#5B5BD6']);
const ensureFrec = n => ensureTag(SYS_FREC, n, ['#8E4EC6', '#2B9A66', '#D6409F', '#978365', '#5B5BD6']);

/* ---------- frecuencia: qué días toca ----------
   Las de serie (todos los días, lunes a viernes, fines de semana, solo hoy) y las que Patrick cree:
   se entienden por su nombre («Lunes y jueves», «Domingos», «Solo mañana»…). Si no se reconoce, toca todos los días. */
const DIAS = [['domingo', 0], ['lunes', 1], ['martes', 2], ['miercoles', 3], ['jueves', 4], ['viernes', 5], ['sabado', 6]];
function frecRegla(r) {
  const id = (r.frec || [])[0] || 'diario';
  if (id === 'diario' || id === 'semanal') return null; if (id === 'laborables') return [1, 2, 3, 4, 5]; if (id === 'finde') return [0, 6]; if (id === 'solohoy') return 'uno';
  const n = nrm(tagN(SYS_FREC, id));
  if (/solo|un dia|una vez|puntual|^hoy|manana/.test(n)) return 'uno';
  if (/laborab|entre semana|lunes a viernes/.test(n)) return [1, 2, 3, 4, 5];
  if (/fin(es)? de semana|finde/.test(n)) return [0, 6];
  const d = DIAS.filter(([w]) => n.includes(w)).map(([, i]) => i);
  return d.length ? d : null;
}
const unDia = r => frecRegla(r) === 'uno';
// semanales: salen todos los días de la semana y basta con hacerlas una vez (lo hecho vale de lunes a domingo)
const esSemanal = r => { const id = (r.frec || [])[0]; return id === 'semanal' || (!!id && /semanal/.test(nrm(tagN(SYS_FREC, id)))); };
const lunesDe = k => { const x = new Date(k + 'T00:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return dkey(x); };
const hk = (r, k) => esSemanal(r) ? 'S' + lunesDe(k) : k;

/* ---------- datos ---------- */
const items = () => col.list().filter(r => r.kind === 'comp');
const toca = (r, k) => { if (r.activo === false) return false; const f = frecRegla(r); if (f === 'uno') return k === (r.fdia || dkey(new Date(r.created || Date.now()))); return !f || f.includes(dow(k)); };
const hecho = (r, k) => !!r.hechos?.[hk(r, k)];
const ordenar = a => a.sort((x, y) => (+x.orden || 999) - (+y.orden || 999) || (x.created || 0) - (y.created || 0));
const deHoy = (k = dkey()) => ordenar(items().filter(r => toca(r, k)));
// días seguidos cumplidos (si hoy aún no está hecho, cuenta desde ayer)
function racha(r) {
  if (unDia(r)) return hecho(r, r.fdia) ? 1 : 0;
  if (esSemanal(r)) { let k = dkey(), n = 0; if (!hecho(r, k)) k = addDays(k, -7); while (n < 200 && hecho(r, k)) { n++; k = addDays(k, -7); } return n; }
  let k = dkey(), n = 0, guard = 0;
  if (!hecho(r, k)) k = addDays(k, -1);
  while (guard++ < 400) { if (!toca(r, k)) { k = addDays(k, -1); continue; } if (!hecho(r, k)) break; n++; k = addDays(k, -1); }
  return n;
}
const minutos = h => { const m = /^(\d{1,2})[:.h]?(\d{2})?$/.exec(String(h || '').trim()); return m ? (+m[1]) * 60 + (+(m[2] || 0)) : null; };
const ahoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
function save(r) { col.put(r); }
function marcar(r, k, v) { const h = { ...(r.hechos || {}) }; k = hk(r, k); if (v) h[k] = true; else delete h[k]; r.hechos = h; save(r); }
function setFrec(r, v) { const antes = (r.frec || [])[0]; r.frec = v; if (unDia(r) && (!r.fdia || antes !== (v || [])[0])) r.fdia = dkey(); }
function crear(nombre, extra = {}) {
  const r = { id: gid(), kind: 'comp', nombre: nombre.trim(), detalle: '', hora: '', ambito: [], frec: ['diario'], activo: true, orden: 0, hechos: {}, created: Date.now(), valores: {}, ...extra };
  if (!r.orden) r.orden = Math.max(0, ...items().map(x => +x.orden || 0)) + 1;
  if (unDia(r) && !r.fdia) r.fdia = dkey();
  col.put(r, {}); return col.index.get(r.id);
}
// nuevo orden de prioridad (ids de la lista del día, de arriba abajo); el resto mantiene su sitio
function reordenar(ids) {
  const g = ordenar(items()), pos = g.map((r, i) => ids.includes(r.id) ? i : -1).filter(i => i >= 0);
  const out = g.slice(); pos.forEach((p, j) => { out[p] = col.index.get(ids[j]); });
  out.forEach((r, i) => { if (+r.orden !== i + 1) { r.orden = i + 1; col.put(r); } });
}
// primeros compromisos (los que dijo Patrick); los puede cambiar o borrar
function seedItems() {
  if (!space.isOwner) return; // las demás personas empiezan su Orden del día desde cero
  if (!col.cfg?.sembrado && !items().length) {
    [['Acostarme a la hora, sin quedarme trabajando', { hora: '23:00', ambito: ['descanso'], detalle: 'Cerrar el ordenador y a dormir.' }],
     ['Un gesto de cariño a Berna', { ambito: ['familia'] }],
     ['Un gesto de cariño a los niños', { ambito: ['familia'] }],
     ['Cumplir lo establecido', { ambito: ['yo'], detalle: 'Hacer lo que me propuse, como lo acordé.' }]]
      .forEach(([n, e], i) => { if (!col.index.get('ini-' + (i + 1))) crear(n, { ...e, id: 'ini-' + (i + 1), orden: i + 1 }); });
    col.setCfg({ ...(col.cfg || {}), sembrado: true });
  }
  seedOT();
}

/* ====================== One Thing: 4-1-1, GPS y Someday Letter ======================
   Cada hoja es un elemento de la colección «dia» (kind 'ot'). Los textos se guardan como texto (buscables y para el asistente)
   y se muestran con la letra de Patrick. Rellenadas al principio con sus planillas de Drive. */
const OT = { '411': 'ot-411', gps: 'ot-gps', someday: 'ot-someday' };
const blank = n => Array(n).fill('');
function seedOT() {
  if (!col.index.get(OT['411'])) col.put({ id: OT['411'], kind: 'ot', tipo: '411', titulo: '4-1-1 · 2026', actualizado: '2026-03-07', core: '',
    anual: { per: ['Strengthen bond with Berna', 'Family music brand', 'Closer relationship with kids'], neg: ['Sales: 300.000 €', 'Act as a CEO', 'Introducing digital products', 'Main mission: better life for customers'] },
    mes: { per: ['Spend Fridays with her', 'Play 1 full song with the cajón', 'Invite Amaya out, the 3 of us'], neg: ['Hiring scaling business expert', 'Hiring AI automation expert', 'Design first digital product'] },
    sem: [{ per: ['Go out with Amaya', 'Spend Friday with Berna', 'Play cajón 3 days'], neg: ['Hiring AI expert', 'Design 1st digital product draft', ''] }, { per: blank(3), neg: blank(3) }, { per: blank(3), neg: blank(3) }, { per: blank(3), neg: blank(3) }],
    historial: [], created: Date.now() }, {});
  if (!col.index.get(OT.gps)) col.put({ id: OT.gps, kind: 'ot', tipo: 'gps', anio: 2026, titulo: 'GPS 2026 · I&S Homes', quien: 'Berna & Patrick',
    goal: 'Reach €200k in revenue in 2026 to stay on the right path toward building financial and geographic freedom.',
    p: [
      { t: 'Secure 13 new projects during the remaining 7 months of 2026, with an average project value of €12k.', s: ['Clearly define our core offer.', 'Automate a funnel for new leads coming from social media and the internet by hiring the right professionals to build and manage it.', 'Weekly newsletters: Berna every Tuesday, Patrick every Thursday.', 'Lead generation every morning from 6:30 to 7:30 AM.', 'Build partnerships with agents in the sector who work with American clients looking to relocate to this area.'] },
      { t: 'Organize and systematize 80% of the business operations before Q3 so we can focus on the 20% that generates 80% of the results.', s: ['Document all processes and stages from project intake to final delivery.', 'Delegate plan drawings and renderings.', 'Implement a structured weekly update system with my team and clients.', 'Systematize and delegate administration, lead tracking, and the development of budgets and fee proposals.', 'Delegate and standardize supplier coordination and coordination of trades.'] },
      { t: 'Accumulate and reinvest €30k–€50k to execute our first investment before Q4 2026.', s: ['Weekly cash flow review with Patrick.', 'Collect more aggressive upfront payments (deposits).', 'Increase the average project value to €12k and establish a minimum project fee of €6k.', 'Set aside a fixed monthly percentage for an investment fund.', 'Study and analyze property flipping opportunities, including office flipping opportunities.'] },
    ], historial: [], created: Date.now() }, {});
  // fijar el mes del 4-1-1 y el año del GPS que ya existían (para que no cambien al editarlos)
  const o4 = col.index.get(OT['411']); if (o4 && !o4.periodo) { o4.periodo = p411(o4); save(o4); }
  const og = col.index.get(OT.gps); if (og && !og.anio) { og.anio = GPS_BASE; save(og); }
  if (!col.index.get(OT.someday)) col.put({ id: OT.someday, kind: 'ot', tipo: 'someday', titulo: 'Someday Letter', fecha: '', texto: '', historial: [], created: Date.now() }, {});
}
// GPS: uno por año. El de 2026 conserva su id de siempre («ot-gps»); los demás años, «ot-gps-AAAA».
// Dentro de cada año hay una versión vigente (la hoja) y sus versiones anteriores (historial).
const GPS_BASE = 2026;
const gpsId = y => +y === GPS_BASE ? OT.gps : 'ot-gps-' + y;
const gpsAnio = o => +o.anio || GPS_BASE;
const gpsList = () => col.list().filter(r => r.kind === 'ot' && r.tipo === 'gps').sort((a, b) => gpsAnio(a) - gpsAnio(b));
const gpsAnios = () => gpsList().map(gpsAnio);
const gpsDe = y => col.index.get(gpsId(y));
let gpsYear = null; // año elegido en las subpestañas; por defecto el año en curso si existe, si no el más reciente
const gpsSel = () => { const ys = gpsAnios(); if (gpsYear != null && ys.includes(gpsYear)) return gpsYear; const y = new Date().getFullYear(); return ys.includes(y) ? y : (ys[ys.length - 1] ?? GPS_BASE); };
function crearGPS(y) {
  y = +y; if (!(y >= 2000 && y <= new Date().getFullYear() + 1)) return null; // como mucho, el año que viene
  const ya = gpsDe(y); if (ya && !ya.deleted) return ya;
  const prev = gpsList().filter(o => gpsAnio(o) < y).pop() || gpsList()[0];
  const o = { id: gpsId(y), kind: 'ot', tipo: 'gps', anio: y, titulo: 'GPS ' + y + (prev?.titulo?.includes('·') ? ' · ' + prev.titulo.split('·').slice(1).join('·').trim() : ''), quien: prev?.quien || '',
    goal: '', p: [0, 1, 2].map(() => ({ t: '', s: blank(5) })), historial: [], created: Date.now() };
  col.put(o, {}); return o;
}
// 4-1-1: uno por mes («periodo» AAAA-MM). El que ya existía conserva su id («ot-411»); los demás, «ot-411-AAAA-MM».
const mkey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const p411 = o => o.periodo || (o.actualizado || '2026-03').slice(0, 7);
const l411 = () => col.list().filter(r => r.kind === 'ot' && r.tipo === '411').sort((a, b) => p411(a) < p411(b) ? -1 : 1);
const de411 = k => l411().find(o => p411(o) === k);
const fmtMes = k => { const [y, m] = k.split('-').map(Number); const s = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1)); return s[0].toUpperCase() + s.slice(1); };
const fmtMesC = k => { const [y, m] = k.split('-').map(Number); return new Intl.DateTimeFormat('es-ES', { month: 'short' }).format(new Date(y, m - 1, 1)).replace('.', '') + ' ' + y; };
const sigMes = k => { const [y, m] = k.split('-').map(Number); return mkey(new Date(y, m, 1)); };
let mes411 = null;
const sel411 = () => { const ks = l411().map(p411); if (mes411 && ks.includes(mes411)) return mes411; const k = mkey(); return ks.includes(k) ? k : (ks[ks.length - 1] ?? k); };
function crear411(k) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(k || '') || k > sigMes(mkey())) return null; const ya = de411(k); if (ya) return ya; // como mucho, el mes que viene
  // los objetivos anuales y los valores pasan del mes anterior; los del mes y las semanas empiezan en blanco
  const prev = l411().filter(o => p411(o) < k).pop() || l411()[0];
  const o = { id: 'ot-411-' + k, kind: 'ot', tipo: '411', periodo: k, titulo: '4-1-1 · ' + fmtMes(k), actualizado: dkey(), core: prev?.core || '',
    anual: clone(prev?.anual || { per: blank(3), neg: blank(3) }), mes: { per: blank(3), neg: blank(3) }, sem: [0, 1, 2, 3].map(() => ({ per: blank(3), neg: blank(3) })), historial: [], created: Date.now() };
  col.put(o, {}); return o;
}
function renderMeses() {
  const sel = sel411(), ks = l411().map(p411), last = ks[ks.length - 1], now = mkey();
  const nuevo = !ks.includes(now) && (!last || now > last) ? now : sigMes(last || now);
  return `<nav class="ot-years" aria-label="4-1-1 por mes">${ks.map(k => `<a class="ot-year${k === sel ? ' on' : ''}" href="#dia/onething/411/${k}" data-m411="${k}">${esc(fmtMesC(k))}</a>`).join('')}
    ${nuevo <= sigMes(now) ? `<button class="ot-year ot-yadd" data-m411new="${nuevo}" title="Crear el 4-1-1 de ${esc(fmtMes(nuevo))}">+ ${esc(fmtMesC(nuevo))}</button>` : ''}</nav>`;
}
const ot = t => t === 'gps' ? gpsDe(gpsSel()) : t === '411' ? de411(sel411()) : col.index.get(OT[t]);
// campos por ruta: «anual.per.0», «sem.2.neg.1», «p.0.s.3», «goal», «texto»…
const getP = (o, path) => path.split('.').reduce((a, k) => a == null ? a : a[k], o);
function setP(o, path, v) { const ks = path.split('.'); let a = o; ks.slice(0, -1).forEach((k, i) => { if (a[k] == null) a[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; a = a[k]; }); a[ks[ks.length - 1]] = v; }
const SOMEDAY_Q = ['¿Quién está contigo?', '¿Cuántos años tienes tú y tu gente?', '¿Qué has aprendido y en qué has crecido?', '¿Qué dominas? ¿Qué enseñas?', '¿A quién ayudas? ¿Qué vidas ha cambiado tu trabajo?', '¿Qué preocupaciones ya no existen?', '¿Qué tipo de líder eres?', '¿Qué importa y qué ya no importa?', '¿Dónde vives, física y emocionalmente?', '¿Por dónde has viajado y con quién?', '¿Cómo está tu salud? ¿Y tu patrimonio?', '¿Cómo es tu trabajo? ¿Dónde está tu empresa?'];
const INK = { per: '#2453c6', neg: '#d23a3a', base: 'currentColor' };

/* ---------- interfaz ---------- */
let root, section = 'hoy', otTab = '411', dia = dkey(), tabla, flashT, addMode = 'dia', verHist = null;
function flash(t) { const el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(flashT); flashT = setTimeout(() => el.classList.remove('on'), 4200); }
const hand = (text, size, { ph = '', color = '', cls = '' } = {}) => `<div class="hw ${cls}" data-hand="${esc(text || '')}" data-hs="${size}"${color ? ` data-hc="${color}"` : ''}${ph ? ` data-ph="${esc(ph)}"` : ''}></div>`;

const itemHoy = (r, i, dia, esHoy, now) => {
      const h = hecho(r, dia), m = minutos(r.hora), st = racha(r), amb = (r.ambito || []).map(id => tags.get(SYS_AMB, id)).filter(Boolean);
      const ahora = esHoy && !h && m != null && now >= m - 30, frec = (r.frec || [])[0], fr = frec && frec !== 'diario' && !esSemanal(r) ? tags.get(SYS_FREC, frec) : null;
      return `<li class="dia-it${h ? ' done' : ''}${ahora ? ' now' : ''}" data-id="${esc(r.id)}">
        <span class="dia-num">${i + 1}</span>
        <button class="dia-chk" data-t aria-label="${h ? 'Desmarcar' : 'Marcar como hecho'}">${h ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17l9-10"/></svg>' : ''}</button>
        <div class="dia-tx" data-t>${hand(r.nombre || 'Sin título', 15, { cls: 'dia-n' })}${r.detalle ? hand(r.detalle, 10, { cls: 'dia-d' }) : ''}
        <div class="dia-meta">${r.hora ? `<span class="dia-h">${ahora ? (now >= m ? 'Es la hora · ' : 'Pronto · ') : ''}${esc(r.hora)}</span>` : ''}${fr ? `<span class="chip" style="--c:${fr.color}"><i></i>${esc(fr.nombre)}</span>` : ''}${amb.map(t => `<span class="chip" style="--c:${t.color}"><i></i>${esc(t.nombre)}</span>`).join('')}${st > 1 ? `<span class="dia-st">${st} ${esSemanal(r) ? 'semanas' : 'días'} seguidos</span>` : ''}</div></div>
        <span class="dia-grip" aria-hidden="true" title="Arrastra para cambiar la prioridad">⋮⋮</span>
      </li>`; };
function col2(titulo, frec, l, vacio) {
  const t = tags.get(SYS_FREC, frec), c = t?.color || '#8B8B94', d = l.filter(r => hecho(r, dia)).length, hoy = dkey(), now = ahoraMin();
  return `<section class="dia-col"><h3 class="dia-colh"><span class="chip" style="--c:${c}"><i></i>${esc(t?.nombre || titulo)}</span><span class="mut">${d}/${l.length}</span></h3>
   <ul class="dia-list">${l.map((r, i) => itemHoy(r, i, dia, dia === hoy, now)).join('') || `<li class="dia-empty mut">${esc(vacio)}</li>`}</ul></section>`;
}
function renderHoy() {
  const el = $('#diaHoy', root), hoy = dkey(), esHoy = dia === hoy, lista = deHoy(dia), done = lista.filter(r => hecho(r, dia)).length, now = ahoraMin();
  const pct = lista.length ? done / lista.length : 0, C = 2 * Math.PI * 22;
  el.innerHTML = `<div class="dia-top">
     <div class="dia-nav"><button class="ico" data-d="-1" aria-label="Día anterior">‹</button><div><div class="dia-fecha">${esc(esHoy ? 'Hoy' : fmtDia(dia))}</div><div class="mut dia-sub">${esc(esHoy ? fmtDia(dia) : dia === addDays(hoy, -1) ? 'Ayer' : '')}</div></div><button class="ico" data-d="1" aria-label="Día siguiente" ${esHoy ? 'disabled' : ''}>›</button>${esHoy ? '' : '<button class="ghost" data-d="0">Volver a hoy</button>'}</div>
     <div class="dia-prog" title="${done} de ${lista.length}"><svg viewBox="0 0 52 52" width="52" height="52"><circle cx="26" cy="26" r="22" class="bg"/><circle cx="26" cy="26" r="22" class="fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}"/></svg><span>${done}/${lista.length}</span></div>
   </div>
   <div class="dia-cols">${col2('Todos los días', 'diario', lista.filter(r => !esSemanal(r)), 'Nada para este día. Añade abajo lo que no quieres olvidar.')}${col2('Semanales', 'semanal', lista.filter(esSemanal), 'Ninguna tarea semanal. Añádela abajo eligiendo «Semanal».')}</div>
   <form class="dia-add"><input id="diaNew" placeholder="${({ dia: 'Añadir algo importante para cada día…', sem: 'Añadir una tarea para hacer una vez por semana…', hoy: 'Algo importante solo para este día…' })[addMode]}" autocomplete="off" enterkeyhint="done"><button type="button" class="dia-once${addMode !== 'dia' ? ' on' : ''}" data-once title="Elegir si es para cada día, semanal o solo para este día">${({ dia: 'Cada día', sem: 'Semanal', hoy: 'Solo hoy' })[addMode]}</button><button class="btn" type="submit">Añadir</button></form>
   <p class="dia-foot mut">Mantén pulsado un compromiso y deslízalo para cambiar su prioridad. Hora, ámbito y frecuencia: <a href="#dia/lista" data-sec="lista">Compromisos</a>.</p>`;
  paintHands(el);
}

/* ---------- One Thing ---------- */
function field(o, path, size, color, ph = 'Toca para escribir') {
  return `<div class="ot-f" data-edit="${esc(path)}" data-fs="${size}"${color && color !== INK.base ? ` data-ink="${color}"` : ''} tabindex="0" role="button">${hand(getP(o, path) || '', size, { color, ph })}</div>`;
}
function render411(o, ro) {
  const col2 = (base, n, s) => ['per', 'neg'].map(k => `<div class="ot-col"><div class="ot-colh">${k === 'per' ? 'Personal' : 'Negocio'}</div><ol>${Array.from({ length: Math.max(n, (getP(o, base + '.' + k) || []).length) }, (_, i) => `<li>${field(o, `${base}.${k}.${i}`, s, INK[k])}</li>`).join('')}</ol></div>`).join('');
  return `<section class="ot-sheet ot-411">
    <header class="ot-head"><div><div class="ot-kick">The ONE Thing · 4-1-1 de ${esc(fmtMes(p411(o)))}${ro ? '' : ' · <span class="ot-vig">Vigente</span>'}</div><h2>${esc('4-1-1 · ' + fmtMes(p411(o)))}</h2></div><div class="ot-meta"><span>Actualizado: <b>${esc(fmtFecha(o.actualizado) || '—')}</b></span>${ro ? '' : '<button class="ghost" data-otact="nueva">Guardar versión y actualizar</button>'}</div></header>
    <div class="ot-vals"><span>Valores:</span>${field(o, 'core', 12, INK.base, 'Tus 3 valores (toca para escribir)')}</div>
    <h3 class="ot-bar">Objetivos anuales</h3><div class="ot-grid">${col2('anual', 3, 13)}</div>
    <h3 class="ot-bar">Objetivos del mes</h3><div class="ot-grid">${col2('mes', 3, 13)}</div>
    <h3 class="ot-bar">Objetivos semanales</h3>
    <div class="ot-weeks">${(o.sem || []).map((w, i) => `<div class="ot-week"><div class="ot-wh">Semana ${i + 1}</div>${['per', 'neg'].map(k => `<div class="ot-colh">${k === 'per' ? 'Personal' : 'Negocio'}</div><ol>${[0, 1, 2].map(j => `<li>${field(o, `sem.${i}.${k}.${j}`, 11, INK[k], '—')}</li>`).join('')}</ol>`).join('')}</div>`).join('')}</div>
  </section>`;
}
function renderGPSYears() {
  const sel = gpsSel(), ys = gpsAnios(), sig = Math.max(new Date().getFullYear(), ...ys) + (ys.includes(new Date().getFullYear()) ? 1 : 0);
  return `<nav class="ot-years" aria-label="GPS por año">${ys.map(y => `<a class="ot-year${y === sel ? ' on' : ''}" href="#dia/onething/gps/${y}" data-gpsy="${y}">${y}</a>`).join('')}
    ${sig <= new Date().getFullYear() + 1 ? `<button class="ot-year ot-yadd" data-gpsnew="${sig}" title="Crear el GPS de ${sig}">+ ${sig}</button>` : ''}</nav>`;
}
function renderGPS(o, ro) {
  return `<section class="ot-sheet ot-gps">
    <header class="ot-head"><div><div class="ot-kick">The ONE Thing · GPS ${gpsAnio(o)}${ro ? '' : ' · <span class="ot-vig">Vigente</span>'}</div><h2>${esc(o.titulo || 'GPS')}</h2></div><div class="ot-meta"><span>${esc(o.quien || '')}</span>${ro ? '' : '<button class="ghost" data-otact="nueva">Guardar versión</button>'}</div></header>
    <div class="ot-goal"><div class="ot-colh">Goal · el ONE Thing del año</div>${field(o, 'goal', 15, INK.base)}</div>
    <div class="ot-prios">${(o.p || []).map((p, i) => `<div class="ot-prio"><div class="ot-ph">Prioridad ${i + 1}</div>${field(o, `p.${i}.t`, 12, INK.neg)}<div class="ot-colh">Estrategias</div><ol>${[0, 1, 2, 3, 4].map(j => `<li>${field(o, `p.${i}.s.${j}`, 10, INK.per, '—')}</li>`).join('')}</ol></div>`).join('')}</div>
  </section>`;
}
function renderSomeday(o) {
  return `<section class="ot-sheet ot-someday">
    <header class="ot-head"><div><div class="ot-kick">The ONE Thing · Someday Letter</div><h2>¿Dónde estarás algún día?</h2></div><div class="ot-meta"><span>Fecha: <b>${esc(fmtFecha(o.fecha) || '—')}</b></span><button class="ghost" data-otact="nueva">Guardar versión</button></div></header>
    <div class="ot-letter">${field(o, 'texto', 14, INK.per, 'Escribe aquí tu carta: cómo es tu vida ideal algún día. Toca para escribir (tecleando, dictando o a mano).')}</div>
    <details class="ot-q"><summary>Preguntas para inspirarte</summary><ul>${SOMEDAY_Q.map(q => `<li>${esc(q)}</li>`).join('')}</ul></details>
  </section>`;
}
function renderOT() {
  const el = $('#diaOT', root), o0 = ot(otTab); if (!o0) { el.innerHTML = '<p class="mut">Cargando…</p>'; return; }
  const h = verHist != null ? (o0.historial || [])[verHist] : null, o = h ? { ...o0, ...h.datos } : o0;
  const body = renderHoja(o0);
  const hist = (o0.historial || []).map((v, i) => `<button class="ot-vbtn${verHist === i ? ' on' : ''}" data-hist="${i}">${esc(fmtFecha(v.fecha))}</button>`).reverse().join('');
  el.innerHTML = `<nav class="ot-tabs">${[['411', '4-1-1'], ['gps', 'GPS'], ['someday', 'Someday Letter']].map(([k, n]) => `<a class="ot-tab${k === otTab ? ' on' : ''}" href="#dia/onething/${k}" data-ot="${k}">${n}</a>`).join('')}</nav>
    ${otTab === 'gps' ? renderGPSYears() : otTab === '411' ? renderMeses() : ''}
    ${body}`;
  // lo escrito en el lienzo se ve encima de la plantilla
  el.querySelectorAll('[data-pv]').forEach(async g => { try { const h = await hojaPreview(g.dataset.pv); if (g.isConnected) g.innerHTML = h; } catch (e) { console.warn('vista previa', e); } });
  paintHands(el);
}
/* ---------- hojas del One Thing como lienzo ----------
   Cada 4-1-1 (mes), GPS (año) y la Someday Letter es una nota con la plantilla de fondo: se escribe con el lienzo de Notas
   (lápiz, goma, lazo, zoom, teclado y tu letra). Lo que ya estaba escrito en el formulario pasa a la hoja como texto. */
const notasCol = collection('notas');
const hojaTitulo = o => o.tipo === '411' ? '4-1-1 · ' + fmtMes(p411(o)) : o.tipo === 'gps' ? (o.titulo || 'GPS ' + gpsAnio(o)) : 'Someday Letter';
function renderHoja(o) {
  const nm = o.nota && notasCol.index.get(o.nota), hay = nm && !nm.deleted, L = plantilla(o.tipo, hojaTitulo(o), hay ? (nm.tplv || 1) : (TPL_V[o.tipo] || 1));
  return `<section class="ot-sheet ot-hoja">
    <button class="ot-prev" data-hoja title="Abrir la hoja para escribir">${hay ? L.svg.replace('</svg>', `<g class="ot-pv" data-pv="${esc(o.nota)}"></g></svg>`) : L.svg}<span class="btn ot-go">✎ ${hay ? 'Abrir la hoja' : 'Empezar a escribir'}</span></button>
    <p class="mut ot-tip">Se abre como un lienzo: escribe con el lápiz encima de la plantilla, borra con la goma o tachando, haz zoom con dos dedos. Tu letra se lee sola.</p>
    ${o.tipo === 'someday' ? `<details class="ot-q"><summary>Preguntas para inspirarte</summary><ul>${SOMEDAY_Q.map(q => `<li>${esc(q)}</li>`).join('')}</ul></details>` : ''}
  </section>`;
}
async function abrirHoja(o) {
  if (!o) return; await notasCol.init();
  const ya = o.nota && notasCol.index.get(o.nota);
  if (ya && !ya.deleted) { location.hash = '#notas/' + o.nota; return; }
  const tplv = TPL_V[o.tipo] || 1, titulo = hojaTitulo(o), L = plantilla(o.tipo, titulo, tplv), its = [];
  for (const [path, c] of Object.entries(L.campos)) { const v = String(getP(o, path) || '').trim(); if (v) its.push({ id: gid(), t: 'x', x: c.x, y: c.y, s: v, mw: c.w, ...(c.n ? { n: c.n, lh: c.lh } : {}), ...(c.fx ? { fx: c.fx, fs: c.fx } : {}) }); }
  const area = tags.list('areas').find(x => nrm(x.nombre) === 'one thing') || tags.add('areas', 'One Thing', pickColor('areas'));
  const tab = gid(), m = { id: gid(), title: titulo, titleManual: true, tags: [area.id], tabs: [{ id: tab, name: 'Hoja 1' }], created: Date.now(), updated: Date.now(), text: its.map(i => i.s).join('\n'), files: [], valores: {}, plantilla: o.tipo, ...(tplv > 1 ? { tplv } : {}) };
  await notasCol.put(m, { tabs: { [tab]: its } });
  o.nota = m.id; save(o);
  location.hash = '#notas/' + m.id;
}

// Guardar una copia de la hoja tal como está (con su fecha) y dejar la vigente lista para actualizar
function nuevaVersion(silencio) {
  const o = ot(otTab); if (!o) return;
  const { historial, id, kind, tipo, updated, created, deleted, ...datos } = o;
  const fecha = o.actualizado || o.fecha || dkey(new Date(o.updated || Date.now()));
  o.historial = [...(o.historial || []), { fecha, datos: clone(datos) }];
  if (o.tipo === '411') { o.periodo = p411(o); o.actualizado = dkey(); } else if (o.tipo === 'someday') o.fecha = dkey();
  save(o); if (!silencio) flash('Versión del ' + fmtFecha(fecha) + ' guardada. Ya puedes actualizar la hoja.');
}

// Recuperar una versión anterior como vigente (la vigente de ahora se guarda antes como versión: no se pierde nada)
function restaurarVersion() {
  const o = ot(otTab), h = verHist != null ? (o?.historial || [])[verHist] : null; if (!h) return;
  verHist = null; nuevaVersion(true);
  const per = o.tipo === '411' ? p411(o) : null, an = o.tipo === 'gps' ? gpsAnio(o) : null;
  Object.assign(o, clone(h.datos)); if (an) o.anio = an; if (per) o.periodo = per;
  save(o); flash('La versión del ' + fmtFecha(h.fecha) + ' vuelve a ser la vigente. La que había queda guardada en versiones.');
}

/* ---------- editor: tecleando, dictando o a mano ---------- */
const HW_SYS = 'Eres un transcriptor. Transcribe exactamente el texto manuscrito de la imagen (en español, inglés o francés), de arriba abajo, respetando los saltos de línea. Corrige solo lo imprescindible para que sean palabras reales. No añadas comentarios ni comillas. Si no hay texto legible, responde con una cadena vacía.';
/* ---------- escribir a mano directamente en cada línea del One Thing ----------
   Con el lápiz se escribe encima del campo (sin abrir ventana). Al levantar el lápiz un momento, PABE lee la letra,
   la añade al campo y la muestra ordenada con tu letra. Tachar (zigzag) o la goma del lápiz borra el campo (con «Deshacer»).
   El botón ⤢ de cada campo abre el editor grande para escribir más. */
let ink = null, inkTs = 0;
const INK_WAIT = 1400;
function inkOpen(f) {
  const o = ot(otTab); if (!o || verHist != null) return null;
  const path = f.dataset.edit, long = path === 'texto', r = f.getBoundingClientRect(), px = 16, py = long ? 16 : 34;
  const w = r.width + 2 * px, h = Math.max(r.height, long ? 200 : 40) + 2 * py;
  const cv = document.createElement('canvas'); cv.className = 'ot-ink';
  cv.style.cssText = `left:${r.left - px}px;top:${r.top - py}px;width:${w}px;height:${h}px`;
  document.body.appendChild(cv);
  const dpr = Math.min(3, (devicePixelRatio || 1) * (visualViewport?.scale || 1)); cv.width = w * dpr; cv.height = h * dpr;
  const cx = cv.getContext('2d'); cx.scale(dpr, dpr); // sin «desynchronized»: en algunas tablets Android pintaba el lienzo en negro
  const k = { id: o.id, path, long, color: f.dataset.ink || getComputedStyle(f).color || '#1a1a1a', cv, cx, w, h, strokes: [], cur: null, timer: 0, rect: null };
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'pen' && e.pointerType !== 'mouse') { inkRead(k); return; } // con el dedo: termina y deja desplazar/zoom
    inkDown(k, e);
  });
  cv.addEventListener('pointermove', e => {
    if (!k.cur) return; e.preventDefault();
    const cs = e.getCoalescedEvents?.() || []; for (const c of cs.length ? cs : [e]) inkAdd(k, c);
  });
  const up = e => { if (!k.cur) return; if (e?.type === 'pointerup') inkAdd(k, e); const st = k.cur; k.cur = null; inkTs = Date.now(); clearTimeout(k.timer); if (st.er || isScratch(st)) return inkEraseStroke(k, st); k.timer = setTimeout(() => inkRead(k), INK_WAIT); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  return k;
}
// coordenadas siempre desde la posición real en pantalla (nunca offsetX: el primer toque venía de otro elemento y salía una raya desde lejos)
const inkPt = (k, e) => [e.clientX - k.rect.left, e.clientY - k.rect.top, e.pressure > 0 ? e.pressure : .5];
function inkDown(k, e) {
  e.preventDefault(); clearTimeout(k.timer); inkTs = Date.now(); try { k.cv.setPointerCapture(e.pointerId); } catch (_) {}
  k.rect = k.cv.getBoundingClientRect(); const p = inkPt(k, e);
  k.cur = [p]; k.cur.er = e.button === 5 || !!(e.buttons & 32); k.strokes.push(k.cur); k.wp = .5; // la goma del lápiz no pinta: borra
  if (k.cur.er) return;
  const { cx } = k; cx.fillStyle = k.color; cx.beginPath(); cx.arc(p[0], p[1], inkW(p[2]) / 2, 0, Math.PI * 2); cx.fill();
}
const inkW = p => 1.3 + 2.4 * p;
// cada punto nuevo se dibuja al momento, con curva suave y grosor según la presión (como en Notas)
function inkAdd(k, e) {
  const s = k.cur; if (!s) return; const p = inkPt(k, e), q = s[s.length - 1];
  if (Math.hypot(p[0] - q[0], p[1] - q[1]) < .6) return;
  s.push(p); if (s.er) return; const n = s.length, { cx } = k;
  cx.strokeStyle = k.color; cx.lineCap = cx.lineJoin = 'round';
  k.wp = k.wp * .6 + p[2] * .4; cx.lineWidth = inkW(k.wp);
  cx.beginPath();
  if (n < 3) { cx.moveTo(q[0], q[1]); cx.lineTo(p[0], p[1]); }
  else { const a = s[n - 3], m1 = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2], m2 = [(q[0] + p[0]) / 2, (q[1] + p[1]) / 2]; cx.moveTo(m1[0], m1[1]); cx.quadraticCurveTo(q[0], q[1], m2[0], m2[1]); }
  cx.stroke();
}
function inkDraw(k, fade) {
  const { cx, w, h } = k; cx.clearRect(0, 0, w, h); cx.globalAlpha = fade ? .35 : 1;
  cx.strokeStyle = k.color; cx.lineCap = cx.lineJoin = 'round';
  for (const s of k.strokes) { cx.lineWidth = inkW(s.reduce((t, p) => t + p[2], 0) / s.length); cx.beginPath(); cx.moveTo(s[0][0], s[0][1]); for (let i = 1; i < s.length - 1; i++) cx.quadraticCurveTo(s[i][0], s[i][1], (s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2); const z = s[s.length - 1]; cx.lineTo(z[0] + (s.length === 1 ? .1 : 0), z[1]); cx.stroke(); }
  cx.globalAlpha = 1;
}
function inkCancel(k) { clearTimeout(k.timer); k.cv.remove(); if (ink === k) ink = null; }
// tachado: un trazo en zigzag, más ancho que alto, con varios cambios de dirección
// tachado: un trazo en zigzag de ida y vuelta, más ancho que alto
function isScratch(st) {
  if (!st || st.length < 6) return false;
  const xs = st.map(p => p[0]), ys = st.map(p => p[1]), bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
  let rev = 0, dir = 0, run = 0; for (let i = 1; i < st.length; i++) { const d = st[i][0] - st[i - 1][0]; run += d; if (Math.abs(run) < 3) continue; const sg = Math.sign(run); run = 0; if (dir && sg !== dir) rev++; dir = sg; }
  return bw > 10 && bh < bw * 1.1 && rev >= 3;
}
const sBox = st => { const xs = st.map(p => p[0]), ys = st.map(p => p[1]); return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) }; };
const hit = (a, b, m = 4) => a.x1 - m < b.x2 && a.x2 + m > b.x1 && a.y1 - m < b.y2 && a.y2 + m > b.y1;
// Borrar con el lápiz (tachando o con la goma): primero lo que acabas de escribir y aún no se ha leído; si no, las palabras guardadas que quedan debajo
function inkEraseStroke(k, st) {
  k.strokes = k.strokes.filter(s => s !== st);
  const bx = sBox(st), before = k.strokes.length; k.strokes = k.strokes.filter(s => !hit(sBox(s), bx));
  if (k.strokes.length < before) { inkDraw(k); if (!k.strokes.length) inkCancel(k); else k.timer = setTimeout(() => inkRead(k), INK_WAIT); return; }
  const r = k.cv.getBoundingClientRect(), cb = { x1: r.left + bx.x1, y1: r.top + bx.y1, x2: r.left + bx.x2, y2: r.top + bx.y2 };
  if (k.strokes.length) { inkDraw(k); k.timer = setTimeout(() => inkRead(k), INK_WAIT); } else inkCancel(k);
  eraseWords(k.id, k.path, cb);
}
function eraseWords(id, path, cb) {
  const o = col.index.get(id), old = o && String(getP(o, path) || ''); if (!o || !old) return;
  const f = root.querySelector(`#diaOT .ot-f[data-edit="${CSS.escape(path)}"]`), svg = f?.querySelector('svg.hand[data-w]');
  let nv = '';
  if (svg) {
    const r = svg.getBoundingClientRect(), W = +svg.getAttribute('width') || r.width, sc = r.width / W || 1, step = +svg.dataset.st, Hc = +svg.dataset.hc;
    const cut = svg.dataset.w.split(';').filter(Boolean).map(x => x.split(',').map(Number)).filter(([x0, x1, ln]) => {
      const wb = { x1: r.left + x0 * sc, x2: r.left + x1 * sc, y1: r.top + (ln * step + Hc * .2) * sc, y2: r.top + (ln * step + Hc * 1.45) * sc }; return hit(wb, cb, 2); });
    if (!cut.length) return flash('No hay nada escrito debajo del tachón');
    nv = old; for (const [, , , a, b] of cut.sort((p, q) => q[3] - p[3])) nv = nv.slice(0, a) + nv.slice(b);
    nv = nv.replace(/[ \t]{2,}/g, ' ').replace(/ *\n */g, '\n').trim();
  } else {
    // sin tu alfabeto se ve con letra genérica: se mide cada palabra en pantalla
    const sp = f?.querySelector('.hand-font'), cutR = [];
    if (sp) { const tw = document.createTreeWalker(sp, NodeFilter.SHOW_TEXT); let off = 0, n; const plain = old.replace(/\n/g, '');
      while ((n = tw.nextNode())) { for (const m of n.data.matchAll(/\S+/g)) { const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length); const rr = rg.getBoundingClientRect(); if (hit({ x1: rr.left, x2: rr.right, y1: rr.top, y2: rr.bottom }, cb, 2)) cutR.push(m[0]); } off += n.data.length; } }
    if (sp && !cutR.length) return flash('No hay nada escrito debajo del tachón');
    nv = old; for (const w of cutR) nv = nv.replace(w, '');
    nv = nv.replace(/[ \t]{2,}/g, ' ').replace(/ *\n */g, '\n').trim();
  }
  setP(o, path, nv); save(o); render();
  const t = document.getElementById('toast'); flash('Borrado. Toca aquí para deshacer');
  t.style.pointerEvents = 'auto'; t.onclick = () => { t.onclick = null; t.style.pointerEvents = ''; const o2 = col.index.get(id); if (o2) { setP(o2, path, old); save(o2); render(); } t.classList.remove('on'); };
  setTimeout(() => { t.style.pointerEvents = ''; t.onclick = null; }, 4300);
}
async function inkRead(k) {
  if (!k || k.reading) return; clearTimeout(k.timer); if (ink === k) ink = null;
  const ss = k.strokes.filter(s => s.length > 1 || k.strokes.length > 1);
  if (!ss.length) return inkCancel(k);
  if (!(await agente.ensureKey())) { inkCancel(k); return flash('Para leer tu letra, pon tu clave de Claude en el asistente (✦ → ⚙)'); }
  k.reading = true; inkDraw(k, true); k.cv.classList.add('reading'); k.cv.style.pointerEvents = 'none';
  try {
    // imagen solo de lo escrito, en negro sobre blanco
    const pts = ss.flat(), m = 14, x0 = Math.max(0, Math.min(...pts.map(p => p[0])) - m), y0 = Math.max(0, Math.min(...pts.map(p => p[1])) - m);
    const W = Math.min(k.w, Math.max(...pts.map(p => p[0])) + m) - x0, H = Math.min(k.h, Math.max(...pts.map(p => p[1])) + m) - y0, sc = 2;
    const c = document.createElement('canvas'); c.width = Math.max(40, W * sc); c.height = Math.max(40, H * sc); const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#111'; g.lineCap = g.lineJoin = 'round';
    for (const s of ss) { g.beginPath(); s.forEach(([x, y, p], i) => { g.lineWidth = (1.6 + 2 * p) * sc; const X = (x - x0) * sc, Y = (y - y0) * sc; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); if (s.length === 1) g.lineTo((s[0][0] - x0) * sc + .1, (s[0][1] - y0) * sc); g.stroke(); }
    const data = c.toDataURL('image/png').split(',')[1];
    const t = (await agente.once({ system: HW_SYS, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data } }, { type: 'text', text: 'Transcribe el texto manuscrito.' }], max_tokens: 1500, tipo: 'Leer letra a mano' })).replace(/^["“]|["”]$/g, '').trim();
    const o = col.index.get(k.id);
    if (t && o) { const prev = String(getP(o, k.path) || '').trim(); setP(o, k.path, prev ? prev + (k.long ? '\n' : ' ') + t : t); if (o.tipo === '411' && !o.actualizado) o.actualizado = dkey(); if (o.tipo === 'someday' && !o.fecha) o.fecha = dkey(); save(o); render(); }
    else if (!t) flash('No he encontrado texto escrito');
  } catch (e) { flash(String(e?.message) === 'api-429' ? 'Claude está ocupado; prueba en un momento' : 'No he podido leer la letra (¿sin conexión?)'); }
  k.cv.remove();
}
function bindInk(el) {
  el.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'pen') { if (ink) inkRead(ink); return; }
    const f = e.target.closest('.ot-f[data-edit]');
    if (!f || f.closest('.ot-readonly')) { if (ink) inkRead(ink); return; }
    if (typing) typeEnd();
    e.preventDefault(); inkTs = Date.now();
    if (ink && ink.path !== f.dataset.edit) inkRead(ink);
    if (!ink) ink = inkOpen(f); if (!ink) return;
    // el lienzo ya está encima: el trazo empieza aquí mismo
    inkDown(ink, e);
  }, true);
  // si la página se mueve, se lee lo escrito para que no quede descolocado
  el.addEventListener('scroll', () => { if (ink && !ink.cur) inkRead(ink); }, true);
  addEventListener('resize', () => { if (ink && !ink.cur) inkRead(ink); });
}

/* ---------- escribir tecleando ahí mismo (sin ventana) ----------
   Tocar un campo con el dedo o el ratón pone el cursor dentro: se escribe con tu letra («PabeMano») y en el color de la columna.
   Se guarda sola mientras escribes; Intro pasa a la línea siguiente (en la Someday Letter, salto de línea). */
let typing = null;
function typeStart(f, atStart = false) {
  const o = ot(otTab); if (!o || verHist != null || f.closest('.ot-readonly')) return;
  if (typing?.f === f) return typing.ta.focus();
  if (typing) typeEnd();
  const path = f.dataset.edit, long = path === 'texto', fs = +f.dataset.fs || 16;
  const ta = document.createElement('textarea'); ta.className = 'ot-ta'; ta.rows = 1; ta.value = getP(o, path) || '';
  ta.setAttribute('autocapitalize', 'sentences'); ta.spellcheck = true;
  ta.style.fontSize = Math.round(fs * 1.45) + 'px'; if (f.dataset.ink) ta.style.color = f.dataset.ink;
  const hw = f.querySelector('.hw'); if (hw) hw.hidden = true; f.classList.add('typing'); f.appendChild(ta);
  typing = { f, ta, id: o.id, path, long, t: 0 };
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }; fit();
  ta.addEventListener('input', () => { fit(); clearTimeout(typing?.t); if (typing) typing.t = setTimeout(typeSave, 700); });
  ta.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); ta.blur(); }
    else if (e.key === 'Enter' && !long && !e.shiftKey) { e.preventDefault(); const all = [...root.querySelectorAll('#diaOT .ot-f[data-edit]')], nx = all[all.indexOf(f) + 1]; typeEnd(); if (nx) typeStart(root.querySelector(`#diaOT .ot-f[data-edit="${CSS.escape(nx.dataset.edit)}"]`) || nx); }
  });
  ta.addEventListener('blur', () => setTimeout(() => { if (typing?.ta === ta && document.activeElement !== ta) typeEnd(); }, 0));
  ta.focus({ preventScroll: true }); const n = atStart ? 0 : ta.value.length; ta.setSelectionRange(n, n);
}
function typeSave() {
  if (!typing) return; const { id, path, ta } = typing, o = col.index.get(id); if (!o) return;
  const v = ta.value.replace(/\s+$/, ''); if ((getP(o, path) || '') === v) return;
  setP(o, path, v); if (o.tipo === '411' && !o.actualizado) o.actualizado = dkey(); if (o.tipo === 'someday' && !o.fecha) o.fecha = dkey(); save(o);
}
function typeEnd() { if (!typing) return; clearTimeout(typing.t); typeSave(); typing = null; render(); }

/* ---------- arrastrar para cambiar la prioridad (pulsación larga) ---------- */
let drag = null, press = null, justDragged = false, lastPen = false;
function dragStart() {
  const { li, y, pid } = press; const list = li.parentElement, its = [...list.querySelectorAll('.dia-it')];
  drag = { li, list, its, from: its.indexOf(li), to: its.indexOf(li), y0: y, h: li.getBoundingClientRect().height + 8, mids: its.map(x => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }) };
  li.classList.add('lift'); list.classList.add('sorting'); try { li.setPointerCapture(pid); } catch (_) {} try { navigator.vibrate?.(12); } catch (_) {}
}
function dragMove(e) {
  const d = drag, dy = e.clientY - d.y0; d.li.style.transform = `translateY(${dy}px) scale(1.02)`;
  const c = d.mids[d.from] + dy; let to = d.from;
  d.mids.forEach((m, i) => { if (i < d.from && c < m) to = Math.min(to, i); if (i > d.from && c > m) to = Math.max(to, i); });
  d.to = to;
  d.its.forEach((x, i) => { if (x === d.li) return; const s = (d.from < to && i > d.from && i <= to) ? -d.h : (d.from > to && i >= to && i < d.from) ? d.h : 0; x.style.transform = s ? `translateY(${s}px)` : ''; });
  // al llegar al borde de la pantalla, la lista se desplaza
  const sc = $('#diaHoy', root), r = sc.getBoundingClientRect(); if (e.clientY < r.top + 50) sc.scrollTop -= 8; else if (e.clientY > r.bottom - 50) sc.scrollTop += 8;
}
function dragEnd() {
  const d = drag; drag = null; if (!d) return;
  d.its.forEach(x => { x.style.transform = ''; }); d.li.classList.remove('lift'); d.list.classList.remove('sorting');
  justDragged = true; setTimeout(() => { justDragged = false; }, 80);
  if (d.to === d.from) return;
  const ids = d.its.map(x => x.dataset.id); const [m] = ids.splice(d.from, 1); ids.splice(d.to, 0, m);
  reordenar(ids); flash('Prioridad cambiada');
}
function bindDrag(host) {
  host.addEventListener('pointerdown', e => {
    const li = e.target.closest('.dia-it'); if (!li || (e.button || 0) > 0 || section !== 'hoy') return;
    press = { li, x: e.clientX, y: e.clientY, pid: e.pointerId };
    clearTimeout(press.t);
    if (e.target.closest('.dia-grip') && e.pointerType === 'mouse') { e.preventDefault(); dragStart(); return; }
    press.t = setTimeout(() => { if (press) dragStart(); }, 450);
  });
  host.addEventListener('pointermove', e => {
    if (drag) { e.preventDefault(); dragMove(e); return; }
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { clearTimeout(press.t); press = null; }
  });
  const up = () => { if (press) clearTimeout(press.t); press = null; if (drag) dragEnd(); };
  host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
  // en móvil/tablet: mientras se arrastra, la página no se mueve
  host.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
  host.addEventListener('contextmenu', e => { if (e.target.closest('.dia-it')) e.preventDefault(); });
}

/* ---------- Plan semanal: la nota «Plan semanal» vigente (la de esta semana o, si no hay, la última), a la vista ---------- */
const lunes = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const semNum = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 864e5 + 1) / 7); };
function planVigente() {
  const ids = tags.list('areas').filter(t => nrm(t.nombre).trim() === 'plan semanal').map(t => t.id);
  const ps = notasCol.list().filter(m => !m.deleted && !m.archived && (m.tags || []).some(id => ids.includes(id))).sort((a, b) => (b.created || 0) - (a.created || 0));
  const l0 = lunes().getTime(); return { esta: ps.find(m => (m.created || 0) >= l0), ultima: ps[0], ids };
}
async function renderPlan() {
  const el = $('#diaPlan', root); await notasCol.init();
  const { esta, ultima } = planVigente(), m = esta || ultima, sem = semNum(new Date());
  const nueva = `<button class="btn" data-plannew>+ Plan de la semana ${sem}</button>`;
  if (!m) { el.innerHTML = `<section class="ot-sheet plan-sem"><p class="mut">Aún no hay ninguna nota con el área «Plan semanal».</p>${nueva}</section>`; return; }
  el.innerHTML = `<section class="ot-sheet plan-sem"><header class="plan-h"><div><div class="ot-kick">Plan semanal${esta ? ' · semana ' + sem : ' · el último'}</div><h2>${esc(m.title || 'Sin título')}</h2></div><div class="plan-act">${esta ? '' : nueva}<a class="btn" href="#notas/${esc(m.id)}">✎ Abrir para escribir</a></div></header>
    <a class="plan-prev" href="#notas/${esc(m.id)}"><svg viewBox="0 0 1200 800" preserveAspectRatio="xMinYMin meet"><g class="plan-g"></g></svg></a></section>`;
  const g = el.querySelector('.plan-g'); g.innerHTML = await hojaPreview(m.id).catch(() => '');
  if (!g.isConnected) return; const sv = g.ownerSVGElement;
  try { const b = g.getBBox(); if (b.width && b.height) sv.setAttribute('viewBox', `${b.x - 20} ${b.y - 20} ${Math.max(b.width, 600) + 40} ${b.height + 40}`); else el.querySelector('.plan-prev').innerHTML = '<p class="mut pad">La nota está en blanco. Ábrela para escribir el plan.</p>'; } catch (_) {}
}
async function nuevoPlan() {
  await notasCol.init(); const sem = semNum(new Date()), l = lunes(), f = d => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
  const area = tags.list('areas').find(x => nrm(x.nombre).trim() === 'plan semanal') || tags.add('areas', 'Plan semanal', pickColor('areas'));
  const tab = gid(), m = { id: gid(), title: `Plan semanal · semana ${sem} (${f(l)} – ${f(new Date(l.getTime() + 6 * 864e5))})`, titleManual: true, tags: [area.id], tabs: [{ id: tab, name: 'Hoja 1' }], created: Date.now(), updated: Date.now(), text: '', files: [], valores: {} };
  await notasCol.put(m, { tabs: { [tab]: [] } }); location.hash = '#notas/' + m.id;
}

// quién cumple años ese día (arriba, en todas las pestañas); si nadie, el próximo
function renderCumple() {
  const el = $('#diaCum', root), k = section === 'hoy' ? dia : dkey(), hoy = k === dkey(), t = new Date(k + 'T00:00:00').getTime(), l = cumplesDe(t), y = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : a[0];
  el.hidden = !l.length && !hayCalendario(); el.classList.toggle('si', !!l.length); if (el.hidden) return;
  if (l.length) { el.innerHTML = `<span aria-hidden="true">🎂</span><span>${hoy ? 'Hoy' : esc(fmtDia(k))} ${l.length > 1 ? 'cumplen' : 'cumple'} años <b>${esc(y(l))}</b></span>`; return; }
  const p = proximoCumple(t), pk = p && dkey(new Date(p.d));
  el.innerHTML = `<span>${hoy ? 'Hoy nadie cumple años' : 'Nadie cumplía años este día'}${p && hoy ? ` · ${pk === addDays(k, 1) ? 'mañana' : esc(fmtDia(pk).toLowerCase())}: ${esc(y(p.nombres))}` : ''}</span>`;
}
function render() {
  if (!root) return;
  renderCumple();
  root.querySelectorAll('.fin-tab').forEach(b => b.classList.toggle('on', b.dataset.sec === section));
  $('#diaHoy', root).hidden = section !== 'hoy'; $('#diaTab', root).hidden = section !== 'lista'; $('#diaOT', root).hidden = section !== 'onething'; $('#diaPlan', root).hidden = section !== 'plan';
  if (drag) return badge();
  if (section === 'hoy') renderHoy(); else if (section === 'onething') renderOT(); else if (section === 'plan') renderPlan(); else tabla?.render();
  badge();
}
// número de pendientes de hoy en el icono del carril
function badge() {
  const b = document.querySelector('.mod[data-m="dia"]'); if (!b) return;
  const n = deHoy().filter(r => !hecho(r, dkey())).length;
  let s = b.querySelector('.bdg'); if (!s) { s = document.createElement('span'); s.className = 'bdg'; b.appendChild(s); }
  s.textContent = n; s.hidden = !n; b.title = n ? `Orden del día · ${n} pendiente${n > 1 ? 's' : ''}` : 'Orden del día · todo hecho';
}
// aviso a la hora de cada compromiso (una vez al día, en cualquier módulo de PABE)
function avisos() {
  const k = dkey(), now = ahoraMin(); let seen = {}; try { seen = JSON.parse(localStorage.getItem('pabe:dia:avisos') || '{}'); } catch (e) {}
  if (seen.d !== k) seen = { d: k, ids: [] };
  for (const r of deHoy(k)) {
    const m = minutos(r.hora); if (m == null || hecho(r, k) || seen.ids.includes(r.id) || now < m || now > m + 120) continue;
    seen.ids.push(r.id); flash('Es la hora: ' + r.nombre);
    try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('PABE · Orden del día', { body: r.nombre, icon: 'icon-180.png' }); } catch (e) {}
  }
  try { localStorage.setItem('pabe:dia:avisos', JSON.stringify(seen)); } catch (e) {}
  badge();
}

function buildTabla(el) {
  const tp = (id, nombre, sistema, extra = {}) => ({ id, nombre, tipo: 'tags', basica: true, sistema, get: r => r[id] || [], set: (r, v) => { r[id] = v; }, ...extra });
  return createTable(el, {
    key: 'dia-comp', newButton: false, defaultSort: { id: 'orden', dir: 1 }, newRow: 'Nuevo compromiso', empty: 'Escribe abajo lo que no quieres olvidar cada día.',
    defaultHidden: ['creado'],
    views: [{ id: 'all', nombre: 'Todos' }, { id: 'act', nombre: 'Activos', filter: r => r.activo !== false }, { id: 'uno', nombre: 'Solo un día', filter: r => unDia(r) }, { id: 'pause', nombre: 'En pausa', filter: r => r.activo === false }],
    props: () => [
      { id: 'nombre', nombre: 'Compromiso', tipo: 'title', basica: true, get: r => r.nombre, set: (r, v) => { r.nombre = v; } },
      { id: 'detalle', nombre: 'Detalle', tipo: 'text', basica: true, get: r => r.detalle, set: (r, v) => { r.detalle = v; } },
      { id: 'hora', nombre: 'Hora', tipo: 'text', basica: true, get: r => r.hora, set: (r, v) => { const m = minutos(v); r.hora = m == null ? String(v || '').trim() : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); } },
      tp('ambito', 'Ámbito', SYS_AMB),
      tp('frec', 'Frecuencia', SYS_FREC, { single: true, set: setFrec }),
      { id: 'fdia', nombre: 'Día (si es solo un día)', tipo: 'date', basica: true, get: r => unDia(r) ? r.fdia : '', set: (r, v) => { r.fdia = v ? String(v).slice(0, 10) : ''; } },
      { id: 'orden', nombre: 'Prioridad', tipo: 'number', basica: true, get: r => r.orden, set: (r, v) => { r.orden = v; } },
      { id: 'activo', nombre: 'Activo', tipo: 'check', basica: true, get: r => r.activo !== false, set: (r, v) => { r.activo = !!v; } },
      { id: 'hoy', nombre: 'Hecho hoy', tipo: 'check', basica: true, get: r => hecho(r, dkey()), set: (r, v) => { const h = { ...(r.hechos || {}) }, k = hk(r, dkey()); if (v) h[k] = true; else delete h[k]; r.hechos = h; } },
      { id: 'racha', nombre: 'Días seguidos', tipo: 'number', basica: true, readonly: true, get: r => racha(r) },
      { id: 'creado', nombre: 'Fecha de creación', tipo: 'date', basica: true, readonly: true, get: r => r.created },
    ],
    custom: () => col.cfg?.props || [],
    saveCustom: arr => col.setCfg({ ...(col.cfg || {}), props: arr }),
    rows: items, save,
    create: nombre => crear(nombre),
    remove: r => col.remove(r.id),
    duplicate: r => crear((r.nombre || '') + ' (copia)', { detalle: r.detalle, hora: r.hora, ambito: r.ambito, frec: r.frec, fdia: r.fdia, valores: r.valores }),
    rowActions: [{ label: 'Pausar / reactivar', run: r => { r.activo = r.activo === false; save(r); } }],
  });
}

export async function mount(el) {
  root = el;
  el.innerHTML = `<div class="fin dia">
   <header class="fin-head"><div class="fin-title"><h1>Orden del día</h1><nav class="fin-tabs"><a class="fin-tab" data-sec="plan" href="#dia/plan">Plan semanal</a><a class="fin-tab" data-sec="hoy" href="#dia/hoy">Hoy</a><a class="fin-tab" data-sec="lista" href="#dia/lista">Compromisos</a><a class="fin-tab" data-sec="onething" href="#dia/onething">One Thing</a></nav></div></header>
   <div class="dia-cum" id="diaCum" hidden></div><div class="dia-host" id="diaPlan" hidden></div><div class="dia-host" id="diaHoy"></div><div class="tb-host" id="diaTab" hidden></div><div class="dia-host" id="diaOT" hidden></div></div>`;
  if (!document.getElementById('diaEd')) { const ed = document.createElement('div'); ed.className = 'ed-back'; ed.id = 'diaEd'; ed.hidden = true; document.body.appendChild(ed); }
  await col.init(); await tags.init(); seedTags(); const gl = await loadHand(); if (!document.documentElement.classList.contains('mano-font')) loadHandFont(gl); // tu letra también al teclear
  // lo que viene de serie se crea después de traer lo de la nube (así no se duplica en cada dispositivo)
  if (!supa.signedIn) seedItems();
  else { const off = on('sync', s => { if (s.state === 'ok') { off(); seedItems(); render(); } }); if (sync.state === 'ok') { off(); seedItems(); } }
  tabla = buildTabla($('#diaTab', el));
  bindDrag($('#diaHoy', el)); bindInk(el);
  el.addEventListener('click', e => {
    if (e.target.closest('[data-plannew]')) { nuevoPlan(); return; }
    const s = e.target.closest('[data-sec]'); if (s) { if (!plainClick(e)) return; e.preventDefault(); return route(s.dataset.sec); }
    const o = e.target.closest('[data-ot]'); if (o) { if (!plainClick(e)) return; e.preventDefault(); return route('onething/' + o.dataset.ot); }
    if (e.target.closest('[data-hist]')) { const v = e.target.closest('[data-hist]').dataset.hist; verHist = v === '' ? null : +v; return render(); }
    if (e.target.closest('[data-hoja]')) return abrirHoja(ot(otTab));
    if (e.target.closest('[data-otact="nueva"]')) return nuevaVersion();
    if (e.target.closest('[data-otact="restaurar"]')) return restaurarVersion();
    const gy = e.target.closest('[data-gpsy]'); if (gy) { if (!plainClick(e)) return; e.preventDefault(); return route('onething/gps/' + gy.dataset.gpsy); }
    const m4 = e.target.closest('[data-m411]'); if (m4) { if (!plainClick(e)) return; e.preventDefault(); return route('onething/411/' + m4.dataset.m411); }
    const m4n = e.target.closest('[data-m411new]'); if (m4n) { const o = crear411(m4n.dataset.m411new); if (o) { flash('4-1-1 de ' + fmtMes(p411(o)) + ' creado: los objetivos anuales vienen del mes anterior.'); route('onething/411/' + p411(o)); } return; }
    const gn = e.target.closest('[data-gpsnew]'); if (gn) { const o = crearGPS(gn.dataset.gpsnew); if (o) { flash('GPS ' + gpsAnio(o) + ' creado. Toca cada campo para escribirlo.'); route('onething/gps/' + gpsAnio(o)); } return; }
    const ed = e.target.closest('[data-edit]'); if (ed) { if (lastPen || Date.now() - inkTs < 900 || e.target.closest('.ot-ta')) return; return typeStart(ed); } // dedo o ratón: cursor ahí mismo · lápiz: se escribe a mano encima
    if (e.target.closest('[data-once]')) { addMode = ({ dia: 'sem', sem: 'hoy', hoy: 'dia' })[addMode]; render(); return $('#diaNew', el)?.focus(); }
    const d = e.target.closest('[data-d]'); if (d) { dia = d.dataset.d === '0' ? dkey() : addDays(dia, +d.dataset.d); if (dia > dkey()) dia = dkey(); return render(); }
    const t = e.target.closest('[data-t]'); if (t && !justDragged) { const r = col.index.get(t.closest('[data-id]').dataset.id); if (r) { const v = !hecho(r, dia); marcar(r, dia, v); if (v && deHoy(dia).every(x => hecho(x, dia))) flash('Todo cumplido. Bien hecho.'); } }
  });
  el.addEventListener('pointerdown', e => { lastPen = e.pointerType === 'pen'; }, true);
  el.addEventListener('keydown', e => { const ed = e.target.closest?.('[data-edit]'); if (ed && !e.target.closest('.ot-ta') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); typeStart(ed); } });
  el.addEventListener('submit', e => { e.preventDefault(); const i = $('#diaNew', el), v = i.value.trim(); if (!v) return; crear(v, addMode === 'hoy' ? { frec: ['solohoy'], fdia: dia } : addMode === 'sem' ? { frec: ['semanal'] } : {}); i.value = ''; render(); $('#diaNew', el)?.focus(); });
  on('change', d => { if (d.col === 'dia' && !typing) render(); }); // mientras tecleas no se repinta (se perdería el cursor)
  let planT; on('change', d => { if (d.col === 'notas' && section === 'plan' && root?.isConnected) { clearTimeout(planT); planT = setTimeout(renderPlan, 400); } });
  on('remote', d => { if (d.col === 'dia') render(); });
  on('cfg', d => { if (d.col === 'dia') render(); });
  on('tags', () => render());
  addEventListener('pabe:cal', renderCumple); on('ui', d => { if (d?.key === 'cal-fechas') renderCumple(); });
  onHand(() => render());
  // al cambiar el ancho (girar la tablet, ventana), la letra se recoloca
  let rw = 0; new ResizeObserver(() => { const w = el.clientWidth; if (Math.abs(w - rw) > 20) { rw = w; if (section !== 'lista') render(); } }).observe(el);
  setInterval(avisos, 60000); setTimeout(avisos, 4000);
  addEventListener('visibilitychange', () => { if (!document.hidden) { if (dia < dkey() && section === 'hoy' && dia === addDays(dkey(), -1)) dia = dkey(); render(); avisos(); } });
  render();
}
export function enter() { dia = dkey(); render(); }
// #dia/hoy · #dia/lista · #dia/onething/411[/AAAA-MM] · #dia/onething/gps[/AAAA] · #dia/onething/someday · #dia/nuevo
export function route(sub) {
  if (sub === 'nuevo') { section = 'hoy'; render(); setTimeout(() => $('#diaNew', root)?.focus(), 50); return; }
  const [s, t, y] = String(sub).split('/');
  if (!['hoy', 'lista', 'onething', 'plan'].includes(s)) return;
  section = s; if (s === 'onething' && OT[t]) { if (otTab !== t) verHist = null; otTab = t; }
  if (s === 'onething' && t === 'gps' && y && gpsDe(+y)) { if (gpsYear !== +y) verHist = null; gpsYear = +y; }
  if (s === 'onething' && t === '411' && y && de411(y)) { if (mes411 !== y) verHist = null; mes411 = y; }
  render();
  if (location.hash.startsWith('#dia')) history.replaceState(null, '', '#dia/' + (s === 'onething' ? 'onething/' + otTab + (otTab === 'gps' ? '/' + gpsSel() : otTab === '411' ? '/' + sel411() : '') : s));
}
export function newItem() { route('nuevo'); }
export function leave() {}

/* ---------- herramientas para el asistente ---------- */
const desc = (r, k = dkey()) => ({ id: r.id, compromiso: r.nombre, detalle: r.detalle || '', hora: r.hora || '', ambito: (r.ambito || []).map(id => tagN(SYS_AMB, id)), frecuencia: tagN(SYS_FREC, (r.frec || [])[0] || 'diario'), dia_unico: unDia(r) ? r.fdia : undefined, activo: r.activo !== false, prioridad: +r.orden || null, hecho: hecho(r, k), dias_seguidos: racha(r) });
const buscar = q => { const w = nrm(q); return items().find(r => r.id === q) || items().find(r => nrm(r.nombre) === w) || items().find(r => nrm(r.nombre).includes(w)); };
const frecId = n => ({ 'todos los dias': 'diario', 'lunes a viernes': 'laborables', 'fines de semana': 'finde', 'solo hoy': 'solohoy', semanal: 'semanal', semanales: 'semanal', 'una vez por semana': 'semanal' }[nrm(n)] || ensureFrec(n));
const otPlano = o => { const { historial, ...d } = o; return { ...d, versiones_anteriores: (historial || []).map(h => h.fecha) }; };
export const agentDef = {
  nombre: 'Orden del día',
  context: () => { const l = deHoy(), d = l.filter(r => hecho(r, dkey())).length; return `Hoy cumplen años: ${cumplesDe(Date.now()).join(', ') || 'nadie que sepa el calendario'}. Sección: ${section === 'onething' ? 'One Thing (' + otTab + ')' : section}. Orden del día de hoy: ${d} de ${l.length} cumplidos. Pendientes por prioridad: ${l.filter(r => !hecho(r, dkey())).map(r => r.nombre + (r.hora ? ' (' + r.hora + ')' : '')).join('; ') || 'ninguno'}. En la pestaña One Thing están su 4-1-1, el GPS y su Someday Letter (herramienta ver_one_thing).`; },
  tools: [
    { name: 'ver_orden_del_dia', label: 'Mirando el orden del día', description: 'Lista los compromisos y hábitos importantes de Patrick para un día (por defecto hoy), por prioridad, con si están hechos y los días seguidos.',
      input_schema: { type: 'object', properties: { fecha: { type: 'string', description: 'AAAA-MM-DD; por defecto hoy' }, todos: { type: 'boolean', description: 'true = incluir los que no tocan ese día o están en pausa' } } },
      run: ({ fecha, todos }) => { const k = fecha || dkey(); const l = todos ? ordenar(items()) : deHoy(k); return { fecha: k, cumplidos: l.filter(r => hecho(r, k)).length, total: l.length, compromisos: l.map(r => desc(r, k)) }; } },
    { name: 'marcar_hecho', label: 'Marcando el compromiso', description: 'Marca (o desmarca) un compromiso como hecho en un día.',
      input_schema: { type: 'object', properties: { compromiso: { type: 'string', description: 'nombre o id' }, hecho: { type: 'boolean', description: 'por defecto true' }, fecha: { type: 'string', description: 'AAAA-MM-DD; por defecto hoy' } }, required: ['compromiso'] },
      run: ({ compromiso, hecho: h = true, fecha }) => { const r = buscar(compromiso); if (!r) return { error: 'No encuentro ese compromiso' }; marcar(r, fecha || dkey(), h); return { ok: true, compromiso: desc(r, fecha || dkey()) }; } },
    { name: 'crear_compromiso', label: 'Añadiendo al orden del día', description: 'Añade un hábito o compromiso importante. Ámbito por nombre (Familia, Descanso, Salud, Trabajo, Yo u otro nuevo). Frecuencia: Todos los días, Lunes a viernes, Fines de semana, Solo hoy, o una nueva con días («Lunes y jueves»). Con «Solo hoy» se puede indicar el día.',
      input_schema: { type: 'object', properties: { nombre: { type: 'string' }, detalle: { type: 'string' }, hora: { type: 'string', description: 'HH:MM, opcional: a esa hora PABE avisa' }, ambito: { type: 'string' }, frecuencia: { type: 'string' }, dia: { type: 'string', description: 'AAAA-MM-DD, solo para compromisos de un día' } }, required: ['nombre'] },
      run: i => { const r = crear(i.nombre, { detalle: i.detalle || '', hora: i.hora || '', ambito: i.ambito ? [ensureAmb(i.ambito)] : [], frec: [i.frecuencia ? frecId(i.frecuencia) : 'diario'], fdia: i.dia || '' }); return { ok: true, compromiso: desc(r) }; } },
    { name: 'cambiar_compromiso', label: 'Cambiando el compromiso', description: 'Cambia nombre, detalle, hora, ámbito, frecuencia, prioridad (1 = la más importante) o lo pausa/reactiva. No borra.',
      input_schema: { type: 'object', properties: { compromiso: { type: 'string', description: 'nombre o id actual' }, nombre: { type: 'string' }, detalle: { type: 'string' }, hora: { type: 'string' }, ambito: { type: 'string' }, frecuencia: { type: 'string' }, prioridad: { type: 'number' }, activo: { type: 'boolean' } }, required: ['compromiso'] },
      run: i => {
        const r = buscar(i.compromiso); if (!r) return { error: 'No encuentro ese compromiso' };
        for (const k of ['nombre', 'detalle', 'hora', 'activo']) if (i[k] !== undefined) r[k] = i[k];
        if (i.ambito) r.ambito = [ensureAmb(i.ambito)]; if (i.frecuencia) setFrec(r, [frecId(i.frecuencia)]); save(r);
        if (i.prioridad) { const ids = ordenar(items()).map(x => x.id).filter(id => id !== r.id); ids.splice(Math.max(0, i.prioridad - 1), 0, r.id); reordenar(ids); }
        return { ok: true, compromiso: desc(r) };
      } },
    { name: 'ver_one_thing', label: 'Leyendo tu One Thing', description: 'Devuelve el 4-1-1 (uno por mes; por defecto el del mes en curso) (objetivos anuales, del mes y semanales, personal y negocio), el GPS (uno por año: goal, 3 prioridades con 5 estrategias; por defecto el del año en curso) y la Someday Letter de Patrick.',
      input_schema: { type: 'object', properties: { anio_gps: { type: 'number', description: 'Año del GPS; por defecto el del año en curso (o el elegido en pantalla)' }, mes_411: { type: 'string', description: 'AAAA-MM; por defecto el mes en curso (o el elegido en pantalla)' } } },
      run: ({ anio_gps, mes_411 } = {}) => { const g = anio_gps ? gpsDe(anio_gps) : ot('gps'), m = mes_411 ? de411(mes_411) : ot('411'); return { '411': m ? otPlano(m) : { error: 'No hay 4-1-1 de ' + mes_411 }, meses_411: l411().map(p411), gps: g ? otPlano(g) : { error: 'No hay GPS de ' + anio_gps }, gps_anios: gpsAnios(), someday: otPlano(ot('someday') || {}) }; } },
    { name: 'cambiar_one_thing', label: 'Actualizando tu One Thing', description: 'Cambia un campo de una hoja One Thing. hoja: 411 | gps | someday. campo (ruta): 411 → «anual.per.0», «anual.neg.2», «mes.per.1», «sem.0.neg.2» (semana 1-4 = 0-3), «core» (valores); gps → «goal», «p.0.t» (prioridad 1), «p.1.s.3» (estrategia 4 de la prioridad 2); someday → «texto». El GPS es uno por año (anio_gps) y el 4-1-1 uno por mes (mes_411, AAAA-MM); si no existe, se crea. Antes de cambiar mucho, propón guardar una versión.',
      input_schema: { type: 'object', properties: { hoja: { type: 'string', enum: ['411', 'gps', 'someday'] }, campo: { type: 'string' }, texto: { type: 'string' }, anio_gps: { type: 'number' }, mes_411: { type: 'string' }, guardar_version_antes: { type: 'boolean' } }, required: ['hoja', 'campo', 'texto'] },
      run: ({ hoja, campo, texto, anio_gps, mes_411, guardar_version_antes }) => {
        const gy0 = gpsYear, m0 = mes411; if (hoja === 'gps' && anio_gps) { if (!gpsDe(anio_gps) && !crearGPS(anio_gps)) return { error: 'Año de GPS no válido: ' + anio_gps }; gpsYear = +anio_gps; }
        if (hoja === '411' && mes_411) { if (!de411(mes_411) && !crear411(mes_411)) { gpsYear = gy0; return { error: 'Mes de 4-1-1 no válido (AAAA-MM): ' + mes_411 }; } mes411 = mes_411; }
        const o = ot(hoja); if (!o) { gpsYear = gy0; mes411 = m0; return { error: 'No existe esa hoja' }; }
        if (guardar_version_antes) { const t = otTab; otTab = hoja; nuevaVersion(); otTab = t; }
        gpsYear = gy0; mes411 = m0;
        setP(o, campo, texto); if (hoja === '411') o.actualizado = dkey(); save(o); return { ok: true, hoja, campo, texto };
      } },
  ]
};
