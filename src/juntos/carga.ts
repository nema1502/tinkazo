/**
 * Lo único de la noche en vivo que la página lleva siempre: si este navegador tiene una en marcha, o hojas de una
 * anterior que todavía tiene que borrar. Con eso se baja el resto (`sala.ts`) solo cuando hace falta.
 */
export function hayNocheGuardada(): boolean {
  try {
    return localStorage.getItem("tinkazo.juntos") !== null || localStorage.getItem("tinkazo.juntos.borrar") !== null;
  } catch {
    return false;
  }
}
