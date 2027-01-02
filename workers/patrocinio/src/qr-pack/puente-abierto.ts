/**
 * Si el puente que lleva lo cobrado a Stellar dice que se puede cobrar. Solo un no claro cierra la venta: si no contesta se vende igual, porque lo
 * cobrado queda en la cuenta de paso y sale cuando el puente vuelve.
 */
import type { Fetch } from "../servidores";

const PUENTE = "https://puente.tinkazo.app/";
const ESPERA_MS = 2_000;

export async function elPuenteCobra(f: Fetch): Promise<boolean> {
  try {
    const r = await f(PUENTE, { headers: { Accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(ESPERA_MS) });
    const x: unknown = r.ok ? await r.json() : null;
    return !(x !== null && typeof x === "object" && (x as { cobrar?: unknown }).cobrar === false);
  } catch {
    return true;
  }
}
