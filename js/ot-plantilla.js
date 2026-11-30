// PABE OS — plantillas del One Thing (4-1-1, GPS y Someday Letter) como fondo de una nota.
// La hoja se escribe en el lienzo de Notas (lápiz, goma, lazo, zoom, teclado…) y debajo se ve la plantilla:
// títulos, columnas y renglones. plantilla(tipo, titulo) → { svg, w, h, campos: { ruta: { x, y, w } } }
// «campos» dice dónde va cada dato del formulario antiguo (para pasar lo ya escrito a la hoja nueva).

const W = 1100, M = 40, LINE = 58;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PER = '#2453c6', NEG = '#d23a3a';

export function plantilla(tipo, titulo = '') {
  const g = [], campos = {};
  const text = (x, y, s, { size = 15, weight = 600, color = 'currentColor', op = .55, anchor = 'start', ls = 0 } = {}) =>
    g.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" fill-opacity="${op}" text-anchor="${anchor}"${ls ? ` letter-spacing="${ls}"` : ''}>${esc(s)}</text>`);
  const line = (x1, y, x2, op = .22) => g.push(`<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="currentColor" stroke-opacity="${op}" stroke-width="1.2"/>`);
  const bar = (y, s) => { g.push(`<rect x="${M}" y="${y}" width="${W - 2 * M}" height="34" rx="8" fill="currentColor" fill-opacity=".06"/>`); text(M + 14, y + 23, s.toUpperCase(), { size: 14, op: .6, ls: 1.2 }); };
  const head = (kick, h) => { text(M, 52, kick.toUpperCase(), { size: 13, color: NEG, op: .85, ls: 1.4 }); text(M, 96, h, { size: 34, weight: 700, op: .8 }); };
  // renglones numerados de una columna; devuelve la y siguiente
  const lines = (x1, x2, y, n, base, color, num = true) => {
    for (let i = 0; i < n; i++) {
      const by = y + (i + 1) * LINE;
      if (num) text(x1, by - 8, (i + 1) + '.', { size: 15, color, op: .6 });
      line(x1 + (num ? 26 : 0), by, x2);
      campos[`${base}.${i}`] = { x: x1 + (num ? 32 : 4), y: by - 40, w: x2 - x1 - (num ? 36 : 8) };
    }
    return y + n * LINE;
  };
  const cols = (y, base, n) => {
    const mid = W / 2;
    text(M, y + 22, 'PERSONAL', { size: 13, color: PER, op: .8, ls: 1.2 }); text(mid + 20, y + 22, 'NEGOCIO', { size: 13, color: NEG, op: .8, ls: 1.2 });
    const a = lines(M, mid - 20, y + 26, n, base + '.per', PER), b = lines(mid + 20, W - M, y + 26, n, base + '.neg', NEG);
    return Math.max(a, b) + 24;
  };
  let y;
  if (tipo === '411') {
    head('The ONE Thing · 4-1-1', titulo || '4-1-1');
    text(M, 160, 'Valores:', { size: 16, op: .6 }); line(M + 80, 168, W - M); campos.core = { x: M + 88, y: 128, w: W - 2 * M - 96 };
    y = 200; bar(y, 'Objetivos anuales'); y = cols(y + 46, 'anual', 3);
    bar(y, 'Objetivos del mes'); y = cols(y + 46, 'mes', 3);
    bar(y, 'Objetivos semanales'); y += 46;
    for (let s = 0; s < 4; s++) { text(M, y + 24, 'Semana ' + (s + 1), { size: 16, op: .7 }); y = cols(y + 30, `sem.${s}`, 3); }
  } else if (tipo === 'gps') {
    head('The ONE Thing · GPS', titulo || 'GPS');
    y = 130; g.push(`<rect x="${M}" y="${y}" width="${W - 2 * M}" height="150" rx="12" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="2"/>`);
    text(M + 18, y + 32, 'GOAL · EL ONE THING DEL AÑO', { size: 13, op: .7, ls: 1.2 });
    line(M + 18, y + 90, W - M - 18); line(M + 18, y + 136, W - M - 18); campos.goal = { x: M + 22, y: y + 50, w: W - 2 * M - 44 };
    y += 180; const cw = (W - 2 * M - 40) / 3;
    for (let p = 0; p < 3; p++) {
      const x1 = M + p * (cw + 20), x2 = x1 + cw;
      g.push(`<rect x="${x1}" y="${y}" width="${cw}" height="560" rx="12" fill="none" stroke="currentColor" stroke-opacity=".18" stroke-width="1.2"/>`);
      text(x1 + 16, y + 30, 'PRIORIDAD ' + (p + 1), { size: 13, color: NEG, op: .85, ls: 1.2 });
      line(x1 + 16, y + 90, x2 - 16); line(x1 + 16, y + 140, x2 - 16); campos[`p.${p}.t`] = { x: x1 + 20, y: y + 50, w: cw - 40 };
      text(x1 + 16, y + 180, 'ESTRATEGIAS', { size: 12, op: .6, ls: 1.2 });
      lines(x1 + 16, x2 - 16, y + 184, 6, `p.${p}.s`, PER);
    }
    y += 580;
  } else {
    head('The ONE Thing · Someday Letter', titulo || '¿Dónde estarás algún día?');
    y = 120; for (let i = 0; i < 26; i++) { y += LINE; line(M, y, W - M, .18); }
    campos.texto = { x: M + 4, y: 140, w: W - 2 * M - 8 };
    y += 30;
  }
  const h = y + 20;
  return { w: W, h, campos, svg: `<svg class="nt-tpl-svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" font-family="Inter,system-ui,sans-serif">${g.join('')}</svg>` };
}
