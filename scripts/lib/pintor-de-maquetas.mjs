/**
 * Pinta una maqueta de vinilo vista de costado, sin navegador ni placa de video: con la misma maqueta sale siempre la misma imagen, en
 * cualquier máquina. La luz y el brillo son los de los muñecos (`src/games/tres/gente/vinilo.ts`), y acá se suma lo que una maqueta
 * grande necesita: el cielo entero alumbra desde muchos lados, así los rincones quedan suaves, y el sol hace sombras de borde blando.
 *
 * Se mira de costado y un poco desde arriba, sin que nada se achique a lo lejos. Lo que está en `x, y, z` se ve en la columna `x` y a
 * `y - z * SUBE` del borde de abajo. La tira da la vuelta: lo que sale por la derecha entra por la izquierda, también las sombras.
 */
const paso = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const aLineal = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), aSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
export const color = (h, k = 1) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => aLineal(v / 255) * k);
const uni = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

/** Cuánto sube en la imagen lo que está una unidad más atrás. */
export const SUBE = 0.25;
/** El ancho y el alto de la tira, en sus unidades. */
export const ANCHO = 320, ALTO = 120;
/** Los tres ejes de la ventana del estudio, que se refleja siempre arriba a la izquierda. */
const VENTANA = [[0.778, 0, 0.628], [0.39, 0.785, -0.482], [-0.495, 0.614, 0.614]];
const MIRA = uni([0, SUBE, 1]), ARRIBA = uni([0, 1, -SUBE]);
/** El detalle de las sombras, en casillas por unidad: el del cielo y el del sol. */
const FINO_CIELO = 2.2, FINO_SOL = 5;

/** De una lista de puntos a la hoja donde se pintan: la columna, la fila y qué tan cerca está. */
function proyectar(pos, n, { u, v, d }, k, U, V, D) {
  for (let i = 0; i < n; i++) {
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    U[i] = (x + u[0] * y + u[1] * z) * k;
    V[i] = v[0] * y + v[1] * z;
    D[i] = d[0] * y + d[1] * z;
  }
}

/** Recorre los puntos de cada triángulo y deja en `Z` lo que está más cerca. Con `quien`, anota también de qué triángulo es y dónde cae. */
function barrer(idx, U, V, D, W, H, Z, quien, PA, PB, sirve) {
  for (let t = 0; t < idx.length; t += 3) {
    if (sirve && !sirve[t / 3]) continue;
    const i = idx[t], j = idx[t + 1], l = idx[t + 2];
    const ay = V[i], by = V[j], cy = V[l], alto = Math.max(ay, by, cy), bajo = Math.min(ay, by, cy);
    if (alto < 0 || bajo >= H) continue;
    let ax = U[i], bx = U[j], cx = U[l];
    const corre = Math.floor(Math.min(ax, bx, cx) / W) * W;
    ax -= corre;
    bx -= corre;
    cx -= corre;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area > -1e-9 && area < 1e-9) continue;
    const y0 = Math.max(0, Math.ceil(bajo - 0.5)), y1 = Math.min(H - 1, Math.floor(alto - 0.5)), x0 = Math.ceil(Math.min(ax, bx, cx) - 0.5), x1 = Math.floor(Math.max(ax, bx, cx) - 0.5);
    const di = D[i], dj = D[j], dl = D[l], pa = (by - cy) / area, pb = (cy - ay) / area;
    for (let y = y0; y <= y1; y++) {
      const Y = y + 0.5;
      let a = ((bx - x0 - 0.5) * (cy - Y) - (by - Y) * (cx - x0 - 0.5)) / area, b = ((cx - x0 - 0.5) * (ay - Y) - (cy - Y) * (ax - x0 - 0.5)) / area;
      for (let x = x0; x <= x1; x++, a += pa, b += pb) {
        const c = 1 - a - b;
        if (a < 0 || b < 0 || c < 0) continue;
        const px = y * W + (x >= W ? x % W : x), z = di * a + dj * b + dl * c;
        if (z <= Z[px]) continue;
        Z[px] = z;
        if (!quien) continue;
        quien[px] = t;
        PA[px] = a;
        PB[px] = b;
      }
    }
  }
}

/** Direcciones repartidas parejo por la mitad de arriba, y corridas en cada pasada. */
function direccionesDelCielo(cuantas, corrida) {
  const salida = [];
  for (let i = 0; i < cuantas; i++) {
    const y = (i + 0.5) / cuantas, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653 + corrida;
    salida.push([r * Math.cos(a), Math.max(0.02, y), r * Math.sin(a)]);
  }
  return salida;
}

/** Cómo se mira desde una luz sin perder la vuelta de la tira: las rayas de luz se apoyan en el plano que más de frente les queda. */
function desde([lx, ly, lz]) {
  if (Math.abs(ly) >= Math.abs(lz)) return { u: [-lx / ly, 0], v: [-lz / ly, 1], d: [1, 0] };
  return { u: [0, -lx / lz], v: [1, -ly / lz], d: [0, Math.sign(lz)] };
}

/** Un número entre 0 y 1 que parece al azar y es siempre el mismo. */
const suelto = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/**
 * Pinta un plano. `maqueta` trae `pos`, `nor`, `dat`, `idx`, `colores` y `acabados` (uno por color). `luz` dice cómo está el día. Devuelve
 * los píxeles en RGBA, de `ancho * k` por `alto * k`. `pasadas` por `rayos` son las direcciones del cielo que se miran.
 */
export function pintar(maqueta, luz, k, { pasadas = 8, rayos = 20, soles = 3, ancho = ANCHO, alto = ALTO, suelta = false } = {}) {
  // Una cosa suelta no da la vuelta: su sombra cae en una hoja mucho más ancha y nunca le vuelve por el otro lado.
  const W = Math.round(ancho * k), H = Math.round(alto * k), vuelta = suelta ? ancho * 9 : ancho, N = W * H, n = maqueta.pos.length / 3, pos = Float32Array.from(maqueta.pos), nor = Float32Array.from(maqueta.nor), idx = Uint32Array.from(maqueta.idx);
  const tinta = Uint16Array.from({ length: n }, (_, i) => maqueta.dat[4 * i + 3]), tintas = maqueta.colores.map((c) => color(c)), acabados = maqueta.acabados;
  const cielo = color(luz.cielo[0], luz.cielo[1]), suelo = color(luz.suelo[0], luz.suelo[1]), sol = color(luz.sol[0], luz.sol[1]), haciaElSol = uni(luz.desde), grueso = luz.blando ?? 0.09;
  const aire = luz.aire ? { tono: color(luz.aire.tono), de: luz.aire.de, a: luz.aire.a, poco: luz.aire.poco ?? 0, mucho: luz.aire.mucho } : null;
  const refleja = (luz.refleja ?? []).map(([fila, c]) => [fila, color(c)]);
  const U = new Float32Array(n), V = new Float32Array(n), D = new Float32Array(n), Z = new Float32Array(N), quien = new Int32Array(N), PA = new Float32Array(N), PB = new Float32Array(N);
  // El agua no se refleja a sí misma ni hace sombra.
  const nadaDeAgua = new Uint8Array(idx.length / 3).map((_, t) => (acabados[tinta[idx[3 * t]]].agua ? 0 : 1)), hayAgua = acabados.some((a) => a.agua);
  const deAgua = hayAgua && { Z: new Float32Array(N), quien: new Int32Array(N), PA: new Float32Array(N), PB: new Float32Array(N), sirve: nadaDeAgua.map((s, t) => (s && Math.max(pos[3 * idx[3 * t] + 1], pos[3 * idx[3 * t + 1] + 1], pos[3 * idx[3 * t + 2] + 1]) > 0.02 ? 1 : 0)) };
  // Los que se ven del revés: a esos se les da vuelta la normal. A los demás no, aunque en un filo mire apenas para atrás.
  const reves = Uint8Array.from({ length: idx.length / 3 }, (_, t) => {
    const [i, j, l] = [3 * idx[3 * t], 3 * idx[3 * t + 1], 3 * idx[3 * t + 2]], ax = pos[j] - pos[i], ay = pos[j + 1] - pos[i + 1], az = pos[j + 2] - pos[i + 2], bx = pos[l] - pos[i], by = pos[l + 1] - pos[i + 1], bz = pos[l + 2] - pos[i + 2];
    return (az * bx - ax * bz) * MIRA[1] + (ax * by - ay * bx) * MIRA[2] < 0 ? 1 : 0;
  });
  const suma = new Float32Array(N * 4), brilla = new Float32Array(N * 3);

  /** El mapa de sombras de una dirección. */
  const mapaDe = (dir, fino) => {
    const como = desde(dir), w = Math.round(vuelta * fino);
    proyectar(pos, n, como, fino, U, V, D);
    let v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < n; i++) { v0 = Math.min(v0, V[i]); v1 = Math.max(v1, V[i]); }
    const h = Math.min(4000, Math.ceil((v1 - v0) * fino) + 4);
    for (let i = 0; i < n; i++) V[i] = (V[i] - v0) * fino + 2;
    const z = new Float32Array(w * h).fill(-Infinity);
    barrer(idx, U, V, D, w, h, z, null, null, null, nadaDeAgua);
    return { ...como, z, w, h, v0, fino };
  };
  const llega = (m, x, y, z, sesgo) => {
    let a = Math.floor((x + m.u[0] * y + m.u[1] * z) * m.fino) % m.w;
    if (a < 0) a += m.w;
    const b = Math.floor((m.v[0] * y + m.v[1] * z - m.v0) * m.fino + 2);
    if (b < 0 || b >= m.h) return 1;
    return m.z[b * m.w + a] <= m.d[0] * y + m.d[1] * z + sesgo ? 1 : 0;
  };

  const visto = [0, 0, 0, 0], brillo = [0, 0, 0];
  /** El color de un punto de un triángulo, con toda su luz. */
  const alumbrar = (t, a, b, cielos, solesDeAhora) => {
    const i = idx[t], j = idx[t + 1], l = idx[t + 2], c = 1 - a - b, tono = tinta[i], base = tintas[tono], ac = acabados[tono];
    const x = pos[3 * i] * a + pos[3 * j] * b + pos[3 * l] * c, y = pos[3 * i + 1] * a + pos[3 * j + 1] * b + pos[3 * l + 1] * c, z = pos[3 * i + 2] * a + pos[3 * j + 2] * b + pos[3 * l + 2] * c;
    let nx = nor[3 * i] * a + nor[3 * j] * b + nor[3 * l] * c, ny = nor[3 * i + 1] * a + nor[3 * j + 1] * b + nor[3 * l + 1] * c, nz = nor[3 * i + 2] * a + nor[3 * j + 2] * b + nor[3 * l + 2] * c;
    const largo = (Math.hypot(nx, ny, nz) || 1) * (reves[t / 3] ? -1 : 1);
    nx /= largo;
    ny /= largo;
    nz /= largo;
    const px = x + nx * 0.35, py = y + ny * 0.35, pz = z + nz * 0.35;
    let ambiente = 0;
    for (const m of cielos.lista) { const da = nx * m.dir[0] + ny * m.dir[1] + nz * m.dir[2]; if (da > 0) ambiente += da * llega(m, px, py, pz, 0.3 + 0.9 * (1 - da)); }
    ambiente /= cielos.todo;
    let deSol = 0, da0 = nx * haciaElSol[0] + ny * haciaElSol[1] + nz * haciaElSol[2];
    for (const m of solesDeAhora) { const da = nx * m.dir[0] + ny * m.dir[1] + nz * m.dir[2]; if (da > 0) deSol += da * llega(m, px, py, pz, 0.2 + 0.6 * (1 - da)); }
    deSol /= solesDeAhora.length;
    const w = ny * 0.5 + 0.5, abierto = Math.min(1, ambiente / Math.max(0.12, w)), mira = Math.max(0, ny * MIRA[1] + nz * MIRA[2]), arriba = ny * ARRIBA[1] + nz * ARRIBA[2];
    const r0 = 2 * mira * nx, r1 = 2 * mira * arriba, r2 = 2 * mira * mira - 1, en = (e) => r0 * VENTANA[e][0] + r1 * VENTANA[e][1] + r2 * VENTANA[e][2];
    const ventana = paso(0.36, 0.25, Math.abs(en(0))) * paso(0.46, 0.35, Math.abs(en(1))) * (en(2) > 0 ? 1 : 0), filo = (1 - mira) ** 3, w2 = arriba * 0.5 + 0.5, lustre = (ac.brillo ?? 1) * (0.35 + 0.65 * abierto), prende = ac.prende ?? 0;
    const lejos = aire ? aire.poco + (aire.mucho - aire.poco) * paso(aire.de, aire.a, z) : 0;
    for (let e = 0; e < 3; e++) {
      const recibe = (cielo[e] * ambiente + suelo[e] * (1 - w) * (0.25 + 0.75 * abierto) + sol[e] * deSol) / Math.PI, atraviesa = sol[e] * [0.16, 0.06, 0.045][e] * (1 - paso(0, 0.75, Math.abs(da0))) * abierto * 0.7;
      let v = base[e] * (recibe + atraviesa + prende) + ((cielo[e] + sol[e]) / Math.PI) * lustre * (ventana * 0.26 + filo * (0.08 + 0.22 * w2));
      if (aire) v += (aire.tono[e] - v) * lejos;
      // Lo muy claro se apaga de a poco, sin quemarse.
      visto[e] = v < 0.8 ? v : 0.8 + 0.2 * (1 - Math.exp((0.8 - v) / 0.2));
      brillo[e] = prende ? base[e] * prende * (1 - lejos) : 0;
    }
    visto[3] = ac.borra ? paso(ac.borra[0], ac.borra[1], z) : 1;
  };
  const deCielo = (fila) => {
    if (!refleja.length) return cielo;
    for (let i = 1; i < refleja.length; i++) if (fila <= refleja[i][0]) { const [f0, a] = refleja[i - 1], [f1, b] = refleja[i], q = Math.max(0, (fila - f0) / (f1 - f0)); return a.map((v, e) => v + (b[e] - v) * q); }
    return refleja[refleja.length - 1][1];
  };

  for (let p = 0; p < pasadas; p++) {
    // Cada pasada mira desde una esquinita distinta del píxel, y con otras direcciones de luz.
    const sx = ((p + 0.5) / pasadas) - 0.5, sy = ((p * 0.6180339887) % 1) - 0.5;
    const dirs = direccionesDelCielo(rayos, p * 0.77 + 0.3), lista = dirs.map((dir) => ({ ...mapaDe(dir, FINO_CIELO), dir })), cielos = { lista, todo: rayos * 0.5 };
    const solesDeAhora = Array.from({ length: soles }, (_, s) => { const q = p * soles + s, r = grueso * Math.sqrt((q + 0.5) / (pasadas * soles)), a = q * 2.399963, dir = uni([haciaElSol[0] + r * Math.cos(a), haciaElSol[1] + r * Math.sin(a), haciaElSol[2] + r * Math.sin(a + 2)]); return { ...mapaDe(dir, FINO_SOL), dir }; });
    const mirar = (hacia, d, sirve) => {
      proyectar(pos, n, { u: [0, 0], v: [1, hacia], d: [0, 1] }, k, U, V, D);
      for (let i = 0; i < n; i++) { U[i] += sx; V[i] = H - V[i] * k + sy; }
      d.Z.fill(-Infinity);
      d.quien.fill(-1);
      barrer(idx, U, V, D, W, H, d.Z, d.quien, d.PA, d.PB, sirve);
    };
    mirar(-SUBE, { Z, quien, PA, PB }, null);
    if (deAgua) {
      // Lo que se ve en el agua es la maqueta mirada desde abajo: la misma fila, con la profundidad al revés.
      proyectar(pos, n, { u: [0, 0], v: [-1, -SUBE], d: [0, 1] }, k, U, V, D);
      for (let i = 0; i < n; i++) { U[i] += sx; V[i] = H - V[i] * k + sy; }
      deAgua.Z.fill(-Infinity);
      deAgua.quien.fill(-1);
      barrer(idx, U, V, D, W, H, deAgua.Z, deAgua.quien, deAgua.PA, deAgua.PB, deAgua.sirve);
    }
    for (let px = 0; px < N; px++) {
      const t = quien[px];
      if (t < 0) continue;
      alumbrar(t, PA[px], PB[px], cielos, solesDeAhora);
      let [r, g, b, alfa] = visto;
      const agua = acabados[tinta[idx[t]]].agua;
      if (agua) {
        // Cerca del horizonte es un espejo. Más acá se mueve, y lo que se refleja se va perdiendo en el color del agua.
        const fila = (px / W | 0) / k, [q0, q1, q2] = deCielo(fila), dista = refleja.length ? Math.max(0, fila - refleja[0][0]) : 0;
        let e0 = q0, e1 = q1, e2 = q2;
        // Un reflejo apenas movido, en rayitas, más movido cuanto más cerca.
        const col = px % W, onda = Math.round((Math.sin(fila * 2.3 + Math.sin(col / W * Math.PI * 8) * 1.7) + 0.7 * Math.sin(fila * 5.7 + 1)) * agua.mueve * (0.6 + dista * 0.07) * k), qx = (px / W | 0) * W + (((col + onda) % W) + W) % W, s = deAgua.quien[qx];
        if (s >= 0) { alumbrar(s, deAgua.PA[qx], deAgua.PB[qx], cielos, solesDeAhora); const queda = 1 - 0.85 * paso(1, 34, dista) * (agua.pierde ?? 1); [e0, e1, e2] = [q0 + (visto[0] - q0) * queda, q1 + (visto[1] - q1) * queda, q2 + (visto[2] - q2) * queda]; }
        const cuanto = agua.cuanto;
        r += (e0 - r) * cuanto;
        g += (e1 - g) * cuanto;
        b += (e2 - b) * cuanto;
        brillo.fill(0);
      }
      suma[4 * px] += r * alfa;
      suma[4 * px + 1] += g * alfa;
      suma[4 * px + 2] += b * alfa;
      suma[4 * px + 3] += alfa;
      for (let e = 0; e < 3; e++) brilla[3 * px + e] += brillo[e];
    }
  }
  if (luz.halo) resplandor(brilla, suma, W, H, luz.halo.ancho * k, luz.halo.cuanto);
  const salida = new Uint8ClampedArray(N * 4);
  for (let px = 0; px < N; px++) {
    const alfa = suma[4 * px + 3];
    if (alfa <= 0.004) continue;
    const ruido = (suelto(px) - 0.5) * 0.7;
    for (let e = 0; e < 3; e++) salida[4 * px + e] = Math.round(aSrgb(Math.max(0, Math.min(1, suma[4 * px + e] / alfa))) * 255 + ruido);
    salida[4 * px + 3] = Math.round((255 * alfa) / pasadas);
  }
  return { rgba: salida, ancho: W, alto: H };
}

/** Lo que está prendido alumbra un poco a su alrededor. */
function resplandor(brilla, suma, W, H, ancho, cuanto) {
  const radio = Math.ceil(ancho * 2.2), pesos = Array.from({ length: radio + 1 }, (_, i) => Math.exp(-((i / ancho) ** 2))), todo = pesos.reduce((s, v, i) => s + v * (i ? 2 : 1), 0);
  let otra = new Float32Array(brilla.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let e = 0; e < 3; e++) { const v = brilla[3 * (y * W + x) + e]; if (v) for (let d = -radio; d <= radio; d++) otra[3 * (y * W + ((x + d + W) % W)) + e] += (v * pesos[Math.abs(d)]) / todo; }
  const final = new Float32Array(brilla.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let e = 0; e < 3; e++) { const v = otra[3 * (y * W + x) + e]; if (v) for (let d = Math.max(-radio, -y); d <= Math.min(radio, H - 1 - y); d++) final[3 * ((y + d) * W + x) + e] += (v * pesos[Math.abs(d)]) / todo; }
  for (let px = 0; px < W * H; px++) if (suma[4 * px + 3] > 0) for (let e = 0; e < 3; e++) suma[4 * px + e] += final[3 * px + e] * cuanto;
}
