/** Las teclas que solo mueven el foco o acompañan a otra: no son una respuesta al aviso. */
const NO_CIERRAN = new Set(["Tab", "Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock", "Fn", "OS"]);

/**
 * Si una tecla cierra un aviso de la cuenta que no es de error. Tab y las teclas que acompañan a otra no lo cierran: quien navega
 * con el teclado tiene que poder llegar a leerlo (`notice` en `wallet-ui.ts`).
 */
export function teclaQueCierraElAviso(e: Pick<KeyboardEvent, "key">): boolean {
  return !NO_CIERRAN.has(e.key);
}
