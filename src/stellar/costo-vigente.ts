import { costosDelBuild } from "./costos-config";
import type { FormaDelPago, PagosDelPortero } from "./pago-portero";

/**
 * Con qué costo se arma un pago mientras cambian los costos.
 *
 * Los servicios y las páginas no cambian en el mismo segundo. El sitio sabe el costo de ahora y, mientras dura el cambio, el de
 * antes (`costos-config.ts`), y el servicio de comisiones dice cuáles acepta. Se elige antes de mostrarlo: la ventana dice ese, lo
 * armado lleva ese y la billetera firma solo ese. Nunca se toma un monto que no esté en la configuración del sitio, diga lo que diga
 * el servicio. Sin un costo de antes hay uno solo y no se pregunta nada.
 */

/** ¿El servicio de comisiones acepta ese costo en esa forma? Uno que no trae `costos` acepta solo el que dice en el campo de siempre. */
export function aceptaElCosto(pagos: Pick<PagosDelPortero, "costoPremio" | "costoRetiro" | "costos">, forma: FormaDelPago, costo: bigint | null): boolean {
  if (costo === null) return false;
  if (pagos.costos) return pagos.costos[forma].includes(costo);
  return (forma === "premio" ? pagos.costoPremio : pagos.costoRetiro) === costo;
}

/**
 * El costo con que se arma el próximo pago de esa cuenta, o `null` si no se cobra: el de ahora o, si el servicio solo conoce el de
 * antes, el de antes. Si no contesta vale el de ahora, y la billetera vuelve a preguntar antes de pedir la firma.
 */
export async function costoQueAtiende(env: Record<string, unknown>, forma: FormaDelPago, cuenta: string): Promise<bigint | null> {
  const costos = costosDelBuild(env, forma);
  const deAhora = costos[0] ?? null;
  if (costos.length < 2) return deAhora;
  const [{ configDelPortero }, { mirarPagos }] = await Promise.all([import("./patrocinio-config"), import("./pago-portero")]);
  const url = configDelPortero().url;
  if (!url) return deAhora;
  const lectura = await mirarPagos(url, cuenta);
  if (lectura.tipo !== "pagos") return deAhora;
  return costos.find((c) => aceptaElCosto(lectura.pagos, forma, c)) ?? deAhora;
}
