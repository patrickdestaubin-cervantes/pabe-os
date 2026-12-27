// Finanzas · Año y Nóminas: mismo código y mismos datos que la caja personal (anio-render.js y nomina-render.js de la web).
// Pestaña «Año»: gasto total por categoría y subcategoría (no medias). Igual en la página, la web y PABE.
// Cuenta: movimientos reales de movs.json. Tarjeta, pendiente y previsto: anual.json.
export function renderAnio(container, M, A) {
  const box = container.querySelector("#vAnio"); // todo lo que viene de los datos se escapa antes de pintarlo
  if (!box) return () => {};
  const nf = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0, useGrouping: "always" });
  const eur = v => (Math.abs(v) < 0.5 ? "–" : nf.format(Math.round(v)) + " €");
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fd = d => esc(String(d).split("-").reverse().join("/"));
  const hoy = M.hoy || "";
  const enPrevisto = hoy.slice(0, 4) >= A.anioPrevisto;
  const cats = new Map();
  const get = (c, s) => {
    if (!cats.has(c)) cats.set(c, new Map());
    const m = cats.get(c);
    if (!m.has(s)) m.set(s, { real: 0, nuevo: 0, pend: 0, prev: 0, real2: 0 });
    return m.get(s);
  };
  A.lineas.forEach(l => {
    const o = get(l.c, l.s);
    o.real += l.tarjeta; o.pend += l.pendiente; o.prev += l.previsto;
  });
  (M.ev || []).forEach(e => {
    // El cargo de la tarjeta no se suma: ya están sus compras.
    // Las devoluciones dentro de una categoría de gasto sí restan.
    const sin = e.c === "Sin clasificar";
    if (!e.r || e.s === "Tarjeta de crédito (pago)" || e.c === "Trabajo" || e.c === "Otros ingresos" || e.c === "Traspasos" || (sin && e.v > 0)) return;
    const y = e.d.slice(0, 4);
    if (y !== A.anio && y !== A.anioPrevisto) return;
    const o = get(sin ? "Otros gastos" : e.c, sin ? "Otros" : e.s);
    if (y === A.anio) { o.real -= e.v; if (e.d > A.corte) o.nuevo -= e.v; }
    else o.real2 -= e.v;
  });
  // Lo pagado después del corte se descuenta de lo pendiente, para no contarlo dos veces.
  cats.forEach(m => m.forEach(o => { o.pend = Math.max(0, o.pend - o.nuevo); }));
  const K = ["real", "pend", "prev", "real2"];
  const suma = list => list.reduce((t, o) => { K.forEach(k => { t[k] += o[k]; }); return t; }, { real: 0, pend: 0, prev: 0, real2: 0 });
  const filas = [...cats].map(([c, m]) => ({
    c, t: suma([...m.values()]),
    subs: [...m].filter(([, o]) => K.some(k => Math.abs(o[k]) >= 0.5)).sort((a, b) => b[1].real - a[1].real || b[1].prev - a[1].prev),
  })).filter(f => f.subs.length).sort((a, b) => b.t.real - a.t.real || b.t.prev - a.t.prev);
  const T = suma(filas.map(f => f.t));
  const celdas = o => "<td>" + eur(o.real) + "</td><td>" + eur(enPrevisto ? o.real2 : o.pend) + "</td><td>" + eur(o.prev) + "</td>";
  const aR = esc(A.anio), aP = esc(A.anioPrevisto);
  box.innerHTML =
    '<p class="sub">Gasto total del año por categoría y subcategoría. Son totales, no medias.</p>' +
    '<div class="sum"><div><small>Gastado en ' + aR + "</small><b>" + eur(T.real) + "</b></div><div><small>" +
    (enPrevisto ? "Gastado en " + aP + " (cuenta)" : "Pendiente de " + aR) + "</small><b>" + eur(enPrevisto ? T.real2 : T.pend) +
    "</b></div><div><small>Previsto " + aP + "</small><b>" + eur(T.prev) + "</b></div></div>" +
    '<table class="anio"><thead><tr><th>Categoría</th><th>Real ' + aR + "</th><th>" + (enPrevisto ? "Real " + aP : "Pendiente") +
    "</th><th>Previsto " + aP + "</th></tr></thead><tbody>" +
    filas.map(f => '<tr class="cat"><td>' + esc(f.c) + "</td>" + celdas(f.t) + "</tr>" +
      f.subs.map(([s, o]) => '<tr class="subc"><td>' + esc(s) + "</td>" + celdas(o) + "</tr>").join("")).join("") +
    '<tr class="cat tt"><td>Total</td>' + celdas(T) + "</tr></tbody></table>" +
    '<p class="note">Real ' + aR + ": la cuenta de Santander está completa desde el " + fd(A.cuentaDesde) + ". " +
    "Las compras con tarjeta llegan hasta el " + fd(A.tarjetaHasta) + " (último extracto). El cargo mensual de la tarjeta no se suma, para no duplicar. " +
    "El previsto de la tarjeta está repartido como las compras de " + aR + ".</p>";
  return () => { box.innerHTML = ""; };
}
// Pestaña «Nóminas»: lo pagado (banco) contra lo presupuestado, mes a mes. Igual en la página, la web y PABE.
// Datos: caja.nom = [{ y, meses: [{ m, pres, pag, pend }], pagos: [{ d, t, s, v, r }] }]
export function renderNominas(container, D) {
  const box = container.querySelector("#vNom");
  if (!box) return () => {};
  const N = (D && D.nom) || [];
  if (!N.length) { box.innerHTML = '<p class="sub">Aún no han llegado los datos de nóminas.</p>'; return () => { box.innerHTML = ""; }; }
  const MES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const nf = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0, useGrouping: "always" });
  const eur = (v, s) => (v < -0.5 ? "−" : s && v > 0.5 ? "+" : "") + nf.format(Math.abs(Math.round(v))) + " €";
  const o = v => (Math.abs(v) < 0.5 ? "–" : eur(v));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hoy = D.hoy || "", cls = v => (v < -0.5 ? "neg" : v > 0.5 ? "pos" : "");
  let y = (N.find(a => String(a.y) === hoy.slice(0, 4)) || N[0]).y;
  // Comparativa con la caja de la empresa (D.nom_cmp, calculada en nom_cmp.py)
  const C = D.nom_cmp, fc = d => { const p = String(d).split("-"); return esc(+p[2] + "/" + +p[1] + "/" + p[0].slice(2)); };
  const lista = (t, L) => L.length ? "<h2>" + t + "</h2>" + L.map(x => '<div class="mv"><div class="dt">' + fc(x.d) + '</div><div class="tt">' + esc(x.n) + '</div><div class="am">' + eur(x.v) + "</div></div>").join("") : "";
  const compara = () => { if (!C) return "";
    const viejo = C.leido < hoy, R = { si: "Cuadra", peq: "Casi igual", no: "No cuadra" };
    return "<h3>¿Cuadra con la empresa?</h3>" +
      '<p class="sub">Caja de la empresa leída el ' + fc(C.leido) + (viejo ? " <b>(no es de hoy)</b>" : "") + ". Sus pagos reales llegan al " + fc(C.real_hasta) + ".</p>" +
      '<p><b class="' + (C.ok ? "pos" : "neg") + '">' + (C.ok ? "Sí, las dos cuadran." : "Todavía no.") + "</b> " + +C.casan + " de " + +C.nreal + " pagos reales de la empresa están en la cuenta personal.</p>" +
      (C.cambios.length ? "<h2>QUÉ HAY QUE CAMBIAR</h2>" + C.cambios.map(x => '<div class="mv"><div class="dt">' + esc(x.q) + '</div><div class="tt">' + esc(x.t) + "</div></div>").join("") : "") +
      '<h2>LO QUE FALTA POR PAGAR</h2><div class="scroll"><table class="anio nom"><thead><tr><th>Mes</th><th>Empresa</th><th>Personal</th><th>Diferencia</th><th>Resultado</th></tr></thead><tbody>' +
      C.meses.map(m => "<tr><td>" + MES[+m.m.slice(5) - 1].slice(0, 3) + " " + esc(m.m.slice(2, 4)) + (m.est ? " *" : "") + "</td><td>" + o(m.emp) + "</td><td>" + o(m.per) + "</td><td>" + (Math.abs(m.dif) < 0.5 ? "–" : eur(m.dif, 1)) + '</td><td class="' + (m.e === "no" ? "neg" : "pos") + '">' + (R[m.e] || "") + "</td></tr>").join("") + "</tbody></table></div>" +
      C.meses.filter(m => m.n).map(m => '<p class="note"><b>' + MES[+m.m.slice(5) - 1] + ":</b> " + esc(m.n) + "</p>").join("") +
      (C.meses.some(m => m.est) ? '<p class="note">* La caja de la Constructora solo se ve hasta el ' + fc(C.cons_hasta) + ": en estos meses se supone que paga la misma mitad que el Estudio.</p>" : "") +
      lista("PAGOS DE LA EMPRESA QUE NO ENTRARON EN ESTA CUENTA", C.solo_emp) + lista("COBROS QUE NO ESTÁN EN LA EMPRESA", C.solo_per); };
  const pinta = () => {
    const A = N.find(a => a.y === y);
    const sum = (k, f) => A.meses.filter(f || (() => true)).reduce((t, m) => t + m[k], 0);
    const pres = sum("pres"), pag = sum("pag"), pend = sum("pend"), dif = pag + pend - pres;
    const corto = MES.map(m => m.slice(0, 3).toLowerCase());
    const Y = esc(y);
    box.innerHTML =
      '<p class="sub">Lo que nos hemos pagado de nómina (Patrick y Berna, líquido) contra lo presupuestado. Pagado = lo que ha entrado en el banco.</p>' +
      '<div class="mv-f"><div class="seg" data-k="anio-nom">' + N.map(a => '<button data-nom-y="' + esc(a.y) + '" class="' + (a.y === y ? "on" : "") + '">' + esc(a.y) + "</button>").join("") + "</div></div>" +
      '<div class="sum"><div><small>Presupuestado ' + Y + "</small><b>" + eur(pres) + "</b></div><div><small>Pagado</small><b>" + eur(pag) +
      "</b></div><div><small>Pendiente de cobrar</small><b>" + eur(pend) + "</b></div></div>" +
      '<p class="sub"><b>' + (Math.abs(dif) < 1 ? "El año cierra justo en lo presupuestado." : "El año cierra en " + eur(pag + pend) + ": " + eur(Math.abs(dif)) + (dif > 0 ? " más" : " menos") + " de lo presupuestado.") + "</b></p>" +
      '<div class="scroll"><table class="anio nom"><thead><tr><th>Mes</th><th>Presup.</th><th>Pagado</th><th>Pendiente</th><th>Diferencia</th></tr></thead><tbody>' +
      A.meses.map(m => { const d = m.pag + m.pend - m.pres;
        return "<tr" + (m.m === hoy.slice(0, 7) ? ' class="cat"' : "") + "><td>" + MES[+m.m.slice(5) - 1] + "</td><td>" + o(m.pres) + "</td><td>" + o(m.pag) + "</td><td>" + o(m.pend) + '</td><td class="' + cls(d) + '">' + (Math.abs(d) < 0.5 ? "–" : eur(d, 1)) + "</td></tr>"; }).join("") +
      '<tr class="cat tt"><td>Total</td><td>' + eur(pres) + "</td><td>" + eur(pag) + "</td><td>" + eur(pend) + '</td><td class="' + cls(dif) + '">' + (Math.abs(dif) < 0.5 ? "–" : eur(dif, 1)) + "</td></tr></tbody></table></div>" +
      compara() +
      "<h3>Pagos de " + Y + "</h3>" +
      [...A.pagos].reverse().map(p => '<div class="mv' + (p.r ? "" : " p") + '"><div class="dt">' + +p.d.slice(8) + " " + corto[+p.d.slice(5, 7) - 1] + "<span>" + Y + '</span></div><div><div class="tt">' + esc(p.t) + (p.r ? "" : '<span class="bdg">previsto</span>') + '</div></div><div class="am pos">' + eur(p.v, 1) + "</div></div>").join("") +
      '<p class="note">Regla: 85.000 € netos al año entre los dos; en junio y diciembre, un 50 % más que un mes normal. En 2026 los pagos fueron irregulares: el presupuesto por mes es un reparto teórico y lo que cuenta es el total. ' +
      "En 2027, 2.500 € de la extra de junio se adelantan a febrero. La nómina extraordinaria para el capital de la Constructora no se cuenta: entra y sale.</p>";
  };
  const clic = e => { const b = e.target.closest("[data-nom-y]"); if (b) { y = +b.dataset.nomY; pinta(); } };
  box.addEventListener("click", clic); pinta();
  return () => { box.removeEventListener("click", clic); box.innerHTML = ""; };
}
