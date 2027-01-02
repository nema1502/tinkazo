import { costosDelBuild } from "./costos-config";
import type { FormaConCosto, PagosDelPortero } from "./pago-portero";
import type { PagoArmado } from "./pagos-regla";

/**
 * Con qué costo se arma un pago mientras cambian los costos.
 *
 * Los servicios y las páginas no cambian en el mismo segundo. El sitio sabe el costo de ahora y, mientras dura el cambio, el de
 * antes (`costos-config.ts`), y el servicio de comisiones dice cuáles acepta. Se elige antes de mostrarlo: la ventana dice ese, lo
 * armado lleva ese y la billetera firma solo ese. Nunca se toma un monto que no esté en la configuración del sitio, diga lo que diga
 * el servicio. Sin un costo de antes hay uno solo y no se pregunta nada.
 */

/**
 * Por qué se cobra: pagar el premio de un sorteo, retirar o `envio`, el premio que se manda desde el resultado de una campaña. Ese
 * envío sale por la forma `retiro` y cuesta lo mismo que un premio.
 */
export type LoQueCuesta = FormaConCosto | "envio";

const costosPara = (env: Record<string, unknown>, que: LoQueCuesta): bigint[] => costosDelBuild(env, que === "retiro" ? "retiro" : "premio");

/**
 * ¿El servicio de comisiones acepta ese costo? Uno que no trae `costos` acepta solo el que dice en el campo de siempre. En un envío vale
 * el de un premio o el de un retiro: un servicio de antes, con un solo costo, puede decir solo el del retiro.
 */
export function aceptaElCosto(pagos: Pick<PagosDelPortero, "costoPremio" | "costoRetiro" | "costos">, forma: LoQueCuesta, costo: bigint | null): boolean {
  if (costo === null) return false;
  if (forma === "envio") return aceptaElCosto(pagos, "premio", costo) || aceptaElCosto(pagos, "retiro", costo);
  if (pagos.costos) return pagos.costos[forma].includes(costo);
  return (forma === "premio" ? pagos.costoPremio : pagos.costoRetiro) === costo;
}

/**
 * El costo con que se revisa lo armado: siempre uno de la configuración del build. Mientras dura un cambio hay dos (`costos-config.ts`),
 * y es el que la ventana mostró y puso en el segundo pago. Con cualquier otro monto vale el de ahora, y la regla lo rechaza.
 */
export function costoDeLoArmado(env: Record<string, unknown>, que: LoQueCuesta, leido: PagoArmado | null): bigint | null {
  const costos = costosPara(env, que);
  return costos.find((c) => c === leido?.operaciones[1]?.monto) ?? costos[0] ?? null;
}

/**
 * El costo con que se arma el próximo pago de esa cuenta, o `null` si no se cobra: el de ahora o, si el servicio solo conoce el de
 * antes, el de antes. `elegir` decide entre los que se aceptan, con el de ahora primero. Si el servicio no contesta decide igual, entre
 * los dos: la billetera vuelve a preguntar antes de pedir la firma.
 */
export const costoQueAtiende = async (...de: Parameters<typeof costoConRespuesta>): Promise<bigint | null> => (await costoConRespuesta(...de)).costo;

/** Lo mismo, y si es el que dijo el servicio. Sin respuesta, o si no toma ninguno de los dos, `dicho` es falso: conviene volver a preguntar. */
export async function costoConRespuesta(
  env: Record<string, unknown>,
  que: LoQueCuesta,
  cuenta: string,
  elegir: (costos: readonly bigint[]) => bigint | undefined = (l) => l[0],
): Promise<{ costo: bigint | null; dicho: boolean }> {
  const costos = costosPara(env, que);
  const deAhora = costos[0] ?? null;
  if (costos.length < 2) return { costo: deAhora, dicho: true };
  const [{ configDelPortero }, { mirarPagos }] = await Promise.all([import("./patrocinio-config"), import("./pago-portero")]);
  const url = configDelPortero().url;
  const lectura = url ? await mirarPagos(url, cuenta) : null;
  if (lectura?.tipo !== "pagos") return { costo: elegir(costos) ?? deAhora, dicho: false };
  const suyo = elegir(costos.filter((c) => aceptaElCosto(lectura.pagos, que, c)));
  return { costo: suyo ?? deAhora, dicho: suyo !== undefined };
}

/** Los premios de una campaña que faltan mandar, contando el que se manda ahora: cuánto suman y cuántos son. */
export interface PremiosQueQuedan {
  total: bigint;
  cuantos: number;
  /** El sorteo se pagó con el precio de antes, con el costo de mandar que había ese día, o no se pudo ver con cuál. */
  deAntes?: true;
}

/**
 * El costo de mandar un premio de una campaña cuando se aceptan dos. Quien abrió su campaña antes del cambio cargó lo que le dijo esa
 * página: vale el de ahora solo si con él su saldo alcanza para todos los premios que le quedan. Si no, el menor de los dos, también
 * cuando no alcanza con ninguno: entre los que quedan puede haber uno que ya se pagó y todavía figura en camino, y cobrar el de ahora
 * dejaría sin salir al último. Si no alcanza ni para este, la ventana dice cuánto falta con ese mismo costo. Una pagada con el
 * precio de antes (`deAntes`) paga siempre el menor, que es el que vio quien la organizó, aunque le sobre saldo.
 */
export function costoParaElEnvio(costos: readonly bigint[], p: { saldo: bigint; llega: bigint; quedan?: PremiosQueQuedan | undefined }): bigint | undefined {
  const { total, cuantos } = p.quedan ?? { total: p.llega, cuantos: 1 };
  const menor = [...costos].sort((a, b) => (a < b ? -1 : 1))[0];
  return p.quedan?.deAntes ? menor : (costos.find((c) => p.saldo >= total + c * BigInt(cuantos)) ?? menor);
}
