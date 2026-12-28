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
