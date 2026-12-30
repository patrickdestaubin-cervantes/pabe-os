// Empresa · Facturas: igual que la web de la caja de empresa. Reglas y dibujo; los datos y los envíos los lleva fincajas.js.
import { esc, firma } from './cajaweb.js';
import { euros2 as euros, tieneIban, SIN_IBAN } from './emp-formato.js';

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
const trimestres = fs => { const g = new Map(); fs.forEach(f => { const k = f.trim || 'Sin trimestre'; g.has(k) ? g.get(k).push(f) : g.set(k, [f]); }); return [...g].map(([t, l]) => ({ t, l: l.sort((a, b) => (b.ahorro_total ?? 0) - (a.ahorro_total ?? 0)), importe: l.reduce((s, f) => s + (f.importe || 0), 0) })); };

const V = { vista: 'proveedor', quien: 'Todos', abierta: null, sub: null, form: null, texto: '' };
const leer = d => ({ ...d, resumen: Number.isFinite(d?.resumen?.total) ? d.resumen : null, estados: d?.estados || [], proveedores: (d?.proveedores || []).filter(p => p?.proveedor).map(p => ({ ...p, estado: p.estado || '' })), facturas: (d?.facturas || []).filter(f => f?.n > 0).map(f => ({ ...f, estado: f.estado || '' })) });

const chip = e => e ? `<span class="fchip fchip-${tono(e)}">${esc(e)}</span>` : '';
const iva = x => num(x.iva_pct) == null ? '' : `<span class="fchip fiva ${x.iva_pct > 0 ? 'fiva-con' : 'fchip-gris'}" title="${esc(x.iva_etiqueta)}">${x.iva_pct > 0 ? `IVA ${esc(x.iva_pct)} %` : 'Sin IVA'}</span>`;
const importe = (x, pend, msg) => { const a = num(x.ahorro_total); return `<span class="fimp">${a != null ? `<b class="fahorro-num">Ahorro ≈ ${euros(a)}</b>` : ''}<span class="${a != null ? 'fimporte-menor' : ''}">${euros(x.importe || 0)}</span>${msg ? '<i class="pdot pdot-msg" role="img" aria-label="Mensaje por ver" title="Mensaje por ver"></i>' : pend ? '<i class="pdot" role="img" aria-label="Pendiente"></i>' : ''}</span>`; };
const desglose = x => [x.ahorro_iva, x.ahorro_is, x.ahorro_total].some(v => num(v) == null) ? '' : `<p class="fahorro-desglose">IVA ${euros(x.ahorro_iva)} · Sociedades ${euros(x.ahorro_is)} · Total ${euros(x.ahorro_total)}</p>`;

export const titulo = 'Facturas pendientes';
export const sub = C => C.fac?.actualizado ? 'Actualizado: ' + C.fac.actualizado : '';

export function html(C) {
  if (!C.fac) return '<div class="empty">Todavía no hay datos de facturas.</div>';
  const D = leer(C.fac), M = C.facM, r = D.resumen;
  if (!D.proveedores.length && !D.facturas.length) return '<div class="empty">Todavía no hay datos de facturas.</div>';
  // botones, formulario e historial de una fila abierta
  const acciones = (key, n, prov, tengo, enlace) => {
    const f = V.form?.key === key ? V.form : null, env = f?.enviando, d = `data-key="${esc(key)}" data-n="${n ?? ''}" data-prov="${esc(prov)}"`, ph = f?.accion === 'la_tengo' ? 'Comentario (opcional)' : 'Escribe tu comentario';
    return (!f ? `<div class="acts">${web(enlace) ? `<a class="pb acceso" href="${esc(web(enlace))}" target="_blank" rel="noopener noreferrer">Abrir web</a>` : ''}${tengo ? `<button type="button" class="pb pb-ok" data-e="form" data-accion="la_tengo" ${d}>${tengo}</button>` : ''}<button type="button" class="pb" data-e="form" data-accion="comentario" ${d}>Comentar</button></div>`
      : `<div class="pform"><textarea data-t="fac" maxlength="1000"${env ? ' disabled' : ''} aria-label="${ph}" placeholder="${ph}">${esc(V.texto)}</textarea><button type="button" class="pb pb-ok" data-e="enviar"${env || (f.accion === 'comentario' && !V.texto.trim()) ? ' disabled' : ''}>${env ? 'Enviando…' : f.accion === 'la_tengo' ? 'Enviar «La tengo»' : 'Enviar'}</button><button type="button" class="pb" data-e="cancelar"${env ? ' disabled' : ''}>Cancelar</button>${f.error ? '<span class="pq neg" role="alert">' + (f.error === 'iban' ? SIN_IBAN : 'No se pudo enviar. Inténtalo de nuevo.') + '</span>' : ''}</div>`)
      + M.filter(m => n != null ? m.n === n : m.n == null && m.proveedor === prov).map(m => `<div class="ped">${esc([firma(m), ACC[m.accion] || m.accion, m.texto].filter(Boolean).join(' · '))}${m.respuesta ? `<div class="ped-resp">${esc(m.respuesta)}</div>` : ''}</div>`).join('');
  };
  const filaF = (f, anidada) => {
    const key = 'f:' + f.n, luis = esLuis(f.estado), open = !luis && (anidada ? V.sub : V.abierta) === key;
    const cuerpo = `<span class="fd">${esc(diaMes(f.fecha))}</span><span class="fmain"><span class="fnom">${esc(anidada ? f.concepto || f.proveedor : f.proveedor)}</span>${!anidada && f.concepto ? `<small>${esc(f.concepto)}</small>` : ''}<span class="fmeta">${chip(f.estado)}${iva(f)}</span></span>${importe(f, !luis && M.some(m => m.n === f.n && m.estado === 'pendiente'), C.enRojo(M.filter(m => m.n === f.n)))}`;
    if (luis) return `<div class="frow frow-f">${cuerpo}</div>`; // lo que decide Luis no se despliega ni admite acciones
    return `<div><button type="button" class="frow frow-f" aria-expanded="${open}" data-e="${anidada ? 'sub' : 'abrir'}" data-key="${key}">${cuerpo}</button>${open ? `<div class="mx-panel fpanel">${desglose(f)}${f.que ? `<p><b>Qué hay que hacer</b>${esc(f.que)}</p>` : ''}${f.nota ? `<p class="fnota">${esc(f.nota)}</p>` : ''}${acciones(key, f.n, f.proveedor, tono(f.estado) === 'ok' ? null : 'La tengo', f.enlace)}</div>` : ''}</div>`;
  };
  const provs = D.proveedores.map((x, i) => ({ x, i })).filter(({ x }) => coincide(x, V.quien)), facts = D.facturas.filter(f => coincide(f, V.quien));
  const pL = provs.filter(({ x }) => esLuis(x.estado)), fL = facts.filter(f => esLuis(f.estado)), porP = V.vista === 'proveedor';
  const nLuis = porP ? pL.reduce((s, { x }) => s + (x.n || 0), 0) : fL.length, hay = porP ? provs.length > pL.length : facts.length > fL.length;
  const nM = cuantas(D, V.quien), nP = new Set(provs.map(({ x }) => x.proveedor)).size;
  const total = r ? r.total : D.facturas.length, resc = r ? r.rescatadas || 0 : D.facturas.filter(f => tono(f.estado) === 'ok').length, falta = num(r?.importe_falta) ?? D.facturas.filter(f => tono(f.estado) !== 'ok').reduce((s, f) => s + (f.importe || 0), 0);
  const cuenta = new Map(D.estados.map(e => [e, 0])); facts.length ? facts.forEach(f => cuenta.set(f.estado, (cuenta.get(f.estado) || 0) + 1)) : provs.forEach(({ x }) => cuenta.set(x.estado, (cuenta.get(x.estado) || 0) + (x.n || 0)));
  const repetido = p => D.proveedores.filter(x => x.proveedor === p.proveedor).length > 1;
  return `${num(r?.ahorro_total) != null ? `<section class="fahorro-card" aria-label="Ahorro estimado"><h2>Si rescatamos todas, ahorramos ≈ ${euros(r.ahorro_total)}</h2>${num(r.ahorro_iva) != null ? `<div>IVA deducible: ${euros(r.ahorro_iva)}</div>` : ''}${num(r.ahorro_is) != null ? `<div>Impuesto de Sociedades${num(r.tipo_is) != null ? ` (${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(r.tipo_is * 100)} %)` : ''}: ${euros(r.ahorro_is)}</div>` : ''}${r.nota_ahorro ? `<p>${esc(r.nota_ahorro)}</p>` : ''}</section>` : ''}
  <div class="fprog"><div class="fprog-txt"><b>${resc} de ${total} rescatadas (${total > 0 ? Math.round(resc / total * 100) : 0} %)</b><span>Falta: ${euros(falta)}</span></div><div class="fprog-bar" role="progressbar" aria-label="Facturas rescatadas" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${resc}"><i style="width:${total > 0 ? Math.min(100, resc / total * 100) : 0}%"></i></div></div>
  <div class="fchips" aria-label="Facturas por estado">${[...cuenta].filter(([e]) => e).map(([e, n]) => `<span class="fchip fchip-${tono(e)}">${esc(e)} <b>(${n})</b></span>`).join('')}</div>
  <div class="fctl" role="group" aria-label="Quién"><span>Quién:</span>${QUIENES.map(q => `<button type="button" class="pb" aria-pressed="${V.quien === q}" data-e="quien" data-v="${q}">${q} (${cuantas(D, q)})</button>`).join('')}</div>
  <div class="fvistas" role="group" aria-label="Vista"><button type="button" aria-pressed="${porP}" data-e="vista" data-v="proveedor">Proveedores (${nP})</button><button type="button" aria-pressed="${!porP}" data-e="vista" data-v="factura">Facturas (${nM})</button></div>
  <div class="fmostrando" aria-live="polite">Mostrando ${nF(nM)}${porP ? ` de ${nP} ${nP === 1 ? 'proveedor' : 'proveedores'}` : ''}</div>
  ${porP ? provs.filter(({ x }) => !esLuis(x.estado)).map(({ x, i }) => {
    const key = 'p:' + i, open = V.abierta === key, suyas = open ? D.facturas.filter(f => f.proveedor === x.proveedor && (!repetido(x) || f.estado === x.estado)) : [], q = quienDe(x);
    return `<div><button type="button" class="frow" aria-expanded="${open}" data-e="abrir" data-key="${key}"><span class="fmain"><span class="fnom">${esc(x.proveedor)} <span class="fprovn">· ${nF(x.n || 0)}</span></span><span class="fmeta">${chip(x.estado)}${iva(x)}${q ? `<span>${esc(q)}</span>` : ''}${x.prioridad ? `<span>Prioridad ${esc(x.prioridad.toLowerCase())}</span>` : ''}</span></span>${importe(x, M.some(m => m.proveedor === x.proveedor && m.estado === 'pendiente'), C.enRojo(M.filter(m => m.proveedor === x.proveedor)))}</button>${open ? `<div class="mx-panel fpanel">${desglose(x)}${x.que ? `<p><b>Qué hay que hacer</b>${esc(x.que)}</p>` : ''}${acciones(key, null, x.proveedor, tono(x.estado) === 'ok' ? null : x.n === 1 ? 'La tengo' : 'Las tengo todas', x.enlace)}${suyas.length ? `<div class="fsub">${suyas.map(f => filaF(f, 1)).join('')}</div>` : ''}</div>` : ''}</div>`;
  }).join('') : trimestres(facts.filter(f => !esLuis(f.estado))).map(t => `<section aria-label="${esc(t.t)}"><h3 class="fh ftrim">${esc(t.t)} · ${nF(t.l.length)} · ${euros(t.importe)}</h3>${t.l.map(f => filaF(f)).join('')}</section>`).join('')}
  ${!hay && !nLuis ? '<div class="empty">No hay facturas para este filtro.</div>' : ''}
  ${nLuis ? `<details class="luis" data-d="luis${V.vista}${V.quien}"${V.quien === 'Luis' ? ' open' : ''}><summary>Lo decide Luis (${nLuis})${num(r?.ahorro_is_luis) != null ? `<span class="fluis-ahorro"> (si Luis las acepta sin factura: ≈ ${euros(r.ahorro_is_luis)} de Sociedades)</span>` : ''}</summary>${porP ? pL.map(({ x }) => `<div class="frow"><span class="fmain"><span class="fnom">${esc(x.proveedor)} <span class="fprovn">· ${nF(x.n || 0)}</span></span><span class="fmeta">${iva(x)}</span></span>${importe(x)}</div>`).join('') : trimestres(fL).flatMap(t => t.l).map(f => filaF(f)).join('')}</details>` : ''}
  ${web(D.sheet_url) ? `<a class="fexcel" href="${esc(web(D.sheet_url))}" target="_blank" rel="noopener noreferrer">Abrir el Excel completo</a>` : ''}`;
}

// desde el buzón: abre la factura o el proveedor del mensaje
export function ve({ n, proveedor }, C) { const i = (C.fac?.proveedores || []).filter(p => p?.proveedor).findIndex(p => p.proveedor === proveedor); Object.assign(V, { quien: 'Todos', sub: null, form: null, vista: n != null ? 'factura' : 'proveedor', abierta: n != null ? 'f:' + n : 'p:' + i }); return `[data-key="${V.abierta}"]`; }
export function clic(b, C) {
  const { e, key, v } = b.dataset;
  if (e === 'quien' || e === 'vista') Object.assign(V, { [e]: v, abierta: null, sub: null, form: null });
  else if (e === 'abrir') Object.assign(V, { abierta: V.abierta === key ? null : key, sub: null, form: null });
  else if (e === 'sub') Object.assign(V, { sub: V.sub === key ? null : key, form: null });
  else if (e === 'form') { V.form = { key, n: b.dataset.n ? +b.dataset.n : null, proveedor: b.dataset.prov, accion: b.dataset.accion }; V.texto = ''; return C.pinta('textarea[data-t="fac"]'); }
  else if (e === 'cancelar') V.form = null;
  else if (e === 'enviar') {
    const f = V.form, t = V.texto.trim(); if (!f || f.enviando || (f.accion === 'comentario' && !t)) return;
    if (tieneIban(t)) { V.form = { ...f, error: 'iban' }; return C.pinta(); }
    const env = V.form = { ...f, enviando: true, error: false };
    C.marcar('facturas_marcas', { n: f.n, proveedor: f.proveedor, accion: f.accion, texto: t || null }).then(() => { if (V.form === env) { V.form = null; V.texto = ''; } }, () => { if (V.form === env) V.form = { ...f, error: true }; }).finally(() => C.pinta());
  }
  C.pinta();
}
export function escribe(t) { V.texto = t.value; const b = t.parentElement.querySelector('[data-e="enviar"]'); if (b && V.form?.accion === 'comentario') b.disabled = !t.value.trim(); }
