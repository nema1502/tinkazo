import { app } from "../state";
import { esDeUnEvento } from "../sorteo-clave";

/**
 * La cuenta de una tanda de un evento de la v3 (`tanda-en-pantalla.ts`), bajada con la lista ya cerrada y no en el toque de Sortear
 * (docs/ux.md, principio 9): el wifi de un evento se cae justo ahí. Un sorteo de la v2 no la baja nunca.
 */
type Cuenta = typeof import("./tanda-en-pantalla");
let pedida: Promise<Cuenta> | null = null;

const traerla = (): Promise<Cuenta> => import("./tanda-en-pantalla");

/** La cuenta, bajada una sola vez. Si falla, el pedido siguiente la vuelve a bajar. */
export function bajarLaTanda(traer = traerla): Promise<Cuenta> {
  const esta = (pedida ??= traer());
  esta.catch(() => {
    if (pedida === esta) pedida = null;
  });
  return esta;
}

/** Cada cuánto se vuelve a pedir si no bajó. */
export const OTRA_VEZ_MS = 5_000;
let insistiendo = false;

/** Con la lista cerrada en la pantalla: la baja ya, y si no hay internet insiste hasta que llega, se sortea o se suelta la lista. */
export async function adelantarLaTanda(traer = traerla): Promise<void> {
  if (insistiendo) return;
  insistiendo = true;
  try {
    while (esDeUnEvento(app.frozen) && !app.drawn) {
      const llego = await bajarLaTanda(traer).then(() => true, () => false);
      if (llego) return;
      await new Promise((r) => setTimeout(r, OTRA_VEZ_MS));
    }
  } finally {
    insistiendo = false;
  }
}
