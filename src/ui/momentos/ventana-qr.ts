import { t } from "../../i18n";
import { SE_ABRIO_CON_QR } from "../../sala/organizador-boton";
import { cuidarLaVuelta } from "./foco-de-vuelta";
import { crearMenuCentrado, ponerDato, renglonDeMenu, type MenuCentrado, type RenglonDeMenu } from "./menu-centrado";

/**
 * Con QR, ¿Cómo se suman? (#626): las tres formas en que la gente se suma sola con un QR, juntas y a la vista desde la lista vacía:
 * Rondas de stand, Jugar en celulares y Equipos con cupón. Para quién es cada una lo dice su línea chica, a la vista también en el
 * celular. Al final, la puerta para un sorteo que cuenta (#593): con estos QR nadie se anota solo a uno, la gente se trae pegando la lista
 * o de Luma, y ese renglón lleva ahí. Las dos primeras no son un sorteo que queda: van juntas en un recuadro que lo dice una sola vez, Resultados sin guardar, en
 * naranja, el color de Prueba y del ejemplo. Cada renglón toca el botón de siempre. En el ejemplo no está. Nada de esto decide quién gana.
 */

export interface VentanaDeQr {
  menu: MenuCentrado;
  /** ¿Hay alguna forma para ofrecer? Sin ninguna, Con QR no está. */
  hay(): boolean;
  abrir(desde: HTMLElement): void;
}

interface Forma {
  r: RenglonDeMenu;
  de: string;
  hay: () => boolean;
  dato: () => string;
}

const usable = (id: string): boolean => {
  const el = document.getElementById(id);
  return el !== null && !el.hidden && el.style.display !== "none";
};

/** `traer`: abre el menú con las formas de traer la lista, y al cerrarse devuelve el foco a ese botón. */
export function crearVentanaDeQr(id: string, hoja: HTMLElement, traer: (desde: HTMLElement) => void): VentanaDeQr {
  const menu = crearMenuCentrado(id, "momConQrT");
  let desdeAhora: HTMLElement | null = null;
  const forma = (sufijo: string, titulo: string, ayuda: string, ico: string, de: string, hay: () => boolean, dato: () => string = () => ""): Forma => {
    const r = renglonDeMenu(`${id}-${sufijo}`, titulo, ayuda);
    r.boton.dataset.ico = ico;
    menu.ops.append(r.boton);
    r.boton.addEventListener("click", () => {
      const volver = desdeAhora;
      menu.cerrar();
      // El botón de siempre está escondido: lo que abra le devolvería el foco a algo que no se ve.
      if (volver) cuidarLaVuelta(volver, hoja);
      document.getElementById(de)?.click();
    });
    return { r, de, hay, dato };
  };
  const stand = forma("stand", "standLink", "momStandL", "puesto", "btn-stand", () => usable("btn-stand"));
  const celulares = forma("celulares", "jiLink", "momCelularesL", "celular", "btn-interactivos", () => {
    const { ensayo, stand, paso } = document.body.dataset;
    return ensayo !== "1" && stand !== "1" && paso !== "3" && paso !== "4"
      && document.documentElement.dataset.modoLista !== "amigo" && usable("btn-interactivos");
  });
  // Lo que no se guarda se dice una vez para las dos, y el lector lo oye con cada una.
  const sinGuardar = document.createElement("div");
  sinGuardar.className = "mesa-qr-sin-guardar";
  const loDice = document.createElement("p");
  loDice.id = `${id}-sin-guardar`;
  loDice.className = "mesa-qr-naranja";
  loDice.dataset.i = "momNoSeGuarda";
  loDice.textContent = t("momNoSeGuarda");
  sinGuardar.append(loDice, stand.r.boton, celulares.r.boton);
  menu.ops.prepend(sinGuardar);
  for (const f of [stand, celulares]) f.r.boton.setAttribute("aria-describedby", loDice.id);
  // Los equipos se anotan en su registro (`../equipos-sala.ts`): el botón de siempre lo abre, haya o no uno abierto.
  const equipos = forma(
    "equipos",
    "momEquiposCupon",
    "momEquiposL",
    "equipos",
    "btn-volver-equipos",
    () => document.getElementById("equipos-panel") !== null || usable("btn-volver-equipos"),
    () => (usable("btn-volver-equipos") ? t("momAbierto") : ""),
  );
  const formas = [stand, celulares, equipos];
  const cuenta = renglonDeMenu(`${id}-cuenta`, "momCuentaT", "momCuentaL");
  cuenta.boton.dataset.ico = "pegar";
  menu.ops.append(cuenta.boton);
  cuenta.boton.addEventListener("click", () => {
    const volver = desdeAhora;
    menu.cerrar();
    if (volver) traer(volver);
  });
  return {
    menu,
    hay: () => document.body.dataset.ensayo !== "1" && formas.some((f) => f.hay()),
    abrir(desde: HTMLElement): void {
      desdeAhora = desde;
      for (const f of formas) {
        f.r.boton.hidden = !f.hay();
        ponerDato(f.r, f.dato());
      }
      sinGuardar.hidden = !stand.hay() && !celulares.hay();
      menu.abrir(desde);
      document.dispatchEvent(new Event(SE_ABRIO_CON_QR));
    },
  };
}
