// Empresa · Resultados: ideas y propuestas, plegadas al final de la pestaña. Solo se leen: no cambian la caja ni ninguna cifra.
// Los textos y los importes están en la nube (empresa_docs, tipo «resultados», id «ideas»), nunca aquí:
// { actualizado, resumen, grupos: [{ id, titulo, total, nota, ideas: [{ t, n, importe, unidad, quien, fecha }] }] }
import { esc } from './cajaweb.js';
import { euros } from './emp-formato.js';

const V = { ver: false, abiertos: [] };
try { V.ver = localStorage.getItem('pabe:resultados-ideas') === '1'; } catch (e) {}

const idea = i => `<li><div><b>${esc(i.t)}</b>${i.n ? `<p>${esc(i.n)}</p>` : ''}${i.quien || i.fecha ? `<small>${[i.quien, i.fecha].filter(Boolean).map(esc).join(' · ')}</small>` : ''}</div><span>${Number.isFinite(i.importe) ? euros(i.importe) : ''}${i.unidad ? `<small>${esc(i.unidad)}</small>` : ''}</span></li>`;
function grupo(g) {
  const on = V.abiertos.includes(g.id);
  return `<div><button type="button" class="ridea-g" aria-expanded="${on}" data-e="ideas-g" data-v="${esc(g.id)}"><span>${esc(g.titulo)}</span><small>${esc(g.total || '')}</small></button>${on ? `${g.nota ? `<p class="rhint">${esc(g.nota)}</p>` : ''}<ul class="rideas">${(g.ideas || []).map(idea).join('')}</ul>` : ''}</div>`;
}
export function bloque(D) {
  const G = (D?.grupos || []).filter(g => g?.id && g.ideas?.length); if (!G.length) return '';
  return `<section class="rinv-sec"><button type="button" class="gestion-toggle rtoggle" role="switch" aria-checked="${V.ver}" data-e="ideas"><i class="gestion-track"></i>Ideas y propuestas</button>${V.ver ? `<div class="rinv">${D.resumen ? `<p class="ridea-res">${esc(D.resumen)}</p>` : ''}${G.map(grupo).join('')}${D.actualizado ? `<p class="rhint">Actualizado: ${esc(D.actualizado)}. No cambia la caja ni los resultados.</p>` : ''}</div>` : ''}</section>`;
}
export function clic(e, v) {
  if (e === 'ideas') { V.ver = !V.ver; try { localStorage.setItem('pabe:resultados-ideas', V.ver ? '1' : '0'); } catch (x) {} }
  else if (e === 'ideas-g') V.abiertos = V.abiertos.includes(v) ? V.abiertos.filter(x => x !== v) : [...V.abiertos, v];
  else return false;
  return true;
}
