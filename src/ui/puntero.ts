import { VISIBLES_MS } from "./estadio-controles";

/** Solo en la capa proyectada. El estadio ya tiene su propio reloj. */
export function ocultarPunteroQuieto(capa: HTMLElement): () => void {
  let reloj = 0;
  const mostrar = (): void => {
    capa.classList.remove("sin-puntero");
    window.clearTimeout(reloj);
    reloj = window.setTimeout(() => capa.classList.add("sin-puntero"), VISIBLES_MS);
  };
  capa.addEventListener("pointermove", mostrar);
  mostrar();
  return () => {
    capa.removeEventListener("pointermove", mostrar);
    window.clearTimeout(reloj);
    capa.classList.remove("sin-puntero");
  };
}
