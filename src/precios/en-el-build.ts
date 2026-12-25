/**
 * Qué precios de la página de precios se dicen también en la moneda de cada persona, solo con `VITE_PRECIOS_LOCALES` en `1`. La página
 * se escribe al armar y no sabe quién la va a leer: lleva el precio en dólares y el lugar, y el renglón lo escribe el navegador.
 */
import { losPrecios } from "../stellar/empresa-config";

export interface MontosDeLaPagina {
  readonly evento: bigint;
  /** Los eventos de una empresa que se compran juntos. */
  readonly juntos: bigint | null;
  /** Un evento más para tu gente. */
  readonly suelto: bigint | null;
  /** Los de tu gente que se compran juntos. */
  readonly gente: bigint | null;
}

export function montosEnTuMoneda(env: Readonly<Record<string, unknown>>): MontosDeLaPagina | null {
  const p = env.VITE_PRECIOS_LOCALES === "1" ? losPrecios(env) : null;
  return p && { evento: p.evento, juntos: p.planes?.empresa.precio ?? null, suelto: p.suelto?.precio ?? null, gente: p.planes?.gente.precio ?? null };
}
