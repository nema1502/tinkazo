import { type TextoDeLaComision, comisionTexto, conLaComision } from "./comision-texto";
import { costoDelEnvioTexto, esDelEnvio } from "./costo-del-envio";
import { conElCostoDelRetiro, costoDelRetiroTexto } from "./costo-del-retiro";
import { type TextoDelEvento, conElEvento, eventoTexto } from "./evento-texto";
import type { Lang } from "./idioma";

/**
 * Los números de precios y términos, escritos al armar (`vite.config.ts`): lo que paga una campaña de empresa, lo que cuesta
 * retirar y lo que cuesta la inscripción de un evento. Quien lee la página sin JavaScript (un buscador, un lector) ve lo mismo
 * que la persona.
 *
 * Cada bloque vive en el HTML de origen adentro de un `<template data-con-comision>`, `data-con-retiro` o `data-con-evento`:
 *
 * - prendido, sale del molde con sus números puestos, en el HTML y en los textos de la página en los dos idiomas
 *   (`textosConSusNumeros`): al cambiar de idioma no aparece ningún marcador a medio llenar.
 * - apagado, el molde no viaja, ni las claves que solo él usaba.
 *
 * Los números no se escriben acá: salen de las mismas funciones que usa el navegador (`comision-texto.ts`,
 * `costo-del-retiro.ts` y `evento-texto.ts`), que siguen pintando después de cada cambio de idioma y no encuentran nada que
 * cambiar. Una prueba compara la página armada con la que arma el navegador, letra por letra.
 */

type Entorno = Record<string, unknown>;

/** De qué configuración salen los números de un texto. */
export type Origen = "comision" | "retiro" | "evento";

interface Numeros {
  comision: TextoDeLaComision | null;
  retiro: string | null;
  /** Lo que cuesta mandar un premio, que va en los textos del envío (`costo-del-envio.ts`). */
  envio: string | null;
  evento: TextoDelEvento | null;
}

const numerosDe = (env: Entorno, idioma: Lang): Numeros => ({
  comision: comisionTexto(idioma, env),
  retiro: costoDelRetiroTexto(idioma, env),
  envio: costoDelEnvioTexto(idioma, env),
  evento: eventoTexto(idioma, env),
});

/** `claves` son las de los textos que lleva ese pedazo: las del envío van con su costo. */
function poner(texto: string, origen: Origen, n: Numeros, claves: readonly string[]): string {
  if (origen === "comision") return n.comision === null ? texto : conLaComision(texto, n.comision);
  if (origen === "retiro") {
    const costo = claves.some(esDelEnvio) ? n.envio : n.retiro;
    return costo === null ? texto : conElCostoDelRetiro(texto, costo);
  }
  return n.evento === null ? texto : conElEvento(texto, n.evento);
}

/** Un texto del diccionario como va en el HTML. */
const comoHtml = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Las claves de los textos que lleva un pedazo de HTML. */
export const clavesDe = (html: string): string[] => [...html.matchAll(/\sdata-i(?:-html)?="([^"]+)"/g)].map((m) => m[1] as string);

/**
 * El HTML con cada molde que abre con `abre` cambiado por lo que devuelve `hacer` con lo de adentro. El comentario que explica
 * el molde, justo antes, se va con él: nombra los marcadores y es para quien lee el código.
 */
function conLosMoldes(html: string, abre: string, hacer: (adentro: string) => string): string {
  const cierra = "</template>";
  let salida = "";
  let resto = html;
  for (let i = resto.indexOf(abre); i >= 0; i = resto.indexOf(abre)) {
    const fin = resto.indexOf(cierra, i);
    if (fin < 0) throw new Error(`Falta cerrar un molde: ${abre}`);
    const antes = resto.slice(0, i);
    const sinEspacios = antes.trimEnd();
    salida += sinEspacios.endsWith("-->") ? antes.slice(0, sinEspacios.lastIndexOf("<!--")) : antes;
    salida += hacer(resto.slice(i + abre.length, fin));
    resto = resto.slice(fin + cierra.length);
  }
  return salida + resto;
}

export interface PaginaConNumeros {
  html: string;
  /** Las claves cuyos textos llevan números, con de dónde salen. */
  claves: Map<string, Set<Origen>>;
}

/**
 * Una página como sale armada: cada bloque prendido, afuera de su molde y con sus números, y los apagados, fuera del HTML. `es`
 * son los textos en español de este armado, para los que cambian de clave cuando algo está prendido.
 */
export function paginaConNumeros(env: Entorno, html: string, es: Record<string, unknown>): PaginaConNumeros {
  const n = numerosDe(env, "es");
  const claves = new Map<string, Set<Origen>>();
  const anotar = (clave: string, origen: Origen): void => void claves.set(clave, (claves.get(clave) ?? new Set<Origen>()).add(origen));

  let t = html;
  for (const origen of ["comision", "retiro", "evento"] as const) {
    t = conLosMoldes(t, `<template data-con-${origen}>`, (adentro) => {
      if (n[origen] === null) return "";
      const suyas = clavesDe(adentro);
      for (const clave of suyas) anotar(clave, origen);
      return poner(adentro, origen, n, suyas);
    });
  }

  // Los textos que pasan a decir otra cosa: con la comisión, y con la inscripción pagada en las campañas con dólares.
  const cambiar = (atributo: "data-i-con-comision" | "data-i-con-evento", prendido: boolean, origenes: readonly Origen[]): void => {
    if (!prendido) {
      t = t.replace(new RegExp(` ${atributo}="[^"]*"`, "g"), "");
      return;
    }
    t = t.replace(new RegExp(`<([a-z][a-z0-9]*)\\b([^>]*) ${atributo}="([^"]+)"([^>]*)>[^<]*</\\1>`, "g"), (todo, etiqueta: string, antes: string, clave: string, despues: string) => {
      const v = es[clave];
      if (typeof v !== "string") return todo;
      for (const origen of origenes) anotar(clave, origen);
      const conClave = (s: string): string => s.replace(/ data-i="[^"]*"/, ` data-i="${clave}"`);
      return `<${etiqueta}${conClave(antes)} ${atributo}="${clave}"${conClave(despues)}>${comoHtml(origenes.reduce((s, o) => poner(s, o, n, [clave]), v))}</${etiqueta}>`;
    });
  };
  cambiar("data-i-con-comision", n.comision !== null, ["comision"]);
  cambiar("data-i-con-evento", n.evento !== null && n.evento.x !== null, ["comision", "evento"]);
  return { html: t, claves };
}

/** Los textos de una página en un idioma, con sus números en los que los llevan. Los demás salen tal cual. */
export function textosConSusNumeros(env: Entorno, idioma: Lang, textos: Readonly<Record<string, unknown>>, claves: PaginaConNumeros["claves"]): Record<string, unknown> {
  const n = numerosDe(env, idioma);
  return Object.fromEntries(
    Object.entries(textos).map(([clave, v]) => {
      const origenes = claves.get(clave);
      return [clave, origenes && typeof v === "string" ? [...origenes].reduce((s, o) => poner(s, o, n, [clave]), v) : v];
    }),
  );
}
