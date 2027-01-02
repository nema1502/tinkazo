import { DOLAR, dolaresEnTexto, totalConEnvios } from "./campana/comision-cuenta";
import { PREMIOS_CON_ENVIO_MAXIMOS } from "./campana/personas-dolares";
import { DIAS_PARA_CERRAR, DIAS_PARA_DEVOLVER, HORAS_HASTA_EL_SORTEO, PREMIOS_MAXIMOS } from "./campana/reglas-de-activar";
import { type Lang, getLang } from "./idioma";
import { comisionDelBuild } from "./stellar/comision-config";
import { entornoDelBuild } from "./stellar/venta-piloto";

/**
 * Lo que paga una empresa por su sorteo, dicho en pantalla.
 *
 * Es un precio fijo. Los textos que lo dicen (la página de precios y los términos) llevan marcadores donde van los números y este
 * archivo los pone: cada número sale de la configuración del build (`stellar/comision-config.ts`) o del código que lo hace cumplir, y
 * ningún texto los repite.
 *
 * - `{p}`: lo que cuesta organizarlo (`6,99` o `6.99`). `{b}` y `{bs}`: lo mismo en bolivianos, adentro de una frase (` o Bs 80`) y al
 *   principio de otra (`O Bs 80 si nos escribís. `), o nada si no está configurado. `{x}`: cómo se paga en bolivianos, con la misma
 *   condición. La herramienta cobra solo en dólares digitales.
 * - `{q}`: hasta cuántas personas. `{t}` y `{d}`: hasta cuántos premios, en mano y en dólares.
 * - `{c}`: lo que cuesta mandar cada premio en dólares, aparte del premio.
 * - `{n}`, `{u}` y `{e}`: el ejemplo. Cuántos premios (`3`), de cuánto (`20`) y cuánto se pone en total, con la misma cuenta del panel
 *   y de la sala (`totalConEnvios`).
 * - `{h}`: cuántos días antes se puede dejar listo. `{o}`: en cuántas horas antes del sorteo se anota la gente. `{v}`: los días para
 *   pedir que se devuelva.
 *
 * Con la misma forma que el costo del retiro (`costo-del-retiro.ts`): sin el cobro configurado no se dice nada. Las páginas
 * traen su bloque dentro de un `<template data-con-comision>`, que no se ve ni lo lee un buscador mientras nadie lo ponga en
 * la página (`plata-de-la-pagina.ts`). No importa el diccionario entero (`i18n.ts`): lo usan también las páginas de lectura.
 */

/** El premio de cada persona en el ejemplo de los textos: 20 dólares digitales. */
export const PREMIO_DEL_EJEMPLO = 20n * DOLAR;
/** Cuántos premios tiene el ejemplo. */
export const PREMIOS_DEL_EJEMPLO = 3;
/** Los premios del ejemplo, uno por uno, como los arma una campaña. */
export const premiosDelEjemplo = (): bigint[] => Array.from({ length: PREMIOS_DEL_EJEMPLO }, () => PREMIO_DEL_EJEMPLO);

const MARCADORES = ["p", "b", "bs", "x", "q", "t", "d", "c", "n", "u", "e", "h", "o", "v"] as const;
export type TextoDeLaComision = Readonly<Record<(typeof MARCADORES)[number], string>>;

/** El monto con su moneda no se parte en dos renglones. */
const DURO = String.fromCharCode(0xa0);

/** Los números como se escriben en un idioma, o `null` si el cobro no está configurado. Sin entorno, el de este sitio. */
export function comisionTexto(idioma: Lang = getLang(), env: Record<string, unknown> = entornoDelBuild()): TextoDeLaComision | null {
  const c = comisionDelBuild(env);
  if (c === null) return null;
  const envio = c.costoPremio ?? c.costo;
  const bs = c.bolivianos === undefined ? null : `Bs${DURO}${c.bolivianos}`;
  return {
    p: dolaresEnTexto(c.precio, idioma),
    b: bs === null ? "" : `${idioma === "es" ? " o " : " or "}${bs}`,
    bs: bs === null ? "" : idioma === "es" ? `O ${bs} si nos escribís. ` : `Or ${bs} if you write to us. `,
    x: bs === null ? "" : idioma === "es" ? " Por ahora se paga en dólares digitales. Para pagar en bolivianos, escribinos." : " For now you pay in digital dollars. To pay in bolivianos, write to us.",
    q: String(c.personas),
    t: String(PREMIOS_MAXIMOS),
    d: String(PREMIOS_CON_ENVIO_MAXIMOS),
    c: dolaresEnTexto(envio, idioma),
    n: String(PREMIOS_DEL_EJEMPLO),
    u: (PREMIO_DEL_EJEMPLO / DOLAR).toString(),
    e: dolaresEnTexto(totalConEnvios(premiosDelEjemplo(), c.precio, envio), idioma),
    h: String(DIAS_PARA_CERRAR),
    o: String(HORAS_HASTA_EL_SORTEO),
    v: String(DIAS_PARA_DEVOLVER),
  };
}

/** Cambia los marcadores de un texto por los números. */
export const conLaComision = (texto: string, c: TextoDeLaComision): string => MARCADORES.reduce((t, m) => t.split(`{${m}}`).join(c[m]), texto);
