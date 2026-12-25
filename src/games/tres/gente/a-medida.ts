/**
 * Personajes hechos a medida: a unos pocos nombres les toca un muñeco elegido a mano, y no el que sale solo. Se arma con las mismas
 * piezas que los demás y con las de `a-medida-piezas.ts`, que no le tocan a nadie por sorteo y bajan aparte, solo cuando una de estas
 * personas está en la lista.
 *
 * El nombre no está escrito acá: se guarda su marca, el número que da `semilla("a medida " + nombre)`. La marca evita que se
 * lea, pero no es un secreto. Por eso acá no se cuenta nada de nadie: ni de dónde sale su muñeco ni a quién se parece.
 */
import { SEPARADOR, VESTIDOR, type Clave } from "../../../personajes/clave";
import { elegir, type Eleccion } from "../../../personajes/motor";
import { semilla } from "../../../personajes/semilla";
import type { Craneo } from "./cabeza";
import type { TINTA } from "./cosas";
import type { Taller } from "./malla";

/** Las piezas de un muñeco: las de la lista, y lo que su cara y su cuello llevan de más. */
export interface Muneco extends Omit<Eleccion, "suelto"> {
  readonly suelto: string;
  readonly suma: string;
  /** Si está hecho a medida. */
  readonly hecho: boolean;
  /** Cómo se mueve al ganar, si eligió (`festejos.ts`). */
  readonly festejo?: string;
  /** Las medias y los zapatos, si eligió unos que no son los de todos. */
  readonly pies?: string;
  /** Si lleva alguna de las piezas que bajan aparte (`ropero-piezas.ts`), y de qué color va lo que tenga de Stellar. */
  readonly nuevo?: boolean;
  readonly stellar?: string;
}
export interface AMedida {
  readonly piezas: Partial<Omit<Muneco, "hecho">>;
  /** Los colores que cambian, por su lugar en la paleta. Quien gana va en dorado igual que todos. */
  readonly colores: Readonly<Partial<Record<keyof typeof TINTA, string>>>;
}

export const HECHOS: Readonly<Record<number, AMedida>> = {
  2327803981: {
    piezas: { cabeza: "redonda", pelo: "ondas hebilla", suelto: "ondulado", tonoPelo: "oscuro", cara: "alegre", cuerpo: "remera vestido", tonoCuerpo: "claro", detalle: "nada", pose: "ladeada", lado: "izquierda", suma: "serena labios pestañas aro cadenita" },
    colores: {
      piel: "#eab08c", pielSombra: "#c08063", rubor: "#ee8674", gorro: "#4a3430", gorro2: "#382522", pelo: "#1d1518", peloSombra: "#0d080a", peloClaro: "#453536", lengua: "#c2484c", destello: "#b0683c",
      ropa: "#d3222f", ropaSombra: "#8e1022", ropa2: "#b3142a", cosa: "#ffc04a", cosa2: "#7b4a26",
      pantalon: "#8e1022", zapato: "#2a1d24", suela: "#fff3e2",
    },
  },
  4029414295: {
    piezas: { cabeza: "redonda", pelo: "trenzas rodetes", suelto: "nada", tonoPelo: "oscuro", cara: "radiante", cuerpo: "remera perlitas", tonoCuerpo: "claro", detalle: "nada", pose: "atenta", lado: "izquierda", suma: "labios pestañas pecas aritos" },
    colores: {
      piel: "#e9a47e", pielSombra: "#bd7655", rubor: "#ee8674", gorro: "#12806c", gorro2: "#0d6455", pelo: "#2c1f1d", peloSombra: "#150d0c", peloClaro: "#4b3129", lengua: "#b5344f", destello: "#8a5433",
      ropa: "#0aa583", ropaSombra: "#06604c", ropa2: "#078a6d", ropa3: "#86b545", cosa: "#f0b83c", cosa2: "#7d4630",
      pantalon: "#07907a", zapato: "#ffffff", suela: "#fff3e2",
    },
  },
  2049646261: {
    piezas: { cabeza: "suave", pelo: "ondas flequillo", suelto: "largo", tonoPelo: "oscuro", cara: "firme", cuerpo: "remera flores vestido", tonoCuerpo: "claro", detalle: "nada", pose: "ladeada", lado: "izquierda", suma: "serena labios llenos pestañas cejas delineado" },
    colores: {
      piel: "#f8cfb6", pielSombra: "#d49c83", rubor: "#ee8392", gorro: "#ff8433", gorro2: "#ec3f5c", pelo: "#2e1d19", peloSombra: "#7a1220", peloClaro: "#271713", lengua: "#d01f36", destello: "#7a4a30",
      ropa: "#fffaf2", ropaSombra: "#d8cbc6", ropa2: "#f7e9e2", ropa3: "#4f8f55", cosa: "#ffc83d", cosa2: "#4a83c9",
      pantalon: "#43291f", zapato: "#d8343f", suela: "#fff3e2",
    },
  },
};

/** Otras marcas que llevan a uno de los de arriba: el mismo muñeco, sin copiar sus piezas. */
const TAMBIEN: Readonly<Record<number, number>> = { 2566209153: 2327803981, 1697055842: 4029414295 };

export const aMedida = (clave: Clave): AMedida | undefined => {
  const marca = semilla(`a medida ${clave.split(SEPARADOR)[0]}`);
  return HECHOS[TAMBIEN[marca] ?? marca];
};

/** Con qué ropa va alguien en un juego que viste a todos: cambia lo que lleva puesto, y nunca su cara ni sus lentes. */
export type Vestuario = (p: Muneco) => Muneco;

/** Las piezas de alguien. Las pestañas largas van solo cuando el nombre se lee de mujer sin dudas, igual que el pelo largo. */
export function elegirMuneco(clave: Clave, vestuario?: Vestuario): Muneco {
  // Con lo elegido puesto, las piezas de abajo son las de su nombre, o las que le tocaron en su lista: lo que no tocó queda como estaba.
  const [sola, vuelta, puesto] = clave.split(SEPARADOR), p = elegir(puesto ? ([sola, vuelta].join(SEPARADOR) as Clave) : clave), suyo = aMedida(clave);
  // Lo que alguien eligió va encima de todo, también de lo hecho a medida. La ropa de un juego que viste a todos, encima de eso.
  const m = VESTIDOR.viste<Muneco>({ ...p, suma: p.suelto === "largo" || p.pelo === "trenzas" ? "pestañas" : "", ...suyo?.piezas, hecho: !!suyo }, clave);
  return vestuario ? vestuario(m) : m;
}

/** Las formas que solo llevan ellos. Hasta que llegan, el muñeco sale con la pieza de la lista que más se le parece y con sus colores. */
export interface PiezasAMedida {
  /** Lo que va sobre el pelo. */
  readonly pelo: Readonly<Record<string, (t: Taller, s: Craneo) => void>>;
  readonly ropas: Readonly<Record<string, (t: Taller) => void>>;
  readonly adornarCabeza: (t: Taller, s: Craneo, suma: string) => void;
  readonly cadenita: (t: Taller) => void;
}
let llegaron: PiezasAMedida | undefined;
export const suyas = (): PiezasAMedida | undefined => llegaron;
/** Las trae. Sin red no llegan, y nadie se queda sin su muñeco. */
export const traerlas = async (): Promise<boolean> => {
  try {
    llegaron = await import("./a-medida-piezas");
  } catch {
    // Queda como estaba.
  }
  return !!llegaron;
};

/** Las piezas del vestidor que bajan aparte. En su nombre, la primera palabra es la de la lista que más se le parece: con esa sale mientras no llegan. */
type DelRopero = typeof import("./ropero-piezas");
let delRopero: DelRopero | undefined;
export const nuevas = (): DelRopero | undefined => delRopero;
/** Una prenda de esas, si está. Las que llevan logo esperan a su dibujo: mientras tanto va la que más se les parece, y nunca una con el parche vacío. */
export const suyaNueva = (de: "gorros" | "ropas" | "detalles", cual: string): ((t: Taller) => void) | undefined => (cual.endsWith("stellar") && !delRopero?.hayLogos() ? undefined : delRopero?.[de][cual]);
/** Si a alguien todavía no le llegaron todas sus formas. */
export const leFalta = (p: Muneco): boolean => (p.hecho && !llegaron) || (!!p.nuevo && !(delRopero && (!p.stellar || delRopero.hayLogos())));
/** Trae lo que les falte a estas personas, y dice si a alguna ya le llegó todo. */
export const traerLasDe = async (quienes: readonly Muneco[]): Promise<boolean> => {
  const van = quienes.filter(leFalta);
  if (van.some((p) => p.hecho)) await traerlas();
  if (van.some((p) => p.nuevo)) try {
    delRopero = await import("./ropero-piezas");
    if (van.some((p) => p.stellar)) await delRopero.traerLogos();
  } catch {
    // Sin red siguen con las parecidas.
  }
  return van.some((p) => !leFalta(p));
};
