/* Viajes · mapa del viaje (Leaflet + teselas CARTO Voyager sobre OpenStreetMap)
   - Cada cosa del plan con «lugar» sale en el mapa. Las coordenadas se guardan en el propio elemento (r.geo)
     para no volver a buscarlas: r.geo = { q: lugar buscado, a: [lat, lng], b: [lat, lng] | null (destino de un trayecto) }.
   - Vuelos: códigos de aeropuerto entre paréntesis «Madrid (MAD) → Miami (MIA)» → arco entre los dos aeropuertos.
   - Trayectos con «→» en el lugar (bus, coche, tren): línea del origen al destino.
   - Lo demás se busca en Nominatim (OpenStreetMap) desde el propio aparato, de uno en uno (1 por segundo). */
let LP = null;
export function leaflet() {
  if (LP) return LP;
  if (!document.querySelector('link[data-leaflet]')) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.leaflet = '1';
    l.href = new URL('../vendor/leaflet/leaflet.css', import.meta.url).href; document.head.appendChild(l);
  }
  return (LP = import('../vendor/leaflet/leaflet-src.esm.js'));
}

// aeropuertos frecuentes (IATA → [lat, lng])
const AIR = {
  MAD: [40.4936, -3.5668], BCN: [41.2974, 2.0833], BIO: [43.3011, -2.9106], EAS: [43.3565, -1.7906], VLC: [39.4893, -0.4816], AGP: [36.6749, -4.4991],
  SVQ: [37.418, -5.8931], PMI: [39.5517, 2.7388], LPA: [27.9319, -15.3866], TFN: [28.4827, -16.3415], TFS: [28.0445, -16.5725], OVD: [43.5636, -6.0346],
  SCQ: [42.8963, -8.4151], VGO: [42.2318, -8.6268], SDR: [43.4271, -3.82], PNA: [42.7700, -1.6463], LIS: [38.7742, -9.1342], OPO: [41.2481, -8.6814],
  BOD: [44.8283, -0.7156], BIQ: [43.4684, -1.5231], PUF: [43.38, -0.4186], LDE: [43.1787, -0.0064], TLS: [43.6291, 1.3638], CDG: [49.0097, 2.5479],
  ORY: [48.7262, 2.3652], LHR: [51.47, -0.4543], LGW: [51.1537, -0.1821], AMS: [52.3105, 4.7683], FRA: [50.0379, 8.5622], MUC: [48.3538, 11.7861],
  FCO: [41.8003, 12.2389], ZRH: [47.4582, 8.5555], GVA: [46.2381, 6.109], BRU: [50.901, 4.4844], DUB: [53.4264, -6.2499],
  MIA: [25.7959, -80.287], FLL: [26.0742, -80.1506], RSW: [26.5362, -81.7552], MCO: [28.4312, -81.3081], TPA: [27.9755, -82.5332], JFK: [40.6413, -73.7781],
  EWR: [40.6895, -74.1745], LAX: [33.9416, -118.4085], ATL: [33.6407, -84.4277], ORD: [41.9742, -87.9073], DFW: [32.8998, -97.0403], IAH: [29.9902, -95.3368],
  BOS: [42.3656, -71.0096], SFO: [37.6213, -122.379], CUN: [21.0365, -86.8771], MEX: [19.4361, -99.0719], PUJ: [18.5674, -68.3634], SCL: [-33.393, -70.7858],
  EZE: [-34.8222, -58.5358], LIM: [-12.0219, -77.1143], BOG: [4.7016, -74.1469], GRU: [-23.4356, -46.4731], PMC: [-41.4389, -73.094], PUQ: [-53.0026, -70.8546],
  CCP: [-36.7727, -73.0631], LSC: [-29.9162, -71.1995], CJC: [-22.4982, -68.9036], IPC: [-27.1648, -109.4219],
};
const iata = s => (String(s || '').match(/\(([A-Z]{3})\)/g) || []).map(x => x.slice(1, 4)).filter(c => AIR[c]);

/* ---------- búsqueda de coordenadas ---------- */
const CK = 'via-geo:';
const cache = q => { try { const v = localStorage.getItem(CK + q); return v ? JSON.parse(v) : undefined; } catch { return undefined; } };
const guarda = (q, v) => { try { localStorage.setItem(CK + q, JSON.stringify(v)); } catch {} };
let cola = Promise.resolve();
const espera = ms => new Promise(r => setTimeout(r, ms));
// variantes cada vez más cortas: sin paréntesis, partes separadas por comas…
function variantes(q) {
  const s = q.replace(/\(.*?\)/g, ' ').replace(/,?\s*(suite|ste\.?|apt\.?|piso|planta|local)\s*[\w-]+/gi, '').replace(/\s+/g, ' ').trim(), out = [q, s];
  const p = s.split(',').map(x => x.trim()).filter(Boolean);
  for (let k = 1; k < p.length - 1; k++) out.push(p.slice(k).join(', ')); // quitando primero el nombre del sitio, luego la calle…
  out.push(s.replace(/^(cerca del?|junto al?|zona( de)?)\s+/i, ''));
  return [...new Set(out.filter(x => x && x.length > 2))];
}
async function nominatim(q) {
  const c = cache(q); if (c !== undefined) return c;
  const r = await (cola = cola.then(async () => {
    for (const v of variantes(q)) {
      const c2 = cache(v); if (c2) return c2;
      try {
        const res = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=es&q=' + encodeURIComponent(v));
        await espera(1100);
        const j = res.ok ? await res.json() : [];
        if (j[0]) { const ll = [+(+j[0].lat).toFixed(5), +(+j[0].lon).toFixed(5)]; guarda(v, ll); return ll; }
      } catch { await espera(1100); return undefined; } // sin conexión: se intenta otra vez más tarde
    }
    return null;
  }));
  if (r !== undefined) guarda(q, r);
  return r;
}
// coordenadas de un elemento (las guarda en r.geo con save si son nuevas)
export async function geo(r, save) {
  const q = String(r.lugar || '').trim();
  if (!q) return null;
  if (r.geo && r.geo.q === q) return r.geo;
  let a = null, b = null;
  const codes = iata(q + ' ' + (r.nombre || ''));
  if (codes.length) { a = AIR[codes[0]]; b = codes[1] ? AIR[codes[1]] : null; }
  else if (/→|->/.test(q)) { const [x, y] = q.split(/→|->/).map(s => s.trim()); a = await nominatim(x); b = y ? await nominatim(y) : null; if (a === undefined || b === undefined) return null; }
  else { a = await nominatim(q); if (a === undefined) return null; }
  r.geo = { q, a: a || null, b: b || null };
  save?.(r);
  return r.geo;
}

/* ---------- dibujo ---------- */
// arco suave entre dos puntos (para los vuelos)
export function arco(a, b, n = 48) {
  const [x1, y1] = [a[1], a[0]], [x2, y2] = [b[1], b[0]];
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, k = .22;
  const cx = mx - dy * k, cy = my + dx * k;
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u * u * y1 + 2 * u * t * cy + t * t * y2, u * u * x1 + 2 * u * t * cx + t * t * x2]); }
  return pts;
}
export const TILE = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
export const ATTR = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · © <a href="https://carto.com/attributions">CARTO</a>';
