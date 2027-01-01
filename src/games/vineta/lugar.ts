import type { Game } from "../../state";

/**
 * Dónde va la viñeta y cuánto mide. Se decide una vez por ronda y por pantalla, y no cambia más: así la vista aprende dónde mirar.
 *
 * Prueba el lugar preferido de ese juego y después los otros, y se queda con el primero que no pisa a quien juega, su nombre, el lugar donde pasa el
 * hecho, el contador, la fila ni el rincón de las fotos de quienes ganan. Si ninguno está libre, achica. Si ni así, ahí no hay viñeta. Puro.
 */

export interface Caja { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

/** `apilada`: el nombre abajo del marco. `acostada`: al lado, de borde a borde, en el lugar del relator de un celular parado. */
export type Forma = "apilada" | "acostada";

export interface LugarDeVineta {
  readonly forma: Forma;
  /** Lo que mide la cara: de acá salen todas las demás medidas. */
  readonly cara: number;
  /** El marco, que es lo que se ve por dentro: su centro y su tamaño. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** El centro de la placa del nombre, el ancho que tiene y el tamaño de su letra. */
  readonly nombre: { readonly x: number; readonly y: number; readonly ancho: number; readonly letra: number };
  /** El globo con lo que le pasa: su centro y su radio. */
  readonly globo: { readonly x: number; readonly y: number; readonly r: number };
  /** Todo lo que ocupa: ahí adentro no se escribe ningún nombre de la escena. */
  readonly caja: Caja;
}

export interface PedidoDeLugar {
  readonly juego: Game;
  readonly w: number;
  readonly h: number;
  readonly retrato: boolean;
  /** Dónde termina lo de arriba y dónde empieza lo que se le reserva al relator. */
  readonly top: number;
  readonly piso: number;
  /** Quienes juegan, con sus nombres, y el lugar donde pasa el hecho. */
  readonly gente: readonly Caja[];
  readonly hecho?: Caja | null;
  readonly contador: readonly Caja[];
  readonly fila?: Caja | null;
  /** Lo más chica que puede ser una letra que se lee. */
  readonly letra: number;
}

/** Contra la cara: el marco, el globo, y lo que se corre la placa. */
const MARCO = { w: 2.1, h: 1.7 } as const, GLOBO = 0.36, SEPARA = 0.07;
/** La letra del nombre contra la cara, y el alto que se le reserva, en letras: entra también uno largo en dos renglones más chicos. */
const LETRA = 0.277, RENGLON = 1.75;
/** Al lado del marco hay más ancho para el nombre: ahí su letra es más grande, hasta un tope en píxeles. */
const AL_LADO = { letra: 0.36, tope: 34 } as const;
/** Contra el alto de la pantalla: la cara entera y achicada, y todo junto. Contra el ancho, todo junto. */
const ANCHA = { cara: 0.16, minima: 0.1, alto: 0.36, ancho: 0.26 } as const;
const PARADA = { ancho: 0.92, alto: 0.17, minima: 64, bajaDelPiso: 112, celular: 520 } as const;
/**
 * En el lugar del relator la cara nunca mide menos que esta parte de lo que le toca: en una tableta o en una pantalla grande parada ese lugar queda chico,
 * y ahí va arriba a la izquierda. `arriba`: lo que mide ahí la cara contra el ancho y contra el alto de la pantalla, con el marco más chico.
 */
const EN_EL_RELATOR = 0.6, ARRIBA = { ancho: 0.18, alto: 0.1, marco: { w: 1.7, h: 1.5 } } as const;
/** El rincón de arriba a la derecha es de las fotos de quienes ganan: tres, de 13 % del alto cada una, o de 56 px en un celular parado. */
export const rinconDeLasFotos = (w: number, h: number, retrato: boolean, top: number): Caja => {
  const lado = retrato ? 56 : 0.13 * h;
  return { x0: w - 3.3 * lado, x1: w, y0: 0, y1: top + 1.1 * lado };
};

type Punto = "derecha" | "izquierda" | "abajo a la derecha" | "abajo a la izquierda" | "arriba a la izquierda";
const PREFERIDO: Partial<Record<Game, Punto>> = {
  race: "derecha", salar: "derecha", guajojo: "izquierda", bolillas: "izquierda", toborochi: "abajo a la derecha", sapo: "izquierda", pinata: "arriba a la izquierda", trompo: "abajo a la izquierda",
};
const OTROS: readonly Punto[] = ["derecha", "izquierda", "abajo a la derecha", "abajo a la izquierda", "arriba a la izquierda"];

const choca = (a: Caja, b: Caja): boolean => a.x0 < b.x1 - 0.5 && a.x1 > b.x0 + 0.5 && a.y0 < b.y1 - 0.5 && a.y1 > b.y0 + 0.5;

type Marco = { readonly w: number; readonly h: number };
/** Cuánto mide todo junto con una cara de `a`. */
function apilada(a: number, letra: number, marco: Marco = MARCO): { ancho: number; alto: number; L: number } {
  const L = Math.max(letra, LETRA * a);
  return { ancho: (marco.w + GLOBO) * a, alto: (marco.h + SEPARA) * a + RENGLON * L, L };
}

/** La viñeta apilada con su esquina de arriba a la izquierda en (x0, y0). */
function ponerApilada(a: number, x0: number, y0: number, letra: number, marco: Marco = MARCO): LugarDeVineta {
  const { ancho, alto, L } = apilada(a, letra, marco), w = marco.w * a, h = marco.h * a, x = x0 + w / 2, y = y0 + h / 2;
  return {
    forma: "apilada", cara: a, x, y, w, h, nombre: { x: x0 + ancho / 2, y: y0 + h + SEPARA * a + (RENGLON * L) / 2, ancho, letra: L },
    globo: { x: x0 + w, y: y0 + 0.5 * a, r: GLOBO * a }, caja: { x0, y0, x1: x0 + ancho, y1: y0 + alto },
  };
}

export function lugarDeVineta(p: PedidoDeLugar): LugarDeVineta | null {
  const { w, h } = p, aire = 0.012 * Math.max(w, h), duras: Caja[] = [...p.gente, ...p.contador, ...(p.hecho ? [p.hecho] : []), ...(p.fila ? [p.fila] : []), rinconDeLasFotos(w, h, p.retrato, p.top)];
  const libre = (l: LugarDeVineta): boolean => l.caja.x0 >= -0.5 && l.caja.y0 >= p.top - 0.5 && l.caja.x1 <= w + 0.5 && l.caja.y1 <= h + 0.5 && !duras.some((c) => choca(l.caja, c));
  if (p.retrato) {
    // En el lugar del relator, que mientras tanto se guarda: el marco a la izquierda y el nombre al lado.
    const x0 = ((1 - PARADA.ancho) / 2) * w, x1 = w - x0, y1 = Math.min(h - 6, p.piso + PARADA.bajaDelPiso), entera = Math.min((PARADA.alto * h) / MARCO.h, 0.24 * w);
    const entran = (de: number, minima: number): number[] => [1, 0.92, 0.84, 0.76, 0].map((k) => Math.max(minima, k * de));
    const alLado = (): LugarDeVineta | null => {
      for (const a of entran(entera, Math.max(PARADA.minima, EN_EL_RELATOR * entera))) {
        const mw = MARCO.w * a, mh = MARCO.h * a, y0 = y1 - mh, desde = x0 + mw + (GLOBO + 0.1) * a, L = Math.max(p.letra, Math.min(AL_LADO.tope, AL_LADO.letra * a));
        const l: LugarDeVineta = {
          forma: "acostada", cara: a, x: x0 + mw / 2, y: y0 + mh / 2, w: mw, h: mh, nombre: { x: (desde + x1) / 2, y: y0 + 0.62 * mh, ancho: x1 - desde, letra: L },
          globo: { x: x0 + mw, y: y0 + 0.42 * a, r: GLOBO * a }, caja: { x0, y0, x1, y1 },
        };
        if (libre(l)) return l;
      }
      return null;
    };
    const arriba = (): LugarDeVineta | null => {
      const y0 = Math.max(p.top, ...p.contador.map((c) => c.y1), p.fila?.y1 ?? 0) + 4, cara = Math.min(ARRIBA.ancho * w, ARRIBA.alto * h);
      for (const a of entran(cara, Math.max(PARADA.minima, EN_EL_RELATOR * cara))) {
        const l = ponerApilada(a, x0, y0, p.letra, ARRIBA.marco);
        if (l.caja.y1 - l.caja.y0 <= 0.4 * h && libre(l)) return l;
      }
      return null;
    };
    const abajo = alLado(), otra = w > PARADA.celular ? arriba() : null;
    // En una tableta, con la barra del sistema abajo, en el lugar del relator entra una cara chica: gana donde se la ve más grande.
    return abajo && otra ? (otra.cara > abajo.cara + 0.5 ? otra : abajo) : (abajo ?? otra ?? arriba());
  }
  const lados: readonly Punto[] = [...new Set([PREFERIDO[p.juego] ?? "derecha", ...OTROS])];
  // Lo más grande que entra en lo que le toca, contando el renglón del nombre.
  const tope = Math.min(ANCHA.cara * h, (ANCHA.ancho * w) / (MARCO.w + GLOBO), (ANCHA.alto * h - RENGLON * p.letra) / (MARCO.h + SEPARA), (ANCHA.alto * h) / (MARCO.h + SEPARA + RENGLON * LETRA));
  for (let k = 1; k * tope >= Math.min(tope, ANCHA.minima * h) - 1e-6; k -= 0.05) {
    const a = k * tope, { ancho, alto } = apilada(a, p.letra);
    for (const donde of lados) {
      const izq = donde.includes("izquierda"), x0 = izq ? 2 * aire : w - ancho - 2 * aire;
      const arriba = Math.max(p.top, ...[...p.contador, ...(p.fila ? [p.fila] : [])].filter((c) => c.x0 < x0 + ancho && c.x1 > x0).map((c) => c.y1)) + aire;
      const y0 = donde.startsWith("abajo") ? p.piso - alto : donde.startsWith("arriba") ? arriba : Math.min(p.piso - alto, 0.52 * h - alto / 2);
      const l = ponerApilada(a, x0, y0, p.letra);
      if (libre(l)) return l;
    }
    // En ninguno de los cinco: contra un costado, a la altura que quede libre.
    for (const x0 of (PREFERIDO[p.juego] ?? "derecha").includes("izquierda") ? [2 * aire, w - ancho - 2 * aire] : [w - ancho - 2 * aire, 2 * aire])
      for (let y0 = p.piso - alto; y0 >= p.top; y0 -= aire) {
        const l = ponerApilada(a, x0, y0, p.letra);
        if (libre(l)) return l;
      }
  }
  return null;
}
