import { sinGrabar } from "../ensayo-modo";
import { cargarEstilosDeLaHerramienta } from "../herramienta-carga";
import { getLang, onLangChange } from "../idioma";
import { ponerMasFormas } from "./ficha";
import { cuandoTermineLaOferta } from "./oferta-de-entrada";
import { listaBloqueada, parseNames } from "./participants";
import { actualizarPaso } from "./siguiente";

/** El parámetro que abre la herramienta lista para traer el archivo: `/?traer=archivo#sortear`. Es el botón de la guía del blog. */
export const ATAJO_TRAER = "traer";

/** Que la persona vino a traer el archivo y todavía no lo trajo. Vive en la pestaña: entrar con la cuenta puede recargar la página. */
const MARCA_TRAER = "tinkazo.traer";

function anotarQueLoTrae(si: boolean): void {
  try {
    if (si) sessionStorage.setItem(MARCA_TRAER, "1");
    else sessionStorage.removeItem(MARCA_TRAER);
  } catch {
    /* sin almacenamiento, los pasos salen igual la primera vez */
  }
}

/** Si quedó anotado en una carga anterior de esta pestaña. Con una lista ya armada no hay nada que traer, y se olvida. */
function seguiaTrayendo(): boolean {
  try {
    if (sessionStorage.getItem(MARCA_TRAER) !== "1") return false;
  } catch {
    return false;
  }
  if (parseNames().length === 0) return true;
  anotarQueLoTrae(false);
  return false;
}

/** Si la dirección pide traer el archivo, sale de ella y devuelve `true`. El resto de los parámetros y el `#` quedan. */
export function pideTraerArchivo(): boolean {
  const resto = new URLSearchParams(location.search);
  if (resto.get(ATAJO_TRAER) !== "archivo") return false;
  resto.delete(ATAJO_TRAER);
  const quedan = resto.toString();
  history.replaceState(history.state, "", `${location.pathname}${quedan ? `?${quedan}` : ""}${location.hash}`);
  return true;
}

/**
 * Si la lista está a la vista: la herramienta abierta, en el sorteo y no en Mis sorteos. En otro lado las ventanas de la lista están
 * escondidas: abiertas ahí no se ven y dejan toda la página sin responder. Y con el mundo por armarse, todavía se mudan de lugar y se
 * cerrarían solas.
 */
const listaALaVista = ({ vista, tab, mundo, mundoListo } = document.body.dataset): boolean => vista === "app" && tab !== "historial" && (mundo !== "1" || !!mundoListo);

/** Espera a que la lista esté a la vista. Quien se queda en la portada no abre nada. */
const cuandoSeVeaLaLista = (): Promise<void> =>
  new Promise((lista) => {
    if (listaALaVista()) return lista();
    const mira = new MutationObserver(() => {
      if (!listaALaVista()) return;
      mira.disconnect();
      lista();
    });
    mira.observe(document.body, { attributeFilter: ["data-vista", "data-tab", "data-mundo", "data-mundo-listo"] });
  });

/** Si ya hay otra ventana a la vista, como la de dejar listo el aparato o la de la cuenta. La de la lista la taparía y la dejaría sin responder. */
const OTRAS_VENTANAS = ".in-ventana, .modal-back, .cuenta-lista";
const hayOtraVentana = (): boolean => document.querySelector(OTRAS_VENTANAS) !== null;

/**
 * En la herramienta nueva los pasos de Luma están en el menú de "Luma o archivo" (`momentos.ts`), y en el celular ese menú está
 * adentro de la ventana de Tu gente. Se abren como los abre un dedo, así se cierran igual.
 */
function abrirSuMenu(panel: HTMLElement): void {
  if (!panel.closest("dialog:not([open])")) return;
  const gente = document.getElementById("mundo-gente");
  if (gente?.contains(panel) && !gente.hasAttribute("open")) document.getElementById("mundo-cuantas")?.click();
  document.getElementById("momento-subir")?.click();
}

/**
 * "Desde Luma" a la vista y su "?": enseña en tres pasos cómo bajar la lista
 * de invitados de Luma como CSV (el 31 de octubre de 2026: "Luma es una
 * herramienta increíble: enseñala"). Hasta ese día "Subir CSV" y "Desde Luma"
 * vivían dentro del pliegue de las opciones y la ayuda era un `title`, que en
 * el celular no se ve.
 *
 * El panel va en el lugar, como el de "¿Cómo se usa?": empuja la página y no
 * tapa nada, no es una ventana (no atrapa el foco ni esconde la barra de "lo que
 * sigue") y nunca se abre solo. Se cierra con el mismo "?", con Escape, al
 * elegir el archivo o al sellar. La única excepción es `?traer=archivo`, que lo
 * pide desde la guía del blog: ahí la persona viene a eso, y si la página se recarga antes de elegirlo vuelve a quedar a la
 * vista. Del archivo no guarda nada.
 */
export function initLumaAyuda(): void {
  const q = document.getElementById("luma-q");
  const panel = document.getElementById("luma-ayuda");
  if (!(q instanceof HTMLButtonElement) || !panel) return;
  const poner = (abierto: boolean): void => {
    // Cerrarlos es que ya eligió el archivo o que no los quiere: una recarga no los vuelve a abrir.
    if (!abierto && !panel.hidden) anotarQueLoTrae(false);
    panel.hidden = !abierto;
    q.setAttribute("aria-expanded", String(abierto));
    // Con los pasos a la vista lo que sigue es elegir el archivo: la barra de abajo deja de ofrecer Pegar lista.
    actualizarPaso();
  };
  // Dos toques: Más formas y Luma. Al abrir, Luma pide el archivo en el acto, en el mismo gesto, y deja los pasos a la vista
  // para quien todavía no bajó la lista: cierra el selector y los lee. Elegir el archivo, debajo, lo vuelve a pedir.
  q.addEventListener("click", () => {
    const abrir = panel.hasAttribute("hidden");
    poner(abrir);
    const archivo = document.getElementById("csv-luma");
    if (abrir && archivo instanceof HTMLInputElement && !archivo.disabled) archivo.click();
  });
  // La X de la barra de Luma: la misma salida que tocar Luma otra vez, y el foco vuelve a Luma.
  document.getElementById("luma-cerrar")?.addEventListener("click", () => {
    poner(false);
    q.focus({ preventScroll: true });
  });
  // Escape cierra el panel esté el foco donde esté; si estaba adentro o en el "?", el foco queda en el "?".
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || panel.hasAttribute("hidden")) return;
    const dentro = panel.contains(document.activeElement) || document.activeElement === q;
    poner(false);
    if (dentro) q.focus({ preventScroll: true });
  });
  // La guía con dibujos tiene una dirección por idioma: se abre en el que se usa la herramienta.
  const guia = document.getElementById("luma-guia");
  const enSuIdioma = (): void => guia?.setAttribute("href", getLang() === "en" ? "/en/blog/luma" : "/blog/luma");
  onLangChange(enSuIdioma);
  enSuIdioma();
  // Quien ya eligió el archivo no necesita la guía; quien sella, tampoco.
  document.getElementById("csv-luma")?.addEventListener("change", () => poner(false));
  document.addEventListener("tinkazo:sellado", () => poner(false));
  // Desde la guía del blog. El navegador pide un toque en esta página para abrir el selector: queda a la vista Elegir el archivo,
  // con el foco. En un ejemplo o con la lista cerrada no hay nada que traer: queda anotado para cuando salga de ahí.
  const llega = pideTraerArchivo();
  if (llega) anotarQueLoTrae(true);
  if (sinGrabar() || listaBloqueada() || !(llega || seguiaTrayendo())) return;
  ponerMasFormas(true);
  poner(true);
  const lista = (): string => (document.getElementById("ta") as HTMLTextAreaElement | null)?.value ?? "";
  const alLlegar = lista();
  // Si la persona tocó algo de la página mientras se esperaba, afuera de esas ventanas: la que se abrió pudo abrirla ella.
  let toco = false;
  const alTocar = (e: Event): void => {
    if (!(e.target instanceof Element && e.target.closest(OTRAS_VENTANAS))) toco = true;
  };
  // Las hojas de la herramienta todavía están bajando: antes de tenerlas, el lugar del botón es otro. Y lo de una sola vez que se
  // ofrece al entrar, como preparar el aparato, va primero.
  void cuandoSeVeaLaLista().then(() => {
    document.addEventListener("click", alTocar, true);
    return cargarEstilosDeLaHerramienta().catch(() => undefined);
  }).then(cuandoTermineLaOferta).then((decidida) => {
    document.removeEventListener("click", alTocar, true);
    // Con la red lenta la oferta todavía puede llegar, y se abriría detrás de estas ventanas: los pasos quedan a un toque, en su lugar.
    if (!decidida) return;
    const archivo = document.getElementById("csv-luma");
    // Mientras se esperaba pudo pasar de todo: volvió a la portada, entró a practicar, repitió una lista o se abrió otra ventana.
    if (panel.hidden || !archivo || !listaALaVista() || sinGrabar() || listaBloqueada() || hayOtraVentana()) return;
    // O empezó la lista por su cuenta, o abrió una de las ventanas de la herramienta: los pasos quedan en Luma o archivo, sin abrirse
    // solos. Las dos de la lista no cuentan: los pasos están ahí.
    if (lista() !== alLlegar || document.querySelector("dialog[open]:not(#mundo-gente):not(#momento-agregar-menu)")) return;
    if (!llega && !seguiaTrayendo()) return poner(false);
    // Al volver de una recarga puede estar abierta la ventana de entrar, o la persona ya tocó otra cosa: el foco se queda ahí. Si
    // se ofreció algo, el foco lo dejó esa ventana al cerrarse, salvo que la haya abierto la persona con un toque.
    if (!llega && (decidida !== "cerrada" || toco) && document.activeElement !== document.body) return;
    abrirSuMenu(panel);
    archivo.focus({ preventScroll: true });
    document.getElementById("luma-chip")?.scrollIntoView?.({ block: "center" });
  });
}
