/**
 * Las líneas que ofrecen algo (Tenés un premio esperando, Tenés premios sin mandar, Ver mi código) no están en el momento del sorteo
 * (docs/ux.md, El momento del sorteo no se interrumpe): desde el toque de Sellar hasta que se cierra el resultado en grande. Una sola regla
 * para todas.
 */
import { nadaSeAbreSolo } from "./cuenta-lista-flujo";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./logo-a-tiempo";
import { seEstaSellando } from "./modo-ui";
import { enPlenoSorteo } from "./show/en-pleno-sorteo";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "./toque-que-espera";

/** Cada cuánto se mira si empezó o terminó un sorteo, mientras hay algo que ofrecer. */
export const MIRAR_MS = 500;

export const enElMomento = (): boolean => seTocoSellar() || hayToqueQueEspera() || seEstaSellando() || nadaSeAbreSolo() || enPlenoSorteo();

/** Avisa apenas empieza o termina el toque de Sellar, sin esperar a la próxima mirada. Devuelve con qué dejar de oír. */
export function alTocarSellar(mirar: () => void): () => void {
  const dejar = [alCambiarElToqueDeSellar(mirar), alCambiarLaEsperaDelToque(mirar)];
  return () => dejar.forEach((f) => f());
}
