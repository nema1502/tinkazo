import { sinGrabar } from "../../ensayo-modo";
import { t } from "../../i18n";
import { hayModoOficial, modeNameKey, network } from "../../stellar/config";
import { cuidarLaVuelta } from "./foco-de-vuelta";
import { datoDelEvento, sorteosQueQuedan, sorteosQueUsa } from "./lo-que-queda";
import { crearVentanaDeBases } from "./ventana-bases";
import { crearVentanaDelModo } from "./ventana-modo";
import { miniaturaDelLogo } from "./vitrina-mesa";

/**
 * Las fichas de la mesa por momentos (#626, parte 1b): Oficial (o Prueba), Logo y Bases, a la vista con su ícono y su palabra, en el
 * lugar del cajón Opciones, que se va. Cada una viste lo de siempre: el modo abre la ventana Oficial o Prueba (`ventana-modo.ts`),
 * Logo toca el cuadro de siempre (`#logo-poner`, que abre Tu logo) y Bases abre su ventana (`ventana-bases.ts`). El cuadro de
 * Opciones (`#mas-opciones`) queda escondido, con sus botones y sus ids: Participaciones va en Traer más, el stand, los celulares y
 * los equipos en Con QR, y Revisar la red queda para las pruebas, porque la red se mira sola (`../red.ts`).
 *
 * La ficha del modo es la única marca de Prueba en la mesa, siempre a la vista junto a la tecla: por eso sellar con ella a la vista
 * cuenta como el sí de Este sorteo cuenta (`../modo-ui.ts`). Dice Queda 1 sorteo o Usa 2 sorteos cuando importa, y en Prueba, Se borra,
 * siempre a la vista: es lo que la persona necesita saber para elegir el modo. En el ejemplo no hay fichas: no graba nada. Nada de esto
 * decide quién gana.
 */

/** Lo que las fichas necesitan leer. */
export interface LecturaDeLasFichas {
  nombres: number;
  /** Los renglones que se van a sellar: con participaciones o turnos repartidos son más que las personas, y es lo que se cobra. */
  lineas: number;
  /** El modo del sorteo: premios, turnos o amigo secreto. */
  modo: string;
  /** Los premios, separados por comas, o el nombre del sorteo. */
  premio: string;
  /** La lista está sellada y el resultado todavía no salió: el momento del sorteo, donde no aparece nada nuevo. */
  enCurso?: boolean;
}

export interface FichasDeLaMesa {
  pintar(l: LecturaDeLasFichas): void;
  /** Cierra la ventana que esté abierta (al sellar, al cambiar de momento). */
  cerrar(): void;
}

const seVe = (el: HTMLElement | null): boolean => !!el && !el.hidden && el.style.display !== "none";
const enElEnsayo = (): boolean => document.body.dataset.ensayo === "1";

/** El modo en que se sella, para mostrar: Oficial o Prueba, o `null` donde no hay modo (el ejemplo, un sitio sin Oficial). */
export function modoALaVista(): { texto: string; oficial: boolean } | null {
  if (!hayModoOficial || sinGrabar() || enElEnsayo()) return null;
  return { texto: t(modeNameKey(network.name)), oficial: network.name === "mainnet" };
}

interface Ficha {
  boton: HTMLButtonElement;
  dibujo: HTMLElement;
  palabra: HTMLElement;
  dato: HTMLElement;
}

/** Una ficha: su dibujo, su palabra y un dato chico cuando importa. */
function ficha(id: string): Ficha {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "mesa-ficha";
  boton.id = id;
  const dibujo = document.createElement("span");
  dibujo.className = "mesa-ficha-dibujo";
  dibujo.setAttribute("aria-hidden", "true");
  const palabra = document.createElement("b");
  const dato = document.createElement("small");
  dato.hidden = true;
  boton.append(dibujo, palabra, dato);
  return { boton, dibujo, palabra, dato };
}

const escribir = (el: HTMLElement, texto: string): void => {
  if (el.textContent !== texto) el.textContent = texto;
};

/**
 * Lo que el logo ofrece un rato después de usarlo, a la vista junto a las fichas: Deshacer después de quitarlo (6 segundos, con el
 * foco) y Reintentar si no se pudo abrir. Lo escribe el cuadro de siempre (`#logo-poner`), que con la mesa está escondido: este
 * botón lo sigue y lo toca. Cuando se va, el foco vuelve a la ficha Logo. Con el sorteo en curso (`enCurso`) no aparece.
 */
function armarLoQueOfreceElLogo(laFicha: HTMLButtonElement, enCurso: () => boolean): { boton: HTMLButtonElement; pintar: () => void } {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ghost momento-logo-estado";
  b.id = "momento-logo-estado";
  b.dataset.ico = "imagen";
  b.hidden = true;
  b.addEventListener("click", () => document.getElementById("logo-poner")?.click());
  const pintar = (): void => {
    const deSiempre = document.getElementById("logo-poner");
    const clave = !deSiempre || enElEnsayo() || enCurso() ? null : deSiempre.classList.contains("deshacer") ? "momLogoDeshacer" : deSiempre.classList.contains("fallo") ? "momLogoReintentar" : null;
    const estaba = !b.hidden;
    const foco = document.activeElement;
    b.hidden = clave === null;
    if (clave !== null && b.dataset.i !== clave) {
      b.dataset.i = clave;
      b.textContent = t(clave);
    }
    if (clave === "momLogoDeshacer" && !estaba) {
      // El cuadro de siempre se quiso llevar el foco y no se ve: lo recibe este, como lo recibía él.
      const perdido = !(foco instanceof HTMLElement) || foco === document.body || foco === deSiempre || foco === laFicha || foco.closest("[hidden]") !== null;
      if (perdido && b.closest("[hidden]") === null) b.focus({ preventScroll: true });
    } else if (clave === null && estaba && foco === b && !enCurso() && laFicha.closest("[hidden]") === null) laFicha.focus({ preventScroll: true });
  };
  return { boton: b, pintar };
}

/**
 * Arma las fichas en `lugar` (`#mesa-fichas`), en el lugar del cuadro de siempre (`opcionesDeSiempre`, que queda escondido). Las
 * ventanas van en `seccion`. Todo lo que cambia en piezas que ya existían queda anotado en `deshacer`.
 */
export function armarFichas(seccion: HTMLElement, lugar: HTMLElement, opcionesDeSiempre: HTMLElement, deshacer: Array<() => void>): FichasDeLaMesa {
  const estabaOculto = opcionesDeSiempre.hidden;
  opcionesDeSiempre.hidden = true;
  let lectura: LecturaDeLasFichas = { nombres: 0, lineas: 0, modo: "sorteo", premio: "" };
  const modo = ficha("mesa-ficha-modo");
  const logo = ficha("mesa-ficha-logo");
  const bases = ficha("mesa-ficha-bases");
  const todas = [modo, logo, bases];
  lugar.prepend(...todas.map((f) => f.boton));
  const elLogo = armarLoQueOfreceElLogo(logo.boton, () => lectura.enCurso === true);
  lugar.after(elLogo.boton);

  const ventanaDelModo = crearVentanaDelModo("mesa-modo-ventana");
  const ventanaDeBases = crearVentanaDeBases("mesa-bases", () => ({ personas: lectura.nombres, premio: lectura.premio, conGanadores: lectura.modo === "sorteo" }), deshacer);
  seccion.append(ventanaDelModo.menu.menu, ventanaDeBases.menu.menu);
  for (const f of [modo, bases]) {
    f.boton.setAttribute("aria-haspopup", "dialog");
    f.boton.setAttribute("aria-expanded", "false");
  }
  modo.boton.addEventListener("click", () => ventanaDelModo.abrir(modo.boton));
  bases.boton.addEventListener("click", () => ventanaDeBases.abrir(bases.boton));
  logo.boton.addEventListener("click", () => {
    // El cuadro de siempre está escondido: la ventana del logo le devolvería el foco a algo que no se ve. Vuelve a la ficha.
    cuidarLaVuelta(logo.boton, seccion);
    document.getElementById("logo-poner")?.click();
  });

  /**
   * La línea de cuántos quedan junto a la tecla (`../cupo-patrocinio.ts`) no se repite a la vista si la ficha ya dice Queda 1 sorteo o
   * Sin sorteos (src/ficha.css). El lector la sigue oyendo, con su vencimiento. Cualquier otro aviso de al lado queda a la vista.
   */
  const noRepetirLaLinea = (dato: string, delEvento = false): void => {
    document.getElementById("cupo-linea")?.toggleAttribute("data-en-la-ficha", dato !== "" && (delEvento || dato === t("cupoCorto0") || dato === t("momQueda1")));
  };
  const pintarModo = (): void => {
    const dice = modoALaVista();
    modo.boton.hidden = dice === null;
    if (dice === null) return noRepetirLaLinea("");
    const { oficial, texto: nombre } = dice;
    modo.dibujo.dataset.ico = oficial ? "oficial" : "prueba";
    modo.boton.classList.toggle("es-oficial", oficial);
    modo.boton.classList.toggle("es-prueba", !oficial);
    escribir(modo.palabra, nombre);
    const quedan = sorteosQueQuedan();
    // Con el evento entero contado como uno, la ficha dice qué hace este sorteo: entra en el de hoy, o abre otro.
    const delEvento = oficial ? datoDelEvento(lectura.lineas) : null;
    const dato = !oficial ? t("momPruebaDato") : delEvento !== null ? delEvento : quedan === null ? "" : quedan <= 0 ? t("cupoCorto0") : sorteosQueUsa(lectura.lineas) === 2 ? t("momUsa2") : quedan === 1 ? t("momQueda1") : "";
    escribir(modo.dato, dato);
    modo.dato.hidden = dato === "";
    noRepetirLaLinea(oficial && quedan !== null ? dato : "", delEvento !== null);
    modo.boton.title = t(oficial ? "firstOfficialBody" : "modeTestBody");
  };
  const pintarLogo = (): void => {
    const deSiempre = document.getElementById("logo-poner");
    logo.boton.hidden = enElEnsayo() || lectura.modo === "amigo" || !seVe(deSiempre);
    escribir(logo.palabra, t("logoPoner"));
    const mini = miniaturaDelLogo();
    const teniaMini = logo.dibujo.querySelector("img");
    if (mini === null) {
      teniaMini?.remove();
      logo.dibujo.dataset.ico = "imagen";
    } else if (teniaMini?.src !== mini.src) {
      logo.dibujo.replaceChildren(mini);
      delete logo.dibujo.dataset.ico;
    }
    // El nombre para el lector lo lleva el cuadro de siempre: dice si ya hay un logo, si se perdió o por qué no se abrió.
    const dice = deSiempre?.getAttribute("aria-label");
    if (dice) logo.boton.setAttribute("aria-label", dice);
    else logo.boton.removeAttribute("aria-label");
  };
  const pintarBases = (): void => {
    bases.boton.hidden = enElEnsayo() || !seVe(document.getElementById("rules-pre-row"));
    bases.dibujo.dataset.ico = "bases";
    escribir(bases.palabra, t("basesCorto"));
    bases.boton.title = t("rulesNotePreMandar");
  };
  const pintar = (): void => {
    pintarModo();
    pintarLogo();
    pintarBases();
    elLogo.pintar();
    lugar.dataset.fichas = String(todas.filter((f) => !f.boton.hidden).length);
  };
  const mo = new MutationObserver(pintar);
  const deSiempre = document.getElementById("logo-poner");
  if (deSiempre) mo.observe(deSiempre, { attributes: true, attributeFilter: ["class", "aria-label"], childList: true });
  for (const aviso of ["tinkazo:patrocinio", "tinkazo:evento"]) document.addEventListener(aviso, pintar);

  deshacer.push(() => {
    mo.disconnect();
    for (const aviso of ["tinkazo:patrocinio", "tinkazo:evento"]) document.removeEventListener(aviso, pintar);
    ventanaDelModo.menu.cerrar();
    ventanaDeBases.menu.cerrar();
    noRepetirLaLinea("");
    elLogo.boton.remove();
    for (const f of todas) f.boton.remove();
    opcionesDeSiempre.hidden = estabaOculto;
  });
  return {
    pintar(l: LecturaDeLasFichas): void {
      lectura = l;
      pintar();
    },
    cerrar(): void {
      ventanaDelModo.menu.cerrar();
      ventanaDeBases.menu.cerrar();
    },
  };
}
