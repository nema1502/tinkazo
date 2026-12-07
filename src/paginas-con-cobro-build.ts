import { FECHA_DEL_COBRO, cobroEnElBuild, conCobroEnLaPagina, textosConCobro } from "./alta-textos-con-cobro";
import { faqConElRetiro } from "./costo-del-retiro-portada";
import { banderasDeVenta, ventaAbiertaATodos } from "./stellar/venta-piloto";

/**
 * Las páginas con la compra abierta, al construir (`vite.config.ts`). Sin DOM ni red: recibe el entorno del build.
 *
 * Con la compra prendida y la venta abierta a todos (`VITE_ALTA=1`, el portero de la red principal, `VITE_ALTA_PAGO=1` y
 * `VITE_VENTA_ABIERTA=1`), el HTML que se publica dice la compra: lo de los `<template data-con-cobro>` fuera del template,
 * las claves de `textosConCobro()` con su texto nuevo y la descripción y los datos para buscadores cambiados
 * (`conCobroEnLaPagina`). La respuesta de la portada sobre cuánto cuesta, con el costo del retiro configurado, es la de
 * `faqConElRetiro`, igual que en el diccionario. Lo del QR del banco se ve solo con `VITE_COMPRA_QR=1`.
 *
 * Sin la venta abierta (apagada o en piloto) no cambia nada: el HTML sale tal cual, como siempre.
 */

type Entorno = Record<string, string | undefined>;

/** Los textos nuevos de cada clave en español, como van en el HTML, o `null` si en este build la venta no está abierta a todos. */
export function textosDeLasPaginasConCobro(env: Entorno, fecha: string | null = FECHA_DEL_COBRO): Record<string, string> | null {
  if (!cobroEnElBuild(env) || !ventaAbiertaATodos(env)) return null;
  const faq = faqConElRetiro(env);
  return { ...(textosConCobro(fecha).es as Record<string, string>), ...(faq ? { faq3a: faq.es } : {}) };
}

/** Una página como sale construida en este build: con la venta abierta, con la compra. Si no, tal cual. */
export function paginaConCobro(env: Entorno, html: string, fecha: string | null = FECHA_DEL_COBRO): string {
  const textos = textosDeLasPaginasConCobro(env, fecha);
  return textos ? conCobroEnLaPagina(html, { textos, qr: banderasDeVenta(env).qr }) : html;
}

/** Las páginas de la raíz (nombre y HTML) como salen construidas en este build. */
export function paginasConCobro(env: Entorno, paginas: Readonly<Record<string, string>>, fecha: string | null = FECHA_DEL_COBRO): Record<string, string> {
  return Object.fromEntries(Object.entries(paginas).map(([nombre, html]) => [nombre, paginaConCobro(env, html, fecha)]));
}

/**
 * El diccionario de las páginas de lectura con la compra abierta en este build: las claves de `textosConCobro()` y la
 * respuesta de la portada encima, en los dos idiomas, como hace `i18n.ts` en el sitio. Sin la venta abierta, no toca nada.
 * Aplicarlo dos veces no cambia nada.
 */
export function aplicarCobroAlDiccionario(T: Record<"es" | "en", Record<string, unknown>>, env: Entorno, fecha: string | null = FECHA_DEL_COBRO): void {
  if (!cobroEnElBuild(env) || !ventaAbiertaATodos(env)) return;
  const conCobro = textosConCobro(fecha);
  const faq = faqConElRetiro(env);
  for (const l of ["es", "en"] as const) {
    Object.assign(T[l], conCobro[l]);
    if (faq) T[l].faq3a = faq[l];
  }
}
