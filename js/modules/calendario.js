import { plainClick } from '../ui.js';
// Módulo Calendario: tu Google Calendar dentro de PABE (día, 5 días lun–vie, semana, mes y Tabla PABE). Lo que cambies aquí se guarda en Google Calendar y al revés.
// Las propiedades propias de PABE (etiquetas, columnas nuevas) se guardan en el Drive: 06 PABE OS/Calendario/_datos2.
import { gcal } from '../gcal.js';
import { collection, tags, kv, on, uiPrefs, sync } from '../store.js';
import { supa } from '../supa.js';
import { createTable, pickColor, tagChip } from '../tabla.js';
import { col as espCol, seedEsp, cargaCatalogo, espMarks, espDiaHTML, espLista, filtroHTML, filtroClick } from '../espectaculos.js';

const col = collection('calendario');
const SYS = 'calendario';
const TZ = 'Europe/Madrid';
const EMPRESA = 'patrick@ishomesstudio.com';
const DAY = 864e5;
// Alto de cada hora. Por defecto se ajusta para que quepa todo el horario con eventos de la semana sin desplazar;
// pellizcando con dos dedos (o Ctrl + rueda / pellizco en el trackpad) se agranda para leer el detalle.
let hpx = 48, zoomed = false;
const HMIN = 20, HMAX = 140;
const EVCOL = { 1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26', 6: '#f4511e', 7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000' };
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nrm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const gid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const ymd = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const hm = d => { d = new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const day0 = d => { d = new Date(d); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const weekStart = t => { const d = new Date(day0(t)); const w = (d.getDay() + 6) % 7; return addDays(d.getTime(), -w); };
const F = (o) => new Intl.DateTimeFormat('es-ES', o);
const fMonth = F({ month: 'long', year: 'numeric' }), fDayLong = F({ weekday: 'long', day: 'numeric', month: 'long' }), fWd = F({ weekday: 'short' }), fShort = F({ day: 'numeric', month: 'short' });
const L = { get(k, d) { try { const v = localStorage.getItem('pabe:cal:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('pabe:cal:' + k, JSON.stringify(v)); } catch (e) {} } };

let root, toast, table, refreshT;
let view = L.get('view', innerWidth < 700 ? 'dia' : 'semana');
let cursor = day0(Date.now());
let cals = [];                 // [{id, nombre, color, rol, on, primary}]
let events = new Map();        // key → evento normalizado
let state = 'off', stateMsg = '', needShare = false, loading = false;
let editing = null;            // evento en el editor

/* =================== datos =================== */
const metaId = key => key.replace(/[^a-zA-Z0-9]/g, '_');
const calOf = id => cals.find(c => c.id === id);
const writable = c => c && (c.rol === 'owner' || c.rol === 'writer');
const calName = c => c ? (c.primary ? 'Personal' : c.id === EMPRESA ? 'I&S Homes' : c.nombre) : '';

function norm(e, calId) {
  const allDay = !!e.start?.date;
  const s = allDay ? parseDay(e.start.date) : new Date(e.start?.dateTime).getTime();
  const en = allDay ? parseDay(e.end.date) : new Date(e.end?.dateTime || e.start?.dateTime).getTime();
  return { key: calId + '|' + e.id, id: e.id, calId, title: e.summary || '(Sin título)', allDay, start: s, end: Math.max(en, s), loc: e.location || '', desc: e.description || '', colorId: e.colorId || '', recurring: !!e.recurringEventId, serie: e.recurringEventId || '', cumple: e.eventType === 'birthday' && /^(birthday|self)$/.test(e.birthdayProperties?.type || 'birthday'), link: e.htmlLink || '', updated: e.updated };
}
const colorOf = ev => EVCOL[ev.colorId] || calOf(ev.calId)?.color || '#3e63dd';
const visibleEvents = () => [...events.values()].filter(e => calOf(e.calId)?.on !== false);
const inRange = (e, a, b) => e.start < b && (e.end > a || (e.end === e.start && e.start >= a));

async function persist() { await kv.set('cal:events', [...events.values()]); await kv.set('cal:cals', cals); }

async function loadCals() {
  const items = await gcal.calendars();
  const prev = Object.fromEntries(cals.map(c => [c.id, c.on]));
  if (!items.some(c => c.id === EMPRESA) && !L.get('triedEmpresa', false)) {
    try { await gcal.addCalendar(EMPRESA); return loadCals(); } catch (e) { needShare = true; L.set('triedEmpresa', true); }
  }
  needShare = !items.some(c => c.id === EMPRESA);
  cals = items.filter(c => !c.deleted).map(c => ({ id: c.id, nombre: c.summaryOverride || c.summary || c.id, color: c.backgroundColor || '#3e63dd', rol: c.accessRole, primary: !!c.primary, on: c.id in prev ? prev[c.id] : (c.primary || c.id === EMPRESA || /holiday/.test(c.id) || c.selected !== false) }));
  cals.sort((a, b) => (b.primary - a.primary) || ((b.id === EMPRESA) - (a.id === EMPRESA)) || a.nombre.localeCompare(b.nombre));
}

// Trae de Google los eventos de [a, b) de todos los calendarios activos
let lastFetch = 0;
async function fetchRange(a, b) {
  if (!gcal.ready) return;
  lastFetch = Date.now();
  loading = true; paintState();
  try {
    if (!cals.length) await loadCals();
    const on = cals.filter(c => c.on);
    const res = await Promise.all(on.map(c => gcal.events(c.id, a, b).then(items => ({ c, items })).catch(e => ({ c, err: e }))));
    for (const { c, items, err } of res) {
      if (err) { if (err.code === 'auth') throw err; continue; }
      for (const [k, e] of events) if (e.calId === c.id && !k.startsWith('tmp:') && inRange(e, a, b)) events.delete(k);
      for (const it of items) if (it.status !== 'cancelled') { const n = norm(it, c.id); events.set(n.key, n); }
    }
    // no acumular años de eventos en el dispositivo
    const lo = addDays(Date.now(), -400), hi = addDays(Date.now(), 800);
    for (const [k, e] of events) if (e.end < lo || e.start > hi) events.delete(k);
    await persist(); state = 'ok'; stateMsg = '';
  } catch (e) {
    console.error(e);
    state = e.code === 'auth' ? 'auth' : 'error';
    stateMsg = e.code === 403 && /accessNotConfigured|has not been used|disabled/i.test(e.body || '') ? 'Falta activar la API de Google Calendar' : e.code === 403 ? 'Sin permiso en Google Calendar' : navigator.onLine === false ? 'Sin conexión' : 'No se pudo leer el calendario';
  }
  loading = false; render(); dispatchEvent(new Event('pabe:cal'));
  if (state === 'ok') { traeCumples(); etiquetaCumples(); }
}
function viewRange() {
  if (view === 'dia') return [cursor, addDays(cursor, 1)];
  if (view === 'semana') { const a = weekStart(cursor); return [a, addDays(a, 7)]; }
  if (view === 'laboral') { const a = weekStart(cursor); return [a, addDays(a, 5)]; }
  if (view === 'anio') { const y = new Date(cursor).getFullYear(); return [new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime()]; }
  if (view === 'mes') { const d = new Date(cursor); const first = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); const a = weekStart(first); return [a, addDays(a, 42)]; }
  return tableRange();
}
const tableRange = () => [addDays(day0(Date.now()), -60), addDays(day0(Date.now()), 180)];
function refresh() {
  const [a, b] = viewRange(), [ta, tb] = tableRange();
  return fetchRange(Math.min(a, ta), Math.max(b, tb));
}

/* =================== escribir en Google =================== */
function body(f, isNew) {
  const b = { summary: f.title, location: f.loc || '', description: f.desc || '' };
  if (f.colorId || !isNew) b.colorId = f.colorId || null; // null = volver al color del calendario
  if (f.allDay) { b.start = { date: ymd(f.start), dateTime: null }; b.end = { date: ymd(Math.max(f.end, addDays(f.start, 1))), dateTime: null }; }
  else { b.start = { dateTime: new Date(f.start).toISOString(), timeZone: TZ, date: null }; b.end = { dateTime: new Date(Math.max(f.end, f.start + 15 * 6e4)).toISOString(), timeZone: TZ, date: null }; }
  return b;
}
// a Google solo se le manda lo que cambia (así, por ejemplo, se puede cambiar el color de un cumpleaños de Contactos)
function cambios(antes, despues) {
  const out = {}, dist = k => JSON.stringify(antes[k] ?? null) !== JSON.stringify(despues[k] ?? null);
  for (const k of Object.keys(despues)) if (dist(k)) out[k] = despues[k];
  if (out.start || out.end || out.recurrence) { out.start = despues.start; out.end = despues.end; }
  return out;
}
/* ---------- deshacer / rehacer: cada cambio en Google se puede volver atrás (crear, cambiar, mover, borrar) ---------- */
let undoS = [], redoS = [], replaying = false;
const strip = e => { const { key, id, ...r } = e; return r; };
function record(op) { if (replaying) return; undoS.push(op); if (undoS.length > 40) undoS.shift(); redoS = []; paintUndo(); }
function paintUndo() { const u = root?.querySelector('[data-a="undo"]'), r = root?.querySelector('[data-a="redo"]'); if (u) u.disabled = !undoS.length; if (r) r.disabled = !redoS.length; }
// aplica un paso: «hacia» = el estado al que hay que llevar el evento (null = que no exista); «ref» = el evento tal como está ahora
async function aplicar(ref, hacia) {
  const cur = ref && (events.get(ref.key) || [...events.values()].find(e => e.id === ref.id));
  if (!hacia) { if (cur) await deleteEvent(cur); return null; }
  if (cur) return saveEvent({ ...hacia, key: cur.key, id: cur.id, calId: hacia.calId });
  return saveEvent({ ...strip(hacia), key: null, id: null }); // estaba borrado: se vuelve a crear
}
async function stepUndo(dir) {
  const from = dir < 0 ? undoS : redoS, to = dir < 0 ? redoS : undoS, op = from.pop(); if (!op) return flash(dir < 0 ? 'Nada que deshacer' : 'Nada que rehacer');
  if (op.pasos) { // cambios en un evento periódico entero
    try { await darPasos(op.pasos, dir); to.push(op); flash(dir < 0 ? 'Deshecho' : 'Rehecho'); } catch (e) { from.push(op); flash('No se pudo ' + (dir < 0 ? 'deshacer' : 'rehacer')); }
    paintUndo(); return;
  }
  replaying = true;
  try { const target = dir < 0 ? op.antes : op.despues, now = dir < 0 ? op.despues : op.antes; const res = await aplicar(now, target); if (dir < 0) op.antes = res; else op.despues = res; to.push(op); /* res = el evento ya cambiado (con su id nuevo si se volvió a crear) */ flash(dir < 0 ? 'Deshecho' : 'Rehecho'); }
  catch (e) { from.push(op); }
  finally { replaying = false; paintUndo(); }
}
async function saveEvent(f) { // f: evento normalizado (con key si existe)
  const isNew = !f.id || f.key?.startsWith('tmp:');
  const prev = f.key && events.get(f.key);
  const tmpKey = isNew ? (f.key || 'tmp:' + gid()) : f.key;
  events.set(tmpKey, { ...f, key: tmpKey }); render();
  try {
    let out, calId = f.calId;
    if (isNew) out = await gcal.insert(calId, body(f, true));
    else {
      if (prev && prev.calId !== f.calId) { await gcal.move(prev.calId, f.id, f.calId); }
      out = await gcal.patch(calId, f.id, prev ? cambios(body(prev), body(f)) : body(f));
    }
    const n = norm(out, calId);
    events.delete(tmpKey); if (prev && prev.key !== n.key) events.delete(prev.key);
    events.set(n.key, n);
    if (tmpKey !== n.key) { const m = col.index.get(metaId(tmpKey)); if (m) { await col.put({ ...m, id: metaId(n.key), key: n.key }); await col.remove(metaId(tmpKey)); } }
    await persist(); render(); record({ antes: isNew ? null : prev || null, despues: n }); return n;
  } catch (e) {
    if (prev) events.set(prev.key, prev); else events.delete(tmpKey);
    render(); flash(e.code === 'auth' ? 'Vuelve a conectar Google Calendar' : e.code === 403 ? 'No tienes permiso para cambiar ese calendario' : 'No se pudo guardar en Google Calendar'); throw e;
  }
}
async function deleteEvent(ev) {
  events.delete(ev.key); render();
  try { await gcal.remove(ev.calId, ev.id); await persist(); record({ antes: ev, despues: null }); if (!replaying) flash('Evento eliminado · ↶ para deshacer'); }
  catch (e) { events.set(ev.key, ev); render(); flash('No se pudo eliminar'); }
}

/* =================== eventos que se repiten =================== */
// Un evento periódico es uno solo en Google (la «serie») con su regla; cada día que se ve es una repetición suya.
// Las horas se calculan en la hora del propio evento (w = hora de pared en ms), para que no se muevan con el cambio de hora ni estando de viaje.
const AQUI = Intl.DateTimeFormat().resolvedOptions().timeZone || TZ;
const DIAS2 = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], LAB = ['MO', 'TU', 'WE', 'TH', 'FR'];
const REPS = [['', 'No se repite'], ['dia', 'Cada día'], ['lab', 'De lunes a viernes'], ['sem', 'Cada semana'], ['sem2', 'Cada 2 semanas'], ['mes', 'Cada mes'], ['anio', 'Cada año']];
const pared = (t, tz) => Date.parse(new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(t).replace(' ', 'T') + 'Z');
const paredDe = (t, allDay, tz) => pared(t, allDay ? AQUI : tz);
const isoW = w => new Date(w).toISOString().slice(0, 19);
const basico = t => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
const aGoogle = (w, allDay, tz) => allDay ? { date: isoW(w).slice(0, 10), dateTime: null, timeZone: null } : { dateTime: isoW(w), timeZone: tz, date: null };
// regla de Google → { f: tipo de REPS u 'otra', dias, hasta (AAAA-MM-DD) }
function leeRegla(rec, start) {
  const l = (rec || []).find(x => /^RRULE:/i.test(x)); if (!l) return { f: rec?.length ? 'otra' : '', dias: [], hasta: '' };
  const P = Object.fromEntries(l.slice(6).toUpperCase().split(';').filter(Boolean).map(x => x.split('='))), n = +(P.INTERVAL || 1);
  const u = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)Z)?$/.exec(P.UNTIL || ''), hasta = u ? (u[4] ? ymd(Date.UTC(+u[1], u[2] - 1, +u[3], +u[4], +u[5], +u[6])) : `${u[1]}-${u[2]}-${u[3]}`) : '';
  const dias = P.BYDAY ? P.BYDAY.split(',') : [], raro = Object.keys(P).some(k => !['FREQ', 'INTERVAL', 'BYDAY', 'UNTIL', 'WKST'].includes(k)) || (rec || []).filter(x => /^R(RULE|DATE)/i.test(x)).length > 1 || dias.some(d => !DIAS2.includes(d));
  let f = 'otra';
  if (!raro) {
    if (P.FREQ === 'DAILY' && n === 1 && !dias.length) f = 'dia';
    else if (P.FREQ === 'WEEKLY' && n <= 2) f = n === 2 ? 'sem2' : dias.length === 5 && LAB.every(d => dias.includes(d)) ? 'lab' : 'sem';
    else if (P.FREQ === 'MONTHLY' && n === 1 && !dias.length) f = 'mes';
    else if (P.FREQ === 'YEARLY' && n === 1 && !dias.length) f = 'anio';
  }
  return { f, dias: dias.length ? dias : [DIAS2[new Date(start).getDay()]], hasta };
}
const hastaG = (hasta, allDay) => allDay ? hasta.replace(/-/g, '') : basico(addDays(parseDay(hasta), 1) - 1000);
// lo elegido en el editor → regla de Google (null = no se repite). «otra» conserva la regla que tenía.
function haceRegla({ f, dias, hasta }, allDay, rec) {
  if (!f) return null;
  if (f === 'otra') { const h = leeRegla(rec, Date.now()).hasta; return rec.map(x => /^RRULE:/i.test(x) && h ? x.replace(/UNTIL=[^;]+/i, 'UNTIL=' + hastaG(h, allDay)) : x); }
  const D = f === 'lab' ? LAB : DIAS2.filter(d => dias.includes(d));
  const r = { dia: 'FREQ=DAILY', lab: 'FREQ=WEEKLY', sem: 'FREQ=WEEKLY', sem2: 'FREQ=WEEKLY;INTERVAL=2', mes: 'FREQ=MONTHLY', anio: 'FREQ=YEARLY' }[f];
  return ['RRULE:' + r + (/^(lab|sem)/.test(f) && D.length ? ';BYDAY=' + D.join(',') : '') + (hasta ? ';UNTIL=' + hastaG(hasta, allDay) : '')];
}
const diasDe = rep => rep.f === 'lab' ? LAB : /^sem/.test(rep.f) ? rep.dias : [];
// si el día elegido no es de los que tocan, empieza en el siguiente que sí
function alinea(w, rep) { const D = diasDe(rep); for (let i = 0; D.length && i < 7 && !D.includes(DIAS2[new Date(w).getUTCDay()]); i++) w += DAY; return w; }

// Cada cambio son uno o más pasos { ref, antes, despues }; se pueden deshacer y rehacer. «ref» sigue al evento aunque se vuelva a crear con otro id.
const refs = new Map();
const refDe = (calId, id) => { if (!refs.has(id)) refs.set(id, { calId, id }); return refs.get(id); };
const foto = (m, calId) => ({ calId, extra: { reminders: m.reminders, attendees: m.attendees, visibility: m.visibility, transparency: m.transparency }, body: { summary: m.summary || '', location: m.location || '', description: m.description || '', colorId: m.colorId || null, start: { date: null, dateTime: null, timeZone: null, ...m.start }, end: { date: null, dateTime: null, timeZone: null, ...m.end }, recurrence: m.recurrence || null } });
const sinNulos = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null).map(([k, v]) => [k, k === 'start' || k === 'end' ? sinNulos(v) : v]));
async function unPaso(ref, de, a) {
  if (!a) { if (ref.id) await gcal.remove(ref.calId, ref.id); ref.id = null; return; }
  if (!ref.id) { const o = await gcal.insert(a.calId, sinNulos({ ...a.extra, ...a.body })); ref.id = o.id; ref.calId = a.calId; refs.set(o.id, ref); return; }
  if (ref.calId !== a.calId) { await gcal.move(ref.calId, ref.id, a.calId); ref.calId = a.calId; }
  const c = de ? cambios(de.body, a.body) : a.body; if (Object.keys(c).length) await gcal.patch(ref.calId, ref.id, c);
}
async function darPasos(pasos, dir) {
  const l = dir < 0 ? [...pasos].reverse() : pasos, hechos = [], ids = new Set(pasos.map(p => p.ref.id));
  try { for (const p of l) { await (dir < 0 ? unPaso(p.ref, p.despues, p.antes) : unPaso(p.ref, p.antes, p.despues)); hechos.push(p); } }
  catch (e) { // si algo falla a medias, se deja como estaba
    for (const p of hechos.reverse()) try { await (dir < 0 ? unPaso(p.ref, p.antes, p.despues) : unPaso(p.ref, p.despues, p.antes)); } catch (_) {}
    throw e;
  }
  pasos.forEach(p => ids.add(p.ref.id));
  for (const [k, e] of events) if (ids.has(e.id) || (e.serie && ids.has(e.serie))) events.delete(k);
  await refresh();
}
const claveSerie = (calId, id) => calId + '|' + id;
// parte una serie: la de siempre termina justo antes de esta repetición. Devuelve null si es la primera (= toda la serie)
async function corte(ev, m) {
  const inst = await gcal.get(ev.calId, ev.id), o = inst.originalStartTime || inst.start, t = o.date ? parseDay(o.date) : new Date(o.dateTime).getTime();
  if (t <= (m.start.date ? parseDay(m.start.date) : new Date(m.start.dateTime).getTime())) return null;
  const fin = o.date ? ymd(addDays(t, -1)).replace(/-/g, '') : basico(t - 1000);
  const rec = (m.recurrence || []).map(x => /^RRULE:/i.test(x) ? x.replace(/;?(UNTIL|COUNT)=[^;]+/gi, '').replace(/^RRULE:;/i, 'RRULE:') + ';UNTIL=' + fin : x);
  return { t: o.date ? Date.parse(o.date) : t, rec };
}
const falloSerie = e => flash(e.code === 'auth' ? 'Vuelve a conectar Google Calendar' : e.code === 403 ? 'No tienes permiso para cambiar ese calendario' : 'No se pudo guardar en Google Calendar');
// ev = como estaba · f = como queda · rep = repetición elegida · alcance: 'todos' | 'siguientes'. Devuelve la clave de la serie
async function guardarSerie(ev, f, rep, alcance) {
  flash('Guardando…');
  try {
    const pasos = [], nuevo = !ev.id, m = nuevo ? null : await gcal.get(ev.calId, ev.serie || ev.id), antes = m && foto(m, ev.calId);
    const tz = m?.start?.timeZone || AQUI, W = (t, ad) => paredDe(t, ad, tz);
    const largo = W(f.end, f.allDay) - W(f.start, f.allDay);
    const horas = w => ({ start: aGoogle(f.allDay ? Math.floor(w / DAY) * DAY : w, f.allDay, tz), end: aGoogle((f.allDay ? Math.floor(w / DAY) * DAY : w) + largo, f.allDay, tz) });
    const base = { summary: f.title, location: f.loc || '', description: f.desc || '', colorId: f.colorId || null };
    let c = null, ref;
    if (ev.serie && alcance === 'siguientes') c = await corte(ev, m);
    if (nuevo || !ev.serie || c) {
      let rec = haceRegla(rep, f.allDay, m?.recurrence);
      if (c && rep.f === 'otra') { const n = /COUNT=(\d+)/i.exec(rec.join()); if (n) { const q = Math.max(1, n[1] - await gcal.vecesAntes(ev.calId, m.id, c.t)); rec = rec.map(x => x.replace(/COUNT=\d+/i, 'COUNT=' + q)); } }
      const despues = { calId: f.calId, extra: antes?.extra, body: { ...base, ...horas(alinea(W(f.start, f.allDay), rep)), recurrence: rec } };
      if (c || nuevo) { ref = { calId: f.calId, id: null }; pasos.push({ ref, antes: null, despues }); }
      else { ref = refDe(ev.calId, m.id); pasos.push({ ref, antes, despues }); }
      if (c) pasos.push({ ref: refDe(ev.calId, m.id), antes, despues: { ...antes, body: { ...antes.body, recurrence: c.rec } } });
    } else { // toda la serie: solo lo que se ha cambiado
      const b = { ...antes.body };
      if (f.title !== ev.title) b.summary = f.title; if (f.loc !== ev.loc) b.location = f.loc; if (f.desc !== ev.desc) b.description = f.desc; if ((f.colorId || '') !== (ev.colorId || '')) b.colorId = f.colorId || null;
      if (!rep.f) Object.assign(b, horas(W(f.start, f.allDay)), { recurrence: null }); // deja de repetirse: queda solo este día
      else {
        const mAD = !!m.start.date, w0 = mAD ? Date.parse(m.start.date + 'T00:00:00Z') : pared(new Date(m.start.dateTime), tz);
        let d = W(f.start, f.allDay) - W(ev.start, ev.allDay); if (diasDe(rep).length > 1) d -= Math.floor(W(f.start, f.allDay) / DAY) * DAY - Math.floor(W(ev.start, ev.allDay) / DAY) * DAY; // varios días a la semana: cambia la hora, no los días
        const w = alinea(w0 + d, rep), hr = f.start !== ev.start || f.end !== ev.end || f.allDay !== ev.allDay;
        if (hr) Object.assign(b, horas(w)); else if (w !== w0) { const L0 = (mAD ? Date.parse(m.end.date) : new Date(m.end.dateTime)) - (mAD ? Date.parse(m.start.date) : new Date(m.start.dateTime)); b.start = aGoogle(w, mAD, tz); b.end = aGoogle(w + L0, mAD, tz); }
        const vieja = leeRegla(m.recurrence, ev.start), igual = vieja.f === rep.f && vieja.hasta === rep.hasta && [...vieja.dias].sort().join() === [...rep.dias].sort().join() && f.allDay === mAD;
        if (!igual) b.recurrence = haceRegla(rep, f.allDay, m.recurrence);
      }
      ref = refDe(ev.calId, m.id); pasos.push({ ref, antes, despues: { ...antes, calId: f.calId, body: b } });
    }
    await darPasos(pasos, 1); record({ pasos });
    flash('Guardado · ↶ para deshacer'); return claveSerie(ref.calId, ref.id);
  } catch (e) { console.error(e); falloSerie(e); throw e; }
}
async function borrarSerie(ev, alcance) {
  try {
    const m = await gcal.get(ev.calId, ev.serie), antes = foto(m, ev.calId), c = alcance === 'siguientes' ? await corte(ev, m) : null;
    const pasos = [{ ref: refDe(ev.calId, m.id), antes, despues: c ? { ...antes, body: { ...antes.body, recurrence: c.rec } } : null }];
    await darPasos(pasos, 1); record({ pasos }); flash('Eventos eliminados · ↶ para deshacer');
  } catch (e) { console.error(e); flash('No se pudo eliminar'); }
}
function defaultCal() { return cals.find(c => c.primary && c.on) || cals.find(c => writable(c) && c.on) || cals.find(writable); }
function newDraft(start, allDay) {
  const c = defaultCal();
  return { key: null, id: null, calId: c?.id || 'primary', title: '', allDay: !!allDay, start, end: allDay ? addDays(start, 1) : start + 36e5, loc: '', desc: '' };
}

/* =================== PABE: etiquetas y propiedades propias =================== */
// las etiquetas de una serie valen para todos sus días, salvo los que tengan las suyas
const metaPropia = key => col.index.get(metaId(key));
const metaFor = key => { const m = metaPropia(key); if (m && !m.deleted) return m; const e = events.get(key); return (e?.serie && col.index.get(metaId(claveSerie(e.calId, e.serie)))) || m; };
function setMeta(key, patch) { const h = metaFor(key), m = metaPropia(key) || { tags: h?.tags || [], valores: h?.valores || {}, created: Date.now(), id: metaId(key), key }; return col.put({ ...m, ...patch, deleted: false }); }
function tagIds(names, create = true) {
  return names.map(n => {
    let t = tags.list(SYS).find(x => nrm(x.nombre) === nrm(n.trim()));
    if (!t && create && n.trim()) t = tags.add(SYS, n.trim(), pickColor(SYS));
    return t?.id;
  }).filter(Boolean);
}
const tagNames = key => (metaFor(key)?.tags || []).map(id => tags.get(SYS, id)?.nombre).filter(Boolean);

/* =================== interfaz =================== */
const HTML = `
<div class="cal">
 <header class="cal-top">
  <div class="cal-nav"><button class="cal-b" data-a="today">Hoy</button><button class="cal-i" data-a="prev" aria-label="Anterior">‹</button><button class="cal-i" data-a="next" aria-label="Siguiente">›</button><button class="cal-i cal-ur" data-a="undo" aria-label="Deshacer" title="Deshacer el último cambio" disabled>↶</button><button class="cal-i cal-ur" data-a="redo" aria-label="Rehacer" title="Rehacer" disabled>↷</button><h2 id="calTitle"></h2></div>
  <div class="cal-tools">
   <div class="cal-seg" role="tablist">${[['dia', 'Día'], ['laboral', '5 días'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año'], ['tabla', 'Tabla']].map(v => `<a data-v="${v[0]}" href="#calendario/${v[0]}" role="tab">${v[1]}</a>`).join('')}</div>
   <button class="cal-b" id="calCals" aria-label="Calendarios">Calendarios ▾</button>
   <button class="cal-conn" id="calConn"></button>
  </div>
 </header>
 <div class="cal-body" id="calBody"></div>
 <div class="cal-tbl" id="calTbl" hidden><div class="tb-host" id="calTable"></div></div>
 <div class="pop cal-pop" id="calPop" hidden></div>
 <div class="cal-ed" id="calEd" hidden></div>
 <div class="cal-menu" id="calMenu" role="menu" hidden></div>
</div>`;

function paintState() {
  const b = $('#calConn', root); if (!b) return;
  b.className = 'cal-conn ' + (gcal.ready ? (loading ? 'syncing' : state) : 'auth');
  b.textContent = !gcal.configured ? 'Sin acceso a Google' : !gcal.ready ? 'Conectar Google' : loading ? 'Actualizando…' : state === 'error' ? stateMsg : 'Google Calendar';
  b.title = gcal.ready ? 'Toca para actualizar ahora' : 'Inicia sesión con tu cuenta personal de Google';
  // dentro de PABE ya está el botón general «Conectar Google»: este solo se ve cuando hay conexión (estado y actualizar)
  b.hidden = !gcal.ready;
}

function render() {
  if (!root) return;
  if (menuEv && !events.has(menuEv.key)) hideMenu();
  paintState();
  root.querySelectorAll('.cal-seg [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  const isT = view === 'tabla';
  $('#calBody', root).hidden = isT; $('#calTbl', root).hidden = !isT;
  $('.cal-nav', root).classList.toggle('dim', isT);
  const t = $('#calTitle', root), cap = x => x.charAt(0).toUpperCase() + x.slice(1);
  if (view === 'dia') t.textContent = cap(fDayLong.format(cursor));
  else if (view === 'semana' || view === 'laboral') { const vd = visibleDays(), a = vd[0], b = vd[vd.length - 1]; t.textContent = new Date(a).getMonth() === new Date(b).getMonth() ? cap(fMonth.format(a)) : `${fShort.format(a)} – ${fShort.format(b)}`; }
  else if (view === 'mes') t.textContent = cap(fMonth.format(cursor));
  else if (view === 'anio') t.textContent = String(new Date(cursor).getFullYear());
  else t.textContent = 'Eventos';
  if (isT) { table?.render(); return; }
  const body = $('#calBody', root);
  const keep = body.querySelector('.cal-scroll')?.scrollTop;
  root.querySelector('.cal-mv')?.remove();
  body.innerHTML = view === 'mes' ? monthHTML() : view === 'anio' ? yearHTML() : gridHTML(visibleDays());
  let sc = body.querySelector('.cal-scroll');
  if (sc && !zoomed && sc.clientHeight > 0) {
    const [st, en] = eventSpan(), fit = Math.max(HMIN, Math.min(90, sc.clientHeight / (en - st)));
    if (Math.abs(fit - hpx) > 0.5) { hpx = fit; body.innerHTML = gridHTML(visibleDays()); sc = body.querySelector('.cal-scroll'); }
  }
  if (sc) {
    setupPinch(sc);
    if (autoScroll || keep == null) sc.scrollTop = firstHourPx();
    else sc.scrollTop = keep;
    // si Patrick mueve la vista a mano, se respeta hasta que cambie de día/semana o vuelva a entrar
    const stop = () => { autoScroll = false; };
    sc.addEventListener('touchstart', stop, { passive: true }); sc.addEventListener('wheel', stop, { passive: true }); sc.addEventListener('pointerdown', stop);
  }
  monthRO?.disconnect(); monthRO = null;
  if (view === 'mes') { fitMonth(); const g = body.querySelector('.cal-mgrid'); if (g && 'ResizeObserver' in window) { let last = ''; monthRO = new ResizeObserver(en => { const r = en[0].contentRect, k = Math.round(r.width) + 'x' + Math.round(r.height); if (k === last) return; last = k; requestAnimationFrame(fitMonth); }); monthRO.observe(g); } }
  if (state !== 'ok' && !gcal.ready && !events.size) body.insertAdjacentHTML('beforeend', `<div class="cal-empty"><p>Conecta tu cuenta de Google para ver aquí tus eventos.</p><button class="cal-pri" data-a="conn">Conectar Google</button></div>`);
}

// Al entrar o cambiar de día/semana, la rejilla empieza media hora antes del primer evento con hora (si no hay, a las 8:00)
let autoScroll = true;
function visibleDays() {
  if (view === 'dia') return [cursor];
  if (view === 'semana') return Array.from({ length: 7 }, (_, i) => addDays(weekStart(cursor), i));
  if (view === 'laboral') {
    const ws = weekStart(cursor), today = day0(Date.now());
    let from = 0; // en la semana actual, los días ya pasados no se muestran (p. ej. un miércoles: mié, jue y vie)
    if (ws === weekStart(today)) { const wd = Math.round((today - ws) / DAY); if (wd < 5) from = wd; }
    return Array.from({ length: 5 - from }, (_, i) => addDays(ws, from + i));
  }
  return [];
}
function eventSpan() {
  const days = visibleDays(); if (!days.length) return [8, 20];
  const a = days[0], b = addDays(days[days.length - 1], 1);
  let lo = 24, hi = 0;
  for (const e of visibleEvents()) if (!e.allDay && e.end - e.start < DAY && inRange(e, a, b)) {
    const s0 = new Date(Math.max(e.start, a)), e0 = Math.min(Math.max(e.end, e.start + 15 * 6e4), b);
    const sh = s0.getHours() + s0.getMinutes() / 60, ed = new Date(e0), eh = e0 >= day0(e.start) + DAY && ed.getHours() === 0 ? 24 : ed.getHours() + ed.getMinutes() / 60;
    lo = Math.min(lo, sh); hi = Math.max(hi, eh);
  }
  if (lo > hi) return [8, 20];
  let st = Math.max(0, Math.floor(lo - 0.25)), en = Math.min(24, Math.ceil(hi + 0.25));
  if (en - st < 6) en = Math.min(24, st + 6), st = Math.max(0, en - 6);
  return [st, en];
}
function firstHourPx() {
  if (!zoomed) return eventSpan()[0] * hpx;
  const days = visibleDays(); if (!days.length) return 0;
  const a = days[0], b = addDays(days[days.length - 1], 1);
  let h = 24;
  for (const e of visibleEvents()) if (!e.allDay && e.end - e.start < DAY && inRange(e, a, b)) { const st = Math.max(e.start, day0(e.start)); const d = new Date(st); h = Math.min(h, d.getHours() + d.getMinutes() / 60); }
  if (h === 24) h = 8.5;
  return Math.max(0, (h - 0.5) * hpx);
}

function layoutDay(list) { // columnas para eventos que se solapan
  list.sort((a, b) => a.s - b.s || b.e - a.e);
  let cluster = [], colsEnd = [], end = -1;
  const flush = () => { const n = colsEnd.length; cluster.forEach(x => x.n = n); cluster = []; colsEnd = []; };
  for (const x of list) {
    if (x.s >= end) { flush(); end = -1; }
    let i = colsEnd.findIndex(t => t <= x.s); if (i < 0) { i = colsEnd.length; colsEnd.push(0); }
    colsEnd[i] = x.e; x.col = i; cluster.push(x); end = Math.max(end, x.e);
  }
  flush(); return list;
}

function gridHTML(days) {
  const evs = visibleEvents(), today = day0(Date.now()), now = new Date();
  const head = days.map(d => `<div class="cal-dh${d === today ? ' today' : ''}" data-day="${d}"><span>${fWd.format(d)}</span><b>${new Date(d).getDate()}</b></div>`).join('');
  const adIt = weekItems(mergeRuns(evs), days[0], days.length, false), AL = Math.max(1, lanes(adIt));
  const allday = `<div class="cal-adw" style="--L:${AL}">${days.map((d, i) => `<div class="cal-ad" data-adday="${d}" style="grid-column:${i + 1};grid-row:1 / -1"></div>`).join('')}${adIt.map(x => barHTML(x, 1)).join('')}</div>`;
  const hours = Array.from({ length: 24 }, (_, h) => `<div class="cal-h${hpx < 30 && h % 2 ? ' odd' : ''}"><span>${h ? pad(h) + ':00' : ''}</span></div>`).join('');
  const cols = days.map((d, di) => {
    const d1 = addDays(d, 1);
    const list = layoutDay(evs.filter(e => !e.allDay && e.end - e.start < DAY && inRange(e, d, d1)).map(ev => ({ ev, s: Math.max(ev.start, d), e: Math.min(Math.max(ev.end, ev.start + 15 * 6e4), d1) })));
    const items = list.map(x => {
      const hs = (x.s - d) / 36e5, hd = (x.e - x.s) / 36e5, h = Math.max(18, hd * hpx - 2), w = 100 / x.n;
      // asa inferior para alargar/acortar (solo si el evento empieza y acaba este día y se puede cambiar)
      const rz = x.ev.start >= d && x.ev.end <= d1 && writable(calOf(x.ev.calId)) && !x.ev.key.startsWith('tmp:') ? '<i class="cal-rz top" aria-hidden="true"></i><i class="cal-rz" aria-hidden="true"></i>' : '';
      return `<button class="cal-tev${h < 30 ? ' tiny' : ''}" data-ev="${esc(x.ev.key)}" style="--c:${colorOf(x.ev)};top:calc(${hs} * var(--h));height:max(18px, calc(${hd} * var(--h) - 2px));left:calc(${x.col * w}% + 1px);width:calc(${w}% - 3px)" title="${esc(x.ev.title)}"><b>${esc(corto(x.ev))}</b><span>${hm(x.ev.start)} – ${hm(x.ev.end)}${x.ev.loc ? ' · ' + esc(x.ev.loc) : ''}</span>${rz}</button>`;
    }).join('');
    const nowLine = d === today ? `<div class="cal-now" style="top:calc(${now.getHours() + now.getMinutes() / 60} * var(--h))"></div>` : '';
    return `<div class="cal-col${d === today ? ' today' : ''}" data-col="${d}" style="grid-column:${di + 2}">${items}${nowLine}</div>`;
  }).join('');
  return `<div class="cal-grid${days.length >= 5 ? ' many' : ''}" style="--n:${days.length};--h:${hpx}px">
   <div class="cal-ghead"><div class="cal-gut">${zoomed ? '<button class="cal-fit" data-fit title="Ver todo el horario de una vez" aria-label="Ver todo el horario">⤢</button>' : ''}</div>${head}</div>
   <div class="cal-gall"><div class="cal-gut"><span>todo el día</span></div>${allday}</div>
   <div class="cal-scroll"><div class="cal-gbody" style="height:calc(24 * var(--h))"><div class="cal-hours">${hours}</div>${cols}</div></div>
  </div>`;
}

/* ---------- barras de varios días (mes y «todo el día») ---------- */
const isMulti = e => e.allDay || e.end - e.start >= DAY;
// título corto para la rejilla (el completo sale al tocarlo): «Cumpleaños de Ana» → «🎂 Ana», «Reunión con…» → «Reu. …»
const RE_CUMPLE = [/^(feliz\s+)?(cumplea[ñn]os|cumple|birthday|happy birthday)\s*(?:(?:del|de|of)\b|:|-|–)?\s*/i, /\s*(['’]s)?\s*[-–:]?\s*\(?(cumplea[ñn]os|cumple|birthday)\)?\s*$/i];
const esCumple = t => RE_CUMPLE.some(re => re.test(String(t || '').trim()));
const sinCumple = t => { const x = RE_CUMPLE.reduce((a, re) => a.replace(re, ''), String(t || '').trim()); return x ? x.charAt(0).toUpperCase() + x.slice(1) : t; };
function short(t) {
  let x = String(t || '').trim(), cake = false;
  for (const re of RE_CUMPLE) if (re.test(x)) { x = x.replace(re, ''); cake = true; }
  x = x.replace(/^reuni[oó]n\s+(con\s+)?/i, 'Reu. ').replace(/^aniversario\s+(de\s+)?/i, 'Aniv. ').replace(/\s+y\s+lenguaje\s+musical/i, ' y l. musical').replace(/^gesti[oó]n\s+de\s+/i, '');
  x = x ? x.charAt(0).toUpperCase() + x.slice(1) : t;
  if (cake && innerWidth < 600) x = x.split(/\s+/)[0]; /* en el móvil, solo el nombre */
  return (cake ? '🎂 ' : '') + x;
}
const dIdx = (t, a) => Math.round((day0(t) - a) / DAY);
// eventos de todo el día iguales (mismo calendario, título y color) en días seguidos se ven como un solo bloque (p. ej. «Vacaciones» creado día a día)
function mergeRuns(list) {
  const out = list.filter(e => !e.allDay), g = new Map();
  list.filter(e => e.allDay).forEach(e => { const k = e.calId + '|' + nrm(e.title).trim() + '|' + (e.colorId || ''); if (!g.has(k)) g.set(k, []); g.get(k).push(e); });
  for (const l of g.values()) {
    l.sort((x, y) => x.start - y.start); let cur = null;
    for (const e of l) { if (cur && e.start <= cur.end + 36e5) cur.end = Math.max(cur.end, e.end); else { cur = { ...e }; out.push(cur); } }
  }
  return out;
}
/* ---------- cumpleaños (los enseña «Orden del día») ---------- */
// Es cumpleaños: los de Google Contactos, los eventos «Cumpleaños de…» y los verdes de todo el día que se repiten cada año con el nombre de la persona.
// Todos llevan la etiqueta «Cumpleaños», que PABE pone sola una vez; quitarla o ponerla a mano en cualquier evento también cuenta.
const VERDES = ['2', '10'], NO_CUMPLE = /aniversario|bautizo|\bsanto\b|\bsan\b|\bboda\b|festivo|fiesta/;
const etqCumple = () => tags.list(SYS).find(t => nrm(t.nombre) === 'cumpleanos')?.id;
const diaEntero = e => e.allDay || (hm(e.start) === '00:00' && e.end > e.start); // una fiesta con hora no es el cumpleaños
const cumpleSeguro = e => e.cumple || (diaEntero(e) && esCumple(e.title));
function cumpleVerde(e) {
  if (!e.allDay || !e.serie || !VERDES.includes(e.colorId) || e.end - e.start > DAY * 1.5 || !calOf(e.calId)?.primary || NO_CUMPLE.test(nrm(e.title))) return false;
  for (const x of events.values()) if (x.serie === e.serie && x.key !== e.key && Math.abs(x.start - e.start) < 300 * DAY) return false; // no es una vez al año
  return true;
}
function esCumpleEv(e) { if (cumpleSeguro(e)) return true; const m = metaFor(e.key); if (!m?.cumpleV) return !!m?.tags?.includes(etqCumple()) || cumpleVerde(e); return m.tags.includes(etqCumple()); }
const corto = e => { const t = short(e.title); return !t.startsWith('🎂') && esCumpleEv(e) ? '🎂 ' + t : t; };
let etiquetando = false;
async function etiquetaCumples() {
  if (etiquetando || (supa.signedIn && sync.state !== 'ok')) return; // primero, lo que haya en la nube: así no se repite en cada aparato
  etiquetando = true;
  try {
    const hechas = new Set();
    for (const e of [...events.values()]) {
      if (e.key.startsWith('tmp:') || !(cumpleSeguro(e) || cumpleVerde(e))) continue;
      const k = e.serie ? claveSerie(e.calId, e.serie) : e.key, m = metaPropia(k); if (hechas.has(k) || (m && !m.deleted && m.cumpleV)) continue;
      hechas.add(k); const id = etqCumple() || tags.add(SYS, 'Cumpleaños', '#D6409F').id;
      await setMeta(k, { tags: [...new Set([...(m && !m.deleted ? m.tags || [] : []), id])], cumpleV: true });
    }
    if (hechas.size) { render(); dispatchEvent(new Event('pabe:cal')); }
  } finally { etiquetando = false; }
}
// los cumpleaños de todo el año (la vista normal solo trae medio): una vez cada 12 horas
let anioT = 0;
function traeCumples() { if (!gcal.ready || Date.now() - anioT < 432e5) return; anioT = Date.now(); fetchRange(tableRange()[1], addDays(day0(Date.now()), 366)); }
// devuelve los nombres de quien cumple años ese día, sin repetir (también los de Fechas importantes 🎂)
export function cumplesDe(d) {
  d = day0(d); const D = new Date(d), out = new Map();
  const add = t => String(t || '').replace(/^🎂\s*/u, '').split(/\s*,\s*|\s+y\s+/).forEach(n => { n = n.replace(/[.\s]+$/, '').trim(); const k = nrm(n); if (n && !out.has(k)) out.set(k, n); });
  for (const e of visibleEvents()) {
    if (inRange(e, d, addDays(d, 1)) && diaEntero(e) && esCumpleEv(e)) add(sinCumple(e.title));
  }
  fechas().forEach(f => { if (f.t === 'cum' && f.m === D.getMonth() + 1 && f.d === D.getDate()) add(f.n); });
  return [...out.values()];
}
export function proximoCumple(d) { for (let i = 1, x = day0(d); i <= 120; i++) { x = addDays(x, 1); const l = cumplesDe(x); if (l.length) return { d: x, nombres: l }; } return null; }
export const hayCalendario = () => cals.length > 0;
// piezas de una semana (n días desde a): s/e = primera/última columna
function weekItems(evs, a, n, withTimed) {
  const b = addDays(a, n), items = [];
  for (const e of evs) {
    if (!inRange(e, a, b)) continue;
    const multi = isMulti(e);
    if (!multi && (!withTimed || e.start < a)) continue;
    const last = multi ? Math.max(e.start, e.end - 1) : e.start, s0 = Math.max(0, dIdx(e.start, a));
    items.push({ ev: e, multi, s: s0, e: Math.max(s0, Math.min(n - 1, dIdx(last, a))), cl: e.start < a, cr: day0(last) >= b });
  }
  return items.sort((x, y) => (y.multi - x.multi) || x.s - y.s || (x.multi ? (y.e - y.s) - (x.e - x.s) : 0) || x.ev.start - y.ev.start || x.ev.title.localeCompare(y.ev.title));
}
function lanes(items) { // cada pieza, en el primer carril libre; devuelve cuántos carriles hacen falta
  const occ = [];
  for (const it of items) {
    let l = 0; while ((occ[l] ||= []).slice(it.s, it.e + 1).some(Boolean)) l++;
    for (let i = it.s; i <= it.e; i++) occ[l][i] = 1;
    it.lane = l;
  }
  return occ.length;
}
function barHTML(it, row) {
  const e = it.ev, cls = (it.multi ? ' blk' : '') + (it.cl ? ' cl' : '') + (it.cr ? ' cr' : '');
  return `<button class="cal-ev${cls}" data-ev="${esc(e.key)}" data-s="${it.s}" data-e="${it.e}" data-l="${it.lane}" title="${esc(e.title)}" style="--c:${colorOf(e)};grid-column:${it.s + 1} / ${it.e + 2};grid-row:${it.lane + row}">${it.multi ? '' : `<i>${hm(e.start)}</i> `}${esc(corto(e))}${e.key.startsWith('tmp:') ? ' …' : ''}</button>`;
}

function monthHTML() {
  const [a] = viewRange(), m = new Date(cursor).getMonth(), today = day0(Date.now()), evs = mergeRuns(visibleEvents());
  const wd = Array.from({ length: 7 }, (_, i) => `<div class="cal-mwd">${fWd.format(addDays(a, i))}</div>`).join('');
  const weeks = Array.from({ length: 6 }, (_, w) => {
    const ws = addDays(a, w * 7), it = weekItems(evs, ws, 7, false), L = lanes(it);
    const cells = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(ws, i), tl = evs.filter(e => !isMulti(e) && e.start >= d && e.start < addDays(d, 1)).sort((x, y) => x.start - y.start);
      return `<div class="cal-mc${new Date(d).getMonth() !== m ? ' out' : ''}${d === today ? ' today' : ''}" data-mday="${d}" style="grid-column:${i + 1}"><button class="cal-mn" data-goday="${d}">${new Date(d).getDate()}</button></div>`
        + (tl.length ? `<div class="cal-mst" data-day0="${d}" style="grid-column:${i + 1};grid-row:${L + 2}">${tl.map(e => `<button class="cal-ev" data-ev="${esc(e.key)}" title="${esc(e.title)}" style="--c:${colorOf(e)}"><i>${hm(e.start)}</i> ${esc(corto(e))}${e.key.startsWith('tmp:') ? ' …' : ''}</button>`).join('')}</div>` : '');
    }).join('');
    return `<div class="cal-wk" data-wk="${ws}" style="grid-template-rows:var(--nh) ${L ? `repeat(${L},var(--lh)) ` : ''}minmax(0,1fr)">${cells}${it.map(x => barHTML(x, 2)).join('')}</div>`;
  }).join('');
  return `<div class="cal-month"><div class="cal-mhead">${wd}</div><div class="cal-mgrid">${weeks}</div></div>`;
}
// lo que no cabe en un día del mes se resume en «+N» (al tocarlo, se ven todos)
let monthRO = null;
function fitMonth() {
  const short = innerWidth < 600;
  root?.querySelectorAll('.cal-mst').forEach(st => {
    st.querySelector('.cal-more')?.remove();
    const chips = [...st.children]; chips.forEach(c => { c.hidden = false; });
    const H = st.clientHeight; if (!H || st.scrollHeight <= H + 1) return;
    const room = H - (short ? 16 : 18); let n = 0;
    chips.forEach(c => { if (n || c.offsetTop + c.offsetHeight > room) { c.hidden = true; n++; } });
    if (n) st.insertAdjacentHTML('beforeend', `<button class="cal-more" data-dayall="${st.dataset.day0}">+${n}${short ? '' : ' más'}</button>`);
  });
}


/* ---------- vista anual: solo festivos, vacaciones, cumpleaños y fechas importantes ---------- */
// fechas fijas de la familia (se guardan en la nube y se ven igual en móvil, tablet y ordenador)
const FECHAS0 = { lista: [{ n: 'Aniversario Patrick y Berna', m: 11, d: 15, t: 'imp' }] };
const fechas = () => (uiPrefs.get('cal-fechas') || FECHAS0).lista || [];
function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da).getTime(); }
// festivos de España, Euskadi/Gipuzkoa y San Sebastián (cada año puede cambiar alguno autonómico)
function festivos(y) {
  const F = (m, d, n) => [new Date(y, m - 1, d).getTime(), n], e = easter(y);
  return [F(1, 1, 'Año Nuevo'), F(1, 6, 'Reyes'), F(1, 20, 'San Sebastián'), [addDays(e, -3), 'Jueves Santo'], [addDays(e, -2), 'Viernes Santo'], [addDays(e, 1), 'Lunes de Pascua'],
    F(5, 1, 'Fiesta del Trabajo'), F(7, 25, 'Santiago'), F(7, 31, 'San Ignacio'), F(8, 15, 'Asunción'), F(10, 12, 'Fiesta Nacional'), F(11, 1, 'Todos los Santos'), F(12, 6, 'Constitución'), F(12, 8, 'Inmaculada'), F(12, 25, 'Navidad')];
}
const FAMILIA = /\b(berna|gracia|grace|pedro|amaya|maria|patrick)\b/;
const VAC = /vacaci|vacation|puente|viaje|escapada/i, CUMPLE = /cumplea|birthday|^cumple\b/i;
// marcas de cada día del año: { d: [{t:'fest'|'vac'|'cum'|'imp', n}] }
function yearMarks(y) {
  const a = new Date(y, 0, 1).getTime(), b = new Date(y + 1, 0, 1).getTime(), M = new Map();
  const add = (d, t, n) => { d = day0(d); if (d < a || d >= b) return; if (!M.has(d)) M.set(d, []); const l = M.get(d); if (!l.some(x => x.t === t && x.n === n)) l.push({ t, n }); };
  festivos(y).forEach(([d, n]) => add(d, 'fest', n));
  for (const e of visibleEvents()) {
    if (!inRange(e, a, b)) continue;
    const c = calOf(e.calId), cid = c?.id || '';
    const t = /holiday/i.test(cid) ? 'fest' : CUMPLE.test(e.title) || /contacts|addressbook/i.test(cid) ? 'cum' : VAC.test(e.title) ? 'vac' : null;
    if (!t) continue;
    if (t === 'cum' && !FAMILIA.test(nrm(e.title))) continue; /* en el año, solo los cumpleaños de Berna, los niños y Patrick (el resto sigue en día/semana/mes) */
    const last = e.allDay ? addDays(e.end, -1) : e.end;
    for (let d = day0(Math.max(e.start, a)); d <= day0(Math.min(last, b - 1)); d = addDays(d, 1)) add(d, t, t === 'cum' ? short(e.title) : e.title);
  }
  fechas().forEach(f => {
    if (f.t === 'camp') { // campamentos: de un día a otro de un año concreto
      if (!f.desde) return; const a0 = parseDay(f.desde), b0 = parseDay(f.hasta || f.desde);
      for (let d = a0; d <= b0; d = addDays(d, 1)) add(d, 'camp', '⛺ ' + f.n);
      return;
    }
    add(new Date(y, f.m - 1, f.d).getTime(), f.t === 'cum' ? 'cum' : 'imp', f.t === 'cum' ? '🎂 ' + f.n : f.n);
  });
  return M;
}
const MARK = { fest: 'Festivo', vac: 'Vacaciones', camp: 'Campamentos', cum: 'Cumpleaños', imp: 'Fecha importante' };
// tus fechas del año (las mismas del calendario) más los viajes de PABE: las usa Viajes → Espectáculos para ponerlas debajo
export function misMarcas(y) {
  const M = yearMarks(y), a = new Date(y, 0, 1).getTime(), b = new Date(y + 1, 0, 1).getTime();
  for (const v of espCol.list()) if (v.kind === 'viaje' && v.ida && !(v.estado || []).includes('idea')) {
    const fin = parseDay(String(v.vuelta || v.ida).slice(0, 10));
    for (let d = parseDay(String(v.ida).slice(0, 10)), n = 0; d <= fin && n < 120; d = addDays(d, 1), n++) if (d >= a && d < b) { if (!M.has(d)) M.set(d, []); M.get(d).push({ t: 'viaj', n: v.nombre || 'Viaje' }); }
  }
  return M;
}
// trae de Google el año entero (si el Calendario aún no lo había pedido); avisa con «pabe:cal» al terminar
const pedido = {};
export function traeAnio(y) { if (!gcal.ready || Date.now() - (pedido[y] || 0) < 3e5) return; pedido[y] = Date.now(); fetchRange(new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime()); }
export const marcaNombre = t => MARK2[t];
// espectáculos sobre el año: apagados por defecto; se encienden con el interruptor (cada aparato recuerda el suyo)
let espOn = L.get('esp', false);
const MARK2 = { ...MARK, viaj: 'Viaje' };
function yearHTML() { const y = new Date(cursor).getFullYear(); return yearGrid(y, yearMarks(y), espOn, false); }
// la misma rejilla la usa Viajes → Espectáculos (solo = true: sin festivos ni cumpleaños)
export function yearGrid(y, M, conEsp, solo) {
  const S = conEsp ? espMarks(y) : new Map(), today = day0(Date.now()), fM = F({ month: 'long' });
  const months = Array.from({ length: 12 }, (_, mi) => {
    const first = new Date(y, mi, 1).getTime(), a = weekStart(first), n = new Date(y, mi + 1, 0).getDate();
    const lead = Math.round((first - a) / DAY);
    const cells = Array.from({ length: lead }, () => '<span></span>').join('') + Array.from({ length: n }, (_, i) => {
      const d = new Date(y, mi, i + 1).getTime(), l = M.get(d) || [], ts = new Set(l.map(x => x.t)), wd = new Date(d).getDay();
      const cls = [...ts].map(t => 'y-' + t).join(' ') + (wd === 0 || wd === 6 ? ' we' : '') + (d === today ? ' today' : '') + (d < today ? ' past' : '') + (S.has(d) ? ' has-esp' : '');
      const tt = [...l.map(x => x.n), ...(S.get(d) || []).map(x => x.nombre)];
      return `<button class="cal-yd ${cls}" data-yday="${d}"${tt.length ? ` title="${esc(tt.join(' · '))}"` : ''}>${i + 1}</button>`;
    }).join('');
    return `<div class="cal-ym${new Date(y, mi + 1, 1).getTime() <= today ? ' past' : ''}"><b>${cap1(fM.format(first))}</b><div class="cal-yg">${Array.from({ length: 7 }, (_, i) => `<i>${fWd.format(addDays(a, i)).charAt(0).toUpperCase()}</i>`).join('')}${cells}</div></div>`;
  }).join('');
  // lista del año: lo importante en orden (los días seguidos de lo mismo, juntos)
  const items = []; [...M.keys()].sort((x, z) => x - z).forEach(d => M.get(d).forEach(x => { const prev = items.find(it => it.t === x.t && it.n === x.n && addDays(it.to, 1) === d); if (prev) prev.to = d; else items.push({ ...x, from: d, to: d }); }));
  const list = items.map(it => `<button class="cal-yi y-${it.t}${it.to < today ? ' past' : ''}" data-yday="${it.from}"><i></i><span>${fShort.format(it.from)}${it.to !== it.from ? ' – ' + fShort.format(it.to) : ''}</span><b>${esc(it.n)}</b></button>`).join('');
  if (solo) return `<div class="cal-year${solo.mis ? '' : ' solo'}"><div class="cal-ylg">${solo.mis ? Object.entries(MARK2).map(([t, n]) => `<span class="y-${t}"><i></i>${n}</span>`).join('') + '<span class="y-esp"><i class="pt"></i>Espectáculo</span>' : ''}<button class="cal-sw" role="switch" aria-checked="${!!solo.mis}" data-missw><i></i>Mis fechas</button>${filtroHTML()}</div><div class="cal-yms">${months}</div><div class="cal-yl">${espLista(y, today, M)}${solo.mis ? `<h3>Mis fechas</h3>${list || '<p class="cal-dno">Nada marcado.</p>'}` : ''}</div></div>`;
  return `<div class="cal-year"><div class="cal-ylg">${Object.entries(MARK).map(([t, n]) => `<span class="y-${t}"><i></i>${n}</span>`).join('')}<button class="cal-sw" role="switch" aria-checked="${!!conEsp}" data-espsw><i></i>Espectáculos</button><button class="cal-b" data-fechas>Fechas importantes…</button>${conEsp ? filtroHTML() : ''}</div>
   <div class="cal-yms">${months}</div><div class="cal-yl"><h3>En ${y}</h3>${list || '<p class="cal-dno">Nada marcado.</p>'}${conEsp ? espLista(y, today, M) : ''}</div></div>`;
}
function openFechas() {
  let p = $('#calDay', root);
  if (!p) { root.insertAdjacentHTML('beforeend', '<div class="cal-day" id="calDay" hidden></div>'); p = $('#calDay', root); }
  const row = f => `<div class="cal-frow${f.t === 'camp' ? ' camp' : ''}"><select data-ft><option value="cum"${f.t === 'cum' ? ' selected' : ''}>🎂</option><option value="imp"${f.t === 'imp' ? ' selected' : ''}>★</option><option value="camp"${f.t === 'camp' ? ' selected' : ''}>⛺</option></select><input data-fn placeholder="Nombre" value="${esc(f.n || '')}"><input data-fd type="date" title="Fecha (o desde)" value="${f.t === 'camp' ? f.desde || '' : f.m ? `2000-${pad(f.m)}-${pad(f.d)}` : ''}"><input data-fh type="date" title="Hasta" value="${f.hasta || ''}"><button class="ico" data-fdel aria-label="Quitar">×</button></div>`;
  p.innerHTML = `<div class="cal-dbg" data-dx></div><div class="cal-dbox" role="dialog" aria-label="Fechas importantes">
   <div class="cal-dhd"><b>Fechas importantes</b><button class="ico" data-dx aria-label="Cerrar">×</button></div>
   <p class="cal-fhint">🎂 y ★ se repiten cada año (el año da igual). ⛺ campamento: desde – hasta, de ese año.</p>
   <div class="cal-dls cal-fls">${fechas().map(row).join('')}</div>
   <div class="cal-dft"><button class="cal-b" data-fadd>+ Añadir</button><button class="cal-pri" data-fsave>Guardar</button></div></div>`;
  p.hidden = false;
  p.onchange = e => { const sel = e.target.closest('[data-ft]'); if (sel) sel.closest('.cal-frow').classList.toggle('camp', sel.value === 'camp'); };
  p.onclick = e => {
    if (e.target.closest('[data-fadd]')) { $('.cal-fls', p).insertAdjacentHTML('beforeend', row({ t: 'cum' })); $('.cal-fls', p).lastElementChild.querySelector('[data-fn]').focus(); return; }
    if (e.target.closest('[data-fdel]')) { e.target.closest('.cal-frow').remove(); return; }
    if (e.target.closest('[data-fsave]')) {
      const lista = [...p.querySelectorAll('.cal-frow')].map(r => {
        const v = r.querySelector('[data-fd]').value, n = r.querySelector('[data-fn]').value.trim(), t = r.querySelector('[data-ft]').value; if (!v || !n) return null;
        const [, m, d] = v.split('-').map(Number);
        if (t === 'camp') { const h = r.querySelector('[data-fh]').value || v; return { n, t, desde: v < h ? v : h, hasta: v < h ? h : v, m, d }; }
        return { n, m, d, t };
      }).filter(Boolean).sort((x, z) => x.m - z.m || x.d - z.d);
      uiPrefs.set('cal-fechas', { lista }); closeDay(); render(); flash('Fechas guardadas');
    }
  };
}

/* ---------- ventanita con todo lo de un día ---------- */
function openDay(d) {
  const list = visibleEvents().filter(e => inRange(e, d, addDays(d, 1))).sort((x, y) => (isMulti(y) - isMulti(x)) || x.start - y.start);
  const when = e => {
    if (!isMulti(e)) return `${hm(e.start)} – ${hm(e.end)}`;
    const last = e.allDay ? addDays(e.end, -1) : e.end, days = Math.round((day0(last) - day0(e.start)) / DAY) + 1;
    return (e.allDay ? 'Todo el día' : hm(e.start)) + (days > 1 ? ` · ${fShort.format(e.start)} – ${fShort.format(last)}` : '');
  };
  const esps = espOn && view === 'anio' ? espDiaHTML(d) : '';
  let p = $('#calDay', root);
  if (!p) { root.insertAdjacentHTML('beforeend', '<div class="cal-day" id="calDay" hidden></div>'); p = $('#calDay', root); }
  const t = fDayLong.format(d);
  p.innerHTML = `<div class="cal-dbg" data-dx></div><div class="cal-dbox" role="dialog" aria-label="${esc(t)}">
   <div class="cal-dhd"><b>${esc(t.charAt(0).toUpperCase() + t.slice(1))}</b><button class="ico" data-dx aria-label="Cerrar">×</button></div>
   <div class="cal-dls">${(yearMarks(new Date(d).getFullYear()).get(d) || []).filter(x => x.t === 'fest' || x.t === 'imp' || !list.some(e => short(e.title) === x.n || e.title === x.n)).map(x => `<div class="cal-dit y-${x.t}"><i></i><span><b>${esc(x.n)}</b><small>${MARK[x.t]}</small></span></div>`).join('')}${list.length ? list.map(e => `<button class="cal-dit" data-ev="${esc(e.key)}" style="--c:${colorOf(e)}"><i></i><span><b>${esc(e.title)}</b><small>${when(e)}${e.loc ? ' · ' + esc(e.loc) : ''}</small></span></button>`).join('') : esps ? '' : '<p class="cal-dno">Nada este día.</p>'}${esps ? `<h4 class="esp-h">Espectáculos</h4>${esps}` : ''}</div>
   <div class="cal-dft"><button class="cal-b" data-goday="${d}">Ver el día</button><button class="cal-pri" data-dnew="${d}">+ Nuevo</button></div></div>`;
  p.hidden = false;
}
const closeDay = () => { const p = $('#calDay', root); if (p) p.hidden = true; };

/* ---------- editor de evento ---------- */
const ALC = [['este', 'Solo este día'], ['siguientes', 'Este y los siguientes'], ['todos', 'Todos']];
const WDN = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
// los colores de Google (y el del calendario): los mismos en el editor y en el menú de la pulsación larga
// «Dentista mañana a las 17:30», «Cena el viernes 21h», «Reunión 15 de enero 10:00» → {d, h, m, resto}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function leeCuando(txt) {
  let t = ' ' + String(txt || '') + ' ', d = null, h = null, m = 0; const hoy = day0(Date.now()), n = nrm(t);
  const quita = re => { const x = nrm(t).search(re); if (x < 0) return null; const mm = nrm(t).match(re); t = t.slice(0, x) + ' ' + t.slice(x + mm[0].length); return mm; };
  let k;
  if ((k = quita(/\s(pasado manana)(?=\s)/))) d = addDays(hoy, 2);
  else if ((k = quita(/(?<!\sla)\s(manana)(?=\s)/))) d = addDays(hoy, 1);
  else if ((k = quita(/\s(hoy)(?=\s)/))) d = hoy;
  if (d == null && (k = quita(/\s(?:el\s+)?(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+de\s+(\d{4}))?(?=\s)/))) {
    const mi = k[2] === 'setiembre' ? 8 : MESES.indexOf(k[2]), y0 = new Date(hoy).getFullYear(); let x = new Date(k[3] ? +k[3] : y0, mi, +k[1]).getTime(); if (!k[3] && x < hoy) x = new Date(y0 + 1, mi, +k[1]).getTime(); d = x;
  }
  if (d == null && (k = quita(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s)/))) {
    const y0 = new Date(hoy).getFullYear(); let y = k[3] ? (+k[3] < 100 ? 2000 + +k[3] : +k[3]) : y0, x = new Date(y, +k[2] - 1, +k[1]).getTime(); if (!k[3] && x < hoy) x = new Date(y0 + 1, +k[2] - 1, +k[1]).getTime(); if (+k[2] <= 12 && +k[1] <= 31) d = x;
  }
  if (d == null && (k = quita(/\s(?:el\s+|este\s+|el proximo\s+|proximo\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?=\s)/))) {
    const w = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'].indexOf(k[1]), dd = (w - new Date(hoy).getDay() + 7) % 7 || 7; d = addDays(hoy, dd);
  }
  if ((k = quita(/\s(?:a\s+las?\s+|a\s+la\s+)?(\d{1,2})[:.h](\d{2})\s*(?:h|hs)?(?=\s)/))) { h = +k[1]; m = +k[2]; }
  else if ((k = quita(/\s(?:a\s+las?\s+)?(\d{1,2})\s*(?:h|hs|horas)(?=\s)/))) { h = +k[1]; }
  else if ((k = quita(/\s(?:a\s+las?\s+|a\s+la\s+)(\d{1,2})(?:\s+y\s+(media|cuarto))?(?:\s+de\s+la\s+(manana|tarde|noche))?(?=\s)/))) { h = +k[1]; m = k[2] === 'media' ? 30 : k[2] === 'cuarto' ? 15 : 0; if (k[3] !== 'manana' && h < 12 && (k[3] || h < 8)) h += 12; }
  if (h != null && (h > 23 || m > 59)) h = null;
  if (d == null && h == null) return null;
  if (d == null) d = hoy;
  const resto = t.replace(/\s+/g, ' ').replace(/\s+(?:a|el|de|para)\s*$/i, '').trim();
  return { d, h, m, resto: resto ? resto.charAt(0).toUpperCase() + resto.slice(1) : '' };
}
const coloresHTML = (id, calColor) => Object.keys(COLNAMES).map(k => `<button type="button" data-color="${k}" title="${COLNAMES[k]}" aria-label="${COLNAMES[k]}" aria-pressed="${id === k}" style="--c:${EVCOL[k]}" class="${id === k ? 'on' : ''}"></button>`).join('') + `<button type="button" data-color="" title="Color del calendario" aria-label="Color del calendario" aria-pressed="${!id}" style="--c:${calColor || '#3e63dd'}" class="cal-mcal${!id ? ' on' : ''}"></button>`;
function openEditor(ev) {
  editing = { ...ev };
  const ed = $('#calEd', root), c = calOf(ev.calId), ro = ev.id && !writable(c);
  const opts = cals.filter(x => writable(x) || x.id === ev.calId).map(x => `<option value="${esc(x.id)}" ${x.id === ev.calId ? 'selected' : ''}>${esc(calName(x))}</option>`).join('');
  const endDay = ev.allDay ? addDays(ev.end, -1) : ev.end;
  ed.hidden = false;
  const ico = k => `<span class="cal-ci" aria-hidden="true">${k}</span>`;
  ed.innerHTML = `<div class="tb-sheet-bg" data-x></div><form class="tb-sheet cal-form cal-form2" autocomplete="off">
   <div class="cal-fbar" id="calBar"></div>
   <div class="cal-fh"><b>${ev.id ? (ro ? 'Evento' : 'Editar evento') : 'Nuevo evento'}</b><button type="button" class="ico" data-x aria-label="Cerrar">×</button></div>
   <input name="title" class="cal-ft" placeholder="${ev.id ? 'Título' : '¿Qué vas a hacer? Ej.: Dentista mañana a las 17:30'}" value="${esc(ev.title === '(Sin título)' ? '' : ev.title)}" ${ro ? 'readonly' : ''}>
   <button type="button" class="cal-smart" id="calSmart" hidden></button>
   <section class="cal-card">${ico('🕒')}<div class="cal-cb">
    <div class="cal-when" id="calWhen"></div>
    ${ro ? '' : `<div class="cal-qk" id="calQk"><button type="button" data-ad class="${ev.allDay ? 'on' : ''}">Todo el día</button>${[[30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h']].map(([m, n]) => `<button type="button" data-dur="${m}">${n}</button>`).join('')}</div>`}
    <input type="checkbox" name="allDay" hidden ${ev.allDay ? 'checked' : ''} ${ro ? 'disabled' : ''}>
    <div class="cal-dt"><span>Empieza</span><input type="date" name="sd" value="${ymd(ev.start)}" ${ro ? 'readonly' : ''}><input type="time" name="st" step="300" value="${hm(ev.start)}" ${ro ? 'readonly' : ''}></div>
    <div class="cal-dt"><span>Termina</span><input type="date" name="ed" value="${ymd(endDay)}" ${ro ? 'readonly' : ''}><input type="time" name="et" step="300" value="${hm(ev.end)}" ${ro ? 'readonly' : ''}></div>
   </div></section>
   <section class="cal-card">${ico('🏷')}<div class="cal-cb"><div class="cal-tagbox" id="calTagBox"><div class="cal-tags" id="calTags"></div>${ro ? '' : '<input id="calTagIn" placeholder="Añadir etiqueta…" enterkeyhint="done" autocapitalize="sentences">'}</div><div class="cal-sug" id="calTagSug" hidden role="listbox"></div></div></section>
   ${ro ? '' : `${ev.serie ? `<section class="cal-card">${ico('↻')}<div class="cal-cb"><div class="cal-fl">Cambiar<div class="cal-seg cal-alc" role="group" aria-label="A qué días se aplica">${ALC.map(([k, n]) => `<button type="button" data-alc="${k}" class="${k === 'este' ? 'on' : ''}" ${k === 'este' ? '' : 'disabled'}>${n}</button>`).join('')}</div></div></div></section>` : ''}
   ${ev.cumple ? '' : `<section class="cal-card">${ico('🔁')}<div class="cal-cb"><div class="cal-rep" id="calRep" ${ev.serie ? 'hidden' : ''}><label class="cal-fl">Se repite<select name="rep">${REPS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
    <div class="cal-wd" role="group" aria-label="Días de la semana">${[1, 2, 3, 4, 5, 6, 0].map(i => `<button type="button" data-wd="${DIAS2[i]}" aria-label="${WDN[i]}">${WDN[i] === 'miércoles' ? 'X' : WDN[i].charAt(0).toUpperCase()}</button>`).join('')}</div>
    <label class="cal-fl" data-hasta>Hasta (si lo dejas vacío, no termina)<input type="date" name="hasta"></label></div>${ev.serie ? '<p class="mut cal-note" id="calRepNo">Para cambiar la repetición, elige arriba «Este y los siguientes» o «Todos».</p>' : ''}</div></section>`}
   <section class="cal-card">${ico('🎨')}<div class="cal-cb"><div class="cal-mcol cal-fcol" id="calCol" role="group" aria-label="Color"></div></div></section>`}
   <section class="cal-card">${ico('📍')}<div class="cal-cb"><div class="cal-locw"><input name="loc" class="cal-in" value="${esc(ev.loc)}" placeholder="Lugar, dirección o enlace" ${ro ? 'readonly' : ''}><a class="cal-map" id="calMap" target="_blank" rel="noopener" hidden>Mapa ↗</a></div></div></section>
   <section class="cal-card">${ico('📝')}<div class="cal-cb"><textarea name="desc" class="cal-in" rows="3" placeholder="Notas" ${ro ? 'readonly' : ''}>${esc(ev.desc)}</textarea></div></section>
   <section class="cal-card">${ico('📅')}<div class="cal-cb"><select name="calId" class="cal-in" ${ro ? 'disabled' : ''}>${opts}</select></div></section>
   ${ev.recurring && ro ? '<p class="mut cal-note">Evento periódico.</p>' : ''}
   ${ro ? '<p class="mut cal-note">Este calendario es de solo lectura.</p>' : ''}
   <p class="msg" id="calMsg"></p>
   <div class="cal-fb">${ev.id && !ro ? '<button type="button" class="cal-del" data-del>Eliminar</button>' : ''}${ev.link ? `<a class="cal-lnk" href="${esc(ev.link)}" target="_blank" rel="noopener">Abrir en Google</a>` : ''}<span class="sp"></span>${ro ? '' : '<button class="cal-pri">Guardar</button>'}</div>
  </form>`;
  const f = ed.querySelector('form');
  const syncAD = () => { f.st.hidden = f.et.hidden = f.allDay.checked; ed.querySelectorAll('[data-dur]').forEach(b => { b.hidden = f.allDay.checked; }); $('[data-ad]', ed)?.classList.toggle('on', f.allDay.checked); drawWhen(); };
  // resumen legible de cuándo es («Mañana, miércoles 30 dic · 17:30 – 18:30 · 1 h»)
  const drawWhen = () => {
    const w = $('#calWhen', ed); if (!w) return; const s0 = readStart(), e0 = readEnd(); if (isNaN(s0) || isNaN(e0)) { w.textContent = ''; return; }
    const hoy = day0(Date.now()), d0 = day0(s0), rel = d0 === hoy ? 'Hoy, ' : d0 === addDays(hoy, 1) ? 'Mañana, ' : d0 === addDays(hoy, -1) ? 'Ayer, ' : '';
    const fd = t => new Date(t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '');
    const mins = Math.round((e0 - s0) / 6e4), dur = f.allDay.checked ? '' : mins < 60 ? mins + ' min' : Math.floor(mins / 60) + ' h' + (mins % 60 ? ' ' + (mins % 60) : '');
    const multi = f.allDay.checked ? addDays(e0, -1) > d0 : day0(e0) !== d0;
    w.innerHTML = `<b>${esc(rel + fd(s0))}</b>${multi ? ' → ' + esc(fd(f.allDay.checked ? addDays(e0, -1) : e0)) : ''}<span>${f.allDay.checked ? 'Todo el día' : esc(hm(s0) + ' – ' + hm(e0)) + (dur ? ' · ' + esc(dur) : '')}</span>`;
    ed.querySelectorAll('[data-dur]').forEach(b => b.classList.toggle('on', !f.allDay.checked && +b.dataset.dur === mins));
  };
  let tagList = ev.key ? [...(metaFor(ev.key)?.tags || [])] : [];
  const drawTags = () => { $('#calTags', ed).innerHTML = tagList.map(id => tagChip(tags.get(SYS, id), !ro)).join(''); };
  drawTags();
  $('#calTags', ed).onclick = e => { const x = e.target.closest('[data-untag]'); if (x) { tagList = tagList.filter(t => t !== x.dataset.untag); drawTags(); drawSug(); } };
  // etiquetas: al escribir salen las que ya existen (las más usadas primero); si no está, «Crear …»
  const tin = $('#calTagIn', ed), sug = $('#calTagSug', ed); let sugSel = 0, sugList = [];
  const uso = () => { const n = {}; for (const m of col.list()) if (!m.deleted) for (const id of m.tags || []) n[id] = (n[id] || 0) + 1; return n; };
  const drawSug = () => {
    if (!tin || document.activeElement !== tin) { if (sug) sug.hidden = true; return; }
    const q = nrm(tin.value.trim()), n = uso();
    const all = tags.list(SYS).filter(t => !tagList.includes(t.id) && (!q || nrm(t.nombre).includes(q))).sort((a, b) => (q ? (nrm(b.nombre).startsWith(q) - nrm(a.nombre).startsWith(q)) : 0) || (n[b.id] || 0) - (n[a.id] || 0) || a.nombre.localeCompare(b.nombre, 'es')).slice(0, 8);
    sugList = all.map(t => ({ t })); if (q && !tags.list(SYS).some(t => nrm(t.nombre) === q)) sugList.push({ nuevo: tin.value.trim() });
    if (!sugList.length) { sug.hidden = true; return; }
    sugSel = Math.min(sugSel, sugList.length - 1);
    sug.innerHTML = (q ? '' : '<div class="cal-sugh">Tus etiquetas</div>') + sugList.map((o, i) => o.t ? `<button type="button" role="option" data-sug="${i}" class="${i === sugSel ? 'on' : ''}"><span class="tb-tag" style="--c:${o.t.color}">${esc(o.t.nombre)}</span>${n[o.t.id] ? `<small>${n[o.t.id]}</small>` : ''}</button>` : `<button type="button" role="option" data-sug="${i}" class="cal-sugn${i === sugSel ? ' on' : ''}">+ Crear «${esc(o.nuevo)}»</button>`).join('');
    sug.hidden = false;
  };
  const pickSug = i => { const o = sugList[i]; if (!o) return; const id = o.t ? o.t.id : tagIds([o.nuevo])[0]; if (id && !tagList.includes(id)) tagList.push(id); tin.value = ''; sugSel = 0; drawTags(); drawSug(); tin.focus(); };
  if (tin) {
    tin.oninput = () => { sugSel = 0; drawSug(); };
    tin.onfocus = () => { sugSel = 0; drawSug(); setTimeout(() => $('#calTagBox', ed)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250); };
    tin.onblur = () => setTimeout(() => { if (document.activeElement !== tin) sug.hidden = true; }, 120);
    tin.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sugSel = (sugSel + (e.key === 'ArrowDown' ? 1 : -1) + sugList.length) % Math.max(1, sugList.length); return drawSug(); }
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); if (!sug.hidden && sugList.length) pickSug(sugSel); else if (tin.value.trim()) { sugList = [{ nuevo: tin.value.trim() }]; pickSug(0); } return; }
      if (e.key === 'Backspace' && !tin.value && tagList.length) { tagList.pop(); drawTags(); drawSug(); }
      if (e.key === 'Escape' && !sug.hidden) { e.stopPropagation(); sug.hidden = true; }
    };
    sug.addEventListener('pointerdown', e => e.preventDefault()); // no pierde el teclado
    sug.onclick = e => { const b = e.target.closest('[data-sug]'); if (b) pickSug(+b.dataset.sug); };
    $('#calTagBox', ed).onclick = e => { if (!e.target.closest('[data-untag]')) tin.focus(); };
  }
  // lugar: enlace al mapa
  const drawMap = () => { const m = $('#calMap', ed), v = f.loc.value.trim(); m.hidden = !v; if (v) m.href = /^https?:/i.test(v) ? v : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(v); m.textContent = /^https?:/i.test(v) ? 'Abrir ↗' : 'Mapa ↗'; };
  drawMap(); f.loc.addEventListener('input', drawMap);
  // color
  let color = ev.colorId || '';
  const drawCol = () => { const b = $('#calCol', ed); if (b) b.innerHTML = coloresHTML(color, calOf(f.calId.value)?.color); f.style.setProperty('--ev', EVCOL[color] || calOf(f.calId.value)?.color || '#3e63dd'); };
  drawCol(); f.calId.onchange = drawCol;
  // repetición y a qué días se aplica
  let alcance = 'este', rep = { f: '', dias: [DIAS2[new Date(ev.start).getDay()]], hasta: '' }, diaIni = f.sd.value;
  const drawRep = () => {
    const b = $('#calRep', ed); if (b) {
      b.hidden = !!ev.serie && alcance === 'este'; const rn = $('#calRepNo', ed); if (rn) rn.hidden = !b.hidden; f.rep.value = rep.f; f.hasta.value = rep.hasta;
      $('.cal-wd', b).hidden = !/^sem/.test(rep.f); $('[data-hasta]', b).hidden = !rep.f || rep.f === 'otra';
      b.querySelectorAll('[data-wd]').forEach(x => { const o = rep.dias.includes(x.dataset.wd); x.classList.toggle('on', o); x.setAttribute('aria-pressed', o); });
      f.rep.onchange = () => { rep.f = f.rep.value; if (/^sem/.test(rep.f) && !rep.dias.length) rep.dias = [DIAS2[new Date(parseDay(f.sd.value)).getDay()]]; drawRep(); };
      f.hasta.onchange = () => { rep.hasta = f.hasta.value; };
    }
    ed.querySelectorAll('[data-alc]').forEach(x => { x.classList.toggle('on', x.dataset.alc === alcance); x.setAttribute('aria-pressed', x.dataset.alc === alcance); });
    const d = $('[data-del]', ed); if (d) { d.classList.remove('sure'); d.textContent = !ev.serie ? 'Eliminar' : alcance === 'este' ? 'Eliminar este día' : alcance === 'todos' ? 'Eliminar todos' : 'Eliminar este y los siguientes'; }
  };
  drawRep();
  if (ev.serie && !ro) gcal.get(ev.calId, ev.serie).then(m => {
    if (!f.isConnected) return; rep = leeRegla(m.recurrence, ev.start);
    if (rep.f === 'otra' && f.rep) f.rep.insertAdjacentHTML('beforeend', '<option value="otra">Personalizada (como está en Google)</option>');
    ed.querySelectorAll('[data-alc]').forEach(x => { x.disabled = false; }); drawRep();
  }).catch(() => { if (f.isConnected) $('#calMsg', ed).textContent = 'Sin conexión con Google: ahora solo se puede cambiar este día'; });
  f.addEventListener('click', e => {
    const k = e.target.closest('[data-color]'); if (k) { color = k.dataset.color; return drawCol(); }
    if (e.target.closest('[data-ad]')) { f.allDay.checked = !f.allDay.checked; if (!f.allDay.checked && !f.st.value) { f.st.value = '09:00'; f.et.value = '10:00'; } return syncAD(); }
    const du = e.target.closest('[data-dur]'); if (du) { const s0 = readStart(); if (!isNaN(s0)) { const e2 = s0 + +du.dataset.dur * 6e4; dur = e2 - s0; f.ed.value = ymd(e2); f.et.value = hm(e2); } return drawWhen(); }
    if (e.target.closest('#calSmart')) return aplicaSmart();
    const a = e.target.closest('[data-alc]'); if (a) { alcance = a.dataset.alc; return drawRep(); }
    const w = e.target.closest('[data-wd]'); if (w) { const d = w.dataset.wd; if (!rep.dias.includes(d)) rep.dias = [...rep.dias, d]; else if (rep.dias.length > 1) rep.dias = rep.dias.filter(x => x !== d); drawRep(); }
  });
  // al cambiar el inicio, mover el fin para mantener la duración
  let dur = ev.end - ev.start;
  const readStart = () => f.allDay.checked ? parseDay(f.sd.value) : new Date(f.sd.value + 'T' + (f.st.value || '00:00')).getTime();
  const readEnd = () => f.allDay.checked ? addDays(parseDay(f.ed.value), 1) : new Date(f.ed.value + 'T' + (f.et.value || '00:00')).getTime();
  f.sd.onchange = f.st.onchange = () => { const s = readStart(); if (!isNaN(s)) { const e2 = s + dur; f.ed.value = ymd(f.allDay.checked ? addDays(e2, -1) : e2); f.et.value = hm(e2); }
    if (f.sd.value && f.sd.value !== diaIni) { const v = DIAS2[new Date(parseDay(diaIni)).getDay()], n = DIAS2[new Date(parseDay(f.sd.value)).getDay()]; diaIni = f.sd.value; if (rep.dias.length === 1 && rep.dias[0] === v) { rep.dias = [n]; drawRep(); } } };
  f.ed.onchange = f.et.onchange = () => { const d = readEnd() - readStart(); if (d > 0) dur = d; drawWhen(); };
  f.sd.addEventListener('change', drawWhen); f.st.addEventListener('change', drawWhen);
  syncAD();
  // escribir la fecha en el título: «Dentista mañana a las 17:30» → propone mañana 17:30
  let smart = null;
  const drawSmart = () => { const b = $('#calSmart', ed); if (!b || ev.id) return; smart = leeCuando(f.title.value); b.hidden = !smart;
    if (smart) b.innerHTML = `✨ <b>${esc(new Date(smart.d).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, ''))}${smart.h != null ? ' · ' + String(smart.h).padStart(2, '0') + ':' + String(smart.m).padStart(2, '0') : ''}</b><span>Usar esta fecha</span>`; };
  const aplicaSmart = () => { if (!smart) return; const t = smart.h != null;
    if (t) { const d0 = f.allDay.checked || dur <= 0 || dur >= 864e5 ? 36e5 : dur, s0 = smart.d + (smart.h * 60 + smart.m) * 6e4; f.allDay.checked = false; dur = d0; f.sd.value = ymd(s0); f.st.value = hm(s0); f.ed.value = ymd(s0 + d0); f.et.value = hm(s0 + d0); }
    else { const keep = (readEnd() - readStart()); f.sd.value = ymd(smart.d); const e2 = readStart() + keep; f.ed.value = ymd(f.allDay.checked ? addDays(e2, -1) : e2); f.et.value = hm(e2); }
    f.title.value = smart.resto; smart = null; syncAD(); drawSmart(); f.title.focus(); };
  f.title.addEventListener('input', drawSmart);
  const close = () => { ed.hidden = true; ed.innerHTML = ''; editing = null; root.querySelectorAll('.cal-ghost').forEach(g => g.remove()); };
  ed.onclick = async e => {
    if (Date.now() < swallowClick) return; // el «clic» que sigue al toque que abrió el editor
    if (e.target.closest('[data-x]')) close();
    const del = e.target.closest('[data-del]');
    if (del) { if (!del.classList.contains('sure')) { del.classList.add('sure'); del.textContent = '¿Eliminar? Pulsa otra vez'; return; } close(); if (ev.serie && alcance !== 'este') borrarSerie(ev, alcance); else deleteEvent(ev); }
  };
  ed.onkeydown = e => { if (e.key === 'Escape') close(); };
  f.onsubmit = async e => {
    e.preventDefault(); if (ro) return close();
    const s = readStart(), en = readEnd();
    if (isNaN(s) || isNaN(en)) return $('#calMsg', ed).textContent = 'Revisa las fechas';
    if (en < s) return $('#calMsg', ed).textContent = 'El final no puede ser antes del inicio';
    const out = { ...ev, title: f.title.value.trim() || '(Sin título)', allDay: f.allDay.checked, start: s, end: en, calId: f.calId.value, loc: f.loc.value.trim(), desc: f.desc.value, colorId: color };
    if (ev.id && ev.title === '(Sin título)' && !f.title.value.trim()) out.title = ev.title;
    const enSerie = ev.serie ? alcance !== 'este' : !!rep.f;
    if (enSerie && rep.f && rep.f !== 'otra' && rep.hasta && rep.hasta < f.sd.value) return $('#calMsg', ed).textContent = 'La fecha «Hasta» es anterior al evento';
    const tags0 = ev.key ? metaFor(ev.key)?.tags || [] : [], etq = JSON.stringify(tags0) !== JSON.stringify(tagList);
    close();
    try {
      if (enSerie) { const k = await guardarSerie(ev, out, rep, alcance); if (etq || tagList.length) { await setMeta(k, { tags: tagList }); if (ev.serie && etq && metaPropia(ev.key)) await setMeta(ev.key, { tags: tagList }); } }
      else { const n = await saveEvent(out); if (etq) setMeta(n.key, { tags: tagList }); }
    } catch (_) {}
  };
  if (!ev.id) setTimeout(() => f.title.focus(), 30);
}

/* ---------- calendarios ---------- */
function openCals(btn) {
  const p = $('#calPop', root);
  if (!p.hidden) { p.hidden = true; return; }
  const r = btn.getBoundingClientRect(), host = root.getBoundingClientRect();
  // siempre dentro del módulo (en el móvil no queda debajo de la barra de módulos): alineado a la izquierda del botón y sin salirse por la derecha
  const w = Math.min(330, host.width - 16); p.style.width = w + 'px'; p.style.right = 'auto';
  p.style.top = (r.bottom - host.top + 6) + 'px'; p.style.left = Math.max(8, Math.min(r.left - host.left, host.width - w - 8)) + 'px';
  p.style.maxHeight = Math.max(200, innerHeight - r.bottom - 20) + 'px'; p.style.overflowY = 'auto';
  const draw = () => {
    p.innerHTML = `<div class="cal-pl">${cals.map(c => `<label class="cal-ck"><input type="checkbox" data-cal="${esc(c.id)}" ${c.on ? 'checked' : ''}><i style="--c:${c.color}"></i>${esc(calName(c))}${writable(c) ? '' : ' <em>solo ver</em>'}</label>`).join('') || '<p class="mut pad">Conecta Google para ver tus calendarios.</p>'}</div>
    ${needShare && gcal.ready ? `<p class="cal-tip">El calendario de <b>I&amp;S Homes</b> no está compartido con tu cuenta personal. Desde Google Calendar (cuenta de empresa) → I&amp;S Homes → Configuración y uso compartido → «Compartir con personas»: añade patrick.destaubin@gmail.com con «Hacer cambios en eventos». Luego toca «Volver a buscar».</p><button class="cal-b" data-retry>Volver a buscar</button>` : ''}`;
  };
  draw(); p.hidden = false;
  p.onchange = e => { const c = calOf(e.target.dataset.cal); if (c) { c.on = e.target.checked; persist(); render(); if (c.on) refresh(); } };
  p.onclick = async e => {
    if (e.target.closest('[data-retry]')) { L.set('triedEmpresa', false); cals = []; await refresh(); draw(); }
  };
}

/* ---------- Tabla PABE ---------- */
function rowOf(e) { const m = metaFor(e.key); return { ...e, id: e.key, tags: m?.tags || [], valores: m?.valores || {} }; }
function buildTable() {
  table = createTable($('#calTable', root), {
    key: 'calendario', newButton: false, newRow: 'Nuevo evento (hoy)', empty: 'No hay eventos en estas fechas.',
    defaultSort: { id: 'start', dir: 1 }, defaultHidden: ['desc'],
    cardProps: ['start', 'hora', 'cal', 'etiquetas'],
    views: [
      { id: 'next', nombre: 'Próximos', filter: r => r.end >= day0(Date.now()) },
      { id: 'week', nombre: 'Esta semana', filter: r => inRange(r, weekStart(Date.now()), addDays(weekStart(Date.now()), 7)) },
      { id: 'past', nombre: 'Pasados', filter: r => r.end < day0(Date.now()) },
      { id: 'cumple', nombre: 'Cumpleaños', filter: r => r.end >= day0(Date.now()) && esCumpleEv(events.get(r.id) || r) },
      { id: 'all', nombre: 'Todos' },
    ],
    props: () => [
      { id: 'start', nombre: 'Fecha', tipo: 'date', basica: true, get: r => r.start, set: (r, v) => { if (!v) return; const d = parseDay(v) - day0(r.start); r.start += d; r.end += d; r._moved = true; } },
      { id: 'title', nombre: 'Nombre', tipo: 'title', basica: true, opens: true, get: r => r.title, set: (r, v) => { r.title = v || '(Sin título)'; r._moved = true; } },
      { id: 'hora', nombre: 'Hora', tipo: 'text', basica: true, readonly: true, get: r => r.allDay ? 'Todo el día' : `${hm(r.start)} – ${hm(r.end)}` },
      { id: 'cal', nombre: 'Calendario', tipo: 'text', basica: true, readonly: true, get: r => calName(calOf(r.calId)) },
      { id: 'etiquetas', nombre: 'Etiquetas', tipo: 'tags', basica: true, sistema: SYS, get: r => r.tags, set: (r, v) => { r.tags = v; } },
      { id: 'lugar', nombre: 'Lugar', tipo: 'text', basica: true, get: r => r.loc, set: (r, v) => { r.loc = v; r._moved = true; } },
      { id: 'desc', nombre: 'Descripción', tipo: 'content', basica: true, readonly: true, get: r => r.desc },
    ],
    custom: () => col.cfg?.props || [],
    saveCustom: arr => col.setCfg({ ...(col.cfg || {}), props: arr }),
    rows: () => { const [a, b] = tableRange(); return visibleEvents().filter(e => inRange(e, a, b) || (e.start >= b && e.start < addDays(day0(Date.now()), 365) && esCumpleEv(e))).map(rowOf); },
    save: r => {
      const m = metaFor(r.key);
      if (JSON.stringify(r.tags) !== JSON.stringify(m?.tags || []) || JSON.stringify(r.valores) !== JSON.stringify(m?.valores || {})) setMeta(r.key, { tags: r.tags, valores: r.valores });
      if (r._moved) { const { id, tags: _t, valores: _v, _moved, ...ev } = r; saveEvent({ ...ev, id: events.get(r.key)?.id }).catch(() => {}); }
    },
    create: nombre => { const s = day0(Date.now()), d = { ...newDraft(s, true), title: nombre || '(Sin título)', key: 'tmp:' + gid() }; saveEvent(d).catch(() => {}); return rowOf(events.get(d.key) || d); },
    open: r => openEditor(events.get(r.key) || r),
    remove: r => { const e = events.get(r.key); if (e) deleteEvent(e); },
    duplicate: r => { const e = events.get(r.key); if (e) saveEvent({ ...e, key: null, id: null, title: e.title + ' (copia)' }).catch(() => {}); },
  });
}

let flashT; function flash(t) { if (!toast) return; toast.textContent = t; toast.classList.add('on'); clearTimeout(flashT); flashT = setTimeout(() => toast.classList.remove('on'), 2600); }

function go(delta) {
  if (view === 'dia') cursor = addDays(cursor, delta);
  else if (view === 'semana' || view === 'laboral') cursor = addDays(cursor, 7 * delta);
  else if (view === 'mes') { const d = new Date(cursor); cursor = new Date(d.getFullYear(), d.getMonth() + delta, 1).getTime(); }
  else if (view === 'anio') { const d = new Date(cursor); cursor = new Date(d.getFullYear() + delta, 0, 1).getTime(); }
  autoScroll = true; render(); refresh();
}
function setView(v) { view = v; L.set('view', v); autoScroll = true; render(); if (v !== 'tabla') refresh(); }
export async function connect() {
  if (!gcal.configured) return flash('Falta el acceso a Google');
  const ok = await gcal.signIn();
  if (ok) { cals = []; await refresh(); }
}

/* =================== tocar y arrastrar en la rejilla =================== */
// Tocar un hueco (dedo, Pencil o ratón) → evento nuevo a esa hora (bloques de 30 min).
// Mover un evento: mantenerlo pulsado ~½ s hasta que «se levanta» (con ratón basta arrastrar), soltarlo en otro sitio
// y confirmar «Mover». Así no se mueve nada sin querer al desplazar la vista.
let swallowClick = 0, dragActive = false;
const SNAP = 15; // minutos
function slotAt(x, y) {
  const col = document.elementsFromPoint(x, y).map(n => n.closest?.('[data-col]')).find(Boolean);
  if (!col) return null;
  const r = col.getBoundingClientRect();
  return { col, day: +col.dataset.col, mins: (y - r.top) / hpx * 60 };
}
function ghost(col, startMin, durMin, label, cls = '') {
  root.querySelectorAll('.cal-ghost').forEach(g => g.remove());
  const g = document.createElement('div');
  g.className = 'cal-ghost ' + cls;
  g.style.top = startMin / 60 * hpx + 'px'; g.style.height = Math.max(20, durMin / 60 * hpx - 2) + 'px';
  g.innerHTML = label; col.appendChild(g); return g;
}
function dayAt(x, y) { // casilla de día (mes) o de «todo el día» (semana) bajo el dedo
  const el = document.elementsFromPoint(x, y).map(n => n.closest?.('[data-mday],[data-adday]')).find(Boolean);
  return el ? { el, day: +(el.dataset.mday || el.dataset.adday) } : null;
}
const clearDrop = () => root?.querySelectorAll('.cal-drop').forEach(n => n.classList.remove('cal-drop'));
function setupPointer(el) {
  let p = null; // { id, type, x, y, t, ev?, timer, drag, target }
  // con el dedo o el lápiz hay que mantener pulsado HOLD ms (quieto) para mover o alargar un evento: así no se mueve sin querer
  const HOLD = 3000, STILL = 14;
  const fmtSlot = (day, min) => `${hm(day + min * 6e4)}`;
  const cancel = () => { if (p?.timer) clearTimeout(p.timer); if (p) { clearTimeout(p.hold); p.src?.classList.remove('cal-hold'); clearDrop(); } if (p?.rs) { p.src?.classList.remove('cal-lift'); root.querySelectorAll('.cal-ghost').forEach(g => g.remove()); } if (p?.drag) { dragActive = false; p.src?.classList.remove('cal-lift'); root.querySelectorAll('.cal-ghost').forEach(g => g.remove()); } p = null; };
  const lift = () => {
    if (!p || p.drag) return;
    p.drag = true; dragActive = true; clearTimeout(p.hold); p.src.classList.remove('cal-hold'); p.src.classList.add('cal-lift'); navigator.vibrate?.(15);
    if (p.chip) { moveChip(p.x, p.y); return; }
    const s = slotAt(p.x, p.y); p.grab = s ? s.mins - (p.ev.start - s.day) / 6e4 : 0; // dónde se cogió el evento
    move(p.x, p.y);
  };
  const moveChip = (x, y) => {
    const g = dayAt(x, y); clearDrop(); if (!g) { p.target = null; return; }
    g.el.classList.add('cal-drop'); p.target = { delta: Math.round((g.day - p.grabDay) / DAY) };
  };
  const move = (x, y) => {
    const s = slotAt(x, y); if (!s) return;
    const dur = (p.ev.end - p.ev.start) / 6e4;
    let st = Math.round((s.mins - p.grab) / SNAP) * SNAP; st = Math.max(0, Math.min(24 * 60 - SNAP, st));
    p.target = { day: s.day, min: st };
    ghost(s.col, st, dur, `<b>${esc(p.ev.title)}</b><span>${fmtSlot(s.day, st)} – ${fmtSlot(s.day, st + dur)}</span>`, 'mv');
  };
  el.addEventListener('pointerdown', e => {
    if (p && p.id !== e.pointerId) { cancel(); return; } // segundo dedo = pellizco
    if (e.button > 0 || e.target.closest('.cal-mv,#calDay,#calMenu')) return;
    // eventos del mes y de «todo el día»: mantener pulsado y arrastrar a otro día
    const chip = e.target.closest('.cal-wk .cal-ev[data-ev], .cal-adw .cal-ev[data-ev]');
    if (chip) {
      cancel();
      const ev = events.get(chip.dataset.ev), g = dayAt(e.clientX, e.clientY);
      if (!ev || !writable(calOf(ev.calId)) || ev.key.startsWith('tmp:') || !g) return;
      p = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: Date.now(), ev, src: chip, chip: true, grabDay: g.day };
      if (e.pointerType !== 'mouse') { p.hold = setTimeout(() => p?.src.classList.add('cal-hold'), 250); p.timer = setTimeout(lift, HOLD); }
      return;
    }
    if (!e.target.closest('.cal-scroll')) return;
    cancel();
    const evEl = e.target.closest('.cal-tev');
    p = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: Date.now() };
    // asa inferior: alargar o acortar el evento arrastrando (ratón, dedo o Pencil), sin esperar
    if (e.target.closest('.cal-rz') && evEl) {
      const ev = events.get(evEl.dataset.ev);
      if (ev) { p.ev = ev; p.src = evEl; p.resize = true; p.top = e.target.closest('.cal-rz').classList.contains('top'); p.colEl = evEl.closest('[data-col]');
        if (e.pointerType === 'mouse') { p.armed = true; e.preventDefault(); }
        else p.timer = setTimeout(() => { if (p && p.resize) { p.armed = true; p.src.classList.add('cal-lift'); navigator.vibrate?.(15); } }, HOLD);
        return; }
    }
    if (evEl) {
      const ev = events.get(evEl.dataset.ev);
      if (ev && writable(calOf(ev.calId)) && !ev.key.startsWith('tmp:')) { p.ev = ev; p.src = evEl; if (e.pointerType !== 'mouse') { p.hold = setTimeout(() => p?.src.classList.add('cal-hold'), 250); p.timer = setTimeout(lift, HOLD); } }
    }
  });
  el.addEventListener('pointermove', e => {
    if (!p || e.pointerId !== p.id) return;
    p.x = e.clientX; p.y = e.clientY;
    const far = Math.hypot(p.x - p.x0, p.y - p.y0) > (p.type === 'mouse' ? 8 : STILL);
    if (p.resize && !p.armed) { if (far) cancel(); return; } // aún no se ha mantenido pulsado: es un desplazamiento
    if (p.resize) {
      e.preventDefault();
      if (!p.rs && Math.abs(p.y - p.y0) < 4) return;
      if (!p.rs) { p.rs = true; dragActive = true; p.src.classList.add('cal-lift'); }
      const day = +p.colEl.dataset.col, r = p.colEl.getBoundingClientRect(), stMin = (p.ev.start - day) / 6e4;
      if (p.top) { // asa de arriba: cambia la hora de inicio y deja igual la de fin
        const enMin = (p.ev.end - day) / 6e4;
        let st = Math.round(((p.y - r.top) / hpx * 60) / SNAP) * SNAP; st = Math.max(0, Math.min(enMin - SNAP, st));
        p.newStart = day + st * 6e4;
        ghost(p.colEl, st, enMin - st, `<b>${esc(p.ev.title)}</b><span>${fmtSlot(day, st)} – ${fmtSlot(day, enMin)}</span>`, 'mv');
        return;
      }
      let en = Math.round(((p.y - r.top) / hpx * 60) / SNAP) * SNAP; en = Math.max(stMin + SNAP, Math.min(24 * 60, en));
      p.newEnd = day + en * 6e4;
      ghost(p.colEl, stMin, en - stMin, `<b>${esc(p.ev.title)}</b><span>${fmtSlot(day, stMin)} – ${en >= 24 * 60 ? '24:00' : fmtSlot(day, en)}</span>`, 'mv');
      return;
    }
    if (p.drag) { e.preventDefault(); if (p.chip) moveChip(p.x, p.y); else move(p.x, p.y); return; }
    if (far) {
      if (p.ev && p.type === 'mouse') { lift(); return; }  // con ratón, arrastrar directamente
      cancel();                                              // con el dedo: era un desplazamiento, no un toque
    }
  });
  // mientras se arrastra un evento, que la vista no se desplace
  el.addEventListener('touchmove', e => {
    if (p?.drag || (p?.resize && p.armed)) { e.preventDefault(); return; }
    // manteniendo pulsado un evento: los temblores del dedo no deben empezar a desplazar la vista (si no, el navegador cancela la pulsación)
    if (p?.ev && e.touches.length === 1) { const t = e.touches[0]; if (Math.hypot(t.clientX - p.x0, t.clientY - p.y0) <= STILL) e.preventDefault(); }
  }, { passive: false });
  el.addEventListener('pointercancel', e => { if (p && !p.drag) cancel(); });
  el.addEventListener('pointerup', e => {
    if (!p || e.pointerId !== p.id) return;
    const q = p; if (q.timer) clearTimeout(q.timer); clearTimeout(q.hold); q.src?.classList.remove('cal-hold'); p = null;
    if (q.chip) {
      clearDrop();
      if (!q.drag) return; // toque normal: lo abre el clic
      swallowClick = Date.now() + 400; setTimeout(() => { dragActive = false; }, 50);
      q.src.classList.remove('cal-lift');
      if (Math.hypot(q.x - q.x0, q.y - q.y0) < 10) { openMenu(q.ev, q.x0, q.y0); return; } // mantener y soltar sin mover → menú
      if (!q.target || !q.target.delta) return;
      const d = new Date(q.ev.start); d.setDate(d.getDate() + q.target.delta);
      confirmMove(q.ev, d.getTime());
      return;
    }
    if (q.resize) {
      if (!q.rs) { q.src?.classList.remove('cal-lift'); return; } // un toque en el asa sin arrastrar: abre el evento como siempre
      swallowClick = Date.now() + 400; setTimeout(() => { dragActive = false; }, 50);
      q.src.classList.remove('cal-lift');
      const ev = q.ev, ne = q.newEnd;
      if (q.top) {
        const ns = q.newStart;
        if (!ns || ns === ev.start) { root.querySelectorAll('.cal-ghost').forEach(g => g.remove()); return; }
        saveEvent({ ...ev, start: ns }).then(() => flash(`Ahora empieza a las ${hm(ns)}`)).catch(() => {}).finally(() => root.querySelectorAll('.cal-ghost').forEach(g => g.remove()));
        return;
      }
      if (!ne || ne === ev.end) { root.querySelectorAll('.cal-ghost').forEach(g => g.remove()); return; }
      saveEvent({ ...ev, end: ne }).then(() => flash(`Ahora termina a las ${hm(ne)}`)).catch(() => {}).finally(() => root.querySelectorAll('.cal-ghost').forEach(g => g.remove()));
      return;
    }
    if (q.drag) {
      swallowClick = Date.now() + 400; setTimeout(() => { dragActive = false; }, 50);
      q.src.classList.remove('cal-lift');
      const ev = q.ev, t = q.target;
      // mantener pulsado y soltar sin mover → menú del evento (como el clic derecho)
      if (!t || Math.hypot(q.x - q.x0, q.y - q.y0) < 10) { root.querySelectorAll('.cal-ghost').forEach(g => g.remove()); if (Math.hypot(q.x - q.x0, q.y - q.y0) < 10) openMenu(ev, q.x0, q.y0); return; }
      const ns = t.day + t.min * 6e4;
      if (ns === ev.start) { root.querySelectorAll('.cal-ghost').forEach(g => g.remove()); return; }
      confirmMove(ev, ns);
      return;
    }
    // pulsación larga (sin mover) sobre un evento que no se puede mover → su menú
    const held = e.target.closest('.cal-tev');
    if (held && q.type !== 'mouse' && !pinching && Date.now() - q.t > 450) { const ev = events.get(held.dataset.ev); if (ev) { swallowClick = Date.now() + 400; openMenu(ev, q.x0, q.y0); } return; }
    // toque en un hueco vacío → evento nuevo
    if (pinching || e.target.closest('.cal-tev,.cal-mv,.cal-fit') || Date.now() - q.t > 700) return;
    const s = slotAt(e.clientX, e.clientY); if (!s) return;
    const st = Math.max(0, Math.min(23.5 * 60, Math.floor(s.mins / 30) * 30));
    swallowClick = Date.now() + 400;
    ghost(s.col, st, 60, `<b>(Nuevo evento)</b><span>${fmtSlot(s.day, st)}</span>`);
    openEditor(newDraft(s.day + st * 6e4, false));
  });
}
function confirmMove(ev, ns) {
  const ne = ns + (ev.end - ev.start);
  const box = document.createElement('div'); box.className = 'cal-mv';
  const cuando = ev.allDay ? cap1(fDayLong.format(ns)) + (ne - ns > DAY ? ' – ' + fDayLong.format(addDays(ne, -1)) : '') : `${cap1(fDayLong.format(ns))}, ${hm(ns)} – ${hm(ne)}`;
  box.innerHTML = `<p>¿Mover <b>${esc(ev.title)}</b> a<br>${esc(cuando)}?${ev.recurring ? '<br><small>Solo este día (es un evento periódico).</small>' : ''}</p><div><button class="cal-b" data-no>Cancelar</button><button class="cal-pri" data-yes>Mover</button></div>`;
  root.querySelector('.cal').appendChild(box);
  const done = () => { box.remove(); root.querySelectorAll('.cal-ghost').forEach(g => g.remove()); };
  box.querySelector('[data-no]').onclick = done;
  box.querySelector('[data-yes]').onclick = async () => { done(); try { await saveEvent({ ...ev, start: ns, end: ne }); flash('Evento movido'); } catch (_) {} };
}
const cap1 = x => x.charAt(0).toUpperCase() + x.slice(1);

/* =================== zoom (pellizcar) =================== */
let pinching = false;
function zoomTo(sc, nh, fy) { // fy: y del punto fijo dentro de la vista
  nh = Math.max(HMIN, Math.min(HMAX, nh)); if (Math.abs(nh - hpx) < 0.2) return;
  const hourAt = (sc.scrollTop + fy) / hpx;
  hpx = nh; zoomed = true; autoScroll = false;
  sc.closest('.cal-grid').style.setProperty('--h', hpx + 'px');
  sc.scrollTop = hourAt * hpx - fy;
}
let rerenderT; const settle = () => { clearTimeout(rerenderT); rerenderT = setTimeout(() => render(), 250); };
function setupPinch(sc) {
  let d0 = 0, h0 = 0;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = t => (t[0].clientY + t[1].clientY) / 2 - sc.getBoundingClientRect().top;
  sc.addEventListener('touchstart', e => { if (e.touches.length === 2) { pinching = true; d0 = dist(e.touches); h0 = hpx; } }, { passive: true });
  sc.addEventListener('touchmove', e => { if (e.touches.length === 2 && d0) { e.preventDefault(); zoomTo(sc, h0 * dist(e.touches) / d0, mid(e.touches)); } }, { passive: false });
  sc.addEventListener('touchend', e => { if (d0 && e.touches.length < 2) { d0 = 0; settle(); setTimeout(() => { pinching = false; }, 300); } });
  // ordenador: Ctrl + rueda o pellizco en el trackpad
  sc.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoomTo(sc, hpx * Math.exp(-e.deltaY * 0.01), e.clientY - sc.getBoundingClientRect().top); settle(); }, { passive: false });
  // Safari (iPad): que el pellizco no amplíe toda la página
  ['gesturestart', 'gesturechange'].forEach(t => sc.addEventListener(t, e => e.preventDefault()));
}

/* =================== menú del evento (clic derecho) =================== */
// Clic derecho sobre un evento (o mantenerlo pulsado y soltar sin moverlo, en el iPad/móvil): editar, duplicar, color,
// cambiar de calendario, eliminar… como en Google Calendar, en lugar del menú del navegador.
const COLNAMES = { 4: 'Flamenco', 11: 'Tomate', 6: 'Mandarina', 5: 'Plátano', 2: 'Salvia', 10: 'Albahaca', 7: 'Pavo real', 9: 'Arándano', 1: 'Lavanda', 3: 'Uva', 8: 'Grafito' };
let menuEv = null;
function hideMenu() { const m = root && $('#calMenu', root); if (m) { m.hidden = true; m.innerHTML = ''; } menuEv = null; }
function openMenu(ev, x, y) {
  ev = events.get(ev.key) || ev; menuEv = ev;
  const m = $('#calMenu', root), c = calOf(ev.calId), rw = writable(c) && !ev.key.startsWith('tmp:');
  const otherCals = rw ? cals.filter(k => writable(k) && k.id !== ev.calId) : [];
  const item = (a, label, extra = '') => `<button type="button" role="menuitem" data-mn="${a}" ${extra}>${label}</button>`;
  const cuando = ev.allDay ? cap1(fDayLong.format(ev.start)) : `${cap1(fDayLong.format(ev.start))} · ${hm(ev.start)} – ${hm(ev.end)}`;
  m.innerHTML = `<div class="cal-mh"><i style="--c:${colorOf(ev)}"></i><div><b>${esc(ev.title)}</b><span>${esc(cuando)}</span></div></div>
   ${item('open', rw ? 'Editar' : 'Ver detalles')}
   ${rw ? item('dup', 'Duplicar') : ''}
   ${rw ? `<div class="cal-msep"></div><div class="cal-mcol" role="group" aria-label="Color">${coloresHTML(ev.colorId, c?.color)}</div>` : ''}
   ${otherCals.length ? `<div class="cal-msep"></div>${otherCals.map(k => item('mv', `Pasar a ${esc(calName(k))}`, `data-cal="${esc(k.id)}"`)).join('')}` : ''}
   ${ev.link ? `<div class="cal-msep"></div><a role="menuitem" href="${esc(ev.link)}" target="_blank" rel="noopener" data-mn="google">Abrir en Google Calendar</a>` : ''}
   ${rw ? `<div class="cal-msep"></div>${item('del', ev.recurring ? 'Eliminar (solo este día)' : 'Eliminar', 'class="danger"')}` : ''}`;
  m.hidden = false;
  // que quepa en pantalla
  const host = root.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) - host.left + 'px';
  m.style.top = Math.max(8, y + h > innerHeight - 8 ? y - h : y) - host.top + 'px';
  m.querySelector('[data-mn]')?.focus({ preventScroll: true });
}
async function menuAction(e) {
  const ev = menuEv && (events.get(menuEv.key) || menuEv); if (!ev) return;
  const col = e.target.closest('[data-color]');
  if (col) { hideMenu(); if ((ev.colorId || '') === col.dataset.color) return; try { await saveEvent({ ...ev, colorId: col.dataset.color }); } catch (_) {} return; }
  const b = e.target.closest('[data-mn]'); if (!b) return;
  const a = b.dataset.mn;
  if (a === 'google') { hideMenu(); return; }
  if (a === 'del' && !b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = '¿Eliminar? Pulsa otra vez'; return; }
  hideMenu();
  if (a === 'open') return openEditor(ev);
  if (a === 'dup') { try { await saveEvent({ ...ev, key: null, id: null, recurring: false, link: '', title: ev.title + ' (copia)' }); flash('Evento duplicado'); } catch (_) {} return; }
  if (a === 'mv') { const k = calOf(b.dataset.cal); try { await saveEvent({ ...ev, calId: b.dataset.cal }); flash('Pasado a ' + calName(k)); } catch (_) {} return; }
  if (a === 'del') return deleteEvent(ev);
}
function setupMenu(el) {
  el.addEventListener('contextmenu', e => {
    if (e.target.closest('.cal-ed,.cal-tbl,input,textarea,select')) return; // ahí, el menú normal
    const evEl = e.target.closest('[data-ev]');
    if (!evEl) { if (e.target.closest('#calMenu')) e.preventDefault(); return; }
    e.preventDefault();
    if (dragActive) return; // la pulsación larga del dedo ya está moviendo el evento
    const ev = events.get(evEl.dataset.ev); if (!ev) return;
    // en táctil, en la rejilla horaria el menú sale al soltar la pulsación larga (si no se movió el evento);
    // en los eventos de todo el día y del mes, la pulsación larga ya lo abre (ver abajo)
    if (e.pointerType && e.pointerType !== 'mouse') return;
    openMenu(ev, e.clientX, e.clientY);
  });
  // mantener pulsado un evento de todo el día o del mes (dedo o Pencil) → su menú; también en el iPad, que no lanza «contextmenu»
  let lp = null;
  el.addEventListener('pointerdown', e => {
    clearTimeout(lp?.t); lp = null;
    const chip = e.target.closest('.cal-ev[data-ev]'); if (!chip || e.pointerType === 'mouse') return;
    { const ev0 = events.get(chip.dataset.ev); if (ev0 && writable(calOf(ev0.calId)) && !ev0.key.startsWith('tmp:') && chip.closest('.cal-wk,.cal-adw')) return; } // se mueven con la pulsación de 3 s
    const x = e.clientX, y = e.clientY;
    lp = { x, y, t: setTimeout(() => { const ev = events.get(chip.dataset.ev); lp = null; if (ev) { swallowClick = Date.now() + 600; navigator.vibrate?.(15); openMenu(ev, x, y); } }, 500) };
  });
  el.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) { clearTimeout(lp.t); lp = null; } });
  ['pointerup', 'pointercancel'].forEach(t => el.addEventListener(t, () => { if (lp) { clearTimeout(lp.t); lp = null; } }));
  const m = $('#calMenu', el);
  m.addEventListener('click', menuAction);
  m.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); hideMenu(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); const l = [...m.querySelectorAll('[data-mn],[data-color]')], i = l.indexOf(document.activeElement);
      l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus();
    }
  });
  document.addEventListener('pointerdown', e => { if (menuEv && !e.target.closest('#calMenu')) hideMenu(); }, true);
  addEventListener('resize', () => hideMenu());
  el.addEventListener('wheel', e => { if (menuEv && !e.target.closest('#calMenu')) hideMenu(); }, { passive: true });
}

/* =================== montaje =================== */
export async function mount(el) {
  root = el; el.innerHTML = HTML; toast = document.getElementById('toast');
  await col.init(); await espCol.init(); await tags.init(); tags.system(SYS, 'Calendario'); seedEsp(); cargaCatalogo();
  cals = (await kv.get('cal:cals')) || [];
  ((await kv.get('cal:events')) || []).forEach(e => { if (!e.key.startsWith('tmp:')) events.set(e.key, e); });
  buildTable(); render(); dispatchEvent(new Event('pabe:cal'));
  el.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'undo') return stepUndo(-1);
    if (a === 'redo') return stepUndo(1);
    if (a === 'today') { cursor = day0(Date.now()); autoScroll = true; render(); refresh(); return; }
    if (a === 'prev') return go(-1);
    if (a === 'next') return go(1);
    if (a === 'conn') return connect();
    const v = e.target.closest('[data-v]'); if (v) { if (!plainClick(e)) return; e.preventDefault(); return route(v.dataset.v); }
    if (e.target.closest('#calConn')) return gcal.ready ? refresh() : connect();
    if (e.target.closest('#calCals')) return openCals(e.target.closest('#calCals'));
    if (!e.target.closest('#calPop')) $('#calPop', root).hidden = true;
    if (Date.now() < swallowClick) return;
    if (e.target.closest('#calDay')) { if (e.target.closest('[data-dx],[data-ev],[data-goday],[data-dnew]')) closeDay(); else return; }
    const dn = e.target.closest('[data-dnew]'); if (dn) return openEditor(newDraft(+dn.dataset.dnew + 10 * 36e5, false));
    const da = e.target.closest('[data-dayall]'); if (da) return openDay(+da.dataset.dayall);
    const yd = e.target.closest('[data-yday]'); if (yd) return openDay(+yd.dataset.yday);
    if (e.target.closest('[data-fechas]')) return openFechas();
    if (e.target.closest('[data-espsw]')) { espOn = !espOn; L.set('esp', espOn); render(); return; }
    if (filtroClick(e)) { render(); return; }
    if (e.target.closest('[data-fit]')) { zoomed = false; autoScroll = true; render(); return; }
    const ev = e.target.closest('[data-ev]'); if (ev) { const x = events.get(ev.dataset.ev); if (x) openEditor(x); return; }
    const gd = e.target.closest('[data-goday]'); if (gd) { cursor = +gd.dataset.goday; setView('dia'); return; }
    const dh = e.target.closest('[data-day]'); if (dh) { cursor = +dh.dataset.day; setView('dia'); return; }
    const ad = e.target.closest('[data-adday]'); if (ad) return openEditor(newDraft(+ad.dataset.adday, true));
    const mc = e.target.closest('[data-mday]'); if (mc && innerWidth < 700) return openDay(+mc.dataset.mday); /* en el móvil, tocar un día enseña todo lo de ese día */
    if (mc) return openEditor(newDraft(+mc.dataset.mday + 10 * 36e5, false));
  });
  setupPointer(el); setupMenu(el);
  on('ui', d => { if (d?.key === 'cal-fechas' && view === 'anio') render(); });
  // deslizar a izquierda/derecha para cambiar de día/semana/mes (móvil y tablet)
  let sx = null, sy = null;
  el.addEventListener('touchstart', e => { if (e.target.closest('.cal-ed,.cal-tbl,.pop')) { sx = null; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => { if (sx == null) return; if (dragActive || pinching || Date.now() < swallowClick) { sx = null; return; } const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1); sx = null; }, { passive: true });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('#calDay', root)?.hidden === false) { closeDay(); return; }
    if (!root.isConnected || root.closest('[hidden]') || e.target.closest('input,textarea,select,[contenteditable]') || editing) return;
    if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1);
    else if (e.key === 't') { cursor = day0(Date.now()); autoScroll = true; render(); refresh(); }
    else if (e.key === 'd') setView('dia'); else if (e.key === 's') setView('semana'); else if (e.key === 'l' || e.key === '5') setView('laboral'); else if (e.key === 'm') setView('mes'); else if (e.key === 'a') setView('anio');
  });
  on('change', d => { if (d?.col === 'calendario' && view === 'tabla') table.render(); if (d?.col === 'viajes' && espOn && view === 'anio') render(); });
  on('remote', d => { if (d?.col === 'viajes' && espOn && view === 'anio') render(); });
  on('tags', () => { if (view === 'tabla') table.render(); });
  on('sync', x => { if (x.state === 'ok') etiquetaCumples(); });
  gcal.onAuth(ok => { paintState(); if (ok) refresh(); dispatchEvent(new Event('pabe:cal')); });
  // se pinta ya con lo guardado en el dispositivo; Google se consulta en segundo plano (sin esperar al permiso)
  if (gcal.ready) refresh(); else gcal.load().catch(() => {});
  // al volver a la pestaña y cada minuto, traer cambios hechos desde Google Calendar
  clearInterval(refreshT); refreshT = setInterval(() => { if (gcal.ready && document.visibilityState === 'visible' && !editing) refresh(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && gcal.ready) refresh(); });
  setInterval(() => { if (!editing && (view === 'dia' || view === 'semana' || view === 'laboral')) { const n = root.querySelector('.cal-now'); if (n) { const d = new Date(); n.style.top = `calc(${d.getHours() + d.getMinutes() / 60} * var(--h))`; } } }, 60000);
}
// Entrar es instantáneo: se pinta con lo que ya hay y se actualiza con Google por detrás (si no se hizo hace nada)
export function enter() { autoScroll = true; zoomed = false; render(); if (gcal.ready && Date.now() - lastFetch > 20000) refresh(); }
export function leave() { hideMenu(); }
// #calendario/dia|laboral|semana|mes|tabla · #calendario/nuevo (se pueden abrir en otra pestaña)
export function route(sub) { if (sub === 'nuevo') return newEvent(); if (!['dia', 'laboral', 'semana', 'mes', 'anio', 'tabla'].includes(sub)) return; setView(sub); if (location.hash.startsWith('#calendario')) history.replaceState(null, '', '#calendario/' + sub); }
export function newEvent() { const n = new Date(); n.setMinutes(0, 0, 0); openEditor(newDraft((view === 'dia' || view === 'semana' || view === 'laboral') && cursor !== day0(Date.now()) ? cursor + 10 * 36e5 : n.getTime() + 36e5, false)); }

/* =================== agente =================== */
const parseWhen = s => { if (!s) return NaN; return /^\d{4}-\d{2}-\d{2}$/.test(s) ? parseDay(s) : new Date(s.length === 16 ? s + ':00' : s).getTime(); };
const findCal = name => { if (!name) return defaultCal(); const n = nrm(name); return cals.find(c => nrm(calName(c)) === n || nrm(c.nombre) === n || nrm(c.id) === n) || cals.find(c => nrm(calName(c)).includes(n) || nrm(c.nombre).includes(n)) || (/empresa|trabajo|is homes|i&s/.test(n) ? calOf(EMPRESA) : /personal|mio|mío/.test(n) ? cals.find(c => c.primary) : null); };
const brief = e => ({ id: e.key, titulo: e.title, calendario: calName(calOf(e.calId)), todo_el_dia: e.allDay, inicio: e.allDay ? ymd(e.start) : ymd(e.start) + ' ' + hm(e.start), fin: e.allDay ? ymd(addDays(e.end, -1)) : ymd(e.end) + ' ' + hm(e.end), lugar: e.loc || undefined, descripcion: e.desc ? e.desc.slice(0, 300) : undefined, etiquetas: tagNames(e.key), periodico: e.recurring || undefined });
async function ensure(a, b) { if (!gcal.ready) throw new Error('Google Calendar no está conectado: pide a Patrick que toque «Conectar Google».'); await fetchRange(a, b); }

export const agentDef = {
  nombre: 'Calendario',
  context: () => `Ahora son las ${hm(Date.now())} (hora de San Sebastián). Vista: ${view}, mostrando ${fDayLong.format(cursor)}. Calendarios: ${cals.filter(c => c.on).map(calName).join(', ') || 'sin conectar'}${gcal.ready ? '' : ' (Google Calendar no está conectado ahora)'}. «Personal» es su calendario por defecto; «I&S Homes» es el de su empresa.`,
  tools: [
    { name: 'ver_agenda', label: 'Mirando tu agenda', description: 'Lista los eventos de Google Calendar entre dos fechas (AAAA-MM-DD, ambas incluidas), opcionalmente filtrando por texto o calendario. Devuelve hasta 60.',
      input_schema: { type: 'object', properties: { desde: { type: 'string' }, hasta: { type: 'string' }, texto: { type: 'string' }, calendario: { type: 'string' } }, required: ['desde', 'hasta'] },
      run: async ({ desde, hasta, texto, calendario }) => {
        const a = parseDay(desde), b = addDays(parseDay(hasta), 1); await ensure(a, b);
        let l = visibleEvents().filter(e => inRange(e, a, b));
        if (calendario) { const c = findCal(calendario); if (c) l = l.filter(e => e.calId === c.id); }
        if (texto) { const w = nrm(texto).split(/\s+/); l = l.filter(e => { const h = nrm([e.title, e.loc, e.desc, tagNames(e.key).join(' ')].join(' ')); return w.every(x => h.includes(x)); }); }
        l.sort((x, y) => x.start - y.start); return { total: l.length, eventos: l.slice(0, 60).map(brief) };
      } },
    { name: 'crear_evento', label: 'Creando el evento', description: 'Crea un evento en Google Calendar. inicio/fin en hora local: «AAAA-MM-DDTHH:MM», o «AAAA-MM-DD» si es de todo el día. Si no hay fin, dura 1 hora (o un día). Calendario: «Personal» (por defecto) o «I&S Homes». Puede repetirse: repetir + (si es por semanas) dias + hasta (último día, opcional).',
      input_schema: { type: 'object', properties: { titulo: { type: 'string' }, inicio: { type: 'string' }, fin: { type: 'string' }, todo_el_dia: { type: 'boolean' }, calendario: { type: 'string' }, lugar: { type: 'string' }, descripcion: { type: 'string' }, etiquetas: { type: 'array', items: { type: 'string' } }, repetir: { type: 'string', enum: ['cada día', 'lunes a viernes', 'cada semana', 'cada 2 semanas', 'cada mes', 'cada año'] }, dias: { type: 'array', items: { type: 'string', enum: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] } }, hasta: { type: 'string', description: 'AAAA-MM-DD' } }, required: ['titulo', 'inicio'] },
      run: async ({ titulo, inicio, fin, todo_el_dia, calendario, lugar, descripcion, etiquetas, repetir, dias, hasta }) => {
        if (!gcal.ready) return { error: 'Google Calendar no está conectado' };
        const allDay = todo_el_dia ?? /^\d{4}-\d{2}-\d{2}$/.test(inicio), s = parseWhen(inicio); if (isNaN(s)) return { error: 'Fecha de inicio no válida' };
        let en = fin ? parseWhen(fin) : NaN; if (allDay && fin && /^\d{4}-\d{2}-\d{2}$/.test(fin)) en = addDays(en, 1); if (isNaN(en) || en <= s) en = allDay ? addDays(s, 1) : s + 36e5;
        const c = findCal(calendario); if (!c || !writable(c)) return { error: 'No encuentro ese calendario o es de solo lectura' };
        const f = { key: null, id: null, calId: c.id, title: titulo, allDay, start: allDay ? day0(s) : s, end: en, loc: lugar || '', desc: descripcion || '' };
        if (repetir) {
          const tipo = { 'cada día': 'dia', 'lunes a viernes': 'lab', 'cada semana': 'sem', 'cada 2 semanas': 'sem2', 'cada mes': 'mes', 'cada año': 'anio' }[repetir]; if (!tipo) return { error: 'Repetición no válida' };
          const D = (dias || []).map(x => DIAS2[WDN.findIndex(w => nrm(w) === nrm(x))]).filter(Boolean), k = await guardarSerie(f, f, { f: tipo, dias: D.length ? D : [DIAS2[new Date(s).getDay()]], hasta: /^\d{4}-\d{2}-\d{2}$/.test(hasta || '') ? hasta : '' }, 'todos');
          if (etiquetas?.length) await setMeta(k, { tags: tagIds(etiquetas) });
          const p = [...events.values()].filter(e => claveSerie(e.calId, e.serie) === k).sort((x, y) => x.start - y.start)[0];
          cursor = day0(p ? p.start : s); if (view === 'tabla' || view === 'mes') view = 'semana'; render();
          return { ok: true, se_repite: repetir, primer_evento: p ? brief(p) : undefined };
        }
        const n = await saveEvent(f);
        if (etiquetas?.length) await setMeta(n.key, { tags: tagIds(etiquetas) });
        cursor = day0(n.start); if (view === 'tabla' || view === 'mes') view = 'semana'; render();
        return { ok: true, evento: brief(n) };
      } },
    { name: 'cambiar_evento', label: 'Cambiando el evento', description: 'Cambia un evento existente (id de ver_agenda): título, inicio, fin, lugar, descripción, calendario o etiquetas. Si solo cambia el inicio, se mantiene la duración. No borra eventos.',
      input_schema: { type: 'object', properties: { id: { type: 'string' }, titulo: { type: 'string' }, inicio: { type: 'string' }, fin: { type: 'string' }, todo_el_dia: { type: 'boolean' }, lugar: { type: 'string' }, descripcion: { type: 'string' }, calendario: { type: 'string' }, etiquetas: { type: 'array', items: { type: 'string' } } }, required: ['id'] },
      run: async ({ id, titulo, inicio, fin, todo_el_dia, lugar, descripcion, calendario, etiquetas }) => {
        const e = events.get(id); if (!e) return { error: 'No encuentro ese evento; búscalo primero con ver_agenda' };
        const f = { ...e }; if (titulo != null) f.title = titulo; if (lugar != null) f.loc = lugar; if (descripcion != null) f.desc = descripcion; if (todo_el_dia != null) f.allDay = todo_el_dia;
        const dur = e.end - e.start;
        if (inicio) { const s = parseWhen(inicio); if (isNaN(s)) return { error: 'Inicio no válido' }; f.start = f.allDay ? day0(s) : s; f.end = f.start + (f.allDay && !e.allDay ? DAY : dur); }
        if (fin) { let en = parseWhen(fin); if (f.allDay && /^\d{4}-\d{2}-\d{2}$/.test(fin)) en = addDays(en, 1); if (!isNaN(en) && en > f.start) f.end = en; }
        if (calendario) { const c = findCal(calendario); if (!c || !writable(c)) return { error: 'Ese calendario no existe o es de solo lectura' }; f.calId = c.id; }
        if (!writable(calOf(e.calId))) return { error: 'Ese evento está en un calendario de solo lectura' };
        const n = await saveEvent(f); if (etiquetas) await setMeta(n.key, { tags: tagIds(etiquetas) });
        return { ok: true, evento: brief(n) };
      } },
    { name: 'ir_a_fecha', label: 'Abriendo el calendario', description: 'Muestra en pantalla una fecha (AAAA-MM-DD) en la vista indicada: dia, laboral (5 días, lunes a viernes), semana, mes o tabla.',
      input_schema: { type: 'object', properties: { fecha: { type: 'string' }, vista: { type: 'string', enum: ['dia', 'laboral', 'semana', 'mes', 'tabla'] } }, required: ['fecha'] },
      run: ({ fecha, vista }) => { const d = parseDay(fecha); if (isNaN(d)) return { error: 'Fecha no válida' }; cursor = d; setView(vista || view); return { ok: true }; } },
    { name: 'listar_calendarios', label: 'Mirando tus calendarios', description: 'Lista los calendarios de Google conectados, si se ven y si se pueden editar.',
      input_schema: { type: 'object', properties: {} },
      run: () => ({ conectado: gcal.ready, calendarios: cals.map(c => ({ nombre: calName(c), visible: c.on, editable: writable(c) })), falta_compartir_I_S_Homes: needShare || undefined }) },
  ]
};
