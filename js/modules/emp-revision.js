// Empresa · Movimientos: revisar a qué proyecto va cada cosa. Dos vistas, «Por confirmar» y «Facturas», con los datos de «revision» del documento de movimientos.
// Aquí no se cambia ningún dato: cada respuesta es una petición con la acción «proyecto» que aplica quien lleva la caja. Vale la última de cada fila.
import { esc, firma } from './cajaweb.js';
import { euros2 as euros } from './emp-formato.js';

const PASO = 100, t = v => String(v ?? '').trim(), num = v => v == null || v === '' || !Number.isFinite(+v) ? null : +v;
// elegido: lo que se ha puesto en el desplegable y aún no se ha guardado · abiertas: filas con respuesta o facturas que se están cambiando
const V = { elegido: new Map(), abiertas: new Set(), enviando: new Set(), error: new Set(), limite: PASO };
const fila = (x, i, pre) => ({ id: t(x.id), k: t(x.id) || pre + i, origen: t(x.origen), fecha: t(x.fecha).slice(0, 10), proveedor: t(x.proveedor), concepto: t(x.concepto), importe: num(x.importe), proyecto: t(x.proyecto), propuesta: t(x.propuesta), motivo: t(x.motivo), tipo: t(x.tipo) });
let cache = {};
export function leer(C) {
  const r = C.mov?.revision; if (!r || typeof r !== 'object') return null;
  if (cache.r !== r) cache = { r, v: { proyectos: [...new Set((Array.isArray(r.proyectos) ? r.proyectos : []).map(p => t(p?.proyecto ?? p?.nombre ?? p)).filter(Boolean))], confirmar: (Array.isArray(r.por_confirmar) ? r.por_confirmar : []).map((x, i) => fila(x, i, 'c')), facturas: (Array.isArray(r.facturas) ? r.facturas : []).map((x, i) => fila(x, i, 'f')) } };
  return cache.v.confirmar.length || cache.v.facturas.length ? cache.v : null;
}
// última respuesta de cada fila
const respuestas = C => { const m = new Map(); for (const p of C.proyM || []) if (!m.has(p.ref) || p.created_at > m.get(p.ref).created_at) m.set(p.ref, p); return m; };
const esperando = p => p?.estado === 'pendiente';
// una factura está en lo que se ha pedido mientras se aplica; después manda el documento
const actual = (f, R) => { const p = R.get(f.id); return esperando(p) ? p.texto : f.proyecto; };
const hecha = p => p && p.estado !== 'rechazada';

function elige(f, valor, D, cancelar) {
  const v = V.elegido.get(f.k) ?? valor, env = V.enviando.has(f.k), ops = v && !D.proyectos.includes(v) ? [v, ...D.proyectos] : D.proyectos;
  return `<div class="pform rv-form"><select data-t="mov" data-k="proyecto" data-id="${esc(f.k)}" aria-label="Proyecto de ${esc(f.proveedor || f.concepto)}"${env ? ' disabled' : ''}><option value="">Elige proyecto</option>${ops.map(p => `<option${p === v ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select><button type="button" class="pb pb-ok" data-e="guarda" data-id="${esc(f.k)}"${env || !v || !f.id || (cancelar && v === valor) ? ' disabled' : ''}>${env ? 'Guardando…' : 'Guardar'}</button>${cancelar ? `<button type="button" class="pb" data-e="cierra" data-id="${esc(f.k)}"${env ? ' disabled' : ''}>Cancelar</button>` : ''}${V.error.has(f.k) ? '<span class="pq neg" role="alert">No se pudo guardar. Inténtalo de nuevo.</span>' : ''}</div>`;
}
const respuesta = p => p ? `<div class="ped">${esc(firma(p))} · <b>${esc(p.texto)}</b> · ${esc(p.estado || 'pendiente')}${p.respuesta ? `<div class="ped-resp">${esc(p.respuesta)}</div>` : ''}</div>` : '';
const cambiar = f => f.id ? `<button type="button" class="pb" data-e="abre" data-id="${esc(f.k)}">Cambiar</button>` : '';
const caja = (f, dentro) => `<li class="mv"><span class="mv-f">${esc(/^\d{4}-/.test(f.fecha) ? `${f.fecha.slice(8, 10)}/${f.fecha.slice(5, 7)}/${f.fecha.slice(2, 4)}` : f.fecha)}</span><span class="mv-c">${esc(f.proveedor || f.concepto || 'Sin concepto')}</span><span class="mv-i">${f.importe == null ? '' : euros(f.importe)}</span>${dentro}</li>`;
const nota = x => x ? `<small class="mv-n">${esc(x)}</small>` : '';

export const cuantas = (C, D) => { const R = respuestas(C); return { confirmar: D.confirmar.filter(f => !hecha(R.get(f.id))).length, facturas: D.facturas.length }; };
export function porConfirmar(C, D) {
  const R = respuestas(C), faltan = cuantas(C, D).confirmar;
  return `<p class="fmostrando" aria-live="polite">${!D.confirmar.length ? 'No hay nada por confirmar.' : faltan ? `Quedan ${faltan} de ${D.confirmar.length} por confirmar.` : 'Todo confirmado.'}</p><ul class="mlista" aria-label="Por confirmar">${D.confirmar.map(f => {
    const p = R.get(f.id), abierta = !hecha(p) || V.abiertas.has(f.k);
    return caja(f, `${nota([f.proveedor && f.concepto, f.origen].filter(Boolean).join(' · '))}${nota(f.motivo)}<div class="rv-pie">${respuesta(p)}${abierta ? elige(f, hecha(p) ? p.texto : f.propuesta, D, hecha(p)) : cambiar(f)}</div>`);
  }).join('')}</ul>`;
}
// proyectos con su número de facturas, para el desplegable de filtro
export const proyectosF = (C, D) => { const R = respuestas(C), n = new Map(); D.facturas.forEach(f => { const p = actual(f, R); if (p) n.set(p, (n.get(p) || 0) + 1); }); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')); };
export function facturas(C, D, proys, q, plano) {
  const R = respuestas(C), L = D.facturas.filter(f => (!proys.length || proys.includes(actual(f, R))) && (!q || [f.proveedor, f.concepto, actual(f, R)].some(x => plano(x).includes(q)))).sort((a, b) => b.fecha.localeCompare(a.fecha)), quedan = L.length - V.limite;
  return `<p class="fmostrando" aria-live="polite">${L.length} ${L.length === 1 ? 'factura' : 'facturas'}</p>${!L.length ? '<div class="empty">Ninguna factura con estos filtros.</div>' : `<ul class="mlista" aria-label="Facturas">${L.slice(0, V.limite).map(f => {
    const p = R.get(f.id), pr = actual(f, R);
    return caja(f, `${nota([/^(venta|abono)$/.test(f.tipo) && (f.tipo === 'venta' ? 'Venta' : 'Abono'), f.proveedor && f.concepto].filter(Boolean).join(' · '))}<div class="rv-pie">${esperando(p) || p?.estado === 'rechazada' ? respuesta(p) : ''}${V.abiertas.has(f.k) ? elige(f, pr, D, 1) : `<span class="mv-tags"><span class="mchip mchip-neutro">${esc(pr || 'Sin proyecto')}</span>${cambiar(f)}</span>`}</div>`);
  }).join('')}</ul>${quedan > 0 ? `<button type="button" class="pb mmas" data-e="masf">Ver ${Math.min(PASO, quedan)} más (quedan ${quedan})</button>` : ''}`}`;
}
export const alPrincipio = () => { V.limite = PASO; };
const suelta = k => { V.abiertas.delete(k); V.elegido.delete(k); V.error.delete(k); };
// devuelve true si el botón es de estas vistas
export function clic(b, C) {
  const { e, id: k } = b.dataset;
  if (e === 'abre') V.abiertas.add(k);
  else if (e === 'cierra') suelta(k);
  else if (e === 'masf') V.limite += PASO;
  else if (e === 'guarda') {
    const D = leer(C), f = D && [...D.confirmar, ...D.facturas].find(x => x.k === k), texto = b.parentElement.querySelector('select').value;
    if (!f?.id || !texto || V.enviando.has(k)) return true;
    V.elegido.set(k, texto); V.enviando.add(k); V.error.delete(k);
    C.proyecto({ ref: f.id, fecha: /^\d{4}-\d{2}-\d{2}$/.test(f.fecha) ? f.fecha : null, concepto: [f.proveedor, f.concepto].filter(Boolean).join(' · ').slice(0, 1000) || null, importe: f.importe, texto })
      .then(() => suelta(k), () => V.error.add(k)).finally(() => { V.enviando.delete(k); C.pinta(); });
  } else return false;
  C.pinta(); return true;
}
export function escribe(s, C) { V.elegido.set(s.dataset.id, s.value); V.error.delete(s.dataset.id); C.pinta(); }
