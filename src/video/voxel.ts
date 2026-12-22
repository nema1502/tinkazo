/**
 * De un dibujo en cuadritos a un cuerpo en 3D: cada cuadrito es un bloque, y cada tono sale un poco más o un poco menos que el de al
 * lado. Son las mismas figuras y los mismos premios de la herramienta, con volumen.
 */

import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import type { Clave } from "../personajes/clave";
import { grilla, LUGAR, medidas, type Momento, type Nivel } from "../personajes/figuras";
import { TONOS, type Tonos } from "../personajes/tonos";
import { PALETA, type Dibujo } from "../premios-vivos/dibujos";
import { LADO, renglones } from "../premios-vivos/grilla";

/** Un bloque: su color y cuánto sale del frente, en cuadritos. */
export interface Bloque {
  readonly color: string;
  readonly sale: number;
}
export interface Celdas {
  readonly ancho: number;
  readonly alto: number;
  en(x: number, y: number): Bloque | null;
}

/** El borde de tinta que rodea todo dibujo, más hundido que el dibujo. */
const TINTA = "#171126";
/** Cuánta luz le queda a cada costado, contra el frente. */
const LADOS = { derecha: 0.7, izquierda: 0.62, arriba: 1.05, abajo: 0.42 };

/** Los bloques ya puestos en su lugar, fila por fila. */
interface Tablero {
  readonly ancho: number;
  readonly alto: number;
  readonly de: readonly (Bloque | null)[];
}

/** El dibujo tal cual o, con `hundido`, con cada cuadrito partido en dos y medio cuadrito de tinta alrededor. */
function tablero(d: Celdas, hundido: number | null): Tablero {
  const suyos = Array.from({ length: d.ancho * d.alto }, (_, i) => d.en(i % d.ancho, Math.floor(i / d.ancho)));
  if (hundido === null) return { ancho: d.ancho, alto: d.alto, de: suyos };
  const ancho = d.ancho * 2 + 2, alto = d.alto * 2 + 2, de: (Bloque | null)[] = new Array<Bloque | null>(ancho * alto).fill(null), tinta: Bloque = { color: TINTA, sale: -hundido };
  // Primero la tinta, un poco más grande, y encima el dibujo.
  for (const capa of [1, 0]) suyos.forEach((b, i) => {
    if (!b) return;
    const x = (i % d.ancho) * 2 + 1, y = Math.floor(i / d.ancho) * 2 + 1;
    for (let j = y - capa; j < y + 2 + capa; j++) for (let k = x - capa; k < x + 2 + capa; k++) de[j * ancho + k] = capa ? tinta : b;
  });
  return { ancho, alto, de };
}

/** Las caras de los bloques que se ven. Con `espalda`, atrás va lisa de ese color, y sin decirlo se ve el mismo dibujo. Mide un cuadrito por unidad, apoyado en el piso, centrado, con el frente hacia +z. */
export function cuerpo(dibujo: Celdas, fondo: number, { borde = true, espalda }: { readonly borde?: boolean; readonly espalda?: string } = {}): BufferGeometry {
  const d = tablero(dibujo, borde ? fondo * 0.45 : null), en = (x: number, y: number): Bloque | null => (x < 0 || x >= d.ancho ? null : d.de[y * d.ancho + x] ?? null), e = borde ? 0.5 : 1, x0 = -(d.ancho * e) / 2, y0 = (d.alto - (borde ? 1 : 0)) * e;
  const pos: number[] = [], nor: number[] = [], col: number[] = [], tinta = new Color(), memo = new Map<string, readonly [number, number, number]>();
  const rgb = (c: string): readonly [number, number, number] => {
    const hay = memo.get(c);
    if (hay) return hay;
    tinta.set(c);
    const v = [tinta.r, tinta.g, tinta.b] as const;
    memo.set(c, v);
    return v;
  };
  /** Un cuadrado, con sus cuatro puntas en contra del reloj visto de afuera. */
  const cara = (p: readonly (readonly [number, number, number])[], n: readonly [number, number, number], c: string, luz: number): void => {
    const [r, g, b] = rgb(c);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const q = p[i] as readonly [number, number, number];
      pos.push(q[0], q[1], q[2]);
      nor.push(n[0], n[1], n[2]);
      col.push(r * luz, g * luz, b * luz);
    }
  };
  const X = (x: number): number => x0 + x * e, Y = (y: number): number => y0 - y * e, frente = (b: Bloque): number => fondo / 2 + b.sale, atras = -fondo / 2;
  for (let y = 0; y < d.alto; y++) {
    for (let x = 0; x < d.ancho; x++) {
      const b = en(x, y);
      if (!b) continue;
      const z = frente(b), [a, c, arriba, abajo] = [X(x), X(x + 1), Y(y), Math.max(0, Y(y + 1))];
      if (arriba <= 0) continue;
      const vecino = (i: number, j: number): number => {
        const v = en(i, j);
        return v ? frente(v) : atras;
      };
      const der = vecino(x + 1, y), izq = vecino(x - 1, y), sup = vecino(x, y - 1), inf = vecino(x, y + 1);
      if (der < z) cara([[c, abajo, z], [c, abajo, der], [c, arriba, der], [c, arriba, z]], [1, 0, 0], b.color, LADOS.derecha);
      if (izq < z) cara([[a, abajo, izq], [a, abajo, z], [a, arriba, z], [a, arriba, izq]], [-1, 0, 0], b.color, LADOS.izquierda);
      if (sup < z) cara([[a, arriba, z], [c, arriba, z], [c, arriba, sup], [a, arriba, sup]], [0, 1, 0], b.color, LADOS.arriba);
      if (inf < z) cara([[a, abajo, inf], [c, abajo, inf], [c, abajo, z], [a, abajo, z]], [0, -1, 0], b.color, LADOS.abajo);
      // El frente y la espalda van por tramos del mismo color.
      const antes = en(x - 1, y);
      if (antes && antes.color === b.color && antes.sale === b.sale) continue;
      let hasta = x + 1;
      for (let v = en(hasta, y); v && v.color === b.color && v.sale === b.sale; v = en(hasta, y)) hasta++;
      const h = X(hasta);
      cara([[a, abajo, z], [h, abajo, z], [h, arriba, z], [a, arriba, z]], [0, 0, 1], b.color, 1);
      cara([[h, abajo, atras], [a, abajo, atras], [a, arriba, atras], [h, arriba, atras]], [0, 0, -1], b.color === TINTA ? TINTA : espalda ?? b.color, 0.8);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

/** El premio. Los ojos y las líneas van hundidos, y lo claro sale. */
export function cuerpoDelPremio(cual: Dibujo): BufferGeometry {
  const filas = renglones(cual);
  return cuerpo({ ancho: LADO, alto: LADO, en: (x, y) => {
    const letra = filas[y]?.[x] ?? ".";
    if (letra === ".") return null;
    const color = PALETA[(letra === "e" ? "k" : letra) as keyof typeof PALETA];
    return { color, sale: letra === "e" || letra === "k" ? -0.35 : letra === letra.toUpperCase() ? 0 : 0.3 };
  } }, 3);
}

/** Lo que mide de alto un cuerpo de persona, en cuadritos: el mismo en las dos, así la chica y la grande son la misma persona. */
export const ALTO_DE_PERSONA = 54;

/** Una persona, con la cara un poco adelante del cuello y el pelo y la ropa con cuerpo. Mide `ALTO_DE_PERSONA`, más los brazos. */
export function cuerpoDePersona(clave: Clave | null, nivel: Nivel, momento?: Momento, tonos: Tonos = TONOS.oscuro): BufferGeometry {
  const g = grilla(clave, nivel, momento), ancho = g[0]?.length ?? 0, grande = nivel === "grande", u = grande ? 1 : 3;
  const de: readonly (Bloque | null)[] = [null, { color: tonos.principal, sale: 0 }, { color: tonos.detalle, sale: grande ? -1.1 : -0.35 }, { color: tonos.medio, sale: grande ? 1.7 : 0.5 }, { color: tonos.sombra, sale: grande ? -0.3 : -0.1 }];
  const b = cuerpo({ ancho, alto: g.length, en: (x, y) => de[g[y]?.[x] ?? 0] ?? null }, grande ? 13 : 4.4, { espalda: tonos.medio });
  return u === 1 ? b : b.scale(u, u, u);
}

/** Dónde queda el medio de lo que alguien sostiene con las dos manos, y cuánto mide, en cuadritos desde sus pies. */
export const ENTRE_LAS_MANOS = ((): { readonly y: number; readonly lado: number } => {
  const { alto } = medidas("grande", "gana"), l = LUGAR.grande;
  return { y: alto - l.y - l.lado / 2, lado: l.lado };
})();
