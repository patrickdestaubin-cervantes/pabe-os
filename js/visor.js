/* Visor de PDF e imágenes DENTRO de PABE (sin abrir Chrome ni otra pestaña).
   Uso: verArchivo(ref, files) — ref = { id, n, mime }. Pinta las páginas con pdf.js, con zoom − / + y cierre ✕. */
let pdfjsP = null;
const pdfjs = () => pdfjsP || (pdfjsP = import('./vendor/pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href; return m; }));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const esPdf = ref => /pdf/i.test(ref?.mime || '') || /\.pdf$/i.test(ref?.n || '');
export const esImg = ref => /^image\//i.test(ref?.mime || '') || /\.(jpe?g|png|webp|gif|heic)$/i.test(ref?.n || '');

export async function verArchivo(ref, files) {
  document.querySelector('.vz')?.remove();
  const el = document.createElement('div');
  el.className = 'vz'; el.setAttribute('role', 'dialog');
  el.innerHTML = `<header class="vz-h"><button class="vz-x" aria-label="Cerrar">✕</button><b>${esc((ref.n || 'Archivo').replace(/\.pdf$/i, ''))}</b>
    <span class="vz-z"><button data-z="-1" aria-label="Alejar">−</button><button data-z="1" aria-label="Acercar">+</button></span></header>
    <div class="vz-b"><p class="vz-msg">Abriendo…</p></div>`;
  document.body.appendChild(el);
  const body = el.querySelector('.vz-b'); let zoom = 1, url = null;
  const cerrar = () => { el.remove(); removeEventListener('popstate', cerrar); };
  history.pushState({ vz: 1 }, ''); addEventListener('popstate', cerrar); // el botón «atrás» de Android cierra el visor
  el.querySelector('.vz-x').onclick = () => history.back();
  el.querySelector('.vz-z').onclick = e => { const b = e.target.closest('[data-z]'); if (!b) return; zoom = Math.min(3, Math.max(1, zoom + (+b.dataset.z) * .5)); body.style.setProperty('--vz', zoom); };
  try {
    url = await files.url(ref.id);
    if (!url) throw new Error('sin archivo');
    if (esImg(ref) && !esPdf(ref)) { body.innerHTML = `<img class="vz-p" src="${url}" alt="">`; return; }
    const m = await pdfjs();
    const doc = await m.getDocument({ data: new Uint8Array(await (await fetch(url)).arrayBuffer()), isEvalSupported: false }).promise;
    body.innerHTML = '';
    const ancho = Math.min(innerWidth, 900) * Math.min(devicePixelRatio || 1, 2) * 1.5; // nítido también con zoom
    for (let i = 1; i <= doc.numPages; i++) {
      if (!el.isConnected) return;
      const page = await doc.getPage(i), vp0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: ancho / vp0.width });
      const c = document.createElement('canvas'); c.className = 'vz-p'; c.width = vp.width; c.height = vp.height;
      body.appendChild(c);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    }
  } catch (e) {
    body.innerHTML = `<p class="vz-msg">No se pudo abrir aquí. Comprueba que hay conexión y vuelve a probar.</p>`;
  }
}
