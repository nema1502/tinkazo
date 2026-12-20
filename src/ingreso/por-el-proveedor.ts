/**
 * Quien entró con el ingreso propio y siguió por la cuenta del proveedor (#557): un aparato que no guarda la llave, Ahora no, o Sellar
 * de otra forma. Esa elección queda anotada en este navegador, por red, para que la página sepa qué cuenta retomar al cargar:
 *
 * - Con la marca, al cargar se retoma la cuenta del proveedor, como hoy. La sesión propia queda guardada, sin usarse: no se pierde.
 * - Si la cuenta del proveedor ya no está, vuelve la sesión propia y la marca se olvida.
 * - Salir desde la cuenta del proveedor sale también de la sesión propia guardada: si no, al recargar volvería a estar adentro.
 * - Entrar otra vez con el Google de Tinkazo la olvida.
 *
 * Con la marca, preparar el aparato no se le vuelve a ofrecer en la página: ya eligió no usar la llave. Sin imports de la página.
 */
import type { AlmacenDelIngreso, RedDelIngreso } from "./sesion-propia";

/** Dónde queda la marca de cada red. */
export const claveDelProveedor = (red: RedDelIngreso): string => `tinkazo.ingreso.por-el-proveedor.${red}`;
/** Dónde queda, por red, la cuenta del proveedor que se abrió desde la sesión propia. */
export const claveDeLaCuentaDelProveedor = (red: RedDelIngreso): string => `tinkazo.ingreso.por-el-proveedor.cuenta.${red}`;

const almacenDe = (a?: AlmacenDelIngreso | null): AlmacenDelIngreso | null => {
  if (a !== undefined) return a;
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** Anota que siguió por la cuenta del proveedor. Sin almacén no queda nada: al cargar vuelve la sesión propia, como antes. */
export function anotarPorElProveedor(red: RedDelIngreso, almacen?: AlmacenDelIngreso | null): void {
  try {
    almacenDe(almacen)?.setItem(claveDelProveedor(red), "1");
  } catch {
    /* sin almacén */
  }
}

/** Si siguió por la cuenta del proveedor en esta red. */
export function porElProveedor(red: RedDelIngreso, almacen?: AlmacenDelIngreso | null): boolean {
  try {
    return almacenDe(almacen)?.getItem(claveDelProveedor(red)) === "1";
  } catch {
    return false;
  }
}

/** Olvida la marca de esta red, y la cuenta que se abrió. */
export function olvidarPorElProveedor(red: RedDelIngreso, almacen?: AlmacenDelIngreso | null): void {
  try {
    almacenDe(almacen)?.removeItem(claveDelProveedor(red));
    almacenDe(almacen)?.removeItem(claveDeLaCuentaDelProveedor(red));
  } catch {
    /* nada que borrar */
  }
}

/**
 * Anota cuál es la cuenta del proveedor que se abrió con la sesión propia guardada en este navegador: la que eligió la persona que
 * estaba adentro. Con esa cuenta (y solo con esa) Mis sorteos muestra también lo sellado con la sesión propia.
 */
export function anotarLaCuentaDelProveedor(red: RedDelIngreso, cuenta: string, almacen?: AlmacenDelIngreso | null): void {
  if (!/^G[A-Z2-7]{55}$/.test(cuenta)) return;
  try {
    almacenDe(almacen)?.setItem(claveDeLaCuentaDelProveedor(red), cuenta);
  } catch {
    /* sin almacén */
  }
}

/** La cuenta del proveedor que se abrió desde la sesión propia en esta red, si sigue la marca. */
export function laCuentaDelProveedor(red: RedDelIngreso, almacen?: AlmacenDelIngreso | null): string | null {
  if (!porElProveedor(red, almacen)) return null;
  try {
    const cuenta = almacenDe(almacen)?.getItem(claveDeLaCuentaDelProveedor(red)) ?? null;
    return cuenta !== null && /^G[A-Z2-7]{55}$/.test(cuenta) ? cuenta : null;
  } catch {
    return null;
  }
}
