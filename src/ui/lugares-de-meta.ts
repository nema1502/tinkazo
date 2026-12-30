/**
 * La lectura del texto sellado con un premio por lugar («1.er premio: Bici, 2.º premio: Termo»), sin nada más: no toca
 * la página ni el idioma. Vive aparte de `premios.ts` para que la usen el resultado, la línea del lugar, el pago y
 * «No está» aunque las pruebas reemplacen `./premios`. `premios.ts` la vuelve a exportar, así nada cambia para quien
 * ya la importaba de ahí. Cuando con rótulos no entra, lo sellado es una lista más corta: «10 en orden: Polera, Stickers, Termo x3.».
 */

/** Un lugar de los premios, como lo devuelve la lectura del texto armado. */
export interface LugarDePremio {
  /** El lugar, contando desde el 1: el 1.er premio, el 2.º premio y así. */
  lugar: number;
  /** Lo que se lleva, limpio de espacios de más. */
  premio: string;
}

/**
 * El rótulo de un lugar en el texto del sello: el número, su marca y la palabra, con los dos puntos. La marca está
 * suelta (`\.?`) para reconocer «1.er premio» como «1er premio», y las dos palabras para leer lo sellado en
 * cualquiera de los dos idiomas.
 */
const ROTULO_DE_LUGAR = /(\d{1,3})\s*\.?\s*(?:er|º|ª|st|nd|rd|th)\s+(?:premio|prize)\s*:\s*/gi;

/**
 * Si un texto trae algo con forma de rótulo («3º premio:»). Escrito dentro de un premio, la lectura lo tomaría por
 * otro lugar. `search` no usa el estado de la búsqueda global, así se puede llamar las veces que haga falta.
 */
export const pareceRotulo = (s: string): boolean => s.search(ROTULO_DE_LUGAR) >= 0;

/**
 * Los premios con su nombre entero, por el texto sellado: con nombres muy largos lo sellado los lleva más cortos, y en el aparato donde
 * se escribieron se ven enteros. Lo llena `nombres-de-premios.ts`. La verificación no lo tiene: ahí se lee lo sellado. Null: ese texto es de
 * un sorteo de acá cuyos nombres no se saben, y también se lee como se selló.
 */
export const enteros = new Map<string, readonly string[] | null>();

let ajeno = false;
/** Lo que está a la vista es el sorteo de otra persona (el celular de quien mira): sus premios se leen como se sellaron. */
export const mirarElDeOtro = (si: boolean): void => void (ajeno = si);

/** Los nombres enteros de ese texto, si el sorteo a la vista es de acá. El de otra persona puede llevar el mismo texto con otros premios. */
export const susEnteros = (meta: string): readonly string[] | null | undefined => (ajeno ? null : enteros.get(meta));

/** Hace algo con los premios como se sellaron, sin los nombres que este aparato tenga de otro sorteo con el mismo texto. */
export function comoSeSello<R>(hacer: () => R): R {
  const era = ajeno;
  ajeno = true;
  try {
    return hacer();
  } finally {
    ajeno = era;
  }
}

/**
 * Un premio que quedó con su número en vez de su nombre (docs/premios.md). Es el de su lugar, y en lo sellado hasta el 25 de diciembre de 2026
 * podía ser el del orden en que salió. Al lado de su lugar se leería «6.º premio: Premio 5»: va solo.
 */
export const ES_NUMERO = /^(?:Premio|Prize)s? \d+(?: (?:a|to) \d+)?$/;
/** Ese número lo puso Tinkazo, y nadie escribió «Premio 2» como nombre: pasa solo en la lista corta. */
export const vaConNumero = (meta: string, premio: string): boolean => ES_NUMERO.test(premio) && leerListaCorta(meta) !== null;

/** La lista corta: «10 en orden: Polera, Stickers, Termo x3.». «En orden» y el punto del final son su marca: sin ellos es un premio escrito a mano. */
const LISTA_CORTA = /^(\d{1,3}) (?:en orden|in order): (.+)\.$/;

/** Lo que hay entre las comas. La que va entre dos cifras no separa: «12,50» es un número. */
export const entreComas = (s: string): string[] =>
  s.replace(/(\d),(?=\d)/g, "$1\n").split(",").map((x) => x.split("\n").join(",").trim());

/**
 * Lee la lista corta, la que se sella cuando con un rótulo por lugar no entra (docs/premios.md). Los premios van en el orden de los
 * lugares, «x3» son tres lugares seguidos y «-» uno sin premio. Tiene que llevar su marca y sumar los lugares que anuncia: «3 premios: una
 * cena, un vale y una torta.», escrito a mano en un sorteo de antes, es un solo premio para cada persona y se sigue leyendo entero.
 */
export function leerListaCorta(meta: string): LugarDePremio[] | null {
  const [, total, celdas] = LISTA_CORTA.exec(meta) ?? [];
  const lugares: LugarDePremio[] = [];
  let lugar = 0;
  for (const celda of celdas ? entreComas(celdas) : []) {
    const [, premio = "", veces = "1"] = /^(.*?)(?: x(\d{1,3}))?$/.exec(celda) ?? [];
    for (let i = 0; i < Number(veces) && lugar < 999; i++) {
      lugar++;
      if (premio && premio !== "-") lugares.push({ lugar, premio });
    }
  }
  return lugares.length && lugar === Number(total) ? lugares : null;
}

/**
 * Cuántos premios quedaron sin nombre porque no entraban: también se sortean, y todas las pantallas los cuentan. Van siempre al final. Un
 * guion en el medio es un lugar que quien organiza dejó sin premio, y no se cuenta.
 */
export const losSinNombre = (meta: string): number => (!susEnteros(meta) && leerListaCorta(meta) ? Number(/[:,] ?- x(\d+)\.$/.exec(meta)?.[1] ?? 0) : 0);

/**
 * Lee de vuelta el texto de lugares que armó `armarMeta`, con el premio de cada uno. Si el texto no sigue el formato
 * (un `meta` de antes, un premio escrito a mano) devuelve `null`: quien lo muestra lo deja tal cual.
 */
export function lugaresDeMeta(meta: string): LugarDePremio[] | null {
  const suyos = susEnteros(meta)?.map((premio, i) => ({ lugar: i + 1, premio })).filter((l) => l.premio) ?? leerListaCorta(meta);
  if (suyos) return suyos;
  const texto = meta;
  const rotulos = [...texto.matchAll(ROTULO_DE_LUGAR)];
  // Un solo rótulo no es el formato: lo armado con más de un lugar lleva por lo menos dos.
  if (rotulos.length < 2) return null;
  // Antes del primer rótulo no puede haber nada.
  if (texto.slice(0, rotulos[0]?.index ?? 0).trim() !== "") return null;
  const lugares: LugarDePremio[] = [];
  for (let i = 0; i < rotulos.length; i++) {
    const m = rotulos[i] as RegExpMatchArray;
    const desde = (m.index ?? 0) + (m[0] ?? "").length;
    const hasta = i + 1 < rotulos.length ? (rotulos[i + 1] as RegExpMatchArray).index ?? texto.length : texto.length;
    const crudo = texto.slice(desde, hasta).trim().replace(/\s+/g, " ");
    // La coma que separa de los lugares era del armado, no del premio. En el último no hay nada que separar.
    const premio = i + 1 < rotulos.length ? crudo.replace(/,\s*$/, "") : crudo;
    if (!premio) return null;
    lugares.push({ lugar: Number(m[1]), premio });
  }
  return lugares;
}

/**
 * Lo que se lleva el lugar `lugar` (contando desde el 1, en el orden de los ganadores que dio el sorteo) según el texto
 * sellado. Con premios por lugar es el de ese lugar, o "" si ese lugar quedó sin premio escrito. Sin lugares (un solo
 * premio, un sorteo de antes) es `null`: el texto entero vale para todos, como siempre. Solo lee: no decide quién gana.
 */
export function premioDeLugarEn(meta: string, lugar: number): string | null {
  const lugares = lugaresDeMeta(meta);
  if (lugares === null) return null;
  return lugares.find((l) => l.lugar === lugar)?.premio ?? "";
}

/** Lo que se lleva quien salió en esos lugares, contando desde cero. Uno que quedó sin nombre en lo sellado no se cambia por el texto entero, que trae los de los demás. */
export const loQueSeLleva = (meta: string, lugares: readonly number[]): string => (lugaresDeMeta(meta) ? lugares.map((k) => premioDeLugarEn(meta, k + 1)).filter(Boolean).join(", ") : meta);

/**
 * Lo que se vuelve a sortear cuando no está quien ganó en los lugares `lugares` («No está»): el premio de cada uno de
 * esos lugares, en el orden dado, y "" si ninguno tiene premio. Sin lugares es `null`: se vuelve a sortear el premio
 * entero, como siempre. Solo lee el texto: quiénes ganaron y en qué orden lo decidió el sorteo. El que solo tiene su número en este
 * aparato lleva también de dónde es: «Premio 7» solo, en el sorteo nuevo, no diría qué se sortea. El que quedó sin nombre va igual, con el
 * número de su lugar, y también el que quedó sin premio si se junta con uno que lo tiene: vacío, el premio del otro se leería como el de los dos.
 */
export function premiosDeLosLugares(meta: string, lugares: readonly number[]): string[] | null {
  if (lugaresDeMeta(meta) === null) return null;
  const total = Number(/^\d+/.exec(meta)?.[0]), faltan = losSinNombre(meta), en = /^\d+(?: in |(?:st|nd|rd|th) )/.test(meta);
  const suyos = lugares.map((lugar) => premioDeLugarEn(meta, lugar) ?? ""), hay = suyos.some(Boolean);
  return suyos.map((suyo, i) => {
    const lugar = lugares[i] ?? 0, falta = !suyo && (hay || (lugar <= total && lugar > total - faltan));
    const premio = falta ? `${en ? "Prize" : "Premio"} ${lugar}` : suyo;
    return falta || vaConNumero(meta, premio) ? `${premio} ${premio.startsWith("Premio") ? "del sorteo anterior" : "of the previous draw"}` : premio;
  });
}
