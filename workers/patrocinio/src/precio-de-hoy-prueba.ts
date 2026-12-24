/**
 * El precio de la venta por unidad para las pruebas, leído de `[env.mainnet.vars]` de `wrangler.toml`: así el número vive en un
 * solo lugar y cambiarlo no obliga a tocar cada prueba. No entra en el Worker.
 */
import { readFileSync } from "node:fs";
import { type Producto, leerPrecios } from "./config";

const texto = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
const mainnet = texto.slice(texto.indexOf("[env.mainnet.vars]"));

/** `PRECIOS` de la red principal, tal como está escrita. */
export const PRECIOS_DE_HOY = /^PRECIOS = "([^"]*)"/m.exec(mainnet)?.[1] ?? "";

/** El producto por unidad de hoy: el precio de un evento. */
export const UNIDAD_DE_HOY: Producto = (() => {
  const unidad = leerPrecios(PRECIOS_DE_HOY)?.find((p) => p.id === "sorteo");
  if (!unidad) throw new Error("wrangler.toml no trae el producto por unidad en la red principal");
  return unidad;
})();

/** Un monto en diezmillonésimas como lo escribe Horizon, con siete decimales. */
export const comoHorizon = (monto: number): string => `${Math.floor(monto / 10_000_000)}.${String(monto % 10_000_000).padStart(7, "0")}`;
