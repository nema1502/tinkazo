/**
 * Una billetera que se abre en su propia ventana (Albedo, xBull) la necesita recién cuando la transacción está armada, y para entonces el
 * navegador ya no la deja abrir. Por eso se aparta en el toque de Sellar, y la firma la usa. Este archivo viaja con la página y no sabe nada de
 * ninguna billetera: la activa se anota acá sola (`setActiveWallet`).
 */
export interface EnElToque {
  /**
   * Aparta la ventana, que es una sola. Va en el manejador del toque, antes de cualquier espera. Devuelve su permiso, o 0 si no quedó. Si ya
   * había una apartada, pasa a ser del último toque.
   */
  apartar(): number;
  /** Hay una apartada, y todavía no se usó. */
  apartada(): boolean;
  /** No se usó: se cierra. Con un permiso viejo no hace nada: la ventana ya es de otro toque, que todavía la necesita. */
  soltar(permiso: number): void;
}

let activa: EnElToque | undefined;

export const ponerEnElToque = (quien: EnElToque | undefined): void => void (activa = quien);
export const apartarEnElToque = (): number => activa?.apartar() ?? 0;
export const soltarLoApartado = (permiso: number): void => (permiso ? activa?.soltar(permiso) : undefined);
/** La billetera que entró se abre en su propia ventana: sin un toque de la persona no se le puede pedir nada. */
export const seAbreEnVentana = (): boolean => activa !== undefined;
/** Se le puede pedir otra firma sin un toque nuevo: no usa una ventana, o la que se apartó sigue ahí. Cada firma gasta la suya. */
export const firmaSinOtroToque = (): boolean => activa === undefined || activa.apartada();

let sellando = 0;
/**
 * Mientras se sella no se pone ningún cartel encima de la página (docs/ux.md, principio 9): puede haber una sala mirando. Si a la billetera le
 * falta su ventana, la firma falla con su motivo, y la persona vuelve a probar con el botón que ya tiene a la vista.
 */
export async function sinCartel<T>(f: () => Promise<T>): Promise<T> {
  sellando++;
  try {
    return await f();
  } finally {
    sellando--;
  }
}
export const puedeHaberCartel = (): boolean => sellando === 0;
