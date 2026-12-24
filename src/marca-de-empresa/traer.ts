import { cuentaConectada } from "../campana/en-curso";
import { conDemo } from "../ensayo-modo";
import { barrerOcultos, logoActual, puestoPerdido } from "../logo-guardado";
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

let traida = false;
/** Cómo salió la última vez que se trajo. */
let salio: "bien" | "mal" | null = null;
/**
 * Si no se pudo, se intenta otra vez cuando vuelve la conexión, entra una cuenta, se vuelve a la página o se abre Detalles. Puede bajar en
 * plena espera (al volver de otra aplicación): se pone recién cuando sale quien gana.
 */
function traer(): void {
  if (traida) return;
  traida = true;
  void import("./en-la-herramienta")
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
}
let conCuadro = false;
/**
 * El cuadro Tu logo, con soltar y pegar, baja recién con una marca puesta: sin ella no se ofrece. Salvo que haya un logo que nadie ve: el
 * puesto que se va a sellar aunque Tu marca no haya bajado, o uno que el navegador perdió. Un logo no viaja ni se va callado.
 */
function traerElCuadro(): void {
  if (conCuadro || !conLogoALaMano()) return;
  conCuadro = true;
  void import("./cuadro")
    .then((m) => m.ponerElCuadro())
    .catch(() => {
      conCuadro = false;
    });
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
  // Un archivo soltado donde nadie lo toma (afuera de la lista, sobre la espera o el show) no se lleva la página del sorteo.
  frenarLoSoltado();
  // Un logo borrado que ya ningún sorteo usa (se borró ese sorteo, o pasó el día de un ensayo) se olvida al abrir la página.
  barrerOcultos();
  alCambiarLaMarca(traerElCuadro);
  traerElCuadro();
  if (conDemo()) return;
  ofrecerTambien(() => salio !== null && (puestoPerdido() || (salio === "mal" && logoActual() !== null)));
  const siHay = (): void => {
    if (hayAlgo()) traer();
    traerElCuadro();
  };
  siHay();
  // El aviso sale también al abrir sin cuenta y al salir de ella: ahí no hace falta.
  document.addEventListener("tinkazo:cuenta", () => {
    if (cuentaConectada()) traer();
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
