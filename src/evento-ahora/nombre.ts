import type { Frozen } from "../state";

/**
 * Cómo se llama el evento de un sorteo (#854), para lo que viaja también al celular de quien mira: la espera. La herramienta le dice cómo
 * saberlo (`conQuienOrganiza` en `./cual.ts`). Donde nadie lo dijo no hay ninguno, y el celular no baja nada más.
 */
let como: ((f: Frozen | null) => string) | null = null;
export const comoSeLlama = (f: (f: Frozen | null) => string): void => void (como = f);
export const elNombreDelEvento = (f: Frozen | null): string => como?.(f) ?? "";
