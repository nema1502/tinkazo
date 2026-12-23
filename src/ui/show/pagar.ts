import { t } from "../../i18n";
import { boton } from "../mundo/piezas";
import { avisarMomento } from "./momentos";
import { ts } from "./textos";

/**
 * De quien ganó al panel para pagar los premios (`../pagos-resultado.ts`), que está en la página, debajo de la escena (#773). El
 * botón va siempre adentro de Más, y solo si hay un premio para una cuenta: la sala puede estar mirando (también sin la pantalla
 * completa de la página) y en la escena no aparece nada de pagos, ni cambia de lugar lo que ya está.
 */
interface EscenaQueSeCierra {
  readonly soltar: Array<() => void>;
  cerrar: () => void;
}

/** El panel a la vista, con el foco en él y no en Pagar premio: un Enter de más no abre ningún pago. */
function irAlPanel(caja: HTMLElement): void {
  // Si vive en su propia ventana, la abre el botón que la pantalla del mundo ya tiene para eso.
  if (caja.closest("dialog:not([open])")) return void document.getElementById("mundo-ver-pagos")?.click();
  caja.tabIndex = -1;
  caja.focus({ preventScroll: true });
  caja.scrollIntoView({ block: "start" });
}

export function ponerPagar(c: EscenaQueSeCierra, mas: HTMLElement): void {
  const caja = document.getElementById("pagos-box");
  if (!caja) return;
  const b = boton("ghost", "regalo", "sg-pagar");
  const hay = (como: string): boolean => caja.style.display !== "none" && caja.querySelector(`.gan-est${como}`) !== null;
  const pintar = (): void => {
    // Solo se dice de pagar lo que se sabe que falta. Lo que se está mirando, lo que no se pudo mirar o quedó en duda, se va a ver.
    const dice = hay(":is(.pendiente, .vencido)") ? t("plBoton") : ts("verPremios");
    b.hidden = !hay(":not(.en-mano)");
    if (b.textContent !== dice) b.textContent = dice;
  };
  b.addEventListener("click", () => {
    const enGrande = document.fullscreenElement !== null;
    mas.closest("details")?.removeAttribute("open");
    c.cerrar();
    avisarMomento("fuera");
    irAlPanel(caja);
    // Al soltar la pantalla completa la página cambia de alto: el panel vuelve a quedar a la vista.
    if (enGrande) document.addEventListener("fullscreenchange", () => requestAnimationFrame(() => caja.scrollIntoView({ block: "start" })), { once: true });
  });
  const mira = new MutationObserver(pintar);
  mira.observe(caja, { attributes: true, attributeFilter: ["style", "class"], childList: true, subtree: true });
  c.soltar.push(() => {
    mira.disconnect();
    b.remove();
  });
  pintar();
  // Primero: la lista es larga y su final queda debajo del borde.
  mas.prepend(b);
}
