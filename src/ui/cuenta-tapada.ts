/**
 * La cuenta de quien ya salió en otra pestaña, y que esta conserva solo para terminar lo que estaba haciendo (#718). Lo decide
 * `wallet-ui.ts`, que es quien sabe de la cuenta y del momento del sorteo. Vive aparte para que lo pregunte cualquier parte de la página
 * que muestre algo de la cuenta o la use, sin bajar nada: cuántos sorteos le quedan, Sumar sorteos, el nombre de quien sorteó.
 *
 * Son dos preguntas distintas:
 * - `laCuentaYaSalio`: la cuenta de la página es de alguien que ya salió. Con ella no se empieza nada nuevo, aunque todavía se la vea.
 * - `laCuentaEstaTapada`: además, la cabecera ya no la muestra. Hasta entonces nada de la pantalla cambia (`docs/ux.md`, principio 9).
 */

/** La cuenta se tapó o se destapó: quien muestra algo de ella vuelve a pintar. */
export const CUENTA_TAPADA = "tinkazo:cuenta-tapada";

let yaSalio: () => boolean = () => false;
let tapada = false;

/** La herramienta dice cómo saber si la cuenta de la página es de alguien que ya salió. */
export function mirarSiLaCuentaYaSalio(f: () => boolean): void {
  yaSalio = f;
}

export const laCuentaYaSalio = (): boolean => yaSalio();
export const laCuentaEstaTapada = (): boolean => tapada;

let alTocar: () => void = () => undefined;

/** La herramienta dice qué hacer cuando alguien toca algo de esa cuenta mientras todavía está a la vista. */
export function alTocarLaCuentaQueSalio(f: () => void): void {
  alTocar = f;
}

/**
 * Alguien tocó algo que usa la cuenta (Sumar sorteos, un botón de Mis sorteos). Si es de alguien que ya salió, la herramienta lo dice y
 * devuelve `true`: quien pregunta no sigue. Ningún botón queda sin contestar.
 */
export function tocaronLaCuentaQueSalio(): boolean {
  if (!yaSalio()) return false;
  alTocar();
  return true;
}

/** La herramienta tapa o destapa la cuenta. Avisa solo si cambió. */
export function taparLaCuenta(si: boolean): boolean {
  if (si !== tapada) {
    tapada = si;
    document.dispatchEvent(new Event(CUENTA_TAPADA));
  }
  return si;
}
