import { EVENTO_PRACTICA, sinGrabar } from "../ensayo-modo";
import { getLang, onLangChange } from "../idioma";
import { network } from "../stellar/config";

/**
 * Los términos se aceptan una sola vez (16 de diciembre de 2026), en Oficial y donde la línea está a la vista: debajo del botón
 * de Google de la ventana de entrar, de la puerta, de la portada o de la franja del cupón. Quien entra por ahí queda anotado en
 * este navegador y no los vuelve a ver.
 *
 * Quien ya tenía la sesión abierta de antes (la página la retoma sola), o entró sin la línea a la vista (la campaña, entrar de
 * nuevo), no los aceptó. Para esa persona, y solo hasta su primer sello en Oficial, la línea va pegada a la tecla: Al sellar
 * aceptás los términos. Sellar con la línea en la pantalla la deja anotada y la línea no vuelve. En Prueba no hay nada que
 * aceptar: no se muestra.
 */
const CLAVE = "tinkazo.terminos";

/** Si en este navegador ya se aceptaron los términos (al entrar o al sellar en Oficial). */
export function terminosAceptados(): boolean {
  try {
    return localStorage.getItem(CLAVE) !== null;
  } catch {
    return false;
  }
}

/**
 * Deja anotado que se aceptaron los términos, con la fecha, y esconde la línea de la tecla en el acto: al entrar, la
 * sesión se pinta antes de que se anote. Sin almacenamiento, no anota nada.
 */
export function anotarTerminos(): void {
  try {
    localStorage.setItem(CLAVE, new Date().toISOString());
  } catch {
    /* Sin almacenamiento, la línea vuelve en la próxima visita: es lo seguro. */
  }
  pintarTerminosAlSellar();
}

let conCuenta = false;
/** Si la línea estaba entera en la pantalla cuando se tocó Sellar la lista. Lo gasta el sello que sigue. */
let vistaAlTocar = false;

/**
 * La línea, entera entre la cabecera fija y la barra de abajo. Que no tenga `hidden` no alcanza: en un celular apaisado, con
 * zoom o con la tecla fuera de la pantalla, la barra de abajo hace el mismo clic y la línea no se ve.
 */
function lineaALaVista(linea: HTMLElement): boolean {
  if (linea.hidden) return false;
  const r = linea.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const cab = document.querySelector("header");
  const arriba = cab && getComputedStyle(cab).position === "sticky" ? cab.getBoundingClientRect().bottom : 0;
  const barra = document.getElementById("siguiente");
  const abajo = innerHeight - (barra?.classList.contains("on") ? barra.getBoundingClientRect().height : 0);
  return r.top >= arriba && r.bottom <= abajo;
}

/**
 * La línea junto a la tecla: con la cuenta abierta en Oficial y sin aceptación anotada. Su texto lo pone el idioma (`data-i-html`).
 * En la demo, el ensayo y el stand no se sella nada de verdad: la línea no sale, porque ahí sellar no acepta nada.
 */
export function pintarTerminosAlSellar(): void {
  const linea = document.getElementById("tecla-terminos");
  if (!linea) return;
  linea.hidden = !(conCuenta && network.name === "mainnet" && !terminosAceptados() && !sinGrabar());
}

/** El cambio de idioma reemplaza el enlace entero de `data-i-html`. */
function prepareTermsLink(): void {
  const link = document.querySelector<HTMLAnchorElement>("#tecla-terminos a");
  if (!link) return;
  link.target = "_blank";
  link.rel = "noopener";
  link.title = getLang() === "es" ? "Términos, en otra pestaña" : "Terms, in a new tab";
  link.setAttribute("aria-label", link.title);
}

/** Se llama una vez, con la herramienta armada. `hayCuenta` dice si la sesión ya estaba abierta antes de escuchar. */
export function iniciarTerminosAlSellar(hayCuenta: () => boolean): void {
  prepareTermsLink();
  onLangChange(prepareTermsLink);
  conCuenta = hayCuenta();
  document.addEventListener("tinkazo:sesion", (e) => {
    conCuenta = !!(e as CustomEvent<string | null>).detail;
    pintarTerminosAlSellar();
  });
  // Al entrar o salir del ensayo o del stand, la línea se va o vuelve.
  document.addEventListener(EVENTO_PRACTICA, pintarTerminosAlSellar);
  // Se mira al tocar la tecla, antes de que el sello cambie la pantalla. La barra de abajo también pasa por acá (hace el clic
  // en la tecla), pero sale solo cuando la tecla no se ve: la línea, debajo de ella, tampoco.
  document.addEventListener(
    "click",
    (e) => {
      if (!(e.target instanceof Element) || !e.target.closest("#btn-freeze")) return;
      const linea = document.getElementById("tecla-terminos");
      vistaAlTocar = !!linea && lineaALaVista(linea);
    },
    true,
  );
  // Sellar en Oficial con la línea a la vista es aceptarlos: queda anotado y la línea no vuelve. Si no se vio, no se anota
  // nada y la línea sigue para el próximo sello.
  document.addEventListener("tinkazo:sellado", () => {
    const linea = document.getElementById("tecla-terminos");
    if (network.name === "mainnet" && conCuenta && linea && !linea.hidden && vistaAlTocar) anotarTerminos();
    vistaAlTocar = false;
    pintarTerminosAlSellar();
  });
  pintarTerminosAlSellar();
}
