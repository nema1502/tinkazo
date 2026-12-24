import "./cinta.css";
import { cargaOpcional } from "../carga-opcional";
import { nombresActivo } from "../nombre/bandera";
import { esDeUnaCampana } from "../ui/mundo/de-campana";
import type { Ventana } from "../ui/mundo/ventana";

/**
 * El nombre del evento, arriba de la herramienta (#854). Acá se le guarda su lugar, así nada se corre cuando llega, y lo que se toca baja
 * aparte (`./cinta.ts`). Si no baja, el lugar se cierra y la herramienta es la de siempre.
 */
export function engancharElEvento(escena: HTMLElement, hoja: HTMLElement, ventanas: Ventana[]): { soltar(): void } {
  if (!nombresActivo() || document.body.dataset.stand === "1" || esDeUnaCampana()) return { soltar: () => undefined };
  const lugar = document.createElement("div");
  lugar.className = "ea-lugar";
  escena.prepend(lugar);
  let vive = true, cinta: { soltar(): void } | null = null;
  void cargaOpcional(import("./cinta")).then((m) => {
    if (!vive) return;
    if (m) cinta = m.montarCinta(lugar, hoja, ventanas);
    else lugar.hidden = true;
  });
  return {
    soltar() {
      vive = false;
      cinta?.soltar();
      lugar.remove();
    },
  };
}
