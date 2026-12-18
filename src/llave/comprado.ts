/**
 * El cupón y la compra con la llave del aparato en el sitio (#552): las rutas 11 a 13 del portero (`portero-llave.ts`), con la
 * forma que ya usan las pantallas de la cuenta de Google (`alta-api.ts`). Así Sumar sorteos, la ventana de los paquetes y el
 * cupón no necesitan saber por cuál de los dos caminos llegan los sorteos: cambia solo de quién son. Con la llave quedan a nombre
 * de la cuenta de Tinkazo de la persona y se sellan con la llave.
 *
 * Nada de esto lanza: los errores vuelven con su clave de texto, como en `alta-api.ts`.
 */
import { CLAVES_DEL_PAGO, type CanjeDeCupon, type ErrorDeAlta, type OrdenDePago, type PagoDeOrden, type ResultadoDeAlta, errorDeRespuesta, leerOrdenDePago } from "../stellar/alta-api";
import type { ClientePortero, RespuestaDelPortero } from "./portero-llave";

/** Lo que el sitio puede hacer con la llave: canjear un cupón, pedir una orden y preguntar si se pagó. */
export interface LoCompradoDeLaLlave {
  canjear(codigo: string): Promise<ResultadoDeAlta<CanjeDeCupon>>;
  orden(producto: string, cantidad?: number): Promise<ResultadoDeAlta<OrdenDePago>>;
  pago(id: string): Promise<ResultadoDeAlta<PagoDeOrden>>;
}

export interface OpcionesDeLoComprado {
  /** La sesión del portero de quien está adentro, o null si no hay (o no quiso confirmar con Google). */
  sesion: () => Promise<string | null>;
  /** El portero ya no acepta esta sesión: se olvida, así lo próximo pide entrar de nuevo. */
  olvidar?: (sesion: string) => void;
  idioma?: () => string;
  ahora?: () => number;
}

const SERVICIO = "altaErrServicio";
const fallo = (motivo: string, estado: number, clave = SERVICIO): ErrorDeAlta => ({ ok: false, clave, vars: {}, motivo, estado });

/**
 * Las claves propias de cada ruta con la llave, encima de las del cupón de siempre. En el cupón, el lote ya usado no dice que sus
 * sorteos están en esta cuenta: la misma persona pudo usarlo con su cuenta de Google, y allá quedan. En la orden, lo que no se vende ahora (la
 * bolsa de la llave, una pausa, el producto) dice que ese paquete no está a la venta ahora. En el pago, lo apagado es no poder
 * leer los pagos.
 */
const PROPIAS = {
  cupon: { "lote-usado": "altaErrLoteLlave" } as Readonly<Record<string, string>>,
  orden: { ...CLAVES_DEL_PAGO.orden, bolsa: "pagoNoALaVenta", apagado: "pagoNoALaVenta", forma: SERVICIO },
  pago: { ...CLAVES_DEL_PAGO.pago, apagado: "pagoErrRed" },
} as const;

export function loCompradoConLaSesion(cliente: Pick<ClientePortero, "cupon" | "orden" | "pago">, o: OpcionesDeLoComprado): LoCompradoDeLaLlave {
  const opciones = () => ({ idioma: o.idioma?.() ?? "es", ahora: o.ahora ?? Date.now });

  /** Con la sesión, el pedido; sin ella, que hay que entrar. Un `sesion` del portero la olvida. */
  async function con<R extends "cupon" | "orden" | "pago", T>(ruta: R, pedir: (sesion: string) => Promise<RespuestaDelPortero<R>>, leer: (cuerpo: RespuestaDelPortero<R> & { tipo: "ok" }) => T | null): Promise<ResultadoDeAlta<T>> {
    let sesion: string | null = null;
    try {
      sesion = await o.sesion();
    } catch {
      sesion = null;
    }
    if (!sesion) return fallo("sin-token", 0, "clErrSesion");
    let r: RespuestaDelPortero<R>;
    try {
      r = await pedir(sesion);
    } catch {
      return fallo("sin-red", 0);
    }
    if (r.tipo === "ok") {
      const datos = leer(r as RespuestaDelPortero<R> & { tipo: "ok" });
      return datos === null ? fallo("respuesta", r.estado) : { ok: true, datos };
    }
    if (r.tipo !== "error") return fallo("sin-red", 0);
    if (r.motivo === "sesion") o.olvidar?.(sesion);
    return errorDeRespuesta(r.estado, r.cuerpo, opciones(), PROPIAS[ruta]);
  }

  return {
    canjear: (codigo) =>
      con(
        "cupon",
        (s) => cliente.cupon(s, codigo),
        (r) => ({ ok: true as const, repetido: r.cuerpo.repetido, sorteosSumados: r.cuerpo.sorteosSumados, sorteos: r.cuerpo.sorteos, sigue: "lista" as const }),
      ),
    orden: (producto, cantidad) =>
      con(
        "orden",
        (s) => cliente.orden(s, producto, cantidad),
        (r) => leerOrdenDePago(r.cuerpo.orden, producto),
      ),
    pago: (id) =>
      con(
        "pago",
        (s) => cliente.pago(s, id),
        (r) => (r.cuerpo.pagada ? { pagada: true as const, sorteos: r.cuerpo.sorteos, sigue: "lista" as const } : { ...r.cuerpo }),
      ),
  };
}
