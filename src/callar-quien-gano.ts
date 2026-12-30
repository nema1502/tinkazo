import "./callar-quien-gano.css";
import { ponerVerElShow } from "./ui/ofrecer-repeticion";
import type { SorteoAVer } from "./ui/reproducir-show";

/**
 * El show se cerró antes, o no llegó: no se dice quién ganó hasta que lo pidan. La página se pinta entera, con eso tapado, y en el cartel
 * quedan Ver el show y `boton`, que lo dice ya. `alDestapar` corre con cualquiera de los dos.
 *
 * Va con la página y no con la espera (`mirar-sorteo.ts`), que baja aparte: si justo eso no llega, igual hay que taparlo.
 */
export function callarQuienGano(boton: HTMLButtonElement, show: SorteoAVer, alDestapar: () => void): void {
  const caja = document.createElement("div"), nueva = !!document.querySelector("main .s-fiesta");
  const destapar = (): void => {
    document.body.classList.remove("s-callado");
    caja.remove();
    alDestapar();
  };
  document.body.classList.add("s-callado");
  caja.id = "v-callado";
  boton.type = "button";
  boton.id = "v-ver-quien";
  boton.className = nueva ? "s-boton" : "ghost";
  boton.addEventListener("click", () => {
    destapar();
    const quien = document.getElementById("v-winners");
    quien?.setAttribute("tabindex", "-1");
    quien?.focus({ preventScroll: true });
    quien?.scrollIntoView({ block: "nearest" });
  });
  caja.append(boton);
  ponerVerElShow(caja, [show], destapar);
  (caja.firstElementChild as HTMLElement).className = nueva ? "s-tecla vd-show" : "primary cta vd-show";
  document.getElementById("verdict")?.append(caja);
}
