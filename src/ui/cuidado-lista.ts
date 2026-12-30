import { CUENTA, dicenOtraCosa } from "../comas";
import { igualesQuitados } from "./csv";

/**
 * Lo que la lista canónica deja afuera sin decirlo, mirado antes de sellar.
 *
 * La lista canónica toma de cada renglón lo que va antes de la primera coma, descarta lo que tiene un solo carácter y
 * junta lo que es igual (docs/protocolo.md §1). Es normativo y no se toca. Acá se cuenta lo que no va a entrar, para poder
 * decirlo. Por la coma de «Apellido, Nombre» se pregunta aparte (`pregunta-comas.ts`).
 *
 * Todo es puro, sin pantalla: lo usan el cuadro (`participants.ts`) y el Amigo secreto (`turnos.ts`).
 */

const RENGLON = /\r?\n/;

/** Lo que el sello lee de un renglón como nombre. */
const nombreDe = (renglon: string): string => (renglon.split(",")[0] ?? "").trim();

/** Los nombres que se leen del cuadro, uno por renglón y sin juntar los que son iguales. */
export const nombresSinJuntar = (texto: string): string[] =>
  texto.split(RENGLON).map(nombreDe).filter((n) => n.length >= 2);

export interface Repetidos {
  /** Renglones de más escritos exactamente igual a otro. */
  iguales: number;
  /** Nombres que están en renglones distintos (cambia lo que va después de la coma) y quedan en uno solo. */
  distintos: Array<{ nombre: string; renglones: number }>;
}

/** Lo que la lista junta, separando lo que de verdad estaba igual de lo que solo empieza igual. */
export function repetidosDeLaLista(texto: string): Repetidos {
  const por = new Map<string, Set<string>>();
  for (const r of texto.split(RENGLON)) {
    const nombre = nombreDe(r);
    if (nombre.length < 2) continue;
    const entero = r.replace(/[\s,]+$/, "").trim();
    por.set(nombre, (por.get(nombre) ?? new Set<string>()).add(entero));
  }
  const distintos = [...por].filter(([, r]) => r.size > 1).map(([nombre, r]) => ({ nombre, renglones: r.size }));
  return { iguales: igualesQuitados(texto) - distintos.reduce((a, d) => a + d.renglones - 1, 0), distintos };
}

/** Los nombres escritos igual en más de un renglón, en su orden y sin repetir: para decir cuál, si es uno solo. */
export function nombresIguales(texto: string): string[] {
  const vistos = new Set<string>();
  const iguales: string[] = [];
  for (const r of texto.split(RENGLON)) {
    const nombre = nombreDe(r);
    if (nombre.length < 2) continue;
    const entero = r.replace(/[\s,]+$/, "").trim();
    if (!vistos.has(entero)) vistos.add(entero);
    else if (!iguales.includes(nombre)) iguales.push(nombre);
  }
  return iguales;
}

/** Los renglones con dos comas o más donde lo que sigue es texto: entra solo lo de antes de la primera. */
export function conVariasComas(texto: string): string[] {
  if (!texto.includes(",")) return [];
  return texto
    .split(RENGLON)
    .filter((r) => /^[^,]*,\s*\p{L}[^,]*,/u.test(r.replace(/[\s,]+$/, "")))
    .map(nombreDe)
    .filter((n) => n.length >= 2 && !CUENTA.test(n));
}

/** Lo que cierra un nombre, y los datos de alguien: «Jr.», «5to B», «70012345», un correo. Un usuario («@carla») es una persona. */
const NO_ES_OTRO = /^(?:(?:jr|sr|ii|iii|iv)\.?$|\d|[^\s@]+@[^\s@]+$)/i;
/**
 * ¿Detrás de la primera coma de este renglón hay más personas? «Ana, Beto, El Chino» sí, aunque alguno no se lea como un nombre. Si
 * algo dice que son los datos de una sola («Ana Paz, Equipo Rojo, Capitana»), no.
 */
export const traeVarias = (renglon: string): boolean =>
  conVariasComas(renglon).length > 0 && !renglon.split(",").slice(1).map((p) => p.trim()).some((p) => p !== "" && (NO_ES_OTRO.test(p) || dicenOtraCosa(p)));

/**
 * Los renglones donde lo que va después de la única coma es texto (un estado, un grupo, una ciudad): entra solo lo de antes. Los datos con números, correos y enlaces ya se sabe que no son el nombre.
 */
export function conTextoTrasLaComa(texto: string): string[] {
  if (!texto.includes(",")) return [];
  return texto
    .split(RENGLON)
    .filter((r) => /^[^,]*,\s*\p{L}[^,\d@:/]*$/u.test(r.replace(/[\s,]+$/, "")))
    .map(nombreDe)
    .filter((n) => n.length >= 2 && !CUENTA.test(n));
}

/** Los renglones de un solo carácter, que la lista descarta, en su orden y sin repetir. */
export function muyCortos(texto: string): { n: number; cuales: string[] } {
  const cortos = texto.split(RENGLON).map(nombreDe).filter((s) => s.length === 1);
  return { n: cortos.length, cuales: [...new Set(cortos)] };
}

/** Los números de una sola cifra, escritos con un cero adelante: 7 pasa a ser 07 y ya entra. Lo demás queda igual. */
export const conCeros = (texto: string): string =>
  texto.replace(/^([^\S\r\n]*)(\d)(?=[^\S\r\n]*(?:,|\r?$))/gm, (_todo, margen: string, cifra: string) => `${margen}0${cifra}`);

/**
 * Dónde queda el cursor cuando cambian algunos renglones y ninguno se agrega ni se saca: en el mismo renglón y en la misma
 * letra. `pos` es el lugar en el texto de antes.
 */
export function moverCursor(antes: string, despues: string, pos: number): number {
  const previos = antes.slice(0, pos).split("\n");
  const i = previos.length - 1;
  const viejo = antes.split("\n")[i] ?? "";
  const renglones = despues.split("\n");
  const nuevo = renglones[i] ?? "";
  const columna = (previos[i] ?? "").length;
  let comun = 0;
  while (comun < viejo.length && viejo[comun] === nuevo[comun]) comun++;
  const enElNuevo = columna <= comun && viejo !== nuevo && columna < viejo.length ? columna : nuevo.length - (viejo.length - columna);
  return renglones.slice(0, i).reduce((a, r) => a + r.length + 1, 0) + Math.max(0, Math.min(nuevo.length, enElNuevo));
}
