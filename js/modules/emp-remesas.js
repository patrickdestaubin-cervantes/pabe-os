// Empresa · Remesas: pagos con Sí / No, confirmación y comentarios, igual que la web de la caja de empresa.
import { esc, firma } from './cajaweb.js';
import { euros2 as euros, fechaLarga } from './emp-formato.js';

const enCurso = e => e === 'Propuesta' || e === 'Confirmada', admiteCambios = e => e !== 'En Santander' && e !== 'Firmada/Pagada'; // lo que ya está en Santander no se cambia
const tono = e => e === 'Firmada/Pagada' ? 'ok' : e === 'Propuesta' ? 'falta' : e === 'Confirmada' || e === 'En Santander' ? 'espera' : 'gris';
const reciente = (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at);
const vale = m => m.estado !== 'rechazada'; // lo que la remesa ya no admitía no cuenta
const marcaDe = (M, r, p) => M.filter(m => vale(m) && m.remesa_id === r && m.pago_id === p && (m.accion === 'si' || m.accion === 'no')).sort(reciente)[0] || null;
// Manda la última marca; sin marca, el valor propuesto (null = dudoso)
const decision = (M, r, p) => { const m = marcaDe(M, r, p.id); return m ? m.accion === 'si' : typeof p.ok === 'boolean' ? p.ok : null; };
const cent = n => Math.round(n * 100) / 100;
const totales = (r, M) => { const si = r.pagos.filter(p => decision(M, r.id, p) === true), total = cent(si.reduce((s, p) => s + p.importe, 0)); return { n: si.length, total, tras: Number.isFinite(r.caja_real) ? cent(r.caja_real - total) : null }; };
const linea = m => esc([firma(m), { confirmar: 'Remesa confirmada', si: 'Sí', no: 'No' }[m.accion], m.texto].filter(Boolean).join(' · '));
const oGuion = n => Number.isFinite(n) ? euros(n) : '—';

// Nunca se guarda un IBAN escrito en un texto (cualquier país; se comprueba el dígito de control)
const control = x => { let r = 0; for (const c of x.slice(4) + x.slice(0, 4)) { const v = parseInt(c, 36); r = (r * (v > 9 ? 100 : 10) + v) % 97; } return r === 1; };
export function tieneIban(t) {
  for (const m of t.toUpperCase().matchAll(/(?=([A-Z]{2}\d{2}(?:[\s.-]{0,2}[A-Z0-9]){11,30}))/g)) {
    const s = m[1].replace(/[\s.-]/g, ''); if (/^ES\d{22}/.test(s)) return true;
    for (let n = 15; n <= Math.min(34, s.length); n++) if (control(s.slice(0, n)) && !s.startsWith('ES')) return true;
  }
  return false;
}

const V = { abiertas: new Set(), textos: {}, enviando: new Set(), fallo: null };
const remesas = C => (C.rem || []).map(f => ({ ...f.data, id: f.id, nombre: f.data.nombre || f.id, fecha: f.data.fecha || '', estado: f.data.estado || '', pagos: (f.data.pagos || []).filter(p => p?.id).map(p => ({ ...p, id: String(p.id), importe: Number.isFinite(p.importe) ? p.importe : 0 })) })).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id));
const estado = e => e ? `<span class="fchip fchip-${tono(e)}">${esc(e)}</span>` : '';
const fallo = k => V.fallo?.k === k ? `<div class="pq neg" role="alert">${esc(V.fallo.t)}</div>` : '';

function fila(r, p, M) {
  const k = r.id + '|' + p.id, val = decision(M, r.id, p), marca = marcaDe(M, r.id, p.id), no = M.filter(m => m.remesa_id === r.id && m.pago_id === p.id).sort(reciente)[0], bloq = !admiteCambios(r.estado) || V.enviando.has(k);
  const bot = (a, t, on) => `<button type="button" class="rm-${a}" aria-pressed="${on}" aria-label="${t}: ${esc(p.proveedor)}"${bloq ? ' disabled' : ''} data-e="marca" data-r="${esc(r.id)}" data-p="${esc(p.id)}" data-a="${a}">${t}</button>`;
  const extra = [p.motivo && `<div>${esc(p.motivo)}</div>`, marca && `<div>${linea(marca)}</div>`, marca?.respuesta && `<div class="ped-resp">${esc(marca.respuesta)}</div>`, no && !vale(no) && `<div class="pq neg">${esc(no.respuesta)}</div>`, fallo(k)].filter(Boolean).join('');
  const f = String(p.factura || '');
  return `<tbody><tr class="rm-fila"><th scope="row" class="rm-prov">${esc(p.proveedor)}</th><td class="rm-conc">${esc(p.concepto)}</td><td class="rm-fac">${!f.trim() || /pendiente/i.test(f) ? '<span class="fchip fchip-falta">Falta factura</span>' : esc(f)}</td><td class="rm-vence">${p.vence ? `<span class="rm-solo-movil">Vence </span>${esc(fechaLarga(p.vence))}` : ''}</td><td class="rm-imp">${euros(p.importe)}</td><td class="rm-ok"><div class="rm-toggle" role="group" aria-label="Pagar a ${esc(p.proveedor)}">${bot('si', 'Sí', val === true)}${bot('no', 'No', val === false)}</div>${val === null ? '<span class="rm-dudoso">Dudoso</span>' : ''}</td></tr>${extra ? `<tr class="rm-extra"><td colspan="6">${extra}</td></tr>` : ''}</tbody>`;
}
function detalle(r, M) {
  const t = totales(r, M), txt = V.textos[r.id] || '', kC = r.id + '|confirmar', kT = r.id + '|comentario', guarda = [...V.enviando].some(c => c.startsWith(r.id + '|')), env = V.enviando.has(kT);
  const enviada = M.some(m => m.remesa_id === r.id && m.accion === 'confirmar' && m.estado === 'pendiente');
  return `${r.nota ? `<p class="rm-nota">${esc(r.nota)}</p>` : ''}<dl class="mresumen"><div><dt>Caja real</dt><dd>${oGuion(r.caja_real)}</dd></div><div><dt>Caja disponible</dt><dd>${oGuion(r.caja_disponible)}</dd></div><div><dt>Total remesa (${t.n})</dt><dd><b>${euros(t.total)}</b></dd></div><div><dt>Caja tras la remesa</dt><dd class="${t.tras < 0 ? 'neg' : ''}"><b>${oGuion(t.tras)}</b></dd></div></dl>
  ${r.saldo_fecha_txt ? `<div class="rhint">${esc(r.saldo_fecha_txt)}</div>` : ''}
  ${r.pagos.length ? `<table class="rm-tabla"><thead><tr><th scope="col">Proveedor</th><th scope="col">Concepto</th><th scope="col">Factura</th><th scope="col">Vence</th><th scope="col" class="rm-imp">Importe</th><th scope="col">Pagar</th></tr></thead>${r.pagos.map(p => fila(r, p, M)).join('')}</table>` : '<div class="empty">Esta remesa no tiene pagos.</div>'}
  ${r.estado === 'Propuesta' ? `<div class="rm-confirmar"><span>${t.n} ${t.n === 1 ? 'pago' : 'pagos'} en Sí · <b>${euros(t.total)}</b></span>${enviada ? '<span class="pos" role="status">Confirmada, Claude la prepara para Santander</span>' : `<button type="button" class="pb pb-ok" data-e="confirmar" data-r="${esc(r.id)}"${guarda ? ' disabled' : ''}>${V.enviando.has(kC) ? 'Enviando…' : 'Confirmar remesa'}</button>`}${fallo(kC)}</div>` : ''}
  <div class="pform rm-coment"><textarea data-t="rem" data-r="${esc(r.id)}" maxlength="1000"${env ? ' disabled' : ''} aria-label="Comentario sobre ${esc(r.nombre)}" placeholder="Comentario">${esc(txt)}</textarea><button type="button" class="pb" data-e="comentar" data-r="${esc(r.id)}"${!txt.trim() || env ? ' disabled' : ''}>${env ? 'Enviando…' : 'Comentar'}</button>${fallo(kT)}${M.filter(m => m.remesa_id === r.id && (m.accion === 'confirmar' || m.accion === 'comentario')).sort(reciente).map(m => `<div class="ped">${linea(m)}${m.respuesta ? `<div class="ped-resp">${esc(m.respuesta)}</div>` : ''}</div>`).join('')}</div>`;
}

export const titulo = 'Remesas';
export const sub = () => '';
export function html(C) {
  const R = remesas(C), M = C.remM, act = R.filter(r => enCurso(r.estado)), otras = R.filter(r => !enCurso(r.estado)), cuando = r => esc([fechaLarga(r.fecha), r.tipo].filter(Boolean).join(' · '));
  if (!R.length) return '<div class="empty">Todavía no hay remesas.</div>';
  return act.map(r => `<section class="rm-actual" aria-label="${esc(r.nombre)}"><div class="rm-cab"><h2>${esc(r.nombre)}</h2>${estado(r.estado)}</div><div class="sub">${cuando(r)}</div>${detalle(r, M)}</section>`).join('')
    + (otras.length ? `<section aria-label="Otras remesas">${act.length ? '<h3 class="fh">Otras remesas</h3>' : ''}${otras.map(r => { const o = V.abiertas.has(r.id); return `<div><button type="button" class="frow" aria-expanded="${o}" data-e="abrir" data-r="${esc(r.id)}"><span class="fmain"><span class="fnom">${esc(r.nombre)}</span><span class="fmeta">${estado(r.estado)}<span>${cuando(r)}</span></span></span><span class="fimp">${euros(totales(r, M).total)}</span></button>${o ? `<div class="rm-detalle">${detalle(r, M)}</div>` : ''}</div>`; }).join('')}</section>` : '');
}
export function clic(b, C) {
  const { e, r, p, a } = b.dataset;
  if (e === 'abrir') { V.abiertas.has(r) ? V.abiertas.delete(r) : V.abiertas.add(r); return C.pinta(); }
  const txt = e === 'comentar' ? (V.textos[r] || '').trim() : null, k = r + '|' + (e === 'marca' ? p : e === 'confirmar' ? 'confirmar' : 'comentario');
  if (V.enviando.has(k) || (e === 'comentar' && !txt) || (e === 'marca' && marcaDe(C.remM, r, p)?.accion === a)) return;
  V.fallo = null;
  if (txt && tieneIban(txt)) { V.fallo = { k, t: 'Quita el IBAN del comentario: no se guarda aquí.' }; return C.pinta(); }
  V.enviando.add(k);
  C.marcar('remesas_marcas', { remesa_id: r, pago_id: e === 'marca' ? p : null, accion: e === 'marca' ? a : e === 'confirmar' ? 'confirmar' : 'comentario', texto: txt })
    .then(() => { if (e === 'comentar') V.textos[r] = ''; }, x => { const cambio = /remesa ha cambiado/.test(x.body || ''); V.fallo = { k, t: cambio ? 'La remesa ha cambiado. Revisa los datos.' : 'No se pudo guardar. Inténtalo de nuevo.' }; if (cambio) C.recarga(); })
    .finally(() => { V.enviando.delete(k); C.pinta(); });
  C.pinta();
}
export function escribe(t) { V.textos[t.dataset.r] = t.value; t.parentElement.querySelector('[data-e="comentar"]').disabled = !t.value.trim(); }
