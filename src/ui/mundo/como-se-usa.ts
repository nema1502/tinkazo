import { app } from "../../state";
import { enEnsayo } from "../../ensayo-modo";
import { boton, decir, nodo } from "./piezas";
import { crearVentana, type Ventana } from "./ventana";

/** Los tres pasos, con el dibujo y las palabras de lo que se toca en la pantalla. */
const PASOS = [["equipos", "traer"], ["regalo", "comoElegir"], ["ver", "comoSortear"]] as const;

/**
 * Cómo se usa, en el mundo (#773). El panel de siempre (`../tutorial.ts`) empuja la página y numera sus botones: acá la página es la
 * pantalla entera, así que quedaba detrás y no se veía nada. Son los tres pasos del mundo en su propia ventana, con el ejemplo al final.
 */
export function ventanaDeComoSeUsa(): { ventana: Ventana; abrir: () => void } {
  const ventana = crearVentana("mundo-como-se-usa", "navComoUsa", { vuelve: "mundo-abrir-detalles" });
  const pasos = nodo("ol", "mu-orden");
  PASOS.forEach(([ico, titulo], i) => {
    const li = nodo("li", "mu-tarjeta mu-paso"), dibujo = nodo("span");
    dibujo.setAttribute("aria-hidden", "true");
    dibujo.dataset.ico = ico;
    li.append(nodo("span", "mu-num", String(i + 1)), dibujo, decir(nodo("span"), titulo));
    pasos.append(li);
  });
  const ejemplo = decir(boton("mu-tecla", "", "mundo-como-ejemplo"), "comoEnsayo");
  ejemplo.addEventListener("click", () => void ventana.cerrar(true).then(() => document.getElementById("como-ensayo")?.click()));
  ventana.cuerpo.append(pasos);
  ventana.caja.append(ejemplo);
  return {
    ventana,
    abrir() {
      // Con un sorteo hecho, o ya en el ejemplo, no se empieza otro desde acá.
      ejemplo.hidden = app.frozen !== null || enEnsayo();
      ventana.abrir();
    },
  };
}
