/**
 * Las cuentas que dejaron este navegador con Entrar con otra cuenta, que no es Salir (#744). Lo que tienen guardado acá (la lista que
 * estaban armando, los nombres de un sorteo sin terminar) las espera, y las otras pestañas no lo borran. El próximo Salir se lleva también
 * lo de ellas: en una compu compartida no queda nada de nadie.
 *
 * Va aparte y sin dependencias porque lo usa `wallet-ui.ts`.
 */
const CLAVE = "tinkazo.cuentas-cambiadas";
const RECORDAR = 8;

function leer(): string[] {
  try {
    const l = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as unknown;
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export const cambioDeCuenta = (cuenta: string): boolean => leer().includes(cuenta);

/** Antes de cerrar la sesión de esas cuentas para entrar con otra: las otras pestañas lo leen cuando la ven irse. */
export function anotarElCambio(cuentas: readonly string[]): void {
  try {
    if (cuentas.length) localStorage.setItem(CLAVE, JSON.stringify([...new Set([...leer().filter((c) => !cuentas.includes(c)), ...cuentas])].slice(-RECORDAR)));
  } catch {
    /* sin almacenamiento no había nada guardado que cuidar */
  }
}

/** Alguien tocó Salir: las que habían cambiado, y se olvidan. Va antes de cerrar la sesión, así las otras pestañas ven que es Salir. */
export function tomarLasCambiadas(): string[] {
  const l = leer();
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    /* ídem */
  }
  return l;
}
