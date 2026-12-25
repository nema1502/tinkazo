/**
 * El aviso de que alguien ganó en un evento pagado. Lo manda la sala de las campañas, de servidor a servidor y con el mismo secreto del acceso
 * de quien organiza (`acceso-organizadora.ts`): sin CORS y sin sesión. Lo que se anota y para qué sirve está en `ganadoras.ts`.
 *
 *   POST /v1/alta/ganadora   {evento, puesto, organizadora, cuenta, monto, hasta, mandado}   cabecera x-sala-secreto
 *        200 {ok:true}    400 forma | puesto | plazo    401 secreto    403 evento-sin-pagar    409 cuentas    503 apagada
 *        Con mandado:true, la red ya muestra que ese premio le llegó a esa cuenta: se anota eso, y nada más.
 *
 * Se puede repetir. Nunca se anotan la cuenta, el evento ni el puesto en el registro.
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import { FORMA_EVENTO, leerPedidoDeLaSala } from "./acceso-organizadora";
import type { Config } from "./config";
import type { Anotada, AvisoDeGanadora } from "./ganadoras";
import { json } from "./http";

const ESTADOS: Readonly<Record<Exclude<Anotada, "ok">, number>> = { puesto: 400, plazo: 400, "evento-sin-pagar": 403, cuentas: 409 };

const entero = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const cuentaG = (x: unknown): x is string => typeof x === "string" && StrKey.isValidEd25519PublicKey(x);

/** Lee el cuerpo del aviso. Lo que no tiene exactamente su forma, null. */
export function leerAvisoDeGanadora(cuerpo: unknown): AvisoDeGanadora | null {
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return null;
  const { evento, puesto, organizadora, cuenta, monto, hasta, mandado } = cuerpo as Record<string, unknown>;
  if (typeof evento !== "string" || !FORMA_EVENTO.test(evento) || !entero(puesto) || !entero(hasta) || typeof mandado !== "boolean") return null;
  if (!cuentaG(organizadora) || !cuentaG(cuenta) || typeof monto !== "string" || !/^[1-9]\d{0,18}$/.test(monto)) return null;
  return { evento, puesto, organizadora, cuenta, monto: BigInt(monto), hasta, mandado };
}

/** La puerta del Worker para el aviso. Null si no es esa ruta, o no es la red principal. `anotar` contesta null si no hay dónde anotar. */
export async function atenderGanadora(
  request: Request,
  cfg: Config,
  secreto: string | undefined,
  anotar: (aviso: AvisoDeGanadora) => Promise<Anotada | null>,
): Promise<Response | null> {
  if (cfg.red !== "mainnet" || new URL(request.url).pathname !== "/v1/alta/ganadora") return null;
  const leido = await leerPedidoDeLaSala(request, cfg, secreto);
  if ("respuesta" in leido) return leido.respuesta;
  const aviso = leerAvisoDeGanadora(leido.cuerpo);
  if (aviso === null) return json({ motivo: "forma" }, 400);
  try {
    const como = await anotar(aviso);
    if (como === null) return json({ motivo: "apagada" }, 503);
    return como === "ok" ? json({ ok: true }, 200) : json({ motivo: como }, ESTADOS[como]);
  } catch {
    return json({ motivo: "interno" }, 500);
  }
}
