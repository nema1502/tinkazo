import { abrirDialogo, botonPrincipal } from "./dialogo";
import { type ClaveDelEmpezado, tx } from "./sorteo-empezado-textos";

/**
 * Dar algo por visto no se deshace: se pregunta antes, con las dos salidas a un toque. La principal es la que sigue con lo que la persona
 * tocó: `principal` es `si` cuando venía de Ver el resultado.
 */
function preguntar(titulo: ClaveDelEmpezado, dicen: readonly string[], no: string, si: string, siLoVieron: () => void, siNo: () => void, principal: "si" | "no" = "no"): void {
  const dlg = abrirDialogo({ titulo: tx(titulo) });
  const otra = (dice: string): HTMLButtonElement => Object.assign(document.createElement("button"), { type: "button", className: "ghost", textContent: dice });
  const seguir = principal === "no" ? botonPrincipal(no) : otra(no), mostrar = principal === "si" ? botonPrincipal(si) : otra(si);
  seguir.dataset.noSeVio = "";
  mostrar.dataset.siSeVio = "";
  const luego = (hacer: () => void) => (): void => {
    dlg.cerrar();
    hacer();
  };
  seguir.addEventListener("click", luego(siNo));
  mostrar.addEventListener("click", luego(siLoVieron));
  dlg.cuerpo.append(...dicen.map((dice) => {
    const p = document.createElement("p");
    p.textContent = dice;
    return p;
  }));
  dlg.pie.append(...(principal === "si" ? [mostrar, seguir] : [seguir, mostrar]));
}

/**
 * Antes de Ver el resultado de un sorteo que se hizo en otro aparato (#744), o de decir que ya salieron todos. Mostrarlo nombra a quienes
 * ganaron y ya no deja seguirlo con su juego, y este aparato no sabe si la sala lo vio.
 */
export const preguntarSiLoVieron = (premios: number, siLoVieron: () => void, seguirlo: () => void, principal?: "si" | "no"): void =>
  preguntar(premios > 1 ? "vieronTodos" : "vieronQuien", [tx("siSeMuestra")], tx("noSeguir"), tx("siMostrar"), siLoVieron, seguirlo, principal);

/** Antes de seguir desde un premio que no es el primero: los de antes quedan vistos, y ya no salen con su juego. */
export const preguntarSiVieronEstos = (antes: readonly string[], sigue: string, siLosVieron: () => void, elegir: () => void): void =>
  preguntar(antes.length > 1 ? "vieronEstos" : "vieronEste", [...antes, tx("sinSuJuego")], tx("noElegir"), tx("siSeguirCon", { p: sigue }), siLosVieron, elegir);
