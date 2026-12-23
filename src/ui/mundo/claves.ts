import { paraMostrar } from "../../equipos/etiquetas";
import { modesVisible } from "../../modos/bandera";
import { contar, nombreDePersona } from "../../participaciones";
import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLista } from "../../personajes/lista";

/**
 * Hasta cuántas personas se cuida que no haya dos iguales: hace falta mirar la lista entera, y con miles cada nombre que entra se
 * hacía esperar. Con más, dos iguales no se notan y cada quien tiene la figura de su nombre.
 */
const SIN_REPETIR = 300;
export const clavesSinGuardar = (nombres: readonly string[]): (Clave | null)[] => (nombres.length > SIN_REPETIR ? nombres.map((n) => clave(n)) : clavesDeLista(nombres));

let guardadas: { nombres: readonly string[]; claves: readonly (Clave | null)[] } = { nombres: [], claves: [] };

/**
 * El dibujo de cada persona, el mismo en el mundo y en el show (#773). Se arma una vez, al cargar la lista: cuando se toca Sortear,
 * el show encuentra lo que el mundo ya tenía y no trabaja en ese momento.
 */
export function clavesDeLaGente(nombres: readonly string[]): readonly (Clave | null)[] {
  if (guardadas.nombres.length !== nombres.length || nombres.some((n, i) => n !== guardadas.nombres[i])) guardadas = { nombres: [...nombres], claves: clavesSinGuardar(nombres) };
  return guardadas.claves;
}

/** La persona de cada línea, sin el número de cada vez, y todas sin repetir, en el orden de la lista. */
export function quienesSon(nombres: readonly string[], porPersona = modesVisible()): { persona: (linea: string) => string; todos: string[] } {
  const varias = porPersona && contar(nombres, true).personas !== nombres.length;
  const persona = (n: string): string => (varias ? nombreDePersona(n) : n);
  return { persona, todos: [...new Set(nombres.map(persona))] };
}

/** El dibujo de algunas líneas de una lista sellada: el mismo que tuvo cada persona en el show. No toca lo que el mundo ya tiene armado. */
export function clavesEnSuLista(lista: readonly string[], lineas: readonly string[]): (Clave | null)[] {
  const dicen = paraMostrar(lista), { persona, todos } = quienesSon(dicen), claves = clavesSinGuardar(todos);
  return lineas.map((l) => {
    const quien = persona(dicen[lista.indexOf(l)] ?? l), i = todos.indexOf(quien);
    return i < 0 ? clave(quien) : (claves[i] ?? null);
  });
}
