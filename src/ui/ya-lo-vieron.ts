import { abrirDialogo, botonPrincipal } from "./dialogo";
import { tx } from "./sorteo-empezado-textos";

/**
 * Antes de Ver el resultado de un sorteo que se hizo en otro aparato (#744). Mostrarlo nombra a quienes ganaron y ya no deja seguirlo con
 * su juego, y este aparato no sabe si la sala lo vio: se pregunta, con las dos salidas a un toque. Lo que no se deshace no es la principal.
 */
export function preguntarSiLoVieron(premios: number, siLoVieron: () => void, seguirlo: () => void): void {
  const dlg = abrirDialogo({ titulo: tx(premios > 1 ? "vieronTodos" : "vieronQuien") });
  const dice = document.createElement("p"), seguir = botonPrincipal(tx("noSeguir")), mostrar = document.createElement("button");
  dice.textContent = tx("siSeMuestra");
  seguir.dataset.noSeVio = "";
  mostrar.type = "button";
  mostrar.className = "ghost";
  mostrar.dataset.siSeVio = "";
  mostrar.textContent = tx("siMostrar");
  const luego = (hacer: () => void) => (): void => {
    dlg.cerrar();
    hacer();
  };
  seguir.addEventListener("click", luego(seguirlo));
  mostrar.addEventListener("click", luego(siLoVieron));
  dlg.cuerpo.append(dice);
  dlg.pie.append(seguir, mostrar);
}
