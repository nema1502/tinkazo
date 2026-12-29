/** Un equipo justo (4 GB o menos, o 4 núcleos o menos), con el mismo criterio que las vistas previas de los juegos. Con 2, uno que apenas puede. */
export function justo(tope = 4): boolean {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.deviceMemory ?? 8) <= tope || (n.hardwareConcurrency || 8) <= tope;
}

type Red = { saveData?: boolean; effectiveType?: string } | undefined;

/** Hay que bajar lo mínimo: la persona cuida sus datos, o su red es lenta. Lo miran las imágenes del micro y las de los lugares. */
export function vaDespacio(): boolean {
  const red = (navigator as Navigator & { connection?: Red }).connection;
  return !!red?.saveData || /^(slow-)?[23]g$/.test(red?.effectiveType ?? "");
}

/** La persona pidió menos movimiento en su equipo: la espera es un solo lugar quieto, y lo de los demás no se baja. */
export const menosMovimiento = (): boolean => typeof matchMedia === "function" && !!matchMedia("(prefers-reduced-motion: reduce)")?.matches;
