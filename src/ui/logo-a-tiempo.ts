import { app } from "../state";
import { seEstaSellando } from "./sellando";
import { contestarSiEstaEnMarcha } from "./en-marcha-para-el-logo";
import { seTocoSellar } from "./toque-de-sellar";

export { alCambiarElToqueDeSellar, marcarTocoSellar, seTocoSellar } from "./toque-de-sellar";

/**
 * Si el sorteo ya está en marcha: se tocó Sellar y todavía no salió quien gana. Ahí Tu logo no se abre (el cuadro de la
 * ficha, soltar y pegar). El logo de este sorteo quedó al sellar, y la espera y el show nacerían debajo de la ventana. Con
 * el resultado a la vista se puede volver a abrir: lo que se ponga es para el próximo sorteo. No es `sorteoEnMarcha` de
 * `sorteo-en-marcha.ts`, que dice si un show está corriendo ahora.
 */
export const sorteoSinTerminar = (): boolean => seTocoSellar() || seEstaSellando() || (!!app.frozen && !app.drawn);
contestarSiEstaEnMarcha(sorteoSinTerminar);
