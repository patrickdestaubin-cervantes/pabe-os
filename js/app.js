// PABE OS — carcasa: carril de módulos, botón +, estado de Drive
import { drive } from './drive.js';
import { CONFIG } from './config.js';
import { on, sync, syncNow, startSync, kv } from './store.js';
import { supa, realtime } from './supa.js';
import * as notas from './modules/notas.js';
import * as finanzas from './modules/finanzas.js';
import * as calendario from './modules/calendario.js';
import * as dia from './modules/dia.js';
import * as natural from './modules/natural.js';
import * as viajes from './modules/viajes.js';
import * as ajustes from './modules/ajustes.js';
import { agente, mountAgent, pullSettings } from './agente.js';
import { plainClick } from './ui.js';
import { OWNER_EMAIL, space } from './space.js';

const $ = s => document.querySelector(s);
// Módulos de PABE. «mod»: módulo ya integrado en esta web. «url»: módulo que aún vive en su propia web de pruebas.
// Para añadir uno nuevo: una línea aquí + su botón en el carril (index.html).
const MODULOS = [
  { id: 'dia', nombre: 'Orden del día', descripcion: 'Lo importante de cada día', mod: dia },
  { id: 'notas', nombre: 'Notas', mod: notas },
  { id: 'calendario', nombre: 'Calendario', descripcion: 'Tu Google Calendar: Personal e I&S Homes', mod: calendario },
  { id: 'finanzas', nombre: 'Finanzas', descripcion: 'Movimientos, cuentas y patrimonio', mod: finanzas },
  { id: 'natural', nombre: 'Método Natural', descripcion: 'Gráficas sintotérmicas de Berna y Patrick', mod: natural },
  { id: 'viajes', nombre: 'Viajes', descripcion: 'Vuelos, alojamiento, coche, documentos y cosas que hacer de cada viaje', mod: viajes },
];
const MODS = Object.fromEntries(MODULOS.map(m => [m.id, m]));
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function paintModulo(m) {
  const icon = document.querySelector(`.mod[data-m="${m.id}"] svg`)?.outerHTML.replace(/width="20" height="20"/, 'width="44" height="44"') || '';
  $('#soonBody').innerHTML = `<div class="soon-ic">${icon}</div><h2>${escH(m.nombre)}</h2><p>${escH(m.descripcion || '')}</p>${m.url ? `<a class="soon-go" href="${escH(m.url)}" target="_blank" rel="noopener">Abrir ${escH(m.nombre)}</a>` : ''}`;
}
let current = null;

// Rutas con dirección propia (#módulo/subruta): así cualquier botón se puede abrir en otra pestaña
// (clic derecho → «Abrir en pestaña nueva», Ctrl/⌘+clic o clic con la rueda). Ej.: #notas/nueva, #notas/<id>, #calendario/semana, #finanzas/ctas
const PLUS = { calendario: ['#calendario/nuevo', 'Evento nuevo'], dia: ['#dia/nuevo', 'Compromiso nuevo'], natural: ['#natural/nuevo', 'Gráfica nueva'], viajes: ['#viajes/nuevo', 'Nuevo en Viajes'] };
// Módulos ya montados. Si se pulsa uno antes de que termine de montarse, se muestra en cuanto esté (sin esperar al resto).
const mounted = new Set(); let pending = null;
function go(m, keep, sub) {
  if (m === 'ajustes') { m = 'finanzas'; sub = 'aj'; } /* Ajustes es ahora una pestaña de Finanzas */
  if (!MODS[m]) m = 'notas';
  if (current && current !== m && mounted.has(current)) MODS[current].mod?.leave?.();
  const entering = current !== m; current = m;
  document.querySelectorAll('.mod').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.dataset.view !== (MODS[m].mod ? m : 'soon'); });
  if (!MODS[m].mod) paintModulo(MODS[m]);
  const [href, label] = PLUS[m] || ['#notas/nueva', 'Nota nueva']; const pl = $('#plus'); pl.href = href; pl.title = label; pl.setAttribute('aria-label', label);
  const run = () => { if (entering && !keep && !(m === 'notas' && sub && sub !== 'todas')) MODS[m].mod?.enter?.(); if (sub) MODS[m].mod?.route?.(sub); };
  if (MODS[m].mod && !mounted.has(m)) pending = { m, run: pending?.m === m ? (() => { const a = pending.run; return () => { a(); run(); }; })() : run };
  else { pending = null; run(); }
  const h = location.hash.slice(1), base = h.split('/')[0];
  if (base !== m || (sub && ['nueva', 'nuevo'].includes(sub))) history.replaceState(null, '', '#' + m + (sub && !['nueva', 'nuevo', 'todas'].includes(sub) ? '/' + sub : ''));
}
function markMounted(id) { mounted.add(id); if (pending?.m === id) { const r = pending.run; pending = null; r(); } }
const fromHash = () => { const [m, ...r] = location.hash.slice(1).split('/'); go(m || 'notas', false, r.join('/') || null); };

/* ---------- estado de la sincronía (punto + botón) ---------- */
const needLogin = () => !supa.signedIn || drive.missing;
function paintSync() {
  const b = $('#drv'), s = sync.state;
  if (needLogin()) { b.className = 'drv auth'; b.textContent = 'Conectar Google'; b.title = 'Inicia sesión con tu cuenta personal de Google (una sola vez en este dispositivo)'; return; }
  b.className = 'drv ' + s;
  b.textContent = s === 'syncing' ? 'Guardando…' : s === 'error' ? (sync.msg || 'Error al guardar') : s === 'auth' ? 'Conectar Google' : realtime.up ? 'Sincronizado' : 'Guardado';
  b.title = s === 'ok' ? (realtime.up ? 'Todo guardado y conectado en tiempo real con tus otros dispositivos. Copia en tu Drive (06 PABE OS).' : 'Guardado. Reconectando el tiempo real…') : '';
}
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 5000); }

// Borrón y cuenta nueva: si cambia CONFIG.epoch, se vacía la copia local de este dispositivo (Drive manda)
async function resetIfNeeded() {
  let cur = null; try { cur = localStorage.getItem('pabe:epoch'); } catch (e) {}
  if (cur === CONFIG.epoch) return;
  await new Promise(ok => { try { const r = indexedDB.deleteDatabase('pabe-os'); r.onsuccess = r.onerror = r.onblocked = () => ok(); } catch (e) { ok(); } });
  try { Object.keys(localStorage).filter(k => k.startsWith('pabe:') && k !== 'pabe:sb' && k !== 'pabe:device' && !k.startsWith('pabe:ag:') && !k.startsWith('pabe:kind') && !k.startsWith('pabe:pen') && !k.startsWith('pabe:shapes') && k !== 'pabe:sawPen').forEach(k => localStorage.removeItem(k)); localStorage.setItem('pabe:epoch', CONFIG.epoch); } catch (e) {}
}

// Cada persona empieza en su propio PABE: si en este dispositivo entra otra cuenta, se vacía la copia local de la anterior
async function switchUser() {
  const u = supa.user; if (!u?.id) return false;
  let prev = null; try { prev = localStorage.getItem('pabe:uid'); } catch (e) {}
  const other = prev ? prev !== u.id : (u.email || '').toLowerCase() !== OWNER_EMAIL;
  try { localStorage.setItem('pabe:uid', u.id); } catch (e) {}
  if (!other || (!prev && !(await hasLocalData()))) return false;
  await new Promise(ok => { try { const r = indexedDB.deleteDatabase('pabe-os'); r.onsuccess = r.onerror = r.onblocked = () => ok(); } catch (e) { ok(); } });
  try { Object.keys(localStorage).filter(k => k.startsWith('pabe:') && !['pabe:sb', 'pabe:device', 'pabe:uid', 'pabe:epoch', 'pabe:tok'].includes(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {}
  location.reload(); return true;
}
async function hasLocalData() { try { const dbs = await indexedDB.databases?.(); return !dbs || dbs.some(d => d.name === 'pabe-os'); } catch (e) { return true; } }

// Tras entrar con Google para la app Android: la sesión nueva se va a la app y Chrome conserva la suya
async function toApp() {
  let a = null; try { a = JSON.parse(localStorage.getItem('pabe:applogin') || 'null'); localStorage.removeItem('pabe:applogin'); } catch (e) {}
  if (!a || Date.now() - a.t > 15 * 60000) return false;
  const ses = localStorage.getItem('pabe:sb');
  try { a.prev ? localStorage.setItem('pabe:sb', a.prev) : localStorage.removeItem('pabe:sb'); } catch (e) {}
  document.body.innerHTML = '<p style="font:18px system-ui;padding:40px;text-align:center">Volviendo a la app PABE…<br><br><a href="#" id="volverApp">Tocar aquí si no vuelve sola</a></p>';
  const url = 'intent://sesion#Intent;scheme=pabe;package=com.pabe.os;S.s=' + encodeURIComponent(ses) + ';end';
  document.getElementById('volverApp').href = url;
  location.href = url;
  return true;
}

async function boot() {
  await resetIfNeeded();
  // App Android: abre esta página en Chrome con #applogin para entrar con Google y devolver la sesión a la app
  if (location.hash === '#applogin') {
    try { localStorage.setItem('pabe:applogin', JSON.stringify({ t: Date.now(), prev: localStorage.getItem('pabe:sb') })); } catch (e) {}
    history.replaceState(null, '', location.pathname + '#notas');
    window.__pabeOk = true; supa.login(); return;
  }
  // vuelta del inicio de sesión con Google: la sesión llega en la dirección
  const login = await supa.handleRedirect();
  if (login && !login.error && await toApp()) { window.__pabeOk = true; return; }
  if (login?.error) toast('No se pudo iniciar sesión: ' + login.error);
  else if (login?.google) drive.use(login.google, login.expires_in, CONFIG.scope);
  if (await switchUser()) { window.__pabeOk = true; return; }
  // el permiso de Google (Drive + Calendar) se pide ya, en segundo plano: así el calendario no espera a nadie
  if (supa.signedIn) drive.load().catch(() => {});
  // Dentro de la app Android: módulo Bloqueo (nativo) en la barra
  if (window.PabeApp?.abrirBloqueo) $('#rail [data-m=viajes]').insertAdjacentHTML('afterend', '<a class="mod" data-m="bloqueo" href="#" title="Bloqueo" aria-label="Bloqueo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg></a>');
  $('#rail').addEventListener('click', e => { const b = e.target.closest('.mod'); if (!b || !plainClick(e)) return; e.preventDefault(); if (b.dataset.m === 'bloqueo') return window.PabeApp.abrirBloqueo(); go(b.dataset.m); });
  // «+»: en Calendario crea un evento; en el resto, una nota nueva (clic derecho → abrirlo en otra pestaña)
  $('#plus').onclick = e => { if (!plainClick(e)) return; e.preventDefault(); if (current && MODS[current].mod && !mounted.has(current)) return; if (current === 'calendario') return calendario.newEvent(); if (current === 'dia') return dia.newItem(); if (current === 'natural') return natural.newItem(); if (current === 'viajes') return viajes.newItem(); if (current !== 'notas') go('notas'); else notas.enter(); };
  addEventListener('hashchange', fromHash);
  // ⟳ bajo el «+»: guarda lo que haya pendiente, busca la última versión de PABE y recarga esta pestaña (se queda en el mismo sitio)
  $('#reload').onclick = async () => {
    const b = $('#reload'); b.classList.add('spin');
    try { if (mounted.has(current)) MODS[current]?.mod?.leave?.(); } catch (_) {}
    try { syncNow(); } catch (_) {}
    try { const r = await navigator.serviceWorker?.getRegistration(); await Promise.race([r?.update(), new Promise(ok => setTimeout(ok, 1500))]); } catch (_) {}
    setTimeout(() => location.reload(), 300);
  };
  // quién eres y qué compartes: con la copia guardada se arranca al momento y se comprueba con la nube en segundo plano
  if (supa.signedIn) {
    let c = null; try { c = await kv.get('space'); } catch (_) {}
    if (c && c.uid && c.uid === supa.user?.id) { Object.assign(space, { me: c.me, uid: c.uid, mine: c.mine || [], members: c.members || [], loaded: true }); space.load().catch(() => {}); }
    else await Promise.race([space.load(), new Promise(ok => setTimeout(ok, 4000))]);
  }
  notas.setActiveCheck(() => current === 'notas');
  fromHash(); // se muestra ya el módulo pedido; se monta primero ese, luego el Calendario y el resto
  window.__pabeOk = true; // la carcasa ya está: el aviso de «tarda en abrir» no hace falta
  try { // si la última vez no llegó a abrir, se apunta para revisarlo (llega a la nube como los fallos de la app)
    const be = JSON.parse(localStorage.getItem('pabe:bootErr') || 'null');
    if (be) { localStorage.removeItem('pabe:bootErr'); import('./store.js').then(({ uiPrefs }) => { const cur = uiPrefs.get('app-error') || {}; uiPrefs.set('app-error', { ...cur, lista: [...(cur.lista || []), { tipo: 'web-arranque', ...be }].slice(-20) }); }); }
  } catch (_) {}
  const MOUNT = { calendario, notas, dia, finanzas, natural, viajes }; /* Ajustes vive dentro de Finanzas (pestaña «Suscripciones») */
  const first = Object.keys(MOUNT).includes(current) ? current : null;
  for (const id of [first, 'natural', 'calendario', 'notas', 'dia', 'finanzas', 'viajes'].filter((x, i, a) => x && a.indexOf(x) === i)) {
    try { await MOUNT[id].mount(document.querySelector(`[data-view=${id}]`)); } catch (e) { console.error(e); }
    markMounted(id);
  }
  agente.register('finanzas', finanzas.agentDef);
  agente.register('calendario', calendario.agentDef);
  agente.register('dia', dia.agentDef);
  agente.register('natural', natural.agentDef);
  agente.register('viajes', viajes.agentDef);
  agente.register('ajustes', ajustes.agentDef);
  agente.register('notas', notas.agentDef); agente.setCurrent(() => current || 'notas'); mountAgent();

  on('sync', paintSync); supa.onAuth(paintSync);
  drive.onAuth(ok => { paintSync(); if (ok) pullSettings(); });
  paintSync();
  $('#drv').onclick = async () => {
    if (needLogin()) return drive.signIn();   // lleva a Google y vuelve
    syncNow();
  };
  startSync();
  if (supa.signedIn) drive.load().then(ok => { if (ok) pullSettings(); else if (drive.lastError === 'no_secret') toast('Falta el secreto de Google en el servidor de PABE'); paintSync(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
  // versión nueva de PABE → recargar (como mucho una vez por minuto, para no entrar en bucle).
  // Antes era una sola vez por sesión: en la app del móvil la sesión dura días y se quedaba con la versión vieja.
  navigator.serviceWorker?.addEventListener('controllerchange', () => { const t = +sessionStorage.getItem('pabe:reloaded') || 0; if (Date.now() - t > 60000) { sessionStorage.setItem('pabe:reloaded', String(Date.now())); location.reload(); } });
  // al volver a PABE tras un rato (la app del móvil casi nunca se cierra): buscar versión nueva
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 60000) navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
  });
  // red de seguridad: si el reloj de la página estuvo parado (app en segundo plano sin avisar), al volver se sincroniza y se busca versión nueva
  let tick = Date.now();
  setInterval(() => { const n = Date.now(); if (n - tick > 90000) { try { syncNow(); } catch (_) {} navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {}); } tick = n; }, 20000);
}
boot();
