// Empresa · Reembolsos: gastos personales que salieron de la cuenta de la empresa y hay que devolverle. Solo cálculo y dibujo.
// Se marcan en Facturas con «Es gasto personal», que es un comentario más de la factura: vale también si se escribe a mano («Es gasto personal», «Personal, reembolsar»).
// Los ya anotados en el banco están en el proyecto «Anticipo a socio (a devolver)»; lo devuelto entra en ese mismo proyecto y baja el total.
import { esc } from './cajaweb.js';
import { euros2 as euros, fechaLarga, FECHA } from './emp-formato.js';

export const SI = 'Es un gasto personal: lo reembolso a la empresa. No hace falta la factura.';
export const NO = 'No es un gasto personal: sí hace falta la factura.';
const dice = t => { const s = String(t || '').trim(); return /^no\s+es\s+(un\s+)?(gasto\s+)?personal\b/i.test(s) ? false : /^((este|esto|eso)\s+)?(es\s+)?(un\s+)?(gasto\s+)?personal\b/i.test(s) ? true : null; };
// manda lo último que se dijo de esa factura; null = no se ha dicho nada
const ultima = (marcas, n) => {
  let r = null, f = '';
  for (const m of marcas || []) if (m.n === n && m.accion === 'comentario' && String(m.created_at) >= f) { const d = dice(m.texto); if (d != null) { r = { si: d, texto: String(m.texto) }; f = String(m.created_at); } }
  return r;
};
export const marcada = (marcas, n) => ultima(marcas, n)?.si ?? null;
// de quién es: de Patrick, salvo que lo marcado diga «personal de Berna»
export const deQuien = (marcas, n) => /personal\s+de\s+Berna\b/i.test(ultima(marcas, n)?.texto || '') ? 'Berna' : 'Patrick';
const deLaEmpresa = f => /^reembolsa/i.test(f.accion || '');
export const esPersonal = (f, marcas) => marcada(marcas, f.n) ?? deLaEmpresa(f);
// todas van en «Reembolsa Patrick», también las de Berna: es donde Patrick las busca
// una factura personal no se descarga, no va a Luis y no ahorra impuestos
export const comoPersonal = (f, quien = 'Patrick') => ({ ...f, personal: true, accion: 'Reembolsa Patrick', estado: quien === 'Berna' ? 'Personal de Berna · por reembolsar' : 'Personal · por reembolsar', quien, instruccion: '', que: '', enlace: '', orden: null, iva_pct: null, ahorro_iva: null, ahorro_is: null, ahorro_total: null, para_luis: 'No va a Luis', para_luis_motivo: 'Gasto personal: se reembolsa a la empresa.' });

const anticipo = m => /^anticipo a socio/i.test(m.proyecto || '') || /^anticipo a socio/i.test(m.subcategoria || '');
const cent = v => Math.round(v * 100);
export function pendientes(C) {
  const ms = (C.mov?.movimientos || []).filter(m => m.estado !== 'previsto' && FECHA.test(m.fecha) && Number.isFinite(+m.importe)), fs = C.fac?.facturas || [], marcas = C.facM || [];
  const banco = f => { const id = /Bancos fila (\d+)/.exec(f.nota || '')?.[1]; return (id && ms.find(m => m.id === 'B' + id)) || ms.find(m => m.fecha === f.fecha && cent(+m.importe) === -cent(f.importe) && String(m.concepto).slice(0, 25) === String(f.concepto).slice(0, 25)); };
  const L = new Map(), linea = (k, m) => L.set(k, { fecha: m.fecha, t: String(m.concepto || '').replace(/\s*,?\s*Tarjeta \d+.*$/i, ''), v: -cent(+m.importe) });
  ms.filter(anticipo).forEach(m => linea(m.id, m));
  for (const f of fs) {
    const p = marcada(marcas, f.n); if (p == null || !Number.isFinite(f.importe)) continue;
    const m = banco(f), k = m ? m.id : 'f' + f.n;
    if (!p) { L.delete(k); continue; }
    if (!L.has(k)) linea(k, { fecha: f.fecha, concepto: f.concepto || f.proveedor, importe: -f.importe });
    L.get(k).berna = deQuien(marcas, f.n) === 'Berna';
  }
  // desde la última vez que quedó todo devuelto
  let s = 0, desde = 0; const l = [...L.values()].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || b.v - a.v);
  l.forEach((x, i) => { s += x.v; if (s <= 0) desde = i + 1; });
  return { total: s / 100, lista: l.slice(desde).reverse().map(x => ({ ...x, v: x.v / 100 })) };
}
export function panel(C) {
  const { total, lista } = pendientes(C); if (total <= 0) return '';
  return `<details class="freem" data-d="reembolsos"><summary><span>Por reembolsar a la empresa</span><b>${euros(total)}</b></summary><ul>${lista.map(x => `<li><span>${esc(fechaLarga(x.fecha))}</span><span>${esc(x.t)}${x.v < 0 ? '<small>Devuelto</small>' : x.berna ? '<small>De Berna</small>' : ''}</span><b>${euros(x.v)}</b></li>`).join('')}</ul><p>Gastos personales pagados con la cuenta de la empresa. Al devolverlos, el total baja cuando el ingreso aparece en el banco.</p></details>`;
}
