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

/**
 * Lo que la retoma pregunta al panel que la pidió, antes de tocar la cuenta de la página y al volver (#647).
 */
export interface ParaLaQuePaga {
  /** Todavía hay una fila que espera la cuenta, con el mismo sorteo en la página. Si no, la cuenta que llega no se pone. */
  sigue(): boolean;
  /** El sorteo de la página sigue siendo el del panel (su resultado). Con otro sorteo en marcha la cuenta no cambia. */
  esElResultado(): boolean;
  /**
   * La cuenta ya se abrió aparte y se comprobó que es suya (`src/ingreso/mis-dolares.ts`): solo se pone en la página, para ver o cargar sus
   * dólares (#725). Es una visita: mientras dura no se sella, y la vuelta la trae `volver`.
   */
  yaAbierta?: string;
}

export interface LaQuePaga {
  /** En este navegador quedó guardada una cuenta de Google del proveedor y quien está adentro es la sesión propia. */
  hay(): boolean;
  /**
   * Retoma esa cuenta sin ventana y la pone como la de la página, si es de quien está adentro (`esSuya`). Devuelve su dirección, o
   * null si no se pudo, si no es suya o si ya nadie la espera (`para`): entonces nada cambia.
   */
  retomar(esSuya: (cuenta: string) => boolean, para?: ParaLaQuePaga): Promise<string | null>;
  /**
   * Terminado el pago, o cerrado sin pagar: la página vuelve sola a la sesión propia, sin ventana y sin cambiar de pantalla (#647). Solo
   * si la cuenta de la página sigue siendo la que se retomó para pagar: una que la persona eligió no se toca. Con otro sorteo en
   * marcha espera a que la página quede quieta, y solo pone la sesión propia guardada si es de la misma persona que pagó.
   */
  volver?(): void;
  /** La cuenta de la página está de visita (`ParaLaQuePaga.yaAbierta`): con ella no se sella. */
  deVisita?(): boolean;
  /** La cuenta de la página es esta, retomada para pagar y no elegida por la persona. */
  esLaRetomada?(cuenta: string): boolean;
  /** Si la cuenta de la página es esta, retomada para pagar: de qué persona de la sesión propia (su clave). Si no, null. */
  deQuien?(cuenta: string): string | null;
  /**
   * La persona va a elegir su cuenta en Google: la que quedó guardada en este navegador se cierra antes. Si no, el proveedor devuelve
   * esa misma cuenta sin preguntar, y en una compu compartida puede ser de otra persona. La cuenta que está en la página no se toca.
   * `soloSiEstaLibre`: si otra pestaña la está usando no se cierra ni queda anotado para después, y devuelve `false` (#725).
   */
  soltar?(soloSiEstaLibre?: boolean): boolean | void;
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

/** Vuelve a la sesión propia después de pagar con la cuenta retomada. Nunca lanza. */
export function volverALaPropia(): void {
  try {
    laQuePaga.volver?.();
  } catch {
    /* queda la cuenta que paga, como antes */
  }
}

/** La cuenta de la página está de visita, para ver o cargar los dólares (`LaQuePaga.deVisita`). Nunca lanza. */
export function deVisitaEnLosDolares(): boolean {
  try {
    return laQuePaga.deVisita?.() === true;
  } catch {
    return false;
  }
}

/** Como `soltarLaGuardada`, pero sin tocar la que usa otra pestaña: entonces devuelve `false`. Nunca lanza. */
export function soltarLaGuardadaSiEstaLibre(): boolean {
  try {
    return laQuePaga.soltar?.(true) !== false;
  } catch {
    return true;
  }
}

/** Cierra la cuenta guardada antes de elegir otra, así Google siempre pregunta (`LaQuePaga.soltar`). Nunca lanza. */
export function soltarLaGuardada(): void {
  try {
    laQuePaga.soltar?.();
  } catch {
    /* queda guardada, como antes */
  }
}

/** La cuenta de la página es la que se retomó para pagar (`retomar`), y no una que eligió la persona. Nunca lanza. */
export function esLaRetomadaParaPagar(cuenta: string): boolean {
  try {
    return laQuePaga.esLaRetomada?.(cuenta) === true;
  } catch {
    return false;
  }
}

/** La persona de la sesión propia que está pagando con esta cuenta retomada, o null (`deQuien`). Nunca lanza. */
export function personaQuePagaCon(cuenta: string): string | null {
  try {
    return laQuePaga.deQuien?.(cuenta) ?? null;
  } catch {
    return null;
  }
}

/** Retoma la cuenta que paga, si es de quien está adentro. Nunca rechaza: si algo falla, null. */
export async function retomarLaQuePaga(esSuya: (cuenta: string) => boolean, para?: ParaLaQuePaga): Promise<string | null> {
  try {
    return await laQuePaga.retomar(esSuya, para);
  } catch {
    return null;
  }
}
