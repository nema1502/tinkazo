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
 *
 * Con comprar con Mis dólares (`VITE_COMPRA_CON_DOLARES=1`, #725), los términos de la compra dicen además cómo es ese pago y qué guarda el
 * navegador (`CON_MIS_DOLARES`), también con la venta en piloto. Se suma solo al construir: no se puede prender el pago y olvidarse de decirlo.
 */

type Entorno = Record<string, string | undefined>;

/** Lo que se suma al final de cada párrafo de los términos con comprar con Mis dólares. */
export const CON_MIS_DOLARES: Readonly<Record<"es" | "en", Readonly<Record<"tmCompraPago" | "tmCompraDatos", string>>>> = {
  es: {
    tmCompraPago: "También podés pagar con tus dólares sin salir de Tinkazo: tocás Pagar, sale el monto que viste y la comisión de la red la pone Tinkazo. Si hace falta, antes te pedimos entrar con tu cuenta de Google.",
    tmCompraDatos: "Si pagás con tus dólares, la cuenta que paga puede ser otra que la que recibe lo que comprás. Mientras el pago puede entrar, tu navegador guarda dos datos: el número de la compra y hasta qué hora vale el pago. Los borra al ver que se pagó o, si no, la próxima vez que vas a sumar eventos.",
  },
  en: {
    tmCompraPago: "You can also pay with your dollars without leaving Tinkazo: you tap Pay, the amount you saw goes out, and Tinkazo covers the network fee. If needed, we first ask you to sign in with your Google account.",
    tmCompraDatos: "If you pay with your dollars, the account that pays may be a different one from the account that gets what you buy. While the payment can still go through, your browser keeps two things: the purchase number and the time until which the payment is valid. It deletes them when it sees the payment or, if not, the next time you go to add events.",
  },
};
const conMisDolares = (env: Entorno): boolean => env.VITE_COMPRA_CON_DOLARES === "1";
const sumar = (texto: string, frase: string): string => (texto.endsWith(frase) ? texto : `${texto} ${frase}`);

/** Los párrafos de la compra en el HTML de una página, con lo de Mis dólares al final. Aplicarlo dos veces no cambia nada. */
function terminosConMisDolares(html: string): string {
  let t = html;
  for (const [clave, frase] of Object.entries(CON_MIS_DOLARES.es)) {
    const abre = `data-i="${clave}">`;
    const desde = t.indexOf(abre) + abre.length;
    const hasta = t.indexOf("<", desde);
    if (desde >= abre.length && hasta > desde) t = t.slice(0, desde) + sumar(t.slice(desde, hasta), frase) + t.slice(hasta);
  }
  return t;
}

/** Los textos nuevos de cada clave en español, como van en el HTML, o `null` si en este build la venta no está abierta a todos. */
export function textosDeLasPaginasConCobro(env: Entorno, fecha: string | null = FECHA_DEL_COBRO): Record<string, string> | null {
  if (!cobroEnElBuild(env) || !ventaAbiertaATodos(env)) return null;
  const faq = faqConElRetiro(env);
  return { ...(textosConCobro(fecha).es as Record<string, string>), ...(faq ? { faq3a: faq.es } : {}) };
}

/** Una página como sale construida en este build: con la venta abierta, con la compra, y con Mis dólares, sus términos. Si no, tal cual. */
export function paginaConCobro(env: Entorno, html: string, fecha: string | null = FECHA_DEL_COBRO): string {
  const textos = textosDeLasPaginasConCobro(env, fecha);
  const conLaCompra = textos ? conCobroEnLaPagina(html, { textos, qr: banderasDeVenta(env).qr }) : html;
  return conMisDolares(env) ? terminosConMisDolares(conLaCompra) : conLaCompra;
}

/** Las páginas de la raíz (nombre y HTML) como salen construidas en este build. */
export function paginasConCobro(env: Entorno, paginas: Readonly<Record<string, string>>, fecha: string | null = FECHA_DEL_COBRO): Record<string, string> {
  return Object.fromEntries(Object.entries(paginas).map(([nombre, html]) => [nombre, paginaConCobro(env, html, fecha)]));
}

/**
 * El diccionario de las páginas de lectura con la compra abierta en este build: las claves de `textosConCobro()` y la
 * respuesta de la portada encima, en los dos idiomas, como hace `i18n.ts` en el sitio. Con comprar con Mis dólares, sus frases en los
 * términos de la compra. Sin ninguna de las dos, no toca nada.
 * Aplicarlo dos veces no cambia nada.
 */
export function aplicarCobroAlDiccionario(T: Record<"es" | "en", Record<string, unknown>>, env: Entorno, fecha: string | null = FECHA_DEL_COBRO): void {
  if (conMisDolares(env))
    for (const l of ["es", "en"] as const)
      for (const [clave, frase] of Object.entries(CON_MIS_DOLARES[l])) {
        const hoy = T[l][clave];
        if (typeof hoy === "string") T[l][clave] = sumar(hoy, frase);
      }
  if (!cobroEnElBuild(env) || !ventaAbiertaATodos(env)) return;
  const conCobro = textosConCobro(fecha);
  const faq = faqConElRetiro(env);
  for (const l of ["es", "en"] as const) {
    Object.assign(T[l], conCobro[l]);
    if (faq) T[l].faq3a = faq[l];
  }
}
