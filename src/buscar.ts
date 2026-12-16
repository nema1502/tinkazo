/**
 * Buscarse en una lista.
 *
 * Es la defensa contra el ataque más común: inflar la lista antes de sellar,
 * metiendo a alguien dos veces o dejando afuera a otro. El sello impide
 * cambiarla después, no armarla mal; lo que sí lo descubre es que cada
 * persona se busque. Se busca por palabras y en cualquier orden, sin tildes ni
 * mayúsculas, que es como alguien escribe su nombre apurado en el celular. Y sin
 * los caracteres que no se ven: con uno de esos en el medio, "Ana Quispe"
 * entraba dos veces sin marcarse como repetida (src/invisibles.ts).
 */

import { withoutInvisibles } from "./invisibles";

/** Un nombre como para compararlo: sin invisibles ni tildes, en minúsculas y con un solo espacio. */
export const normalizar = (s: string): string =>
  withoutInvisibles(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Letras que no se descomponen en una letra y una marca, y cómo se leen sin ella. */
const SUELTAS: Record<string, string> = { ø: "o", ł: "l", đ: "d", ð: "d", ı: "i", æ: "ae", œ: "oe", ß: "ss", þ: "th" };
/** Los apóstrofos, rectos o curvos, y la marca hawaiana: se leen como nada ("O'Brien" es "obrien"). */
const APOSTROFOS = /['\u2018\u2019\u201B\u02BB\u02BC\u2032`\u00B4]/g;
/** Todo lo que no es letra, número ni marca de una letra (guiones, puntos, comas, paréntesis): separa palabras. */
const SEPARADORES = /[^\p{L}\p{N}\p{M}]+/gu;
/** Una palabra de letras latinas o números: se busca por su comienzo. Las demás escrituras se buscan como trozo. */
const LATINA = /^[\p{Script=Latin}\p{N}]+$/u;
/** Con cuántas letras una palabra escrita puede estar en el medio de una del nombre y no solo al comienzo. */
const LETRAS_PARA_BUSCAR_ADENTRO = 3;

/** Un texto como para buscar en él: lo que {@link normalizar} saca, más los apóstrofos (nada) y los guiones y puntos (espacio). */
export function claveDeBusqueda(s: string): string {
  return withoutInvisibles(s)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[øłđðıæœßþ]/g, (c) => SUELTAS[c] as string)
    .replace(APOSTROFOS, "")
    .replace(SEPARADORES, " ")
    .trim();
}

/** Las claves ya calculadas: en una lista de 2.000 nombres, cada tecla recalcula solo la de lo escrito. */
const claves = new Map<string, string>();
function claveGuardada(s: string): string {
  let k = claves.get(s);
  if (k === undefined) {
    if (claves.size > 20000) claves.clear();
    k = claveDeBusqueda(s);
    claves.set(s, k);
  }
  return k;
}

/**
 * Lo que se escribió, como una función que dice si un texto lo contiene. Se busca por palabras, en cualquier orden:
 * cada palabra escrita tiene que ser el comienzo de alguna palabra del texto, o estar adentro de una si tiene tres
 * letras o más. Las palabras que no son de letras latinas ni números (otros alfabetos) se buscan como trozo. Las
 * tildes, las mayúsculas, los guiones, los puntos y los apóstrofos no cuentan, y la eñe vale como la ene. Un apodo
 * hecho solo de emojis o de signos no tiene palabras: se busca tal cual. Devuelve `null` si no se escribió nada.
 */
export function filtroDeBusqueda(q: string): ((texto: string) => boolean) | null {
  const palabras = claveDeBusqueda(q).split(" ").filter(Boolean);
  if (!palabras.length) {
    const tal = normalizar(q);
    return tal ? (texto) => normalizar(texto).includes(tal) : null;
  }
  return (texto) => {
    const k = claveGuardada(texto);
    const partes = k.split(" ");
    return palabras.every((p) => {
      if (!LATINA.test(p)) return k.includes(p);
      if (partes.some((x) => x.startsWith(p))) return true;
      return p.length >= LETRAS_PARA_BUSCAR_ADENTRO && partes.some((x) => x.includes(p));
    });
  };
}

/**
 * Dónde aparece algo en la lista: los puestos, desde 1, de los nombres que lo
 * contienen (por palabras, ver {@link filtroDeBusqueda}). Vacío si no se escribió nada.
 */
export function buscar(names: readonly string[], q: string): number[] {
  const coincide = filtroDeBusqueda(q);
  if (!coincide) return [];
  const out: number[] = [];
  names.forEach((n, i) => {
    if (coincide(n)) out.push(i + 1);
  });
  return out;
}

/**
 * Los puestos (desde cero) de los nombres que aparecen más de una vez,
 * comparados sin tildes ni mayúsculas: "Ana Quispe" y "ana quispe" son el
 * mismo nombre escrito dos veces.
 */
export function repetidos(names: readonly string[]): Set<number> {
  const por = new Map<string, number[]>();
  names.forEach((n, i) => {
    const k = normalizar(n);
    por.set(k, [...(por.get(k) ?? []), i]);
  });
  const out = new Set<number>();
  for (const idx of por.values()) if (idx.length > 1) for (const i of idx) out.add(i);
  return out;
}

/**
 * Los nombres que parecen la misma persona escrita distinto ("Ana Quispe" y
 * "ana quispe"): la lista canónica los deja entrar a los dos. De cada grupo,
 * los dos primeros como se escribieron, en el orden de la lista.
 */
export function parecidos(names: readonly string[]): Array<[string, string]> {
  const por = new Map<string, string[]>();
  for (const n of names) {
    const k = normalizar(n);
    por.set(k, [...(por.get(k) ?? []), n]);
  }
  const out: Array<[string, string]> = [];
  for (const g of por.values()) if (g.length > 1) out.push([g[0] as string, g[1] as string]);
  return out;
}

/** Cuántas veces está exactamente ese nombre, comparado sin tildes ni mayúsculas. */
export function vecesExacto(names: readonly string[], nombre: string): number {
  const k = normalizar(nombre);
  return names.filter((n) => normalizar(n) === k).length;
}
