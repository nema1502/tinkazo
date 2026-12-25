import { sinGrabar } from "../../ensayo-modo";
import { getLang } from "../../i18n";
import { app } from "../../state";
import { boton, decir, delPie, nodo } from "./piezas";
import { crearVentana, type Ventana } from "./ventana";

const ELEGIR = { es: "Elegí el juego y los premios", en: "Pick the game and the prizes" } as const;
/** Los tres pasos, con el dibujo de cada uno. El primero y el último dicen lo mismo que la tecla que se toca. */
const PASOS = [["equipos", "traer"], ["regalo", ""], ["ver", "navSortear"]] as const;

/**
 * Ayuda, en el mundo (#773, #854): cómo se usa y, debajo, cómo escribirnos, lo que se lee aparte (cómo funciona, los precios, los
 * términos y la seguridad) y contarnos qué mejorar. El panel de siempre (`../tutorial.ts`)
 * empuja la página y numera sus botones: acá la página es la pantalla entera, así que quedaba detrás y no se veía nada. Son los tres pasos
 * del mundo en su propia ventana, con el ejemplo al final. Se abre siempre, también con un ejemplo andando.
 */
export function ventanaDeComoSeUsa(): Ventana {
  const pasos = nodo("ol", "mu-orden"), mas = nodo("div", "mu-enlaces"), elegir = nodo("span"), ejemplo = decir(boton("mu-tecla", "", "mundo-como-ejemplo"), "comoEnsayo");
  // Con un sorteo hecho, o adentro de un ejemplo, no se empieza otro desde acá.
  const ventana = crearVentana("mundo-como-se-usa", "comoCorto", { vuelve: "mundo-abrir-detalles", alAbrir: () => {
    elegir.textContent = ELEGIR[getLang()];
    ejemplo.hidden = app.frozen !== null || sinGrabar();
    mas.replaceChildren(...delPie("navEscribinos", "navComo", "navPrecios", "navTerminos", "navSeguridad", "navFeedback"));
  } });
  PASOS.forEach(([ico, titulo], i) => {
    const li = nodo("li", "mu-tarjeta mu-paso"), dibujo = nodo("span");
    dibujo.dataset.ico = ico;
    li.append(nodo("span", "mu-num", String(i + 1)), dibujo, titulo ? decir(nodo("span"), titulo) : elegir);
    pasos.append(li);
  });
  ejemplo.addEventListener("click", () => void ventana.cerrar(true).then(() => document.getElementById("como-ensayo")?.click()));
  ventana.cuerpo.append(pasos, mas);
  ventana.caja.append(ejemplo);
  return ventana;
}
