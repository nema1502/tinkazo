/**
 * Con el ingreso propio (#557): la cuenta de Google del proveedor, que es la que paga los premios, retomada sin ninguna ventana para
 * quien está adentro con la sesión propia. Antes de la bandera, quien organizaba ya tenía esa cuenta abierta y pagaba con un toque. Con
 * la bandera se entra con el Google de Tinkazo, y esa cuenta queda guardada en el navegador sin usarse: el toque de Pagar premio la
 * retoma ahí mismo, sin otro Google, y abre el pago.
 *
 * Solo se retoma si la cuenta guardada es una de las cuentas de antes de quien está adentro (`esSuya`, con lo que dice el servicio):
 * en una compu compartida, la cuenta que quedó guardada puede ser de otra persona, y con ella no se paga nada.
 *
 * Lo pone `wallet-ui.ts` al bajar, detrás del literal de `VITE_INGRESO_PROPIO`, y lo lee el panel de pagos del resultado
 * (`pagos-resultado.ts`). Sin la bandera nadie lo usa y el armado no lo lleva. Sin imports.
 */

export interface LaQuePaga {
  /** En este navegador quedó guardada una cuenta de Google del proveedor y quien está adentro es la sesión propia. */
  hay(): boolean;
  /**
   * Retoma esa cuenta sin ventana y la pone como la de la página, si es de quien está adentro (`esSuya`). Devuelve su dirección, o
   * null si no se pudo o si no es suya: entonces nada cambia.
   */
  retomar(esSuya: (cuenta: string) => boolean): Promise<string | null>;
}

let laQuePaga: LaQuePaga = { hay: () => false, retomar: async () => null };

/** Cómo saber si hay una cuenta que paga guardada y cómo retomarla. Lo pone `wallet-ui.ts`. */
export function retomarLaQuePagaCon(q: LaQuePaga): void {
  laQuePaga = q;
}

/** Si hay una cuenta del proveedor guardada que se puede retomar sin ventana. Nunca lanza. */
export function hayLaQuePaga(): boolean {
  try {
    return laQuePaga.hay();
  } catch {
    return false;
  }
}

/** Retoma la cuenta que paga, si es de quien está adentro. Nunca rechaza: si algo falla, null. */
export async function retomarLaQuePaga(esSuya: (cuenta: string) => boolean): Promise<string | null> {
  try {
    return await laQuePaga.retomar(esSuya);
  } catch {
    return null;
  }
}
