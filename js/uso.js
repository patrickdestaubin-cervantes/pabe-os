// Uso y gasto de las APIs de pago de PABE (Claude y Whisper), medido en cada llamada desde este dispositivo.
// Se guarda en la colección «ajustes» (sincronizada): un registro por mes y dispositivo, así nunca chocan dos dispositivos.
// Límites, precios, saldos y presupuesto viven en los ajustes de esa colección (col.cfg), iguales en todos los dispositivos.
import { collection } from './store.js';
import { DEVICE } from './supa.js';

export const col = collection('ajustes');
// Precios por defecto (US$ por millón de tokens: entrada, salida). Se pueden cambiar en Ajustes.
export const PRECIOS = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };
export const WHISPER_MIN = 0.006; // US$ por minuto de audio (whisper-1)
export const CAMBIO = 0.86;       // € por US$ (editable)

const pad = n => String(n).padStart(2, '0');
export const mesDe = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1);
export const diaDe = (d = new Date()) => mesDe(d) + '-' + pad(d.getDate());
export const cfg = () => col.cfg || {};
export function precio(model) {
  const c = cfg().precios?.[model], d = PRECIOS[model] || PRECIOS['claude-sonnet-5-5'];
  return [c?.in ?? d[0], c?.out ?? d[1]];
}
export const cambio = () => +cfg().cambio || CAMBIO;
export const whisperMin = () => +cfg().whisperMin || WHISPER_MIN;

let ready = null;
const init = () => ready || (ready = col.init());

// svc: 'claude' | 'openai'. tipo: texto para la tabla «por tipo de trabajo».
export async function registrar(svc, tipo, { model, usage, seg } = {}) {
  try {
    await init();
    let usd = 0, tin = 0, tout = 0;
    if (svc === 'claude' && usage) {
      const [pi, po] = precio(model), base = +usage.input_tokens || 0, cw = +usage.cache_creation_input_tokens || 0, cr = +usage.cache_read_input_tokens || 0;
      tin = base + cw + cr; tout = +usage.output_tokens || 0;
      usd = (base * pi + cw * pi * 1.25 + cr * pi * 0.1 + tout * po) / 1e6;
    } else if (svc === 'openai') usd = (+seg || 0) / 60 * whisperMin();
    const mes = mesDe(), id = `uso-${mes}-${DEVICE}`, old = col.index.get(id);
    const r = old ? JSON.parse(JSON.stringify(old)) : { id, kind: 'uso', mes, device: DEVICE, por: {}, dias: {} };
    r.deleted = false;
    const p = r.por[tipo] || (r.por[tipo] = { svc, n: 0, in: 0, out: 0, seg: 0, usd: 0 });
    p.n++; p.in += tin; p.out += tout; p.seg += +seg || 0; p.usd += usd; if (model) p.model = model;
    const d = diaDe().slice(8), dd = r.dias[d] || (r.dias[d] = {}); dd[svc] = (dd[svc] || 0) + usd;
    await col.put(r);
  } catch (e) { console.warn('uso', e); }
}

const usos = () => col.list().filter(r => r.kind === 'uso');
// Totales de un mes (todos los dispositivos)
export function totales(mes = mesDe()) {
  const t = { claude: { n: 0, in: 0, out: 0, usd: 0 }, openai: { n: 0, seg: 0, usd: 0 }, por: {} };
  for (const r of usos().filter(r => r.mes === mes)) for (const [tipo, p] of Object.entries(r.por || {})) {
    const s = t[p.svc] || t.claude; s.n += p.n; s.usd += p.usd; if ('in' in s) { s.in += p.in; s.out += p.out; } else s.seg += p.seg;
    const q = t.por[tipo] || (t.por[tipo] = { svc: p.svc, n: 0, in: 0, out: 0, seg: 0, usd: 0 });
    q.n += p.n; q.in += p.in; q.out += p.out; q.seg += p.seg; q.usd += p.usd;
  }
  return t;
}
// Gasto medido desde un día (AAAA-MM-DD, incluido) para un servicio
export function gastoDesde(svc, dia) {
  let s = 0;
  for (const r of usos()) for (const [d, v] of Object.entries(r.dias || {})) if (r.mes + '-' + d >= dia) s += v[svc] || 0;
  return s;
}
// Gasto de los últimos meses (para comparar)
export function historico(n = 6) {
  const out = [], d = new Date(); d.setDate(1);
  for (let i = 0; i < n; i++) { const m = mesDe(d), t = totales(m); out.unshift({ mes: m, claude: t.claude.usd, openai: t.openai.usd }); d.setMonth(d.getMonth() - 1); }
  return out;
}

// Si se ha llegado al límite del mes, devuelve el aviso; si no, ''.
export async function bloqueo(svc) {
  await init();
  const l = cfg().lim || {}, t = totales();
  if (svc === 'claude') {
    if (+l.claudeN && t.claude.n >= +l.claudeN) return `Has llegado al límite de ${l.claudeN} llamadas a Claude este mes. Puedes subirlo en Ajustes.`;
    if (+l.claudeUsd && t.claude.usd >= +l.claudeUsd) return `Has llegado al límite de gasto de Claude este mes (${l.claudeUsd} US$). Puedes subirlo en Ajustes.`;
  } else if (+l.openaiUsd && t.openai.usd >= +l.openaiUsd) return `Has llegado al límite de gasto de Whisper este mes (${l.openaiUsd} US$). Puedes subirlo en Ajustes.`;
  return '';
}
