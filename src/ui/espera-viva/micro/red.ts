type Red = { saveData?: boolean; effectiveType?: string } | undefined;

/** Hay que bajar lo mínimo: la persona cuida sus datos, o su red es lenta. Lo miran las imágenes del micro y las de los lugares. */
export function vaDespacio(): boolean {
  const red = (navigator as Navigator & { connection?: Red }).connection;
  return !!red?.saveData || /^(slow-)?[23]g$/.test(red?.effectiveType ?? "");
}
