type Red = { saveData?: boolean; effectiveType?: string } | undefined;

/** Hay que bajar lo mínimo: la persona cuida sus datos, o su red es lenta. Lo miran las imágenes del micro y las de los lugares. */
export function vaDespacio(): boolean {
  const red = (navigator as Navigator & { connection?: Red }).connection;
  return !!red?.saveData || /^(slow-)?[23]g$/.test(red?.effectiveType ?? "");
}

/** La persona pidió menos movimiento en su equipo: la espera es un solo lugar quieto, y lo de los demás no se baja. */
export const menosMovimiento = (): boolean => typeof matchMedia === "function" && !!matchMedia("(prefers-reduced-motion: reduce)")?.matches;
