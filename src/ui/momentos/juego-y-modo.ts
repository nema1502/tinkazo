import { sinGrabar } from "../../ensayo-modo";
import { t } from "../../i18n";
import { hayModoOficial, network } from "../../stellar/config";

/**
 * El juego y el modo, junto a la tecla de la mesa por momentos (#626): antes de tocar Sellar se ve con qué juego se va a ver el
 * sorteo y si se sella en Prueba o en Oficial. La escena del juego vive en la columna de la derecha, que la mesa esconde, y la
 * vitrina que la reemplaza llega en la parte 1b: mientras tanto lo dice esta línea corta. La tecla la lleva en su descripción,
 * así el lector la oye al llegar a Sellar. Con la lista sellada no está: el juego se elige ahí, con sus botones. Nada de esto
 * decide quién gana.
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

/** El juego que se va a ver: el que eligió la ficha para esta lista (`../ficha.ts`, la escena), con el nombre de su botón. */
function nombreDelJuego(): string {
  const juego = document.getElementById("ficha-escena")?.dataset.juego;
  if (!juego || juego === "amigo") return "";
  return document.getElementById(`g-${juego}`)?.querySelector("span")?.textContent?.trim() ?? "";
}

/** Escribe `{clave}` con su dato, sin interpretar lo que trae. */
const llenar = (clave: string, nombre: string, valor: string): string => t(clave).split(`{${nombre}}`).join(valor);

/**
 * Arma la línea antes de `antesDe` y la ata a la descripción de la `tecla`. Mira la escena y la etiqueta de la tecla: si cambian,
 * se vuelve a escribir. Todo lo que cambia queda anotado en `deshacer`.
 */
export function armarJuegoYModo(antesDe: HTMLElement, tecla: HTMLElement | null, deshacer: Array<() => void>): JuegoYModo {
  const linea = document.createElement("p");
  linea.className = "note mesa-juego-modo";
  linea.id = "mesa-juego-modo";
  linea.hidden = true;
  const juego = document.createElement("span");
  juego.dataset.ico = "juego";
  const modo = document.createElement("span");
  linea.append(juego, " ", modo);
  antesDe.before(linea);
  const describe = tecla?.getAttribute("aria-describedby") ?? null;
  if (tecla) tecla.setAttribute("aria-describedby", [describe, linea.id].filter(Boolean).join(" "));
  let sellada = false;
  const escribir = (el: HTMLElement, texto: string): void => {
    if (el.textContent !== texto) el.textContent = texto;
    el.hidden = texto === "";
  };
  const pintar = (): void => {
    const elJuego = nombreDelJuego();
    const elModo = modoDeLaMesa(tecla, enOficial());
    escribir(juego, elJuego ? llenar("momResumenJuego", "juego", elJuego) : "");
    escribir(modo, elModo ? llenar("momResumenModo", "modo", t(elModo)) : "");
    modo.dataset.ico = elModo === "modeOfficial" ? "oficial" : "prueba";
    linea.hidden = sellada || (!elJuego && !elModo);
  };
  const mo = new MutationObserver(pintar);
  const escena = document.getElementById("ficha-escena");
  if (escena) mo.observe(escena, { attributes: true, attributeFilter: ["data-juego"] });
  if (tecla) mo.observe(tecla, { attributes: true, attributeFilter: ["data-modo"] });
  deshacer.push(() => {
    mo.disconnect();
    linea.remove();
    if (!tecla) return;
    const ahora = (tecla.getAttribute("aria-describedby") ?? "").split(" ").filter((id) => id && id !== linea.id);
    if (ahora.length === 0 && describe === null) tecla.removeAttribute("aria-describedby");
    else tecla.setAttribute("aria-describedby", ahora.join(" "));
  });
  pintar();
  return {
    pintar(o: { sellada: boolean }): void {
      sellada = o.sellada;
      pintar();
    },
  };
}
