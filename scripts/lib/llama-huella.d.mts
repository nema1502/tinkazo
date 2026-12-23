export const FUENTES: readonly string[];
export function huellaDeLaFuente(leer?: (archivo: string) => string): string;
export const CON_SILUETA: readonly string[];
export function conSiluetas(hoja: string, siluetas: Readonly<Record<string, string>>, huella: string): string;
