import { cargarEstilosDeLaHerramienta } from "../herramienta-carga";
import { ponerMasFormas } from "./ficha";
import { cuandoTermineLaOferta } from "./oferta-de-entrada";
import { listaBloqueada, parseNames } from "./participants";
import { actualizarPaso } from "./siguiente";

/** Lo de la herramienta que usan los pasos de Luma. Se les entrega: si lo importaran ellos, el armado partiría lo que ella baja junto. */
const laHerramienta = { cargarEstilosDeLaHerramienta, ponerMasFormas, cuandoTermineLaOferta, listaBloqueada, parseNames, actualizarPaso };
export type LaHerramienta = typeof laHerramienta;

/** Los pasos de Luma (`luma-ayuda.ts`) bajan con la página ya abierta. Si todavía no llegaron, el toque en Luma pide el archivo igual. */
export async function iniciarLuma(): Promise<void> {
  const sinPasos = new AbortController();
  document.getElementById("luma-q")?.addEventListener("click", () => document.getElementById("csv-luma")?.click(), { signal: sinPasos.signal });
  const m = await import("./luma-ayuda").catch(() => null);
  if (!m) return;
  sinPasos.abort();
  m.initLumaAyuda(laHerramienta);
}
