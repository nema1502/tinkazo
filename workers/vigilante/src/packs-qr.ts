/**
 * Lo que el vigilante mira de la venta de packs con el QR del banco (`packsConQr` en el estado del portero, issue 486). Sin ese bloque la venta no
 * está configurada y no hay nada que mirar. Un número que falta no es un problema: lo que no se entiende no se avisa como si lo fuera.
 */

/** Cuándo avisa cada cosa. */
export const COMISION_MINIMA = 5;
export const TRABADO_S = 600;
export const SIN_PACK_POR_DIA = 3;
export const PACKS_DE_MARGEN = 10;
/** Lo que ponemos en siete días por lo que descuentan las apps, en dólares. */
export const PUSIMOS_POR_SEMANA = 15;

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto => (x && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : {});
const numero = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" && /^\d{1,12}(?:\.\d+)?$/.test(x) ? Number(x) : null);

/**
 * Lo de los depósitos (`deposito`, adentro del mismo bloque): cada red con su comisión, su fondo para completar y, donde se vacía a mano, su caja
 * contra lo cobrado. Un depósito sin cobrar o que espera un toque ya va con los del QR.
 */
function problemasDelDeposito(x: unknown): Array<{ clave: string; problema: string }> {
  const d = objeto(x);
  const redes = (Array.isArray(d.redes) ? d.redes : []).map(objeto);
  const alguna = (f: (r: Objeto) => boolean): boolean => redes.some(f);
  const mas = (y: unknown): boolean => (numero(y) ?? 0) > 0;
  const todas: Array<[boolean, string, string]> = [
    [alguna((r) => mas(r.cajaFalta)), "packs-caja-falta", "en la caja de una red hay menos que lo cobrado"],
    [mas(d.cobrosDeMas), "packs-cobro-de-mas", "entró a la caja un pago que no era de ninguna compra"],
    [mas(d.cobrosPerdidos), "packs-cobro-perdido", "un cobro entregado no quedó firme y no se pudo repetir"],
    [d.porQueNo === "proveedor", "packs-deposito-cerrado", "ninguna red recibe depósitos"],
    [alguna((r) => r.cajaLlena === true), "packs-caja-llena", "la caja de una red llegó a su tope y hay que vaciarla"],
    [alguna((r) => (numero(r.enVueloSegundos) ?? 0) > TRABADO_S), "packs-deposito-trabado", "el cobro de un depósito lleva más de 10 minutos sin entrar"],
    [alguna((r) => r.comisionBaja === true), "packs-comision-red", "queda poca comisión en una red de los depósitos"],
    [alguna((r) => r.fondoBajo === true), "packs-fondo", "queda poco para completar lo que descuenta una app"],
    [mas(d.ajenas), "packs-ajenas", "alguien mandó otra moneda o usó otra red"],
    [(numero(d.pusimosSemana) ?? 0) >= PUSIMOS_POR_SEMANA, "packs-pusimos", "en la semana pusimos mucho por lo que descuentan las apps"],
  ];
  return todas.flatMap(([pasa, clave, problema]) => (pasa ? [{ clave, problema }] : []));
}

export function problemasDeLosPacks(estado: unknown): Array<{ clave: string; problema: string }> {
  const p = objeto(objeto(estado).packsConQr);
  const salen: Array<{ clave: string; problema: string }> = [];
  const si = (pasa: boolean, clave: string, problema: string): void => void (pasa && salen.push({ clave, problema }));
  const mas = (x: unknown, que: number): boolean => (numero(x) ?? 0) > que;
  const comision = numero(p.comision);
  const guardado = objeto(p.guardado);
  const [debe, hay, packs] = [numero(guardado.debe), numero(guardado.hay), numero(guardado.packs)];
  si(p.turnoAjeno === true, "packs-turno-ajeno", "alguien usó la cuenta que cobra los packs");
  si(mas(p.sinRecibir, 0) || p.porQueNo === "proveedor", "packs-proveedor", "la venta con QR está cerrada, o hay pagos que no llegaron");
  si(mas(objeto(p.turnoEnVuelo).segundos, TRABADO_S), "packs-turno-trabado", "un cobro de packs lleva más de 10 minutos sin entrar");
  si(mas(p.sinCobrarSegundos, TRABADO_S), "packs-sin-cobrar", "un pago autorizado lleva más de 10 minutos sin cobrarse");
  si(comision !== null && comision < COMISION_MINIMA, "packs-comision", "a la cuenta que cobra los packs le queda poca comisión");
  si(debe !== null && hay !== null && packs !== null && (hay < debe || packs < PACKS_DE_MARGEN), "packs-xlm", "el XLM guardado no cubre lo vendido, o está por no cubrirlo");
  si(mas(p.sinPackHoy, SIN_PACK_POR_DIA), "packs-sin-pack", "varios pagos de hoy terminaron sin pack");
  si(mas(p.enToque30, 0), "packs-toque", "hay compras pagadas que esperan la confirmación de quien compró");
  return [...salen, ...problemasDelDeposito(p.deposito)];
}
