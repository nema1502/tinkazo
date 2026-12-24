import { conSalida, conSusEstilos } from "../../carga-con-salida";
import { t } from "../../i18n";
import { boton, nodo, nombrar } from "../../ui/mundo/piezas";
import { siguePudiendo } from "../a-tiempo";
import { LO_QUE_HAY_QUE_DECIR } from "../lo-que-hay-que-decir";

/**
 * Pantalla, en la cabecera de la herramienta del mundo: abre lo que se proyecta antes de empezar (`pantalla.ts`), con el QR para que
 * cada quien lo mire en su celular. En Tu gente está con todas sus letras, que lo vean en su celular: arriba, en una compu chica, Pantalla va
 * solo con su dibujo, y en un celular no entra (`cuantas` es el botón que abre Tu gente).
 */
export function botonesDePantalla(cabecera: HTMLElement, antesDe: Element | null, enTuGente: HTMLElement, cerrarTuGente: () => Promise<unknown>, cuantas: HTMLElement): { piezas: HTMLElement[]; pintar: (personas: number) => void } {
  const chip = boton("mu-chip mu-pantalla", "ampliar", "mundo-pantalla"), suyo = boton("", "celular", "mundo-pantalla-gente");
  chip.append(nodo("span"));
  suyo.append(nodo("b"));
  // Si no baja, la invitación de siempre, que ya está: dice qué pasa y deja probar de nuevo.
  const abrir = (desde: HTMLElement): void => {
    const aTiempo = siguePudiendo();
    void conSalida(conSusEstilos(import("./pantalla")), (m) => (aTiempo() ? m.abrirPantalla(desde) : undefined), () => import("../invitar").then((m) => (aTiempo() ? m.invitarAMirar(desde) : undefined)));
  };
  chip.addEventListener("click", () => abrir(chip));
  suyo.addEventListener("click", () => void cerrarTuGente().then(() => abrir(cuantas)));
  cabecera.insertBefore(chip, antesDe);
  enTuGente.append(suyo);
  // Si la invitación tiene algo que decir, los que llevan su punto (`../invitar.css`) también lo dicen: Pantalla o, en el celular, el que abre Tu gente y el de adentro.
  for (const e of [chip, cuantas, suyo]) e.setAttribute("aria-describedby", LO_QUE_HAY_QUE_DECIR);
  return {
    piezas: [chip, suyo],
    pintar(personas) {
      // Con menos de dos personas no hay sorteo que mirar.
      chip.hidden = suyo.hidden = personas < 2;
      const [dice, invita] = [chip.firstElementChild, suyo.firstElementChild];
      if (dice && dice.textContent !== t("vvPantalla")) dice.textContent = t("vvPantalla");
      if (invita && invita.textContent !== t("jvInvitar")) invita.textContent = t("jvInvitar");
      nombrar(chip, t("vvPantallaAria"));
    },
  };
}
