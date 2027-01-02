/**
 * Lo que el vigilante mira de la venta de packs con el QR del banco (`packsConQr` en el estado del portero, issue 486). Sin ese bloque la venta no
 * está configurada y no hay nada que mirar. Un número que falta no es un problema: lo que no se entiende no se avisa como si lo fuera.
 */

/** Cuándo avisa cada cosa. */
export const COMISION_MINIMA = 5;
export const TRABADO_S = 600;
export const SIN_PACK_POR_DIA = 3;
export const PACKS_DE_MARGEN = 10;

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto => (x && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : {});
const numero = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" && /^\d{1,12}(?:\.\d+)?$/.test(x) ? Number(x) : null);

export function problemasDeLosPacks(estado: unknown): Array<{ clave: string; problema: string }> {
  const p = objeto(objeto(estado).packsConQr);
  const salen: Array<{ clave: string; problema: string }> = [];
  const si = (pasa: boolean, clave: string, problema: string): void => void (pasa && salen.push({ clave, problema }));
  const mas = (x: unknown, que: number): boolean => (numero(x) ?? 0) > que;
  const comision = numero(p.comision);
  const guardado = objeto(p.guardado);
  const [debe, hay, packs] = [numero(guardado.debe), numero(guardado.hay), numero(guardado.packs)];
  si(p.turnoAjeno === true, "packs-turno-ajeno", "alguien usó la cuenta que cobra los packs");
  si(p.porQueNo === "proveedor", "packs-proveedor", "la venta con QR se cerró sola");
  // Lo que tarda cualquier pago no es un problema: se cuenta el que lleva más de un cuarto de hora.
  si(mas(p.sinRecibir15, 0), "packs-sin-recibir", "hay pagos con QR que no llegaron");
  si(mas(p.pidiendoSegundos, TRABADO_S), "packs-fila", "alguien espera su QR hace más de 10 minutos");
  si(mas(objeto(p.turnoEnVuelo).segundos, TRABADO_S), "packs-turno-trabado", "un cobro de packs lleva más de 10 minutos sin entrar");
  si(mas(p.sinCobrarSegundos, TRABADO_S), "packs-sin-cobrar", "un pago autorizado lleva más de 10 minutos sin cobrarse");
  si(comision !== null && comision < COMISION_MINIMA, "packs-comision", "a la cuenta que cobra los packs le queda poca comisión");
  si(debe !== null && hay !== null && packs !== null && (hay < debe || packs < PACKS_DE_MARGEN), "packs-xlm", "el XLM guardado no cubre lo vendido, o está por no cubrirlo");
  si(mas(p.sinPackHoy, SIN_PACK_POR_DIA), "packs-sin-pack", "varios pagos de hoy terminaron sin pack");
  si(mas(p.devueltasHoy, 0), "packs-devuelto", "el proveedor devolvió un pago con QR");
  si(mas(p.enToque30, 0), "packs-toque", "hay compras pagadas que esperan la confirmación de quien compró");
  si(mas(p.salidasCaidas, 0) || mas(p.salidasLentas, 0), "packs-salida", "alguien se mandó lo que le quedó y no salió, o tarda");
  return salen;
}
