// Las dos cajas (empresa y personal) en una: solo cálculo, sin pantalla ni red. Lo usan Finanzas y la revisión diaria.
// Reglas de Patrick: 1) ninguna caja puede quedar en negativo ningún día; se avisa, nunca se oculta ni se retoca una cifra.
// 2) la nómina es un solo movimiento: sale de la empresa y entra en la personal. Manda la caja de empresa, que es quien la paga.
const norm = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const cent = v => Math.round(v * 100) / 100;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Nómina o paga extra líquida de Patrick y Berna, vista desde la empresa: lo único de la empresa que entra en Personal.
// Decide el principio del concepto («Resto nómina…», «Anticipo paga extra…»), nunca las notas de después: un pago a un gremio puede decir «prioridad (Berna)» o «nóminas primero».
// Fuera: Leire, IRPF, Seguridad Social y lo que se devuelven las dos sociedades. El adelanto de las nóminas de socios de la Constructora sí es nómina.
export function esNominaEmpresa(m) {
  const t = norm(m.concepto).trim(), quien = t.split(' · ').slice(0, 2).join(' · '), cat = norm(m.categoria).trim();
  if (!(+m.importe < 0)) return false;
  if (/^adelanto a la constructora/.test(t)) return /nominas? socios/.test(quien);
  return /^(resto |anticipo )?(de la )?(nominas?|paga extra)\b/.test(t) && /patrick|berna|socios/.test(quien) && !/leire|irpf|seguridad social|devolucion/.test(quien)
    && (!cat || (cat === 'personal' && /^nominas/.test(norm(m.subcategoria).trim())));
}
// La misma nómina, vista desde la caja personal
export const esNominaPersonal = e => e.v > 0 && e.c === 'Trabajo' && /nomina|paga extra/.test(norm(e.t + ' ' + e.s));

// De qué mes es una nómina («2027-01»), para sumarlas en una sola línea. Manda el mes que dice el concepto, sin paréntesis ni notas; si no lo dice,
// la que se paga desde el día 28 es la del mes siguiente (regla del 29/12/2026). La extraordinaria para el capital de la Constructora va aparte: «extra».
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function mesNomina(m) {
  const per = m.caja === 'personal'; if (per ? !esNominaPersonal({ v: +m.importe, c: m.categoria, t: m.concepto, s: m.subcategoria }) : !esNominaEmpresa(m)) return '';
  const t = norm(m.concepto).replace(/\([^)]*(\)|$)/g, ' ').split(' · ').slice(0, 2).join(' · '); if (/extraordinaria/.test(t)) return 'extra';
  const [a, me, d] = m.fecha.slice(0, 10).split('-').map(Number), x = new RegExp(`\\b(${MESES.join('|')})\\b(?: (?:de )?(20\\d\\d))?`).exec(t);
  const n = x ? (x[2] ? +x[2] * 12 : [a - 1, a, a + 1].map(y => y * 12).sort((p, q) => Math.abs(p + MESES.indexOf(x[1]) - a * 12 - me + 1) - Math.abs(q + MESES.indexOf(x[1]) - a * 12 - me + 1))[0]) + MESES.indexOf(x[1]) : a * 12 + me - 1 + (d >= 28 ? 1 : 0);
  return Math.floor(n / 12) + '-' + String(n % 12 + 1).padStart(2, '0');
}
// Título de la línea que suma varias nóminas del mismo mes
export function tituloNominas(mes, ms) {
  if (mes === 'extra') return 'Nómina extraordinaria · capital de la Constructora';
  const todas = r => ms.every(m => r.test(norm(m.concepto + ' ' + (m.caja === 'personal' ? m.subcategoria : '')))), extra = m => /paga extra/.test(norm(m.concepto).split(' · ')[0] + ' ' + norm(m.subcategoria));
  const f = MESES[+mes.slice(5) - 1] + ' ' + mes.slice(0, 4), solo = ms.every(extra);
  return (solo ? (todas(/^anticipo/) ? 'Anticipo paga extra ' : 'Paga extra ') : 'Nómina ') + f + (!solo && ms.some(extra) ? ' y paga extra' : '') + (todas(/50 ?% estudio/) ? ' · parte Estudio' : todas(/50 ?% constructora/) ? ' · parte Constructora' : '');
}

// est, con = respuesta de la caja de empresa { disponible, colchon, movimientos }; per = caja personal { hoy, fin, caja, colchon, ev }
// tope = último día con datos de la empresa, para las pruebas que mueven pagos: no debe cambiar al moverlos.
export function unir({ est, con, per, hoy, tope }) {
  const fin = per?.fin || '9999-12-31', cajas = [], movs = [];
  const abre = (id, etiqueta, nombre, saldo, colchon) => cajas.push({ id, etiqueta, nombre, saldo: +saldo || 0, colchon: +colchon || 0 });
  const nomEmp = []; let hasta = '';
  for (const [id, nombre, D] of [['estudio', 'Estudio', est], ['constructora', 'Constructora', con]]) {
    if (!D) continue; abre(id, 'Empresa', nombre, D.disponible, D.colchon);
    for (const m of D.movimientos || []) {
      const v = +m.importe; if (!FECHA.test(m.fecha || '') || !isFinite(v)) continue;
      if (id === 'estudio' && m.fecha > hasta) hasta = m.fecha;
      if (m.fecha > fin) continue;
      const x = { caja: id, d: m.fecha < hoy ? hoy : m.fecha, t: m.concepto || '', v, prev: m.estado === 'previsto', ref: m.ref || '', src: m };
      if (esNominaEmpresa(m)) { x.nomina = true; nomEmp.push(x); }
      movs.push(x);
    }
  }
  if (tope) hasta = tope;
  const nominas = [];
  if (per) {
    abre('personal', 'Personal', 'Personal', per.caja, per.colchon);
    const nomPer = [];
    for (const e of per.ev || []) { const x = { caja: 'personal', d: e.d < hoy ? hoy : e.d, t: e.t, v: +e.v, prev: !!e.p, src: e }; if (est && esNominaPersonal(e)) { x.nomina = true; nomPer.push(x); } else movs.push(x); }
    const total = (a, d) => cent(a.filter(x => x.d === d).reduce((s, x) => s + x.v, 0)), fechas = a => [...new Set(a.map(x => x.d))].sort();
    // La misma nómina con distinta fecha en cada caja (la empresa la ha movido y la personal aún no lo sabe): es una sola y manda la fecha de la empresa.
    const solas = fechas(nomPer).filter(d => !total(nomEmp, d)), unidas = new Map();
    // días entre las dos, con sus fechas de origen: lo vencido se enseña hoy, pero no por eso está más cerca
    const lejos = (d, p) => Math.max(...nomEmp.filter(x => x.d === d).flatMap(e => nomPer.filter(x => x.d === p).map(q => Math.abs(Date.parse(e.src.fecha) - Date.parse(q.src.d)) / 864e5)));
    for (const d of fechas(nomEmp).filter(d => !total(nomPer, d))) {
      const cerca = solas.filter(p => Math.abs(total(nomPer, p) + total(nomEmp, d)) < 1 && lejos(d, p) <= 14).sort((a, b) => lejos(d, a) - lejos(d, b))[0];
      if (cerca) { unidas.set(d, cerca); solas.splice(solas.indexOf(cerca), 1); }
    }
    // Nómina de hoy (o vencida) de la que la empresa ya ha pagado una parte: le queda menos por pagar que lo que espera Personal, que aún no ha apuntado esa parte o la tiene aparte.
    // Sigue siendo una sola nómina: entra en la fecha de la empresa y por lo que dice Personal (la parte pagada más la que falta).
    const aMedias = new Set();
    for (const d of fechas(nomEmp).filter(d => d <= hoy && !unidas.has(d) && total(nomPer, d) < -total(nomEmp, d))) {
      const e = -total(nomEmp, d), ya = total(nomPer, d), p = solas.filter(p => p !== d && ya + total(nomPer, p) > e - 1 && ya + total(nomPer, p) <= 2 * e && lejos(d, p) <= 14).sort((a, b) => lejos(d, a) - lejos(d, b))[0];
      if (p) { unidas.set(d, p); aMedias.add(d); solas.splice(solas.indexOf(p), 1); }
    }
    const quitadas = new Set(unidas.values());
    for (const d of [...new Set([...nomEmp, ...nomPer].map(x => x.d))].sort()) {
      if (quitadas.has(d)) continue;
      const E = nomEmp.filter(x => x.d === d), P = nomPer.filter(x => x.d === (unidas.get(d) || d) || (x.d === d && aMedias.has(d)));
      const emp = cent(-E.reduce((s, x) => s + x.v, 0)), pers = cent(P.reduce((s, x) => s + x.v, 0));
      // Hoy o antes: puede haber salido ya de una caja y no haberse apuntado aún en la otra; vale lo que dice cada una.
      // Más allá del último dato de la empresa no hay con qué comparar: vale la personal.
      const propia = aMedias.has(d) || (!unidas.has(d) && (d <= hoy || d > hasta));
      nominas.push({ d, emp, per: pers, dif: cent(pers - emp), ok: Math.abs(pers - emp) < 1, propia, lineas: E });
      if (propia) movs.push(...P.map(x => ({ ...x, d })));
      E.filter(x => !propia || x.src.movida).forEach(x => movs.push({ caja: 'personal', d, t: x.t, v: -x.v, prev: x.prev, nomina: true, src: { c: 'Trabajo', s: /paga extra/.test(norm(x.t)) ? 'Paga extra / bonus' : 'Nómina' } }));
    }
  }
  movs.sort((a, b) => a.d.localeCompare(b.d));
  // saldo al cierre de cada día, caja por caja
  const dias = [];
  for (const m of movs) { let g = dias[dias.length - 1]; if (!g || g.d !== m.d) dias.push(g = { d: m.d, movs: [], saldo: {} }); g.movs.push(m); }
  for (const c of cajas) {
    let s = c.saldo; c.min = { v: s, d: hoy }; c.neg = s < 0 ? [{ d: hoy, v: s }] : [];
    for (const g of dias) { s = cent(s + g.movs.reduce((a, m) => a + (m.caja === c.id ? m.v : 0), 0)); g.saldo[c.id] = s; if (s < c.min.v) c.min = { v: s, d: g.d }; if (s < 0) c.neg.push({ d: g.d, v: s }); }
    c.final = s;
  }
  return { hoy, fin, hasta, cajas, dias, nominas, negativo: cajas.some(c => c.neg.length), descuadre: nominas.filter(n => !n.ok && !(n.d > hasta)) };
}

/* ---------- remesas: los pagos de empresa salen el 14 y el 29 (28 en febrero si no hay 29), salvo lo domiciliado, impuestos y tarjeta ---------- */
const DOMICILIADO = /seguridad social|irpf|\biva\b|retenci|aplazamiento|renting|coche|combustible|software|plataformas|publicidad|comidas|amueblamiento|seguro|provision/;
const ultimo = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();
const dia29 = d => String(Math.min(29, ultimo(d))).padStart(2, '0');
export const esRemesa = d => d.slice(8) === '14' || d.slice(8) === dia29(d);
const masCorto = t => String(t).split(' · ').slice(0, 2).join(' · ');
// Regla de Patrick (29/12/2026): si no hay caja, el pago pasa a la remesa siguiente. Las nóminas no se retrasan nunca, ni los honorarios de Idoia, ni lo domiciliado,
// los impuestos o lo que se pasan las dos sociedades. Los ingresos no se tocan.
const FIJO = /nomina|paga extra|\bidoia\b|devolucion al estudio|adelanto a la constructora|capital|tarjeta/;
export const aplazable = m => +m.importe < 0 && !esNominaEmpresa(m) && norm(m.categoria).trim() !== 'personal' && !FIJO.test(norm(m.concepto)) && !DOMICILIADO.test(norm(m.concepto));
const siguienteRemesa = d => { for (let i = 1; i < 40; i++) { const x = new Date(Date.parse(d) + i * 864e5).toISOString().slice(0, 10); if (esRemesa(x)) return x; } };
// Qué pagos de empresa habría que pasar a la remesa siguiente para que ninguna de sus cajas baje de cero. Solo lo calcula: no cambia nada.
export function aplazar(datos) {
  const hasta = unir(datos).hasta, cambios = new Map(), copia = D => D && { ...D, movimientos: (D.movimientos || []).map(m => ({ ...m, _o: m })) };
  const d = { ...datos, est: copia(datos.est), con: copia(datos.con), tope: hasta }; let U = unir(d);
  for (let i = 0; i < 200; i++) {
    const c = U.cajas.find(c => c.id !== 'personal' && c.neg.length); if (!c) break;
    const { d: dia, v } = c.neg[0], a = siguienteRemesa(dia), D = c.id === 'estudio' ? d.est : d.con;
    // primero lo más cercano a ese día; de lo del mismo día, lo más pequeño que baste y, si nada basta, lo mayor
    const L = a <= hasta ? D.movimientos.filter(m => m.fecha <= dia && aplazable(m)) : []; if (!L.length) break;
    const f = L.reduce((x, m) => m.fecha > x ? m.fecha : x, ''), del = L.filter(m => m.fecha === f).sort((x, y) => y.importe - x.importe), m = del.find(m => m.importe <= v) || del[del.length - 1];
    const k = cambios.get(m._o) || { caja: c.id, ref: m.ref || '', t: masCorto(m.concepto), v: +m.importe, de: m.fecha }; k.a = a; cambios.set(m._o, k); m.fecha = a;
    U = unir(d);
  }
  return { cambios: [...cambios.values()], faltan: U.cajas.filter(c => c.id !== 'personal' && c.neg.length).map(c => ({ nombre: c.nombre, ...c.min })) };
}
// Fechas de remesa cercanas: la anterior (si no ha pasado) y la siguiente dentro del mismo mes
function cercanas(d, hoy) {
  const ym = d.slice(0, 7), prev = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 2, 1)).toISOString().slice(0, 7);
  const f = [prev + '-14', prev + '-' + dia29(prev + '-01'), ym + '-14', ym + '-' + dia29(d)];
  return [f.filter(x => x < d && x >= hoy).pop(), f.find(x => x > d)].filter(Boolean);
}
// Pagos fuera de remesa y si se podrían pasar a una sin que ninguna caja baje de cero. No cambia nada: solo prueba. Más allá del último día con datos no se puede saber.
export function revisarRemesas(datos, U) {
  const fuera = new Map();
  for (const g of U.dias) for (const m of g.movs) {
    if (m.caja === 'personal' || m.v >= 0 || esRemesa(m.d) || (!m.nomina && DOMICILIADO.test(norm(m.t))) || /devolucion al estudio/.test(norm(m.t))) continue;
    const k = m.caja + '|' + m.d + '|' + (m.nomina ? 'nomina' : m.ref + m.t); // las nóminas del mismo día se mueven juntas
    if (!fuera.has(k)) fuera.set(k, { caja: m.caja, d: m.d, nomina: !!m.nomina, t: m.nomina ? 'Nóminas de Patrick y Berna' : masCorto(m.t), v: 0, src: [] });
    const x = fuera.get(k); x.v = cent(x.v + m.v); x.src.push(m.src);
  }
  const negs = u => Object.fromEntries(u.cajas.map(c => [c.id, c.min]));
  return [...fuera.values()].map(({ src, ...x }) => {
    const pruebas = cercanas(x.d, U.hoy).filter(a => a <= U.fin && !(x.nomina && a > x.d)).map(a => {
      const mueve = D => D && { ...D, movimientos: (D.movimientos || []).map(m => src.includes(m) ? { ...m, fecha: a, movida: true } : m) };
      // si la nómina de ese día se tomaba de la caja personal, se quita de ahí: solo puede contarse una vez, en su fecha nueva
      const propia = x.nomina && U.nominas.find(n => n.d === x.d)?.propia;
      const per = propia ? { ...datos.per, ev: datos.per.ev.filter(e => !(esNominaPersonal(e) && (e.d < U.hoy ? U.hoy : e.d) === x.d)) } : datos.per;
      const V = unir({ ...datos, est: mueve(datos.est), con: mueve(datos.con), per, tope: U.hasta }), malas = V.cajas.filter(c => c.neg.length);
      return { a, cabe: !malas.length, malas: malas.map(c => ({ nombre: c.nombre, ...c.min })), min: negs(V) };
    });
    return { ...x, pruebas };
  });
}
