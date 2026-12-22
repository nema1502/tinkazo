import { t } from "../../i18n";
import { ganadoresPedidos } from "../ganadores";
import { crearMenuCentrado, type MenuCentrado } from "./menu-centrado";

/**
 * La ventana Bases de la mesa por momentos (#626): primero se lee lo que se manda, y después se manda. Viste los dos botones de
 * siempre, `#btn-rules-pre` (Mandar: el menú del teléfono, o WhatsApp en la compu con las bases escritas) y
 * `#btn-rules-pre-copiar` (Copiar, para Luma): los toca, así no hay otro manejador que haga lo mismo. A la vista va una línea con lo
 * que se sortea, y Ver todo abre el texto entero, el mismo que se manda. Al copiar, el botón que se tocó pasa a Copiadas y una línea
 * arriba de los botones dice dónde pegarlas, hasta que se cierre la ventana. El texto que sale si no se pudo copiar queda adentro de
 * la ventana mientras la mesa está armada. Nada de esto decide quién gana.
 */

export interface VentanaDeBases {
  menu: MenuCentrado;
  abrir(desde: HTMLElement): void;
}

/** La primera línea: qué se sortea, entre cuántos (con una sola persona, en singular) y cuántos ganan. En Turnos y Amigo secreto no hay quién gane. */
export function resumenDeLasBases(l: { premio: string; personas: number; ganan: number; conGanadores: boolean }): string {
  const premio = l.premio.trim().replace(/\s+/g, " ");
  const una = l.personas === 1;
  const base = t(premio ? (una ? "momBasesDeUna" : "momBasesDe") : una ? "momBasesSinUna" : "momBasesSin")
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
  linea.id = `${id}-linea`;
  // El foco va a Mandar: el lector dice antes qué se manda, junto con el título de la ventana.
  menu.menu.setAttribute("aria-describedby", linea.id);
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
  // Una región con nombre, que se alcanza con Tab: con el foco adentro, las flechas recorren el texto cuando no entra entero.
  texto.setAttribute("role", "region");
  texto.setAttribute("aria-labelledby", menu.titulo.id);
  texto.tabIndex = 0;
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
  // La línea que confirma la copia está desde el principio, vacía: el lector dice lo que se escribe en una región que ya estaba, y no
  // una que aparece ya escrita.
  const dice = document.createElement("p");
  dice.className = "mesa-bases-dice";
  dice.id = `${id}-dice`;
  dice.dataset.ico = "listo";
  dice.setAttribute("role", "status");
  menu.ops.append(linea, ver, texto, dice, mandar, copiar);

  /** Copiar dice Copiadas y la línea dónde pegarlas. Queda hasta mandar o cerrar la ventana, sin reloj. */
  const ponerCopiadas = (si: boolean): void => {
    copiar.dataset.i = si ? "basesCopiadas" : "momCopiar";
    copiar.dataset.ico = si ? "listo" : "copiar";
    copiar.textContent = t(copiar.dataset.i);
    if (si) dice.dataset.i = "basesPegar";
    else delete dice.dataset.i;
    dice.textContent = si ? t("basesPegar") : "";
  };
  mandar.addEventListener("click", () => ponerCopiadas(false), true);
  // El de siempre lo dice en su cuadro, que con la mesa no se ve (`copyRulesPre`): cuando muestra su línea, la copia se hizo.
  const deSiempre = document.getElementById("bases-pegar");
  const mira = new MutationObserver(() => {
    if (deSiempre && !deSiempre.hidden && menu.abierto()) ponerCopiadas(true);
  });
  if (deSiempre) mira.observe(deSiempre, { attributes: true, attributeFilter: ["hidden"], childList: true });

  // El texto que sale si no se pudo copiar vive en el cuadro de Opciones, que con la mesa no se ve: pasa a la ventana y vuelve.
  const sinCopiar = document.getElementById("rules-pre-text");
  const lugar = document.createComment("momento bases");
  if (sinCopiar) {
    sinCopiar.before(lugar);
    menu.ops.append(sinCopiar);
  }
  deshacer.push(() => {
    mira.disconnect();
    if (sinCopiar) lugar.replaceWith(sinCopiar);
  });

  const poner = (abierto: boolean): void => {
    texto.hidden = !abierto;
    ver.setAttribute("aria-expanded", String(abierto));
    ver.dataset.i = abierto ? "momVerMenos" : "momVerTodo";
    ver.dataset.ico = abierto ? "arriba" : "abajo";
    ver.textContent = t(ver.dataset.i);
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
      ponerCopiadas(false);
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
