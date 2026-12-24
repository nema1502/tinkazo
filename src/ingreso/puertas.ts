/**
 * Las puertas que Tu cuenta le reserva a otro módulo (#854). Tu cuenta muestra dos, Mis sorteos y Mis dólares, y guarda el tercer lugar
 * para Soy una empresa: quien la arma llama a `ponerLaPuertaDeLaEmpresa` cuando su módulo baja, y Tu cuenta la dibuja igual que las otras.
 * Sin nadie que la ponga, no hay tercera puerta ni un hueco. Archivo chico y sin importar nada, para que ponerla no baje Tu cuenta.
 */

export interface PuertaDeTuCuenta {
  /** Dos palabras, en el idioma de la página. */
  texto: string;
  /** Su dibujo, como lo devuelven `premioSvg` o `iconoSvg`. */
  dibujo: string;
  /** Se llama con Tu cuenta ya cerrada. */
  abrir: () => void;
}

/** A quién se le muestra: la clave de su sesión y la red. Con null, esa persona no tiene la puerta. */
export type LaPuertaDeLaEmpresa = (quien: { persona: string | null; red: string | null }) => PuertaDeTuCuenta | null;

let empresa: LaPuertaDeLaEmpresa | null = null;

/** ENGANCHE de Soy una empresa: esta es la función que llama su módulo. Se pregunta cada vez que se abre Tu cuenta. */
export function ponerLaPuertaDeLaEmpresa(puerta: LaPuertaDeLaEmpresa | null): void {
  empresa = puerta;
}

/** La puerta de la empresa para esa persona, o null. Una puerta que falla no se lleva a Tu cuenta. */
export function laPuertaDeLaEmpresa(quien: { persona: string | null; red: string | null }): PuertaDeTuCuenta | null {
  try {
    return empresa?.(quien) ?? null;
  } catch {
    return null;
  }
}
