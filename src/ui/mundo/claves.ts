import { modesVisible } from "../../modos/bandera";
import { contar, nombreDePersona } from "../../participaciones";
import type { Clave } from "../../personajes/clave";
import { clavesParaVer } from "../../personajes/lista";

export const clavesSinGuardar: (nombres: readonly string[]) => (Clave | null)[] = clavesParaVer;

let guardadas: { nombres: readonly string[]; claves: readonly (Clave | null)[] } = { nombres: [], claves: [] };

/**
 * El dibujo de cada persona, el mismo en el mundo y en el show (#773). Se arma una vez, al cargar la lista: cuando se toca Sortear,
 * el show encuentra lo que el mundo ya tenía y no trabaja en ese momento.
 */
export function clavesDeLaGente(nombres: readonly string[]): readonly (Clave | null)[] {
  if (guardadas.nombres.length !== nombres.length || nombres.some((n, i) => n !== guardadas.nombres[i])) guardadas = { nombres: [...nombres], claves: clavesSinGuardar(nombres) };
  return guardadas.claves;
}

/** De una lista con sus líneas tal cual: quién es cada línea y quiénes son, una vez cada uno. */
export interface PersonasDeLaLista { persona(linea: string): string; readonly unicos: readonly string[] }

/** Con varias participaciones, las líneas de una persona son la misma: así tiene una sola figura en la lista, en el show y arriba de cada llama. */
export function personasDe(lineas: readonly string[], porPersona = modesVisible()): PersonasDeLaLista {
  const varias = porPersona && contar(lineas, true).personas !== lineas.length;
  const persona = (n: string): string => (varias ? nombreDePersona(n) : n);
  return { persona, unicos: [...new Set(lineas.map(persona))] };
}

/** La figura de cada línea de la lista, en su orden. */
export function clavesPorLinea(lineas: readonly string[], porPersona = modesVisible()): (Clave | null)[] {
  const { persona, unicos } = personasDe(lineas, porPersona), claves = clavesSinGuardar(unicos), de = new Map(unicos.map((n, i) => [n, claves[i] ?? null]));
  return lineas.map((n) => de.get(persona(n)) ?? null);
}
