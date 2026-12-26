import { abrirDialogo, botonPrincipal } from "./dialogo";
import { type ClaveDelEmpezado, tx } from "./sorteo-empezado-textos";

/** Dar algo por visto no se deshace: la pregunta va con las dos salidas a un toque, y la que no se deshace no es la principal. */
function preguntar(titulo: ClaveDelEmpezado, dicen: readonly string[], no: string, si: string, siLoVieron: () => void, siNo: () => void): void {
  const dlg = abrirDialogo({ titulo: tx(titulo) });
  const seguir = botonPrincipal(no), mostrar = document.createElement("button");
  seguir.dataset.noSeVio = "";
  mostrar.type = "button";
  mostrar.className = "ghost";
  mostrar.dataset.siSeVio = "";
  mostrar.textContent = si;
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
  dlg.pie.append(seguir, mostrar);
}

/**
 * Antes de Ver el resultado de un sorteo que se hizo en otro aparato (#744), o de decir que ya salieron todos. Mostrarlo nombra a quienes
 * ganaron y ya no deja seguirlo con su juego, y este aparato no sabe si la sala lo vio.
 */
export const preguntarSiLoVieron = (premios: number, siLoVieron: () => void, seguirlo: () => void): void =>
  preguntar(premios > 1 ? "vieronTodos" : "vieronQuien", [tx("siSeMuestra")], tx("noSeguir"), tx("siMostrar"), siLoVieron, seguirlo);

/** Antes de seguir desde un premio que no es el primero: los de antes quedan vistos, y ya no salen con su juego. */
export const preguntarSiVieronEstos = (antes: readonly string[], sigue: string, siLosVieron: () => void, elegir: () => void): void =>
  preguntar(antes.length > 1 ? "vieronEstos" : "vieronEste", [...antes, tx("sinSuJuego")], tx("noElegir"), tx("siSeguirCon", { p: sigue }), siLosVieron, elegir);
