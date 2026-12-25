/**
 * Si el sorteo ya está en marcha, para lo que baja aparte (el cuadro Tu logo y soltar una imagen): lo contesta `logo-a-tiempo.ts`, que está
 * siempre en la página. Importarlo desde ahí partiría en trozos sueltos lo que la herramienta baja junto, y pesaría más para todos.
 */
let enMarcha: () => boolean = () => false;
export function contestarSiEstaEnMarcha(fn: () => boolean): void {
  enMarcha = fn;
}
export const sorteoSinTerminar = (): boolean => enMarcha();
