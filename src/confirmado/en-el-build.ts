/**
 * Lo que el sitio dice de verificar la cuenta (#849) en sus términos y en lo que promete de los nombres, al armar. Sale solo con `VITE_IDENTIDAD=1`:
 * apagada, nadie puede verificar nada y las páginas no cuentan algo que no pasa. Lo usan `vite.config.ts`, la cara nueva del sitio y el diccionario
 * de la herramienta. Lo lee también el armado, así que no importa nada que lleve estilos.
 *
 * - En `terminos.html`, el bloque entre las dos marcas va solo prendida, con el día desde el que vale (`VITE_IDENTIDAD_DESDE`), que escribe quien la
 *   prende.
 * - La vigencia de los Términos (`tmMore4`) la abre este cambio con ese mismo día, y lo que la abría antes pasa a lo que ya se había sumado.
 * - Donde se promete que los nombres nunca se publican, pasa a decir los de tu lista: el de quien organiza se ve si esa persona lo elige.
 */
import { TEXTOS_DE_LOS_TERMINOS } from "./textos-terminos";

type Entorno = Readonly<Record<string, string | undefined>>;
type Dic = Record<string, unknown>;

const ABRE = "<!-- cuenta-verificada -->", CIERRA = "<!-- /cuenta-verificada -->", DIA = "{dia-de-verificar}";
const prendida = (e: Entorno): boolean => e.VITE_IDENTIDAD === "1";

/** El día, si existe. */
function dia(e: Entorno): Date | null {
  const x = e.VITE_IDENTIDAD_DESDE ?? "", d = new Date(`${x}T00:00:00Z`);
  return /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(x) ? d : null;
}

/** Lo que frena el armado: prenderla sin decir desde qué día valen sus términos. */
export const problemasDeLaCuentaVerificada = (e: Entorno): string[] =>
  !prendida(e) || dia(e) ? [] : ["Con VITE_IDENTIDAD en 1 falta VITE_IDENTIDAD_DESDE: el día desde el que valen sus términos, como 2026-12-28."];

const PROMESAS: readonly (readonly [string, string])[] = [
  ["Los nombres nunca se publican", "Los nombres de tu lista nunca se publican"],
  ["Los nombres no se publican", "Los nombres de tu lista no se publican"],
  ["Names are never published", "The names on your list are never published"],
  ["Names are not published", "The names on your list are not published"],
  ["Os nomes nunca são publicados", "Os nomes da sua lista nunca são publicados"],
];
/** Un texto que dice de qué nombres habla. Aplicarlo dos veces no cambia nada. */
export const deLaLista = (texto: string): string => PROMESAS.reduce((t, [antes, ahora]) => t.split(antes).join(ahora), texto);

/** Cambia en el lugar los textos de un diccionario. */
function cambiar(d: Dic, como: (texto: string) => string): void {
  for (const [k, v] of Object.entries(d)) if (typeof v === "string" && como(v) !== v) d[k] = como(v);
}
/** En los dos diccionarios de la herramienta. */
export const losNombresDeLaLista = (T: Record<"es" | "en", Dic>): void => [T.es, T.en].forEach((d) => cambiar(d, deLaLista));

/** Cómo empieza la vigencia de los Términos, y cómo empieza con esto sumado. El `{f}` es el día en que se prende. */
const VIGENCIA = {
  es: [/Vigentes desde el (\d+ de \p{L}+ de \d{4}), cuando sumamos (?!verificar tu cuenta)/u, "Vigentes desde el {f}, cuando sumamos verificar tu cuenta. El $1 habíamos sumado "],
  en: [/In effect since (\w+ \d+, \d{4}), when we added (?!verifying your account)/, "In effect since {f}, when we added verifying your account. On $1 we had added "],
} as const;
/** Un texto con lo prendido: de qué nombres habla, y el día puesto. */
function conTodo(texto: string, lang: "es" | "en", e: Entorno): string {
  const d = dia(e), cuando = d ? new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d) : "";
  const [antes, ahora] = VIGENCIA[lang];
  return deLaLista(texto).replace(antes, ahora.replace("{f}", cuando)).split(DIA).join(cuando);
}
/** En los dos diccionarios con que se arman las páginas. Los textos del bloque están siempre, como en el HTML. El día y los de la lista, solo prendida. */
export function diccionarioConLaCuenta(T: Record<"es" | "en", Dic>, e: Entorno): void {
  for (const l of ["es", "en"] as const) {
    Object.assign(T[l], TEXTOS_DE_LOS_TERMINOS[l]);
    if (prendida(e)) cambiar(T[l], (x) => conTodo(x, l, e));
  }
}

/** El HTML de una página, con su bloque y lo que promete de los nombres. Apagada, sin el bloque y sin nada más. */
export function conLaCuentaVerificada(e: Entorno, html: string): string {
  if (prendida(e)) return conTodo(html, "es", e);
  const desde = html.indexOf(ABRE), hasta = html.indexOf(CIERRA);
  return desde === -1 || hasta < desde ? html : html.slice(0, desde).trimEnd() + html.slice(hasta + CIERRA.length);
}

/** Las claves de los textos del bloque: apagada, no viajan con la página. */
export function clavesDeLaCuenta(html: string): string[] {
  const desde = html.indexOf(ABRE), hasta = html.indexOf(CIERRA);
  return desde === -1 || hasta < desde ? [] : [...html.slice(desde, hasta).matchAll(/\bdata-i="(\w+)"/g)].map((m) => m[1] as string);
}
