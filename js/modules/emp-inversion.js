// Empresa · Resultados: qué parte del gasto se cuenta como inversión, y el resultado de PABE al lado del de la gestoría.
// Solo es una forma de mirar las cifras: no cambia la caja ni ningún dato.
import { esc } from './cajaweb.js';
import { euros } from './emp-formato.js';

const TRIM = ['1T', '2T', '3T', '4T'], num = v => Number.isFinite(v) ? v : 0, hay = v => Number.isFinite(v), sg = n => n < 0 ? 'neg' : 'pos', eu = n => hay(n) ? euros(n) : '—';
// Cada grupo es una línea del detalle de estructura (`de`) o, con `si`, solo los movimientos que cumplen. `on`: elegido de entrada
const GRUPOS = [
  { id: 'josh', t: 'Josh · desarrollo de Irusta OS', n: 'Software que se usará varios años. La formación y el mantenimiento son gasto.', de: 'Automatización y desarrollo', on: 1 },
  { id: 'infrared', t: 'Infrared', n: 'Es marketing: en la contabilidad va a gasto. Aquí, solo como cifra de gestión.', de: 'Gestión de redes', si: m => /infrared/i.test(m.concepto), on: 1 },
  { id: 'muebles', t: 'Muebles y reforma de la oficina', n: 'Lo que dura varios años.', de: 'Acondicionamiento oficina', on: 1 },
  { id: 'equipos', t: 'Ordenadores y móviles', n: 'Compras de 300 € o más, sin las devueltas.', de: 'Equipos informáticos', si: (m, ms) => Math.abs(m.importe) >= 300 && !ms.some(x => +x.importe === -m.importe && x.fecha >= m.fecha && /devoluci/i.test(x.concepto)) },
  { id: 'antes', t: 'Desarrollo anterior de Irusta', n: 'Solo si ese trabajo se sigue usando.', de: 'Freelancers', si: m => /payoneer/i.test(m.concepto) },
];
const V = { ver: false, luis: false, sel: null };
try { V.ver = localStorage.getItem('pabe:resultados-inversion') === '1'; V.luis = localStorage.getItem('pabe:resultados-gestoria') === '1'; V.sel = JSON.parse(localStorage.getItem('pabe:resultados-inv-grupos') || 'null'); } catch (e) {}
if (!Array.isArray(V.sel)) V.sel = GRUPOS.filter(g => g.on).map(g => g.id);
const guarda = (k, v) => { try { localStorage.setItem('pabe:resultados-' + k, v); } catch (e) {} };

// Lo que suma cada grupo en el año y en cada trimestre, sin IVA. El total es el del detalle de estructura; los movimientos (con IVA) solo dicen qué parte es y de qué trimestre
export function grupos(E, movs, ano) {
  const det = (E.estructura || []).flatMap(l => l.detalle || []), del = (movs || []).filter(m => String(m.fecha).startsWith(ano));
  return GRUPOS.map(g => {
    const d = det.find(x => x.nombre === g.de), L = del.filter(m => m.subcategoria === g.de && m.proyecto === 'Estructura' && +m.importe < 0), S = g.si ? L.filter(m => g.si(m, del)) : L;
    if (!d || !num(d.ano) || (g.si && !S.length)) return null;
    const q = [0, 0, 0, 0]; let total = 0;
    // lo ya pagado y lo previsto se reparten por separado, porque el detalle los trae por separado
    for (const [neto, prev] of [[num(d.real), false], [num(d.ano) - num(d.real), true]]) {
      const es = m => (m.estado === 'previsto') === prev, base = L.filter(es).reduce((s, m) => s - m.importe, 0);
      if (!base) { if (!g.si) total += neto; continue; }
      S.filter(es).forEach(m => { const v = neto * -m.importe / base; q[Math.ceil(+m.fecha.slice(5, 7) / 3) - 1] += v; total += v; });
    }
    return { ...g, ano: total, q: Math.abs(q.reduce((a, b) => a + b, 0) - total) < 1 ? q : null };
  }).filter(g => g && g.ano >= 1);
}
const interruptor = (on, e, t) => `<button type="button" class="gestion-toggle rtoggle" role="switch" aria-checked="${on}" data-e="${e}"><i class="gestion-track"></i>${t}</button>`;
const T = (x, k) => x?.resumen?.[k + '_ano'];
const fila = (t, q, a, cls, color) => `<tr class="${cls || ''}"><th scope="row">${t}</th>${[...q, a].map(n => `<td class="rnum ${color && hay(n) ? sg(n) : ''}">${eu(n)}</td>`).join('')}</tr>`;

function inversion(E, G, ano) {
  const S = G.filter(g => V.sel.includes(g.id)), suma = S.reduce((s, g) => s + g.ano, 0), r = num(E.resumen?.resultado_ano);
  const R = TRIM.map(t => T((E.trimestres || []).find(x => x?.t === t), 'resultado')), Q = TRIM.map((_, i) => S.every(g => g.q) ? S.reduce((s, g) => s + g.q[i], 0) : null);
  return `<div class="rinv"><div class="rinv-res"><div><span>Todo como gasto</span><b class="${sg(r)}">${euros(r)}</b></div><div><span>Con lo elegido como inversión</span><b class="${sg(r + suma)}">${euros(r + suma)}</b></div></div>
  <ul class="rinv-lista" aria-label="Qué cuenta como inversión en ${esc(ano)}">${G.map(g => { const on = V.sel.includes(g.id); return `<li><button type="button" role="checkbox" aria-checked="${on}" data-e="inv-g" data-v="${g.id}"><i aria-hidden="true">${on ? '✓' : ''}</i><span>${esc(g.t)}<small>${esc(g.n)}</small></span><b>${euros(g.ano)}</b></button></li>`; }).join('')}</ul>
  ${R.some(hay) ? `<div class="rwrap"><table class="rtabla rtrim" aria-label="Resultado por trimestre, con inversión"><thead><tr><th scope="col">${esc(ano)}</th>${TRIM.map(t => `<th scope="col">${t}</th>`).join('')}<th scope="col">Año</th></tr></thead><tbody>${fila('Todo como gasto', R, r, '', 1)}${fila('Pasa a inversión', Q, suma)}${fila('Resultado con inversión', R.map((n, i) => hay(n) && hay(Q[i]) ? n + Q[i] : null), r + suma, 'rtrim-res', 1)}</tbody></table></div>` : ''}
  <p class="rhint">Importes sin IVA. Lo que pasa a inversión se carga a gasto poco a poco en los años siguientes, y aquí no se resta todavía esa parte. No cambia la caja, y lo que se registra en la contabilidad lo decide la gestoría.</p></div>`;
}
// `contable`: [{ periodo, trimestres: ['1T', '2T'], ingresos, gastos, resultado, inversion, pendiente, nota }]. Se compara con los mismos trimestres de PABE; un dato que falta sale con «—»
export function gestoria(E, G) {
  const S = G.filter(g => V.sel.includes(g.id)), dos = (t, p, l, cls, color) => `<tr class="${cls || ''}"><th scope="row">${t}</th>${[p, l, hay(p) && hay(l) ? l - p : null].map((n, i) => `<td class="rnum ${color && i < 2 && hay(n) ? sg(n) : ''}">${eu(n)}</td>`).join('')}</tr>`;
  return E.contable.map(c => {
    const ts = c.trimestres || [], X = ts.map(t => (E.trimestres || []).find(x => x?.t === t)), tot = k => X.length && X.every(x => hay(T(x, k))) ? X.reduce((s, x) => s + T(x, k), 0) : null;
    const cd = tot('costes_directos'), es = tot('estructura'), r = tot('resultado'), inv = S.every(g => g.q) ? S.reduce((s, g) => s + ts.reduce((a, t) => a + num(g.q[TRIM.indexOf(t)]), 0), 0) : null;
    return `<h3 class="rinv-h">${esc(c.periodo)}</h3><div class="rwrap"><table class="rtabla" aria-label="PABE y Luis, ${esc(c.periodo)}"><thead><tr><th scope="col"></th><th scope="col">PABE</th><th scope="col">Luis</th><th scope="col">Diferencia</th></tr></thead><tbody>${dos('Ingresos', tot('ingresos'), c.ingresos)}${dos('Gastos', hay(cd) && hay(es) ? cd + es : null, c.gastos)}${dos('Resultado', r, c.resultado, 'rtrim-res', 1)}${V.ver ? dos('Registrado como inversión', inv, c.inversion) + dos('Resultado de PABE con inversión', hay(r) && hay(inv) ? r + inv : null, c.resultado, 'rtrim-res', 1) : dos('Registrado como inversión', 0, c.inversion)}${hay(c.pendiente) ? dos('Pagado y aún sin llevar a gasto', null, c.pendiente) + dos('Resultado si todo eso acabara en gasto', r, hay(c.resultado) ? c.resultado - c.pendiente : null, 'rtrim-res', 1) : ''}</tbody></table></div>${c.nota ? `<p class="rhint">${esc(c.nota)}</p>` : ''}`;
  }).join('') + '<p class="rhint">Luis cuenta por fecha de factura y PABE por fecha de banco, así que los dos resultados no tienen que coincidir en cada periodo.</p>';
}
export function bloque(E, C, ano, ent) {
  if (ent !== 'estudio') return '';
  const G = grupos(E, C.mov?.movimientos, ano), luis = Array.isArray(E.contable) && E.contable.length;
  if (!G.length && !luis) return '';
  return `<section class="rinv-sec">${G.length ? interruptor(V.ver, 'inv', 'Contar parte del gasto como inversión') + (V.ver ? inversion(E, G, ano) : '') : ''}${luis ? interruptor(V.luis, 'gestoria', 'Comparar con el resultado de Luis') + (V.luis ? gestoria(E, G) : '') : ''}</section>`;
}
export function clic(e, v) {
  if (e === 'inv') { V.ver = !V.ver; guarda('inversion', V.ver ? '1' : '0'); }
  else if (e === 'gestoria') { V.luis = !V.luis; guarda('gestoria', V.luis ? '1' : '0'); }
  else if (e === 'inv-g') { V.sel = V.sel.includes(v) ? V.sel.filter(x => x !== v) : [...V.sel, v]; guarda('inv-grupos', JSON.stringify(V.sel)); }
  else return false;
  return true;
}
