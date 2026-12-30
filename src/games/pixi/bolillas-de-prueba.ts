import { writeStory } from "../drama";
import { azarDe, sembrar } from "./kit/azar";
import type { Contexto, Plan } from "./kit/tipos";
import { planBolillas, type Datos } from "./bolillas-plan";
import { TEXTOS } from "./bolillas-textos";

/** El contexto que arma el kit, con un azar sembrado y los textos del juego. Lo comparten las pruebas de Bolillas. */
export function contextoDePrueba(n: number, ganadores: readonly number[], s: number, o: { apurado?: boolean; nombres?: string[]; idioma?: "es" | "en" } = {}): Contexto {
  const rng = sembrar(s * 7919 + 13), ronda = Math.floor(sembrar(s)() * 4294967295).toString(16).padStart(8, "0").repeat(8), idioma = o.idioma ?? "es", textos = TEXTOS[idioma] as Record<string, unknown>;
  return {
    nombres: o.nombres ?? Array.from({ length: n }, (_, i) => `Persona${i}`), ganadores, ronda, rng, idioma, apurado: o.apurado ?? false,
    txt: (clave, ...a) => (typeof textos[clave] === "function" ? (textos[clave] as (...x: unknown[]) => string)(...a) : String(textos[clave])),
    azar: (e) => azarDe(ronda, `bolillas:${e}`), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
}
/** Quiénes ganan `m` premios entre `n`, distintos en cada ronda. */
export const premiosDePrueba = (n: number, m: number, s: number): number[] => Array.from({ length: m }, (_, i) => (s * 5 + i) % n);
/** El plan de una ronda de prueba. */
export const planDePrueba = (n: number, m = 1, s = 1, apurado = false): Plan<Datos> => planBolillas(contextoDePrueba(n, premiosDePrueba(n, m, s), s, { apurado }));
