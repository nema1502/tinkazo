import { conElCostoDelRetiro, costoDelRetiroTexto, montoDelRetiro } from "./costo-del-retiro";
import { type Lang, getLang, textos } from "./idioma";
import { costoDelPremio, hayCostoDelPremio } from "./stellar/costos-config";
import { entornoDelBuild } from "./stellar/venta-piloto";

/**
 * Lo que cuesta mandar un premio, dicho en precios y en los términos. Las claves no se nombran acá: el armado se lleva a cada página
 * las que encuentra escritas en su código, y estos textos van solo en las dos que los muestran.
 *
 * Esos textos viven en los mismos moldes que los del retiro y llevan el mismo marcador `{c}` (`costo-del-retiro.ts`). Cuando mandar
 * un premio tiene su propio costo (`stellar/costos-config.ts`), en ellos va ese y no el del retiro. Sin uno propio, los dos cuestan lo
 * mismo y no hay nada que cambiar.
 */

/** ¿Esa clave habla de mandar un premio? */
export const esDelEnvio = (clave: string): boolean => /^(?:pr|tm)Envio/.test(clave);

/** El costo de mandar un premio como se dice en pantalla (`1,25` o `1.25`), o `null` si no se cobra. */
export function costoDelEnvioTexto(idioma: Lang = getLang(), env: Record<string, unknown> = entornoDelBuild()): string | null {
  const stroops = costoDelPremio(env);
  return stroops === null ? null : montoDelRetiro(idioma, stroops);
}

/** El costo que va en un texto del retiro según su clave: el de mandar un premio en los del envío, y el del retiro en los demás. */
export const costoDeEsaClave = (clave: string, idioma: Lang, env: Record<string, unknown>): string | null =>
  esDelEnvio(clave) ? costoDelEnvioTexto(idioma, env) : costoDelRetiroTexto(idioma, env);

/** Pone el costo de mandar un premio en sus textos, después de `pintarElCostoDelRetiro` y en cada cambio de idioma. */
export function pintarElCostoDelEnvio(raiz: ParentNode, env: Record<string, unknown> = entornoDelBuild()): void {
  const costo = hayCostoDelPremio(env) ? costoDelEnvioTexto(getLang(), env) : null;
  if (costo === null) return;
  const dict = textos(getLang());
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-retiro] [data-i]")) {
    const clave = el.dataset.i ?? "";
    const v = dict[clave];
    if (esDelEnvio(clave) && typeof v === "string") el.textContent = conElCostoDelRetiro(v, costo);
  }
}
