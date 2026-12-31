// Empresa · Facturas: igual que la web de la caja de empresa. Reglas y dibujo; los datos y los envíos los lleva fincajas.js.
import { esc, firma } from './cajaweb.js';
import { euros2 as euros, tieneIban, SIN_IBAN } from './emp-formato.js';
import * as REE from './emp-reembolsos.js';

const QUIENES = ['Todos', 'Patrick', 'Berna', 'Proveedor', 'Luis'];
const ACC = { la_tengo: 'La tengo', comentario: 'Comentario' };
const web = v => /^https?:\/\//i.test(String(v || '').trim()) ? String(v).trim() : '';
const num = v => Number.isFinite(v) ? v : null;
// verde rescatada, ámbar falta, azul esperando, gris el resto (lo que decide Luis)
const tono = e => /^rescatada/i.test(e) ? 'ok' : /^falta/i.test(e) ? 'falta' : /^esperando/i.test(e) ? 'espera' : 'gris';
const esLuis = e => /^sin factura posible|decide luis/i.test(e);
const quienDe = x => x.quien || (esLuis(x.estado) ? 'Luis' : /proveedor/i.test(x.estado) ? 'Proveedor' : /^falta\s*·\s*(patrick|berna)$/i.exec(x.estado)?.[1] || '');
const coincide = (x, q) => q === 'Todos' || quienDe(x).toLowerCase().includes(q.toLowerCase());
const diaMes = f => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f || ''); return m ? `${m[3]}/${m[2]}` : f || ''; };
const nF = n => `${n} ${n === 1 ? 'factura' : 'facturas'}`;
const cuantas = (D, q) => D.facturas.length ? D.facturas.filter(f => coincide(f, q)).length : D.proveedores.filter(p => coincide(p, q)).reduce((n, p) => n + (p.n || 0), 0);
// Filtros que se combinan: dentro de un grupo suman, y entre grupos se cumplen todos. Salen de «para_luis», «trim» y «accion»; si un campo no llega, su grupo no se enseña
const GRUPOS = [['luis', 'Para Luis', f => f.para_luis, 'para_luis_valores'], ['trim', 'Trimestre', f => f.trim], ['accion', 'Qué hacer', f => f.accion, 'acciones']];
const VACIO = { luis: [], trim: [], accion: [], prov: [], q: '' };
let F = { ...VACIO }, espera = null;
const NOMBRE = { '4T': 'Envío del 4T' }, nombreL = v => NOMBRE[v] || v, tonoL = v => /^nueva/i.test(v) ? 'ok' : /^dudosa/i.test(v) ? 'espera' : 'gris';
const plano = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const hayFiltro = () => !!(F.luis.length || F.trim.length || F.accion.length || F.prov.length || F.q);
const pasa = (f, menos) => GRUPOS.every(([k, , de]) => k === menos || !F[k].length || F[k].includes(de(f))) && (menos === 'prov' || !F.prov.length || F.prov.includes(f.proveedor)) && (!F.q || [f.proveedor, f.concepto].some(x => plano(x).includes(plano(F.q))));
const cuenta = (l, de) => { const m = new Map(); l.forEach(f => { const v = de(f); if (v) m.set(v, (m.get(v) || 0) + 1); }); return m; };
export const consulta = () => [...['luis', 'trim', 'accion', 'prov'].filter(k => F[k].length).map(k => [k, F[k].join('|')]), ...(F.q ? [['q', F.q]] : [])];
export function filtra(o = {}) { clearTimeout(espera); const l = k => String(o[k] || '').split('|').filter(Boolean); F = { luis: l('luis'), trim: l('trim'), accion: l('accion'), prov: l('prov'), q: String(o.q || '').trim() }; Object.assign(V, { abierta: null, sub: null, form: null }); }
// lo hecho y lo que decide Luis van detrás de lo que queda por hacer
const hecho = f => f.accion ? f.accion === 'Hecho' : tono(f.estado) === 'ok';
const porOrden = l => l.sort((a, b) => (num(a.orden) ?? Infinity) - (num(b.orden) ?? Infinity) || (b.importe || 0) - (a.importe || 0));
const suma = (l, k) => { const v = l.map(x => num(x[k])).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
function filtros(D) {
  const provs = [...cuenta(D.facturas.filter(f => pasa(f, 'prov')), f => f.proveedor)].filter(([p]) => !F.prov.includes(p)).sort((a, b) => a[0].localeCompare(b[0], 'es'));
  return `<div class="ffiltros" role="group" aria-label="Filtros">${GRUPOS.map(([k, t, de, lista]) => {
    const todos = cuenta(D.facturas, de); if (!todos.size) return '';
    const n = cuenta(D.facturas.filter(f => pasa(f, k)), de), vs = [...new Set([...(lista && Array.isArray(D[lista]) ? D[lista] : []), ...[...todos.keys()].sort()])];
    return `<div class="ffila"><span class="ffila-t">${t}</span><div class="fctl rwrap" role="group" aria-label="${t}"><button type="button" class="pb" aria-pressed="${!F[k].length}" data-e="filtro" data-k="${k}" data-v="">Todas</button>${vs.map(v => `<button type="button" class="pb" aria-pressed="${F[k].includes(v)}" data-e="filtro" data-k="${k}" data-v="${esc(v)}">${esc(k === 'luis' ? nombreL(v) : v)} (${n.get(v) || 0})</button>`).join('')}</div></div>`;
  }).join('')}<div class="ffila"><span class="ffila-t">Proveedor</span><div class="fctl fprovs"><select data-t="fac" data-k="prov" aria-label="Filtrar por proveedor"><option value="">${F.prov.length ? 'Añadir otro' : 'Todos'}</option>${provs.map(([p, n]) => `<option value="${esc(p)}">${esc(p)} (${n})</option>`).join('')}</select><input type="search" class="mbuscar" data-t="fac" data-k="q" placeholder="Buscar proveedor o concepto" aria-label="Buscar proveedor o concepto" value="${esc(F.q)}">${F.prov.map(p => `<span class="mchip mchip-on mchip-neutro">${esc(p)}<button type="button" class="mquitar" aria-label="Quitar filtro ${esc(p)}" data-e="filtro" data-k="prov" data-v="${esc(p)}">✕</button></span>`).join('')}</div></div></div>`;
}
// Importe e IVA de lo filtrado. El IVA es el de la factura; si no se conoce se dice, no se pone 0
function resumenF(l) {
  const iva = suma(l, 'iva_real'), sin = l.filter(f => num(f.iva_real) == null).length;
  return `<div class="fresumen"><dl class="mresumen" aria-label="Resumen de lo filtrado" aria-live="polite"><div><dt>Facturas</dt><dd><b>${l.length}</b></dd></div><div><dt>Importe</dt><dd><b>${euros(suma(l, 'importe') || 0)}</b></dd></div><div><dt>IVA</dt><dd>${iva == null ? '—' : `<b>${euros(iva)}</b>`}${sin ? `<small>${sin === l.length ? 'ninguna tiene el dato' : `falta el dato de ${sin} de ${l.length}`}</small>` : ''}</dd></div></dl>${hayFiltro() ? '<button type="button" class="mtodo" data-e="limpia">Quitar filtros</button>' : ''}</div>`;
}
const trimestres = fs => { const g = new Map(); fs.forEach(f => { const k = f.trim || 'Sin trimestre'; g.has(k) ? g.get(k).push(f) : g.set(k, [f]); }); return [...g].map(([t, l]) => ({ t, l: l.sort((a, b) => (b.ahorro_total ?? 0) - (a.ahorro_total ?? 0)), importe: l.reduce((s, f) => s + (f.importe || 0), 0) })); };

const V = { vista: 'factura', quien: 'Todos', abierta: null, sub: null, form: null, texto: '' };
const leer = (d, marcas) => ({ ...d, resumen: Number.isFinite(d?.resumen?.total) ? d.resumen : null, estados: d?.estados || [], proveedores: (d?.proveedores || []).filter(p => p?.proveedor).map(p => ({ ...p, estado: p.estado || '' })), facturas: (d?.facturas || []).filter(f => f?.n > 0).map(f => REE.esPersonal(f, marcas) ? REE.comoPersonal(f, REE.deQuien(marcas, f.n)) : { ...f, estado: f.estado || '' }) });

const chip = e => e ? `<span class="fchip fchip-${tono(e)}">${esc(e)}</span>` : '';
const iva = x => num(x.iva_pct) == null ? '' : `<span class="fchip fiva ${x.iva_pct > 0 ? 'fiva-con' : 'fchip-gris'}" title="${esc(x.iva_etiqueta)}">${x.iva_pct > 0 ? `IVA ${esc(x.iva_pct)} %` : 'Sin IVA'}</span>`;
const importe = (x, pend, msg) => { const a = num(x.ahorro_total); return `<span class="fimp"><b class="fimporte">${num(x.importe) == null ? 'Sin importe' : euros(x.importe)}</b>${a != null ? `<small class="fahorro-num">Ahorro ≈ ${euros(a)}</small>` : ''}${msg ? '<i class="pdot pdot-msg" role="img" aria-label="Mensaje por ver" title="Mensaje por ver"></i>' : pend ? '<i class="pdot" role="img" aria-label="Pendiente"></i>' : ''}</span>`; };
const desglose = x => [x.ahorro_iva, x.ahorro_is, x.ahorro_total].some(v => num(v) == null) ? '' : `<p class="fahorro-desglose">IVA ${euros(x.ahorro_iva)} · Sociedades ${euros(x.ahorro_is)} · Total ${euros(x.ahorro_total)}</p>`;

export const titulo = 'Facturas pendientes';
export const sub = C => C.fac?.actualizado ? 'Actualizado: ' + C.fac.actualizado : '';

export function html(C) {
  if (!C.fac) return '<div class="empty">Todavía no hay datos de facturas.</div>';
  const D = leer(C.fac, C.facM), M = C.facM, r = D.resumen;
  if (!D.proveedores.length && !D.facturas.length) return '<div class="empty">Todavía no hay datos de facturas.</div>';
  // botones, formulario e historial de una fila abierta
  const acciones = (key, n, prov, tengo, enlace, per) => {
    const f = V.form?.key === key ? V.form : null, env = f?.enviando, d = `data-key="${esc(key)}" data-n="${n ?? ''}" data-prov="${esc(prov)}"`, ph = f?.accion === 'la_tengo' ? 'Comentario (opcional)' : 'Escribe tu comentario';
    return (!f ? `<div class="acts">${web(enlace) ? `<a class="pb acceso" href="${esc(web(enlace))}" target="_blank" rel="noopener noreferrer">Abrir web</a>` : ''}${tengo ? `<button type="button" class="pb pb-ok" data-e="form" data-accion="la_tengo" ${d}>${tengo}</button>` : ''}${n != null ? `<button type="button" class="pb" data-e="personal" data-v="${per ? 'no' : 'si'}" ${d}>${per ? 'No es gasto personal' : 'Es gasto personal'}</button>` : ''}<button type="button" class="pb" data-e="form" data-accion="comentario" ${d}>Comentar</button></div>`
      : `<div class="pform"><textarea data-t="fac" maxlength="1000"${env ? ' disabled' : ''} aria-label="${ph}" placeholder="${ph}">${esc(V.texto)}</textarea><button type="button" class="pb pb-ok" data-e="enviar"${env || (f.accion === 'comentario' && !V.texto.trim()) ? ' disabled' : ''}>${env ? 'Enviando…' : f.accion === 'la_tengo' ? 'Enviar «La tengo»' : 'Enviar'}</button><button type="button" class="pb" data-e="cancelar"${env ? ' disabled' : ''}>Cancelar</button>${f.error ? '<span class="pq neg" role="alert">' + (f.error === 'iban' ? SIN_IBAN : 'No se pudo enviar. Inténtalo de nuevo.') + '</span>' : ''}</div>`)
      + M.filter(m => n != null ? m.n === n : m.n == null && m.proveedor === prov).map(m => `<div class="ped">${esc([firma(m), ACC[m.accion] || m.accion, m.texto].filter(Boolean).join(' · '))}${m.respuesta ? `<div class="ped-resp">${esc(m.respuesta)}</div>` : ''}</div>`).join('');
  };
  const filaF = (f, anidada) => {
    const key = 'f:' + f.n, luis = esLuis(f.estado), open = !luis && (anidada ? V.sub : V.abierta) === key, qh = !luis && f.accion && !hecho(f), que = f.instruccion || f.que, lado = qh ? f.instruccion || ' ' : /^(nueva|dudosa|ya )/i.test(f.para_luis || '') ? f.para_luis_motivo || ' ' : '', cl = `frow frow-f${lado ? ' frow-q' : ''}`;
    const cuerpo = `<span class="fd">${esc(diaMes(f.fecha))}</span><span class="fmain"><span class="fnom">${esc(anidada ? f.concepto || f.proveedor : f.proveedor)}</span>${!anidada && f.concepto ? `<small>${esc(f.concepto)}</small>` : ''}<span class="fmeta">${chip(f.estado)}${iva(f)}</span></span>${lado ? `<span class="fque"><span class="fchip fchip-${qh ? 'gris' : tonoL(f.para_luis)}">${esc(qh ? f.accion : nombreL(f.para_luis))}</span>${lado.trim() ? `<small>${esc(lado)}</small>` : ''}</span>` : ''}${importe(f, !luis && M.some(m => m.n === f.n && m.estado === 'pendiente'), C.enRojo(M.filter(m => m.n === f.n)))}`;
    if (luis) return `<div class="${cl}">${cuerpo}</div>`; // lo que decide Luis no se despliega ni admite acciones
    return `<div><button type="button" class="${cl}" aria-expanded="${open}" data-e="${anidada ? 'sub' : 'abrir'}" data-key="${key}">${cuerpo}</button>${open ? `<div class="mx-panel fpanel">${desglose(f)}${que && !(f.accion && hecho(f)) ? `<p><b>Qué hay que hacer</b>${esc(que)}</p>` : ''}${f.para_luis ? `<p><b>Para Luis</b>${esc([nombreL(f.para_luis), f.para_luis_motivo].filter(Boolean).join(' · '))}</p>` : ''}${'iva_real' in f ? `<p><b>IVA de la factura</b>${num(f.iva_real) == null ? '—' : euros(f.iva_real)}</p>` : ''}${f.nota ? `<p class="fnota">${esc(f.nota)}</p>` : ''}${acciones(key, f.n, f.proveedor, f.personal || tono(f.estado) === 'ok' ? null : 'La tengo', f.enlace, f.personal)}</div>` : ''}</div>`;
  };
  // con «accion» mandan los filtros nuevos; sin ella, se sigue eligiendo por quién
  const nuevo = D.facturas.some(f => f.accion), facts = D.facturas.filter(f => pasa(f) && (nuevo || coincide(f, V.quien))), porP = V.vista === 'proveedor' || !D.facturas.length;
  const repetido = p => D.proveedores.filter(x => x.proveedor === p.proveedor).length > 1, esDecide = f => esLuis(f.estado);
  // cada proveedor, con las cuentas de sus facturas filtradas. Los que solo tienen facturas y no están en la lista de proveedores van detrás
  const quedan = new Set(facts), provs = [];
  D.proveedores.forEach((x, i) => {
    if (!D.facturas.length) { if (coincide(x, V.quien)) provs.push({ x, key: 'p:' + i, suyas: [] }); return; }
    const suyas = facts.filter(f => f.proveedor === x.proveedor && (!repetido(x) || f.estado === x.estado)); if (!suyas.length) return;
    suyas.forEach(f => quedan.delete(f)); const todas = !hayFiltro() && (nuevo || V.quien === 'Todos');
    provs.push({ key: 'p:' + i, suyas, x: todas ? x : { ...x, n: suyas.length, importe: suma(suyas, 'importe') || 0, ahorro_iva: suma(suyas, 'ahorro_iva'), ahorro_is: suma(suyas, 'ahorro_is'), ahorro_total: suma(suyas, 'ahorro_total') } });
  });
  const sueltas = new Map(); quedan.forEach(f => { const k = f.proveedor + '|' + f.estado; sueltas.has(k) ? sueltas.get(k).push(f) : sueltas.set(k, [f]); });
  sueltas.forEach((l, k) => provs.push({ key: 'q:' + k, suyas: l, x: { proveedor: l[0].proveedor, estado: l[0].estado, n: l.length, importe: suma(l, 'importe') || 0, ahorro_iva: suma(l, 'ahorro_iva'), ahorro_is: suma(l, 'ahorro_is'), ahorro_total: suma(l, 'ahorro_total'), iva_pct: l.every(f => f.iva_pct === l[0].iva_pct) ? l[0].iva_pct : null, iva_etiqueta: l[0].iva_etiqueta, enlace: l[0].enlace } }));
  const luisP = p => p.suyas.length ? p.suyas.every(esDecide) : esLuis(p.x.estado), pL = provs.filter(luisP), pR = provs.filter(p => !luisP(p));
  const fL = facts.filter(esDecide), fP = facts.filter(f => f.personal), fR = facts.filter(f => !esDecide(f) && !f.personal), hacer = nuevo ? porOrden(fR.filter(f => !hecho(f))) : [], hechas = nuevo ? fR.filter(hecho) : fR;
  const nLuis = porP ? pL.reduce((s, { x }) => s + (x.n || 0), 0) : fL.length, hay = porP ? pR.length : fR.length + fP.length, nM = D.facturas.length ? facts.length : cuantas(D, V.quien), nP = new Set(provs.map(({ x }) => x.proveedor)).size;
  const total = r ? r.total : D.facturas.length, resc = r ? r.rescatadas || 0 : D.facturas.filter(f => tono(f.estado) === 'ok').length, falta = num(r?.importe_falta) ?? D.facturas.filter(f => tono(f.estado) !== 'ok').reduce((s, f) => s + (f.importe || 0), 0);
  const estados = new Map(D.estados.map(e => [e, 0])); if (!nuevo) facts.length ? facts.forEach(f => estados.set(f.estado, (estados.get(f.estado) || 0) + 1)) : provs.forEach(({ x }) => estados.set(x.estado, (estados.get(x.estado) || 0) + (x.n || 0)));
  const estadosP = (x, suyas) => { const l = [...new Set(suyas.map(f => f.estado))]; return hayFiltro() && l.length ? l.map(chip).join('') : chip(x.estado); };
  const bloque = (t, l) => `<section aria-label="${esc(t)}"><h3 class="fh ftrim">${esc(t)} · ${nF(l.length)} · ${euros(suma(l, 'importe') || 0)}</h3>${l.map(f => filaF(f)).join('')}</section>`;
  return `${num(r?.ahorro_total) != null ? `<details class="fahorro-card" data-d="ahorro"><summary>Si rescatamos todas, ahorramos ≈ ${euros(r.ahorro_total)}</summary>${num(r.ahorro_iva) != null ? `<div>IVA deducible: ${euros(r.ahorro_iva)}</div>` : ''}${num(r.ahorro_is) != null ? `<div>Impuesto de Sociedades${num(r.tipo_is) != null ? ` (${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(r.tipo_is * 100)} %)` : ''}: ${euros(r.ahorro_is)}</div>` : ''}${r.nota_ahorro ? `<p>${esc(r.nota_ahorro)}</p>` : ''}</details>` : ''}
  ${REE.panel(C)}
  <div class="fprog"><div class="fprog-txt"><b>${resc} de ${total} rescatadas (${total > 0 ? Math.round(resc / total * 100) : 0} %)</b><span>Falta: ${euros(falta)}</span></div><div class="fprog-bar" role="progressbar" aria-label="Facturas rescatadas" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${resc}"><i style="width:${total > 0 ? Math.min(100, resc / total * 100) : 0}%"></i></div></div>
  ${nuevo ? filtros(D) + resumenF(facts) : `<div class="fchips" aria-label="Facturas por estado">${[...estados].filter(([e]) => e).map(([e, n]) => `<span class="fchip fchip-${tono(e)}">${esc(e)} <b>(${n})</b></span>`).join('')}</div>
  <div class="fctl" role="group" aria-label="Quién"><span>Quién:</span>${QUIENES.map(q => `<button type="button" class="pb" aria-pressed="${V.quien === q}" data-e="quien" data-v="${q}">${q} (${cuantas(D, q)})</button>`).join('')}</div>`}
  <div class="fvistas" role="group" aria-label="Vista"><button type="button" aria-pressed="${!porP}" data-e="vista" data-v="factura">Facturas (${nM})</button><button type="button" aria-pressed="${porP}" data-e="vista" data-v="proveedor">Proveedores (${nP})</button></div>
  ${nuevo ? '' : `<div class="fmostrando" aria-live="polite">Mostrando ${nF(nM)}${porP ? ` de ${nP} ${nP === 1 ? 'proveedor' : 'proveedores'}` : ''}</div>`}
  ${porP ? pR.map(({ x, key, suyas }) => {
    const open = V.abierta === key, q = nuevo ? '' : quienDe(x), que = x.instruccion || x.que;
    return `<div><button type="button" class="frow" aria-expanded="${open}" data-e="abrir" data-key="${esc(key)}"><span class="fmain"><span class="fnom">${esc(x.proveedor)} <span class="fprovn">· ${nF(x.n || 0)}</span></span><span class="fmeta">${estadosP(x, suyas)}${iva(x)}${q ? `<span>${esc(q)}</span>` : ''}${x.prioridad ? `<span>Prioridad ${esc(x.prioridad.toLowerCase())}</span>` : ''}</span></span>${importe(x, M.some(m => m.proveedor === x.proveedor && m.estado === 'pendiente'), C.enRojo(M.filter(m => m.proveedor === x.proveedor)))}</button>${open ? `<div class="mx-panel fpanel">${desglose(x)}${que && tono(x.estado) !== 'ok' ? `<p><b>Qué hay que hacer</b>${esc(que)}</p>` : ''}${acciones(key, null, x.proveedor, tono(x.estado) === 'ok' ? null : x.n === 1 ? 'La tengo' : 'Las tengo todas', x.enlace)}${suyas.length ? `<div class="fsub">${suyas.map(f => filaF(f, 1)).join('')}</div>` : ''}</div>` : ''}</div>`;
  }).join('') : `${hacer.length ? bloque('Por hacer', hacer) : ''}${fP.length ? `<section aria-label="Gastos personales"><h3 class="fh ftrim">Gastos personales · no necesitan factura</h3>${fP.map(f => filaF(f)).join('')}</section>` : ''}${trimestres(hechas).map(t => bloque(nuevo ? `Hechas · ${t.t}` : t.t, t.l)).join('')}`}
  ${!hay && !nLuis ? '<div class="empty">No hay facturas para este filtro.</div>' : ''}
  ${nLuis ? `<details class="luis" data-d="${esc('luis' + V.vista + V.quien + JSON.stringify(F))}"${V.quien === 'Luis' || !hay ? ' open' : ''}><summary>Lo decide Luis (${nLuis})${num(r?.ahorro_is_luis) != null && !hayFiltro() ? `<span class="fluis-ahorro"> (si Luis las acepta sin factura: ≈ ${euros(r.ahorro_is_luis)} de Sociedades)</span>` : ''}</summary>${porP ? pL.map(({ x }) => `<div class="frow"><span class="fmain"><span class="fnom">${esc(x.proveedor)} <span class="fprovn">· ${nF(x.n || 0)}</span></span><span class="fmeta">${iva(x)}</span></span>${importe(x)}</div>`).join('') : trimestres(fL).flatMap(t => t.l).map(f => filaF(f)).join('')}</details>` : ''}
  ${web(D.sheet_url) ? `<a class="fexcel" href="${esc(web(D.sheet_url))}" target="_blank" rel="noopener noreferrer">Abrir el Excel completo</a>` : ''}`;
}

// desde el buzón: abre la factura o el proveedor del mensaje
export function ve({ n, proveedor }, C) { const i = (C.fac?.proveedores || []).filter(p => p?.proveedor).findIndex(p => p.proveedor === proveedor); F = { ...VACIO }; Object.assign(V, { quien: 'Todos', sub: null, form: null, vista: n != null ? 'factura' : 'proveedor', abierta: n != null ? 'f:' + n : 'p:' + i }); return `[data-key="${V.abierta}"]`; }
export function clic(b, C) {
  const { e, key, v } = b.dataset;
  if (e === 'quien' || e === 'vista') Object.assign(V, { [e]: v, abierta: null, sub: null, form: null });
  else if (e === 'filtro') { const k = b.dataset.k; clearTimeout(espera); F = { ...F, [k]: !v ? [] : F[k].includes(v) ? F[k].filter(x => x !== v) : [...F[k], v] }; Object.assign(V, { abierta: null, sub: null, form: null }); }
  else if (e === 'limpia') filtra();
  else if (e === 'abrir') Object.assign(V, { abierta: V.abierta === key ? null : key, sub: null, form: null });
  else if (e === 'sub') Object.assign(V, { sub: V.sub === key ? null : key, form: null });
  else if (e === 'form') { V.form = { key, n: b.dataset.n ? +b.dataset.n : null, proveedor: b.dataset.prov, accion: b.dataset.accion }; V.texto = ''; return C.pinta('textarea[data-t="fac"]'); }
  else if (e === 'cancelar') V.form = null;
  else if (e === 'enviar' || e === 'personal') {
    // «Es gasto personal» se envía al pulsarlo; si falla, queda el texto escrito para volver a enviarlo
    if (e === 'personal') { V.form = { key, n: +b.dataset.n, proveedor: b.dataset.prov, accion: 'comentario' }; V.texto = v === 'si' ? REE.SI : REE.NO; }
    const f = V.form, t = V.texto.trim(); if (!f || f.enviando || (f.accion === 'comentario' && !t)) return;
    if (tieneIban(t)) { V.form = { ...f, error: 'iban' }; return C.pinta(); }
    const env = V.form = { ...f, enviando: true, error: false };
    C.marcar('facturas_marcas', { n: f.n, proveedor: f.proveedor, accion: f.accion, texto: t || null }).then(() => { if (V.form === env) { V.form = null; V.texto = ''; } }, () => { if (V.form === env) V.form = { ...f, error: true }; }).finally(() => C.pinta());
  }
  C.pinta();
}
export function escribe(t, C, fin) {
  if (t.dataset.k === 'prov') { if (fin && t.value) { F = { ...F, prov: [...F.prov, t.value] }; Object.assign(V, { abierta: null, sub: null, form: null }); C.pinta(); } return; }
  if (t.dataset.k === 'q') { clearTimeout(espera); espera = setTimeout(() => { const q = t.value.trim(); if (q !== F.q) { F = { ...F, q }; C.pinta(); } }, 250); return; }
  V.texto = t.value; const b = t.parentElement.querySelector('[data-e="enviar"]'); if (b && V.form?.accion === 'comentario') b.disabled = !t.value.trim();
}
