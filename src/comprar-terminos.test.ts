// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { T } from "./i18n";
import { CON_MIS_DOLARES, aplicarCobroAlDiccionario, paginaConCobro } from "./paginas-con-cobro-build";

/** Los términos con comprar con Mis dólares (#725): el armado que prende el pago también lo cuenta, sin que nadie se acuerde de pegarlo. */
const leer = (pagina: string): string => readFileSync(resolve(process.cwd(), pagina), "utf8");
const TERMINOS = leer("terminos.html");
const PRECIOS = leer("precios.html");
const FECHA = "2026-11-18";
const PRODUCCION = { VERCEL_ENV: "production", VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_PATROCINIO_URL_MAINNET: "https://pm.tinkazo.app" };

it("con comprar con Mis dólares, los términos lo dicen solos, una vez y en los dos idiomas, también con la venta en piloto", () => {
  const parrafo = (html: string, clave: string): string => {
    const pagina = new DOMParser().parseFromString(html, "text/html");
    for (const x of [...pagina.querySelectorAll("template")]) x.replaceWith(x.content);
    return pagina.querySelector(`[data-i="${clave}"]`)?.textContent ?? "";
  };
  for (const VITE_VENTA_ABIERTA of ["1", "0"]) {
    const env = { ...PRODUCCION, VITE_VENTA_ABIERTA, VITE_COMPRA_CON_DOLARES: "1" };
    const una = paginaConCobro(env, TERMINOS, FECHA);
    const D = { es: { ...T.es }, en: { ...T.en } } as Record<"es" | "en", Record<string, unknown>>;
    aplicarCobroAlDiccionario(D, env, FECHA);
    aplicarCobroAlDiccionario(D, env, FECHA);
    for (const clave of ["tmCompraPago", "tmCompraDatos"] as const) {
      for (const l of ["es", "en"] as const) expect(D[l][clave], `${l} ${clave}`).toBe(`${String(T[l][clave])} ${CON_MIS_DOLARES[l][clave]}`);
      // Lo que se lee sin JavaScript es lo mismo que lo que pinta la página.
      expect(parrafo(una, clave), clave).toBe(D.es[clave]);
    }
    expect(paginaConCobro(env, una, FECHA)).toBe(una);
    // Las demás páginas no cambian por esto.
    const sinEso = { ...env, VITE_COMPRA_CON_DOLARES: "0" };
    expect(paginaConCobro(env, PRECIOS, FECHA)).toBe(paginaConCobro(sinEso, PRECIOS, FECHA));
  }
  for (const x of [...Object.values(CON_MIS_DOLARES.es), ...Object.values(CON_MIS_DOLARES.en)]) expect(x).not.toMatch(/[;«»·—–→]/u);
  // Lo que guarda el navegador (`compra-en-camino.ts`) es eso y nada más.
  expect(CON_MIS_DOLARES.es.tmCompraDatos).toContain("guarda dos datos: el número de la compra y hasta qué hora vale el pago.");
  expect(CON_MIS_DOLARES.en.tmCompraDatos).toContain("keeps two things: the purchase number and the time until which the payment is valid.");
  for (const x of Object.values(CON_MIS_DOLARES.en)) expect(x).toMatch(/^[\x20-\x7e]+$/);
});

it("sin comprar con Mis dólares, los términos quedan como estaban", () => {
  for (const v of [undefined, "", "0"]) expect(paginaConCobro({ ...PRODUCCION, VITE_COMPRA_CON_DOLARES: v }, TERMINOS, FECHA)).toBe(TERMINOS);
});
