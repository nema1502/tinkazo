/**
 * El relleno de las huellas de los regalos de antes (contrato de las rutas, ruta 12):
 *
 *   POST /v1/admin/regalos/huellas  {despues, cuantos}   (con la clave de administración, solo en la red principal)
 *        200 {vistos, guardados, sinCorreo, pasajeras, repetidas, faltan, siguiente}   400 forma   409 relleno-en-curso
 *        503 apagado {detalle}
 *
 * Los regalos de bienvenida que dio el proveedor sin la huella del correo de su persona en `regalos_unicos` (los de antes de la
 * llave, los que se dieron con la llave apagada, y los que la bienvenida dio pendientes sin poder leer la ficha) podrían dejar
 * que la misma persona reciba otro regalo por la llave. Esto recorre esos regalos en orden, de a `cuantos` (hasta 10) después
 * del regalo `despues`, y concilia cada uno como el conciliador de fondo (`conciliacion.ts`, `conciliarRegalo`), sin pisar
 * ninguna fila:
 *  - con su correo, la huella con el camino `proveedor` (`guardados`);
 *  - si esa huella ya tenía fila por otro regalo (otra persona del proveedor con el mismo correo, o la llave), una fila propia
 *    con el camino `proveedor-repetido` y la clave `<huella>|<ref>` (`repetidas`; si era la de la llave, ese regalo del
 *    proveedor fue uno de más: `regalo-de-mas` en la bitácora, y no se le quita nada a nadie);
 *  - sin correo que leer (sin su fila, con dos o sin correo), una fila de marca con el camino `proveedor-sin-correo` y la clave
 *    `sin-correo|<ref>` (`sinCorreo`), como deja `/v1/alta/gratis`.
 * Un regalo que ya tiene su fila no se vuelve a preguntar: correrlo dos veces no cambia nada. Salvo uno que el conciliador sacó
 * de la cuenta sin ficha (su marca `proveedor-sin-ficha`): el relleno vuelve a pedir su ficha y, si ya se lee, cambia la marca
 * por su fila de verdad (cuenta como las demás). Si todavía no se lee, la marca queda, cuenta en `pasajeras` y el lote sigue con
 * el próximo, así uno roto nunca traba al relleno. `faltan` es cuántos regalos del
 * proveedor quedan sin conciliar en todo el portero (la cuenta guardada, al día): el relleno terminó cuando vale 0, y mientras
 * sea mayor que 0 el regalo de la llave está cerrado. Con la llave prendida, el conciliador de fondo hace lo mismo solo.
 *
 * Las fichas salen por el mismo turno que las del regalo de las altas, como fondo (`TurnoDeFichas`): nunca ocupan el lugar de
 * las altas, con su tope en vuelo y por minuto, y una pausa tras una que el proveedor no pudo dar. Si el turno no tiene lugar,
 * el lote se corta sin pedir; una ficha pasajera (un 429, lenta, 5xx) no deja nada, arma la pausa y corta el lote. En los dos
 * casos `siguiente` queda justo antes de ese regalo, así el pedido que sigue empieza por él. Sin corte, `siguiente` es el último
 * regalo visto, o null cuando no quedan.
 *
 * Un solo relleno a la vez (`409 relleno-en-curso`). Se corre también con la llave apagada: pide solo `CORREO_SECRETO_V1`. El
 * correo vive en memoria y no se guarda ni se anota.
 */
import type { Altas } from "../altas";
import type { Sql } from "../cupos";
import type { TurnoDeFichas } from "../fichas-proveedor";
import type { FichaDelRegalo } from "../pollar";
import type { Respuesta } from "../servicio";
import { conciliarRegalo, esSinFicha, ponerAlDia, repararSinFicha } from "./conciliacion";

export { CAMINO_REPETIDO } from "./conciliacion";

/** Lo más que se procesa por pedido: deja lugar en el tope del proveedor para los ingresos y los regalos de la sala. */
export const RELLENO_MAXIMO = 10;
/**
 * Las tablas de la llave que usa el relleno (con sus índices): sin una de estas no se puede, y contesta 503 `tablas-llave`. Una
 * de las otras que no se pudo crear (las cuentas, los sellos, los frenos) no lo frena.
 */
export const TABLAS_DEL_RELLENO: readonly string[] = ["regalos_unicos", "regalos_unicos_ref", "conciliacion", "regalos_pendientes", "regalos_pendientes_proximo"];

export interface DependenciasRelleno {
  sql: Sql;
  altas: Pick<Altas, "regalosParaCorreo">;
  /** La ficha de una persona del proveedor para la huella de su correo (`Pollar.fichaDelRegalo`). */
  ficha: (usuario: string) => Promise<FichaDelRegalo>;
  /** La huella de un correo (`personas.ts`, con `CORREO_SECRETO_V1`), o null si no tiene forma de correo. */
  huellaDe: (correo: string) => Promise<string | null>;
  /** El turno de las fichas, compartido con el regalo de las altas y el conciliador: su pausa, sus topes y el cerrojo del relleno. */
  turno: TurnoDeFichas;
  reloj?: () => number;
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
}

const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });

/** Un pedido de relleno: `despues` (el id del último regalo visto, 0 para empezar) y `cuantos` (de 1 a 10). */
export function leerPedidoDeRelleno(datos: unknown): { despues: number; cuantos: number } | null {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const o = datos as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "despues" && k !== "cuantos")) return null;
  const { despues, cuantos } = o;
  if (typeof despues !== "number" || !Number.isSafeInteger(despues) || despues < 0) return null;
  if (typeof cuantos !== "number" || !Number.isInteger(cuantos) || cuantos < 1 || cuantos > RELLENO_MAXIMO) return null;
  return { despues, cuantos };
}

export async function rellenarHuellas(d: DependenciasRelleno, datos: unknown): Promise<Respuesta> {
  const pedido = leerPedidoDeRelleno(datos);
  if (!pedido) return r(400, { motivo: "forma" });
  if (!d.turno.tomarRelleno()) return r(409, { motivo: "relleno-en-curso" });
  try {
    return await rellenar(d, pedido);
  } finally {
    d.turno.soltarRelleno();
  }
}

async function rellenar(d: DependenciasRelleno, pedido: { despues: number; cuantos: number }): Promise<Respuesta> {
  const regalos = d.altas.regalosParaCorreo(pedido.despues, pedido.cuantos);
  const deps = { sql: d.sql, ficha: d.ficha, huellaDe: d.huellaDe, turno: d.turno, reloj: d.reloj ?? (() => Date.now()) };
  let vistos = 0;
  let guardados = 0;
  let sinCorreo = 0;
  let pasajeras = 0;
  let repetidas = 0;
  // Regalos del proveedor cuyo correo ya había tenido el de la llave: un regalo de más, solo para la bitácora.
  let repetidasConLlave = 0;
  // El id del último regalo resuelto (o saltado): desde ahí sigue el pedido que viene si el lote se corta.
  let anterior = pedido.despues;
  let corte: number | null = null;
  for (const regalo of regalos) {
    const resultado = esSinFicha(d.sql, `gratis:${regalo.usuario}`) ? await repararSinFicha(deps, regalo) : await conciliarRegalo(deps, regalo);
    // Sin lugar en el turno no se pidió nada: el lote se corta acá.
    if (resultado === "sin-lugar") {
      corte = anterior;
      break;
    }
    vistos++;
    if (resultado === "sigue-sin-ficha") {
      // Su marca queda: cuenta como pasajera, pero no corta el lote.
      pasajeras++;
      anterior = regalo.id;
      continue;
    }
    if (resultado === "pasajera") {
      // El turno ya armó la pausa: el lote se corta y el pedido que sigue vuelve a intentar este regalo.
      pasajeras++;
      corte = anterior;
      break;
    }
    if (resultado === "guardado") guardados++;
    if (resultado === "sin-correo") sinCorreo++;
    if (resultado === "repetida" || resultado === "repetida-con-llave") repetidas++;
    if (resultado === "repetida-con-llave") {
      repetidasConLlave++;
      d.registrar?.("regalo-de-mas", { camino: "llave", origen: "relleno" });
    }
    anterior = regalo.id;
  }
  const ultimo = regalos[regalos.length - 1];
  const siguiente = corte !== null ? corte : regalos.length < pedido.cuantos || !ultimo ? null : ultimo.id;
  const faltan = ponerAlDia(d.sql);
  d.registrar?.("relleno-huellas", { vistos, guardados, sinCorreo, pasajeras, repetidas, repetidasConLlave, faltan, cortado: corte === null ? 0 : 1 });
  return r(200, { vistos, guardados, sinCorreo, pasajeras, repetidas, faltan, siguiente });
}
