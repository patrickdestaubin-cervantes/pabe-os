// PABE OS — plantilla de la gráfica sintotérmica (módulo «Método Natural»).
// Es el fondo de la hoja (lienzo de Notas) y también la «gráfica a limpio» del módulo: con los datos de la gráfica
// pinta, ya ordenado, las fechas, los días de la semana, las horas, las temperaturas (puntos unidos por una línea),
// los días remarcados, la franja de regla / días secos, el moco y las anotaciones.
// plantillaMN(titulo, g, { hoy, len }) → { svg, w, h }   ·   MN: medidas (para leer lo escrito a mano en cada casilla)

export const MN = {
  W: 1700, X0: 270, CW: 34, NC: 40,
  fecha: [112, 142], dsem: [142, 166], ciclo: [166, 192], hora: [192, 270], tval: [270, 296],
  grid: [304, 772], G0: 304, RH: 26, TMAX: 37.2, TMIN: 35.5,
  rel: [780, 806], banda: [806, 844], moco: [844, 994], cerv: [994, 1024], otros: [1024, 1054], notas: [1068, 1170], H: 1192,
};
MN.X1 = MN.X0 + MN.CW * MN.NC;
export const colX = c => MN.X0 + (c - .5) * MN.CW;                 // centro de la columna c (1…40)
export const colOf = x => Math.floor((x - MN.X0) / MN.CW) + 1;       // columna de una x
export const tempY = v => MN.G0 + (MN.TMAX - v) * 10 * MN.RH + MN.RH / 2;
export const yTemp = y => Math.round((MN.TMAX - (y - MN.G0 - MN.RH / 2) / (10 * MN.RH)) * 20) / 20;
// 36.5 → «36,5» · 36.45 → «36,45»
export const fmtT = v => v == null || v === '' || isNaN(+v) ? '' : (Math.round(+v * 100) % 10 ? (+v).toFixed(2) : (+v).toFixed(1)).replace('.', ',');
export const BANDAS = {
  R: { n: 'Regla', c: '#E5484D' }, r: { n: 'Manchado', c: '#F76B15' }, S: { n: 'Seco', c: '#2B9A66' },
  g: { n: 'Sin clasificar', c: '#8B8D98' }, f: { n: 'Moco infértil', c: '#E2A400' }, F: { n: 'Moco fértil', c: '#0090FF' }, a: { n: 'Marcado en azul', c: '#3E63DD' },
};
const DOW = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PER = '#2453c6', NEG = '#d23a3a';
const dOf = k => { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d); };

export function plantillaMN(titulo = '', g = {}, opts = {}) {
  const { W, X0, X1, CW, NC, G0, RH } = MN, o = [], dias = g.dias || {}, len = opts.len || 0;
  const text = (x, y, s, { size = 13, weight = 500, color = 'currentColor', op = .6, anchor = 'start', ls = 0, rot = 0, fam = '' } = {}) =>
    o.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" fill-opacity="${op}" text-anchor="${anchor}"${ls ? ` letter-spacing="${ls}"` : ''}${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}${fam ? ` font-family="${fam}"` : ''}>${esc(s)}</text>`);
  const hl = (x1, x2, y, op = .25, w = 1, dash = '') => o.push(`<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="currentColor" stroke-opacity="${op}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
  const vl = (x, y1, y2, op = .14, w = 1, dash = '') => o.push(`<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="currentColor" stroke-opacity="${op}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
  const label = (rg, s, sub = '') => { text(X0 - 14, (rg[0] + rg[1]) / 2 + (sub ? -1 : 5), s, { size: 13, weight: 600, op: .62, anchor: 'end' }); if (sub) text(X0 - 14, (rg[0] + rg[1]) / 2 + 14, sub, { size: 10.5, op: .45, anchor: 'end' }); };
  const ini = g.inicio ? dOf(g.inicio) : null, dateOf = c => ini ? new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + c - 1) : null;

  // ---- cabecera
  text(24, 40, 'MÉTODO NATURAL · GRÁFICA SINTOTÉRMICA', { size: 12, weight: 600, color: NEG, op: .85, ls: 1.4 });
  text(24, 80, titulo || 'Gráfica', { size: 30, weight: 700, op: .82 });
  const meta = [g.inicio && ini ? 'Inicio: ' + ini.getDate() + ' ' + MES[ini.getMonth()] + ' ' + ini.getFullYear() : '', len ? 'Ciclo de ' + len + ' días' : '', g.num ? 'Nº ' + g.num : ''].filter(Boolean).join('   ·   ');
  if (meta) text(X1, 80, meta, { size: 14, op: .55, anchor: 'end' });

  // ---- fondo: hoy y días fuera del ciclo
  const top = MN.fecha[0], bot = MN.otros[1];
  if (len && len < NC) o.push(`<rect x="${X0 + len * CW}" y="${top}" width="${(NC - len) * CW}" height="${bot - top}" fill="currentColor" fill-opacity=".045"/>`);
  if (opts.hoy && ini) { const c = Math.round((dOf(opts.hoy) - ini) / 864e5) + 1; if (c >= 1 && c <= NC) o.push(`<rect x="${X0 + (c - 1) * CW}" y="${top}" width="${CW}" height="${bot - top}" fill="#FFC53D" fill-opacity=".16"/>`); }
  // franjas de las zonas
  for (const rg of [MN.ciclo, MN.tval, MN.rel]) o.push(`<rect x="${X0}" y="${rg[0]}" width="${CW * NC}" height="${rg[1] - rg[0]}" fill="currentColor" fill-opacity=".035"/>`);

  // ---- rótulos
  label(MN.fecha, 'Fecha'); label(MN.dsem, 'Día'); label(MN.ciclo, 'Día del ciclo'); label(MN.hora, 'Hora de toma', 'de la temperatura'); label(MN.tval, 'Temperatura');
  label(MN.rel, 'Relaciones', '(remarcar el día)'); label(MN.banda, 'Regla · Secos', 'rojo · verde'); label(MN.moco, 'Moco', 'sensación · apariencia'); label(MN.cerv, 'Cérvix'); label(MN.otros, 'Otros');

  // ---- cuadrícula de columnas (más marcada tras los días 7, 14, 21 y 35, como en la hoja de papel)
  const zones = [MN.fecha, MN.dsem, MN.ciclo, MN.hora, MN.tval, MN.grid, MN.rel, MN.banda, MN.moco, MN.cerv, MN.otros];
  for (const z of zones) { hl(X0, X1, z[0], .3); }
  hl(X0, X1, MN.otros[1], .45, 1.4); hl(X0, X1, MN.grid[1], .45, 1.4); hl(X0, X1, MN.grid[0], .45, 1.4);
  for (let c = 0; c <= NC; c++) {
    const x = X0 + c * CW, strong = c === 0 || c === NC, sep = [7, 14, 21, 35].includes(c);
    vl(x, MN.fecha[0], MN.otros[1], strong ? .45 : sep ? .32 : .13, strong ? 1.4 : 1, sep ? '4 3' : '');
  }
  // filas de temperatura
  for (let i = 0; i <= 17; i++) {
    const v = Math.round((MN.TMAX - i / 10) * 10) / 10, y = G0 + i * RH, bold = v === 37 || v === 36;
    if (i) hl(X0, X1, y, bold ? .38 : .16, bold ? 1.2 : 1, bold || v === 36.5 ? '5 3' : '');
    if (v === 37 || v === 36) hl(X0, X1, y + RH, .38, 1.2, '5 3');
    const ty = y + RH / 2 + 4.5, s = v.toFixed(1).replace('.', ',');
    text(X0 - 12, ty, s, { size: 12.5, weight: bold ? 700 : 500, op: bold ? .75 : .5, anchor: 'end' });
    text(X1 + 10, ty, s, { size: 12.5, weight: bold ? 700 : 500, op: bold ? .75 : .5 });
  }
  // números del ciclo (dos filas, como en el papel)
  for (let c = 1; c <= NC; c++) {
    text(colX(c), MN.ciclo[1] - 8, c, { size: 13, weight: 700, op: .72, anchor: 'middle' });
    text(colX(c), MN.rel[1] - 8, c, { size: 12, weight: 600, op: .55, anchor: 'middle' });
  }
  // anotaciones
  o.push(`<rect x="${X0}" y="${MN.notas[0]}" width="${CW * NC}" height="${MN.notas[1] - MN.notas[0]}" rx="10" fill="none" stroke="currentColor" stroke-opacity=".3"/>`);
  text(X0 - 14, MN.notas[0] + 22, 'Anotaciones', { size: 13, weight: 600, op: .62, anchor: 'end' }); text(X0 - 14, MN.notas[0] + 38, 'trastornos', { size: 10.5, op: .45, anchor: 'end' });

  // ---- datos (lo leído o escrito, ya ordenado)
  if (ini) for (let c = 1; c <= NC; c++) {
    const d = dateOf(c), first = c === 1 || d.getDate() === 1, sun = d.getDay() === 0;
    if (first) text(X0 + (c - 1) * CW + 3, MN.fecha[0] + 11, MES[d.getMonth()].toUpperCase(), { size: 9, weight: 700, color: NEG, op: .8, ls: .5 });
    text(colX(c), MN.fecha[1] - 7, d.getDate(), { size: 14, weight: 600, op: .78, anchor: 'middle' });
    text(colX(c), MN.dsem[1] - 7, DOW[d.getDay()], { size: 12, weight: 600, color: sun ? NEG : 'currentColor', op: sun ? .8 : .55, anchor: 'middle' });
  }
  const pts = [];
  for (let c = 1; c <= NC; c++) {
    const d = dias[c] || dias[String(c)]; if (!d) continue; const x = colX(c);
    if (d.h) { const s = String(d.h); text(x, (MN.hora[0] + MN.hora[1]) / 2 + 5, s, { size: s.length > 5 ? 12 : s.length > 4 ? 12.5 : 14, weight: 600, color: PER, op: .9, anchor: 'middle', rot: s.length > 5 ? -90 : 0 }); }
    if (d.t != null && d.t !== '' && !isNaN(+d.t)) { { const tv = fmtT(d.t); text(x, MN.tval[1] - 8, tv, { size: tv.length > 4 ? 10 : 11.5, weight: 700, color: PER, op: .9, anchor: 'middle', ls: tv.length > 4 ? -.4 : 0 }); } pts.push([c, +d.t, !!d.dis]); }
    for (const v of d.ot || []) if (!isNaN(+v)) o.push(`<circle cx="${x}" cy="${tempY(+v)}" r="3.4" fill="none" stroke="currentColor" stroke-opacity=".4" stroke-width="1.4"/>`);
    if (d.r) o.push(`<rect x="${x - CW / 2 + 3}" y="${MN.rel[0] + 3}" width="${CW - 6}" height="${MN.rel[1] - MN.rel[0] - 6}" rx="5" fill="none" stroke="#0090FF" stroke-width="2.4"/>`);
    const b = BANDAS[d.b];
    if (b) {
      const bx = x - CW / 2 + 3, by = MN.banda[0] + 4, bw = CW - 6, bh = MN.banda[1] - MN.banda[0] - 8;
      if (d.b === 'r') o.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="4" fill="${b.c}" fill-opacity=".22" stroke="${b.c}" stroke-width="1.6"/><path d="M${bx + 3} ${by + bh - 3}L${bx + bw - 3} ${by + 3}M${bx + 3} ${by + bh / 2}L${bx + bw / 2} ${by + 3}M${bx + bw / 2} ${by + bh - 3}L${bx + bw - 3} ${by + bh / 2}" stroke="${b.c}" stroke-width="1.6"/>`);
      else if (d.b === 'g') o.push(`<path d="M${bx + 5} ${by + 4}L${bx + bw - 5} ${by + bh - 4}M${bx + bw - 5} ${by + 4}L${bx + 5} ${by + bh - 4}" stroke="${b.c}" stroke-width="2.6" stroke-linecap="round"/>`);
      else o.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="4" fill="${b.c}" fill-opacity="${d.b === 'R' ? .85 : .7}"/>`);
    }
    if (d.e) text(x, MN.banda[1] - 12, d.e, { size: 15, weight: 800, color: b ? '#fff' : PER, op: 1, anchor: 'middle' });
    if (d.m) { const s = String(d.m).slice(0, 22); text(x + 4.5, MN.moco[1] - 8, s, { size: 12.5, weight: 600, color: /seco/i.test(s) ? '#2B9A66' : /menstr/i.test(s) ? NEG : PER, op: .9, rot: -90 }); }
    if (d.c) text(x, MN.cerv[1] - 10, String(d.c).slice(0, 4), { size: 11, weight: 600, op: .75, anchor: 'middle' });
    if (d.o) text(x, MN.otros[1] - 10, String(d.o).slice(0, 4), { size: 11, weight: 600, op: .75, anchor: 'middle' });
  }
  // línea básica
  if (g.basal != null && g.basal !== '' && !isNaN(+g.basal)) {
    const y = tempY(+g.basal); // pasa por el centro de la casilla de esa temperatura (por los puntos de ese valor)
    o.push(`<line x1="${X0}" y1="${y}" x2="${X0 + CW * Math.min(NC, len || NC)}" y2="${y}" stroke="${NEG}" stroke-width="2.2" stroke-opacity=".8"/>`);
    text(X0 + 6, y - 5, 'Línea básica ' + fmtT(g.basal), { size: 11, weight: 700, color: NEG, op: .85 });
  }
  // la curva: puntos unidos (a trazos si faltan días entre medias)
  pts.sort((a, b) => a[0] - b[0]);
  const ok = pts.filter(p => !p[2]);
  for (let i = 1; i < ok.length; i++) {
    const [c1, v1] = ok[i - 1], [c2, v2] = ok[i];
    o.push(`<line x1="${colX(c1)}" y1="${tempY(v1)}" x2="${colX(c2)}" y2="${tempY(v2)}" stroke="${PER}" stroke-width="2.2" stroke-opacity=".75"${c2 - c1 > 1 ? ' stroke-dasharray="5 4"' : ''}/>`);
  }
  for (const [c, v, dis] of pts) o.push(dis ? `<circle cx="${colX(c)}" cy="${tempY(v)}" r="5" fill="none" stroke="${PER}" stroke-width="1.6" stroke-dasharray="2 2"/>` : `<circle cx="${colX(c)}" cy="${tempY(v)}" r="5.2" fill="${PER}"/>`);
  if (g.notas) { const ls = String(g.notas).split('\n').slice(0, 4); ls.forEach((l, i) => text(X0 + 14, MN.notas[0] + 28 + i * 20, l.slice(0, 190), { size: 14, op: .75 })); }

  const h = MN.H;
  return { w: W, h, campos: {}, svg: `<svg class="nt-tpl-svg mn-svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" font-family="Inter,system-ui,sans-serif">${o.join('')}</svg>` };
}
