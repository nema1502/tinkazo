/**
 * De un molde de vinilo a la imagen que baja la página: el dibujo en un cuadro y, debajo, solo el pedacito que cambia al cerrar los ojos.
 * Con eso salen también las medidas de los ojos, el color y la silueta que se ve mientras la imagen no llegó.
 *
 * Es la misma cuenta de `scripts/premios-a-imagen.mjs`, que lleva la suya adentro: su huella cuida las imágenes de los premios, y tocarlo
 * obligaría a rehacerlas todas. Las medidas van en el cuadro de siempre (256), aunque la imagen se guarde con más detalle.
 */
import { spawnSync } from "node:child_process";
import { pintar } from "./pintor-de-vinilo.mjs";

const CUADRO = 256, AIRE = 4, GRUESO = 64;

/** Dónde difieren dos imágenes, con un poco de aire y en puntos enteros del cuadro de siempre. */
export function loQueCambia(a, b, lado) {
  const k = lado / CUADRO;
  let x0 = lado, y0 = lado, x1 = -1, y1 = -1;
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    const o = 4 * (y * lado + x), cuanto = Math.max(...[0, 1, 2].map((e) => Math.abs(a[o + e] * a[o + 3] - b[o + e] * b[o + 3]) / 255), Math.abs(a[o + 3] - b[o + 3]));
    if (cuanto < 6) continue;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x1 < 0) throw new Error("con los ojos cerrados se ve igual");
  // En pares: en una imagen con más detalle, cada medida cae justo en un punto.
  const desde = (v) => 2 * Math.floor((v / k - 2) / 2), hasta = (v) => 2 * Math.ceil(((v + 1) / k + 2) / 2), x = desde(x0), y = desde(y0);
  return [x, y, hasta(x1) - x, hasta(y1) - y];
}

/** El color del medio de lo que se ve, sin la sombra ni lo muy oscuro. */
export function colorDe(rgba) {
  const s = [0, 0, 0, 0];
  for (let o = 0; o < rgba.length; o += 4) {
    if (rgba[o + 3] < 250 || Math.max(rgba[o], rgba[o + 1], rgba[o + 2]) < 90) continue;
    for (let e = 0; e < 3; e++) s[e] += rgba[o + e];
    s[3]++;
  }
  return `#${s.slice(0, 3).map((v) => Math.round(v / s[3]).toString(16).padStart(2, "0")).join("")}`;
}

/** Las rondas de lados que rodean lo lleno, con lo lleno a la derecha, en puntos de la imagen. */
function rondasDe(lleno, lado) {
  const sigue = new Map(), suma = (a, b) => sigue.set(a.join(), [...(sigue.get(a.join()) ?? []), b]);
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    if (!lleno(x, y)) continue;
    if (!lleno(x, y - 1)) suma([x, y], [x + 1, y]);
    if (!lleno(x + 1, y)) suma([x + 1, y], [x + 1, y + 1]);
    if (!lleno(x, y + 1)) suma([x + 1, y + 1], [x, y + 1]);
    if (!lleno(x - 1, y)) suma([x, y + 1], [x, y]);
  }
  const rondas = [];
  while (sigue.size) {
    const ronda = [];
    let p = [...sigue.keys()][0].split(",").map(Number);
    for (let salen = sigue.get(p.join()); salen; salen = sigue.get(p.join())) {
      ronda.push(p);
      const q = salen.pop();
      if (!salen.length) sigue.delete(p.join());
      p = q;
    }
    rondas.push(ronda);
  }
  return rondas;
}
/** La ronda sin su escalera: cada punto va al medio de sus vecinos. */
const suave = (r, cuantos) => r.map((_, i) => {
  let x = 0, y = 0;
  for (let j = -cuantos; j <= cuantos; j++) {
    const p = r[(i + j + r.length) % r.length];
    x += p[0];
    y += p[1];
  }
  return [x / (2 * cuantos + 1), y / (2 * cuantos + 1)];
});
/** Qué tan lejos está un punto de un tramo. */
const lejos = ([x, y], [ax, ay], [bx, by]) => {
  const l = (bx - ax) ** 2 + (by - ay) ** 2, t = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0;
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
};
/** La misma línea con menos puntos: los que se apartan menos que `tosca` se van. */
function menos(linea, tosca) {
  if (linea.length < 3) return linea;
  const a = linea[0], b = linea[linea.length - 1];
  let peor = 0, cuanto = 0;
  linea.forEach((p, i) => { if (lejos(p, a, b) > cuanto) [peor, cuanto] = [i, lejos(p, a, b)]; });
  return cuanto < tosca ? [a, b] : [...menos(linea.slice(0, peor + 1), tosca).slice(0, -1), ...menos(linea.slice(peor), tosca)];
}

/**
 * El borde de lo que se ve, un poco hacia adentro y con los puntos que alcancen para que se lea redondo: queda siempre debajo de la imagen y
 * nunca asoma. Va en medios puntos, porque estas líneas viajan en la página.
 */
export function silueta(rgba, lado) {
  const k = lado / GRUESO, tapa = (x, y) => rgba[4 * (Math.floor(y * k) * lado + Math.floor(x * k)) + 3];
  const area = (r) => Math.abs(r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - y * r[(i + 1) % r.length][0], 0)) / 2;
  const asoma = (rondas) => {
    for (let y = 0.25; y < GRUESO; y += 0.5) for (let x = 0.25; x < GRUESO; x += 0.5) {
      if (tapa(x, y) >= 128) continue;
      let dentro = false;
      for (const r of rondas) for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length];
        if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) dentro = !dentro;
        // El trazo que la rodea mide uno a cada lado.
        if (lejos([x, y], a, b) < 0.75) return true;
      }
      if (dentro) return true;
    }
    return false;
  };
  const escrita = (rondas) => rondas.map((r) => `M${r[0].join(" ")}l${r.slice(1).map((p, i) => `${p[0] - r[i][0]} ${p[1] - r[i][1]}`).join(" ")}z`.replace(/\b0\./g, ".").replaceAll(" -", "-")).join("");
  for (const hondo of [1.1, 1.3, 1.5, 1.8, 2.1]) {
    // Lo lleno, con `hondo` menos por lado: un punto queda si todo su alrededor se ve.
    const d = Math.round(hondo * k), aro = Array.from({ length: 24 }, (_, i) => [Math.round(d * Math.cos((i * Math.PI) / 12)), Math.round(d * Math.sin((i * Math.PI) / 12))]);
    const llena = (x, y) => x >= 0 && y >= 0 && x < lado && y < lado && rgba[4 * (y * lado + x) + 3] >= 200;
    const rondas = rondasDe((x, y) => llena(x, y) && aro.every(([i, j]) => llena(x + i, y + j)), lado).filter((r) => area(r) > 4 * k * k).map((r) => suave(r, Math.round(1.2 * k)).map(([x, y]) => [x / k, y / k]));
    for (const tosca of [0.3, 0.2]) {
      const van = rondas.map((r) => {
        const medio = r.length >> 1, pocos = [...menos(r.slice(0, medio + 1), tosca).slice(0, -1), ...menos([...r.slice(medio), r[0]], tosca).slice(0, -1)];
        return pocos.map(([x, y]) => [Math.round(2 * x) / 2, Math.round(2 * y) / 2]).filter((p, i, t) => p.join() !== t[(i + t.length - 1) % t.length].join());
      });
      if (van.length && !asoma(van)) return escrita(van);
    }
  }
  throw new Error("la silueta asoma por detrás de la imagen");
}

/**
 * La transparencia con menos escalones, que se guarda sin pérdida y era más de la mitad del archivo: de a poco en la sombra, que es suave, y
 * más a lo grueso en el borde, que mide un punto. A la vista es la misma imagen, y lo que se ahorra va al dibujo.
 */
function alisarLaTransparencia(rgba) {
  for (let o = 3; o < rgba.length; o += 4) {
    const paso = rgba[o] < 112 ? 4 : 16;
    if (rgba[o] < 250) rgba[o] = Math.round(rgba[o] / paso) * paso;
  }
  return rgba;
}

/** La imagen más linda que entra en `tope` bytes, con ffmpeg y libwebp. */
function aWebp(rgba, ancho, alto, tope) {
  for (let calidad = 88; calidad >= 40; calidad -= 2) {
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${ancho}x${alto}`, "-i", "-", "-frames:v", "1", "-c:v", "libwebp", "-quality", String(calidad), "-compression_level", "6", "-preset", "picture", "-f", "webp", "-"], { input: rgba, maxBuffer: 1 << 24 });
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error}`);
    if (r.stdout.length <= tope) return { webp: r.stdout, calidad };
  }
  throw new Error(`no entra en ${tope} bytes`);
}

/** La imagen de un molde y lo que hace falta para mostrarla. `lado` es el de la imagen, que se muestra siempre en el cuadro de siempre. */
export function imagenDeMolde(abierto, cerrado, { lado, tope }) {
  const k = lado / CUADRO, uno = pintar(abierto, lado), otro = pintar(cerrado, lado, { como: abierto }), ojos = loQueCambia(uno, otro, lado), [x, y, w, h] = ojos.map((v) => v * k), alto = (CUADRO + AIRE) * k + h, hoja = Buffer.alloc(lado * alto * 4);
  hoja.set(uno);
  for (let j = 0; j < h; j++) hoja.set(otro.subarray(4 * ((y + j) * lado + x), 4 * ((y + j) * lado + x + w)), 4 * ((CUADRO + AIRE) * k + j) * lado);
  return { ...aWebp(alisarLaTransparencia(hoja), lado, alto, tope), datos: `${colorDe(uno)} ${ojos.join(" ")}|${silueta(uno, lado)}` };
}
