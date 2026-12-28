// Módulo 1 — Notas: lienzo infinito (lápiz tipo Nebo, texto, archivos) + biblioteca con la Tabla PABE
import { collection, tags, files, on, syncNow, kv, uiPrefs } from '../store.js';
import { createTable, pickColor, tagChip, PALETTE } from '../tabla.js';
import { plainClick, fitPop } from '../ui.js';
import { agente } from '../agente.js';
import { loadHandFont } from '../handfont.js';
import { space as who } from '../space.js';
import { gcal } from '../gcal.js';
import { drive } from '../drive.js';
import { CONFIG } from '../config.js';
import * as CL from '../clase.js';
import { plantilla, TPL_V, TPL_SAME } from '../ot-plantilla.js';
import { createSheet, importWorkbook, exportWorkbook, sheetFromRows, sheetTSV, newSheet, fmtVal } from '../hoja.js';
const TXT = 18; // tamaño de letra estándar de los cuadros de texto (cada cuadro puede tener el suyo: i.fs)
const TX_RZ = '<span class="rz" contenteditable="false"></span>'; // asa para agrandar o achicar un cuadro de texto (letra y ancho juntos)
const DICT_PEN = '#12A594'; // lo dictado con el micrófono sale siempre en verde azulado

const col = collection('notas');
const SYS = 'areas';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const rd = v => Math.round(v * 10) / 10, rd2 = v => Math.round(v * 100) / 100;
const clone = o => JSON.parse(JSON.stringify(o));
// Colores del lápiz: 'ink' = negro (blanco en modo oscuro). Se eligen tocando el círculo de color de la barra.
const PENS = ['ink', '#8B8D98', '#2F6FEB', '#0090FF', '#12A594', '#2B9A66', '#FFC53D', '#F76B15', '#E5484D', '#D6409F', '#8E4EC6', '#AD7F58'];
const SIZES = [['fino', .6], ['medio', 1], ['grueso', 1.7]];
const penCss = c => c === 'ink' ? 'var(--ink)' : c;
// brush = pincel-rotulador (trazo lleno y parejo con un toque de presión, puntas redondas), mark = rotulador fosforito. ball/fount: trazos antiguos (se siguen viendo).
const KINDS = { brush: { w: 8 }, pencil: { w: 2.4 }, mark: { w: 22 }, ball: { w: 3 }, fount: { w: 3.6 } };
const L = { get(k) { try { return JSON.parse(localStorage.getItem('pabe:' + k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('pabe:' + k, JSON.stringify(v)); } catch (e) {} } };

let root, stage, world, ink, itemsEl, caret, toast, table, tplEl;
let cur = null, cam = { x: 0, y: 0, k: 1 }, sel = new Set(), hist = [], redo = [], lasso = false;
let kind = ['brush', 'pencil', 'mark'].includes(L.get('kind')) ? L.get('kind') : 'brush', pen = L.get('pen') || 'ink', eraser = false, shapes = L.get('shapes') !== false;
// grosor propio de cada herramienta (0 fino, 1 medio, 2 grueso)
const sizes = { brush: 1, pencil: 1, mark: 1, ...(L.get('sizes') || { brush: L.get('size') ?? 1 }) };
const curSize = () => sizes[kind] ?? 1;
const urlCache = new Map();

const HTML = `
<div class="nt-stage" id="ntStage"><div class="nt-world"><svg class="nt-ink"></svg><div class="nt-items"></div></div></div>
<div class="nt-top">
 <a class="libb" id="ntLib" href="#notas/todas" title="Todas las notas (Ctrl+K)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg><span class="lg">Todas las notas</span><span class="sm">Notas</span></a>
 <input id="ntTitle" class="nt-title" placeholder="Sin título" autocomplete="off" aria-label="Nombre de la nota">
 <div id="ntChips" class="nt-chips"></div><button id="ntTagBtn" class="ghost">+ área</button><a id="ntBlink" class="ghost nt-blink" hidden target="_blank" rel="noopener" title="Abrir el libro Odyssée en Blink">📖 Odyssée</a><button id="ntShare" class="ghost nt-share" hidden>Compartir</button><div class="nt-sharepop" id="ntSharePop" hidden></div>
</div>
<div class="nt-sidetools" id="ntSideTools" role="toolbar" aria-label="Más herramientas"><button class="tl" id="ntInsSheet" title="Insertar hoja de cálculo (o adjunta un Excel)" aria-label="Insertar hoja de cálculo"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M3.5 9h17M3.5 14.5h17M9 3.5v17M14.5 3.5v17"/></svg></button><button class="tl" id="ntInsTable" title="Insertar tabla" aria-label="Insertar tabla"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/></svg></button><button class="tl" id="ntTidy" title="Ordenar la letra a mano" aria-label="Ordenar la letra a mano"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 7h11M4 12h16M4 17h9"/><path d="M19 4v5M17 7l2 2 2-2" /></svg></button><button class="tl" id="ntShapes" aria-label="Reconocer formas"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8.5" cy="8.5" r="4.5"/><rect x="12" y="12" width="8" height="8" rx="1"/></svg></button><label class="tl" title="Adjuntar archivo o imagen" aria-label="Adjuntar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4L15 7"/></svg><input type="file" id="ntFile" multiple hidden></label><button class="tl" id="ntClase" title="Grabar clase o reunión" aria-label="Grabar clase o reunión"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="8.5"/><circle class="recdot" cx="12" cy="12" r="3.6" fill="currentColor" stroke="none"/></svg></button><button class="tl" id="ntPaste" title="Pegar (Ctrl+V)" aria-label="Pegar" hidden><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/></svg></button><button class="tl" id="ntCopy" title="Copiar (Ctrl+C)" aria-label="Copiar" hidden><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg></button><button class="tl" id="ntCut" title="Cortar (Ctrl+X)" aria-label="Cortar" hidden><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.2 15.8L19 4M15.8 15.8L5 4"/></svg></button><button class="tl" id="ntTrash" title="Eliminar selección" aria-label="Eliminar" hidden><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div><div class="nt-side"><button id="ntDots" class="nt-zoom nt-dots" title="Fondo con puntos o liso" aria-label="Fondo con puntos o liso"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><circle cx="3" cy="3" r="1.4"/><circle cx="8" cy="3" r="1.4"/><circle cx="13" cy="3" r="1.4"/><circle cx="3" cy="8" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="13" cy="8" r="1.4"/><circle cx="3" cy="13" r="1.4"/><circle cx="8" cy="13" r="1.4"/><circle cx="13" cy="13" r="1.4"/></svg></button><button id="ntZoom" class="nt-zoom" title="Restablecer vista">100%</button></div>
<button id="ntMic" class="nt-mic" title="Dictar: lo que digas se escribe con tu letra (mantén pulsado para enseñarle tu letra)" aria-label="Dictar con tu letra"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button><div class="nt-dict" id="ntDict" hidden></div>
<div class="nt-glyphs" id="ntGlyphs" hidden></div>
<div class="nt-tabs" id="ntTabs"></div>
<div class="nt-tools" id="ntTools" role="toolbar" aria-label="Herramientas">
 <button class="tl" data-k="brush" title="Pincel" aria-label="Pincel"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M19.5 3.5c-3 1.6-7.4 6-9.3 9l2 2c3-2 7.4-6.4 9-9.3z"/><path d="M10.2 12.5c-2.2-.3-4 1.3-4 3.3 0 1.5-.8 2.6-2.2 3.2 3.6 1.5 8.2.4 8.2-3.4"/></svg></button>
 <button class="tl" data-k="pencil" title="Lápiz de mina" aria-label="Lápiz de mina"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M15.5 4.5l4 4L9 19l-5 1 1-5z"/><path d="M5 15l4 4"/><path d="M4.3 19.7l1.2-.3-.9-.9z" fill="currentColor"/></svg></button>
 <button class="tl" data-k="mark" title="Rotulador" aria-label="Rotulador"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M9.5 15.5L5 20h4l2.5-2.5"/><path d="M8 13.5L16.5 4l3.5 3.5L10.5 16z"/></svg></button>
 <span class="sepr"></span><button class="sw" id="ntColor" title="Color y grosor" aria-label="Color y grosor"><b></b></button>
 <span class="sepr"></span>
 <button class="tl" id="ntText" title="Escribir con el teclado" aria-label="Escribir con el teclado"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 6V4h14v2M12 4v16M9 20h6"/></svg></button>
 <button class="tl" id="ntLasso" title="Seleccionar: rodea texto, dibujos o imágenes para copiar, mover o duplicar" aria-label="Seleccionar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="2.6 2.6"><path d="M12 4c5 0 8.5 2.4 8.5 5.5S17 15 12 15s-8.5-2.4-8.5-5.5S7 4 12 4z"/><path d="M6 13.5c-1.2 1.5-1 4 1.5 5.5" stroke-dasharray="none"/></svg></button>
 <button class="tl" id="ntEraser" title="Borrador (el botón del lápiz también borra)" aria-label="Borrador"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M8 20h12M4.5 14.5l9-9a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3l-8 8H8z"/></svg></button>
 <span class="sepr"></span>
 <button class="tl" id="ntUndo" title="Deshacer (Ctrl+Z)" aria-label="Deshacer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7H4V2"/><path d="M4 7a8 8 0 1 1-1 7"/></svg></button>
 <button class="tl" id="ntRedo" title="Rehacer (Ctrl+Y)" aria-label="Rehacer"><svg style="transform:scaleX(-1)" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7H4V2"/><path d="M4 7a8 8 0 1 1-1 7"/></svg></button>
</div>
<div class="nt-lib" id="ntLibPanel" hidden><div class="scrim"></div><aside class="panel"><div class="lh"><h2>Notas</h2><button class="ico" id="ntLibClose" aria-label="Cerrar">×</button></div><div id="ntTable" class="tb-host"></div></aside></div>
<div class="pop" id="ntTagPop" hidden></div>
<div class="pop nt-penpop" id="ntPenPop" hidden></div>
<div class="nt-menu" id="ntMenu" role="menu" hidden></div>
<div class="nt-pager" id="ntPager" hidden><button data-pg="-1" aria-label="Página anterior">‹</button><span></span><button data-pg="1" aria-label="Página siguiente">›</button><button data-pg="x" aria-label="Salir de página a página">✕</button></div>
<div class="nt-choose" id="ntChoose" hidden></div>
<div class="cl-panel" id="clPanel" hidden></div>`;

/* =================== guardado =================== */
const items = () => cur.doc.tabs[cur.tab];
function isBlank() { return !cur.meta.title.trim() && !cur.meta.tags.length && Object.values(cur.doc.tabs).every(a => !a.length); }
let saveT;
// Nota nueva + empezar a dictar o escribir en los primeros segundos = es un recordatorio rápido:
// se le pone sola la etiqueta «Recordatorios» (si ya existe). Pasado ese margen, no se toca nada.
const AUTO_TAG_MS = 2500;
function autoReminder() {
  if (!cur || cur.saved || cur.autoTag || !cur.openedAt) return;
  cur.autoTag = true; // solo se decide una vez por nota
  if (Date.now() - cur.openedAt > AUTO_TAG_MS) return;
  const norm = x => (x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const t = tags.list(SYS).find(x => /^recordatorios?$/.test(norm(x.nombre)));
  if (!t || cur.meta.tags.includes(t.id)) return;
  cur.meta.tags.push(t.id); renderChips();
}
function dirty() { autoReminder(); clearTimeout(saveT); saveT = setTimeout(saveNow, 600); scheduleHW(); }
// lo último que escribiste o tocaste (para volver ahí al abrir la nota)
const markLast = id => { if (cur && id) cur.doc.last = { tab: cur.tab, id }; };
// Título automático (salvo que lo hayas escrito tú en el campo del título):
// 1) el primer párrafo del primer cuadro de texto; 2) si no hay, lo primero que dictaste con el micrófono;
// 3) si no, el primer renglón de lo escrito a mano (cuando PABE lo ha leído)
function autoTitle() {
  if (!cur || cur.meta.titleManual) return;
  const first = cur.meta.tabs.flatMap(t => cur.doc.tabs[t.id] || []).find(i => i.t === 'x' && i.s.trim());
  const line = x => (x || '').trim().split('\n').map(l => l.replace(/^\s*[•\-*]\s*/, '').trim()).find(Boolean) || '';
  const hasInk = cur.meta.tabs.some(t => (cur.doc.tabs[t.id] || []).some(i => i.t === 's' && i.k !== 'mark'));
  const hw = hasInk ? cur.meta.tabs.map(t => cur.doc.hw?.[t.id]?.text).find(x => x && x.trim()) : '';
  const t = (first ? line(first.s) : hasInk && cur.doc.said ? line(cur.doc.said) : line(hw)).slice(0, 90);
  if (t !== cur.meta.title) { cur.meta.title = t; const inp = $('#ntTitle'); if (inp && document.activeElement !== inp) inp.value = t; }
}
// Texto de la nota (para buscar, la columna Contenido y el asistente): lo tecleado, tablas, hojas y la letra a mano ya transcrita
function noteText(m, doc) {
  const all = m.tabs.flatMap(t => doc.tabs[t.id] || []);
  const typed = all.filter(i => (i.t === 'x' && i.s.trim()) || i.t === 'tb' || i.t === 'xl').map(i => i.t === 'tb' ? [(i.n || 'Tabla'), ...(i.rows || []).map(r => r.title)].join(', ') : i.t === 'xl' ? xlPreview(i) : i.s.trim());
  const hand = m.tabs.map(t => doc.hw?.[t.id]?.text).filter(Boolean).map(x => x.replace(/\s*\n\s*/g, ' · '));
  return [...hand, ...typed].join(' · ').slice(0, 3000);
}
// Huella de lo que se guarda de una nota: si no cambió nada desde que se abrió o se guardó, no se vuelve a guardar
// (así abrir una nota y pasar a otra nunca pisa la versión de la nube)
const noteSig = c => JSON.stringify([c.meta.title, c.meta.titleManual, c.meta.tags, c.meta.tabs, c.meta.shared, c.meta.valores, c.doc]);
function saveNow() {
  clearTimeout(saveT); if (!cur) return;
  autoTitle();
  if (cur.sig && noteSig(cur) === cur.sig) return;
  if (!cur.saved && isBlank()) return; if (!cur.saved) { cur.saved = true; setHash(); }
  const m = cur.meta, all = m.tabs.flatMap(t => (cur.doc.tabs[t.id] || []).map(i => ({ ...i, tab: t.id })));
  m.text = noteText(m, cur.doc);
  m.files = all.flatMap(i => [i.f, i.fx].filter(Boolean).map(f => ({ ...f, tab: i.tab, item: i.id })));
  m.ink = all.some(i => i.t === 's');
  col.put(clone(m), clone(cur.doc));
  cur.sig = noteSig(cur);
}


/* =================== letra a mano → texto (con Claude) ===================
   · Con el lazo: al rodear letra a mano se copia sola como texto (para pegarla en WhatsApp, correo…).
   · En segundo plano: cada hoja con letra a mano se transcribe sola (unos segundos después de dejar de escribir)
     y ese texto entra en la búsqueda, la columna Contenido y el asistente. */
const HW_SYS = 'Eres un transcriptor. Transcribe exactamente el texto manuscrito de las imágenes, en orden de arriba abajo; las imágenes son trozos consecutivos de la misma hoja. El autor escribe en mayúsculas y mezcla idiomas: sobre todo español, pero con frecuencia frases o palabras sueltas en inglés (y a veces francés). Reconoce cada palabra en su idioma: si una palabra se lee como inglesa (p. ej. GOAL, MEETING, CASH FLOW, STRENGTHEN, BOND, SALES, BUILT, FOLLOW UP), transcríbela en inglés tal cual, sin traducirla ni «corregirla» a una palabra española parecida. Respeta los saltos de línea. Las viñetas escríbelas como "• ". Pon la tilde que corresponda en español aunque no se vea. Devuelve el texto en minúsculas con mayúscula inicial de frase y en los nombres propios. No añadas comentarios, títulos, comillas ni explicaciones. Ignora dibujos y garabatos. Si no hay texto legible, responde con una cadena vacía.';
const blobB64 = b => new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = ko; f.readAsDataURL(b); });
// Parte los trazos en franjas horizontales (por los huecos entre renglones) para que cada imagen se lea bien
function bands(list, maxH = 700) {
  const ord = list.map(i => ({ i, b: bboxOf(i) })).sort((a, b) => a.b.y1 - b.b.y1), out = []; let c = null;
  for (const o of ord) {
    const nh = c ? Math.max(c.y2, o.b.y2) - c.y1 : 0;
    if (c && (nh <= maxH || (o.b.y1 < c.y2 && nh <= maxH * 1.6))) { c.items.push(o.i); c.y2 = Math.max(c.y2, o.b.y2); }
    else { c = { y1: o.b.y1, y2: o.b.y2, items: [o.i] }; out.push(c); }
  }
  return out.map(b => b.items);
}
async function readHand(list, sys = HW_SYS) {
  const parts = bands(list).slice(0, 12), content = [];
  for (const part of parts) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: await blobB64(await renderPng(part, 1500)) } });
  content.push({ type: 'text', text: 'Transcribe el texto manuscrito.' });
  const t = await agente.once({ system: sys, content, max_tokens: 3000, tipo: 'Leer letra a mano' });
  return t.replace(/^["“]|["”]$/g, '').trim();
}
function hwError(e) { const m = String(e?.message || e); return m === 'sin-clave' ? 'Para leer tu letra, pon tu clave de Claude en el asistente (✦ → ⚙)' : m === 'api-401' ? 'La clave de Claude no es válida (✦ → ⚙)' : m === 'api-429' ? 'Claude está ocupado o sin saldo; prueba en un momento' : e?.code === 'limite' ? m : 'No he podido leer la letra (¿sin conexión?)'; }
// Lazo → copiar como texto, sin pulsar nada más
function copyHandText(list, quiet) {
  const ink = list.filter(i => i.t === 's'); if (!ink.length) return;
  const typed = list.filter(i => i.t === 'x').sort((a, b) => a.y - b.y).map(i => i.s).join('\n');
  const p = agente.ensureKey().then(ok => { if (!ok) throw new Error('sin-clave'); return readHand(ink); }).then(t => [t, typed].filter(Boolean).join('\n'));
  let w = null;
  try { if (window.ClipboardItem && navigator.clipboard?.write) w = navigator.clipboard.write([new ClipboardItem({ 'text/plain': p.then(t => new Blob([t], { type: 'text/plain' })) })]); } catch (_) {}
  if (!w) w = Promise.reject(new Error('no-clip')); w.catch(() => {});
  if (!quiet) flash('Leyendo tu letra…');
  Promise.allSettled([p, w]).then(([a, b]) => {
    if (a.status === 'rejected') return flash(hwError(a.reason));
    const t = a.value; if (!t) return flash('No he encontrado texto escrito ahí');
    if (clip) clip._txt = t;
    if (b.status === 'fulfilled') flash('Copiado como texto: «' + t.replace(/\s+/g, ' ').slice(0, 50) + (t.length > 50 ? '…' : '') + '»');
    else offerCopy(t);
  });
}
// Si el navegador no dejó copiar solo (pasa en algunos), un toque en el aviso lo copia
function offerCopy(t) {
  let b = document.getElementById('ntCopyTx'); if (!b) { b = document.createElement('button'); b.id = 'ntCopyTx'; b.className = 'nt-copytx'; document.body.appendChild(b); }
  b.innerHTML = `<b>Texto listo</b><span>${esc(t.replace(/\s+/g, ' ').slice(0, 60))}</span><em>Copiar</em>`; b.hidden = false;
  b.onclick = async () => { try { await navigator.clipboard.writeText(t); flash('Copiado como texto'); } catch (_) { flash('No se ha podido copiar'); } b.hidden = true; };
  clearTimeout(b._t); b._t = setTimeout(() => { b.hidden = true; }, 12000);
}
// Transcripción en segundo plano de cada hoja que cambió
const sigOf = a => { let h = 0; for (const i of a) { const k = i.id + ':' + i.p.length + ':' + Math.round(i.p[0]) + ':' + Math.round(i.p[1]); for (let j = 0; j < k.length; j++) h = (h * 31 + k.charCodeAt(j)) | 0; } return a.length + '-' + h; };
let hwT = null, hwBusy = false;
function scheduleHW() { clearTimeout(hwT); const quick = cur && !cur.meta.titleManual && !cur.meta.title; hwT = setTimeout(() => transcribe(), quick ? 3000 : 12000); }
async function transcribe(target) {
  const c = target || cur; if (!c || !c.saved || hwBusy || !agente.hasKey() || !navigator.onLine) return;
  const id = c.meta.id, jobs = [];
  for (const t of c.meta.tabs) { const ink = (c.doc.tabs[t.id] || []).filter(i => i.t === 's' && i.k !== 'mark'); const sig = sigOf(ink); if (sig !== (c.doc.hw?.[t.id]?.sig || '0-0')) jobs.push({ tab: t.id, ink: clone(ink), sig }); }
  if (!jobs.length) return; hwBusy = true;
  try {
    const res = [];
    for (const j of jobs) res.push({ ...j, text: j.ink.length ? await readHand(j.ink) : '' });
    const apply = doc => { doc.hw = doc.hw || {}; res.forEach(r => { doc.hw[r.tab] = { sig: r.sig, text: r.text }; }); };
    if (cur && cur.meta.id === id) { apply(cur.doc); autoTitle(); saveNow(); if (!$('#ntLibPanel').hidden) table.render(); }
    else { const doc = await col.load(id), m = col.index.get(id); if (doc && m) { apply(doc); const mm = clone(m); mm.text = noteText(mm, doc); if (!mm.titleManual && !mm.title) { const h = res.map(r => r.text).find(x => x && x.trim()); if (h) mm.title = h.trim().split('\n')[0].slice(0, 90); } await col.put(mm, doc); } }
  } catch (e) { console.warn('transcripción', e); }
  finally { hwBusy = false; }
}


/* =================== ordenar la letra a mano ===================
   Renglones a la misma distancia y letras del mismo tamaño, sin cambiar tu letra (los trazos se escalan y se mueven).
   Lo tecleado, las imágenes y las tablas se mueven con el renglón que tienen encima. Se deshace con ↶. */
function tidyHand(only, quiet) {
  const all = items(), pool = (only && only.length ? only : all);
  const strokes = pool.filter(i => i.t === 's' && i.k !== 'mark' && !i.sh);
  if (strokes.length < 3) { flash('No hay letra a mano para ordenar'); return null; }
  const info = strokes.map(i => ({ i, b: bboxOf(i) })).map(o => ({ ...o, h: o.b.y2 - o.b.y1, cy: (o.b.y1 + o.b.y2) / 2 }));
  const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  const H = med(info.filter(o => o.h > 4).map(o => o.h)) || 20;
  // 1) agrupar en renglones por altura (los puntos y tildes van con el renglón más cercano)
  const big = info.filter(o => o.h >= H * .45).sort((a, b) => a.cy - b.cy), lines = [];
  for (const o of big) { const L0 = lines[lines.length - 1]; if (L0 && o.cy - L0.cy < Math.max(H, L0.h) * .62) { L0.m.push(o); L0.cy = med(L0.m.map(x => x.cy)); L0.h = med(L0.m.map(x => x.h)); } else lines.push({ m: [o], cy: o.cy, h: o.h }); }
  if (!lines.length) { flash('No hay letra a mano para ordenar'); return null; }
  for (const o of info) if (o.h < H * .45) { let best = lines[0]; for (const L0 of lines) if (Math.abs(L0.cy - o.cy) < Math.abs(best.cy - o.cy)) best = L0; best.m.push(o); }
  lines.forEach(L0 => { const bs = L0.m.filter(o => o.h >= H * .45); L0.x1 = Math.min(...L0.m.map(o => o.b.x1)); L0.top = med(bs.map(o => o.b.y1)); L0.base = med(bs.map(o => o.b.y2)); L0.h = Math.max(4, L0.base - L0.top); });
  lines.sort((a, b) => a.base - b.base);
  // 2) tamaño común y paso entre renglones, sobre los puntos del lienzo (cada 24): mínimo dos puntos entre renglones;
  //    los párrafos separados siguen separados
  const G = 24, T = med(lines.map(L0 => L0.h)), step = Math.max(2 * G, Math.ceil(T * 1.9 / G) * G);
  const gaps = lines.slice(1).map((L0, k) => L0.base - lines[k].base), normal = med(gaps) || step;
  snap();
  let base = Math.round(lines[0].base / G) * G; const moves = [];
  lines.forEach((L0, k) => {
    if (k) base += gaps[k - 1] > normal * 1.7 ? step * 2 : step;
    L0.nb = base;
    const f = Math.max(.6, Math.min(1.6, T / L0.h)), ax = L0.x1, ay = L0.base, dy = base - ay;
    for (const o of L0.m) { const st = o.i.v === 2 ? 3 : 2, p = o.i.p; for (let j = 0; j < p.length; j += st) { p[j] = rd(ax + (p[j] - ax) * f); p[j + 1] = rd(base + (p[j + 1] - ay) * f); } }
    moves.push({ y: ay, dy });
  });
  // 3) lo que no es letra a mano baja o sube con el renglón que tiene encima
  if (!only || !only.length) all.filter(i => i.t !== 's').forEach(i => { let m = null; for (const mv of moves) if (mv.y <= i.y + 4) m = mv; if (m) i.y = rd(i.y + m.dy); });
  lines[0].nb = lines[0].nb ?? Math.round(lines[0].base / G) * G;
  renderItems(); dirty(); if (!quiet) flash('Letra ordenada · ↶ para deshacer');
  return { lines: lines.map(L0 => ({ base: L0.nb, x1: L0.x1, ids: L0.m.map(o => o.i.id) })), T, step };
}

// «Ordenar»: renglones a la distancia justa y, si tienes tu alfabeto, la letra reescrita con TU letra registrada
// (lee lo escrito y lo vuelve a escribir en el mismo sitio con tus letras bonitas). Con el lazo, solo lo seleccionado.
let tidying = false;
// Texto con tu letra: cuadro de texto con la fuente PabeMano, del tamaño de la letra (Hc = altura de mayúscula en px)
const handFs = Hc => Math.max(12, Math.round(Hc / .76));
function handBox(s, x, base, fs, c, mw) { const it = { id: gid(), t: 'x', x: rd(x - 4), y: rd(base - fs * 1.12), s, fs }; if (fs === TXT) delete it.fs; if (c && c !== 'ink') it.c = c; if (mw) it.mw = Math.round(mw); return it; }
// nombre de cada color del lápiz (para decirle a Claude qué color es cada tramo)
const COL_NAMES = { ink: 'negro', '#8B8D98': 'gris', '#2F6FEB': 'azul', '#0090FF': 'azul claro', '#12A594': 'verde azulado', '#2B9A66': 'verde', '#FFC53D': 'amarillo', '#F76B15': 'naranja', '#E5484D': 'rojo', '#D6409F': 'rosa', '#8E4EC6': 'morado', '#AD7F58': 'marrón' };
const colName = c => COL_NAMES[c] || COL_NAMES[String(c).toUpperCase()] || c;
const col0Of = ink => { const n = {}; ink.forEach(i => { const c = i.c || 'ink'; n[c] = (n[c] || 0) + (i.p?.length || 1); }); return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || 'ink'; };
// texto con marcas {N} (color) y ~~ (tachado) → renglones { s, r: [[a,b,color]], st: [[a,b,1]] }
function markedLines(text, cols, def) {
  let s = '', c = cols ? def : null, sa = -1; const r = [], st = [];
  for (const tk of String(text).replace(/\{\/\}/g, '').split(/(\{\d+\}|~~)/)) {
    const m = /^\{(\d+)\}$/.exec(tk);
    if (m) { if (cols) c = cols[+m[1] - 1] || def; continue; }
    if (tk === '~~') { if (sa < 0) sa = s.length; else { if (s.length > sa) st.push([sa, s.length, 1]); sa = -1; } continue; }
    if (tk && c) r.push([s.length, s.length + tk.length, c]); s += tk;
  }
  if (sa >= 0 && s.length > sa) st.push([sa, s.length, 1]);
  const cut = (R, a, b) => R.filter(q => q[1] > a && q[0] < b).map(q => [Math.max(q[0], a) - a, Math.min(q[1], b) - a, q[2]]);
  const out = []; let a = 0;
  for (const raw of s.split('\n')) {
    let x = a, y = a + raw.length; a = y + 1;
    while (x < y && /\s/.test(s[x])) x++; while (y > x && /\s/.test(s[y - 1])) y--; if (y <= x) continue;
    let t = s.slice(x, y), R = cut(r, x, y), S = cut(st, x, y);
    const bm = /^•\s*/.exec(t); if (bm && bm[0] !== '• ') { const d = bm[0].length - 2, f = q => [Math.max(2, q[0] - d), Math.max(2, q[1] - d), q[2]]; t = '• ' + t.slice(bm[0].length); R = R.map(f); S = S.map(f); }
    out.push({ s: t, r: runsNorm(R), st: runsNorm(S) });
  }
  return out;
}
// el color con más letras del renglón
const mainCol = L => { const n = {}; L.r.forEach(q => { n[q[2]] = (n[q[2]] || 0) + q[1] - q[0]; }); return Object.keys(n).sort((a, b) => n[b] - n[a])[0]; };
function joinLines(ls) { let s = '', r = [], st = []; ls.forEach((L, k) => { if (k) s += '\n'; const o = s.length; r.push(...L.r.map(q => [q[0] + o, q[1] + o, q[2]])); st.push(...L.st.map(q => [q[0] + o, q[1] + o, 1])); s += L.s; }); return { s, r: runsNorm(r), st: runsNorm(st) }; }
async function tidyAll(only) {
  if (tidying) return; tidying = true;
  try {
    const r = tidyHand(only, true); if (!r) return;
    await loadGlyphs();
    const ink = r.lines.flatMap(L0 => L0.ids).map(id => items().find(i => i.id === id)).filter(Boolean);
    if (Object.keys(glyphs).length < 20 || !(await agente.ensureKey())) {
      flash(Object.keys(glyphs).length < 20 ? 'Renglones ordenados · para pasarla a tu letra, enséñame tu alfabeto (mantén pulsado el micrófono)' : 'Renglones ordenados · para pasarla a tu letra, pon tu clave de Claude (✦ → ⚙)');
      return;
    }
    flash('Pasando a tu letra…');
    // se pide el texto con su formato: el color de cada tramo y lo tachado (para que no se pierda al pasarlo a tu letra)
    const cols = [...new Set(ink.map(i => i.c || 'ink'))], multi = cols.length > 1;
    const sys = HW_SYS + ' FORMATO: ' + (multi ? `La letra está escrita en varios colores: ${cols.map((c, k) => `${k + 1} = ${colName(c)}`).join(', ')}. Pon delante de cada tramo de texto la marca de su color, {N}, y cambia de marca cada vez que cambie el color (por ejemplo: {1}Lunes: {2}llamar a Juan). ` : '') + 'Las palabras tachadas (con una raya o un garabato encima) NO son garabatos: escríbelas entre ~~ y ~~ (por ejemplo: ~~comprar pan~~). Ignora puntos y trazos sueltos que no sean letras.';
    let text;
    try { text = await readHand(ink, sys); } catch (e) { return flash('Renglones ordenados · ' + hwError(e)); }
    const tl = markedLines(text, multi ? cols : null, col0Of(ink));
    if (!tl.length) return flash('Renglones ordenados · no he encontrado texto que pasar a tu letra');
    // quitar la letra original (solo la que se ha leído) y los puntos o trazos sueltos que queden por esa zona
    const ib = unionBox(ink.map(bboxOf)), mx = Math.max(6, r.T * .5), pad = r.T;
    const gone = new Set(ink.map(i => i.id));
    for (const i of (only && only.length ? only : items())) if (i.t === 's' && i.k !== 'mark' && !i.sh && !gone.has(i.id)) { const b = bboxOf(i); if (Math.max(b.x2 - b.x1, b.y2 - b.y1) < mx && b.x1 > ib.x1 - pad && b.x2 < ib.x2 + pad && b.y1 > ib.y1 - pad && b.y2 < ib.y2 + pad) gone.add(i.id); }
    const keep = items().filter(i => !gone.has(i.id));
    items().length = 0; items().push(...keep);
    const Hc = Math.max(12, r.T * 1.05); // mismo tamaño que la letra escrita (antes se limitaba a 48 y salía más pequeña)
    const cnt = {}; ink.forEach(i => { cnt[i.c] = (cnt[i.c] || 0) + 1; }); const col0 = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    const ws = ink.map(i => i.w).filter(Boolean).sort((a, b) => a - b), w0 = ws[ws.length >> 1];
    const opt = { Hc, step: Math.max(r.step, Math.ceil(Hc * 1.7 / 24) * 24), c: col0, w: w0 };
    // el color de cada renglón se mantiene (el que más se usó en ese renglón)
    const byId = new Map(ink.map(i => [i.id, i]));
    const lineCol = r.lines.map(L0 => { const c = {}; L0.ids.forEach(id => { const i = byId.get(id); if (i) c[i.c] = (c[i.c] || 0) + (i.p?.length || 1); }); return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || col0; });
    // Queda como TEXTO con tu letra (fuente PabeMano): se puede tocar, poner el cursor y corregir con el teclado
    const newIds = [], fs = handFs(Hc), maxX = Math.max(...ink.map(i => bboxOf(i).x2));
    // cada renglón conserva sus colores (tramo a tramo) y lo tachado
    const put = (L, x, base, c, lh) => { const m = L.r.length ? mainCol(L) : c, it = handBox(L.s, x, base, fs, m, Math.max(300, maxX - x + 40)); if (lh) it.lh = lh; const rr = runsNorm(L.r.filter(q => q[2] !== m)); if (rr.length) it.r = rr; setSt(it, L.st); items().push(it); newIds.push(it.id); };
    if (tl.length === r.lines.length) tl.forEach((L, k) => put(L, r.lines[k].x1, r.lines[k].base, lineCol[k])); // cada renglón en su sitio
    else { const x0 = Math.min(...r.lines.map(L0 => L0.x1)); put(joinLines(tl), x0, r.lines[0].base, col0, opt.step); } // si no cuadran, todo junto desde el primero
    if (only && only.length) { sel = new Set(newIds); markSel(); }
    renderItems(); dirty(); flash('Ordenada y con tu letra · ↶ para deshacer');
  } finally { tidying = false; }
}


/* =================== PDF dentro de la nota ===================
   Las páginas se ven una debajo de otra y se escribe, subraya o marca encima con el lápiz como en el resto de la hoja.
   «Página a página» enseña una página entera cada vez. «Guardar en Drive» crea «<nombre> versión modificada N.pdf»
   con tus anotaciones dentro (el original no se toca). */
const PDF_HDR = 40, PDF_GAP = 10;
let pdfjsP = null; const pdfDocs = new Map();
function pdfjs() { return pdfjsP || (pdfjsP = import('../vendor/pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href; return m; })); }
async function pdfBytes(f) { const u = await files.url(f.id); if (!u) throw new Error('El PDF aún no está en este dispositivo'); return new Uint8Array(await (await fetch(u)).arrayBuffer()); }
function pdfDoc(f) { if (!pdfDocs.has(f.id)) pdfDocs.set(f.id, (async () => (await pdfjs()).getDocument({ data: await pdfBytes(f), isEvalSupported: false }).promise)().catch(e => { pdfDocs.delete(f.id); throw e; })); return pdfDocs.get(f.id); }
// posición de cada página en la hoja (coordenadas del lienzo)
function pageGeo(it) { const w = it.w || 600; let y = it.y + PDF_HDR; return (it.ps || []).map(p => { const h = w * p[1] / p[0], g = { x: it.x, y, w, h }; y += h + PDF_GAP; return g; }); }
// trazos que están encima del PDF (se mueven con él)
function onPdf(it) { const gs = pageGeo(it); if (!gs.length) return []; const x1 = it.x, x2 = it.x + (it.w || 600), y1 = it.y + PDF_HDR, y2 = gs[gs.length - 1].y + gs[gs.length - 1].h; return items().filter(i => { if (i.t !== 's') return false; const b = bboxOf(i), cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2; return cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2; }); }
async function mountPdf(el, it) {
  if (!it) return;
  let doc; try { doc = await pdfDoc(it.f); } catch (e) { el.querySelector('.pdf-pages').innerHTML = `<div class="pdf-msg">${esc(e.message || 'No se pudo abrir el PDF')}</div>`; return; }
  if (!el.isConnected) return;
  if (!it.ps || it.ps.length !== doc.numPages) {
    const ps = []; for (let k = 1; k <= doc.numPages; k++) { const v = (await doc.getPage(k)).getViewport({ scale: 1 }); ps.push([rd(v.width), rd(v.height)]); }
    it.ps = ps; dirty(); if (el.isConnected) renderItems(); return;
  }
  const io = new IntersectionObserver(ents => ents.forEach(async en => {
    if (!en.isIntersecting) return; io.unobserve(en.target);
    const k = +en.target.dataset.pg, page = await doc.getPage(k + 1), v0 = page.getViewport({ scale: 1 });
    const want = Math.min(2400, (it.w || 600) * Math.min(3, (devicePixelRatio || 1) * Math.max(1, cam.k))), vp = page.getViewport({ scale: want / v0.width });
    const cv = en.target.querySelector('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    try { await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; } catch (_) {}
  }), { rootMargin: '400px' });
  el.querySelectorAll('.pdf-pg').forEach(pg => io.observe(pg));
}
// Página a página: la cámara encaja una página entera; ‹ › (o las flechas del teclado) pasan de página
let pager = null;
function pagerGo(k) {
  const it = pager && items().find(i => i.id === pager.id); if (!it) return pagerOff();
  const gs = pageGeo(it); if (!gs.length) return; k = Math.max(0, Math.min(gs.length - 1, k)); pager.k = k;
  const g = gs[k], W = stage.clientWidth, H = stage.clientHeight, kk = Math.min((W - 24) / g.w, (H - 150) / g.h);
  cam.k = kk; cam.x = (W - g.w * kk) / 2 - g.x * kk; cam.y = 60 + (H - 150 - g.h * kk) / 2 - g.y * kk; applyCam();
  const b = $('#ntPager'); b.hidden = false; b.querySelector('span').textContent = `Página ${k + 1} de ${gs.length}`;
}
function pagerOff() { pager = null; const b = $('#ntPager'); if (b) b.hidden = true; }
function pdfDrawable(s) { return s.t === 's'; }
const hexRgb = (c, rgb) => { if (/^rgb/.test(c)) { const [r, g, b] = c.match(/\d+/g).map(Number); return rgb(r / 255, g / 255, b / 255); } const n = parseInt(c.slice(1), 16); return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
async function savePdf(it) {
  try {
    flash('Preparando el PDF con tus anotaciones…');
    const L2 = await import('../vendor/pdf-lib.esm.min.js'), { PDFDocument, rgb, LineCapStyle, StandardFonts } = L2;
    const doc = await PDFDocument.load(await pdfBytes(it.f), { ignoreEncryption: true }), pages = doc.getPages(), gs = pageGeo(it);
    const font = await doc.embedFont(StandardFonts.Helvetica), strokes = items().filter(pdfDrawable), texts = items().filter(i => i.t === 'x' && i.s.trim());
    gs.forEach((g, k) => {
      const P = pages[k]; if (!P) return; const { width: W, height: H } = P.getSize(), sc = W / g.w;
      const over = b => !(b.x2 < g.x || b.x1 > g.x + g.w || b.y2 < g.y || b.y1 > g.y + g.h);
      for (const s0 of strokes) {
        if (!over(bboxOf(s0))) continue; const s1 = clone(s0); shiftItem(s1, -g.x, -g.y); const d = strokeD(s1);
        const c = s1.k === 'pencil' ? pencilColor(s1) : s1.c === 'ink' ? (s1.k === 'mark' ? '#FFC53D' : '#17171a') : s1.c;
        if (s1.v === 2) P.drawSvgPath(d, { x: 0, y: H, scale: sc, color: hexRgb(c, rgb), borderWidth: 0 });
        else P.drawSvgPath(d, { x: 0, y: H, scale: sc, borderColor: hexRgb(c, rgb), borderWidth: s1.w * sc, borderOpacity: s1.k === 'mark' ? .4 : 1, borderLineCap: LineCapStyle.Round });
      }
      for (const t of texts) {
        const b = bboxOf(t); if (!over(b)) continue; const size = (t.fs || TXT) * sc * .95; let y = H - (b.y1 - g.y) * sc - size;
        for (const line of t.s.split('\n')) { const safe = [...line].map(ch => { try { font.encodeText(ch); return ch; } catch (_) { return ' '; } }).join(''); P.drawText(safe, { x: (b.x1 - g.x + 4) * sc, y, size, font, color: rgb(.09, .09, .1) }); y -= (t.lh ? t.lh * sc * .95 : size * 1.35); }
      }
    });
    const out = await doc.save(), base = it.f.n.replace(/\.pdf$/i, '').replace(/ versión modificada \d+$/i, '');
    it.ver = (it.ver || 0) + 1; const name = `${base} versión modificada ${it.ver}.pdf`;
    const ref = await files.add('notas', new File([out], name, { type: 'application/pdf' }));
    const gl = gs[gs.length - 1]; snap(); items().push({ id: gid(), t: 'f', x: it.x, y: rd((gl ? gl.y + gl.h : it.y + 60) + 16), f: ref });
    renderItems(); dirty(); flash(`Guardado en Drive: «${name}»`);
  } catch (e) { console.warn(e); flash('No se pudo guardar el PDF: ' + (e.message || e)); }
}


/* =================== dictar con tu letra ===================
   El micrófono (encima del asistente) escucha y lo que dices se escribe en la nota con TU letra:
   PABE usa tu «alfabeto personal», que escribes una vez (cada letra, número y signo) en «Enseñar mi letra». */
const GLYPH_CHARS = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ0123456789.,:;?¿!¡()-/€@%+´';
let glyphs = null; // { 'A': { s: [[x,y,w,…], …], adv } } en unidades de «altura de mayúscula» (1 = de la línea de arriba a la de base)
let fontSig = '';
async function loadGlyphs() {
  const c = await col.getCfg(); glyphs = prepGlyphs(c.glyphs || {});
  // los cuadros de texto se ven con tu letra: se fabrica una fuente con tu alfabeto (solo si cambió)
  const sig = Object.keys(c.glyphs || {}).sort().join('') + ':' + JSON.stringify(c.glyphs || {}).length;
  if (sig !== fontSig) { fontSig = sig; loadHandFont(glyphs); }
  return glyphs;
}
// Limpia cada letra antes de usarla: quita puntitos y toques sueltos (que separaban las letras y dejaban puntos en medio)
// y calcula su ancho solo con los trazos de verdad. En signos de puntuación y tildes se respeta todo.
const PUNCT = '.,:;?¿!¡´%';
function prepGlyphs(src) {
  const out = {};
  for (const [ch, g] of Object.entries(src)) {
    const raw = g.raw; if (!raw?.length) { if (g.s) out[ch] = g; continue; }
    const box = st => { let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity; for (let j = 0; j < st.length; j += 3) { x1 = Math.min(x1, st[j]); x2 = Math.max(x2, st[j]); y1 = Math.min(y1, st[j + 1]); y2 = Math.max(y2, st[j + 1]); } return { x1, y1, x2, y2, sz: Math.max(x2 - x1, y2 - y1) }; };
    let keep = raw.map(st => ({ st, b: box(st) }));
    if (!PUNCT.includes(ch)) {
      const big = keep.filter(o => o.b.sz >= 8); if (big.length) {
        const bx1 = Math.min(...big.map(o => o.b.x1)), bx2 = Math.max(...big.map(o => o.b.x2));
        keep = keep.filter(o => o.b.sz >= 8 || (o.b.x1 >= bx1 - 3 && o.b.x2 <= bx2 + 3 && o.b.sz >= 4)); // fuera: puntos sueltos y toques alejados
      }
    }
    if (!keep.length) continue;
    let minX = Infinity, maxX = -Infinity, sw = 0, n = 0;
    keep.forEach(({ st }) => { for (let j = 0; j < st.length; j += 3) { minX = Math.min(minX, st[j]); maxX = Math.max(maxX, st[j]); sw += st[j + 2]; n++; } });
    const avgW = sw / n || 6;
    out[ch] = { raw, adv: Math.max(.12, (maxX - minX) / 50), s: keep.map(({ st }) => { const o = []; for (let j = 0; j < st.length; j += 3) o.push((st[j] - minX) / 50, (st[j + 1] - 75) / 50, st[j + 2] / avgW); return o; }) };
  }
  if (!out['´']) out['´'] = { auto: true, adv: .28, s: [[.05, -.02, 1, .16, -.14, 1, .28, -.26, 1]] }; // tilde sencilla si no la escribiste
  return out;
}
async function saveGlyphs(g) { const c = await col.getCfg(); await col.setCfg({ ...c, glyphs: g }); await loadGlyphs(); }
const rnd = (a, b) => a + Math.random() * (b - a);
function glyphFor(ch) {
  if (glyphs[ch]) return [glyphs[ch]];
  const d = ch.normalize('NFD'), base = d[0], acc = d.slice(1);
  if (glyphs[base]) { const out = [glyphs[base]]; if (acc.includes('́') && glyphs['´']) out.push({ ...glyphs['´'], accent: true }); return out; }
  return null;
}
// Escribe un texto con tu letra a partir de pos {x, y(base), x0, maxX}; devuelve dónde termina
function writeHand(text, pos, opt = {}) {
  const Hc = opt.Hc || 30 * (SIZES[curSize()]?.[1] || 1), step = opt.step || Hc * 1.85, gap = Hc * .16, space = Hc * .7, list = [];
  let { x, y } = pos; const missing = new Set();
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  for (const w of words) {
    const gs = [...w].map(ch => ({ ch, g: glyphFor(ch) })), ww = gs.reduce((a, o) => a + (o.g ? o.g[0].adv * Hc + gap : 0), 0);
    if (x > pos.x0 && x + ww > pos.maxX) { x = pos.x0; y += step; }
    for (const { ch, g } of gs) {
      if (!g) { missing.add(ch); continue; }
      const sc = Hc * rnd(.98, 1.02), rot = rnd(-.015, .015), dy = rnd(-.015, .015) * Hc, cs = Math.cos(rot), sn = Math.sin(rot);
      for (const part of g) {
        const ox = part.accent ? x + (g[0].adv - (part.adv || .3)) / 2 * sc : x, oy = part.accent ? y - 1.15 * sc - Math.min(0, ...part.s.flatMap(st => st.filter((_, j) => j % 3 === 1))) * sc - .12 * sc : y;
        for (const st of part.s) {
          const p = []; for (let j = 0; j < st.length; j += 3) { const gx = st[j] * sc, gy = st[j + 1] * sc; p.push(rd(ox + gx * cs - gy * sn), rd(oy + dy + gx * sn + gy * cs), rd2(Math.max(.6, (opt.w || baseW()) * .7 * st[j + 2]))); }
          list.push({ id: gid(), t: 's', k: 'brush', c: opt.c || pen, w: rd2(opt.w || baseW()), v: 2, p });
        }
      }
      x += g[0].adv * sc + gap;
    }
    x += space;
  }
  if (list.length) { items().push(...list); markLast(list[list.length - 1].id); }
  if (missing.size) flash('Me faltan estas letras en tu alfabeto: ' + [...missing].join(' ') + ' (mantén pulsado el micrófono para enseñármelas)');
  return { ...pos, x, y };
}
// dónde empezar: en un renglón nuevo debajo de todo lo escrito, alineado a la izquierda de la nota
function dictStart() {
  const a = items(), Hc = 30 * (SIZES[curSize()]?.[1] || 1), W = stage.clientWidth;
  const viewL = -cam.x / cam.k, viewR = (W - cam.x) / cam.k;
  if (!a.length) { const c = centerW(); const x0 = Math.max(viewL + 24 / cam.k, c.x - 200); return { x: x0, x0, y: c.y + Hc, maxX: Math.min(viewR - 24 / cam.k, x0 + 900) }; }
  const all = unionBox(a.map(bboxOf)), x0 = all.x1;
  return { x: x0, x0, y: all.y2 + Hc * 1.85, maxX: Math.max(x0 + 300, Math.min(Math.max(all.x2, x0 + 500), x0 + 1100)) };
}
function followPos(pos) { const r = stage.clientHeight, sy = cam.y + pos.y * cam.k; if (sy > r - 140) { cam.y -= sy - (r - 220); applyCam(); } }
let rec = null;
async function dictate() {
  if (rec) { rec.stop(); return; }
  await loadGlyphs();
  if (Object.keys(glyphs).length < 20) { flash('Primero enséñame tu letra: escribe cada letra una vez'); return openGlyphs(); }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return flash('Este navegador no deja dictar aquí. Prueba en Chrome o Safari');
  autoReminder(); // tocar el micrófono nada más abrir la nota cuenta como empezar a escribir
  const mic = $('#ntMic'), bub = $('#ntDict');
  let pos = dictStart(), box = null; followPos(pos);
  rec = new SR(); rec.lang = 'es-ES'; rec.continuous = true; rec.interimResults = true;
  rec.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) { const t = r[0].transcript.trim(); if (t) { if (!cur.doc.said) cur.doc.said = t.charAt(0).toUpperCase() + t.slice(1); snap();
        // lo dictado es TEXTO con tu letra: se puede tocar y corregir con el teclado
        if (!box || !items().includes(box)) { box = handBox(t.charAt(0).toUpperCase() + t.slice(1), pos.x0, pos.y, handFs(30 * (SIZES[curSize()]?.[1] || 1)), DICT_PEN, pos.maxX - pos.x0); items().push(box); markLast(box.id); }
        else box.s += ' ' + t;
        renderItems(); dirty(); const el = itemsEl.querySelector(`[data-id="${box.id}"]`); if (el) { pos = { ...pos, y: box.y + el.offsetHeight }; followPos(pos); } } }
      else interim += r[0].transcript;
    }
    bub.hidden = !interim; bub.textContent = interim;
  };
  rec.onerror = ev => { if (ev.error === 'not-allowed') flash('Permite el micrófono para dictar'); };
  rec.onend = () => { rec = null; mic.classList.remove('on'); bub.hidden = true; };
  try { rec.start(); mic.classList.add('on'); flash('Te escucho… (toca otra vez para parar)'); } catch (_) { rec = null; }
}
// «Enseñar mi letra»: una casilla por letra; se escribe con el lápiz (o el dedo) como lo haces siempre
function openGlyphs() {
  const box = $('#ntGlyphs'), work = Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(glyphs || {}))).filter(([, g]) => g.raw?.length).map(([k, g]) => [k, { raw: g.raw }]));
  const cell = ch => `<div class="gl-c" data-ch="${esc(ch)}"><svg viewBox="0 0 100 100"><line x1="4" x2="96" y1="25" y2="25"/><line x1="4" x2="96" y1="75" y2="75"/><text x="50" y="72" text-anchor="middle">${esc(ch)}</text><g></g></svg><button class="gl-x" aria-label="Borrar ${esc(ch)}">×</button></div>`;
  box.innerHTML = `<div class="gl-panel"><header><b>Enseñar mi letra</b><span class="mut">Escribe cada letra, número y signo una vez, entre las dos rayas, como lo haces siempre. «´» es la tilde.</span><button class="btn" id="glSave">Guardar</button><button class="gl-close" id="glClose" aria-label="Cerrar">✕</button></header><div class="gl-grid">${[...GLYPH_CHARS].map(cell).join('')}</div></div>`;
  box.hidden = false;
  const paint = (c, ch) => { const g = c.querySelector('g'); const gl = work[ch]; g.innerHTML = gl ? gl.raw.map(p => `<path d="${brushD(p)}"/>`).join('') : ''; c.classList.toggle('done', !!gl); };
  box.querySelectorAll('.gl-c').forEach(c => paint(c, c.dataset.ch));
  let drawing = null;
  box.querySelector('.gl-grid').addEventListener('pointerdown', e => {
    const c = e.target.closest('.gl-c'); if (!c) return;
    if (e.target.closest('.gl-x')) { delete work[c.dataset.ch]; paint(c, c.dataset.ch); return; }
    e.preventDefault(); const svg = c.querySelector('svg'), r = svg.getBoundingClientRect(), pt = ev => [rd2((ev.clientX - r.left) / r.width * 100), rd2((ev.clientY - r.top) / r.height * 100), rd2(6 * (ev.pointerType === 'pen' && ev.pressure > 0 ? .68 + .42 * ev.pressure : 1))];
    const ch = c.dataset.ch; work[ch] = work[ch] || { raw: [] }; const st = [...pt(e)]; work[ch].raw.push(st);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); c.querySelector('g').appendChild(path);
    drawing = { c, ch, st, path, pt }; try { e.target.setPointerCapture(e.pointerId); } catch (_) {}
  });
  box.addEventListener('pointermove', e => { if (!drawing) return; const q = drawing.pt(e), st = drawing.st; if (Math.hypot(q[0] - st[st.length - 3], q[1] - st[st.length - 2]) < .8) return; st.push(...q); drawing.path.setAttribute('d', brushD(st)); });
  const up = () => { if (drawing) { drawing.c.classList.add('done'); drawing = null; } };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  $('#glClose').onclick = () => { box.hidden = true; };
  $('#glSave').onclick = async () => {
    const out = {};
    for (const [ch, g] of Object.entries(work)) {
      if (!g.raw?.length) continue;
      let minX = Infinity, maxX = -Infinity, sw = 0, n = 0; g.raw.forEach(st => { for (let j = 0; j < st.length; j += 3) { minX = Math.min(minX, st[j]); maxX = Math.max(maxX, st[j]); sw += st[j + 2]; n++; } });
      const avgW = sw / n || 6;
      // unidades: 1 = altura de mayúscula (50 en la casilla), origen en la izquierda de la letra y la línea de base
      const s1 = g.raw.map(st => { const o = []; for (let j = 0; j < st.length; j += 3) o.push(rd2((st[j] - minX) / 50 * 100) / 100, rd2((st[j + 1] - 75) / 50 * 100) / 100, rd2(st[j + 2] / avgW)); return o; });
      out[ch] = { s: s1, adv: rd2(Math.max(.15, (maxX - minX) / 50)), raw: g.raw };
    }
    await saveGlyphs(out); box.hidden = true; flash(`Tu letra guardada (${Object.keys(out).length} de ${GLYPH_CHARS.length})`);
  };
}


/* =================== notas compartidas ===================
   Cada nota es de quien la escribe. «Compartir» la deja ver y editar a la otra persona (p. ej. Berna) en su PABE.
   Borrar una nota compartida solo la quita de TU lista: a la otra persona no se le borra. */
const lc = x => String(x || '').toLowerCase();
const visibleNote = m => !(m.hiddenFor || []).includes(who.me) && !(m.owner && !(m.shared || []).map(lc).includes(who.me));
function removeNote(r) {
  const m = col.index.get(r.id); if (!m) return;
  if (m.owner) { col.put({ ...m, shared: (m.shared || []).filter(e => lc(e) !== who.me) }); return; } // compartida conmigo: solo dejo de verla
  if ((m.shared || []).length) { col.put({ ...m, hiddenFor: [...new Set([...(m.hiddenFor || []), who.me])] }); return; } // mía y compartida: la otra persona la conserva
  col.remove(r.id);
}
function paintShare() {
  const b = $('#ntShare'); if (!b) return;
  const can = who.partners().length > 0 || !!cur?.meta.owner; b.hidden = !can || !cur; if (b.hidden) return;
  const sh = cur.meta.owner ? 'Compartida contigo' : (cur.meta.shared || []).length ? 'Compartida' : 'Compartir';
  b.textContent = sh; b.classList.toggle('on', sh !== 'Compartir');
}
function openShare() {
  const pop = $('#ntSharePop'), m = cur.meta;
  if (m.owner) {
    const who = who.mine.find(x => x.owner === m.owner)?.owner_email || who.members.find(x => x.owner === m.owner)?.email || 'otra persona';
    pop.innerHTML = `<h4>Nota compartida contigo</h4><p class="mut pad">La escribió ${esc(who)}. Los dos podéis editarla.</p><button class="btn ghost" data-sh="leave">Quitar de mis notas</button>`;
  } else {
    if (!cur.saved) { flash('Escribe algo en la nota antes de compartirla'); return; }
    const on = new Set((m.shared || []).map(lc));
    pop.innerHTML = `<h4>Compartir esta nota con</h4>${who.partners().map(e => `<label class="sh-row"><input type="checkbox" data-sh-email="${esc(e)}" ${on.has(e) ? 'checked' : ''}><span>${esc(e)}</span></label>`).join('') || '<p class="mut pad">Aún no hay nadie con acceso a tu PABE.</p>'}<p class="mut pad">Podréis editarla los dos. Si alguno la borra, al otro no se le borra.</p>`;
  }
  pop.hidden = false; fitPop(pop, $('#ntShare'));
}

/* =================== abrir / nueva =================== */
export function newNote() {
  flushXlsx(); saveNow(); if (cur?.saved) { clearTimeout(hwT); transcribe(cur); } const t = gid();
  cur = { meta: { id: gid(), title: '', tags: [], tabs: [{ id: t, name: 'Hoja 1' }], created: Date.now(), updated: Date.now(), text: '', files: [], valores: {} }, doc: { tabs: { [t]: [] } }, saved: false, tab: t, openedAt: Date.now() };
  hist = []; redo = []; sel = new Set(); hideMenu(); hideCaret(); resetCam(); pagerOff(); renderNote(); setHash();
}
// La dirección de la pestaña lleva la nota abierta (#notas/<id>): se puede copiar, recargar o abrir en otra pestaña
function setHash() { if (!active() || !cur) return; const h = '#notas' + (cur.saved ? '/' + cur.meta.id : ''); if (location.hash !== h && location.hash.split('/')[0] === '#notas') history.replaceState(null, '', h); }
async function openNote(id, focus) {
  const m = col.index.get(id); if (!m) return;
  if (!cur || cur.meta.id !== id) {
    flushXlsx(); saveNow(); if (cur?.saved) { clearTimeout(hwT); transcribe(cur); }
    // Si no se ha podido traer la nota (sin conexión, sesión caducada…), no se abre vacía: se avisa y se queda como está.
    // Abrirla vacía y guardarla pisaba la versión buena de la nube (así se vació «Semana 23 Nov»).
    const doc = await col.load(id);
    if (!doc || typeof doc !== 'object') { flash('No he podido traer esta nota de la nube. Revisa la conexión y vuelve a abrirla.'); return; }
    doc.tabs = doc.tabs || {};
    m.tabs.forEach(t => { doc.tabs[t.id] = doc.tabs[t.id] || []; });
    cur = { meta: clone(m), doc: clone(doc), saved: true, tab: m.tabs[0].id };
    cur.sig = noteSig(cur);
    hist = []; redo = []; sel = new Set(); hideMenu(); hideCaret(); resetCam();
    tplUpgrade();
  }
  if (focus?.tab) cur.tab = focus.tab; else if (!focus && cur.doc.last?.tab && cur.doc.tabs[cur.doc.last.tab]) cur.tab = cur.doc.last.tab;
  renderNote(); closeLib(); setHash();
  if (!focus?.item) focusLast();
  if (focus?.item) { const it = items().find(i => i.id === focus.item); if (it) { cam.k = 1; cam.x = stage.clientWidth / 2 - it.x - (it.w || 130) / 2; cam.y = stage.clientHeight / 2 - it.y - 40; applyCam(); sel = new Set([it.id]); markSel(); } }
}

// Al abrir una nota: todo lo escrito centrado en la pantalla, con el zoom justo para que quepa (ancho y alto).
// Si es muy largo y no cabe ni alejando, se ve el ancho completo y la parte de lo último que escribiste.
let fitT = null;
function focusLast() {
  clearTimeout(fitT);
  const run = () => {
    const a = items(), tp = tplOf(); if ((!a.length && !tp) || !stage.clientWidth) return;
    if (tp) { // hoja del One Thing: todo el ancho de la plantilla a la vista, desde arriba
      const W = stage.clientWidth, side = Math.min(24, W * .03); cam.k = Math.min(1.25, (W - 2 * side) / tp.w); cam.x = (W - tp.w * cam.k) / 2; cam.y = 130; applyCam(); return;
    }
    const t = a.find(i => i.id === cur.doc.last?.id) || a[a.length - 1];
    const all = unionBox(a.map(bboxOf)), tb = bboxOf(t), W = stage.clientWidth, H = stage.clientHeight;
    const top = 76, bottom = H - 90, side = Math.min(48, W * .05);
    const cw = Math.max(120, all.x2 - all.x1), ch = Math.max(60, all.y2 - all.y1);
    const kW = (W - 2 * side) / cw, kH = (bottom - top) / ch;
    let k = Math.min(1.25, kW, kH);
    if (k >= .45) { // cabe entera: centrada en los dos sentidos
      cam.k = k; cam.x = (W - cw * k) / 2 - all.x1 * k; cam.y = top + (bottom - top - ch * k) / 2 - all.y1 * k;
    } else {        // muy larga: ancho completo y lo último escrito a dos tercios de la pantalla
      k = Math.max(.25, Math.min(1.25, kW)); cam.k = k; cam.x = (W - cw * k) / 2 - all.x1 * k;
      cam.y = Math.min(top - all.y1 * k, Math.max(bottom - all.y2 * k, top + (bottom - top) * .62 - tb.y2 * k));
    }
    applyCam();
  };
  // esperar a que se pinten textos, imágenes y tablas (miden su tamaño real) y volver a encajar una vez cargadas
  const sig = () => cam.x + ',' + cam.y + ',' + cam.k; let after = '';
  requestAnimationFrame(() => requestAnimationFrame(() => { run(); after = sig(); }));
  fitT = setTimeout(() => { if (sig() === after && !act && !ptrs.size) run(); }, 700); // si ya te has movido, no se toca
}

/* =================== pintar nota =================== */
// Notas de francés: botón para abrir Blink (libro Odyssée, UNED Francés A1). En Android abre la app; si no está, Google Play (botón «Abrir»).
// (las tablets Xiaomi suelen pedir la «versión de ordenador» y no dicen «Android»: se mira también la plataforma y la pantalla táctil)
const IS_ANDROID = /Android/i.test(navigator.userAgent) || navigator.userAgentData?.platform === 'Android' || (/Linux/i.test(navigator.platform || '') && navigator.maxTouchPoints > 0);
// Google Play abre directamente la app instalada con «market://launch»; si no estuviera instalada, va a su página para instalarla
const BLINK_URL = IS_ANDROID ? 'intent://launch?id=com.blinklearning#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url=' + encodeURIComponent('https://play.google.com/store/apps/details?id=com.blinklearning') + ';end' : 'https://www.blinklearning.com';
/* ---------- Plan semanal: el 4-1-1 vigente siempre a la vista ----------
   En las notas con el área «Plan semanal» sale un panel con el 4-1-1 del mes (lo que tengas escrito en él),
   abierto por la semana en curso. Se pliega con un toque; «Abrir» lleva al 4-1-1 para cambiarlo. */
const PLAN_K = 'pabe:plan411';
let planSig = '';
async function paint411() {
  let pn = root?.querySelector('#nt411'); if (!cur) return;
  const plan = tags.list(SYS).filter(t => nrm(t.nombre) === 'plan semanal').map(t => t.id), on = cur.meta.tags.some(id => plan.includes(id));
  if (!on) { if (pn) pn.hidden = true; planSig = ''; return; }
  const dc = collection('dia'); await dc.init();
  const mk = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), now = mk(new Date()), per = o => o.periodo || (o.actualizado || '').slice(0, 7);
  const l = dc.list().filter(o => o.kind === 'ot' && o.tipo === '411' && !o.deleted && o.nota).sort((a, b) => per(a) < per(b) ? -1 : 1);
  const o = l.find(x => per(x) === now) || l.filter(x => per(x) <= now).pop();
  if (!pn) { pn = document.createElement('div'); pn.id = 'nt411'; pn.className = 'nt-411'; stage.parentNode.appendChild(pn);
    pn.addEventListener('pointerdown', e => e.stopPropagation());
    pn.addEventListener('click', e => { if (e.target.closest('[data-411fold]')) { let f = false; try { f = localStorage.getItem(PLAN_K) === '1'; localStorage.setItem(PLAN_K, f ? '0' : '1'); } catch (_) {} pn.classList.toggle('fold', !f); if (f) pn._go?.(); } }); }
  let fold = false; try { fold = localStorage.getItem(PLAN_K) === '1'; } catch (_) {} pn.classList.toggle('fold', fold); pn.hidden = false;
  if (!o) { pn.innerHTML = `<div class="nt-411h"><button data-411fold>4-1-1</button><a href="#dia/onething/411">Crear el 4-1-1 del mes</a></div>`; return; }
  const m = col.index.get(o.nota); if (!m) { pn.innerHTML = `<div class="nt-411h"><button data-411fold>4-1-1</button><a href="#dia/onething/411">Abrir</a></div>`; return; }
  const sig = o.nota + ':' + (m.updated || 0); if (sig === planSig && pn.querySelector('svg')) return; planSig = sig;
  const L = plantilla('411', m.title, m.tplv || 1), body = await hojaPreview(o.nota);
  const wk = Math.min(4, Math.ceil(new Date().getDate() / 7)), cy = L.campos[`sem.${wk - 1}.per.0`]?.y ?? 0;
  pn.innerHTML = `<div class="nt-411h"><button data-411fold title="Plegar o desplegar">4-1-1 · ${esc(m.title.replace(/^4-1-1\s*·\s*/, ''))} <span>▾</span></button><a href="#notas/${esc(o.nota)}">Abrir</a></div><div class="nt-411b">${L.svg.replace('</svg>', `<g>${body}</g></svg>`)}</div>`;
  const b = pn.querySelector('.nt-411b'), sv = b.querySelector('svg'); sv.removeAttribute('width'); sv.removeAttribute('height'); sv.style.width = '100%';
  pn._go = () => requestAnimationFrame(() => { b.scrollTop = Math.max(0, (cy - 60) * b.clientWidth / L.w); }); pn._go(); /* abierto por la semana en curso */
}
function paintBlink() { const b = $('#ntBlink'); if (!b || !cur) return; const fr = tags.list(SYS).filter(t => /^franc(e|ai)s\s*a1$/.test(nrm(t.nombre))).map(t => t.id); b.hidden = !cur.meta.tags.some(id => fr.includes(id)); b.href = BLINK_URL; if (IS_ANDROID) b.removeAttribute('target'); }
// Áreas fijas: las que eliges (☆ en «+ área») se ven siempre junto a la nota y se marcan con un toque. Iguales en todos los aparatos.
const favTags = () => (uiPrefs.get('notas-fijas')?.ids || []).filter(id => tags.get(SYS, id));
const setFav = ids => uiPrefs.set('notas-fijas', { ids });
function renderChips() { paintShare(); paintBlink(); paint411().catch(e => console.warn('4-1-1', e)); const fav = favTags().filter(id => !cur.meta.tags.includes(id)); $('#ntChips').innerHTML = (cur.meta.plantilla === 'mn' ? `<a class="chip nt-otback" href="#natural/g/${esc(cur.meta.mnRef || '')}">← Método Natural</a>` : cur.meta.plantilla ? `<a class="chip nt-otback" href="#dia/onething/${cur.meta.plantilla}">← One Thing</a>` : '') + cur.meta.tags.map(id => tags.get(SYS, id)).filter(Boolean).map(t => `<span class="chip" style="--c:${t.color}"><i></i>${esc(t.nombre)}<button class="x" data-rm="${t.id}" aria-label="Quitar">×</button></span>`).join('') + fav.map(id => tags.get(SYS, id)).map(t => `<button class="chip nt-fav" style="--c:${t.color}" data-fav="${t.id}" title="Marcar esta área"><i></i>${esc(t.nombre)}</button>`).join(''); }
function renderTabs() { $('#ntTabs').innerHTML = cur.meta.tabs.map(t => `<button class="tab${t.id === cur.tab ? ' on' : ''}" data-tab="${t.id}" title="Doble clic para renombrar">${esc(t.name)}</button>`).join('') + `<button class="tab" id="ntAddTab" aria-label="Nueva pestaña">+</button>`; }
// Fondo de la nota: con puntos (por defecto) o liso. Se guarda en cada nota (doc.liso).
function toggleDots() { if (!cur) return; if (cur.doc.liso) delete cur.doc.liso; else cur.doc.liso = true; applyCam(); dirty(); flash(cur.doc.liso ? 'Fondo liso' : 'Fondo con puntos'); }
function renderNote() { applyCam(); $('#ntTitle').value = cur.meta.title; renderChips(); renderTabs(); renderItems(); }

function pathD(p) { if (p.length < 4) return `M${p[0]} ${p[1]}l.01 0`; let d = `M${p[0]} ${p[1]}`; for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${rd((p[i] + p[i + 2]) / 2)} ${rd((p[i + 1] + p[i + 3]) / 2)}`; return d + `L${p[p.length - 2]} ${p[p.length - 1]}`; }
function polyD(p, closed) { let d = `M${p[0]} ${p[1]}`; for (let i = 2; i < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`; return d + (closed ? 'Z' : ''); }
function outlineD(p) {
  const n = p.length / 3, f = rd;
  if (n < 2) { const r = Math.max(.3, p[2] / 2); return `M${f(p[0] - r)} ${p[1]}a${r} ${r} 0 1 0 ${f(2 * r)} 0a${r} ${r} 0 1 0 ${f(-2 * r)} 0`; }
  const Lf = [], Rt = []; let dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); dx = p[b * 3] - p[a * 3]; dy = p[b * 3 + 1] - p[a * 3 + 1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; const h = p[i * 3 + 2] / 2, x = p[i * 3], y = p[i * 3 + 1]; Lf.push([x - dy * h, y + dx * h]); Rt.push([x + dy * h, y - dx * h]); }
  const sm = a => { let d = ''; for (let i = 1; i < a.length - 1; i++) d += `Q${f(a[i][0])} ${f(a[i][1])} ${f((a[i][0] + a[i + 1][0]) / 2)} ${f((a[i][1] + a[i + 1][1]) / 2)}`; const z = a[a.length - 1]; return d + `L${f(z[0])} ${f(z[1])}`; };
  const ex = p[(n - 1) * 3], ey = p[(n - 1) * 3 + 1], he = p[(n - 1) * 3 + 2] / 2;
  let sx = p[3] - p[0], sy = p[4] - p[1]; const sl = Math.hypot(sx, sy) || 1; sx /= sl; sy /= sl; const hs = p[2] / 2, Rr = Rt.slice().reverse();
  return `M${f(Lf[0][0])} ${f(Lf[0][1])}` + sm(Lf) + `Q${f(ex + dx * he * 1.3)} ${f(ey + dy * he * 1.3)} ${f(Rr[0][0])} ${f(Rr[0][1])}` + sm(Rr) + `Q${f(p[0] - sx * hs * 1.3)} ${f(p[1] - sy * hs * 1.3)} ${f(Lf[0][0])} ${f(Lf[0][1])}Z`;
}
// Pincel: en las esquinas cerradas (picos de la M, la N, la V…) el trazo se parte en trozos con punta redonda,
// que se solapan: así el pico queda lleno y no «cortado» (antes el contorno se estrechaba justo en el pico).
function brushD(p) {
  const n = p.length / 3; if (n < 5) return brushPart(p);
  const near = (i, dir) => { const x = p[i * 3], y = p[i * 3 + 1], h = Math.max(1.5, p[i * 3 + 2] * .6); for (let j = i + dir; j >= 0 && j < n; j += dir) if (Math.hypot(p[j * 3] - x, p[j * 3 + 1] - y) >= h) return j; return -1; };
  const turn = []; for (let i = 1; i < n - 1; i++) { const a = near(i, -1), b = near(i, 1); if (a < 0 || b < 0) { turn.push(0); continue; } const ux = p[i * 3] - p[a * 3], uy = p[i * 3 + 1] - p[a * 3 + 1], vx = p[b * 3] - p[i * 3], vy = p[b * 3 + 1] - p[i * 3 + 1]; turn.push(Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1))))); }
  const cuts = []; for (let k = 0; k < turn.length; k++) { if (turn[k] < 1.2) continue; let m = k; while (k + 1 < turn.length && turn[k + 1] >= 1.2) { k++; if (turn[k] > turn[m]) m = k; } cuts.push(m + 1); }
  if (!cuts.length) return brushPart(p);
  let d = '', from = 0; for (const c of [...cuts, n - 1]) { if (c > from) d += brushPart(p.slice(from * 3, (c + 1) * 3)); from = c; }
  return d;
}
function brushPart(p) {
  const n = p.length / 3, f = rd;
  if (n < 2) { const r = Math.max(.4, p[2] / 2); return `M${f(p[0] - r)} ${p[1]}a${r} ${r} 0 1 0 ${f(2 * r)} 0a${r} ${r} 0 1 0 ${f(-2 * r)} 0`; }
  const Lf = [], Rt = [];
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); let dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; const h = Math.max(.2, p[i * 3 + 2] / 2), x = p[i * 3], y = p[i * 3 + 1]; Lf.push([x - dy * h, y + dx * h]); Rt.push([x + dy * h, y - dx * h]); }
  const sm = a => { let d = ''; for (let i = 1; i < a.length - 1; i++) d += `Q${f(a[i][0])} ${f(a[i][1])} ${f((a[i][0] + a[i + 1][0]) / 2)} ${f((a[i][1] + a[i + 1][1]) / 2)}`; const z = a[a.length - 1]; return d + `L${f(z[0])} ${f(z[1])}`; };
  const Rr = Rt.slice().reverse(), he = Math.max(.2, p[(n - 1) * 3 + 2] / 2), hs = Math.max(.2, p[2] / 2);
  return `M${f(Lf[0][0])} ${f(Lf[0][1])}` + sm(Lf) + `A${f(he)} ${f(he)} 0 0 0 ${f(Rr[0][0])} ${f(Rr[0][1])}` + sm(Rr) + `A${f(hs)} ${f(hs)} 0 0 0 ${f(Lf[0][0])} ${f(Lf[0][1])}Z`;
}
const strokeD = s => s.v === 2 ? (s.k === 'brush' || s.k === 'pencil' ? brushD(s.p) : outlineD(s.p)) : s.sh ? polyD(s.p, s.sh !== 'line') : pathD(s.p);
const penColor = c => c === 'ink' ? 'currentColor' : c;
// Lápiz de mina: grafito (o el color elegido) más oscuro cuanto más se aprieta (s.o: 0 suave … 1 fuerte)
function mixHex(h, f) { const n = parseInt(h.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, m = x => Math.round(255 - (255 - x) * f); return `rgb(${m(r)},${m(g)},${m(b)})`; }
const pencilColor = s => mixHex(s.c === 'ink' ? '#1c1c1e' : s.c, .7 + .3 * (s.o ?? .7)); // más oscuro que antes (se veía muy tenue)
// textura granulada del grafito (un solo filtro para todos los trazos de lápiz)
function ensureGraphite() {
  if (document.getElementById('ntGraphite2')) return;
  const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  d.innerHTML = '<svg width="0" height="0" aria-hidden="true"><filter id="ntGraphite2" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="1.35" numOctaves="2" seed="3" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.3 1.75" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter></svg>';
  document.body.appendChild(d);
}
function mkPath(s) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path'), c = penColor(s.c); el.dataset.id = s.id;
  const a = s.v === 2 ? { fill: c, stroke: 'none' } : { fill: 'none', stroke: s.k === 'mark' && s.c === 'ink' ? '#FFC53D' : c, 'stroke-width': s.w, 'stroke-opacity': s.k === 'mark' ? .4 : 1 };
  if (s.k === 'mark') el.classList.add('mk');
  if (s.k === 'pencil') { ensureGraphite(); a.fill = pencilColor(s); a.filter = 'url(#ntGraphite2)'; }
  for (const k in a) el.setAttribute(k, a[k]); el.setAttribute('d', strokeD(s)); return el;
}
const size = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
function itemHtml(i) {
  const pos = `left:${i.x}px;top:${i.y}px`;
  if (i.t === 'x') return `<div class="it tx${i.kb ? ' kb' : ''}" data-id="${i.id}" style="${pos};font-size:${i.fs || TXT}px${i.lh ? `;line-height:${i.lh}px` : ''}${i.c && i.c !== 'ink' ? `;color:${penCss(i.c)}` : ''}${txMw(i) ? `;max-width:${txMw(i)}px` : ''}" spellcheck="false">${txHtml(i)}${TX_RZ}</div>`;
  if (i.t === 'tb') return `<div class="it tbl" data-id="${i.id}" style="${pos};width:${i.w || 680}px"><div class="tbl-h"><span>⋮⋮</span><input class="tbl-name" value="${esc(i.n || '')}" placeholder="Tabla sin título" aria-label="Nombre de la tabla"></div><div class="tbl-body tb-host"></div><span class="rz"></span></div>`;
  if (i.t === 'xl') return `<div class="it xl" data-id="${i.id}" style="${pos};width:${i.w || 760}px;height:${i.h || 400}px"><div class="xl-h"><span class="xl-grip" title="Arrastra para mover">⋮⋮</span><span class="xl-badge">XLS</span><input class="xl-name" value="${esc(i.n || '')}" placeholder="Hoja de cálculo" aria-label="Nombre de la hoja de cálculo"><span class="xl-st"></span><button class="xl-b" data-xa="filter" title="Filtrar y ordenar por columnas (la fila seleccionada es la cabecera)">Filtro</button><button class="xl-b" data-xa="more" aria-label="Más opciones" title="Filas, columnas, hojas, descargar">⋯</button></div><div class="xl-body"></div><span class="rz"></span></div>`;
  if (i.t === 'pdf') return `<div class="it pdf" data-id="${i.id}" style="${pos};width:${i.w || 600}px"><div class="pdf-h"><span class="pdf-grip" title="Arrastra para mover">⋮⋮</span><span class="xl-badge pdf-badge">PDF</span><span class="pdf-n">${esc(i.f.n.replace(/\.pdf$/i, ''))}</span><button class="pdf-b" data-pa="pager" title="Ver página a página">Página a página</button><button class="pdf-b" data-pa="save" title="Guarda en tu Drive una copia con tus anotaciones (el original no se toca)">Guardar en Drive</button><button class="pdf-b" data-pa="open" aria-label="Abrir el PDF original" title="Abrir el original">↗</button></div><div class="pdf-pages">${(i.ps || [[595, 842]]).map((p, k) => `<div class="pdf-pg" data-pg="${k}" style="height:${rd((i.w || 600) * p[1] / p[0])}px"><canvas></canvas></div>`).join('')}</div><span class="rz"></span></div>`;
  if (i.t === 'i') return `<div class="it im" data-id="${i.id}" style="${pos};width:${i.w}px"><img data-fid="${esc(i.f.id)}" alt="${esc(i.f.n)}" draggable="false"><span class="rz"></span></div>`;
  const ext = (i.f.n.split('.').pop() || '').slice(0, 4);
  return `<div class="it fi" data-id="${i.id}" style="${pos}"><span class="fic">${esc(ext)}</span><span class="fn">${esc(i.f.n)}<small>${i.f.sz ? size(i.f.sz) : ''}</small></span>${SHEET_RE.test(i.f.n) || /\.pdf$/i.test(i.f.n) ? `<button class="fa" data-fembed="1">Abrir aquí</button>` : ''}<button class="fa" data-fopen="${esc(i.f.id)}">Abrir</button><button class="fa" data-fdrive="${esc(i.f.id)}">Drive</button></div>`;
}
// Hojas del One Thing: la plantilla se ve debajo de lo escrito (solo en la primera hoja de la nota)
// Otros módulos pueden registrar su plantilla de fondo (p. ej. Método Natural: la gráfica sintotérmica con sus datos ya ordenados)
const TPL_EXT = {};
export function registerTpl(k, fn) { TPL_EXT[k] = fn; if (cur?.meta.plantilla === k) paintTpl(); }
const tplOf = () => { if (!cur?.meta.plantilla || cur.tab !== cur.meta.tabs[0]?.id) return null; const f = TPL_EXT[cur.meta.plantilla]; if (f) { try { return f(cur.meta); } catch (e) { console.warn('plantilla', e); return null; } } return cur.meta.plantilla === 'mn' ? null : plantilla(cur.meta.plantilla, cur.meta.title, cur.meta.tplv || 1); };
// Vuelve a pintar la plantilla de la hoja abierta (cuando cambian sus datos desde su módulo)
export function repaintTpl(id) { if (cur && (!id || cur.meta.id === id)) paintTpl(); }
// Trazos y textos de la primera hoja de una nota (copia), para que otro módulo los lea
export async function hojaItems(id) {
  if (cur?.meta.id === id) { saveNow(); return clone(cur.doc.tabs[cur.meta.tabs[0].id] || []); }
  await col.init(); const m = col.index.get(id); if (!m || m.deleted) return null;
  const doc = await col.load(id); return doc ? clone(doc.tabs?.[m.tabs[0]?.id] || []) : null;
}
// Cambiar la primera hoja de una nota desde otro módulo: fn(items, doc) la modifica. Se deshace con ↶ si está abierta.
export async function editHoja(id, fn) {
  if (cur?.meta.id === id) { const t = cur.meta.tabs[0].id, back = cur.tab; cur.tab = t; snap(); cur.tab = back; fn(cur.doc.tabs[t], cur.doc); if (cur.tab === t) renderItems(); dirty(); saveNow(); return true; }
  await col.init(); const m = col.index.get(id); if (!m || m.deleted) return false;
  const doc = await col.load(id); if (!doc) return false; doc.tabs = doc.tabs || {}; const t = m.tabs[0].id; doc.tabs[t] = doc.tabs[t] || [];
  fn(doc.tabs[t], doc); const mm = clone(m); mm.text = noteText(mm, doc); await col.put(mm, doc); return true;
}
// Contorno de un trazo (para dibujarlo fuera de Notas) y su relleno
export const inkPath = s => strokeD(s);
export const inkFill = s => s.v === 2 || s.k === 'pencil';
export const inkBox = s => bboxOf(s);
// Hoja del One Thing con la plantilla antigua → la nueva (más espacio y el texto sobre las rayas).
// Cada texto que estaba en un hueco de la plantilla pasa a su hueco nuevo. Si ya hay trazos a mano, no se toca (no casarían).
function tplUpgrade() {
  const m = cur.meta, v = TPL_V[m.plantilla]; if (!m.plantilla || !v || (m.tplv || 1) >= v) return;
  const a = cur.doc.tabs[m.tabs[0].id] || []; if (!TPL_SAME[m.plantilla] && a.some(i => i.t === 's')) return;
  const old = plantilla(m.plantilla, m.title, m.tplv || 1).campos, nu = plantilla(m.plantilla, m.title, v).campos;
  const taken = new Set(), inSlot = (c, i) => i.x >= c.x - 30 && i.x <= c.x + c.w && i.y + 20 >= c.y - 6 && i.y + 20 <= c.y + 50 + ((c.n || 1) - 1) * (c.lh || 58);
  const tx = a.filter(i => i.t === 'x'), keyOf = new Map();
  for (const i of tx) { const k = Object.keys(old).find(k => !taken.has(k) && Math.abs(old[k].x - i.x) < 3 && Math.abs(old[k].y - i.y) < 3); if (k) { taken.add(k); keyOf.set(i, k); } }
  for (const i of tx) { if (keyOf.has(i)) continue; const k = Object.keys(old).find(k => !taken.has(k) && inSlot(old[k], i)); if (k) { taken.add(k); keyOf.set(i, k); } } // textos escritos tocando un renglón
  for (const i of tx) { const k = keyOf.get(i); const c = k && nu[k]; if (c) { Object.assign(i, { x: c.x, y: c.y, mw: c.w, n: c.n, lh: c.lh }); if (c.fx) i.fx = c.fx; delete i.fs; } }
  m.tplv = v; cur.sig = ''; dirty();
}
// Textos de la plantilla (i.n renglones): la letra se ajusta para que quepan en sus renglones y no pisen al siguiente
function fitTpl() {
  if (!tplOf()) return; let ch = false;
  for (const i of items()) {
    if (i.t !== 'x' || !i.n || !i.lh) continue; const el = itemsEl.querySelector(`[data-id="${i.id}"]`); if (!el || el.classList.contains('editing')) continue;
    const max = i.n * i.lh + 6, top = i.fx || TXT, fits = () => el.offsetHeight <= max; let fs = i.fs || TXT;
    while (!fits() && fs > 11) { fs--; el.style.fontSize = fs + 'px'; }
    while (fs < top) { el.style.fontSize = (fs + 1) + 'px'; if (fits()) fs++; else { el.style.fontSize = fs + 'px'; break; } }
    if (fs !== (i.fs || TXT)) { if (fs === TXT) delete i.fs; else i.fs = fs; ch = true; }
  }
  if (ch) dirty();
}
function paintTpl() { if (!tplEl) return; const t = tplOf(); tplEl.innerHTML = t ? t.svg : ''; }
function renderItems() {
  paintTpl();
  const a = items();
  ink.innerHTML = ''; a.filter(i => i.t === 's').forEach(s => ink.appendChild(mkPath(s)));
  itemsEl.innerHTML = a.filter(i => i.t !== 's').map(itemHtml).join('');
  itemsEl.querySelectorAll('img[data-fid]').forEach(async img => { const u = await blobUrl(img.dataset.fid); if (u) img.src = u; });
  itemsEl.querySelectorAll('.tbl').forEach(el => mountNoteTable(el, a.find(i => i.id === el.dataset.id)));
  itemsEl.querySelectorAll('.pdf').forEach(el => mountPdf(el, a.find(i => i.id === el.dataset.id)));
  sheetApis.clear(); itemsEl.querySelectorAll('.xl').forEach(el => mountSheet(el, a.find(i => i.id === el.dataset.id)));
  markSel(); fitTpl(); if (document.fonts?.status !== 'loaded') document.fonts?.ready.then(() => cur && fitTpl());
}

/* ---------- tablas dentro de la nota (la misma Tabla PABE de la biblioteca) ---------- */
function mountNoteTable(el, it) {
  if (!it) return;
  it.props = it.props || []; it.rows = it.rows || []; it.prefs = it.prefs || {};
  const tchange = () => { dirty(); };
  createTable(el.querySelector('.tbl-body'), {
    key: 'nota-' + it.id, newButton: false, newRow: 'Nueva fila', empty: 'Escribe abajo la primera fila.',
    prefs: it.prefs, savePrefs: p => { it.prefs = p; tchange(); },
    props: () => [{ id: 'title', nombre: 'Nombre', tipo: 'title', basica: true, get: r => r.title, set: (r, v) => { r.title = v; } }],
    custom: () => it.props,
    saveCustom: arr => { it.props = arr; tchange(); },
    rows: () => it.rows,
    save: () => tchange(),
    create: nombre => { const r = { id: gid(), title: nombre, valores: {}, created: Date.now() }; it.rows.push(r); tchange(); return r; },
    open: () => {},
    remove: r => { it.rows = it.rows.filter(x => x !== r); tchange(); },
    duplicate: r => { it.rows.push({ ...clone(r), id: gid() }); tchange(); },
  });
  const nm = el.querySelector('.tbl-name');
  nm.oninput = () => { it.n = nm.value; tchange(); };
}
function addTable(w) {
  hideCaret(); snap();
  const t = { id: gid(), t: 'tb', x: rd(w.x), y: rd(w.y), w: 680, n: '', props: [], rows: [], prefs: {} };
  items().push(t); renderItems(); dirty();
  setTimeout(() => itemsEl.querySelector(`[data-id="${t.id}"] .tb-newin`)?.focus({ preventScroll: true }), 30);
}
async function blobUrl(id) { if (urlCache.has(id)) return urlCache.get(id); const u = await files.url(id).catch(() => null); if (u) urlCache.set(id, u); return u; }
function markSel() {
  const ids = new Set(items().map(i => i.id)); for (const id of [...sel]) if (!ids.has(id)) sel.delete(id);
  itemsEl.querySelectorAll('.sel').forEach(e => e.classList.remove('sel')); ink.querySelectorAll('.sel').forEach(e => e.classList.remove('sel'));
  for (const id of sel) { itemsEl.querySelector(`[data-id="${id}"]`)?.classList.add('sel'); ink.querySelector(`[data-id="${id}"]`)?.classList.add('sel'); }
  const has = sel.size > 0; $('#ntTrash').hidden = !has; $('#ntCopy').hidden = !has; $('#ntCut').hidden = !has; $('#ntPaste').hidden = has;
  drawSelBox(); if (!has && menuFor === 'sel') hideMenu(); else placeMenu();
}
function applyCam() {
  world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.k})`;
  const g = 24 * cam.k; stage.style.backgroundSize = `${g}px ${g}px`; stage.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
  stage.style.backgroundImage = cam.k < .35 || cur?.doc?.liso ? 'none' : ''; $('#ntDots')?.classList.toggle('off', !!cur?.doc?.liso); $('#ntZoom').textContent = Math.round(cam.k * 100) + '%';
  placeMenu();
}
function resetCam() { cam = { x: 0, y: 0, k: 1 }; applyCam(); }
function zoomAt(cx, cy, f) { const r = stage.getBoundingClientRect(), k = Math.min(6, Math.max(.1, cam.k * f)), wx = (cx - r.left - cam.x) / cam.k, wy = (cy - r.top - cam.y) / cam.k; cam.k = k; cam.x = cx - r.left - wx * k; cam.y = cy - r.top - wy * k; applyCam(); }
function toW(e) { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left - cam.x) / cam.k, y: (e.clientY - r.top - cam.y) / cam.k }; }
function centerW() { return { x: (stage.clientWidth / 2 - cam.x) / cam.k - 120, y: (stage.clientHeight / 2 - cam.y) / cam.k - 40 }; }

/* =================== historial =================== */
function snap() { hist.push(JSON.stringify(items())); if (hist.length > 60) hist.shift(); redo = []; }
// Las hojas de cálculo tienen su propio deshacer (Ctrl+Z dentro de la hoja): el del lienzo no les quita lo escrito
function keepSheets(next) { const now = new Map(items().filter(i => i.t === 'xl').map(i => [i.id, i])); next.forEach(i => { const n = now.get(i.id); if (i.t === 'xl' && n) Object.assign(i, { sheets: n.sheets, s: n.s, n: n.n, fx: n.fx }); }); return next; }
function undo() { if (!hist.length) return; redo.push(JSON.stringify(items())); cur.doc.tabs[cur.tab] = keepSheets(JSON.parse(hist.pop())); sel = new Set(); renderItems(); dirty(); }
function redoF() { if (!redo.length) return; hist.push(JSON.stringify(items())); cur.doc.tabs[cur.tab] = keepSheets(JSON.parse(redo.pop())); renderItems(); dirty(); }
/* =================== selección, menú, copiar y pegar =================== */
// Varios elementos a la vez (texto, trazos, imágenes, tablas, hojas): con el lazo, «Seleccionar todo» o tocando uno.
const selItems = () => items().filter(i => sel.has(i.id));
function bboxOf(i) {
  if (i.t === 's') {
    const st = i.v === 2 ? 3 : 2, p = i.p; let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (let k = 0; k < p.length; k += st) { const h = (st === 3 ? p[k + 2] : i.w) / 2; x1 = Math.min(x1, p[k] - h); y1 = Math.min(y1, p[k + 1] - h); x2 = Math.max(x2, p[k] + h); y2 = Math.max(y2, p[k + 1] + h); }
    return { x1, y1, x2, y2 };
  }
  const el = itemsEl.querySelector(`[data-id="${i.id}"]`), w = el ? el.offsetWidth : (i.w || 200), h = el ? el.offsetHeight : (i.h || 40);
  return { x1: i.x, y1: i.y, x2: i.x + w, y2: i.y + h };
}
const unionBox = bs => bs.reduce((a, b) => ({ x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2) }));
function originOf(list) { let x = Infinity, y = Infinity; list.forEach(i => { if (i.t === 's') { const st = i.v === 2 ? 3 : 2; for (let k = 0; k < i.p.length; k += st) { x = Math.min(x, i.p[k]); y = Math.min(y, i.p[k + 1]); } } else { x = Math.min(x, i.x); y = Math.min(y, i.y); } }); return { x, y }; }
// Escalar un elemento (desde su copia original o) respecto al punto (ax, ay)
function scaleItem(i, o, ax, ay, f) {
  const X = x => rd(ax + (x - ax) * f), Y = y => rd(ay + (y - ay) * f);
  if (i.t === 's') { const st = o.v === 2 ? 3 : 2; i.p = o.p.slice(); for (let k = 0; k < i.p.length; k += st) { i.p[k] = X(o.p[k]); i.p[k + 1] = Y(o.p[k + 1]); if (st === 3) i.p[k + 2] = rd2(o.p[k + 2] * f); } if (o.w) i.w = rd2(o.w * f); return; }
  i.x = X(o.x); i.y = Y(o.y);
  if (i.t === 'x') { const fs = Math.max(6, Math.round((o.fs || TXT) * f)); if (fs === TXT) delete i.fs; else i.fs = fs; if (o.mw) i.mw = Math.round(o.mw * f); if (o.lh) i.lh = rd(o.lh * f); delete i.n; return; }
  if (o.w) i.w = rd(o.w * f); if (o.h) i.h = rd(o.h * f);
}
function shiftItem(i, dx, dy) { if (i.t === 's') { const st = i.v === 2 ? 3 : 2; for (let k = 0; k < i.p.length; k += st) { i.p[k] = rd(i.p[k] + dx); i.p[k + 1] = rd(i.p[k + 1] + dy); } } else { i.x = rd(i.x + dx); i.y = rd(i.y + dy); } }
// recuadro de la selección: cuando hay trazos o varios elementos
const boxOn = () => sel.size > 1 || selItems().some(i => i.t === 's');
function drawSelBox() {
  const b = $('.nt-selbox', root); if (!b) return;
  if (!sel.size || !boxOn()) { b.hidden = true; return; }
  const bb = unionBox(selItems().map(bboxOf)), pad = 6 / cam.k;
  b.hidden = false; b.style.transform = ''; Object.assign(b.style, { left: bb.x1 - pad + 'px', top: bb.y1 - pad + 'px', width: bb.x2 - bb.x1 + 2 * pad + 'px', height: bb.y2 - bb.y1 + 2 * pad + 'px', borderWidth: 1.5 / cam.k + 'px' });
  const h = b.firstChild; if (h) { const z = 22 / cam.k; Object.assign(h.style, { width: z + 'px', height: z + 'px', right: -z / 2 + 'px', bottom: -z / 2 + 'px', borderWidth: 1.5 / cam.k + 'px' }); }
  lineEnds();
}
/* Raya recta elegida: un asa en cada punta. Arrastrar una punta alarga, acorta o gira la raya (la otra punta se queda quieta). */
const selLine = () => { if (sel.size !== 1) return null; const i = selItems()[0]; return i?.t === 's' && i.sh === 'line' ? i : null; };
function lineEnds() {
  const L = selLine(), box = $('.nt-selbox', root);
  root.querySelectorAll('.nt-lend').forEach(e => { if (!L) e.remove(); });
  if (!L || !box || box.hidden) { box?.classList.remove('isline'); return; }
  box.classList.add('isline');
  const z = 26 / cam.k;
  [0, 1].forEach(k => {
    let e = root.querySelector(`.nt-lend[data-end="${k}"]`);
    if (!e) { e = document.createElement('span'); e.className = 'nt-lend'; e.dataset.end = k; e.title = 'Arrastra para alargar o girar'; box.parentNode.appendChild(e); }
    Object.assign(e.style, { left: L.p[k * 2] - z / 2 + 'px', top: L.p[k * 2 + 1] - z / 2 + 'px', width: z + 'px', height: z + 'px', borderWidth: 2 / cam.k + 'px' });
  });
}
function inSelBox(w) { if (!sel.size || !boxOn()) return false; const bb = unionBox(selItems().map(bboxOf)), pad = 14 / cam.k; return w.x >= bb.x1 - pad && w.x <= bb.x2 + pad && w.y >= bb.y1 - pad && w.y <= bb.y2 + pad; }
function selectAll() { sel = new Set(items().map(i => i.id)); markSel(); if (sel.size) showMenu('sel'); else flash('La hoja está vacía'); }
function inPoly(x, y, P) { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) { const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c; } return c; }
function lassoSelect(P) {
  const found = items().filter(i => {
    if (i.t === 's') { const st = i.v === 2 ? 3 : 2, n = i.p.length / st; let k = 0; for (let j = 0; j < i.p.length; j += st) if (inPoly(i.p[j], i.p[j + 1], P)) k++; return k >= Math.max(1, n * .5); }
    const b = bboxOf(i); return inPoly((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2, P);
  });
  sel = new Set(found.map(i => i.id)); lasso = false; syncTools(); markSel();
  if (found.length) { showMenu('sel'); clip = { items: clone(found) }; copyHandText(found); } else flash('No hay nada dentro del lazo');
}

/* ---------- menú flotante ---------- */
let menuFor = null, menuPt = null, menuW = null;
// Poner una palabra en lugar de un enlace largo (o cambiarla). Vacío = vuelve a verse la dirección completa.
function nameLink(it) {
  if (!it || it.t !== 'x') return;
  const t = it.lk?.[0] || autoUrls(it.s, it.lk)[0]; if (!t) return;
  const [a, b, url] = t, named = !!it.lk?.some(x => x[0] === a && x[1] === b);
  document.querySelector('.nt-lname')?.remove();
  const p = document.createElement('form'); p.className = 'nt-lname pop';
  p.innerHTML = `<h4>Nombre del enlace</h4><p class="mut">${esc(url.length > 60 ? url.slice(0, 57) + '…' : url)}</p><input id="ntLName" maxlength="60" placeholder="Por ejemplo: Odyssée, factura, web…" value="${named ? esc(it.s.slice(a, b)) : ''}" autocomplete="off" enterkeyhint="done"><div class="newt-row"><button type="button" class="ghost" data-x>Cancelar</button><span style="flex:1"></span><button class="btn">Guardar</button></div>`;
  document.body.appendChild(p); const inp = p.querySelector('input'); setTimeout(() => inp.focus(), 30);
  const close = () => { p.remove(); document.removeEventListener('pointerdown', out, true); };
  const out = e => { if (!p.contains(e.target)) close(); }; document.addEventListener('pointerdown', out, true);
  p.querySelector('[data-x]').onclick = close;
  p.onsubmit = e => {
    e.preventDefault(); const w = inp.value.trim().replace(/\s+/g, ' '), txt = w || url;
    snap(); it.s = it.s.slice(0, a) + txt + it.s.slice(b);
    const r = runsEdit(it.r, a, b - a, txt.length, undefined); if (r.length) it.r = r; else delete it.r; setSt(it, runsEdit(it.st, a, b - a, txt.length, null));
    const lk = runsEdit((it.lk || []).filter(x => !(x[0] === a && x[1] === b)), a, b - a, txt.length, null);
    setLk(it, w ? runsNorm([...lk, [a, a + txt.length, url]]) : lk);
    close(); renderItems(); dirty(); flash(w ? `Enlace guardado como «${w}»: tócalo para abrirlo` : 'El enlace vuelve a verse completo');
  };
}
// Tocar un enlace (fuera de la edición) lo abre; al escribir dentro del cuadro no se abre
function openLinkFrom(e) {
  const a = e.target.closest?.('#ntStage a.lnk'); if (!a || a.closest('.tx.editing')) return null; return a;
}
function showMenu(kind, pt) {
  const m = $('#ntMenu'); menuFor = kind; menuPt = pt || null; menuW = pt ? toW({ clientX: pt.x, clientY: pt.y }) : null;
  const b = [];
  if (kind === 'sel') {
    const list = selItems(), one = list.length === 1 ? list[0] : null;
    if (!list.length) return hideMenu();
    if (one?.t === 'x') b.push(['edit', 'Editar']);
    if (list.some(i => i.t === 'x' || i.t === 's')) b.push(['fsup', 'A+'], ['fsdn', 'A−']);
    if (one?.t === 'x' && (one.lk?.length || autoUrls(one.s).length)) b.push(['lname', one.lk?.length ? 'Cambiar nombre del enlace' : 'Poner nombre al enlace']);
    b.push(['copy', 'Copiar'], ['cut', 'Cortar'], ['dup', 'Duplicar']);
    if (list.some(i => i.t === 's')) b.push(['copytx', 'Copiar como texto'], ['tidy', 'Ordenar letra']);
    if (list.some(i => i.t === 'x') && document.documentElement.classList.contains('mano-font')) b.push(['kbfont', list.filter(i => i.t === 'x').every(i => i.kb) ? 'Ver con mi letra' : 'Letra de teclado']);
    if (one?.t === 'f' && SHEET_RE.test(one.f.n)) b.push(['embed', 'Abrir como hoja']);
    if (one?.t === 'xl') b.push(['xlsx', 'Descargar Excel']);
    if (list.length < items().length) b.push(['all', 'Todo']);
    b.push(['del', 'Eliminar']);
  } else b.push(['paste', 'Pegar'], ['pastesheet', 'Pegar como hoja'], ['lasso', 'Seleccionar'], ['all', 'Seleccionar todo'], ['gap', 'Mover lo de abajo'], ['dots', cur?.doc?.liso ? 'Fondo con puntos' : 'Fondo liso']);
  m.innerHTML = b.map(([k, t]) => `<button data-mn="${k}" role="menuitem"${k === 'del' ? ' class="dng"' : ''}>${t}</button>`).join('');
  m.hidden = false; placeMenu();
}
function hideMenu() { const m = root && $('#ntMenu'); if (m) m.hidden = true; menuFor = null; }
function placeMenu() { // (a la izquierda, nunca encima de la barra de módulos)
  const m = root && $('#ntMenu'); if (!m || m.hidden) return;
  const r = stage.getBoundingClientRect(), W = m.offsetWidth, H = m.offsetHeight; let x, y;
  if (menuFor === 'sel') {
    const list = selItems(); if (!list.length) return hideMenu();
    const bb = unionBox(list.map(bboxOf)), top = r.top + cam.y + bb.y1 * cam.k - 12, bot = r.top + cam.y + bb.y2 * cam.k + 12;
    x = r.left + cam.x + (bb.x1 + bb.x2) / 2 * cam.k - W / 2;
    y = top - H > r.top + 64 ? top - H : bot + H < r.bottom - 70 ? bot : Math.max(r.top + 64, Math.min(r.bottom - H - 70, top - H));
  } else { x = menuPt.x - W / 2; y = menuPt.y - H - 14; if (y < r.top + 56) y = menuPt.y + 18; }
  m.style.left = Math.max(Math.min(r.left + 8, innerWidth - W - 8), Math.min(innerWidth - W - 8, x)) + 'px'; m.style.top = Math.max(8, Math.min(innerHeight - H - 8, y)) + 'px';
}
function menuAction(k) {
  const w = menuW; hideMenu();
  if (k === 'lname') return nameLink(selItems()[0]);
  if (k === 'dots') return toggleDots();
  if ((k === 'fsup' || k === 'fsdn') && selItems().some(i => i.t === 's')) { const list = selItems(), bb = unionBox(list.map(bboxOf)), f = k === 'fsup' ? 1.2 : 1 / 1.2; snap(); list.forEach(i => scaleItem(i, JSON.parse(JSON.stringify(i)), bb.x1, bb.y1, f)); renderItems(); dirty(); drawSelBox(); return showMenu('sel'); }
  if (k === 'fsup' || k === 'fsdn') { const tx = selItems().filter(i => i.t === 'x'); snap(); tx.forEach(i => { const a = i.fs || TXT; setFs(i, Math.max(9, Math.min(160, Math.round(a * (k === 'fsup' ? 1.2 : 1 / 1.2)))), a, i.mw); }); renderItems(); dirty(); drawSelBox(); return showMenu('sel'); }
  if (k === 'edit') { const it = selItems()[0], el = it && itemsEl.querySelector(`[data-id="${it.id}"]`); if (el) edit(el); }
  if (k === 'copy') copySel(false);
  if (k === 'copytx') copyHandText(selItems());
  if (k === 'kbfont') { const tx = selItems().filter(i => i.t === 'x'), on = !tx.every(i => i.kb); snap(); tx.forEach(i => { if (on) i.kb = true; else delete i.kb; }); renderItems(); dirty(); flash(on ? 'Con letra de teclado' : 'Con tu letra'); }
  if (k === 'tidy') tidyAll(selItems());
  if (k === 'cut') copySel(true);
  if (k === 'dup') dupSel();
  if (k === 'del') delSel();
  if (k === 'all') selectAll();
  if (k === 'embed') embedFileItem(selItems()[0]);
  if (k === 'xlsx') downloadXlsx(selItems()[0]);
  if (k === 'paste') pasteSystem(w || caretW || lastW || centerW());
  if (k === 'pastesheet') pasteSystem(w || caretW || lastW || centerW(), 'sheet');
  if (k === 'gap' && w) { gapArmed = w.y; const l = gapLine(); l.hidden = false; l.style.top = cam.y + w.y * cam.k + 'px'; flash('Arrastra hacia abajo para abrir espacio, o hacia arriba para cerrarlo'); return; }
  if (k === 'lasso') { lasso = true; eraser = false; sel = new Set(); markSel(); syncTools(); flash('Rodea con el dedo o el lápiz lo que quieras seleccionar'); }
}

/* ---------- copiar: dentro de PABE y al portapapeles del sistema (texto, tabla e imagen) ---------- */
let clip = null;
const tbTSV = i => { const props = i.props || [], head = [i.prefs?.names?.title || 'Nombre', ...props.map(p => p.nombre)]; return [head, ...(i.rows || []).map(r => [r.title || '', ...props.map(p => { const v = r.valores?.[p.id]; return Array.isArray(v) ? v.map(id => tags.get(p.sistema, id)?.nombre || id).join(', ') : v ?? ''; })])].map(r => r.join('\t')).join('\n'); };
const itemTSV = i => i.t === 'tb' ? tbTSV(i) : i.t === 'xl' ? sheetTSV(i.sheets[i.s || 0]) : '';
const tsvHtml = t => '<table>' + t.split('\n').map(l => '<tr>' + l.split('\t').map(c => `<td>${esc(c)}</td>`).join('') + '</tr>').join('') + '</table>';
function clipText(list) {
  const ord = [...list].sort((a, b) => bboxOf(a).y1 - bboxOf(b).y1), txt = [], html = [];
  ord.forEach(i => { if (i.t === 'x') { txt.push(i.s); html.push('<p>' + esc(i.s).replace(/\n/g, '<br>') + '</p>'); } else if (i.t === 'tb' || i.t === 'xl') { const t = itemTSV(i); txt.push(t); html.push(tsvHtml(t)); } else if (i.f) txt.push(i.f.n); });
  return { txt: txt.join('\n\n'), html: html.join('') };
}
function copySel(cut) {
  const list = selItems(); if (!list.length) return;
  clip = { items: clone(list) };
  const { txt, html } = clipText(list); clip._txt = txt;
  const visual = list.some(i => i.t === 's' || i.t === 'i'), cb = navigator.clipboard;
  try {
    if (visual && window.ClipboardItem && cb?.write) {
      const png = renderPng(list); clip._dim = png.dim;
      const data = { 'image/png': png };
      if (txt) { data['text/plain'] = new Blob([txt], { type: 'text/plain' }); data['text/html'] = new Blob([html], { type: 'text/html' }); }
      cb.write([new ClipboardItem(data)]).catch(() => { if (txt) cb.writeText(txt).catch(() => {}); });
    } else if (txt && window.ClipboardItem && cb?.write) cb.write([new ClipboardItem({ 'text/plain': new Blob([txt], { type: 'text/plain' }), 'text/html': new Blob([html || esc(txt)], { type: 'text/html' }) })]).catch(() => cb.writeText(txt).catch(() => {}));
    else if (txt) cb?.writeText(txt).catch(() => {});
  } catch (_) {}
  if (cut) delSel();
  flash(cut ? 'Cortado' : visual ? 'Copiado (también como imagen, para pegarlo en otras apps)' : 'Copiado');
}
// Dibuja la selección en una imagen PNG (fondo blanco) para pegarla en WhatsApp, correo, Word, Notas…
function renderPng(list, maxPx = 4000) {
  const prep = [...list.filter(i => i.t !== 's'), ...list.filter(i => i.t === 's')].map(i => { const el = itemsEl.querySelector(`[data-id="${i.id}"]`); return { i, b: bboxOf(i), el, img: el?.querySelector('img'), tsv: (i.t === 'tb' || i.t === 'xl') ? itemTSV(i) : '' }; });
  const bb = unionBox(prep.map(p => p.b)), pad = 20, W = bb.x2 - bb.x1 + 2 * pad, H = bb.y2 - bb.y1 + 2 * pad, k = Math.min(2, maxPx / Math.max(W, H));
  const cw0 = Math.ceil(W * k), ch0 = Math.ceil(H * k);
  const pr = (async () => {
    const cv = document.createElement('canvas'); cv.width = cw0; cv.height = ch0;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.scale(k, k); g.translate(pad - bb.x1, pad - bb.y1);
    g.textBaseline = 'top'; const INK = '#17171a', FONT = 'Geist, ui-sans-serif, system-ui, sans-serif';
    const wrap = (text, x, y, maxW, lh) => { for (const para of String(text).split('\n')) { let line = ''; for (const word of para.split(/(\s+)/)) { if (line && g.measureText(line + word).width > maxW) { g.fillText(line, x, y); y += lh; line = word.trimStart(); } else line += word; } g.fillText(line, x, y); y += lh; } };
    for (const { i, b, img, tsv } of prep) {
      if (i.t === 's') {
        const c = i.c === 'ink' ? INK : i.c, path = new Path2D(strokeD(i));
        if (i.v === 2) { g.fillStyle = i.k === 'pencil' ? pencilColor(i) : c; g.fill(path); }
        else { g.globalAlpha = i.k === 'mark' ? .4 : 1; g.strokeStyle = i.k === 'mark' && i.c === 'ink' ? '#FFC53D' : c; g.lineWidth = i.w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(path); g.globalAlpha = 1; }
      } else if (i.t === 'i' && img) { try { g.drawImage(img, b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1); } catch (_) {} }
      else if (i.t === 'x') { g.fillStyle = INK; const fz = i.fs || TXT; g.font = `${fz}px ${FONT}`; wrap(i.s, b.x1 + 4, b.y1 + 2 + fz * .175, Math.max(40, b.x2 - b.x1 - 8), i.lh || fz * 1.35); }
      else {
        g.strokeStyle = '#d9d9de'; g.lineWidth = 1; g.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1); g.fillStyle = INK; g.font = `13px ${FONT}`;
        const rows = (tsv || i.f?.n || '').split('\n').slice(0, Math.floor((b.y2 - b.y1 - 16) / 22)), cols = Math.max(1, ...rows.map(r => r.split('\t').length)), cw = (b.x2 - b.x1 - 16) / cols;
        rows.forEach((r, ri) => r.split('\t').forEach((c, ci) => { g.save(); g.beginPath(); g.rect(b.x1 + 8 + ci * cw, b.y1 + 8 + ri * 22, cw - 6, 22); g.clip(); g.fillText(c, b.x1 + 8 + ci * cw, b.y1 + 12 + ri * 22); g.restore(); }));
      }
    }
    return await new Promise(res => cv.toBlob(res, 'image/png'));
  })();
  pr.dim = cw0 + 'x' + ch0; return pr;
}
function pasteClip(w, off) {
  if (!clip?.items?.length) return false; snap();
  const list = clone(clip.items), o = originOf(list), dx = w ? w.x - o.x : (off?.dx ?? 24 / cam.k), dy = w ? w.y - o.y : (off?.dy ?? 24 / cam.k), ids = [];
  list.forEach(n => { n.id = gid(); if (n.rows) n.rows = n.rows.map(r => ({ ...r, id: gid() })); if (n.t === 'xl') delete n.fx; shiftItem(n, dx, dy); items().push(n); ids.push(n.id); });
  sel = new Set(ids); renderItems(); dirty(); showMenu('sel'); return true;
}
function dupSel() { const keep = clip; clip = { items: clone(selItems()) }; pasteClip(null, { dx: 30 / cam.k, dy: 30 / cam.k }); clip = keep; }
// ¿Lo que hay en el portapapeles es lo último que se copió en PABE? Entonces se pega tal cual (trazos, tablas, hojas…)
// (las imágenes las vuelve a codificar el sistema: se comparan por tamaño en píxeles)
async function isOwnClip(fs, text) {
  if (!clip?.items?.length) return false;
  if (!fs.length) return !text || text === clip._txt;
  if (fs.length === 1 && clip._dim && /^image\//.test(fs[0].type) && (!text || text === clip._txt)) { try { const b = await createImageBitmap(fs[0]); return b.width + 'x' + b.height === clip._dim; } catch (_) {} }
  return false;
}
function delSel() { if (!sel.size) return; snap(); cur.doc.tabs[cur.tab] = items().filter(i => !sel.has(i.id)); sel = new Set(); renderItems(); dirty(); }

/* =================== hojas de cálculo (Excel) dentro de la nota =================== */
const SHEET_RE = /\.(xlsx|xlsm|xlsb|xls|ods|numbers|csv|tsv)$/i;
const sheetApis = new Map(), xlT = new Map();
function xlPreview(i) {
  const s = i.sheets?.[0]; if (!s) return i.n || 'Hoja de cálculo';
  const cells = Object.entries(s.cells).filter(([a]) => /^[A-Z]{1,2}[1-3]$/.test(a)).slice(0, 12).map(([, c]) => fmtVal(c.f != null ? c.cv : c.v, c.z)).filter(Boolean);
  return [i.n || 'Hoja de cálculo', ...cells].join(', ');
}
function mountSheet(el, it) {
  if (!it) return;
  const api = createSheet(el.querySelector('.xl-body'), it, { onChange: what => { dirty(); if (what !== 'view') queueXlsx(it.id); }, flash });
  sheetApis.set(it.id, api);
  const nm = el.querySelector('.xl-name'); nm.oninput = () => { it.n = nm.value; dirty(); };
  const fb = el.querySelector('[data-xa="filter"]'); fb.classList.toggle('on', api.filtering);
  el.querySelector('.xl-h').addEventListener('click', e => { const b = e.target.closest('[data-xa]'); if (!b) return; if (b.dataset.xa === 'filter') { fb.classList.toggle('on', api.toggleFilter()); flash(api.filtering ? 'Filtro activado: toca ▾ en la cabecera' : 'Filtro quitado'); } else sheetMenu(it, api, b); });
  setXlStatus(it.id, it.fx ? 'En Drive' : '');
}
function setXlStatus(id, t) { const s = itemsEl?.querySelector(`[data-id="${id}"] .xl-st`); if (s) s.textContent = t || ''; }
function addSheetItem(w, data) {
  hideCaret(); snap();
  // que quepa en la pantalla (iPad en vertical, móvil)
  const vw = stage.clientWidth / cam.k, left = -cam.x / cam.k, W = Math.round(Math.min(760, vw - 40 / cam.k));
  const x = Math.max(left + 20 / cam.k, Math.min(w.x, left + vw - W - 20 / cam.k));
  const t = { id: gid(), t: 'xl', x: rd(x), y: rd(w.y), w: W, h: 400, s: 0, n: '', ...data };
  items().push(t); renderItems(); dirty(); sel = new Set([t.id]); markSel();
  setTimeout(() => sheetApis.get(t.id)?.focus(), 30); return t;
}
const findItem = id => cur && cur.meta.tabs.flatMap(t => cur.doc.tabs[t.id] || []).find(i => i.id === id);
// Copia actualizada en Drive: «<nombre> · PABE.xlsx» en 06 PABE OS / Notas (el Excel original no se toca)
function queueXlsx(id) { clearTimeout(xlT.get(id)); setXlStatus(id, 'Cambios sin subir…'); xlT.set(id, setTimeout(() => saveXlsx(id), 4000)); }
function flushXlsx() { for (const [id, t] of xlT) { clearTimeout(t); saveXlsx(id); } }
async function saveXlsx(id) {
  xlT.delete(id); const it = findItem(id); if (!it) return;
  try {
    const blob = await exportWorkbook(it.sheets);
    if (it.fx) await files.replace(it.fx, blob);
    else { const base = (it.n || it.f?.n?.replace(/\.[^.]+$/, '') || 'Hoja de cálculo').replace(/[\\/:*?"<>|]/g, ' ').trim(); it.fx = await files.add('notas', new File([blob], base + ' · PABE.xlsx', { type: blob.type })); saveNow(); }
    setXlStatus(id, 'Guardado en Drive');
  } catch (e) { console.warn(e); setXlStatus(id, 'Sin conexión: se subirá luego'); }
}
async function downloadXlsx(it) {
  if (!it || it.t !== 'xl') return;
  try { const blob = await exportWorkbook(it.sheets), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (it.n || it.f?.n?.replace(/\.[^.]+$/, '') || 'Hoja de cálculo') + '.xlsx'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
  catch (e) { flash(e.message || 'No se pudo crear el Excel'); }
}
function listPop(btn, entries) {
  document.querySelector('.nt-list')?.remove();
  const p = document.createElement('div'); p.className = 'nt-list';
  p.innerHTML = entries.map(e => e === '-' ? '<hr>' : `<button data-li="${e[0]}"${e[2] ? ' class="dng"' : ''}>${e[1]}</button>`).join('');
  document.body.appendChild(p); const r = btn.getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.right - p.offsetWidth)) + 'px'; p.style.top = Math.max(8, Math.min(innerHeight - p.offsetHeight - 8, r.bottom + 4)) + 'px';
  return new Promise(res => { const close = v => { p.remove(); document.removeEventListener('pointerdown', out, true); res(v); }; const out = e => { if (!p.contains(e.target)) close(null); }; document.addEventListener('pointerdown', out, true); p.onclick = e => { const b = e.target.closest('[data-li]'); if (b) close(b.dataset.li); }; });
}
async function sheetMenu(it, api, btn) {
  const k = await listPop(btn, [['row', 'Insertar fila debajo'], ['col', 'Insertar columna a la derecha'], ['delrow', 'Eliminar fila(s) seleccionada(s)'], ['delcol', 'Eliminar columna(s) seleccionada(s)'], '-',
    ['ren', 'Renombrar hoja'], ['delsh', 'Eliminar esta hoja', true], '-', ['xlsx', 'Descargar Excel (.xlsx)'], ...(it.fx ? [['drive', 'Abrir la copia en Drive']] : []), ...(it.f ? [['orig', 'Abrir el Excel original'], ['reload', 'Volver a cargar el original']] : []), ['tabla', 'Crear Tabla PABE con esta hoja']]);
  if (!k) return;
  if (k === 'row') api.insertRow(); if (k === 'col') api.insertCol(); if (k === 'delrow') api.deleteRows(); if (k === 'delcol') api.deleteCols();
  if (k === 'ren') api.rename(); if (k === 'delsh') api.removeSheet();
  if (k === 'xlsx') downloadXlsx(it);
  if (k === 'drive') openFile(it.fx, true); if (k === 'orig') openFile(it.f, false);
  if (k === 'reload') { if (!confirm('¿Volver a cargar el Excel original? Se perderán los cambios hechos aquí.')) return; try { const u = await files.url(it.f.id); const b = await (await fetch(u)).blob(); const r = await importWorkbook(new File([b], it.f.n)); api.replace(r.sheets); flash('Original cargado'); } catch (e) { flash(e.message || 'No se pudo cargar'); } }
  if (k === 'tabla') { const rows = sheetTSV(api.sheet).split('\n').map(l => l.split('\t')).filter(r => r.some(Boolean)); if (rows.length < 1) return flash('La hoja está vacía'); const b = bboxOf(it); tableFromRows(rows.slice(0, 3000), { x: b.x1, y: b.y2 + 40 }); }
}
// Elegir qué hacer con un Excel que llega a la nota
function choose(title, opts) {
  return new Promise(res => {
    const d = $('#ntChoose');
    d.innerHTML = `<div class="scrim"></div><div class="nt-ch" role="dialog"><h3>${esc(title)}</h3>${opts.map(([k, t, sub]) => `<button data-ch="${k}"><b>${t}</b><small>${sub}</small></button>`).join('')}<button data-ch="" class="cancel">Cancelar</button></div>`;
    d.hidden = false;
    d.onclick = e => { const b = e.target.closest('[data-ch]'); if (!b && !e.target.classList.contains('scrim')) return; d.hidden = true; res(b ? b.dataset.ch : ''); };
  });
}
async function importSheetFile(f, w) {
  const how = await choose(`«${f.name}»`, [
    ['sheet', 'Hoja de cálculo incrustada', 'Como en Excel: celdas, fórmulas, varias hojas, filtros y orden. Se guarda una copia actualizada en Drive.'],
    ['table', 'Tabla PABE', 'Tabla tipo Notion con filtros, orden y propiedades (primera hoja, valores sin fórmulas).'],
    ['file', 'Solo adjuntar el archivo', 'Se guarda en la nota y en Drive sin abrirlo.']]);
  if (!how) return;
  if (how === 'file') return attach([f], w, true);
  flash('Leyendo «' + f.name + '»…');
  try {
    const csv = /\.(csv|tsv)$/i.test(f.name), name = f.name.replace(/\.[^.]+$/, '');
    let sheets, truncated = false;
    if (csv) { const rows = parseTable('', await f.text()); if (!rows) throw new Error('No se reconoce la tabla del archivo'); sheets = [sheetFromRows(rows, name)]; }
    else ({ sheets, truncated } = await importWorkbook(f));
    if (how === 'table') { const rows = sheetTSV(sheets[0]).split('\n').map(l => l.split('\t')).filter(r => r.some(Boolean)); if (!rows.length) throw new Error('La primera hoja está vacía'); tableFromRows(rows.slice(0, 3000), w); if (rows.length > 3000) flash('Tabla creada con las primeras 3.000 filas'); return; }
    const ref = csv ? null : await files.add('notas', f);
    addSheetItem(w, { n: name, sheets, f: ref || undefined });
    flash(truncated ? 'Excel muy grande: se han cargado las primeras 20.000 filas' : `Excel incrustado: ${sheets.length} hoja${sheets.length > 1 ? 's' : ''}`);
  } catch (e) { console.warn(e); flash(e.message || 'No se pudo leer el archivo'); }
}
async function embedFileItem(it) {
  if (!it?.f) return;
  if (/\.pdf$/i.test(it.f.n)) { snap(); const n = { id: it.id, t: 'pdf', x: it.x, y: it.y, w: 600, f: it.f }; cur.doc.tabs[cur.tab] = items().map(i => i.id === it.id ? n : i); renderItems(); dirty(); return; }
  try {
    flash('Abriendo «' + it.f.n + '»…');
    const u = await files.url(it.f.id); if (!u) throw new Error('El archivo aún no está en este dispositivo');
    const b = await (await fetch(u)).blob(), r = await importWorkbook(new File([b], it.f.n));
    snap(); const n = { id: it.id, t: 'xl', x: it.x, y: it.y, w: 760, h: 400, s: 0, n: it.f.n.replace(/\.[^.]+$/, ''), sheets: r.sheets, f: it.f };
    cur.doc.tabs[cur.tab] = items().map(i => i.id === it.id ? n : i); sel = new Set([n.id]); renderItems(); dirty();
  } catch (e) { flash(e.message || 'No se pudo abrir'); }
}

/* =================== herramientas =================== */
// Círculo de color: al tocarlo se abre la paleta (colores + grosor). Así la barra ocupa poco, también en el móvil.
function togglePenPop() {
  const pop = $('#ntPenPop');
  if (!pop.hidden) { pop.hidden = true; return; }
  pop.innerHTML = `<div class="pp-cols">${PENS.map(c => `<button data-pc="${c}" class="${c === pen ? 'on' : ''}" style="--c:${penCss(c)}" aria-label="Color"></button>`).join('')}</div>
  ${sizeRow()}`;
  pop.hidden = false; pop.dataset.for = 'color';
  const r = $('#ntColor').getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  pop.style.top = Math.max(8, r.top - h - 10) + 'px';
}
const sizeRow = () => `<div class="pp-sz">${SIZES.map(([n], i) => `<button data-ps="${i}" class="${i === curSize() ? 'on' : ''}" title="${n}" aria-label="Grosor ${n}"><i style="height:${[2, 4.5, 8][i]}px;--pc:${penCss(pen)}"></i><span>${n}</span></button>`).join('')}</div>`;
// Tocar el pincel (o el rotulador) abre sus grosores: fino, medio, grueso
function toggleSizePop(btn) {
  const pop = $('#ntPenPop');
  if (!pop.hidden && pop.dataset.for === btn.dataset.k) { pop.hidden = true; return; }
  pop.innerHTML = `<div class="pp-t">${{ mark: 'Rotulador', pencil: 'Lápiz' }[btn.dataset.k] || 'Pincel'} · grosor</div>${sizeRow()}`;
  pop.hidden = false; pop.dataset.for = btn.dataset.k;
  const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  pop.style.top = Math.max(8, r.top - h - 10) + 'px';
}
function syncTools() {
  root.querySelectorAll('[data-k]').forEach(b => b.classList.toggle('on', !eraser && !lasso && b.dataset.k === kind));
  const sw = $('#ntColor'); sw.style.setProperty('--c', penCss(pen)); sw.style.setProperty('--d', (8 + curSize() * 6) + 'px'); sw.classList.toggle('on', !eraser);
  $('#ntEraser').classList.toggle('on', eraser); $('#ntShapes').classList.toggle('on', shapes); $('#ntLasso').classList.toggle('on', lasso); stage.classList.toggle('lassoing', lasso);
  $('#ntShapes').title = shapes ? 'Reconocer formas: activado' : 'Reconocer formas: desactivado';
  stage.classList.toggle('erasing', eraser);
}

/* =================== texto =================== */
// Ancho que cabe en pantalla desde x hasta el borde derecho (en el móvil el texto salta de línea en vez de salirse)
const roomRight = x => (stage.clientWidth - cam.x) / cam.k - x - 16 / cam.k;
// tamaño de letra propio de un cuadro (i.fs); el ancho máximo crece en la misma proporción
const txMw = i => i.mw || (i.fs ? Math.round(560 * i.fs / TXT) : 0); // sin ancho propio: 560 px a tamaño normal
// Hueco de la plantilla (One Thing) donde se ha tocado, si está libre: el texto nuevo se pone justo en su renglón
function tplSlot(w) {
  const tp = tplOf(); if (!tp) return null; const a = items();
  for (const c of Object.values(tp.campos)) {
    if (!c.n || w.x < c.x - 30 || w.x > c.x + c.w || w.y < c.y - 6 || w.y > c.y + c.n * c.lh + 10) continue;
    if (a.some(i => i.t === 'x' && Math.abs(i.x - c.x) < 3 && Math.abs(i.y - c.y) < 3)) return null;
    return c;
  }
  return null;
}
function setFs(i, fs, fs0, mw0) { delete i.n; if (fs === TXT) delete i.fs; else i.fs = fs; if (mw0) i.mw = Math.round(mw0 * fs / fs0); }
function addText(w, initial) {
  hideCaret(); snap();
  const t = { id: gid(), t: 'x', x: rd(w.x), y: rd(w.y - 14), s: '', z: TXT }; if (pen !== 'ink') t.c = pen; // se escribe con el color del lápiz
  const slot = tplSlot(w); if (slot) { Object.assign(t, { x: slot.x, y: slot.y, mw: Math.round(slot.w), n: slot.n, lh: slot.lh }); if (slot.fx) t.fx = slot.fx; if ((slot.fx || TXT) !== TXT) t.fs = slot.fx; }
  const minW = 150 / cam.k; if (!slot && roomRight(t.x) < minW) t.x = rd(Math.max(-cam.x / cam.k + 12 / cam.k, (stage.clientWidth - cam.x) / cam.k - minW - 16 / cam.k));
  const room = roomRight(t.x); if (!slot && room < 560) t.mw = Math.round(Math.max(minW, room));
  items().push(t); renderItems();
  const el = itemsEl.querySelector(`[data-id="${t.id}"]`); edit(el); if (initial) document.execCommand('insertText', false, initial);
}
/* ---------- colores dentro de un cuadro de texto ----------
   i.s = el texto plano (como siempre); i.r = tramos de otro color [[desde, hasta, color], …] con los colores del lápiz.
   Lo que no está en un tramo lleva el color del cuadro (i.c, o negro). Seleccionar texto + elegir color = ese trozo cambia;
   sin seleccionar, lo que escribas a partir de ahí sale en el color elegido. */
let txSnap = null, txPen = null; // última selección dentro del cuadro que se escribe · color pendiente para lo próximo que se teclee
// Enlaces: las direcciones escritas (https://…) se abren al tocarlas; i.lk = [[desde, hasta, url], …] son palabras que llevan a un enlace
const URL_RE = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]»]/g;
function autoUrls(s, lk = []) { const out = []; for (const m of String(s || '').matchAll(URL_RE)) { const a = m.index, b = a + m[0].length; if (!lk.some(([x, y]) => x < b && y > a)) out.push([a, b, m[0]]); } return out; }
function txHtml(i) {
  const s = String(i.s ?? '') + (String(i.s ?? '').endsWith('\n') ? '\n' : ''), r = i.r || [], st = i.st || [], lk = (i.lk || []).filter(x => x[1] <= s.length), au = autoUrls(s, lk);
  if (!r.length && !st.length && !lk.length && !au.length) return esc(s);
  const cuts = new Set([0, s.length]); for (const [x, y] of [...r, ...st, ...lk, ...au]) { cuts.add(Math.max(0, Math.min(s.length, x))); cuts.add(Math.max(0, Math.min(s.length, y))); }
  const pts = [...cuts].sort((x, y) => x - y); let out = '';
  for (let k = 0; k < pts.length - 1; k++) {
    const x = pts[k], y = pts[k + 1]; if (y <= x) continue;
    let h = esc(s.slice(x, y)); const c = r.find(q => q[0] <= x && q[1] >= y)?.[2];
    if (c) h = `<span data-c="${esc(c)}" style="color:${penCss(c)}">${h}</span>`;
    if (st.some(q => q[0] <= x && q[1] >= y)) h = `<s>${h}</s>`; /* tachado */
    const l = lk.find(q => q[0] <= x && q[1] >= y), u = !l && au.find(q => q[0] <= x && q[1] >= y);
    if (l || u) h = `<a class="lnk" data-href="${esc((l || u)[2])}"${u ? ' data-auto="1"' : ''} title="${esc((l || u)[2])}">${h}</a>`;
    out += h;
  }
  return out;
}
const rgbHex = v => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v || ''); return m ? '#' + [m[1], m[2], m[3]].map(n => (+n).toString(16).padStart(2, '0')).join('').toUpperCase() : String(v || '').toUpperCase(); };
function nodeColor(n, el) {
  for (let e = n.parentElement; e && e !== el; e = e.parentElement) {
    if (e.dataset?.c) return e.dataset.c;
    if (e.style?.color) { if (e.style.color.includes('--ink')) return 'ink'; const h = rgbHex(e.style.color); if (PENS.includes(h)) return h; }
  }
  return null;
}
function txWalk(el) {
  const segs = []; let s = '';
  const walk = p => { for (const n of p.childNodes) {
    if (n.nodeType === 3) { segs.push({ n, a: s.length, c: nodeColor(n, el) }); s += n.data; }
    else if (n.nodeName === 'BR') s += '\n';
    else if (n.nodeType === 1) { if (/^(DIV|P)$/.test(n.nodeName) && s && !s.endsWith('\n')) s += '\n'; walk(n); }
  } };
  walk(el); return { s, segs };
}
function txRead(el) {
  const { s: raw, segs } = txWalk(el), s = raw.replace(/\n$/, ''), r = [], lk = [], st = [];
  for (const g of segs) {
    const b = Math.min(g.a + g.n.data.length, s.length); if (b <= g.a) continue;
    if (g.c) { const l = r[r.length - 1]; if (l && l[2] === g.c && l[1] === g.a) l[1] = b; else r.push([g.a, b, g.c]); }
    const sk = g.n.parentElement?.closest('s'); if (sk && el.contains(sk)) { const l = st[st.length - 1]; if (l && l[1] === g.a) l[1] = b; else st.push([g.a, b, 1]); }
    const an = g.n.parentElement?.closest('a.lnk'); if (an && el.contains(an) && !an.dataset.auto) { const u = an.dataset.href, l = lk[lk.length - 1]; if (l && l[2] === u && l[1] === g.a) l[1] = b; else lk.push([g.a, b, u]); }
  }
  return { s, r, lk, st };
}
const setLk = (it, lk) => { if (lk?.length) it.lk = lk; else delete it.lk; };
const setSt = (it, st) => { if (st?.length) it.st = st; else delete it.st; };
function txOffset(el, node, off) {
  if (node.nodeType === 3) { const g = txWalk(el).segs.find(g => g.n === node); return g ? g.a + Math.min(off, node.data.length) : 0; }
  const r = document.createRange(); r.setStart(el, 0); r.setEnd(node, off); const d = document.createElement('div'); d.appendChild(r.cloneContents()); return txWalk(d).s.length;
}
function txSelOffsets(el) {
  const sel = getSelection(); if (!sel.rangeCount) return null; const r = sel.getRangeAt(0); if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
  const n = txRead(el).s.length, a = Math.min(n, txOffset(el, r.startContainer, r.startOffset)), b = Math.min(n, txOffset(el, r.endContainer, r.endOffset));
  return { a: Math.min(a, b), b: Math.max(a, b) };
}
function txPoint(el, o) { for (const g of txWalk(el).segs) if (o >= g.a && o <= g.a + g.n.data.length) return [g.n, o - g.a]; return [el, el.childNodes.length]; }
function txSelect(el, a, b = a) { const r = document.createRange(); r.setStart(...txPoint(el, a)); r.setEnd(...txPoint(el, b)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
function runsNorm(r) { const out = []; for (const x of r.filter(x => x[1] > x[0] && x[2]).sort((x, y) => x[0] - y[0])) { const l = out[out.length - 1]; if (l && l[2] === x[2] && l[1] >= x[0]) l[1] = Math.max(l[1], x[1]); else out.push([...x]); } return out; }
// pone el color c (null = el del cuadro) en [a, b)
function runsSet(r, a, b, c) { const out = []; for (const [x, y, k] of r || []) { if (x < a) out.push([x, Math.min(y, a), k]); if (y > b) out.push([Math.max(x, b), y, k]); } if (c && b > a) out.push([a, b, c]); return runsNorm(out); }
// quita del caracteres en at e inserta ins; lo insertado lleva el color c (undefined = el de la letra de la izquierda, null = el del cuadro)
function runsEdit(r, at, del, ins, c) {
  const e = at + del, d = ins - del, out = []; let left = null;
  for (const [x, y, k] of r || []) { if (x < at) { out.push([x, Math.min(y, at), k]); if (y >= at) left = k; } if (y > e) out.push([Math.max(x, e) + d, y + d, k]); }
  const col = c === undefined ? left : c; if (col && ins) out.push([at, at + ins, col]);
  return runsNorm(out);
}
function txWrite(el, it, a, b = a) { el.innerHTML = txHtml(it); txSelect(el, a, b); el.dispatchEvent(new Event('input', { bubbles: true })); }
// Elegir un color mientras se escribe en un cuadro: lo seleccionado cambia de color; sin selección, lo siguiente que escribas
function txColor(c) {
  const el = document.activeElement; if (!el?.classList?.contains('tx') || !el.classList.contains('editing') || !txSnap || txSnap.id !== el.dataset.id) return false;
  const it = items().find(i => i.id === el.dataset.id); if (!it) return false;
  const k = c === (it.c || 'ink') ? null : c, { a, b } = txSnap;
  if (a === b) { txPen = { id: it.id, c: k }; txSelect(el, a); return true; }
  snap(); const v = txRead(el); it.s = v.s; setLk(it, v.lk); setSt(it, v.st); it.r = runsSet(v.r, a, b, k); if (!it.r.length) delete it.r; txWrite(el, it, a, b); return true;
}
// Texto dentro de un cuadro: saltos de línea reales; los colores de cada trozo se mantienen
function splitAtCaret(el) { const v = txRead(el), o = txSelOffsets(el), a = o ? o.a : v.s.length, b = o ? o.b : a; return { before: v.s.slice(0, a), after: v.s.slice(b) }; }
function setPlain(el, text, caret, c) {
  const it = items().find(i => i.id === el.dataset.id); if (!it) return;
  const v = txRead(el), n = Math.min(v.s.length, text.length); let p = 0, q = 0;
  while (p < n && v.s[p] === text[p]) p++;
  while (q < n - p && v.s[v.s.length - 1 - q] === text[text.length - 1 - q]) q++;
  const r = runsEdit(v.r, p, v.s.length - p - q, text.length - p - q, c);
  it.s = text; if (r.length) it.r = r; else delete it.r; setLk(it, runsEdit(v.lk, p, v.s.length - p - q, text.length - p - q, null)); setSt(it, runsEdit(v.st, p, v.s.length - p - q, text.length - p - q, null));
  txWrite(el, it, caret);
}
function editAt(el, e) {
  edit(el);
  try {
    const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : (() => { const p = document.caretPositionFromPoint?.(e.clientX, e.clientY); if (!p) return null; const x = document.createRange(); x.setStart(p.offsetNode, p.offset); return x; })();
    if (r && el.contains(r.startContainer)) { r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  } catch (_) {}
}
function edit(el) {
  // si el cuadro se sale por la derecha (p. ej. una nota hecha en el ordenador abierta en el móvil), mientras se escribe salta de línea dentro de la pantalla
  const it = items().find(i => i.id === el.dataset.id), room = it ? roomRight(it.x) : 560;
  if (it && room < (txMw(it) || 560) && room > 120 / cam.k) el.style.maxWidth = Math.round(room) + 'px';
  el.querySelector(':scope > .rz')?.remove();
  el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'; el.classList.add('editing'); el.focus({ preventScroll: true }); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  keepCaret();
}
// Que lo que se escribe se vea siempre: si el cursor queda debajo del teclado o fuera por un lado, el lienzo se mueve
function keepCaret() {
  requestAnimationFrame(() => {
    const el = document.activeElement; if (!el || !el.classList?.contains('tx')) return;
    const s = getSelection(); let r = s.rangeCount ? s.getRangeAt(0).getClientRects()[0] : null;
    if (!r || (!r.width && !r.height && !r.top)) r = el.getBoundingClientRect();
    const st = stage.getBoundingClientRect(), vv = window.visualViewport, vTop = vv ? vv.offsetTop : 0, vBot = vv ? vv.offsetTop + vv.height : innerHeight;
    const top = Math.max(st.top + 64, vTop + 8), bot = Math.min(st.bottom - 70, vBot - 24), right = st.right - 12, left = st.left + 8;
    let dx = 0, dy = 0;
    if (r.bottom > bot) dy = bot - r.bottom - 20; else if (r.top < top) dy = top - r.top + 10;
    if (r.right > right) dx = right - r.right - 30; else if (r.left < left) dx = left - r.left + 10;
    if (dx || dy) { cam.x += dx; cam.y += dy; applyCam(); }
  });
}
const editing = () => document.activeElement && document.activeElement.classList.contains('tx');

/* =================== puntero: escribir y dibujar sin modos =================== */
const ptrs = new Map(); let act = null, sawPen = L.get('sawPen') === true, penDown = false, penUpAt = 0, space = false, lastW = null, lastTap = null, caretW = null;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
function showCaret(w) { caretW = w; lastW = w; caret.hidden = false; caret.style.left = w.x + 'px'; caret.style.top = (w.y - 12 / cam.k) + 'px'; caret.style.height = (22 / cam.k) + 'px'; caret.style.width = Math.max(1, 1.6 / cam.k) + 'px'; }
function hideCaret() { if (caret) caret.hidden = true; caretW = null; }
function isDouble(e, id) { const now = performance.now(), t = lastTap; lastTap = { t: now, x: e.clientX, y: e.clientY, id }; if (t && now - t.t < 380 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 28 && t.id === id) { lastTap = null; return true; } return false; }
// Grosor fijo en la hoja, como en papel: con zoom o sin zoom, el mismo trazo mide lo mismo
const baseW = () => KINDS[kind].w * (SIZES[curSize()]?.[1] || 1);
// Ancho del pincel-rotulador: trazo lleno y parejo (como un rotulador) con un toque de pincel:
// con el Pencil la presión lo engorda un poco; con dedo o ratón casi no cambia. Nunca se adelgaza tanto como para «cortarse».
function bw(e, v) { const W = baseW(); if (e.pointerType === 'pen' && e.pressure > 0) return W * (.68 + .42 * Math.pow(Math.min(1, e.pressure), .7)) * Math.max(.9, 1 - v * .03); return W * Math.max(.88, Math.min(1.02, 1.04 - v * .08)); }
function fw(e, v) { const pr = e.pointerType === 'pen' && e.pressure > 0 ? Math.min(1.3, Math.pow(e.pressure, .75) * 1.3) : Math.max(.3, Math.min(1.1, 1.15 - v * .45)); return baseW() * (.28 + 1.05 * pr); }
// Lápiz: fino y parejo; si inclinas el Pencil, la mina se apoya de lado y el trazo engorda (para sombrear)
// presión media del trazo → oscuridad del grafito (apretar = más oscuro)
const pressDark = a => { const m = a.reduce((x, y) => x + y, 0) / (a.length || 1); return rd2(Math.max(.4, Math.min(1, (m - .1) / .6))); };
function tiltOf(e) {
  if (e.pointerType !== 'pen') return 0;
  let alt = e.altitudeAngle; if (alt == null) { const tx = Math.tan((e.tiltX || 0) * Math.PI / 180), ty = Math.tan((e.tiltY || 0) * Math.PI / 180); alt = Math.atan(1 / (Math.hypot(tx, ty) || 1e-6)); }
  return Math.max(0, Math.min(1, 1 - alt / (Math.PI / 2)));
}
function pw(e) { const W = baseW(), pr = e.pointerType === 'pen' && e.pressure > 0 ? Math.min(1, e.pressure) : .5, t = tiltOf(e); return W * (.85 + .3 * pr) * (1 + 5 * Math.pow(Math.max(0, t - .38) / .62, 1.3)); }
function newStroke(w, e) { const s = { id: gid(), t: 's', k: kind, c: pen, w: rd2(baseW()) }; if (kind === 'brush') { s.v = 2; s.p = [rd(w.x), rd(w.y), rd2(bw(e, 0) * .95)]; }
  else if (kind === 'pencil') { s.v = 2; s.p = [rd(w.x), rd(w.y), rd2(pw(e))]; s.prs = [e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : .6]; s.o = .7; ensureGraphite(); } else s.p = [rd(w.x), rd(w.y)]; return s; }
function cancelAct() { if (act?.k === 'erase') { txFlush(act.pend); if (act.hit) dirty(); } if (act && act.k === 'draw') { cur.doc.tabs[cur.tab] = items().filter(i => i !== act.s); act.el.remove(); hist.pop(); } act = null; }

/* ---------- tocar un renglón escrito a mano lo selecciona entero ---------- */
// trazo bajo el dedo o el lápiz (con un margen cómodo)
function strokeAt(w, pad = 8) {
  const r = pad / cam.k; let best = null, bd = Infinity;
  for (const i of items()) {
    if (i.t !== 's') continue; const st = i.v === 2 ? 3 : 2, p = i.p, closed = i.sh === 'rect' || i.sh === 'ell', n = p.length / st;
    for (let j = 0; j < n; j++) {
      const x1 = p[j * st], y1 = p[j * st + 1], k2 = j + 1 < n ? j + 1 : (closed ? 0 : j), x2 = p[k2 * st], y2 = p[k2 * st + 1], dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, ((w.x - x1) * dx + (w.y - y1) * dy) / l)) : 0, hw = (st === 3 ? p[j * st + 2] : i.w) / 2;
      const d = Math.hypot(w.x - (x1 + t * dx), w.y - (y1 + t * dy)) - hw; if (d < r && d < bd) { bd = d; best = i; }
    }
  }
  return best;
}
// el renglón al que pertenece un trazo: los trazos a su misma altura y seguidos (sin huecos grandes) a izquierda y derecha
function lineOf(s0) {
  const ink = items().filter(i => i.t === 's' && !i.sh), info = ink.map(i => { const b = bboxOf(i); return { i, b, cy: (b.y1 + b.y2) / 2, h: b.y2 - b.y1 }; });
  const o0 = info.find(o => o.i === s0); if (!o0) return [s0];
  const hs = info.map(o => o.h).filter(h => h > 4).sort((a, b) => a - b), H = Math.max(o0.h, hs[hs.length >> 1] || 20);
  const band = info.filter(o => Math.abs(o.cy - o0.cy) < H * .62 || (o.h < H * .45 && o.cy > o0.b.y1 - H * .5 && o.cy < o0.b.y2 + H * .3));
  band.sort((a, b) => a.b.x1 - b.b.x1);
  let k = band.indexOf(o0), x1 = o0.b.x1, x2 = o0.b.x2; const out = [o0];
  for (let j = k + 1; j < band.length; j++) { if (band[j].b.x1 - x2 > H * 2.6) break; out.push(band[j]); x2 = Math.max(x2, band[j].b.x2); }
  for (let j = k - 1; j >= 0; j--) { if (x1 - band[j].b.x2 > H * 2.6) break; out.push(band[j]); x1 = Math.min(x1, band[j].b.x1); }
  return out.map(o => o.i);
}
function selectLineAt(e) {
  const s0 = strokeAt(toW(e)); if (!s0) return false;
  sel = new Set((s0.sh ? [s0] : lineOf(s0)).map(i => i.id)); /* una raya o figura se elige sola, no con el renglón */ hideCaret(); markSel(); showMenu('sel'); return true;
}
// cambiar el color de lo seleccionado (trazos y cuadros de texto) al elegir otro color de lápiz
function recolorSel(c) {
  const list = selItems().filter(i => i.t === 's' || i.t === 'x'); if (!list.length) return;
  snap(); list.forEach(i => { i.c = c; delete i.r; }); renderItems(); markSel(); dirty();
}

function tapAt(e) { const w = toW(e); if (e.pointerType === 'touch') { addText(w); return; } if (isDouble(e, 'bg')) addText(w); else showCaret(w); }

let lpT = null, lpAt = 0;
// Pulsación larga (dedo): abre el menú (Copiar, Pegar, Seleccionar…) en vez de dibujar
function armLongPress(e) {
  clearTimeout(lpT); if (e.pointerType !== 'touch') return;
  const x = e.clientX, y = e.clientY, a0 = act;
  lpT = setTimeout(() => {
    if (act !== a0 || !a0) return;
    if (a0.k === 'draw') cancelAct(); else if (a0.k === 'pan' && a0.cam) { cam = { ...a0.cam }; applyCam(); }
    act = null; lpAt = performance.now(); navigator.vibrate?.(10);
    if (a0.k === 'move') { sel = new Set([a0.it.id]); markSel(); showMenu('sel'); }
    else if (sel.size && inSelBox(toW({ clientX: x, clientY: y }))) showMenu('sel');
    else { sel = new Set(); markSel(); showMenu('bg', { x, y }); }
  }, 520);
}
function onDown(e) {
  // Hojas de cálculo: el toque lo atiende la propia hoja (celdas, desplazamiento, filtros); se mueven por ⋮⋮
  const xl = e.target.closest('.xl');
  if (xl && !e.target.closest('.xl-grip') && !e.target.classList.contains('rz')) { if (!(sel.size === 1 && sel.has(xl.dataset.id))) { sel = new Set([xl.dataset.id]); markSel(); } hideMenu(); return; }
  // Tablas dentro de la nota: el ratón y el lápiz trabajan en la tabla; con el dedo, arrastrar mueve el lienzo y dos dedos hacen zoom
  if (e.target.closest('.tbl') && !e.target.closest('.tbl-h span') && !e.target.classList.contains('rz')) {
    if (e.pointerType !== 'touch' || e.target.closest('input,textarea,select,[contenteditable="true"],[contenteditable="plaintext-only"]')) return;
    if (penDown || performance.now() - penUpAt < 500) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: 'touch' });
    if (ptrs.size === 2) { cancelAct(); hideCaret(); const [a, b] = [...ptrs.values()]; act = { k: 'pinch', d: dist(a, b) || 1, m: mid(a, b), cam: { ...cam }, touch: true }; return; }
    if (ptrs.size === 1) act = { k: 'pan', sx: e.clientX, sy: e.clientY, cam: { ...cam }, tap: true, tbl: true, touch: true };
    return;
  }
  if (e.target.closest('button,a') || e.target.closest('.tx.editing')) return;
  if (editing()) document.activeElement.blur();
  if (e.button !== 2) hideMenu();
  const isPen = e.pointerType === 'pen', isTouch = e.pointerType === 'touch';
  if (isPen) {
    if (!sawPen) { sawPen = true; L.set('sawPen', true); }
    penDown = true;
    for (const [id, q] of ptrs) if (q.t === 'touch') ptrs.delete(id);
    if (act?.k === 'gap') endGap(false);
    if (act && act.touch) { clearTimeout(lpT); if (act.k === 'draw') cancelAct(); else { if (act.k === 'lasso') act.el.remove(); if (act.k === 'movesel') renderItems(); if (act.cam) { cam = { ...act.cam }; applyCam(); } act = null; } }
  }
  if (isTouch && (penDown || performance.now() - penUpAt < 500 || (sawPen && ((e.width || 0) > 50 || (e.height || 0) > 50)))) return;
  if (e.target.closest('.pdf-b')) return; // botones de la cabecera del PDF
  try { stage.setPointerCapture(e.pointerId); } catch (_) {}
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.pointerType });
  if (ptrs.size === 2) { clearTimeout(lpT); if (act?.k === 'lasso') act.el.remove(); if (act?.k === 'movesel') { renderItems(); } cancelAct(); hideCaret(); const [a, b] = [...ptrs.values()]; act = { k: 'pinch', d: dist(a, b) || 1, m: mid(a, b), cam: { ...cam }, touch: true }; armGap(); return; }
  if (ptrs.size > 2 || e.button === 2) { if (ptrs.size > 2) clearTimeout(gapT); return; }
  const w = toW(e), itEl = e.target.closest('.it');
  if (gapArmed != null) { const r = stage.getBoundingClientRect(); startGap(gapArmed, r.top + cam.y + gapArmed * cam.k, e.clientY); gapArmed = null; return; }
  if (e.button === 1 || space) { act = { k: 'pan', sx: e.clientX, sy: e.clientY, cam: { ...cam } }; stage.classList.add('panning'); return; }
  if (e.target.classList.contains('nt-lend') && selLine()) { hideCaret(); clearTimeout(lpT); hideMenu(); act = { k: 'lend', it: selLine(), end: +e.target.dataset.end, touch: isTouch }; return; }
  // Asa de la esquina del recuadro: agranda o achica lo seleccionado (letra a mano incluida), sin zoom
  if (e.target.classList.contains('sbz') && sel.size) { hideCaret(); clearTimeout(lpT); const bb = unionBox(selItems().map(bboxOf)); act = { k: 'scalesel', sx: e.clientX, sy: e.clientY, bb, orig: selItems().map(i => [i, JSON.parse(JSON.stringify(i))]), touch: isTouch }; return; }
  // Lazo: rodear para seleccionar (con dedo, ratón o lápiz)
  if (lasso) { hideCaret(); sel = new Set(); markSel(); const el = document.createElementNS('http://www.w3.org/2000/svg', 'path'); el.setAttribute('class', 'nt-lasso'); ink.appendChild(el); act = { k: 'lasso', P: [rd(w.x), rd(w.y)], el, touch: isTouch }; return; }
  if (eraser || (isPen && (e.buttons & 32))) { hideCaret(); snap(); act = { k: 'erase', hit: false, pend: new Map() }; eraseAt(w); return; }
  // Mover todo lo seleccionado arrastrando dentro del recuadro
  if (!e.target.classList.contains('rz') && inSelBox(w)) { hideCaret(); act = { k: 'movesel', sx: e.clientX, sy: e.clientY, moved: false, touch: isTouch }; armLongPress(e); return; }
  // sobre las páginas de un PDF se escribe y se dibuja (se mueve solo desde su cabecera)
  if ((!isPen || e.target.closest('.xl-grip,.tbl-h span,.pdf-h') || e.target.classList.contains('rz')) && itEl && !(itEl.classList.contains('pdf') && !e.target.closest('.pdf-h') && !e.target.classList.contains('rz'))) {
    const it = items().find(i => i.id === itEl.dataset.id); if (!it) return; sel = new Set([it.id]); markSel(); hideCaret();
    act = e.target.classList.contains('rz') ? { k: 'resize', it, el: itEl, sx: e.clientX, sy: e.clientY, w0: it.w || itEl.offsetWidth, h0: it.h || itEl.offsetHeight, ow: itEl.offsetWidth, fs0: it.fs || TXT, mw0: it.mw } : { k: 'move', it, el: itEl, sx: e.clientX, sy: e.clientY, x0: it.x, y0: it.y, moved: false, touch: isTouch, att: it.t === 'pdf' ? onPdf(it) : [] };
    if (act.k === 'move') armLongPress(e); return;
  }
  sel = new Set(); markSel();
  // El dedo nunca escribe: arrastrar mueve el lienzo, dos dedos zoom, un toque abre un cuadro de texto. Solo el Pencil (o el ratón) dibuja.
  if (isTouch) { act = { k: 'pan', sx: e.clientX, sy: e.clientY, cam: { ...cam }, tap: true, touch: true }; armLongPress(e); return; }
  hideCaret(); snap();
  const s = newStroke(w, e); items().push(s); const el = mkPath(s); ink.appendChild(el);
  act = { k: 'draw', s, el, isPen, touch: isTouch, lt: e.timeStamp, lx: e.clientX, ly: e.clientY, moved: 0, t0: performance.now() };
  if (isTouch) armLongPress(e);
}
function onMove(e) {
  if (e.pointerType === 'mouse' && !ptrs.size) lastW = caretW || toW(e);
  const q = ptrs.get(e.pointerId); if (!q) return;
  if (lpT && Math.hypot(e.clientX - q.x0, e.clientY - q.y0) > 9) { clearTimeout(lpT); lpT = null; }
  q.x = e.clientX; q.y = e.clientY; if (!act) return;
  if (act.k === 'lasso') { const w = toW(e), P = act.P; if (Math.hypot(w.x - P[P.length - 2], w.y - P[P.length - 1]) * cam.k > 3) { P.push(rd(w.x), rd(w.y)); act.el.setAttribute('d', polyD(P, true)); act.el.style.strokeWidth = 1.5 / cam.k; } return; }
  if (act.k === 'movesel') {
    const dx = (e.clientX - act.sx) / cam.k, dy = (e.clientY - act.sy) / cam.k;
    if (!act.moved) { if (Math.hypot(dx, dy) * cam.k < 5) return; snap(); act.moved = true; hideMenu(); }
    act.dx = dx; act.dy = dy;
    selItems().forEach(i => { if (i.t === 's') ink.querySelector(`[data-id="${i.id}"]`)?.setAttribute('transform', `translate(${dx} ${dy})`); else { const el = itemsEl.querySelector(`[data-id="${i.id}"]`); if (el) { el.style.left = i.x + dx + 'px'; el.style.top = i.y + dy + 'px'; } } });
    $('.nt-selbox', root).style.transform = `translate(${dx}px,${dy}px)`; return;
  }
  if (act.k === 'gap') { moveGap(); return; }
  if (act.k === 'pinch' && gapT) { const [a, b] = [...ptrs.values()]; if (a && b && (Math.abs(dist(a, b) - act.d) > 14 || dist(mid(a, b), act.m) > 14)) { clearTimeout(gapT); gapT = null; } }
  if (act.k === 'pinch') { if (ptrs.size < 2) return; const [a, b] = [...ptrs.values()], r = stage.getBoundingClientRect(), m = mid(a, b), k = Math.min(6, Math.max(.1, act.cam.k * dist(a, b) / act.d)); const wx = (act.m.x - r.left - act.cam.x) / act.cam.k, wy = (act.m.y - r.top - act.cam.y) / act.cam.k; cam.k = k; cam.x = m.x - r.left - wx * k; cam.y = m.y - r.top - wy * k; applyCam(); return; }
  if (act.k === 'pan') { const dx = e.clientX - act.sx, dy = e.clientY - act.sy; if (act.tbl && act.tap && Math.hypot(dx, dy) < 10) return; if (Math.hypot(dx, dy) > 6) act.tap = false; cam.x = act.cam.x + dx; cam.y = act.cam.y + dy; applyCam(); return; }
  if (act.k === 'draw') {
    let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; if (!evs.length) evs = [e];
    const p = act.s.p;
    for (const ev of evs) {
      const d = Math.hypot(ev.clientX - act.lx, ev.clientY - act.ly); if (d < 1) continue;
      const v = d / Math.max(1, ev.timeStamp - act.lt); act.lt = ev.timeStamp; act.lx = ev.clientX; act.ly = ev.clientY; act.moved += d;
      const w = toW(ev); act.raw = { x: rd(w.x), y: rd(w.y) };
      act.v = act.v == null ? v : act.v * .6 + v * .4;
      // estabilizador suave: quita el temblor sin que el trazo vaya por detrás
      if (act.s.k === 'brush' || act.s.k === 'pencil') { const lx = p[p.length - 3], ly = p[p.length - 2], k = .82; w.x = lx + (w.x - lx) * k; w.y = ly + (w.y - ly) * k; }
      if (act.s.v === 2) { const pw0 = p[p.length - 1], nw = act.s.k === 'brush' ? bw(ev, act.v) : act.s.k === 'pencil' ? pw(ev) : fw(ev, v); p.push(rd(w.x), rd(w.y), rd2(act.s.k === 'brush' || act.s.k === 'pencil' ? pw0 * .75 + nw * .25 : pw0 * .6 + nw * .4)); if (act.s.prs && ev.pointerType === 'pen' && ev.pressure > 0) act.s.prs.push(ev.pressure); } else p.push(rd(w.x), rd(w.y));
    }
    // el trazo en pantalla llega justo hasta la punta del lápiz (sin dibujar por delante: así no «se encoge» al levantar)
    if (act.s.prs && act.s.prs.length % 6 === 0) { act.s.o = pressDark(act.s.prs); act.el.setAttribute('fill', pencilColor(act.s)); }
    if ((act.s.k === 'brush' || act.s.k === 'pencil') && act.raw) { const q = { ...act.s, p: p.slice() }; q.p.push(act.raw.x, act.raw.y, p[p.length - 1]); act.el.setAttribute('d', strokeD(q)); }
    else act.el.setAttribute('d', strokeD(act.s));
    return;
  }
  if (act.k === 'scalesel') {
    const { bb } = act, w0 = Math.max(10, bb.x2 - bb.x1), h0 = Math.max(10, bb.y2 - bb.y1), dx = (e.clientX - act.sx) / cam.k, dy = (e.clientY - act.sy) / cam.k;
    const f = Math.max(.15, Math.min(8, ((w0 + dx) / w0 + (h0 + dy) / h0) / 2)); if (!act.snapped) { if (Math.abs(f - 1) < .01) return; snap(); act.snapped = true; }
    act.f = f; for (const [i, o] of act.orig) scaleItem(i, o, bb.x1, bb.y1, f);
    if (!act.raf) act.raf = requestAnimationFrame(() => { act && (act.raf = 0); renderItems(); drawSelBox(); });
    return;
  }
  if (act.k === 'lend') {
    if (!act.snapped) { snap(); act.snapped = true; }
    const L = act.it, o = 1 - act.end, ox = L.p[o * 2], oy = L.p[o * 2 + 1], w = toW(e);
    let dx = w.x - ox, dy = w.y - oy; const len = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx), q = Math.PI / 4, sa = Math.round(a / q) * q;
    if (Math.abs(a - sa) < .06) { dx = Math.cos(sa) * len; dy = Math.sin(sa) * len; } /* casi horizontal, vertical o a 45°: se endereza */
    L.p[act.end * 2] = rd(ox + dx); L.p[act.end * 2 + 1] = rd(oy + dy);
    ink.querySelector(`[data-id="${L.id}"]`)?.setAttribute('d', strokeD(L)); drawSelBox(); return;
  }
  if (act.k === 'erase') { eraseAt(toW(e)); return; }
  if (act.k === 'move') { const dx = (e.clientX - act.sx) / cam.k, dy = (e.clientY - act.sy) / cam.k; if (!act.moved) { if (Math.hypot(dx, dy) * cam.k < 4) return; snap(); act.moved = true; } act.it.x = rd(act.x0 + dx); act.it.y = rd(act.y0 + dy); act.el.style.left = act.it.x + 'px'; act.el.style.top = act.it.y + 'px'; act.adx = act.it.x - act.x0; act.ady = act.it.y - act.y0; act.att.forEach(s => ink.querySelector(`[data-id="${s.id}"]`)?.setAttribute('transform', `translate(${act.adx} ${act.ady})`)); return; }
  if (act.k === 'resize' && act.it.t === 'x') { // cuadro de texto: el asa agranda o achica la letra (y su ancho) de ESTE cuadro
    if (!act.snapped) { snap(); act.snapped = true; }
    const f = Math.max(.2, (act.ow + (e.clientX - act.sx) / cam.k) / act.ow), fs = Math.max(9, Math.min(160, Math.round(act.fs0 * f)));
    setFs(act.it, fs, act.fs0, act.mw0); act.el.style.fontSize = (act.it.fs || TXT) + 'px'; act.el.style.maxWidth = txMw(act.it) ? txMw(act.it) + 'px' : ''; drawSelBox(); return;
  }
  if (act.k === 'resize') { if (!act.snapped) { snap(); act.snapped = true; } act.it.w = rd(Math.max(act.it.t === 'xl' ? 280 : 40, act.w0 + (e.clientX - act.sx) / cam.k)); act.el.style.width = act.it.w + 'px'; if (act.it.t === 'xl') { act.it.h = rd(Math.max(180, act.h0 + (e.clientY - act.sy) / cam.k)); act.el.style.height = act.it.h + 'px'; } }
}
function onUp(e) {
  if (e.pointerType === 'pen') { penDown = false; penUpAt = performance.now(); }
  clearTimeout(lpT); lpT = null;
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId); stage.classList.remove('panning'); if (!act) return;
  const a = act; if (a.k === 'gap') { if (!ptrs.size) endGap(e.type === 'pointerup'); return; }
  if (a.k === 'pinch') { clearTimeout(gapT); gapT = null; if (!ptrs.size) act = null; return; }
  act = null; const ok = e.type === 'pointerup';
  if (a.k === 'lasso') { a.el.remove(); if (ok && a.P.length >= 6) lassoSelect(a.P); else { lasso = false; syncTools(); } return; }
  if (a.k === 'movesel') { if (a.moved && ok) { selItems().forEach(i => shiftItem(i, a.dx, a.dy)); renderItems(); dirty(); showMenu('sel'); } else if (a.moved) renderItems(); else if (ok) { if (menuFor === 'sel') hideMenu(); else showMenu('sel'); } return; }
  if (a.k === 'draw') { if (!a.isPen && a.moved < 4) { cur.doc.tabs[cur.tab] = items().filter(i => i !== a.s); a.el.remove(); hist.pop(); if (ok && !selectLineAt(e)) tapAt(e); return; }
    // un toque corto con el Pencil encima de lo escrito selecciona ese renglón (en vacío sigue siendo un punto)
    if (a.isPen && ok && a.moved < 3 && performance.now() - (a.t0 || 0) < 260) { const rest = items().filter(i => i !== a.s), keep = cur.doc.tabs[cur.tab]; cur.doc.tabs[cur.tab] = rest; if (strokeAt(toW(e), 3)) { a.el.remove(); hist.pop(); selectLineAt(e); return; } cur.doc.tabs[cur.tab] = keep; } act0v = a.v; if (a.s.k === 'brush' || a.s.k === 'pencil') { const p = a.s.p, end = toW(e), last = a.raw && Math.hypot(end.x - a.raw.x, end.y - a.raw.y) * cam.k < 40 ? end : a.raw; if (last) p.push(rd(last.x), rd(last.y), p[p.length - 1]); } finishStroke(a.s, a.el); dirty(); return; }
  if (a.k === 'pan' && a.tbl) return; // un toque en la tabla lo atiende la propia tabla
  if (a.k === 'pan' && a.tap && ok) { if (!selectLineAt(e)) tapAt(e); return; }
  if (a.k === 'move') { if (a.moved) { if (a.att?.length) { a.att.forEach(s => shiftItem(s, a.adx, a.ady)); renderItems(); } dirty(); drawSelBox(); } else if (ok && a.it.t === 'x' && sel.size <= 1) editAt(a.el, e); else if (ok) showMenu('sel'); return; }
  if (a.k === 'resize' && a.snapped) { dirty(); if (a.it.t === 'pdf' || a.it.t === 'x') renderItems(); if (a.it.t === 'x') showMenu('sel'); }
  if (a.k === 'lend') { if (a.snapped) { dirty(); renderItems(); drawSelBox(); } showMenu('sel'); return; }
  if (a.k === 'scalesel') { if (a.raf) cancelAnimationFrame(a.raf); if (a.snapped) { renderItems(); dirty(); drawSelBox(); showMenu('sel'); } return; }
  if (a.k === 'erase') { txFlush(a.pend); if (a.hit) dirty(); else hist.pop(); }
}
let act0v = 0;
/* ---------- abrir o cerrar espacio (como en Nebo) ----------
   Dos dedos quietos sobre la hoja ~medio segundo → aparece una línea horizontal; al arrastrar hacia abajo o arriba
   se mueve todo lo que hay debajo de la línea. Con ratón: clic derecho → «Mover lo de abajo» y arrastrar. */
let gapT = null, gapArmed = null;
function armGap() {
  clearTimeout(gapT);
  gapT = setTimeout(() => {
    gapT = null; if (!act || act.k !== 'pinch' || ptrs.size !== 2) return;
    cam = { ...act.cam }; applyCam(); const [a, b] = [...ptrs.values()];
    const m = mid(a, b); navigator.vibrate?.(12); startGap(toW({ clientX: m.x, clientY: m.y }).y, m.y, m.y);
  }, 480);
}
function gapLine() { let l = $('.nt-gapline', root); if (!l) { l = document.createElement('div'); l.className = 'nt-gapline'; l.innerHTML = '<i>↕</i>'; stage.appendChild(l); } return l; }
function startGap(wy, sy, y0) {
  hideMenu(); hideCaret(); sel = new Set(); markSel();
  const list = items().filter(i => { const b = bboxOf(i); return (b.y1 + b.y2) / 2 >= wy; });
  act = { k: 'gap', wy, sy, y0, dy: 0, list, moved: false, touch: true };
  const l = gapLine(); l.hidden = false; l.style.top = sy - stage.getBoundingClientRect().top + 'px';
}
function moveGap() {
  const P = [...ptrs.values()]; if (!P.length) return;
  const y = P.reduce((a, q) => a + q.y, 0) / P.length; if (act.y0 == null) act.y0 = y;
  const dy = (y - act.y0) / cam.k; if (!act.moved && Math.abs(dy) * cam.k < 3) return;
  if (!act.moved) { snap(); act.moved = true; } act.dy = dy;
  act.list.forEach(i => { if (i.t === 's') ink.querySelector(`[data-id="${i.id}"]`)?.setAttribute('transform', `translate(0 ${dy})`); else { const el = itemsEl.querySelector(`[data-id="${i.id}"]`); if (el) el.style.top = i.y + dy + 'px'; } });
  gapLine().style.top = act.sy + (y - act.y0) - stage.getBoundingClientRect().top + 'px';
}
function endGap(ok) {
  const a = act; act = null; const l = $('.nt-gapline', root); if (l) l.hidden = true;
  if (!a) return;
  if (a.moved && ok && Math.abs(a.dy) > .5) { a.list.forEach(i => shiftItem(i, 0, a.dy)); renderItems(); dirty(); flash(a.dy > 0 ? 'Espacio abierto' : 'Espacio cerrado'); }
  else if (a.moved) { hist.pop(); renderItems(); }
}
// Rayar para borrar (como en Nebo): un garabato de ida y vuelta encima de lo escrito lo borra.
// Si debajo no hay nada, el garabato se queda como dibujo normal. Ctrl+Z lo recupera.
/* ---------- borrar palabras de un cuadro de texto con el lápiz (goma o rayando), igual que lo escrito a mano ---------- */
// caja del mundo de la hoja → caja en px de pantalla
function wBox(x1, y1, x2, y2) { const r = stage.getBoundingClientRect(); return { x1: r.left + cam.x + x1 * cam.k, y1: r.top + cam.y + y1 * cam.k, x2: r.left + cam.x + x2 * cam.k, y2: r.top + cam.y + y2 * cam.k }; }
// palabras de el tocadas por la caja b (pantalla). scr = rayado: tiene que cubrir buena parte de la palabra
function txWordsIn(el, b, scr) {
  const out = [], rg = document.createRange();
  for (const g of txWalk(el).segs) for (const m of g.n.data.matchAll(/\S+/g)) {
    rg.setStart(g.n, m.index); rg.setEnd(g.n, m.index + m[0].length);
    for (const r of rg.getClientRects()) {
      const ow = Math.min(r.right, b.x2) - Math.max(r.left, b.x1), oh = Math.min(r.bottom, b.y2) - Math.max(r.top, b.y1);
      if (ow > 0 && oh > 0 && (!scr || (ow >= Math.min(r.width * .45, 14) && oh >= r.height * .3))) { out.push([g.a + m.index, g.a + m.index + m[0].length]); break; }
    }
  }
  return out;
}
// quita esos trozos del texto (con el espacio de al lado), manteniendo colores y enlaces del resto
function txCut(it, spans) {
  let s = String(it.s ?? ''), r = it.r || [], lk = it.lk || [], st = it.st || [];
  for (let [a, z] of spans.sort((p, q) => q[0] - p[0])) {
    while (z < s.length && s[z] === ' ') z++; if (z === s.length) while (a > 0 && s[a - 1] === ' ') a--;
    s = s.slice(0, a) + s.slice(z); r = runsEdit(r, a, z - a, 0, null); lk = runsEdit(lk, a, z - a, 0, null); st = runsEdit(st, a, z - a, 0, null);
  }
  it.s = s; if (r.length) it.r = r; else delete it.r; setLk(it, lk); setSt(it, st);
}
// borra las palabras bajo la caja b (pantalla) en todos los cuadros de texto; devuelve si borró algo.
// Con la goma (pend) las palabras solo se ocultan mientras pasa el lápiz y se quitan al levantarlo:
// así el texto no se corre bajo la goma y no se come las palabras de al lado.
const HL = typeof Highlight === 'function' && window.CSS?.highlights;
function txEraseIn(b, scr, pend) {
  let any = false;
  if (pend && HL) {
    const hl = CSS.highlights.get('txgone') || new Highlight(); CSS.highlights.set('txgone', hl);
    for (const el of itemsEl.querySelectorAll('.it.tx')) {
      if (el.classList.contains('editing')) continue;
      const e = el.getBoundingClientRect(); if (e.right < b.x1 || e.left > b.x2 || e.bottom < b.y1 || e.top > b.y2) continue;
      const id = el.dataset.id, L = pend.get(id) || []; pend.set(id, L);
      for (const [a, z] of txWordsIn(el, b, false)) if (!L.some(q => q[0] === a)) { L.push([a, z]); const rg = document.createRange(); rg.setStart(...txPoint(el, a)); rg.setEnd(...txPoint(el, z)); hl.add(rg); any = true; }
    }
    return any;
  }
  for (const el of itemsEl.querySelectorAll('.it.tx')) {
    if (el.classList.contains('editing')) continue;
    const e = el.getBoundingClientRect(); if (e.right < b.x1 || e.left > b.x2 || e.bottom < b.y1 || e.top > b.y2) continue;
    const it = items().find(i => i.id === el.dataset.id); if (!it) continue;
    const w = txWordsIn(el, b, scr); if (!w.length) continue;
    txCut(it, w); any = true;
    if (!it.s.trim()) { cur.doc.tabs[cur.tab] = items().filter(i => i !== it); el.remove(); } else el.innerHTML = txHtml(it) + TX_RZ;
  }
  return any;
}
// al levantar la goma: quita de verdad las palabras que tocó
function txFlush(pend) {
  if (HL) CSS.highlights.delete('txgone'); if (!pend?.size) return;
  for (const [id, L] of pend) { const it = items().find(i => i.id === id); if (!it || !L.length) continue; txCut(it, L); if (!it.s.trim()) cur.doc.tabs[cur.tab] = items().filter(i => i !== it); }
  renderItems();
}
function scribbleErase(s) {
  const st = s.v === 2 ? 3 : 2, p = s.p, n = p.length / st; if (n < 10) return false;
  const X = [], Y = []; for (let i = 0; i < n; i++) { X.push(p[i * st]); Y.push(p[i * st + 1]); }
  const x1 = Math.min(...X), x2 = Math.max(...X), y1 = Math.min(...Y), y2 = Math.max(...Y), W = x2 - x1, H = y2 - y1;
  if (Math.max(W, H) * cam.k < 24) return false;
  let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
  // idas y vueltas a lo largo del eje en que se mueve la mano
  const turns = A => { const thr = Math.max(5 / cam.k, (Math.max(...A) - Math.min(...A)) * .25); let dir = 0, hi = A[0], lo = A[0], c = 0;
    for (const v of A) { if (!dir) { if (v - A[0] > thr) { dir = 1; hi = v; } else if (A[0] - v > thr) { dir = -1; lo = v; } } else if (dir > 0) { if (v > hi) hi = v; else if (hi - v > thr) { c++; dir = -1; lo = v; } } else { if (v < lo) lo = v; else if (v - lo > thr) { c++; dir = 1; hi = v; } } }
    return c; };
  if (Math.max(turns(X), turns(Y)) < 4 || len < 2.2 * Math.max(W, H)) return false;
  const pad = Math.max(6 / cam.k, (s.w || 4) / 2), inBox = (x, y) => x >= x1 - pad && x <= x2 + pad && y >= y1 - pad && y <= y2 + pad;
  const gone = new Set();
  for (const i of items()) {
    if (i === s) continue;
    if (i.t === 's') { const k = i.v === 2 ? 3 : 2, m = i.p.length / k; let c = 0; for (let j = 0; j < i.p.length; j += k) if (inBox(i.p[j], i.p[j + 1])) c++; if (m && c / m >= .6) gone.add(i.id); }
  }
  /* texto tecleado o pasado a letra: se borran solo las palabras rayadas (si no queda nada, el cuadro entero) */
  const cut = txEraseIn(wBox(x1 - pad, y1 - pad, x2 + pad, y2 + pad), true);
  if (!gone.size && !cut) return false;
  cur.doc.tabs[cur.tab] = items().filter(i => i !== s && !gone.has(i.id)); sel = new Set(); renderItems();
  flash('Borrado · Ctrl+Z o ↶ para recuperarlo'); return true;
}
function finishStroke(s, el) {
  markLast(s.id);
  if (s.prs) { s.o = pressDark(s.prs); delete s.prs; el.setAttribute('fill', pencilColor(s)); }
  if ((s.k === 'brush' || s.k === 'pencil') && scribbleErase(s)) { el.remove(); return; }
  if (s.v === 2 && (s.k === 'brush' || s.k === 'pencil')) { /* puntas redondas, sin cola fina: no se «corta» al final */ }
  else if (s.v === 2) { const p = s.p, n = p.length / 3;[.45, .6, .75, .9].forEach((f, j) => { if (j < n - 1) p[(n - 1 - j) * 3 + 2] = rd2(p[(n - 1 - j) * 3 + 2] * f); }); }
  if (shapes && s.k !== 'mark') { const sh = detect(s); if (sh) { hist.push(JSON.stringify(items())); delete s.v; Object.assign(s, sh); } }
  el.replaceWith(mkPath(s));
}
function detect(s) {
  const st = s.v === 2 ? 3 : 2, p = s.p, n = p.length / st; if (n < 6) return null;
  const X = [], Y = []; let ws = 0; for (let i = 0; i < n; i++) { X.push(p[i * st]); Y.push(p[i * st + 1]); if (st === 3) ws += p[i * st + 2]; }
  const mnx = Math.min(...X), mxx = Math.max(...X), mny = Math.min(...Y), mxy = Math.max(...Y), W = mxx - mnx, H = mxy - mny, diag = Math.hypot(W, H);
  if (diag * cam.k < 56) return null;
  let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
  const chord = Math.hypot(X[n - 1] - X[0], Y[n - 1] - Y[0]);
  const base = { k: 'ball', w: rd2(st === 3 ? Math.max(ws / n * .9, KINDS.ball.w) : s.w) };
  if (chord / len > .94) { let md = 0; const ux = (X[n - 1] - X[0]) / chord, uy = (Y[n - 1] - Y[0]) / chord; for (let i = 0; i < n; i++) md = Math.max(md, Math.abs((X[i] - X[0]) * uy - (Y[i] - Y[0]) * ux)); if (md < chord * .05) return { ...base, sh: 'line', p: [X[0], Y[0], X[n - 1], Y[n - 1]] }; }
  if (chord < diag * .25 && len > diag * 1.5 && Math.min(W, H) > Math.max(W, H) * .12) {
    const cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2, rx = W / 2, ry = H / 2; let ee = 0, re = 0;
    for (let i = 0; i < n; i++) { ee += Math.abs(Math.hypot((X[i] - cx) / rx, (Y[i] - cy) / ry) - 1); re += Math.min(X[i] - mnx, mxx - X[i], Y[i] - mny, mxy - Y[i]) / Math.min(W, H); }
    ee /= n; re /= n;
    if (re < .055 && re * 1.5 < ee) return { ...base, sh: 'rect', p: [mnx, mny, mxx, mny, mxx, mxy, mnx, mxy].map(rd) };
    if (ee < .11) { const q = []; for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; q.push(rd(cx + rx * Math.cos(a)), rd(cy + ry * Math.sin(a))); } return { ...base, sh: 'ell', p: q }; }
  }
  return null;
}
function eraseAt(w) {
  const r = 10 / cam.k; let hit = false;
  cur.doc.tabs[cur.tab] = items().filter(i => {
    if (i.t !== 's') return true; const st = i.v === 2 ? 3 : 2, p = i.p, closed = i.sh === 'rect' || i.sh === 'ell', n = p.length / st;
    for (let j = 0; j < n; j++) {
      const x1 = p[j * st], y1 = p[j * st + 1], k2 = j + 1 < n ? j + 1 : (closed ? 0 : j), x2 = p[k2 * st], y2 = p[k2 * st + 1], dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, ((w.x - x1) * dx + (w.y - y1) * dy) / l)) : 0, hw = (st === 3 ? p[j * st + 2] : i.w) / 2;
      if (Math.hypot(w.x - (x1 + t * dx), w.y - (y1 + t * dy)) < r + hw) { hit = true; ink.querySelector(`[data-id="${i.id}"]`)?.remove(); return false; }
    }
    return true;
  });
  /* la goma también borra las palabras de los cuadros de texto que toca */
  if (txEraseIn(wBox(w.x - r, w.y - r, w.x + r, w.y + r), false, act?.k === 'erase' ? act.pend : null)) hit = true;
  if (hit && act) act.hit = true;
}

/* =================== archivos =================== */
const imgDim = u => new Promise(r => { const i = new Image(); i.onload = () => r({ w: i.naturalWidth || 400, h: i.naturalHeight || 300 }); i.onerror = () => r({ w: 400, h: 300 }); i.src = u; });
/* ---------- pegar y soltar: tablas de cualquier sitio → Tabla PABE ---------- */
// Reconoce una tabla en lo que llega: HTML (Excel, Google Sheets, webs, Word, Claude…), texto con tabuladores, Markdown o CSV.
function parseTable(html, text) {
  const clean = v => String(v ?? '').replace(/\u00a0/g, ' ').replace(/\s+\n/g, '\n').trim();
  if (html && /<table/i.test(html)) {
    const doc = new DOMParser().parseFromString(html, 'text/html'), tb = doc.querySelector('table');
    const rows = [...tb.querySelectorAll('tr')].map(tr => [...tr.children].filter(c => /^(TD|TH)$/.test(c.tagName)).flatMap(c => { const v = clean(c.innerText ?? c.textContent); return Array(Math.min(20, +c.getAttribute('colspan') || 1)).fill('').map((_, i) => i ? '' : v); })).filter(r => r.some(Boolean));
    if (rows.length >= 2 || (rows[0]?.length || 0) >= 2) return rows;
  }
  const t = String(text || '').replace(/\r/g, '').replace(/\n+$/, ''), lines = t.split('\n').filter(l => l.trim());
  if (lines.length < 2) return null;
  // Markdown: | a | b |
  if (lines.filter(l => /^\s*\|.*\|\s*$/.test(l)).length >= lines.length * .8) {
    return lines.filter(l => !/^\s*\|?\s*:?-{2,}/.test(l.replace(/\|/g, '|'))).filter(l => !/^[\s|:-]+$/.test(l)).map(l => l.trim().replace(/^\||\|$/g, '').split('|').map(clean));
  }
  // Texto con tabuladores (lo que copian Excel, Sheets y Numbers)
  if (lines.filter(l => l.includes('\t')).length >= lines.length * .8) return lines.map(l => l.split('\t').map(clean));
  // CSV / punto y coma: mismo número de separadores en todas las líneas
  for (const sep of [';', ',']) { const n = lines[0].split(sep).length; if (n >= 2 && lines.every(l => l.split(sep).length === n)) return lines.map(l => l.split(sep).map(v => clean(v.replace(/^"|"$/g, '')))); }
  return null;
}
const numVal = v => { const m = String(v).replace(/\s|€|EUR/gi, ''); if (!/^-?[\d.,]+$/.test(m)) return null; const n = +(/,\d{1,2}$/.test(m) ? m.replace(/\./g, '').replace(',', '.') : m.replace(/,/g, '')); return isNaN(n) ? null : n; };
function tableFromRows(rows, w) {
  const ncol = Math.max(...rows.map(r => r.length)); rows = rows.map(r => [...r, ...Array(ncol - r.length).fill('')]);
  const head = rows[0], body = rows.slice(1).length ? rows.slice(1) : rows;
  const props = head.slice(1).map((h, i) => {
    const vals = body.map(r => r[i + 1]).filter(Boolean), money = vals.some(v => /€|EUR/i.test(v));
    const tipo = vals.length && vals.every(v => numVal(v) != null) ? (money ? 'money' : 'number') : 'text';
    return { id: 'p_' + gid(), nombre: h || 'Columna ' + (i + 2), tipo };
  });
  hideCaret(); snap();
  const t = { id: gid(), t: 'tb', x: rd(w.x), y: rd(w.y), w: Math.min(1200, Math.max(520, 200 * ncol)), n: '', props, prefs: head[0] ? { names: { title: head[0] } } : {},
    rows: body.map(r => ({ id: gid(), title: r[0] || '', created: Date.now(), valores: Object.fromEntries(props.map((p, i) => [p.id, p.tipo === 'text' ? r[i + 1] : (numVal(r[i + 1]) ?? '')])) })) };
  items().push(t); renderItems(); dirty(); flash('Tabla pegada: ' + body.length + ' filas');
}
// Pega o suelta contenido de fuera en el punto w: tabla → Tabla PABE; texto → cuadro de texto; archivos → adjuntos
async function dropIn(w, { html = '', text = '', files: fs = [] } = {}, as) {
  if (fs.length) { attach(fs, w); return true; }
  const rows = parseTable(html, text);
  if (rows) { if (as === 'sheet') addSheetItem(w, { sheets: [sheetFromRows(rows)] }); else tableFromRows(rows, w); return true; }
  if (as === 'sheet' && text?.trim()) { addSheetItem(w, { sheets: [sheetFromRows(text.trim().split('\n').map(l => [l]))] }); return true; }
  if (!text && html) text = new DOMParser().parseFromString(html, 'text/html').body.innerText;
  if (text?.trim()) { addText(w, ''); const el = itemsEl.querySelector('.tx.editing'); if (el) setPlain(el, text.trim(), text.trim().length); return true; }
  return false;
}
// Botón Pegar: primero lo copiado dentro de PABE; si no, el portapapeles del sistema
async function pasteSystem(w, as) {
  let html = '', text = ''; const fs = [];
  try {
    for (const it of await navigator.clipboard.read()) for (const ty of it.types) {
      if (ty === 'text/html') html = await (await it.getType(ty)).text();
      else if (ty === 'text/plain') text = await (await it.getType(ty)).text();
      else if (ty.startsWith('image/')) { const b = await it.getType(ty); fs.push(new File([b], 'imagen.' + ty.split('/')[1], { type: ty })); }
    }
  } catch (e) { try { text = await navigator.clipboard.readText(); } catch (_) { if (clip?.items) return pasteClip(w); return flash('Permite el acceso al portapapeles para pegar'); } }
  // lo último copiado dentro de PABE (trazos, tablas, hojas, imágenes) se pega tal cual
  if (as !== 'sheet' && await isOwnClip(fs, text)) return pasteClip(w);
  if (!(await dropIn(w, { html, text, files: fs }, as))) flash('El portapapeles está vacío');
}

async function attach(list, w, raw) {
  if (!list.length) return;
  w = w || caretW || centerW();
  // Excel, hojas de cálculo y CSV: se elige si incrustarlos como hoja, como Tabla PABE o solo adjuntarlos
  if (!raw) { const sh = list.filter(f => SHEET_RE.test(f.name)); list = list.filter(f => !sh.includes(f)); for (const f of sh) await importSheetFile(f, w); if (!list.length) return; }
  let n = 0; hideCaret();
  for (const f of list) {
    const pos = { x: rd(w.x + n * 28 / cam.k), y: rd(w.y + n * 28 / cam.k) }; n++;
    const ref = await files.add('notas', f), isImg = /^image\//.test(f.type);
    snap();
    if (isImg) { const u = URL.createObjectURL(f); urlCache.set(ref.id, u); const d = await imgDim(u); items().push({ id: gid(), t: 'i', x: pos.x, y: pos.y, w: rd(Math.min(440, d.w) / cam.k), f: ref }); }
    else if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') items().push({ id: gid(), t: 'pdf', x: pos.x, y: pos.y, w: 600, f: ref });
    else items().push({ id: gid(), t: 'f', x: pos.x, y: pos.y, f: ref });
  }
  renderItems(); dirty(); flash(n === 1 ? 'Archivo guardado' : n + ' archivos guardados');
}
async function openFile(ref, inDrive) {
  const w = window.open('', '_blank');
  const u = inDrive ? await files.driveUrl(ref.id) : await blobUrl(ref.id);
  if (u && w) w.location = u; else { w?.close(); flash(inDrive ? 'Aún se está subiendo a Drive' : 'No se pudo abrir'); }
}

/* =================== áreas =================== */
// Áreas: primero el campo para crear (siempre a la vista, también con el teclado del móvil abierto) y debajo la lista
let tagPlace = null;
function renderTagPop(msg = '') {
  const used = tags.usedColors(SYS), pop = $('#ntTagPop'), q = $('#ntTName')?.value || '';
  pop.innerHTML = `<form class="newt top" id="ntNewT"><div class="newt-row"><input type="text" id="ntTName" placeholder="Buscar o crear área" maxlength="32" autocomplete="off" enterkeyhint="done"><button class="btn" id="ntTCreate">Crear</button></div>
  <div class="pal" id="ntTPal">${PALETTE.map(c => `<button type="button" data-c="${c}" style="--c:${c}" ${used.has(c.toLowerCase()) ? 'disabled' : ''} class="${c === pop.dataset.color ? 'on' : ''}" aria-label="Color"></button>`).join('')}</div>
  ${msg ? `<div class="msg">${esc(msg)}</div>` : ''}</form>
  <h4 id="ntTH">Áreas</h4><p class="mut tfav-tip">★ = siempre visible en la nota</p><div id="ntTList"></div>`;
  $('#ntTName').value = q; tagList(); tagPlace?.();
}
// Mientras escribes: salen las áreas que ya existen con esas letras (para marcarlas) y «Crear» solo si no existe
const tnorm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function tagList() {
  const pop = $('#ntTagPop'), q = tnorm($('#ntTName')?.value), all = tags.list(SYS);
  const list = q ? all.filter(t => tnorm(t.nombre).includes(q)).sort((a, b) => (tnorm(b.nombre).startsWith(q) - tnorm(a.nombre).startsWith(q)) || a.nombre.localeCompare(b.nombre, 'es')) : all;
  const exact = q && all.some(t => tnorm(t.nombre) === q), raw = ($('#ntTName')?.value || '').trim();
  $('#ntTList', pop).innerHTML = list.length ? list.map(t => `<button class="trow" data-tg="${t.id}" style="--c:${t.color}"><i></i><span>${esc(t.nombre)}</span><em>${cur.meta.tags.includes(t.id) ? '✓' : ''}</em><b class="tfav${favTags().includes(t.id) ? ' on' : ''}" data-pin="${t.id}" title="${favTags().includes(t.id) ? 'Quitar de las fijas' : 'Dejar siempre visible'}">${favTags().includes(t.id) ? '★' : '☆'}</b></button>`).join('')
    : `<p class="mut pad">${q ? 'No hay ningún área así.' : 'Aún no hay áreas.'}</p>`;
  $('#ntTH', pop).textContent = q ? (list.length ? 'Coinciden' : 'Áreas') : 'Áreas';
  const cb = $('#ntTCreate', pop); cb.hidden = !!exact; cb.textContent = raw && !exact ? `Crear «${raw.length > 14 ? raw.slice(0, 13) + '…' : raw}»` : 'Crear';
  $('#ntTPal', pop).hidden = !!exact || (!!q && list.length > 0 && !raw);
}
function openTagPop() { const pop = $('#ntTagPop'); pop.dataset.color = pickColor(SYS); pop.hidden = false; renderTagPop(); pop.scrollTop = 0; tagPlace = fitPop(pop, $('#ntTagBtn')); setTimeout(() => $('#ntTName')?.focus({ preventScroll: true }), 0); }

/* =================== biblioteca (Tabla PABE) =================== */
function openLib() { saveNow(); $('#ntLibPanel').hidden = false; table.render(); syncNow(); }
function closeLib() { $('#ntLibPanel').hidden = true; }
function buildTable() {
  let custom = col.cfg?.props || [];
  table = createTable($('#ntTable'), {
    key: 'notas', newButton: false, newRow: 'Nueva nota', empty: 'Aún no hay notas. Escribe o dibuja en el lienzo y se guardan solas.',
    defaultHidden: ['updated'],
    cardProps: ['area', 'content', 'created'],
    defaultPins: [{ id: 'created' }, { id: 'area', tagName: 'Plan semanal' }], // filtros fijos arriba (se cambian desde el propio filtro: 📌)
    fit: ['created', 'title', 'area', 'content'], // en tablet y ordenador, estas cuatro siempre a la vista // en el móvil: título, área y contenido primero
    // las archivadas solo se ven en «Archivadas»
    views: [{ id: 'all', nombre: 'Notas', filter: r => !r.archived && !isGrab(r) }, { id: 'grab', nombre: 'Grabaciones', filter: r => !r.archived && isGrab(r) }, { id: 'todo', nombre: 'Todo', filter: r => !r.archived }, { id: 'recent', nombre: 'Últimos 7 días', filter: r => !r.archived && Date.now() - (r.updated || r.created) < 7 * 864e5 }, { id: 'files', nombre: 'Con archivos', filter: r => !r.archived && (r.files || []).length > 0 }, { id: 'shared', nombre: 'Compartidas', filter: r => !r.archived && (!!r.owner || (r.shared || []).length > 0) }, { id: 'arch', nombre: 'Archivadas', filter: r => !!r.archived }],
    rowActions: [{ label: r => r.archived ? 'Sacar del archivo' : 'Archivar', run: r => archive([r], !r.archived) }],
    bulkActions: [{ label: rs => rs.every(r => r.archived) ? 'Sacar del archivo' : 'Archivar', run: rs => archive(rs, !rs.every(r => r.archived)) }],
    tools: [{ label: '🧹 Limpiar', title: 'Borrar las notas vacías y archivar las que no tienen nada legible', run: () => cleanNotes() }],
    props: () => [
      { id: 'created', nombre: 'Fecha', tipo: 'date', basica: true, readonly: true, get: r => r.created },
      { id: 'title', nombre: 'Nombre', tipo: 'title', basica: true, readonly: true, opens: true, get: r => r.title },
      { id: 'area', nombre: 'Área', tipo: 'tags', basica: true, sistema: SYS, get: r => r.tags || [], set: (r, v) => { r.tags = v; } },
      { id: 'content', nombre: 'Contenido', tipo: 'content', basica: true, readonly: true, get: r => r.text || (r.ink ? 'Dibujo a mano' : '') },
      { id: 'files', nombre: 'Archivos', tipo: 'files', basica: true, readonly: true, get: r => r.files || [] },
      { id: 'updated', nombre: 'Última edición', tipo: 'date', basica: true, readonly: true, get: r => r.updated },
    ],
    custom: () => (col.cfg?.props || custom),
    saveCustom: arr => { custom = arr; col.setCfg({ ...(col.cfg || {}), props: arr }); },
    rows: () => col.list().filter(visibleNote),
    save: r => { if (cur && cur.meta.id === r.id) { Object.assign(cur.meta, { title: r.title, titleManual: r.titleManual, tags: r.tags, valores: r.valores }); renderChips(); $('#ntTitle').value = r.title; } col.put(r); },
    create: nombre => { const t = gid(), m = { id: gid(), title: nombre, titleManual: !!nombre, tags: [], tabs: [{ id: t, name: 'Hoja 1' }], created: Date.now(), text: '', files: [], valores: {} }; col.put(m, { tabs: { [t]: [] } }); return col.index.get(m.id); },
    open: r => openNote(r.id),
    href: r => '#notas/' + r.id, // clic derecho en el nombre → abrir la nota en otra pestaña
    openFile: (r, f) => openNote(r.id, { tab: f.tab, item: f.item }),
    remove: r => { removeNote(r); if (cur?.meta.id === r.id) { cur.saved = false; newNote(); } },
    duplicate: async r => { const d = await col.load(r.id); const m = { ...clone(r), id: gid(), title: (r.title || 'Sin título') + ' (copia)', created: Date.now() }; col.put(m, d ? clone(d) : { tabs: {} }); },
  });
}

/* ---------- archivar y limpiar ---------- */
// Archivar: la nota no se borra; desaparece de las vistas y queda en «Archivadas» (se puede sacar)
function archive(rs, on) {
  rs.forEach(r => { const m = col.index.get(r.id); if (!m || m.owner) return; const c = { ...m, updated: Date.now() }; if (on) c.archived = true; else delete c.archived; col.put(c); if (cur?.meta.id === r.id) { if (on) cur.meta.archived = true; else delete cur.meta.archived; } });
  flash(on ? (rs.length === 1 ? 'Nota archivada · está en «Archivadas»' : rs.length + ' notas archivadas · están en «Archivadas»') : 'Sacadas del archivo'); table?.render();
}
// Limpiar: vacías (sin texto, sin letra, sin archivos) → se borran · con letra a mano pero sin nada legible → se archivan
function cleanPlan() {
  const old = Date.now() - 10 * 60e3, mine = m => !m.owner && !(m.shared || []).length && !m.plantilla && !m.archived && (m.created || 0) < old && m.id !== cur?.meta.id;
  const txt = m => String(m.text || '').replace(/dibujo a mano/ig, '').trim(), named = m => m.titleManual && String(m.title || '').trim();
  const ns = col.list().filter(visibleNote).filter(mine).filter(m => !(m.files || []).length && !txt(m));
  return { borrar: ns.filter(m => !m.ink && !named(m)), archivar: ns.filter(m => m.ink || named(m)) };
}
function cleanNotes() {
  const { borrar, archivar } = cleanPlan();
  if (!borrar.length && !archivar.length) return flash('Todo limpio: no hay notas vacías');
  let d = document.getElementById('ntClean'); if (!d) { d = document.createElement('div'); d.id = 'ntClean'; d.className = 'nt-clean'; document.body.appendChild(d); }
  d.innerHTML = `<div class="nt-clean-c"><h4>Limpiar notas</h4>
    ${borrar.length ? `<p><b>${borrar.length}</b> ${borrar.length === 1 ? 'nota vacía' : 'notas vacías'} (sin texto, sin letra y sin archivos) → <b>se borran</b>.</p>` : ''}
    ${archivar.length ? `<p><b>${archivar.length}</b> ${archivar.length === 1 ? 'nota' : 'notas'} con garabatos o solo título, sin nada legible → <b>${archivar.length === 1 ? "se archiva" : "se archivan"}</b> (las tienes en «Archivadas»).</p>` : ''}
    <p class="mut">No se tocan las del One Thing, las compartidas, las que tienen archivos ni las de los últimos 10 minutos.</p>
    <div class="newt-row"><button class="ghost" data-cx>Cancelar</button><span style="flex:1"></span><button class="btn" data-ok>Limpiar</button></div></div>`;
  d.hidden = false;
  d.onclick = e => {
    if (e.target === d || e.target.closest('[data-cx]')) { d.hidden = true; return; }
    if (!e.target.closest('[data-ok]')) return;
    d.hidden = true; borrar.forEach(m => removeNote(m)); archive(archivar, true);
    flash(`Limpieza hecha: ${borrar.length} borradas, ${archivar.length} archivadas`); table?.render();
  };
}

let flashT; function flash(t) { toast.textContent = t; toast.classList.add('on'); clearTimeout(flashT); flashT = setTimeout(() => toast.classList.remove('on'), 2400); }

/* =================== montaje =================== */
export async function mount(el, opts = {}) {
  root = el; el.innerHTML = HTML;
  toast = document.getElementById('toast');
  stage = $('#ntStage'); world = $('.nt-world', el); ink = $('.nt-ink', el); itemsEl = $('.nt-items', el);
  tplEl = document.createElement('div'); tplEl.className = 'nt-tpl'; world.prepend(tplEl); // plantilla de fondo (4-1-1, GPS, Someday Letter)
  caret = document.createElement('div'); caret.className = 'nt-caret'; caret.hidden = true; world.appendChild(caret);
  const sb = document.createElement('div'); sb.className = 'nt-selbox'; sb.hidden = true; sb.innerHTML = '<span class="sbz" title="Arrastra para agrandar o achicar"></span>'; world.appendChild(sb);
  await col.init(); await tags.init(); tags.system(SYS, 'Áreas');
  loadGlyphs().catch(() => {}); // tu letra para los cuadros de texto
  buildTable(); syncTools(); newNote();

  // el navegador no debe desplazar el lienzo al enfocar un campo (tablas, textos): solo se mueve con la cámara
  stage.addEventListener('scroll', () => { if (stage.scrollTop || stage.scrollLeft) { stage.scrollTop = 0; stage.scrollLeft = 0; } });
  let lnkDown = null;
  window.addEventListener('pointerdown', e => { const a = openLinkFrom(e); lnkDown = a ? { a, x: e.clientX, y: e.clientY } : null; if (a) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener('pointerup', e => { const d = lnkDown; lnkDown = null; if (!d) return; e.stopImmediatePropagation(); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) { const u = d.a.dataset.href; if (/^https?:/i.test(u)) window.open(u, '_blank', 'noopener'); } }, true);
  window.addEventListener('click', e => { if (openLinkFrom(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  stage.addEventListener('pointerdown', onDown); stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp); stage.addEventListener('pointercancel', onUp);
  ['touchstart', 'touchmove'].forEach(t => stage.addEventListener(t, e => { if (!e.target.closest('.tx.editing') && !e.target.closest('button,a') && !(e.target.closest('.xl') && !e.target.closest('.xl-grip,.rz')) && !(e.target.closest('.tbl') && !e.target.closest('.tbl-h span') && e.touches.length < 2 && t === 'touchstart')) e.preventDefault(); }, { passive: false }));
  // Clic derecho (o pulsación larga en Android): menú de copiar, pegar, seleccionar…
  stage.addEventListener('contextmenu', e => {
    if (e.target.closest('.tx.editing,input,textarea,.xl-body')) return; // ahí, el menú del sistema
    e.preventDefault(); if (performance.now() - lpAt < 900) return;
    const itEl = e.target.closest('.it'), w = toW(e);
    if (itEl) { if (!sel.has(itEl.dataset.id)) { sel = new Set([itEl.dataset.id]); markSel(); } showMenu('sel'); }
    else if (inSelBox(w)) showMenu('sel');
    else { sel = new Set(); markSel(); showMenu('bg', { x: e.clientX, y: e.clientY }); }
  });
  $('#ntMenu').addEventListener('pointerdown', e => e.preventDefault()); // no quitar el foco de lo que se está editando
  $('#ntMenu').addEventListener('click', e => { const b = e.target.closest('[data-mn]'); if (b) menuAction(b.dataset.mn); });
  document.addEventListener('pointerdown', e => { if (menuFor && !e.target.closest('#ntMenu') && !e.target.closest('#ntStage')) hideMenu(); }, true);
  stage.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * .01)); else { cam.x -= e.deltaX; cam.y -= e.deltaY; applyCam(); } }, { passive: false });
  // Soltar aquí lo que se arrastra desde otra ventana o app (texto, tablas, archivos, imágenes)
  stage.addEventListener('dragover', e => { if (e.target.closest('.tx.editing,.tbl input')) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
  stage.addEventListener('drop', e => {
    if (e.target.closest('.tx.editing,.tbl input')) return;
    e.preventDefault(); const dt = e.dataTransfer; if (!dt) return;
    dropIn(toW(e), { files: [...dt.files], html: dt.getData('text/html'), text: dt.getData('text/plain') || dt.getData('text/uri-list') });
  });
  // botones del PDF y barra de «página a página»
  stage.addEventListener('click', e => {
    const b = e.target.closest('.pdf-b'); if (!b) return; const it = items().find(i => i.id === b.closest('.it')?.dataset.id); if (!it) return;
    if (b.dataset.pa === 'save') savePdf(it);
    if (b.dataset.pa === 'open') openFile(it.f);
    if (b.dataset.pa === 'pager') { pager = { id: it.id, k: 0 }; pagerGo(0); }
  });
  { const m = $('#ntMic'); let lp = null, longp = false;
    m.addEventListener('pointerdown', () => { longp = false; lp = setTimeout(async () => { longp = true; await loadGlyphs(); openGlyphs(); }, 600); });
    m.addEventListener('pointerup', () => clearTimeout(lp)); m.addEventListener('pointerleave', () => clearTimeout(lp));
    m.addEventListener('contextmenu', e => e.preventDefault());
    m.addEventListener('click', () => { if (!longp) dictate(); }); }
  $('#ntPager').addEventListener('click', e => { const b = e.target.closest('[data-pg]'); if (!b || !pager) return; if (b.dataset.pg === 'x') pagerOff(); else pagerGo(pager.k + +b.dataset.pg); });
  stage.addEventListener('click', e => { const o = e.target.closest('[data-fopen]'), d = e.target.closest('[data-fdrive]'), x = e.target.closest('[data-fembed]'); if (o || d || x) { const it = items().find(i => i.id === e.target.closest('.it').dataset.id); if (it) x ? embedFileItem(it) : openFile(it.f, !!d); } });

  itemsEl.addEventListener('input', e => { const el = e.target.closest('.tx'); if (!el) return; const it = items().find(i => i.id === el.dataset.id); if (it) { if (el.querySelector('span,a,s')) { const v = txRead(el); it.s = v.s; if (v.r.length) it.r = v.r; else delete it.r; setLk(it, v.lk); setSt(it, v.st); } else { it.s = el.innerText.replace(/\n$/, ''); delete it.r; delete it.lk; delete it.st; } markLast(it.id); autoTitle(); dirty(); keepCaret(); } });
  window.visualViewport?.addEventListener('resize', () => { if (editing()) keepCaret(); }); // al abrirse el teclado
  itemsEl.addEventListener('focusout', e => { const el = e.target.closest('.tx'); if (!el) return; txSnap = txPen = null; el.contentEditable = 'false'; el.classList.remove('editing'); const it = items().find(i => i.id === el.dataset.id); if (it && !it.s.trim()) { cur.doc.tabs[cur.tab] = items().filter(i => i !== it); hist.pop(); renderItems(); dirty(); } else if (it) { el.innerHTML = txHtml(it) + TX_RZ; fitTpl(); } }); // al terminar de escribir, los enlaces se ven como enlaces
  // color elegido sin seleccionar nada: lo próximo que teclees sale en ese color
  itemsEl.addEventListener('beforeinput', e => {
    const el = e.target.closest?.('.tx.editing'); if (!el || !txPen || txPen.id !== el.dataset.id || e.inputType !== 'insertText' || !e.data) return;
    const o = txSelOffsets(el); if (!o) return;
    e.preventDefault(); const c = txPen.c; txPen = null; const v = txRead(el);
    setPlain(el, v.s.slice(0, o.a) + e.data + v.s.slice(o.b), o.a + e.data.length, c);
  });
  // letras con tilde o teclados que componen (´ + a): el color pendiente se aplica a lo compuesto al terminar
  let txComp = null;
  itemsEl.addEventListener('compositionstart', e => { const el = e.target.closest?.('.tx.editing'); const o = el && txPen && txPen.id === el.dataset.id ? txSelOffsets(el) : null; txComp = o ? { el, a: o.a, n: txRead(el).s.length - (o.b - o.a), c: txPen.c } : null; });
  itemsEl.addEventListener('compositionend', () => {
    const k = txComp; txComp = null; if (!k) return;
    setTimeout(() => { const el = k.el, it = items().find(i => i.id === el.dataset.id); if (!it || !el.isConnected) return; const v = txRead(el), b = k.a + v.s.length - k.n, o = txSelOffsets(el); if (b <= k.a) return;
      txPen = null; it.s = v.s; setLk(it, v.lk); setSt(it, v.st); it.r = runsSet(v.r, k.a, b, k.c); if (!it.r.length) delete it.r; txWrite(el, it, o ? o.a : b, o ? o.b : b); }, 0);
  });
  document.addEventListener('selectionchange', () => { const el = document.activeElement; if (!el?.classList?.contains('tx') || !el.classList.contains('editing')) return; const o = txSelOffsets(el); if (o) { if (txPen && !txComp && txSnap && (o.a !== txSnap.a || o.b !== txSnap.b)) txPen = null; txSnap = { id: el.dataset.id, ...o }; } });
  // tocar el círculo de color o la paleta no quita el cursor ni la selección del cuadro de texto
  ['#ntColor', '#ntPenPop'].forEach(q => $(q).addEventListener('mousedown', e => { if (editing()) e.preventDefault(); }));
  itemsEl.addEventListener('keydown', e => {
    const el = e.target.closest('.tx.editing'); if (!el || e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const { before, after } = splitAtCaret(el);
    // el color con el que se escribía sigue en la línea nueva (número, viñeta y lo que se escriba después)
    const it0 = items().find(i => i.id === el.dataset.id), pa = before.length;
    const pc = txPen?.id === el.dataset.id ? txPen.c : ((txRead(el).r || []).find(([x, y]) => x < pa && y >= pa)?.[2] ?? null);
    enterTx(el, before, after, e.shiftKey, pc);
    const o = txSelOffsets(el); if (o && it0) { txPen = { id: it0.id, c: pc }; txSnap = { id: it0.id, a: o.a, b: o.b }; }
  });
  function enterTx(el, before, after, shift, pc) {
    const setPlainC = (t, c) => setPlain(el, t, c, pc);
    if (shift) return setPlainC(before + '\n' + after, before.length + 1);
    const line = before.split('\n').pop(), ls = before.length - line.length;
    // lista numerada: «1.», «2)»… sigue sola con el número siguiente (y renumera lo de debajo)
    const num = /^(\s*)(\d{1,3})([.)])\s*/.exec(line);
    if (num) {
      if (!line.slice(num[0].length).trim()) return setPlain(el, before.slice(0, ls) + after, ls); // número vacío: salir de la lista
      const mk = num[1] + (+num[2] + 1) + num[3] + ' ', c = before.length + 1 + mk.length;
      setPlainC(before + '\n' + mk + after, c); return renumerar(el, c);
    }
    if (/^\s*[•\-*]\s*$/.test(line)) return setPlain(el, before.slice(0, ls) + after, ls); // viñeta vacía: salir de la lista
    // la primera línea también lleva su viñeta
    if (line.trim() && !/^\s*•/.test(line)) { const l2 = '• ' + line.replace(/^\s*[-*]\s+/, ''); setPlain(el, before.slice(0, ls) + l2 + after, ls + l2.length); return setPlainC(before.slice(0, ls) + l2 + '\n• ' + after, ls + l2.length + 3); }
    setPlainC(before + '\n• ' + after, before.length + 3);
  }
  // tras añadir un número en medio de una lista, los de debajo se corren uno
  function renumerar(el, caret) {
    let s = txRead(el).s, at = s.lastIndexOf('\n', caret - 1) + 1;
    let m = /^(\s*)(\d{1,3})([.)])/.exec(s.slice(at)); if (!m) return;
    let n = +m[2], guard = 0;
    while (guard++ < 200) {
      const nx = s.indexOf('\n', at); if (nx < 0) return; at = nx + 1;
      const k = /^(\s*)(\d{1,3})([.)])/.exec(s.slice(at)); if (!k || k[1] !== m[1] || k[3] !== m[3]) return;
      n++; if (+k[2] === n) continue;
      const t = s.slice(0, at) + k[1] + n + k[3] + s.slice(at + k[0].length); setPlain(el, t, caret); s = t;
    }
  }
  itemsEl.addEventListener('paste', e => { const el = e.target.closest('.tx'); if (!el) return; const t = e.clipboardData.getData('text/plain'); if (t) { e.preventDefault(); const { before, after } = splitAtCaret(el), pc = txPen?.id === el.dataset.id ? txPen.c : undefined; txPen = null; setPlain(el, before + t + after, before.length + t.length, pc); } });

  $('#ntPenPop').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pc) { pen = b.dataset.pc; L.set('pen', pen); $('#ntPenPop').hidden = true; if (!txColor(pen)) recolorSel(pen); }
    if (b.dataset.ps) { const k = $('#ntPenPop').dataset.for; if (k === 'brush' || k === 'pencil' || k === 'mark') kind = k; sizes[kind] = +b.dataset.ps; L.set('sizes', sizes); L.set('kind', kind); lasso = false; $('#ntPenPop').hidden = true; }
    eraser = false; syncTools();
  });
  document.addEventListener('pointerdown', e => { const p = $('#ntPenPop'); if (p && !p.hidden && !e.target.closest('#ntPenPop,#ntColor,[data-k]')) p.hidden = true; }, true);
  const onTool = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.k) { kind = b.dataset.k; eraser = false; lasso = false; L.set('kind', kind); syncTools(); toggleSizePop(b); return; }
    if (b.id === 'ntColor') { togglePenPop(); return; }
    if (b.id === 'ntEraser') { eraser = !eraser; lasso = false; }
    if (b.id === 'ntTidy') { tidyAll(sel.size ? selItems() : null); return; }
    if (b.id === 'ntShapes') { shapes = !shapes; L.set('shapes', shapes); flash(shapes ? 'Formas: se convierten en limpias' : 'Formas: se quedan a mano'); }
    if (b.id === 'ntText') { addText(caretW || lastW || centerW()); return; }
    if (b.id === 'ntInsTable') { addTable(caretW || lastW || centerW()); return; }
    if (b.id === 'ntInsSheet') { addSheetItem(caretW || lastW || centerW(), { sheets: [newSheet()] }); flash('Hoja de cálculo: escribe en las celdas; =SUMA(A1:A5)… Para traer un Excel, adjúntalo con el clip'); return; }
    if (b.id === 'ntLasso') { lasso = !lasso; eraser = false; if (lasso) { sel = new Set(); markSel(); flash('Rodea lo que quieras seleccionar'); } syncTools(); return; }
    if (b.id === 'ntCopy') { copySel(false); hideMenu(); return; }
    if (b.id === 'ntCut') { copySel(true); return; }
    if (b.id === 'ntPaste') { pasteSystem(caretW || lastW || centerW()); return; }
    if (b.id === 'ntUndo') undo();
    if (b.id === 'ntRedo') redoF();
    if (b.id === 'ntTrash') delSel();
    syncTools();
  };
  $('#ntTools').addEventListener('click', onTool); $('#ntSideTools').addEventListener('click', onTool);
  $('#ntFile').onchange = e => { attach([...e.target.files]); e.target.value = ''; };
  mountClase();
  $('#ntZoom').onclick = resetCam;
  $('#ntDots').onclick = toggleDots;
  $('#ntLib').onclick = e => { if (!plainClick(e)) return; e.preventDefault(); openLib(); }; $('#ntLibClose').onclick = closeLib; $('.nt-lib .scrim', el).onclick = closeLib;

  $('#ntTitle').addEventListener('input', e => { cur.meta.title = e.target.value; cur.meta.titleManual = !!e.target.value.trim(); if (!cur.meta.titleManual) autoTitle(); dirty(); });
  $('#ntTitle').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  $('#ntTabs').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'ntAddTab') { const t = { id: gid(), name: 'Hoja ' + (cur.meta.tabs.length + 1) }; cur.meta.tabs.push(t); cur.doc.tabs[t.id] = []; switchTab(t.id); dirty(); return; }
    if (b.dataset.tab && b.dataset.tab !== cur.tab) switchTab(b.dataset.tab);
  });
  $('#ntTabs').addEventListener('dblclick', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return; const t = cur.meta.tabs.find(x => x.id === b.dataset.tab);
    const i = document.createElement('input'); i.className = 'tabin'; i.value = t.name; b.replaceWith(i); i.focus(); i.select();
    let done = false; const fin = ok => { if (done) return; done = true; const v = i.value.trim();
      if (ok && !v && cur.meta.tabs.length > 1) { cur.meta.tabs = cur.meta.tabs.filter(x => x !== t); delete cur.doc.tabs[t.id]; if (cur.tab === t.id) cur.tab = cur.meta.tabs[0].id; renderItems(); dirty(); flash('Pestaña eliminada · Ctrl+Z no la recupera'); }
      else if (ok && v && v !== t.name) { t.name = v; dirty(); }
      renderTabs(); };
    i.onkeydown = ev => { if (ev.key === 'Enter') fin(true); if (ev.key === 'Escape') fin(false); }; i.onblur = () => fin(true);
  });
  function switchTab(id) { if (editing()) document.activeElement.blur(); cur.tab = id; hist = []; redo = []; sel = new Set(); hideMenu(); hideCaret(); resetCam(); renderTabs(); renderItems(); }

  $('#ntTagBtn').onclick = e => { e.stopPropagation(); $('#ntTagPop').hidden ? openTagPop() : ($('#ntTagPop').hidden = true); };
  document.addEventListener('pointerdown', e => { const p = $('#ntTagPop'); if (p && !p.hidden && !e.target.closest('#ntTagPop') && !e.target.closest('#ntTagBtn')) p.hidden = true; });
  $('#ntTagPop').addEventListener('click', e => {
    const pin = e.target.closest('[data-pin]'); if (pin) { e.stopPropagation(); const id = pin.dataset.pin, f = favTags(); setFav(f.includes(id) ? f.filter(x => x !== id) : [...f, id]); renderChips(); tagList(); return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tg) { cur.autoTag = true; const id = b.dataset.tg, a = cur.meta.tags; cur.meta.tags = a.includes(id) ? a.filter(x => x !== id) : [...a, id]; renderChips(); dirty(); const typed = !!$('#ntTName').value; $('#ntTName').value = ''; renderTagPop(); if (typed) $('#ntTName').focus({ preventScroll: true }); }
    if (b.dataset.c) { $('#ntTagPop').dataset.color = b.dataset.c; renderTagPop(); $('#ntTName')?.focus({ preventScroll: true }); }
  });
  $('#ntTagPop').addEventListener('input', e => { if (e.target.id === 'ntTName') tagList(); });
  $('#ntTagPop').addEventListener('submit', e => {
    e.preventDefault(); const nombre = $('#ntTName').value.trim(), color = $('#ntTagPop').dataset.color;
    if (!nombre) return renderTagPop('Escribe un nombre');
    const ya = tags.list(SYS).find(t => tnorm(t.nombre) === tnorm(nombre));
    if (ya) { cur.autoTag = true; if (!cur.meta.tags.includes(ya.id)) { cur.meta.tags.push(ya.id); renderChips(); dirty(); } $('#ntTName').value = ''; return renderTagPop(); } // ya existe: Intro la marca
    if (tags.usedColors(SYS).has(color.toLowerCase())) return renderTagPop('Ese color ya lo usa otra área');
    cur.autoTag = true; const t = tags.add(SYS, nombre, color); cur.meta.tags.push(t.id); $('#ntTagPop').dataset.color = pickColor(SYS); renderChips(); dirty(); $('#ntTName').value = ''; renderTagPop();
  });
  $('#ntShare').onclick = () => { const p = $('#ntSharePop'); if (!p.hidden) { p.hidden = true; return; } openShare(); };
  $('#ntSharePop').addEventListener('change', e => { const c = e.target.closest('[data-sh-email]'); if (!c) return; const set = new Set((cur.meta.shared || []).map(lc)); c.checked ? set.add(c.dataset.shEmail) : set.delete(c.dataset.shEmail); cur.meta.shared = [...set]; cur.meta.hiddenFor = (cur.meta.hiddenFor || []).filter(x => !set.has(x)); dirty(); saveNow(); paintShare(); flash(c.checked ? 'Compartida con ' + c.dataset.shEmail : 'Ya no se comparte con ' + c.dataset.shEmail); });
  $('#ntSharePop').addEventListener('click', e => { if (e.target.closest('[data-sh=leave]')) { removeNote(cur.meta); $('#ntSharePop').hidden = true; cur.saved = false; newNote(); flash('Quitada de tus notas (la otra persona la conserva)'); } });
  document.addEventListener('pointerdown', e => { const p = $('#ntSharePop'); if (p && !p.hidden && !e.target.closest('#ntSharePop,#ntShare')) p.hidden = true; }, true);
  $('#ntChips').addEventListener('click', e => { const f = e.target.closest('[data-fav]'); if (f) { cur.autoTag = true; if (!cur.meta.tags.includes(f.dataset.fav)) cur.meta.tags.push(f.dataset.fav); renderChips(); dirty(); return; } const b = e.target.closest('[data-rm]'); if (!b) return; cur.meta.tags = cur.meta.tags.filter(x => x !== b.dataset.rm); renderChips(); dirty(); });

  document.addEventListener('paste', e => {
    if (!active() || editing() || e.target.closest?.('input,textarea,.xl,[contenteditable="true"]') || !$('#ntLibPanel').hidden) return;
    const fs = [...e.clipboardData.files], t = e.clipboardData.getData('text/plain'), h = e.clipboardData.getData('text/html');
    if (!fs.length && !t && !h) { if (clip?.items) { e.preventDefault(); pasteClip(caretW || lastW); } return; }
    e.preventDefault(); const w = caretW || lastW;
    isOwnClip(fs, t).then(own => own ? pasteClip(w) : dropIn(w || centerW(), { files: fs, html: h, text: t }));
  });
  document.addEventListener('keydown', e => {
    if (!active()) return;
    if (e.key === ' ' && !editing() && !e.target.closest('input') && !caretW) space = true;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#ntLibPanel').hidden ? openLib() : closeLib(); return; }
    if (pager && !editing() && ['ArrowRight', 'ArrowDown', 'PageDown', 'ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); pagerGo(pager.k + (['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key) ? 1 : -1)); return; }
    if (e.key === 'Escape' && pager) { pagerOff(); return; }
    if (e.key === 'Escape') { if (gapArmed != null) { gapArmed = null; const l = $('.nt-gapline', root); if (l) l.hidden = true; } hideCaret(); eraser = false; syncTools(); if (!$('#ntTagPop').hidden) { $('#ntTagPop').hidden = true; return; } if (!$('#ntLibPanel').hidden) { closeLib(); return; } if (editing()) document.activeElement.blur(); if (lasso) { lasso = false; syncTools(); } sel = new Set(); markSel(); hideMenu(); return; }
    if (!$('#ntLibPanel').hidden || editing() || e.target.closest('input,textarea,select,[contenteditable=true],[contenteditable=plaintext-only],.tbl,.xl')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); selectAll(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && sel.size) { e.preventDefault(); dupSel(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redoF() : undo(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { e.preventDefault(); delSel(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 'x') && sel.size) { e.preventDefault(); copySel(e.key.toLowerCase() === 'x'); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.key === ' ' && !caretW)) { e.preventDefault(); addText(caretW || lastW || centerW(), e.key); }
  });
  document.addEventListener('keyup', e => { if (e.key === ' ') space = false; });
  addEventListener('pagehide', () => { flushXlsx(); saveNow(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { flushXlsx(); saveNow(); } });

  on('change', d => { if (d.col !== 'notas') return; if (cur && planSig) paint411().catch(() => {}); if (pendingId && col.index.get(pendingId) && (!cur || !cur.saved)) { const id = pendingId; pendingId = null; openNote(id); } if (!$('#ntLibPanel').hidden) table.render(); });
  on('cfg', d => { if (d.col === 'notas') table.render(); });
  on('tags', () => { if (cur) renderChips(); if (!$('#ntLibPanel').hidden) table.render(); });
  on('ui', d => { if (d?.key === 'notas-fijas' && cur) renderChips(); });
  on('remote', async d => { if (d.col === 'notas' && cur && cur.meta.id === d.id && !editing() && !document.activeElement?.closest?.('.xl,.tbl') && !xlT.size) { const m = col.index.get(d.id), doc = await col.load(d.id); if (doc) { cur.meta = clone(m); cur.doc = clone(doc); cur.doc.tabs = cur.doc.tabs || {}; m.tabs.forEach(t => { cur.doc.tabs[t.id] = cur.doc.tabs[t.id] || []; }); if (!cur.doc.tabs[cur.tab]) cur.tab = m.tabs[0].id; cur.sig = noteSig(cur); renderNote(); } } });
  on('file', d => { const u = urlCache.get(d.localId); if (u) urlCache.set(d.id, u); });
  if (opts.lib) openLib();
}
let isActive = () => true;
function active() { return isActive(); }
// Vista previa de una hoja (One Thing): trazos y textos de la primera hoja de la nota, en las mismas coordenadas que la plantilla
export async function hojaPreview(id) {
  if (cur?.meta.id === id) saveNow();
  await col.init(); const m = col.index.get(id); if (!m || m.deleted) return '';
  const doc = cur?.meta.id === id ? cur.doc : await col.load(id); if (!doc) return '';
  const a = doc.tabs?.[m.tabs[0]?.id] || [];
  const paths = a.filter(i => i.t === 's').map(s => { const c = penColor(s.c), st = s.v === 2 || s.k === 'pencil' ? `fill="${s.k === 'pencil' ? pencilColor(s) : c}"` : `fill="none" stroke="${s.k === 'mark' && s.c === 'ink' ? '#FFC53D' : c}" stroke-width="${s.w}" stroke-opacity="${s.k === 'mark' ? .4 : 1}" stroke-linecap="round" stroke-linejoin="round"`; return `<path ${st} d="${strokeD(s)}"/>`; }).join('');
  const texts = a.filter(i => i.t === 'x' && String(i.s || '').trim()).map(i => `<foreignObject x="${i.x}" y="${i.y}" width="${i.mw || 700}" height="${Math.ceil(textH(i.s) * (i.lh ? i.lh / (TXT * 1.35) : 1) + 24)}"><div xmlns="http://www.w3.org/1999/xhtml" class="nt-pvtx${i.kb ? ' kb' : ''}" style="font-size:${i.fs || TXT}px${i.lh ? ';line-height:' + i.lh + 'px' : ''}${i.c && i.c !== 'ink' ? ';color:' + penCss(i.c) : ''}">${esc(i.s).replace(/\n/g, '<br/>')}</div></foreignObject>`).join('');
  return paths + texts;
}
export function setActiveCheck(fn) { isActive = fn; }
export function enter() { closeLib(); newNote(); }
// #notas/nueva → nota en blanco · #notas/todas → biblioteca · #notas/<id> → esa nota
let pendingId = null;
export function route(sub) {
  if (sub === 'nueva') return enter();
  if (sub === 'todas') return openLib();
  if (sub === 'compartido') return takeShared();
  if (sub === 'compartido/error') { history.replaceState(null, '', '#notas'); enter(); flash('No he podido recibir lo compartido (¿archivo demasiado grande?). Prueba otra vez o adjúntalo con el clip.'); return; }
  if (col.index.get(sub)) { pendingId = null; return openNote(sub); }
  pendingId = sub; // aún no ha llegado de la nube: se abre en cuanto llegue
}
export function leave() { flushXlsx(); saveNow(); hideMenu(); if (cur?.saved) { clearTimeout(hwT); transcribe(cur); } }

/* =================== grabar clase / webconferencia (Français A1) ===================
   Ordenador (Chrome): «Grabar clase» graba el audio de la pestaña elegida + el micrófono.
   iPad y móvil: «Importar grabación» (vídeo de la grabación de pantalla o un audio).
   El audio va a Drive «06 PABE OS/Notas/Français A1/», Whisper lo transcribe y Claude prepara la nota de la clase. */
const FR = 'fr', FR_AREA = 'Français A1', FR_DIR = ['Notas', 'Français A1'];
const FR_TAGS = ['vocabulaire', 'grammaire', 'conjugaison', 'prononciation', 'expressions', 'devoirs', 'à réviser', 'examen'];
const FR_PROP = 'p_fr', FR_CAL_PROP = 'p_frcal';
const JOB = 'clase:job', BK = 'clase:rec';
let clRec = null, clBusy = false, clEv = { cal: null, events: [], pick: '' }, clFile = null, clRange = null, wake = null;
const pad2 = n => String(n).padStart(2, '0');
const isoLocal = d => { d = new Date(d); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const hm = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const lessonTitle = (n, date) => `Leçon ${pad2(+n || 1)} – ${date}`;
function nextLesson() {
  const nums = col.list().map(m => +(/^le[çc]on\s+(\d+)/i.exec(m.title || '')?.[1] || 0));
  return Math.max(0, ...nums) + 1;
}
const evNum = e => +(/(?:le[çc]on|lecci[oó]n|clase|cours|s[ée]ance)\s*n?[º°.]?\s*(\d+)/i.exec(e?.summary || '')?.[1] || 0);
async function wakeOn() { try { wake = await navigator.wakeLock?.request('screen'); } catch (e) {} }
function wakeOff() { try { wake?.release(); } catch (e) {} wake = null; }

// Sistema de etiquetas «Français» y sus columnas en la biblioteca (se crean la primera vez que se usa)
function ensureFrench() {
  tags.system(FR, 'Français');
  for (const n of FR_TAGS) if (!tags.list(FR).some(t => nrm(t.nombre) === nrm(n))) tags.add(FR, n, pickColor(FR));
  const cus = col.cfg?.props || [], add = [];
  if (!cus.some(c => c.id === FR_PROP)) add.push({ id: FR_PROP, nombre: 'Français', tipo: 'tags', sistema: FR });
  if (!cus.some(c => c.id === FR_CAL_PROP)) add.push({ id: FR_CAL_PROP, nombre: 'Clase (calendario)', tipo: 'url' });
  if (add.length) col.setCfg({ ...(col.cfg || {}), props: [...cus, ...add] });
}
// Área de las clases: si ya existe «Francés A1» o «Français A1» se usa esa (no se duplica)
function frArea() { const t = tags.list(SYS).find(x => /^franc(e|ai)s\s*a1$/.test(nrm(x.nombre))); return t ? [t.id] : areaIds([FR_AREA]); }
const frIds = names => (names || []).map(n => tags.list(FR).find(t => nrm(t.nombre) === nrm(n))?.id).filter(Boolean);

/* ---------- panel ---------- */
const GR_DIR = ['Notas', 'Grabaciones'];
const isClase = t => (t || 'clase de francés') === 'clase de francés';
const ek = e => e._cal.id + '|' + e.id;
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const safeName = t => String(t).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80);
const lastTipo = () => { try { return localStorage.getItem('pabe:recTipo'); } catch (e) { return null; } };
let clTipo = null; // tipo elegido a mano en el panel (si no, lo decide el evento del calendario)
function evInfo(e) {
  if (!e) return null;
  return { id: e.id, cal: e._cal?.id || null, calName: e._cal?.nombre || '', fr: !!e._cal?.fr, summary: e.summary || '', start: CL.evStart(e), end: CL.evEnd(e), link: e.htmlLink || '', meet: CL.meetLink(e), description: e.description || '', priv: e.extendedProperties?.private || {},
    people: (e.attendees || []).filter(a => !a.self && !a.resource).map(a => a.displayName || a.email).filter(Boolean).slice(0, 30) };
}
function tipoOf(ev) {
  if (!ev) return 'reunión de trabajo';
  const s = nrm(ev.summary);
  if (ev.fr || /franc(ai|e)s|lecon|cours de/.test(s)) return 'clase de francés';
  if (/llamada|telefon|call\b/.test(s)) return 'llamada telefónica';
  if (/charla|webinar|ponencia|conferencia|seminario|jornada/.test(s)) return 'charla';
  return 'reunión de trabajo';
}
// El evento que coincide con la grabación (solapado o empezando a menos de 30 min)
function nearEvent(events, from, to) {
  const ev = CL.bestEvent(events.filter(e => e.start?.dateTime), from, to); if (!ev) return null;
  const ov = Math.min(to, CL.evEnd(ev)) - Math.max(from, CL.evStart(ev));
  return ov > 0 || Math.abs(CL.evStart(ev) - from) < 30 * 60e3 ? ev : null;
}
const mtgTitle = (ev, tipo, date) => `${safeName(ev?.summary || cap(tipo))} – ${date}`;
function clPanelHtml() {
  const rec = CL.canRecord(), mob = !rec, tipo = clTipo || lastTipo() || 'reunión de trabajo';
  const notif = rec && 'Notification' in window && Notification.permission === 'default';
  return `<div class="cl-h"><b>Grabar clase o reunión</b><button class="ico" data-cl="close" aria-label="Cerrar">×</button></div>
  <div class="cl-row"><label>Tipo<select id="clTipo">${GR_TIPOS.filter(t => t !== 'otro').map(t => `<option value="${esc(t)}" ${t === tipo ? 'selected' : ''}>${esc(cap(t))}</option>`).join('')}</select></label><label>Fecha<input id="clDate" type="date" value="${isoLocal(Date.now())}"></label></div>
  <div class="cl-row" id="clNumRow" ${isClase(tipo) ? '' : 'hidden'}><label>Leçon<input id="clNum" inputmode="numeric" value="${nextLesson()}"></label></div>
  <div class="cl-ev" id="clEvBox"></div>
  <div class="cl-warn" id="clKey" hidden></div>
  ${clFile ? `<div class="cl-file"><span class="fic">${esc((clFile.name.split('.').pop() || '').slice(0, 4))}</span><span>${esc(clFile.name)}<small>${size(clFile.size)}</small></span></div><button class="btn cl-big" data-cl="go">Transcribir y crear la nota</button><button class="cl-link" data-cl="other">Elegir otro archivo</button>`
    : `${rec ? `<button class="btn cl-big cl-recb" data-cl="rec"><i></i>Grabar</button><p class="cl-hint">Elige la pestaña de la reunión o la clase (Meet, Zoom o Teams en Chrome) y marca <b>«Compartir también el audio de la pestaña»</b>. Tu micrófono también se graba. Puedes seguir usando PABE mientras tanto.</p>` : ''}
  <label class="btn cl-big ${rec ? 'cl-sec' : ''}">Importar grabación<input type="file" id="clFileIn" accept="audio/*,video/*,.m4a,.mov,.mp4,.webm,.mp3,.wav" hidden></label>
  <p class="cl-hint">${mob ? 'En el iPad o el móvil: graba con la <b>Grabación de pantalla</b> (mantén pulsado el botón y activa el micrófono) y luego elige aquí el vídeo, o un audio de Notas de voz. Las llamadas y reuniones presenciales, mejor con el Plaud: llegan solas.' : 'O elige un vídeo o audio ya grabado.'}</p>
  ${rec ? `<p class="cl-hint">Cuando empieza una reunión de tu calendario con enlace de Meet, Zoom o Teams, PABE te pregunta si la grabas.${notif ? ' <button class="cl-link" data-cl="notif">Avisarme también con una notificación</button>' : ''}</p>` : ''}`}`;
}
async function openClase() {
  if (clRec) { flash('Ya se está grabando'); return; }
  if (clBusy) { flash('Se está preparando la nota de la grabación anterior'); return; }
  const p = $('#clPanel'); p.innerHTML = clPanelHtml(); p.hidden = false;
  clRange = clFile ? clRange : { from: Date.now(), to: Date.now() + 3600e3 };
  if (clFile) $('#clDate').value = isoLocal(clRange.to);
  loadEvents(); checkKey();
}
function closeClase() { $('#clPanel').hidden = true; clTipo = null; }
function setTipo(t) { const s = $('#clTipo'); if (s) s.value = t; const r = $('#clNumRow'); if (r) r.hidden = !isClase(t); }
async function checkKey() {
  const k = await agente.openaiKey(), box = $('#clKey'); if (!box) return;
  box.hidden = !!k;
  if (!k) box.innerHTML = `Falta la clave de OpenAI (Whisper) para transcribir. <button class="cl-link" data-cl="key">Añadirla en ajustes</button><br><small>Puedes seguir igualmente: el audio se guarda y la nota se crea cuando añadas la clave.</small>`;
}
async function loadEvents() {
  const box = $('#clEvBox'); if (!box) return;
  const day = $('#clDate').value;
  box.innerHTML = '<span class="mut">Buscando en tu calendario…</span>';
  try { clEv = { ...(await CL.dayEvents(day)), pick: '' }; } catch (e) { clEv = { events: [], pick: '' }; }
  if (!$('#clEvBox') || $('#clDate').value !== day) return;
  if (!gcalReady()) { box.innerHTML = '<span class="mut">Conecta Google para vincular la nota al calendario.</span>'; return; }
  const pool = clTipo && isClase(clTipo) && clEv.events.some(e => e._cal.fr) ? clEv.events.filter(e => e._cal.fr) : clEv.events;
  const best = nearEvent(pool, clRange.from, clRange.to); clEv.pick = best ? ek(best) : '';
  const evs = clEv.events.filter(e => e.start?.dateTime);
  box.innerHTML = evs.length ? `<label>Evento del calendario<select id="clEvSel"><option value="">Sin vincular</option>${evs.map(e => `<option value="${esc(ek(e))}" ${ek(e) === clEv.pick ? 'selected' : ''}>${hm(CL.evStart(e))}–${hm(CL.evEnd(e))} · ${esc(e.summary || 'Sin título')}${e._cal.nombre ? ' · ' + esc(e._cal.nombre) : ''}</option>`).join('')}</select></label>` : '<span class="mut">No hay eventos en tu calendario ese día: la nota no se vinculará.</span>';
  pickedEvent(best);
}
// Al elegir un evento, el tipo (y la lección) salen de él, salvo que se haya cambiado el tipo a mano
function pickedEvent(e) {
  if (!clTipo && e) setTipo(tipoOf(evInfo(e)));
  const n = evNum(e); if (n && $('#clNum')) $('#clNum').value = n;
}
const gcalReady = () => gcal.ready;
function panelJob() {
  const date = $('#clDate')?.value || isoLocal(Date.now()), tipo = $('#clTipo')?.value || 'reunión de trabajo';
  const sel = $('#clEvSel') ? $('#clEvSel').value : clEv.pick, ev = evInfo(clEv.events.find(e => ek(e) === sel));
  const num = isClase(tipo) ? (+($('#clNum')?.value || nextLesson()) || nextLesson()) : 0;
  try { localStorage.setItem('pabe:recTipo', tipo); } catch (e) {}
  return { id: gid(), tipo, num, date, title: isClase(tipo) ? lessonTitle(num, date) : mtgTitle(ev, tipo, date), cal: ev ? ev.cal : null, ev };
}
// Trabajo de grabación para un evento concreto (aviso del calendario)
function eventJob(e) {
  const ev = evInfo(e), tipo = tipoOf(ev), date = isoLocal(ev.start), num = isClase(tipo) ? (evNum(e) || nextLesson()) : 0;
  return { id: gid(), tipo, num, date, title: isClase(tipo) ? lessonTitle(num, date) : mtgTitle(ev, tipo, date), cal: ev.cal, ev, fixed: true };
}

/* ---------- barra de estado (grabando / preparando) ---------- */
function pill(html) { const p = $('#clPill'); if (!p) return; p.hidden = !html; if (html) p.innerHTML = html; }
let tickT = null;
function recPill() {
  clearInterval(tickT);
  const what = isClase(clRec?.job?.tipo) ? 'clase' : (clRec?.job?.ev?.summary ? '«' + clRec.job.ev.summary.slice(0, 40) + '»' : '');
  const draw = () => { if (!clRec) return clearInterval(tickT); const lv = clRec.level(); pill(`<span class="cl-dot" style="--lv:${Math.min(1, lv * 3).toFixed(2)}"></span><b>Grabando ${esc(what)}</b><span class="cl-t">${CL.clock(clRec.secs)}</span><button class="btn" data-cl="stop">Detener</button>`); };
  draw(); tickT = setInterval(draw, 500);
}
function stepPill(t, extra = '') { pill(`<span class="cl-spin"></span><span>${esc(t)}</span>${extra}`); }

/* ---------- grabar ---------- */
async function startRec(job) {
  job = { ...(job || panelJob()), fuente: 'PABE · grabación' }; closeClase();
  try {
    clRec = await CL.startRecording({
      onWarn: t => flash(t),
      onEnd: () => { if (clRec) stopRec(); }, // dejaste de compartir la pestaña desde Chrome
      onBackup: (b, started) => kv.set(BK, { blob: b, started, job }).catch(() => {}),
    });
  } catch (e) {
    clRec = null;
    if (e.code === 'sin-audio') flash('No se compartió audio ni hay micrófono: no se puede grabar.');
    else if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') flash('No se pudo empezar a grabar: ' + (e.message || e));
    return;
  }
  $('#ntClase')?.classList.add('rec'); // rojo solo mientras graba
  clRec.job = job; clRange = { from: clRec.started, to: clRec.started };
  window.addEventListener('beforeunload', recGuard);
  recPill();
}
const recGuard = e => { e.preventDefault(); e.returnValue = ''; };
async function stopRec() {
  const r = clRec; if (!r || r.stopping) return; r.stopping = true; $('#ntClase')?.classList.remove('rec');
  clearInterval(tickT); stepPill('Cerrando la grabación…');
  const blob = await r.stop(); clRec = null; window.removeEventListener('beforeunload', recGuard);
  const job = { ...r.job, from: r.started, to: Date.now() };
  // el evento se vuelve a elegir con la hora real de la grabación
  if (job.cal && !job.fixed) { try { const { events } = await CL.dayEvents(job.date); const ev = nearEvent(events.filter(e => e._cal.id === job.cal), job.from, job.to); if (ev) { job.ev = evInfo(ev); if (!isClase(job.tipo)) job.title = mtgTitle(job.ev, job.tipo, job.date); } } catch (e) {} }
  const file = new File([blob], job.title + '.' + CL.extOf(blob.type), { type: blob.type });
  // la copia de seguridad solo se borra cuando el audio ya está guardado (si no, se puede recuperar al volver)
  if (await processFile(file, job)) kv.del(BK).catch(() => {});
}

/* ---------- procesar: guardar audio → transcribir → nota ---------- */
// Devuelve true en cuanto el audio queda guardado (en el dispositivo y en cola para Drive)
async function processFile(file, job, rt) {
  let saved = false;
  clBusy = true; wakeOn();
  try {
    let prep;
    try { stepPill('Preparando el audio…'); prep = await CL.prepareAudio(file, t => stepPill(t)); }
    catch (e) {
      if (e.code !== 'realtime') throw e;
      clBusy = false; wakeOff();
      pill(`<span>Este vídeo es demasiado grande para extraer el audio de golpe en este dispositivo. Puedo escucharlo en tiempo real (tarda lo que dura la grabación; deja PABE abierto y la pantalla encendida).</span><button class="btn" data-cl="rt">Empezar</button><button class="cl-link" data-cl="cancel">Cancelar</button>`);
      clRt = { file, job }; return;
    }
    if (rt) prep.save = file;
    const ext = prep.saveExt || (file.name.split('.').pop() || CL.extOf(file.type)).toLowerCase();
    const audio = new File([prep.save], job.title + '.' + ext, { type: prep.save.type || file.type });
    stepPill('Guardando el audio en Drive…');
    job.audio = await files.add('notas', audio, isClase(job.tipo) ? FR_DIR : GR_DIR); job.dur = prep.duration || 0;
    if (!job.from) { job.to = file.lastModified || Date.now(); job.from = job.to - (job.dur || 3600) * 1000; }
    await kv.set(JOB, job); saved = true; syncNow();
    await runJob(job, prep.chunks);
  } catch (e) { console.error(e); if (!saved) pill(`<span>No se pudo preparar el audio: ${esc(e.message || e)}</span><button class="cl-link" data-cl="dismiss">Cerrar</button>`); }
  finally { clBusy = false; wakeOff(); }
  return saved;
}
let clRt = null;
function startRealtime() {
  const { file, job } = clRt; clRt = null;
  const p = CL.realtimeExtract(file, (t, d) => stepPill(`Escuchando la grabación… ${CL.clock(t)} de ${CL.clock(d || 0)}`, '<button class="cl-link" data-cl="rtstop">Cancelar</button>'));
  clRtP = p; wakeOn();
  p.then(b => { clRtP = null; if (b.size < 2000) throw new Error('vacío'); return processFile(new File([b], job.title + '.' + CL.extOf(b.type), { type: b.type }), job, true); })
    .catch(e => { clRtP = null; wakeOff(); if (e.code === 'cancel') { pill(''); flash('Cancelado: no se ha creado ninguna nota'); return; } pill(`<span>No se pudo escuchar la grabación (${esc(e.message || e)}).</span><button class="cl-link" data-cl="dismiss">Cerrar</button>`); });
}
let clRtP = null;
async function runJob(job, chunks) {
  clBusy = true; wakeOn();
  try {
    if (!job.transcript) {
      const key = await agente.openaiKey();
      if (!key) { pillRetry(job, 'El audio está guardado. Falta la clave de OpenAI (Whisper) para transcribir.', true); return; }
      if (!chunks) { stepPill('Recuperando el audio…'); const u = await files.url(job.audio.id); if (!u) throw new Error('No encuentro el audio guardado'); const b = await (await fetch(u)).blob(); chunks = (await CL.prepareAudio(new File([b], job.audio.n, { type: b.type || job.audio.mime }), t => stepPill(t))).chunks; }
      try { job.transcript = await CL.transcribe(chunks, key, t => stepPill(t), { lang: isClase(job.tipo) ? 'fr' : 'es-auto' }); }
      catch (e) { pillRetry(job, CL.whisperError(e)); return; }
      await kv.set(JOB, job);
    }
    if (!job.ai) {
      stepPill(isClase(job.tipo) ? 'Preparando la nota de la clase…' : 'Preparando la nota…');
      if (!(await agente.ensureKey())) { pillRetry(job, 'Transcripción lista. Falta la clave de Claude para preparar la nota.', true); return; }
      try { job.ai = isClase(job.tipo) ? await classSummary(job) : await grSummary(job.transcript.text, job.title, jobContext(job)); } catch (e) { console.error(e); pillRetry(job, 'Claude no pudo preparar la nota (' + (e.message || e) + ').'); return; }
      await kv.set(JOB, job);
    }
    stepPill('Creando la nota…');
    const id = isClase(job.tipo) ? await createClassNote(job) : await createMeetingNote(job);
    await kv.del(JOB);
    const here = active() && (!cur || !cur.saved || isBlank());
    pill(''); // sin aviso: la grabación queda en Notas › Grabaciones
    if (here) { await openNote(id); setTimeout(() => { if ($('#clPill')?.textContent.includes(job.title)) pill(''); }, 8000); }
  } catch (e) { console.error(e); pillRetry(job, 'Algo falló: ' + (e.message || e)); }
  finally { clBusy = false; wakeOff(); }
}
function pillRetry(job, msg, key) {
  pill(`<span>${esc(msg)}</span>${key ? '<button class="cl-link" data-cl="key">Ajustes</button>' : ''}<button class="btn" data-cl="retry">Reintentar</button><button class="cl-link" data-cl="drop">Descartar</button>`);
}

/* ---------- Claude: de la transcripción a la nota ---------- */
const AI_SYS = `Eres el profesor particular de francés de Patrick, hispanohablante (vive en San Sebastián) que estudia francés nivel A1 en clases online. Recibes la transcripción automática (Whisper, con marcas de tiempo) de una clase: mezcla francés y español, puede tener errores de reconocimiento; corrígelos con sentido común y no inventes contenidos que no se trataron.
Devuelve SOLO un objeto JSON válido (sin texto alrededor ni bloques de código) con esta forma:
{"tema": "tema de la clase, corto, en francés",
 "resume": "resumen de la clase en español, 4–8 frases, con los términos franceses entre comillas",
 "vocabulaire": [{"fr": "palabra o expresión en francés (con artículo si es sustantivo)", "es": "traducción", "exemple": "frase de ejemplo sencilla en francés"}],
 "grammaire": ["cada punto de gramática o conjugación explicado en español, con ejemplos en francés; para verbos, la conjugación completa en una línea: je suis, tu es, il/elle est…"],
 "phrases": [{"fr": "frase útil en francés", "es": "traducción"}],
 "devoirs": ["deberes que mandó el profesor (vacío si no hubo)"],
 "questions": ["dudas que quedaron poco claras o errores repetidos de Patrick, como preguntas para el profesor en francés sencillo, con la traducción entre paréntesis"],
 "etiquetas": ["de esta lista, las que apliquen: ${FR_TAGS.join(', ')}"]}
Reglas de etiquetas: vocabulaire si se trabajó vocabulario; grammaire si hubo gramática; conjugaison si se conjugaron verbos; prononciation si se practicó pronunciación; expressions si hubo expresiones o frases hechas; devoirs si hay deberes; à réviser si hay puntos difíciles o dudas; examen si se habló de un examen o prueba.
Incluye todo el vocabulario nuevo de la clase (normalmente 10–40 entradas).`;
async function classSummary(job) {
  const tx = job.transcript.text.length > 150000 ? job.transcript.text.slice(0, 150000) : job.transcript.text;
  const out = await agente.once({ system: AI_SYS, max_tokens: 12000, tipo: 'Resumen de clases', content: `Clase: ${job.title}${job.ev ? ' (' + job.ev.summary + ')' : ''}. Duración: ${CL.clock(job.dur || 0)}.\n\nTRANSCRIPCIÓN:\n${tx}` });
  const m = out.match(/\{[\s\S]*\}/); if (!m) throw new Error('respuesta sin JSON');
  const j = JSON.parse(m[0]);
  const arr = x => Array.isArray(x) ? x : x ? [x] : [];
  return { tema: String(j.tema || ''), resume: String(j.resume || ''), vocabulaire: arr(j.vocabulaire).filter(v => v && v.fr), grammaire: arr(j.grammaire).map(String), phrases: arr(j.phrases).filter(p => p && p.fr), devoirs: arr(j.devoirs).map(String).filter(Boolean), questions: arr(j.questions).map(String).filter(Boolean), etiquetas: arr(j.etiquetas).map(String) };
}

/* ---------- crear la nota ---------- */
function textH(s, cpl = 78) { return String(s).split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / cpl)), 0) * TXT * 1.35 + 8; }
async function createClassNote(job) {
  ensureFrench(); ensureGrab();
  const a = job.ai, t1 = gid(), t2 = gid(), it1 = [], it2 = [], X = 80, MW = 760;
  const txtFile = new File([`${job.title}${job.ev ? ' · ' + job.ev.summary : ''}\nDuración: ${CL.clock(job.dur || 0)}\n\n${job.transcript.text}\n`], job.title + ' – transcription.txt', { type: 'text/plain' });
  const txtRef = await files.add('notas', txtFile, FR_DIR);
  it1.push({ id: gid(), t: 'f', x: X, y: 40, f: job.audio }, { id: gid(), t: 'f', x: X, y: 104, f: txtRef });
  let y = 190;
  const block = s => { it1.push({ id: gid(), t: 'x', x: X, y: rd(y), s, kb: true, mw: MW }); y += textH(s) + 34; };
  const li = xs => xs.length ? xs.map(x => '• ' + x).join('\n') : '• —';
  block(`RÉSUMÉ${a.tema ? ' · ' + a.tema : ''}\n${a.resume || '—'}`);
  const pES = 'p_' + gid(), pEx = 'p_' + gid();
  it1.push({ id: gid(), t: 'tb', x: X, y: rd(y), w: MW, n: 'Vocabulaire', props: [{ id: pES, nombre: 'Español', tipo: 'text' }, { id: pEx, nombre: 'Exemple', tipo: 'text' }], prefs: { names: { title: 'Français' } },
    rows: a.vocabulaire.map(v => ({ id: gid(), title: String(v.fr), created: Date.now(), valores: { [pES]: String(v.es || ''), [pEx]: String(v.exemple || '') } })) });
  y += 250 + Math.max(1, a.vocabulaire.length) * 52;
  block(`GRAMMAIRE / CONJUGAISON\n${li(a.grammaire)}`);
  block(`PHRASES UTILES\n${li(a.phrases.map(p => p.fr + (p.es ? ' — ' + p.es : '')))}`);
  block(`DEVOIRS\n${li(a.devoirs)}`);
  block(`QUESTIONS POUR LE PROF\n${li(a.questions)}`);
  it2.push({ id: gid(), t: 'x', x: X, y: 40, s: job.transcript.text, kb: true, mw: 900 });
  const m = { id: gid(), title: job.title, titleManual: true, tags: [...frArea(), ...grArea()], tabs: [{ id: t1, name: 'Clase' }, { id: t2, name: 'Transcription' }],
    created: job.from || Date.now(), updated: Date.now(), text: '', files: [], ink: false,
    valores: { ...grVals('clase de francés', job.fuente || 'PABE · grabación'), [FR_PROP]: frIds(a.etiquetas), ...(job.ev?.link ? { [FR_CAL_PROP]: job.ev.link, [GR_CAL_PROP]: job.ev.link } : {}) },
    ...(job.ev ? { evento: { cal: job.cal, id: job.ev.id, titulo: job.ev.summary, inicio: job.ev.start, fin: job.ev.end, link: job.ev.link } } : {}),
    grabacion: { v: 1, tipo: 'clase de francés', fuente: job.fuente || 'PABE · grabación', fecha: new Date(job.from || Date.now()).toISOString(), titulo: a.tema || job.title, resumen: a.resume, puntos: a.grammaire, decisiones: [], tareas: a.devoirs.map(d => ({ tarea: d })), preguntas: a.questions, participantes: [], archivo: { n: job.audio.n, drive: job.audio.id } } };
  const doc = { tabs: { [t1]: it1, [t2]: it2 }, last: { tab: t1, id: it1[2]?.id } };
  m.text = noteText(m, doc);
  m.files = [...it1, ...it2].filter(i => i.f).map(i => ({ ...i.f, tab: t1, item: i.id }));
  await col.put(m, doc);
  if (job.ev && job.cal) { try { await CL.linkEvent({ id: job.cal }, { id: job.ev.id, description: job.ev.description, extendedProperties: { private: job.ev.priv } }, m.id, location.origin + location.pathname + '#notas/' + m.id); } catch (e) { console.warn('vincular evento', e); flash('Nota creada, pero no pude escribir el enlace en el evento del calendario'); } }
  return m.id;
}

function mountClase() {
  const pl = document.createElement('div'); pl.id = 'clPill'; pl.className = 'cl-pill'; pl.hidden = true; document.body.appendChild(pl);
  const onCl = async e => {
    const b = e.target.closest('[data-cl]'); if (!b) return; const a = b.dataset.cl;
    if (a === 'close') closeClase();
    if (a === 'rec') startRec();
    if (a === 'wrec') { const e = wShown; wShown = null; pill(''); if (e) startRec(eventJob(e)); }
    if (a === 'wno') { wShown = null; pill(''); }
    if (a === 'notif') { try { await Notification.requestPermission(); } catch (e) {} b.remove(); }
    if (a === 'stop') stopRec();
    if (a === 'go') { const f = clFile, job = { ...panelJob(), fuente: 'PABE · importada' }; job.from = clRange.from; job.to = clRange.to; clFile = null; closeClase(); processFile(f, job); }
    if (a === 'other') { clFile = null; openClase(); }
    if (a === 'key') { agente.settings('Pega tu clave de OpenAI (Whisper) para transcribir las clases.'); }
    if (a === 'rt') startRealtime();
    if (a === 'rtstop') { clRtP?.cancel(); }
    if (a === 'cancel' || a === 'dismiss') { clRt = null; pill(''); }
    if (a === 'retry') { const j = await kv.get(JOB); if (j) runJob(j); else pill(''); }
    if (a === 'drop') { if (b.dataset.sure) { const j0 = await kv.get(JOB).catch(() => null); await kv.del(JOB); pill(''); flash('Descartada. El audio sigue en Drive, en ' + (isClase(j0?.tipo) ? 'Notas/Français A1.' : 'Notas/Grabaciones.')); } else { b.dataset.sure = '1'; b.textContent = 'Pulsa otra vez para descartar'; } }
    if (a === 'recover') { const r = await kv.get(BK); pill(''); if (r?.blob) { const job = { ...r.job, from: r.started, to: r.started + 1 }; if (await processFile(new File([r.blob], job.title + '.' + CL.extOf(r.blob.type), { type: r.blob.type }), job)) await kv.del(BK); } }
    if (a === 'forget') { await kv.del(BK); pill(''); }
  };
  pl.addEventListener('click', onCl); $('#clPanel').addEventListener('click', onCl);
  $('#clPanel').addEventListener('change', async e => {
    if (e.target.id === 'clDate') loadEvents();
    if (e.target.id === 'clTipo') { clTipo = e.target.value; setTipo(clTipo); }
    if (e.target.id === 'clEvSel') pickedEvent(clEv.events.find(x => ek(x) === e.target.value));
    if (e.target.id === 'clFileIn' && e.target.files[0]) {
      const f = e.target.files[0]; clFile = f;
      const d = await CL.mediaDuration(f).catch(() => 0), end = f.lastModified || Date.now();
      clRange = { from: end - (d || 3600) * 1000, to: end };
      openClase();
    }
  });
  $('#ntClase').onclick = () => $('#clPanel').hidden ? openClase() : closeClase();
  mountPlaud(); mountMeetWatch(); mountShare();
  // al volver: una clase a medio preparar o una grabación que se cortó
  setTimeout(async () => {
    const j = await kv.get(JOB).catch(() => null);
    if (j) { pillRetry(j, `«${j.title}»: la nota quedó a medio preparar (el audio ya está guardado).`); return; }
    const r = await kv.get(BK).catch(() => null);
    if (r?.blob) pill(`<span>Hay una grabación que se cortó (${esc(r.job?.title || '')}).</span><button class="btn" data-cl="recover">Recuperarla</button><button class="cl-link" data-cl="forget">Borrarla</button>`);
  }, 2500);
}

/* =================== grabaciones: área «Grabaciones», tipo y fuente · Plaud ===================
   Todas las grabaciones (clases, reuniones, llamadas, charlas) llevan el área «Grabaciones» y dos columnas de etiquetas:
   «Tipo de grabación» y «Fuente». Cada nota guarda además meta.grabacion (datos estructurados, listos para exportar a IRUSTA).
   Plaud: Zapier deja cada transcripción + resumen en Drive «06 PABE OS/Notas/Grabaciones/Plaud/»; PABE los recoge solo,
   crea la nota y mueve el archivo a «Plaud/Importados». */
const GR_AREA = 'Grabaciones', GR_TIPO = 'gr-tipo', GR_FUENTE = 'gr-fuente', GR_TIPO_PROP = 'p_grtipo', GR_FUENTE_PROP = 'p_grfuente', GR_CAL_PROP = 'p_grcal';
const GR_TIPOS = ['clase de francés', 'reunión de trabajo', 'llamada telefónica', 'charla', 'otro'];
const GR_FUENTES = ['PABE · grabación', 'PABE · importada', 'Plaud', 'Cube ACR'];
function ensureGrab() {
  tags.system(GR_TIPO, 'Tipo de grabación'); tags.system(GR_FUENTE, 'Fuente de grabación');
  for (const [s, list] of [[GR_TIPO, GR_TIPOS], [GR_FUENTE, GR_FUENTES]]) for (const n of list) if (!tags.list(s).some(t => nrm(t.nombre) === nrm(n))) tags.add(s, n, pickColor(s));
  const cus = col.cfg?.props || [], add = [];
  if (!cus.some(c => c.id === GR_TIPO_PROP)) add.push({ id: GR_TIPO_PROP, nombre: 'Tipo de grabación', tipo: 'tags', sistema: GR_TIPO });
  if (!cus.some(c => c.id === GR_FUENTE_PROP)) add.push({ id: GR_FUENTE_PROP, nombre: 'Fuente', tipo: 'tags', sistema: GR_FUENTE });
  if (!cus.some(c => c.id === GR_CAL_PROP)) add.push({ id: GR_CAL_PROP, nombre: 'Evento (calendario)', tipo: 'url' });
  if (add.length) col.setCfg({ ...(col.cfg || {}), props: [...cus, ...add] });
}
const grTag = (sys, n) => { const t = tags.list(sys).find(x => nrm(x.nombre) === nrm(n)) || tags.add(sys, n, pickColor(sys)); return t.id; };
const grVals = (tipo, fuente) => ({ [GR_TIPO_PROP]: [grTag(GR_TIPO, GR_TIPOS.includes(tipo) ? tipo : 'otro')], [GR_FUENTE_PROP]: [grTag(GR_FUENTE, fuente)] });
const grArea = () => areaIds([GR_AREA]);
// grabaciones (llamadas, reuniones, charlas, clases): no salen en la vista «Notas» de la biblioteca, sí en «Grabaciones» y «Todo»
function isGrab(r) { return !!r.grabacion || areaNames(r).some(n => nrm(n) === nrm(GR_AREA)); }

/* ---------- Plaud ---------- */
const GR_SYS = `Eres el asistente de Patrick (arquitecto y empresario en San Sebastián; empresa I&S Homes). Recibes la transcripción automática de una grabación (de Plaud, que puede traer además su propio resumen, o de Whisper, con marcas de tiempo [mm:ss]; puede tener errores de reconocimiento: corrígelos con sentido común). Puede ser una reunión de trabajo, una llamada telefónica, una charla o una clase de francés. Devuelve SOLO un objeto JSON válido, sin texto alrededor:
{"tipo": "uno de: ${GR_TIPOS.join(', ')}",
 "titulo": "título corto y concreto en español (sin fecha)",
 "resumen": "resumen en español de 4–8 frases",
 "puntos": ["puntos clave"],
 "decisiones": ["decisiones tomadas (vacío si ninguna)"],
 "tareas": [{"tarea": "qué hay que hacer", "responsable": "quién (o vacío)", "fecha": "cuándo, si se dijo (o vacío)"}],
 "preguntas": ["temas abiertos o dudas pendientes"],
 "participantes": ["nombres que aparecen"]}
Reglas: «llamada telefónica» si es una conversación por teléfono; «charla» si es una ponencia, webinar o conferencia; «reunión de trabajo» para reuniones (presenciales u online); «clase de francés» si es una clase de francés. Si se indica el tipo, respétalo. No inventes nada que no esté en la grabación.`;
async function grSummary(text, nombre, extra = '') {
  const out = await agente.once({ system: GR_SYS, max_tokens: 8000, tipo: 'Resumen de grabaciones y llamadas', content: `${extra ? extra + '\n' : ''}Archivo: ${nombre}\n\n${text.length > 150000 ? text.slice(0, 150000) : text}` });
  const m = out.match(/\{[\s\S]*\}/); if (!m) throw new Error('respuesta sin JSON');
  const j = JSON.parse(m[0]), arr = x => Array.isArray(x) ? x : x ? [x] : [];
  return { tipo: String(j.tipo || 'otro').toLowerCase(), titulo: String(j.titulo || nombre), resumen: String(j.resumen || ''), puntos: arr(j.puntos).map(String), decisiones: arr(j.decisiones).map(String), tareas: arr(j.tareas).filter(t => t && t.tarea), preguntas: arr(j.preguntas).map(String), participantes: arr(j.participantes).map(String) };
}
async function createRecordingNote({ ai, text, fecha, fuente, fileRef, more = [], origen, ev }) {
  ensureGrab();
  const t1 = gid(), t2 = gid(), it1 = [], X = 80, MW = 760;
  let y = 40;
  for (const f of [fileRef, ...more].filter(Boolean)) { it1.push({ id: gid(), t: 'f', x: X, y, f }); y += 64; }
  if (y > 40) y += 26;
  const block = s => { it1.push({ id: gid(), t: 'x', x: X, y: rd(y), s, kb: true, mw: MW }); y += textH(s) + 34; };
  const li = xs => xs.length ? xs.map(x => '• ' + x).join('\n') : '• —';
  block(`RESUMEN\n${ai.resumen || '—'}`);
  if (ai.participantes.length) block(`PARTICIPANTES\n${ai.participantes.join(', ')}`);
  block(`PUNTOS CLAVE\n${li(ai.puntos)}`);
  block(`DECISIONES\n${li(ai.decisiones)}`);
  const pR = 'p_' + gid(), pF = 'p_' + gid();
  it1.push({ id: gid(), t: 'tb', x: X, y: rd(y), w: MW, n: 'Tareas', props: [{ id: pR, nombre: 'Responsable', tipo: 'text' }, { id: pF, nombre: 'Fecha', tipo: 'text' }], prefs: { names: { title: 'Tarea' } },
    rows: ai.tareas.map(t => ({ id: gid(), title: String(t.tarea), created: Date.now(), valores: { [pR]: String(t.responsable || ''), [pF]: String(t.fecha || '') } })) });
  y += 250 + Math.max(1, ai.tareas.length) * 52;
  block(`PREGUNTAS ABIERTAS\n${li(ai.preguntas)}`);
  const it2 = [{ id: gid(), t: 'x', x: X, y: 40, s: text, kb: true, mw: 900 }];
  const day = isoLocal(fecha), tipo = GR_TIPOS.includes(ai.tipo) ? ai.tipo : 'otro';
  const m = { id: gid(), title: `${ai.titulo} – ${day}`, titleManual: true, tags: [...grArea(), ...(tipo === 'clase de francés' ? frArea() : [])], tabs: [{ id: t1, name: 'Grabación' }, { id: t2, name: 'Transcripción' }],
    created: fecha, updated: Date.now(), text: '', files: [], ink: false, valores: { ...grVals(tipo, fuente), ...(ev?.link ? { [GR_CAL_PROP]: ev.link } : {}) },
    ...(ev ? { evento: { cal: ev.cal, id: ev.id, titulo: ev.summary, inicio: ev.start, fin: ev.end, link: ev.link } } : {}),
    grabacion: { v: 1, tipo, fuente, fecha: new Date(fecha).toISOString(), titulo: ai.titulo, resumen: ai.resumen, puntos: ai.puntos, decisiones: ai.decisiones, tareas: ai.tareas, preguntas: ai.preguntas, participantes: ai.participantes, archivo: fileRef ? { n: fileRef.n, drive: fileRef.id } : null, ...(ev ? { evento: { titulo: ev.summary, inicio: new Date(ev.start).toISOString(), fin: new Date(ev.end).toISOString(), calendario: ev.calName, videollamada: ev.meet || '' } } : {}), ...(origen || {}) } };
  const doc = { tabs: { [t1]: it1, [t2]: it2 }, last: { tab: t1, id: it1.find(i => i.t === 'x')?.id } };
  m.text = noteText(m, doc);
  m.files = it1.filter(i => i.f).map(i => ({ ...i.f, tab: t1, item: i.id }));
  await col.put(m, doc);
  return m;
}
/* ---------- reuniones, llamadas y charlas grabadas o importadas en PABE ---------- */
function jobContext(job) {
  const e = job.ev;
  return [`Tipo indicado por Patrick: ${job.tipo}.`, e ? `Evento del calendario: «${e.summary}»${e.calName ? ' (calendario ' + e.calName + ')' : ''}, ${hm(e.start)}–${hm(e.end)}.` : '', e?.people?.length ? 'Invitados: ' + e.people.join(', ') + '.' : '', job.dur ? 'Duración: ' + CL.clock(job.dur) + '.' : ''].filter(Boolean).join(' ');
}
async function createMeetingNote(job) {
  const txt = new File([`${job.title}${job.ev ? ' · ' + job.ev.summary : ''}\nDuración: ${CL.clock(job.dur || 0)}\n\n${job.transcript.text}\n`], job.title + ' – transcripción.txt', { type: 'text/plain' });
  const txtRef = await files.add('notas', txt, GR_DIR);
  const ai = { ...job.ai, tipo: job.tipo, titulo: (job.ev?.summary || job.ai.titulo).replace(/\s*–\s*\d{4}-\d{2}-\d{2}$/, ''), participantes: job.ai.participantes.length ? job.ai.participantes : (job.ev?.people || []) };
  const m = await createRecordingNote({ ai, text: job.transcript.text, fecha: job.from || Date.now(), fuente: job.fuente || 'PABE · grabación', fileRef: job.audio, more: [txtRef], ev: job.ev });
  if (job.ev && job.cal) { try { await CL.linkEvent({ id: job.cal }, { id: job.ev.id, description: job.ev.description, extendedProperties: { private: job.ev.priv } }, m.id, location.origin + location.pathname + '#notas/' + m.id); } catch (e) { console.warn('vincular evento', e); flash('Nota creada, pero no pude escribir el enlace en el evento del calendario'); } }
  return m.id;
}

/* ---------- aviso «¿Grabar la reunión?» (ordenador) ----------
   Cuando empieza un evento del calendario con videollamada (o una clase de «Français A1»), PABE pregunta una vez si se graba. */
const ASKED = 'pabe:recAsked';
let wEv = { day: '', at: 0, events: [] }, wShown = null;
async function meetWatch() {
  if (!CL.canRecord() || !gcal.ready || clRec || clBusy || !navigator.onLine) return;
  const now = Date.now(), day = isoLocal(now);
  if (wEv.day !== day || now - wEv.at > 10 * 60e3) { try { wEv = { day, at: now, events: (await CL.dayEvents(day)).events }; } catch (e) { return; } }
  let asked = {}; try { asked = JSON.parse(localStorage.getItem(ASKED) || '{}'); } catch (e) {}
  const key = e => ek(e) + '|' + CL.evStart(e);
  const ev = wEv.events.find(e => e.start?.dateTime && (CL.meetLink(e) || e._cal.fr) && now >= CL.evStart(e) - 2 * 60e3 && now < Math.min(CL.evEnd(e), CL.evStart(e) + 15 * 60e3) && !asked[key(e)]);
  const p = $('#clPill');
  if (!ev || (p && !p.hidden) || !$('#clPanel')?.hidden) return;
  asked[key(ev)] = now;
  for (const k in asked) if (now - asked[k] > 2 * 864e5) delete asked[k];
  try { localStorage.setItem(ASKED, JSON.stringify(asked)); } catch (e) {}
  wShown = ev;
  pill(`<span class="cl-dot"></span><span>Empieza «${esc((ev.summary || 'Reunión').slice(0, 50))}» (${hm(CL.evStart(ev))}). ¿Grabarla?</span><button class="btn" data-cl="wrec">Grabar</button><button class="cl-link" data-cl="wno">Ahora no</button>`);
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { const n = new Notification(`¿Grabar «${ev.summary || 'la reunión'}»?`, { body: 'Vuelve a PABE y pulsa Grabar.', tag: 'pabe-rec' }); n.onclick = () => { window.focus(); n.close(); }; } catch (e) {}
  }
}
function mountMeetWatch() {
  if (!CL.canRecord()) return;
  setTimeout(meetWatch, 5000);
  setInterval(meetWatch, 30e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) meetWatch(); });
}

let plaudBusy = false, plaudDirs = null;
async function plaudFolders() {
  if (plaudDirs) return plaudDirs;
  const notas = await drive.findOrCreateFolder('Notas', CONFIG.rootFolder), gr = await drive.findOrCreateFolder('Grabaciones', notas);
  const pl = await drive.findOrCreateFolder('Plaud', gr), done = await drive.findOrCreateFolder('Importados', pl);
  return (plaudDirs = { pl, done });
}
async function plaudText(f) {
  const API = 'https://www.googleapis.com/drive/v3/files/' + f.id;
  if (f.mimeType === 'application/vnd.google-apps.document') return (await drive.req(`${API}/export?mimeType=text/plain`)).text();
  if (/^application\/vnd\.google-apps/.test(f.mimeType)) return '';
  return (await drive.req(`${API}?alt=media&supportsAllDrives=true`)).text();
}
// Busca transcripciones nuevas de Plaud y crea sus notas (solo en el PABE de Patrick, una a una)
async function plaudScan() {
  if (plaudBusy || clBusy || !who.isOwner || !drive.ready || !navigator.onLine) return;
  plaudBusy = true;
  try {
    if (!(await agente.ensureKey())) return;
    const { pl, done } = await plaudFolders();
    const list = (await drive.list(`'${pl}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`, 'files(id,name,mimeType,createdTime,size)')).sort((a, b) => a.createdTime < b.createdTime ? -1 : 1);
    let n = 0;
    for (const f of list) {
      const move = () => drive.req(`https://www.googleapis.com/drive/v3/files/${f.id}?addParents=${done}&removeParents=${pl}&supportsAllDrives=true`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(e => console.warn('mover plaud', e));
      if (col.list().some(m => m.grabacion?.plaud === f.id)) { await move(); continue; }
      const text = (await plaudText(f)).trim(); if (text.length < 40) continue;
      stepPill(`Plaud: preparando «${f.name}»…`);
      const ai = await grSummary(text, f.name);
      if (col.list().some(m => m.grabacion?.plaud === f.id)) { await move(); continue; } // otro dispositivo se adelantó
      await createRecordingNote({ ai, text, fecha: new Date(f.createdTime).getTime(), fuente: 'Plaud', fileRef: { id: f.id, n: f.name, mime: f.mimeType, sz: +f.size || 0 }, origen: { plaud: f.id } });
      await move(); n++;
    }
    if (n) { pill(''); syncNow(); } // sin aviso cada vez: quedan en Notas › Grabaciones
    else if ($('#clPill')?.textContent.startsWith('Plaud:')) pill('');
  } catch (e) { console.warn('plaud', e); if ($('#clPill')?.textContent.startsWith('Plaud:')) pill(''); }
  finally { plaudBusy = false; }
}

/* ---------- llamadas del móvil (Cube ACR) ----------
   El móvil sube cada llamada grabada a Drive «06 PABE OS/Notas/Grabaciones/Llamadas/» (Autosync o similar).
   PABE la transcribe con Whisper, crea la nota (tipo «llamada telefónica», fuente «Cube ACR») y marca el archivo en Drive
   como hecho (appProperties.pabe), sin moverlo, para que la app de sincronización no lo vuelva a subir. */
const CALL_EXT = /\.(m4a|mp3|aac|ogg|oga|opus|wav|webm|mp4|flac|amr|3gp|3ga)$/i;
let callBusy = false, callDir = null, callWarned = false;
async function callFolder() {
  if (callDir) return callDir;
  const notas = await drive.findOrCreateFolder('Notas', CONFIG.rootFolder), gr = await drive.findOrCreateFolder('Grabaciones', notas);
  return (callDir = await drive.findOrCreateFolder('Llamadas', gr));
}
// Fecha de la llamada: la del nombre del archivo (Cube ACR la pone), si no, la del archivo
function callDate(name, f) {
  const m = /(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})[\sT_.-]*(\d{2})[-_.:h]?(\d{2})(?:[-_.:]?(\d{2}))?/.exec(name);
  if (m) { const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime(); if (d && Math.abs(d - Date.now()) < 400 * 864e5) return d; }
  return Math.min(Date.parse(f.modifiedTime) || Infinity, Date.parse(f.createdTime) || Infinity, Date.now());
}
// Contacto según el nombre del archivo (lo que queda al quitar la fecha y prefijos)
const callWho = name => name.replace(/\.[^.]+$/, '').replace(/[\s_@-]*(20\d{2})[-_.]?\d{2}[-_.]?\d{2}.*$/, '').replace(/^(call|llamada|cube|rec(ording)?)[\s_@-]*/i, '').replace(/[_@]+/g, ' ').replace(/\s+/g, ' ').trim();
const callMark = (f, v) => drive.req(`https://www.googleapis.com/drive/v3/files/${f.id}?supportsAllDrives=true`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appProperties: { pabe: v, pabeAt: String(Date.now()) } }) }).catch(e => console.warn('marcar llamada', e));
async function callScan() {
  if (callBusy || plaudBusy || clBusy || clRec || !who.isOwner || !drive.ready || !navigator.onLine) return;
  callBusy = true;
  try {
    const key = await agente.openaiKey(); if (!key || !(await agente.ensureKey())) return;
    const dir = await callFolder();
    // la primera vez solo se recogen las llamadas de la última semana (no todo el historial)
    let since = await kv.get('llamadas:desde'); if (!since) { since = Date.now() - 7 * 864e5; await kv.set('llamadas:desde', since); }
    const list = (await drive.list(`'${dir}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder' and createdTime > '${new Date(since).toISOString()}'`, 'files(id,name,mimeType,createdTime,modifiedTime,size,appProperties)'))
      .filter(f => CALL_EXT.test(f.name) || /^(audio|video)\//.test(f.mimeType)).sort((a, b) => a.createdTime < b.createdTime ? -1 : 1);
    let n = 0;
    for (const f of list) {
      const ap = f.appProperties || {};
      if (['hecho', 'formato', 'corta'].includes(ap.pabe) || (ap.pabe === 'proc' && Date.now() - +ap.pabeAt < 30 * 60e3) || (ap.pabe === 'error' && Date.now() - +ap.pabeAt < 2 * 3600e3)) continue; // proc reciente: otro dispositivo la está preparando
      if (col.list().some(m => m.grabacion?.llamada === f.id)) { await callMark(f, 'hecho'); continue; }
      if (/\.(amr|3gp|3ga)$/i.test(f.name)) { await callMark(f, 'formato'); if (!callWarned) { callWarned = true; flash('Hay llamadas grabadas en AMR/3GP, que no se pueden transcribir. En Cube ACR elige el formato M4A.'); } continue; }
      if (+f.size && +f.size < 12000) { await callMark(f, 'corta'); continue; } // unos segundos: sin contenido útil
      await callMark(f, 'proc');
      const quien = callWho(f.name), lbl = `Llamada${quien ? ' con ' + quien : ''}`;
      try {
        stepPill(`${lbl}: descargando…`);
        const b = await drive.readBlob(f.id);
        const file = new File([b], f.name, { type: b.type || f.mimeType });
        let prep;
        try { prep = await CL.prepareAudio(file, t => stepPill(`${lbl}: ${t}`)); }
        catch (e) { if (e.code === 'realtime') { await callMark(f, 'formato'); continue; } throw e; }
        const tr = await CL.transcribe(prep.chunks, key, t => stepPill(`${lbl}: ${t}`), { lang: 'es', tipo: 'Transcribir llamadas (Whisper)' });
        if (tr.text.replace(/\[\d+:\d+\]/g, '').trim().length < 20) { await callMark(f, 'corta'); continue; }
        stepPill(`${lbl}: preparando la nota…`);
        const ai = await grSummary(tr.text, f.name, `Tipo indicado: llamada telefónica (grabada en el móvil de Patrick con Cube ACR). Contacto según el nombre del archivo: ${quien || 'desconocido'}. Duración: ${CL.clock(prep.duration || 0)}. Es una llamada: resumen breve de 2–3 frases, como mucho 5 puntos clave, y todo en español.`);
        if (col.list().some(m => m.grabacion?.llamada === f.id)) { await callMark(f, 'hecho'); continue; } // otro dispositivo se adelantó
        ai.tipo = 'llamada telefónica';
        await createRecordingNote({ ai, text: tr.text, fecha: callDate(f.name, f), fuente: 'Cube ACR', fileRef: { id: f.id, n: f.name, mime: f.mimeType, sz: +f.size || 0 }, origen: { llamada: f.id, contacto: quien } });
        await callMark(f, 'hecho'); n++;
      } catch (e) {
        console.warn('llamada', f.name, e); await callMark(f, 'error');
        pill(`<span>No pude preparar la ${esc(lbl.toLowerCase())}: ${esc(e.code ? CL.whisperError(e) : (e.message || e))} Lo intento de nuevo en un par de horas.</span><button class="cl-link" data-cl="dismiss">Cerrar</button>`);
        return;
      }
    }
    if (n) { pill(''); syncNow(); } // sin aviso cada vez: quedan en Notas › Grabaciones
  } catch (e) { console.warn('llamadas', e); if (/^Llamada/.test($('#clPill')?.textContent || '')) pill(''); }
  finally { callBusy = false; }
}

// Bandejas de entrada de grabaciones en Drive: Plaud y llamadas del móvil
async function inboxScan() { await plaudScan(); await callScan(); }
function mountPlaud() {
  setTimeout(inboxScan, 8000);
  setInterval(inboxScan, 5 * 60000);
  drive.onAuth(ok => { if (ok) setTimeout(inboxScan, 3000); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(inboxScan, 1500); });
}

/* =================== compartir a PABE desde otras apps ===================
   Dos caminos, el mismo resultado (una nota nueva con lo compartido, área «Compartido»):
   1) Android y ordenador (Chrome/Edge con PABE instalado): PABE sale en el menú «Compartir». El service worker (sw.js)
      recibe lo compartido, lo guarda un momento en la caché «pabe-share» y abre #notas/compartido → takeShared().
   2) iPad, iPhone y Mac (Safari no deja que una web salga en «Compartir»): el atajo «PABE» guarda lo compartido en
      Drive «06 PABE OS/Notas/Compartir con PABE/»; PABE lo recoge solo (shareScan), crea la nota y lo mueve a «Importados». */
const SH_AREA = 'Compartido', SH_DIR = ['Notas', 'Compartido'], SH_CACHE = 'pabe-share';
const shBase = n => String(n || '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
const isUrl = s => /^https?:\/\/\S+$/i.test(String(s || '').trim());
// Texto suelto de un archivo .txt / .url / .webloc (lo que guarda el atajo cuando compartes un enlace o un texto)
function linkFromFile(name, body) {
  if (/\.webloc$/i.test(name)) return (body.match(/<string>([^<]+)<\/string>/) || [])[1] || '';
  if (/\.url$/i.test(name)) return (body.match(/^URL=(.+)$/m) || [])[1] || '';
  return body;
}
const isTextish = (name, mime, size) => size < 50e3 && (/\.(txt|url|webloc)$/i.test(name) || /^text\/plain/.test(mime || ''));
const linkTitle = u => { try { const x = new URL(u); if (/docs\.google\.com$/.test(x.hostname)) return { spreadsheets: 'Hoja de Google', document: 'Documento de Google', presentation: 'Presentación de Google' }[x.pathname.split('/')[1]] || 'Enlace de Google'; return x.hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
// Crea la nota: primero el texto o enlace, luego los archivos (imágenes y archivos en columna, cada PDF en su columna)
async function sharedNote({ id, title = '', texts = [], refs = [], fecha = Date.now(), origen = {} }) {
  const t = gid(), list = [], X = 80, MW = 760;
  let y = 40, px = X + MW + 80;
  const body = texts.map(s => String(s || '').trim()).filter(Boolean).filter((s, i, a) => a.indexOf(s) === i).join('\n\n');
  if (body) { const it = { id: gid(), t: 'x', x: X, y, s: body, kb: true, mw: MW }; list.push(it); y += textH(body) + 40; }
  for (const { ref, url } of refs) {
    const img = /^image\//i.test(ref.mime || '') || /\.(png|jpe?g|gif|webp|svg|heic|heif)$/i.test(ref.n);
    if (img) { const u = url || await files.url(ref.id).catch(() => null); if (u) urlCache.set(ref.id, u); const d = u ? await imgDim(u) : { w: 440, h: 330 }, w = Math.min(MW, d.w); list.push({ id: gid(), t: 'i', x: X, y: rd(y), w: rd(w), f: ref }); y += w * d.h / d.w + 40; }
    else if (/\.pdf$/i.test(ref.n) || ref.mime === 'application/pdf') { list.push({ id: gid(), t: 'pdf', x: px, y: 40, w: 600, f: ref }); px += 680; }
    else { list.push({ id: gid(), t: 'f', x: X, y: rd(y), f: ref }); y += 64; }
  }
  const first = refs[0]?.ref.n, link = texts.find(isUrl);
  title = String(title || '').trim() || (first ? shBase(first) : '') || (link ? linkTitle(link) : '') || String(body).split('\n')[0].slice(0, 60) || 'Compartido';
  const m = { id: id || gid(), title, titleManual: true, tags: areaIds([SH_AREA]), tabs: [{ id: t, name: 'Hoja 1' }], created: fecha, updated: Date.now(), text: '', files: [], ink: false, valores: {}, compartido: { fecha: new Date(fecha).toISOString(), ...origen } };
  const doc = { tabs: { [t]: list }, last: { tab: t, id: list[0]?.id } };
  m.text = noteText(m, doc);
  m.files = list.filter(i => i.f).map(i => ({ ...i.f, tab: t, item: i.id }));
  await col.put(m, doc); syncNow();
  return m;
}
// 1) Lo que llega del menú «Compartir» (Android / ordenador)
let shTaking = false;
async function takeShared() {
  if (shTaking || !('caches' in self)) return; shTaking = true;
  try {
    const c = await caches.open(SH_CACHE), keys = await c.keys(), metas = keys.filter(k => k.url.endsWith('/meta'));
    let last = null;
    for (const k of metas) {
      const meta = await (await c.match(k)).json(), refs = [], texts = [meta.text, meta.url];
      for (const f of meta.files || []) {
        const r = await c.match(f.key); if (!r) continue;
        const file = new File([await r.blob()], f.name, { type: f.type || 'application/octet-stream' });
        if (isTextish(file.name, file.type, file.size)) { texts.push(linkFromFile(file.name, await file.text())); continue; }
        refs.push({ ref: await files.add('notas', file, SH_DIR), url: URL.createObjectURL(file) });
      }
      // Android a veces manda el enlace dentro del texto («Mira esto https://…»): se deja tal cual
      last = await sharedNote({ title: meta.title, texts, refs, fecha: meta.at || Date.now(), origen: { fuente: 'compartir' } });
      await Promise.all([c.delete(k), ...(meta.files || []).map(f => c.delete(f.key))]);
    }
    if (last) { await openNote(last.id); flash(metas.length > 1 ? metas.length + ' notas creadas con lo compartido' : 'Guardado en PABE · nota nueva'); }
    else if (location.hash === '#notas/compartido') { history.replaceState(null, '', '#notas'); if (!cur) enter(); }
  } catch (e) { console.warn('compartir', e); flash('No he podido guardar lo compartido: ' + (e.message || e)); }
  finally { shTaking = false; }
}
// 2) La carpeta de Drive del atajo (iPad / iPhone / Mac)
let shBusy = false, shDirs = null;
async function shareFolders() {
  if (shDirs) return shDirs;
  const notas = await drive.findOrCreateFolder('Notas', CONFIG.rootFolder), inb = await drive.findOrCreateFolder('Compartir con PABE', notas);
  return (shDirs = { inb, done: await drive.findOrCreateFolder('Importados', inb) });
}
async function shareScan() {
  if (shBusy || !who.isOwner || !drive.ready || !navigator.onLine) return;
  shBusy = true;
  try {
    const { inb, done } = await shareFolders();
    const list = (await drive.list(`'${inb}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`, 'files(id,name,mimeType,createdTime,size,webViewLink)')).sort((a, b) => a.createdTime < b.createdTime ? -1 : 1);
    if (!list.length) return;
    const seen = new Set(col.list().flatMap(m => m.compartido?.drive || []));
    const move = f => drive.req(`https://www.googleapis.com/drive/v3/files/${f.id}?addParents=${done}&removeParents=${inb}&supportsAllDrives=true`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(e => console.warn('mover compartido', e));
    // lo guardado a la vez (varias fotos de una sola vez) va a la misma nota
    const groups = [];
    for (const f of list) { if (seen.has(f.id)) { await move(f); continue; } const g = groups[groups.length - 1], t = Date.parse(f.createdTime); if (g && t - g.t < 90e3) { g.fs.push(f); g.t = t; } else groups.push({ t, fs: [f] }); }
    let made = [];
    for (const g of groups) {
      const texts = [], refs = [];
      for (const f of g.fs) {
        if (isTextish(f.name, f.mimeType, +f.size || 0)) { try { texts.push(linkFromFile(f.name, await (await drive.req(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true`)).text())); continue; } catch (e) { console.warn(e); } }
        if (/^application\/vnd\.google-apps/.test(f.mimeType)) { texts.push(f.webViewLink || ''); continue; }
        refs.push({ ref: { id: f.id, n: f.name, mime: f.mimeType, sz: +f.size || 0 } });
      }
      // id fijo sacado del archivo de Drive: si dos dispositivos lo recogen a la vez, escriben la misma nota (no salen duplicadas)
      const nid = 'sh' + g.fs[0].id.replace(/[^A-Za-z0-9]/g, '').toLowerCase().slice(0, 24);
      if (col.index.get(nid) || col.list().some(m => (m.compartido?.drive || []).some(id => g.fs.some(f => f.id === id)))) { for (const f of g.fs) await move(f); continue; } // otro dispositivo se adelantó
      made.push(await sharedNote({ id: nid, texts, refs, fecha: g.t, origen: { fuente: 'atajo', drive: g.fs.map(f => f.id) } }));
      for (const f of g.fs) await move(f);
    }
    if (made.length) pill(`<span>✓ ${made.length === 1 ? `«${esc(made[0].title.slice(0, 40))}» guardado en Notas` : made.length + ' cosas compartidas guardadas en Notas'}</span><a class="btn" href="#notas/${made.length === 1 ? made[0].id : 'todas'}" data-cl="dismiss">Ver</a><button class="cl-link" data-cl="dismiss">Cerrar</button>`);
  } catch (e) { console.warn('compartir (Drive)', e); }
  finally { shBusy = false; }
}
function mountShare() {
  setTimeout(shareScan, 6000);
  setInterval(shareScan, 2 * 60000);
  drive.onAuth(ok => { if (ok) setTimeout(shareScan, 2000); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(shareScan, 1000); });
}

/* =================== herramientas para el asistente =================== */
const fmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const nrm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const areaNames = m => (m.tags || []).map(id => tags.get(SYS, id)?.nombre).filter(Boolean);
function areaIds(names = [], create = true) {
  return names.map(n => {
    let t = tags.list(SYS).find(x => nrm(x.nombre) === nrm(n));
    if (!t && create) t = tags.add(SYS, n.trim(), pickColor(SYS));
    return t?.id;
  }).filter(Boolean);
}
const brief = m => ({ id: m.id, titulo: m.title || 'Sin título', fecha: fmt.format(m.created), editada: fmt.format(m.updated || m.created), areas: areaNames(m), archivos: (m.files || []).map(f => f.n), extracto: (m.text || (m.ink ? '[solo dibujo a mano]' : '')).slice(0, 300) });

export const agentDef = {
  nombre: 'Notas',
  context: () => cur ? `Nota abierta: «${cur.meta.title || 'Sin título'}» (id ${cur.meta.id}${cur.saved ? '' : ', aún vacía'}), áreas: ${areaNames(cur.meta).join(', ') || 'ninguna'}. Hay ${col.list().length} notas guardadas.` : '',
  tools: [
    { name: 'buscar_notas', label: 'Buscando en tus notas', description: 'Busca notas por texto (título, contenido tecleado, áreas, nombres de archivo), por área y/o por fechas. Devuelve hasta 25, de la más reciente a la más antigua.',
      input_schema: { type: 'object', properties: { texto: { type: 'string', description: 'Palabras a buscar (opcional)' }, area: { type: 'string', description: 'Nombre del área (opcional)' }, desde: { type: 'string', description: 'Fecha AAAA-MM-DD (opcional)' }, hasta: { type: 'string', description: 'Fecha AAAA-MM-DD (opcional)' } } },
      run: ({ texto, area, desde, hasta }) => {
        saveNow(); let a = col.list();
        if (area) { const ids = areaIds([area], false); a = a.filter(m => (m.tags || []).some(t => ids.includes(t))); }
        if (desde) a = a.filter(m => m.created >= new Date(desde + 'T00:00').getTime());
        if (hasta) a = a.filter(m => m.created <= new Date(hasta + 'T23:59').getTime());
        if (texto) { const w = nrm(texto).split(/\s+/).filter(Boolean); a = a.filter(m => { const h = nrm([m.title, m.text, areaNames(m).join(' '), (m.files || []).map(f => f.n).join(' ')].join(' ')); return w.every(x => h.includes(x)); }); }
        a.sort((x, y) => (y.updated || y.created) - (x.updated || x.created));
        return { total: a.length, notas: a.slice(0, 25).map(brief) };
      } },
    { name: 'leer_nota', label: 'Leyendo la nota', description: 'Lee una nota completa: título, áreas, pestañas con su texto tecleado y archivos.',
      input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      run: async ({ id }) => {
        saveNow(); const m = col.index.get(id); if (!m || m.deleted) return { error: 'No existe esa nota' };
        const d = (cur && cur.meta.id === id) ? cur.doc : (await col.load(id)) || { tabs: {} };
        return { ...brief(m), pestañas: m.tabs.map(t => { const it = d.tabs[t.id] || []; return { nombre: t.name, texto: it.filter(i => i.t === 'x').map(i => i.s).join('\n'), archivos: it.filter(i => i.f).map(i => i.f.n), dibujos_a_mano: it.filter(i => i.t === 's').length }; }) };
      } },
    { name: 'crear_nota', label: 'Creando la nota', description: 'Crea una nota nueva con título, texto opcional y áreas (si un área no existe, se crea con un color libre). Por defecto la abre en pantalla.',
      input_schema: { type: 'object', properties: { titulo: { type: 'string' }, texto: { type: 'string' }, areas: { type: 'array', items: { type: 'string' } }, abrir: { type: 'boolean' } }, required: ['titulo'] },
      run: async ({ titulo, texto, areas = [], abrir = true }) => {
        const t = gid(), m = { id: gid(), title: titulo, titleManual: true, tags: areaIds(areas), tabs: [{ id: t, name: 'Hoja 1' }], created: Date.now(), text: '', files: [], valores: {} };
        const items = texto ? [{ id: gid(), t: 'x', x: 80, y: 120, s: texto, z: 18 }] : [];
        m.text = texto || ''; await col.put(m, { tabs: { [t]: items } });
        if (abrir) await openNote(m.id);
        return { ok: true, id: m.id, areas: areaNames(m) };
      } },
    { name: 'escribir_en_nota_abierta', label: 'Escribiendo en la nota', description: 'Añade un bloque de texto en el lienzo de la nota que Patrick tiene abierta, debajo de lo que ya hay.',
      input_schema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
      run: ({ texto }) => {
        const a = items(); const maxY = a.reduce((y, i) => Math.max(y, (i.y || 0) + (i.t === 'x' ? (i.z || 18) * 1.4 * (String(i.s).split('\n').length) : i.t === 's' ? 0 : 60)), 60);
        const strokesY = a.filter(i => i.t === 's').reduce((y, s) => { const st = s.v === 2 ? 3 : 2; for (let k = 1; k < s.p.length; k += st) y = Math.max(y, s.p[k]); return y; }, 0);
        snap(); a.push({ id: gid(), t: 'x', x: 80, y: rd(Math.max(maxY, strokesY) + 30), s: texto, z: 18 }); cur.saved = cur.saved || false; renderItems(); dirty();
        return { ok: true, nota: cur.meta.title || 'Sin título' };
      } },
    { name: 'poner_areas', label: 'Poniendo áreas', description: 'Cambia las áreas de una nota (lista completa de nombres; las que no existan se crean).',
      input_schema: { type: 'object', properties: { id: { type: 'string' }, areas: { type: 'array', items: { type: 'string' } } }, required: ['id', 'areas'] },
      run: ({ id, areas }) => {
        const ids = areaIds(areas);
        if (cur && cur.meta.id === id) { cur.meta.tags = ids; renderChips(); dirty(); return { ok: true }; }
        const m = col.index.get(id); if (!m) return { error: 'No existe esa nota' }; col.put({ ...m, tags: ids }); return { ok: true };
      } },
    { name: 'abrir_nota', label: 'Abriendo la nota', description: 'Abre una nota en pantalla.',
      input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      run: async ({ id }) => { if (!col.index.get(id)) return { error: 'No existe esa nota' }; await openNote(id); return { ok: true }; } },
    { name: 'listar_areas', label: 'Mirando tus áreas', description: 'Lista las áreas existentes y cuántas notas tiene cada una.',
      input_schema: { type: 'object', properties: {} },
      run: () => ({ areas: tags.list(SYS).map(t => ({ nombre: t.nombre, notas: col.list().filter(m => (m.tags || []).includes(t.id)).length })) }) },
  ]
};
