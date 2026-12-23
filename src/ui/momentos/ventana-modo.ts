import { t } from "../../i18n";
import { esSesionPropia, hacerDeLaTecla } from "../../ingreso/tecla";
import { altaPagoActivo } from "../../stellar/alta-config";
import { hayModoOficial, modeNameKey, network, type NetworkName } from "../../stellar/config";
import { hayCuentaGuardada } from "../../stellar/cuenta-guardada";
import { avisarQueNoCargo } from "../aviso-no-cargo";
import { pasarAModo, practicarEnPrueba, puedeCambiarDeModo, textoCuentaAlCambiar } from "../modo-ui";
import { paginaDeLaMesa } from "./en-la-mesa";
import { sorteosQueQuedan } from "./lo-que-queda";
import { crearMenuCentrado, ponerDato, renglonDeMenu, type MenuCentrado, type RenglonDeMenu } from "./menu-centrado";

/**
 * La ventana Oficial o Prueba de la mesa por momentos (#626): la hoja del modo de siempre (`../modo-ui.ts`) con el estilo de la
 * herramienta. Dos tarjetas, la de ahora con su tilde y la palabra Ahora, y tocar la otra cambia sin preguntar: antes de sellar no hay nada que perder,
 * porque la lista, los premios, el modo y el juego se guardan en la pestaña y vuelven al recargar. Pasar a Prueba sin una cuenta
 * guardada allá entra solo con la cuenta de prueba. Con un sello en curso o sin sortear las tarjetas quedan apagadas y se dice.
 *
 * Abajo, Sumar sorteos y Tengo un cupón, solo cuando sirven. Con el Google de Tinkazo el cupón va a nombre de quien entró, por el
 * camino del ingreso (`hacerDeLaTecla`), y Sumar sorteos no va: esa hoja es de la cuenta del proveedor, y ahí no podría hacer nada. Sin
 * sorteos, la tecla ya dice Sumar sorteos. Nada de esto decide quién gana.
 */

export interface VentanaDelModo {
  menu: MenuCentrado;
  abrir(desde: HTMLElement): void;
}

const MODOS: readonly NetworkName[] = ["mainnet", "testnet"];

/** Lo que dice la tarjeta que cambia: la página vuelve con todo y, si hace falta, que en el otro modo se entra de nuevo. */
function alCambiar(target: NetworkName): string {
  const entraDeNuevo = target === "mainnet" && paginaDeLaMesa().cuenta() !== null && !hayCuentaGuardada(target);
  return entraDeNuevo ? `${t("momModoVuelve")} ${textoCuentaAlCambiar(network.name, target)}` : t("momModoVuelve");
}

export function crearVentanaDelModo(id: string): VentanaDelModo {
  const menu = crearMenuCentrado(id, "momModoT");
  const tarjetas = new Map<NetworkName, RenglonDeMenu>();
  const estado = document.createElement("p");
  estado.className = "note mesa-modo-estado";
  estado.id = `${id}-estado`;
  estado.setAttribute("role", "status");

  const cambiar = (target: NetworkName): void => {
    if (target === network.name) {
      menu.cerrar();
      return;
    }
    if (!puedeCambiarDeModo()) return;
    paginaDeLaMesa().guardar();
    estado.textContent = alCambiar(target);
    const cambio = target === "testnet" && !hayCuentaGuardada("testnet") ? practicarEnPrueba() : pasarAModo(target);
    if (!cambio) estado.textContent = t("modeSwitchFail");
  };

  /** Cuántos sorteos quedan, debajo de lo que dice Oficial. */
  const cuantos = document.createElement("small");
  cuantos.className = "mesa-modo-quedan";
  cuantos.hidden = true;

  for (const modo of MODOS) {
    const oficial = modo === "mainnet";
    const r = renglonDeMenu(`${id}-${oficial ? "oficial" : "prueba"}`, modeNameKey(modo), oficial ? "momModoOfL" : "momModoPrL");
    r.boton.dataset.ico = oficial ? "oficial" : "prueba";
    r.boton.classList.add(oficial ? "es-oficial" : "es-prueba");
    r.boton.addEventListener("click", () => cambiar(modo));
    tarjetas.set(modo, r);
    menu.ops.append(r.boton);
    if (oficial) r.linea.after(cuantos);
  }

  const pie = document.createElement("div");
  pie.className = "momento-menu-pie";
  const boton = (sufijo: string, clave: string, ico: string): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ghost";
    b.id = `${id}-${sufijo}`;
    b.dataset.i = clave;
    b.dataset.ico = ico;
    b.textContent = t(clave);
    return b;
  };
  const sumar = boton("sumar", "cupoOfSumar", "mas");
  const cupon = boton("cupon", "modeHaveCoupon", "etiqueta");
  pie.append(sumar, cupon);
  menu.menu.append(estado, pie);

  const conElFlujo = (f: (m: typeof import("../cuenta-lista-flujo")) => Promise<unknown>): void => {
    menu.cerrar();
    void import("../cuenta-lista-flujo")
      .then((m) => (m.aplica() ? f(m) : avisarQueNoCargo()))
      .catch(() => avisarQueNoCargo());
  };
  sumar.addEventListener("click", () => conElFlujo((m) => m.abrirSumarSorteos()));
  cupon.addEventListener("click", () => {
    if (network.name === "mainnet") {
      // El literal va acá mismo: sin la bandera, el armado no se lleva nada del ingreso.
      if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esSesionPropia(paginaDeLaMesa().cuenta())) {
        menu.cerrar();
        hacerDeLaTecla("abrir-cupon");
        return;
      }
      conElFlujo((m) => m.abrirElCupon("ficha"));
      return;
    }
    paginaDeLaMesa().guardar();
    if (!pasarAModo("mainnet", { cupon: true })) estado.textContent = t(puedeCambiarDeModo() ? "modeSwitchFail" : "modeSwitchBlocked");
  });

  const pintar = (): void => {
    const puede = puedeCambiarDeModo();
    const quedan = sorteosQueQuedan();
    for (const [modo, r] of tarjetas) {
      const actual = modo === network.name;
      r.boton.setAttribute("aria-pressed", String(actual));
      r.boton.disabled = !actual && !puede;
      // Cuál es el de ahora se lee, no depende solo del tono. La otra dice en su descripción qué pasa al tocarla.
      ponerDato(r, actual ? t("momAhora") : "");
      if (actual) r.dato.dataset.ico = "listo";
      else delete r.dato.dataset.ico;
      if (actual) r.boton.removeAttribute("title");
      else r.boton.title = alCambiar(modo);
    }
    // Con uno o ninguno, la línea entera de siempre (`../cupo-patrocinio.ts`), que dice además cuándo vence: en la mesa se ve corta.
    const linea = document.getElementById("cupo-linea");
    const entera = linea?.dataset.corta !== undefined ? (linea.textContent ?? "") : "";
    cuantos.textContent = quedan === null ? "" : entera !== "" ? entera : quedan <= 0 ? t("cupoCorto0") : quedan === 1 ? t("momQueda1") : t("momTeQuedan").replace("{n}", String(quedan));
    cuantos.hidden = cuantos.textContent === "";
    estado.textContent = puede ? "" : t("modeSwitchBlocked");
    const conCuenta = network.name === "mainnet" && paginaDeLaMesa().cuenta() !== null;
    sumar.hidden = !(conCuenta && altaPagoActivo()) || ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esSesionPropia(paginaDeLaMesa().cuenta()));
    cupon.hidden = !puede || !(conCuenta || network.name === "testnet");
  };
  return {
    menu,
    abrir(desde: HTMLElement): void {
      if (!hayModoOficial) return;
      pintar();
      menu.abrir(desde);
      // El foco va a la tarjeta de ahora: el lector oye primero en qué modo se está, y un Enter de más solo cierra la ventana.
      tarjetas.get(network.name)?.boton.focus();
    },
  };
}
