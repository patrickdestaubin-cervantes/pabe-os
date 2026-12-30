// Empresa · Movimientos: etiquetas, proyectos, filtros, lista y vista por mes, igual que la web de la caja de empresa.
import { esc, tono } from './cajaweb.js';
import { euros, FECHA, MESES } from './emp-formato.js';
import * as REV from './emp-revision.js';

const PASO = 100, ANTES = 20, CLAVES = ['cat', 'sub', 'proy', 'estado', 'tipo', 'desde', 'hasta', 'q', 'orden', 'vista'];
const ORDEN = [['', 'Hoy'], ['asc', 'Más antiguo ↑'], ['desc', 'Más futuro ↓']];
const ESTADOS = [['', 'Todos'], ['real', 'Solo real'], ['previsto', 'Solo previsto']], TIPOS = [['', 'Ambos'], ['cobro', 'Cobros'], ['pago', 'Pagos']];
// Filtros. `cat` y `sub` llevan varias etiquetas separadas por «|», y `proy`, varios proyectos; una subcategoría se escribe «Categoría>Subcategoría»
// Orden: sin valor es «Hoy» (lo real hasta hoy encima de la línea y lo previsto debajo); «asc» y «desc», la lista entera
let B = {}, limite = PASO, antes = ANTES, espera = null; const abiertas = new Set();
const lista = v => (v || '').split('|').map(x => x.trim()).filter(Boolean), clave = (c, s) => c + '>' + s;
const partes = k => { const i = k.indexOf('>'); return i < 0 ? { c: '', s: k } : { c: k.slice(0, i), s: k.slice(i + 1) }; };
const alterna = (l, v) => l.includes(v) ? l.filter(x => x !== v) : [...l, v];
const pon = o => { limite = PASO; antes = ANTES; REV.alPrincipio(); B = { ...B, ...o }; for (const k in B) if (!B[k]) delete B[k]; };
export function filtra(o) { clearTimeout(espera); B = {}; pon(o); }
export const consulta = () => CLAVES.filter(k => B[k]).map(k => [k, B[k]]);
export const enHoy = () => !B.orden && !B.vista;
export const etiqueta = (c, s) => s ? { sub: c ? clave(c, s) : s } : { cat: c };

const plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const corta = f => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}`;
const hoyMadrid = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());
let cache = {};
function leer(d) {
  if (cache.d === d) return cache.v;
  const t = v => String(v ?? '').trim(), movs = [], cats = new Map(), n = new Map(), pr = new Map();
  (d.movimientos || []).forEach((m, i) => { const fecha = t(m.fecha), importe = +m.importe; if (!FECHA.test(fecha) || !Number.isFinite(importe)) return; movs.push({ id: t(m.id) || 'm' + i, fecha, importe, estado: m.estado === 'previsto' ? 'previsto' : 'real', tipo: m.tipo === 'cobro' || m.tipo === 'pago' ? m.tipo : importe < 0 ? 'pago' : 'cobro', concepto: t(m.concepto), categoria: t(m.categoria), subcategoria: t(m.subcategoria), proyecto: t(m.proyecto), cuenta: t(m.cuenta), nota: t(m.nota) }); });
  // el menú respeta el orden de «categorias», pero los números se cuentan sobre los movimientos
  const anota = (c, s, x) => { if (!c) return; if (!cats.has(c)) cats.set(c, new Map()); if (s) cats.get(c).set(s, (cats.get(c).get(s) || 0) + x); };
  (d.categorias || []).forEach(c => { anota(t(c.categoria), '', 0); (c.subcategorias || []).forEach(s => anota(t(c.categoria), t(s.subcategoria), 0)); });
  movs.forEach(m => { anota(m.categoria, m.subcategoria, 1); n.set(m.categoria, (n.get(m.categoria) || 0) + 1); if (m.proyecto) pr.set(m.proyecto, (pr.get(m.proyecto) || 0) + 1); });
  const hoy = FECHA.test(d.hoy) ? d.hoy : hoyMadrid();
  cache = { d, v: { hoy, movs, cats: [...cats].map(([c, s]) => ({ c, n: n.get(c) || 0, subs: [...s] })), proys: [...pr].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')) } }; return cache.v;
}
const filtros = () => ({ cats: lista(B.cat), subs: lista(B.sub), proys: lista(B.proy), estado: B.estado || '', tipo: B.tipo || '', desde: FECHA.test(B.desde) ? B.desde : '', hasta: FECHA.test(B.hasta) ? B.hasta : '', q: (B.q || '').trim() });
// Varias etiquetas suman: entra el movimiento que tenga cualquiera de ellas. Los proyectos, igual entre sí; con etiquetas y proyectos a la vez, tiene que cumplir las dos cosas
function filtrar(movs, f) {
  const q = plano(f.q), et = f.cats.length + f.subs.length, S = f.subs.map(partes), asc = B.orden === 'desc' || (B.vista === 'mes' && !B.orden) ? -1 : 1;
  return movs.filter(m => !(et && !f.cats.includes(m.categoria) && !S.some(p => m.subcategoria === p.s && (!p.c || m.categoria === p.c))) && (!f.proys.length || f.proys.includes(m.proyecto)) && (!f.estado || m.estado === f.estado) && (!f.tipo || m.tipo === f.tipo) && (!f.desde || m.fecha >= f.desde) && (!f.hasta || m.fecha <= f.hasta) && (!q || plano(m.concepto).includes(q) || plano(m.proyecto).includes(q)))
    .sort((a, b) => asc * (a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id, 'es', { numeric: true })));
}
// Una fila por mes, también los vacíos. Con una sola subcategoría que sale en 3 meses o más, avisa de los meses sin movimiento y de los que traen más de lo habitual
function porMes(movs, f) {
  const fs = movs.map(m => m.fecha).sort(), fin = (f.hasta || fs[fs.length - 1] || '').slice(0, 7), filas = new Map();
  for (let mes = (f.desde || fs[0] || '').slice(0, 7), i = 0; mes && mes <= fin && i < 240; i++) { filas.set(mes, { mes, real: 0, previsto: 0, n: 0 }); const [a, m] = mes.split('-').map(Number); mes = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`; }
  movs.forEach(m => { const x = filas.get(m.fecha.slice(0, 7)); if (x) { x.n++; x[m.estado] += m.importe; } });
  const meses = [...filas.values()], c = meses.map(x => x.n).filter(Boolean).sort((a, b) => a - b), rec = f.subs.length === 1 && !f.cats.length && c.length >= 3, hab = c[Math.floor((c.length - 1) / 2)] || 0;
  if (rec) meses.forEach(x => { x.aviso = !x.n ? 'Sin movimiento' : x.n > hab ? `${x.n} en el mes` : ''; });
  return { rec, hab, meses };
}

const sg = n => n < 0 ? 'neg' : 'pos', st = c => `style="--h:${tono(c)}"`;
export const titulo = 'Movimientos';
export const sub = C => C.mov?.generado ? 'Actualizado: ' + C.mov.generado + (C.mov.fuente ? ' · ' + C.mov.fuente : '') : '';
// Las vistas de al lado de «Lista» y «Por mes»: «Por confirmar» y «Facturas» solo salen cuando llegan sus datos
const vistas = (C, r, v) => { const n = r && REV.cuantas(C, r); return `<div class="fvistas" role="group" aria-label="Vista">${[['', 'Lista'], ['mes', 'Por mes'], ...(r ? [['confirmar', `Por confirmar (${n.confirmar})`], ['facturas', `Facturas (${n.facturas})`]] : [])].map(([x, t]) => `<button type="button" aria-pressed="${v === x}" data-e="pon" data-k="vista" data-v="${x}">${t}</button>`).join('')}</div>`; };
const chips = act => act.length ? `<div class="mactivos" role="group" aria-label="Filtros activos">${act.map(([t, h, k, v]) => `<span class="mchip mchip-on${h ? '' : ' mchip-neutro'}" ${h ? st(h) : ''}>${esc(t)}<button type="button" class="mquitar" aria-label="Quitar filtro ${esc(t)}" data-e="quita" data-k="${k}" data-v="${esc(v)}">✕</button></span>`).join('')}${act.length > 1 ? '<button type="button" class="mtodo" data-e="todo">Quitar todos</button>' : ''}</div>` : '';
const menuProy = (proys, f) => proys.length ? `<details class="metq" data-d="proyectos"><summary>Proyectos${f.proys.length ? ` (${f.proys.length} ${f.proys.length === 1 ? 'elegido' : 'elegidos'})` : ''}</summary><ul class="mcats-menu"><li><div class="mcat-fila">${proys.map(([p, n]) => `<button type="button" class="mchip mchip-b mchip-neutro" aria-pressed="${f.proys.includes(p)}" data-e="proy" data-v="${esc(p)}">${esc(p)} <b>(${n})</b></button>`).join('')}</div></li></ul></details>` : '';
const buscar = ph => `<input type="search" class="mbuscar" data-t="mov" data-k="q" placeholder="${ph}" aria-label="${ph}" value="${esc(B.q)}">`;
const revisar = (C, r, f) => { const barra = `<div class="mbarra">${vistas(C, r, B.vista)}</div>`; return B.vista === 'confirmar' ? barra + REV.porConfirmar(C, r) : `${chips([...f.proys.map(p => [p, '', 'proy', p]), ...(f.q ? [[`«${f.q}»`, '', 'q']] : [])])}${menuProy(REV.proyectosF(C, r), f)}<div class="mfiltros">${buscar('Buscar proveedor o proyecto')}</div>${barra}${REV.facturas(C, r, f.proys, plano(f.q), plano)}`; };
export function html(C) {
  if (!Array.isArray(C.mov?.movimientos)) return '<div class="empty">Todavía no hay datos de movimientos.</div>';
  const r = REV.leer(C); if (r && /^(confirmar|facturas)$/.test(B.vista)) return revisar(C, r, filtros());
  const D = leer(C.mov), f = filtros(), L = filtrar(D.movs, f), mes = B.vista === 'mes', nE = f.cats.length + f.subs.length, R = { real: 0, previsto: 0 }; L.forEach(m => { R[m.estado] += m.importe; });
  const act = [...f.cats.map(c => [c, c, 'cat', c]), ...f.subs.map(s => [partes(s).s, partes(s).c, 'sub', s]), ...f.proys.map(p => [p, '', 'proy', p]), f.estado && [f.estado === 'real' ? 'Solo real' : 'Solo previsto', '', 'estado'], f.tipo && [f.tipo === 'cobro' ? 'Cobros' : 'Pagos', '', 'tipo'], f.desde && ['Desde ' + corta(f.desde), '', 'desde'], f.hasta && ['Hasta ' + corta(f.hasta), '', 'hasta'], f.q && [`«${f.q}»`, '', 'q']].filter(Boolean);
  const grupo = (n, k, ops, v) => `<div class="fctl" role="group" aria-label="${n}">${ops.map(([x, t]) => `<button type="button" class="pb" aria-pressed="${v === x}" data-e="pon" data-k="${k}" data-v="${x}">${t}</button>`).join('')}</div>`;
  const porHoy = !mes && !B.orden, pas = porHoy ? L.filter(m => m.estado === 'real') : [], fut = porHoy ? L.filter(m => m.estado !== 'real') : L, arriba = pas.slice(-antes), vis = [...arriba, ...fut.slice(0, limite)], quedan = fut.length - limite;
  const corte = porHoy ? arriba.length : vis.findIndex((m, i) => i && (vis[i - 1].fecha > D.hoy) !== (m.fecha > D.hoy)), linea = `<li class="mhoy" role="separator" aria-label="Hoy"><span>Hoy · ${corta(porHoy ? hoyMadrid() : D.hoy)}</span></li>`, P = mes && L.length ? porMes(L, f) : null;
  return `${chips(act)}
  <details class="metq" data-d="etiquetas"><summary>Etiquetas${nE ? ` (${nE} ${nE === 1 ? 'elegida' : 'elegidas'})` : ''}</summary><ul class="mcats-menu">${D.cats.map(c => { const o = abiertas.has(c.c); return `<li><div class="mcat-fila"><button type="button" class="mchip mchip-b" ${st(c.c)} aria-pressed="${f.cats.includes(c.c)}" data-e="cat" data-v="${esc(c.c)}">${esc(c.c)} <b>(${c.n})</b></button>${c.subs.length ? `<button type="button" class="mdesplegar" aria-expanded="${o}" aria-label="Subcategorías de ${esc(c.c)}" data-e="subs" data-v="${esc(c.c)}">${o ? 'Ocultar' : c.subs.length === 1 ? '1 subcategoría' : c.subs.length + ' subcategorías'}</button>` : ''}</div>${o ? `<div class="msubs">${c.subs.map(([s, n]) => `<button type="button" class="mchip mchip-b mchip-sub" ${st(c.c)} aria-pressed="${f.subs.includes(clave(c.c, s)) || f.subs.includes(s)}" data-e="sub" data-v="${esc(clave(c.c, s))}">${esc(s)} <b>(${n})</b></button>`).join('')}</div>` : ''}</li>`; }).join('')}</ul></details>
  ${menuProy(D.proys, f)}
  <div class="mfiltros">${grupo('Real o previsto', 'estado', ESTADOS, f.estado)}${grupo('Cobros o pagos', 'tipo', TIPOS, f.tipo)}<div class="mrango"><label>Desde <input type="date" data-t="mov" data-k="desde" value="${f.desde}"></label><label>Hasta <input type="date" data-t="mov" data-k="hasta" value="${f.hasta}"></label></div>${buscar('Buscar concepto o proyecto')}</div>
  <dl class="mresumen" aria-label="Resumen del filtro"><div><dt>Total real</dt><dd class="${sg(R.real)}">${euros(R.real)}</dd></div><div><dt>Total previsto</dt><dd class="${sg(R.previsto)}">${euros(R.previsto)}</dd></div><div><dt>Total</dt><dd class="${sg(R.real + R.previsto)}"><b>${euros(R.real + R.previsto)}</b></dd></div><div><dt>Movimientos</dt><dd>${L.length}</dd></div></dl>
  <div class="mbarra">${vistas(C, r, mes ? 'mes' : '')}<div class="fctl morden" role="group" aria-label="Orden">${(mes ? ORDEN.slice(1) : ORDEN).map(([x, t]) => `<button type="button" class="pb" aria-pressed="${(B.orden || (mes ? 'desc' : '')) === x}" data-e="pon" data-k="orden" data-v="${x}">${t}</button>`).join('')}</div></div>
  ${!L.length ? '<div class="empty">Ningún movimiento con estos filtros.</div>' : P ? `${P.rec ? `<p class="rhint">En ámbar, los meses sin movimiento y los que traen más de lo habitual (${P.hab} al mes).</p>` : ''}<div class="rwrap"><table class="mmeses"><thead><tr><th scope="col">Mes</th><th scope="col">Real</th><th scope="col">Previsto</th><th scope="col">Nº</th></tr></thead><tbody>${(B.orden === 'asc' ? P.meses : P.meses.reverse()).map(m => `<tr class="${m.aviso ? 'mmes-aviso' : m.n ? '' : 'mmes-cero'}"><th scope="row">${MESES[+m.mes.slice(5) - 1]} ${m.mes.slice(0, 4)}${m.aviso ? `<span class="fchip fchip-falta">${m.aviso}</span>` : ''}</th><td class="${m.real ? sg(m.real) : ''}">${euros(m.real)}</td><td class="${m.previsto ? sg(m.previsto) : ''}">${euros(m.previsto)}</td><td>${m.n}</td></tr>`).join('')}</tbody></table></div>`
    : `${pas.length > antes ? `<button type="button" class="pb mmas" data-e="antes">Ver ${Math.min(PASO, pas.length - antes)} anteriores (quedan ${pas.length - antes})</button>` : ''}<ul class="mlista" aria-label="Movimientos">${vis.map((m, i) => { const pr = m.estado === 'previsto', chip = (cl, t, s) => `<button type="button" class="mchip mchip-b ${cl}" ${st(m.categoria)} title="Ver solo esta etiqueta" data-e="solo" data-cat="${esc(m.categoria)}" data-sub="${esc(s)}">${esc(t)}</button>`; return `${i === corte ? linea : ''}<li class="mv${pr ? ' mv-prev' : ''}"><span class="mv-f">${corta(m.fecha)}</span><span class="mv-c">${esc(m.concepto || 'Sin concepto')}${pr ? '<span class="fchip mv-pchip">Previsto</span>' : ''}${C.chipMov(m.id)}</span><span class="mv-i ${m.tipo === 'cobro' ? 'pos' : 'neg'}">${euros(m.importe)}</span><span class="mv-tags">${m.categoria ? chip('', m.categoria, '') : ''}${m.subcategoria ? chip('mchip-sub', m.subcategoria, m.subcategoria) : ''}${m.proyecto ? `<button type="button" class="mchip mchip-b mchip-neutro" title="Ver solo este proyecto" data-e="soloproy" data-v="${esc(m.proyecto)}">${esc(m.proyecto)}</button>` : ''}${m.cuenta ? `<small>${esc(m.cuenta)}</small>` : ''}</span>${m.nota ? `<small class="mv-n">${esc(m.nota)}</small>` : ''}</li>`; }).join('')}${porHoy && corte === vis.length ? linea : ''}</ul>${quedan > 0 ? `<button type="button" class="pb mmas" data-e="mas">Ver ${Math.min(PASO, quedan)} más (quedan ${quedan})</button>` : ''}`}`;
}
export function clic(b, C) {
  if (REV.clic(b, C)) return;
  const { e, k, v, cat, sub: s } = b.dataset, f = filtros();
  if (e === 'pon') { pon({ [k]: v }); if (k === 'orden' || k === 'vista') return C.pinta('', enHoy() ? 2 : 0); }
  else if (e === 'cat') pon({ cat: alterna(f.cats, v).join('|') });
  else if (e === 'sub') pon({ sub: alterna(f.subs.filter(x => x !== partes(v).s), v).join('|') });
  else if (e === 'proy') pon({ proy: alterna(f.proys, v).join('|') });
  else if (e === 'subs') abiertas.has(v) ? abiertas.delete(v) : abiertas.add(v);
  else if (e === 'solo') { pon({ cat: '', sub: '', ...etiqueta(cat, s) }); return C.pinta('', 1); }
  else if (e === 'soloproy') { pon({ proy: v }); return C.pinta('', 1); }
  else if (e === 'quita') { clearTimeout(espera); pon({ [k]: k === 'cat' ? f.cats.filter(x => x !== v).join('|') : k === 'sub' ? f.subs.filter(x => x !== v).join('|') : k === 'proy' ? f.proys.filter(x => x !== v).join('|') : '' }); }
  else if (e === 'todo') { clearTimeout(espera); pon({ cat: '', sub: '', proy: '', estado: '', tipo: '', desde: '', hasta: '', q: '' }); }
  else if (e === 'mas') limite += PASO;
  else if (e === 'antes') { antes += PASO; return C.pinta('', 3); }
  C.pinta();
}
export function escribe(t, C, fin) {
  if (t.dataset.k === 'proyecto') { if (fin) REV.escribe(t, C); return; }
  if (t.dataset.k !== 'q') { if (fin && !t.validity.badInput && (!t.value || t.value >= '2000')) { pon({ [t.dataset.k]: t.value }); C.pinta(); } return; }
  clearTimeout(espera); espera = setTimeout(() => { pon({ q: t.value }); C.pinta(); }, 250);
}
