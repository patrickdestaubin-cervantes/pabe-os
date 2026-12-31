// Empresa · Resultados: por proyecto, estructura y cashflow del año, igual que la web de la caja de empresa.
import { esc } from './cajaweb.js';
import { euros, MESES } from './emp-formato.js';
import * as INV from './emp-inversion.js';
import * as IDEAS from './emp-ideas.js';

const ENTIDADES = [['estudio', 'Estudio'], ['constructora', 'Constructora'], ['grupo', 'Grupo']];
const ESTADO = { real: ['real', 'Real'], 'en curso': ['curso', 'En curso'], previsto: ['prev', 'Previsto'] };
const num = v => Number.isFinite(v) ? v : 0, opc = v => Number.isFinite(v) ? v : null;
const eu = n => opc(n) == null ? '—' : euros(n), eu0 = n => opc(n) == null ? '—' : euros(n, 0);
const gasto = n => opc(n) == null ? null : -Math.abs(n); // un gasto siempre se enseña restando
const fPct = p => (p < 0 ? '−' : '') + Math.abs(p).toFixed(1).replace('.', ',') + ' %';
const pct = (parte, total) => !total ? '—' : fPct(Math.round(num(parte) / total * 1000) / 10), pctDato = p => opc(p) == null ? '—' : fPct(Math.round(p * 10) / 10);
const sg = n => opc(n) == null ? '' : n < 0 ? 'neg' : 'pos';
const mes = m => MESES[+/^\d{4}-(\d{2})/.exec(m)?.[1] - 1] || m;
// Diferencia de la proyección frente al presupuesto; por debajo de 1 € no se enseña
function dif(actual, oficial, menor, dec = 0) {
  if (opc(oficial) == null) return '<small class="rdif rdif-neutra">—</small>';
  const d = num(actual) - oficial; if (Math.abs(d) < 1) return '';
  return `<small class="rdif ${(menor ? d < 0 : d > 0) ? 'rdif-bien' : 'rdif-mal'}">${(d > 0 ? '+' : '−') + euros(Math.abs(d), dec)} vs oficial</small>`;
}
// Real acumulado, proyección del año y presupuesto oficial
const triple = (r, a, o, color) => `<td class="rnum"><span class="rreal ${color ? sg(r) : ''}">${eu(r)}</span><span class="rano ${color ? sg(a) : ''}">${eu(a)}</span><span class="roficial ${color && o < 0 ? 'neg' : ''}">of. ${eu(o)}</span></td>`;
const doble = (r, t) => `<td class="rnum"><span class="rreal">ya realizado: ${euros(num(r))}</span><span class="rano">${euros(num(t))}</span></td>`;

const V = { ent: 'estudio', ano: null, repartir: false, completo: true, abierta: null, trim: false };
try { V.completo = localStorage.getItem('pabe:resultados-vista') !== 'solo'; V.repartir = localStorage.getItem('pabe:resultados-repartir') === '1'; V.trim = localStorage.getItem('pabe:resultados-trim') === '1'; } catch (e) {}
const guarda = (k, v) => { try { localStorage.setItem('pabe:resultados-' + k, v); } catch (e) {} };

const vistaProyectos = ano => `<div class="fctl rctl rproyecto-vista" role="group" aria-label="Vista de proyectos"><button type="button" class="pb" aria-pressed="${V.completo}" data-e="completo" data-v="1">Proyecto completo</button><button type="button" class="pb" aria-pressed="${!V.completo}" data-e="completo" data-v="">Solo ${esc(ano)}</button></div>`;
function completos(d, ano) {
  const P = d?.[V.ent] || [], t = k => P.reduce((s, p) => s + num(p[k]), 0);
  return `<h2 class="fh rh">Cada proyecto completo (todos los años)</h2>${d?.nota ? `<p class="rhint">${esc(d.nota)}</p>` : ''}<p class="rhint">La estructura es anual: para repartirla, mira «Solo ${esc(ano)}».</p>
  ${!P.length ? '<div class="empty">Sin proyectos completos.</div>' : `<div class="rwrap"><table class="rtabla" aria-label="Proyectos completos"><thead><tr>${['Proyecto', 'Ingresos', 'Costes directos', 'Contribución', 'Contribución %', 'Por años'].map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${P.map(p => `<tr class="${p.contribucion < 0 ? 'rneg' : ''}"><th scope="row">${esc(p.nombre)}</th>${doble(p.ingresos_real, p.ingresos)}${doble(p.costes_real, p.costes)}${doble(p.contribucion_real, p.contribucion)}<td class="rnum">${pctDato(p.contribucion_pct)}</td><td><div class="rpor-anos">${Object.entries(p.por_ano || {}).sort(([a], [b]) => a.localeCompare(b)).map(([a, v]) => `<span class="fchip${v.contribucion < 0 ? ' neg' : ''}">${esc(a)}: ${euros(num(v.contribucion), 0)}</span>`).join('')}</div></td></tr>`).join('')}</tbody>
  <tfoot><tr class="rtotal"><th scope="row">Total</th>${doble(t('ingresos_real'), t('ingresos'))}${doble(t('costes_real'), t('costes'))}${doble(t('contribucion_real'), t('contribucion'))}<td class="rnum">${pct(t('contribucion'), t('ingresos'))}</td><td></td></tr></tfoot></table></div>`}`;
}
function soloAno(E) {
  const r = E.resumen || {}, R = V.repartir, orden = R ? 'resultado_tras_estructura' : 'margen_ano', P = [...(E.proyectos || [])].sort((a, b) => num(b[orden]) - num(a[orden])), th = (t, s) => `<th scope="col">${t}${s ? ' <small>real / año / of.</small>' : ''}</th>`;
  // sin ingresos no hay reparto ni porcentaje
  const asig = (ing, est) => !opc(ing) ? null : gasto(est);
  return `<h2 class="fh rh">${R ? '¿Cubre su parte de estructura?' : 'Contribución de cada proyecto'}</h2><button type="button" role="switch" aria-checked="${R}" class="gestion-toggle rtoggle" data-e="repartir"><i class="gestion-track"></i>Repartir estructura entre proyectos</button>
  <p class="rhint">${R ? 'Reparto según ingresos. Sirve para fijar honorarios, no para juzgar si convenía el proyecto.' : 'Contribución = ingresos − costes directos. Si es positiva, el proyecto ayudó a pagar la estructura: conviene hacerlo.'}</p>
  ${!P.length ? '<div class="empty">Sin proyectos.</div>' : `<div class="rwrap"><table class="rtabla"><thead><tr>${th('Proyecto') + th('Ingresos', 1) + th('Costes directos', 1) + (R ? th('Estructura asignada', 1) + th('Tras su parte de estructura', 1) + th('% tras estructura', 1) : th('Contribución', 1) + th('Contribución %')) + th('vs oficial')}</tr></thead><tbody>${P.map(p => {
    const tr = p.resultado_tras_estructura, tO = p.resultado_tras_estructura_oficial;
    return `<tr class="${num(p[orden]) < 0 ? R ? 'ramber' : 'rneg' : ''}"><th scope="row">${esc(p.nombre)}${R && tr < 0 && p.margen_ano > 0 ? `<small class="rcontrib-nota">Aportó ${euros(p.margen_ano)} a la estructura; el precio no cubrió toda su parte.</small>` : ''}</th>${triple(num(p.ingresos_real), num(p.ingresos_ano), p.ingresos_oficial)}${triple(num(p.costes_real), num(p.costes_ano), p.costes_oficial)}${R
      ? triple(asig(p.ingresos_real, num(p.estructura_real)), asig(p.ingresos_ano, num(p.estructura_ano)), asig(p.ingresos_oficial, p.estructura_oficial)) + triple(num(p.resultado_tras_estructura_real), num(tr), tO, 1) + `<td class="rnum"><span class="rreal">${pct(p.resultado_tras_estructura_real, p.ingresos_real)}</span><span class="rano">${!p.ingresos_ano ? '—' : pctDato(p.margen_pct_tras_estructura)}</span><span class="roficial">of. ${opc(tO) == null ? '—' : pct(tO, p.ingresos_oficial)}</span></td>`
      : triple(num(p.margen_real), num(p.margen_ano), p.margen_oficial) + `<td class="rnum">${pct(p.margen_ano, p.ingresos_ano)}</td>`}<td class="rnum">${R ? dif(tr, tO, 0, 2) : dif(p.margen_ano, p.margen_oficial, 0, 2)}</td></tr>`;
  }).join('')}</tbody><tfoot><tr><th scope="row" colspan="3">Gastos de estructura${R ? '<small class="rfooter-nota">Repartida en los proyectos</small>' : ''}</th>${R ? triple(0, 0, 0) + '<td></td><td></td><td></td>' : triple(gasto(num(r.estructura_real)), gasto(num(r.estructura_ano)), gasto(r.estructura_oficial)) + `<td></td><td class="rnum">${dif(r.estructura_ano, r.estructura_oficial, 1, 2)}</td>`}</tr>
  <tr class="rtotal"><th scope="row" colspan="3">Resultado</th>${R ? '<td></td>' : ''}${triple(num(r.resultado_real), num(r.resultado_ano), r.resultado_oficial, 1)}<td class="rnum">${pct(r.resultado_ano, r.ingresos_ano)}</td><td class="rnum">${dif(r.resultado_ano, r.resultado_oficial, 0, 2)}</td></tr></tfoot></table></div>`}`;
}
function tarjeta(t, s, r, meta) {
  const of = s === 'oficial', an = s === 'ano', v = k => of ? r[k + '_oficial'] : num(r[k + '_' + s]), d = (k, menor) => an ? dif(r[k + '_ano'], r[k + '_oficial'], menor) : '';
  return `<div class="rcard" role="group" aria-label="${t}"><h3>${t}</h3>${of && meta?.fijado ? `<div class="rmeta" title="${esc([meta.fuente, meta.nota].filter(Boolean).join(' · '))}">Fijado el ${esc(meta.fijado)}</div>` : ''}<dl><div><dt>Ingresos</dt><dd>${eu0(v('ingresos'))}${d('ingresos')}</dd></div><div><dt>Costes directos de proyectos</dt><dd>${eu0(v('costes_directos'))}${d('costes_directos', 1)}</dd></div><div><dt>Margen de proyectos</dt><dd>${eu0(v('margen'))} <small>${of ? pctDato(r.margen_pct_oficial) : pct(v('margen'), v('ingresos'))} de ingresos</small>${d('margen')}</dd></div><div><dt>Gastos de estructura</dt><dd>${eu0(v('estructura'))}${d('estructura', 1)}</dd></div><div class="rcard-res"><dt>Resultado</dt><dd class="${sg(v('resultado'))}">${eu0(v('resultado'))}${d('resultado')}</dd></div></dl></div>`;
}
function cashflow(F) {
  // barras del saldo previsto y línea del oficial en un mismo eje, que siempre incluye el cero
  const S = F.map(m => num(m.saldo_fin)), O = F.map(m => opc(m.saldo_fin_oficial)), hay = O.filter(n => n != null), max = Math.max(0, ...S, ...hay), min = Math.min(0, ...S, ...hay), rg = max - min || 1, cero = -min / rg * 100, tramos = [[]];
  O.forEach((o, i) => { if (o == null) tramos.push([]); else tramos[tramos.length - 1].push(`${(i + .5) / F.length * 100},${100 - (o - min) / rg * 100}`); });
  const txt = (i, sep) => mes(F[i].mes) + sep + euros(S[i]);
  return `<section><h2 class="fh rh">Cashflow del año</h2><p class="rhint">Con IVA, según entra y sale del banco.</p><div class="rchart" role="img" aria-label="Saldo a fin de mes: ${esc(F.map((m, i) => txt(i, ' ') + (O[i] == null ? '' : ', oficial ' + euros(O[i]))).join(', '))}"><div class="rchart-area"><i class="rchart-cero" style="bottom:${cero}%"></i>${F.map((m, i) => { const h = Math.abs(S[i]) / rg * 100; return `<div class="rchart-col" title="${esc(txt(i, ': ') + (O[i] == null ? '' : ' · oficial ' + euros(O[i])))}"><i class="rbar${S[i] < 0 ? ' rbar-neg' : ''}${m.estado !== 'real' && m.estado !== 'en curso' ? ' rbar-prev' : ''}" style="bottom:${S[i] < 0 ? cero - h : cero}%;height:${h}%"></i></div>`; }).join('')}<svg class="rchart-oficial" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${tramos.filter(t => t.length).map(t => `<polyline points="${t.join(' ')}"/>`).join('')}</svg></div><div class="rchart-ejes">${F.map(m => `<span>${esc(mes(m.mes))}</span>`).join('')}</div><div class="rchart-leyenda"><span><i class="rley-barra"></i>Barras: previsto actual</span><span>·</span><span><i class="rley-linea"></i>Línea: presupuesto oficial</span></div></div>
  <div class="rwrap"><table class="rtabla rcash"><thead><tr>${['Mes', 'Cobros', 'Pagos', 'Neto', 'Saldo fin de mes', 'Saldo oficial'].map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${F.map((m, i) => { const [k, t] = ESTADO[m.estado] || ESTADO.previsto; return `<tr class="${k === 'prev' ? 'rprev' : ''}"><th scope="row">${esc(mes(m.mes))} <span class="fchip rest rest-${k}">${t}</span></th><td class="rnum">${euros(num(m.cobros))}</td><td class="rnum">${euros(num(m.pagos))}</td><td class="rnum ${m.neto < 0 ? 'neg' : ''}">${euros(num(m.neto))}</td><td class="rnum rfuerte ${S[i] < 0 ? 'neg' : ''}">${euros(S[i])}</td><td class="rnum rsaldo-oficial">${eu(O[i])}</td></tr>`; }).join('')}</tbody></table></div></section>`;
}
// Desglose por trimestre, plegado. Cobros y pagos se suman de los meses; el resto viene en «trimestres» y nunca se reparte ni se estima aquí.
const TRIM = ['1T', '2T', '3T', '4T'];
export function trimestres(E) {
  const T = TRIM.map(t => (E.trimestres || []).find(x => x?.t === t)), F = TRIM.map((_, i) => (E.cashflow || []).filter(m => Math.ceil(+String(m.mes).slice(5, 7) / 3) === i + 1)), r = E.resumen || {};
  const estado = F.map(M => !M.length ? '' : M.every(m => m.estado === 'real') ? 'real' : M.every(m => m.estado !== 'real' && m.estado !== 'en curso') ? 'previsto' : 'en curso');
  const cab = t => `<tr class="rtrim-cab"><th scope="rowgroup" colspan="6">${t}</th></tr>`;
  // q: [previsto, real] de cada trimestre; el real solo se enseña si es distinto. Si los cuatro no suman el año, se dice la diferencia
  const fila = (t, q, ano, { real, color, saldo, cls = '' } = {}) => {
    const S = q.map(x => opc(x[0])), dd = !saldo && opc(ano) != null && S.every(n => n != null) ? S.reduce((a, b) => a + b, 0) - ano : 0;
    const celda = (a, b) => `<td class="rnum"><span class="rano ${color && a ? sg(a) : ''}">${eu(a)}</span>${opc(a) != null && opc(b) != null && Math.abs(a - b) >= .01 ? `<span class="rreal">real ${eu(b)}</span>` : ''}</td>`;
    return `<tr class="${cls}"><th scope="row">${esc(t)}${Math.abs(dd) >= 1 ? `<small class="rfooter-nota">Los trimestres suman ${euros(Math.abs(dd))} ${dd > 0 ? 'más' : 'menos'} que el año</small>` : ''}</th>${q.map(x => celda(...x)).join('')}${celda(ano, real)}</tr>`;
  };
  const hay = T.some(Boolean), res = (t, k, o) => fila(t, T.map(x => [x?.resumen?.[k + '_ano'], x?.resumen?.[k + '_real']]), r[k + '_ano'], { real: r[k + '_real'], ...o });
  // un proyecto o una línea que no sale en la lista de un trimestre no tuvo movimiento: cuenta como cero. Si falta la lista entera, no se sabe
  const lineas = (lista, id, a, b, o) => {
    if (!T.some(x => x?.[lista]?.length)) return '';
    const Y = E[lista] || [], N = [...new Set([...Y, ...T.flatMap(x => x?.[lista] || [])].map(x => x[id]))];
    return N.map(n => { const y = Y.find(x => x[id] === n); return fila(n, T.map(x => { if (!x?.[lista]) return []; const l = x[lista].find(z => z[id] === n); return l ? [l[a], l[b]] : [0, 0]; }), y ? y[a] : null, { real: y?.[b], ...o }); }).join('');
  };
  const P = lineas('proyectos', 'nombre', 'margen_ano', 'margen_real', { color: 1 }), G = lineas('estructura', 'linea', 'ano', 'real');
  const suma = k => F.map(M => [M.length ? M.reduce((s, m) => s + num(m[k]), 0) : null]), total = q => q.every(x => x[0] == null) ? null : q.reduce((s, x) => s + num(x[0]), 0);
  const banco = (t, k, o) => { const q = suma(k); return fila(t, q, total(q), o); }, fin = F.map(M => [M.length ? M[M.length - 1].saldo_fin : null]);
  // Cierres de Luis y facturas de Holded: por fecha de factura. El año solo se suma si están los cuatro trimestres; un trimestre sin empezar no tiene facturas
  const doc = (d, k) => T.map((x, i) => [d === 'factura' && estado[i] === 'previsto' ? null : x?.[d]?.[k]]);
  const factura = (d, L) => L.map(([t, k, o]) => { const q = doc(d, k); return q.every(x => opc(x[0]) == null) ? '' : fila(t, q, q.every(x => opc(x[0]) != null) ? total(q) : null, o); }).join('');
  const env = T.map(x => /^\d{4}-(\d{2})-(\d{2})/.exec(x?.cierre?.enviado || '')), enviado = env.some(Boolean) ? `<tr><th scope="row">Enviado</th>${env.map(m => `<td class="rnum">${m ? m[2] + '/' + m[1] : '—'}</td>`).join('')}<td></td></tr>` : '';
  const C = enviado + factura('cierre', [['Ingresos', 'ingresos'], ['Gastos', 'gastos'], ['IVA a pagar', 'iva_a_pagar'], ['Retenciones', 'retenciones']]);
  const H = factura('factura', [['Ventas sin IVA', 'ventas'], ['Compras sin IVA', 'compras'], ['De ellas, aprobadas', 'compras_aprobadas', { cls: 'rtrim-sub' }], ['De ellas, en borrador', 'compras_borrador', { cls: 'rtrim-sub' }], ['Ventas menos compras', 'resultado', { color: 1 }], ['IVA de ventas', 'iva_repercutido'], ['IVA de compras', 'iva_soportado'], ['IVA neto', 'iva_neto']]);
  const notas = [['cierre', 'Luis', C], ['factura', 'Holded', H]].flatMap(([d, n, hay]) => { const m = new Map(); if (hay) T.forEach((x, i) => { const t = x?.[d]?.nota; if (t && !(d === 'factura' && estado[i] === 'previsto')) m.set(t, [...m.get(t) || [], x.t]); }); return [...m].map(([t, q]) => `${n}, ${q.join(' y ')}: ${t}`); });
  return `${hay ? '' : '<p class="rhint">Todavía no hay ingresos, costes ni resultado por trimestre.</p>'}<div class="rwrap"><table class="rtabla rtrim" aria-label="Resultados por trimestre"><thead><tr><th scope="col">Concepto</th>${TRIM.map((t, i) => `<th scope="col">${t}${estado[i] ? `<small>${ESTADO[estado[i]][1]}</small>` : ''}</th>`).join('')}<th scope="col">Año</th></tr></thead><tbody>${hay ? cab('Resultado, sin IVA') + res('Ingresos', 'ingresos') + res('Costes directos de proyectos', 'costes_directos') + res('Margen de proyectos', 'margen') + res('Gastos de estructura', 'estructura') + res('Resultado', 'resultado', { color: 1, cls: 'rtrim-res' }) : ''}${P && cab('Contribución de cada proyecto') + P}${G && cab('Gastos de estructura') + G}${C && cab('Cierres de Luis, por fecha de factura') + C}${H && cab('Facturas en Holded, por fecha de factura') + H}${F.some(M => M.length) ? cab('Banco, con IVA') + banco('Cobros', 'cobros') + banco('Pagos', 'pagos') + banco('Neto', 'neto', { color: 1 }) + fila('Saldo al final', fin, fin[3][0], { color: 1, cls: 'rtrim-res', saldo: 1 }) : ''}</tbody></table></div>${notas.length ? `<ul class="rnotas">${notas.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`;
}
function bloques(E, D, ano, C) {
  const r = E.resumen || {}, f4 = (t, a, b, c) => `<span>${t}</span><span>${euros(num(a))}</span><span>${euros(num(b))}</span><span>${eu(c)}</span>`;
  return `<section class="rcards" aria-label="Resumen">${tarjeta('Real acumulado', 'real', r)}${tarjeta('Previsto a 31/12 (proyección actual)', 'ano', r)}${tarjeta('Presupuesto oficial', 'oficial', r, D.oficial_meta)}</section>
  ${INV.bloque(E, C, ano, V.ent)}
  <section>${vistaProyectos(ano)}${V.completo ? completos(D.proyectos_completos, ano) : soloAno(E)}</section>
  <section><h2 class="fh rh">Gastos de estructura</h2><div class="rwrap restructura"><div class="rfila rfila4 rfila-h"><span></span><span>Real</span><span>Año</span><span>Oficial</span></div>${(E.estructura || []).map((l, i) => {
    const o = V.abierta === 'e' + i, c = f4(esc(l.linea), l.real, l.ano, l.oficial).replace('<span>', '<span class="rlinea">');
    return !l.detalle?.length ? `<div class="rfila rfila4">${c}</div>` : `<div><button type="button" class="rfila rfila4 rfila-b" aria-expanded="${o}" data-e="linea" data-v="e${i}">${c}</button>${o ? `<div class="mx-panel rdet">${l.detalle.map(d => `<div class="rfila rfila4">${f4(esc(d.nombre), d.real, d.ano, d.oficial)}</div>`).join('')}</div>` : ''}</div>`;
  }).join('')}<div class="rfila rfila4 rfila-total">${f4('Total', r.estructura_real, r.estructura_ano, r.estructura_oficial)}</div></div></section>
  ${E.fuera?.length ? `<section class="rfuera"><h2 class="fh rh">Fuera del resultado</h2><div class="rfila rfila-h"><span></span><span>Real</span><span>Año</span></div>${E.fuera.map(f => `<div class="rfila"><span>${esc(f.concepto)}</span><span>${euros(num(f.real))}</span><span>${euros(num(f.ano))}</span></div>`).join('')}</section>` : ''}
  ${E.cashflow?.length ? cashflow(E.cashflow) : ''}
  ${E.cashflow?.length || E.trimestres?.length ? `<section><button type="button" class="gestion-toggle rtoggle" role="switch" aria-checked="${V.trim}" data-e="trim"><i class="gestion-track"></i>Ver por trimestres</button>${V.trim ? trimestres(E) : ''}</section>` : ''}`;
}

export const titulo = 'Resultados';
export const sub = C => C.res?.actualizado ? 'Actualizado: ' + C.res.actualizado : '';
export function html(C) {
  const D = C.res, anos = Object.keys(D?.anos || {}).sort(); if (!anos.length) return '<div class="empty">Todavía no hay datos de resultados.</div>';
  const hoy = String(D.hoy || '').slice(0, 4), ano = anos.includes(V.ano) ? V.ano : anos.includes(hoy) ? hoy : anos[anos.length - 1], E = D.anos[ano]?.[V.ent], notas = (D.notas || []).filter(n => String(n).trim());
  return `<div class="fctl rctl" role="group" aria-label="Empresa">${ENTIDADES.map(([k, t]) => `<button type="button" class="pb" aria-pressed="${V.ent === k}" data-e="ent" data-v="${k}">${t}</button>`).join('')}</div>
  <div class="fctl rctl" role="group" aria-label="Año">${anos.map(a => `<button type="button" class="pb" aria-pressed="${ano === a}" data-e="ano" data-v="${esc(a)}">${esc(a)}</button>`).join('')}</div>
  ${E ? bloques(E, D, ano, C) : `<div class="empty">No hay datos de ${ENTIDADES.find(x => x[0] === V.ent)[1]} para ${esc(ano)}.</div><section>${vistaProyectos(ano)}${V.completo ? completos(D.proyectos_completos, ano) : ''}</section>`}
  ${V.ent === 'estudio' ? IDEAS.bloque(C.ideas) : ''}
  ${notas.length ? `<section><h2 class="fh rh">Cómo se calcula</h2><ul class="rnotas">${notas.map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>` : ''}`;
}
export function clic(b, C) {
  const { e, v } = b.dataset;
  if (INV.clic(e, v) || IDEAS.clic(e, v)) return C.pinta();
  if (e === 'ent' || e === 'ano') { V[e] = v; V.abierta = null; }
  else if (e === 'completo') { V.completo = !!v; guarda('vista', v ? 'completo' : 'solo'); }
  else if (e === 'repartir') { V.repartir = !V.repartir; guarda('repartir', V.repartir ? '1' : '0'); }
  else if (e === 'trim') { V.trim = !V.trim; guarda('trim', V.trim ? '1' : '0'); }
  else if (e === 'linea') V.abierta = V.abierta === v ? null : v;
  C.pinta();
}
