import type { Clave } from "../../personajes/clave";
import type { Nivel3D } from "./calidad";
import { crearGente, moldesGuardados, type Distancia, type Gente } from "./gente/gente";
import { enReposo } from "../en-reposo";
import { hash, sinAzarDeTres } from "./ids";

/**
 * Los moldes de la gente del Toborochi, hechos de a poco. Moldear a doce personas de cerca lleva casi un segundo, y a sesenta y
 * cuatro, más de medio aunque sea de lejos: si se hace todo junto al empezar, el juego arranca trabado. Por eso se moldea antes, con
 * la lista ya cerrada y la página quieta (`prepararGente`). Si no hubo tiempo, el mundo lo hace en sus primeros cuadros, unas pocas
 * piezas en cada uno (`Moldes.hacer`), mientras las flores se abren.
 */
export interface Moldes {
  /** Moldea a esas personas hasta hacer unas `tope` piezas nuevas. Dice si ya están todas. */
  hacer(claves: readonly Clave[], d: Distancia, tope?: number): boolean;
  /** Ya no hacen falta. Con el último que los suelta, se van. */
  soltar(): void;
}

/** Quién ya está moldeado y con qué detalle. Vale mientras alguien los tenga. */
const hechos = new Set<string>();
/** Un muñeco que no se dibuja: mientras exista, los moldes de todos quedan guardados. */
let reserva: Gente | null = null, usos = 0;
/** Cuenta armar a alguien aunque sus piezas ya estén: poco, pero no nada. */
const YA_ESTABA = 0.25;

export function tomarMoldes(): Moldes {
  let mio = true;
  usos++;
  return {
    hacer(claves, d, tope = Infinity) {
      let van = 0;
      for (const c of claves) {
        const cual = `${d}|${c}`;
        if (hechos.has(cual)) continue;
        if (van >= tope) return false;
        const antes = moldesGuardados(), uno = sinAzarDeTres(() => crearGente([c], { distancia: d }));
        van += Math.max(YA_ESTABA, moldesGuardados() - antes);
        hechos.add(cual);
        if (reserva) uno.destruir();
        else reserva = uno;
      }
      return true;
    },
    soltar() {
      if (!mio) return;
      mio = false;
      if (--usos) return;
      reserva?.destruir();
      reserva = null;
      hechos.clear();
    },
  };
}

/** Cuántos muñecos se dibujan como mucho, salvo en el equipo más fuerte. Los demás van con su flor sola. */
export const TOPE = 64;
/**
 * Quiénes llevan muñeco, por su lugar en la lista. Con más gente que el tope se eligen mucho antes de saber nada, y los `demas` solo lo
 * llevan en el equipo más fuerte.
 */
export function conMuneco(hay: number, nivel: Nivel3D): { fijos: number[]; demas: number[] } {
  const orden = Array.from({ length: hay }, (_, i) => i).sort((a, b) => hash(a, 71) - hash(b, 71)), enFila = (q: number[]): number[] => q.sort((a, b) => a - b);
  return { fijos: enFila(orden.slice(0, TOPE)), demas: nivel === "alta" ? enFila(orden.slice(TOPE)) : [] };
}

/** Con qué detalles puede hacer falta alguien en cada calidad. Primero el más simple, que es el que no puede faltar. */
const DETALLES: Readonly<Record<Nivel3D, readonly Distancia[]>> = { alta: ["muylejos", "lejos", "cerca"], media: ["muylejos", "lejos"], baja: ["muylejos"], minima: ["muylejos"] };

interface Preparada {
  readonly de: string;
  readonly moldes: Moldes;
  /** Ya no sigue: terminó, cambió la lista o empezó el juego. */
  quieta: boolean;
}
let preparada: Preparada | null = null;

/**
 * Moldea a quienes van a llevar muñeco, una persona por vez y con la página quieta, mientras diga `sigue`. De cerca, solo si entran
 * todos: con más gente se ven así las últimas, y las hace el juego.
 */
export function moldearDeAPoco(moldes: Moldes, claves: readonly Clave[], nivel: Nivel3D, sigue: () => boolean, alFinal: () => void = () => undefined): void {
  const { fijos, demas } = conMuneco(claves.length, nivel), suyas = [...fijos, ...demas].map((i) => claves[i] as Clave);
  const faltan = DETALLES[nivel].filter((d) => d !== "cerca" || claves.length <= TOPE);
  const seguir = (): void => {
    const d = sigue() ? faltan[0] : undefined;
    if (!d) {
      alFinal();
      return;
    }
    if (moldes.hacer(suyas, d, 1)) faltan.shift();
    enReposo(seguir);
  };
  enReposo(seguir);
}

/** Va moldeando a la gente de una lista ya cerrada, una persona por vez y con la página quieta. Otra lista reemplaza a la anterior. */
export function prepararGente(claves: readonly Clave[], nivel: Nivel3D): void {
  const de = `${nivel}|${claves.join("|")}`;
  if (preparada?.de === de) return;
  const vieja = preparada, esta: Preparada = { de, moldes: tomarMoldes(), quieta: false };
  preparada = esta;
  if (vieja) {
    vieja.quieta = true;
    vieja.moldes.soltar();
  }
  moldearDeAPoco(esta.moldes, claves, nivel, () => !esta.quieta);
}

/** Empieza el juego: lo que falte lo hace el mundo en sus cuadros. Devuelve cómo soltar lo preparado cuando el juego se cierra. */
export function usarLoPreparado(): () => void {
  const esta = preparada;
  if (esta) esta.quieta = true;
  return () => {
    esta?.moldes.soltar();
    if (preparada === esta) preparada = null;
  };
}
