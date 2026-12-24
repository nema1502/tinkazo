import { getLang } from "../../i18n";
import { nodo } from "./piezas";
import { crearVentana, type Ventana } from "./ventana";

const ARMAR = { es: "Armá tu campaña", en: "Build your campaign" } as const;

/**
 * Para empresas, para quien ya puso su marca (#854): su logo, para cambiarlo, volver a ponerlo o borrarlo, y Armá tu campaña. Sin una
 * marca no se abre: el botón lleva directo a la página de las empresas (`mundo.ts`).
 */
export function ventanaDeLaMarca(mover: (pieza: HTMLElement | null, a: HTMLElement) => void): Ventana {
  const cuadros = nodo("div", "mu-azulejos"), campana = nodo("a", "mu-azulejo"), dice = nodo("b"), $ = (id: string): HTMLElement | null => document.getElementById(id);
  campana.id = "mundo-armar-campana";
  campana.dataset.ico = "campana";
  campana.setAttribute("data-campana-enlace", "");
  campana.append(dice);
  const ventana = crearVentana("mundo-marca", "navEmpresas", { vuelve: "mundo-abrir-detalles", alAbrir: () => {
    dice.textContent = ARMAR[getLang()];
    campana.setAttribute("href", $("mundo-empresas")?.getAttribute("href") ?? "");
  } });
  mover($("mesa-ficha-logo"), cuadros);
  cuadros.append(campana);
  // La ventana del logo es de la página: debajo de otra no se podría tocar. En el mismo toque se cierra una y se abre la otra.
  cuadros.addEventListener("click", (e) => {
    if (!(e.target as Element).closest("#mesa-ficha-logo")) return;
    e.stopPropagation();
    // El foco queda en Detalles, que es a donde vuelve al cerrar la del logo.
    void ventana.cerrar(true);
    $("logo-poner")?.click();
  }, true);
  ventana.cuerpo.append(cuadros);
  return ventana;
}
