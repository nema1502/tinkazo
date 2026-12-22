import { t } from "../../i18n";
import type { Game } from "../../state";
import { claveNombre } from "../gamecard";

/**
 * La vitrina de la mesa (#626, parte 1b): el juego que se va a jugar, a la vista antes de sellar. Es la escena de siempre de la ficha
 * (`#ficha-escena`, `../ficha.ts`), que con la bandera muestra el juego que va a poner el sello (`queHariaElSello`), llevada a la
 * mesa con su nombre como dato y tu logo en su esquina. En el Amigo secreto van dos personas y un regalo.
 *
 * Tiene tres lugares, y se mueve de uno a otro el mismo nodo:
 *
 * - En la compu, arriba de la mesa. Sin dos nombres la mesa todavía no está y la vitrina ocupa la columna entera: es la pantalla
 *   de título.
 * - En el celular, una franja arriba de la hoja vacía y otra en la mesa, debajo de los primeros renglones.
 * - Con poca altura (el celular acostado, el 200 %) es la fila del juego con su miniatura: lo hace la hoja de estilos. Va sin fondo:
 *   es un dato, y con fondo parecía un botón que no hacía nada.
 *
 * Desde acá todavía no se elige el juego. Con `?vitrina=1` la escena son las cartas, que ya traen su nombre. La escena es un dibujo
 * y el lector no la oye: el juego va en la descripción de la tecla (`juego-y-modo.ts`). Nada de esto decide quién gana.
 */

export interface VitrinaDeLaMesa {
  ubicar(o: { juntas: boolean; mesa: boolean; vacia: boolean }): void;
}

/** El nombre del juego que se va a ver, como lo dice su botón del selector, o su tarjeta si ya no tiene botón. Vacío en el Amigo secreto, que no juega nada. */
export function nombreDelJuego(): string {
  const juego = document.getElementById("ficha-escena")?.dataset.juego;
  if (!juego || juego === "amigo") return "";
  return document.getElementById(`g-${juego}`)?.querySelector("span")?.textContent?.trim() || t(claveNombre(juego as Game));
}

/** La miniatura del logo puesto (la que ya muestra el cuadro de siempre, `../logo-ficha.ts`), copiada. `null` sin logo. */
export function miniaturaDelLogo(): HTMLImageElement | null {
  const mini = document.querySelector<HTMLImageElement>("#logo-poner > img.logo-mini");
  if (!mini) return null;
  const copia = mini.cloneNode(false) as HTMLImageElement;
  copia.className = "";
  copia.alt = "";
  return copia;
}

/**
 * Arma la vitrina en `caja` (`#mesa-vitrina`). `lista` y `mesa` son las secciones, y `hoja` la que las tiene a las dos. Lo que
 * cambia queda anotado en `deshacer`.
 */
export function armarVitrinaDeLaMesa(caja: HTMLElement, o: { hoja: HTMLElement; lista: HTMLElement; mesa: HTMLElement; plegada: HTMLElement }, deshacer: Array<() => void>): VitrinaDeLaMesa {
  const escena = document.getElementById("ficha-escena");
  const lugar = document.createComment("momento vitrina");
  if (escena) {
    escena.before(lugar);
    caja.append(escena);
  }
  const nombre = document.createElement("p");
  nombre.className = "mesa-vitrina-nombre";
  const logo = document.createElement("span");
  logo.className = "mesa-vitrina-logo";
  logo.hidden = true;
  caja.append(logo, nombre);

  const pintarNombre = (): void => {
    const dice = nombreDelJuego();
    if (nombre.textContent !== dice) nombre.textContent = dice;
    // Las cartas (`?vitrina=1`) ya llevan su nombre adentro.
    nombre.hidden = dice === "" || escena?.classList.contains("vitrina") === true;
  };
  const pintarLogo = (): void => {
    // Donde el sorteo no lo usa y su ficha se esconde (el Amigo secreto y el ejemplo), tampoco va en la vitrina.
    const noSeUsa = escena?.dataset.juego === "amigo" || document.body.dataset.ensayo === "1";
    const mini = noSeUsa ? null : miniaturaDelLogo();
    if (logo.querySelector("img")?.src !== mini?.src) logo.replaceChildren(...(mini ? [mini] : []));
    logo.hidden = mini === null;
  };
  const mo = new MutationObserver(() => {
    pintarNombre();
    pintarLogo();
  });
  if (escena) mo.observe(escena, { attributes: true, attributeFilter: ["data-juego", "class"] });
  const moLogo = new MutationObserver(pintarLogo);
  const poner = document.getElementById("logo-poner");
  if (poner) moLogo.observe(poner, { childList: true });
  pintarNombre();
  pintarLogo();

  deshacer.push(() => {
    mo.disconnect();
    moLogo.disconnect();
    if (escena) lugar.replaceWith(escena);
    caja.remove();
  });

  return {
    ubicar({ juntas, mesa, vacia }): void {
      // El nombre sale del botón del juego, que se traduce con el idioma: se vuelve a leer en cada pintada.
      pintarNombre();
      pintarLogo();
      const sola = juntas && !mesa;
      caja.classList.toggle("sola", sola);
      caja.hidden = !juntas && !mesa && !vacia;
      const padre = sola ? o.hoja : mesa ? o.mesa : o.lista;
      let antes = sola ? o.mesa : mesa ? o.plegada.nextElementSibling : o.lista.firstElementChild;
      if (antes === caja) antes = caja.nextElementSibling;
      if (caja.parentElement !== padre || caja.nextElementSibling !== antes) padre.insertBefore(caja, antes);
    },
  };
}
