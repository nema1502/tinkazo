import { $ } from "../dom";
import { onLangChange, t } from "../i18n";
import { params } from "../state";
import { enPractica } from "../ensayo-modo";
import { contar } from "../contar";
import type { pasoActual } from "./siguiente";
import { enfocarElPrimeroQueSeVe } from "./foco-a-la-vista";

/**
 * "¿Cómo se usa?": el tutorial siempre a mano.
 *
 * Desde el 22 de octubre de 2026 hay un tutorial siempre disponible para volver a
 * revisar; claro, bonito, de pocos pasos y directo a la acción. Hasta ese día la
 * bienvenida se veía una vez y no volvía.
 *
 * - **Dónde:** un cuadro en Más opciones de la ficha y "Cómo se usa" en el menú
 *   "Más" de todas las páginas (`/#como-se-usa`, menu.ts). Nunca flotando ni en la barra de abajo: esa zona
 *   es de la acción principal. Nunca en la demo, el ensayo, la espera en
 *   grande, el estadio ni el resultado en grande: esas son de la sala.
 * - **Qué es:** un panel en el lugar, debajo del título, que empuja la página y
 *   no tapa nada. No es una ventana: no atrapa el foco ni esconde la barra de lo
 *   que sigue. Al abrirlo el foco va a su título; al cerrarlo vuelve al botón.
 *   Escape lo cierra.
 * - **Cuatro tarjetas**, los cuatro pasos del indicador, con el dibujo del botón
 *   de verdad. En escritorio, una al lado de la otra; en 760 px o menos, de a
 *   una, con "Anterior" y "Siguiente". Abre en la tarjeta del paso en que está
 *   la persona, marcada "Estás acá".
 * - **Sin ningún botón de color adentro:** la única acción principal de la
 *   pantalla sigue siendo la del paso.
 * - **El mapa:** mientras está abierto, los controles de verdad llevan su número
 *   (1 en "Pegar lista", 2 en "Sellar la lista", 3 en "Lanzar el sorteo", 4 en
 *   "Compartir el resultado" y "Siguiente premio"). Solo entonces: en el camino
 *   normal los circulitos eran ruido sobre el botón, y en el ensayo nunca van.
 * - **Nunca se abre solo.**
 */

/** Las tarjetas van de a una en un celular (760 px o menos). */
const deAUna = (): boolean => typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches;

/** En qué paso está la persona. Lo pasa la herramienta al armar la ayuda: si se importa acá, lo que ella baja se parte en más archivos y la portada, que los nombra, pesa más. */
let elPaso: typeof pasoActual = () => 1;
let abierto = false;
/** Lo que tenía el foco al abrirlo (el enlace del menú, el botón): adonde vuelve si todavía se ve. */
let quienLoAbrio: Element | null = null;
/** La tarjeta que se ve cuando van de a una (1 a 4). */
let viendo = 1;

const panel = (): HTMLElement => $("como-panel");
const boton = (): HTMLElement => $("btn-como");

/**
 * Con la herramienta por momentos (#626, parte 6) el tutorial cuenta tres pasos, como los momentos: la lista, los premios y
 * sellar y sortear. No nombra Otro sorteo: los varios premios salen uno tras otro con un solo sello. Las tarjetas son las de
 * siempre: se les cambia la clave (`data-i`), así el cambio de idioma las sigue traduciendo, y la cuarta no se ve. Sin la
 * bandera quedan las cuatro de siempre.
 */
const conMomentos = (): boolean => document.body.dataset.ficha === "momentos";

/** [lo que se busca en el panel, la clave de siempre, la de los momentos]. */
const TEXTOS_DE_TRES: ReadonlyArray<readonly [selector: string, siempre: string, momentos: string]> = [
  ["#como-titulo", "comoT", "momComoT"],
  ['.como-tarjeta[data-paso="2"] h4', "como2T", "momComo2T"],
  ['.como-tarjeta[data-paso="2"] p:not(.como-aca):not(.como-nota)', "como2B", "momComo2B"],
  ['.como-tarjeta[data-paso="2"] .como-nota', "como2N", "momComo2N"],
  ['.como-tarjeta[data-paso="2"] .como-boton', "freeze", "momOtroPremio"],
  ['.como-tarjeta[data-paso="3"] h4', "como3T", "momComo3T"],
  ['.como-tarjeta[data-paso="3"] p:not(.como-aca):not(.como-nota)', "como3B", "momComo3B"],
  // El consejo corto del paso de sellar, el de la pantalla grande: no la nota larga de las cuentas del paso 2 de siempre.
  ['.como-tarjeta[data-paso="3"] .como-nota', "como3N", "momComo3N"],
  ['.como-tarjeta[data-paso="3"] .como-boton', "draw", "freeze"],
];

/** Cuántas tarjetas hay: tres con los momentos, cuatro sin ellos. */
const totalDeTarjetas = (): number => (conMomentos() ? 3 : 4);

/** Pone las tarjetas de tres pasos (con la bandera) o las de cuatro (sin ella). Se exporta para probarla. */
export function ponerPasosDelTutorial(): void {
  const tres = conMomentos();
  for (const [selector, siempre, momentos] of TEXTOS_DE_TRES) {
    const el = panel().querySelector<HTMLElement>(selector);
    const clave = tres ? momentos : siempre;
    if (!el || el.dataset.i === clave) continue;
    el.dataset.i = clave;
    el.textContent = t(clave);
  }
  const cuarta = panel().querySelector<HTMLElement>('.como-tarjeta[data-paso="4"]');
  if (cuarta) cuarta.hidden = tres;
}

/** El paso en que está la persona: con los momentos, el del momento a la vista (la hoja o la mesa). */
function pasoDelTutorial(): number {
  const momento = document.querySelector<HTMLElement>("#sec-participants .ficha-hoja[data-momento]")?.dataset.momento;
  // La mesa (Tu sorteo) es el paso 2, Armá tu sorteo. Sellar y sortear es el 3, que cuenta la barra de siempre.
  const paso = momento === "lista" ? 1 : momento === "mesa" && elPaso() <= 2 ? 2 : momento === "premios" ? 2 : momento === "listo" ? 3 : elPaso();
  return Math.min(paso, totalDeTarjetas());
}

/** Los números en los controles de verdad: solo con el tutorial abierto, y nunca en el ensayo ni en la demo. */
function pintarMapa(): void {
  const on = !params.has("demo") && !enPractica() && abierto;
  if (on) document.body.dataset.mapa = "1";
  else delete document.body.dataset.mapa;
}

/** Qué tarjeta se ve (de a una), y la línea "2 de 4". */
function pintarTarjetas(): void {
  const una = deAUna();
  for (const li of panel().querySelectorAll<HTMLElement>(".como-tarjeta")) {
    const n = Number(li.dataset.paso);
    li.classList.toggle("ver", n <= totalDeTarjetas() && (!una || n === viendo));
  }
  $("como-de").textContent = t(conMomentos() ? "momComoDe" : "comoDe").replace("{i}", String(viendo));
  $<HTMLButtonElement>("como-ant").disabled = viendo <= 1;
  $<HTMLButtonElement>("como-sig").disabled = viendo >= totalDeTarjetas();
}

/** "Estás acá" en la tarjeta del paso en que está la persona. */
function marcarAca(paso: number): void {
  for (const li of panel().querySelectorAll<HTMLElement>(".como-tarjeta")) {
    const aca = Number(li.dataset.paso) === paso;
    li.classList.toggle("aca", aca);
    if (aca) li.setAttribute("aria-current", "step");
    else li.removeAttribute("aria-current");
  }
}

/**
 * Abre el tutorial, en la tarjeta del paso en que se está. `desde` es de dónde
 * se abrió, para el contador del embudo (src/contar.ts, `tutorial_open`): la
 * oferta de primera vez, el botón, el menú o el final del ensayo o de la demo.
 */
export function abrirTutorial(desde: "offer" | "button" | "menu" | "end" = "button"): void {
  if (params.has("demo") || enPractica()) return;
  ponerPasosDelTutorial();
  const paso = pasoDelTutorial();
  quienLoAbrio = document.activeElement;
  marcarAca(paso);
  viendo = paso;
  abierto = true;
  panel().hidden = false;
  boton().setAttribute("aria-expanded", "true");
  pintarTarjetas();
  pintarMapa();
  const titulo = $("como-titulo");
  titulo.focus({ preventScroll: true });
  panel().scrollIntoView({ block: "nearest" });
  contar("tutorial_open", { step: String(paso) as "1" | "2" | "3" | "4", from: desde });
}

/** El botón, o la fila Más opciones si está cerrada con el botón adentro: el foco nunca vuelve a algo que no se ve. */
function aDondeVuelve(): HTMLElement {
  const pliegue = boton().closest("details");
  return (pliegue && !pliegue.open ? pliegue.querySelector<HTMLElement>("summary") : null) ?? boton();
}

/** Lo cierra, y el foco vuelve a donde se abrió. */
export function cerrarTutorial(): void {
  if (!abierto) return;
  const conFoco = panel().contains(document.activeElement);
  abierto = false;
  panel().hidden = true;
  boton().setAttribute("aria-expanded", "false");
  pintarMapa();
  if (!conFoco) return;
  // Con la lista cerrada, Opciones no se ve y el tutorial se abre desde el menú de la cabecera: si el botón no se ve, vuelve a
  // quien lo abrió y, si tampoco se ve (el menú se cierra al tocarlo), a la acción del paso que esté a la vista.
  // Con los momentos se abre siempre desde la cabecera: Cómo se usa en la compu, o Más en el celular.
  const deLaCabecera = conMomentos() ? ["#momento-como-fila", "header .topnav .mas-btn"] : [];
  enfocarElPrimeroQueSeVe([aDondeVuelve(), quienLoAbrio, ...deLaCabecera, "#btn-draw", "#btn-again-sin", "#btn-proof", "#btn-again-nueva", "#btn-freeze", "#btn-pegar"]);
}

/** Se llama una vez, con la herramienta y los pasos ya armados. */
export function initTutorial(paso: typeof pasoActual): void {
  elPaso = paso;
  boton().addEventListener("click", () => (abierto ? cerrarTutorial() : abrirTutorial("button")));
  for (const id of ["como-x", "como-cerrar"]) $(id).addEventListener("click", cerrarTutorial);
  // "Probar con un ejemplo" entra al ensayo (ensayo.ts, por `data-entrar-ensayo`); el tutorial se cierra.
  $("como-ensayo").addEventListener("click", () => {
    abierto = false;
    panel().hidden = true;
    boton().setAttribute("aria-expanded", "false");
  });
  $("como-ant").addEventListener("click", () => {
    viendo = Math.max(1, viendo - 1);
    pintarTarjetas();
  });
  $("como-sig").addEventListener("click", () => {
    viendo = Math.min(totalDeTarjetas(), viendo + 1);
    pintarTarjetas();
  });
  panel().addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cerrarTutorial();
      return;
    }
    // Con las tarjetas de a una, las flechas pasan de tarjeta (no dentro de un campo: no hay ninguno).
    if (!deAUna() || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    viendo = Math.min(totalDeTarjetas(), Math.max(1, viendo + (e.key === "ArrowRight" ? 1 : -1)));
    pintarTarjetas();
  });
  // Escape con el foco en el botón también lo cierra.
  boton().addEventListener("keydown", (e) => {
    if (e.key === "Escape" && abierto) cerrarTutorial();
  });
  matchMedia("(max-width: 760px)").addEventListener("change", () => abierto && pintarTarjetas());
  onLangChange(() => abierto && pintarTarjetas());
  // Al pasar de paso con el tutorial abierto, "Estás acá" sigue a la persona. Con los momentos, al momento a la vista.
  document.addEventListener("tinkazo:paso", (e) => {
    if (abierto) marcarAca(conMomentos() ? pasoDelTutorial() : (e as CustomEvent<{ paso: number }>).detail.paso);
  });
  document.addEventListener("tinkazo:momento", () => {
    if (abierto && conMomentos()) marcarAca(pasoDelTutorial());
  });
  // Las tarjetas ya dicen sus pasos desde que se arma la herramienta, no recién al abrir el tutorial.
  ponerPasosDelTutorial();
  // El ensayo entra sin recargar: el tutorial se cierra (no va en el ensayo) y los números se van con él.
  new MutationObserver(() => {
    if (document.body.dataset.ensayo === "1" && abierto) {
      abierto = false;
      panel().hidden = true;
      boton().setAttribute("aria-expanded", "false");
    }
    pintarMapa();
  }).observe(document.body, { attributes: true, attributeFilter: ["data-ensayo"] });
  pintarMapa();
}
