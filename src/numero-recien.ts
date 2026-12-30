import { PLAZO_DEL_RELAY_MS, conPlazo } from "./pedido-con-plazo";
import { fetchRound, type RoundSignature } from "./protocol/quicknet";

/** Si `fetchRound` falló porque una fuente contestó que ese número todavía no salió, y no por la conexión. */
export const todaviaNo = (e: unknown): boolean => e instanceof Error && /^relay (404|425)$/.test(e.message);

/**
 * Pide el número antes de su hora, según el reloj del aparato, que puede ir atrasado: una vuelta por las fuentes, sin pausas. Si una no
 * contesta sigue con otra, y con la primera que dice que todavía no salió alcanza, por sus dos rutas: volver a probar no lo adelanta.
 */
export function preguntarYa(ronda: number): Promise<RoundSignature> {
  const pedir = conPlazo(fetch, PLAZO_DEL_RELAY_MS);
  let dijeronQueNo = 0;
  const fetchFn: typeof fetch = async (entrada, op) => {
    if (dijeronQueNo > 1) throw new Error("relay 404");
    const r = await pedir(entrada, op);
    if (r.status === 404) dijeronQueNo++;
    else if (r.status === 425) dijeronQueNo = 2;
    return r;
  };
  return fetchRound(ronda, { attempts: 4, delayMs: 0, fetchFn });
}
