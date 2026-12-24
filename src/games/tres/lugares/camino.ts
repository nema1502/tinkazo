/**
 * El cerro del camino (#853): lo que se cruza por delante entre un lugar y el que sigue, con su arboleda, su mojón y sus flores. No es de
 * ningún lado, y su luz es la de un día cualquiera, así queda bien entre dos lugares cualesquiera.
 *
 * Sus copas tapan de arriba abajo el borde de cada lugar (`TAPA`): detrás de ellas termina uno y empieza el otro. Su imagen la saca
 * `scripts/camino-a-imagen.mjs`.
 */
import { azar, Maqueta } from "./maqueta";
import { mata } from "./piezas";
import type { Luz } from "./lugares";

/** Lo que mide su caja, de ancho y de alto. */
export const LADO = 120;
/** Las dos columnas donde terminan los lugares, y desde qué fila de arriba tienen que estar tapadas. */
export const TAPA = { columnas: [46, 74], desde: 10 } as const;

export const LUZ_DEL_CAMINO: Luz = { cielo: [0xfff0ea, 1.5], suelo: [0xd0a4b4, 1.3], sol: [0xfff0d2, 2.05], desde: [-80, 85, 100] };

const CERRO = { x: 60, y: -2, z: -26, ancho: 58, alto: 58, fondo: 26, punta: 0.92 } as const;
/** Un punto del cerro, apoyado en su pasto: hacia qué lado da, y a qué altura. */
function enElCerro(a: number, v: number): [number, number, number] {
  const b = (v * Math.PI) / 2, k = Math.cos(b) ** CERRO.punta;
  return [CERRO.x + CERRO.ancho * k * Math.sin(a), CERRO.y + CERRO.alto * Math.sin(b), CERRO.z + CERRO.fondo * k * Math.cos(a)];
}

/** Un árbol de copa redonda, con su tronco torcido. */
function arbol(m: Maqueta, x: number, pie: number, z: number, alto: number, r: number, semilla: number): void {
  const s = azar(semilla), tuerce = s(-3, 3);
  m.de(0x9a6b50, { brillo: 0.6 }).tubo([[x, pie - 3, z, 2.9], [x + tuerce, pie + alto * 0.4, z, 2.1], [x, pie + alto, z, 1.9]], 12, 12, 1, 0.02);
  for (const l of [-1, 1]) m.tubo([[x + tuerce * 0.6, pie + alto * 0.55, z, 1.2], [x + l * r * 0.35, pie + alto * 0.85, z + 1, 1], [x + l * r * 0.5, pie + alto * 1.1, z + 1, 0.8]], 8, 8);
  // La copa: bolas gordas repartidas, más claras arriba.
  for (let i = 0; i < 34; i++) {
    const a = i * 2.39996 + semilla, q = Math.sqrt((i + 0.5) / 34), y = Math.sin(a) * q, t = r * s(0.25, 0.36);
    m.de(y > 0.35 ? 0x7cc98a : y > -0.25 || i % 4 === 0 ? 0x55ad72 : 0x3f8f66, { brillo: 0.5 }).bola([x + Math.cos(a) * q * r * 0.86, pie + alto + r * 0.72 + y * r * 0.78, z + r * 0.62 * (1 - q * q) + s(-1, 2)], [t * 1.08, t, t], 14, 9);
  }
}

export function camino(): Maqueta {
  const m = new Maqueta(), s = azar(9);
  // El cerro, y una loma más baja a cada lado.
  m.de(0x86bd6c, { brillo: 0.06 }).domo([CERRO.x, CERRO.y, CERRO.z], [CERRO.ancho, CERRO.alto, CERRO.fondo], () => 1, CERRO.punta, 60, 26);
  m.de(0x74ae66, { brillo: 0.06 }).domo([30, -3, -4], [30, 24, 12], () => 1, 1, 40, 16).domo([92, -3, -4], [28, 20, 12], () => 1, 1, 40, 16);
  // La arboleda.
  arbol(m, 60, 50, -34, 16, 23, 3);
  arbol(m, 41, 41, -26, 15, 19, 8);
  arbol(m, 80, 42, -26, 14, 19, 14);
  arbol(m, 51, 62, -40, 14, 15, 21);
  arbol(m, 70, 62, -40, 14, 15, 5);
  for (const [x, y, z, r, q] of [[25, 20, 6, 7, 2], [98, 17, 6, 7.5, 6], [112, 3, 6, 6, 3], [9, 3, 6, 6, 7]] as const) mata(m, x, y, z, r, 0x4a9e68, 0x74c684, q, 8);
  // Lo que se ve entre los dos árboles de adelante.
  mata(m, 63, 59, -24, 6.5, 0x3f8f62, 0x5fb47a, 11, 9);
  // El mojón del camino, blanco con su franja.
  const [mx, my, mz] = enElCerro(0.06, 0.42);
  m.de(0xfff3e2, { brillo: 0.6 }).bloque([mx, my + 5, mz], [3.4, 7.4, 2.2], 2, 4).de(0xff5cb3).bloque([mx, my + 8, mz + 0.2], [3.5, 1.4, 2.2], 0.6, 2);
  // Flores apoyadas en el pasto, de a cuatro.
  for (let i = 0; i < 17; i++) {
    const a = s(-1.25, 1.25), v = s(0.3, 0.72);
    if (Math.abs(a) < 0.2 && v > 0.36 && v < 0.6) continue;
    m.de([0xff6fb0, 0xff9a5c, 0xb49cff, 0xfff0dc][i % 4]!, { brillo: 0.6 });
    for (let k = 0; k < 4; k++) m.bola(enElCerro(a + s(-0.07, 0.07), v + s(-0.03, 0.03)), s(0.85, 1.25), 9, 6);
  }
  return m;
}
