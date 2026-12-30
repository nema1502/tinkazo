import { sinGrabar } from "../ensayo-modo";
import { t } from "../i18n";

/**
 * Al sellar faltó una parte de la página, y sin recargar no vuelve a bajar: la tecla grande pasa a ser Recargar y seguir hasta que se
 * recargue. Si seguía diciendo Sortear, tocarla repetía el mismo fallo. Lo pintan `freeze.ts` y `red.ts`, que son quienes escriben la tecla.
 */
let falta = false;

/** Los ejemplos no se sellan: con ellos la tecla es la de siempre. */
export const hayQueRecargar = (): boolean => falta && !sinGrabar();

export const pedirRecargar = (): void => void (falta = true);

/** Deja la tecla en Recargar y seguir si hace falta. Devuelve si lo hizo: quien la pinta no la pisa. */
export function pintarTeclaDeRecargar(btn: HTMLElement): boolean {
  if (!hayQueRecargar()) return false;
  btn.classList.add("red-accion");
  btn.dataset.i = "grabRecargar";
  btn.textContent = t("grabRecargar");
  (btn as HTMLButtonElement).disabled = false;
  return true;
}
