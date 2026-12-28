// Empresa · formato de importes y fechas, el mismo que en la web de la caja de empresa.
export function euros(n, dec = 2) {
  const fijo = Math.abs(n).toFixed(dec), [ent, d] = fijo.split('.');
  return (n < 0 && +fijo !== 0 ? '−' : '') + ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? ',' + d : '') + ' €';
}
const EUR = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });
export const euros2 = n => (n < 0 ? '−' : '') + EUR.format(Math.abs(n)) + ' €';
export const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const fechaLarga = f => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : f || ''; };
export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

// Nunca se guarda un IBAN escrito en un texto (cualquier país; se comprueba el dígito de control)
const control = x => { let r = 0; for (const c of x.slice(4) + x.slice(0, 4)) { const v = parseInt(c, 36); r = (r * (v > 9 ? 100 : 10) + v) % 97; } return r === 1; };
export function tieneIban(t) {
  for (const m of t.toUpperCase().matchAll(/(?=([A-Z]{2}\d{2}(?:[\s.-]{0,2}[A-Z0-9]){11,30}))/g)) {
    const s = m[1].replace(/[\s.-]/g, ''); if (/^ES\d{22}/.test(s)) return true;
    for (let n = 15; n <= Math.min(34, s.length); n++) if (control(s.slice(0, n)) && !s.startsWith('ES')) return true;
  }
  return false;
}
export const SIN_IBAN = 'Quita el IBAN del comentario: no se guarda aquí.';
