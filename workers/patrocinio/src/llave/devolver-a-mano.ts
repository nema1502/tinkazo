/**
 * Devolver a mano un sello tardío con la llave que no volvió solo:
 *
 *   POST /v1/admin/llave/devolver  {hash, ref}   (con la clave de operar, solo en la red principal y con la llave prendida)
 *        200 {ok, repetido, devueltos, sorteos: {quedan, proximoVence}}
 *        400 cuerpo   404 sello   409 no-fallo | no-pendiente | en-prueba | sin-consumo   503 apagado {detalle: "tablas-llave"}
 *
 * `hash` es el de la transacción del sello, entero, como está en `devoluciones_pendientes` del exporte, y `ref`, lo que lo explica.
 * Antes se mira ese sello en la red: lo que se devuelve es lo que gastó uno que el contrato rechazó por la ronda.
 *
 * No crea sorteos (`Cupos.devolverSelloAMano`): a su persona le vuelve lo que ese sello gastó, una sola vez, y solo si entró,
 * falló y quedó pendiente. `no-fallo` es también uno cuya lista quedó sellada por otro envío (`ajeno` o `ajeno-por-ver`):
 * devolverlo dejaría pagar otro sello de lo mismo. El de una cuenta G da `404 sello`: ese se da con `scripts/cupones.mjs dar`.
 *
 * Queda anotado en `devoluciones` y en `devoluciones_a_mano`. La bitácora lleva el motivo, las cifras y el principio del hash, y la
 * respuesta no dice de quién es.
 */
import type { Cupos, Sql } from "../cupos";
import type { Respuesta } from "../servicio";

export interface DependenciasDeDevolver {
  sql: Sql;
  cupos: Cupos;
  reloj?: () => number;
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
}

const FORMA_HASH = /^[0-9a-f]{64}$/;
/** La misma forma que el `ref` de lo demás que se hace a mano (`admin.ts`). */
const FORMA_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });

/** El pedido: el hash entero y su referencia, y nada más (ni cuántos sorteos ni de quién: eso lo dice el sello). */
function leerPedido(datos: unknown): { hash: string; ref: string } | null {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const o = datos as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "hash" && k !== "ref")) return null;
  const { hash, ref } = o;
  if (typeof hash !== "string" || !FORMA_HASH.test(hash) || typeof ref !== "string" || !FORMA_REF.test(ref)) return null;
  return { hash, ref };
}

/** Síncrona: mirar y devolver es una sola jugada. */
export function devolverSelloAMano(d: DependenciasDeDevolver, datos: unknown): Respuesta {
  const pedido = leerPedido(datos);
  if (!pedido) return r(400, { motivo: "cuerpo" });
  const fila = d.sql.exec("SELECT persona, estado, ronda, huella_lista FROM sellos_llave WHERE hash_interno = ?", pedido.hash).toArray()[0];
  if (!fila) return r(404, { motivo: "sello" });
  if (fila.estado !== "fallo") return r(409, { motivo: "no-fallo" });
  const ahora = (d.reloj ?? (() => Date.now()))();
  const res = d.cupos.devolverSelloAMano(pedido.hash, ahora, { ref: pedido.ref, ronda: Number(fila.ronda), huellaLista: String(fila.huella_lista) });
  switch (res.que) {
    case "sin-tabla":
      return r(503, { motivo: "apagado", detalle: "tablas-llave" });
    case "sello":
      return r(404, { motivo: "sello" });
    case "devuelto":
      d.registrar?.("admin-llave-devuelto", { hash: pedido.hash.slice(0, 8), motivo: res.motivo, sorteos: res.sorteos, aNuevo: res.aNuevo });
      break;
    case "repetido":
      break;
    default:
      return r(409, { motivo: res.que });
  }
  // Lo que le queda a la persona es su bolsa, con sus cuentas de antes unidas: lo mismo que ve ella (#570).
  const q = d.cupos.quedanDeLaBolsa(String(fila.persona), ahora);
  return r(200, { ok: true, repetido: res.que === "repetido", devueltos: res.sorteos, sorteos: { quedan: q.quedan, proximoVence: q.proximoVence } });
}
