import { t } from "../../i18n";
import { ganadoresPedidos } from "../ganadores";
import { crearMenuCentrado, type MenuCentrado } from "./menu-centrado";

/**
 * La ventana Bases de la mesa por momentos (#626): primero se lee lo que se manda, y después se manda. Viste los dos botones de
 * siempre, `#btn-rules-pre` (Mandar: el menú del teléfono, o WhatsApp en la compu con las bases escritas) y
 * `#btn-rules-pre-copiar` (Copiar, para Luma): los toca, así no hay otro manejador que haga lo mismo. A la vista va una línea con lo
 * que se sortea, y Ver todo abre el texto entero, el mismo que se manda. Lo que dicen los de siempre al usarlos (dónde pegarlas, o el
 * texto si no se pudo copiar) queda adentro de la ventana mientras la mesa está armada. Nada de esto decide quién gana.
 */

export interface VentanaDeBases {
  menu: MenuCentrado;
  abrir(desde: HTMLElement): void;
}

/** La primera línea: qué se sortea, entre cuántos y cuántos ganan. En Turnos y Amigo secreto no hay quién gane. */
export function resumenDeLasBases(l: { premio: string; personas: number; ganan: number; conGanadores: boolean }): string {
  const premio = l.premio.trim().replace(/\s+/g, " ");
  const base = t(premio ? "momBasesDe" : "momBasesSin")
    .split("{n}")
    .join(String(l.personas))
    .split("{premio}")
    .join(premio);
  if (!l.conGanadores) return base;
  return `${base} ${l.ganan === 1 ? t("momGanaUno") : t("momGanaN").replace("{n}", String(l.ganan))}.`;
}

export function crearVentanaDeBases(id: string, leer: () => { personas: number; premio: string; conGanadores: boolean }, deshacer: Array<() => void>): VentanaDeBases {
  const menu = crearMenuCentrado(id, "basesCorto");
  menu.menu.classList.add("mesa-bases-ventana");
  const linea = document.createElement("p");
  linea.className = "mesa-bases-linea";
  const ver = document.createElement("button");
  ver.type = "button";
  ver.className = "ghost";
  ver.id = `${id}-ver`;
  ver.dataset.i = "momVerTodo";
  ver.dataset.ico = "abajo";
  ver.textContent = t("momVerTodo");
  ver.setAttribute("aria-expanded", "false");
  ver.setAttribute("aria-controls", `${id}-texto`);
  const texto = document.createElement("div");
  texto.className = "mesa-bases-texto";
  texto.id = `${id}-texto`;
  texto.tabIndex = -1;
  texto.hidden = true;
  const boton = (sufijo: string, clase: string, clave: string, ico: string, de: string): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = clase;
    b.id = `${id}-${sufijo}`;
    b.dataset.i = clave;
    b.dataset.ico = ico;
    b.textContent = t(clave);
    b.addEventListener("click", () => document.getElementById(de)?.click());
    return b;
  };
  const mandar = boton("mandar", "primary", "momMandar", "compartir", "btn-rules-pre");
  const copiar = boton("copiar", "ghost", "momCopiar", "copiar", "btn-rules-pre-copiar");
  menu.ops.append(linea, ver, texto, mandar, copiar);

  // Lo que los de siempre dicen al usarlos vive en el cuadro de Opciones, que con la mesa no se ve: pasa a la ventana y vuelve.
  const prestados: Array<[Comment, HTMLElement]> = [];
  for (const de of ["bases-pegar", "rules-pre-text"]) {
    const el = document.getElementById(de);
    if (!el) continue;
    const marca = document.createComment("momento bases");
    el.before(marca);
    menu.ops.append(el);
    prestados.push([marca, el]);
  }
  deshacer.push(() => {
    for (const [marca, el] of prestados) marca.replaceWith(el);
  });

  const poner = (abierto: boolean): void => {
    texto.hidden = !abierto;
    ver.setAttribute("aria-expanded", String(abierto));
  };
  ver.addEventListener("click", () => {
    poner(texto.hasAttribute("hidden"));
    if (!texto.hidden) texto.focus({ preventScroll: true });
  });

  return {
    menu,
    abrir(desde: HTMLElement): void {
      const l = leer();
      linea.textContent = resumenDeLasBases({ ...l, ganan: Math.min(ganadoresPedidos(), Math.max(1, l.personas)) });
      poner(false);
      // El texto entero lo arma el sello (`../freeze.ts`), el mismo que se manda y se copia. Ya bajó con la herramienta.
      void import("../freeze").then(
        (m) => {
          const todo = m.textoDeLasBasesPre();
          texto.textContent = todo ?? "";
          ver.hidden = todo === null;
        },
      ).catch(() => {
        ver.hidden = true;
      });
      menu.abrir(desde);
      mandar.focus();
    },
  };
}
