import { esListaDeEquipos } from "../equipos/etiquetas";
import { t } from "../i18n";
import { modesVisible } from "../modos/bandera";
import { contar as contarPersonas, nombreDePersona, seCuentaPorPersona } from "../participaciones";

/**
 * Lo que comparten las dos maneras de mostrar el resultado en grande: la de siempre (`pantalla.ts`) y la escena de quien ganó
 * (`show/show.ts`). Va aparte para que la escena no baje la pantalla de siempre entera.
 */

/**
 * Los estados de la grabación cuyo motivo y botón van en la página y no en grande (`seguirLaGrabacion`): no se pudo
 * guardar (`error`), lo que sigue no es guardar (`recuperar`), el motivo espera a que se cierre (`en-la-pagina`, `draw.ts`),
 * falta aprobarlo en la billetera propia (`aprobar`) o ahora está entrada otra cuenta que la que sorteó (`otra-cuenta`).
 */
const ESPERAN_A_LA_PAGINA: ReadonlySet<string> = new Set(["error", "recuperar", "en-la-pagina", "aprobar", "otra-cuenta"]);

/**
 * El sorteo se graba aparte del show (`draw.ts`), y la línea que dice cómo va (`#grab-estado`) queda tapada por la
 * pantalla grande. Esta la repite abajo, discreta: guardando, guardado o por guardar (`pendiente`: el servicio o la red no
 * contestaron y la página vuelve a probar sola). Mientras se guarda, el motivo de cada reintento (la red no contestó, intento
 * i de n) queda en la página: acá sigue diciendo solo que se está guardando.
 *
 * El momento del sorteo no se interrumpe (docs/ux.md, principio 9, issue 573): si no se pudo guardar, si lo que sigue no es
 * guardar (el sorteo ya estaba grabado, o hay que volver a preparar la lista), si falta aprobarlo en la billetera propia o
 * si ahora está entrada otra cuenta que la que sorteó, la línea dice con calma que el ganador no cambia y que lo que falta
 * se hace en la página, al cerrar. Sin alerta, sin el motivo y sin Guardar el sorteo encima de quien ganó: eso va en la
 * página. Hasta el 18 de diciembre de 2026 salían acá, con alerta y con el botón.
 *
 * Lo único que sigue como alerta es que lo guardado no coincida con lo que se ve, y el QR se va: ese resultado no se
 * comparte hasta revisarlo. Sin sorteo grabado (sin sello, la demo) no se ve nada.
 */
export function seguirLaGrabacion(back: HTMLElement, ajustar: () => void): { soltar: () => void; enDuda: () => boolean } {
  const grab = document.getElementById("grab-estado");
  const linea = back.querySelector<HTMLElement>(".pantalla-grab");
  const enDuda = (): boolean => grab?.dataset.grabacion === "no-coincide";
  if (!grab || !linea) return { soltar: () => undefined, enDuda };
  const pintar = (): void => {
    const estado = grab.dataset.grabacion;
    const visible = !!estado && grab.style.display !== "none";
    linea.hidden = !visible;
    if (!visible || !estado) {
      linea.replaceChildren();
      return;
    }
    // Lo que falta se hace en la página, al cerrar: la línea lo dice con calma y sin el motivo.
    const enLaPagina = ESPERAN_A_LA_PAGINA.has(estado);
    linea.dataset.grabacion = enLaPagina ? "en-la-pagina" : estado;
    linea.setAttribute("role", estado === "no-coincide" ? "alert" : "status");
    // El texto de la línea, sin el enlace al registro ni los botones de la página: eso se usa desde la página.
    const texto = enLaPagina
      ? t("grabEnLaPagina")
      : estado === "guardando" && grab.dataset.reintento === "1"
        ? t("grabGuardando")
        : [...grab.childNodes]
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent ?? "")
            .join("")
            .replace(/\s+/g, " ")
            .trim();
    // Lo mismo que ya dice no se vuelve a escribir: un lector de pantalla lo leería otra vez en cada reintento.
    if (linea.textContent !== texto) {
      const parrafo = document.createElement("span");
      parrafo.textContent = texto;
      linea.replaceChildren(parrafo);
    }
    if (estado === "no-coincide") back.querySelector(".pantalla-qr")?.remove();
    ajustar();
  };
  pintar();
  const mira = new MutationObserver(pintar);
  mira.observe(grab, { attributes: true, attributeFilter: ["data-grabacion", "data-reintento", "style"], childList: true, characterData: true, subtree: true });
  return { soltar: () => mira.disconnect(), enDuda };
}

/**
 * «Salió entre 18 personas»: la línea de la foto del sorteo (`fotoDeSorteo`, en `compartir.ts`), con la misma regla.
 * Con varias participaciones por persona dice las dos cuentas; con una lista de equipos, equipos. `nombres` es la lista
 * sellada entera y `salieron`, las líneas de quienes ya salieron (con varias participaciones, una persona cuenta una vez).
 */
export function entreCuantos(nombres: readonly string[], salieron: readonly string[]): string {
  const porPersona = seCuentaPorPersona(nombres, modesVisible());
  const { personas } = contarPersonas(nombres, porPersona);
  const total = nombres.length;
  const part = personas !== total;
  const quienes = part ? new Set(salieron.map(nombreDePersona)).size : salieron.length;
  const varios = quienes > 1;
  const equipos = !part && esListaDeEquipos(nombres);
  const clave = varios
    ? part ? "fotoEntreVariosPart" : equipos ? "fotoEntreVariosEquipos" : "fotoEntreVarios"
    : part ? "fotoEntreUnoPart" : equipos ? "fotoEntreUnoEquipos" : "fotoEntreUno";
  const datos: Record<string, number> = { n: total, k: personas };
  return t(clave).replace(/\{(\w+)\}/g, (marca, k: string) => (k in datos ? String(datos[k]) : marca));
}
