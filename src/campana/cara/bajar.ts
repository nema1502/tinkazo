/** Baja los muñecos (`munecos.ts`, y con él el 3D) para las dos páginas de quien participa: aparte, con la página quieta y sin que nadie los espere. */
import { cargaOpcional } from "../../carga-opcional";

type Munecos = typeof import("./munecos");

/** Lo que se espera después de cada vez que no bajó, en ms. */
const ESPERAS_MS = [2_000, 8_000, 30_000, 0];

/** Con ahorro de datos, o con una conexión de las más lentas, no se baja nada que la persona no haya pedido: en su lugar queda el premio. */
export function cuidaLosDatos(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return c?.saveData === true || /2g/.test(c?.effectiveType ?? "") || (typeof matchMedia === "function" && !!matchMedia("(prefers-reduced-data: reduce)")?.matches);
}

let bajando: Promise<Munecos | null> | null = null;

/** Los muñecos, o `null` si no bajaron. `ocupada`: cuándo no se dibuja a nadie. */
export const losMunecos = (ocupada: () => boolean): Promise<Munecos | null> => (bajando ??= bajar(ocupada));

async function bajar(ocupada: () => boolean): Promise<Munecos | null> {
  await new Promise<void>((listo) => {
    if (window.requestIdleCallback) window.requestIdleCallback(() => listo(), { timeout: 2_000 });
    else window.setTimeout(listo, 300);
  });
  for (const espera of ESPERAS_MS) {
    if (cuidaLosDatos()) break;
    const m = await cargaOpcional(import("./munecos"));
    if (m) {
      m.prepararMunecos(ocupada);
      return m;
    }
    await new Promise((listo) => window.setTimeout(listo, espera));
  }
  // Quien venga después lo prueba de nuevo: la conexión pudo cambiar.
  bajando = null;
  return null;
}
