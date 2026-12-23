import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from "three";
import { hash } from "./ids";

/**
 * Las texturas de la cancha del trompo, hechas por cuentas: la tierra, la tiza, el ladrillo, la luz y las nubes. Ninguna baja de
 * ningún lado y ninguna usa azar. Son grises o blancas: el color lo pone quien las usa.
 */

const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => c01(v) * c01(v) * (3 - 2 * c01(v));

/** Un ruido suave que se repite cada `lado` puntos: el valor de cada punto, de 0 a 1. */
export function ruido(lado: number, celdas: number, semilla: number): Float32Array {
  const r = new Float32Array(lado * lado), g = new Float32Array(celdas * celdas).map((_, i) => hash(i, semilla));
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    const X = (x / lado) * celdas, Y = (y / lado) * celdas, x0 = Math.floor(X), y0 = Math.floor(Y), a = suave(X - x0), b = suave(Y - y0);
    const v = (i: number, j: number): number => g[((y0 + j) % celdas) * celdas + ((x0 + i) % celdas)] as number;
    r[y * lado + x] = (v(0, 0) * (1 - a) + v(1, 0) * a) * (1 - b) + (v(0, 1) * (1 - a) + v(1, 1) * a) * b;
  }
  return r;
}

/** Una textura de `lado` por `lado` con el gris y la transparencia de cada punto, de 0 a 1. */
function deCuentas(lado: number, punto: (x: number, y: number, i: number) => readonly [gris: number, alfa: number], repite = true): DataTexture {
  const d = new Uint8Array(new ArrayBuffer(lado * lado * 4));
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    const i = y * lado + x, [gris, alfa] = punto(x, y, i);
    d.fill(Math.round(255 * c01(gris)), i * 4, i * 4 + 3);
    d[i * 4 + 3] = Math.round(255 * c01(alfa));
  }
  const t = new DataTexture(d, lado, lado, RGBAFormat, UnsignedByteType);
  t.colorSpace = SRGBColorSpace;
  if (repite) t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** La tierra apisonada: manchas, grano fino y piedritas. */
export function texturaTierra(): DataTexture {
  const L = 256, a = ruido(L, 8, 1), b = ruido(L, 32, 2), c = ruido(L, 96, 3);
  return deCuentas(L, (_x, _y, i) => [0.88 + 0.16 * ((a[i] as number) - 0.5) + 0.16 * ((b[i] as number) - 0.5) + 0.26 * ((c[i] as number) - 0.5) + (hash(i, 7) > 0.985 ? 0.1 : 0), 1]);
}

/** La tiza sobre la tierra: polvo que agarra a manchas. La transparencia dice dónde quedó. A lo alto va el ancho de la línea. */
export function texturaTiza(): DataTexture {
  const L = 128, a = ruido(L, 16, 11), b = ruido(L, 60, 12);
  return deCuentas(L, (_x, y, i) => [1, (1 - Math.pow(Math.abs((y / (L - 1)) * 2 - 1), 3)) * (0.5 + 1.1 * (a[i] as number)) - 0.36 * (b[i] as number) + 0.1]);
}

/** El ladrillo visto: hiladas trabadas, con su junta. */
export function texturaLadrillo(): DataTexture {
  return deCuentas(64, (x, y) => {
    const fila = Math.floor(y / 8), X = (x + (fila % 2) * 8) % 64;
    return [y % 8 === 0 || X % 16 === 0 ? 0.64 : 0.86 + 0.14 * hash(Math.floor(X / 16), fila + 40), 1];
  });
}

/** El frente de una casa de lejos: la pared, la losa de cemento y cuatro ventanas. */
export function texturaFachada(): DataTexture {
  return deCuentas(32, (x, y) => {
    const vx = x % 16, vy = y % 16, hueco = vx > 4 && vx < 11 && vy > 4 && vy < 12, marco = vx > 3 && vx < 12 && vy > 3 && vy < 13;
    return [hueco ? 0.3 : marco ? 1 : vy < 2 ? 0.7 : 0.86 + 0.06 * hash(x, y), 1];
  }, false);
}

/** Una mancha de luz redonda y blanda. */
export function texturaLuz(): DataTexture {
  return deCuentas(64, (x, y) => [1, Math.pow(c01(1 - Math.hypot(x - 31.5, y - 31.5) / 31.5), 2.2)], false);
}

/** Las nubes largas del altiplano. */
export function texturaNube(): DataTexture {
  const L = 128, a = ruido(L, 6, 21), b = ruido(L, 14, 22), c = ruido(L, 34, 23);
  return deCuentas(L, (x, y, i) => {
    const borde = Math.sin((Math.PI * x) / (L - 1)) * Math.sin(Math.PI * Math.pow(y / (L - 1), 0.7));
    return [1, suave((0.5 * (a[i] as number) + 0.32 * (b[i] as number) + 0.18 * (c[i] as number)) * 1.5 * borde - 0.32)];
  }, false);
}

/**
 * La sombra larga de un trompo o de una persona sobre la tierra: el pie abajo, y el cuerpo que se estira y se pierde hacia arriba.
 * `trompo`: angosta en la púa y ancha en el hombro. Si no, pareja como un busto.
 */
export function texturaSombra(trompo: boolean): DataTexture {
  const L = 64;
  return deCuentas(L, (x, y) => {
    const v = y / (L - 1), u = Math.abs(x / (L - 1) - 0.5) * 2;
    const pie = c01(1 - Math.hypot(u / 0.42, (v - 0.12) / 0.12));
    const ancho = trompo ? (v < 0.72 ? 0.12 + 0.72 * Math.pow(c01((v - 0.1) / 0.62), 0.8) : 0.84 * Math.sqrt(c01(1 - Math.pow((v - 0.72) / 0.26, 2)))) : v < 0.45 ? 0.82 : 0.5 * Math.sqrt(c01(1 - Math.pow((v - 0.6) / 0.38, 2)));
    const blando = 0.06 + 0.22 * v, cuerpo = v > 0.08 && v < 0.99 ? suave((ancho - u) / blando + 0.5) * (1 - 0.45 * v) : 0;
    return [0, Math.max(cuerpo, 0.9 * suave(pie * 1.6))];
  }, false);
}
