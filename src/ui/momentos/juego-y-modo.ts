import { sinGrabar } from "../../ensayo-modo";
import { t } from "../../i18n";
import { hayModoOficial, network } from "../../stellar/config";
import { nombreDelJuego } from "./vitrina-mesa";

/**
 * El juego y el modo, en la descripción de la tecla de la mesa por momentos (#626): a la vista los dicen la vitrina y la ficha del
 * modo, y el lector los oye al llegar a Sellar, sin tener que recorrer la mesa. En Oficial dice además lo que eso significa: queda
 * guardado y cualquiera lo puede comprobar. Por eso el toque ya no lo pregunta (`../modo-ui.ts`, `yaConfirmoPrimerOficial`). Con la
 * lista sellada no está. Nada de esto decide quién gana.
 */

export interface JuegoYModo {
  pintar(o: { sellada: boolean }): void;
}

/** Prueba si la tecla lo dice (`../freeze.ts` le pone la etiqueta), Oficial con la red oficial y nada en lo demás (el ensayo). */
export function modoDeLaMesa(tecla: HTMLElement | null, oficial: boolean): "modeTest" | "modeOfficial" | null {
  if (tecla?.dataset.modo) return "modeTest";
  return oficial ? "modeOfficial" : null;
}

const enOficial = (): boolean => hayModoOficial && network.name === "mainnet" && !sinGrabar();

/**
 * Saca un id de la descripción de `el` y deja los demás, en su orden: también los que otro código sumó mientras tanto. Sin ningún
 * id, quita el atributo: una descripción vacía no sirve. Así el freno y esta línea se desarman en cualquier orden sin pisarse.
 */
export function quitarDeLaDescripcion(el: HTMLElement, id: string): void {
  const quedan = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((otro) => otro && otro !== id);
  if (quedan.length === 0) el.removeAttribute("aria-describedby");
  else el.setAttribute("aria-describedby", quedan.join(" "));
}

/** Escribe `{clave}` con su dato, sin interpretar lo que trae. */
const llenar = (clave: string, nombre: string, valor: string): string => t(clave).split(`{${nombre}}`).join(valor);

/**
 * Arma la línea antes de `antesDe` y la ata a la descripción de la `tecla`. Mira la escena y la etiqueta de la tecla: si cambian,
 * se vuelve a escribir. Todo lo que cambia queda anotado en `deshacer`.
 */
export function armarJuegoYModo(antesDe: HTMLElement, tecla: HTMLElement | null, deshacer: Array<() => void>): JuegoYModo {
  const linea = document.createElement("p");
  linea.className = "sr-only mesa-juego-modo";
  linea.id = "mesa-juego-modo";
  linea.hidden = true;
  antesDe.before(linea);
  if (tecla) tecla.setAttribute("aria-describedby", [tecla.getAttribute("aria-describedby"), linea.id].filter(Boolean).join(" "));
  let sellada = false;
  const pintar = (): void => {
    const elJuego = nombreDelJuego();
    const elModo = modoDeLaMesa(tecla, enOficial());
    const partes = [
      elJuego ? `${llenar("momResumenJuego", "juego", elJuego)}.` : "",
      elModo ? `${llenar("momResumenModo", "modo", t(elModo))}.` : "",
      elModo === "modeOfficial" ? t("firstOfficialBody") : "",
    ].filter(Boolean);
    const texto = partes.join(" ");
    if (linea.textContent !== texto) linea.textContent = texto;
    linea.hidden = sellada || texto === "";
  };
  const mo = new MutationObserver(pintar);
  const escena = document.getElementById("ficha-escena");
  if (escena) mo.observe(escena, { attributes: true, attributeFilter: ["data-juego"] });
  if (tecla) mo.observe(tecla, { attributes: true, attributeFilter: ["data-modo"] });
  deshacer.push(() => {
    mo.disconnect();
    linea.remove();
    if (tecla) quitarDeLaDescripcion(tecla, linea.id);
  });
  pintar();
  return {
    pintar(o: { sellada: boolean }): void {
      sellada = o.sellada;
      pintar();
    },
  };
}
