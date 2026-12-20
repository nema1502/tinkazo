import { app } from "../state";
import { seEstaSellando } from "./modo-ui";

/**
 * Se tocó Sellar y el toque sigue en curso (`freeze` en `freeze.ts`): antes de que el sello salga camino a la red (se pregunta
 * la red a la billetera, se espera la llave) y mientras se pide proteger la cuenta. No es `seEstaSellando`, que se suelta en
 * ese pedido para que el cambio de modo funcione.
 */
let tocoSellar = false;
export function marcarTocoSellar(v: boolean): void {
  tocoSellar = v;
}
/** Si hay un toque de Sellar en curso, también antes de que el sello se marque (`red.ts` no pinta ni mide en ese rato). */
export const seTocoSellar = (): boolean => tocoSellar;

/**
 * Si el sorteo ya está en marcha: se tocó Sellar y todavía no salió quien gana. Ahí Tu logo no se abre (el cuadro de la
 * ficha, soltar y pegar). El logo de este sorteo quedó al sellar, y la espera y el show nacerían debajo de la ventana. Con
 * el resultado a la vista se puede volver a abrir: lo que se ponga es para el próximo sorteo. No es `sorteoEnMarcha` de
 * `sorteo-en-marcha.ts`, que dice si un show está corriendo ahora.
 */
export const sorteoSinTerminar = (): boolean => tocoSellar || seEstaSellando() || (!!app.frozen && !app.drawn);

