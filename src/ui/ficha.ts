import { listaBloqueada } from "./participants";

/**
 * La ficha del sorteo: lo que se abre y se cierra (16 de diciembre de 2026).
 *
 * A la vista van solo las pestañas del modo, la lista, el premio, cuántos ganan y la tecla. Lo demás está a un toque, en
 * cuadros con ícono: Más formas (subir un archivo, Luma, en un stand, con su celular), que es este panel, y Más opciones,
 * que es un `details`. Nada se explica antes de que pase: los pasos de Luma salen al elegir Luma (`luma-ayuda.ts`).
 *
 * Con la lista cerrada y en el resultado vale lo mismo: los juegos salen al tocar Cambiar u Otro juego.
 *
 * Los botones son los de siempre, con sus ids y sus manejadores: acá solo se muestra o se esconde el panel que los guarda.
 */

const $id = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;

/** El panel de Más formas, y su botón que dice si está abierto. */
export function ponerMasFormas(abierto: boolean): void {
  const panel = $id("mas-formas");
  const boton = $id("btn-mas-formas");
  if (!panel || !boton) return;
  const ver = abierto && !listaBloqueada();
  panel.hidden = !ver;
  boton.setAttribute("aria-expanded", String(ver));
}

/**
 * Los juegos, plegados hasta que se piden: con la lista cerrada se ve el elegido y Cambiar, y en el resultado, Otro juego. Va en
 * la captura, antes del manejador de cada botón, que lleva el selector a la vista. Con una lista nueva se vuelven a plegar.
 */
function plegarLosJuegos(): void {
  const seccion = $id("sec-frozen");
  if (!seccion) return;
  const poner = (abierto: boolean): void => {
    seccion.classList.toggle("ver-juegos", abierto);
    $id("btn-cambiar")?.setAttribute("aria-expanded", String(abierto));
  };
  poner(false);
  for (const id of ["btn-cambiar", "btn-otro-juego", "ens-otro"]) $id(id)?.addEventListener("click", () => poner(true), { capture: true });
  document.addEventListener("tinkazo:paso", (e) => {
    if ((e as CustomEvent<{ paso: number }>).detail.paso <= 2) poner(false);
  });
}

/** Lleva a la vista lo que se acaba de abrir, y nada más que lo necesario: la tecla pegada abajo no lo tapa (ficha.css). */
function aLaVista(el: Element): void {
  const reducido = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView?.({ block: "nearest", behavior: reducido ? "auto" : "smooth" });
}

/** Se llama una vez, con la herramienta armada. */
export function iniciarFicha(): void {
  plegarLosJuegos();
  const opciones = $id<HTMLDetailsElement>("mas-opciones");
  opciones?.addEventListener("toggle", () => {
    if (opciones.open && opciones.contains(document.activeElement)) aLaVista(opciones);
  });
  const panel = $id("mas-formas");
  const boton = $id("btn-mas-formas");
  if (!panel || !boton) return;
  boton.addEventListener("click", () => {
    const abrir = panel.hasAttribute("hidden");
    ponerMasFormas(abrir);
    if (abrir) aLaVista(panel);
  });
  // Ya se eligió: el archivo se está leyendo, o se entró al stand o a la sala.
  for (const id of ["csv", "csv-luma"]) $id(id)?.addEventListener("change", () => ponerMasFormas(false));
  for (const id of ["btn-stand", "btn-interactivos"]) $id(id)?.addEventListener("click", () => ponerMasFormas(false));
  document.addEventListener("tinkazo:sellado", () => ponerMasFormas(false));
  panel.addEventListener("keydown", (e) => {
    // Con los pasos de Luma abiertos, Escape cierra primero eso (`luma-ayuda.ts`).
    if (e.key !== "Escape" || $id("luma-ayuda")?.hidden === false) return;
    ponerMasFormas(false);
    boton.focus({ preventScroll: true });
  });
}
