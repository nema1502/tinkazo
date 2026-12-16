/**
 * Cómo lee el portero sus cuentas de las variables, en un solo lugar: lo usa el objeto para armar el portero (`index.ts`) y lo
 * mira la configuración de la llave (`llave/config-llave.ts`), así las dos ven el mismo valor.
 */

/**
 * La cuenta patrocinadora tal como la usa el portero: el valor de `CUENTA_PATROCINADORA` sin recortar, o null si no vino. Con
 * ella paga las comisiones (`buildFeeBumpTransaction`) y lee su saldo: con un espacio de más no sirve para ninguna de las dos.
 */
export function cuentaPatrocinadoraDe(env: { CUENTA_PATROCINADORA?: string }): string | null {
  return env.CUENTA_PATROCINADORA || null;
}
