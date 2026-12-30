// El dibujo de la caja, igual que la web de la caja de empresa (caja-render): gráficos, día a día, «Por proyecto» y modo gestión.
// Solo pinta: recibe los datos y devuelve HTML. Lo que se pulsa y lo que se envía está en fincajas.js.
import { SIN_IBAN } from './emp-formato.js';
import { mesNomina, tituloNominas } from '../cajas.js';

const PJK = [[/mik?[ck]?h?elet|miquelet|miqueletes/i, 'Mikeletes'], [/rodil|yboma/i, 'El Rodil'], [/idiak|hausammann/i, 'Idiakez'], [/miramar\s*fuenter/i, 'Miramar Fuenterrabía'], [/miramar\s*(san\s*seb|donosti|ss)/i, 'Miramar San Sebastián'], [/miramar/i, 'Miramar'], [/lekumberri/i, 'Lekumberri'], [/bergara/i, 'Bergara'], [/aldapeta/i, 'Aldapeta'], [/alkain/i, 'Alkain'], [/albatros/i, 'Albatros'], [/irusta|josh/i, 'Irusta OS'], [/francis/i, 'Francis y Marta'], [/lucas fox|irina/i, 'Lucas Fox (comisiones)'], [/proyectos? nuevos?/i, 'Proyectos nuevos (previsión)'], [/n[oó]mina|alquiler|renting|\biva\b|irpf|seguridad social|hacienda|diputaci|paga extra|leire|idoia|aplazamiento|autónomo|software|seguro|coche|combustible|amueblamiento|kave|sklum|infrared|redes|publicidad|comidas|provisi|retenci|andrew|roxana|plataformas|aparejador/i, 'Estructura']];
const PJEND = ['Proyectos nuevos (previsión)', 'Estructura', 'Otros', 'Personal'];
const pjName = m => String(m.proyecto || '').trim() || PJK.find(([r]) => r.test(String(m.concepto || '')))?.[1] || 'Otros';

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const pd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
const NF = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
export const eur = n => (Math.round(n) < 0 ? '−' : '') + NF.format(Math.abs(Math.round(n))) + ' €';
const sg = v => (v > 0 ? '+' : '') + eur(v);
const HZ = () => { const d = today(); d.setMonth(d.getMonth() + 3); return d; };
const fdl = d => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }), wd = d => d.toLocaleDateString('es-ES', { weekday: 'long' });
export const ACCIONES = { emitir_factura: 'Emitir factura', pagar: 'Pagar', pagar_urgente: 'Urgente: pagar ya', comentario: 'Comentario', abre_holded: 'Abrió Holded', abre_santander: 'Abrió Santander' };
const FH = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const fechaHora = iso => { const t = new Date(iso || NaN); if (isNaN(t)) return ''; const p = {}; FH.formatToParts(t).forEach(x => { p[x.type] = x.value; }); return `${p.day}/${p.month} ${p.hour}:${p.minute}`; };
export const firma = p => [p?.autor, fechaHora(p?.created_at)].filter(Boolean).join(' · ');

/* ---------- acciones de cada línea ---------- */
// Sin acciones: lo personal, combustible, tarjeta y domiciliados. Ni punto, ni panel, ni botones.
const sinAcciones = m => m.caja === 'personal' || /coche|combustible|gasolina/i.test(String(m.concepto || '')) || /^\s*no necesita factura/i.test(String(m.factura || ''));
const facCls = f => /por emitir|falta factura/i.test(f) ? 'fac-warn' : /emitida|recibida/i.test(f) ? 'fac-ok' : 'fac-gris';
const tipoDe = m => m.tipo === 'cobro' || m.tipo === 'pago' ? m.tipo : m.v > 0 ? 'cobro' : 'pago';
const ICO = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2 3h12v8H7.5L4.5 14v-3H2z" stroke-linejoin="round"/></svg>';
const SANTANDER_URL = 'https://empresas3.gruposantander.es/paas/loginnwe/', HOLDED_URL = 'https://app.holded.com/'; // nunca llevan datos de la línea ni la clave
const dinero = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });
const numero = n => Number(n).toFixed(2).replace('.', ',');
const con = (o, txt, num) => o && typeof o === 'object' && txt.every(k => typeof o[k] === 'string') && num.every(k => Number.isFinite(o[k])) ? o : null;
const fichaDe = m => tipoDe(m) === 'cobro' ? con(m.ficha, ['cliente', 'concepto'], ['base', 'iva_pct', 'iva', 'total']) : null;
const pagoDe = m => tipoDe(m) === 'pago' ? con(m.pago, ['beneficiario', 'concepto'], ['importe']) : null;
const idCaja = c => c === 'constructora' ? 'constructora' : 'actual';
// «propia»: la fecha que tiene en la caja de empresa, cuando aquí se enseña en otra (lo vencido se ve hoy)
const petsDe = (m, pets, refN) => { const r = String(m.ref || '').trim(); return !r ? [] : pets.filter(p => p.ref === r && idCaja(m.caja) === p.caja && (refN[idCaja(m.caja) + r] === 1 || !p.fecha || p.fecha === (m.propia || m.fecha))); };
const pendiente = (ps, a) => ps.some(p => p.estado === 'pendiente' && p.accion === a);
const porEmitir = m => /por emitir/i.test(String(m.factura || ''));
const tienePendiente = (m, ps) => ps.some(p => p.estado === 'pendiente') || porEmitir(m);

function accesoHTML(m, ps) {
  const f = fichaDe(m), p = pagoDe(m); if (!f && !p) return ['', ''];
  const campo = (label, value, numeric, copyValue) => `<div class="dato"><span class="dato-label">${esc(label)}</span><span class="dato-value">${esc(numeric ? dinero.format(value) + ' €' : value)}</span><button type="button" class="pb" data-act="copiar" data-copy="${esc(copyValue ?? (numeric ? numero(value) : value))}" aria-label="Copiar ${esc(label)}">Copiar</button><span class="copy-status" role="status" aria-live="polite"></span></div>`;
  const cl = f ? (porEmitir(m) || pendiente(ps, 'emitir_factura') ? 'pb-pri' : '') : pendiente(ps, 'pagar_urgente') ? 'pb-urg pb-urg-fuerte' : pendiente(ps, 'pagar') ? 'pb-pri' : '';
  const link = `<a class="pb acceso ${cl}" data-act="abrir" data-accion="${f ? 'abre_holded' : 'abre_santander'}" href="${f ? HOLDED_URL : SANTANDER_URL}" target="_blank" rel="noopener noreferrer">${f ? 'Emitir en Holded' : 'Pagar en Santander'}</a>`;
  const iva = f && String(f.iva_pct).replace('.', ','), nota = (f || p).nota;
  return [link, `<details class="datos"><summary class="pb">${f ? 'Datos de la factura' : 'Datos del pago'}</summary><div class="datos-body">`
    + (f ? campo('Cliente', f.cliente) + campo('Concepto', f.concepto) + campo('Base', f.base, 1) + campo('IVA (%)', iva + ' %', 0, iva) + campo('IVA', f.iva, 1) + campo('Total', f.total, 1)
      : campo('Beneficiario', p.beneficiario) + campo('Importe', p.importe, 1) + campo('Concepto de la transferencia', p.concepto) + (typeof p.factura === 'string' && p.factura ? campo('Nº de factura', p.factura) : ''))
    + (typeof nota === 'string' && nota ? `<small class="datos-nota">${esc(nota)}</small>` : '') + (p ? '<small class="datos-nota">La cuenta del beneficiario está guardada en Santander/Holded; aquí no se muestra.</small>' : '') + '</div></details>'];
}

/* ---------- etiquetas: el tono sale del nombre, el mismo en todas partes ---------- */
export const tono = n => { let h = 0; for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0; return (h * 137) % 360; };
function etiquetasHTML(m, editar) {
  const c = String(m.categoria || '').trim(), s = String(m.subcategoria || '').trim(), st = `style="--h:${tono(c)}"`, per = m.caja === 'personal';
  // cada etiqueta abre todos sus movimientos: las personales, en Movimientos de PABE; las de empresa, en la sección Movimientos de la caja
  const emp = sub => `<a class="mchip ${sub ? 'mchip-sub' : ''}" ${st} href="#finanzas/empresa?${esc(new URLSearchParams({ sec: 'movimientos', ...(sub ? { sub: c + '>' + s } : { cat: c }) }))}" data-emp title="Ver todos sus movimientos">${esc(sub ? s : c)}</a>`;
  const uno = (cls, t, sub) => per ? `<a class="mchip ${cls}" ${st} href="#finanzas/movs" data-c="${esc(c)}"${sub ? ` data-s="${esc(s)}"` : ''}>${esc(t)}</a>` : emp(sub);
  const h = (c ? uno('', c) + (s && (s !== c || !per) ? uno('mchip-sub', s, 1) : '') : '') + (editar && per && m.ed != null ? `<button type="button" class="cw-ed" data-ed="${m.ed}" title="Cambiar categoría" aria-label="Cambiar categoría">✎</button>` : '');
  return h ? `<span class="mcats">${h}</span>` : '';
}

// Panel de una línea: solo en modo gestión o en la línea abierta
function lineaHTML(m, key, pets, ui, refN, v) {
  const abierta = v.abierta === key, libre = sinAcciones(m);
  if (m.caja === 'personal' || (!v.gestion && (!abierta || libre))) return '';
  const tipo = tipoDe(m), fac = String(m.factura || '').trim(), ref = String(m.ref || '').trim();
  let h = `<span class="mx${v.gestion ? '' : ' mx-panel' + (v.anim ? ' mx-anim' : '')}" data-key="${esc(key)}">`;
  if (fac) h += `<span class="fac ${facCls(fac)}">${esc(fac)}</span>`;
  h += `<span class="mfecha">${tipo === 'cobro' ? 'Cobro' : 'Pago'}: ${esc(m.d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }))}</span>`;
  const ps = petsDe(m, pets, refN), [link, datos] = libre ? ['', ''] : accesoHTML(m, ps);
  if (!libre && (ref || link)) {
    const u = ui?.key === key ? ui : null, menu = u?.mode === 'menu';
    const b = (a, cl = '') => `<button type="button" class="pb ${cl}" data-act="pedir" data-accion="${a}">${ACCIONES[a]}</button>`;
    const mas = !ref ? '' : tipo === 'cobro' ? (/emitida/i.test(fac) ? '' : b('emitir_factura', porEmitir(m) ? 'pb-pri' : '')) : b('pagar') + b('pagar_urgente', 'pb-urg');
    h += `<span class="acts">${link}${ref ? `<button type="button" class="pb pb-ico" data-act="comentar" aria-label="Comentario" title="Comentario">${ICO}</button>` : ''}${mas ? `<button type="button" class="pb pmas${!link && tipo === 'cobro' && porEmitir(m) ? ' pb-pri' : ''}" data-act="menu" aria-expanded="${!!menu}">Más</button>` : ''}${datos}</span>`;
    if (mas) h += `<span class="mas-menu"${menu ? '' : ' hidden'}><small>Petición a Claude</small>${mas}</span>`;
    if (u?.mode === 'comentario') h += `<span class="pform"><textarea maxlength="1000" rows="2" aria-label="Comentario" placeholder="Comentario sobre esta línea">${esc(u.texto || '')}</textarea><button type="button" class="pb pb-ok" data-act="enviar-comentario">Enviar</button><button type="button" class="pb" data-act="cancelar">Cancelar</button>${u.iban ? `<span class="pq neg" role="alert">${SIN_IBAN}</span>` : ''}</span>`;
    if (u?.mode === 'confirm') h += `<span class="pform">${u.error ? '<span class="neg">No se pudo enviar.</span> ' : ''}<span class="pq">¿Enviar? <b>${esc(ACCIONES[u.accion] || '')}</b>${u.texto ? ` «${esc(u.texto)}»` : ''}</span><button type="button" class="pb pb-ok" data-act="si">Sí</button><button type="button" class="pb" data-act="no">No</button></span>`;
    if (u?.mode === 'enviando') h += '<span class="pform">Enviando…</span>';
    ps.sort((a, c) => String(a.created_at || '').localeCompare(String(c.created_at || ''))).forEach(p => {
      const quien = firma(p);
      h += `<span class="ped">${quien ? esc(quien) + ' · ' : ''}<b>${esc(ACCIONES[p.accion] || p.accion)}</b>${p.accion === 'comentario' && p.texto ? `: «${esc(p.texto)}»` : ''}${/^abre_/.test(p.accion) ? '' : ' · ' + esc(p.estado || 'pendiente')}</span>`;
      if (p.respuesta) h += `<span class="ped-resp">${esc(p.respuesta)}</span>`;
    });
  }
  return h + '</span>';
}

// Las nóminas del mismo día y del mismo mes salen en una sola línea con la suma; al pulsarla se ven los pagos que lleva dentro.
// Solo cambia el dibujo: los movimientos siguen siendo los mismos. Devuelve movimientos sueltos y grupos { mes, ms, v, k }
function agrupar(ms) {
  const g = new Map(), out = [];
  for (const m of ms) { const mes = mesNomina(m), k = mes && m.fecha.slice(0, 10) + mes; if (!mes) { out.push(m); continue; } if (g.has(k)) g.get(k).ms.push(m); else { g.set(k, { mes, ms: [m] }); out.push(g.get(k)); } }
  return out.map(x => !x.ms ? x : x.ms.length < 2 ? Object.assign(x.ms[0], { mes: x.mes }) : { ...x, k: x.ms[0].k, d: x.ms[0].d, v: x.ms.reduce((a, m) => a + m.v, 0), estado: x.ms.some(m => m.estado === 'previsto') ? 'previsto' : '', concepto: tituloNominas(x.mes, x.ms), et: x.ms.find(m => /^n[oó]minas?/i.test(m.subcategoria || '')) || x.ms[0] });
}

function porProyecto(movs, linea, titulo) {
  if (!movs.length) return '<div class="empty">Sin movimientos previstos.</div>';
  const g = {}; movs.forEach(m => { const n = pjName(m); (g[n] ||= { n, ms: [], in: 0, out: 0 }).ms.push(m); m.v > 0 ? g[n].in += m.v : g[n].out += m.v; });
  const L = Object.values(g).sort((a, b) => PJEND.indexOf(a.n) - PJEND.indexOf(b.n) || a.ms[0].d - b.ms[0].d);
  const f = d => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? '2-digit' : undefined });
  return `<div class="pjsum"><div class="pjr pjhd"><span>${titulo}</span><span>Entra</span><span>Sale</span><span>Neto</span></div>` + L.map((p, i) => `<div class="pjr"><span><button type="button" class="pjl" data-ir="cwPj${i}">${esc(p.n)}</button></span><span class="pos">${p.in ? sg(p.in) : '–'}</span><span class="neg">${p.out ? eur(p.out) : '–'}</span><span class="${p.in + p.out < 0 ? 'neg' : 'pos'}"><b>${sg(p.in + p.out)}</b></span></div>`).join('') + '</div>'
    + L.map((p, i) => `<div class="pj" id="cwPj${i}"><div class="pjt"><b>${esc(p.n)}</b><span>${p.in ? `entra <span class="pos">${sg(p.in)}</span>` : ''}${p.in && p.out ? ' · ' : ''}${p.out ? `sale <span class="neg">${eur(p.out)}</span>` : ''}</span></div>` + agrupar(p.ms).map(function fila(m) { if (m.ms) { const [a, abierto] = linea.grupo(m, 'p'); return `<div class="pjm"><span class="d">${f(m.d)}</span><span class="${m.estado ? 'p' : ''}"${a}>${esc(m.concepto)}${linea.msg(m)}</span><span class="v ${m.v < 0 ? 'neg' : 'pos'}">${sg(m.v)}</span></div>${abierto ? `<div class="nom-det">${m.ms.map(fila).join('')}</div>` : ''}`; }
      const key = 'p' + m.k, a = linea.attrs(m, key); return `<div class="pjm"><span class="d"${a[1]}>${f(m.d)}</span><span class="${m.estado === 'previsto' ? 'p' : ''}"${a[0]}>${esc(m.concepto || '')}${linea.msg(m)}</span><span class="v ${m.v < 0 ? 'neg' : 'pos'}"${a[1]}>${sg(m.v)}${linea.dot(m)}</span>${linea(m, key)}</div>`; }).join('') + '</div>').join('');
}

/* ---------- la caja ----------
   c = { disponible, colchon, fecha_txt, movimientos, desglose?, hoy?: [[texto, importe, clase]], iniciales? } */
export function pintar(c, { peticiones: pets = [], ui = null, gestion = false, abierta = null, anim = false, titulo = 'Proyecto', chip = () => '', acumulado = () => '' } = {}) {
  const fin = HZ(), movs = (c.movimientos || []).map(m => ({ ...m, d: pd(m.fecha), v: +m.importe })).filter(m => m.d && isFinite(m.v) && m.d <= fin).sort((a, b) => a.d - b.d);
  const refN = {}; movs.forEach((m, i) => { m.k = i; const r = String(m.ref || '').trim(); if (r) { const k = idCaja(m.caja) + r; refN[k] = (refN[k] || 0) + 1; } });
  const v = { gestion, abierta, anim }, linea = (m, key) => lineaHTML(m, key, pets, ui, refN, v);
  linea.attrs = (m, key) => gestion || sinAcciones(m) ? ['', ''] : [` data-linea="${esc(key)}" role="button" tabindex="0" aria-expanded="${abierta === key}"`, ` data-linea="${esc(key)}"`];
  linea.dot = m => !gestion && !sinAcciones(m) && tienePendiente(m, petsDe(m, pets, refN)) ? '<i class="pdot" role="img" aria-label="Pendiente" title="Pendiente"></i>' : '';
  linea.msg = m => (m.ms || [m])[0].caja === 'personal' ? '' : chip([...new Set((m.ms || [m]).flatMap(x => petsDe(x, pets, refN)))]); // marca de mensajes, junto al concepto
  // grupo de nóminas: abierto si se ha pulsado, si está abierta una línea de dentro o en modo gestión
  linea.grupo = (g, pre) => { const key = pre + 'g' + g.k; g.ms.forEach(m => { (m.grupo ||= {})[pre] = key; }); const ab = gestion || abierta === key || g.ms.some(m => abierta === pre + m.k); return [gestion ? '' : ` data-linea="${key}" role="button" tabindex="0" aria-expanded="${ab}"`, ab]; };
  const activas = movs.filter(m => !sinAcciones(m)), vistas = new Set(movs.flatMap(m => petsDe(m, pets, refN)));
  const emitir = activas.filter(m => fichaDe(m) && (porEmitir(m) || pendiente(petsDe(m, pets, refN), 'emitir_factura')));
  const pagarHoy = activas.filter(m => tipoDe(m) === 'pago' && (m.d <= today() || pendiente(petsDe(m, pets, refN), 'pagar_urgente')));
  const trabajo = (ms, pre) => ms.map(m => `<div class="trabajo-linea"><b>${esc(m.concepto || '')}</b><span class="trabajo-importe">${dinero.format(m.v)} €</span>${lineaHTML(m, pre + m.k, pets, ui, refN, { gestion: true })}</div>`).join('');
  const col = +c.colchon || 0, inicio = +c.disponible || 0;
  const out = {
    lineas: movs, lineaDe: p => movs.findIndex(m => petsDe(m, pets, refN).includes(p)), nPendientes: activas.filter(m => tienePendiente(m, petsDe(m, pets, refN))).length + pets.filter(p => p.estado === 'pendiente' && !vistas.has(p)).length,
    accesos: activas.some(m => fichaDe(m) || pagoDe(m)), nEmitir: emitir.length, nPagarHoy: pagarHoy.length, emitir: trabajo(emitir, 'e'), pagarHoy: trabajo(pagarHoy, 'h'),
    sub: `Próximos 3 meses (hasta el ${fin.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}) · saldo al cierre de cada día si todo se cobra y se paga en la fecha prevista · dato de ${c.fecha_txt || 'fecha sin indicar'}${col ? ' · colchón ' + eur(col) : ''}`,
  };
  const days = {}; movs.forEach(m => (days[m.fecha.slice(0, 10)] ||= { d: m.d, ms: [] }).ms.push(m));
  const G = Object.keys(days).sort().map(k => ({ k, ...days[k] })), cls = x => x < 0 ? 'rojo' : x < col ? 'bajo' : '';

  // Hoy
  const d = c.desglose, campos = ['santander', 'wallet', 'caja_real', 'provisionado_total', 'disponible_libre'];
  const hay = d && campos.every(k => Number.isFinite(d[k])) && Array.isArray(d.provisionado) && d.provisionado.every(p => p && typeof p.concepto === 'string' && Number.isFinite(p.importe)) && (campos.some(k => d[k] !== 0) || d.provisionado.some(p => p.importe !== 0));
  const pendingOn = day => hay ? d.provisionado.reduce((s, p) => { const f = pd(p.fecha); return !f || f > day ? s + Math.abs(p.importe) : s; }, 0) : 0;
  const menos = x => '−' + eur(Math.abs(x)), fuente = `dato de ${esc(c.fecha_txt || '')}`;
  const filasHoy = c.hoy || (hay && [['Caja real (Santander + Wallet)', eur(inicio), 'hoy-real'], ['Santander', eur(d.santander)], ['Holded Wallet', eur(d.wallet)], ...d.provisionado.map(p => [p.concepto, menos(p.importe), 'hoy-provisionado']), ['Provisionado (no disponible)', menos(d.provisionado_total), 'hoy-provisionado'], ['Caja disponible', eur(d.disponible_libre), 'hoy-disponible']]);
  const hoy = filasHoy ? '<div class="it hoy-detalle">' + filasHoy.map(([t, x, k = '']) => `<span class="${k}">${esc(t)}</span><span class="v ${k}">${esc(x)}</span>`).join('') + `<small class="hoy-source">${fuente}</small></div>`
    : `<div class="it"><span>Caja real (Santander + Wallet)</span><span class="v"></span></div><div class="sal">${eur(inicio)}<small>${fuente}</small></div>`;
  let s = inicio, h = `<div class="tday ${cls(s)}"><div class="dt">Hoy<small>${fdl(today())}</small></div>${hoy}</div>`;

  // Día a día
  for (const g of G) {
    s += g.ms.reduce((a, m) => a + m.v, 0);
    const disp = s - pendingOn(g.d);
    const filas = agrupar(g.ms).sort((a, b) => b.v - a.v), ult = filas.filter(m => m.mes && m.mes !== 'extra').sort((a, b) => b.mes.localeCompare(a.mes))[0], ac = ult && acumulado(g.k);
    const suma = m => m === ult && ac ? `<small class="nom-ac">${esc(ac)}</small>` : '';
    const its = filas.map(function fila(m) {
      if (m.ms) { const [a, abierto] = linea.grupo(m, 'd'); return `<span class="${m.estado ? 'p' : ''}"${a}>${esc(m.concepto)}${linea.msg(m)}</span><span class="v ${m.v < 0 ? 'neg' : 'pos'}">${sg(m.v)}</span>${suma(m)}${etiquetasHTML(m.et)}${abierto ? `<div class="it nom-det">${m.ms.map(fila).join('')}</div>` : ''}`; }
      const key = 'd' + m.k, a = linea.attrs(m, key);
      return `<span class="${m.estado === 'previsto' ? 'p' : ''}" data-bz-l="${m.k}"${a[0]}>${esc(m.concepto || '')}${linea.msg(m)}</span><span class="v ${m.v < 0 ? 'neg' : 'pos'}"${a[1]}>${sg(m.v)}${linea.dot(m)}</span>${suma(m)}${etiquetasHTML(m, 1)}${linea(m, key)}`; }).join('');
    const sal = c.unSaldo ? `<span class="sal-disponible"><small>Caja</small><strong>${eur(s)}</strong></span>`
        : `<span class="sal-real"><small>Caja real</small><span>${eur(s)}</span></span><span class="sal-disponible"><small>Caja disponible</small><strong>${eur(disp)}</strong></span>`;
    h += `<div class="tday ${cls(disp)}"><div class="dt">${fdl(g.d)}<small>${wd(g.d)}</small></div><div class="it">${its}</div><div class="sal sal-detalle">${sal}</div></div>`;
  }
  out.tl = h + (movs.length ? '' : '<div class="empty">Sin movimientos previstos.</div>');
  out.pj = porProyecto(movs, linea, titulo);

  // Gráficos
  const serie = [{ d: today(), s: inicio }]; let sb = inicio;
  for (const g of G) { sb += g.ms.reduce((a, m) => a + m.v, 0); if (g.d >= serie[0].d) serie.push({ d: g.d, s: sb }); else serie[0].s = sb; }
  out.draw = (e45, e3) => { const h45 = today(); h45.setDate(h45.getDate() + 45); if (e45) grafico(e45, h45, serie, movs, col); if (e3) grafico(e3, fin, serie, movs, col); };
  return out;
}

function grafico(f, hasta, serie, movs, col) {
  const prev = serie.filter(p => p.d <= hasta); if (prev[prev.length - 1].d < hasta) prev.push({ d: hasta, s: prev[prev.length - 1].s });
  const low = prev.reduce((m, p) => p.s < m.s ? p : m), W = f.clientWidth, H = f.clientHeight; if (!W) { f.innerHTML = ''; return; }
  const L = W < 520 ? 44 : 64, R = 16, T = 16, B = 28, iw = W - L - R, ih = H - T - B, x0 = prev[0].d, x1 = prev[prev.length - 1].d, sx = d => L + (d - x0) / (x1 - x0 || 1) * iw;
  const agg = {}; movs.filter(m => m.d >= x0 && m.d <= x1).forEach(m => { const a = agg[m.d.getTime()] ||= { d: m.d, c: 0, p: 0 }; if (m.v > 0) a.c += m.v; else a.p += m.v; });
  const vals = prev.map(p => p.s).concat([0, col], Object.values(agg).flatMap(a => [a.c, a.p])), mx = Math.max(...vals), mn = Math.min(...vals);
  const step = 10 ** Math.floor(Math.log10(Math.max(1, (mx - mn) / 4))), nice = Math.ceil((mx - mn) / 4 / step) * step || 1;
  const lo = Math.floor(mn / nice) * nice, hi = Math.ceil(mx / nice) * nice, sy = v => T + (hi - v) / (hi - lo || 1) * ih;
  const linea = (v, st) => `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" ${st}/>`;
  let g = ''; for (let v = lo; v <= hi + 1e-6; v += nice) g += linea(v, 'stroke="var(--line)"') + `<text x="${L - 6}" y="${sy(v) + 4}" text-anchor="end">${(v / 1000).toLocaleString('es-ES')}k</text>`;
  g += linea(0, 'stroke="var(--ink)"'); if (col) g += linea(col, 'stroke="var(--pat)" stroke-width="2" stroke-dasharray="6 5"');
  const span = (x1 - x0) / 864e5;
  for (let y = x0.getFullYear(), m = x0.getMonth(); new Date(y, m, 1) <= x1; m++) for (const n of (W < 520 || span > 100) ? [1] : [1, 15]) {
    const d = new Date(y, m, n); if (d < x0 || d > x1) continue;
    g += `<line x1="${sx(d)}" x2="${sx(d)}" y1="${T + ih}" y2="${T + ih + 4}" stroke="var(--mute)"/><text x="${sx(d)}" y="${H - 8}" text-anchor="middle">${fdl(d)}</text>`;
  }
  const bw = Math.max(3, Math.min(10, iw / (span || 90))), y0 = sy(0);
  for (const a of Object.values(agg)) { const x = sx(a.d) - bw / 2, dia = a.d.toLocaleDateString('es-ES');
    if (a.c) { const h = Math.abs(sy(a.c) - y0); g += `<rect x="${x}" y="${y0 - h}" width="${bw}" height="${Math.max(1, h)}" fill="var(--hecho)" opacity=".8"><title>Cobros ${dia}: ${eur(a.c)}</title></rect>`; }
    if (a.p) { const h = Math.abs(sy(a.p) - y0); g += `<rect x="${x}" y="${y0}" width="${bw}" height="${Math.max(1, h)}" fill="var(--bloq)" opacity=".8"><title>Pagos ${dia}: ${eur(a.p)}</title></rect>`; } }
  const pts = prev.map((p, i) => (i ? `${sx(p.d)},${sy(prev[i - 1].s)} ` : '') + `${sx(p.d)},${sy(p.s)}`).join(' ');
  g += `<polygon points="${sx(x0)},${y0} ${pts} ${sx(x1)},${y0}" fill="var(--ink)" opacity=".06"/><polyline points="${pts}" fill="none" stroke="var(--ink)" stroke-width="2.5"/>`;
  prev.forEach(p => { g += `<circle cx="${sx(p.d)}" cy="${sy(p.s)}" r="3" fill="${p.s < 0 ? 'var(--bloq)' : 'var(--ink)'}"><title>${p.d.toLocaleDateString('es-ES')}: ${eur(p.s)}</title></circle>`; });
  const fuera = sx(low.d) > W * .7;
  g += `<text x="${sx(low.d) + (fuera ? -8 : 8)}" y="${sy(low.s) + 18}" text-anchor="${fuera ? 'end' : 'start'}" style="fill:var(--bloq)">${eur(low.s)} · ${fdl(low.d)}</text>`;
  f.innerHTML = `<svg viewBox="0 0 ${W} ${H}">${g}</svg>`;
}
