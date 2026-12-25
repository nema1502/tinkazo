import { altaPagoActivo } from "./alta-config";
import type { ProductoALaVenta } from "./alta-oferta";
import { network } from "./config";
import { votoPorContenido } from "./cuenta-config";
import { cuentaDelRetiro } from "./retiro-config";
import { entornoDelBuild } from "./venta-piloto";

/**
 * Comprar eventos con Mis dólares (`VITE_COMPRA_CON_DOLARES`), apagado si no está el 1 exacto. Quien lo ofrece pone además el literal de la
 * bandera en su `if`, así apagada el armado no lleva nada de esto.
 */

/**
 * Lo menos que se compra con Mis dólares, y con cuánto abre el contador: cada pago pasa por el proveedor de cuentas, y de a uno no
 * conviene. El precio y el tope los dice el servidor.
 */
export const MINIMO_CON_MIS_DOLARES = 5;

/** Las cantidades que se pueden elegir: las del servidor, desde `MINIMO_CON_MIS_DOLARES`. Vacío: así no se vende. */
export function cantidadesConMisDolares(u: NonNullable<ProductoALaVenta["unidad"]>): number[] {
  const out: number[] = [];
  for (let n = u.minimo; n <= u.maximo && u.paso > 0; n += u.paso) if (n >= MINIMO_CON_MIS_DOLARES) out.push(n);
  return out;
}

/** La cantidad que vale: la elegida si se puede pedir, y si no, la primera. */
export function cantidadConMisDolares(u: NonNullable<ProductoALaVenta["unidad"]>, n: number | null | undefined): number | null {
  const lista = cantidadesConMisDolares(u);
  return n !== null && n !== undefined && lista.includes(n) ? n : (lista[0] ?? null);
}

/** Un toque del contador, sin salirse de lo que se vende. */
export function moverConMisDolares(u: NonNullable<ProductoALaVenta["unidad"]>, n: number, hacia: -1 | 1): number {
  const lista = cantidadesConMisDolares(u);
  const i = lista.indexOf(n);
  return i < 0 ? (lista[0] ?? n) : (lista[Math.min(lista.length - 1, Math.max(0, i + hacia))] ?? n);
}

/**
 * Se puede ofrecer en este sitio: la bandera, la red principal, la venta a la vista, el voto por contenido y la cuenta de cobros en la
 * configuración. Si el servicio la atiende ahora se le pregunta aparte (`compra` en `pago-portero.ts`).
 */
export function compraConDolaresActiva(): boolean {
  if (import.meta.env.VITE_COMPRA_CON_DOLARES !== "1") return false;
  return network.name === "mainnet" && altaPagoActivo() && votoPorContenido() && cuentaDelRetiro(entornoDelBuild()) !== null;
}
