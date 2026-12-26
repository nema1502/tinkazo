import { t } from "../../i18n";
import { boton, nodo } from "./piezas";

/** Una pregunta en el lugar del botón que la abre (`caja` lo tiene adentro), con el foco en Cancelar: dos toques seguidos no pierden nada. */
export function preguntarAca(caja: HTMLElement, b: HTMLButtonElement, dice: string, siDice: string, alSi: () => void): void {
  const si = boton("ausente-btn si", "", `${b.id}-si`), no = boton("ausente-btn");
  si.textContent = siDice;
  no.textContent = t("ausenteNo");
  si.addEventListener("click", alSi);
  no.addEventListener("click", () => {
    caja.classList.remove("mu-pregunta");
    caja.replaceChildren(b);
    b.focus({ preventScroll: true });
  });
  caja.classList.add("mu-pregunta");
  caja.replaceChildren(nodo("p", "ausente-q", dice), si, no);
  no.focus({ preventScroll: true });
  caja.scrollIntoView?.({ block: "nearest" });
}
