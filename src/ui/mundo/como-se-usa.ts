import { app } from "../../state";
import { boton, decir, nodo } from "./piezas";
import { crearVentana, type Ventana } from "./ventana";

/** Los tres pasos, con el dibujo de cada uno. El primero y el último dicen lo mismo que la tecla que se toca. */
const PASOS = [["equipos", "traer"], ["regalo", "comoElegir"], ["ver", "navSortear"]] as const;

/**
 * Cómo se usa, en el mundo (#773). El panel de siempre (`../tutorial.ts`) empuja la página y numera sus botones: acá la página es la
 * pantalla entera, así que quedaba detrás y no se veía nada. Son los tres pasos del mundo en su propia ventana, con el ejemplo al final.
 */
export function ventanaDeComoSeUsa(): Ventana {
  const pasos = nodo("ol", "mu-orden"), ejemplo = decir(boton("mu-tecla", "", "mundo-como-ejemplo"), "comoEnsayo");
  // Con un sorteo hecho no se empieza otro desde acá.
  const ventana = crearVentana("mundo-como-se-usa", "navComoUsa", { vuelve: "mundo-abrir-detalles", alAbrir: () => { ejemplo.hidden = app.frozen !== null; } });
  PASOS.forEach(([ico, titulo], i) => {
    const li = nodo("li", "mu-tarjeta mu-paso"), dibujo = nodo("span");
    dibujo.dataset.ico = ico;
    li.append(nodo("span", "mu-num", String(i + 1)), dibujo, decir(nodo("span"), titulo));
    pasos.append(li);
  });
  ejemplo.addEventListener("click", () => void ventana.cerrar(true).then(() => document.getElementById("como-ensayo")?.click()));
  ventana.cuerpo.append(pasos);
  ventana.caja.append(ejemplo);
  return ventana;
}
