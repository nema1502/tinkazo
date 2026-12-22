// Las medidas de una grabación.
const r1 = (x) => Math.round(x * 10) / 10;
export const cajaF = (f) => ({ x0: f[1] - f[7] / 2 - (f[9] || 0), x1: f[1] + f[7] / 2, y0: f[2] - f[8] / 2, y1: f[2] + f[8] / 2, a: f[3], q: f[0] });
const ov = (a, b) => [Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)];
export function analizar(d) {
  const { meta: m, cuadros: cs } = d, g = m.campeona;
  const vis = (c) => c.f.filter((f) => f[3] > 0.01).map(cajaF);
  let nc = 0, conPares = 0, paresFinal = 0, cuadrosFinal = 0, fuertes = 0, sumVis = 0, ncR = 0, lidN = 0, lidFalta = 0, saltos = 0, maxSalto = 0, pTotal = 0;
  const estados = new Map(); let parp = 0, apar = 0; const ej = [];
  let ant = null;
  for (const c of cs) {
    if (c.t < 0.2) { ant = c; continue; }
    const v = vis(c);
    nc++;
    let p = 0, pf = 0;
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
      const [ox, oy] = ov(v[i], v[j]);
      if (ox > 1 && oy > 1) { p++; if (Math.min(v[i].a, v[j].a) > 0.3) pf++; }
    }
    pTotal += p;
    if (p) { conPares++; if (ej.length < 3) ej.push(r1(c.t)); }
    if (pf) fuertes++;
    if (c.t >= m.tCrown - 8 && c.t < m.tCrown) { cuadrosFinal++; if (p) paresFinal++; }
    if (c.t >= m.tSalida && c.t < m.tCrown) { sumVis += v.filter((x) => x.a > 0.5).length; ncR++; }
    // quien va adelante: la dueña de la marca, y en la recta la de la nariz más adelantada.
    if (c.t >= m.tSalida + 0.5 && c.t < m.tCrown) {
      let li = c.li;
      if (c.na && c.t >= m.tAbre) { let k = 0; c.na.forEach((x, i) => { if (x > c.na[k]) k = i; }); li = m.lanes[k]; }
      if (li >= 0) {
        const f = c.f.find((x) => x[0] === li);
        if (f && f[4] > 0 && f[4] < m.w) { lidN++; if (!(f[3] > 0.5)) lidFalta++; }
      }
    }
    // saltos y parpadeos
    for (const f of c.f) {
      const on = f[3] > 0.05;
      const e = estados.get(f[0]) ?? { on: false, desde: c.t, ult: null, prevOff: -9 };
      if (on && e.on && e.ult) {
        // lo que se mueve la ficha descontando lo que se movió su cabeza y, por si la cabeza queda fuera de los bordes, en pantalla.
        const dx = f[1] - f[4] - e.ult[0], dy = f[2] - f[5] - e.ult[1];
        const s = Math.min(Math.hypot(dx, dy), Math.hypot(f[1] - e.ult[2], f[2] - e.ult[3]));
        if (s > maxSalto) { maxSalto = s; }
        if (s > 12) saltos++;
      }
      if (on !== e.on) {
        const dur = c.t - e.desde;
        if (e.desde > 0.3 && dur < 0.5) parp++;
        if (on) apar++;
        e.on = on; e.desde = c.t;
      }
      e.ult = [f[1] - f[4], f[2] - f[5], f[1], f[2]];
      estados.set(f[0], e);
    }
    ant = c;
  }
  // El cierre: desde el golpe, la ganadora.
  const iG = m.lanes.indexOf(g);
  let cz = 0, tapaMax = 0, tapaN = 0, cartelMax = 0, cartelN = 0, relMax = 0, sinFicha = 0, ladoMax = 0, fcMax = 0, altoMin = 1e9, altoMax = 0, fueraMax = 0;
  for (const c of cs) {
    if (!(c.dg >= 0) || c.dg === null || !c.ca) continue;
    const b = c.ca[iG]; if (!b) continue;
    cz++;
    const cu = { x0: b[0], y0: b[1], x1: b[0] + b[2], y1: b[1] + b[3] };
    altoMin = Math.min(altoMin, b[3]); altoMax = Math.max(altoMax, b[3]);
    const f = c.f.find((x) => x[0] === g);
    if (f && f[3] > 0.05) {
      const F = cajaF(f), [ox, oy] = ov(F, cu);
      if (ox > 1 && oy > 1) { tapaN++; tapaMax = Math.max(tapaMax, oy); }
      if (c.ct) { const [x, y] = ov(F, { x0: c.ct[0], y0: c.ct[1], x1: c.ct[0] + c.ct[2], y1: c.ct[1] + c.ct[3] }); if (x > 1 && y > 1) fcMax = Math.max(fcMax, y); }
      fueraMax = Math.max(fueraMax, -F.x0, F.x1 - m.w);
    } else sinFicha++;
    if (c.ct) { const [x, y] = ov(cu, { x0: c.ct[0], y0: c.ct[1], x1: c.ct[0] + c.ct[2], y1: c.ct[1] + c.ct[3] }); if (x > 1 && y > 1) { cartelN++; cartelMax = Math.max(cartelMax, y); } }
    if (c.re) relMax = Math.max(relMax, cu.y1 - c.re[1]); else relMax = Math.max(relMax, cu.y1 - m.h);
    ladoMax = Math.max(ladoMax, -cu.x0, cu.x1 - m.w);
  }
  return { arco: m.arco, motor: d.motor, cuadros: nc, conPares, pct: r1((100 * conPares) / nc), fuertes, final: `${paresFinal}/${cuadrosFinal}`, vis: r1(sumVis / Math.max(1, ncR)), lidFalta: `${lidFalta}/${lidN}`, saltos, maxSalto: r1(maxSalto), apar, parp, ej,
    cierre: { cz, alto: [r1(altoMin), r1(altoMax)], tapaMax: r1(tapaMax), tapaN, cartelMax: r1(cartelMax), cartelN, relMax: r1(relMax), ladoMax: r1(ladoMax), fichaCartel: r1(fcMax), fueraMax: r1(fueraMax), sinFicha } };
}
