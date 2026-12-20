import { t } from "../../i18n";
import { renglonDeMenu, type RenglonDeMenu } from "./menu-centrado";

/**
 * C\u00f3mo se sortea, dentro de \u00bfQu\u00e9 se sortea? (#626, parte 6). Con la bandera, las pesta\u00f1as de arriba de la ficha no est\u00e1n en
 * ning\u00fan momento: el modo se elige una sola vez, ac\u00e1, con opciones grandes al estilo de la ventana de importar. Premios (uno o
 * varios) primero y marcada, y debajo Turnos y Amigo secreto, cada una con su l\u00ednea que dice qu\u00e9 hace.
 *
 * Cada opci\u00f3n toca la pesta\u00f1a de siempre (`#btn-modo-sorteo`, `#btn-turnos` y `#btn-amigo`, de `../turnos.ts`): los ids y lo
 * que hacen no cambian. Turnos y Amigo secreto todav\u00eda no son de un momento: al elegirlos la ficha vuelve a ser la de siempre
 * (`momentos.ts`, `hayAlgoAparte`). Sin los modos a la vista (`#turnos-opcion` escondido) no hay nada que elegir y no se ve.
 */

export interface OpcionesDeModo {
  pintar(): void;
}

const OPCIONES: ReadonlyArray<readonly [id: string, pestana: string, titulo: string, linea: string]> = [
  ["momento-modo-premios", "btn-modo-sorteo", "modoSorteo", "momModoPremiosL"],
  ["momento-modo-turnos", "btn-turnos", "modoTurnos", "turnsHelp"],
  ["momento-modo-amigo", "btn-amigo", "amigoOption", "amigoHelp"],
];

/** Arma las opciones antes de `antesDe` (los renglones de los premios). Lo que se agrega queda anotado en `deshacer`. */
export function armarElModo(antesDe: HTMLElement, deshacer: Array<() => void>): OpcionesDeModo {
  const grupo = document.createElement("div");
  grupo.className = "momento-modo";
  grupo.id = "momento-modo";
  grupo.setAttribute("role", "group");
  grupo.dataset.iAria = "modoRotulo";
  grupo.setAttribute("aria-label", t("modoRotulo"));
  const opciones: Array<{ r: RenglonDeMenu; pestana: string }> = OPCIONES.map(([id, pestana, titulo, linea]) => {
    const r = renglonDeMenu(id, titulo, linea);
    r.boton.addEventListener("click", () => {
      const de = document.getElementById(pestana);
      if (de instanceof HTMLButtonElement && !de.disabled) de.click();
    });
    grupo.append(r.boton);
    return { r, pestana };
  });
  antesDe.before(grupo);
  deshacer.push(() => grupo.remove());

  const pintar = (): void => {
    const selector = document.getElementById("turnos-opcion");
    grupo.hidden = !selector || selector.hidden;
    for (const { r, pestana } of opciones) {
      const de = document.getElementById(pestana);
      r.boton.hidden = !(de instanceof HTMLButtonElement);
      if (!(de instanceof HTMLButtonElement)) continue;
      r.boton.setAttribute("aria-pressed", de.getAttribute("aria-pressed") === "true" ? "true" : "false");
      r.boton.disabled = de.disabled;
    }
  };
  pintar();
  return { pintar };
}
