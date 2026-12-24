import { DOLAR, comisionDe, dolaresEnTexto, porcentajeEnTexto, totalConEnvios } from "./campana/comision-cuenta";
import { type Lang, getLang, textos } from "./idioma";
import { comisionDelBuild } from "./stellar/comision-config";
import { entornoDelBuild } from "./stellar/venta-piloto";

/**
 * Lo que Tinkazo cobra a una campaña de empresa, dicho en pantalla.
 *
 * Una empresa que sortea premios en dólares digitales paga un porcentaje del total de los premios, con un mínimo, antes de abrir
 * la inscripción. Los textos que lo dicen (la página de precios, los términos y la respuesta de la portada) llevan marcadores
 * donde van los números y este archivo los pone: el porcentaje, el mínimo y el ejemplo se escriben en un solo lugar, la
 * configuración del build (`stellar/comision-config.ts`), y ningún texto los repite.
 *
 * - `{p}`: el porcentaje (`2 %` o `2%`), en español con un espacio que no se parte entre el número y el signo.
 * - `{m}`: el mínimo, con dos decimales (`1,50` o `1.50`).
 * - `{c}`: lo que cuesta mandar cada premio, con dos decimales (`0,50` o `0.50`), que quien organiza paga encima de cada
 *   premio.
 * - `{r}`, `{n}` y `{u}`: el ejemplo, dicho con sus números: cuánto se reparte (`120`), en cuántos premios (`3`) y de cuánto cada
 *   uno (`40`).
 * - `{e}`: lo que carga quien organiza ese ejemplo (`123,90` o `123.90`): los premios, la comisión y el envío de cada premio,
 *   con la misma cuenta del panel y de la sala (`totalConEnvios`), no una cifra escrita a mano.
 *
 * Con la misma forma que el costo del retiro (`costo-del-retiro.ts`): sin la comisión configurada no se dice nada. Las páginas
 * traen su bloque dentro de un `<template data-con-comision>`, que no se ve ni lo lee un buscador mientras nadie lo ponga en
 * la página. No importa el diccionario entero (`i18n.ts`): lo usan también las páginas de lectura.
 */

/** El premio de cada persona en el ejemplo de los textos: 40 dólares digitales. */
export const PREMIO_DEL_EJEMPLO = 40n * DOLAR;
/** Cuántos premios tiene el ejemplo: tres, así que se reparten 120. */
export const PREMIOS_DEL_EJEMPLO = 3;
/** Los premios del ejemplo, uno por uno, como los arma una campaña. */
export const premiosDelEjemplo = (): bigint[] => Array.from({ length: PREMIOS_DEL_EJEMPLO }, () => PREMIO_DEL_EJEMPLO);

/** El espacio entre el número y el signo (`2 %`) no se parte: el signo nunca queda solo en el renglón de abajo. */
const ESPACIO_DURO = "\u00a0";

export interface TextoDeLaComision {
  p: string;
  m: string;
  c: string;
  r: string;
  n: string;
  u: string;
  e: string;
}

/**
 * Los números como se escriben en un idioma, o `null` si la comisión no está configurada. Sin entorno, el de este sitio.
 *
 * El ejemplo (`{e}`) y el costo de mandar cada premio (`{c}`) valen para una campaña de personas con premios en dólares, que es
 * la única donde se cobra el envío (`enviosDe`, `campana/personas-dolares.ts`): por eso los textos lo dicen acotado a "si los
 * premios se mandan desde Tinkazo". Decisión: no se condiciona a `VITE_CAMPANAS_CON_GOOGLE` (`campanasConGoogleActivo`). Con esa
 * bandera apagada el armador hace campañas de cuentas y el ejemplo sumaría un envío que ahí no se cobra, pero el texto sigue
 * siendo cierto porque dice cuándo se cobra, y toda campaña nueva de producción es de personas. Si algún día vuelve la campaña
 * de cuentas como forma normal, hay que revisar estos textos.
 */
export function comisionTexto(idioma: Lang = getLang(), env: Record<string, unknown> = entornoDelBuild()): TextoDeLaComision | null {
  const c = comisionDelBuild(env);
  if (c === null) return null;
  const premios = premiosDelEjemplo();
  const comision = comisionDe(premios, c.pb, c.minimo);
  const envio = c.costoPremio ?? c.costo;
  return {
    p: porcentajeEnTexto(c.pb, idioma).replace(" ", ESPACIO_DURO),
    m: dolaresEnTexto(c.minimo, idioma),
    c: dolaresEnTexto(envio, idioma),
    r: (premios.reduce((a, b) => a + b, 0n) / DOLAR).toString(),
    n: String(PREMIOS_DEL_EJEMPLO),
    u: (PREMIO_DEL_EJEMPLO / DOLAR).toString(),
    e: dolaresEnTexto(totalConEnvios(premios, comision, envio), idioma),
  };
}

/** Cambia los marcadores de un texto por los números. */
export function conLaComision(texto: string, c: TextoDeLaComision): string {
  return texto
    .split("{p}").join(c.p)
    .split("{m}").join(c.m)
    .split("{c}").join(c.c)
    .split("{r}").join(c.r)
    .split("{n}").join(c.n)
    .split("{u}").join(c.u)
    .split("{e}").join(c.e);
}

/**
 * Pone en la página lo que dice la comisión. Cada `<template data-con-comision>` se cambia por lo que tiene adentro; en cada
 * texto (`data-i`) de un bloque marcado con `data-comision` va el del diccionario con sus marcadores cambiados; y un elemento
 * con `data-i-con-comision` pasa a usar esa otra clave (la respuesta de la página cambia cuando hay comisión). Sin comisión
 * (`null`) no hace nada y la página queda como si no existiera.
 *
 * Hay que volver a llamarla después de cada cambio de idioma: `setLang` escribe de nuevo el texto del diccionario, con sus
 * marcadores.
 */
export function pintarLaComision(raiz: ParentNode, c: TextoDeLaComision | null = comisionTexto()): void {
  if (c === null) return;
  for (const molde of raiz.querySelectorAll<HTMLTemplateElement>("template[data-con-comision]")) {
    molde.replaceWith(molde.content.cloneNode(true));
  }
  const dict = textos(getLang());
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-i-con-comision]")) {
    const clave = el.dataset.iConComision ?? "";
    if (typeof dict[clave] === "string") el.dataset.i = clave;
  }
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-comision] [data-i], [data-comision][data-i], [data-i-con-comision]")) {
    const v = dict[el.dataset.i ?? ""];
    const base = typeof v === "string" ? v : (el.textContent ?? "");
    el.textContent = conLaComision(base, c);
  }
}
