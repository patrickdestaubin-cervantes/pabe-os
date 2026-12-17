// Módulo Ajustes: lo que gasta Patrick en PABE (APIs de Claude y Whisper, medidas en cada llamada) y en sus servicios y suscripciones,
// con límites, precios, saldos y un presupuesto mensual. Nada de claves aquí: las claves siguen en ✦ → ⚙ (zona privada del Drive).
import { collection, tags, on } from '../store.js';
import { createTable } from '../tabla.js';
import { agente } from '../agente.js';
import { supa } from '../supa.js';
import { col, cfg, totales, gastoDesde, historico, precio, cambio, whisperMin, mesDe, diaDe, PRECIOS, WHISPER_MIN, CAMBIO } from '../uso.js';

const fin = collection('finanzas');
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nrm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const usd = v => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0) + ' US$';
const int = v => new Intl.NumberFormat('es-ES', { useGrouping: 'always' }).format(Math.round(v || 0));
const fmtMes = new Intl.DateTimeFormat('es-ES', { month: 'long' });
const fmtDia = d => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(new Date(d + 'T12:00'));
const num = v => v === '' || v == null || isNaN(+v) ? '' : +v;

/* ---------- etiquetas de Ajustes ---------- */
const SYS = {
  periodo: ['aj-periodo', 'Periodicidad (Ajustes)', [['uso', 'Por uso', '#0090FF'], ['mensual', 'Mensual', '#3E63DD'], ['trimestral', 'Trimestral', '#8E4EC6'], ['semestral', 'Semestral', '#D6409F'], ['anual', 'Anual', '#F76B15'], ['gratis', 'Gratis', '#8B8B94']]],
  estado: ['aj-estado', 'Estado (Ajustes)', [['activa', 'Activa', '#46A758'], ['revisar', 'Revisar', '#E2A400'], ['cancelar', 'Cancelar', '#E5484D'], ['cancelada', 'Cancelada', '#8B8B94']]],
  paga: ['aj-paga', 'Quién lo paga (Ajustes)', [['personal', 'Cuenta personal', '#3E63DD'], ['empresa', 'Empresa', '#F76B15']]],
  tipo: ['aj-tipo', 'Para qué (Ajustes)', [['pabe', 'PABE', '#12A594'], ['personal', 'Personal', '#3E63DD'], ['familia', 'Familia', '#D6409F']]],
};
function seedTags() {
  let ch = false;
  for (const [id, nombre, list] of Object.values(SYS)) {
    const s = tags.system(id, nombre);
    for (const [tid, n, c] of list) if (!s.etiquetas.some(t => t.id === tid || nrm(t.nombre) === nrm(n))) { s.etiquetas.push({ id: tid, nombre: n, color: c }); ch = true; }
  }
  if (ch) tags.save();
}
const first = (r, k) => (r[k] || [])[0];
const DIV = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 };

/* ---------- servicios ---------- */
const subs = () => col.list().filter(r => r.kind === 'sub');
// ids fijos: si dos dispositivos siembran a la vez, es la misma fila (nunca duplicados)
const BASE = [
  { id: 'sub-claude', nombre: 'Claude (API del asistente)', auto: 'claude', periodo: ['uso'], estado: ['activa'], tipo: ['pabe'], enlace: 'https://console.anthropic.com/settings/billing', nota: 'Se mide solo en cada llamada de PABE.' },
  { id: 'sub-openai', nombre: 'OpenAI Whisper (transcribir audio)', auto: 'openai', periodo: ['uso'], estado: ['activa'], tipo: ['pabe'], enlace: 'https://platform.openai.com/settings/organization/billing/overview', nota: 'Se mide solo por minuto de audio transcrito.' },
  { id: 'sub-supabase', nombre: 'Supabase (base de datos de PABE)', periodo: ['gratis'], estado: ['activa'], tipo: ['pabe'], importe: 0, enlace: 'https://supabase.com/dashboard/org/_/billing', nota: 'Plan gratuito.' },
  { id: 'sub-google', nombre: 'Google Cloud (inicio de sesión, Drive y Calendar)', periodo: ['gratis'], estado: ['activa'], tipo: ['pabe'], importe: 0, enlace: 'https://console.cloud.google.com/billing', nota: 'Sin coste mientras no se active facturación.' },
  { id: 'sub-github', nombre: 'GitHub (web de PABE)', periodo: ['gratis'], estado: ['activa'], tipo: ['pabe'], importe: 0, enlace: 'https://github.com/settings/billing', nota: 'GitHub Pages gratis.' },
  { id: 'sub-nordpass', nombre: 'NordPass', periodo: ['anual'], estado: ['revisar'], tipo: ['personal'], importe: '', enlace: 'https://my.nordaccount.com/billing/', nota: 'Falta poner el importe.' },
];
// Solo se siembra tras traer lo que ya hay en la nube, y solo si nunca hubo servicios (ni borrados): así un dispositivo nuevo
// no pisa lo guardado en otro. Sin conexión no se siembra. No toca los ajustes (límites, precios, saldos).
async function seedSubs() {
  if (!supa.signedIn) return;
  try { await Promise.race([col.pull(), new Promise((_, ko) => setTimeout(() => ko(new Error('timeout')), 8000))]); } catch (e) { return; }
  if ([...col.index.values()].some(r => r.kind === 'sub')) return;
  for (const b of BASE) await col.put({ kind: 'sub', created: Date.now(), valores: {}, ...b }, {});
}
// €/mes de un servicio (los de uso, lo medido este mes)
function mensual(r) {
  if (['cancelada'].includes(first(r, 'estado'))) return 0;
  if (r.auto) return totales()[r.auto]?.usd * cambio() || 0;
  const p = first(r, 'periodo'); if (p === 'gratis') return 0;
  return (+r.importe || 0) / (DIV[p] || 1);
}

/* ---------- cálculos del resumen ---------- */
function resumen() {
  const t = totales(), cb = cambio(), hoy = new Date(), dias = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate(), d = hoy.getDate();
  const api = (t.claude.usd + t.openai.usd) * cb, ritmo = api / d * dias;
  const fijos = subs().filter(r => !r.auto && first(r, 'paga') !== 'empresa').reduce((s, r) => s + mensual(r), 0); /* lo que paga la empresa no cuenta en tu gasto */
  const prev = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1), tp = totales(mesDe(prev));
  return { t, api, ritmo, fijos, total: api + fijos, prevision: ritmo + fijos, prevApi: (tp.claude.usd + tp.openai.usd) * cb, presupuesto: +cfg().presupuesto || 0, dias, d };
}

/* ---------- interfaz ---------- */
let root, tabla, flashT;
function flash(t) { const el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(flashT); flashT = setTimeout(() => el.classList.remove('on'), 2600); }

function paintResumen() {
  const r = resumen(), el = $('#ajRes', root); if (!el) return;
  const mes = fmtMes.format(new Date());
  let estado = '', cls = '';
  if (r.presupuesto) {
    const dif = r.presupuesto - r.prevision;
    if (dif >= 0) { estado = `Vas bien: a este ritmo terminarás ${mes} ${eur.format(dif)} por debajo de tu presupuesto.`; cls = 'ok'; }
    else { estado = `Ojo: a este ritmo te pasarás ${eur.format(-dif)} de tu presupuesto este mes.`; cls = 'mal'; }
  } else estado = 'Pon un presupuesto mensual (abajo, en Límites) y te digo si vas por encima o por debajo.';
  const pct = r.presupuesto ? Math.min(100, r.prevision / r.presupuesto * 100) : 0;
  const cmp = r.prevApi ? (r.api >= r.prevApi ? `${eur.format(r.api - r.prevApi)} más` : `${eur.format(r.prevApi - r.api)} menos`) + ' que todo el mes pasado en APIs' : 'Sin datos del mes pasado todavía';
  el.innerHTML = `
   <div class="aj-kpis">
    <div class="aj-k"><span>Gasto previsto en ${esc(mes)}</span><b>${eur.format(r.prevision)}</b><small>${r.presupuesto ? 'de ' + eur.format(r.presupuesto) + ' de presupuesto' : 'sin presupuesto'}</small></div>
    <div class="aj-k"><span>APIs de PABE (hasta hoy)</span><b>${eur.format(r.api)}</b><small>a este ritmo ≈ ${eur.format(r.ritmo)} a fin de mes</small></div>
    <div class="aj-k"><span>Suscripciones y servicios</span><b>${eur.format(r.fijos)}</b><small>al mes, cuenta personal · ${subs().filter(s => !s.auto && mensual(s) > 0 && first(s, 'paga') !== 'empresa').length} de pago${(() => { const e = subs().filter(s => first(s, 'paga') === 'empresa').reduce((a, s) => a + mensual(s), 0); return e ? ' · empresa ' + eur.format(e) : ''; })()}</small></div>
   </div>
   ${r.presupuesto ? `<div class="aj-bar ${cls}"><i style="width:${pct.toFixed(1)}%"></i></div>` : ''}
   <p class="aj-msg ${cls}">${esc(estado)}</p>
   <p class="aj-sub">${esc(cmp)}. Día ${r.d} de ${r.dias}.</p>`;
}

function paintUso() {
  const el = $('#ajUso', root); if (!el) return;
  const t = totales(), l = cfg().lim || {}, filas = Object.entries(t.por).sort((a, b) => b[1].usd - a[1].usd);
  const hist = historico(6), max = Math.max(0.01, ...hist.map(h => h.claude + h.openai));
  el.innerHTML = `
   <h3>Uso este mes</h3>
   <div class="aj-uso">
    <div><span>Llamadas a Claude</span><b>${int(t.claude.n)}${+l.claudeN ? ' <em>/ ' + int(l.claudeN) + '</em>' : ''}</b></div>
    <div><span>Coste estimado Claude</span><b>${usd(t.claude.usd)}${+l.claudeUsd ? ' <em>/ ' + usd(+l.claudeUsd) + '</em>' : ''}</b></div>
    <div><span>Tokens de entrada</span><b class="sm">${int(t.claude.in)}</b></div>
    <div><span>Tokens de salida</span><b class="sm">${int(t.claude.out)}</b></div>
    <div><span>Whisper (audio transcrito)</span><b class="sm">${int(t.openai.seg / 60)} min</b></div>
    <div><span>Coste estimado Whisper</span><b class="sm">${usd(t.openai.usd)}${+l.openaiUsd ? ' <em>/ ' + usd(+l.openaiUsd) + '</em>' : ''}</b></div>
   </div>
   <p class="aj-note">El coste es una estimación: tokens (o minutos) × el precio guardado aquí. Solo cuenta lo que hace PABE en tus dispositivos; si usas las mismas claves en otro sitio, el saldo real está en la web de cada servicio.</p>
   <div class="aj-tw"><table class="aj-t"><thead><tr><th>Trabajo</th><th>Llamadas</th><th>Tokens de entrada</th><th>Tokens de salida</th><th>Coste estimado</th></tr></thead><tbody>
    ${filas.length ? filas.map(([k, p]) => `<tr><td>${esc(k)}</td><td>${int(p.n)}</td><td>${p.svc === 'openai' ? int(p.seg / 60) + ' min' : int(p.in)}</td><td>${p.svc === 'openai' ? '—' : int(p.out)}</td><td>${usd(p.usd)}</td></tr>`).join('') : '<tr><td colspan="5" class="aj-vacio">Aún no hay uso este mes. Se apunta solo cada vez que PABE llama a Claude o a Whisper.</td></tr>'}
   </tbody></table></div>
   <div class="aj-hist" aria-label="Gasto en APIs de los últimos 6 meses">${hist.map(h => `<div title="${esc(h.mes)}: ${usd(h.claude + h.openai)}"><i style="height:${((h.claude + h.openai) / max * 100).toFixed(1)}%"></i><span>${esc(fmtMes.format(new Date(h.mes + '-15')).slice(0, 3))}</span></div>`).join('')}</div>`;
}

function paintForm() {
  const el = $('#ajForm', root); if (!el || el.contains(document.activeElement)) return;
  const c = cfg(), l = c.lim || {}, m = agente.getModel(), [pi, po] = precio(m);
  el.innerHTML = `
   <h3>Asistente y límites</h3>
   <p class="aj-note">El asistente (✦) y la lectura de letra a mano usan Claude; las grabaciones, clases y llamadas usan Whisper. Al llegar a un límite, PABE deja de llamar a esa API hasta el mes siguiente o hasta que lo subas. Vacío = sin límite.</p>
   <label class="aj-f wide">Modelo de Claude<select id="ajModel">${agente.models.map(([id, n]) => `<option value="${id}" ${id === m ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
   <label class="aj-f">Límite de llamadas a Claude al mes<input id="ajLimN" type="number" inputmode="numeric" min="0" value="${esc(l.claudeN ?? '')}"></label>
   <label class="aj-f">Límite de coste de Claude al mes (US$)<input id="ajLimU" type="number" inputmode="decimal" min="0" step="0.5" value="${esc(l.claudeUsd ?? '')}"></label>
   <label class="aj-f">Precio por millón de tokens de entrada (US$)<input id="ajPin" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(pi)}"></label>
   <label class="aj-f">Precio por millón de tokens de salida (US$)<input id="ajPout" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(po)}"></label>
   <label class="aj-f">Límite de coste de Whisper al mes (US$)<input id="ajLimO" type="number" inputmode="decimal" min="0" step="0.5" value="${esc(l.openaiUsd ?? '')}"></label>
   <label class="aj-f">Precio de Whisper por minuto (US$)<input id="ajWm" type="number" inputmode="decimal" min="0" step="0.001" value="${esc(whisperMin())}"></label>
   <label class="aj-f">Presupuesto mensual total (€)<input id="ajPres" type="number" inputmode="decimal" min="0" step="1" value="${esc(c.presupuesto ?? '')}"></label>
   <label class="aj-f">Cambio: € por 1 US$<input id="ajCambio" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(cambio())}"></label>
   <div class="aj-btns"><button class="aj-pri" id="ajSave">Guardar</button></div>`;
  $('#ajModel', el).onchange = () => { const m2 = $('#ajModel', el).value, [a, b] = precio(m2); $('#ajPin', el).value = a; $('#ajPout', el).value = b; };
  $('#ajSave', el).onclick = async () => {
    const m2 = $('#ajModel', el).value, c2 = cfg();
    const precios = { ...(c2.precios || {}), [m2]: { in: num($('#ajPin', el).value) === '' ? PRECIOS[m2]?.[0] : +$('#ajPin', el).value, out: num($('#ajPout', el).value) === '' ? PRECIOS[m2]?.[1] : +$('#ajPout', el).value } };
    await col.setCfg({ ...c2, precios, lim: { claudeN: num($('#ajLimN', el).value), claudeUsd: num($('#ajLimU', el).value), openaiUsd: num($('#ajLimO', el).value) }, whisperMin: num($('#ajWm', el).value) || WHISPER_MIN, presupuesto: num($('#ajPres', el).value), cambio: num($('#ajCambio', el).value) || CAMBIO });
    if (m2 !== agente.getModel()) await agente.setModel(m2);
    document.activeElement?.blur(); render(); flash('Ajustes guardados en todos tus dispositivos');
  };
}

function paintSaldos() {
  const el = $('#ajSaldos', root); if (!el || el.contains(document.activeElement)) return;
  const s = cfg().saldos || {}, k = agente.keys(), t = totales(), hoy = new Date();
  const fila = (id, nombre, url, clave) => {
    const v = s[id] || {}, gastado = v.fecha ? gastoDesde(id, v.fecha) : 0, queda = v.importe !== '' && v.importe != null ? +v.importe - gastado : null;
    const ritmoDia = (t[id]?.usd || 0) / hoy.getDate(), diasQ = queda != null && ritmoDia > 0 ? Math.floor(queda / ritmoDia) : null;
    return `<div class="aj-saldo" data-svc="${id}">
      <div class="aj-sh"><b>${esc(nombre)}</b><span class="aj-key ${clave ? 'ok' : ''}">${clave ? 'Clave puesta' : 'Falta la clave'}</span></div>
      <div class="aj-sq">${queda == null ? '<span class="aj-sub">Apunta el saldo que te quedó tras tu última recarga y te digo cuánto te queda.</span>' : `<b class="${queda < 2 ? 'mal' : ''}">≈ ${usd(queda)}</b><span class="aj-sub">quedan ${diasQ != null ? '· al ritmo de este mes, para unos ' + int(diasQ) + ' días' : ''} (gastado desde el ${esc(fmtDia(v.fecha))}: ${usd(gastado)})</span>`}</div>
      <div class="aj-sf"><label class="aj-f">Saldo tras la recarga (US$)<input type="number" inputmode="decimal" min="0" step="0.01" data-k="importe" value="${esc(v.importe ?? '')}"></label>
      <label class="aj-f">Fecha de ese saldo<input type="date" data-k="fecha" value="${esc(v.fecha || '')}"></label>
      <a class="aj-lnk" href="${url}" target="_blank" rel="noopener">Ver saldo real ↗</a></div></div>`;
  };
  el.innerHTML = `<h3>Saldos de las APIs</h3>
   <p class="aj-note">Claude y OpenAI no dejan leer el saldo desde una app personal, así que PABE lo calcula: el saldo que apuntas menos lo que PABE ha gastado desde ese día.</p>
   ${fila('claude', 'Claude (Anthropic)', 'https://console.anthropic.com/settings/billing', k.claude)}
   ${fila('openai', 'OpenAI (Whisper)', 'https://platform.openai.com/settings/organization/billing/overview', k.openai)}
   <div class="aj-btns"><button class="aj-sec" id="ajKeys">Cambiar claves</button><button class="aj-pri" id="ajSaldoSave">Guardar saldos</button></div>`;
  $('#ajKeys', el).onclick = () => agente.settings();
  $('#ajSaldoSave', el).onclick = async () => {
    const saldos = { ...(cfg().saldos || {}) };
    el.querySelectorAll('.aj-saldo').forEach(b => { const imp = num($('[data-k=importe]', b).value); saldos[b.dataset.svc] = { importe: imp, fecha: $('[data-k=fecha]', b).value || (imp !== '' ? diaDe() : '') }; });
    await col.setCfg({ ...cfg(), saldos }); document.activeElement?.blur(); render(); flash('Saldos guardados');
  };
}

const save = r => col.put(r);
const tagProp = (id, nombre, key, extra = {}) => ({ id, nombre, tipo: 'tags', basica: true, sistema: SYS[key][0], get: r => r[id] || [], set: (r, v) => { r[id] = v; }, ...extra });
const field = (id, nombre, tipo, extra = {}) => ({ id, nombre, tipo, basica: true, get: r => r[id], set: (r, v) => { r[id] = v; }, ...extra });
function buildTabla(el) {
  return createTable(el, {
    key: 'aj-subs', newLabel: 'Nuevo servicio', newRow: 'Añadir una suscripción o servicio', empty: 'Aún no hay servicios.',
    defaultSort: { id: 'mensual', dir: -1 }, defaultHidden: ['creado'], cardProps: ['mensual', 'paga', 'periodo', 'estado', 'proximo'],
    views: [
      { id: 'activas', nombre: 'Activas', filter: r => first(r, 'estado') !== 'cancelada' },
      { id: 'pago', nombre: 'De pago', filter: r => mensual(r) > 0 || (r.auto && first(r, 'estado') !== 'cancelada') },
      { id: 'personal', nombre: 'Cuenta personal', filter: r => first(r, 'paga') !== 'empresa' && first(r, 'estado') !== 'cancelada' },
      { id: 'empresa', nombre: 'Empresa', filter: r => first(r, 'paga') === 'empresa' },
      { id: 'revisar', nombre: 'Revisar', filter: r => ['revisar', 'cancelar'].includes(first(r, 'estado')) },
      { id: 'all', nombre: 'Todas' },
    ],
    props: () => [
      field('nombre', 'Servicio', 'title'),
      { id: 'importe', nombre: 'Importe', tipo: 'money', basica: true, get: r => r.auto ? '' : r.importe, set: (r, v) => { if (!r.auto) r.importe = v; } },
      tagProp('paga', 'Lo paga', 'paga', { single: true }),
      tagProp('periodo', 'Periodicidad', 'periodo', { single: true }),
      { id: 'mensual', nombre: 'Al mes', tipo: 'money', basica: true, readonly: true, get: r => Math.round(mensual(r) * 100) / 100 },
      field('proximo', 'Próximo cobro', 'date'),
      tagProp('estado', 'Estado', 'estado', { single: true }),
      tagProp('tipo', 'Para qué', 'tipo'),
      field('enlace', 'Dónde se paga', 'url'),
      field('nota', 'Nota', 'text'),
      { id: 'creado', nombre: 'Fecha de creación', tipo: 'date', basica: true, readonly: true, get: r => r.created },
    ],
    custom: () => cfg().propsSub || [], saveCustom: arr => col.setCfg({ ...cfg(), propsSub: arr }),
    rows: subs, save,
    create: nombre => { const r = { id: gid(), kind: 'sub', nombre, paga: ['personal'], periodo: ['mensual'], estado: ['activa'], tipo: ['personal'], importe: '', created: Date.now(), valores: {} }; col.put(r, {}); return col.index.get(r.id); },
    remove: r => col.remove(r.id),
    duplicate: r => col.put({ ...JSON.parse(JSON.stringify(r)), id: gid(), nombre: r.nombre + ' (copia)', auto: undefined, created: Date.now() }, {}),
    rowActions: [{ label: 'Marcar para cancelar', run: r => { r.estado = ['cancelar']; save(r); } }, { label: 'Marcar como cancelada', run: r => { r.estado = ['cancelada']; save(r); } }],
    tools: [{ label: 'Traer suscripciones de Finanzas', run: traerDeFinanzas }],
  });
}
// Movimientos de Finanzas con subcategoría «Suscripciones» → una fila por servicio (sin duplicar)
async function traerDeFinanzas() {
  await fin.init();
  const subT = tags.list('fin-sub').find(t => nrm(t.nombre) === 'suscripciones')?.id || 'suscripciones';
  const movs = fin.list().filter(m => m.kind === 'mov' && (m.sub || []).includes(subT) && first(m, 'estado') !== 'nocontar' && first(m, 'tipo') !== 'ingreso').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const vistos = new Set(subs().map(r => nrm(r.nombre))); let n = 0;
  for (const m of movs) {
    const k = nrm(m.nombre); if (!k || vistos.has(k)) continue; vistos.add(k);
    const rep = first(m, 'rep'), periodo = DIV[rep] ? rep : rep === 'bimestral' ? 'mensual' : 'mensual';
    const imp = Math.abs(+m.importe || 0) / (rep === 'bimestral' ? 2 : 1);
    await col.put({ id: gid(), kind: 'sub', nombre: m.nombre, importe: imp || '', periodo: [periodo], estado: ['revisar'], tipo: ['personal'], nota: 'Traído de Finanzas (' + (m.fecha || '') + ').', created: Date.now(), valores: {} }, {}); n++;
  }
  flash(n ? `${n} suscripciones traídas de Finanzas (en «Revisar»)` : 'No hay suscripciones nuevas en Finanzas (subcategoría «Suscripciones»)');
}

function render() { if (!root) return; paintResumen(); paintUso(); paintForm(); paintSaldos(); tabla?.render(); }

export async function mount(el) {
  root = el;
  el.innerHTML = `<div class="aj"><header class="fin-head aj-head"><div><h1>Ajustes</h1><p class="aj-sub">Lo que gastas en PABE y en tus servicios, al día.</p></div></header>
   <section class="aj-card" id="ajRes"></section>
   <div class="aj-grid"><section class="aj-card" id="ajForm"></section><section class="aj-card" id="ajUso"></section></div>
   <section class="aj-card" id="ajSaldos"></section>
   <section class="aj-card aj-tcard"><h3>Suscripciones y servicios</h3><p class="aj-note">Lo que pagas cada mes o cada año. «Al mes» reparte los anuales; Claude y Whisper se rellenan solos con lo medido. Con «Traer suscripciones de Finanzas» (menú de la tabla) se añaden las que ya tengas apuntadas allí.</p><div class="tb-host" id="ajTabla"></div></section></div>`;
  await col.init(); await tags.init(); seedTags();
  tabla = buildTabla($('#ajTabla', el));
  seedSubs().then(render).catch(() => {});
  on('change', d => { if (d.col === 'ajustes') render(); });
  on('remote', d => { if (d.col === 'ajustes') render(); });
  on('cfg', d => { if (d.col === 'ajustes') render(); });
  on('tags', () => tabla?.render());
  render();
}
export function enter() { render(); }
export function leave() {}
export function route() {}

export const agentDef = {
  nombre: 'Ajustes',
  context: () => { const r = resumen(); return `Gasto previsto del mes ${eur.format(r.prevision)}${r.presupuesto ? ' de ' + eur.format(r.presupuesto) : ''}.`; },
  tools: [
    { name: 'ver_gastos', label: 'Mirando tus gastos', description: 'Resumen de lo que gasta Patrick este mes: APIs de PABE (Claude y Whisper, medidas), suscripciones y servicios, presupuesto, límites y saldos estimados.',
      input_schema: { type: 'object', properties: {} },
      run: () => { const r = resumen(), c = cfg(); return {
        mes: mesDe(), presupuesto_eur: r.presupuesto || null, prevision_mes_eur: +r.prevision.toFixed(2), apis_hasta_hoy_eur: +r.api.toFixed(2), apis_a_fin_de_mes_eur: +r.ritmo.toFixed(2), suscripciones_al_mes_eur: +r.fijos.toFixed(2),
        claude: { llamadas: r.t.claude.n, usd: +r.t.claude.usd.toFixed(3), tokens_entrada: r.t.claude.in, tokens_salida: r.t.claude.out }, whisper: { minutos: Math.round(r.t.openai.seg / 60), usd: +r.t.openai.usd.toFixed(3) },
        por_trabajo: r.t.por, limites: c.lim || {},
        servicios: subs().map(s => ({ nombre: s.nombre, al_mes_eur: +mensual(s).toFixed(2), periodicidad: first(s, 'periodo'), estado: first(s, 'estado'), proximo: s.proximo || '' })) }; } },
  ]
};
