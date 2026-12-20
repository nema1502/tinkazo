import { t } from "../../i18n";

/**
 * La lista al lado, en la compu (#626, parte 6): mientras se ven los premios o todo listo, a la izquierda queda una copia de
 * solo lectura de la lista, con cuántos son y Cambiar la lista, como en los bocetos de M2 y M3. Hace falta una copia porque la de verdad
 * vive en la sección de la lista, que se esconde. Los nombres se ponen como texto, nunca como marcado.
 *
 * Cambiar la lista hace lo mismo que Volver a la lista. En el celular la copia no se ve (src/ficha.css): ahí está Volver.
 */

export interface ListaAlLado {
  aside: HTMLElement;
  /** Muestra la copia con estos nombres, o la esconde con `ver` en falso. */
  pintar(nombres: readonly string[], ver: boolean): void;
}

/** Arma la copia al principio de la hoja, escondida. `alCambiar` lleva a la lista. Lo que se agrega queda anotado en `deshacer`. */
export function armarListaAlLado(hoja: HTMLElement, alCambiar: () => void, deshacer: Array<() => void>): ListaAlLado {
  const aside = document.createElement("aside");
  aside.className = "momento-al-lado";
  aside.id = "momento-al-lado";
  aside.setAttribute("aria-labelledby", "momento-al-lado-t");
  aside.hidden = true;
  const cab = document.createElement("div");
  cab.className = "momento-al-lado-cab";
  const titulo = document.createElement("h3");
  titulo.id = "momento-al-lado-t";
  const nombre = document.createElement("span");
  nombre.dataset.i = "laLista";
  nombre.textContent = t("laLista");
  const cuenta = document.createElement("span");
  cuenta.className = "momento-al-lado-n";
  titulo.append(nombre, " ", cuenta);
  const cambiar = document.createElement("button");
  cambiar.type = "button";
  cambiar.className = "ghost";
  cambiar.id = "momento-al-lado-cambiar";
  // Dice lo que hace a la vista, Cambiar la lista: cada premio tiene su propio Cambiar, que hace otra cosa, y quien maneja por
  // voz tiene que poder nombrar uno sin confundirlo con el otro.
  cambiar.dataset.i = "momCambiarLista";
  cambiar.textContent = t("momCambiarLista");
  cambiar.addEventListener("click", alCambiar);
  cab.append(titulo, cambiar);
  const lista = document.createElement("ol");
  lista.className = "momento-al-lado-nombres";
  aside.append(cab, lista);
  hoja.prepend(aside);
  deshacer.push(() => aside.remove());

  /** Los nombres de la última vez, para no rearmar la lista si no cambió. */
  let ultimos = "";
  return {
    aside,
    pintar(nombres: readonly string[], ver: boolean): void {
      aside.hidden = !ver;
      if (!ver) return;
      const n = String(nombres.length);
      if (cuenta.textContent !== n) cuenta.textContent = n;
      const clave = nombres.join("\n");
      if (clave === ultimos) return;
      ultimos = clave;
      lista.replaceChildren(
        ...nombres.map((nombre) => {
          const li = document.createElement("li");
          li.textContent = nombre;
          return li;
        }),
      );
    },
  };
}
