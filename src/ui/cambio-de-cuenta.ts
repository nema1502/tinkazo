/**
 * Cómo se fue cada cuenta de este navegador (#744). Lo que tiene guardado acá (la lista que estaba armando, los nombres de un sorteo sin
 * terminar) se borra solo cuando alguien toca Salir, y eso queda anotado: la otra pestaña, que ve irse la sesión, no lo adivina. Si venció,
 * si el servicio la cortó o si se entró con otra cuenta, lo suyo la espera. El próximo Salir se lleva también lo de las que cambiaron: en
 * una compu compartida no queda nada de nadie. Por eso de Salir se guarda solo la hora, y no de quién fue.
 *
 * Lo usa `wallet-ui.ts`, cuando ya bajó lo que se guarda en este aparato (`en-este-aparato.ts`): sin eso no hay nada suyo que cuidar.
 */
const CAMBIARON = "tinkazo.cuentas-cambiadas", SALIO = "tinkazo.ultimo-salir";
const RECORDAR = 8;

function leer(): string[] {
  try {
    const l = JSON.parse(localStorage.getItem(CAMBIARON) ?? "[]") as unknown;
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Antes de cerrar la sesión de esas cuentas para entrar con otra. */
export function anotarElCambio(cuentas: readonly string[]): void {
  try {
    if (cuentas.length) localStorage.setItem(CAMBIARON, JSON.stringify([...new Set([...leer().filter((c) => !cuentas.includes(c)), ...cuentas])].slice(-RECORDAR)));
  } catch {
    /* sin almacenamiento no había nada guardado que cuidar */
  }
}

/** Alguien tocó Salir, antes de cerrar la sesión. Devuelve las cuentas que habían cambiado, y las olvida. */
export function anotarElSalir(): string[] {
  const l = leer();
  try {
    localStorage.setItem(SALIO, String(Date.now()));
    localStorage.removeItem(CAMBIARON);
  } catch {
    /* ídem */
  }
  return l;
}

/** Alguien tocó Salir, acá o en otra pestaña, después de `desde` (cuándo entró la cuenta de esta página, en milisegundos). */
export function seTocoSalir(desde: number): boolean {
  try {
    return Number(localStorage.getItem(SALIO)) > desde;
  } catch {
    return false;
  }
}
