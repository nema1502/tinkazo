/**
 * Si hoy se puede pagar un pack con dólares digitales, preguntado sin nadie adentro: lo mismo que mira la herramienta antes de ofrecerlo
 * (`con-mis-dolares.ts`), con lo justo para la página de precios, que no lleva nada de la huella. Sin respuesta, no.
 */
import { senalConPlazo } from "../senal-con-plazo";
import { compraConDolaresActiva } from "../stellar/compra-config";
import { mirarPagos } from "../stellar/pago-portero";
import { cuentaDelRetiro } from "../stellar/retiro-config";
import { entornoDelBuild } from "../stellar/venta-piloto";

const PLAZO_MS = 3_000;

/** Si el servicio vende hoy a quien entra con la cuenta de Tinkazo: el `venta` de `GET /v1/llave/comprado`. */
async function vendeConLaPropia(url: string): Promise<boolean> {
  const r = await fetch(`${url}/v1/llave/comprado`, { cache: "no-store", credentials: "omit", signal: senalConPlazo(PLAZO_MS) });
  return r.ok && ((await r.json()) as { venta?: unknown } | null)?.venta === true;
}

/** `propia`: va a comprar con la cuenta de Tinkazo, que además pide la venta con la llave. Nunca lanza. */
export async function losDolaresSeAtienden(url: string, propia: boolean): Promise<boolean> {
  const cuenta = cuentaDelRetiro(entornoDelBuild());
  if (!compraConDolaresActiva() || !cuenta) return false;
  const [l, vende] = await Promise.all([mirarPagos(url, cuenta), propia ? vendeConLaPropia(url).catch(() => false) : true]);
  return vende && l.tipo === "pagos" && l.pagos.compra === true;
}
