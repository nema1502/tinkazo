import "./boton.css";
import { conSalida, conSusEstilos } from "../../carga-con-salida";
import { t } from "../../i18n";
import { boton, nodo, nombrar } from "../../ui/mundo/piezas";
import { siguePudiendo } from "../a-tiempo";
import { LO_QUE_HAY_QUE_DECIR } from "../lo-que-hay-que-decir";

/**
 * Pantalla, en la cabecera de la herramienta del mundo: abre lo que se proyecta antes de empezar (`pantalla.ts`), con el QR para que
 * cada quien lo mire en su celular. En un celular, donde la cabecera no tiene lugar, es un cuadro más de Detalles.
 */
export function botonesDePantalla(cabecera: HTMLElement, antesDe: Element | null, azulejos: HTMLElement, alTocarElAzulejo: () => Promise<unknown>): { piezas: HTMLElement[]; pintar: (personas: number) => void } {
  const chip = boton("mu-chip mu-pantalla", "ampliar", "mundo-pantalla"), azulejo = boton("mu-azulejo", "celular", "mundo-pantalla-detalles");
  chip.append(nodo("span"));
  azulejo.append(nodo("b"));
  // Si no baja, la invitación de siempre, que ya está: dice qué pasa y deja probar de nuevo.
  const abrir = (desde: HTMLElement): void => {
    const aTiempo = siguePudiendo();
    void conSalida(conSusEstilos(import("./pantalla")), (m) => (aTiempo() ? m.abrirPantalla(desde) : undefined), () => import("../invitar").then((m) => (aTiempo() ? m.invitarAMirar(desde) : undefined)));
  };
  chip.addEventListener("click", () => abrir(chip));
  azulejo.addEventListener("click", () => void alTocarElAzulejo().then(() => abrir(chip)));
  cabecera.insertBefore(chip, antesDe);
  azulejos.prepend(azulejo);
  // Si la invitación tiene algo que decir, los que llevan su punto (`../invitar.css`) también lo dicen: Detalles y sus dos cuadros.
  for (const e of [antesDe, azulejo, azulejos.querySelector("#mundo-invitar")]) e?.setAttribute("aria-describedby", LO_QUE_HAY_QUE_DECIR);
  return {
    piezas: [chip, azulejo],
    pintar(personas) {
      // Con menos de dos personas no hay sorteo que mirar.
      chip.hidden = azulejo.hidden = personas < 2;
      const [dice, invita] = [chip.firstElementChild, azulejo.firstElementChild];
      if (dice && dice.textContent !== t("vvPantalla")) dice.textContent = t("vvPantalla");
      if (invita && invita.textContent !== t("jvInvitar")) invita.textContent = t("jvInvitar");
      nombrar(chip, t("vvPantallaAria"));
    },
  };
}
