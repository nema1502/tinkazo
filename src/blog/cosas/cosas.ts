import { DIBUJOS, type Dibujo } from "../../premios-vivos/dibujos";
import { dibujoSvg } from "../../premios-vivos/svg";
import { HUELLA, SILUETAS } from "./dibujos";

/**
 * Una cosa de vinilo para el blog: las propias (`games/tres/cosas/moldes.ts`) y cualquier premio de `docs/premios-vivos.md`, que ya tiene su imagen. Mientras la
 * imagen no llegó, o si no llega, se ve su silueta. Devuelve `null` si no hay una cosa con ese nombre.
 */
export function cosaSvg(cual: string): string | null {
  if (Object.hasOwn(SILUETAS, cual)) {
    const color = "#d9c7dc";
    return (
      `<svg class="bl-cosa" viewBox="0 0 64 64" aria-hidden="true"><path fill="${color}" fill-rule="evenodd" stroke="${color}" stroke-width="2" stroke-linejoin="round" d="${SILUETAS[cual as keyof typeof SILUETAS]}"/>` +
      `<image href="/cosas/${cual}.webp?v=${HUELLA}" width="64" height="64"/></svg>`
    );
  }
  return cual !== "usdc" && Object.hasOwn(DIBUJOS, cual) ? dibujoSvg(cual as Dibujo, "bl-cosa") : null;
}
