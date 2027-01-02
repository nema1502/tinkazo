/**
 * Las formas de pagar un pack, como las dice el servicio. Cuál se ve primero lo decide la página (`src/precios/primera-forma.ts`): acá va qué hay,
 * en qué moneda y cuál atiende hoy. El orden es el que gana cuando hay dudas.
 *
 * Una que todavía no abrió va igual: sin la fila de Brasil, a alguien con el aparato en portugués se le mostrarían bolivianos.
 */
import type { FormaDePagar } from "../../../../src/precios/primera-forma";
import type { OfertaDePacks, PorQueNo } from "../../../../src/packs/contrato";

/** Lo que cierra el QR por un rato y se arregla solo. Apagado, o afuera del piloto, no se dice que vuelve. */
const VUELVE: ReadonlySet<PorQueNo> = new Set(["credito", "proveedor", "tope-semanal", "cambio"]);

export function formasDePagar(qr: OfertaDePacks["qr"], dolares = false): FormaDePagar[] {
  return [
    { id: "qr-bo", pais: "BO", moneda: "BOB", abierta: qr.abierto, ...(!qr.abierto && VUELVE.has(qr.motivo) ? { vuelve: true } : {}) },
    { id: "pix", pais: "BR", moneda: "BRL", abierta: false },
    { id: "dolares", pais: null, moneda: "USD", abierta: dolares },
  ];
}

/**
 * Desde qué país se conecta quien pregunta, o null si no se sabe. Se usa para contestarle y se olvida: no se guarda, no se anota, no entra al
 * objeto y no cambia ningún precio. `XX` y `T1` son las que usa la red cuando no sabe, o cuando alguien la tapa.
 */
export function desdeDonde(request: Request): string | null {
  const pais: unknown = request.cf?.country;
  return typeof pais === "string" && /^[A-Z]{2}$/.test(pais) && pais !== "XX" ? pais : null;
}
