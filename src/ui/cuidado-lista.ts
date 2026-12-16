import { stripInvisibles } from "../invisibles";
import { canonicalList } from "../protocol/canonical";
import { igualesQuitados } from "./csv";

/**
 * Lo que la lista canónica deja afuera sin decirlo, mirado antes de sellar.
 *
 * La lista canónica toma de cada renglón lo que va antes de la primera coma, descarta lo que tiene un solo carácter y
 * junta lo que es igual (docs/protocolo.md §1). Es normativo y no se toca. Pero con «Mamani Quispe, Juan» y «Mamani
 * Quispe, Rosa», que es como viene la planilla de un curso, eso deja a una sola persona. Acá se arregla el texto antes de
 * que llegue a esa lista, siempre a la vista en el cuadro, y se cuenta lo que no va a entrar para poder decirlo.
 *
 * Todo es puro, sin pantalla: lo usan el cuadro (`participants.ts`), el sello (`freeze.ts`), la barra (`siguiente.ts`), el
 * Amigo secreto (`turnos.ts`), la sala del stand y quien rearma un comprobante con la planilla (`rebuild.ts`).
 */

const RENGLON = /\r?\n/;

/** La cuenta de un equipo con cupón: lo que se sella es la cuenta, y lo que siga a la coma no es su apellido. */
const CUENTA = /^G[A-Z2-7]{55}$/;
/** Un renglón entero entre comillas, como guarda una planilla la celda que tiene una coma adentro. */
const ENTRE_COMILLAS = /^\s*"((?:[^"]|"")*)"\s*$/;
/** «x3»: cuántas veces participa, escrito con una letra. */
const VECES = /^x\s*\d+$/i;
const CORREO_O_ENLACE = /@|https?:|www\.|[\w-]{2,}\.(?:com|net|org|app|io|bo|me|edu|gob|info|link)\b/i;
const DIRECCION = /^(?:calle|avenida|av|zona|barrio|pasaje)\b.*\d/iu;

/**
 * Lo que va después de la coma, ¿es un dato que no hay que mostrar? Un correo, un enlace, una dirección, o cinco cifras o
 * más: un teléfono, un documento o una fecha. Hoy queda afuera de lo que se sella, y afuera tiene que seguir.
 */
const esDatoPrivado = (s: string): boolean =>
  CORREO_O_ENLACE.test(s) || DIRECCION.test(s) || CUENTA.test(s) || s.replace(/\D/g, "").length >= 5;

/** El renglón con la coma cambiada por un espacio, o tal cual si la coma no separa un nombre. */
function sinLaComa(renglon: string): string {
  const celda = ENTRE_COMILLAS.exec(renglon)?.[1]?.replace(/""/g, '"') ?? renglon;
  // Las comas del final son celdas vacías de una planilla: no separan nada.
  const partes = celda.replace(/[\s,]+$/, "").split(",");
  if (partes.length !== 2) return renglon;
  const antes = (partes[0] ?? "").trim();
  const despues = stripInvisibles(partes[1] ?? "").trim();
  if (!antes || CUENTA.test(antes) || !/^\p{L}/u.test(despues) || VECES.test(despues) || esDatoPrivado(despues)) return renglon;
  return `${antes} ${despues}`;
}

export interface ComasArregladas {
  texto: string;
  /** Cuántos renglones cambiaron. Con cero, el texto es exactamente el que entró. */
  n: number;
  /** El primero que cambió, como quedó. */
  ejemplo: string;
}

/**
 * Cambia por un espacio la coma de «Apellido, Nombre»: la única coma del renglón, seguida de una letra. Un número después
 * de la coma sigue siendo cuántas veces participa, o la edad, y se queda. Un dato privado también se queda, para no
 * publicarlo. Un renglón con dos comas o más no se adivina. Lo que sale ya no tiene esa coma: pasarlo dos veces es lo mismo.
 */
export function arreglarComas(texto: string): ComasArregladas {
  if (!texto.includes(",")) return { texto, n: 0, ejemplo: "" };
  let n = 0;
  let ejemplo = "";
  const renglones = texto.split(RENGLON).map((r) => {
    const nuevo = sinLaComa(r);
    if (nuevo === r) return r;
    n++;
    ejemplo ||= nuevo;
    return nuevo;
  });
  return n ? { texto: renglones.join("\n"), n, ejemplo } : { texto, n: 0, ejemplo: "" };
}

/** La lista que se cuenta y se sella con ese texto en el cuadro: la canónica, con las comas ya arregladas. */
export const leerLista = (texto: string): string[] => canonicalList(arreglarComas(texto).texto);

/** Lo que el sello lee de un renglón como nombre. */
const nombreDe = (renglon: string): string => (renglon.split(",")[0] ?? "").trim();

/** Los nombres que se leen del cuadro, uno por renglón y sin juntar los que son iguales. */
export const nombresSinJuntar = (texto: string): string[] =>
  arreglarComas(texto).texto.split(RENGLON).map(nombreDe).filter((n) => n.length >= 2);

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

/** Los renglones con dos comas o más donde lo que sigue es texto: entra solo lo de antes de la primera. */
export function conVariasComas(texto: string): string[] {
  if (!texto.includes(",")) return [];
  return texto
    .split(RENGLON)
    .filter((r) => /^[^,]*,\s*\p{L}[^,]*,/u.test(r.replace(/[\s,]+$/, "")))
    .map(nombreDe)
    .filter((n) => n.length >= 2 && !CUENTA.test(n));
}

/** Los renglones de un solo carácter, que la lista descarta, en su orden y sin repetir. `omitir` salta un renglón (desde cero). */
export function muyCortos(texto: string, omitir = -1): { n: number; cuales: string[] } {
  const cortos = texto.split(RENGLON).map(nombreDe).filter((s, i) => s.length === 1 && i !== omitir);
  return { n: cortos.length, cuales: [...new Set(cortos)] };
}

/** Los números de una sola cifra, escritos con un cero adelante: 7 pasa a ser 07 y ya entra. Lo demás queda igual. */
export const conCeros = (texto: string): string =>
  texto.replace(/^([^\S\r\n]*)(\d)(?=[^\S\r\n]*(?:,|\r?$))/gm, (_todo, margen: string, cifra: string) => `${margen}0${cifra}`);
