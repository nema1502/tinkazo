/**
 * La cabeza: el cráneo, las orejas, los lentes y la cara. La cara es la de la lista, celda por celda y con sus mismos dibujos, en
 * relieve sobre el vinilo. Es lo que hace que alguien se encuentre sin leer su nombre.
 */
import { CARAS } from "../../../personajes/dibujos";
import { celdas } from "../../../personajes/motor";
import { trazos } from "../../../personajes/piezas";
import { HUESO, TINTA } from "./cosas";
import { alFrente, bulto, enAltura, LADOS, pot, suave, TAU, tramo, tubo, type Forma, type P3, type Reparto, type Silueta, type Taller } from "./malla";

/** El cráneo de la cabeza, con el cero en su centro. `giro` va de -90 a 90 grados y dice a qué altura cae. */
export interface Craneo extends Silueta {
  readonly altura: (giro: number) => number;
  readonly giro: (y: number) => number;
}
const ARRIBA = 12.8, M = 2.4;
/** A qué altura está el centro del cráneo cuando la persona está parada. */
export const CENTRO = 43;
/** Lo que cuelga de la cabeza se queda un poco atrás cuando se mueve: el pelo largo, las trenzas, los cordones. */
export const cuelga = (p: P3): Reparto => [HUESO.cabeza, HUESO.pelo, suave(CENTRO + 2, CENTRO - 13, p[1])];

/** El cráneo de cada una de las cuatro cabezas de la lista: lo que cambia es el mentón. */
export function craneo(cabeza: string): Craneo {
  const abajo = cabeza === "larga" ? 14.6 : 13.2, m = cabeza === "recta" ? 3.7 : cabeza === "redonda" ? 3 : cabeza === "larga" ? 2.45 : 2.65;
  const cachete = cabeza === "redonda" ? 0.07 : 0.03;
  return {
    vuelta: 0.86,
    en(y) {
      const t = Math.min(1, y < 0 ? -y / abajo : y / ARRIBA), k = y < 0 ? m : M, r = (1 - t ** k) ** (1 / k) * (1 + cachete * Math.exp(-(((y + 5) / 4.5) ** 2)));
      return [13 * r, 11.9 * r, 0];
    },
    altura: (g) => (g < 0 ? abajo * pot(Math.sin(g), 2 / m) : ARRIBA * pot(Math.sin(g), 2 / M)),
    giro: (y) => (y < 0 ? -Math.asin(Math.min(1, -y / abajo) ** (m / 2)) : Math.asin(Math.min(1, y / ARRIBA) ** (M / 2))),
  };
}
/** La vuelta entera del cráneo, de abajo a arriba. */
const entero = (s: Craneo): Forma => (u, v) => enAltura(s, u, s.altura((v - 0.5) * Math.PI));

/** Dónde cae una celda del dibujo grande sobre la cara. El medio de la cara está en la columna 20,4. */
const enLaCara = (s: Silueta, sube: number): ((x: number, y: number) => P3) => (x, y) => {
  const X = x - 20.4, Y = sube - y;
  return [X, Y, alFrente(s, X, Y)];
};
const OJOS = 18.7, BOCA = 19.4;

/** Las celdas de un rasgo, con el color que lleva cada una. */
function rasgo(grupo: string, cual: string | undefined): Map<number, number> {
  // La de un bostezo no está en la lista, donde nadie bosteza: un cuadrado sin puntas, con la lengua adentro.
  if (cual === "redonda") return new Map(Array.from({ length: 30 }, (_, i): [number, number] => [(24 + ((i / 6) | 0)) * 48 + 17 + (i % 6), i > 18 && i < 23 && i % 6 > 1 ? TINTA.lengua : TINTA.tinta]).filter((_, i) => ![0, 5, 24, 29].includes(i)));
  // La boca triste es la chica dada vuelta: en la lista nadie está triste.
  const triste = cual === "triste", dibujo = celdas(48, trazos(grupo, triste ? "chica" : cual, "grande")), salida = new Map<number, number>();
  for (const [i, tono] of dibujo) {
    const x = i % 48, y = (i / 48) | 0;
    if (grupo === "lentes" && (x > 30 || (tono === 4 && y < 15))) continue;
    // Lo oscuro de una sola fila arriba de los ojos son las cejas: van del color del pelo.
    const ceja = grupo === "ojos" && y < 15 && !dibujo.has(i + 48);
    salida.set(triste ? (53 - y) * 48 + x : i, ceja ? TINTA.peloSombra : tono === 2 ? TINTA.tinta : tono === 4 ? TINTA.blanco : grupo === "bocas" ? TINTA.lengua : TINTA.destello);
  }
  return salida;
}

/**
 * Los gestos de una cara: qué dibujo va en cada hueso, y qué hueso se muestra para cada juego de ojos (los suyos, cerrados y de fiesta)
 * y de boca (la suya, la amplia, la de fiesta, la triste, la redonda y la chica). El que se repite no se moldea dos veces, y de lejos no hay pestañeo.
 */
export function gestos(cara: string, fino: boolean): { readonly piezas: ReadonlyMap<number, string>; readonly ojos: readonly number[]; readonly bocas: readonly number[] } {
  const [ojos, boca, , amplia, festeja, abre] = CARAS[cara] ?? [], piezas = new Map<number, string>();
  const elige = (desde: number, dibujos: readonly (string | undefined)[]): number[] => dibujos.map((d, i) => {
    const igual = dibujos.indexOf(d);
    if (d && igual === i) piezas.set(desde + i, d);
    return desde + igual;
  });
  return { piezas, ojos: elige(HUESO.ojos, [ojos, fino ? ojos && "serenos" : ojos, abre || ojos]), bocas: elige(HUESO.boca, [boca, fino ? amplia : boca, festeja, "triste", "redonda", "chica"]) };
}

/** La cabeza sin pelo: cráneo, orejas, cachetes, nariz, y cada juego de ojos y de boca en su propio hueso, para cambiar de gesto. */
export function moldearCabeza(t: Taller, s: Craneo, cara: string, orejas = true): void {
  t.huesos = HUESO.cabeza;
  t.tinta = TINTA.piel;
  // La coronilla no se moldea: siempre la tapa el pelo o el gorro.
  t.superficie(tramo(entero(s), 0, 1, 0.02, 0.8), 28, 14);
  for (const l of LADOS) {
    if (orejas) t.superficie(bulto([13.1 * l, -1.6, -0.8], [1.7, 3, 2.3]), 9, 6);
    if (orejas && t.fino) {
      t.tinta = TINTA.pielSombra;
      t.superficie(bulto([13.7 * l, -1.5, 0.1], [1.45, 1.7, 1.5]), 7, 4);
    }
    // El rubor se apaga hacia el borde.
    const en = enLaCara(s, 0);
    t.superficie((u, v) => {
      const p = en(20.4 + 8 * l + 2.9 * (1 - v) * Math.sin(TAU * u), 5.5 + 2.3 * (1 - v) * Math.cos(TAU * u));
      return [p[0], p[1], p[2] + 0.16];
    }, 11, [0, 0.7, 1], undefined, [TINTA.piel, TINTA.rubor, TINTA.rubor]);
    t.tinta = TINTA.piel;
  }
  const lentes = CARAS[cara]?.[2];
  if (t.fino) {
    const nariz = celdas(48, trazos("base", "nariz", "grande"));
    t.relieve(new Map([...nariz.keys()].map((i) => [i, TINTA.pielSombra])), enLaCara(s, OJOS), 0.8);
  }
  for (const [hueso, cual] of gestos(cara, t.fino).piezas) {
    t.huesos = hueso;
    const deOjos = hueso < HUESO.boca;
    t.relieve(rasgo(deOjos ? "ojos" : "bocas", cual), enLaCara(s, deOjos ? OJOS : BOCA), deOjos ? 0.55 : 0.4);
  }
  if (lentes) moldearLentes(t, s, lentes);
}

function moldearLentes(t: Taller, s: Craneo, lentes: string): void {
  t.huesos = HUESO.cabeza;
  t.tinta = TINTA.tinta;
  // Son más planos que la cara y quedan un poco afuera: así se ve que son lentes puestos.
  const cara = enLaCara(s, OJOS), medio = alFrente(s, 0, 0);
  t.relieve(rasgo("lentes", lentes), (x, y) => {
    const p = cara(x, y);
    return [p[0], p[1], p[2] + (medio - p[2]) * 0.45];
  }, 1.1, 0.5);
  const alto = lentes === "sol" ? 2.7 : 1.2, r = lentes === "sol" ? 0.95 : 0.62, z = alFrente(s, 10.2, 1);
  for (const l of LADOS) t.superficie(tubo([[9.6 * l, alto, z + 2, r], [12.4 * l, alto, z - 0.6, r], [13.9 * l, alto - 0.2, 1.4, r], [13.6 * l, 0.6, -2, r * 0.8]], 1, 0.05), 5, 5);
}
