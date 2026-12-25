import { cuentaConectada } from "../campana/en-curso";
import { conDemo, enEnsayo } from "../ensayo-modo";
import { texto } from "../idioma";
import { barrerOcultos, huellasGuardadas, logoActual, puestoPerdido } from "../logo-guardado";
import { frenarLoSoltado } from "../logo-soltado";
import { app } from "../state";
import { alCambiarElToqueDeSellar, sorteoSinTerminar } from "../ui/logo-a-tiempo";
import { alCambiarLaMarcha, sorteoEnMarcha } from "../ui/sorteo-en-marcha";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "../ui/toque-que-espera";
import type { LaMesa } from "./en-la-herramienta";
import { CLAVE_DE_LA_MARCA, SE_ABRIO_DETALLES, alCambiarLaMarca, avisarDeLaMarca, conLogoALaMano, ofrecerTambien } from "./puesta";

/**
 * Trae Tu marca a la herramienta solo si hace falta. Quien hace un sorteo común, que es casi todo el mundo, no baja nada. El logo del próximo
 * sorteo no espera a nadie: vive en `logo-guardado.ts`, donde vivió siempre.
 *
 * Lo que la marca mira del sorteo se lo entrega este archivo: si lo importara ella, el armado partiría en trozos sueltos lo que la
 * herramienta baja junto, y la página de todos pesaría más.
 */
export const laMesa: LaMesa = {
  sinTerminar: sorteoSinTerminar,
  enElMomento: () => sorteoSinTerminar() || hayToqueQueEspera() || sorteoEnMarcha() || document.body.hasAttribute("data-show"),
  sellada: () => app.frozen !== null,
  sorteada: () => app.drawn !== null,
  alCambiar(fn) {
    alCambiarElToqueDeSellar(fn);
    alCambiarLaEsperaDelToque(fn);
    alCambiarLaMarcha(fn);
  },
};

/** Cuando termina el momento del sorteo, o ya si no hay uno: ahí no aparece nada nuevo, ni se mueve el logo del próximo. */
function fueraDelMomento(): Promise<void> {
  if (!laMesa.enElMomento()) return Promise.resolve();
  return new Promise((listo) => {
    const ver = (): void => {
      if (laMesa.enElMomento()) return;
      mira.disconnect();
      listo();
    }, mira = new MutationObserver(ver);
    // El paso del sorteo y el show los dice la página en sus marcas.
    mira.observe(document.body, { attributes: true });
    laMesa.alCambiar(ver);
  });
}

let traida = false, trayendo: Promise<void> = Promise.resolve();
/** Cómo salió la última vez que se trajo. */
let salio: "bien" | "mal" | null = null;
/**
 * Si no se pudo, se intenta otra vez cuando vuelve la conexión, entra una cuenta, se vuelve a la página o se abre Detalles. Puede bajar en
 * plena espera (al volver de otra aplicación): se pone recién cuando sale quien gana.
 */
function traer(): Promise<void> {
  if (traida) return trayendo;
  traida = true;
  trayendo = import("./en-la-herramienta")
    .then(async (m) => {
      await fueraDelMomento();
      m.iniciarMarcaEnLaHerramienta(laMesa);
      salio = "bien";
    })
    .catch(() => {
      traida = false;
      salio = "mal";
    })
    .then(avisarDeLaMarca);
  return trayendo;
}
let cuadro: Promise<void> | null = null;
/**
 * El cuadro Tu logo, con soltar y pegar, baja recién con una marca puesta: sin ella no se ofrece. Salvo que haya un logo que nadie ve: el
 * puesto que se va a sellar aunque Tu marca no haya bajado, o uno que el navegador perdió. Un logo no viaja ni se va callado.
 */
function traerElCuadro(): Promise<void> {
  if (!cuadro && !conLogoALaMano()) return Promise.resolve();
  return (cuadro ??= import("./cuadro")
    .then((m) => m.ponerElCuadro())
    .catch(() => {
      cuadro = null;
    }));
}
/** Si hay algo en Tus logos: queda ahí después de Sin mi marca, y es donde se vuelve a poner o se borra. */
const enTusLogos = (): boolean => huellasGuardadas().some((g) => !g.oculto);
let porEmpresas = false;
ofrecerTambien(() => !conDemo() && salio !== null && (puestoPerdido() || (salio === "mal" && logoActual() !== null) || (porEmpresas && enTusLogos())));
/** Se abrió la ventana Detalles del mundo: si Tu marca no había bajado, se intenta otra vez. */
export const seAbrioDetalles = (): boolean => document.dispatchEvent(new Event(SE_ABRIO_DETALLES));
/** De la ventana Detalles, lo que hace falta saber acá. */
interface Detalles {
  abierta(): boolean;
  cerrar(ya: boolean): Promise<void>;
}
let derecho = false;
const NO_ABRIO = "empresas-no-abrio";
/** Debajo de los botones de Detalles, hasta el toque siguiente. */
function decirQueNoAbrio(enlace: HTMLElement): void {
  const dice = document.createElement("p");
  dice.id = NO_ABRIO;
  dice.className = "mu-linea";
  dice.dataset.i = "logoNoAbrio";
  dice.setAttribute("role", "alert");
  dice.textContent = texto("logoNoAbrio");
  enlace.parentElement?.after(dice);
}
/**
 * Si Para empresas, el botón de Detalles, tiene un logo para mostrar: el de la marca puesta, o los que esperan en Tus logos. Con la lista
 * sellada, en un ejemplo y en un Amigo secreto no hay logo que tocar.
 */
export const hayLogoDeEmpresa = (): boolean =>
  !derecho && !conDemo() && !enEnsayo() && app.frozen === null && document.getElementById("modo-botones")?.dataset.modo !== "amigo" && (conLogoALaMano() || enTusLogos());
/**
 * Se tocó Para empresas. A quien tiene su logo solo en Tus logos se le ofrece desde ahí, y el que elija es el de su marca (`activa.ts`).
 * Devuelve la ventana que bajó `bajar`, ya con el cuadro del logo en la página, o null si mientras tanto se cerró Detalles o empezó el sorteo:
 * quien la cerró está en otra cosa, y ese toque ya no abre nada ni se va de la página, tampoco si la descarga falla tarde. Si no baja, el logo
 * se abre igual, con su propio botón. Si tampoco está, el toque sigue al enlace, y sin conexión se dice y se puede tocar otra vez.
 */
export async function traerElLogo<V>(enlace: HTMLElement, bajar: () => Promise<V>, detalles: Detalles): Promise<V | null> {
  const sigueAhi = (): boolean => detalles.abierta() && !laMesa.enElMomento();
  document.getElementById(NO_ABRIO)?.remove();
  enlace.setAttribute("aria-busy", "true");
  porEmpresas = true;
  try {
    await traer();
    await traerElCuadro();
    // El cuadro pudo bajar antes, con una marca que ya se sacó: ahora se ofrece otra vez, y se vuelve a pintar.
    avisarDeLaMarca();
    const ventana = await bajar();
    return sigueAhi() ? ventana : null;
  } catch {
    if (!sigueAhi()) return null;
    const suyo = document.getElementById("logo-poner");
    if (suyo?.hidden === false) {
      await detalles.cerrar(true);
      suyo.click();
    } else if (navigator.onLine === false) decirQueNoAbrio(enlace);
    else {
      derecho = true;
      enlace.click();
      derecho = false;
    }
    return null;
  } finally {
    enlace.removeAttribute("aria-busy");
  }
}
const hayAlgo = (): boolean => {
  try {
    return localStorage.getItem(CLAVE_DE_LA_MARCA) !== null || logoActual() !== null || puestoPerdido();
  } catch {
    return false;
  }
};
/**
 * Al abrir la herramienta. Con una marca guardada o un logo puesto de antes baja ya, y si no, cuando haya una cuenta: de quién es la marca se
 * anota al entrar, y Tu cuenta lleva la puerta Soy una empresa.
 */
export function iniciarLaMarcaSiHay(): void {
  // El celular recargó la página con el editor del logo abierto: su paso del historial (`ui/atras-cierra.ts`) ya no cierra nada, y se gasta.
  if ((history.state as { editorDelLogo?: true } | null)?.editorDelLogo) history.back();
  // Un archivo soltado donde nadie lo toma (afuera de la lista, sobre la espera o el show) no se lleva la página del sorteo.
  frenarLoSoltado();
  // Un logo borrado que ya ningún sorteo usa (se borró ese sorteo, o pasó el día de un ensayo) se olvida al abrir la página.
  barrerOcultos();
  alCambiarLaMarca(() => void traerElCuadro());
  void traerElCuadro();
  if (conDemo()) return;
  const siHay = (): void => {
    if (hayAlgo()) void traer();
    void traerElCuadro();
  };
  siHay();
  // El aviso sale también al abrir sin cuenta y al salir de ella: ahí no hace falta.
  document.addEventListener("tinkazo:cuenta", () => {
    if (cuentaConectada()) void traer();
  });
  // Se armó en otra pestaña, o al abrir no había conexión.
  addEventListener("storage", siHay);
  addEventListener("online", siHay);
  // Un wifi que falla sin quedar sin conexión no avisa.
  document.addEventListener("visibilitychange", siHay);
  document.getElementById("mas-opciones")?.addEventListener("toggle", siHay);
  // En la pantalla del mundo, Detalles es una ventana.
  document.addEventListener(SE_ABRIO_DETALLES, siHay);
}
