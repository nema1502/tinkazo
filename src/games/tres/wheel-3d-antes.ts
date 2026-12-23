import type { Clave } from "../../personajes/clave";
import { enReposo } from "../en-reposo";
import { prepararPersonas } from "../pixi/toborochi-personas";
import type { Nivel3D } from "./calidad";
import { guardarMoldes, moldear, type Distancia } from "./gente/gente";
import { sinAzarDeTres } from "./ids";
import { DE_CERCA, esJusto } from "./wheel-3d-gente";
import { quienesSeVen } from "./wheel-3d-plano";

/**
 * Lo que la ruleta en 3D puede tener hecho antes de empezar. Moldear a la gente era lo que más tardaba entre la cuenta y el show, con la sala
 * mirando una pantalla quieta. Se hace en los ratos libres de la espera, con la lista ya cerrada y de a una pieza: quién gana no hace falta ni
 * se sabe todavía. Si no llegó a terminar, el show hace lo que falta.
 */

/** Cuánto aguantan los moldes después de que el show se cierra, en milisegundos: para el premio que sigue y para verlo de nuevo. */
export const AGUANTAN = 60_000;
/** Cuánto se trabaja seguido, en milisegundos: menos que un cuadro. */
const SEGUIDO = 8;

/** Con qué detalles puede hacer falta la gente. Primero, el que no puede faltar. */
export function detallesDeAntes(cuantas: number, nivel: Nivel3D): readonly Distancia[] {
  if (esJusto(nivel)) return ["muylejos"];
  if (cuantas > DE_CERCA) return ["muylejos", "lejos"];
  return nivel === "alta" ? ["lejos", "cerca"] : ["lejos"];
}

let ahora: { readonly de: string; sigue: boolean; soltar(): void } | null = null;

/** Moldea a quienes van a las gradas, en los ratos libres. Si ya está en eso no hace nada, y con otra lista deja la de antes. */
export function adelantarRuleta(nombres: readonly string[], nivel: Nivel3D): void {
  const de = `${nivel}\n${nombres.join("\n")}`;
  if (nombres.length < 2 || (ahora?.de === de && ahora.sigue)) return;
  const antes = ahora, esta = { de, sigue: true, soltar: guardarMoldes() };
  ahora = esta;
  // Recién ahora se sueltan los de antes: lo que se repite entre las dos listas se queda.
  if (antes) {
    antes.sigue = false;
    antes.soltar();
  }
  prepararPersonas(nombres, (claves) => {
    const van = quienesSeVen(nombres.length).map((l) => claves[l.persona]).filter((c): c is Clave => !!c);
    const pasos = (function* () {
      for (const d of detallesDeAntes(van.length, nivel)) yield* moldear(van, d);
    })();
    const seguir = (): void => {
      try {
        for (const desde = performance.now(); performance.now() - desde < SEGUIDO; ) if (!esta.sigue || sinAzarDeTres(() => pasos.next()).done) return;
        enReposo(seguir);
      } catch (e) {
        // El show lo hace cuando arranca.
        console.warn("[3d] la gente de la ruleta no se moldeó antes", e);
      }
    };
    enReposo(seguir);
  });
}

/** Empieza el show: lo que falte lo hace la plaza al armarse. Devuelve cómo soltar lo adelantado cuando se cierra. */
export function usarLoAdelantado(): () => void {
  const esta = ahora;
  if (esta) esta.sigue = false;
  return () => {
    if (!esta) return;
    setTimeout(() => {
      esta.soltar();
      if (ahora === esta) ahora = null;
    }, AGUANTAN);
  };
}
