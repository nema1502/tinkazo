import { type Game, app } from "../state";
import { juegoPorDefecto } from "./recomendar";
import { listaBloqueada } from "./participants";
import { actualizarPaso } from "./siguiente";

/**
 * La ficha del sorteo: lo que se abre y se cierra (16 de diciembre de 2026).
 *
 * A la vista van solo las pestañas del modo, la lista, el premio, cuántos ganan y la tecla. Lo demás está a un toque, en
 * cuadros con ícono: Más formas (subir un archivo, Luma, en un stand, con su celular), que es este panel, y Más opciones,
 * que es un `details`. Nada se explica antes de que pase: los pasos de Luma salen al elegir Luma (`luma-ayuda.ts`).
 *
 * Con la lista cerrada y en el resultado vale lo mismo: los juegos salen al tocar Cambiar u Otro juego. Con el resultado puesto
 * son una hoja aparte (`#juegos-cab`): se ven los juegos y nada más, hasta elegir uno o volver.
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
  const cabeza = $id("juegos-cab");
  const poner = (abierto: boolean): void => {
    seccion.classList.toggle("ver-juegos", abierto);
    $id("btn-cambiar")?.setAttribute("aria-expanded", String(abierto));
    const hoja = abierto && app.drawn !== null;
    if (!cabeza || cabeza.hidden === !hoja) return;
    cabeza.hidden = !hoja;
    document.body.classList.toggle("eligiendo-juego", hoja);
    actualizarPaso();
  };
  const volver = (): void => {
    poner(false);
    const boton = ["btn-otro-juego", "ens-otro"].map((id) => $id(id)).find((b) => b && b.offsetParent !== null);
    boton?.focus();
  };
  poner(false);
  $id("juegos-cerrar")?.addEventListener("click", volver);
  seccion.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (cabeza?.hidden === false) volver();
    else if (seccion.classList.contains("ver-juegos")) {
      // Antes del sorteo, los juegos abiertos con Cambiar se cierran como se abrieron, y el foco vuelve a Cambiar.
      poner(false);
      $id("btn-cambiar")?.focus();
    }
  });
  // Elegido el juego, la hoja se va antes de que arranque el show: detrás tiene que estar el resultado.
  $id("gamepick")?.addEventListener(
    "click",
    (e) => {
      if (cabeza?.hidden === false && (e.target as Element).closest("button:not(:disabled)")) poner(false);
    },
    { capture: true },
  );
  // Cambiar alterna: con los juegos abiertos los vuelve a plegar, y entonces no los lleva a la vista (`cambiarJuego`, main.ts).
  $id("btn-cambiar")?.addEventListener(
    "click",
    (e) => {
      if (!seccion.classList.contains("ver-juegos")) return poner(true);
      poner(false);
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
  for (const id of ["btn-otro-juego", "ens-otro"]) $id(id)?.addEventListener("click", () => poner(true), { capture: true });
  document.addEventListener("tinkazo:paso", (e) => {
    if ((e as CustomEvent<{ paso: number }>).detail.paso <= 2) poner(false);
  });
}

/** Lleva a la vista lo que se acaba de abrir, y nada más que lo necesario: la tecla pegada abajo no lo tapa (ficha.css). */
function aLaVista(el: Element): void {
  const reducido = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView?.({ block: "nearest", behavior: reducido ? "auto" : "smooth" });
}

/**
 * La escena del juego que se va a ver, en la columna de la derecha de la compu (ficha.css): el que la herramienta elige para
 * esta lista, como al sellar (`juegoPorDefecto`). Es un dibujo: no dice nada y el lector de pantalla no lo lee. En Amigo
 * secreto no se juega nada: van dos personas con un regalo en el medio, para que la forma diga el modo sin una frase.
 */
function pintarEscena(): void {
  const caja = $id("ficha-escena");
  if (!caja) return;
  const n = $id("names")?.childElementCount ?? 0;
  const modo = $id("modo-botones")?.dataset.modo ?? "sorteo";
  const ganan = Number(($id("nw") as HTMLInputElement | null)?.value) || 1;
  const amigo = modo === "amigo";
  caja.classList.toggle("escena-amigo", amigo);
  if (amigo) {
    if (caja.dataset.juego === "amigo") return;
    caja.dataset.juego = "amigo";
    caja.replaceChildren(
      ...["persona", "regalo", "persona"].map((nombre) => {
        const ico = document.createElement("span");
        ico.dataset.ico = nombre;
        return ico;
      }),
    );
    return;
  }
  const juego: Game = juegoPorDefecto(Math.max(n, 2), Math.min(ganan, Math.max(n, 1)), modo === "turnos");
  if (caja.dataset.juego === juego) return;
  caja.dataset.juego = juego;
  caja.replaceChildren(
    ...["", "-light"].map((tema) => {
      const img = document.createElement("img");
      img.className = tema ? "sel-cla" : "sel-osc";
      img.src = `/juegos/portada/${juego}${tema}.webp`;
      img.width = 640;
      img.height = 360;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      return img;
    }),
  );
}

/** Se llama una vez, con la herramienta armada. */
export function iniciarFicha(): void {
  plegarLosJuegos();
  pintarEscena();
  const nombres = $id("names");
  if (nombres && typeof MutationObserver !== "undefined") new MutationObserver(pintarEscena).observe(nombres, { childList: true });
  $id("nw")?.addEventListener("change", pintarEscena);
  $id("turnos-opcion")?.addEventListener("tinkazo:modo", pintarEscena);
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
  // El foco estaba adentro del panel que se esconde: vuelve a Más formas, y no al principio de la página.
  for (const id of ["csv", "csv-luma"])
    $id(id)?.addEventListener("change", () => {
      const adentro = panel.contains(document.activeElement);
      ponerMasFormas(false);
      if (adentro) boton.focus({ preventScroll: true });
    });
  for (const id of ["btn-stand", "btn-interactivos"]) $id(id)?.addEventListener("click", () => ponerMasFormas(false));
  document.addEventListener("tinkazo:sellado", () => ponerMasFormas(false));
  panel.addEventListener("keydown", (e) => {
    // Con los pasos de Luma abiertos, Escape cierra primero eso (`luma-ayuda.ts`).
    if (e.key !== "Escape" || $id("luma-ayuda")?.hidden === false) return;
    ponerMasFormas(false);
    boton.focus({ preventScroll: true });
  });
}
